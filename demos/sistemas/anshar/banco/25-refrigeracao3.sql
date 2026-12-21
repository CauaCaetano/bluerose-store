-- Anshar · refrigeração, parte 3 (21/12/2026). Rodar depois do 24. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- 1) Emitir o plano PMOC fica bloqueado sem ART ou TRT em dia: sem número, sem validade, vencida, ou responsável técnico sem nome ou
--    registro (o do contrato; se o contrato não tem, o da empresa). O aviso de vencimento do 24 continua.
-- 2) Rotina marcada como "não se aplica" exige o porquê (texto curto), guardado e mostrado na visita, no plano e no histórico do aparelho.
-- 3) "Não consegui concluir": já escolhe a nova data (reagenda a visita) na mesma tela; as fotos vão pela ans_anexar de sempre.
--    Visita frustrada não conta como feita no resumo do contrato: entra à parte, em "não concluídas".
-- 4) Aparelho: marca e série nas colunas de sempre; modelo e identificação (etiqueta, ex.: "Sala 2 - evaporadora 3") no extra,
--    com tamanho conferido aqui. Tudo volta na visita, no plano e no histórico.
-- 5) O aviso "mudou no escritório enquanto você estava sem internet" é do app (campo.js); o banco continua decidindo como no 21 e no 24.

-- ------------------------------------------------------------ 4) modelo e identificação do aparelho (no extra, até 160 letras cada)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ans_equip_rf_extra' and conrelid = 'public.ans_equipamentos'::regclass) then
    alter table public.ans_equipamentos add constraint ans_equip_rf_extra check (char_length(coalesce(extra ->> 'modelo', '')) <= 160 and char_length(coalesce(extra ->> 'etiqueta', '')) <= 160) not valid;
  end if;
end $$;

-- ------------------------------------------------------------ 1) o que impede emitir o plano (nulo: pode emitir)
create or replace function ans_privado.rf_art_bloqueio(p_contrato uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare k public.ans_contratos; x public.ans_pmoc; nome text; reg text; t text; l text[] := '{}';
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found then return 'Contrato não encontrado.'; end if;
  select * into x from public.ans_pmoc where contrato_id = k.id;
  -- o responsável do contrato; sem ele, o da empresa
  if nullif(btrim(coalesce(x.resp_tecnico, '')), '') is not null then nome := x.resp_tecnico; reg := x.resp_registro;
  else select c.resp_tecnico, c.resp_registro into nome, reg from public.ans_config c where c.espaco = k.espaco; end if;
  t := coalesce(x.art_tipo, 'ART ou TRT');
  if nullif(btrim(coalesce(nome, '')), '') is null then l := l || 'falta o nome do responsável técnico'::text; end if;
  if nullif(btrim(coalesce(reg, '')), '') is null then l := l || 'falta o registro do responsável técnico (CREA ou CFT)'::text; end if;
  if nullif(btrim(coalesce(x.art, '')), '') is null then l := l || ('falta o número da ' || t); end if;
  if x.art_validade is null then l := l || ('falta a validade da ' || t);
  elsif x.art_validade < ans_privado.hoje() then l := l || ('a ' || t || ' venceu em ' || to_char(x.art_validade, 'DD/MM/YYYY')); end if;
  if cardinality(l) = 0 then return null; end if;
  return 'O plano não pode ser emitido: ' || array_to_string(l, '; ') || '.';
end $$;
revoke all on function ans_privado.rf_art_bloqueio(uuid) from public, anon;

-- ------------------------------------------------------------ 2) "não se aplica" com o porquê
alter table public.ans_pmoc_exec add column if not exists motivo text check (char_length(motivo) <= 200);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ans_pmoc_exec_na_motivo' and conrelid = 'public.ans_pmoc_exec'::regclass) then
    alter table public.ans_pmoc_exec add constraint ans_pmoc_exec_na_motivo check (situacao <> 'nao_aplica' or char_length(btrim(coalesce(motivo, ''))) >= 3) not valid;
  end if;
end $$;

