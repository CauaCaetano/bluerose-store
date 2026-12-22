-- Anshar · refrigeração, parte 7 (22/12/2026). Rodar depois do 40. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- 1) Material reservado para serviço marcado: sai do disponível e avisa quando falta.
-- 2) Documentos do cliente (ART/TRT, contrato, laudo do ar...) com vencimento.
-- 3) PMOC do mês: aparelho por aparelho, o que já foi feito e o que falta.
-- 4) Gás e pressões por aparelho; cilindro pesado na saída e na volta.
-- 5) Ferramentas: conferência na saída, transferência, quebrada, extraviada e aparelho emprestado ao cliente.
-- 6) Retorno em garantia causado pelo cliente pode virar cobrança.

-- ------------------------------------------------------------ 1) reserva de material
create table if not exists public.ans_rf_reservas (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, item_id uuid not null references public.ans_itens(id) on delete cascade,
  qtd numeric(12,3) not null check (qtd > 0), por uuid, em timestamptz not null default now(), unique (pedido_id, item_id));
create index if not exists ans_rf_reservas_e on public.ans_rf_reservas (espaco);
alter table public.ans_rf_reservas enable row level security;
revoke all on public.ans_rf_reservas from public, anon, authenticated;

-- troca a do 37: além das peças das OS de entrada, conta o que foi reservado para serviço marcado (e já lançado no mesmo serviço não conta duas vezes)
create or replace function ans_privado.os6_reservadas(e uuid, u uuid) returns table (item_id uuid, reservado numeric, fisico numeric, numeros int[]) language sql stable security definer set search_path = '' as $$
  select z.item_id, sum(z.qtd), coalesce((select s.qtd from public.ans_saldos s where s.item_id = z.item_id and s.unidade_id = u), 0), array_agg(distinct z.numero order by z.numero)
  from (
    select p.numero, pi.item_id, sum(pi.qtd) qtd
    from public.ans_pedido_itens pi join public.ans_pedidos p on p.id = pi.pedido_id join public.ans_itens i on i.id = pi.item_id
    where p.espaco = e and p.unidade_id = u and p.etapa in ('fila','fazendo','pronto') and i.tipo = 'produto' and i.controla
      and exists (select 1 from public.ans_os_entrada f where f.pedido_id = p.id and f.fim is null)
    group by p.numero, pi.item_id
    union all
    select p.numero, r.item_id, case when exists (select 1 from public.ans_os_entrada f where f.pedido_id = p.id and f.fim is null)
        then greatest(r.qtd - l.q, 0) else greatest(r.qtd, l.q) end
    from public.ans_rf_reservas r join public.ans_pedidos p on p.id = r.pedido_id join public.ans_itens i on i.id = r.item_id
      cross join lateral (select coalesce(sum(pi.qtd), 0) q from public.ans_pedido_itens pi where pi.pedido_id = p.id and pi.item_id = r.item_id) l
    where p.espaco = e and p.unidade_id = u and p.etapa in ('orcamento','fila','fazendo','pronto') and p.agendado is not null and i.tipo = 'produto' and i.controla
  ) z where z.qtd > 0 group by z.item_id $$;
revoke all on function ans_privado.os6_reservadas(uuid, uuid) from public, anon, authenticated;

create or replace function public.ans_rf_reservas(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(ans_privado.vejo_pedido(p_pedido), false) then raise exception 'Pedido não encontrado.'; end if;
  return jsonb_build_object(
    'pode', coalesce(v.etapa in ('orcamento','fila','fazendo','pronto') and ans_privado.grava(v.espaco) and ans_privado.pode(v.espaco, 'mover')
      and (ans_privado.pode(v.espaco, 'vender') or ans_privado.pode(v.espaco, 'estoque') or v.responsavel = auth.uid()), false),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('item_id', z.item_id, 'nome', z.nome, 'unidade', z.unidade, 'qtd', z.qtd, 'controla', z.controla, 'fisico', z.fisico, 'outros', z.outros,
        'falta', case when z.controla then greatest(z.qtd - greatest(z.fisico - z.outros, 0), 0) else 0 end) order by z.nome) from (
      select r.item_id, i.nome, i.unidade, r.qtd, i.controla,
        coalesce((select s.qtd from public.ans_saldos s where s.item_id = r.item_id and s.unidade_id = v.unidade_id), 0) fisico,
        greatest(coalesce((select x.reservado from ans_privado.os6_reservadas(v.espaco, v.unidade_id) x where x.item_id = r.item_id), 0)
          - case when v.etapa <> 'concluido' and v.agendado is not null and i.controla then r.qtd else 0 end, 0) outros
      from public.ans_rf_reservas r join public.ans_itens i on i.id = r.item_id where r.pedido_id = v.id) z), '[]'));
end $$;

