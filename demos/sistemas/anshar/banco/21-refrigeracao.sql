-- Anshar · refrigeração (21/12/2026). Rodar depois do 20. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- 1) Técnico sem sinal: cada alteração feita no campo (marcar item da lista, recado, foto, mudar a etapa) chega com um código (ref)
--    e entra uma vez só, mesmo que o celular mande de novo. Quem confere tudo continua sendo as funções de sempre
--    (ans_marcar, ans_anexar, ans_mover_pedido e a regra do recado); esta só evita repetir e diz o que mudou enquanto ele estava fora.
-- 2) PMOC: dados do plano de cada contrato (ART ou TRT, área climatizada, ocupantes) e o plano pronto para imprimir.
--    O responsável técnico e o registro (CREA ou CFT) são os de ans_config (resp_tecnico e resp_registro, criados no 19).

-- ------------------------------------------------------------ 1) alterações feitas sem internet
create table if not exists public.ans_campo_feitos (
  ref uuid primary key, espaco uuid not null references public.nexo_espacos(id) on delete cascade, usuario uuid not null,
  tipo text not null check (tipo in ('marcar','nota','foto','mover')), pedido_id uuid, em timestamptz not null default now());
create index if not exists ans_campo_feitos_e on public.ans_campo_feitos (espaco, em);
alter table public.ans_campo_feitos enable row level security;
revoke all on public.ans_campo_feitos from public, anon, authenticated;

create or replace function public.ans_campo_enviar(p_espaco uuid, p_ref uuid, p_tipo text, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ped uuid; v public.ans_pedidos; t text; de text; para text; n int; nomes jsonb := '{"orcamento":"Orçamento","fila":"Na fila","fazendo":"Fazendo","pronto":"Pronto","concluido":"Entregue","cancelado":"Cancelado"}';
begin
  perform ans_privado.exige(p_espaco);
  if p_ref is null or p is null or jsonb_typeof(p) <> 'object' then raise exception 'Alteração sem código. Atualize o app e tente de novo.'; end if;
  -- já entrou (o celular mandou de novo porque a resposta se perdeu): não faz nada
  if exists (select 1 from public.ans_campo_feitos f where f.ref = p_ref) then
    if not exists (select 1 from public.ans_campo_feitos f where f.ref = p_ref and f.espaco = p_espaco and f.usuario = auth.uid()) then raise exception 'Alteração repetida.'; end if;
    return jsonb_build_object('ja', true);
  end if;
  ped := nullif(p ->> 'pedido', '')::uuid;
  select * into v from public.ans_pedidos x where x.id = ped and x.espaco = p_espaco;
  if not found or not ans_privado.vejo_pedido(ped) then raise exception 'O pedido não está mais com você: pode ter passado para outra pessoa ou sido apagado.'; end if;
  if p_tipo = 'marcar' then
    -- a lista pode ter mudado no escritório: acha o item pelo texto, perto da posição que o técnico viu
    n := (p ->> 'n')::int;
    if nullif(p ->> 't', '') is not null then
      select (o - 1)::int into n from jsonb_array_elements(v.lista) with ordinality e(x, o) where x ->> 't' = p ->> 't' order by abs((o - 1) - coalesce(n, 0)) limit 1;
      if n is null then raise exception 'Pedido %: o item "%" saiu da lista de conferência.', v.numero, left(p ->> 't', 60); end if;
    end if;
    if v.etapa in ('concluido','cancelado') then raise exception 'Pedido %: já estava % quando a lista chegou.', v.numero, lower(nomes ->> v.etapa); end if;
    perform public.ans_marcar(ped, n, (p ->> 'ok')::boolean);
  elsif p_tipo = 'foto' then
    perform public.ans_anexar(ped, p ->> 'foto', p ->> 'mini', p ->> 'legenda');
  elsif p_tipo = 'nota' then
    t := btrim(coalesce(p ->> 'texto', ''));
    if char_length(t) not between 1 and 2000 then raise exception 'Recado vazio ou grande demais.'; end if;
    perform ans_privado.trava_pedido(ped);
    insert into public.ans_notas (espaco, pedido_id, tipo, texto, criado_por) values (p_espaco, ped, 'nota', t, auth.uid());
  elsif p_tipo = 'mover' then
    de := nullif(p ->> 'de', ''); para := p ->> 'para';
    -- o servidor decide: se o pedido mudou de etapa enquanto o técnico estava fora, a mudança dele não entra
    if de is not null and v.etapa <> de and v.etapa <> para then raise exception 'Pedido % mudou enquanto você estava sem internet: agora está em "%".', v.numero, coalesce(nomes ->> v.etapa, v.etapa); end if;
    perform public.ans_mover_pedido(ped, para);
  else
    raise exception 'Alteração desconhecida.';
  end if;
  insert into public.ans_campo_feitos (ref, espaco, usuario, tipo, pedido_id) values (p_ref, p_espaco, auth.uid(), p_tipo, ped);
  delete from public.ans_campo_feitos where espaco = p_espaco and em < now() - interval '60 days';
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------ 2) PMOC por contrato
create table if not exists public.ans_pmoc (
  contrato_id uuid primary key references public.ans_contratos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  art text check (char_length(art) <= 60), area text check (char_length(area) <= 40), ocupantes int check (ocupantes between 0 and 100000),
  obs text check (char_length(obs) <= 1000), por uuid, atualizado timestamptz not null default now());
