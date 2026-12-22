-- Anshar · dedetização, parte 8 (22/12/2026). Rodar depois do 42 (e do 43). Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
--  1. lote do começo ao fim (fornecedor, entrada, onde está, em quem foi usado).  2. lote vencendo; o banco recusa aplicar lote vencido.
--  3. método e carro de cada produto, quem foi junto e o EPI de cada um.          4. pasta para a vigilância.
--  5. cliente ausente: foto, motivo e confirmação por link.                        7. licença em renovação: protocolo e comprovante de serviço.
--  9. indicadores por aplicador.  10. embalagens vazias.  11. retornos por bairro, marcados de uma vez.
-- (6, não realizado, usa a ans_nao_concluiu e a ans_anexar de sempre; 8, garantia por praga, é a do 27.)
-- Redefine ans_privado.g6_ddlote_carro (do 35): respeita o carro escolhido para cada produto. Nada daqui é lido direto pelo app.

alter table public.ans_config add column if not exists dd8_protocolo text check (char_length(dd8_protocolo) <= 60),
  add column if not exists dd8_protocolo_data date,
  add column if not exists dd8_janela int not null default 7 check (dd8_janela between 0 and 60);

-- o arquivo do protocolo fica fora da ans_config, que todo mundo da empresa baixa ao abrir o sistema
create table if not exists public.ans_dedet8_licenca (
  espaco uuid primary key references public.nexo_espacos(id) on delete cascade, arquivo text not null check (char_length(arquivo) <= 4200000));
