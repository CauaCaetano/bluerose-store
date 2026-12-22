-- Anshar · dedetização, parte 7 (22/12/2026). Rodar depois do 41. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
--  1. dose por litro e dose máxima do rótulo (quem cadastra é a empresa); calda da aplicação com o produto gasto calculado.
--  2. praga por ambiente com nível em cada visita, e a evolução.
--  3. iscas repostas por ponto e previsão do que levar.
--  4. contrato com N aplicações e valor por filial, cobrado da matriz.
--  5. tempo na aplicação e restrições do local.
--  6. foto do comprovante do Pix recebido na porta; ninguém confirma o próprio recebimento (salvo gestão).
-- Nada daqui é lido direto pelo app: tudo pelas funções.

create table if not exists public.ans_dedet_doses (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  produto_id uuid not null unique references public.ans_dedet_produtos(id) on delete cascade,
  dose numeric(12,3) not null check (dose > 0 and dose <= 1000000), maxima numeric(12,3) check (maxima is null or (maxima > 0 and maxima <= 1000000)),
  atualizado timestamptz not null default now(), por uuid);
create table if not exists public.ans_dedet_calda (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, produto_id uuid not null references public.ans_dedet_produtos(id) on delete cascade,
  litros numeric(10,2) not null check (litros > 0 and litros <= 10000), dose numeric(12,3) not null, maxima numeric(12,3), gasto numeric(14,3) not null,
  unique (pedido_id, produto_id));
create table if not exists public.ans_dedet_focos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  ambiente text not null check (char_length(ambiente) between 1 and 40), praga text not null check (char_length(praga) between 1 and 40),
  nivel int not null check (nivel between 0 and 3), unique (pedido_id, ambiente, praga));
create table if not exists public.ans_dedet_tempo (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null unique references public.ans_pedidos(id) on delete cascade,
  ceu text check (ceu in ('sol','nublado','garoa','chuva')), vento text check (vento in ('calmo','moderado','forte')),
  temperatura numeric(4,1) check (temperatura between 0 and 55), obs text check (char_length(obs) <= 200));
create table if not exists public.ans_dedet_iscas (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, ponto_id uuid not null references public.ans_dedet_pontos(id) on delete cascade,
  qtd int not null check (qtd between 0 and 50), unique (pedido_id, ponto_id));
create table if not exists public.ans_dedet_restricoes (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  cliente_id uuid not null references public.ans_clientes(id) on delete cascade, local_id uuid references public.ans_locais(id) on delete cascade,
  crianca boolean not null default false, animal boolean not null default false, aquario boolean not null default false, alergia boolean not null default false,
  horario text check (char_length(horario) <= 120), obs text check (char_length(obs) <= 400), atualizado timestamptz not null default now(), por uuid);
create unique index if not exists ans_dedet_restricoes_u on public.ans_dedet_restricoes (cliente_id, coalesce(local_id, '00000000-0000-0000-0000-000000000000'::uuid));
create table if not exists public.ans_dedet_contratos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  contrato_id uuid not null unique references public.ans_contratos(id) on delete cascade,
  aplicacoes int not null check (aplicacoes between 1 and 120),
  unidades jsonb not null default '[]' check (jsonb_typeof(unidades) = 'array' and jsonb_array_length(unidades) <= 60), atualizado timestamptz not null default now());