-- marca uma rotina numa visita. p: {aparelho, rotina, situacao, motivo, quando}. Troca a do 24: "não se aplica" pede o motivo
create or replace function public.ans_pmoc_marcar(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; k public.ans_contratos; eq uuid; r text; s text; mo text; q timestamptz := now();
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
  mo := nullif(left(regexp_replace(btrim(coalesce(p ->> 'motivo', '')), '\s+', ' ', 'g'), 200), '');
  if s <> 'nao_aplica' then mo := null;
  elsif mo is null or char_length(mo) < 3 then raise exception 'Escreva por que esta rotina não se aplica (ex.: o aparelho não tem condensadora externa).'; end if;
  if nullif(p ->> 'quando', '') is not null then q := least(now(), greatest(now() - interval '7 days', (p ->> 'quando')::timestamptz)); end if;
  perform 1 from public.ans_pedidos where id = v.id for update;
  update public.ans_pmoc_exec x set situacao = s, motivo = mo, por = auth.uid(), em = q where x.pedido_id = v.id and x.equipamento_id is not distinct from eq and x.rotina = r;
  if not found then
    if (select count(*) from public.ans_pmoc_exec x where x.pedido_id = v.id) >= 3000 then raise exception 'Visita com marcações demais.'; end if;
    insert into public.ans_pmoc_exec (espaco, contrato_id, pedido_id, equipamento_id, rotina, situacao, motivo, por, em) values (v.espaco, k.id, v.id, eq, r, s, mo, auth.uid(), q);
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- o que o técnico precisa para marcar as rotinas (troca a do 24: série do aparelho e o porquê do "não se aplica")
create or replace function public.ans_pmoc_visita(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; k public.ans_contratos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  if v.contrato_id is null then return null; end if;
  select * into k from public.ans_contratos where id = v.contrato_id;
  return jsonb_build_object('pedido', v.id, 'data', v.contrato_data, 'etapa', v.etapa,
    'contrato', jsonb_build_object('id', k.id, 'numero', k.numero, 'titulo', k.titulo, 'cada_meses', k.cada_meses, 'inicio', k.inicio),
    'aparelhos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'marca', a.marca, 'serie', a.serie, 'extra', a.extra) order by a.nome) from ans_privado.rf_aparelhos(k) a), '[]'),
    'marcas', coalesce((select jsonb_agg(jsonb_build_object('aparelho', x.equipamento_id, 'rotina', x.rotina, 'situacao', x.situacao, 'motivo', x.motivo, 'por', ans_privado.rf_nome(v.espaco, x.por), 'em', x.em) order by x.em) from public.ans_pmoc_exec x where x.pedido_id = v.id), '[]'));
end $$;

-- ------------------------------------------------------------ 3) "não consegui concluir": nova data e visita frustrada
alter table public.ans_rf_falhas add column if not exists nova_data timestamptz;

-- frustrada: tem "não consegui concluir" e não foi concluída depois (noutro dia, ou com rotina feita depois do aviso)
create or replace function ans_privado.rf_frustrada(p_pedido uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select not (p.etapa = 'concluido' and (
      (p.concluido_em at time zone 'America/Sao_Paulo')::date > (z.u at time zone 'America/Sao_Paulo')::date
      or exists (select 1 from public.ans_pmoc_exec x where x.pedido_id = p.id and x.situacao = 'feito' and x.em > z.u)))
    from public.ans_pedidos p, (select max(f.em) u from public.ans_rf_falhas f where f.pedido_id = p_pedido) z
    where p.id = p_pedido and z.u is not null), false) $$;
revoke all on function ans_privado.rf_frustrada(uuid) from public, anon;

