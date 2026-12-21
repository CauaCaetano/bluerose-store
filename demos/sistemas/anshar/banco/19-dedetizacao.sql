-- Anshar · ramo dedetização e controle de pragas (21/12/2026). Rodar depois do 17. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- Cada aplicação é um pedido de serviço com os dados técnicos ao lado: pragas, produtos (princípio ativo e registro), método, área, garantia e retorno.
-- Ao concluir a aplicação, o retorno entra sozinho (data da conclusão + intervalo). O certificado abre por um link sem login, só depois de concluída.
-- O aplicador (cargo técnico) preenche os dados da aplicação que é dele e não vê nada do financeiro: as funções daqui não devolvem valor nenhum.

-- ------------------------------------------------------------ dados da empresa que vão no certificado
alter table public.ans_config add column if not exists licenca_sanitaria text check (char_length(licenca_sanitaria) <= 80),
  add column if not exists licenca_validade date, add column if not exists resp_tecnico text check (char_length(resp_tecnico) <= 120),
  add column if not exists resp_registro text check (char_length(resp_registro) <= 80);

-- ------------------------------------------------------------ dados técnicos da aplicação (um por pedido)
create table if not exists public.ans_aplicacoes (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pragas jsonb not null default '[]' check (jsonb_typeof(pragas) = 'array' and jsonb_array_length(pragas) <= 20 and char_length(pragas::text) <= 800),
  produtos jsonb not null default '[]' check (jsonb_typeof(produtos) = 'array' and jsonb_array_length(produtos) <= 15 and char_length(produtos::text) <= 6000),
  metodo text check (char_length(metodo) <= 200), area numeric(10,2) check (area >= 0 and area <= 10000000), local_tipo text check (char_length(local_tipo) <= 40),
  garantia_dias int not null default 90 check (garantia_dias between 0 and 730), retorno_dias int not null default 90 check (retorno_dias between 0 and 730),
  obs text check (char_length(obs) <= 1000), token uuid not null default gen_random_uuid() unique,
  criado timestamptz not null default now(), atualizado timestamptz not null default now(), atualizado_por uuid);
create index if not exists ans_aplicacoes_espaco on public.ans_aplicacoes (espaco);

-- retorno agendado: nasce quando a aplicação é concluída
create table if not exists public.ans_dedet_retornos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null unique references public.ans_pedidos(id) on delete cascade, cliente_id uuid references public.ans_clientes(id) on delete set null,
  data date not null, situacao text not null default 'aberto' check (situacao in ('aberto','avisado','agendado','feito','cancelado')),
  avisado_em timestamptz, novo_pedido uuid references public.ans_pedidos(id) on delete set null, criado timestamptz not null default now());
create index if not exists ans_dedet_ret_data on public.ans_dedet_retornos (espaco, situacao, data);

alter table public.ans_aplicacoes enable row level security;
alter table public.ans_dedet_retornos enable row level security;
revoke all on public.ans_aplicacoes from public, anon, authenticated;
revoke all on public.ans_dedet_retornos from public, anon, authenticated;
grant select on public.ans_aplicacoes to authenticated;
grant select on public.ans_dedet_retornos to authenticated;
drop policy if exists le on public.ans_aplicacoes;
create policy le on public.ans_aplicacoes for select to authenticated using (ans_privado.vejo_pedido(pedido_id));
drop policy if exists le on public.ans_dedet_retornos;
create policy le on public.ans_dedet_retornos for select to authenticated using (ans_privado.vejo_pedido(pedido_id));

-- ------------------------------------------------------------ retorno automático
-- concluiu: cria (ou acerta a data do) retorno. Reabriu: o retorno que ninguém tocou sai.
create or replace function ans_privado.dedet_retorno() returns trigger language plpgsql security definer set search_path = '' as $$
declare a public.ans_aplicacoes;
begin
  if new.etapa = 'concluido' then
    select * into a from public.ans_aplicacoes where pedido_id = new.id;
    if found and a.retorno_dias > 0 then
      insert into public.ans_dedet_retornos (espaco, pedido_id, cliente_id, data)
        values (new.espaco, new.id, new.cliente_id, (coalesce(new.concluido_em, now()) at time zone 'America/Sao_Paulo')::date + a.retorno_dias)
        on conflict (pedido_id) do update set data = excluded.data, cliente_id = excluded.cliente_id where public.ans_dedet_retornos.situacao = 'aberto';
    end if;
  elsif old.etapa = 'concluido' then
    delete from public.ans_dedet_retornos where pedido_id = new.id and situacao = 'aberto';
  end if;
  return null;