create table if not exists public.ans_dedet_comprovantes (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  recebido_id uuid not null unique references public.ans_dedet_recebidos(id) on delete cascade,
  foto text not null check (char_length(foto) <= 400000 and foto ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$'),
  por uuid, em timestamptz not null default now());

alter table public.ans_dedet_doses enable row level security;
alter table public.ans_dedet_calda enable row level security;
alter table public.ans_dedet_focos enable row level security;
alter table public.ans_dedet_tempo enable row level security;
alter table public.ans_dedet_iscas enable row level security;
alter table public.ans_dedet_restricoes enable row level security;
alter table public.ans_dedet_contratos enable row level security;
alter table public.ans_dedet_comprovantes enable row level security;
revoke all on public.ans_dedet_doses, public.ans_dedet_calda, public.ans_dedet_focos, public.ans_dedet_tempo, public.ans_dedet_iscas,
  public.ans_dedet_restricoes, public.ans_dedet_contratos, public.ans_dedet_comprovantes from public, anon, authenticated;

-- ------------------------------------------------------------ 1. dose do produto
create or replace function public.ans_dedet7_dose(p_produto uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare pr public.ans_dedet_produtos; d numeric; m numeric;
begin
  select * into pr from public.ans_dedet_produtos where id = p_produto; if not found then raise exception 'Produto não encontrado.'; end if;
  perform ans_privado.exige(pr.espaco, 'cadastra');
  d := ans_privado.dd_num(p, 'dose'); m := ans_privado.dd_num(p, 'maxima');
  if d is null then delete from public.ans_dedet_doses where produto_id = pr.id; return; end if;
  if d <= 0 or d > 1000000 or (m is not null and (m <= 0 or m > 1000000)) then raise exception 'Confira a dose.'; end if;
  if m is not null and d > m then raise exception 'A dose de uso está acima da dose máxima do rótulo.'; end if;
  insert into public.ans_dedet_doses (espaco, produto_id, dose, maxima, por) values (pr.espaco, pr.id, d, m, auth.uid())
    on conflict (produto_id) do update set dose = excluded.dose, maxima = excluded.maxima, atualizado = now(), por = auth.uid();
end $$;
create or replace function public.ans_dedet7_doses(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_object_agg(d.produto_id, jsonb_build_object('dose', d.dose, 'maxima', d.maxima)) from public.ans_dedet_doses d where d.espaco = p_espaco), '{}');
end $$;

-- ------------------------------------------------------------ 1, 2, 3 e 5. o que o aplicador anota na visita. Só muda o que veio.
create or replace function public.ans_dedet7_aplic(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; x jsonb; pid uuid; d public.ans_dedet_doses; l numeric; n int; a text; g text; t jsonb; tp numeric; avisos jsonb := '[]';
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Esta aplicação foi cancelada.'; end if;
  if v.etapa = 'concluido' and v.concluido_em < now() - interval '7 days' then raise exception 'Esta aplicação foi concluída há mais de 7 dias e não muda mais.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  if jsonb_typeof(p -> 'calda') = 'array' then
    if jsonb_array_length(p -> 'calda') > 15 then raise exception 'No máximo 15 produtos.'; end if;
    delete from public.ans_dedet_calda where pedido_id = v.id;
    for x in select * from jsonb_array_elements(p -> 'calda') loop
      pid := ans_privado.dd_uuid(x, 'produto_id'); l := ans_privado.dd_num(x, 'litros'); continue when l is null or l = 0;
      if l > 10000 then raise exception 'Confira os litros de calda.'; end if;
      select k.* into d from public.ans_dedet_doses k where k.produto_id = pid and k.espaco = v.espaco;
      if not found then raise exception 'Este produto não tem dose por litro cadastrada.'; end if;
      insert into public.ans_dedet_calda (espaco, pedido_id, produto_id, litros, dose, maxima, gasto) values (v.espaco, v.id, pid, l, d.dose, d.maxima, round(l * d.dose, 3))
        on conflict (pedido_id, produto_id) do update set litros = excluded.litros, dose = excluded.dose, maxima = excluded.maxima, gasto = excluded.gasto;
    end loop;
    -- o que foi anotado como gasto passou do máximo do rótulo para essa calda
    select coalesce(jsonb_agg(format('%s: passou da dose do rótulo para %s L de calda.', q.nome, replace(c.litros::text, '.', ','))), '[]') into avisos
      from public.ans_dedet_calda c join public.ans_dedet_produtos q on q.id = c.produto_id
      left join lateral (select ans_privado.dd_num(y, 'uso') u from public.ans_aplicacoes ap, jsonb_array_elements(ap.produtos) y
        where ap.pedido_id = c.pedido_id and y ->> 'produto_id' = c.produto_id::text and coalesce(y ->> 'uso', '') ~ '^[0-9]+([.,][0-9]+)?$' limit 1) z on true
      where c.pedido_id = v.id and c.maxima is not null and greatest(c.gasto, coalesce(z.u, 0)) > c.litros * c.maxima;
  end if;
  if jsonb_typeof(p -> 'focos') = 'array' then
    if jsonb_array_length(p -> 'focos') > 60 then raise exception 'No máximo 60 linhas de praga por ambiente.'; end if;
    delete from public.ans_dedet_focos where pedido_id = v.id;
    for x in select * from jsonb_array_elements(p -> 'focos') loop
      a := ans_privado.dd_txt(x, 'ambiente', 40); g := ans_privado.dd_txt(x, 'praga', 40); n := ans_privado.dd_num(x, 'nivel')::int;
      continue when a is null or g is null or n is null;
      if n < 0 or n > 3 then raise exception 'Nível de infestação inválido.'; end if;
      insert into public.ans_dedet_focos (espaco, pedido_id, ambiente, praga, nivel) values (v.espaco, v.id, a, g, n)
        on conflict (pedido_id, ambiente, praga) do update set nivel = excluded.nivel;
    end loop;
  end if;
  if jsonb_typeof(p -> 'tempo') = 'object' then
    t := p -> 'tempo'; tp := ans_privado.dd_num(t, 'temperatura');
    if tp > 55 then raise exception 'Confira a temperatura.'; end if;
    insert into public.ans_dedet_tempo (espaco, pedido_id, ceu, vento, temperatura, obs)
      values (v.espaco, v.id, nullif(t ->> 'ceu', ''), nullif(t ->> 'vento', ''), tp, ans_privado.dd_txt(t, 'obs', 200))
      on conflict (pedido_id) do update set ceu = excluded.ceu, vento = excluded.vento, temperatura = excluded.temperatura, obs = excluded.obs;
  end if;
  if jsonb_typeof(p -> 'iscas') = 'array' then
    if jsonb_array_length(p -> 'iscas') > 300 then raise exception 'Pontos demais de uma vez.'; end if;
    for x in select * from jsonb_array_elements(p -> 'iscas') loop
      pid := ans_privado.dd_uuid(x, 'ponto_id');
      if not exists (select 1 from public.ans_dedet_pontos k where k.id = pid and k.espaco = v.espaco and k.cliente_id = v.cliente_id) then raise exception 'Ponto não encontrado.'; end if;
      n := ans_privado.dd_num(x, 'qtd')::int;
      if n is null then delete from public.ans_dedet_iscas where pedido_id = v.id and ponto_id = pid; continue; end if;
      if n > 50 then raise exception 'Confira a quantidade de iscas.'; end if;
      insert into public.ans_dedet_iscas (espaco, pedido_id, ponto_id, qtd) values (v.espaco, v.id, pid, n)
        on conflict (pedido_id, ponto_id) do update set qtd = excluded.qtd;
    end loop;
  end if;
  return jsonb_build_object('avisos', avisos);
end $$;

-- ------------------------------------------------------------ tudo desta parte para uma visita
create or replace function public.ans_dedet7_visita(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; iscas jsonb;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  if not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Aplicação não encontrada.'; end if;
  -- previsão: média do gasto nas 3 últimas visitas de cada ponto (sem quantidade anotada, consumida, trocada ou danificada conta 1)
  with pt as (select k.id, k.codigo, k.setor from public.ans_dedet_pontos k where k.espaco = v.espaco and k.cliente_id = v.cliente_id and k.ativo and k.tipo = 'isca'
      and (v.local_id is null or k.local_id is null or k.local_id = v.local_id)),
  hist as (select pt.id, coalesce(i.qtd, case when s.situacao in ('consumida','trocada','danificada') then 1 else 0 end) q,
        row_number() over (partition by pt.id order by coalesce(o.concluido_em, o.agendado, o.criado) desc) n
      from pt join public.ans_pedidos o on o.cliente_id = v.cliente_id and o.id <> v.id and o.etapa <> 'cancelado'
        left join public.ans_dedet_iscas i on i.pedido_id = o.id and i.ponto_id = pt.id
        left join public.ans_dedet_pontos_visita s on s.pedido_id = o.id and s.ponto_id = pt.id
      where i.id is not null or (s.situacao is not null and s.situacao <> 'sem_acesso')),
  med as (select id, avg(q) m, count(*) c from hist where n <= 3 group by id)
  select jsonb_build_object('levar', coalesce(ceil(sum(med.m)), 0), 'sem_historico', count(*) filter (where med.id is null),
      'pontos', coalesce(jsonb_agg(jsonb_build_object('id', pt.id, 'codigo', pt.codigo, 'setor', pt.setor, 'media', round(med.m, 1), 'visitas', coalesce(med.c, 0),
        'qtd', (select i.qtd from public.ans_dedet_iscas i where i.pedido_id = v.id and i.ponto_id = pt.id)) order by pt.setor, char_length(pt.codigo), pt.codigo), '[]'))
    into iscas from pt left join med on med.id = pt.id;
  return jsonb_build_object(
    'focos', coalesce((select jsonb_agg(jsonb_build_object('ambiente', f.ambiente, 'praga', f.praga, 'nivel', f.nivel) order by f.ambiente, f.praga) from public.ans_dedet_focos f where f.pedido_id = v.id), '[]'),
    'evolucao', coalesce((select jsonb_agg(jsonb_build_object('pedido', o.id, 'quando', o.q, 'ambiente', f.ambiente, 'praga', f.praga, 'nivel', f.nivel) order by o.q, f.ambiente, f.praga)
      from (select x.id, coalesce(x.concluido_em, x.agendado, x.criado) q from public.ans_pedidos x
          where x.espaco = v.espaco and x.cliente_id = v.cliente_id and x.local_id is not distinct from v.local_id and x.etapa <> 'cancelado'
            and ans_privado.na_unidade(x.espaco, x.unidade_id) and coalesce(x.concluido_em, x.agendado, x.criado) <= coalesce(v.concluido_em, v.agendado, now())
            and exists (select 1 from public.ans_dedet_focos k where k.pedido_id = x.id)
          order by 2 desc limit 6) o join public.ans_dedet_focos f on f.pedido_id = o.id), '[]'),
    'tempo', (select jsonb_build_object('ceu', t.ceu, 'vento', t.vento, 'temperatura', t.temperatura, 'obs', t.obs) from public.ans_dedet_tempo t where t.pedido_id = v.id),
    'calda', coalesce((select jsonb_agg(jsonb_build_object('produto_id', c.produto_id, 'produto', q.nome, 'un', q.un_uso, 'litros', c.litros, 'dose', c.dose, 'maxima', c.maxima, 'gasto', c.gasto) order by q.nome)
      from public.ans_dedet_calda c join public.ans_dedet_produtos q on q.id = c.produto_id where c.pedido_id = v.id), '[]'),
    -- a restrição do endereço da visita e a do cliente inteiro
    'restricoes', coalesce((select jsonb_agg(to_jsonb(r) - 'espaco' - 'por' order by r.local_id nulls first) from public.ans_dedet_restricoes r
      where r.espaco = v.espaco and r.cliente_id = v.cliente_id and (r.local_id is null or r.local_id = v.local_id)), '[]'),
    'iscas', iscas,
    'recebidos', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'valor', r.valor, 'forma', r.forma, 'situacao', r.situacao,
        'foto', exists (select 1 from public.ans_dedet_comprovantes c where c.recebido_id = r.id)) order by r.recebido_em)
      from public.ans_dedet_recebidos r where r.pedido_id = v.id and r.situacao <> 'desfeito'
        and (r.recebido_por = auth.uid() or coalesce(ans_privado.pode(v.espaco, 'receber'), false))), '[]'));
