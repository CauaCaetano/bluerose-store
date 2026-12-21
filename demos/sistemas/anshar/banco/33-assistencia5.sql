-- Anshar · assistência técnica, parte 5 (21/12/2026). Rodar depois do 31. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- Juízes (dono de assistência de celular e notebook, balcão + 2 técnicos, cidade pequena):
-- 1 IMEI / número de série: busca da OS por IMEI (aberta ou fechada) e histórico do aparelho
-- 3 garantia da peça com o fornecedor (RMA): de quem comprou, quando e quantos dias o fornecedor cobre; "Troca com fornecedor" com situação
-- 4 garantia diferente para serviço e para peça (prazos da empresa)
-- 6 retirada por pessoa autorizada: lista na entrada; na entrega, a retirada fica marcada como autorizada ou não
-- 7 aparelhos prontos e não retirados há 30/60/90 dias · 8 aguardando peça: fornecedor, peça e previsão; lista com atraso
-- 9 termos do comprovante de entrada editáveis pela empresa · 10 produção por técnico: diagnóstico, reparo e retrabalho
-- A senha do aparelho não passa por nada daqui.

-- ------------------------------------------------------------ colunas novas
alter table public.ans_config add column if not exists os_garantia_servico int check (os_garantia_servico between 0 and 3650);
alter table public.ans_config add column if not exists os_garantia_peca int check (os_garantia_peca between 0 and 3650);
alter table public.ans_config add column if not exists os_retirada_dias int check (os_retirada_dias between 1 and 3650);
alter table public.ans_config add column if not exists os_termos text check (char_length(os_termos) <= 2000);
alter table public.ans_itens_peca add column if not exists garantia_forn_dias int check (garantia_forn_dias between 0 and 3650);
alter table public.ans_os_entrada add column if not exists autorizados jsonb not null default '[]';
alter table public.ans_os_entrada drop constraint if exists ans_os_entrada_autorizados_check;
alter table public.ans_os_entrada add constraint ans_os_entrada_autorizados_check check (jsonb_typeof(autorizados) = 'array' and jsonb_array_length(autorizados) <= 5 and char_length(autorizados::text) <= 1200);
alter table public.ans_os_retiradas add column if not exists autorizado boolean;
create index if not exists ans_os_entrada_serie on public.ans_os_entrada (espaco, lower(serie)) where serie is not null;

