-- Assistência técnica, parte 8: diagnóstico técnico na OS, conta bloqueada na entrada, serviço em terceiro, peça instalada (qualidade, lote,
-- fornecedor), avisos por etapa, conferência da bancada, usado contestado, números da assistência e lançamento em lote das OS do caderno.
-- Roda depois do 40. Pode rodar de novo sem erro.

-- ------------------------------------------------------------ colunas e tabelas
alter table public.ans_os_entrada add column if not exists num_serie text check (char_length(num_serie) <= 40);
alter table public.ans_os_entrada add column if not exists conta text not null default 'nv' check (conta in ('nv','livre','bloqueado'));
alter table public.ans_os_entrada add column if not exists conta_qual text check (char_length(conta_qual) <= 80);
alter table public.ans_os_entrada add column if not exists do_caderno boolean not null default false;

create table if not exists public.ans_os8_config (espaco uuid primary key references public.nexo_espacos(id) on delete cascade, diag_recibo boolean not null default false);
create table if not exists public.ans_os8_diag (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  defeito text check (char_length(defeito) <= 600), causa text check (char_length(causa) <= 80), causa_outra text check (char_length(causa_outra) <= 200),
  feito text check (char_length(feito) <= 600), pecas text check (char_length(pecas) <= 400), por uuid, em timestamptz not null default clock_timestamp());
create table if not exists public.ans_os8_fora (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  quem text not null check (char_length(quem) between 2 and 80), o_que text not null check (char_length(o_que) between 3 and 200),
  custo numeric(12,2) check (custo >= 0), enviado date not null, previsao date, voltou date, volta_obs text check (char_length(volta_obs) <= 300),
  custo_final numeric(12,2) check (custo_final >= 0), confirmado_em timestamptz, confirmado_por uuid, cancelado boolean not null default false,
  por uuid default auth.uid(), em timestamptz not null default clock_timestamp());
create index if not exists ans_os8_fora_p on public.ans_os8_fora (pedido_id);
create table if not exists public.ans_os8_pecas (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  item_id uuid references public.ans_itens(id) on delete set null,
  descricao text not null check (char_length(descricao) between 2 and 160),
  qualidade text not null check (qualidade in ('original','premium','oem','paralela','sucata')),
  lote text check (char_length(lote) <= 60), fornecedor text check (char_length(fornecedor) <= 80),
  por uuid default auth.uid(), em timestamptz not null default clock_timestamp());
create index if not exists ans_os8_pecas_p on public.ans_os8_pecas (pedido_id);
create table if not exists public.ans_os8_avisos (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  etapa text not null check (etapa in ('recebido','diagnosticado','aprovacao','peca_encomendada','peca_chegou','pronto','garantia')),
  texto text not null check (char_length(texto) between 5 and 1500), por uuid default auth.uid(), em timestamptz not null default clock_timestamp());
create index if not exists ans_os8_avisos_p on public.ans_os8_avisos (pedido_id);
create table if not exists public.ans_os8_conf (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  unidade_id uuid not null references public.ans_unidades(id) on delete cascade,
  por uuid default auth.uid(), aberta_em timestamptz not null default clock_timestamp(), fechada_em timestamptz, fechada_por uuid,
  faltam jsonb not null default '[]', sobram jsonb not null default '[]');
create unique index if not exists ans_os8_conf_aberta on public.ans_os8_conf (unidade_id) where fechada_em is null;
create table if not exists public.ans_os8_conf_itens (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  conf_id uuid not null references public.ans_os8_conf(id) on delete cascade,
  pedido_id uuid references public.ans_pedidos(id) on delete cascade,
  descricao text check (char_length(descricao) <= 160), por uuid default auth.uid(), em timestamptz not null default clock_timestamp());
create unique index if not exists ans_os8_conf_itens_u on public.ans_os8_conf_itens (conf_id, pedido_id) where pedido_id is not null;
create table if not exists public.ans_os8_contest (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  usado_id uuid not null references public.ans_os_usados(id) on delete cascade,
  situacao text not null check (situacao in ('contestado','roubado')), bo text check (char_length(bo) <= 60),
  anexo text check (char_length(anexo) <= 1500000 and anexo ~ '^data:(image/(png|webp|jpeg)|application/pdf);base64,[A-Za-z0-9+/=]+$'),
  por uuid default auth.uid(), em timestamptz not null default clock_timestamp(),
  resolvido_em timestamptz, resolvido_por uuid, resolucao text check (char_length(resolucao) <= 300), liberado boolean);
create index if not exists ans_os8_contest_u on public.ans_os8_contest (usado_id);
create table if not exists public.ans_os8_contest_hist (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  contest_id uuid not null references public.ans_os8_contest(id) on delete cascade,
  texto text not null check (char_length(texto) between 3 and 400), por uuid default auth.uid(), em timestamptz not null default clock_timestamp());
create table if not exists public.ans_os8_lotes (
  espaco uuid not null references public.nexo_espacos(id) on delete cascade, ref uuid not null,
  feitos jsonb not null default '[]', em timestamptz not null default clock_timestamp(), primary key (espaco, ref));
alter table public.ans_os8_lotes add column if not exists id uuid not null default gen_random_uuid();
alter table public.ans_os8_config add column if not exists id uuid not null default gen_random_uuid();
alter table public.ans_os8_diag add column if not exists id uuid not null default gen_random_uuid();

-- nada é lido direto: tudo sai pelas funções (que conferem empresa e escondem custo)
do $$ declare t text; begin
  foreach t in array array['os8_config','os8_diag','os8_fora','os8_pecas','os8_avisos','os8_conf','os8_conf_itens','os8_contest','os8_contest_hist','os8_lotes'] loop
    execute format('alter table public.ans_%s enable row level security', t);
    execute format('revoke all on public.ans_%s from public, anon, authenticated', t);
  end loop;
end $$;

-- OS de aparelho travada para gravar (empresa, unidade, mensalidade e cargo de quem mexe na bancada ou no balcão)
create or replace function ans_privado.os8_pedido(p uuid) returns public.ans_pedidos language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p);
begin
  if not (coalesce(ans_privado.pode(v.espaco, 'mover'), false) or coalesce(ans_privado.pode(v.espaco, 'vender'), false)) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if not exists (select 1 from public.ans_os_entrada where pedido_id = v.id) then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  return v;
end $$;

