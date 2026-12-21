-- Anshar · dedetização, parte 2 (21/12/2026). Rodar depois do 19. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- Pedido dos donos de dedetizadora (juízes):
--  1. certificado completo para a Vigilância Sanitária: ambientes com método, produto com fabricante, lote, validade, grupo químico e antídoto,
--     horário de início e fim, reentrada e cuidados, CEATOX, documento do responsável técnico, garantia com condições e exclusões;
--     produto cadastrado uma vez (catálogo) e modelo de aplicação por tipo de serviço ("Restaurante mensal").
--  2. certificado emitido não muda: tem código, link de conferência e versões. Corrigir = nova versão; a anterior fica guardada e marcada como substituída.
--  3. alertas de licença sanitária, documento do RT e validade de produto (30 dias antes) no início.
--  4. retornos: tentativas de contato com data, "não respondeu", "recusou", reagendar, intervalo por cliente ou contrato.
--  5. baixa no estoque pela quantidade usada (compra em frasco de 1 L, usa em ml), se o plano tem estoque.
-- Nada daqui devolve dinheiro: nem preço, nem custo, nem total. O link público só leva o certificado daquele cliente.

-- ------------------------------------------------------------ empresa: documento do RT, CEATOX da região e texto da garantia
alter table public.ans_config add column if not exists rt_documento text check (char_length(rt_documento) <= 80),
  add column if not exists rt_validade date, add column if not exists ceatox text check (char_length(ceatox) <= 60),
  add column if not exists garantia_texto text check (char_length(garantia_texto) <= 1200);

-- ------------------------------------------------------------ catálogo de produtos: cadastra uma vez, usa em toda aplicação
create table if not exists public.ans_dedet_produtos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 80), fabricante text check (char_length(fabricante) <= 80), registro text check (char_length(registro) <= 40),
  principio text check (char_length(principio) <= 120), concentracao text check (char_length(concentracao) <= 40), grupo text check (char_length(grupo) <= 60),
  antidoto text check (char_length(antidoto) <= 160), diluicao text check (char_length(diluicao) <= 60), reentrada text check (char_length(reentrada) <= 80),
  cuidados text check (char_length(cuidados) <= 400), lote text check (char_length(lote) <= 40), validade date,
  -- ligação com o estoque: 1 unidade do estoque (frasco de 1 L) = fator unidades de uso (1000 ml)
  item_id uuid references public.ans_itens(id) on delete set null, un_uso text not null default 'un' check (char_length(un_uso) between 1 and 10),
  fator numeric(14,4) not null default 1 check (fator > 0 and fator <= 1000000),
  ativo boolean not null default true, criado timestamptz not null default now(), atualizado timestamptz not null default now());
create index if not exists ans_dedet_produtos_e on public.ans_dedet_produtos (espaco);

-- modelo de aplicação por tipo de serviço: já traz ambientes, pragas e produtos
create table if not exists public.ans_dedet_modelos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 80), local_tipo text check (char_length(local_tipo) <= 40),
  ambientes jsonb not null default '[]' check (jsonb_typeof(ambientes) = 'array' and jsonb_array_length(ambientes) <= 20 and char_length(ambientes::text) <= 3000),
  pragas jsonb not null default '[]' check (jsonb_typeof(pragas) = 'array' and jsonb_array_length(pragas) <= 20 and char_length(pragas::text) <= 800),
  produtos jsonb not null default '[]' check (jsonb_typeof(produtos) = 'array' and jsonb_array_length(produtos) <= 15 and char_length(produtos::text) <= 3000),
  metodo text check (char_length(metodo) <= 200), garantia_dias int check (garantia_dias between 0 and 730), retorno_dias int check (retorno_dias between 0 and 730),
  cuidados text check (char_length(cuidados) <= 600), ativo boolean not null default true, criado timestamptz not null default now());
create index if not exists ans_dedet_modelos_e on public.ans_dedet_modelos (espaco);

