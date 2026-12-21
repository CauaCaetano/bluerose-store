-- Anshar · refrigeração, parte 2 (21/12/2026). Rodar depois do 21. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- 1) PMOC executado por rotina: em cada visita de contrato, cada rotina de cada aparelho fica feito / não se aplica / pendente, com técnico e data.
-- 2) Plano PMOC com versão: ao emitir, guarda uma cópia congelada (os dados, não a página) com número e data; dá para reabrir igual.
--    O que muda no plano e no contrato fica no histórico do plano (gatilhos em ans_pmoc e ans_contratos).
-- 3) Responsável técnico e ART ou TRT por contrato (número e validade), com alerta de vencimento.
-- 4) Lista de conferência padrão por tipo de serviço (instalação, limpeza, preventiva, corretiva, PMOC), editável pela gestão.
-- 5) Técnico: "não consegui concluir" com motivo (vira recado no pedido e fica na lista do escritório) e histórico do aparelho.
--    As duas coisas do técnico também entram pela fila sem internet (ans_campo_rf), uma vez só por código, como o 21.
-- 6) Resumo do contrato: aparelhos, visitas previstas e feitas, renovação, vencido e mensalidades atrasadas.

-- ------------------------------------------------------------ nome da pessoa (para o plano e o histórico)
create or replace function ans_privado.rf_nome(e uuid, u uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), split_part(m.email, '@', 1)) from public.nexo_membros m where m.espaco = e and m.usuario = u $$;
revoke all on function ans_privado.rf_nome(uuid, uuid) from public, anon;

-- ------------------------------------------------------------ 3) responsável técnico e ART/TRT por contrato (na tabela do PMOC, do 21)
alter table public.ans_pmoc add column if not exists resp_tecnico text check (char_length(resp_tecnico) <= 120);
alter table public.ans_pmoc add column if not exists resp_registro text check (char_length(resp_registro) <= 80);
alter table public.ans_pmoc add column if not exists art_tipo text check (art_tipo in ('ART','TRT'));
alter table public.ans_pmoc add column if not exists art_validade date;

-- ------------------------------------------------------------ 2) histórico do plano e versões emitidas
create table if not exists public.ans_pmoc_hist (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  contrato_id uuid not null references public.ans_contratos(id) on delete cascade, em timestamptz not null default clock_timestamp(), por uuid,
  texto text not null check (char_length(texto) between 1 and 300));
create index if not exists ans_pmoc_hist_k on public.ans_pmoc_hist (contrato_id, em desc);
alter table public.ans_pmoc_hist enable row level security;
revoke all on public.ans_pmoc_hist from public, anon, authenticated;

create table if not exists public.ans_pmoc_versoes (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  contrato_id uuid not null references public.ans_contratos(id) on delete cascade, versao int not null check (versao > 0),
  emitido timestamptz not null default now(), por uuid, dados jsonb not null check (jsonb_typeof(dados) = 'object' and pg_column_size(dados) <= 1500000),
  unique (contrato_id, versao));
alter table public.ans_pmoc_versoes enable row level security;
revoke all on public.ans_pmoc_versoes from public, anon, authenticated;

-- o que mudou nos dados do PMOC
create or replace function ans_privado.rf_hist_pmoc() returns trigger language plpgsql security definer set search_path = '' as $$
declare l text[] := '{}'; d text := 'DD/MM/YYYY';
begin
  if new.art is distinct from old.art then l := l || ('ART ou TRT nº ' || coalesce(new.art, 'apagado')); end if;
  if new.art_tipo is distinct from old.art_tipo then l := l || ('tipo ' || coalesce(new.art_tipo, 'apagado')); end if;
  if new.art_validade is distinct from old.art_validade then l := l || ('validade da ART ' || coalesce(to_char(new.art_validade, d), 'apagada')); end if;
  if new.resp_tecnico is distinct from old.resp_tecnico then l := l || ('responsável técnico ' || coalesce(new.resp_tecnico, 'o da empresa')); end if;
  if new.resp_registro is distinct from old.resp_registro then l := l || ('registro ' || coalesce(new.resp_registro, 'o da empresa')); end if;
  if new.area is distinct from old.area then l := l || ('área ' || coalesce(new.area, 'apagada')); end if;
  if new.ocupantes is distinct from old.ocupantes then l := l || ('ocupantes ' || coalesce(new.ocupantes::text, 'apagado')); end if;
  if new.obs is distinct from old.obs then l := l || 'observação'::text; end if;
  if cardinality(l) > 0 then insert into public.ans_pmoc_hist (espaco, contrato_id, por, texto) values (new.espaco, new.contrato_id, auth.uid(), left('Dados do PMOC: ' || array_to_string(l, '; '), 300)); end if;
  return new;