end $$;

-- ------------------------------------------------------------ 5. restrições do local (o escritório cadastra)
create or replace function public.ans_dedet7_restricao(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare c uuid := ans_privado.dd_uuid(p, 'cliente_id'); l uuid := ans_privado.dd_uuid(p, 'local_id');
  cr boolean := coalesce((p ->> 'crianca')::boolean, false); an boolean := coalesce((p ->> 'animal')::boolean, false);
  aq boolean := coalesce((p ->> 'aquario')::boolean, false); al boolean := coalesce((p ->> 'alergia')::boolean, false);
  h text := ans_privado.dd_txt(p, 'horario', 120); o text := ans_privado.dd_txt(p, 'obs', 400);
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if not exists (select 1 from public.ans_clientes x where x.id = c and x.espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
  if l is not null and not exists (select 1 from public.ans_locais x where x.id = l and x.espaco = p_espaco and x.cliente_id = c) then raise exception 'Endereço não encontrado.'; end if;
  delete from public.ans_dedet_restricoes where cliente_id = c and local_id is not distinct from l;
  if cr or an or aq or al or h is not null or o is not null then
    insert into public.ans_dedet_restricoes (espaco, cliente_id, local_id, crianca, animal, aquario, alergia, horario, obs, por) values (p_espaco, c, l, cr, an, aq, al, h, o, auth.uid());
  end if;
end $$;

-- ------------------------------------------------------------ 4. contrato: N aplicações e valor por filial, cobrado da matriz (o cliente do contrato)
create or replace function public.ans_dedet7_contratos(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco) and ans_privado.pode(p_espaco, 'receber'), false) then raise exception 'O seu cargo não permite ver os valores dos contratos.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'numero', c.numero, 'titulo', c.titulo, 'cliente', k.nome, 'valor', c.valor, 'dia', c.dia_cobranca,
      'aplicacoes', d.aplicacoes, 'unidades', coalesce(d.unidades, '[]'),
      'feitas', (select count(*) from public.ans_pedidos p where p.contrato_id = c.id and p.etapa = 'concluido'),
      'locais', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'nome', l.nome) order by l.nome) from public.ans_locais l where l.cliente_id = c.cliente_id and l.ativo), '[]')) order by k.nome, c.numero)
    from public.ans_contratos c join public.ans_clientes k on k.id = c.cliente_id left join public.ans_dedet_contratos d on d.contrato_id = c.id
    where c.espaco = p_espaco and c.situacao = 'ativo' and ans_privado.na_unidade(c.espaco, c.unidade_id)), '[]');