-- ------------------------------------------------------------ 3 de onde veio a peça usada na OS (uma linha por OS e peça)
create table if not exists public.ans_os_peca_origem (
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  item_id uuid not null references public.ans_itens(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  fornecedor text check (char_length(fornecedor) <= 80), comprado_em date, garantia_forn_dias int check (garantia_forn_dias between 0 and 3650),
  por uuid, em timestamptz not null default clock_timestamp(), primary key (pedido_id, item_id));
-- troca com fornecedor: a peça que deu defeito volta para quem vendeu
create table if not exists public.ans_os_rma (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  item_id uuid references public.ans_itens(id) on delete set null,
  retorno_id uuid references public.ans_pedidos(id) on delete set null,
  descricao text not null check (char_length(descricao) between 1 and 200), fornecedor text check (char_length(fornecedor) <= 80),
  comprado_em date, vence_forn date, motivo text not null check (char_length(motivo) between 3 and 300),
  situacao text not null default 'aberta' check (situacao in ('aberta','enviada','trocada','creditada','recusada')), obs text check (char_length(obs) <= 300),
  por uuid, em timestamptz not null default clock_timestamp(), atualizado timestamptz not null default clock_timestamp(), atualizado_por uuid);
create index if not exists ans_os_rma_e on public.ans_os_rma (espaco, situacao, em desc);
create index if not exists ans_os_rma_p on public.ans_os_rma (pedido_id);
-- 8 aguardando peça: o que falta, de quem e quando chega
create table if not exists public.ans_os_espera_peca (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  peca text not null check (char_length(peca) between 2 and 160), fornecedor text check (char_length(fornecedor) <= 80), previsao date,
  pedido_em date not null default (now() at time zone 'America/Sao_Paulo')::date, por uuid, em timestamptz not null default clock_timestamp());

-- leitura: quem vê a OS vê a origem, as trocas e a espera da peça; ninguém grava direto (só pelas funções)
do $$ declare t text; begin
  foreach t in array array['os_peca_origem','os_rma','os_espera_peca'] loop
    execute format('alter table public.ans_%s enable row level security', t);
    execute format('revoke all on public.ans_%s from public, anon, authenticated', t);
    execute format('grant select on public.ans_%s to authenticated', t);
    execute format('drop policy if exists le on public.ans_%s', t);
    execute format('create policy le on public.ans_%1$s for select to authenticated using (exists (select 1 from public.ans_pedidos p where p.id = ans_%1$s.pedido_id))', t);
  end loop;
end $$;

-- ------------------------------------------------------------ 4 e 9 garantias e termos da empresa (só a gestão muda)
create or replace function public.ans_os_config(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare gs int; gp int; rd int; tt text;
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  gs := nullif(p ->> 'garantia_servico', '')::int; gp := nullif(p ->> 'garantia_peca', '')::int; rd := nullif(p ->> 'retirada_dias', '')::int;
  tt := nullif(btrim(coalesce(p ->> 'termos', '')), '');
  if gs is not null and gs not between 0 and 3650 then raise exception 'A garantia do serviço vai de 0 a 3650 dias.'; end if;
  if gp is not null and gp not between 0 and 3650 then raise exception 'A garantia da peça vai de 0 a 3650 dias.'; end if;
  if rd is not null and rd not between 1 and 3650 then raise exception 'O prazo para retirar vai de 1 a 3650 dias.'; end if;
  if char_length(coalesce(tt, '')) > 2000 then raise exception 'Os termos passam de 2000 letras. Encurte um pouco.'; end if;
  update public.ans_config set os_garantia_servico = gs, os_garantia_peca = gp, os_retirada_dias = rd, os_termos = tt where espaco = p_espaco;
end $$;

-- a OS de aparelho nova nasce com a garantia de serviço da empresa (sem configurar, fica a de sempre: 90 dias). Retorno na garantia não muda
create or replace function ans_privado.os_garantia_servico() returns trigger language plpgsql security definer set search_path = '' as $$
declare g int;
begin
  select c.os_garantia_servico into g from public.ans_config c where c.espaco = new.espaco;
  if g is not null then update public.ans_pedidos set garantia_dias = g where id = new.pedido_id and garantia_de is null and garantia_dias is distinct from g; end if;
  return null;
end $$;
drop trigger if exists os5_garantia on public.ans_os_entrada;
create trigger os5_garantia after insert on public.ans_os_entrada for each row execute function ans_privado.os_garantia_servico();

-- ------------------------------------------------------------ 1 busca por IMEI ou número de série: todas as OS do aparelho, abertas e fechadas
create or replace function public.ans_os_aparelho(p_espaco uuid, p_texto text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(regexp_replace(coalesce(p_texto, ''), '[\s./-]', '', 'g'));
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if char_length(q) < 4 then raise exception 'Digite pelo menos 4 números do IMEI ou da série.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'etapa', p.etapa, 'criado', p.criado, 'concluido_em', p.concluido_em, 'objeto', p.objeto,
      'cliente_id', p.cliente_id, 'cliente', c.nome, 'serie', f.serie, 'aparelho', f.aparelho, 'defeito', f.defeito, 'fim', f.fim, 'situacao', f.situacao, 'garantia_de', p.garantia_de,
      'garantia_dias', p.garantia_dias, 'total', p.total, 'responsavel', p.responsavel) order by p.criado desc)
    from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
    where f.espaco = p_espaco and f.serie is not null and position(q in lower(regexp_replace(f.serie, '[\s./-]', '', 'g'))) > 0 and ans_privado.vejo_pedido(p.id)), '[]');
end $$;