end $$;
drop trigger if exists dedet_retorno on public.ans_pedidos;
create trigger dedet_retorno after update of etapa, concluido_em on public.ans_pedidos for each row
  when (new.etapa is distinct from old.etapa and (new.etapa = 'concluido' or old.etapa = 'concluido') or (new.etapa = 'concluido' and new.concluido_em is distinct from old.concluido_em))
  execute function ans_privado.dedet_retorno();

-- ------------------------------------------------------------ gravar os dados da aplicação
-- quem pode: quem mexe no pedido (vendas, serviços ou o aplicador responsável por ele)
create or replace function public.ans_dedet_salvar(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; pr jsonb := '[]'; pg jsonb := '[]'; x jsonb; t text; g int; r int; ar numeric;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not ans_privado.vejo_pedido(v.id) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  if jsonb_typeof(p -> 'pragas') = 'array' then
    for x in select * from jsonb_array_elements(p -> 'pragas') loop t := btrim(x #>> '{}'); if char_length(t) between 1 and 40 and not pg ? t then pg := pg || to_jsonb(t); end if; end loop; end if;
  if jsonb_array_length(pg) > 20 then raise exception 'No máximo 20 pragas.'; end if;
  if jsonb_typeof(p -> 'produtos') = 'array' then
    for x in select * from jsonb_array_elements(p -> 'produtos') loop
      if jsonb_typeof(x) <> 'object' or char_length(btrim(coalesce(x ->> 'nome', ''))) = 0 then continue; end if;
      pr := pr || jsonb_build_object('nome', left(btrim(x ->> 'nome'), 80), 'ativo', left(btrim(coalesce(x ->> 'ativo', '')), 120), 'registro', left(btrim(coalesce(x ->> 'registro', '')), 40),
        'diluicao', left(btrim(coalesce(x ->> 'diluicao', '')), 60), 'qtd', left(btrim(coalesce(x ->> 'qtd', '')), 40));
    end loop; end if;
  if jsonb_array_length(pr) > 15 then raise exception 'No máximo 15 produtos por aplicação.'; end if;
  g := coalesce(nullif(p ->> 'garantia_dias', '')::int, 90); r := coalesce(nullif(p ->> 'retorno_dias', '')::int, 90); ar := nullif(replace(p ->> 'area', ',', '.'), '')::numeric;
  if g not between 0 and 730 or r not between 0 and 730 then raise exception 'Garantia e retorno vão de 0 a 730 dias.'; end if;
  insert into public.ans_aplicacoes (pedido_id, espaco, pragas, produtos, metodo, area, local_tipo, garantia_dias, retorno_dias, obs, atualizado, atualizado_por)
    values (v.id, v.espaco, pg, pr, left(nullif(btrim(p ->> 'metodo'), ''), 200), ar, left(nullif(btrim(p ->> 'local_tipo'), ''), 40), g, r, left(nullif(btrim(p ->> 'obs'), ''), 1000), now(), auth.uid())
    on conflict (pedido_id) do update set pragas = excluded.pragas, produtos = excluded.produtos, metodo = excluded.metodo, area = excluded.area, local_tipo = excluded.local_tipo,
      garantia_dias = excluded.garantia_dias, retorno_dias = excluded.retorno_dias, obs = excluded.obs, atualizado = now(), atualizado_por = auth.uid();
  -- a garantia do pedido acompanha a do certificado (o "voltou na garantia" usa a mesma conta)
  update public.ans_pedidos set garantia_dias = g where id = v.id and garantia_dias is distinct from g;
  -- dados preenchidos depois de concluir: o retorno também nasce (ou muda de data se ainda ninguém tocou)
  if v.etapa = 'concluido' then
    if r > 0 then
      insert into public.ans_dedet_retornos (espaco, pedido_id, cliente_id, data) values (v.espaco, v.id, v.cliente_id, (coalesce(v.concluido_em, now()) at time zone 'America/Sao_Paulo')::date + r)
        on conflict (pedido_id) do update set data = excluded.data where public.ans_dedet_retornos.situacao = 'aberto';
    else delete from public.ans_dedet_retornos where pedido_id = v.id and situacao = 'aberto'; end if;
  end if;
  return (select to_jsonb(a) - 'espaco' from public.ans_aplicacoes a where a.pedido_id = v.id);
end $$;

-- ------------------------------------------------------------ retorno: avisado, agendado, feito ou cancelado
create or replace function public.ans_dedet_retorno(p_retorno uuid, p_situacao text, p_pedido uuid default null, p_data date default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_retornos;
begin
  select * into r from public.ans_dedet_retornos where id = p_retorno; if not found then raise exception 'Retorno não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'vertudo');
  if p_situacao not in ('aberto','avisado','agendado','feito','cancelado') then raise exception 'Situação inválida.'; end if;
  if p_pedido is not null and not exists (select 1 from public.ans_pedidos where id = p_pedido and espaco = r.espaco) then raise exception 'Vínculo inválido: registro de outra empresa.'; end if;
  if p_data is not null and p_data not between ans_privado.hoje() - 365 and ans_privado.hoje() + 1100 then raise exception 'Data fora do limite.'; end if;
  update public.ans_dedet_retornos set situacao = p_situacao, data = coalesce(p_data, data), novo_pedido = coalesce(p_pedido, novo_pedido),
    avisado_em = case when p_situacao = 'avisado' then now() else avisado_em end where id = r.id;
end $$;

-- ------------------------------------------------------------ painel do ramo: aplicações com dados e retornos (sem valores)
create or replace function public.ans_dedet_painel(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return jsonb_build_object(
    'aplicacoes', coalesce((select jsonb_agg(jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'titulo', p.titulo, 'etapa', p.etapa, 'cliente_id', p.cliente_id, 'cliente', c.nome, 'responsavel', p.responsavel,
        'agendado', p.agendado, 'concluido_em', p.concluido_em, 'endereco', coalesce(p.endereco, c.endereco), 'pragas', a.pragas, 'produtos', jsonb_array_length(a.produtos), 'garantia_dias', a.garantia_dias,
        'garantia_ate', case when p.etapa = 'concluido' then (p.concluido_em at time zone 'America/Sao_Paulo')::date + a.garantia_dias end, 'retorno_dias', a.retorno_dias, 'token', a.token) order by coalesce(p.concluido_em, p.agendado, p.criado) desc)
      from (select * from public.ans_aplicacoes x where x.espaco = p_espaco) a join public.ans_pedidos p on p.id = a.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
      where p.etapa <> 'cancelado' and ans_privado.vejo_pedido(p.id)), '[]'),
    'retornos', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'pedido_id', r.pedido_id, 'numero', p.numero, 'titulo', p.titulo, 'cliente_id', r.cliente_id, 'cliente', c.nome, 'telefone', c.telefone,
        'data', r.data, 'situacao', r.situacao, 'avisado_em', r.avisado_em, 'novo_pedido', r.novo_pedido, 'pragas', a.pragas, 'concluido_em', p.concluido_em, 'retorno_dias', a.retorno_dias) order by r.data)
      from public.ans_dedet_retornos r join public.ans_pedidos p on p.id = r.pedido_id left join public.ans_aplicacoes a on a.pedido_id = r.pedido_id left join public.ans_clientes c on c.id = r.cliente_id
      where r.espaco = p_espaco and ans_privado.vejo_pedido(r.pedido_id)), '[]'));