end $$;
create or replace function public.ans_dedet7_contrato(p_contrato uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.ans_contratos; n int; x jsonb; l public.ans_locais; pr numeric; u jsonb := '[]'; total numeric := 0; f uuid;
begin
  select * into c from public.ans_contratos where id = p_contrato for update; if not found then raise exception 'Contrato não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'vender'); perform ans_privado.exige(c.espaco, 'receber');
  if not coalesce(ans_privado.na_unidade(c.espaco, c.unidade_id), false) then raise exception 'Contrato não encontrado.'; end if;
  if c.situacao <> 'ativo' then raise exception 'Este contrato está encerrado.'; end if;
  n := ans_privado.dd_num(p, 'aplicacoes')::int;
  if n is null or n < 1 or n > 120 then raise exception 'Diga quantas aplicações o contrato tem (de 1 a 120).'; end if;
  if jsonb_typeof(p -> 'unidades') = 'array' then for x in select * from jsonb_array_elements(p -> 'unidades') loop
    pr := round(ans_privado.dd_num(x, 'preco'), 2); continue when pr is null or pr = 0;
    select * into l from public.ans_locais where id = ans_privado.dd_uuid(x, 'local_id') and espaco = c.espaco and cliente_id = c.cliente_id;
    if not found then raise exception 'Esta filial não é deste cliente.'; end if;
    if exists (select 1 from jsonb_array_elements(u) y where y ->> 'local_id' = l.id::text) then raise exception 'Filial repetida.'; end if;
    if pr > 1000000 then raise exception 'Confira o valor.'; end if;
    u := u || jsonb_build_object('local_id', l.id, 'nome', l.nome, 'preco', pr); total := total + pr;
  end loop; end if;
  insert into public.ans_dedet_contratos (espaco, contrato_id, aplicacoes, unidades) values (c.espaco, c.id, n, u)
    on conflict (contrato_id) do update set aplicacoes = excluded.aplicacoes, unidades = excluded.unidades, atualizado = now();
  -- com valor por filial, a mensalidade do contrato passa a ser a soma; o que já venceu ou foi pago não muda
  if total > 0 and total <> c.valor then
    update public.ans_contratos set valor = total where id = c.id returning * into c;
    f := ans_privado.fixo_contrato(c);
    update public.ans_contratos set fixo_id = f where id = c.id;
    update public.ans_lancamentos set valor = total where f is not null and fixo_id = f and pago_em is null and vencimento >= ans_privado.hoje();
  end if;
  return jsonb_build_object('valor', c.valor);
end $$;

-- ------------------------------------------------------------ 6. comprovante do Pix
create or replace function public.ans_dedet7_comprovante(p_recebido uuid, p_foto text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_recebidos;
begin
  select * into r from public.ans_dedet_recebidos where id = p_recebido for update; if not found then raise exception 'Recebimento não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'mover');
  if not coalesce(ans_privado.vejo_pedido(r.pedido_id) and (r.recebido_por = auth.uid() or ans_privado.pode(r.espaco, 'receber')), false) then raise exception 'Recebimento não encontrado.'; end if;
  if r.situacao <> 'conferir' then raise exception 'O escritório já respondeu este recebimento.'; end if;
  if r.forma <> 'pix' then raise exception 'O comprovante é só para Pix.'; end if;
  if p_foto is null or char_length(p_foto) > 400000 or p_foto !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' then raise exception 'Mande uma foto do comprovante (ela ficou grande demais ou não é imagem).'; end if;
  insert into public.ans_dedet_comprovantes (espaco, recebido_id, foto, por) values (r.espaco, r.id, p_foto, auth.uid())
    on conflict (recebido_id) do update set foto = excluded.foto, por = excluded.por, em = now();
end $$;
create or replace function public.ans_dedet7_comprovante_ver(p_recebido uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare r public.ans_dedet_recebidos;
begin
  select * into r from public.ans_dedet_recebidos where id = p_recebido; if not found then raise exception 'Recebimento não encontrado.'; end if;
  if not coalesce(nexo_privado.sou_membro(r.espaco) and ans_privado.vejo_pedido(r.pedido_id) and (r.recebido_por = auth.uid() or ans_privado.pode(r.espaco, 'receber')), false) then raise exception 'Recebimento não encontrado.'; end if;
  return (select c.foto from public.ans_dedet_comprovantes c where c.recebido_id = r.id);
end $$;
create or replace function public.ans_dedet7_comprovantes(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco) and ans_privado.pode(p_espaco, 'receber'), false) then raise exception 'O seu cargo não permite ver os recebimentos.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'numero', o.numero, 'cliente', k.nome, 'valor', r.valor, 'quando', r.recebido_em,
      'por', ans_privado.nome_de(p_espaco, r.recebido_por), 'meu', r.recebido_por = auth.uid() and not coalesce(ans_privado.pode(p_espaco, 'gestao'), false)) order by r.recebido_em)
    from public.ans_dedet_recebidos r join public.ans_dedet_comprovantes c on c.recebido_id = r.id join public.ans_pedidos o on o.id = r.pedido_id left join public.ans_clientes k on k.id = o.cliente_id
    where r.espaco = p_espaco and r.situacao = 'conferir' and ans_privado.vejo_pedido(r.pedido_id)), '[]');