-- ------------------------------------------------------------ 6 quem pode retirar (na entrada) e se quem retirou estava na lista
create or replace function public.ans_os_autorizar(p_pedido uuid, p_lista jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); l jsonb := '[]'; x jsonb; n text; d text;
begin
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if not exists (select 1 from public.ans_os_entrada f where f.pedido_id = v.id) then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if p_lista is null or jsonb_typeof(p_lista) <> 'array' or jsonb_array_length(p_lista) > 5 then raise exception 'Até 5 pessoas autorizadas.'; end if;
  for x in select * from jsonb_array_elements(p_lista) loop
    if jsonb_typeof(x) <> 'object' then raise exception 'Confira as pessoas autorizadas.'; end if;
    n := left(btrim(coalesce(x ->> 'nome', '')), 120); d := nullif(left(btrim(coalesce(x ->> 'documento', '')), 30), '');
    if n = '' and d is null then continue; end if;
    if char_length(n) < 2 then raise exception 'Escreva o nome de quem pode retirar.'; end if;
    l := l || jsonb_build_array(jsonb_build_object('nome', n, 'documento', d));
  end loop;
  update public.ans_os_entrada set autorizados = l where pedido_id = v.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', case when jsonb_array_length(l) = 0 then 'Ninguém além do cliente autorizado a retirar'
    else 'Pode retirar também: ' || (select string_agg(y ->> 'nome', ', ') from jsonb_array_elements(l) y) end);
end $$;
create or replace function ans_privado.os_confere_autorizado() returns trigger language plpgsql security definer set search_path = '' as $$
declare a jsonb; so text := lower(regexp_replace(coalesce(new.documento, ''), '[^0-9A-Za-z]', '', 'g'));
begin
  if new.quem = 'cliente' then new.autorizado := true; return new; end if;
  select f.autorizados into a from public.ans_os_entrada f where f.pedido_id = new.pedido_id;
  new.autorizado := exists (select 1 from jsonb_array_elements(coalesce(a, '[]')) y
    where (so <> '' and lower(regexp_replace(coalesce(y ->> 'documento', ''), '[^0-9A-Za-z]', '', 'g')) = so)
       or (coalesce(y ->> 'documento', '') = '' and lower(btrim(y ->> 'nome')) = lower(btrim(new.nome))));
  return new;
end $$;
drop trigger if exists os5_autorizado on public.ans_os_retiradas;
create trigger os5_autorizado before insert or update on public.ans_os_retiradas for each row execute function ans_privado.os_confere_autorizado();

