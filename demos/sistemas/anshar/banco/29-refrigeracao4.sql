-- Anshar · refrigeração, parte 4 (21/12/2026). Rodar depois do 25. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- 1) Aviso da ART/TRT vencendo com antecedência configurável (30 dias de padrão), no painel do PMOC e no início do dono.
--    A prévia para conferência (com marca d'água) e o "Emitir" de novo depois de arrumar a ART são do app (refrigeracao.js).
-- 2) Técnico: "Tudo feito neste aparelho" e "Tudo feito na visita" num toque só (ans_pmoc_marcar_varios). Também pela fila sem internet.
--    "Não se aplica" que já estava marcado não muda; rotina já feita fica com o técnico e a hora de quando foi feita.
-- 3) "Não consegui concluir": os 7 motivos continuam e a empresa acrescenta motivos próprios (até 15) em ans_rf_config.
-- 4) Importação: o relatório "importados, ignorados, possíveis repetidos" é do app (novo-importar.js); aqui nada muda.
-- 5) Relatório para o cliente: o contrato num período (visitas feitas x previstas, não concluídas com motivo, rotinas por aparelho, fotos).
-- 6) Troca de aparelho no contrato: substituir ou desativar guarda o aparelho antigo com todo o histórico e registra a mudança.

-- ------------------------------------------------------------ 1 e 3) configuração da refrigeração por empresa
create table if not exists public.ans_rf_config (
  espaco uuid primary key references public.nexo_espacos(id) on delete cascade,
  aviso_dias int not null default 30 check (aviso_dias between 1 and 180),
  motivos jsonb not null default '[]' check (jsonb_typeof(motivos) = 'array' and jsonb_array_length(motivos) <= 15),
  por uuid, atualizado timestamptz not null default now());
alter table public.ans_rf_config enable row level security;
revoke all on public.ans_rf_config from public, anon, authenticated;

create or replace function ans_privado.rf_aviso_dias(e uuid) returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select c.aviso_dias from public.ans_rf_config c where c.espaco = e), 30) $$;
revoke all on function ans_privado.rf_aviso_dias(uuid) from public, anon;

create or replace function public.ans_rf_config(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_build_object('aviso_dias', c.aviso_dias, 'motivos', c.motivos) from public.ans_rf_config c where c.espaco = p_espaco), jsonb_build_object('aviso_dias', 30, 'motivos', '[]'::jsonb));
end $$;