create table if not exists public.ans_dedet8_lote (
  lote_id uuid primary key references public.ans_dedet_lotes(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  fornecedor text check (char_length(fornecedor) <= 80), entrada date, nota text check (char_length(nota) <= 40));
create table if not exists public.ans_dedet8_uso (
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, produto_id uuid not null references public.ans_dedet_produtos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade, metodo text check (char_length(metodo) <= 80),
  local_id uuid references public.ans_est_locais(id) on delete set null, deposito boolean not null default false, primary key (pedido_id, produto_id));
create table if not exists public.ans_dedet8_equipe (
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, pessoa uuid not null,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  epi jsonb not null default '[]' check (jsonb_typeof(epi) = 'array' and jsonb_array_length(epi) <= 8), confirmado_em timestamptz, primary key (pedido_id, pessoa));
create table if not exists public.ans_dedet8_ausencia (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  motivo text not null check (char_length(motivo) between 3 and 300),
  foto text not null check (char_length(foto) <= 400000 and foto ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$'),
  token uuid not null unique default gen_random_uuid(), por uuid, em timestamptz not null default now(),
  respondido_em timestamptz, respondeu text check (char_length(respondeu) <= 80), confirmou boolean, obs text check (char_length(obs) <= 400));
create table if not exists public.ans_dedet8_vazias (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  produto_id uuid not null references public.ans_dedet_produtos(id) on delete cascade, lote_id uuid references public.ans_dedet_lotes(id) on delete set null,
  qtd int not null check (qtd between 1 and 10000), lavada boolean not null default false, onde text check (char_length(onde) <= 80),
  devolvida_em date, devolvida_onde text check (char_length(devolvida_onde) <= 120), comprovante text check (char_length(comprovante) <= 4200000),
  por uuid, criado timestamptz not null default now());
create index if not exists ans_dedet8_vazias_e on public.ans_dedet8_vazias (espaco, criado desc);

alter table public.ans_dedet8_licenca enable row level security;
alter table public.ans_dedet8_lote enable row level security;
alter table public.ans_dedet8_uso enable row level security;
alter table public.ans_dedet8_equipe enable row level security;
alter table public.ans_dedet8_ausencia enable row level security;
alter table public.ans_dedet8_vazias enable row level security;
revoke all on public.ans_dedet8_licenca, public.ans_dedet8_lote, public.ans_dedet8_uso, public.ans_dedet8_equipe, public.ans_dedet8_ausencia, public.ans_dedet8_vazias from public, anon, authenticated;

-- ------------------------------------------------------------ 2. o banco recusa lote vencido (só o lote que está entrando agora; o que já estava gravado não muda)
create or replace function ans_privado.dd8_lote_vencido() returns trigger language plpgsql security definer set search_path = '' as $$
declare dia date; x record;
begin
  select (coalesce(new.inicio, p.concluido_em, now()) at time zone 'America/Sao_Paulo')::date into dia from public.ans_pedidos p where p.id = new.pedido_id;
  select l.lote, l.validade, d.nome into x from jsonb_array_elements(new.produtos) y
    join public.ans_dedet_lotes l on l.id::text = y ->> 'lote_id' and l.espaco = new.espaco join public.ans_dedet_produtos d on d.id = l.produto_id
    where l.validade < dia and (tg_op = 'INSERT' or not exists (select 1 from jsonb_array_elements(old.produtos) z where z ->> 'lote_id' = l.id::text)) limit 1;
  if found then raise exception 'O lote % de % venceu em %. Não pode ser aplicado: escolha outro lote.', x.lote, x.nome, to_char(x.validade, 'DD/MM/YYYY'); end if;
  return new;
end $$;
drop trigger if exists dd8_lote_vencido on public.ans_aplicacoes;
create trigger dd8_lote_vencido before insert or update of produtos on public.ans_aplicacoes for each row execute function ans_privado.dd8_lote_vencido();

-- ------------------------------------------------------------ 3. a baixa do carro (troca a do 35): sai do carro escolhido para o produto; sem escolha, do carro de quem é responsável
create or replace function ans_privado.g6_ddlote_carro() returns trigger language plpgsql security definer set search_path = '' as $$
declare k text; d numeric; car uuid; padrao uuid; tira numeric; r record; resto numeric; resp uuid; un uuid; tot numeric; u public.ans_dedet8_uso;
begin
  if new.baixa_lotes is not distinct from old.baixa_lotes then return null; end if;
  select p.responsavel, p.unidade_id into resp, un from public.ans_pedidos p where p.id = new.pedido_id;
  padrao := coalesce(ans_privado.g6_carro(new.espaco, resp, un), ans_privado.g6_carro(new.espaco, resp, null));
  for k in select jsonb_object_keys(coalesce(new.baixa_lotes, '{}')) union select jsonb_object_keys(coalesce(old.baixa_lotes, '{}')) loop
    d := coalesce((new.baixa_lotes ->> k)::numeric, 0) - coalesce((old.baixa_lotes ->> k)::numeric, 0);
    select x.* into u from public.ans_dedet8_uso x join public.ans_dedet_lotes l on l.produto_id = x.produto_id where x.pedido_id = new.pedido_id and l.id = k::uuid;
    car := case when not found then padrao when u.deposito then null else coalesce(u.local_id, padrao) end;
    if d > 0 and car is not null then
      tira := least(coalesce((select z.qtd from public.ans_est_local_ddlotes z where z.local_id = car and z.lote_id = k::uuid), 0), d);
      if tira > 0 then
        update public.ans_est_local_ddlotes set qtd = qtd - tira where local_id = car and lote_id = k::uuid;
        insert into public.ans_est_local_movs (espaco, local_id, dd_lote_id, tipo, qtd, pedido_id, obs) values (new.espaco, car, k::uuid, 'baixa_os', -tira, new.pedido_id, 'Produto usado na aplicação');
      end if;
    elsif d < 0 then
      resto := -d;
      for r in select m.local_id, -sum(m.qtd) q from public.ans_est_local_movs m where m.pedido_id = new.pedido_id and m.dd_lote_id = k::uuid and m.tipo in ('baixa_os','volta_os') group by m.local_id having -sum(m.qtd) > 0 loop
        exit when resto <= 0; tira := least(r.q, resto);
        update public.ans_est_local_ddlotes set qtd = qtd + tira where local_id = r.local_id and lote_id = k::uuid;
        insert into public.ans_est_local_movs (espaco, local_id, dd_lote_id, tipo, qtd, pedido_id, obs) values (new.espaco, r.local_id, k::uuid, 'volta_os', tira, new.pedido_id, 'Acerto do que foi usado');
        resto := resto - tira;
      end loop;
    end if;
    -- o carro nunca fica com mais do que o lote tem
    select coalesce(l.saldo, l.qtd) into tot from public.ans_dedet_lotes l where l.id = k::uuid;
    if tot is not null then
      resto := coalesce((select sum(z.qtd) from public.ans_est_local_ddlotes z where z.lote_id = k::uuid), 0) - greatest(tot, 0);
      for r in select z.local_id, z.qtd from public.ans_est_local_ddlotes z where z.lote_id = k::uuid and z.qtd > 0 order by z.qtd desc loop
        exit when resto <= 0; tira := least(r.qtd, resto); update public.ans_est_local_ddlotes set qtd = qtd - tira where local_id = r.local_id and lote_id = k::uuid; resto := resto - tira;
      end loop;
    end if;
  end loop;
  return null;
end $$;

-- ------------------------------------------------------------ 1 e 2. lotes: fornecedor, onde está, onde foi usado
create or replace function ans_privado.dd8_escritorio(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(nexo_privado.sou_membro(e) and (ans_privado.pode(e, 'vertudo') or ans_privado.pode(e, 'estoque')), false) $$;
create or replace function ans_privado.dd8_carros(lt uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'pessoa', case when c.usuario is not null then ans_privado.nome_de(c.espaco, c.usuario) end, 'meu', coalesce(c.usuario = auth.uid(), false), 'qtd', z.qtd) order by c.nome), '[]')
  from public.ans_est_local_ddlotes z join public.ans_est_locais c on c.id = z.local_id where z.lote_id = lt and z.qtd > 0 $$;

create or replace function public.ans_dedet8_lotes(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not ans_privado.dd8_escritorio(p_espaco) then raise exception 'O seu cargo não permite ver os lotes.'; end if;
  return coalesce((select jsonb_agg(z.j order by z.acabou, z.validade nulls last, z.nome) from (
    select d.nome, l.validade, coalesce(coalesce(l.saldo, l.qtd) <= 0, false) acabou,
      jsonb_build_object('id', l.id, 'produto', d.nome, 'un', d.un_uso, 'lote', l.lote, 'validade', l.validade, 'qtd', l.qtd, 'saldo', coalesce(l.saldo, l.qtd), 'ativo', l.ativo,
        'fornecedor', i.fornecedor, 'entrada', coalesce(i.entrada, (l.criado at time zone 'America/Sao_Paulo')::date), 'nota', i.nota,
        'carros', ans_privado.dd8_carros(l.id),
        'usos', coalesce((select jsonb_agg(u.j order by u.quando desc) from (
            select coalesce(a.inicio, p.concluido_em, p.agendado) quando, jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'cliente', c.nome, 'quando', coalesce(a.inicio, p.concluido_em, p.agendado),
                'etapa', p.etapa, 'uso', (select sum(ans_privado.dd_num(y, 'uso')) from jsonb_array_elements(a.produtos) y where y ->> 'lote_id' = l.id::text),
                'aplicador', ans_privado.nome_de(p_espaco, p.responsavel)) j
            from public.ans_aplicacoes a join public.ans_pedidos p on p.id = a.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
            where a.espaco = p_espaco and p.etapa <> 'cancelado' and a.produtos @> jsonb_build_array(jsonb_build_object('lote_id', l.id)) and ans_privado.vejo_pedido(p.id)
            order by 1 desc nulls last limit 100) u), '[]')) j
    from public.ans_dedet_lotes l join public.ans_dedet_produtos d on d.id = l.produto_id left join public.ans_dedet8_lote i on i.lote_id = l.id
    where l.espaco = p_espaco order by l.criado desc limit 300) z), '[]');
end $$;

create or replace function public.ans_dedet8_lote_info(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare l uuid := ans_privado.dd_uuid(p, 'lote_id');
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if not exists (select 1 from public.ans_dedet_lotes x where x.id = l and x.espaco = p_espaco) then raise exception 'Lote não encontrado.'; end if;
  insert into public.ans_dedet8_lote (lote_id, espaco, fornecedor, entrada, nota) values (l, p_espaco, ans_privado.dd_txt(p, 'fornecedor', 80), ans_privado.dd_data(p, 'entrada'), ans_privado.dd_txt(p, 'nota', 40))
    on conflict (lote_id) do update set fornecedor = excluded.fornecedor, entrada = excluded.entrada, nota = excluded.nota;
end $$;

-- o aplicador vê só o que está no carro dele
create or replace function public.ans_dedet8_vencendo(p_espaco uuid, p_dias int default 90) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare tudo boolean; h date := ans_privado.hoje();
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  tudo := ans_privado.dd8_escritorio(p_espaco);
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'produto', d.nome, 'un', d.un_uso, 'lote', l.lote, 'validade', l.validade, 'dias', l.validade - h,
      'saldo', case when tudo then coalesce(l.saldo, l.qtd) end, 'carros', case when tudo then ans_privado.dd8_carros(l.id)
        else (select jsonb_agg(x) from jsonb_array_elements(ans_privado.dd8_carros(l.id)) x where (x ->> 'meu')::boolean) end) order by l.validade, d.nome)
    from public.ans_dedet_lotes l join public.ans_dedet_produtos d on d.id = l.produto_id
    where l.espaco = p_espaco and l.ativo and l.validade <= h + least(greatest(coalesce(p_dias, 90), 0), 365) and coalesce(coalesce(l.saldo, l.qtd) > 0, true)
      and (tudo or exists (select 1 from public.ans_est_local_ddlotes z join public.ans_est_locais c on c.id = z.local_id where z.lote_id = l.id and z.qtd > 0 and c.usuario = auth.uid()))), '[]');