-- ------------------------------------------------------------ tudo da parte 8 de uma OS
create or replace function public.ans_os8_os(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; vc boolean; pecas numeric; terc numeric; pend int;
begin
  if p_pedido is null or not coalesce(ans_privado.vejo_pedido(p_pedido), false) then raise exception 'Pedido não encontrado.'; end if;
  select * into v from public.ans_pedidos where id = p_pedido; vc := ans_privado.os7_custo(v.espaco);
  select coalesce(round(sum(qtd * custo), 2), 0) into pecas from public.ans_pedido_itens where pedido_id = v.id;
  select coalesce(sum(custo_final) filter (where confirmado_em is not null), 0), count(*) filter (where confirmado_em is null and not cancelado) into terc, pend from public.ans_os8_fora where pedido_id = v.id;
  return jsonb_build_object(
    'diag', (select jsonb_build_object('defeito', d.defeito, 'causa', d.causa, 'causa_outra', d.causa_outra, 'feito', d.feito, 'pecas', d.pecas, 'por', d.por, 'em', d.em) from public.ans_os8_diag d where d.pedido_id = v.id),
    'diag_recibo', coalesce((select c.diag_recibo from public.ans_os8_config c where c.espaco = v.espaco), false),
    'fora', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'quem', f.quem, 'o_que', f.o_que, 'custo', case when vc then f.custo end, 'custo_final', case when vc then f.custo_final end,
      'enviado', f.enviado, 'previsao', f.previsao, 'voltou', f.voltou, 'volta_obs', f.volta_obs, 'confirmado', f.confirmado_em is not null, 'cancelado', f.cancelado) order by f.em) from public.ans_os8_fora f where f.pedido_id = v.id), '[]'),
    'pecas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'desta', x.pedido_id = v.id, 'numero', p.numero, 'item_id', x.item_id, 'descricao', x.descricao, 'qualidade', x.qualidade, 'lote', x.lote,
      'fornecedor', x.fornecedor, 'em', x.em) order by p.criado, x.em) from public.ans_os8_pecas x join public.ans_pedidos p on p.id = x.pedido_id where x.pedido_id = v.id or x.pedido_id = v.garantia_de), '[]'),
    'avisos', coalesce((select jsonb_agg(jsonb_build_object('etapa', a.etapa, 'texto', a.texto, 'por', a.por, 'em', a.em) order by a.em) from public.ans_os8_avisos a where a.pedido_id = v.id), '[]'),
    'encomenda', (select e.situacao from public.ans_os_encomendas e where e.pedido_id = v.id and e.situacao in ('encomendada','chegou') order by (e.situacao = 'encomendada') desc, e.em desc limit 1),
    'margem', case when vc then jsonb_build_object('total', v.total, 'pecas', pecas, 'terceiro', terc, 'pendente', pend, 'margem', v.total - pecas - terc) end,
    'conferencia', (select jsonb_build_object('id', c.id, 'marcado', exists (select 1 from public.ans_os8_conf_itens i where i.conf_id = c.id and i.pedido_id = v.id))
      from public.ans_os8_conf c where c.unidade_id = v.unidade_id and c.espaco = v.espaco and c.fechada_em is null limit 1));
end $$;

-- ------------------------------------------------------------ 1 diagnóstico técnico
create or replace function public.ans_os8_diag(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.os8_pedido(p_pedido); d text; c text; o text; f text; q text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  d := nullif(left(btrim(coalesce(p ->> 'defeito', '')), 600), ''); c := nullif(left(btrim(coalesce(p ->> 'causa', '')), 80), ''); o := nullif(left(btrim(coalesce(p ->> 'causa_outra', '')), 200), '');
  f := nullif(left(btrim(coalesce(p ->> 'feito', '')), 600), ''); q := nullif(left(btrim(coalesce(p ->> 'pecas', '')), 400), '');
  if coalesce(d, c, o, f, q) is null then delete from public.ans_os8_diag where pedido_id = v.id;
  else insert into public.ans_os8_diag (pedido_id, espaco, defeito, causa, causa_outra, feito, pecas, por) values (v.id, v.espaco, d, c, o, f, q, auth.uid())
      on conflict (pedido_id) do update set defeito = excluded.defeito, causa = excluded.causa, causa_outra = excluded.causa_outra, feito = excluded.feito, pecas = excluded.pecas, por = excluded.por, em = clock_timestamp();
  end if;
  if p ? 'no_recibo' and coalesce(ans_privado.pode(v.espaco, 'gestao'), false) then
    insert into public.ans_os8_config (espaco, diag_recibo) values (v.espaco, coalesce((p ->> 'no_recibo')::boolean, false)) on conflict (espaco) do update set diag_recibo = excluded.diag_recibo;
  end if;
end $$;

-- ------------------------------------------------------------ 2 conta bloqueada e número de série
create or replace function public.ans_os8_entrada(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.os8_pedido(p_pedido); c text := coalesce(nullif(p ->> 'conta', ''), 'nv'); q text := nullif(left(btrim(coalesce(p ->> 'conta_qual', '')), 80), ''); a text;
begin
  if c not in ('nv','livre','bloqueado') then raise exception 'Escolha: não verificado, livre ou bloqueado.'; end if;
  select conta into a from public.ans_os_entrada where pedido_id = v.id;
  update public.ans_os_entrada set conta = c, conta_qual = case when c = 'bloqueado' then q end,
    num_serie = case when p ? 'num_serie' then nullif(left(btrim(coalesce(p ->> 'num_serie', '')), 40), '') else num_serie end where pedido_id = v.id;
  if c is distinct from a then insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Conta do aparelho: ' || case c when 'nv' then 'não verificada' when 'livre' then 'livre' else 'BLOQUEADA' || coalesce(' (' || q || ')', '') end, 2000)); end if;
end $$;
create or replace function public.ans_os8_conta_ciente(p_pedido uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.os8_pedido(p_pedido);
begin
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Seguiu com a peça sabendo que o aparelho está com conta bloqueada');
end $$;
-- troca a do 33: o histórico também acha pelo número de série separado
create or replace function public.ans_os_aparelho(p_espaco uuid, p_texto text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(regexp_replace(coalesce(p_texto, ''), '[\s./-]', '', 'g'));
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if char_length(q) < 4 then raise exception 'Digite pelo menos 4 números do IMEI ou da série.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'etapa', p.etapa, 'criado', p.criado, 'concluido_em', p.concluido_em, 'objeto', p.objeto,
      'cliente_id', p.cliente_id, 'cliente', c.nome, 'serie', f.serie, 'aparelho', f.aparelho, 'defeito', f.defeito, 'fim', f.fim, 'situacao', f.situacao, 'garantia_de', p.garantia_de,
      'garantia_dias', p.garantia_dias, 'total', p.total, 'responsavel', p.responsavel,
      'pecas', coalesce((select jsonb_agg(jsonb_build_object('descricao', x.descricao, 'qualidade', x.qualidade, 'lote', x.lote, 'fornecedor', x.fornecedor) order by x.em) from public.ans_os8_pecas x where x.pedido_id = p.id), '[]')) order by p.criado desc)
    from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
    where f.espaco = p_espaco and (position(q in lower(regexp_replace(coalesce(f.serie, ''), '[\s./-]', '', 'g'))) > 0 or position(q in lower(regexp_replace(coalesce(f.num_serie, ''), '[\s./-]', '', 'g'))) > 0)
      and ans_privado.vejo_pedido(p.id)), '[]');
