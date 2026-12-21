-- Assistência técnica, parte 6: compra de aparelho usado (seminovo), crédito do cliente com motivo, peça reservada para a OS na venda rápida,
-- pré-orçamento sem o aparelho, aprovação por item no link, devolver peça ao estoque, termo de abandono, retrabalho com causa,
-- ranking de fornecedores, resumo do cliente na abertura, retirada liberada na hora com foto do documento, cor, armazenamento e
-- conferência dos acessórios na entrega.
-- Roda depois do 33. Pode rodar de novo sem erro. Não muda as funções de estoque nem o financeiro: só chama o que já existe.

-- ------------------------------------------------------------ 17 ficha do aparelho: cor e armazenamento
alter table public.ans_os_entrada add column if not exists cor text check (char_length(cor) <= 40);
alter table public.ans_os_entrada add column if not exists armazenamento text check (char_length(armazenamento) <= 20);

-- ------------------------------------------------------------ tabelas novas (todas com RLS; gravação só pelas funções)
-- 17 o que veio junto e foi conferido na entrega
create table if not exists public.ans_os_conferencia (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  itens jsonb not null default '[]' check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 12),
  obs text check (char_length(obs) <= 300), por uuid, em timestamptz not null default clock_timestamp());
-- 16 retirada por quem não estava na lista: liberada na hora, com foto do documento
create table if not exists public.ans_os_retirada_doc (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  foto text not null check (char_length(foto) <= 400000 and foto ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'),
  motivo text check (char_length(motivo) <= 200), liberou uuid, em timestamptz not null default clock_timestamp());
-- 7 o que o cliente recusou pelo link (o resto seguiu aprovado)
create table if not exists public.ans_os_recusados (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  descricao text not null check (char_length(descricao) <= 200), qtd numeric(12,3) not null, preco numeric(12,2) not null,
  nome text check (char_length(nome) <= 80), em timestamptz not null default clock_timestamp());
create index if not exists ans_os_recusados_p on public.ans_os_recusados (pedido_id);
-- 11 termo de abandono
create table if not exists public.ans_os_abandono (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  destino text not null check (destino in ('guardar','vender','descartar')), obs text check (char_length(obs) <= 300),
  pronto_desde timestamptz not null, prazo_dias int not null, avisos jsonb not null default '[]', por uuid, em timestamptz not null default clock_timestamp());
-- 12 retrabalho: por que o aparelho voltou
create table if not exists public.ans_os_retrabalho (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  origem_id uuid references public.ans_pedidos(id) on delete set null,
  causa text not null check (causa in ('peca','tecnico','novo','mau_uso')), tecnico uuid, obs text check (char_length(obs) <= 300),
  por uuid, em timestamptz not null default clock_timestamp());
-- 1 compra de aparelho usado: vira item "Seminovo" no estoque
create table if not exists public.ans_os_usados (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  unidade_id uuid not null references public.ans_unidades(id),
  item_id uuid references public.ans_itens(id) on delete set null,
  cliente_id uuid references public.ans_clientes(id) on delete set null,
  aparelho text not null default 'celular' check (aparelho in ('celular','notebook','tablet','outro')),
  marca text check (char_length(marca) <= 60), modelo text not null check (char_length(modelo) between 2 and 80),
  serie text not null check (char_length(serie) between 5 and 40), cor text check (char_length(cor) <= 40), armazenamento text check (char_length(armazenamento) <= 20),
  estado text check (char_length(estado) <= 300), valor numeric(12,2) not null check (valor > 0),
  forma text not null check (forma in ('dinheiro','pix','credito')),
  vendedor_nome text not null check (char_length(vendedor_nome) between 3 and 120), vendedor_doc text not null check (char_length(vendedor_doc) between 5 and 30),
  foto_doc text not null check (char_length(foto_doc) <= 400000 and foto_doc ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'),
  foto_aparelho text not null check (char_length(foto_aparelho) <= 400000 and foto_aparelho ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'),
  assinatura text not null check (char_length(assinatura) <= 300000 and assinatura ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$'),
  termo text not null check (char_length(termo) between 20 and 2000),
  situacao text not null default 'venda' check (situacao in ('venda','reparo')), reparo_obs text check (char_length(reparo_obs) <= 300),
  lancamento_id uuid, criado_por uuid default auth.uid(), criado timestamptz not null default now());
create index if not exists ans_os_usados_e on public.ans_os_usados (espaco, criado desc);
create index if not exists ans_os_usados_s on public.ans_os_usados (espaco, serie);
-- 4 pré-orçamento: o cliente mandou foto ou perguntou no WhatsApp, o aparelho ainda não veio
create table if not exists public.ans_os_preorc (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  cliente_id uuid references public.ans_clientes(id) on delete set null,
  nome text check (char_length(nome) <= 120), telefone text check (char_length(telefone) <= 30),
  aparelho text not null default 'celular' check (aparelho in ('celular','notebook','tablet','outro')),
  marca text check (char_length(marca) <= 60), modelo text not null check (char_length(modelo) between 2 and 80),
  defeito text not null check (char_length(defeito) between 3 and 500), valor numeric(12,2) check (valor >= 0),
  canal text not null default 'whatsapp' check (canal in ('whatsapp','foto','telefone','balcao')),
  foto text check (char_length(foto) <= 16000 and foto ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'), obs text check (char_length(obs) <= 300),
  situacao text not null default 'aberto' check (situacao in ('aberto','recebido','perdido')), pedido_id uuid references public.ans_pedidos(id) on delete set null,
  criado_por uuid default auth.uid(), criado timestamptz not null default now(), atualizado timestamptz not null default now());
create index if not exists ans_os_preorc_e on public.ans_os_preorc (espaco, situacao, criado desc);

do $$ declare t text; begin
  -- ligadas a uma OS: quem vê a OS vê
  foreach t in array array['os_conferencia','os_retirada_doc','os_recusados','os_abandono','os_retrabalho'] loop
    execute format('alter table public.ans_%s enable row level security', t);
    execute format('revoke all on public.ans_%s from public, anon, authenticated', t);
    execute format('grant select on public.ans_%s to authenticated', t);
    execute format('drop policy if exists le on public.ans_%s', t);
    execute format('create policy le on public.ans_%1$s for select to authenticated using (exists (select 1 from public.ans_pedidos p where p.id = ans_%1$s.pedido_id))', t);
  end loop;
  -- da loja: balcão, estoque e gestão
  foreach t in array array['os_usados','os_preorc'] loop
    execute format('alter table public.ans_%s enable row level security', t);
    execute format('revoke all on public.ans_%s from public, anon, authenticated', t);
    execute format('grant select on public.ans_%s to authenticated', t);
    execute format('drop policy if exists le on public.ans_%s', t);
    execute format('create policy le on public.ans_%1$s for select to authenticated using (espaco in (select ans_privado.meus(''vender'')) or espaco in (select ans_privado.meus(''estoque'')) or espaco in (select ans_privado.meus(''gestao'')))', t);
  end loop;
end $$;

-- ------------------------------------------------------------ 17 cor e armazenamento (depois de abrir a OS)
create or replace function public.ans_os_ficha_mais(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido);
begin
  if not (ans_privado.pode(v.espaco, 'vender') or ans_privado.pode(v.espaco, 'mover')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  if not exists (select 1 from public.ans_os_entrada where pedido_id = v.id) then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  update public.ans_os_entrada set cor = nullif(left(btrim(coalesce(p ->> 'cor', '')), 40), ''), armazenamento = nullif(left(btrim(coalesce(p ->> 'armazenamento', '')), 20), '') where pedido_id = v.id;
end $$;

-- ------------------------------------------------------------ 16 entregar ao cliente (troca a do 22): tudo o que já conferia, e agora o banco
-- também exige, quando quem retira não é o cliente nem está na lista da entrada: cargo de balcão ou gestão, foto do documento e assinatura.
-- A lista é conferida pelo gatilho os5_autorizado (33). Qualquer erro desfaz a retirada inteira.
create or replace function public.ans_os_entregar(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); q text; n text; d text; a text; fo text; aut boolean;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  q := coalesce(nullif(p ->> 'quem', ''), 'cliente'); a := nullif(p ->> 'assinatura', ''); fo := nullif(p ->> 'foto_doc', '');
  if not exists (select 1 from public.ans_os_entrada f where f.pedido_id = v.id) then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite entregar.'; end if;
  if q not in ('cliente','outro') then raise exception 'Diga quem retirou.'; end if;
  n := left(btrim(coalesce(nullif(btrim(p ->> 'nome'), ''), case when q = 'cliente' then (select c.nome from public.ans_clientes c where c.id = v.cliente_id) end, '')), 120);
  d := nullif(left(btrim(coalesce(p ->> 'documento', '')), 30), '');
  if char_length(n) < 2 then raise exception 'Escreva o nome de quem retirou.'; end if;
  if q = 'outro' and char_length(regexp_replace(coalesce(d, ''), '[^0-9A-Za-z]', '', 'g')) < 5 then raise exception 'Outra pessoa retirando: anote o documento dela (RG ou CPF).'; end if;
  if a is not null and (char_length(a) > 300000 or a !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$') then raise exception 'A assinatura não veio certa. Assine de novo.'; end if;
  if fo is not null and (char_length(fo) > 1500000 or fo !~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$') then raise exception 'A foto do documento não veio certa. Tire de novo.'; end if;
  insert into public.ans_os_retiradas (pedido_id, espaco, quem, nome, documento, assinatura, por) values (v.id, v.espaco, q, n, d, a, auth.uid())
    on conflict (pedido_id) do update set quem = excluded.quem, nome = excluded.nome, documento = excluded.documento, assinatura = excluded.assinatura, por = excluded.por, em = clock_timestamp();
  select r.autorizado into aut from public.ans_os_retiradas r where r.pedido_id = v.id;
  if q = 'outro' and not coalesce(aut, false) then
    if not (ans_privado.pode(v.espaco, 'vender') or ans_privado.pode(v.espaco, 'gestao')) then raise exception 'Só o balcão ou a gestão libera a retirada por quem não está na lista.'; end if;
    if fo is null then raise exception 'Quem retira não está na lista: tire a foto do documento dessa pessoa.'; end if;
    if a is null then raise exception 'Quem retira não está na lista: falta a assinatura dessa pessoa.'; end if;
    insert into public.ans_os_retirada_doc (pedido_id, espaco, foto, motivo, liberou) values (v.id, v.espaco, fo, nullif(left(btrim(coalesce(p ->> 'motivo', '')), 200), ''), auth.uid())
      on conflict (pedido_id) do update set foto = excluded.foto, motivo = excluded.motivo, liberou = excluded.liberou, em = clock_timestamp();
    insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Retirada liberada na hora por ' || coalesce(ans_privado.nome_de(v.espaco, auth.uid()), 'alguém da equipe') || ' para ' || n || ', com foto do documento.' || coalesce(' Motivo: ' || nullif(btrim(p ->> 'motivo'), ''), ''), 2000));
  end if;
  perform public.ans_mover_pedido(v.id, 'concluido');
end $$;

-- ------------------------------------------------------------ 16 e 17 entrega: confere os acessórios e libera quem não está na lista
create or replace function public.ans_os_entregar_mais(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); f public.ans_os_entrada; conf jsonb := '[]'; faltou text; x jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  select * into f from public.ans_os_entrada where pedido_id = v.id; if not found then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  -- acessórios da entrada: cada um marcado como devolvido ou não
  if jsonb_typeof(p -> 'conferencia') = 'array' then
    for x in select * from jsonb_array_elements(p -> 'conferencia') loop
      if jsonb_typeof(x) = 'object' and coalesce(f.acessorios, '[]') ? (x ->> 'a') then conf := conf || jsonb_build_array(jsonb_build_object('a', x ->> 'a', 'ok', coalesce((x ->> 'ok')::boolean, false))); end if;
    end loop;
  end if;
  if jsonb_array_length(coalesce(f.acessorios, '[]')) > 0 and jsonb_array_length(conf) <> jsonb_array_length(f.acessorios) then raise exception 'Confira os acessórios que vieram com o aparelho antes de entregar.'; end if;
  select string_agg(c ->> 'a', ', ') into faltou from jsonb_array_elements(conf) c where not (c ->> 'ok')::boolean;
  if faltou is not null and char_length(btrim(coalesce(p ->> 'obs', ''))) < 3 then raise exception 'Faltou devolver: %. Escreva o que aconteceu.', faltou; end if;
  perform public.ans_os_entregar(p_pedido, p - 'conferencia' - 'obs');
  if jsonb_array_length(conf) > 0 then
    insert into public.ans_os_conferencia (pedido_id, espaco, itens, obs, por) values (v.id, v.espaco, conf, nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''), auth.uid())
      on conflict (pedido_id) do update set itens = excluded.itens, obs = excluded.obs, por = excluded.por, em = clock_timestamp();
    if faltou is not null then insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Na entrega faltou: ' || faltou || '. ' || btrim(p ->> 'obs'), 2000)); end if;
  end if;
end $$;

-- ------------------------------------------------------------ 1 compra de aparelho usado
create or replace function public.ans_os_usado_comprar(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid; val numeric; pv numeric; fo text; cli uuid; mo text; se text; vn text; vd text; nome text; it uuid; r uuid; l uuid;
begin
  perform ans_privado.exige(p_espaco);
  if not (ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'gestao')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  u := nullif(p ->> 'unidade_id', '')::uuid;
  if u is null then select id into u from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1; end if;
  if u is null or not exists (select 1 from public.ans_unidades where id = u and espaco = p_espaco) then raise exception 'Escolha a unidade.'; end if;
  perform ans_privado.exige_unidade(p_espaco, u);
  val := round(nullif(p ->> 'valor', '')::numeric, 2); pv := round(coalesce(nullif(p ->> 'preco_venda', '')::numeric, 0), 2);
  fo := coalesce(nullif(p ->> 'forma', ''), 'dinheiro'); cli := nullif(p ->> 'cliente_id', '')::uuid;
  mo := btrim(coalesce(p ->> 'modelo', '')); se := btrim(coalesce(p ->> 'serie', '')); vn := btrim(coalesce(p ->> 'vendedor_nome', '')); vd := btrim(coalesce(p ->> 'vendedor_doc', ''));
  if char_length(mo) < 2 then raise exception 'Escreva o modelo do aparelho.'; end if;
  if char_length(se) < 5 then raise exception 'Escreva o IMEI ou o número de série.'; end if;
  if val is null or val <= 0 then raise exception 'Escreva quanto a loja pagou.'; end if;
  if pv < 0 then raise exception 'Confira o preço de venda.'; end if;
  if char_length(vn) < 3 then raise exception 'Escreva o nome de quem está vendendo.'; end if;
  if char_length(vd) < 5 then raise exception 'Escreva o documento (RG ou CPF) de quem está vendendo.'; end if;
  if coalesce(p ->> 'foto_doc', '') = '' then raise exception 'Tire a foto do documento de quem está vendendo.'; end if;
  if coalesce(p ->> 'foto_aparelho', '') = '' then raise exception 'Tire a foto do aparelho.'; end if;
  if coalesce(p ->> 'assinatura', '') = '' then raise exception 'Falta a assinatura no termo de procedência.'; end if;
  if fo not in ('dinheiro','pix','credito') then raise exception 'Escolha como a loja vai pagar.'; end if;
  if cli is not null and not exists (select 1 from public.ans_clientes where id = cli and espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
  if fo = 'credito' and cli is null then raise exception 'Para virar crédito na loja, escolha o cliente.'; end if;
  nome := left('Seminovo ' || concat_ws(' ', nullif(btrim(p ->> 'marca'), ''), mo, nullif(btrim(p ->> 'armazenamento'), ''), nullif(btrim(p ->> 'cor'), '')), 160);
  insert into public.ans_itens (espaco, tipo, nome, codigo, categoria, preco, custo, minimo, controla) values (p_espaco, 'produto', nome, left(se, 60), 'Seminovos', pv, val, 0, true) returning id into it;
  perform ans_privado.mexe_estoque(p_espaco, it, u, 1, 'compra', left('Compra de usado de ' || vn, 200), null);
  if fo = 'credito' then
    insert into public.ans_credito_mov (espaco, cliente_id, valor, motivo) values (p_espaco, cli, val, left('Aparelho usado na troca: ' || nome, 200));
  else
    insert into public.ans_lancamentos (espaco, unidade_id, tipo, favorecido, descricao, categoria, valor, vencimento, pago_em, forma, caixa_id, criado_por)
      values (p_espaco, u, 'saida', left(vn, 80), left('Compra de aparelho usado: ' || nome, 200), 'Compra de usados', val, ans_privado.hoje(), now(), fo, ans_privado.caixa(p_espaco, u, fo), auth.uid()) returning id into l;
  end if;
  insert into public.ans_os_usados (espaco, unidade_id, item_id, cliente_id, aparelho, marca, modelo, serie, cor, armazenamento, estado, valor, forma, vendedor_nome, vendedor_doc, foto_doc, foto_aparelho, assinatura, termo, lancamento_id)
    values (p_espaco, u, it, cli, coalesce(nullif(p ->> 'aparelho', ''), 'celular'), nullif(left(btrim(coalesce(p ->> 'marca', '')), 60), ''), left(mo, 80), left(se, 40), nullif(left(btrim(coalesce(p ->> 'cor', '')), 40), ''),
      nullif(left(btrim(coalesce(p ->> 'armazenamento', '')), 20), ''), nullif(left(btrim(coalesce(p ->> 'estado', '')), 300), ''), val, fo, left(vn, 120), left(vd, 30), p ->> 'foto_doc', p ->> 'foto_aparelho', p ->> 'assinatura', left(btrim(coalesce(p ->> 'termo', '')), 2000), l)
    returning id into r;
  return jsonb_build_object('id', r, 'item_id', it);
end $$;
-- seminovo vai para reparo interno (não vende) ou volta para a venda; o custo do reparo soma no custo do aparelho
create or replace function public.ans_os_usado_situacao(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os_usados; s text := coalesce(p ->> 'situacao', ''); c numeric := round(coalesce(nullif(p ->> 'custo', '')::numeric, 0), 2); pv numeric := round(nullif(p ->> 'preco', '')::numeric, 2);
begin
  select * into x from public.ans_os_usados where id = p_id for update; if not found then raise exception 'Aparelho não encontrado.'; end if;
  perform ans_privado.exige(x.espaco);
  if not (ans_privado.pode(x.espaco, 'vender') or ans_privado.pode(x.espaco, 'estoque') or ans_privado.pode(x.espaco, 'gestao')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if s not in ('venda','reparo') then raise exception 'Escolha: em reparo ou à venda.'; end if;
  if c < 0 or (pv is not null and pv < 0) then raise exception 'Confira os valores.'; end if;
  update public.ans_os_usados set situacao = s, reparo_obs = coalesce(nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''), reparo_obs) where id = x.id;
  if x.item_id is not null then update public.ans_itens set custo = custo + c, preco = coalesce(pv, preco) where id = x.item_id; end if;
end $$;

-- ------------------------------------------------------------ 2 crédito do cliente com motivo (vale). Usar: venda rápida ou ans_usar_credito na OS
create or replace function public.ans_os_credito_gerar(p_cliente uuid, p_valor numeric, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare e uuid; val numeric := round(p_valor, 2);
begin
  select espaco into e from public.ans_clientes where id = p_cliente; if e is null then raise exception 'Cliente não encontrado.'; end if;
  perform ans_privado.exige(e, 'gestao');
  if val is null or val <= 0 or val > 100000 then raise exception 'Digite o valor do crédito.'; end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo do crédito.'; end if;
  insert into public.ans_credito_mov (espaco, cliente_id, valor, motivo) values (e, p_cliente, val, left('Crédito: ' || btrim(p_motivo), 200));
end $$;

-- ------------------------------------------------------------ 3 peça reservada para OS aprovada não sai na venda rápida; seminovo em reparo também não
create or replace function ans_privado.os6_reservadas(e uuid, u uuid) returns table (item_id uuid, reservado numeric, fisico numeric, numeros int[]) language sql stable security definer set search_path = '' as $$
  select pi.item_id, sum(pi.qtd), coalesce((select s.qtd from public.ans_saldos s where s.item_id = pi.item_id and s.unidade_id = u), 0), array_agg(distinct p.numero order by p.numero)
  from public.ans_pedido_itens pi join public.ans_pedidos p on p.id = pi.pedido_id join public.ans_itens i on i.id = pi.item_id
  where p.espaco = e and p.unidade_id = u and p.etapa in ('fila','fazendo','pronto') and i.tipo = 'produto' and i.controla
    and exists (select 1 from public.ans_os_entrada f where f.pedido_id = p.id and f.fim is null)
  group by pi.item_id $$;
create or replace function ans_privado.os6_reserva() returns trigger language plpgsql security definer set search_path = '' as $$
declare p public.ans_pedidos; r record; ja numeric;
begin
  if new.item_id is null then return new; end if;
  select * into p from public.ans_pedidos where id = new.pedido_id; if p.tipo <> 'balcao' then return new; end if;
  if exists (select 1 from public.ans_os_usados x where x.item_id = new.item_id and x.situacao = 'reparo') then raise exception 'Este seminovo está em reparo interno. Marque como "À venda" antes de vender.'; end if;
  select * into r from ans_privado.os6_reservadas(p.espaco, p.unidade_id) x where x.item_id = new.item_id;
  if r.item_id is null or r.reservado <= 0 then return new; end if;
  select coalesce(sum(qtd), 0) into ja from public.ans_pedido_itens where pedido_id = new.pedido_id and item_id = new.item_id;
  if r.fisico - r.reservado < ja + new.qtd then
    raise exception 'Não dá para vender %: a unidade em estoque está reservada para a OS %.', (select nome from public.ans_itens where id = new.item_id), array_to_string(r.numeros, ', ');
  end if;
  return new;
end $$;
drop trigger if exists os6_reserva on public.ans_pedido_itens;
create trigger os6_reserva before insert on public.ans_pedido_itens for each row execute function ans_privado.os6_reserva();
create or replace function public.ans_os_reservadas(p_espaco uuid, p_unidade uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  perform ans_privado.exige_unidade(p_espaco, p_unidade);
  return coalesce((select jsonb_agg(jsonb_build_object('item_id', x.item_id, 'reservado', x.reservado, 'fisico', x.fisico, 'livre', greatest(x.fisico - x.reservado, 0), 'os', to_jsonb(x.numeros)))
    from ans_privado.os6_reservadas(p_espaco, p_unidade) x), '[]')
    || coalesce((select jsonb_agg(jsonb_build_object('item_id', y.item_id, 'reparo', true)) from public.ans_os_usados y where y.espaco = p_espaco and y.situacao = 'reparo' and y.item_id is not null), '[]');
end $$;

-- ------------------------------------------------------------ 4 pré-orçamento
create or replace function public.ans_os_preorc_salvar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := nullif(p ->> 'id', '')::uuid; cli uuid := nullif(p ->> 'cliente_id', '')::uuid; mo text := btrim(coalesce(p ->> 'modelo', '')); de text := btrim(coalesce(p ->> 'defeito', ''));
  va numeric := round(nullif(p ->> 'valor', '')::numeric, 2); ca text := coalesce(nullif(p ->> 'canal', ''), 'whatsapp'); r uuid;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  if cli is not null and not exists (select 1 from public.ans_clientes where id = cli and espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
  if cli is null and char_length(btrim(coalesce(p ->> 'nome', ''))) < 2 then raise exception 'Escreva o nome de quem perguntou.'; end if;
  if char_length(mo) < 2 then raise exception 'Escreva o modelo do aparelho.'; end if;
  if char_length(de) < 3 then raise exception 'Escreva o defeito que o cliente contou.'; end if;
  if va is not null and va < 0 then raise exception 'Confira o valor.'; end if;
  if ca not in ('whatsapp','foto','telefone','balcao') then raise exception 'Escolha por onde o cliente perguntou.'; end if;
  if i is null then
    insert into public.ans_os_preorc (espaco, cliente_id, nome, telefone, aparelho, marca, modelo, defeito, valor, canal, foto, obs)
      values (p_espaco, cli, nullif(left(btrim(coalesce(p ->> 'nome', '')), 120), ''), nullif(left(btrim(coalesce(p ->> 'telefone', '')), 30), ''), coalesce(nullif(p ->> 'aparelho', ''), 'celular'),
        nullif(left(btrim(coalesce(p ->> 'marca', '')), 60), ''), left(mo, 80), left(de, 500), va, ca, nullif(p ->> 'foto', ''), nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), '')) returning id into r;
  else
    update public.ans_os_preorc set cliente_id = cli, nome = nullif(left(btrim(coalesce(p ->> 'nome', '')), 120), ''), telefone = nullif(left(btrim(coalesce(p ->> 'telefone', '')), 30), ''), aparelho = coalesce(nullif(p ->> 'aparelho', ''), 'celular'),
      marca = nullif(left(btrim(coalesce(p ->> 'marca', '')), 60), ''), modelo = left(mo, 80), defeito = left(de, 500), valor = va, canal = ca, foto = coalesce(nullif(p ->> 'foto', ''), foto), obs = nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''), atualizado = now()
      where id = i and espaco = p_espaco and situacao = 'aberto' returning id into r;
    if r is null then raise exception 'Pré-orçamento não encontrado ou já encerrado.'; end if;
  end if;
  return r;
end $$;
-- recebido (virou OS), perdido (não veio) ou de volta para aberto
create or replace function public.ans_os_preorc_fim(p_id uuid, p_situacao text, p_pedido uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os_preorc;
begin
  select * into x from public.ans_os_preorc where id = p_id for update; if not found then raise exception 'Pré-orçamento não encontrado.'; end if;
  perform ans_privado.exige(x.espaco, 'vender');
  if p_situacao not in ('aberto','recebido','perdido') then raise exception 'Situação inválida.'; end if;
  if p_pedido is not null and not exists (select 1 from public.ans_pedidos where id = p_pedido and espaco = x.espaco) then raise exception 'OS não encontrada.'; end if;
  update public.ans_os_preorc set situacao = p_situacao, pedido_id = case when p_situacao = 'recebido' then p_pedido end, atualizado = now() where id = x.id;
  if p_situacao = 'recebido' and p_pedido is not null then
    insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (x.espaco, p_pedido, 'evento', left('Veio do pré-orçamento de ' || to_char(x.criado at time zone 'America/Sao_Paulo', 'DD/MM') || coalesce(': ' || replace(to_char(x.valor, 'FM999G999G990D00'), ',', '.'), ''), 2000));
  end if;
end $$;

-- ------------------------------------------------------------ 7 aprovação por item no link: recusa uma peça e aprova o resto
-- p_recusa: posição de cada item recusado (1, 2, 3...) na ordem do orçamento. Sem recusa, é a resposta de sempre.
create or replace function public.ans_responder_orcamento(p_token uuid, p_aceita boolean, p_nome text, p_recusa int[]) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; tot int; n int; s numeric; txt text;
begin
  if p_recusa is null or cardinality(p_recusa) = 0 or not coalesce(p_aceita, false) then perform public.ans_responder_orcamento(p_token, p_aceita, p_nome); return; end if;
  select * into v from public.ans_pedidos where token = p_token for update; if not found then raise exception 'Orçamento não encontrado.'; end if;
  if v.etapa <> 'orcamento' or v.resposta is not null then raise exception 'Este orçamento já foi respondido.'; end if;
  if v.trava is not null then raise exception 'A empresa ainda está revisando este orçamento.'; end if;
  if v.validade < ans_privado.hoje() then raise exception 'Este orçamento venceu. Peça um novo para a empresa.'; end if;
  if char_length(btrim(coalesce(p_nome, ''))) not between 2 and 80 then raise exception 'Escreva o seu nome para responder.'; end if;
  select count(*) into tot from public.ans_pedido_itens where pedido_id = v.id;
  if (select count(distinct x) from unnest(p_recusa) x where x between 1 and tot) >= tot then raise exception 'Para recusar tudo, toque em "Recusar".'; end if;
  with l as (select id, row_number() over (order by ordem, id) n from public.ans_pedido_itens where pedido_id = v.id),
    d as (delete from public.ans_pedido_itens i using l where i.id = l.id and l.n = any(p_recusa) returning i.descricao, i.qtd, i.preco)
  insert into public.ans_os_recusados (espaco, pedido_id, descricao, qtd, preco, nome) select v.espaco, v.id, d.descricao, d.qtd, d.preco, left(btrim(p_nome), 80) from d;
  get diagnostics n = row_count; if n = 0 then raise exception 'Confira os itens recusados.'; end if;
  select coalesce(sum(round(qtd * preco, 2)), 0) into s from public.ans_pedido_itens where pedido_id = v.id;
  update public.ans_pedidos set subtotal = s, desconto = least(desconto, s), total = s - least(desconto, s) where id = v.id;
  select string_agg(descricao, ', ') into txt from public.ans_os_recusados where pedido_id = v.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Pelo link, o cliente aprovou só uma parte. Recusou: ' || txt, 2000));
  perform public.ans_responder_orcamento(p_token, true, p_nome);
end $$;

-- ------------------------------------------------------------ 10 peça separada para a OS e não usada volta ao estoque
-- o estoque só baixa na entrega: com a OS aberta, tirar a peça da conta já deixa ela livre de novo
create or replace function public.ans_os_devolver_peca(p_pedido uuid, p_linha uuid, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); l public.ans_pedido_itens; s numeric;
begin
  if not ans_privado.pode(v.espaco, 'mover') and not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  select * into l from public.ans_pedido_itens where id = p_linha and pedido_id = v.id; if not found then raise exception 'Peça não encontrada nesta OS.'; end if;
  if not exists (select 1 from public.ans_itens where id = l.item_id and tipo = 'produto') then raise exception 'Só peça ou produto volta para o estoque.'; end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva por que a peça não foi usada.'; end if;
  delete from public.ans_pedido_itens where id = l.id;
  select coalesce(sum(round(qtd * preco, 2)), 0) into s from public.ans_pedido_itens where pedido_id = v.id;
  update public.ans_pedidos set subtotal = s, desconto = least(desconto, s), total = s - least(desconto, s) where id = v.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Peça devolvida ao estoque sem usar: ' || l.descricao || '. Motivo: ' || btrim(p_motivo), 2000));
end $$;

-- ------------------------------------------------------------ 11 termo de abandono: passou o prazo dos termos e o cliente foi avisado
create or replace function public.ans_os_abandono(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); f public.ans_os_entrada; dias int; d text := coalesce(p ->> 'destino', ''); av jsonb; passou int;
begin
  perform ans_privado.exige(v.espaco, 'gestao');
  select * into f from public.ans_os_entrada where pedido_id = v.id; if not found then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  if v.etapa <> 'pronto' then raise exception 'O termo de abandono é só para aparelho pronto que não foi retirado.'; end if;
  if exists (select 1 from public.ans_os_abandono where pedido_id = v.id) then raise exception 'O termo de abandono desta OS já foi feito.'; end if;
  select coalesce(os_retirada_dias, 90) into dias from public.ans_config where espaco = v.espaco; dias := coalesce(dias, 90);
  passou := ans_privado.hoje() - (v.etapa_desde at time zone 'America/Sao_Paulo')::date;
  if passou < dias then raise exception 'Ainda está no prazo dos termos (% dias). Faltam % dias.', dias, dias - passou; end if;
  select coalesce(jsonb_agg(jsonb_build_object('tipo', a.tipo, 'em', a.em) order by a.em), '[]') into av from public.ans_os_avisos a where a.pedido_id = v.id and a.tipo in ('pronto','lembrete') and a.em >= v.etapa_desde;
  if jsonb_array_length(av) < 1 then raise exception 'Registre pelo menos um aviso ao cliente (aparelho pronto) antes do termo.'; end if;
  if d not in ('guardar','vender','descartar') then raise exception 'Escolha o destino: guardar, vender para cobrir o custo ou descartar.'; end if;
  insert into public.ans_os_abandono (pedido_id, espaco, destino, obs, pronto_desde, prazo_dias, avisos, por) values (v.id, v.espaco, d, nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''), v.etapa_desde, dias, av, auth.uid());
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Termo de abandono feito. Destino: ' || case d when 'guardar' then 'guardar' when 'vender' then 'vender para cobrir o custo' else 'descartar' end || '.');
  return jsonb_build_object('numero', v.numero, 'recebido', f.criado, 'pronto_desde', v.etapa_desde, 'prazo_dias', dias, 'dias', passou, 'avisos', av, 'destino', d, 'em', now());
end $$;

-- ------------------------------------------------------------ 12 retrabalho com causa
create or replace function public.ans_os_retrabalho_causa(p_pedido uuid, p_causa text, p_obs text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); o public.ans_pedidos;
begin
  if not (ans_privado.pode(v.espaco, 'gestao') or ans_privado.pode(v.espaco, 'vender')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.garantia_de is null then raise exception 'Esta OS não é um retorno de garantia.'; end if;
  if p_causa not in ('peca','tecnico','novo','mau_uso') then raise exception 'Escolha a causa.'; end if;
  select * into o from public.ans_pedidos where id = v.garantia_de;
  insert into public.ans_os_retrabalho (pedido_id, espaco, origem_id, causa, tecnico, obs, por) values (v.id, v.espaco, o.id, p_causa, o.responsavel, nullif(left(btrim(coalesce(p_obs, '')), 300), ''), auth.uid())
    on conflict (pedido_id) do update set causa = excluded.causa, obs = excluded.obs, por = excluded.por, em = clock_timestamp();
end $$;
create or replace function public.ans_os_retrabalho_resumo(p_espaco uuid, p_de date, p_ate date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 400 then raise exception 'Confira o período.'; end if;
  return (with r as (select p.id, p.numero, coalesce(r.causa, 'sem') causa, coalesce(r.tecnico, o.responsavel) tecnico
      from public.ans_pedidos p left join public.ans_os_retrabalho r on r.pedido_id = p.id left join public.ans_pedidos o on o.id = p.garantia_de
      where p.espaco = p_espaco and p.garantia_de is not null and (p.criado at time zone 'America/Sao_Paulo')::date between p_de and p_ate)
    select jsonb_build_object('total', (select count(*) from r),
      'causas', coalesce((select jsonb_object_agg(causa, n) from (select causa, count(*) n from r group by causa) x), '{}'),
      'tecnicos', coalesce((select jsonb_agg(jsonb_build_object('tecnico', tecnico, 'total', n, 'peca', pe, 'tecnico_erro', te, 'novo', nv, 'mau_uso', mu, 'sem', se) order by n desc)
        from (select tecnico, count(*) n, count(*) filter (where causa = 'peca') pe, count(*) filter (where causa = 'tecnico') te, count(*) filter (where causa = 'novo') nv,
          count(*) filter (where causa = 'mau_uso') mu, count(*) filter (where causa = 'sem') se from r group by tecnico) y), '[]'),
      'sem_causa', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'numero', numero) order by numero) from r where causa = 'sem'), '[]')));
end $$;

-- ------------------------------------------------------------ 13 ranking de fornecedores: trocas, defeitos e prazo de entrega
create or replace function public.ans_os_fornecedores(p_espaco uuid, p_de date, p_ate date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (ans_privado.pode(p_espaco, 'gestao') or ans_privado.pode(p_espaco, 'estoque')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 400 then raise exception 'Confira o período.'; end if;
  return coalesce((with
    r as (select coalesce(nullif(btrim(fornecedor), ''), 'Sem fornecedor') f, count(*) defeitos, count(*) filter (where situacao in ('trocada','creditada')) resolvidas,
            count(*) filter (where situacao = 'recusada') recusadas, count(*) filter (where situacao in ('aberta','enviada')) abertas
          from public.ans_os_rma where espaco = p_espaco and (em at time zone 'America/Sao_Paulo')::date between p_de and p_ate group by 1),
    u as (select coalesce(nullif(btrim(fornecedor), ''), 'Sem fornecedor') f, count(*) usadas from public.ans_os_peca_origem where espaco = p_espaco and (em at time zone 'America/Sao_Paulo')::date between p_de and p_ate group by 1),
    c as (select coalesce(nullif(btrim(fornecedor), ''), 'Sem fornecedor') f, count(*) compras, round(avg(extract(epoch from (recebido_em - criado)) / 86400)::numeric, 1) prazo,
            count(*) filter (where previsto is not null and (recebido_em at time zone 'America/Sao_Paulo')::date > previsto) atrasos
          from public.ans_compras where espaco = p_espaco and etapa = 'chegou' and recebido_em is not null and (recebido_em at time zone 'America/Sao_Paulo')::date between p_de and p_ate group by 1),
    e as (select coalesce(nullif(btrim(fornecedor), ''), 'Sem fornecedor') f, count(*) esperas, count(*) filter (where previsao < ans_privado.hoje()) atrasadas
          from public.ans_os_espera_peca where espaco = p_espaco and pedido_em between p_de and p_ate group by 1),
    t as (select f from r union select f from u union select f from c union select f from e)
    select jsonb_agg(jsonb_build_object('fornecedor', t.f, 'defeitos', coalesce(r.defeitos, 0), 'resolvidas', coalesce(r.resolvidas, 0), 'recusadas', coalesce(r.recusadas, 0), 'abertas', coalesce(r.abertas, 0),
        'usadas', coalesce(u.usadas, 0), 'compras', coalesce(c.compras, 0), 'prazo', c.prazo, 'atrasos', coalesce(c.atrasos, 0), 'esperas', coalesce(e.esperas, 0), 'esperas_atrasadas', coalesce(e.atrasadas, 0))
      order by coalesce(r.defeitos, 0) desc, coalesce(c.atrasos, 0) + coalesce(e.atrasadas, 0) desc, t.f)
    from t left join r on r.f = t.f left join u on u.f = t.f left join c on c.f = t.f left join e on e.f = t.f), '[]');
end $$;

-- ------------------------------------------------------------ 15 na abertura da OS e na venda: fiado vencido, quanto já gastou e quantas OS
create or replace function public.ans_os_cliente_resumo(p_espaco uuid, p_cliente uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c jsonb;
begin
  if not (ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'receber')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if not exists (select 1 from public.ans_clientes where id = p_cliente and espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
  c := public.ans_credito_cliente(p_espaco, p_cliente);
  return jsonb_build_object('vencido', coalesce((c ->> 'vencido')::numeric, 0), 'vencido_desde', c -> 'vencido_desde', 'credito', coalesce((c ->> 'credito')::numeric, 0),
    'gasto', (select coalesce(sum(total), 0) from public.ans_pedidos where cliente_id = p_cliente and etapa = 'concluido'),
    'compras', (select count(*) from public.ans_pedidos where cliente_id = p_cliente and etapa = 'concluido'),
    'os', (select count(*) from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id where p.cliente_id = p_cliente and p.etapa <> 'cancelado'),
    'os_abertas', (select count(*) from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id where p.cliente_id = p_cliente and p.etapa in ('orcamento','fila','fazendo','pronto')),
    'ultima', (select max(p.criado) from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id where p.cliente_id = p_cliente));
end $$;

-- ------------------------------------------------------------ permissões: só quem entrou na conta; o link do cliente (anon) só responde o orçamento
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname in ('ans_os_ficha_mais','ans_os_entregar','ans_os_entregar_mais','ans_os_usado_comprar','ans_os_usado_situacao','ans_os_credito_gerar','ans_os_reservadas','ans_os_preorc_salvar','ans_os_preorc_fim',
      'ans_os_devolver_peca','ans_os_abandono','ans_os_retrabalho_causa','ans_os_retrabalho_resumo','ans_os_fornecedores','ans_os_cliente_resumo') loop
    execute format('revoke all on function %s from public, anon', f.s);
    execute format('grant execute on function %s to authenticated', f.s);
  end loop;
  -- a resposta por item vale para quem abre o link (sem login), igual à resposta de sempre
  execute 'revoke all on function public.ans_responder_orcamento(uuid, boolean, text, int[]) from public';
  execute 'grant execute on function public.ans_responder_orcamento(uuid, boolean, text, int[]) to anon, authenticated';
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'ans_privado' and p.proname in ('os6_reservadas','os6_reserva') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
  end loop;
end $$;