end $$;

-- ------------------------------------------------------------ 3. método e carro de cada produto; quem foi junto
create or replace function ans_privado.dd8_epi_pede(p uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(distinct e.x), '[]') from public.ans_aplicacoes a, jsonb_array_elements(a.produtos) y
    join public.ans_dedet_produtos d on d.id::text = y ->> 'produto_id', jsonb_array_elements_text(d.epi) e(x)
  where a.pedido_id = p and d.espaco = a.espaco $$;

create or replace function public.ans_dedet8_aplic(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; x jsonb; pid uuid; lc uuid; dep boolean; u uuid; q uuid[] := '{}';
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Esta aplicação foi cancelada.'; end if;
  if v.etapa = 'concluido' and v.concluido_em < now() - interval '7 days' then raise exception 'Esta aplicação foi concluída há mais de 7 dias e não muda mais.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  if jsonb_typeof(p -> 'produtos') = 'array' then
    if jsonb_array_length(p -> 'produtos') > 15 then raise exception 'No máximo 15 produtos.'; end if;
    for x in select * from jsonb_array_elements(p -> 'produtos') loop
      pid := ans_privado.dd_uuid(x, 'produto_id'); continue when pid is null;
      if not exists (select 1 from public.ans_dedet_produtos d where d.id = pid and d.espaco = v.espaco) then raise exception 'Produto não encontrado.'; end if;
      dep := coalesce(x ->> 'local', '') = 'deposito'; lc := case when dep then null else ans_privado.dd_uuid(x, 'local') end;
      if v.etapa = 'concluido' then lc := null; dep := false; end if; -- o material já saiu: depois de concluída só o método muda
      if lc is not null and not exists (select 1 from public.ans_est_locais c where c.id = lc and c.espaco = v.espaco and c.ativo) then raise exception 'Carro não encontrado.'; end if;
      insert into public.ans_dedet8_uso (pedido_id, produto_id, espaco, metodo, local_id, deposito) values (v.id, pid, v.espaco, ans_privado.dd_txt(x, 'metodo', 80), lc, dep)
        on conflict (pedido_id, produto_id) do update set metodo = excluded.metodo,
          local_id = case when v.etapa = 'concluido' then public.ans_dedet8_uso.local_id else excluded.local_id end, deposito = case when v.etapa = 'concluido' then public.ans_dedet8_uso.deposito else excluded.deposito end;
    end loop;
  end if;
  if jsonb_typeof(p -> 'equipe') = 'array' then
    if jsonb_array_length(p -> 'equipe') > 10 then raise exception 'No máximo 10 pessoas junto.'; end if;
    for x in select * from jsonb_array_elements(p -> 'equipe') loop
      u := ans_privado.dd_uuid(jsonb_build_object('u', x #>> '{}'), 'u'); continue when u is null or u is not distinct from v.responsavel;
      if not exists (select 1 from public.nexo_membros m where m.espaco = v.espaco and m.usuario = u) then raise exception 'Essa pessoa não está na equipe.'; end if;
      q := q || u;
      insert into public.ans_dedet8_equipe (pedido_id, pessoa, espaco) values (v.id, u, v.espaco) on conflict (pedido_id, pessoa) do nothing;
    end loop;
    delete from public.ans_dedet8_equipe e where e.pedido_id = v.id and not e.pessoa = any(q);
  end if;
end $$;

-- cada um confirma o próprio EPI, no próprio acesso
create or replace function public.ans_dedet8_meu_epi(p_pedido uuid, p_itens jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare e public.ans_dedet8_equipe; it jsonb := ans_privado.dd6_epis(p_itens); falta text;
begin
  select * into e from public.ans_dedet8_equipe where pedido_id = p_pedido and pessoa = auth.uid(); if not found then raise exception 'Você não está nesta aplicação.'; end if;
  perform ans_privado.exige(e.espaco, 'mover');
  select string_agg(case x when 'luva' then 'luvas' when 'mascara' then 'máscara' when 'oculos' then 'óculos' when 'macacao' then 'macacão' when 'bota' then 'botas' else 'kit de emergência' end, ', ')
    into falta from jsonb_array_elements_text(ans_privado.dd8_epi_pede(p_pedido)) x where not it ? x;
  if falta is not null then raise exception 'Falta confirmar: %.', falta; end if;
  if jsonb_array_length(it) = 0 then raise exception 'Marque o EPI que você está usando.'; end if;
  update public.ans_dedet8_equipe set epi = it, confirmado_em = now() where pedido_id = e.pedido_id and pessoa = e.pessoa;
end $$;
create or replace function public.ans_dedet8_minhas(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('pedido', p.id, 'numero', p.numero, 'cliente', c.nome, 'quando', p.agendado, 'com', ans_privado.nome_de(p_espaco, p.responsavel), 'pede', ans_privado.dd8_epi_pede(p.id)) order by p.agendado)
    from public.ans_dedet8_equipe e join public.ans_pedidos p on p.id = e.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
    where e.espaco = p_espaco and e.pessoa = auth.uid() and e.confirmado_em is null and p.etapa <> 'cancelado' and ans_privado.na_unidade(p.espaco, p.unidade_id)
      and (coalesce(p.agendado, p.criado) at time zone 'America/Sao_Paulo')::date between ans_privado.hoje() - 1 and ans_privado.hoje() + 1), '[]');
end $$;

-- tudo desta parte para uma visita
create or replace function public.ans_dedet8_visita(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; cf public.ans_config;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Aplicação não encontrada.'; end if;
  select * into cf from public.ans_config where espaco = v.espaco;
  return jsonb_build_object(
    'produtos', coalesce((select jsonb_agg(jsonb_build_object('produto_id', y ->> 'produto_id', 'nome', y ->> 'nome', 'lote', y ->> 'lote', 'qtd', y ->> 'qtd')) from public.ans_aplicacoes a, jsonb_array_elements(a.produtos) y where a.pedido_id = v.id and y ? 'produto_id'), '[]'),
    'usos', coalesce((select jsonb_agg(jsonb_build_object('produto_id', u.produto_id, 'produto', d.nome, 'metodo', u.metodo, 'local', case when u.deposito then 'deposito' else u.local_id::text end,
        'local_nome', case when u.deposito then 'Depósito' else (select c.nome from public.ans_est_locais c where c.id = u.local_id) end) order by d.nome)
      from public.ans_dedet8_uso u join public.ans_dedet_produtos d on d.id = u.produto_id where u.pedido_id = v.id), '[]'),
    'equipe', coalesce((select jsonb_agg(jsonb_build_object('pessoa', e.pessoa, 'nome', ans_privado.nome_de(v.espaco, e.pessoa), 'confirmado_em', e.confirmado_em, 'epi', e.epi) order by ans_privado.nome_de(v.espaco, e.pessoa))
      from public.ans_dedet8_equipe e where e.pedido_id = v.id), '[]'),
    'pede', ans_privado.dd8_epi_pede(v.id),
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('id', m.usuario, 'nome', ans_privado.nome_de(v.espaco, m.usuario)) order by ans_privado.nome_de(v.espaco, m.usuario))
      from public.nexo_membros m where m.espaco = v.espaco and m.usuario is distinct from v.responsavel), '[]'),
    'carros', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'do_aplicador', coalesce(c.usuario = v.responsavel, false)) order by c.nome) from public.ans_est_locais c where c.espaco = v.espaco and c.unidade_id = v.unidade_id and c.ativo), '[]'),
    'ausencia', (select jsonb_build_object('motivo', a.motivo, 'foto', a.foto, 'em', a.em, 'token', a.token, 'respondido_em', a.respondido_em, 'respondeu', a.respondeu, 'confirmou', a.confirmou, 'obs', a.obs, 'por', ans_privado.nome_de(v.espaco, a.por))
      from public.ans_dedet8_ausencia a where a.pedido_id = v.id),
    'assinado', coalesce((select e.assinatura is not null from public.ans_dedet_execucao e where e.pedido_id = v.id), false),
    'comprovante', coalesce(cf.dd8_protocolo is not null and v.etapa in ('pronto','concluido') and exists (select 1 from public.ans_aplicacoes a where a.pedido_id = v.id)
      and (cf.licenca_validade is null or cf.licenca_validade < (coalesce(v.concluido_em, now()) at time zone 'America/Sao_Paulo')::date), false));