-- troca a do 24: p ganha nova_data (dia e hora da volta). Com ela, a visita já fica remarcada e o recado diz quando
create or replace function public.ans_nao_concluiu(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; m text; t text; q timestamptz := now(); nd timestamptz; fid uuid;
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
  if nullif(p ->> 'nova_data', '') is not null then
    if (p ->> 'nova_data') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' then raise exception 'Confira a nova data da visita.'; end if;
    nd := (p ->> 'nova_data')::timestamptz;
    if nd < q - interval '1 hour' then raise exception 'A nova data já passou. Escolha outro dia ou hora.'; end if;
    if nd > q + interval '120 days' then raise exception 'A nova data vai até 120 dias. Para mais longe, combine com o escritório.'; end if;
  end if;
  insert into public.ans_rf_falhas (espaco, pedido_id, por, em, motivo, texto, nova_data) values (v.espaco, v.id, auth.uid(), q, m, t, nd) returning id into fid;
  if nd is not null then update public.ans_pedidos set agendado = nd where id = v.id; end if;
  -- vira recado no pedido: chega no sino de quem cuida dele no escritório
  insert into public.ans_notas (espaco, pedido_id, tipo, texto, criado_por) values (v.espaco, v.id, 'nota', left('Não consegui concluir: ' || (nomes ->> m) || coalesce('. ' || t, '')
    || coalesce('. Volta marcada para ' || to_char(nd at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI'), '') || '.', 2000), auth.uid());
  return fid;
end $$;

-- lista do escritório (troca a do 24: com a nova data)
create or replace function public.ans_rf_falhas_lista(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(z order by z.em desc) from (select f.id, f.pedido_id, p.numero, p.titulo, p.etapa, p.agendado, cl.nome cliente, ans_privado.rf_nome(f.espaco, f.por) tecnico, f.motivo, f.texto, f.em, f.nova_data
    from public.ans_rf_falhas f join public.ans_pedidos p on p.id = f.pedido_id left join public.ans_clientes cl on cl.id = p.cliente_id
    where f.espaco = p_espaco and f.resolvido_em is null and f.em > now() - interval '60 days' and ans_privado.vejo_pedido(p.id) order by f.em desc limit 100) z), '[]');
end $$;

-- ------------------------------------------------------------ o plano completo (troca a do 24): o porquê do "não se aplica", visita frustrada e o bloqueio
create or replace function public.ans_pmoc_completo(p_contrato uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k public.ans_contratos; o jsonb; h date := ans_privado.hoje();
begin
  o := public.ans_pmoc_plano(p_contrato); -- confere quem pode ver
  select * into k from public.ans_contratos where id = p_contrato;
  return o || jsonb_build_object(
    'pmoc', coalesce(o -> 'pmoc', '{}') || coalesce((select jsonb_build_object('resp_tecnico', x.resp_tecnico, 'resp_registro', x.resp_registro, 'art_tipo', x.art_tipo, 'art_validade', x.art_validade) from public.ans_pmoc x where x.contrato_id = k.id), '{}'),
    'visitas', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'data', p.contrato_data, 'etapa', p.etapa, 'agendado', p.agendado, 'concluido_em', p.concluido_em, 'tecnico', ans_privado.rf_nome(k.espaco, p.responsavel),
        'frustrada', ans_privado.rf_frustrada(p.id),
        'falha', (select jsonb_build_object('motivo', f.motivo, 'texto', f.texto, 'em', f.em, 'nova_data', f.nova_data) from public.ans_rf_falhas f where f.pedido_id = p.id order by f.em desc limit 1)) order by p.contrato_data)
      from public.ans_pedidos p where p.espaco = k.espaco and p.contrato_id = k.id and p.etapa <> 'cancelado' and p.contrato_data > h - 400 and p.contrato_data <= h + 45 and ans_privado.vejo_pedido(p.id)), '[]'),
    'execucao', coalesce((select jsonb_agg(jsonb_build_object('pedido', x.pedido_id, 'aparelho', x.equipamento_id, 'rotina', x.rotina, 'situacao', x.situacao, 'motivo', x.motivo, 'por', ans_privado.rf_nome(k.espaco, x.por), 'em', x.em) order by x.em)
      from public.ans_pmoc_exec x join public.ans_pedidos p on p.id = x.pedido_id where x.contrato_id = k.id and p.contrato_data > h - 400 and ans_privado.vejo_pedido(p.id)), '[]'),
    'versoes', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'versao', z.versao, 'emitido', z.emitido, 'por', ans_privado.rf_nome(k.espaco, z.por)) order by z.versao desc) from (select * from public.ans_pmoc_versoes w where w.contrato_id = k.id order by w.versao desc limit 50) z), '[]'),
    'alteracoes', coalesce((select jsonb_agg(jsonb_build_object('em', z.em, 'por', ans_privado.rf_nome(k.espaco, z.por), 'texto', z.texto) order by z.em desc) from (select * from public.ans_pmoc_hist w where w.contrato_id = k.id order by w.em desc limit 40) z), '[]'),
    'bloqueio', ans_privado.rf_art_bloqueio(k.id));