-- p_itens: [{item_id, qtd}] (até 30). Troca a lista inteira do serviço; lista vazia solta tudo. Pode reservar mais do que há: a resposta avisa a falta
create or replace function public.ans_rf_reservar(p_pedido uuid, p_itens jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); x jsonb; it public.ans_itens; q numeric; txt text := '';
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if not coalesce(ans_privado.pode(v.espaco, 'vender') or ans_privado.pode(v.espaco, 'estoque') or v.responsavel = auth.uid(), false) then raise exception 'Só quem faz o serviço, quem vende ou quem é do estoque reserva material.'; end if;
  if v.etapa not in ('orcamento','fila','fazendo','pronto') then raise exception 'Pedido %: está encerrado.', v.numero; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) > 30 then raise exception 'Reserve até 30 materiais.'; end if;
  if jsonb_array_length(p_itens) > 0 and v.agendado is null then raise exception 'Marque o dia do serviço antes de reservar o material.'; end if;
  delete from public.ans_rf_reservas where pedido_id = v.id;
  for x in select * from jsonb_array_elements(p_itens) loop
    if jsonb_typeof(x) <> 'object' or coalesce(x ->> 'item_id', '') !~ '^[0-9a-f-]{36}$' then raise exception 'Material inválido.'; end if;
    select * into it from public.ans_itens i where i.id = (x ->> 'item_id')::uuid and i.espaco = v.espaco and i.ativo and i.tipo = 'produto';
    if it.id is null then raise exception 'Escolha um material do cadastro.'; end if;
    if coalesce(x ->> 'qtd', '') !~ '^\d{1,4}(\.\d{1,3})?$' then raise exception 'Confira a quantidade de % (até 3 casas depois da vírgula).', it.nome; end if;
    q := (x ->> 'qtd')::numeric;
    if q <= 0 then raise exception 'Confira a quantidade de %.', it.nome; end if;
    insert into public.ans_rf_reservas as r (espaco, pedido_id, item_id, qtd, por) values (v.espaco, v.id, it.id, q, auth.uid())
      on conflict (pedido_id, item_id) do update set qtd = r.qtd + excluded.qtd;
    txt := txt || case when txt <> '' then ', ' else '' end || replace(trim_scale(q)::text, '.', ',') || ' ' || coalesce(nullif(it.unidade, ''), 'un') || ' de ' || it.nome;
  end loop;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento',
    left(case when txt = '' then 'Reserva de material desfeita' else 'Material reservado: ' || txt end || ' (' || coalesce(ans_privado.rf_nome(v.espaco, auth.uid()), 'alguém da equipe') || ').', 2000));
  return public.ans_rf_reservas(v.id);
end $$;

-- material reservado na unidade: o que há, o que está prometido, o que sobra e o que falta comprar
create or replace function public.ans_rf_reservas_painel(p_espaco uuid, p_unidade uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'vertudo') or ans_privado.pode(p_espaco, 'estoque'), false) then raise exception 'O seu cargo não permite ver esta lista.'; end if;
  perform ans_privado.exige_unidade(p_espaco, p_unidade);
  return coalesce((select jsonb_agg(jsonb_build_object('item_id', x.item_id, 'nome', i.nome, 'unidade', i.unidade, 'fisico', x.fisico, 'reservado', x.reservado,
      'livre', greatest(x.fisico - x.reservado, 0), 'falta', greatest(x.reservado - greatest(x.fisico, 0), 0),
      'servicos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'titulo', p.titulo, 'agendado', p.agendado, 'qtd', r.qtd, 'cliente', (select c.nome from public.ans_clientes c where c.id = p.cliente_id)) order by p.agendado)
        from public.ans_rf_reservas r join public.ans_pedidos p on p.id = r.pedido_id
        where r.item_id = x.item_id and p.espaco = p_espaco and p.unidade_id = p_unidade and p.etapa in ('orcamento','fila','fazendo','pronto') and p.agendado is not null), '[]'))
      order by (x.reservado > x.fisico) desc, i.nome)
    from ans_privado.os6_reservadas(p_espaco, p_unidade) x join public.ans_itens i on i.id = x.item_id), '[]');
end $$;

-- ------------------------------------------------------------ 2) documentos do cliente com vencimento
create table if not exists public.ans_rf_docs (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  cliente_id uuid not null references public.ans_clientes(id) on delete cascade, contrato_id uuid references public.ans_contratos(id) on delete set null,
  tipo text not null check (tipo in ('art','trt','contrato','laudo_ar','pmoc','outro')), titulo text not null check (char_length(titulo) between 2 and 120),
  numero text check (char_length(numero) <= 60), emitido date, vence date, link text check (char_length(link) <= 500),
  foto text check (char_length(foto) <= 600000), obs text check (char_length(obs) <= 300), por uuid, em timestamptz not null default now());
create index if not exists ans_rf_docs_e on public.ans_rf_docs (espaco, vence);
alter table public.ans_rf_docs enable row level security;
revoke all on public.ans_rf_docs from public, anon, authenticated;

create or replace function public.ans_rf_docs(p_espaco uuid, p_cliente uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje(); d int;
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'vertudo'), false) then raise exception 'O seu cargo não permite ver os documentos.'; end if;
  d := coalesce(ans_privado.rf_aviso_dias(p_espaco), 30);
  return jsonb_build_object('hoje', h, 'aviso_dias', d, 'edita', coalesce(ans_privado.grava(p_espaco) and ans_privado.pode(p_espaco, 'cadastra'), false),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'cliente_id', x.cliente_id, 'cliente', c.nome, 'contrato_id', x.contrato_id, 'contrato', k.titulo, 'tipo', x.tipo, 'titulo', x.titulo,
        'numero', x.numero, 'emitido', x.emitido, 'vence', x.vence, 'link', x.link, 'tem_foto', x.foto is not null, 'obs', x.obs,
        'situacao', case when x.vence is null then 'sem_prazo' when x.vence < h then 'vencido' when x.vence <= h + d then 'vencendo' else 'em_dia' end) order by x.vence nulls last, c.nome, x.titulo)
      from public.ans_rf_docs x join public.ans_clientes c on c.id = x.cliente_id left join public.ans_contratos k on k.id = x.contrato_id
      where x.espaco = p_espaco and (p_cliente is null or x.cliente_id = p_cliente) and (k.id is null or ans_privado.na_unidade(p_espaco, k.unidade_id))), '[]'));