end $$;

-- ------------------------------------------------------------ 5. cliente ausente: foto e motivo; o cliente confirma depois pelo link
create or replace function public.ans_dedet8_ausente(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; m text := ans_privado.dd_txt(p, 'motivo', 300); f text := p ->> 'foto'; t uuid;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if v.etapa in ('orcamento','cancelado') then raise exception 'Esta aplicação não está em andamento.'; end if;
  if exists (select 1 from public.ans_dedet_execucao e where e.pedido_id = v.id and e.assinatura is not null) then raise exception 'Esta aplicação já tem a assinatura do cliente.'; end if;
  if m is null or char_length(m) < 3 then raise exception 'Escreva por que o cliente não assinou.'; end if;
  if f is null or char_length(f) > 400000 or f !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' then raise exception 'Tire uma foto do local (ela ficou grande demais ou não é imagem).'; end if;
  if exists (select 1 from public.ans_dedet8_ausencia a where a.pedido_id = v.id and a.respondido_em is not null) then raise exception 'O cliente já respondeu: não muda mais.'; end if;
  insert into public.ans_dedet8_ausencia (pedido_id, espaco, motivo, foto, por) values (v.id, v.espaco, m, f, auth.uid())
    on conflict (pedido_id) do update set motivo = excluded.motivo, foto = excluded.foto, por = excluded.por, em = now() returning token into t;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Serviço feito sem assinatura do cliente: ' || m, 300));
  return t;
end $$;
-- página pública do link: só o mínimo (empresa, número, dia e serviço). Sem endereço, sem foto, sem valor, sem nome de ninguém.
create or replace function public.ans_dedet8_confirmar_ver(p_token uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('empresa', cf.nome, 'telefone', cf.telefone, 'numero', p.numero, 'titulo', p.titulo, 'data', a.em, 'motivo', a.motivo,
      'respondido_em', a.respondido_em, 'confirmou', a.confirmou, 'expirou', a.respondido_em is null and a.em < now() - interval '60 days')
  from public.ans_dedet8_ausencia a join public.ans_pedidos p on p.id = a.pedido_id join public.ans_config cf on cf.espaco = a.espaco where a.token = p_token $$;
create or replace function public.ans_dedet8_confirmar(p_token uuid, p_nome text, p_ok boolean, p_obs text default null) returns void language plpgsql security definer set search_path = '' as $$
declare a public.ans_dedet8_ausencia; n text := left(btrim(coalesce(p_nome, '')), 80); o text := nullif(left(btrim(coalesce(p_obs, '')), 400), '');
begin
  select * into a from public.ans_dedet8_ausencia where token = p_token for update; if not found then raise exception 'Link não encontrado.'; end if;
  if a.respondido_em is not null then raise exception 'Este serviço já foi respondido.'; end if;
  if a.em < now() - interval '60 days' then raise exception 'Este link venceu. Fale com a empresa.'; end if;
  if char_length(n) < 2 then raise exception 'Escreva o seu nome.'; end if;
  if p_ok is null then raise exception 'Escolha se o serviço foi feito.'; end if;
  if not p_ok and o is null then raise exception 'Escreva o que aconteceu.'; end if;
  update public.ans_dedet8_ausencia set respondido_em = now(), respondeu = n, confirmou = p_ok, obs = o where pedido_id = a.pedido_id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (a.espaco, a.pedido_id, 'nota',
    left(case when p_ok then 'O cliente confirmou o serviço pelo link (' || n || ').' else 'O cliente respondeu pelo link que há problema (' || n || ').' end || coalesce(' ' || o, ''), 500));
end $$;

-- ------------------------------------------------------------ 7. licença em renovação: o certificado continua travado; sai um comprovante de serviço
create or replace function public.ans_dedet8_protocolo(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare n text := ans_privado.dd_txt(p, 'numero', 60); d date := ans_privado.dd_data(p, 'data'); f text := nullif(p ->> 'arquivo', '');
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if coalesce((p ->> 'tirar')::boolean, false) then update public.ans_config set dd8_protocolo = null, dd8_protocolo_data = null where espaco = p_espaco; delete from public.ans_dedet8_licenca where espaco = p_espaco; return; end if;
  if n is null or d is null then raise exception 'Escreva o número do protocolo e a data.'; end if;
  if d > ans_privado.hoje() then raise exception 'A data do protocolo não pode ser no futuro.'; end if;
  if f is not null and (char_length(f) > 4200000 or f !~ '^data:(application/pdf|image/(png|jpeg|webp));base64,[A-Za-z0-9+/=]+$') then raise exception 'Mande um PDF ou uma foto de até 3 MB.'; end if;
  update public.ans_config set dd8_protocolo = n, dd8_protocolo_data = d where espaco = p_espaco;
  if f is not null then insert into public.ans_dedet8_licenca (espaco, arquivo) values (p_espaco, f) on conflict (espaco) do update set arquivo = excluded.arquivo; end if;
end $$;
create or replace function public.ans_dedet8_protocolo_ver(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco) and ans_privado.pode(p_espaco, 'vertudo'), false) then raise exception 'O seu cargo não permite ver este documento.'; end if;
  return (select jsonb_build_object('numero', c.dd8_protocolo, 'data', c.dd8_protocolo_data, 'arquivo', (select x.arquivo from public.ans_dedet8_licenca x where x.espaco = c.espaco), 'licenca_validade', c.licenca_validade) from public.ans_config c where c.espaco = p_espaco);
end $$;
create or replace function public.ans_dedet8_comprovante(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; a public.ans_aplicacoes; cf public.ans_config; dia date;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Aplicação não encontrada.'; end if;
  if v.etapa not in ('pronto','concluido') then raise exception 'O comprovante sai quando o serviço for feito.'; end if;
  select * into a from public.ans_aplicacoes where pedido_id = v.id; if not found then raise exception 'Faltam os dados da aplicação.'; end if;
  select * into cf from public.ans_config where espaco = v.espaco;
  dia := (coalesce(a.inicio, v.concluido_em, now()) at time zone 'America/Sao_Paulo')::date;
  if cf.licenca_validade >= dia then raise exception 'A licença sanitária está em dia: emita o certificado.'; end if;
  if cf.dd8_protocolo is null then raise exception 'Anote o protocolo de renovação da licença antes (Licença e protocolo).'; end if;
  return jsonb_build_object('empresa', cf.nome, 'logo', cf.logo, 'documento', cf.documento, 'endereco_empresa', cf.endereco, 'telefone', cf.telefone,
    'numero', v.numero, 'titulo', v.titulo, 'cliente', (select c.nome from public.ans_clientes c where c.id = v.cliente_id),
    'endereco', coalesce((select l.endereco from public.ans_locais l where l.id = v.local_id), v.endereco, (select c.endereco from public.ans_clientes c where c.id = v.cliente_id)),
    'dia', dia, 'pragas', a.pragas, 'ambientes', a.ambientes,
    'produtos', (select coalesce(jsonb_agg(jsonb_build_object('nome', y ->> 'nome', 'ativo', y ->> 'ativo', 'registro', y ->> 'registro', 'lote', y ->> 'lote', 'validade', y ->> 'validade', 'qtd', y ->> 'qtd')), '[]') from jsonb_array_elements(a.produtos) y),
    'aplicador', ans_privado.nome_de(v.espaco, v.responsavel), 'licenca', cf.licenca_sanitaria, 'licenca_validade', cf.licenca_validade,
    'protocolo', cf.dd8_protocolo, 'protocolo_data', cf.dd8_protocolo_data, 'resp_tecnico', cf.resp_tecnico, 'resp_registro', cf.resp_registro,
    'rt_vencido', coalesce(cf.rt_validade < dia, false));
end $$;

-- ------------------------------------------------------------ 4. pasta para a vigilância: um cliente (ou uma unidade dele) num período
create or replace function public.ans_dedet8_pasta(p_espaco uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_clientes; l public.ans_locais; lid uuid := ans_privado.dd_uuid(p, 'local_id'); i date := ans_privado.dd_data(p, 'ini'); f date := ans_privado.dd_data(p, 'fim'); cf public.ans_config; ids uuid[];
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco) and ans_privado.pode(p_espaco, 'vertudo'), false) then raise exception 'O seu cargo não permite montar a pasta.'; end if;
  select * into c from public.ans_clientes where id = ans_privado.dd_uuid(p, 'cliente_id') and espaco = p_espaco; if not found then raise exception 'Cliente não encontrado.'; end if;
  if lid is not null then select * into l from public.ans_locais where id = lid and cliente_id = c.id and espaco = p_espaco; if not found then raise exception 'Unidade não encontrada.'; end if; end if;
  i := coalesce(i, ans_privado.hoje() - 365); f := coalesce(f, ans_privado.hoje());
  if f < i or f - i > 1100 then raise exception 'Escolha um período de até 3 anos.'; end if;
  select * into cf from public.ans_config where espaco = p_espaco;
  select coalesce(array_agg(o.id order by coalesce(a.inicio, o.concluido_em)), '{}') into ids
    from public.ans_pedidos o join public.ans_aplicacoes a on a.pedido_id = o.id
    where o.espaco = p_espaco and o.cliente_id = c.id and o.etapa = 'concluido' and (lid is null or o.local_id = lid) and ans_privado.vejo_pedido(o.id)
      and (coalesce(a.inicio, o.concluido_em) at time zone 'America/Sao_Paulo')::date between i and f;
  return jsonb_build_object('ini', i, 'fim', f,
    'empresa', jsonb_build_object('nome', cf.nome, 'logo', cf.logo, 'documento', cf.documento, 'endereco', cf.endereco, 'telefone', cf.telefone, 'licenca', cf.licenca_sanitaria,
      'licenca_validade', cf.licenca_validade, 'resp_tecnico', cf.resp_tecnico, 'resp_registro', cf.resp_registro, 'rt_documento', cf.rt_documento, 'rt_validade', cf.rt_validade,
      'protocolo', cf.dd8_protocolo, 'protocolo_data', cf.dd8_protocolo_data, 'ceatox', cf.ceatox),
    'cliente', jsonb_build_object('nome', c.nome, 'documento', c.documento, 'endereco', coalesce(l.endereco, c.endereco), 'unidade', l.nome),
    'aplicacoes', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'numero', o.numero, 'quando', coalesce(a.inicio, o.concluido_em), 'aplicador', ans_privado.nome_de(p_espaco, o.responsavel),
          'pragas', a.pragas, 'ambientes', a.ambientes, 'unidade', (select x.nome from public.ans_locais x where x.id = o.local_id),
          'equipe', (select jsonb_agg(ans_privado.nome_de(p_espaco, e.pessoa)) from public.ans_dedet8_equipe e where e.pedido_id = o.id),
          'produtos', (select coalesce(jsonb_agg(jsonb_build_object('produto_id', y ->> 'produto_id', 'nome', y ->> 'nome', 'ativo', y ->> 'ativo', 'registro', y ->> 'registro', 'lote', y ->> 'lote', 'validade', y ->> 'validade', 'qtd', y ->> 'qtd', 'diluicao', y ->> 'diluicao',
              'metodo', (select u.metodo from public.ans_dedet8_uso u where u.pedido_id = o.id and u.produto_id::text = y ->> 'produto_id'))), '[]') from jsonb_array_elements(a.produtos) y),
          'certificado', (select jsonb_build_object('codigo', z.codigo, 'versao', z.versao, 'emitido', z.emitido, 'token', z.token, 'garantia_ate', z.dados ->> 'garantia_ate') from public.ans_certificados z where z.pedido_id = o.id and z.substituido_em is null))
        order by coalesce(a.inicio, o.concluido_em))
      from public.ans_pedidos o join public.ans_aplicacoes a on a.pedido_id = o.id where o.id = any(ids)), '[]'),
    'focos', coalesce((select jsonb_agg(jsonb_build_object('pedido', k.pedido_id, 'quando', coalesce(o.concluido_em, o.agendado), 'ambiente', k.ambiente, 'praga', k.praga, 'nivel', k.nivel) order by coalesce(o.concluido_em, o.agendado), k.ambiente, k.praga)
      from public.ans_dedet_focos k join public.ans_pedidos o on o.id = k.pedido_id where k.pedido_id = any(ids)), '[]'),
    'pontos', coalesce((select jsonb_agg(jsonb_build_object('codigo', pt.codigo, 'setor', pt.setor, 'tipo', pt.tipo, 'unidade', (select x.nome from public.ans_locais x where x.id = pt.local_id),
          'visitas', (select coalesce(jsonb_agg(jsonb_build_object('quando', coalesce(o.concluido_em, o.agendado), 'situacao', y.situacao) order by coalesce(o.concluido_em, o.agendado)), '[]')
            from public.ans_dedet_pontos_visita y join public.ans_pedidos o on o.id = y.pedido_id where y.ponto_id = pt.id and y.pedido_id = any(ids))) order by pt.setor, char_length(pt.codigo), pt.codigo)
      from public.ans_dedet_pontos pt where pt.espaco = p_espaco and pt.cliente_id = c.id and pt.ativo and (lid is null or pt.local_id is null or pt.local_id = lid)), '[]'),
    'docs', coalesce((select jsonb_agg(jsonb_build_object('id', dc.id, 'produto_id', d.id, 'produto', d.nome, 'tipo', dc.tipo, 'nome', dc.nome) order by d.nome, dc.tipo)
      from public.ans_dedet_docs dc join public.ans_dedet_produtos d on d.id = dc.produto_id
      where dc.espaco = p_espaco and dc.ativo and exists (select 1 from public.ans_aplicacoes a, jsonb_array_elements(a.produtos) y where a.pedido_id = any(ids) and y ->> 'produto_id' = d.id::text)), '[]'));