end $$;

-- ------------------------------------------------------------ 3 serviço em terceiro
create or replace function public.ans_os8_fora_enviar(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.os8_pedido(p_pedido); q text := btrim(coalesce(p ->> 'quem', '')); o text := btrim(coalesce(p ->> 'o_que', '')); c numeric; e date; pv date; r uuid;
begin
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if char_length(q) < 2 then raise exception 'Escreva para quem vai o aparelho.'; end if;
  if char_length(o) < 3 then raise exception 'Escreva o que o terceiro vai fazer.'; end if;
  c := case when ans_privado.os7_custo(v.espaco) then round(nullif(p ->> 'custo', '')::numeric, 2) end;
  e := coalesce(nullif(p ->> 'enviado', '')::date, ans_privado.hoje()); pv := nullif(p ->> 'previsao', '')::date;
  if c < 0 then raise exception 'Confira o custo.'; end if;
  if e > ans_privado.hoje() or e < ans_privado.hoje() - 365 then raise exception 'Confira a data do envio.'; end if;
  if pv < e then raise exception 'A previsão de volta é antes do envio. Confira.'; end if;
  if exists (select 1 from public.ans_os8_fora where pedido_id = v.id and voltou is null and not cancelado) then raise exception 'Este aparelho já está fora. Registre a volta antes.'; end if;
  insert into public.ans_os8_fora (espaco, pedido_id, quem, o_que, custo, enviado, previsao) values (v.espaco, v.id, left(q, 80), left(o, 200), c, e, pv) returning id into r;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Aparelho enviado para ' || q || ': ' || o, 2000));
  return r;
end $$;
create or replace function ans_privado.os8_fora(p_id uuid) returns public.ans_os8_fora language plpgsql security definer set search_path = '' as $$
declare x public.ans_os8_fora;
begin
  select * into x from public.ans_os8_fora where id = p_id; if not found or not coalesce(ans_privado.vejo_pedido(x.pedido_id), false) then raise exception 'Envio não encontrado.'; end if;
  perform ans_privado.os8_pedido(x.pedido_id);
  select * into x from public.ans_os8_fora where id = p_id for update;
  return x;
end $$;
create or replace function public.ans_os8_fora_voltou(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os8_fora := ans_privado.os8_fora(p_id); d date := coalesce(nullif(p ->> 'voltou', '')::date, ans_privado.hoje()); o text := nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), '');
begin
  if x.voltou is not null or x.cancelado then raise exception 'Este envio já foi encerrado.'; end if;
  if d < x.enviado or d > ans_privado.hoje() then raise exception 'Confira a data da volta.'; end if;
  update public.ans_os8_fora set voltou = d, volta_obs = o where id = x.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (x.espaco, x.pedido_id, 'evento', left('Aparelho voltou de ' || x.quem || coalesce('. ' || o, ''), 2000));
end $$;
create or replace function public.ans_os8_fora_confirmar(p_id uuid, p_custo numeric) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os8_fora := ans_privado.os8_fora(p_id);
begin
  if not ans_privado.os7_custo(x.espaco) then raise exception 'O seu cargo não permite ver nem confirmar custo.'; end if;
  if x.voltou is null or x.cancelado then raise exception 'Registre a volta do aparelho antes de confirmar o custo.'; end if;
  if p_custo is null or p_custo < 0 then raise exception 'Escreva quanto o terceiro cobrou (pode ser zero).'; end if;
  update public.ans_os8_fora set custo_final = round(p_custo, 2), confirmado_em = clock_timestamp(), confirmado_por = auth.uid() where id = x.id;
end $$;
create or replace function public.ans_os8_fora_cancelar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os8_fora := ans_privado.os8_fora(p_id);
begin
  if x.voltou is not null or x.cancelado then raise exception 'Este envio já foi encerrado.'; end if;
  update public.ans_os8_fora set cancelado = true where id = x.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (x.espaco, x.pedido_id, 'evento', left('Envio para ' || x.quem || ' cancelado', 2000));
end $$;
create or replace function public.ans_os8_fora_lista(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare vc boolean;
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  vc := ans_privado.os7_custo(p_espaco);
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'pedido_id', p.id, 'numero', p.numero, 'objeto', p.objeto, 'cliente', c.nome, 'unidade_id', p.unidade_id, 'quem', f.quem, 'o_que', f.o_que,
      'custo', case when vc then f.custo end, 'custo_final', case when vc then f.custo_final end, 'enviado', f.enviado, 'previsao', f.previsao, 'voltou', f.voltou,
      'atraso', case when f.voltou is null and f.previsao < ans_privado.hoje() then ans_privado.hoje() - f.previsao else 0 end)
      order by (f.voltou is null) desc, (f.voltou is null and f.previsao < ans_privado.hoje()) desc nulls last, f.previsao nulls last, f.enviado)
    from public.ans_os8_fora f join public.ans_pedidos p on p.id = f.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
    where f.espaco = p_espaco and not f.cancelado and (f.voltou is null or (vc and f.confirmado_em is null)) and ans_privado.vejo_pedido(p.id)), '[]');
end $$;