end $$;

create or replace function ans_privado.rf7_doc(p_id uuid) returns public.ans_rf_docs language plpgsql stable security definer set search_path = '' as $$
declare x public.ans_rf_docs;
begin
  select * into x from public.ans_rf_docs where id = p_id;
  if x.id is null or not nexo_privado.sou_membro(x.espaco) or not coalesce(ans_privado.pode(x.espaco, 'vertudo'), false)
     or exists (select 1 from public.ans_contratos k where k.id = x.contrato_id and not coalesce(ans_privado.na_unidade(x.espaco, k.unidade_id), false)) then raise exception 'Documento não encontrado.'; end if;
  return x;
end $$;
revoke all on function ans_privado.rf7_doc(uuid) from public, anon, authenticated;

create or replace function public.ans_rf_doc_foto(p_id uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare x public.ans_rf_docs := ans_privado.rf7_doc(p_id);
begin return x.foto; end $$;

-- p: {id, cliente_id, contrato_id, tipo, titulo, numero, emitido, vence, link (https), foto (imagem; só se vier a chave), obs}
create or replace function public.ans_rf_doc_salvar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := nullif(p ->> 'id', '')::uuid; c uuid := nullif(p ->> 'cliente_id', '')::uuid; k uuid := nullif(p ->> 'contrato_id', '')::uuid;
  t text := btrim(coalesce(p ->> 'titulo', '')); tp text := coalesce(p ->> 'tipo', ''); l text := nullif(btrim(coalesce(p ->> 'link', '')), ''); f text := p ->> 'foto'; x public.ans_rf_docs;
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if not coalesce(ans_privado.pode(p_espaco, 'vertudo'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if i is not null then x := ans_privado.rf7_doc(i); if x.espaco <> p_espaco then raise exception 'Documento não encontrado.'; end if; end if;
  if c is null or not exists (select 1 from public.ans_clientes a where a.id = c and a.espaco = p_espaco) then raise exception 'Escolha o cliente.'; end if;
  if k is not null and not exists (select 1 from public.ans_contratos a where a.id = k and a.espaco = p_espaco and a.cliente_id = c and coalesce(ans_privado.na_unidade(p_espaco, a.unidade_id), false)) then raise exception 'Este contrato não é deste cliente.'; end if;
  if tp not in ('art','trt','contrato','laudo_ar','pmoc','outro') then raise exception 'Escolha o tipo do documento.'; end if;
  if char_length(t) not between 2 and 120 then raise exception 'Escreva o nome do documento.'; end if;
  if l is not null and (l !~* '^https://\S+$' or char_length(l) > 500) then raise exception 'O link precisa começar com https:// e não ter espaços.'; end if;
  if f is not null and f <> '' and (f !~ '^data:image/(jpeg|png|webp);base64,' or char_length(f) > 600000) then raise exception 'A foto ficou grande demais ou não é imagem.'; end if;
  if i is null then
    insert into public.ans_rf_docs (espaco, cliente_id, contrato_id, tipo, titulo, numero, emitido, vence, link, foto, obs, por) values (p_espaco, c, k, tp, t,
      nullif(left(btrim(coalesce(p ->> 'numero', '')), 60), ''), nullif(p ->> 'emitido', '')::date, nullif(p ->> 'vence', '')::date, l, nullif(f, ''), nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''), auth.uid()) returning id into i;
  else
    update public.ans_rf_docs set cliente_id = c, contrato_id = k, tipo = tp, titulo = t, numero = nullif(left(btrim(coalesce(p ->> 'numero', '')), 60), ''), emitido = nullif(p ->> 'emitido', '')::date,
      vence = nullif(p ->> 'vence', '')::date, link = l, foto = case when p ? 'foto' then nullif(f, '') else foto end, obs = nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''), por = auth.uid(), em = now() where id = i;
  end if;
  return i;
end $$;

create or replace function public.ans_rf_doc_apagar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_rf_docs := ans_privado.rf7_doc(p_id);
begin
  perform ans_privado.exige(x.espaco, 'cadastra');
  delete from public.ans_rf_docs where id = x.id;
end $$;

-- ------------------------------------------------------------ 3) PMOC do mês, aparelho por aparelho (as rotinas do mês são contadas no app)
create or replace function public.ans_rf_pmoc_parcial(p_espaco uuid, p_mes date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mi date := date_trunc('month', coalesce(p_mes, ans_privado.hoje()))::date; mf date;
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'vertudo'), false) then raise exception 'O seu cargo não permite ver esta lista.'; end if;
  mf := (mi + interval '1 month - 1 day')::date;
  return jsonb_build_object('mes', mi, 'lista', coalesce((select jsonb_agg(jsonb_build_object(
      'contrato', jsonb_build_object('id', k.id, 'numero', k.numero, 'titulo', k.titulo, 'cada_meses', k.cada_meses, 'inicio', k.inicio),
      'cliente', c.nome,
      'data', coalesce((select max(p.contrato_data) from public.ans_pedidos p where p.contrato_id = k.id and p.contrato_data between mi and mf and p.etapa <> 'cancelado'), mi),
      'aparelhos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'local', a.extra ->> 'local') order by a.nome) from ans_privado.rf_aparelhos(k) a), '[]'),
      'marcas', coalesce((select jsonb_agg(jsonb_build_object('aparelho', m.equipamento_id, 'rotina', m.rotina, 'situacao', m.situacao, 'por', ans_privado.rf_nome(p_espaco, m.por), 'em', m.em) order by m.em)
        from public.ans_pmoc_exec m join public.ans_pedidos p on p.id = m.pedido_id where m.contrato_id = k.id and p.contrato_data between mi and mf and p.etapa <> 'cancelado'), '[]')
    ) order by c.nome, k.numero)
    from public.ans_contratos k join public.ans_clientes c on c.id = k.cliente_id
    where k.espaco = p_espaco and ans_privado.na_unidade(p_espaco, k.unidade_id) and k.inicio <= mf and (k.fim is null or k.fim >= mi)
      and (k.situacao = 'ativo' or exists (select 1 from public.ans_pmoc_exec m join public.ans_pedidos p on p.id = m.pedido_id where m.contrato_id = k.id and p.contrato_data between mi and mf))
      and (exists (select 1 from public.ans_pmoc x where x.contrato_id = k.id) or k.titulo ~* 'pmoc')), '[]'));