end $$;

-- ------------------------------------------------------------ 9. indicadores por aplicador
create or replace function ans_privado.dd8_custo(p uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(ans_privado.dd_num(y, 'uso') / nullif(d.fator, 0) * i.custo), 0) from public.ans_aplicacoes a, jsonb_array_elements(a.produtos) y
    join public.ans_dedet_produtos d on d.id::text = y ->> 'produto_id' join public.ans_itens i on i.id = d.item_id
  where a.pedido_id = p and d.espaco = a.espaco and i.espaco = a.espaco $$;

create or replace function public.ans_dedet8_indicadores(p_espaco uuid, p_ini date default null, p_fim date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i date := coalesce(p_ini, ans_privado.hoje() - 30); f date := coalesce(p_fim, ans_privado.hoje()); ve boolean; r jsonb;
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco) and ans_privado.pode(p_espaco, 'vertudo'), false) then raise exception 'O seu cargo não permite ver os indicadores.'; end if;
  if f < i or f - i > 1100 then raise exception 'Escolha um período de até 3 anos.'; end if;
  ve := coalesce(ans_privado.g7_ve_custo(p_espaco), false);
  with ap as (select p.id, p.responsavel u, a.produtos, ans_privado.dd8_custo(p.id) custo,
        extract(epoch from coalesce(a.fim - a.inicio, p.saiu_em - p.chegou_em, p.fim_em - p.inicio_em)) / 60 min
      from public.ans_pedidos p join public.ans_aplicacoes a on a.pedido_id = p.id
      where p.espaco = p_espaco and p.etapa = 'concluido' and ans_privado.vejo_pedido(p.id) and (coalesce(a.inicio, p.concluido_em) at time zone 'America/Sao_Paulo')::date between i and f),
  -- retorno sem cobrar: voltou em garantia ou retorno marcado como garantia; conta para quem fez o serviço original
  ret as (select distinct on (x.novo) x.novo, o.responsavel u, ans_privado.dd8_custo(x.novo) + coalesce((select k.km * coalesce(k.valor_km, 0) from public.ans_pedido_km k where k.pedido_id = x.novo), 0) custo
      from (select p.id novo, p.garantia_de orig from public.ans_pedidos p where p.espaco = p_espaco and p.garantia_de is not null and not p.garantia_cobra
            union select t.novo_pedido, t.pedido_id from public.ans_dedet_retornos t where t.espaco = p_espaco and t.tipo = 'garantia' and t.novo_pedido is not null) x
        join public.ans_pedidos n on n.id = x.novo and n.etapa <> 'cancelado' join public.ans_pedidos o on o.id = x.orig
      where ans_privado.vejo_pedido(n.id) and (coalesce(n.concluido_em, n.agendado, n.criado) at time zone 'America/Sao_Paulo')::date between i and f),
  rec as (select p.responsavel u, o.id, o.pedido_id from public.ans_dedet_ocorrencias o join public.ans_pedidos p on p.id = o.pedido_id
      where o.espaco = p_espaco and ans_privado.vejo_pedido(p.id) and (o.criado at time zone 'America/Sao_Paulo')::date between i and f),
  quem as (select u from ap union select u from ret union select u from rec)
  select jsonb_build_object('ini', i, 'fim', f, 've_custo', ve,
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('pessoa', q.u, 'nome', coalesce(ans_privado.nome_de(p_espaco, q.u), 'Sem aplicador'),
        'aplicacoes', (select count(*) from ap where ap.u is not distinct from q.u),
        'minutos', (select round(sum(ap.min) filter (where ap.min between 1 and 1440)) from ap where ap.u is not distinct from q.u),
        'com_tempo', (select count(*) from ap where ap.u is not distinct from q.u and ap.min between 1 and 1440),
        'produtos', (select jsonb_agg(jsonb_build_object('nome', z.nome, 'un', z.un, 'qtd', z.q) order by z.nome) from (select y ->> 'nome' nome, y ->> 'un' un, sum(ans_privado.dd_num(y, 'uso')) q
            from ap, jsonb_array_elements(ap.produtos) y where ap.u is not distinct from q.u and ans_privado.dd_num(y, 'uso') > 0 group by 1, 2) z),
        'retornos', (select count(*) from ret where ret.u is not distinct from q.u),
        'reclamacoes', (select count(*) from rec where rec.u is not distinct from q.u))
        || case when ve then jsonb_build_object('custo', (select round(coalesce(sum(ap.custo), 0), 2) from ap where ap.u is not distinct from q.u),
             'custo_retornos', (select round(coalesce(sum(ret.custo), 0), 2) from ret where ret.u is not distinct from q.u)) else '{}'::jsonb end
        order by coalesce(ans_privado.nome_de(p_espaco, q.u), 'Sem aplicador')) from quem q), '[]'),
    'lotes', coalesce((select jsonb_agg(jsonb_build_object('produto', z.nome, 'lote', z.lote, 'reclamacoes', z.n) order by z.n desc, z.nome)
      from (select d.nome, l.lote, count(distinct rec.id) n from rec join public.ans_aplicacoes a on a.pedido_id = rec.pedido_id, jsonb_array_elements(a.produtos) y
          join public.ans_dedet_lotes l on l.id::text = y ->> 'lote_id' join public.ans_dedet_produtos d on d.id = l.produto_id where l.espaco = p_espaco group by 1, 2) z), '[]')) into r;
  return r;