end $$;

-- ------------------------------------------------------------ certificado: o cliente abre pelo link, sem login. Só aplicação concluída.
create or replace function public.ans_certificado(p_token uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('empresa', cf.nome, 'logo', cf.logo, 'documento', cf.documento, 'endereco_empresa', coalesce(u.endereco, cf.endereco), 'telefone', coalesce(u.telefone, cf.telefone), 'site', cf.site,
    'licenca', cf.licenca_sanitaria, 'licenca_validade', cf.licenca_validade, 'resp_tecnico', cf.resp_tecnico, 'resp_registro', cf.resp_registro,
    'numero', p.numero, 'titulo', p.titulo, 'cliente', c.nome, 'cliente_doc', c.documento, 'endereco', coalesce((select l.endereco from public.ans_locais l where l.id = p.local_id), p.endereco, c.endereco),
    'local', (select l.nome from public.ans_locais l where l.id = p.local_id), 'feito_em', p.concluido_em, 'pragas', a.pragas, 'produtos', a.produtos, 'metodo', a.metodo, 'area', a.area, 'local_tipo', a.local_tipo,
    'garantia_dias', a.garantia_dias, 'garantia_ate', (p.concluido_em at time zone 'America/Sao_Paulo')::date + a.garantia_dias, 'retorno', (select r.data from public.ans_dedet_retornos r where r.pedido_id = p.id and r.situacao <> 'cancelado'),
    'aplicador', (select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), 'Equipe') from public.nexo_membros m where m.espaco = p.espaco and m.usuario = p.responsavel), 'obs', a.obs, 'token', a.token)
  from public.ans_aplicacoes a join public.ans_pedidos p on p.id = a.pedido_id join public.ans_config cf on cf.espaco = p.espaco
    left join public.ans_clientes c on c.id = p.cliente_id left join public.ans_unidades u on u.id = p.unidade_id
  where a.token = p_token and p.etapa = 'concluido' $$;

-- ------------------------------------------------------------ permissões das funções desta parte
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_dedet_salvar','ans_dedet_retorno','ans_dedet_painel','ans_certificado')) or (ns.nspname = 'ans_privado' and p.proname = 'dedet_retorno') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
    if f.n = 'ans_certificado' then execute format('grant execute on function %s to anon', f.s); end if;
  end loop;
end $$;