end $$;
drop trigger if exists ans_pmoc_hist_t on public.ans_pmoc;
create trigger ans_pmoc_hist_t after update on public.ans_pmoc for each row execute function ans_privado.rf_hist_pmoc();

-- o que mudou no contrato (a data da próxima visita, que anda sozinha, fica de fora)
create or replace function ans_privado.rf_hist_contrato() returns trigger language plpgsql security definer set search_path = '' as $$
declare l text[] := '{}'; d text := 'DD/MM/YYYY';
begin
  if tg_op = 'INSERT' then
    insert into public.ans_pmoc_hist (espaco, contrato_id, por, texto) values (new.espaco, new.id, auth.uid(), 'Contrato criado'); return new;
  end if;
  -- o que o próprio cadastro ajusta logo depois de criar (mesma transação) não é mudança
  if exists (select 1 from public.ans_pmoc_hist h where h.contrato_id = new.id and h.texto = 'Contrato criado' and h.em >= now()) then return new; end if;
  if new.titulo is distinct from old.titulo then l := l || ('o que cobre: ' || left(new.titulo, 80)); end if;
  if new.equipamentos is distinct from old.equipamentos then l := l || ('aparelhos: ' || cardinality(new.equipamentos) || ' no contrato'); end if;
  if new.lista is distinct from old.lista then l := l || ('lista de cada visita: ' || jsonb_array_length(new.lista) || ' itens'); end if;
  if new.cada_meses is distinct from old.cada_meses then l := l || ('visita a cada ' || new.cada_meses || ' mês(es)'); end if;
  if new.inicio is distinct from old.inicio or new.fim is distinct from old.fim then l := l || ('vigência ' || to_char(new.inicio, d) || ' a ' || coalesce(to_char(new.fim, d), 'sem fim')); end if;
  if new.responsavel is distinct from old.responsavel then l := l || ('técnico do contrato ' || coalesce(ans_privado.rf_nome(new.espaco, new.responsavel), 'ninguém')); end if;
  if new.valor is distinct from old.valor then l := l || ('mensalidade R$ ' || replace(new.valor::text, '.', ',')); end if;
  if new.situacao is distinct from old.situacao then l := l || (case when new.situacao = 'encerrado' then 'contrato encerrado' else 'contrato reaberto' end); end if;
  if cardinality(l) > 0 then insert into public.ans_pmoc_hist (espaco, contrato_id, por, texto) values (new.espaco, new.id, auth.uid(), left('Contrato: ' || array_to_string(l, '; '), 300)); end if;
  return new;
end $$;
drop trigger if exists ans_contratos_hist_t on public.ans_contratos;
create trigger ans_contratos_hist_t after insert or update on public.ans_contratos for each row execute function ans_privado.rf_hist_contrato();