end $$;

-- ------------------------------------------------------------ 10. embalagens vazias
create or replace function public.ans_dedet8_vazia(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := ans_privado.dd_uuid(p, 'id'); pr uuid := ans_privado.dd_uuid(p, 'produto_id'); lt uuid := ans_privado.dd_uuid(p, 'lote_id'); q numeric := ans_privado.dd_num(p, 'qtd');
  dv date := ans_privado.dd_data(p, 'devolvida_em'); arq text := nullif(p ->> 'comprovante', ''); r public.ans_dedet8_vazias;
begin
  perform ans_privado.exige(p_espaco, 'mover');
  if i is not null then
    select * into r from public.ans_dedet8_vazias where id = i and espaco = p_espaco for update; if not found then raise exception 'Registro não encontrado.'; end if;
    if r.devolvida_em is not null then raise exception 'Já foi devolvida: o registro não muda mais.'; end if;
    if dv is not null then
      perform ans_privado.exige(p_espaco, 'cadastra');
      if dv > ans_privado.hoje() then raise exception 'A data da devolução não pode ser no futuro.'; end if;
      if arq is null or char_length(arq) > 4200000 or arq !~ '^data:(application/pdf|image/(png|jpeg|webp));base64,[A-Za-z0-9+/=]+$' then raise exception 'Anexe o comprovante da devolução (PDF ou foto de até 3 MB).'; end if;
    end if;
    update public.ans_dedet8_vazias set lavada = coalesce((p ->> 'lavada')::boolean, lavada), onde = case when p ? 'onde' then ans_privado.dd_txt(p, 'onde', 80) else onde end,
      devolvida_em = dv, devolvida_onde = case when dv is not null then ans_privado.dd_txt(p, 'devolvida_onde', 120) end, comprovante = case when dv is not null then arq end where id = r.id;
    return r.id;
  end if;
  if not exists (select 1 from public.ans_dedet_produtos d where d.id = pr and d.espaco = p_espaco) then raise exception 'Escolha o produto.'; end if;
  if lt is not null and not exists (select 1 from public.ans_dedet_lotes l where l.id = lt and l.produto_id = pr and l.espaco = p_espaco) then raise exception 'Lote não encontrado.'; end if;
  if q is null or q < 1 or q > 10000 or q <> trunc(q) then raise exception 'Escreva quantas embalagens (número inteiro).'; end if;
  insert into public.ans_dedet8_vazias (espaco, produto_id, lote_id, qtd, lavada, onde, por) values (p_espaco, pr, lt, q, coalesce((p ->> 'lavada')::boolean, false), ans_privado.dd_txt(p, 'onde', 80), auth.uid()) returning id into i;
  return i;
end $$;
create or replace function public.ans_dedet8_vazias(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'produto', d.nome, 'lote', l.lote, 'qtd', v.qtd, 'lavada', v.lavada, 'onde', v.onde, 'quando', v.criado, 'por', ans_privado.nome_de(p_espaco, v.por),
      'devolvida_em', v.devolvida_em, 'devolvida_onde', v.devolvida_onde, 'tem_comprovante', v.comprovante is not null) order by (v.devolvida_em is not null), v.criado desc)
    from public.ans_dedet8_vazias v join public.ans_dedet_produtos d on d.id = v.produto_id left join public.ans_dedet_lotes l on l.id = v.lote_id
    where v.espaco = p_espaco and (ans_privado.dd8_escritorio(p_espaco) or v.por = auth.uid()) and (v.devolvida_em is null or v.devolvida_em > ans_privado.hoje() - 730)), '[]');