-- ------------------------------------------------------------ 4 peça instalada
create or replace function public.ans_os8_peca(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.os8_pedido(p_pedido); it uuid := nullif(p ->> 'item_id', '')::uuid; d text := btrim(coalesce(p ->> 'descricao', '')); q text := coalesce(p ->> 'qualidade', ''); r uuid;
begin
  if v.etapa = 'cancelado' then raise exception 'Esta OS foi cancelada.'; end if;
  if it is not null then
    select case when d = '' then nome else d end into d from public.ans_itens where id = it and espaco = v.espaco and tipo = 'produto';
    if not found then raise exception 'Peça não encontrada.'; end if;
  end if;
  if char_length(d) < 2 then raise exception 'Escreva qual peça foi instalada.'; end if;
  if q not in ('original','premium','oem','paralela','sucata') then raise exception 'Escolha a qualidade da peça.'; end if;
  insert into public.ans_os8_pecas (espaco, pedido_id, item_id, descricao, qualidade, lote, fornecedor)
    values (v.espaco, v.id, it, left(d, 160), q, nullif(left(btrim(coalesce(p ->> 'lote', '')), 60), ''), nullif(left(btrim(coalesce(p ->> 'fornecedor', '')), 80), '')) returning id into r;
  return r;
end $$;
create or replace function public.ans_os8_peca_apagar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os8_pecas; v public.ans_pedidos;
begin
  select * into x from public.ans_os8_pecas where id = p_id; if not found or not coalesce(ans_privado.vejo_pedido(x.pedido_id), false) then raise exception 'Peça não encontrada.'; end if;
  v := ans_privado.os8_pedido(x.pedido_id);
  if v.etapa = 'concluido' and not coalesce(ans_privado.pode(v.espaco, 'gestao'), false) then raise exception 'Depois da entrega só a gestão apaga a peça anotada.'; end if;
  delete from public.ans_os8_pecas where id = x.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Apagou a anotação da peça instalada: ' || x.descricao, 2000));
end $$;

-- ------------------------------------------------------------ 6 aviso ao cliente por etapa (o WhatsApp abre no aparelho de quem avisa)
create or replace function public.ans_os8_avisar(p_pedido uuid, p_etapa text, p_texto text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.os8_pedido(p_pedido); t text := btrim(coalesce(p_texto, '')); n text;
begin
  if not coalesce(ans_privado.pode(v.espaco, 'vender'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p_etapa is null or p_etapa not in ('recebido','diagnosticado','aprovacao','peca_encomendada','peca_chegou','pronto','garantia') then raise exception 'Aviso inválido.'; end if;
  if char_length(t) < 5 then raise exception 'Escreva a mensagem.'; end if;
  n := case p_etapa when 'recebido' then 'aparelho recebido' when 'diagnosticado' then 'diagnóstico feito' when 'aprovacao' then 'orçamento esperando aprovação' when 'peca_encomendada' then 'peça encomendada'
    when 'peca_chegou' then 'peça chegou' when 'pronto' then 'pronto para retirar' else 'garantia acabando' end;
  insert into public.ans_os8_avisos (espaco, pedido_id, etapa, texto) values (v.espaco, v.id, p_etapa, left(t, 1500));
  if p_etapa in ('recebido','aprovacao','pronto') then insert into public.ans_os_avisos (espaco, pedido_id, tipo, por) values (v.espaco, v.id, case p_etapa when 'aprovacao' then 'orcamento' else p_etapa end, auth.uid()); end if;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Avisou o cliente no WhatsApp: ' || n);
end $$;

-- ------------------------------------------------------------ 7 conferência da bancada
-- aparelhos que deveriam estar na loja: OS aberta desta unidade que não está em terceiro
create or replace function ans_privado.os8_esperados(e uuid, u uuid) returns table (pedido_id uuid, numero bigint, objeto text, cliente text, etapa text) language sql stable security definer set search_path = '' as $$
  select p.id, p.numero::bigint, coalesce(p.objeto, p.titulo), c.nome, p.etapa from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
  where f.espaco = e and p.unidade_id = u and p.etapa in ('orcamento','fila','fazendo','pronto')
    and not exists (select 1 from public.ans_os8_fora x where x.pedido_id = p.id and x.voltou is null and not x.cancelado) $$;
create or replace function ans_privado.os8_sobram(c uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('item_id', i.id, 'pedido_id', p.id, 'numero', p.numero, 'descricao', coalesce(i.descricao, p.objeto, p.titulo),
    'motivo', case when p.id is null then 'sem OS no sistema' when p.etapa = 'concluido' then 'consta como entregue' when p.etapa = 'cancelado' then 'OS cancelada'
      when p.unidade_id <> k.unidade_id then 'é de outra unidade' else 'consta como enviado para terceiro' end) order by i.em), '[]')
  from public.ans_os8_conf_itens i join public.ans_os8_conf k on k.id = i.conf_id left join public.ans_pedidos p on p.id = i.pedido_id
  where i.conf_id = c and (i.pedido_id is null or not exists (select 1 from ans_privado.os8_esperados(k.espaco, k.unidade_id) y where y.pedido_id = i.pedido_id)) $$;

create or replace function public.ans_os8_conf(p_espaco uuid, p_unidade uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := p_unidade; k public.ans_os8_conf; h date := ans_privado.hoje();
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) or not coalesce(ans_privado.pode(p_espaco, 'vertudo'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if u is null then select id into u from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1; end if;
  if not exists (select 1 from public.ans_unidades where id = u and espaco = p_espaco) then raise exception 'Escolha a unidade.'; end if;
  perform ans_privado.exige_unidade(p_espaco, u);
  select * into k from public.ans_os8_conf where unidade_id = u and espaco = p_espaco order by aberta_em desc limit 1;
  return jsonb_build_object('unidade_id', u,
    'conf', case when k.id is not null then jsonb_build_object('id', k.id, 'aberta_em', k.aberta_em, 'por', k.por, 'fechada_em', k.fechada_em, 'fechada_por', k.fechada_por) end,
    'esperados', coalesce((select jsonb_agg(jsonb_build_object('pedido_id', y.pedido_id, 'numero', y.numero, 'objeto', y.objeto, 'cliente', y.cliente, 'etapa', y.etapa,
      'item_id', (select i.id from public.ans_os8_conf_itens i where i.conf_id = k.id and i.pedido_id = y.pedido_id and k.fechada_em is null)) order by y.numero) from ans_privado.os8_esperados(p_espaco, u) y), '[]'),
    'faltam', case when k.fechada_em is not null then k.faltam else '[]' end,
    'sobram', case when k.fechada_em is not null then k.sobram when k.id is not null then ans_privado.os8_sobram(k.id) else '[]' end,
    'achados', case when k.id is not null then (select count(*) from public.ans_os8_conf_itens i where i.conf_id = k.id) else 0 end,
    'recebidos', coalesce((select jsonb_agg(jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'objeto', p.objeto, 'cliente', c.nome) order by p.numero) from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
      where f.espaco = p_espaco and p.unidade_id = u and (f.criado at time zone 'America/Sao_Paulo')::date = h and not f.do_caderno), '[]'),
    'entregues', coalesce((select jsonb_agg(jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'objeto', p.objeto, 'cliente', c.nome) order by p.numero) from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
      where f.espaco = p_espaco and p.unidade_id = u and p.etapa = 'concluido' and (p.concluido_em at time zone 'America/Sao_Paulo')::date = h), '[]'));
end $$;
create or replace function public.ans_os8_conf_abrir(p_espaco uuid, p_unidade uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  perform ans_privado.exige(p_espaco);
  if not coalesce(ans_privado.pode(p_espaco, 'vertudo'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if not exists (select 1 from public.ans_unidades where id = p_unidade and espaco = p_espaco) then raise exception 'Escolha a unidade.'; end if;
  perform ans_privado.exige_unidade(p_espaco, p_unidade);
  insert into public.ans_os8_conf (espaco, unidade_id) values (p_espaco, p_unidade) on conflict (unidade_id) where fechada_em is null do nothing;
  select id into r from public.ans_os8_conf where unidade_id = p_unidade and fechada_em is null;
  return r;
end $$;
create or replace function ans_privado.os8_conf_aberta(c uuid) returns public.ans_os8_conf language plpgsql security definer set search_path = '' as $$
declare k public.ans_os8_conf;
begin
  select * into k from public.ans_os8_conf where id = c for update;
  if not found or not coalesce(nexo_privado.sou_membro(k.espaco), false) or not coalesce(ans_privado.na_unidade(k.espaco, k.unidade_id), false) then raise exception 'Conferência não encontrada.'; end if;
  perform ans_privado.exige(k.espaco);
  if not (coalesce(ans_privado.pode(k.espaco, 'mover'), false) or coalesce(ans_privado.pode(k.espaco, 'vender'), false)) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if k.fechada_em is not null then raise exception 'Esta conferência já foi fechada.'; end if;
  return k;
end $$;
-- marca "está aqui": pelo toque ou pelo QR (pedido_id), pelo número da OS, ou anota um aparelho sem OS
create or replace function public.ans_os8_conf_marcar(p_conf uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare k public.ans_os8_conf := ans_privado.os8_conf_aberta(p_conf); ped uuid := nullif(p ->> 'pedido_id', '')::uuid; n bigint; d text;
begin
  if ped is null and coalesce(p ->> 'numero', '') <> '' then
    n := nullif(regexp_replace(p ->> 'numero', '\D', '', 'g'), '')::bigint;
    select id into ped from public.ans_pedidos where espaco = k.espaco and numero = n;
    if ped is null then raise exception 'Não existe OS com esse número.'; end if;
  end if;
  if ped is not null then
    if not exists (select 1 from public.ans_pedidos where id = ped and espaco = k.espaco) or not coalesce(ans_privado.vejo_pedido(ped), false) then raise exception 'OS não encontrada.'; end if;
    insert into public.ans_os8_conf_itens (espaco, conf_id, pedido_id) values (k.espaco, k.id, ped) on conflict (conf_id, pedido_id) where pedido_id is not null do nothing;
  else
    d := btrim(coalesce(p ->> 'descricao', '')); if char_length(d) < 3 then raise exception 'Escreva qual aparelho está sem OS.'; end if;
    insert into public.ans_os8_conf_itens (espaco, conf_id, descricao) values (k.espaco, k.id, left(d, 160));
  end if;
end $$;
create or replace function public.ans_os8_conf_desmarcar(p_item uuid) returns void language plpgsql security definer set search_path = '' as $$
declare i public.ans_os8_conf_itens;
begin
  select * into i from public.ans_os8_conf_itens where id = p_item; if not found then raise exception 'Marcação não encontrada.'; end if;
  perform ans_privado.os8_conf_aberta(i.conf_id);
  delete from public.ans_os8_conf_itens where id = i.id;
end $$;
create or replace function public.ans_os8_conf_fechar(p_conf uuid) returns void language plpgsql security definer set search_path = '' as $$
declare k public.ans_os8_conf := ans_privado.os8_conf_aberta(p_conf);
begin
  if not coalesce(ans_privado.pode(k.espaco, 'vertudo'), false) then raise exception 'O seu cargo não permite fechar a conferência.'; end if;
  update public.ans_os8_conf set fechada_em = clock_timestamp(), fechada_por = auth.uid(), sobram = ans_privado.os8_sobram(k.id),
    faltam = coalesce((select jsonb_agg(jsonb_build_object('pedido_id', y.pedido_id, 'numero', y.numero, 'descricao', y.objeto, 'cliente', y.cliente) order by y.numero) from ans_privado.os8_esperados(k.espaco, k.unidade_id) y
      where not exists (select 1 from public.ans_os8_conf_itens i where i.conf_id = k.id and i.pedido_id = y.pedido_id)), '[]') where id = k.id;
end $$;

-- ------------------------------------------------------------ 8 usado contestado: trava a venda até a gestão resolver
create or replace function ans_privado.os7_impede(i uuid) returns text language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.ans_os8_contest c where c.usado_id = x.id and c.resolvido_em is null) then 'está contestado ou com registro de roubo'
    when exists (select 1 from public.ans_os8_contest c where c.usado_id = x.id and c.liberado is false) then 'saiu da venda depois de contestado'
    when x.devolvido_em is not null then 'foi devolvido a quem vendeu'
    when x.bloqueado then 'está travado ou bloqueado' || coalesce(' (' || x.bloqueio_motivo || ')', '')
    when not coalesce((select l.itens ?& array['contas','buscar','fabrica','chip','senha'] from public.ans_os_usado_limpeza l where l.usado_id = x.id), false) then 'falta completar a lista de apagar dados e remover a conta'
    end from public.ans_os_usados x where x.item_id = i $$;
create or replace function public.ans_os8_contestar(p_usado uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare x public.ans_os_usados := ans_privado.os7_usado(p_usado); s text := coalesce(p ->> 'situacao', ''); b text := nullif(left(btrim(coalesce(p ->> 'bo', '')), 60), ''); a text := nullif(p ->> 'anexo', ''); d text := btrim(coalesce(p ->> 'texto', '')); r uuid;
begin
  if s not in ('contestado','roubado') then raise exception 'Escolha: contestado ou roubado.'; end if;
  if char_length(d) < 3 then raise exception 'Escreva o que aconteceu.'; end if;
  if a is not null and (char_length(a) > 1500000 or a !~ '^data:(image/(png|webp|jpeg)|application/pdf);base64,[A-Za-z0-9+/=]+$') then raise exception 'O anexo precisa ser uma foto ou um PDF de até 1 MB.'; end if;
  if exists (select 1 from public.ans_os8_contest where usado_id = x.id and resolvido_em is null) then raise exception 'Este aparelho já está contestado.'; end if;
  insert into public.ans_os8_contest (espaco, usado_id, situacao, bo, anexo) values (x.espaco, x.id, s, b, a) returning id into r;
  insert into public.ans_os8_contest_hist (espaco, contest_id, texto) values (x.espaco, r, left(d, 400));
  return r;
end $$;
create or replace function ans_privado.os8_contest(p_id uuid) returns public.ans_os8_contest language plpgsql security definer set search_path = '' as $$
declare c public.ans_os8_contest;
begin
  select * into c from public.ans_os8_contest where id = p_id; if not found or not coalesce(nexo_privado.sou_membro(c.espaco), false) then raise exception 'Registro não encontrado.'; end if;
  perform ans_privado.os7_usado(c.usado_id);
  select * into c from public.ans_os8_contest where id = p_id for update;
  return c;
end $$;
create or replace function public.ans_os8_contest_anotar(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_os8_contest := ans_privado.os8_contest(p_id); d text := btrim(coalesce(p ->> 'texto', '')); b text := nullif(left(btrim(coalesce(p ->> 'bo', '')), 60), ''); a text := nullif(p ->> 'anexo', '');
begin
  if c.resolvido_em is not null then raise exception 'Este caso já foi resolvido.'; end if;
  if a is not null and (char_length(a) > 1500000 or a !~ '^data:(image/(png|webp|jpeg)|application/pdf);base64,[A-Za-z0-9+/=]+$') then raise exception 'O anexo precisa ser uma foto ou um PDF de até 1 MB.'; end if;
  if char_length(d) < 3 then raise exception 'Escreva a providência tomada.'; end if;
  update public.ans_os8_contest set bo = coalesce(b, bo), anexo = coalesce(a, anexo) where id = c.id;
  insert into public.ans_os8_contest_hist (espaco, contest_id, texto) values (c.espaco, c.id, left(d, 400));
end $$;
create or replace function public.ans_os8_contest_resolver(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_os8_contest := ans_privado.os8_contest(p_id); m text := btrim(coalesce(p ->> 'motivo', '')); lib boolean := coalesce((p ->> 'liberado')::boolean, false); x public.ans_os_usados; u uuid;
begin
  perform ans_privado.exige(c.espaco, 'gestao');
  if c.resolvido_em is not null then raise exception 'Este caso já foi resolvido.'; end if;
  if char_length(m) < 5 then raise exception 'Escreva o motivo da decisão.'; end if;
  update public.ans_os8_contest set resolvido_em = clock_timestamp(), resolvido_por = auth.uid(), resolucao = left(m, 300), liberado = lib where id = c.id;
  insert into public.ans_os8_contest_hist (espaco, contest_id, texto) values (c.espaco, c.id, left(case when lib then 'Resolvido, liberado para venda: ' else 'Resolvido, não volta para venda: ' end || m, 400));
  if not lib then
    select * into x from public.ans_os_usados where id = c.usado_id;
    select s.unidade_id into u from public.ans_saldos s where s.item_id = x.item_id and s.qtd > 0 and ans_privado.na_unidade(x.espaco, s.unidade_id) limit 1;
    if u is not null then perform ans_privado.mexe_estoque(x.espaco, x.item_id, u, -1, 'devolucao', left('Usado contestado saiu da venda: ' || m, 200), null); end if;
  end if;
end $$;
create or replace function public.ans_os8_contest_ver(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) or not ans_privado.os7_loja(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'usado_id', x.id, 'marca', x.marca, 'modelo', x.modelo, 'serie', x.serie, 'vendedor', x.vendedor_nome, 'situacao', c.situacao, 'bo', c.bo, 'anexo', c.anexo, 'em', c.em,
      'resolvido_em', c.resolvido_em, 'liberado', c.liberado, 'historico', (select jsonb_agg(jsonb_build_object('texto', h.texto, 'por', h.por, 'em', h.em) order by h.em) from public.ans_os8_contest_hist h where h.contest_id = c.id))
      order by (c.resolvido_em is null) desc, c.em desc)
    from public.ans_os8_contest c join public.ans_os_usados x on x.id = c.usado_id where c.espaco = p_espaco and ans_privado.na_unidade(p_espaco, x.unidade_id)), '[]');
end $$;

-- ------------------------------------------------------------ 9 números da assistência
create or replace function public.ans_os8_numeros(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; h date := ans_privado.hoje();
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) or not coalesce(ans_privado.pode(p_espaco, 'gestao'), false) then raise exception 'Os números da assistência são só para a gestão.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 400 then raise exception 'Escolha um período de até um ano.'; end if;
  return jsonb_build_object(
    'reparo', (select jsonb_build_object('n', count(*), 'horas', round((avg(extract(epoch from p.fim_em - p.criado)) / 3600)::numeric, 1), 'bancada', round((avg(extract(epoch from p.fim_em - p.inicio_em)) filter (where p.inicio_em is not null) / 3600)::numeric, 1))
      from public.ans_pedidos p join public.ans_os_entrada e on e.pedido_id = p.id where p.espaco = p_espaco and p.unidade_id in (select ans_privado.minhas_unidades()) and p.fim_em >= i and p.fim_em < f and e.fim is null and not e.do_caderno and p.etapa <> 'cancelado'),
    'peca', (select jsonb_build_object('n', count(x.chegou_em) filter (where x.chegou_em >= i and x.chegou_em < f), 'horas', round((avg(extract(epoch from x.chegou_em - x.em)) filter (where x.chegou_em >= i and x.chegou_em < f) / 3600)::numeric, 1), 'esperando', count(*) filter (where x.situacao = 'encomendada'))
      from public.ans_os_encomendas x join public.ans_pedidos p on p.id = x.pedido_id where x.espaco = p_espaco and p.unidade_id in (select ans_privado.minhas_unidades())),
    'aprovados', (select count(distinct a.pedido_id) from public.ans_os_aprovacoes a join public.ans_pedidos p on p.id = a.pedido_id where a.espaco = p_espaco and p.unidade_id in (select ans_privado.minhas_unidades()) and a.em >= i and a.em < f),
    'recusados', (select count(*) from public.ans_os_entrada e join public.ans_pedidos p on p.id = e.pedido_id where e.espaco = p_espaco and p.unidade_id in (select ans_privado.minhas_unidades()) and e.fim = 'recusado' and e.fim_em >= i and e.fim_em < f),
    'retornos', coalesce((select jsonb_agg(jsonb_build_object('usuario', z.r, 'nome', case when z.r is null then 'Sem técnico' else ans_privado.nome_de(p_espaco, z.r) end, 'retornos', z.n,
        'entregues', (select count(*) from public.ans_pedidos q join public.ans_os_entrada e on e.pedido_id = q.id where q.espaco = p_espaco and q.responsavel is not distinct from z.r and q.etapa = 'concluido' and q.concluido_em >= i and q.concluido_em < f)) order by z.n desc)
      from (select o.responsavel r, count(*) n from public.ans_pedidos p join public.ans_pedidos o on o.id = p.garantia_de join public.ans_os_entrada e on e.pedido_id = o.id
        where p.espaco = p_espaco and p.unidade_id in (select ans_privado.minhas_unidades()) and p.criado >= i and p.criado < f and p.etapa <> 'cancelado' group by o.responsavel) z), '[]'),
    'atrasados', coalesce((select jsonb_agg(jsonb_build_object('motivo', z.m, 'n', z.n) order by z.n desc) from (
      select m, count(*) n from (select case
          when exists (select 1 from public.ans_os8_fora x where x.pedido_id = p.id and not x.cancelado and (x.voltou is null or x.voltou > p.prazo)) then 'Foi para serviço em terceiro'
          when exists (select 1 from public.ans_os_encomendas x where x.pedido_id = p.id and (x.situacao = 'encomendada' or (x.chegou_em at time zone 'America/Sao_Paulo')::date > p.prazo)) then 'Esperou peça'
          when (p.etapa = 'orcamento' and p.total > 0) or exists (select 1 from public.ans_os_aprovacoes a where a.pedido_id = p.id and (a.em at time zone 'America/Sao_Paulo')::date > p.prazo) then 'Cliente demorou a aprovar'
          when p.etapa = 'orcamento' then 'Parado no diagnóstico'
          when p.etapa = 'fila' then 'Parado na fila da bancada'
          when p.etapa = 'fazendo' then 'Ainda em reparo ou teste'
          else 'Sem motivo registrado' end m
        from public.ans_pedidos p join public.ans_os_entrada e on e.pedido_id = p.id
        where p.espaco = p_espaco and p.unidade_id in (select ans_privado.minhas_unidades()) and p.etapa <> 'cancelado' and e.fim is null and p.prazo >= p_ini and p.prazo <= p_fim and p.prazo < h
          and ((p.etapa in ('orcamento','fila','fazendo')) or (p.fim_em at time zone 'America/Sao_Paulo')::date > p.prazo)) y group by m) z), '[]'));
end $$;

-- ------------------------------------------------------------ 10 OS do caderno em lote (a mesma remessa não grava duas vezes)
create or replace function public.ans_os8_lote(p_espaco uuid, p_ref uuid, p_linhas jsonb, p_unidade uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare l jsonb; n int := 0; lista jsonb := '[]'; r jsonb; ped uuid; et text; dt date; val numeric; tel text; obj text; quando timestamptz; ja jsonb; dup bigint;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if not coalesce(ans_privado.pode(p_espaco, 'mover'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p_ref is null or p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) not between 1 and 100 then raise exception 'Envie de 1 a 100 linhas.'; end if;
  insert into public.ans_os8_lotes (espaco, ref) values (p_espaco, p_ref) on conflict (espaco, ref) do nothing;
  if not found then select x.feitos into ja from public.ans_os8_lotes x where x.espaco = p_espaco and x.ref = p_ref; return ja; end if;
  for l in select * from jsonb_array_elements(p_linhas) loop
    n := n + 1;
    begin
      et := coalesce(nullif(l ->> 'etapa', ''), 'recebido'); dt := coalesce(nullif(l ->> 'data', '')::date, ans_privado.hoje()); val := round(coalesce(nullif(l ->> 'valor', '')::numeric, 0), 2);
      if et not in ('recebido','diagnostico','aprovacao','fila','reparo','pronto') then raise exception 'Etapa inválida.'; end if;
      if dt > ans_privado.hoje() or dt < ans_privado.hoje() - 730 then raise exception 'Confira a data de entrada.'; end if;
      if char_length(btrim(coalesce(l ->> 'modelo', ''))) < 2 then raise exception 'Falta o modelo.'; end if;
      if char_length(btrim(coalesce(l ->> 'defeito', ''))) < 3 then raise exception 'Falta o defeito.'; end if;
      tel := regexp_replace(coalesce(l ->> 'telefone', ''), '\D', '', 'g'); obj := lower(btrim(l ->> 'modelo'));
      select p.numero into dup from public.ans_os_entrada e join public.ans_pedidos p on p.id = e.pedido_id join public.ans_clientes c on c.id = p.cliente_id
        where e.espaco = p_espaco and p.etapa in ('orcamento','fila','fazendo','pronto') and lower(e.modelo) = obj and regexp_replace(coalesce(c.telefone, ''), '\D', '', 'g') = tel limit 1;
      if dup is not null and not coalesce((l ->> 'repetir')::boolean, false) then
        lista := lista || jsonb_build_object('linha', n, 'numero', dup, 'repetida', true);
      else
        r := public.ans_receber_aparelho(p_espaco, jsonb_build_object('unidade_id', p_unidade, 'cliente_nome', l ->> 'nome', 'cliente_telefone', l ->> 'telefone', 'aparelho', coalesce(nullif(l ->> 'aparelho', ''), 'celular'),
          'marca', l ->> 'marca', 'modelo', l ->> 'modelo', 'defeito', l ->> 'defeito', 'valor', val, 'aprovado', et in ('fila','reparo','pronto') and val > 0));
        ped := (r ->> 'id')::uuid;
        if et in ('fila','reparo','pronto') then perform public.ans_os_situacao(ped, et);
        elsif et in ('diagnostico','aprovacao') then perform public.ans_os_situacao(ped, et); end if;
        quando := case when dt = ans_privado.hoje() then clock_timestamp() else (dt + time '12:00') at time zone 'America/Sao_Paulo' end;
        update public.ans_pedidos set criado = quando where id = ped;
        update public.ans_os_entrada set criado = quando, do_caderno = true where pedido_id = ped;
        lista := lista || jsonb_build_object('linha', n, 'numero', (r ->> 'numero')::bigint, 'id', ped);
      end if;
    exception when others then raise exception 'Linha %: %', n, sqlerrm; end;
  end loop;
  update public.ans_os8_lotes x set feitos = lista where x.espaco = p_espaco and x.ref = p_ref;
  return lista;
end $$;

-- ------------------------------------------------------------ 3 o Resultado dos serviços (43) com o serviço em terceiro confirmado no custo
create or replace function public.ans_resultado_geral(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; ids uuid[]; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'gestao') then raise exception 'O painel Resultado é só para a gestão.'; end if;
  if not ans_privado.acao(p_espaco, 'custo') then raise exception 'O seu cargo não permite ver custo e lucro.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'resultado');
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 400 then raise exception 'Escolha um período de até um ano.'; end if;
  select coalesce(array_agg(x.id), '{}') into ids from public.ans_pedidos x where x.espaco = p_espaco and x.etapa = 'concluido' and x.concluido_em >= i and x.concluido_em < f and x.unidade_id in (select ans_privado.minhas_unidades());
  with l as (select cl.pedido_id, sum(cl.custo * cl.parte / 100) custo, sum(cl.valor) comissao from ans_privado.comissao_linhas(p_espaco, ids) cl group by 1),
  rc as (select x.pedido_id, sum(x.valor) v from public.ans_lancamentos x where x.espaco = p_espaco and x.pedido_id = any(ids) and x.tipo = 'entrada' and x.pago_em is not null and x.estorno_de is null
      and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = x.id) group by 1),
  z as (select p.id pedido_id, p.cliente_id, p.contrato_id, p.responsavel,
      coalesce((select pi.descricao from public.ans_pedido_itens pi join public.ans_itens it on it.id = pi.item_id and it.tipo = 'servico' where pi.pedido_id = p.id order by pi.qtd * pi.preco desc, pi.ordem limit 1), p.titulo) tipo,
      coalesce(rc.v, 0) recebido, coalesce(l.custo, 0) + coalesce((select sum(t8.custo_final) from public.ans_os8_fora t8 where t8.pedido_id = p.id and t8.confirmado_em is not null), 0) material, coalesce(l.comissao, 0) comissao,
      coalesce((select round(k.km * coalesce(k.valor_km, cf.g7_km_valor, 0), 2) from public.ans_pedido_km k left join public.ans_config cf on cf.espaco = k.espaco where k.pedido_id = p.id), 0) km,
      case when coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em) >= interval '2 minutes' and coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em) < interval '3 days'
        then extract(epoch from coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em)) / 60 end minutos
    from public.ans_pedidos p left join l on l.pedido_id = p.id left join rc on rc.pedido_id = p.id where p.id = any(ids)),
  mz as (select null::uuid pedido_id, c.cliente_id, c.id contrato_id, null::uuid responsavel, 'Mensalidade de contrato'::text tipo, sum(x.valor) recebido, 0::numeric material, 0::numeric comissao, 0::numeric km, null::numeric minutos
    from public.ans_lancamentos x join public.ans_contratos c on c.fixo_id = x.fixo_id and c.espaco = p_espaco
    where x.espaco = p_espaco and x.tipo = 'entrada' and x.fixo_id is not null and x.pago_em >= i and x.pago_em < f and x.estorno_de is null and c.unidade_id in (select ans_privado.minhas_unidades()) group by c.cliente_id, c.id),
  t as (select * from z union all select * from mz),
  b as (select 'tipo' d, t.tipo k, t.tipo nome, t.* from t
    union all select 'cliente', coalesce(t.cliente_id::text, '-'), coalesce((select c.nome from public.ans_clientes c where c.id = t.cliente_id), 'Sem cliente'), t.* from t
    union all select 'tecnico', coalesce(t.responsavel::text, '-'), case when t.responsavel is null then case when t.pedido_id is null then 'Mensalidades (sem técnico)' else 'Sem responsável' end else ans_privado.nome_de(p_espaco, t.responsavel) end, t.* from t
    union all select 'contrato', t.contrato_id::text, (select 'Contrato ' || c.numero || ': ' || c.titulo from public.ans_contratos c where c.id = t.contrato_id), t.* from t where t.contrato_id is not null),
  g as (select b.d, b.k, max(b.nome) nome, count(b.pedido_id) n, round(sum(b.recebido), 2) recebido, round(sum(b.material), 2) material, round(sum(b.comissao), 2) comissao, round(sum(b.km), 2) km,
      round(sum(b.recebido) - sum(b.material) - sum(b.comissao) - sum(b.km), 2) margem, round(avg(b.minutos)) minutos, count(b.minutos) com_tempo from b group by b.d, b.k)
  select jsonb_build_object('ini', p_ini, 'fim', p_fim,
    'resumo', (select jsonb_build_object('servicos', count(t.pedido_id), 'recebido', round(coalesce(sum(t.recebido), 0), 2), 'mensalidades', round(coalesce(sum(t.recebido) filter (where t.pedido_id is null), 0), 2),
      'material', round(coalesce(sum(t.material), 0), 2), 'comissao', round(coalesce(sum(t.comissao), 0), 2), 'km', round(coalesce(sum(t.km), 0), 2), 'margem', round(coalesce(sum(t.recebido) - sum(t.material) - sum(t.comissao) - sum(t.km), 0), 2),
      'minutos', round(avg(t.minutos)), 'com_tempo', count(t.minutos)) from t),
    'grupos', coalesce((select jsonb_object_agg(q.d, q.l) from (select g.d, jsonb_agg(jsonb_build_object('chave', g.k, 'nome', g.nome, 'n', g.n, 'recebido', g.recebido, 'material', g.material, 'comissao', g.comissao, 'km', g.km, 'margem', g.margem,
        'pct', case when g.recebido > 0 then round(g.margem * 100 / g.recebido, 1) end, 'minutos', g.minutos, 'com_tempo', g.com_tempo) order by g.recebido desc, g.nome) l from g group by g.d) q), '{}')) into r;
  return r;
end $$;

-- ------------------------------------------------------------ permissões
do $$ declare f text; begin
  foreach f in array array['ans_os8_os(uuid)','ans_os8_diag(uuid, jsonb)','ans_os8_entrada(uuid, jsonb)','ans_os8_conta_ciente(uuid)','ans_os_aparelho(uuid, text)','ans_os8_fora_enviar(uuid, jsonb)','ans_os8_fora_voltou(uuid, jsonb)',
    'ans_os8_fora_confirmar(uuid, numeric)','ans_os8_fora_cancelar(uuid)','ans_os8_fora_lista(uuid)','ans_os8_peca(uuid, jsonb)','ans_os8_peca_apagar(uuid)','ans_os8_avisar(uuid, text, text)','ans_os8_conf(uuid, uuid)','ans_os8_conf_abrir(uuid, uuid)',
    'ans_os8_conf_marcar(uuid, jsonb)','ans_os8_conf_desmarcar(uuid)','ans_os8_conf_fechar(uuid)','ans_os8_contestar(uuid, jsonb)','ans_os8_contest_anotar(uuid, jsonb)','ans_os8_contest_resolver(uuid, jsonb)','ans_os8_contest_ver(uuid)',
    'ans_os8_numeros(uuid, date, date)','ans_os8_lote(uuid, uuid, jsonb, uuid)','ans_resultado_geral(uuid, date, date)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['os8_pedido(uuid)','os8_fora(uuid)','os8_esperados(uuid, uuid)','os8_sobram(uuid)','os8_conf_aberta(uuid)','os8_contest(uuid)','os7_impede(uuid)'] loop
    execute format('revoke all on function ans_privado.%s from public, anon, authenticated', f);
  end loop;
end $$;