end $$;

-- conferir (parte do 38) + ninguém confirma o que ele mesmo recebeu, salvo a gestão
create or replace function public.ans_dedet_conferir(p_id uuid, p_ok boolean, p_obs text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_recebidos; l uuid;
begin
  select * into r from public.ans_dedet_recebidos where id = p_id for update; if not found then raise exception 'Recebimento não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'receber');
  if not ans_privado.vejo_pedido(r.pedido_id) then raise exception 'Recebimento não encontrado.'; end if;
  if r.recebido_por = auth.uid() and not coalesce(ans_privado.pode(r.espaco, 'gestao'), false) then raise exception 'Quem recebeu não confirma o próprio recebimento: peça para a gestão.'; end if;
  if r.situacao = 'conferido' then raise exception 'Este recebimento já foi conferido.'; end if;
  if r.situacao = 'desfeito' then raise exception 'Este recebimento foi desfeito.'; end if;
  if r.decisao is not null then raise exception 'A diferença deste recebimento já foi decidida.'; end if;
  if coalesce(p_ok, false) then
    l := public.ans_receber(r.pedido_id, r.valor, r.forma, null);
    update public.ans_lancamentos set recebido_por = r.recebido_por where id = l; -- entra na parte do aplicador no fechamento do dia
    update public.ans_dedet_recebidos set situacao = 'conferido', conferido_por = auth.uid(), conferido_em = now(), conferido_obs = nullif(left(btrim(p_obs), 200), ''), lancamento_id = l where id = r.id;
  else
    if char_length(btrim(coalesce(p_obs, ''))) < 3 then raise exception 'Escreva o que não bateu.'; end if;
    update public.ans_dedet_recebidos set situacao = 'nao_bateu', conferido_por = auth.uid(), conferido_em = now(), conferido_obs = left(btrim(p_obs), 200) where id = r.id;
  end if;
  return (select to_jsonb(x) - 'espaco' from public.ans_dedet_recebidos x where x.id = r.id);
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and (p.proname like 'ans\_dedet7\_%' or p.proname = 'ans_dedet_conferir') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    execute format('grant execute on function %s to authenticated', f.s);
  end loop;
end $$;