end $$;
create or replace function public.ans_dedet8_vazia_arquivo(p_id uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare r public.ans_dedet8_vazias;
begin
  select * into r from public.ans_dedet8_vazias where id = p_id;
  if not found or not ans_privado.dd8_escritorio(r.espaco) then raise exception 'Comprovante não encontrado.'; end if;
  return r.comprovante;
end $$;

-- ------------------------------------------------------------ 11. retornos por bairro, marcados de uma vez
create or replace function public.ans_dedet8_retornos(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco) and ans_privado.pode(p_espaco, 'vertudo'), false) then raise exception 'O seu cargo não permite ver os retornos.'; end if;
  return jsonb_build_object('janela', (select c.dd8_janela from public.ans_config c where c.espaco = p_espaco),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'data', r.data, 'tipo', r.tipo, 'numero', p.numero, 'titulo', p.titulo, 'cliente', c.nome,
        'endereco', coalesce((select l.endereco from public.ans_locais l where l.id = p.local_id), p.endereco, c.endereco), 'aplicador', p.responsavel) order by r.data)
      from public.ans_dedet_retornos r join public.ans_pedidos p on p.id = r.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
      where r.espaco = p_espaco and r.situacao in ('aberto','avisado','sem_resposta') and r.data <= ans_privado.hoje() + 90 and ans_privado.vejo_pedido(p.id)), '[]'));