end $$;

-- ------------------------------------------------------------ 4) gás, pressões e cilindros
create table if not exists public.ans_rf_cilindros (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  codigo text not null check (char_length(codigo) between 1 and 40), gas text not null check (char_length(gas) between 2 and 20), ativo boolean not null default true, criado timestamptz not null default now());
create index if not exists ans_rf_cilindros_e on public.ans_rf_cilindros (espaco);
create table if not exists public.ans_rf_pesagens (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  cilindro_id uuid not null references public.ans_rf_cilindros(id) on delete cascade, pessoa uuid not null,
  saida numeric(8,3) not null check (saida >= 0), saida_em timestamptz not null default now(), volta numeric(8,3) check (volta >= 0), volta_em timestamptz,
  obs text check (char_length(obs) <= 300), por uuid);
create unique index if not exists ans_rf_pesagens_aberta on public.ans_rf_pesagens (cilindro_id) where volta_em is null;
create table if not exists public.ans_rf_gas (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  equipamento_id uuid not null references public.ans_equipamentos(id) on delete cascade, pedido_id uuid references public.ans_pedidos(id) on delete set null,
  pesagem_id uuid references public.ans_rf_pesagens(id) on delete set null, data date not null, gas text not null check (char_length(gas) between 2 and 20),
  colocado numeric(8,3) not null default 0 check (colocado >= 0), recolhido numeric(8,3) not null default 0 check (recolhido >= 0),
  baixa numeric(7,1) check (baixa between 0 and 2000), alta numeric(7,1) check (alta between 0 and 2000), obs text check (char_length(obs) <= 300), tecnico uuid, em timestamptz not null default now());
create index if not exists ans_rf_gas_eq on public.ans_rf_gas (equipamento_id, data desc);
create index if not exists ans_rf_gas_p on public.ans_rf_gas (pedido_id);
create index if not exists ans_rf_gas_pes on public.ans_rf_gas (pesagem_id);
alter table public.ans_rf_cilindros enable row level security;
alter table public.ans_rf_pesagens enable row level security;
alter table public.ans_rf_gas enable row level security;
revoke all on public.ans_rf_cilindros from public, anon, authenticated;
revoke all on public.ans_rf_pesagens from public, anon, authenticated;
revoke all on public.ans_rf_gas from public, anon, authenticated;

create or replace function ans_privado.rf7_gas(p_equipamento uuid, p_pedido uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'data', g.data, 'gas', g.gas, 'colocado', g.colocado, 'recolhido', g.recolhido, 'baixa', g.baixa, 'alta', g.alta, 'obs', g.obs,
      'aparelho', e.nome, 'tecnico', ans_privado.rf_nome(g.espaco, g.tecnico), 'meu', coalesce(g.tecnico = auth.uid(), false), 'pedido_id', g.pedido_id, 'pedido', p.numero, 'cilindro', c.codigo) order by g.data desc, g.em desc), '[]')
  from public.ans_rf_gas g join public.ans_equipamentos e on e.id = g.equipamento_id left join public.ans_pedidos p on p.id = g.pedido_id
    left join public.ans_rf_pesagens w on w.id = g.pesagem_id left join public.ans_rf_cilindros c on c.id = w.cilindro_id
  where (p_equipamento is null or g.equipamento_id = p_equipamento) and (p_pedido is null or g.pedido_id = p_pedido) and (p_equipamento is not null or p_pedido is not null) $$;
revoke all on function ans_privado.rf7_gas(uuid, uuid) from public, anon, authenticated;

create or replace function public.ans_rf_gas_aparelho(p_equipamento uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e public.ans_equipamentos;
begin
  select * into e from public.ans_equipamentos where id = p_equipamento;
  if not found or not coalesce(ans_privado.rf_vejo_aparelho(e), false) then raise exception 'Aparelho não encontrado.'; end if;
  return ans_privado.rf7_gas(e.id, null);
end $$;

create or replace function public.ans_rf_gas_pedido(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(ans_privado.vejo_pedido(p_pedido), false) then raise exception 'Pedido não encontrado.'; end if;
  return jsonb_build_object('lista', ans_privado.rf7_gas(null, v.id),
    'pode', coalesce(v.etapa in ('fila','fazendo','pronto','concluido') and ans_privado.grava(v.espaco) and ans_privado.pode(v.espaco, 'mover'), false),
    'aparelhos', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'gas', e.extra ->> 'gas') order by e.nome) from public.ans_equipamentos e where e.espaco = v.espaco and e.cliente_id = v.cliente_id and e.desativado is null), '[]'),
    'cilindros', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'codigo', c.codigo, 'gas', c.gas, 'aberto', exists (select 1 from public.ans_rf_pesagens w where w.cilindro_id = c.id and w.volta_em is null)) order by c.codigo)
      from public.ans_rf_cilindros c where c.espaco = v.espaco and c.ativo), '[]'));