end $$;

-- emitir (troca a do 24): bloqueado sem ART ou TRT em dia
create or replace function public.ans_pmoc_emitir(p_contrato uuid, p_rotinas jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.ans_contratos; o jsonb; n int; vid uuid; b text; agora timestamptz := now();
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found or not nexo_privado.sou_membro(k.espaco) or not ans_privado.na_unidade(k.espaco, k.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  perform ans_privado.exige(k.espaco, 'vender'); perform ans_privado.exige_plano(k.espaco, 'agenda');
  if p_rotinas is null or jsonb_typeof(p_rotinas) <> 'array' or jsonb_array_length(p_rotinas) not between 1 and 60 or exists (select 1 from jsonb_array_elements(p_rotinas) x
    where jsonb_typeof(x) <> 'array' or jsonb_array_length(x) <> 2 or coalesce(x ->> 0, '') not in ('m','t','s','a') or char_length(coalesce(x ->> 1, '')) not between 1 and 120) then raise exception 'Confira as rotinas do plano.'; end if;
  b := ans_privado.rf_art_bloqueio(k.id);
  if b is not null then raise exception '% Arrume em "Responsável, ART e dados" e emita de novo.', b; end if;
  o := public.ans_pmoc_completo(p_contrato);
  perform pg_advisory_xact_lock(hashtext('pmoc' || k.id::text));
  select coalesce(max(versao), 0) + 1 into n from public.ans_pmoc_versoes where contrato_id = k.id;
  insert into public.ans_pmoc_versoes (espaco, contrato_id, versao, emitido, por, dados)
    values (k.espaco, k.id, n, agora, auth.uid(), (o - 'versoes' - 'bloqueio') || jsonb_build_object('rotinas', p_rotinas, 'versao', n, 'emitido', agora, 'emitido_por', ans_privado.rf_nome(k.espaco, auth.uid()))) returning id into vid;
  insert into public.ans_pmoc_hist (espaco, contrato_id, por, texto) values (k.espaco, k.id, auth.uid(), 'Emitiu a versão ' || n || ' do plano');
  return jsonb_build_object('id', vid, 'versao', n, 'emitido', agora);
end $$;

-- ------------------------------------------------------------ histórico do aparelho (troca a do 24): modelo e etiqueta vêm no extra; "não se aplica" com o porquê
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
        (select jsonb_agg(jsonb_build_object('rotina', x.rotina, 'motivo', x.motivo) order by x.rotina) from public.ans_pmoc_exec x where x.pedido_id = p.id and x.equipamento_id = e.id and x.situacao = 'nao_aplica') nao_aplica,
        (select f.motivo from public.ans_rf_falhas f where f.pedido_id = p.id order by f.em desc limit 1) nao_concluiu,
        ans_privado.rf_frustrada(p.id) frustrada
      from public.ans_pedidos p
      where p.espaco = e.espaco and p.cliente_id = e.cliente_id and p.etapa <> 'cancelado' and ans_privado.na_unidade(p.espaco, p.unidade_id)
        and (lower(p.objeto) = lower(e.nome) or exists (select 1 from public.ans_pmoc_exec x where x.pedido_id = p.id and x.equipamento_id = e.id)
          or exists (select 1 from public.ans_contratos k where k.id = p.contrato_id and e.id = any(k.equipamentos)))
      order by coalesce(p.concluido_em, p.agendado, p.criado) desc limit 30) z), '[]'));
end $$;