end $$;
create or replace function public.ans_dedet8_janela(p_espaco uuid, p_dias int) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if p_dias is null or p_dias not between 0 and 60 then raise exception 'A janela vai de 0 a 60 dias.'; end if;
  update public.ans_config set dd8_janela = p_dias where espaco = p_espaco;
end $$;
-- cria uma visita por retorno, no mesmo dia, uma depois da outra. Mesmas regras do "Agendar retorno" da lista de retornos.
create or replace function public.ans_dedet8_marcar(p_espaco uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare x text; r public.ans_dedet_retornos; o public.ans_pedidos; a public.ans_aplicacoes; d date := ans_privado.dd_data(p, 'dia'); h text := coalesce(nullif(p ->> 'hora', ''), '08:00');
  resp uuid := ans_privado.dd_uuid(p, 'responsavel'); passo int := coalesce(ans_privado.dd_num(p, 'minutos'), 60)::int; q timestamptz; novo uuid; n int := 0;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if not coalesce(ans_privado.pode(p_espaco, 'vertudo'), false) then raise exception 'O seu cargo não permite marcar retornos.'; end if;
  if d is null or d < ans_privado.hoje() or d > ans_privado.hoje() + 365 then raise exception 'Escolha um dia de hoje em diante.'; end if;
  if h !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'Confira a hora.'; end if;
  if passo not between 15 and 480 then raise exception 'O intervalo vai de 15 minutos a 8 horas.'; end if;
  if resp is not null and not exists (select 1 from public.nexo_membros m where m.espaco = p_espaco and m.usuario = resp) then raise exception 'Essa pessoa não está na equipe.'; end if;
  if jsonb_typeof(p -> 'retornos') <> 'array' or jsonb_array_length(p -> 'retornos') not between 1 and 30 then raise exception 'Marque de 1 a 30 retornos.'; end if;
  for x in select * from jsonb_array_elements_text(p -> 'retornos') loop
    select * into r from public.ans_dedet_retornos where id = ans_privado.dd_uuid(jsonb_build_object('u', x), 'u') and espaco = p_espaco for update;
    if not found or not coalesce(ans_privado.vejo_pedido(r.pedido_id), false) then raise exception 'Retorno não encontrado.'; end if;
    continue when r.situacao not in ('aberto','avisado','sem_resposta');
    select * into o from public.ans_pedidos where id = r.pedido_id; select * into a from public.ans_aplicacoes where pedido_id = o.id;
    q := (d + h::time + make_interval(mins => passo * n)) at time zone 'America/Sao_Paulo';
    novo := public.ans_salvar_pedido(p_espaco, jsonb_build_object('unidade_id', o.unidade_id, 'titulo', left(case r.tipo when 'garantia' then 'Retorno em garantia (sem custo): ' when 'preventivo' then 'Retorno preventivo: ' else 'Retorno: ' end || o.titulo, 160),
      'tipo', 'servico', 'etapa', 'fila', 'cliente_id', o.cliente_id, 'responsavel', coalesce(resp, o.responsavel), 'agendado', q, 'duracao', least(passo, 480), 'garantia_dias', coalesce(a.garantia_dias, 90), 'endereco', o.endereco,
      'itens', case when r.tipo = 'cobrado' then coalesce((select jsonb_agg(jsonb_build_object('item_id', t.item_id, 'descricao', t.descricao, 'qtd', t.qtd, 'preco', t.preco) order by t.ordem) from public.ans_pedido_itens t where t.pedido_id = o.id), '[]') else '[]'::jsonb end));
    if o.local_id is not null then update public.ans_pedidos set local_id = o.local_id where id = novo; end if;
    if a.pedido_id is not null then
      perform public.ans_dedet_salvar(novo, jsonb_build_object('pragas', a.pragas, 'ambientes', a.ambientes,
        'produtos', (select coalesce(jsonb_agg(case when y ? 'produto_id' then jsonb_build_object('produto_id', y ->> 'produto_id') else y - 'uso' - 'qtd' - 'lote_id' - 'lote' - 'validade' end), '[]') from jsonb_array_elements(a.produtos) y),
        'metodo', a.metodo, 'area', a.area, 'local_tipo', a.local_tipo, 'modelo_id', a.modelo_id, 'garantia_dias', a.garantia_dias, 'retorno_dias', a.retorno_dias));
    end if;
    perform public.ans_dedet_retorno(r.id, 'agendado', novo);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Estes retornos já foram marcados.'; end if;
  return n;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname like 'ans\_dedet8\_%') or (ns.nspname = 'ans_privado' and (p.proname like 'dd8\_%' or p.proname = 'g6_ddlote_carro')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
    -- só as duas do link de confirmação abrem sem login (código secreto, como o certificado)
    if f.n in ('ans_dedet8_confirmar_ver','ans_dedet8_confirmar') then execute format('grant execute on function %s to anon', f.s); end if;
  end loop;
end $$;