end $$;

-- p: {aparelho, gas, colocado (kg), recolhido (kg), baixa, alta (psi), cilindro, data, obs}
create or replace function public.ans_rf_gas_anotar(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); e public.ans_equipamentos; c public.ans_rf_cilindros; w uuid; i uuid; k text; n numeric[] := '{}'; s text;
  g text := btrim(coalesce(p ->> 'gas', '')); d date := coalesce(nullif(p ->> 'data', '')::date, ans_privado.hoje());
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if v.etapa in ('orcamento','cancelado') or (v.etapa = 'concluido' and v.concluido_em < now() - interval '7 days') then raise exception 'Pedido %: está encerrado.', v.numero; end if;
  select * into e from public.ans_equipamentos a where a.id = nullif(p ->> 'aparelho', '')::uuid and a.espaco = v.espaco and a.cliente_id = v.cliente_id;
  if e.id is null then raise exception 'Escolha um aparelho deste cliente.'; end if;
  if char_length(g) not between 2 and 20 then raise exception 'Escolha o gás.'; end if;
  if d > ans_privado.hoje() or d < ans_privado.hoje() - 30 then raise exception 'Confira a data.'; end if;
  foreach k in array array['colocado','recolhido','baixa','alta'] loop
    s := replace(btrim(coalesce(p ->> k, '')), ',', '.');
    if s <> '' and s !~ '^\d{1,4}(\.\d{1,3})?$' then raise exception 'Confira os números (peso em kg e pressão em psi).'; end if;
    n := n || nullif(s, '')::numeric;
  end loop;
  if coalesce(n[1], 0) = 0 and coalesce(n[2], 0) = 0 and n[3] is null and n[4] is null then raise exception 'Anote o peso do gás ou as pressões.'; end if;
  if coalesce(n[1], 0) > 500 or coalesce(n[2], 0) > 500 or coalesce(n[3], 0) > 2000 or coalesce(n[4], 0) > 2000 then raise exception 'Número alto demais. Peso em kg e pressão em psi.'; end if;
  if nullif(p ->> 'cilindro', '') is not null then
    select * into c from public.ans_rf_cilindros x where x.id = (p ->> 'cilindro')::uuid and x.espaco = v.espaco and x.ativo;
    if c.id is null then raise exception 'Cilindro não encontrado.'; end if;
    select x.id into w from public.ans_rf_pesagens x where x.cilindro_id = c.id and x.volta_em is null;
  end if;
  insert into public.ans_rf_gas (espaco, equipamento_id, pedido_id, pesagem_id, data, gas, colocado, recolhido, baixa, alta, obs, tecnico)
    values (v.espaco, e.id, v.id, w, d, g, coalesce(n[1], 0), coalesce(n[2], 0), n[3], n[4], nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''), auth.uid()) returning id into i;
  return i;
end $$;

create or replace function public.ans_rf_gas_apagar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare g public.ans_rf_gas;
begin
  select * into g from public.ans_rf_gas where id = p_id for update;
  if not found or not nexo_privado.sou_membro(g.espaco) or (g.pedido_id is not null and not coalesce(ans_privado.vejo_pedido(g.pedido_id), false)) then raise exception 'Registro não encontrado.'; end if;
  perform ans_privado.exige(g.espaco);
  if not coalesce(ans_privado.pode(g.espaco, 'gestao') or (g.tecnico = auth.uid() and g.em > now() - interval '1 day'), false) then raise exception 'Só quem anotou (no mesmo dia) ou a gestão tira este registro.'; end if;
  delete from public.ans_rf_gas where id = g.id;
end $$;