-- p: {aviso_dias, motivos: ["texto", ...]} (só as chaves que vierem). Só a gestão muda
create or replace function public.ans_rf_config_salvar(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d int; m jsonb;
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Configuração inválida.'; end if;
  if p ? 'aviso_dias' then
    if coalesce(p ->> 'aviso_dias', '') !~ '^\d{1,3}$' or (p ->> 'aviso_dias')::int not between 1 and 180 then raise exception 'O aviso da ART vai de 1 a 180 dias antes.'; end if;
    d := (p ->> 'aviso_dias')::int;
  end if;
  if p ? 'motivos' then
    if jsonb_typeof(p -> 'motivos') <> 'array' or jsonb_array_length(p -> 'motivos') > 15 or exists (select 1 from jsonb_array_elements(p -> 'motivos') x
      where jsonb_typeof(x) <> 'string' or char_length(regexp_replace(btrim(x #>> '{}'), '\s+', ' ', 'g')) not between 3 and 60) then raise exception 'Cada motivo tem de 3 a 60 letras, até 15 motivos.'; end if;
    select coalesce(jsonb_agg(to_jsonb(t) order by o), '[]') into m from (select distinct on (lower(t)) t, o from (select regexp_replace(btrim(x #>> '{}'), '\s+', ' ', 'g') t, o from jsonb_array_elements(p -> 'motivos') with ordinality e(x, o)) a order by lower(t), o) b;
  end if;
  insert into public.ans_rf_config as c (espaco, aviso_dias, motivos, por) values (p_espaco, coalesce(d, 30), coalesce(m, '[]'), auth.uid())
    on conflict (espaco) do update set aviso_dias = coalesce(d, c.aviso_dias), motivos = coalesce(m, c.motivos), por = auth.uid(), atualizado = now();
  return public.ans_rf_config(p_espaco);
end $$;

-- ------------------------------------------------------------ 6) aparelho desativado (saiu do local ou foi trocado) e o registro das trocas
alter table public.ans_equipamentos add column if not exists desativado date;
create table if not exists public.ans_rf_trocas (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  contrato_id uuid not null references public.ans_contratos(id) on delete cascade,
  antigo uuid not null references public.ans_equipamentos(id) on delete cascade, novo uuid references public.ans_equipamentos(id) on delete set null,
  data date not null, motivo text not null check (char_length(motivo) between 3 and 200), por uuid, em timestamptz not null default now());
create index if not exists ans_rf_trocas_k on public.ans_rf_trocas (contrato_id, data);
alter table public.ans_rf_trocas enable row level security;
revoke all on public.ans_rf_trocas from public, anon, authenticated;

-- os aparelhos de um contrato (troca a do 24): o desativado sai da lista; o histórico dele continua guardado
create or replace function ans_privado.rf_aparelhos(k public.ans_contratos) returns setof public.ans_equipamentos language sql stable security definer set search_path = '' as $$
  select e.* from public.ans_equipamentos e where e.espaco = k.espaco and e.cliente_id = k.cliente_id and e.desativado is null
    and (e.id = any(k.equipamentos) or (cardinality(k.equipamentos) = 0 and (k.local_id is null or e.local_id is null or e.local_id = k.local_id))) order by e.nome limit 300 $$;
revoke all on function ans_privado.rf_aparelhos(public.ans_contratos) from public, anon;

-- as trocas de um contrato, para o plano e o relatório
create or replace function ans_privado.rf_trocas(p_contrato uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'data', t.data, 'motivo', t.motivo, 'em', t.em, 'por', ans_privado.rf_nome(t.espaco, t.por),
      'antigo', jsonb_build_object('id', a.id, 'nome', a.nome, 'marca', a.marca, 'serie', a.serie, 'extra', a.extra),
      'novo', case when n.id is not null then jsonb_build_object('id', n.id, 'nome', n.nome, 'marca', n.marca, 'serie', n.serie, 'extra', n.extra) end) order by t.data, t.em), '[]')
  from public.ans_rf_trocas t join public.ans_equipamentos a on a.id = t.antigo left join public.ans_equipamentos n on n.id = t.novo where t.contrato_id = p_contrato $$;
revoke all on function ans_privado.rf_trocas(uuid) from public, anon;

-- p: {antigo, novo (aparelho do cliente) ou novo_dados {nome, marca, serie, extra}, motivo, data}. Sem novo: só desativa
create or replace function public.ans_rf_trocar_aparelho(p_contrato uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.ans_contratos; a public.ans_equipamentos; nv uuid; nd jsonb; ex jsonb; mo text; dt date := ans_privado.hoje(); nome_novo text;
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found or not nexo_privado.sou_membro(k.espaco) or not ans_privado.na_unidade(k.espaco, k.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  perform ans_privado.exige(k.espaco, 'vender'); perform ans_privado.exige_unidade(k.espaco, k.unidade_id); perform ans_privado.exige_plano(k.espaco, 'agenda');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Troca inválida.'; end if;
  perform pg_advisory_xact_lock(hashtext('pmoc' || k.id::text));
  select * into a from public.ans_equipamentos e where e.id = nullif(p ->> 'antigo', '')::uuid;
  if a.id is null or not exists (select 1 from ans_privado.rf_aparelhos(k) x where x.id = a.id) then raise exception 'Escolha um aparelho que está no contrato.'; end if;
  mo := nullif(left(regexp_replace(btrim(coalesce(p ->> 'motivo', '')), '\s+', ' ', 'g'), 200), '');
  if mo is null or char_length(mo) < 3 then raise exception 'Escreva por que o aparelho saiu (ex.: queimou o compressor, o cliente trocou).'; end if;
  if nullif(p ->> 'data', '') is not null then
    if (p ->> 'data') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Confira a data da troca.'; end if;
    dt := (p ->> 'data')::date;
    if dt > ans_privado.hoje() + 30 or dt < ans_privado.hoje() - 400 then raise exception 'A data da troca vai de 13 meses atrás até 30 dias à frente.'; end if;
  end if;
  -- o novo: um aparelho do cliente que ainda não está no contrato, ou um cadastrado agora
  if nullif(p ->> 'novo', '') is not null then
    select e.id, e.nome into nv, nome_novo from public.ans_equipamentos e where e.id = (p ->> 'novo')::uuid and e.espaco = k.espaco and e.cliente_id = k.cliente_id and e.desativado is null;
    if nv is null or nv = a.id then raise exception 'Escolha o aparelho novo entre os do cliente.'; end if;
    if nv = any(k.equipamentos) then raise exception 'O aparelho novo já está no contrato.'; end if;
  elsif jsonb_typeof(p -> 'novo_dados') = 'object' then
    nd := p -> 'novo_dados'; nome_novo := nullif(left(btrim(coalesce(nd ->> 'nome', '')), 160), '');
    if nome_novo is null then raise exception 'Dê um nome ao aparelho novo (o tipo, o local ou a identificação bastam).'; end if;
    select coalesce(jsonb_object_agg(x.key, left(btrim(x.value), 160)), '{}') into ex from jsonb_each_text(case when jsonb_typeof(nd -> 'extra') = 'object' then nd -> 'extra' else '{}' end) x
      where x.key ~ '^[a-z_]{1,30}$' and btrim(coalesce(x.value, '')) <> '';
    if char_length(ex::text) > 2000 then raise exception 'Dados do aparelho novo grandes demais.'; end if;
    insert into public.ans_equipamentos (espaco, cliente_id, nome, marca, serie, revisar_meses, proxima, local_id, extra)
      values (k.espaco, k.cliente_id, nome_novo, nullif(left(btrim(coalesce(nd ->> 'marca', '')), 80), ''), nullif(left(btrim(coalesce(nd ->> 'serie', '')), 80), ''), a.revisar_meses, a.proxima, a.local_id, ex) returning id into nv;
  end if;
  if nv is null and cardinality(k.equipamentos) = 1 then raise exception 'É o único aparelho do contrato: troque por outro em vez de só desativar.'; end if;
  update public.ans_equipamentos set desativado = dt where id = a.id;
  if cardinality(k.equipamentos) > 0 then
    update public.ans_contratos set equipamentos = case when nv is null then array_remove(equipamentos, a.id) else array_replace(equipamentos, a.id, nv) end where id = k.id;
  end if;
  insert into public.ans_rf_trocas (espaco, contrato_id, antigo, novo, data, motivo, por) values (k.espaco, k.id, a.id, nv, dt, mo, auth.uid());
  insert into public.ans_pmoc_hist (espaco, contrato_id, por, texto) values (k.espaco, k.id, auth.uid(), left(case when nv is null then 'Aparelho desativado: ' || a.nome else 'Aparelho trocado: ' || a.nome || ' saiu, entrou ' || nome_novo end
    || ' em ' || to_char(dt, 'DD/MM/YYYY') || ' (' || mo || '). O histórico do antigo continua guardado.', 300));
  return jsonb_build_object('antigo', a.id, 'novo', nv, 'data', dt);
end $$;

-- ------------------------------------------------------------ 3) motivos próprios no "não consegui concluir"
alter table public.ans_rf_falhas add column if not exists motivo_proprio text check (char_length(motivo_proprio) <= 60);
alter table public.ans_rf_falhas drop constraint if exists ans_rf_falhas_motivo_check;
alter table public.ans_rf_falhas add constraint ans_rf_falhas_motivo_check check (motivo in ('cliente_ausente','sem_acesso','falta_peca','precisa_gas','sem_tempo','sem_seguranca','outro','proprio'));
-- o motivo como a tela mostra: a chave dos 7, ou "proprio:texto"
create or replace function ans_privado.rf_motivo(m text, pr text) returns text language sql immutable security definer set search_path = '' as $$
  select case when m = 'proprio' then 'proprio:' || coalesce(pr, '') else m end $$;
revoke all on function ans_privado.rf_motivo(text, text) from public, anon;

-- troca a do 25: p ganha {motivo: 'proprio', proprio: 'texto'} para os motivos da empresa
create or replace function public.ans_nao_concluiu(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; m text; pr text; t text; q timestamptz := now(); nd timestamptz; fid uuid;
  nomes jsonb := '{"cliente_ausente":"cliente não estava","sem_acesso":"sem acesso ao local ou ao aparelho","falta_peca":"faltou peça ou material","precisa_gas":"precisa de gás ou de outra visita","sem_tempo":"não deu tempo","sem_seguranca":"sem segurança (chuva, altura, elétrica)","outro":"outro motivo"}';
begin
  v := ans_privado.trava_pedido(p_pedido);
  perform ans_privado.exige(v.espaco, 'mover');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Escolha o motivo.'; end if;
  if v.etapa not in ('fila','fazendo','pronto') then raise exception 'Pedido %: não está aberto, não dá para marcar que não concluiu.', v.numero; end if;
  m := p ->> 'motivo'; t := nullif(left(btrim(coalesce(p ->> 'texto', '')), 500), '');
  if m = 'proprio' then
    pr := nullif(left(regexp_replace(btrim(coalesce(p ->> 'proprio', '')), '\s+', ' ', 'g'), 60), '');
    if pr is null or char_length(pr) < 3 then raise exception 'Escolha o motivo.'; end if;
  elsif m is null or not nomes ? m then raise exception 'Escolha o motivo.'; end if;
  if m = 'outro' and t is null then raise exception 'Escreva o que aconteceu.'; end if;
  if nullif(p ->> 'quando', '') is not null then q := least(now(), greatest(now() - interval '7 days', (p ->> 'quando')::timestamptz)); end if;
  if nullif(p ->> 'nova_data', '') is not null then
    if (p ->> 'nova_data') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' then raise exception 'Confira a nova data da visita.'; end if;
    nd := (p ->> 'nova_data')::timestamptz;
    if nd < q - interval '1 hour' then raise exception 'A nova data já passou. Escolha outro dia ou hora.'; end if;
    if nd > q + interval '120 days' then raise exception 'A nova data vai até 120 dias. Para mais longe, combine com o escritório.'; end if;
  end if;
  insert into public.ans_rf_falhas (espaco, pedido_id, por, em, motivo, motivo_proprio, texto, nova_data) values (v.espaco, v.id, auth.uid(), q, m, pr, t, nd) returning id into fid;
  if nd is not null then update public.ans_pedidos set agendado = nd where id = v.id; end if;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto, criado_por) values (v.espaco, v.id, 'nota', left('Não consegui concluir: ' || coalesce(lower(pr), nomes ->> m) || coalesce('. ' || t, '')
    || coalesce('. Volta marcada para ' || to_char(nd at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI'), '') || '.', 2000), auth.uid());
  return fid;
end $$;

-- lista do escritório (troca a do 25): motivo próprio vem como "proprio:texto"
create or replace function public.ans_rf_falhas_lista(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(z order by z.em desc) from (select f.id, f.pedido_id, p.numero, p.titulo, p.etapa, p.agendado, cl.nome cliente, ans_privado.rf_nome(f.espaco, f.por) tecnico, ans_privado.rf_motivo(f.motivo, f.motivo_proprio) motivo, f.texto, f.em, f.nova_data
    from public.ans_rf_falhas f join public.ans_pedidos p on p.id = f.pedido_id left join public.ans_clientes cl on cl.id = p.cliente_id
    where f.espaco = p_espaco and f.resolvido_em is null and f.em > now() - interval '60 days' and ans_privado.vejo_pedido(p.id) order by f.em desc limit 100) z), '[]');
end $$;

-- histórico do aparelho (troca a do 25): motivo próprio e a data em que o aparelho saiu
create or replace function public.ans_aparelho_historico(p_equipamento uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e public.ans_equipamentos;
begin
  select * into e from public.ans_equipamentos where id = p_equipamento;
  if not found or not nexo_privado.sou_membro(e.espaco) or not (ans_privado.pode(e.espaco, 'vertudo') or exists (select 1 from public.ans_pedidos p where p.espaco = e.espaco and p.cliente_id = e.cliente_id
    and p.responsavel = auth.uid() and p.etapa in ('fila','fazendo','pronto') and ans_privado.vejo_pedido(p.id))) then raise exception 'Aparelho não encontrado.'; end if;
  return jsonb_build_object(
    'aparelho', jsonb_build_object('id', e.id, 'nome', e.nome, 'marca', e.marca, 'serie', e.serie, 'instalado', e.instalado, 'proxima', e.proxima, 'extra', e.extra, 'obs', e.obs, 'desativado', e.desativado,
      'troca', (select jsonb_build_object('data', t.data, 'motivo', t.motivo, 'novo', n.nome) from public.ans_rf_trocas t left join public.ans_equipamentos n on n.id = t.novo where t.antigo = e.id order by t.em desc limit 1)),
    'servicos', coalesce((select jsonb_agg(z order by z.quando desc) from (
      select p.id, p.numero, p.titulo, p.etapa, coalesce(p.concluido_em, p.agendado, p.criado) quando, ans_privado.rf_nome(p.espaco, p.responsavel) tecnico,
        jsonb_array_length(p.lista) itens, (select count(*) from jsonb_array_elements(p.lista) x where (x ->> 'ok')::boolean) feitos,
        (select count(*) from public.ans_pmoc_exec x where x.pedido_id = p.id and x.equipamento_id = e.id and x.situacao = 'feito') rot_feitas,
        (select count(*) from public.ans_pmoc_exec x where x.pedido_id = p.id and x.equipamento_id = e.id and x.situacao = 'pendente') rot_pendentes,
        (select jsonb_agg(jsonb_build_object('rotina', x.rotina, 'motivo', x.motivo) order by x.rotina) from public.ans_pmoc_exec x where x.pedido_id = p.id and x.equipamento_id = e.id and x.situacao = 'nao_aplica') nao_aplica,
        (select ans_privado.rf_motivo(f.motivo, f.motivo_proprio) from public.ans_rf_falhas f where f.pedido_id = p.id order by f.em desc limit 1) nao_concluiu,
        ans_privado.rf_frustrada(p.id) frustrada
      from public.ans_pedidos p
      where p.espaco = e.espaco and p.cliente_id = e.cliente_id and p.etapa <> 'cancelado' and ans_privado.na_unidade(p.espaco, p.unidade_id)
        and (lower(p.objeto) = lower(e.nome) or exists (select 1 from public.ans_pmoc_exec x where x.pedido_id = p.id and x.equipamento_id = e.id)
          or exists (select 1 from public.ans_contratos k where k.id = p.contrato_id and e.id = any(k.equipamentos)))
      order by coalesce(p.concluido_em, p.agendado, p.criado) desc limit 30) z), '[]'));
end $$;

-- ------------------------------------------------------------ 2) tudo feito de uma vez. p: {marcas: [{aparelho, rotina}], quando}
-- vira "feito" com quem marca e a hora; "não se aplica" e o que já estava feito ficam como estavam
create or replace function public.ans_pmoc_marcar_varios(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; k public.ans_contratos; q timestamptz := now(); x jsonb; eq uuid; r text; n int := 0; ja int := 0;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(p -> 'marcas') <> 'array' then raise exception 'Marcação inválida.'; end if;
  if jsonb_array_length(p -> 'marcas') > 1500 then raise exception 'Rotinas demais de uma vez.'; end if;
  if v.contrato_id is null then raise exception 'Pedido %: não é visita de contrato.', v.numero; end if;
  if v.etapa in ('orcamento','cancelado') or (v.etapa = 'concluido' and v.concluido_em < now() - interval '2 days') then raise exception 'Pedido %: está encerrado, as rotinas não mudam mais.', v.numero; end if;
  select * into k from public.ans_contratos where id = v.contrato_id;
  if nullif(p ->> 'quando', '') is not null then q := least(now(), greatest(now() - interval '7 days', (p ->> 'quando')::timestamptz)); end if;
  perform 1 from public.ans_pedidos where id = v.id for update;
  for x in select * from jsonb_array_elements(p -> 'marcas') loop
    if jsonb_typeof(x) <> 'object' then raise exception 'Marcação inválida.'; end if;
    eq := nullif(x ->> 'aparelho', '')::uuid; r := btrim(coalesce(x ->> 'rotina', ''));
    if char_length(r) not between 1 and 120 then raise exception 'Rotina sem nome.'; end if;
    if eq is not null and not exists (select 1 from ans_privado.rf_aparelhos(k) a where a.id = eq) then raise exception 'Um dos aparelhos não está mais no contrato. Atualize a tela.'; end if;
    if exists (select 1 from public.ans_pmoc_exec e where e.pedido_id = v.id and e.equipamento_id is not distinct from eq and e.rotina = r and e.situacao in ('feito','nao_aplica')) then ja := ja + 1; continue; end if;
    update public.ans_pmoc_exec e set situacao = 'feito', motivo = null, por = auth.uid(), em = q where e.pedido_id = v.id and e.equipamento_id is not distinct from eq and e.rotina = r;
    if not found then
      if (select count(*) from public.ans_pmoc_exec e where e.pedido_id = v.id) >= 3000 then raise exception 'Visita com marcações demais.'; end if;
      insert into public.ans_pmoc_exec (espaco, contrato_id, pedido_id, equipamento_id, rotina, situacao, por, em) values (v.espaco, k.id, v.id, eq, r, 'feito', auth.uid(), q);
    end if;
    n := n + 1;
  end loop;
  return jsonb_build_object('feitas', n, 'ja_estavam', ja);
end $$;

-- fila sem internet (troca a do 24): ganha 'rotinas' (tudo feito de uma vez)
alter table public.ans_rf_feitos drop constraint if exists ans_rf_feitos_tipo_check;
alter table public.ans_rf_feitos add constraint ans_rf_feitos_tipo_check check (tipo in ('rotina','falhou','rotinas'));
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
  elsif p_tipo = 'rotinas' then perform public.ans_pmoc_marcar_varios(ped, p);
  elsif p_tipo = 'falhou' then perform public.ans_nao_concluiu(ped, p);
  else raise exception 'Alteração desconhecida.';
  end if;
  insert into public.ans_rf_feitos (ref, espaco, usuario, tipo, pedido_id) values (p_ref, p_espaco, auth.uid(), p_tipo, ped);
  delete from public.ans_rf_feitos where espaco = p_espaco and em < now() - interval '60 days';
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------ o plano completo (troca a do 25): sem os aparelhos desativados, com as trocas e o motivo próprio
create or replace function public.ans_pmoc_completo(p_contrato uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k public.ans_contratos; o jsonb; h date := ans_privado.hoje();
begin
  o := public.ans_pmoc_plano(p_contrato); -- confere quem pode ver
  select * into k from public.ans_contratos where id = p_contrato;
  return o || jsonb_build_object(
    'aparelhos', coalesce((select jsonb_agg(a order by o2) from jsonb_array_elements(o -> 'aparelhos') with ordinality z(a, o2)
      where not exists (select 1 from public.ans_equipamentos e where e.id = (a ->> 'id')::uuid and e.desativado is not null)), '[]'),
    'trocas', ans_privado.rf_trocas(k.id),
    'aviso_dias', ans_privado.rf_aviso_dias(k.espaco),
    'pmoc', coalesce(o -> 'pmoc', '{}') || coalesce((select jsonb_build_object('resp_tecnico', x.resp_tecnico, 'resp_registro', x.resp_registro, 'art_tipo', x.art_tipo, 'art_validade', x.art_validade) from public.ans_pmoc x where x.contrato_id = k.id), '{}'),
    'visitas', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'data', p.contrato_data, 'etapa', p.etapa, 'agendado', p.agendado, 'concluido_em', p.concluido_em, 'tecnico', ans_privado.rf_nome(k.espaco, p.responsavel),
        'frustrada', ans_privado.rf_frustrada(p.id),
        'falha', (select jsonb_build_object('motivo', ans_privado.rf_motivo(f.motivo, f.motivo_proprio), 'texto', f.texto, 'em', f.em, 'nova_data', f.nova_data) from public.ans_rf_falhas f where f.pedido_id = p.id order by f.em desc limit 1)) order by p.contrato_data)
      from public.ans_pedidos p where p.espaco = k.espaco and p.contrato_id = k.id and p.etapa <> 'cancelado' and p.contrato_data > h - 400 and p.contrato_data <= h + 45 and ans_privado.vejo_pedido(p.id)), '[]'),
    'execucao', coalesce((select jsonb_agg(jsonb_build_object('pedido', x.pedido_id, 'aparelho', x.equipamento_id, 'rotina', x.rotina, 'situacao', x.situacao, 'motivo', x.motivo, 'por', ans_privado.rf_nome(k.espaco, x.por), 'em', x.em) order by x.em)
      from public.ans_pmoc_exec x join public.ans_pedidos p on p.id = x.pedido_id where x.contrato_id = k.id and p.contrato_data > h - 400 and ans_privado.vejo_pedido(p.id)), '[]'),
    'versoes', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'versao', z.versao, 'emitido', z.emitido, 'por', ans_privado.rf_nome(k.espaco, z.por)) order by z.versao desc) from (select * from public.ans_pmoc_versoes w where w.contrato_id = k.id order by w.versao desc limit 50) z), '[]'),
    'alteracoes', coalesce((select jsonb_agg(jsonb_build_object('em', z.em, 'por', ans_privado.rf_nome(k.espaco, z.por), 'texto', z.texto) order by z.em desc) from (select * from public.ans_pmoc_hist w where w.contrato_id = k.id order by w.em desc limit 40) z), '[]'),
    'bloqueio', ans_privado.rf_art_bloqueio(k.id));
end $$;

-- painel do PMOC (troca a do 24): o aviso da empresa e o bloqueio de cada contrato
create or replace function public.ans_pmoc_painel(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if not ans_privado.pode(p_espaco, 'vertudo') then return jsonb_build_object('contratos', '[]'::jsonb, 'falhas', '[]'::jsonb, 'aviso_dias', ans_privado.rf_aviso_dias(p_espaco)); end if;
  return jsonb_build_object(
    'aviso_dias', ans_privado.rf_aviso_dias(p_espaco),
    'contratos', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'numero', c.numero, 'titulo', c.titulo, 'cliente', cl.nome, 'art', x.art, 'art_tipo', x.art_tipo, 'art_validade', x.art_validade, 'resp_tecnico', x.resp_tecnico,
        'bloqueio', ans_privado.rf_art_bloqueio(c.id),
        'versoes', (select count(*) from public.ans_pmoc_versoes z where z.contrato_id = c.id), 'ultima', (select max(z.emitido) from public.ans_pmoc_versoes z where z.contrato_id = c.id)))
      from public.ans_contratos c left join public.ans_pmoc x on x.contrato_id = c.id left join public.ans_clientes cl on cl.id = c.cliente_id
      where c.espaco = p_espaco and c.situacao = 'ativo' and ans_privado.na_unidade(c.espaco, c.unidade_id)), '[]'),
    'falhas', public.ans_rf_falhas_lista(p_espaco));
end $$;

-- ------------------------------------------------------------ 5) relatório do contrato para o cliente, num período (até 13 meses)
create or replace function public.ans_rf_relatorio(p_contrato uuid, p_de date, p_ate date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k public.ans_contratos; de date; ate date; prev int := 0; vs uuid[];
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found or not nexo_privado.sou_membro(k.espaco) or not ans_privado.pode(k.espaco, 'vertudo') or not ans_privado.na_unidade(k.espaco, k.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  if p_de is null or p_ate is null or p_ate < p_de then raise exception 'Confira o período do relatório.'; end if;
  if p_ate - p_de > 400 then raise exception 'O relatório vai até 13 meses. Escolha um período menor.'; end if;
  de := greatest(p_de, k.inicio); ate := least(p_ate, coalesce(k.fim, p_ate));
  if ate >= de then
    select count(*) into prev from generate_series(0, 12 * 50 / k.cada_meses) i where (k.inicio + make_interval(months => i * k.cada_meses))::date between de and ate;
  end if;
  select coalesce(array_agg(p.id), '{}') into vs from public.ans_pedidos p
    where p.espaco = k.espaco and p.contrato_id = k.id and p.etapa <> 'cancelado' and p.contrato_data between p_de and p_ate and ans_privado.vejo_pedido(p.id);
  return jsonb_build_object(
    'de', p_de, 'ate', p_ate, 'hoje', ans_privado.hoje(), 'previstas', prev,
    'contrato', jsonb_build_object('id', k.id, 'numero', k.numero, 'titulo', k.titulo, 'cada_meses', k.cada_meses, 'inicio', k.inicio, 'fim', k.fim, 'situacao', k.situacao),
    'empresa', (select jsonb_build_object('nome', c.nome, 'documento', c.documento, 'telefone', c.telefone, 'endereco', c.endereco, 'logo', c.logo) from public.ans_config c where c.espaco = k.espaco),
    'cliente', (select jsonb_build_object('nome', c.nome, 'documento', c.documento, 'telefone', c.telefone, 'endereco', c.endereco) from public.ans_clientes c where c.id = k.cliente_id),
    'local', (select jsonb_build_object('nome', l.nome, 'endereco', l.endereco) from public.ans_locais l where l.id = k.local_id),
    'aparelhos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'marca', a.marca, 'serie', a.serie, 'extra', a.extra) order by a.nome) from ans_privado.rf_aparelhos(k) a), '[]'),
    'trocas', ans_privado.rf_trocas(k.id),
    'visitas', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'data', p.contrato_data, 'etapa', p.etapa, 'agendado', p.agendado, 'concluido_em', p.concluido_em, 'tecnico', ans_privado.rf_nome(k.espaco, p.responsavel),
        'frustrada', ans_privado.rf_frustrada(p.id),
        'falha', (select jsonb_build_object('motivo', ans_privado.rf_motivo(f.motivo, f.motivo_proprio), 'texto', f.texto, 'em', f.em, 'nova_data', f.nova_data) from public.ans_rf_falhas f where f.pedido_id = p.id order by f.em desc limit 1)) order by p.contrato_data)
      from public.ans_pedidos p where p.id = any(vs)), '[]'),
    'execucao', coalesce((select jsonb_agg(jsonb_build_object('pedido', x.pedido_id, 'aparelho', x.equipamento_id, 'rotina', x.rotina, 'situacao', x.situacao, 'motivo', x.motivo, 'por', ans_privado.rf_nome(k.espaco, x.por), 'em', x.em) order by x.em)
      from public.ans_pmoc_exec x where x.pedido_id = any(vs)), '[]'),
    'fotos_total', (select count(*) from public.ans_fotos f where f.pedido_id = any(vs)),
    'fotos', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'pedido', z.pedido_id, 'foto', z.foto, 'legenda', z.legenda, 'em', z.criado) order by z.criado)
      from (select f.* from public.ans_fotos f where f.pedido_id = any(vs) order by f.criado desc limit 12) z), '[]'));