-- ------------------------------------------------------------ 3 peça com o fornecedor
-- dados da peça: fornecedor de costume e quantos dias o fornecedor cobre
create or replace function public.ans_peca_fornecedor(p_item uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare e uuid; g int := nullif(p ->> 'garantia_forn_dias', '')::int; fo text := nullif(left(btrim(coalesce(p ->> 'fornecedor', '')), 80), '');
begin
  select espaco into e from public.ans_itens where id = p_item and tipo = 'produto';
  if e is null then raise exception 'Peça não encontrada.'; end if;
  perform ans_privado.exige(e);
  if not (ans_privado.pode(e, 'estoque') or ans_privado.pode(e, 'vender')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if g is not null and g not between 0 and 3650 then raise exception 'A garantia do fornecedor vai de 0 a 3650 dias.'; end if;
  insert into public.ans_itens_peca (item_id, espaco, garantia_forn_dias) values (p_item, e, g) on conflict (item_id) do update set garantia_forn_dias = excluded.garantia_forn_dias, atualizado = now();
  if p ? 'fornecedor' then update public.ans_itens set fornecedor = fo where id = p_item; end if;
end $$;
-- na OS: de quem comprou esta peça, quando e quantos dias o fornecedor cobre (o técnico ou o balcão anota; sem anotar, vale o de costume da peça)
create or replace function public.ans_os_peca_origem(p_pedido uuid, p_item uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); g int := nullif(p ->> 'garantia_forn_dias', '')::int; d date := nullif(p ->> 'comprado_em', '')::date;
begin
  if not (ans_privado.pode(v.espaco, 'vender') or ans_privado.pode(v.espaco, 'estoque') or ans_privado.pode(v.espaco, 'mover')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if not exists (select 1 from public.ans_pedido_itens pi join public.ans_itens i on i.id = pi.item_id where pi.pedido_id = v.id and pi.item_id = p_item and i.tipo = 'produto') then raise exception 'Esta peça não está nesta OS.'; end if;
  if g is not null and g not between 0 and 3650 then raise exception 'A garantia do fornecedor vai de 0 a 3650 dias.'; end if;
  if d is not null and (d > ans_privado.hoje() or d < ans_privado.hoje() - 3650) then raise exception 'Confira a data da compra.'; end if;
  insert into public.ans_os_peca_origem (pedido_id, item_id, espaco, fornecedor, comprado_em, garantia_forn_dias, por) values (v.id, p_item, v.espaco, nullif(left(btrim(coalesce(p ->> 'fornecedor', '')), 80), ''), d, g, auth.uid())
    on conflict (pedido_id, item_id) do update set fornecedor = excluded.fornecedor, comprado_em = excluded.comprado_em, garantia_forn_dias = excluded.garantia_forn_dias, por = excluded.por, em = clock_timestamp();
end $$;
-- as peças da OS e, se for retorno na garantia, as da OS original: fornecedor, compra, garantia do fornecedor, garantia do cliente e a troca aberta
create or replace function public.ans_os_pecas_garantia(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  if p_pedido is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  select * into v from public.ans_pedidos where id = p_pedido;
  return coalesce((select jsonb_agg(jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'desta', p.id = v.id, 'etapa', p.etapa, 'concluido_em', p.concluido_em, 'item_id', pi.item_id, 'descricao', pi.descricao, 'qtd', pi.qtd,
      'fornecedor', coalesce(o.fornecedor, i.fornecedor), 'comprado_em', coalesce(o.comprado_em, (select (m.criado at time zone 'America/Sao_Paulo')::date from public.ans_movimentos m where m.item_id = pi.item_id and m.tipo = 'compra' and m.criado <= coalesce(p.concluido_em, now()) order by m.criado desc limit 1)),
      'anotado', o.pedido_id is not null, 'garantia_forn_dias', coalesce(o.garantia_forn_dias, k.garantia_forn_dias), 'garantia_cliente_dias', coalesce(k.garantia_dias, c.os_garantia_peca, p.garantia_dias),
      'rma', (select jsonb_build_object('id', r.id, 'situacao', r.situacao, 'em', r.em) from public.ans_os_rma r where r.pedido_id = p.id and r.item_id = pi.item_id order by r.em desc limit 1)) order by p.criado, pi.ordem)
    from public.ans_pedidos p join public.ans_pedido_itens pi on pi.pedido_id = p.id join public.ans_itens i on i.id = pi.item_id and i.tipo = 'produto'
    left join public.ans_itens_peca k on k.item_id = pi.item_id left join public.ans_os_peca_origem o on o.pedido_id = p.id and o.item_id = pi.item_id
    left join public.ans_config c on c.espaco = p.espaco
    where p.id = v.id or (v.garantia_de is not null and p.id = v.garantia_de)), '[]');
end $$;
-- abrir a troca com o fornecedor (a peça desta OS ou da OS original, no retorno na garantia)
create or replace function public.ans_os_rma_abrir(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); alvo uuid := coalesce(nullif(p ->> 'de_pedido', '')::uuid, p_pedido); it uuid := nullif(p ->> 'item_id', '')::uuid;
  m text := left(btrim(coalesce(p ->> 'motivo', '')), 300); x jsonb; novo uuid;
begin
  if not (ans_privado.pode(v.espaco, 'vender') or ans_privado.pode(v.espaco, 'estoque') or ans_privado.pode(v.espaco, 'gestao')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if alvo <> v.id and alvo is distinct from v.garantia_de then raise exception 'Esta peça não é desta OS.'; end if;
  if char_length(m) < 3 then raise exception 'Escreva o defeito da peça em poucas palavras.'; end if;
  select y into x from jsonb_array_elements(public.ans_os_pecas_garantia(v.id)) y where (y ->> 'pedido_id')::uuid = alvo and (y ->> 'item_id')::uuid = it limit 1;
  if x is null then raise exception 'Esta peça não está nesta OS.'; end if;
  if exists (select 1 from public.ans_os_rma r where r.pedido_id = alvo and r.item_id = it and r.situacao in ('aberta','enviada')) then raise exception 'Já tem troca aberta desta peça com o fornecedor.'; end if;
  insert into public.ans_os_rma (espaco, pedido_id, item_id, retorno_id, descricao, fornecedor, comprado_em, vence_forn, motivo, por, atualizado_por)
    values (v.espaco, alvo, it, case when alvo <> v.id then v.id end, left(x ->> 'descricao', 200), x ->> 'fornecedor', (x ->> 'comprado_em')::date,
      (x ->> 'comprado_em')::date + (x ->> 'garantia_forn_dias')::int, m, auth.uid(), auth.uid()) returning id into novo;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Troca com o fornecedor aberta: ' || left(x ->> 'descricao', 120) || coalesce(' (' || (x ->> 'fornecedor') || ')', '') || '. ' || m);
  return novo;
end $$;
create or replace function public.ans_os_rma_mudar(p_rma uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare r public.ans_os_rma; s text := nullif(p ->> 'situacao', '');
begin
  select * into r from public.ans_os_rma where id = p_rma for update;
  if not found or not (ans_privado.vejo_pedido(r.pedido_id) or (nexo_privado.sou_membro(r.espaco) and ans_privado.pode(r.espaco, 'estoque'))) then raise exception 'Troca não encontrada.'; end if;
  perform ans_privado.exige(r.espaco);
  if not (ans_privado.pode(r.espaco, 'vender') or ans_privado.pode(r.espaco, 'estoque') or ans_privado.pode(r.espaco, 'gestao')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if s is null or s not in ('aberta','enviada','trocada','creditada','recusada') then raise exception 'Escolha a situação da troca.'; end if;
  update public.ans_os_rma set situacao = s, obs = coalesce(nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''), obs), atualizado = clock_timestamp(), atualizado_por = auth.uid() where id = r.id;
end $$;
-- o estoque (quem fala com o fornecedor) vê e muda as trocas mesmo sem ver as OS
create or replace function public.ans_os_rma_lista(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'pedido_id', r.pedido_id, 'numero', p.numero, 'retorno_id', r.retorno_id, 'retorno', (select x.numero from public.ans_pedidos x where x.id = r.retorno_id),
      'descricao', r.descricao, 'fornecedor', r.fornecedor, 'comprado_em', r.comprado_em, 'vence_forn', r.vence_forn, 'motivo', r.motivo, 'situacao', r.situacao, 'obs', r.obs, 'em', r.em, 'atualizado', r.atualizado, 'por', r.por) order by r.em desc)
    from public.ans_os_rma r join public.ans_pedidos p on p.id = r.pedido_id where r.espaco = p_espaco and (ans_privado.vejo_pedido(p.id) or ans_privado.pode(p_espaco, 'estoque'))), '[]');
end $$;

-- ------------------------------------------------------------ 8 aguardando peça: marca a situação e guarda peça, fornecedor e previsão
create or replace function public.ans_os_aguardar_peca(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); pc text := left(btrim(coalesce(p ->> 'peca', '')), 160); d date := nullif(p ->> 'previsao', '')::date;
begin
  if not ans_privado.pode(v.espaco, 'mover') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if char_length(pc) < 2 then raise exception 'Escreva qual peça está faltando.'; end if;
  if d is not null and d < ans_privado.hoje() - 1 then raise exception 'A previsão de chegada já passou. Confira a data.'; end if;
  perform public.ans_os_situacao(v.id, 'peca');
  insert into public.ans_os_espera_peca as e (pedido_id, espaco, peca, fornecedor, previsao, por) values (v.id, v.espaco, pc, nullif(left(btrim(coalesce(p ->> 'fornecedor', '')), 80), ''), d, auth.uid())
    on conflict (pedido_id) do update set peca = excluded.peca, fornecedor = excluded.fornecedor, previsao = excluded.previsao, por = excluded.por, em = clock_timestamp(),
      pedido_em = case when e.peca = excluded.peca then e.pedido_em else ans_privado.hoje() end;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Aguardando peça: ' || pc || coalesce(' (' || nullif(btrim(p ->> 'fornecedor'), '') || ')', '') || coalesce(', chega ' || to_char(d, 'DD/MM/YYYY'), ''));
end $$;
-- as duas listas de "parado": esperando peça (com previsão e atraso) e pronto sem retirar (há quantos dias, último aviso)
create or replace function public.ans_os_paradas(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return jsonb_build_object(
    'peca', coalesce((select jsonb_agg(jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'objeto', p.objeto, 'cliente_id', p.cliente_id, 'responsavel', p.responsavel, 'prazo', p.prazo,
        'peca', e.peca, 'fornecedor', e.fornecedor, 'previsao', e.previsao, 'pedido_em', e.pedido_em, 'desde', p.etapa_desde) order by e.previsao nulls first, p.etapa_desde)
      from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id left join public.ans_os_espera_peca e on e.pedido_id = p.id
      where f.espaco = p_espaco and p.etapa = 'fila' and f.situacao = 'peca' and ans_privado.vejo_pedido(p.id)), '[]'),
    'prontos', coalesce((select jsonb_agg(jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'objeto', p.objeto, 'cliente_id', p.cliente_id, 'total', p.total, 'pago', p.pago, 'fim', f.fim,
        'desde', coalesce(p.etapa_desde, p.criado), 'avisos', (select count(*) from public.ans_os_avisos a where a.pedido_id = p.id and a.tipo = 'pronto'),
        'avisado_em', (select max(a.em) from public.ans_os_avisos a where a.pedido_id = p.id and a.tipo = 'pronto')) order by coalesce(p.etapa_desde, p.criado))
      from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id
      where f.espaco = p_espaco and p.etapa = 'pronto' and ans_privado.vejo_pedido(p.id)), '[]'));
end $$;

-- ------------------------------------------------------------ 10 produção por técnico separando diagnóstico, reparo e retrabalho
-- reparo: entregue consertado · diagnóstico: devolvido sem conserto (só o diagnóstico foi feito) · retrabalho: OS de retorno na garantia que o técnico fez,
-- e "voltaram": retornos abertos no mês de OS que ele fez antes
create or replace function public.ans_os_producao_tipos(p_espaco uuid, p_mes date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz; f timestamptz; g boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  i := (date_trunc('month', coalesce(p_mes, ans_privado.hoje()))::date)::timestamp at time zone 'America/Sao_Paulo'; f := ((date_trunc('month', coalesce(p_mes, ans_privado.hoje())) + interval '1 month')::date)::timestamp at time zone 'America/Sao_Paulo';
  g := ans_privado.pode(p_espaco, 'gestao');
  return jsonb_build_object('mes', to_char(i at time zone 'America/Sao_Paulo', 'YYYY-MM'), 'todos', g, 'pessoas', coalesce((select jsonb_agg(to_jsonb(x) order by x.reparos + x.diagnosticos + x.retrabalho desc) from (
    select p.responsavel usuario,
      count(*) filter (where e.fim is null and p.garantia_de is null) reparos,
      count(*) filter (where e.fim is not null) diagnosticos,
      count(*) filter (where e.fim is null and p.garantia_de is not null) retrabalho,
      coalesce(sum(p.total) filter (where e.fim is null and p.garantia_de is null), 0) valor_reparos,
      coalesce(sum(p.total) filter (where e.fim is not null), 0) valor_diagnosticos,
      coalesce(sum(p.total) filter (where e.fim is null and p.garantia_de is not null), 0) valor_retrabalho,
      (select count(*) from public.ans_pedidos r join public.ans_pedidos o on o.id = r.garantia_de where r.espaco = p_espaco and r.criado >= i and r.criado < f and r.etapa <> 'cancelado' and o.responsavel is not distinct from p.responsavel) voltaram
    from public.ans_pedidos p join public.ans_os_entrada e on e.pedido_id = p.id
    where p.espaco = p_espaco and p.etapa = 'concluido' and p.concluido_em >= i and p.concluido_em < f and ans_privado.na_unidade(p_espaco, p.unidade_id) and (g or p.responsavel = auth.uid())
    group by p.responsavel) x), '[]'));
end $$;

-- ------------------------------------------------------------ a OS numa leitura (troca a do 28): também se quem retirou estava autorizado e a espera da peça
create or replace function public.ans_os_ficha(p_pedido uuid, p_assinatura boolean default false) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_pedido is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  return (select jsonb_build_object('ficha', to_jsonb(f),
    'aprovacoes', coalesce((select jsonb_agg(jsonb_build_object('valor', a.valor, 'como', a.como, 'nome', a.nome, 'por', a.por, 'em', a.em) order by a.em) from public.ans_os_aprovacoes a where a.pedido_id = p_pedido), '[]'),
    'avisos', coalesce((select jsonb_agg(jsonb_build_object('tipo', a.tipo, 'por', a.por, 'em', a.em) order by a.em) from public.ans_os_avisos a where a.pedido_id = p_pedido), '[]'),
    'trocas', coalesce((select jsonb_agg(jsonb_build_object('item', i.nome, 'qualidade', t.qualidade, 'motivo', t.motivo, 'por', t.por, 'em', t.em) order by t.em) from public.ans_os_pecas_trocadas t left join public.ans_itens i on i.id = t.item_id where t.pedido_id = p_pedido), '[]'),
    'fim_log', coalesce((select jsonb_agg(jsonb_build_object('fim', l.fim, 'motivo', l.motivo, 'etapa', l.etapa, 'total_anterior', l.total_anterior, 'taxa', l.taxa, 'contas', jsonb_array_length(l.lancamentos), 'por', l.por, 'em', l.em) order by l.em) from public.ans_os_fim_log l where l.pedido_id = p_pedido), '[]'),
    'retirada', (select jsonb_build_object('quem', r.quem, 'nome', r.nome, 'documento', r.documento, 'por', r.por, 'em', r.em, 'assinou', r.assinatura is not null, 'autorizado', r.autorizado, 'assinatura', case when p_assinatura then r.assinatura end) from public.ans_os_retiradas r where r.pedido_id = p_pedido),
    'espera_peca', (select jsonb_build_object('peca', e.peca, 'fornecedor', e.fornecedor, 'previsao', e.previsao, 'pedido_em', e.pedido_em, 'por', e.por, 'em', e.em) from public.ans_os_espera_peca e where e.pedido_id = p_pedido))
    from public.ans_os_entrada f where f.pedido_id = p_pedido);
end $$;

-- ------------------------------------------------------------ permissões
do $$ declare f text; begin
  foreach f in array array['ans_os_config(uuid, jsonb)','ans_os_aparelho(uuid, text)','ans_os_autorizar(uuid, jsonb)','ans_peca_fornecedor(uuid, jsonb)','ans_os_peca_origem(uuid, uuid, jsonb)',
    'ans_os_pecas_garantia(uuid)','ans_os_rma_abrir(uuid, jsonb)','ans_os_rma_mudar(uuid, jsonb)','ans_os_rma_lista(uuid)','ans_os_aguardar_peca(uuid, jsonb)','ans_os_paradas(uuid)','ans_os_producao_tipos(uuid, date)','ans_os_ficha(uuid, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['os_garantia_servico()','os_confere_autorizado()'] loop
    execute format('revoke all on function ans_privado.%s from public, anon, authenticated', f);
  end loop;
end $$;