-- grava os dados do PMOC (só as chaves que vierem) e, se vier, troca a lista das visitas pelas rotinas do plano. Troca a do 21.
create or replace function public.ans_pmoc_salvar(p_contrato uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare k public.ans_contratos; oc int; l jsonb; t text;
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found or not nexo_privado.sou_membro(k.espaco) then raise exception 'Contrato não encontrado.'; end if;
  perform ans_privado.exige(k.espaco, 'vender'); perform ans_privado.exige_unidade(k.espaco, k.unidade_id); perform ans_privado.exige_plano(k.espaco, 'agenda');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados do PMOC inválidos.'; end if;
  if p ?| array['art','area','ocupantes','obs','resp_tecnico','resp_registro','art_tipo','art_validade'] then
    oc := nullif(left(regexp_replace(coalesce(p ->> 'ocupantes', ''), '\D', '', 'g'), 6), '')::int;
    if nullif(p ->> 'art_validade', '') is not null and (p ->> 'art_validade') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Confira a validade da ART ou TRT.'; end if;
    t := upper(nullif(btrim(coalesce(p ->> 'art_tipo', '')), ''));
    if t is not null and t not in ('ART','TRT') then raise exception 'Escolha ART ou TRT.'; end if;
    insert into public.ans_pmoc (contrato_id, espaco, por) values (k.id, k.espaco, auth.uid()) on conflict (contrato_id) do nothing;
    update public.ans_pmoc x set
      art = case when p ? 'art' then nullif(left(btrim(coalesce(p ->> 'art', '')), 60), '') else x.art end,
      area = case when p ? 'area' then nullif(left(btrim(coalesce(p ->> 'area', '')), 40), '') else x.area end,
      ocupantes = case when p ? 'ocupantes' then oc else x.ocupantes end,
      obs = case when p ? 'obs' then nullif(left(btrim(coalesce(p ->> 'obs', '')), 1000), '') else x.obs end,
      resp_tecnico = case when p ? 'resp_tecnico' then nullif(left(btrim(coalesce(p ->> 'resp_tecnico', '')), 120), '') else x.resp_tecnico end,
      resp_registro = case when p ? 'resp_registro' then nullif(left(btrim(coalesce(p ->> 'resp_registro', '')), 80), '') else x.resp_registro end,
      art_tipo = case when p ? 'art_tipo' then t else x.art_tipo end,
      art_validade = case when p ? 'art_validade' then nullif(p ->> 'art_validade', '')::date else x.art_validade end,
      por = auth.uid(), atualizado = now()
    where x.contrato_id = k.id;
  end if;
  if p ? 'lista' then
    l := p -> 'lista';
    if jsonb_typeof(l) <> 'array' or jsonb_array_length(l) > 60 or exists (select 1 from jsonb_array_elements(l) x where jsonb_typeof(x) <> 'string' or char_length(btrim(x #>> '{}')) not between 1 and 120) then raise exception 'Confira as rotinas da lista.'; end if;
    update public.ans_contratos set lista = (select coalesce(jsonb_agg(jsonb_build_object('t', btrim(x #>> '{}')) order by o), '[]') from jsonb_array_elements(l) with ordinality e(x, o)) where id = k.id;
  end if;
end $$;

-- ------------------------------------------------------------ 1) execução do PMOC por rotina, aparelho e visita
create table if not exists public.ans_pmoc_exec (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  contrato_id uuid not null references public.ans_contratos(id) on delete cascade, pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  equipamento_id uuid references public.ans_equipamentos(id) on delete cascade, rotina text not null check (char_length(rotina) between 1 and 120),
  situacao text not null check (situacao in ('feito','nao_aplica','pendente')), por uuid, em timestamptz not null default now());
create index if not exists ans_pmoc_exec_p on public.ans_pmoc_exec (pedido_id, equipamento_id, rotina);
create index if not exists ans_pmoc_exec_k on public.ans_pmoc_exec (contrato_id, em);
create index if not exists ans_pmoc_exec_e on public.ans_pmoc_exec (equipamento_id) where equipamento_id is not null;
alter table public.ans_pmoc_exec enable row level security;
revoke all on public.ans_pmoc_exec from public, anon, authenticated;

-- os aparelhos de um contrato: os escolhidos nele ou, sem escolha, os do cliente (no local do contrato)
create or replace function ans_privado.rf_aparelhos(k public.ans_contratos) returns setof public.ans_equipamentos language sql stable security definer set search_path = '' as $$
  select e.* from public.ans_equipamentos e where e.espaco = k.espaco and e.cliente_id = k.cliente_id
    and (e.id = any(k.equipamentos) or (cardinality(k.equipamentos) = 0 and (k.local_id is null or e.local_id is null or e.local_id = k.local_id))) order by e.nome limit 300 $$;
revoke all on function ans_privado.rf_aparelhos(public.ans_contratos) from public, anon;

-- marca uma rotina numa visita. p: {aparelho, rotina, situacao, quando}. Técnico e data saem de quem marca (quando: hora em que foi feito, se veio sem internet)
create or replace function public.ans_pmoc_marcar(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; k public.ans_contratos; eq uuid; r text; s text; q timestamptz := now();
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Marcação inválida.'; end if;
  if v.contrato_id is null then raise exception 'Pedido %: não é visita de contrato.', v.numero; end if;
  if v.etapa in ('orcamento','cancelado') or (v.etapa = 'concluido' and v.concluido_em < now() - interval '2 days') then raise exception 'Pedido %: está encerrado, as rotinas não mudam mais.', v.numero; end if;
  select * into k from public.ans_contratos where id = v.contrato_id;
  eq := nullif(p ->> 'aparelho', '')::uuid;
  if eq is not null and not exists (select 1 from ans_privado.rf_aparelhos(k) a where a.id = eq) then raise exception 'Este aparelho não está no contrato.'; end if;
  r := btrim(coalesce(p ->> 'rotina', '')); s := p ->> 'situacao';
  if char_length(r) not between 1 and 120 then raise exception 'Rotina sem nome.'; end if;
  if s is null or s not in ('feito','nao_aplica','pendente') then raise exception 'Marque feito, não se aplica ou pendente.'; end if;
  if nullif(p ->> 'quando', '') is not null then q := least(now(), greatest(now() - interval '7 days', (p ->> 'quando')::timestamptz)); end if;
  perform 1 from public.ans_pedidos where id = v.id for update;
  update public.ans_pmoc_exec x set situacao = s, por = auth.uid(), em = q where x.pedido_id = v.id and x.equipamento_id is not distinct from eq and x.rotina = r;
  if not found then
    if (select count(*) from public.ans_pmoc_exec x where x.pedido_id = v.id) >= 3000 then raise exception 'Visita com marcações demais.'; end if;
    insert into public.ans_pmoc_exec (espaco, contrato_id, pedido_id, equipamento_id, rotina, situacao, por, em) values (v.espaco, k.id, v.id, eq, r, s, auth.uid(), q);
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- o que o técnico precisa para marcar as rotinas da visita (quem vê o pedido vê isto)
create or replace function public.ans_pmoc_visita(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; k public.ans_contratos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  if v.contrato_id is null then return null; end if;
  select * into k from public.ans_contratos where id = v.contrato_id;
  return jsonb_build_object('pedido', v.id, 'data', v.contrato_data, 'etapa', v.etapa,
    'contrato', jsonb_build_object('id', k.id, 'numero', k.numero, 'titulo', k.titulo, 'cada_meses', k.cada_meses, 'inicio', k.inicio),
    'aparelhos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'marca', a.marca, 'extra', a.extra) order by a.nome) from ans_privado.rf_aparelhos(k) a), '[]'),
    'marcas', coalesce((select jsonb_agg(jsonb_build_object('aparelho', x.equipamento_id, 'rotina', x.rotina, 'situacao', x.situacao, 'por', ans_privado.rf_nome(v.espaco, x.por), 'em', x.em) order by x.em) from public.ans_pmoc_exec x where x.pedido_id = v.id), '[]'));
end $$;

-- ------------------------------------------------------------ o plano completo: o do 21 + responsável do contrato, execução, versões e histórico
create or replace function public.ans_pmoc_completo(p_contrato uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k public.ans_contratos; o jsonb; h date := ans_privado.hoje();
begin
  o := public.ans_pmoc_plano(p_contrato); -- confere quem pode ver
  select * into k from public.ans_contratos where id = p_contrato;
  return o || jsonb_build_object(
    'pmoc', coalesce(o -> 'pmoc', '{}') || coalesce((select jsonb_build_object('resp_tecnico', x.resp_tecnico, 'resp_registro', x.resp_registro, 'art_tipo', x.art_tipo, 'art_validade', x.art_validade) from public.ans_pmoc x where x.contrato_id = k.id), '{}'),
    'visitas', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'data', p.contrato_data, 'etapa', p.etapa, 'agendado', p.agendado, 'concluido_em', p.concluido_em, 'tecnico', ans_privado.rf_nome(k.espaco, p.responsavel)) order by p.contrato_data)
      from public.ans_pedidos p where p.espaco = k.espaco and p.contrato_id = k.id and p.etapa <> 'cancelado' and p.contrato_data > h - 400 and p.contrato_data <= h + 45 and ans_privado.vejo_pedido(p.id)), '[]'),
    'execucao', coalesce((select jsonb_agg(jsonb_build_object('pedido', x.pedido_id, 'aparelho', x.equipamento_id, 'rotina', x.rotina, 'situacao', x.situacao, 'por', ans_privado.rf_nome(k.espaco, x.por), 'em', x.em) order by x.em)
      from public.ans_pmoc_exec x join public.ans_pedidos p on p.id = x.pedido_id where x.contrato_id = k.id and p.contrato_data > h - 400 and ans_privado.vejo_pedido(p.id)), '[]'),
    'versoes', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'versao', z.versao, 'emitido', z.emitido, 'por', ans_privado.rf_nome(k.espaco, z.por)) order by z.versao desc) from (select * from public.ans_pmoc_versoes w where w.contrato_id = k.id order by w.versao desc limit 50) z), '[]'),
    'alteracoes', coalesce((select jsonb_agg(jsonb_build_object('em', z.em, 'por', ans_privado.rf_nome(k.espaco, z.por), 'texto', z.texto) order by z.em desc) from (select * from public.ans_pmoc_hist w where w.contrato_id = k.id order by w.em desc limit 40) z), '[]'));
end $$;

-- emitir: guarda a cópia congelada com o próximo número de versão. p_rotinas: as rotinas que saem no papel ([["m","texto"], ...])
create or replace function public.ans_pmoc_emitir(p_contrato uuid, p_rotinas jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.ans_contratos; o jsonb; n int; vid uuid; agora timestamptz := now();
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found or not nexo_privado.sou_membro(k.espaco) or not ans_privado.na_unidade(k.espaco, k.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  perform ans_privado.exige(k.espaco, 'vender'); perform ans_privado.exige_plano(k.espaco, 'agenda');
  if p_rotinas is null or jsonb_typeof(p_rotinas) <> 'array' or jsonb_array_length(p_rotinas) not between 1 and 60 or exists (select 1 from jsonb_array_elements(p_rotinas) x
    where jsonb_typeof(x) <> 'array' or jsonb_array_length(x) <> 2 or coalesce(x ->> 0, '') not in ('m','t','s','a') or char_length(coalesce(x ->> 1, '')) not between 1 and 120) then raise exception 'Confira as rotinas do plano.'; end if;
  o := public.ans_pmoc_completo(p_contrato);
  perform pg_advisory_xact_lock(hashtext('pmoc' || k.id::text));
  select coalesce(max(versao), 0) + 1 into n from public.ans_pmoc_versoes where contrato_id = k.id;
  insert into public.ans_pmoc_versoes (espaco, contrato_id, versao, emitido, por, dados)
    values (k.espaco, k.id, n, agora, auth.uid(), (o - 'versoes') || jsonb_build_object('rotinas', p_rotinas, 'versao', n, 'emitido', agora, 'emitido_por', ans_privado.rf_nome(k.espaco, auth.uid()))) returning id into vid;
  insert into public.ans_pmoc_hist (espaco, contrato_id, por, texto) values (k.espaco, k.id, auth.uid(), 'Emitiu a versão ' || n || ' do plano');
  return jsonb_build_object('id', vid, 'versao', n, 'emitido', agora);
end $$;

-- reabrir uma versão exatamente como foi emitida
create or replace function public.ans_pmoc_versao(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare z public.ans_pmoc_versoes; k public.ans_contratos;
begin
  select * into z from public.ans_pmoc_versoes where id = p_id;
  if found then select * into k from public.ans_contratos where id = z.contrato_id; end if;
  if z.id is null or not nexo_privado.sou_membro(z.espaco) or not ans_privado.pode(z.espaco, 'vertudo') or not ans_privado.na_unidade(z.espaco, k.unidade_id) then raise exception 'Versão não encontrada.'; end if;
  return z.dados || jsonb_build_object('versao', z.versao, 'emitido', z.emitido, 'versao_id', z.id);
end $$;

-- ------------------------------------------------------------ 4) lista de conferência padrão por tipo de serviço
create table if not exists public.ans_rf_listas (
  espaco uuid not null references public.nexo_espacos(id) on delete cascade, tipo text not null check (tipo in ('instalacao','limpeza','preventiva','corretiva','pmoc')),
  lista jsonb not null check (jsonb_typeof(lista) = 'array' and jsonb_array_length(lista) <= 60), por uuid, atualizado timestamptz not null default now(), primary key (espaco, tipo));
alter table public.ans_rf_listas enable row level security;
revoke all on public.ans_rf_listas from public, anon, authenticated;

create or replace function public.ans_rf_listas(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_object_agg(l.tipo, l.lista) from public.ans_rf_listas l where l.espaco = p_espaco), '{}');
end $$;
-- p_lista nulo: volta à lista padrão do sistema
create or replace function public.ans_rf_listas_salvar(p_espaco uuid, p_tipo text, p_lista jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if p_tipo is null or p_tipo not in ('instalacao','limpeza','preventiva','corretiva','pmoc') then raise exception 'Tipo de serviço desconhecido.'; end if;
  if p_lista is null then delete from public.ans_rf_listas where espaco = p_espaco and tipo = p_tipo; return; end if;
  if jsonb_typeof(p_lista) <> 'array' or jsonb_array_length(p_lista) > 60 or exists (select 1 from jsonb_array_elements(p_lista) x where jsonb_typeof(x) <> 'string' or char_length(btrim(x #>> '{}')) not between 1 and 120) then raise exception 'Cada item da lista tem de 1 a 120 letras, até 60 itens.'; end if;
  insert into public.ans_rf_listas (espaco, tipo, lista, por) values (p_espaco, p_tipo, (select coalesce(jsonb_agg(to_jsonb(btrim(x #>> '{}')) order by o), '[]') from jsonb_array_elements(p_lista) with ordinality e(x, o)), auth.uid())
    on conflict (espaco, tipo) do update set lista = excluded.lista, por = excluded.por, atualizado = now();
end $$;

-- ------------------------------------------------------------ 5) "não consegui concluir" e histórico do aparelho
create table if not exists public.ans_rf_falhas (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, por uuid, em timestamptz not null default now(),
  motivo text not null check (motivo in ('cliente_ausente','sem_acesso','falta_peca','precisa_gas','sem_tempo','sem_seguranca','outro')),
  texto text check (char_length(texto) <= 500), resolvido_em timestamptz, resolvido_por uuid);
create index if not exists ans_rf_falhas_e on public.ans_rf_falhas (espaco, em desc) where resolvido_em is null;
create index if not exists ans_rf_falhas_p on public.ans_rf_falhas (pedido_id);
alter table public.ans_rf_falhas enable row level security;
revoke all on public.ans_rf_falhas from public, anon, authenticated;

create or replace function public.ans_nao_concluiu(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; m text; t text; q timestamptz := now(); fid uuid;
  nomes jsonb := '{"cliente_ausente":"cliente não estava","sem_acesso":"sem acesso ao local ou ao aparelho","falta_peca":"faltou peça ou material","precisa_gas":"precisa de gás ou de outra visita","sem_tempo":"não deu tempo","sem_seguranca":"sem segurança (chuva, altura, elétrica)","outro":"outro motivo"}';
begin
  v := ans_privado.trava_pedido(p_pedido);
  perform ans_privado.exige(v.espaco, 'mover');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Escolha o motivo.'; end if;
  if v.etapa not in ('fila','fazendo','pronto') then raise exception 'Pedido %: não está aberto, não dá para marcar que não concluiu.', v.numero; end if;
  m := p ->> 'motivo'; t := nullif(left(btrim(coalesce(p ->> 'texto', '')), 500), '');
  if m is null or not nomes ? m then raise exception 'Escolha o motivo.'; end if;
  if m = 'outro' and t is null then raise exception 'Escreva o que aconteceu.'; end if;
  if nullif(p ->> 'quando', '') is not null then q := least(now(), greatest(now() - interval '7 days', (p ->> 'quando')::timestamptz)); end if;
  insert into public.ans_rf_falhas (espaco, pedido_id, por, em, motivo, texto) values (v.espaco, v.id, auth.uid(), q, m, t) returning id into fid;
  -- vira recado no pedido: chega no sino de quem cuida dele no escritório
  insert into public.ans_notas (espaco, pedido_id, tipo, texto, criado_por) values (v.espaco, v.id, 'nota', left('Não consegui concluir: ' || (nomes ->> m) || coalesce('. ' || t, '') || '.', 2000), auth.uid());
  return fid;
end $$;

-- lista do escritório: visitas que o técnico não conseguiu concluir e ainda não foram resolvidas
create or replace function public.ans_rf_falhas_lista(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(z order by z.em desc) from (select f.id, f.pedido_id, p.numero, p.titulo, p.etapa, p.agendado, cl.nome cliente, ans_privado.rf_nome(f.espaco, f.por) tecnico, f.motivo, f.texto, f.em
    from public.ans_rf_falhas f join public.ans_pedidos p on p.id = f.pedido_id left join public.ans_clientes cl on cl.id = p.cliente_id
    where f.espaco = p_espaco and f.resolvido_em is null and f.em > now() - interval '60 days' and ans_privado.vejo_pedido(p.id) order by f.em desc limit 100) z), '[]');
end $$;
create or replace function public.ans_rf_falha_resolver(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare f public.ans_rf_falhas;
begin
  select * into f from public.ans_rf_falhas where id = p_id;
  if not found or not nexo_privado.sou_membro(f.espaco) or not ans_privado.vejo_pedido(f.pedido_id) then raise exception 'Aviso não encontrado.'; end if;
  perform ans_privado.exige(f.espaco, 'vender');
  update public.ans_rf_falhas set resolvido_em = now(), resolvido_por = auth.uid() where id = f.id and resolvido_em is null;
end $$;

-- histórico de um aparelho: quem vê tudo, ou o técnico que tem visita aberta naquele cliente. Só pedidos das unidades da pessoa
create or replace function public.ans_aparelho_historico(p_equipamento uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e public.ans_equipamentos;
begin
  select * into e from public.ans_equipamentos where id = p_equipamento;
  if not found or not nexo_privado.sou_membro(e.espaco) or not (ans_privado.pode(e.espaco, 'vertudo') or exists (select 1 from public.ans_pedidos p where p.espaco = e.espaco and p.cliente_id = e.cliente_id
    and p.responsavel = auth.uid() and p.etapa in ('fila','fazendo','pronto') and ans_privado.vejo_pedido(p.id))) then raise exception 'Aparelho não encontrado.'; end if;
  return jsonb_build_object(
    'aparelho', jsonb_build_object('id', e.id, 'nome', e.nome, 'marca', e.marca, 'serie', e.serie, 'instalado', e.instalado, 'proxima', e.proxima, 'extra', e.extra, 'obs', e.obs),
    'servicos', coalesce((select jsonb_agg(z order by z.quando desc) from (
      select p.id, p.numero, p.titulo, p.etapa, coalesce(p.concluido_em, p.agendado, p.criado) quando, ans_privado.rf_nome(p.espaco, p.responsavel) tecnico,
        jsonb_array_length(p.lista) itens, (select count(*) from jsonb_array_elements(p.lista) x where (x ->> 'ok')::boolean) feitos,
        (select count(*) from public.ans_pmoc_exec x where x.pedido_id = p.id and x.equipamento_id = e.id and x.situacao = 'feito') rot_feitas,
        (select count(*) from public.ans_pmoc_exec x where x.pedido_id = p.id and x.equipamento_id = e.id and x.situacao = 'pendente') rot_pendentes,
        (select f.motivo from public.ans_rf_falhas f where f.pedido_id = p.id order by f.em desc limit 1) nao_concluiu
      from public.ans_pedidos p
      where p.espaco = e.espaco and p.cliente_id = e.cliente_id and p.etapa <> 'cancelado' and ans_privado.na_unidade(p.espaco, p.unidade_id)
        and (lower(p.objeto) = lower(e.nome) or exists (select 1 from public.ans_pmoc_exec x where x.pedido_id = p.id and x.equipamento_id = e.id)
          or exists (select 1 from public.ans_contratos k where k.id = p.contrato_id and e.id = any(k.equipamentos)))
      order by coalesce(p.concluido_em, p.agendado, p.criado) desc limit 30) z), '[]'));
end $$;

-- ------------------------------------------------------------ fila sem internet: as duas alterações novas do técnico, uma vez só por código
create table if not exists public.ans_rf_feitos (
  ref uuid primary key, espaco uuid not null references public.nexo_espacos(id) on delete cascade, usuario uuid not null,
  tipo text not null check (tipo in ('rotina','falhou')), pedido_id uuid, em timestamptz not null default now());
create index if not exists ans_rf_feitos_e on public.ans_rf_feitos (espaco, em);
alter table public.ans_rf_feitos enable row level security;
revoke all on public.ans_rf_feitos from public, anon, authenticated;

create or replace function public.ans_campo_rf(p_espaco uuid, p_ref uuid, p_tipo text, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ped uuid;
begin
  perform ans_privado.exige(p_espaco);
  if p_ref is null or p is null or jsonb_typeof(p) <> 'object' then raise exception 'Alteração sem código. Atualize o app e tente de novo.'; end if;
  if exists (select 1 from public.ans_rf_feitos f where f.ref = p_ref) then
    if not exists (select 1 from public.ans_rf_feitos f where f.ref = p_ref and f.espaco = p_espaco and f.usuario = auth.uid()) then raise exception 'Alteração repetida.'; end if;
    return jsonb_build_object('ja', true);
  end if;
  ped := nullif(p ->> 'pedido', '')::uuid;
  if not exists (select 1 from public.ans_pedidos x where x.id = ped and x.espaco = p_espaco) or not ans_privado.vejo_pedido(ped) then raise exception 'O pedido não está mais com você: pode ter passado para outra pessoa ou sido apagado.'; end if;
  if p_tipo = 'rotina' then perform public.ans_pmoc_marcar(ped, p);
  elsif p_tipo = 'falhou' then perform public.ans_nao_concluiu(ped, p);
  else raise exception 'Alteração desconhecida.';
  end if;
  insert into public.ans_rf_feitos (ref, espaco, usuario, tipo, pedido_id) values (p_ref, p_espaco, auth.uid(), p_tipo, ped);
  delete from public.ans_rf_feitos where espaco = p_espaco and em < now() - interval '60 days';
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------ 6) resumo do contrato e painel do PMOC
create or replace function public.ans_contrato_resumo(p_contrato uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k public.ans_contratos; h date := ans_privado.hoje(); de date; ate date; prev int := 0; inad jsonb;
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found or not nexo_privado.sou_membro(k.espaco) or not ans_privado.pode(k.espaco, 'vertudo') or not ans_privado.na_unidade(k.espaco, k.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  -- período: os últimos 12 meses de vigência até hoje
  de := greatest(k.inicio, (h - interval '12 months')::date); ate := least(h, coalesce(k.fim, h));
  if ate >= de then
    select count(*) into prev from generate_series(0, 12 * 50 / k.cada_meses) i where (k.inicio + make_interval(months => i * k.cada_meses))::date between de and ate;
  end if;
  if ans_privado.pode(k.espaco, 'receber') or ans_privado.pode(k.espaco, 'financeiro') then
    select case when count(*) > 0 then jsonb_build_object('n', count(*), 'valor', sum(l.valor), 'desde', min(l.vencimento)) end into inad
      from public.ans_lancamentos l where l.espaco = k.espaco and k.fixo_id is not null and l.fixo_id = k.fixo_id and l.tipo = 'entrada' and l.pago_em is null and l.estorno_de is null and l.vencimento < h;
  end if;
  return jsonb_build_object(
    'aparelhos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome) order by a.nome) from ans_privado.rf_aparelhos(k) a), '[]'),
    'todos_do_cliente', cardinality(k.equipamentos) = 0,
    'de', de, 'ate', ate, 'previstas', prev,
    'feitas', (select count(*) from public.ans_pedidos p where p.contrato_id = k.id and p.etapa = 'concluido' and p.contrato_data between de and ate),
    'atrasadas', (select count(*) from public.ans_pedidos p where p.contrato_id = k.id and p.etapa in ('fila','fazendo') and p.agendado < (h::timestamp at time zone 'America/Sao_Paulo')),
    'fim', k.fim, 'vencido', k.situacao = 'ativo' and k.fim is not null and k.fim < h, 'dias', case when k.fim is not null then k.fim - h end,
    'valor', k.valor, 'inadimplente', inad, 've_dinheiro', ans_privado.pode(k.espaco, 'receber') or ans_privado.pode(k.espaco, 'financeiro'),
    'pmoc', (select jsonb_build_object('art', x.art, 'art_tipo', x.art_tipo, 'art_validade', x.art_validade, 'resp_tecnico', x.resp_tecnico, 'resp_registro', x.resp_registro) from public.ans_pmoc x where x.contrato_id = k.id),
    'versoes', (select count(*) from public.ans_pmoc_versoes z where z.contrato_id = k.id));
end $$;

-- para a tela PMOC: ART, responsável e versões de cada contrato ativo, mais as visitas que o técnico não concluiu
create or replace function public.ans_pmoc_painel(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if not ans_privado.pode(p_espaco, 'vertudo') then return jsonb_build_object('contratos', '[]'::jsonb, 'falhas', '[]'::jsonb); end if;
  return jsonb_build_object(
    'contratos', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'art', x.art, 'art_tipo', x.art_tipo, 'art_validade', x.art_validade, 'resp_tecnico', x.resp_tecnico,
        'versoes', (select count(*) from public.ans_pmoc_versoes z where z.contrato_id = c.id), 'ultima', (select max(z.emitido) from public.ans_pmoc_versoes z where z.contrato_id = c.id)))
      from public.ans_contratos c left join public.ans_pmoc x on x.contrato_id = c.id where c.espaco = p_espaco and c.situacao = 'ativo' and ans_privado.na_unidade(c.espaco, c.unidade_id)), '[]'),
    'falhas', public.ans_rf_falhas_lista(p_espaco));
end $$;

-- ------------------------------------------------------------ permissões
revoke all on function public.ans_pmoc_salvar(uuid, jsonb) from public, anon;
revoke all on function public.ans_pmoc_marcar(uuid, jsonb) from public, anon;
revoke all on function public.ans_pmoc_visita(uuid) from public, anon;
revoke all on function public.ans_pmoc_completo(uuid) from public, anon;
revoke all on function public.ans_pmoc_emitir(uuid, jsonb) from public, anon;
revoke all on function public.ans_pmoc_versao(uuid) from public, anon;
revoke all on function public.ans_rf_listas(uuid) from public, anon;
revoke all on function public.ans_rf_listas_salvar(uuid, text, jsonb) from public, anon;
revoke all on function public.ans_nao_concluiu(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_falhas_lista(uuid) from public, anon;
revoke all on function public.ans_rf_falha_resolver(uuid) from public, anon;
revoke all on function public.ans_aparelho_historico(uuid) from public, anon;
revoke all on function public.ans_campo_rf(uuid, uuid, text, jsonb) from public, anon;
revoke all on function public.ans_contrato_resumo(uuid) from public, anon;
revoke all on function public.ans_pmoc_painel(uuid) from public, anon;
revoke all on function ans_privado.rf_hist_pmoc() from public, anon;
revoke all on function ans_privado.rf_hist_contrato() from public, anon;
grant execute on function public.ans_pmoc_salvar(uuid, jsonb) to authenticated;
grant execute on function public.ans_pmoc_marcar(uuid, jsonb) to authenticated;
grant execute on function public.ans_pmoc_visita(uuid) to authenticated;
grant execute on function public.ans_pmoc_completo(uuid) to authenticated;
grant execute on function public.ans_pmoc_emitir(uuid, jsonb) to authenticated;
grant execute on function public.ans_pmoc_versao(uuid) to authenticated;
grant execute on function public.ans_rf_listas(uuid) to authenticated;
grant execute on function public.ans_rf_listas_salvar(uuid, text, jsonb) to authenticated;
grant execute on function public.ans_nao_concluiu(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_falhas_lista(uuid) to authenticated;
grant execute on function public.ans_rf_falha_resolver(uuid) to authenticated;
grant execute on function public.ans_aparelho_historico(uuid) to authenticated;
grant execute on function public.ans_campo_rf(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.ans_contrato_resumo(uuid) to authenticated;
grant execute on function public.ans_pmoc_painel(uuid) to authenticated;