end $$;

-- ------------------------------------------------------------ permissões
revoke all on function public.ans_rf_config(uuid) from public, anon;
revoke all on function public.ans_rf_config_salvar(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_trocar_aparelho(uuid, jsonb) from public, anon;
revoke all on function public.ans_nao_concluiu(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_falhas_lista(uuid) from public, anon;
revoke all on function public.ans_aparelho_historico(uuid) from public, anon;
revoke all on function public.ans_pmoc_marcar_varios(uuid, jsonb) from public, anon;
revoke all on function public.ans_campo_rf(uuid, uuid, text, jsonb) from public, anon;
revoke all on function public.ans_pmoc_completo(uuid) from public, anon;
revoke all on function public.ans_pmoc_painel(uuid) from public, anon;
revoke all on function public.ans_rf_relatorio(uuid, date, date) from public, anon;
grant execute on function public.ans_rf_config(uuid) to authenticated;
grant execute on function public.ans_rf_config_salvar(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_trocar_aparelho(uuid, jsonb) to authenticated;
grant execute on function public.ans_nao_concluiu(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_falhas_lista(uuid) to authenticated;
grant execute on function public.ans_aparelho_historico(uuid) to authenticated;
grant execute on function public.ans_pmoc_marcar_varios(uuid, jsonb) to authenticated;
grant execute on function public.ans_campo_rf(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.ans_pmoc_completo(uuid) to authenticated;
grant execute on function public.ans_pmoc_painel(uuid) to authenticated;
grant execute on function public.ans_rf_relatorio(uuid, date, date) to authenticated;