-- intervalo de retorno e garantia combinados com cada cliente (vale mais que o padrão de 90 dias)
create table if not exists public.ans_dedet_clientes (
  cliente_id uuid primary key references public.ans_clientes(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  retorno_dias int check (retorno_dias between 0 and 730), garantia_dias int check (garantia_dias between 0 and 730),
  modelo_id uuid references public.ans_dedet_modelos(id) on delete set null, atualizado timestamptz not null default now());
create index if not exists ans_dedet_clientes_e on public.ans_dedet_clientes (espaco);

-- ------------------------------------------------------------ aplicação: ambientes, horário, reentrada, cuidados e o que saiu do estoque
alter table public.ans_aplicacoes add column if not exists ambientes jsonb not null default '[]',
  add column if not exists inicio timestamptz, add column if not exists fim timestamptz,
  add column if not exists reentrada text check (char_length(reentrada) <= 80), add column if not exists cuidados text check (char_length(cuidados) <= 600),
  add column if not exists modelo_id uuid references public.ans_dedet_modelos(id) on delete set null,
  add column if not exists baixa jsonb not null default '{}', add column if not exists baixa_unidade uuid references public.ans_unidades(id) on delete set null;
alter table public.ans_aplicacoes drop constraint if exists ans_aplicacoes_amb_ck;
alter table public.ans_aplicacoes add constraint ans_aplicacoes_amb_ck check (jsonb_typeof(ambientes) = 'array' and jsonb_array_length(ambientes) <= 20 and char_length(ambientes::text) <= 3000);
-- produto agora leva fabricante, lote, validade, grupo e antídoto: cabe mais texto
alter table public.ans_aplicacoes drop constraint if exists ans_aplicacoes_produtos_check;
alter table public.ans_aplicacoes drop constraint if exists ans_aplicacoes_prod_ck;
alter table public.ans_aplicacoes add constraint ans_aplicacoes_prod_ck check (jsonb_typeof(produtos) = 'array' and jsonb_array_length(produtos) <= 15 and char_length(produtos::text) <= 16000);
alter table public.ans_aplicacoes drop constraint if exists ans_aplicacoes_hora_ck;
alter table public.ans_aplicacoes add constraint ans_aplicacoes_hora_ck check (fim is null or inicio is null or fim >= inicio);

-- ------------------------------------------------------------ certificados emitidos: cópia congelada, com código e versão
create table if not exists public.ans_certificados (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, versao int not null check (versao between 1 and 99),
  codigo text not null unique check (codigo ~ '^[0-9A-F]{4}-[0-9A-F]{4}$'), token uuid not null unique default gen_random_uuid(),
  dados jsonb not null check (jsonb_typeof(dados) = 'object'), assinatura text not null, motivo text check (char_length(motivo) <= 300),
  emitido timestamptz not null default now(), emitido_por uuid, substituido_em timestamptz, substituido_por uuid references public.ans_certificados(id) on delete set null,
  unique (pedido_id, versao));
create index if not exists ans_certificados_e on public.ans_certificados (espaco, pedido_id);
create unique index if not exists ans_certificados_vigente on public.ans_certificados (pedido_id) where substituido_em is null;

-- emitido não muda: só pode ser marcado como substituído e ligado à versão nova (cada um uma vez). Apaga só junto com a aplicação.
create or replace function ans_privado.cert_trava() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.ans_pedidos where id = old.pedido_id) then raise exception 'Certificado emitido não pode ser apagado.'; end if;
    return old;
  end if;
  if new.dados is distinct from old.dados or new.codigo is distinct from old.codigo or new.versao is distinct from old.versao or new.token is distinct from old.token
    or new.pedido_id is distinct from old.pedido_id or new.espaco is distinct from old.espaco or new.emitido is distinct from old.emitido or new.assinatura is distinct from old.assinatura or new.motivo is distinct from old.motivo
    or (old.substituido_em is not null and new.substituido_em is distinct from old.substituido_em)
    or (old.substituido_por is not null and new.substituido_por is distinct from old.substituido_por) then
    raise exception 'Certificado emitido não muda. Para corrigir, emita uma nova versão.';
  end if;
  return new;
end $$;
drop trigger if exists cert_trava on public.ans_certificados;
create trigger cert_trava before update or delete on public.ans_certificados for each row execute function ans_privado.cert_trava();

-- ------------------------------------------------------------ retornos: tentativas de contato e situações novas
alter table public.ans_dedet_retornos drop constraint if exists ans_dedet_retornos_situacao_check;
alter table public.ans_dedet_retornos drop constraint if exists ans_dedet_ret_sit;
alter table public.ans_dedet_retornos add constraint ans_dedet_ret_sit check (situacao in ('aberto','avisado','sem_resposta','recusou','agendado','feito','cancelado'));
create table if not exists public.ans_dedet_contatos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  retorno_id uuid not null references public.ans_dedet_retornos(id) on delete cascade, quando timestamptz not null default now(),
  canal text not null check (canal in ('whatsapp','telefone','email','visita','outro')), resultado text not null check (resultado in ('sem_resposta','recusou','pediu_depois','agendado','falou')),
  obs text check (char_length(obs) <= 300), por uuid);
create index if not exists ans_dedet_contatos_r on public.ans_dedet_contatos (retorno_id, quando desc);

-- ------------------------------------------------------------ leitura (gravação só pelas funções)
alter table public.ans_dedet_produtos enable row level security;
alter table public.ans_dedet_modelos enable row level security;
alter table public.ans_dedet_clientes enable row level security;
alter table public.ans_certificados enable row level security;
alter table public.ans_dedet_contatos enable row level security;
revoke all on public.ans_dedet_produtos, public.ans_dedet_modelos, public.ans_dedet_clientes, public.ans_certificados, public.ans_dedet_contatos from public, anon, authenticated;
grant select on public.ans_dedet_produtos, public.ans_dedet_modelos, public.ans_dedet_clientes, public.ans_certificados, public.ans_dedet_contatos to authenticated;
drop policy if exists le on public.ans_dedet_produtos;
create policy le on public.ans_dedet_produtos for select to authenticated using (nexo_privado.sou_membro(espaco));
drop policy if exists le on public.ans_dedet_modelos;
create policy le on public.ans_dedet_modelos for select to authenticated using (nexo_privado.sou_membro(espaco));
drop policy if exists le on public.ans_dedet_clientes;
create policy le on public.ans_dedet_clientes for select to authenticated using (nexo_privado.sou_membro(espaco));
drop policy if exists le on public.ans_certificados;
create policy le on public.ans_certificados for select to authenticated using (ans_privado.vejo_pedido(pedido_id));
drop policy if exists le on public.ans_dedet_contatos;
create policy le on public.ans_dedet_contatos for select to authenticated using (exists (select 1 from public.ans_dedet_retornos r where r.id = retorno_id and ans_privado.vejo_pedido(r.pedido_id)));

-- ------------------------------------------------------------ cadastros: produto, modelo e intervalo do cliente
-- texto limpo: vazio vira nulo, corta no tamanho
create or replace function ans_privado.dd_txt(j jsonb, k text, n int) returns text language sql immutable set search_path = '' as $$
  select left(nullif(btrim(coalesce(j ->> k, '')), ''), n) $$;
create or replace function ans_privado.dd_num(j jsonb, k text) returns numeric language plpgsql immutable set search_path = '' as $$
declare t text := nullif(btrim(replace(coalesce(j ->> k, ''), ',', '.')), '');
begin
  if t is null then return null; end if;
  if t !~ '^[0-9]+(\.[0-9]+)?$' then raise exception 'Número inválido: %.', left(j ->> k, 20); end if;
  return t::numeric;
end $$;
create or replace function ans_privado.dd_data(j jsonb, k text) returns date language plpgsql immutable set search_path = '' as $$
declare t text := nullif(btrim(coalesce(j ->> k, '')), '');
begin
  if t is null then return null; end if;
  if t !~ '^\d{4}-\d{2}-\d{2}' then raise exception 'Data inválida: %.', left(t, 20); end if;
  return left(t, 10)::date;