-- ------------------------------------------------------------ resumo do contrato (troca a do 24): frustrada fora de "feitas", contada em "não concluídas"
create or replace function public.ans_contrato_resumo(p_contrato uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k public.ans_contratos; h date := ans_privado.hoje(); de date; ate date; prev int := 0; inad jsonb;
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found or not nexo_privado.sou_membro(k.espaco) or not ans_privado.pode(k.espaco, 'vertudo') or not ans_privado.na_unidade(k.espaco, k.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  de := greatest(k.inicio, (h - interval '12 months')::date); ate := least(h, coalesce(k.fim, h));
  if ate >= de then
    select count(*) into prev from generate_series(0, 12 * 50 / k.cada_meses) i where (k.inicio + make_interval(months => i * k.cada_meses))::date between de and ate;
  end if;
  if ans_privado.pode(k.espaco, 'receber') or ans_privado.pode(k.espaco, 'financeiro') then
    select case when count(*) > 0 then jsonb_build_object('n', count(*), 'valor', sum(l.valor), 'desde', min(l.vencimento)) end into inad
      from public.ans_lancamentos l where l.espaco = k.espaco and k.fixo_id is not null and l.fixo_id = k.fixo_id and l.tipo = 'entrada' and l.pago_em is null and l.estorno_de is null and l.vencimento < h;
  end if;
  return jsonb_build_object(
    'aparelhos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'marca', a.marca, 'serie', a.serie, 'extra', a.extra) order by a.nome) from ans_privado.rf_aparelhos(k) a), '[]'),
    'todos_do_cliente', cardinality(k.equipamentos) = 0,
    'de', de, 'ate', ate, 'previstas', prev,
    'feitas', (select count(*) from public.ans_pedidos p where p.contrato_id = k.id and p.etapa = 'concluido' and p.contrato_data between de and ate and not ans_privado.rf_frustrada(p.id)),
    'nao_concluidas', (select count(*) from public.ans_pedidos p where p.contrato_id = k.id and p.etapa <> 'cancelado' and p.contrato_data between de and ate and ans_privado.rf_frustrada(p.id)),
    'atrasadas', (select count(*) from public.ans_pedidos p where p.contrato_id = k.id and p.etapa in ('fila','fazendo') and p.agendado < (h::timestamp at time zone 'America/Sao_Paulo')),
    'fim', k.fim, 'vencido', k.situacao = 'ativo' and k.fim is not null and k.fim < h, 'dias', case when k.fim is not null then k.fim - h end,
    'valor', k.valor, 'inadimplente', inad, 've_dinheiro', ans_privado.pode(k.espaco, 'receber') or ans_privado.pode(k.espaco, 'financeiro'),
    'pmoc', (select jsonb_build_object('art', x.art, 'art_tipo', x.art_tipo, 'art_validade', x.art_validade, 'resp_tecnico', x.resp_tecnico, 'resp_registro', x.resp_registro) from public.ans_pmoc x where x.contrato_id = k.id),
    'bloqueio', ans_privado.rf_art_bloqueio(k.id),
    'versoes', (select count(*) from public.ans_pmoc_versoes z where z.contrato_id = k.id));
end $$;

-- ------------------------------------------------------------ permissões
revoke all on function public.ans_pmoc_marcar(uuid, jsonb) from public, anon;
revoke all on function public.ans_pmoc_visita(uuid) from public, anon;
revoke all on function public.ans_nao_concluiu(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_falhas_lista(uuid) from public, anon;
revoke all on function public.ans_pmoc_completo(uuid) from public, anon;
revoke all on function public.ans_pmoc_emitir(uuid, jsonb) from public, anon;
revoke all on function public.ans_aparelho_historico(uuid) from public, anon;
revoke all on function public.ans_contrato_resumo(uuid) from public, anon;
grant execute on function public.ans_pmoc_marcar(uuid, jsonb) to authenticated;
grant execute on function public.ans_pmoc_visita(uuid) to authenticated;
grant execute on function public.ans_nao_concluiu(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_falhas_lista(uuid) to authenticated;
grant execute on function public.ans_pmoc_completo(uuid) to authenticated;
grant execute on function public.ans_pmoc_emitir(uuid, jsonb) to authenticated;
grant execute on function public.ans_aparelho_historico(uuid) to authenticated;
grant execute on function public.ans_contrato_resumo(uuid) to authenticated;