alter table public.ans_pmoc enable row level security;
revoke all on public.ans_pmoc from public, anon, authenticated;

-- grava os dados do PMOC e, se vier, troca a lista de conferência das visitas pelas rotinas do plano
create or replace function public.ans_pmoc_salvar(p_contrato uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare k public.ans_contratos; oc int; l jsonb;
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found or not nexo_privado.sou_membro(k.espaco) then raise exception 'Contrato não encontrado.'; end if;
  perform ans_privado.exige(k.espaco, 'vender'); perform ans_privado.exige_unidade(k.espaco, k.unidade_id); perform ans_privado.exige_plano(k.espaco, 'agenda');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados do PMOC inválidos.'; end if;
  oc := nullif(regexp_replace(coalesce(p ->> 'ocupantes', ''), '\D', '', 'g'), '')::int;
  if p ? 'art' or p ? 'area' or p ? 'ocupantes' or p ? 'obs' then
    insert into public.ans_pmoc (contrato_id, espaco, art, area, ocupantes, obs, por) values (k.id, k.espaco, nullif(left(btrim(coalesce(p ->> 'art', '')), 60), ''), nullif(left(btrim(coalesce(p ->> 'area', '')), 40), ''), oc, nullif(left(btrim(coalesce(p ->> 'obs', '')), 1000), ''), auth.uid())
      on conflict (contrato_id) do update set art = excluded.art, area = excluded.area, ocupantes = excluded.ocupantes, obs = excluded.obs, por = excluded.por, atualizado = now();
  end if;
  if p ? 'lista' then
    l := p -> 'lista';
    if jsonb_typeof(l) <> 'array' or jsonb_array_length(l) > 60 or exists (select 1 from jsonb_array_elements(l) x where jsonb_typeof(x) <> 'string' or char_length(btrim(x #>> '{}')) not between 1 and 120) then raise exception 'Confira as rotinas da lista.'; end if;
    update public.ans_contratos set lista = (select coalesce(jsonb_agg(jsonb_build_object('t', btrim(x #>> '{}')) order by o), '[]') from jsonb_array_elements(l) with ordinality e(x, o)) where id = k.id;
  end if;
end $$;

-- tudo o que o plano impresso precisa, numa viagem só. Só para quem vê todos os pedidos (o técnico não vê contratos)
create or replace function public.ans_pmoc_plano(p_contrato uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k public.ans_contratos; prox date; r jsonb;
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found or not nexo_privado.sou_membro(k.espaco) or not ans_privado.pode(k.espaco, 'vertudo') or not ans_privado.na_unidade(k.espaco, k.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  -- próxima visita: a primeira ainda aberta; sem nenhuma, a que o contrato vai criar
  if k.situacao = 'ativo' then
    prox := coalesce((select min((p.agendado at time zone 'America/Sao_Paulo')::date) from public.ans_pedidos p where p.contrato_id = k.id and p.etapa in ('fila','fazendo','pronto') and p.agendado is not null), case when k.fim is null or k.proxima <= k.fim then k.proxima end);
  end if;
  with ap as (
    select e.id, e.nome, e.marca, e.serie, e.extra, e.proxima, e.instalado, l.nome local_nome
    from public.ans_equipamentos e left join public.ans_locais l on l.id = e.local_id
    where e.espaco = k.espaco and e.cliente_id = k.cliente_id
      and (e.id = any(k.equipamentos) or (cardinality(k.equipamentos) = 0 and (k.local_id is null or e.local_id is null or e.local_id = k.local_id)))
    order by e.nome limit 300),
  hi as (
    select p.id, p.numero, (p.concluido_em at time zone 'America/Sao_Paulo')::date data, p.responsavel, p.titulo, p.objeto, p.contrato_id = k.id do_contrato,
      jsonb_array_length(p.lista) itens, (select count(*) from jsonb_array_elements(p.lista) x where (x ->> 'ok')::boolean) feitos,
      (select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), split_part(m.email, '@', 1)) from public.nexo_membros m where m.espaco = k.espaco and m.usuario = p.responsavel) tecnico
    from public.ans_pedidos p
    where p.espaco = k.espaco and p.etapa = 'concluido' and p.concluido_em > now() - interval '24 months' and ans_privado.vejo_pedido(p.id)
      and (p.contrato_id = k.id or (p.cliente_id = k.cliente_id and p.objeto is not null and lower(p.objeto) in (select lower(nome) from ap)))
    order by p.concluido_em desc limit 120)
  select jsonb_build_object(
    'contrato', jsonb_build_object('id', k.id, 'numero', k.numero, 'titulo', k.titulo, 'cada_meses', k.cada_meses, 'inicio', k.inicio, 'fim', k.fim, 'situacao', k.situacao, 'proxima', prox, 'lista', k.lista,
      'responsavel', (select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), split_part(m.email, '@', 1)) from public.nexo_membros m where m.espaco = k.espaco and m.usuario = k.responsavel)),
    'empresa', (select jsonb_build_object('nome', c.nome, 'documento', c.documento, 'telefone', c.telefone, 'endereco', c.endereco, 'logo', c.logo, 'resp_tecnico', c.resp_tecnico, 'resp_registro', c.resp_registro) from public.ans_config c where c.espaco = k.espaco),
    'cliente', (select jsonb_build_object('nome', c.nome, 'documento', c.documento, 'telefone', c.telefone, 'endereco', c.endereco) from public.ans_clientes c where c.id = k.cliente_id),
    'local', (select jsonb_build_object('nome', l.nome, 'endereco', l.endereco, 'contato', l.contato, 'telefone', l.telefone) from public.ans_locais l where l.id = k.local_id),
    'pmoc', (select jsonb_build_object('art', x.art, 'area', x.area, 'ocupantes', x.ocupantes, 'obs', x.obs) from public.ans_pmoc x where x.contrato_id = k.id),
    'aparelhos', coalesce((select jsonb_agg(to_jsonb(ap)) from ap), '[]'),
    'historico', coalesce((select jsonb_agg(to_jsonb(hi) order by hi.data desc, hi.numero desc) from hi), '[]'),
    'hoje', ans_privado.hoje()) into r;
  return r;
end $$;

revoke all on function public.ans_campo_enviar(uuid, uuid, text, jsonb) from public, anon;
revoke all on function public.ans_pmoc_salvar(uuid, jsonb) from public, anon;
revoke all on function public.ans_pmoc_plano(uuid) from public, anon;
grant execute on function public.ans_campo_enviar(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.ans_pmoc_salvar(uuid, jsonb) to authenticated;
grant execute on function public.ans_pmoc_plano(uuid) to authenticated;