create or replace function public.ans_rf_cilindro_salvar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := nullif(p ->> 'id', '')::uuid; c text := btrim(coalesce(p ->> 'codigo', '')); g text := btrim(coalesce(p ->> 'gas', ''));
begin
  perform ans_privado.exige(p_espaco);
  if not coalesce(ans_privado.rf_cuida_ferr(p_espaco), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if char_length(c) not between 1 and 40 or char_length(g) not between 2 and 20 then raise exception 'Escreva o número do cilindro e o gás.'; end if;
  if i is null then insert into public.ans_rf_cilindros (espaco, codigo, gas) values (p_espaco, c, g) returning id into i;
  else
    update public.ans_rf_cilindros set codigo = c, gas = g, ativo = coalesce((p ->> 'ativo')::boolean, ativo) where id = i and espaco = p_espaco;
    if not found then raise exception 'Cilindro não encontrado.'; end if;
  end if;
  return i;
end $$;

-- p: {acao: saida (peso, pessoa) | volta (peso), obs}. O técnico pesa o que é dele; a gestão ou o estoque pesa de qualquer um
create or replace function public.ans_rf_pesar(p_cilindro uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.ans_rf_cilindros; w public.ans_rf_pesagens; cu boolean; pe uuid; a text := coalesce(p ->> 'acao', ''); s text := replace(btrim(coalesce(p ->> 'peso', '')), ',', '.'); o text := nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''); q numeric;
begin
  select * into c from public.ans_rf_cilindros where id = p_cilindro for update;
  if not found or not nexo_privado.sou_membro(c.espaco) then raise exception 'Cilindro não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'mover');
  cu := coalesce(ans_privado.rf_cuida_ferr(c.espaco), false);
  if s !~ '^\d{1,4}(\.\d{1,3})?$' then raise exception 'Escreva o peso em kg.'; end if;
  q := s::numeric;
  select * into w from public.ans_rf_pesagens x where x.cilindro_id = c.id and x.volta_em is null;
  if a = 'saida' then
    if not c.ativo then raise exception 'Este cilindro saiu da lista.'; end if;
    if w.id is not null then raise exception 'Este cilindro já saiu. Pese a volta primeiro.'; end if;
    pe := coalesce(nullif(p ->> 'pessoa', '')::uuid, auth.uid());
    if not cu and pe is distinct from auth.uid() then raise exception 'O seu cargo não permite registrar para outra pessoa.'; end if;
    if not exists (select 1 from public.nexo_membros m where m.espaco = c.espaco and m.usuario = pe) then raise exception 'Escolha quem vai levar.'; end if;
    insert into public.ans_rf_pesagens (espaco, cilindro_id, pessoa, saida, obs, por) values (c.espaco, c.id, pe, q, o, auth.uid()) returning * into w;
  elsif a = 'volta' then
    if w.id is null then raise exception 'Este cilindro não está fora.'; end if;
    if not cu and w.pessoa is distinct from auth.uid() then raise exception 'Este cilindro está com outra pessoa: o seu cargo não permite.'; end if;
    update public.ans_rf_pesagens set volta = q, volta_em = now(), obs = coalesce(o, obs) where id = w.id returning * into w;
  else raise exception 'Ação inválida.'; end if;
  return jsonb_build_object('id', w.id, 'saida', w.saida, 'volta', w.volta);
end $$;

create or replace function public.ans_rf_cilindros(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare tudo boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  tudo := coalesce(ans_privado.rf_cuida_ferr(p_espaco) or ans_privado.pode(p_espaco, 'vertudo'), false);
  return jsonb_build_object('cuida', coalesce(ans_privado.rf_cuida_ferr(p_espaco) and ans_privado.grava(p_espaco), false), 'pesa', coalesce(ans_privado.grava(p_espaco) and ans_privado.pode(p_espaco, 'mover'), false),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'codigo', c.codigo, 'gas', c.gas, 'ativo', c.ativo,
        'fora', (select jsonb_build_object('pessoa', w.pessoa, 'nome', ans_privado.rf_nome(c.espaco, w.pessoa), 'saida', w.saida, 'em', w.saida_em) from public.ans_rf_pesagens w where w.cilindro_id = c.id and w.volta_em is null),
        'pesagens', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'nome', ans_privado.rf_nome(c.espaco, w.pessoa), 'saida', w.saida, 'volta', w.volta, 'saida_em', w.saida_em, 'volta_em', w.volta_em, 'obs', w.obs,
            'pesado', w.saida - w.volta, 'anotado', coalesce(g.q, 0), 'diferenca', w.saida - w.volta - coalesce(g.q, 0), 'oss', coalesce(g.oss, '[]')) order by w.saida_em desc)
          from (select * from public.ans_rf_pesagens w0 where w0.cilindro_id = c.id and (tudo or w0.pessoa = auth.uid()) order by w0.saida_em desc limit 8) w
          left join lateral (select sum(x.colocado) q, jsonb_agg(jsonb_build_object('pedido', y.numero, 'colocado', x.colocado) order by x.em) oss from public.ans_rf_gas x left join public.ans_pedidos y on y.id = x.pedido_id where x.pesagem_id = w.id) g on true), '[]'))
      order by c.ativo desc, c.codigo) from public.ans_rf_cilindros c where c.espaco = p_espaco), '[]'));
end $$;

-- ------------------------------------------------------------ 5) ferramentas: conferência, transferência, quebrada, extraviada e empréstimo ao cliente
alter table public.ans_rf_ferramentas add column if not exists situacao text not null default 'ok' check (situacao in ('ok','quebrada','extraviada'));
alter table public.ans_rf_ferramentas add column if not exists cliente_id uuid references public.ans_clientes(id) on delete set null;
alter table public.ans_rf_ferramentas add column if not exists devolver date;
alter table public.ans_rf_ferr_mov add column if not exists conferido boolean;
alter table public.ans_rf_ferr_mov add column if not exists cliente_id uuid references public.ans_clientes(id) on delete set null;
alter table public.ans_rf_ferr_mov drop constraint if exists ans_rf_ferr_mov_acao_check;
alter table public.ans_rf_ferr_mov add constraint ans_rf_ferr_mov_acao_check check (acao in ('entrega','devolucao','transferencia','quebrada','extraviada','recuperada','emprestimo','retorno_cliente'));

-- troca a do 36
create or replace function public.ans_rf_ferramentas(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare vc boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  vc := coalesce(ans_privado.pode(p_espaco, 'vertudo') or ans_privado.rf_cuida_ferr(p_espaco), false);
  return jsonb_build_object('cuida', coalesce(ans_privado.rf_cuida_ferr(p_espaco) and ans_privado.grava(p_espaco), false), 'hoje', ans_privado.hoje(),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'nome', f.nome, 'tipo', f.tipo, 'codigo', f.codigo, 'obs', f.obs, 'ativo', f.ativo, 'com', f.com, 'com_nome', ans_privado.rf_nome(f.espaco, f.com), 'desde', f.desde,
        'situacao', f.situacao, 'no_cliente', f.cliente_id is not null, 'cliente_id', case when vc then f.cliente_id end, 'cliente', case when vc then (select c.nome from public.ans_clientes c where c.id = f.cliente_id) end, 'devolver', f.devolver,
        'mov', coalesce((select jsonb_agg(jsonb_build_object('acao', m.acao, 'pessoa', ans_privado.rf_nome(m.espaco, m.pessoa), 'cliente', case when vc then (select c.nome from public.ans_clientes c where c.id = m.cliente_id) end,
            'conferido', m.conferido, 'por', ans_privado.rf_nome(m.espaco, m.por), 'em', m.em, 'obs', m.obs) order by m.em desc)
          from (select * from public.ans_rf_ferr_mov m0 where m0.ferramenta_id = f.id order by m0.em desc limit 6) m), '[]')) order by f.ativo desc, f.nome)
      from public.ans_rf_ferramentas f where f.espaco = p_espaco), '[]'));