end $$;
create or replace function ans_privado.dd_uuid(j jsonb, k text) returns uuid language sql immutable set search_path = '' as $$
  select case when coalesce(j ->> k, '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (j ->> k)::uuid end $$;

create or replace function public.ans_dedet_produto(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i uuid := ans_privado.dd_uuid(p, 'id'); it uuid := ans_privado.dd_uuid(p, 'item_id'); f numeric := coalesce(ans_privado.dd_num(p, 'fator'), 1); r public.ans_dedet_produtos;
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  if ans_privado.dd_txt(p, 'nome', 80) is null then raise exception 'Escreva o nome comercial do produto.'; end if;
  if f <= 0 or f > 1000000 then raise exception 'Confira quanto cabe em 1 unidade do estoque.'; end if;
  if it is not null and not exists (select 1 from public.ans_itens x where x.id = it and x.espaco = p_espaco and x.tipo = 'produto') then raise exception 'Vínculo inválido: produto do estoque de outra empresa.'; end if;
  if i is not null and not exists (select 1 from public.ans_dedet_produtos x where x.id = i and x.espaco = p_espaco) then raise exception 'Produto não encontrado.'; end if;
  insert into public.ans_dedet_produtos as d (id, espaco, nome, fabricante, registro, principio, concentracao, grupo, antidoto, diluicao, reentrada, cuidados, lote, validade, item_id, un_uso, fator, ativo)
    values (coalesce(i, gen_random_uuid()), p_espaco, ans_privado.dd_txt(p, 'nome', 80), ans_privado.dd_txt(p, 'fabricante', 80), ans_privado.dd_txt(p, 'registro', 40), ans_privado.dd_txt(p, 'principio', 120),
      ans_privado.dd_txt(p, 'concentracao', 40), ans_privado.dd_txt(p, 'grupo', 60), ans_privado.dd_txt(p, 'antidoto', 160), ans_privado.dd_txt(p, 'diluicao', 60), ans_privado.dd_txt(p, 'reentrada', 80),
      ans_privado.dd_txt(p, 'cuidados', 400), ans_privado.dd_txt(p, 'lote', 40), ans_privado.dd_data(p, 'validade'), it, coalesce(ans_privado.dd_txt(p, 'un_uso', 10), 'un'), f, coalesce((p ->> 'ativo')::boolean, true))
    on conflict (id) do update set nome = excluded.nome, fabricante = excluded.fabricante, registro = excluded.registro, principio = excluded.principio, concentracao = excluded.concentracao, grupo = excluded.grupo,
      antidoto = excluded.antidoto, diluicao = excluded.diluicao, reentrada = excluded.reentrada, cuidados = excluded.cuidados, lote = excluded.lote, validade = excluded.validade, item_id = excluded.item_id,
      un_uso = excluded.un_uso, fator = excluded.fator, ativo = excluded.ativo, atualizado = now() where d.espaco = p_espaco
    returning * into r;
  return to_jsonb(r) - 'espaco';
end $$;

create or replace function public.ans_dedet_modelo(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i uuid := ans_privado.dd_uuid(p, 'id'); am jsonb := '[]'; pg jsonb := '[]'; pr jsonb := '[]'; x jsonb; t text; pid uuid; g int; rr int; r public.ans_dedet_modelos;
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  if ans_privado.dd_txt(p, 'nome', 80) is null then raise exception 'Dê um nome ao modelo. Ex.: Restaurante mensal.'; end if;
  if i is not null and not exists (select 1 from public.ans_dedet_modelos x where x.id = i and x.espaco = p_espaco) then raise exception 'Modelo não encontrado.'; end if;
  if jsonb_typeof(p -> 'ambientes') = 'array' then for x in select * from jsonb_array_elements(p -> 'ambientes') loop
    t := left(btrim(case when jsonb_typeof(x) = 'object' then coalesce(x ->> 'nome', '') else x #>> '{}' end), 40);
    if char_length(t) > 0 and not exists (select 1 from jsonb_array_elements(am) y where y ->> 'nome' = t) then am := am || jsonb_build_object('nome', t, 'metodo', case when jsonb_typeof(x) = 'object' then ans_privado.dd_txt(x, 'metodo', 80) end); end if;
  end loop; end if;
  if jsonb_typeof(p -> 'pragas') = 'array' then for x in select * from jsonb_array_elements(p -> 'pragas') loop t := btrim(x #>> '{}'); if char_length(t) between 1 and 40 and not pg ? t then pg := pg || to_jsonb(t); end if; end loop; end if;
  if jsonb_typeof(p -> 'produtos') = 'array' then for x in select * from jsonb_array_elements(p -> 'produtos') loop
    pid := ans_privado.dd_uuid(x, 'produto_id');
    if pid is null or not exists (select 1 from public.ans_dedet_produtos d where d.id = pid and d.espaco = p_espaco) then continue; end if;
    pr := pr || jsonb_strip_nulls(jsonb_build_object('produto_id', pid, 'uso', ans_privado.dd_num(x, 'uso')));
  end loop; end if;
  if jsonb_array_length(am) > 20 or jsonb_array_length(pg) > 20 or jsonb_array_length(pr) > 15 then raise exception 'No máximo 20 ambientes, 20 pragas e 15 produtos.'; end if;
  g := nullif(p ->> 'garantia_dias', '')::int; rr := nullif(p ->> 'retorno_dias', '')::int;
  if g not between 0 and 730 or rr not between 0 and 730 then raise exception 'Garantia e retorno vão de 0 a 730 dias.'; end if;
  insert into public.ans_dedet_modelos as m (id, espaco, nome, local_tipo, ambientes, pragas, produtos, metodo, garantia_dias, retorno_dias, cuidados, ativo)
    values (coalesce(i, gen_random_uuid()), p_espaco, ans_privado.dd_txt(p, 'nome', 80), ans_privado.dd_txt(p, 'local_tipo', 40), am, pg, pr, ans_privado.dd_txt(p, 'metodo', 200), g, rr, ans_privado.dd_txt(p, 'cuidados', 600), coalesce((p ->> 'ativo')::boolean, true))
    on conflict (id) do update set nome = excluded.nome, local_tipo = excluded.local_tipo, ambientes = excluded.ambientes, pragas = excluded.pragas, produtos = excluded.produtos, metodo = excluded.metodo,
      garantia_dias = excluded.garantia_dias, retorno_dias = excluded.retorno_dias, cuidados = excluded.cuidados, ativo = excluded.ativo where m.espaco = p_espaco
    returning * into r;
  return to_jsonb(r) - 'espaco';
end $$;

create or replace function public.ans_dedet_cliente(p_cliente uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_clientes; g int := nullif(p ->> 'garantia_dias', '')::int; r int := nullif(p ->> 'retorno_dias', '')::int; m uuid := ans_privado.dd_uuid(p, 'modelo_id');
begin
  select * into c from public.ans_clientes where id = p_cliente; if not found then raise exception 'Cliente não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'cadastra');
  if g not between 0 and 730 or r not between 0 and 730 then raise exception 'Garantia e retorno vão de 0 a 730 dias.'; end if;
  if m is not null and not exists (select 1 from public.ans_dedet_modelos x where x.id = m and x.espaco = c.espaco) then raise exception 'Vínculo inválido: modelo de outra empresa.'; end if;
  if g is null and r is null and m is null then delete from public.ans_dedet_clientes where cliente_id = c.id; return; end if;
  insert into public.ans_dedet_clientes (cliente_id, espaco, retorno_dias, garantia_dias, modelo_id) values (c.id, c.espaco, r, g, m)
    on conflict (cliente_id) do update set retorno_dias = excluded.retorno_dias, garantia_dias = excluded.garantia_dias, modelo_id = excluded.modelo_id, atualizado = now();
end $$;

-- ------------------------------------------------------------ baixa no estoque pelo que foi usado (acerta a diferença: pode rodar quantas vezes quiser)
create or replace function ans_privado.dedet_estoque(p_pedido uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; a public.ans_aplicacoes; u uuid; quer jsonb := '{}'; k text; d numeric;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then return; end if;
  select * into a from public.ans_aplicacoes where pedido_id = p_pedido for update; if not found then return; end if;
  if not ans_privado.tem(v.espaco, 'estoque') then return; end if;
  u := coalesce(a.baixa_unidade, v.unidade_id, (select x.id from public.ans_unidades x where x.espaco = v.espaco order by x.criado limit 1));
  if u is null then return; end if;
  if v.etapa = 'concluido' then
    select coalesce(jsonb_object_agg(s.item_id, s.q), '{}') into quer from (
      select dp.item_id::text item_id, round(sum((x ->> 'uso')::numeric / dp.fator), 4) q
      from jsonb_array_elements(a.produtos) x join public.ans_dedet_produtos dp on dp.id = ans_privado.dd_uuid(x, 'produto_id') and dp.espaco = v.espaco
        join public.ans_itens i on i.id = dp.item_id and i.espaco = v.espaco and i.tipo = 'produto' and i.controla
      where jsonb_typeof(x -> 'uso') = 'number' and (x ->> 'uso')::numeric > 0 group by dp.item_id) s;
  end if;
  for k in select jsonb_object_keys(quer) union select jsonb_object_keys(a.baixa) loop
    d := coalesce((quer ->> k)::numeric, 0) - coalesce((a.baixa ->> k)::numeric, 0);
    if d <> 0 and exists (select 1 from public.ans_itens i where i.id = k::uuid and i.espaco = v.espaco) then
      perform ans_privado.mexe_estoque(v.espaco, k::uuid, u, -d, case when d > 0 then 'venda' else 'devolucao' end,
        left('Aplicação nº ' || v.numero || case when d > 0 then ': produto usado' else ': acerto do que foi usado' end, 200), v.id);
    end if;
  end loop;
  update public.ans_aplicacoes set baixa = quer, baixa_unidade = case when quer = '{}' then null else u end where pedido_id = p_pedido;
end $$;
create or replace function ans_privado.dedet_estoque_tg() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform ans_privado.dedet_estoque(new.id); return null; end $$;
drop trigger if exists dedet_estoque on public.ans_pedidos;
create trigger dedet_estoque after update of etapa on public.ans_pedidos for each row
  when (new.etapa is distinct from old.etapa and (new.etapa = 'concluido' or old.etapa = 'concluido')) execute function ans_privado.dedet_estoque_tg();

-- ------------------------------------------------------------ gravar a aplicação (troca a do 19: mesmos donos, mais campos)
-- campo que não veio fica como estava; campo em branco de produto escolhido no catálogo puxa o do catálogo. Retorno em branco: o do cliente, depois o do contrato, depois o que já tinha, depois 90.
create or replace function public.ans_dedet_salvar(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; o public.ans_aplicacoes; dc public.ans_dedet_clientes; dp public.ans_dedet_produtos; pr jsonb := '[]'; pg jsonb := '[]'; am jsonb := '[]'; x jsonb; t text; g int; r int; ar numeric;
  pid uuid; uso numeric; un text; ini timestamptz; fim timestamptz; mid uuid;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not ans_privado.vejo_pedido(v.id) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  select * into o from public.ans_aplicacoes where pedido_id = v.id;
  select * into dc from public.ans_dedet_clientes where cliente_id = v.cliente_id;
  if jsonb_typeof(p -> 'pragas') = 'array' then
    for x in select * from jsonb_array_elements(p -> 'pragas') loop t := btrim(x #>> '{}'); if char_length(t) between 1 and 40 and not pg ? t then pg := pg || to_jsonb(t); end if; end loop; end if;
  if jsonb_array_length(pg) > 20 then raise exception 'No máximo 20 pragas.'; end if;
  if jsonb_typeof(p -> 'ambientes') = 'array' then for x in select * from jsonb_array_elements(p -> 'ambientes') loop
    t := left(btrim(case when jsonb_typeof(x) = 'object' then coalesce(x ->> 'nome', '') else x #>> '{}' end), 40);
    if char_length(t) > 0 and not exists (select 1 from jsonb_array_elements(am) y where y ->> 'nome' = t) then am := am || jsonb_strip_nulls(jsonb_build_object('nome', t, 'metodo', case when jsonb_typeof(x) = 'object' then ans_privado.dd_txt(x, 'metodo', 80) end)); end if;
  end loop; end if;
  if jsonb_array_length(am) > 20 then raise exception 'No máximo 20 ambientes.'; end if;
  if jsonb_typeof(p -> 'produtos') = 'array' then
    for x in select * from jsonb_array_elements(p -> 'produtos') loop
      if jsonb_typeof(x) <> 'object' then continue; end if;
      pid := ans_privado.dd_uuid(x, 'produto_id'); dp := null;
      if pid is not null then select * into dp from public.ans_dedet_produtos d where d.id = pid and d.espaco = v.espaco; if not found then raise exception 'Produto do catálogo não encontrado.'; end if; end if;
      t := coalesce(ans_privado.dd_txt(x, 'nome', 80), dp.nome); if t is null then continue; end if;
      uso := ans_privado.dd_num(x, 'uso'); if uso > 1000000 then raise exception 'Confira a quantidade usada de %.', t; end if;
      un := coalesce(ans_privado.dd_txt(x, 'un', 10), dp.un_uso);
      pr := pr || jsonb_strip_nulls(jsonb_build_object('nome', t, 'produto_id', pid, 'fabricante', coalesce(ans_privado.dd_txt(x, 'fabricante', 80), dp.fabricante),
        'ativo', coalesce(ans_privado.dd_txt(x, 'ativo', 120), dp.principio), 'concentracao', coalesce(ans_privado.dd_txt(x, 'concentracao', 40), dp.concentracao),
        'registro', coalesce(ans_privado.dd_txt(x, 'registro', 40), dp.registro), 'grupo', coalesce(ans_privado.dd_txt(x, 'grupo', 60), dp.grupo), 'antidoto', coalesce(ans_privado.dd_txt(x, 'antidoto', 160), dp.antidoto),
        'diluicao', coalesce(ans_privado.dd_txt(x, 'diluicao', 60), dp.diluicao), 'lote', coalesce(ans_privado.dd_txt(x, 'lote', 40), dp.lote), 'validade', coalesce(ans_privado.dd_data(x, 'validade'), dp.validade),
        'uso', uso, 'un', case when uso is not null then un end,
        'qtd', coalesce(ans_privado.dd_txt(x, 'qtd', 40), case when uso is not null then replace(trim_scale(uso)::text, '.', ',') || ' ' || coalesce(un, '') end)));
    end loop; end if;
  if jsonb_array_length(pr) > 15 then raise exception 'No máximo 15 produtos por aplicação.'; end if;
  -- campo que não veio fica como estava (a fila do celular e as telas mandam só o que mexeram)
  if o.pedido_id is not null then
    if not p ? 'pragas' then pg := o.pragas; end if; if not p ? 'produtos' then pr := o.produtos; end if; if not p ? 'ambientes' then am := o.ambientes; end if;
    p := jsonb_build_object('metodo', o.metodo, 'area', o.area::text, 'local_tipo', o.local_tipo, 'obs', o.obs, 'inicio', o.inicio, 'fim', o.fim, 'reentrada', o.reentrada, 'cuidados', o.cuidados, 'modelo_id', o.modelo_id) || p;
  end if;
  g := coalesce(nullif(p ->> 'garantia_dias', '')::int, dc.garantia_dias, o.garantia_dias, 90);
  r := coalesce(nullif(p ->> 'retorno_dias', '')::int, dc.retorno_dias, (select c.cada_meses * 30 from public.ans_contratos c where c.id = v.contrato_id), o.retorno_dias, 90);
  ar := ans_privado.dd_num(p, 'area');
  if g not between 0 and 730 or r not between 0 and 730 then raise exception 'Garantia e retorno vão de 0 a 730 dias.'; end if;
  ini := nullif(p ->> 'inicio', '')::timestamptz; fim := nullif(p ->> 'fim', '')::timestamptz;
  if ini is not null and fim is not null and fim < ini then raise exception 'O horário de fim está antes do início.'; end if;
  mid := ans_privado.dd_uuid(p, 'modelo_id'); if mid is not null and not exists (select 1 from public.ans_dedet_modelos m where m.id = mid and m.espaco = v.espaco) then mid := null; end if;
  insert into public.ans_aplicacoes (pedido_id, espaco, pragas, produtos, ambientes, metodo, area, local_tipo, garantia_dias, retorno_dias, obs, inicio, fim, reentrada, cuidados, modelo_id, atualizado, atualizado_por)
    values (v.id, v.espaco, pg, pr, am, ans_privado.dd_txt(p, 'metodo', 200), ar, ans_privado.dd_txt(p, 'local_tipo', 40), g, r, ans_privado.dd_txt(p, 'obs', 1000), ini, fim,
      ans_privado.dd_txt(p, 'reentrada', 80), ans_privado.dd_txt(p, 'cuidados', 600), mid, now(), auth.uid())
    on conflict (pedido_id) do update set pragas = excluded.pragas, produtos = excluded.produtos, ambientes = excluded.ambientes, metodo = excluded.metodo, area = excluded.area, local_tipo = excluded.local_tipo,
      garantia_dias = excluded.garantia_dias, retorno_dias = excluded.retorno_dias, obs = excluded.obs, inicio = excluded.inicio, fim = excluded.fim, reentrada = excluded.reentrada, cuidados = excluded.cuidados,
      modelo_id = excluded.modelo_id, atualizado = now(), atualizado_por = auth.uid();
  update public.ans_pedidos set garantia_dias = g where id = v.id and garantia_dias is distinct from g;
  if v.etapa = 'concluido' then
    if r > 0 then
      insert into public.ans_dedet_retornos (espaco, pedido_id, cliente_id, data) values (v.espaco, v.id, v.cliente_id, (coalesce(v.concluido_em, now()) at time zone 'America/Sao_Paulo')::date + r)
        on conflict (pedido_id) do update set data = excluded.data where public.ans_dedet_retornos.situacao = 'aberto';
    else delete from public.ans_dedet_retornos where pedido_id = v.id and situacao = 'aberto'; end if;
  end if;
  perform ans_privado.dedet_estoque(v.id);
  return (select to_jsonb(a) - 'espaco' from public.ans_aplicacoes a where a.pedido_id = v.id);
end $$;

-- ------------------------------------------------------------ o que vai no certificado (sem dinheiro). A parte da empresa entra, mas não conta para "mudou".
create or replace function ans_privado.dedet_cert_dados(p_pedido uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('empresa', cf.nome, 'logo', cf.logo, 'documento', cf.documento, 'endereco_empresa', coalesce(u.endereco, cf.endereco), 'telefone', coalesce(u.telefone, cf.telefone), 'site', cf.site,
    'licenca', cf.licenca_sanitaria, 'licenca_validade', cf.licenca_validade, 'resp_tecnico', cf.resp_tecnico, 'resp_registro', cf.resp_registro, 'rt_documento', cf.rt_documento, 'rt_validade', cf.rt_validade,
    'ceatox', cf.ceatox, 'garantia_texto', cf.garantia_texto,
    'numero', p.numero, 'titulo', p.titulo, 'cliente', c.nome, 'cliente_doc', c.documento, 'endereco', coalesce((select l.endereco from public.ans_locais l where l.id = p.local_id), p.endereco, c.endereco),
    'local', (select l.nome from public.ans_locais l where l.id = p.local_id), 'feito_em', p.concluido_em, 'inicio', a.inicio, 'fim', a.fim, 'pragas', a.pragas, 'produtos', a.produtos, 'ambientes', a.ambientes,
    'metodo', a.metodo, 'area', a.area, 'local_tipo', a.local_tipo, 'reentrada', a.reentrada, 'cuidados', a.cuidados,
    'garantia_dias', a.garantia_dias, 'garantia_ate', (p.concluido_em at time zone 'America/Sao_Paulo')::date + a.garantia_dias, 'retorno_dias', a.retorno_dias,
    'retorno', (select r.data from public.ans_dedet_retornos r where r.pedido_id = p.id and r.situacao not in ('cancelado','recusou')),
    'aplicador', (select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), 'Equipe') from public.nexo_membros m where m.espaco = p.espaco and m.usuario = p.responsavel), 'obs', a.obs)
  from public.ans_aplicacoes a join public.ans_pedidos p on p.id = a.pedido_id join public.ans_config cf on cf.espaco = p.espaco
    left join public.ans_clientes c on c.id = p.cliente_id left join public.ans_unidades u on u.id = p.unidade_id
  where a.pedido_id = p_pedido $$;
create or replace function ans_privado.dedet_cert_assina(d jsonb) returns text language sql immutable set search_path = '' as $$
  select md5((d - array['empresa','logo','documento','endereco_empresa','telefone','site','licenca','licenca_validade','resp_tecnico','resp_registro','rt_documento','rt_validade','ceatox','garantia_texto','retorno'])::text) $$;

-- ------------------------------------------------------------ emitir o certificado (v1) ou a correção (v2, v3...)
-- igual ao vigente: devolve o vigente. Diferente: só o escritório corrige, dizendo o motivo; a versão anterior fica guardada e marcada.
create or replace function public.ans_dedet_emitir(p_pedido uuid, p_motivo text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; vig public.ans_certificados; d jsonb; h text; n int; cod text; novo public.ans_certificados;
begin
  select * into v from public.ans_pedidos where id = p_pedido for update; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not ans_privado.vejo_pedido(v.id) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if v.etapa <> 'concluido' then raise exception 'O certificado sai quando a aplicação for concluída.'; end if;
  d := ans_privado.dedet_cert_dados(v.id); if d is null then raise exception 'Faltam os dados da aplicação: pragas, produtos e garantia.'; end if;
  h := ans_privado.dedet_cert_assina(d);
  select * into vig from public.ans_certificados where pedido_id = v.id and substituido_em is null;
  if found and vig.assinatura = h then return jsonb_build_object('id', vig.id, 'versao', vig.versao, 'codigo', vig.codigo, 'token', vig.token, 'emitido', vig.emitido, 'novo', false); end if;
  if found then
    if not ans_privado.pode(v.espaco, 'vertudo') then raise exception 'Corrigir certificado já emitido é com o escritório.'; end if;
    if char_length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Diga o que foi corrigido. Ex.: lote do gel estava errado.'; end if;
  end if;
  select coalesce(max(versao), 0) + 1 into n from public.ans_certificados where pedido_id = v.id;
  loop cod := upper(substr(md5(gen_random_uuid()::text), 1, 4) || '-' || substr(md5(gen_random_uuid()::text), 1, 4)); exit when not exists (select 1 from public.ans_certificados where codigo = cod); end loop;
  if vig.id is not null then update public.ans_certificados set substituido_em = now() where id = vig.id; end if;
  insert into public.ans_certificados (espaco, pedido_id, versao, codigo, dados, assinatura, motivo, emitido_por)
    values (v.espaco, v.id, n, cod, d, h, case when vig.id is not null then left(btrim(p_motivo), 300) end, auth.uid()) returning * into novo;
  if vig.id is not null then update public.ans_certificados set substituido_por = novo.id where id = vig.id; end if; -- liga a versão velha à nova (uma vez só)
  return jsonb_build_object('id', novo.id, 'versao', novo.versao, 'codigo', novo.codigo, 'token', novo.token, 'emitido', novo.emitido, 'novo', true);
end $$;

-- versões de um pedido e se os dados mudaram depois da última emissão
create or replace function public.ans_dedet_certs(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; d jsonb;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not nexo_privado.sou_membro(v.espaco) or not ans_privado.vejo_pedido(v.id) then raise exception 'Aplicação não encontrada.'; end if;
  d := ans_privado.dedet_cert_dados(v.id);
  return jsonb_build_object('versoes', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'versao', c.versao, 'codigo', c.codigo, 'token', c.token, 'emitido', c.emitido, 'motivo', c.motivo, 'substituido_em', c.substituido_em,
      'por', (select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), 'Equipe') from public.nexo_membros m where m.espaco = c.espaco and m.usuario = c.emitido_por)) order by c.versao desc)
      from public.ans_certificados c where c.pedido_id = v.id), '[]'),
    'mudou', exists (select 1 from public.ans_certificados c where c.pedido_id = v.id and c.substituido_em is null and d is not null and c.assinatura <> ans_privado.dedet_cert_assina(d)));
end $$;

-- ------------------------------------------------------------ link público (sem login): a versão do link, com aviso se foi substituída
-- aceita o token da versão (link novo) ou o da aplicação (link antigo: mostra a versão vigente). Nunca leva valor.
create or replace function public.ans_certificado_ver(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_certificados; vg public.ans_certificados;
begin
  select * into c from public.ans_certificados where token = p_token;
  if not found then
    select x.* into c from public.ans_certificados x join public.ans_aplicacoes a on a.pedido_id = x.pedido_id where a.token = p_token and x.substituido_em is null;
    if not found then return null; end if;
  end if;
  select * into vg from public.ans_certificados where pedido_id = c.pedido_id and substituido_em is null;
  return c.dados || jsonb_build_object('codigo', c.codigo, 'versao', c.versao, 'emitido', c.emitido, 'token', c.token, 'motivo', c.motivo,
    'situacao', case when c.substituido_em is null then 'vigente' else 'substituido' end, 'substituido_em', c.substituido_em,
    'vigente', case when c.substituido_em is not null and vg.id is not null then jsonb_build_object('codigo', vg.codigo, 'versao', vg.versao, 'token', vg.token, 'emitido', vg.emitido) end);
end $$;

-- ------------------------------------------------------------ histórico do local para o aplicador (sem dinheiro)
create or replace function public.ans_dedet_historico(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not nexo_privado.sou_membro(v.espaco) or not ans_privado.vejo_pedido(v.id) then raise exception 'Aplicação não encontrada.'; end if;
  if v.cliente_id is null then return '[]'; end if;
  return coalesce((select jsonb_agg(x order by x ->> 'feito_em' desc) from (
    select jsonb_build_object('numero', p.numero, 'titulo', p.titulo, 'feito_em', p.concluido_em, 'pragas', a.pragas, 'ambientes', a.ambientes, 'obs', a.obs,
      'produtos', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('nome', y ->> 'nome', 'qtd', y ->> 'qtd', 'lote', y ->> 'lote'))), '[]') from jsonb_array_elements(a.produtos) y),
      'aplicador', (select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), 'Equipe') from public.nexo_membros m where m.espaco = p.espaco and m.usuario = p.responsavel)) x
    from public.ans_pedidos p join public.ans_aplicacoes a on a.pedido_id = p.id
    where p.espaco = v.espaco and p.cliente_id = v.cliente_id and p.id <> v.id and p.etapa = 'concluido' and ans_privado.na_unidade(p.espaco, p.unidade_id) order by p.concluido_em desc limit 8) s), '[]');
end $$;

-- ------------------------------------------------------------ retornos: situação (troca a do 19, com as novas) e tentativas de contato
create or replace function public.ans_dedet_retorno(p_retorno uuid, p_situacao text, p_pedido uuid default null, p_data date default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_retornos;
begin
  select * into r from public.ans_dedet_retornos where id = p_retorno; if not found then raise exception 'Retorno não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'vertudo');
  if p_situacao is null or p_situacao not in ('aberto','avisado','sem_resposta','recusou','agendado','feito','cancelado') then raise exception 'Situação inválida.'; end if;
  if p_pedido is not null and not exists (select 1 from public.ans_pedidos where id = p_pedido and espaco = r.espaco) then raise exception 'Vínculo inválido: registro de outra empresa.'; end if;
  if p_data is not null and p_data not between ans_privado.hoje() - 365 and ans_privado.hoje() + 1100 then raise exception 'Data fora do limite.'; end if;
  update public.ans_dedet_retornos set situacao = p_situacao, data = coalesce(p_data, data), novo_pedido = coalesce(p_pedido, novo_pedido),
    avisado_em = case when p_situacao = 'avisado' then now() else avisado_em end where id = r.id;
end $$;

create or replace function public.ans_dedet_contato(p_retorno uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_retornos; ca text := coalesce(nullif(p ->> 'canal', ''), 'whatsapp'); re text := p ->> 'resultado'; dt date := ans_privado.dd_data(p, 'data'); n public.ans_dedet_contatos;
begin
  select * into r from public.ans_dedet_retornos where id = p_retorno; if not found then raise exception 'Retorno não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'vertudo');
  if ca not in ('whatsapp','telefone','email','visita','outro') then raise exception 'Canal inválido.'; end if;
  if re is null or re not in ('sem_resposta','recusou','pediu_depois','agendado','falou') then raise exception 'Escolha como foi o contato.'; end if;
  if re = 'pediu_depois' and dt is null then raise exception 'Escolha a nova data que o cliente pediu.'; end if;
  if dt is not null and dt not between ans_privado.hoje() - 30 and ans_privado.hoje() + 1100 then raise exception 'Data fora do limite.'; end if;
  if (select count(*) from public.ans_dedet_contatos c where c.retorno_id = r.id) >= 60 then raise exception 'Este retorno já tem 60 contatos anotados.'; end if;
  insert into public.ans_dedet_contatos (espaco, retorno_id, canal, resultado, obs, por) values (r.espaco, r.id, ca, re, ans_privado.dd_txt(p, 'obs', 300), auth.uid()) returning * into n;
  update public.ans_dedet_retornos set situacao = case re when 'sem_resposta' then 'sem_resposta' when 'recusou' then 'recusou' when 'agendado' then 'agendado' else 'avisado' end,
    data = coalesce(dt, data), avisado_em = now() where id = r.id;
  return to_jsonb(n) - 'espaco';
end $$;

-- ------------------------------------------------------------ painel do ramo (troca o do 19): + tentativas, intervalos, catálogo, modelos e alertas. Sem valores.
create or replace function public.ans_dedet_painel(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje();
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return jsonb_build_object(
    'aplicacoes', coalesce((select jsonb_agg(jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'titulo', p.titulo, 'etapa', p.etapa, 'cliente_id', p.cliente_id, 'cliente', c.nome, 'responsavel', p.responsavel,
        'agendado', p.agendado, 'concluido_em', p.concluido_em, 'endereco', coalesce(p.endereco, c.endereco), 'pragas', a.pragas, 'produtos', jsonb_array_length(a.produtos), 'garantia_dias', a.garantia_dias,
        'garantia_ate', case when p.etapa = 'concluido' then (p.concluido_em at time zone 'America/Sao_Paulo')::date + a.garantia_dias end, 'retorno_dias', a.retorno_dias, 'token', a.token,
        'cert', (select jsonb_build_object('versao', z.versao, 'codigo', z.codigo, 'token', z.token) from public.ans_certificados z where z.pedido_id = p.id and z.substituido_em is null))
        order by coalesce(p.concluido_em, p.agendado, p.criado) desc)
      from (select * from public.ans_aplicacoes x where x.espaco = p_espaco) a join public.ans_pedidos p on p.id = a.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
      where p.etapa <> 'cancelado' and ans_privado.vejo_pedido(p.id)), '[]'),
    'retornos', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'pedido_id', r.pedido_id, 'numero', p.numero, 'titulo', p.titulo, 'cliente_id', r.cliente_id, 'cliente', c.nome, 'telefone', c.telefone,
        'data', r.data, 'situacao', r.situacao, 'avisado_em', r.avisado_em, 'novo_pedido', r.novo_pedido, 'pragas', a.pragas, 'concluido_em', p.concluido_em, 'retorno_dias', a.retorno_dias,
        'intervalo', (select dc.retorno_dias from public.ans_dedet_clientes dc where dc.cliente_id = r.cliente_id),
        'tentativas', (select count(*) from public.ans_dedet_contatos k where k.retorno_id = r.id),
        'contatos', (select coalesce(jsonb_agg(jsonb_build_object('quando', k.quando, 'canal', k.canal, 'resultado', k.resultado, 'obs', k.obs) order by k.quando desc), '[]') from (select * from public.ans_dedet_contatos k0 where k0.retorno_id = r.id order by k0.quando desc limit 5) k)) order by r.data)
      from public.ans_dedet_retornos r join public.ans_pedidos p on p.id = r.pedido_id left join public.ans_aplicacoes a on a.pedido_id = r.pedido_id left join public.ans_clientes c on c.id = r.cliente_id
      where r.espaco = p_espaco and ans_privado.vejo_pedido(r.pedido_id)), '[]'),
    'produtos', coalesce((select jsonb_agg(to_jsonb(d) - 'espaco' order by d.nome) from public.ans_dedet_produtos d where d.espaco = p_espaco), '[]'),
    'modelos', coalesce((select jsonb_agg(to_jsonb(m) - 'espaco' order by m.nome) from public.ans_dedet_modelos m where m.espaco = p_espaco), '[]'),
    'clientes', coalesce((select jsonb_agg(to_jsonb(dc) - 'espaco') from public.ans_dedet_clientes dc where dc.espaco = p_espaco), '[]'),
    'alertas', coalesce((select jsonb_agg(s.x order by s.x ->> 'validade') from (
        select jsonb_build_object('tipo', 'licenca', 'nome', 'Licença sanitária' || coalesce(' ' || cf.licenca_sanitaria, ''), 'validade', cf.licenca_validade) x from public.ans_config cf where cf.espaco = p_espaco and cf.licenca_validade <= h + 30
        union all select jsonb_build_object('tipo', 'rt', 'nome', 'Documento do responsável técnico' || coalesce(' (' || cf.rt_documento || ')', ''), 'validade', cf.rt_validade) from public.ans_config cf where cf.espaco = p_espaco and cf.rt_validade <= h + 30
        union all select jsonb_build_object('tipo', 'produto', 'id', d.id, 'nome', d.nome || coalesce(', lote ' || d.lote, ''), 'validade', d.validade) from public.ans_dedet_produtos d where d.espaco = p_espaco and d.ativo and d.validade <= h + 30) s), '[]'));
end $$;

-- ------------------------------------------------------------ permissões das funções desta parte
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_dedet_produto','ans_dedet_modelo','ans_dedet_cliente','ans_dedet_salvar','ans_dedet_emitir','ans_dedet_certs','ans_certificado_ver','ans_dedet_historico','ans_dedet_retorno','ans_dedet_contato','ans_dedet_painel'))
      or (ns.nspname = 'ans_privado' and p.proname in ('cert_trava','dd_txt','dd_num','dd_data','dd_uuid','dedet_estoque','dedet_estoque_tg','dedet_cert_dados','dedet_cert_assina')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
    if f.n = 'ans_certificado_ver' then execute format('grant execute on function %s to anon', f.s); end if;
  end loop;
end $$;