end $$;

-- troca a do 36. p: {acao, pessoa, cliente_id, devolver, conferido, obs}. Quem está com a ferramenta pode passar para um colega e avisar que quebrou ou sumiu
create or replace function public.ans_rf_ferramenta_mover(p_id uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare f public.ans_rf_ferramentas; a text := coalesce(p ->> 'acao', ''); pe uuid; cl uuid; o text := nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''); cu boolean; meu boolean; dv date; conf boolean := coalesce((p ->> 'conferido')::boolean, false);
begin
  select * into f from public.ans_rf_ferramentas where id = p_id for update;
  if not found or not nexo_privado.sou_membro(f.espaco) then raise exception 'Ferramenta não encontrada.'; end if;
  perform ans_privado.exige(f.espaco);
  cu := coalesce(ans_privado.rf_cuida_ferr(f.espaco), false); meu := coalesce(f.com = auth.uid(), false);
  if not (cu or (meu and a in ('transferencia','quebrada','extraviada'))) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if not f.ativo then raise exception 'Esta ferramenta saiu da lista.'; end if;
  if a in ('entrega','emprestimo') then
    if f.com is not null then raise exception 'Já está com % desde %. Registre a devolução primeiro.', coalesce(ans_privado.rf_nome(f.espaco, f.com), 'alguém'), to_char(f.desde at time zone 'America/Sao_Paulo', 'DD/MM'); end if;
    if f.cliente_id is not null then raise exception 'Está emprestado a um cliente. Registre a volta primeiro.'; end if;
    if f.situacao <> 'ok' then raise exception 'Está marcada como %. Marque como recuperada ou consertada antes.', f.situacao; end if;
  end if;
  if a in ('entrega','transferencia') then
    pe := nullif(p ->> 'pessoa', '')::uuid;
    if a = 'transferencia' and f.com is null then raise exception 'Ela está na empresa: registre a entrega.'; end if;
    if pe is null or pe is not distinct from f.com or not exists (select 1 from public.nexo_membros m where m.espaco = f.espaco and m.usuario = pe) then raise exception 'Escolha quem vai levar.'; end if;
    update public.ans_rf_ferramentas set com = pe, desde = now() where id = f.id;
  elsif a = 'devolucao' then
    if f.com is null then raise exception 'Esta ferramenta já está na empresa.'; end if;
    pe := f.com;
    update public.ans_rf_ferramentas set com = null, desde = null where id = f.id;
  elsif a in ('quebrada','extraviada') then
    pe := f.com; cl := f.cliente_id;
    update public.ans_rf_ferramentas set situacao = a where id = f.id;
  elsif a = 'recuperada' then
    if f.situacao = 'ok' then raise exception 'Ela já está em ordem.'; end if;
    pe := f.com; cl := f.cliente_id;
    update public.ans_rf_ferramentas set situacao = 'ok' where id = f.id;
  elsif a = 'emprestimo' then
    cl := nullif(p ->> 'cliente_id', '')::uuid; dv := nullif(p ->> 'devolver', '')::date;
    if cl is null or not exists (select 1 from public.ans_clientes c where c.id = cl and c.espaco = f.espaco) then raise exception 'Escolha o cliente.'; end if;
    if dv is null or dv < ans_privado.hoje() or dv > ans_privado.hoje() + 730 then raise exception 'Diga até quando o cliente fica com o aparelho.'; end if;
    update public.ans_rf_ferramentas set cliente_id = cl, devolver = dv, desde = now() where id = f.id;
  elsif a = 'retorno_cliente' then
    if f.cliente_id is null then raise exception 'Não está emprestado a nenhum cliente.'; end if;
    cl := f.cliente_id;
    update public.ans_rf_ferramentas set cliente_id = null, devolver = null, desde = null where id = f.id;
  else raise exception 'Ação inválida.'; end if;
  insert into public.ans_rf_ferr_mov (espaco, ferramenta_id, acao, pessoa, cliente_id, por, obs, conferido) values (f.espaco, f.id, a, pe, cl, auth.uid(), o, case when a in ('entrega','transferencia','emprestimo','devolucao','retorno_cliente') then conf end);
  return (select jsonb_build_object('id', x.id, 'com', x.com, 'desde', x.desde, 'situacao', x.situacao, 'devolver', x.devolver) from public.ans_rf_ferramentas x where x.id = f.id);
end $$;

-- não dá para tirar da lista o que está com cliente (o que está com a equipe já era conferido no 36)
create or replace function ans_privado.rf7_ferr_sai() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.ativo and not new.ativo and new.cliente_id is not null then raise exception 'Está emprestado a um cliente. Registre a volta antes de tirar da lista.'; end if;
  return new;
end $$;
drop trigger if exists rf7_ferr_sai on public.ans_rf_ferramentas;
create trigger rf7_ferr_sai before update of ativo on public.ans_rf_ferramentas for each row execute function ans_privado.rf7_ferr_sai();

-- ------------------------------------------------------------ 6) garantia causada pelo cliente vira cobrança
alter table public.ans_rf_garantia_causa add column if not exists cobranca uuid references public.ans_pedidos(id) on delete set null;

create or replace function public.ans_rf_cobranca(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; k public.ans_rf_garantia_causa;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(ans_privado.vejo_pedido(p_pedido), false) then raise exception 'Pedido não encontrado.'; end if;
  select * into k from public.ans_rf_garantia_causa where pedido_id = v.id;
  return jsonb_build_object('causa', k.causa, 'cobra', v.garantia_cobra, 'cobranca', k.cobranca, 'cobranca_numero', (select numero from public.ans_pedidos where id = k.cobranca),
    'pode', coalesce(k.causa = 'cliente' and not v.garantia_cobra and k.cobranca is null and v.etapa <> 'cancelado' and ans_privado.grava(v.espaco) and ans_privado.pode(v.espaco, 'vender'), false));
end $$;

-- p: {valor (mão de obra ou visita), obs}. Serviço aberto: ele mesmo passa a ser cobrado. Já entregue: abre um orçamento com o valor (sem baixar o estoque de novo)
create or replace function public.ans_rf_garantia_cobrar(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); k public.ans_rf_garantia_causa; s text := replace(btrim(coalesce(p ->> 'valor', '')), ',', '.'); val numeric := 0; soma numeric; novo uuid; its jsonb;
  d text := 'Reparo por mau uso (pedido ' || v.numero || ')';
begin
  perform ans_privado.exige(v.espaco, 'vender');
  if v.garantia_de is null then raise exception 'Pedido %: não é um retorno em garantia.', v.numero; end if;
  select * into k from public.ans_rf_garantia_causa where pedido_id = v.id for update;
  if coalesce(k.causa, '') <> 'cliente' then raise exception 'Só dá para cobrar quando a causa marcada é o uso ou cuidado do cliente.'; end if;
  if v.garantia_cobra or k.cobranca is not null then raise exception 'Este retorno já está sendo cobrado.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Este pedido foi cancelado.'; end if;
  if s <> '' then
    if s !~ '^\d{1,7}(\.\d{1,2})?$' then raise exception 'Confira o valor.'; end if;
    val := s::numeric;
  end if;
  if v.etapa <> 'concluido' then
    update public.ans_pedido_itens pi set preco = i.preco from public.ans_itens i where pi.pedido_id = v.id and i.id = pi.item_id and i.tipo = 'produto' and pi.preco = 0 and pi.un is null;
    if val > 0 then insert into public.ans_pedido_itens (espaco, pedido_id, ordem, descricao, qtd, preco) values (v.espaco, v.id, coalesce((select max(ordem) + 1 from public.ans_pedido_itens where pedido_id = v.id), 0), d, 1, val); end if;
    select coalesce(sum(round(qtd * preco, 2)), 0) into soma from public.ans_pedido_itens where pedido_id = v.id;
    if soma <= 0 then raise exception 'Escreva o valor a cobrar.'; end if;
    update public.ans_pedidos set garantia_cobra = true, subtotal = soma, desconto = least(desconto, soma), total = soma - least(desconto, soma) where id = v.id;
    novo := v.id;
  else
    select coalesce(jsonb_agg(jsonb_build_object('descricao', pi.descricao, 'qtd', pi.qtd, 'preco', i.preco) order by pi.ordem), '[]') into its
      from public.ans_pedido_itens pi join public.ans_itens i on i.id = pi.item_id where pi.pedido_id = v.id and i.tipo = 'produto' and pi.preco = 0 and i.preco > 0;
    if val > 0 then its := its || jsonb_build_array(jsonb_build_object('descricao', d, 'qtd', 1, 'preco', val)); end if;
    if jsonb_array_length(its) = 0 then raise exception 'Escreva o valor a cobrar.'; end if;
    novo := public.ans_salvar_pedido(v.espaco, jsonb_build_object('unidade_id', v.unidade_id, 'titulo', left('Cobrança do retorno ' || v.numero || ': mau uso', 160), 'tipo', 'servico', 'etapa', 'orcamento',
      'cliente_id', v.cliente_id, 'objeto', v.objeto, 'descricao', nullif(btrim(coalesce(p ->> 'obs', '')), ''), 'itens', its, 'lista', '[]'::jsonb));
    update public.ans_rf_garantia_causa set cobranca = novo where pedido_id = v.id;
  end if;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Retorno virou cobrança (causa: uso ou cuidado do cliente)' || coalesce('. ' || nullif(btrim(coalesce(p ->> 'obs', '')), ''), '') || '.', 2000));
  return jsonb_build_object('pedido', novo, 'total', (select total from public.ans_pedidos where id = novo));
end $$;

-- ------------------------------------------------------------ permissões
do $$ declare f text; begin
  foreach f in array array['ans_rf_reservas(uuid)','ans_rf_reservar(uuid, jsonb)','ans_rf_reservas_painel(uuid, uuid)','ans_rf_docs(uuid, uuid)','ans_rf_doc_foto(uuid)','ans_rf_doc_salvar(uuid, jsonb)','ans_rf_doc_apagar(uuid)',
    'ans_rf_pmoc_parcial(uuid, date)','ans_rf_gas_aparelho(uuid)','ans_rf_gas_pedido(uuid)','ans_rf_gas_anotar(uuid, jsonb)','ans_rf_gas_apagar(uuid)','ans_rf_cilindro_salvar(uuid, jsonb)','ans_rf_pesar(uuid, jsonb)','ans_rf_cilindros(uuid)',
    'ans_rf_ferramentas(uuid)','ans_rf_ferramenta_mover(uuid, jsonb)','ans_rf_cobranca(uuid)','ans_rf_garantia_cobrar(uuid, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function ans_privado.rf7_ferr_sai() from public, anon, authenticated;
