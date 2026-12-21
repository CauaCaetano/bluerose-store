-- Anshar · nota fiscal pelo emissor da PRÓPRIA empresa (21/12/2026). Rodar depois do 11. Manter igual em banco/ e app/banco/.
-- A empresa cria a conta dela no emissor (Focus NFe nesta etapa), sobe o certificado A1 lá e cola o token aqui. O Anshar junta os dados da venda,
-- a função anshar-fiscal (Supabase Edge Function, pasta supabase/functions/anshar-fiscal) monta a nota, manda ao emissor com o token da empresa e grava a resposta.
-- A Blue Rose não paga emissor nem guarda certificado. Só Simples Nacional nesta etapa. A regra fiscal de cada produto (NCM, CFOP, CSOSN) vem do contador:
-- o Anshar não calcula imposto, ele manda ao emissor o que está cadastrado e o emissor confere com a SEFAZ.
-- O TOKEN do emissor nunca volta para o navegador: fica em ans_privado.fiscal_segredo (sem permissão para anon e authenticated) e só o service_role
-- (a função anshar-fiscal) lê, por ans_fiscal_segredo. Quem cola o token grava por ans_fiscal_token e depois só vê "terminando em 1234".
-- (No Supabase dá para trocar a tabela pelo Vault; a regra de acesso é a mesma: só a função lê.)

-- ============================================================ conferência de CNPJ e CPF (dígitos verificadores)
create function ans_privado.cnpj_ok(c text) returns boolean language plpgsql immutable set search_path = '' as $$
declare d int[]; s int; r int; i int; p1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2]; p2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
begin
  if c is null or c !~ '^[0-9]{14}$' or c ~ '^(.)\1{13}$' then return false; end if;
  select array_agg(substr(c, n, 1)::int order by n) into d from generate_series(1, 14) n;
  s := 0; for i in 1..12 loop s := s + d[i] * p1[i]; end loop; r := s % 11; if (case when r < 2 then 0 else 11 - r end) <> d[13] then return false; end if;
  s := 0; for i in 1..13 loop s := s + d[i] * p2[i]; end loop; r := s % 11; return (case when r < 2 then 0 else 11 - r end) = d[14];
end $$;
create function ans_privado.cpf_ok(c text) returns boolean language plpgsql immutable set search_path = '' as $$
declare d int[]; s int; r int; i int;
begin
  if c is null or c !~ '^[0-9]{11}$' or c ~ '^(.)\1{10}$' then return false; end if;
  select array_agg(substr(c, n, 1)::int order by n) into d from generate_series(1, 11) n;
  s := 0; for i in 1..9 loop s := s + d[i] * (11 - i); end loop; r := (s * 10) % 11; if r = 10 then r := 0; end if; if r <> d[10] then return false; end if;
  s := 0; for i in 1..10 loop s := s + d[i] * (12 - i); end loop; r := (s * 10) % 11; if r = 10 then r := 0; end if; return r = d[11];
end $$;
create function ans_privado.so_numeros(t text) returns text language sql immutable set search_path = '' as $$ select nullif(regexp_replace(coalesce(t, ''), '[^0-9]', '', 'g'), '') $$;

-- ============================================================ 1. dados fiscais da empresa
create table public.ans_fiscal (espaco uuid primary key references public.nexo_espacos(id) on delete cascade,
  provedor text not null default 'focus' check (provedor in ('focus')),
  ambiente text not null default 'homologacao' check (ambiente in ('homologacao','producao')),
  regime text not null default 'simples' check (regime = 'simples'),
  cnpj text check (cnpj ~ '^[0-9]{14}$'), ie text check (ie ~ '^([0-9]{2,14}|ISENTO)$'), im text check (char_length(im) <= 20),
  razao text check (char_length(razao) <= 120), uf text check (uf ~ '^[A-Z]{2}$'),
  nfce boolean not null default true, nfe boolean not null default true,
  serie_nfce int not null default 1 check (serie_nfce between 1 and 999), serie_nfe int not null default 1 check (serie_nfe between 1 and 999),
  natureza text not null default 'Venda de mercadoria' check (char_length(natureza) between 3 and 60),
  pis_cofins text not null default '49' check (pis_cofins ~ '^[0-9]{2}$'),
  csc_id text check (csc_id ~ '^[0-9]{1,6}$'),
  por uuid default auth.uid(), atualizado timestamptz not null default now());
alter table public.ans_fiscal enable row level security; revoke all on public.ans_fiscal from public, anon, authenticated;
grant select on public.ans_fiscal to authenticated;
create policy le on public.ans_fiscal for select to authenticated using (nexo_privado.sou_membro(espaco));

-- o segredo: fora do schema público, sem nenhuma permissão para quem usa o app
create table ans_privado.fiscal_segredo (espaco uuid primary key references public.nexo_espacos(id) on delete cascade,
  token_homologacao text check (char_length(token_homologacao) <= 200), token_producao text check (char_length(token_producao) <= 200), csc text check (char_length(csc) <= 60),
  atualizado timestamptz not null default now(), por uuid);
alter table ans_privado.fiscal_segredo enable row level security; revoke all on ans_privado.fiscal_segredo from public, anon, authenticated;

-- ============================================================ 2. dados fiscais de cada produto (a regra vem do contador)
-- CSOSN aceitos nesta etapa: os que não pedem cálculo de crédito nem de ST pelo Anshar (102, 103, 300, 400, 500). CFOP de venda dentro do estado (5xxx).
create table public.ans_itens_fiscal (item_id uuid primary key references public.ans_itens(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  ncm text not null check (ncm ~ '^[0-9]{8}$'), cfop text not null check (cfop ~ '^5[0-9]{3}$'), csosn text not null check (csosn in ('102','103','300','400','500')),
  origem int not null default 0 check (origem between 0 and 8), unidade text not null default 'UN' check (unidade ~ '^[A-Za-z0-9]{1,6}$'),
  cest text check (cest ~ '^[0-9]{7}$'), gtin text check (gtin ~ '^([0-9]{8}|[0-9]{12,14})$'),
  por uuid default auth.uid(), atualizado timestamptz not null default now());
create index ans_itens_fiscal_e on public.ans_itens_fiscal (espaco);
alter table public.ans_itens_fiscal enable row level security; revoke all on public.ans_itens_fiscal from public, anon, authenticated;
grant select on public.ans_itens_fiscal to authenticated;
create policy le on public.ans_itens_fiscal for select to authenticated using (nexo_privado.sou_membro(espaco));

-- endereço do cliente para a NF-e (o cadastro de cliente guarda o endereço num campo só); fica salvo para a próxima nota
create table public.ans_clientes_fiscal (cliente_id uuid primary key references public.ans_clientes(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  ie text check (ie ~ '^([0-9]{2,14}|ISENTO)$'), logradouro text check (char_length(logradouro) <= 60), numero text check (char_length(numero) <= 10), complemento text check (char_length(complemento) <= 60),
  bairro text check (char_length(bairro) <= 60), municipio text check (char_length(municipio) <= 60), uf text check (uf ~ '^[A-Z]{2}$'), cep text check (cep ~ '^[0-9]{8}$'), email text check (char_length(email) <= 160),
  atualizado timestamptz not null default now());
alter table public.ans_clientes_fiscal enable row level security; revoke all on public.ans_clientes_fiscal from public, anon, authenticated;
grant select on public.ans_clientes_fiscal to authenticated;
create policy le on public.ans_clientes_fiscal for select to authenticated using (nexo_privado.sou_membro(espaco) and ans_privado.pode(espaco, 'vertudo'));

-- ============================================================ 3. as notas
create table public.ans_fiscal_notas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id), tipo text not null check (tipo in ('nfce','nfe','nfse')),
  ambiente text not null check (ambiente in ('homologacao','producao')), provedor text not null, ref text not null unique check (ref ~ '^[A-Za-z0-9]{8,50}$'),
  situacao text not null default 'pendente' check (situacao in ('pendente','autorizada','rejeitada','cancelada')),
  numero int, serie int, chave text check (chave ~ '^[0-9]{44}$'), protocolo text check (char_length(protocolo) <= 30), motivo text check (char_length(motivo) <= 2000),
  valor numeric(12,2) not null default 0, destinatario jsonb not null default '{}' check (jsonb_typeof(destinatario) = 'object' and char_length(destinatario::text) <= 2000),
  enviado jsonb check (char_length(enviado::text) <= 200000),
  xml_url text check (xml_url ~ '^https://[^\s"''<>]+$'), danfe_url text check (danfe_url ~ '^https://[^\s"''<>]+$'), xml_cancelamento_url text check (xml_cancelamento_url ~ '^https://[^\s"''<>]+$'),
  cancel_motivo text check (char_length(cancel_motivo) <= 255),
  criado_por uuid default auth.uid(), criado timestamptz not null default now(), autorizada_em timestamptz, cancelada_em timestamptz, atualizado timestamptz not null default now());
create unique index ans_fiscal_notas_viva on public.ans_fiscal_notas (pedido_id) where situacao in ('pendente','autorizada'); -- uma nota valendo por venda
create index ans_fiscal_notas_mes on public.ans_fiscal_notas (espaco, criado desc);
create index ans_fiscal_notas_pedido on public.ans_fiscal_notas (pedido_id);
create index ans_fiscal_notas_sit on public.ans_fiscal_notas (espaco, situacao, criado desc);
create trigger mesmo_espaco before insert or update on public.ans_fiscal_notas for each row execute function ans_privado.mesmo_espaco();
create trigger mesmo_espaco before insert or update on public.ans_itens_fiscal for each row execute function ans_privado.mesmo_espaco();
create trigger mesmo_espaco before insert or update on public.ans_clientes_fiscal for each row execute function ans_privado.mesmo_espaco();
alter table public.ans_fiscal_notas enable row level security; revoke all on public.ans_fiscal_notas from public, anon, authenticated;
grant select on public.ans_fiscal_notas to authenticated;

-- quem emite: quem vende ou recebe. Quem vê: quem vende, recebe, cuida do financeiro ou administra
create function ans_privado.emite_nota(e uuid) returns boolean language sql stable security definer set search_path = '' as $$ select ans_privado.pode(e, 'vender') or ans_privado.pode(e, 'receber') or ans_privado.pode(e, 'admin') $$;
create function ans_privado.ve_nota(e uuid) returns boolean language sql stable security definer set search_path = '' as $$ select nexo_privado.sou_membro(e) and (ans_privado.emite_nota(e) or ans_privado.pode(e, 'financeiro')) $$;
create policy le on public.ans_fiscal_notas for select to authenticated using (ans_privado.ve_nota(espaco) and ans_privado.vejo_pedido(pedido_id));

create function ans_privado.mes_sp(t timestamptz) returns text language sql immutable set search_path = '' as $$ select to_char(t at time zone 'America/Sao_Paulo', 'YYYY-MM') $$;
create function ans_privado.nota_json(n public.ans_fiscal_notas) returns jsonb language sql stable security definer set search_path = '' as $$
  select (to_jsonb(n) - 'enviado') || jsonb_build_object('pedido_numero', p.numero, 'pedido_tipo', p.tipo, 'cliente', c.nome, 'cliente_id', p.cliente_id)
  from public.ans_pedidos p left join public.ans_clientes c on c.id = p.cliente_id where p.id = n.pedido_id $$;

-- ============================================================ configuração (Administração)
create function public.ans_fiscal_estado(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.ans_fiscal; s ans_privado.fiscal_segredo; adm boolean := ans_privado.pode(p_espaco, 'admin'); tk text;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  select * into f from public.ans_fiscal where espaco = p_espaco; select * into s from ans_privado.fiscal_segredo where espaco = p_espaco;
  tk := case coalesce(f.ambiente, 'homologacao') when 'producao' then s.token_producao else s.token_homologacao end;
  return jsonb_build_object(
    'configurado', f.espaco is not null, 'provedor', coalesce(f.provedor, 'focus'), 'ambiente', coalesce(f.ambiente, 'homologacao'), 'regime', 'simples',
    'cnpj', f.cnpj, 'ie', f.ie, 'im', f.im, 'razao', f.razao, 'uf', f.uf, 'nfce', coalesce(f.nfce, true), 'nfe', coalesce(f.nfe, true),
    'serie_nfce', coalesce(f.serie_nfce, 1), 'serie_nfe', coalesce(f.serie_nfe, 1), 'natureza', coalesce(f.natureza, 'Venda de mercadoria'), 'pis_cofins', coalesce(f.pis_cofins, '49'), 'csc_id', f.csc_id,
    'token_homologacao', s.token_homologacao is not null, 'token_producao', s.token_producao is not null, 'csc', s.csc is not null,
    'token_fim', case when adm and tk is not null then right(tk, 4) end,
    'ligado', f.cnpj is not null and f.uf is not null and tk is not null,
    'testou', exists (select 1 from public.ans_fiscal_notas n where n.espaco = p_espaco and n.ambiente = 'homologacao' and n.situacao in ('autorizada','cancelada')),
    'sem_fiscal', (select count(*) from public.ans_itens i where i.espaco = p_espaco and i.tipo = 'produto' and i.ativo and not exists (select 1 from public.ans_itens_fiscal x where x.item_id = i.id))::int,
    'pode', jsonb_build_object('config', adm, 'emitir', ans_privado.emite_nota(p_espaco), 'cancelar', ans_privado.pode(p_espaco, 'gestao') and ans_privado.acao(p_espaco, 'cancelar'),
      'produtos', ans_privado.pode(p_espaco, 'estoque') or adm, 'ver', ans_privado.ve_nota(p_espaco), 'arquivo', ans_privado.pode(p_espaco, 'financeiro') or adm));
end $$;

create function public.ans_fiscal_salvar(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text := ans_privado.so_numeros(p ->> 'cnpj'); ie text := upper(nullif(btrim(coalesce(p ->> 'ie', '')), '')); amb text := coalesce(p ->> 'ambiente', 'homologacao'); uf text := upper(nullif(btrim(coalesce(p ->> 'uf', '')), ''));
begin
  perform ans_privado.exige(p_espaco, 'admin');
  if coalesce(p ->> 'regime', 'simples') <> 'simples' then raise exception 'Nesta etapa o Anshar emite nota só para empresa do Simples Nacional.'; end if;
  if c is not null and not ans_privado.cnpj_ok(c) then raise exception 'Confira o CNPJ: os números não batem.'; end if;
  if ie is not null and ie <> 'ISENTO' then ie := ans_privado.so_numeros(ie); end if;
  if ie is not null and ie !~ '^([0-9]{2,14}|ISENTO)$' then raise exception 'Confira a inscrição estadual: só números, ou ISENTO.'; end if;
  if uf is not null and uf not in ('AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO') then raise exception 'Escolha o estado da empresa.'; end if;
  if amb not in ('homologacao','producao') then raise exception 'Ambiente inválido.'; end if;
  if amb = 'producao' then
    if c is null or ie is null or uf is null then raise exception 'Para emitir de verdade, preencha CNPJ, inscrição estadual e estado.'; end if;
    if not exists (select 1 from ans_privado.fiscal_segredo where espaco = p_espaco and token_producao is not null) then raise exception 'Cole o token de produção do seu emissor antes de passar para produção.'; end if;
    if not exists (select 1 from public.ans_fiscal_notas where espaco = p_espaco and ambiente = 'homologacao' and situacao in ('autorizada','cancelada')) then raise exception 'Antes de emitir de verdade, emita pelo menos uma nota de teste (homologação) e confira com o seu contador.'; end if;
  end if;
  insert into public.ans_fiscal as f (espaco, ambiente, cnpj, ie, im, razao, uf, nfce, nfe, serie_nfce, serie_nfe, natureza, pis_cofins, csc_id, por, atualizado)
  values (p_espaco, amb, c, ie, nullif(btrim(coalesce(p ->> 'im', '')), ''), nullif(btrim(coalesce(p ->> 'razao', '')), ''), uf, coalesce((p ->> 'nfce')::boolean, true), coalesce((p ->> 'nfe')::boolean, true),
    coalesce((p ->> 'serie_nfce')::int, 1), coalesce((p ->> 'serie_nfe')::int, 1), coalesce(nullif(btrim(coalesce(p ->> 'natureza', '')), ''), 'Venda de mercadoria'),
    coalesce(nullif(btrim(coalesce(p ->> 'pis_cofins', '')), ''), '49'), ans_privado.so_numeros(p ->> 'csc_id'), auth.uid(), now())
  on conflict (espaco) do update set ambiente = excluded.ambiente, cnpj = excluded.cnpj, ie = excluded.ie, im = excluded.im, razao = excluded.razao, uf = excluded.uf, nfce = excluded.nfce, nfe = excluded.nfe,
    serie_nfce = excluded.serie_nfce, serie_nfe = excluded.serie_nfe, natureza = excluded.natureza, pis_cofins = excluded.pis_cofins, csc_id = excluded.csc_id, por = excluded.por, atualizado = now();
  return public.ans_fiscal_estado(p_espaco);
end $$;

-- guarda o token (e o CSC da NFC-e). null = não mexe; '' = tira. Nunca devolve o valor.
create function public.ans_fiscal_token(p_espaco uuid, p_ambiente text, p_token text default null, p_csc text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text := btrim(p_token); k text := btrim(p_csc);
begin
  perform ans_privado.exige(p_espaco, 'admin');
  if p_ambiente is null or p_ambiente not in ('homologacao','producao') then raise exception 'Ambiente inválido.'; end if;
  if t is not null and t <> '' and t !~ '^[A-Za-z0-9._-]{8,200}$' then raise exception 'Confira o token: copie de novo do painel do emissor, sem espaços.'; end if;
  if k is not null and k <> '' and k !~ '^[A-Za-z0-9-]{8,60}$' then raise exception 'Confira o CSC: copie de novo do site da SEFAZ do seu estado.'; end if;
  if t = '' and p_ambiente = 'producao' and exists (select 1 from public.ans_fiscal where espaco = p_espaco and ambiente = 'producao') then raise exception 'Volte para homologação antes de tirar o token de produção.'; end if;
  insert into ans_privado.fiscal_segredo (espaco, por) values (p_espaco, auth.uid()) on conflict (espaco) do nothing;
  if t is not null then
    if p_ambiente = 'producao' then update ans_privado.fiscal_segredo set token_producao = nullif(t, ''), atualizado = now(), por = auth.uid() where espaco = p_espaco;
    else update ans_privado.fiscal_segredo set token_homologacao = nullif(t, ''), atualizado = now(), por = auth.uid() where espaco = p_espaco; end if;
  end if;
  if k is not null then update ans_privado.fiscal_segredo set csc = nullif(k, ''), atualizado = now(), por = auth.uid() where espaco = p_espaco; end if;
  return public.ans_fiscal_estado(p_espaco);
end $$;

-- só a função anshar-fiscal (service_role) chama: devolve o token do ambiente
create function public.ans_fiscal_segredo(p_espaco uuid, p_ambiente text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('token', case p_ambiente when 'producao' then s.token_producao when 'homologacao' then s.token_homologacao end, 'csc', s.csc)
  from ans_privado.fiscal_segredo s where s.espaco = p_espaco $$;

-- ============================================================ dados fiscais dos produtos (lista no banco, edição em massa)
create function public.ans_fiscal_produtos(p_espaco uuid, f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := nullif(btrim(coalesce(f ->> 'texto', '')), ''); so_falta boolean := coalesce(f ->> 'qual', 'faltando') = 'faltando'; lim int := least(greatest(coalesce((f ->> 'limite')::int, 100), 1), 300); pul int := greatest(coalesce((f ->> 'pular')::int, 0), 0); r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not (ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'admin')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  with base as (select i.id, i.nome, i.codigo, i.unidade, i.categoria, x.ncm, x.cfop, x.csosn, x.origem, x.unidade unid_fiscal, x.cest, x.gtin, x.item_id is not null tem
    from public.ans_itens i left join public.ans_itens_fiscal x on x.item_id = i.id
    where i.espaco = p_espaco and i.tipo = 'produto' and i.ativo and (not so_falta or x.item_id is null)
      and (q is null or i.nome ilike '%' || q || '%' or i.codigo ilike '%' || q || '%' or x.ncm like q || '%' or i.categoria ilike '%' || q || '%'))
  select jsonb_build_object('total', (select count(*) from base)::int,
    'faltando', (select count(*) from public.ans_itens i where i.espaco = p_espaco and i.tipo = 'produto' and i.ativo and not exists (select 1 from public.ans_itens_fiscal x where x.item_id = i.id))::int,
    'linhas', coalesce((select jsonb_agg(to_jsonb(b) order by b.nome) from (select * from base order by nome, id limit lim offset pul) b), '[]')) into r;
  return r;
end $$;

create function public.ans_fiscal_produtos_salvar(p_espaco uuid, p_linhas jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare x jsonb; nm text; n int := 0; ncm text; cfop text; cs text; org int; un text; ce text; gt text;
begin
  perform ans_privado.exige(p_espaco);
  if not (ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'admin')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) not between 1 and 500 then raise exception 'Escolha de 1 a 500 produtos.'; end if;
  for x in select * from jsonb_array_elements(p_linhas) loop
    select i.nome into nm from public.ans_itens i where i.id = (x ->> 'item_id')::uuid and i.espaco = p_espaco and i.tipo = 'produto';
    if nm is null then raise exception 'Produto não encontrado.'; end if;
    ncm := ans_privado.so_numeros(x ->> 'ncm'); cfop := ans_privado.so_numeros(x ->> 'cfop'); cs := ans_privado.so_numeros(x ->> 'csosn'); org := coalesce(nullif(x ->> 'origem', '')::int, 0);
    un := upper(coalesce(nullif(btrim(coalesce(x ->> 'unidade', '')), ''), 'UN')); ce := ans_privado.so_numeros(x ->> 'cest'); gt := ans_privado.so_numeros(x ->> 'gtin');
    if ncm is null or ncm !~ '^[0-9]{8}$' then raise exception 'Confira o NCM de "%": são 8 números (o contador informa).', nm; end if;
    if cfop is null or cfop !~ '^5[0-9]{3}$' then raise exception 'Confira o CFOP de "%": 4 números começando com 5 (venda dentro do estado).', nm; end if;
    if cs is null or cs not in ('102','103','300','400','500') then raise exception 'O CSOSN de "%" precisa ser 102, 103, 300, 400 ou 500. Os outros (com crédito ou cálculo de ST) ainda não saem pelo Anshar.', nm; end if;
    if org not between 0 and 8 then raise exception 'Confira a origem de "%".', nm; end if;
    if un !~ '^[A-Z0-9]{1,6}$' then raise exception 'Confira a unidade de "%": até 6 letras, como UN, KG, CX.', nm; end if;
    if ce is not null and ce !~ '^[0-9]{7}$' then raise exception 'Confira o CEST de "%": são 7 números.', nm; end if;
    if gt is not null and gt !~ '^([0-9]{8}|[0-9]{12,14})$' then raise exception 'Confira o código de barras de "%": 8, 12, 13 ou 14 números.', nm; end if;
    insert into public.ans_itens_fiscal as t (item_id, espaco, ncm, cfop, csosn, origem, unidade, cest, gtin, por, atualizado) values ((x ->> 'item_id')::uuid, p_espaco, ncm, cfop, cs, org, un, ce, gt, auth.uid(), now())
    on conflict (item_id) do update set ncm = excluded.ncm, cfop = excluded.cfop, csosn = excluded.csosn, origem = excluded.origem, unidade = excluded.unidade, cest = excluded.cest, gtin = excluded.gtin, por = excluded.por, atualizado = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- ============================================================ emitir: o banco confere quem pede e junta os dados; a função anshar-fiscal monta e manda
-- p_dest: { documento, nome, ie, logradouro, numero, complemento, bairro, municipio, uf, cep, email }  (NFC-e: só o CPF/CNPJ se o cliente pedir)
create function public.ans_nota_preparar(p_pedido uuid, p_tipo text, p_dest jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; f public.ans_fiscal; c public.ans_clientes; cf public.ans_clientes_fiscal; tk text; n public.ans_fiscal_notas; nid uuid := gen_random_uuid(); faltam text; fora text; its jsonb; pags jsonb; d jsonb := coalesce(p_dest, '{}'); doc text; dest jsonb; ie text; ind int;
begin
  select * into v from public.ans_pedidos where id = p_pedido for update;
  if not found or not nexo_privado.sou_membro(v.espaco) or not ans_privado.vejo_pedido(v.id) then raise exception 'Venda não encontrada.'; end if;
  perform ans_privado.exige(v.espaco);
  if not ans_privado.emite_nota(v.espaco) then raise exception 'O seu cargo não permite emitir nota. Peça para quem vende ou para o administrador.'; end if;
  if p_tipo = 'nfse' then raise exception 'A nota de serviço (NFS-e) ainda não sai pelo Anshar. Emita no portal da prefeitura ou no seu emissor.'; end if;
  if p_tipo is null or p_tipo not in ('nfce','nfe') then raise exception 'Escolha NFC-e (cupom) ou NF-e.'; end if;
  select * into f from public.ans_fiscal where espaco = v.espaco;
  if f.espaco is null or f.cnpj is null or f.uf is null then raise exception 'Ligue o emissor da empresa primeiro: Administração, Nota fiscal.'; end if;
  select case f.ambiente when 'producao' then s.token_producao else s.token_homologacao end into tk from ans_privado.fiscal_segredo s where s.espaco = v.espaco;
  if tk is null then raise exception 'Falta o token do emissor (%). Quem cola é o administrador, em Administração, Nota fiscal.', case f.ambiente when 'producao' then 'produção' else 'homologação' end; end if;
  if (p_tipo = 'nfce' and not f.nfce) or (p_tipo = 'nfe' and not f.nfe) then raise exception 'A empresa desligou este tipo de nota na configuração fiscal.'; end if;
  if v.etapa in ('orcamento','cancelado') then raise exception 'Só dá para emitir nota de venda fechada (não de orçamento nem de venda cancelada).'; end if;
  if v.trava is not null then raise exception 'Esta venda espera liberação de desconto. Libere antes de emitir a nota.'; end if;
  select * into n from public.ans_fiscal_notas where pedido_id = v.id and situacao in ('pendente','autorizada') limit 1;
  if found then raise exception '%', case n.situacao when 'autorizada' then format('Esta venda já tem nota autorizada (número %s).', n.numero) else 'Esta venda já tem uma nota esperando a resposta do emissor. Toque em "Atualizar situação".' end; end if;
  select string_agg(x.descricao, ', ' order by x.ordem) into fora from public.ans_pedido_itens x where x.pedido_id = v.id and x.item_id is null;
  if fora is not null then raise exception 'Item fora do cadastro não tem dados fiscais: %. Cadastre o produto e refaça a venda para emitir a nota.', fora; end if;
  select string_agg(i.nome, ', ' order by x.ordem) into faltam from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id
    where x.pedido_id = v.id and i.tipo = 'produto' and not exists (select 1 from public.ans_itens_fiscal t where t.item_id = i.id);
  if faltam is not null then raise exception 'Faltam os dados fiscais de: %. Preencha em "Dados fiscais dos produtos" (a regra vem do seu contador).', faltam; end if;
  if not exists (select 1 from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id where x.pedido_id = v.id and i.tipo = 'produto') then
    raise exception 'Esta venda só tem serviço. A nota de serviço (NFS-e) ainda não sai pelo Anshar.'; end if;
  select jsonb_agg(jsonb_build_object('ordem', x.ordem, 'item_id', x.item_id, 'codigo', i.codigo, 'descricao', x.descricao, 'qtd', x.qtd, 'preco', x.preco, 'servico', i.tipo = 'servico',
    'ncm', t.ncm, 'cfop', t.cfop, 'csosn', t.csosn, 'origem', t.origem, 'unidade', t.unidade, 'cest', t.cest, 'gtin', t.gtin) order by x.ordem, x.id) into its
    from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id left join public.ans_itens_fiscal t on t.item_id = i.id where x.pedido_id = v.id;
  select coalesce(jsonb_agg(jsonb_build_object('forma', l.forma, 'valor', l.valor, 'pago', l.pago_em is not null) order by l.criado), '[]') into pags
    from public.ans_lancamentos l where l.pedido_id = v.id and l.tipo = 'entrada' and l.estorno_de is null and not exists (select 1 from public.ans_lancamentos e where e.estorno_de = l.id);
  -- destinatário
  doc := ans_privado.so_numeros(d ->> 'documento');
  if v.cliente_id is not null then select * into c from public.ans_clientes where id = v.cliente_id; select * into cf from public.ans_clientes_fiscal where cliente_id = v.cliente_id; end if;
  if p_tipo = 'nfe' then
    doc := coalesce(doc, ans_privado.so_numeros(c.documento));
    if doc is null then raise exception 'A NF-e precisa do CPF ou CNPJ do cliente.'; end if;
    if not (ans_privado.cpf_ok(doc) or ans_privado.cnpj_ok(doc)) then raise exception 'Confira o CPF ou CNPJ do cliente: os números não batem.'; end if;
    dest := jsonb_build_object('documento', doc, 'nome', coalesce(nullif(btrim(coalesce(d ->> 'nome', '')), ''), c.nome),
      'logradouro', coalesce(nullif(btrim(coalesce(d ->> 'logradouro', '')), ''), cf.logradouro), 'numero', coalesce(nullif(btrim(coalesce(d ->> 'numero', '')), ''), cf.numero, 'S/N'),
      'complemento', coalesce(nullif(btrim(coalesce(d ->> 'complemento', '')), ''), cf.complemento), 'bairro', coalesce(nullif(btrim(coalesce(d ->> 'bairro', '')), ''), cf.bairro),
      'municipio', coalesce(nullif(btrim(coalesce(d ->> 'municipio', '')), ''), cf.municipio), 'uf', upper(coalesce(nullif(btrim(coalesce(d ->> 'uf', '')), ''), cf.uf)),
      'cep', coalesce(ans_privado.so_numeros(d ->> 'cep'), cf.cep), 'email', coalesce(nullif(btrim(coalesce(d ->> 'email', '')), ''), cf.email, c.email));
    if dest ->> 'nome' is null or dest ->> 'logradouro' is null or dest ->> 'bairro' is null or dest ->> 'municipio' is null or dest ->> 'uf' is null or dest ->> 'cep' is null then
      raise exception 'A NF-e precisa do nome e do endereço completo do cliente: rua, número, bairro, cidade, estado e CEP.'; end if;
    if (dest ->> 'cep') !~ '^[0-9]{8}$' then raise exception 'Confira o CEP do cliente: são 8 números.'; end if;
    if dest ->> 'uf' <> f.uf then raise exception 'Nota para outro estado ainda não sai pelo Anshar (tem regra de imposto diferente). Emita esta no site do seu emissor.'; end if;
    ie := upper(nullif(btrim(coalesce(d ->> 'ie', '')), '')); if ie is not null and ie <> 'ISENTO' then ie := ans_privado.so_numeros(ie); end if; ie := coalesce(ie, cf.ie);
    if ie is not null and ie !~ '^([0-9]{2,14}|ISENTO)$' then raise exception 'Confira a inscrição estadual do cliente.'; end if;
    ind := case when length(doc) = 14 and ie is not null and ie <> 'ISENTO' then 1 when length(doc) = 14 and ie = 'ISENTO' then 2 else 9 end;
    dest := dest || jsonb_build_object('ie', case when ind = 1 then ie end, 'indicador_ie', ind);
    if v.cliente_id is not null then
      insert into public.ans_clientes_fiscal as t (cliente_id, espaco, ie, logradouro, numero, complemento, bairro, municipio, uf, cep, email)
      values (v.cliente_id, v.espaco, ie, left(dest ->> 'logradouro', 60), left(dest ->> 'numero', 10), left(dest ->> 'complemento', 60), left(dest ->> 'bairro', 60), left(dest ->> 'municipio', 60), dest ->> 'uf', dest ->> 'cep', left(dest ->> 'email', 160))
      on conflict (cliente_id) do update set ie = excluded.ie, logradouro = excluded.logradouro, numero = excluded.numero, complemento = excluded.complemento, bairro = excluded.bairro, municipio = excluded.municipio, uf = excluded.uf, cep = excluded.cep, email = excluded.email, atualizado = now();
    end if;
  else
    if doc is not null and not (ans_privado.cpf_ok(doc) or ans_privado.cnpj_ok(doc)) then raise exception 'Confira o CPF ou CNPJ do cliente: os números não batem.'; end if;
    dest := jsonb_strip_nulls(jsonb_build_object('documento', doc, 'nome', case when doc is not null then coalesce(nullif(btrim(coalesce(d ->> 'nome', '')), ''), c.nome) end));
  end if;
  insert into public.ans_fiscal_notas (id, espaco, pedido_id, tipo, ambiente, provedor, ref, destinatario, valor)
  values (nid, v.espaco, v.id, p_tipo, f.ambiente, f.provedor, replace(nid::text, '-', ''), jsonb_strip_nulls(dest), v.total) returning * into n;
  return jsonb_build_object('nota', jsonb_build_object('id', n.id, 'ref', n.ref, 'tipo', n.tipo, 'ambiente', n.ambiente, 'provedor', n.provedor, 'espaco', n.espaco),
    'emitente', jsonb_build_object('cnpj', f.cnpj, 'uf', f.uf, 'ie', f.ie, 'natureza', f.natureza, 'serie', case p_tipo when 'nfce' then f.serie_nfce else f.serie_nfe end, 'pis_cofins', f.pis_cofins, 'regime', f.regime),
    'pedido', jsonb_build_object('id', v.id, 'numero', v.numero, 'tipo', v.tipo, 'subtotal', v.subtotal, 'desconto', v.desconto, 'total', v.total, 'descricao', v.descricao),
    'itens', its, 'pagamentos', pags, 'destinatario', jsonb_strip_nulls(dest));
end $$;

-- quem pede para consultar ou cancelar: o banco confere e devolve o que a função precisa (sem token)
create function public.ans_nota_acesso(p_nota uuid, p_acao text, p_motivo text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.ans_fiscal_notas; f public.ans_fiscal; m text := btrim(p_motivo);
begin
  select * into n from public.ans_fiscal_notas where id = p_nota for update;
  if not found or not ans_privado.ve_nota(n.espaco) or not ans_privado.vejo_pedido(n.pedido_id) then raise exception 'Nota não encontrada.'; end if;
  select * into f from public.ans_fiscal where espaco = n.espaco;
  if p_acao = 'consultar' then null;
  elsif p_acao = 'cancelar' then
    perform ans_privado.exige(n.espaco);
    if not ans_privado.pode(n.espaco, 'gestao') or not ans_privado.acao(n.espaco, 'cancelar') then raise exception 'O seu cargo não permite cancelar nota. Peça para alguém da gestão.'; end if;
    if n.situacao <> 'autorizada' then raise exception 'Só dá para cancelar nota autorizada.'; end if;
    if m is null or char_length(m) not between 15 and 255 then raise exception 'Escreva o motivo do cancelamento com 15 a 255 letras (a SEFAZ exige).'; end if;
  else raise exception 'Ação inválida.'; end if;
  return jsonb_build_object('id', n.id, 'espaco', n.espaco, 'ref', n.ref, 'tipo', n.tipo, 'ambiente', n.ambiente, 'provedor', n.provedor, 'situacao', n.situacao, 'cnpj', f.cnpj, 'motivo', m);
end $$;

-- só a função anshar-fiscal (service_role) grava a resposta do emissor
create function public.ans_nota_resultado(p_nota uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.ans_fiscal_notas; s text := p ->> 'situacao';
begin
  select * into n from public.ans_fiscal_notas where id = p_nota for update; if not found then raise exception 'Nota não encontrada.'; end if;
  if s is null or s not in ('pendente','autorizada','rejeitada','cancelada') then raise exception 'Situação inválida.'; end if;
  if n.situacao = 'cancelada' and s <> 'cancelada' then raise exception 'Nota cancelada não volta.'; end if;
  if s = 'cancelada' and n.situacao <> 'autorizada' and n.situacao <> 'cancelada' then raise exception 'Só nota autorizada pode ser cancelada.'; end if;
  if n.situacao = 'autorizada' and s in ('pendente','rejeitada') then s := 'autorizada'; end if; -- resposta atrasada não desfaz a autorização
  update public.ans_fiscal_notas set situacao = s,
    numero = coalesce(nullif(p ->> 'numero', '')::int, numero), serie = coalesce(nullif(p ->> 'serie', '')::int, serie), chave = coalesce(nullif(p ->> 'chave', ''), chave), protocolo = coalesce(left(nullif(p ->> 'protocolo', ''), 30), protocolo),
    motivo = case when p ? 'motivo' then left(p ->> 'motivo', 2000) else motivo end, valor = coalesce(nullif(p ->> 'valor', '')::numeric, valor), enviado = coalesce(p -> 'enviado', enviado),
    xml_url = coalesce(nullif(p ->> 'xml_url', ''), xml_url), danfe_url = coalesce(nullif(p ->> 'danfe_url', ''), danfe_url), xml_cancelamento_url = coalesce(nullif(p ->> 'xml_cancelamento_url', ''), xml_cancelamento_url),
    cancel_motivo = coalesce(left(nullif(p ->> 'cancel_motivo', ''), 255), cancel_motivo),
    autorizada_em = case when s = 'autorizada' and autorizada_em is null then now() else autorizada_em end, cancelada_em = case when s = 'cancelada' and cancelada_em is null then now() else cancelada_em end, atualizado = now()
  where id = n.id returning * into n;
  return ans_privado.nota_json(n);
end $$;

-- lista de notas com filtro e páginas no banco
create function public.ans_fiscal_notas_lista(p_espaco uuid, f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mes text := nullif(f ->> 'mes', ''); sit text := nullif(f ->> 'situacao', ''); tp text := nullif(f ->> 'tipo', ''); q text := nullif(btrim(coalesce(f ->> 'texto', '')), ''); amb text := nullif(f ->> 'ambiente', ''); nid uuid := nullif(f ->> 'id', '')::uuid;
  lim int := least(greatest(coalesce((f ->> 'limite')::int, 50), 1), 200); pul int := greatest(coalesce((f ->> 'pular')::int, 0), 0); r jsonb; ini timestamptz; fim timestamptz;
begin
  if not ans_privado.ve_nota(p_espaco) then raise exception 'O seu cargo não abre as notas fiscais.'; end if;
  if mes is not null then if mes !~ '^[0-9]{4}-[0-9]{2}$' then raise exception 'Mês inválido.'; end if; ini := (mes || '-01')::timestamp at time zone 'America/Sao_Paulo'; fim := ((mes || '-01')::date + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'; end if;
  with base as (select n.*, p.numero pnum, p.tipo ptipo, c.nome cnome from public.ans_fiscal_notas n join public.ans_pedidos p on p.id = n.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
    where n.espaco = p_espaco and ans_privado.vejo_pedido(n.pedido_id) and (ini is null or (n.criado >= ini and n.criado < fim)) and (sit is null or n.situacao = sit) and (tp is null or n.tipo = tp) and (amb is null or n.ambiente = amb) and (nid is null or n.id = nid)
      and (q is null or n.numero::text = q or p.numero::text = q or c.nome ilike '%' || q || '%' or n.chave like '%' || q || '%' or n.destinatario ->> 'nome' ilike '%' || q || '%'))
  select jsonb_build_object('total', (select count(*) from base)::int,
    'soma', jsonb_build_object('autorizada', (select coalesce(sum(valor), 0) from base where situacao = 'autorizada'), 'qtd', (select coalesce(jsonb_object_agg(situacao, k), '{}') from (select situacao, count(*)::int k from base group by situacao) z)),
    'linhas', coalesce((select jsonb_agg((to_jsonb(b) - 'enviado' - 'pnum' - 'ptipo' - 'cnome') || jsonb_build_object('pedido_numero', b.pnum, 'pedido_tipo', b.ptipo, 'cliente', b.cnome) order by b.criado desc) from (select * from base order by criado desc, id limit lim offset pul) b), '[]')) into r;
  return r;
end $$;

-- notas de algumas vendas (bloco do pedido e vendas de hoje)
create function public.ans_fiscal_notas_de(p_espaco uuid, p_pedidos jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(ans_privado.nota_json(n) order by n.criado desc), '[]') from public.ans_fiscal_notas n
  where n.espaco = p_espaco and ans_privado.ve_nota(p_espaco) and n.pedido_id in (select v::uuid from jsonb_array_elements_text(case when jsonb_typeof(p_pedidos) = 'array' and jsonb_array_length(p_pedidos) <= 300 then p_pedidos else '[]' end) v)
    and ans_privado.vejo_pedido(n.pedido_id) $$;

-- arquivo do mês para o contador: resumo e todas as notas do mês (com os links do XML)
create function public.ans_fiscal_mes(p_espaco uuid, p_mes text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ini timestamptz; fim timestamptz; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not (ans_privado.pode(p_espaco, 'financeiro') or ans_privado.pode(p_espaco, 'admin')) then raise exception 'O arquivo do mês é para o financeiro e a administração.'; end if;
  if p_mes is null or p_mes !~ '^[0-9]{4}-[0-9]{2}$' then raise exception 'Escolha o mês.'; end if;
  ini := (p_mes || '-01')::timestamp at time zone 'America/Sao_Paulo'; fim := ((p_mes || '-01')::date + interval '1 month')::timestamp at time zone 'America/Sao_Paulo';
  with base as (select n.*, p.numero pnum, c.nome cnome from public.ans_fiscal_notas n join public.ans_pedidos p on p.id = n.pedido_id left join public.ans_clientes c on c.id = p.cliente_id where n.espaco = p_espaco and n.criado >= ini and n.criado < fim and ans_privado.vejo_pedido(n.pedido_id))
  select jsonb_build_object('mes', p_mes, 'cnpj', (select cnpj from public.ans_fiscal where espaco = p_espaco), 'fechado', fim <= now(),
    'resumo', coalesce((select jsonb_agg(jsonb_build_object('tipo', tipo, 'ambiente', ambiente, 'situacao', situacao, 'qtd', k, 'valor', v) order by tipo, ambiente, situacao) from (select tipo, ambiente, situacao, count(*)::int k, sum(valor) v from base group by tipo, ambiente, situacao) z), '[]'),
    'linhas', coalesce((select jsonb_agg(jsonb_build_object('tipo', tipo, 'ambiente', ambiente, 'situacao', situacao, 'numero', numero, 'serie', serie, 'chave', chave, 'valor', valor, 'criado', criado, 'autorizada_em', autorizada_em, 'cancelada_em', cancelada_em,
      'pedido', pnum, 'cliente', coalesce(destinatario ->> 'nome', cnome), 'documento', destinatario ->> 'documento', 'xml_url', xml_url, 'xml_cancelamento_url', xml_cancelamento_url, 'motivo', motivo) order by criado) from (select * from base order by criado limit 20000) b), '[]')) into r;
  return r;
end $$;

-- ============================================================ permissões das funções
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e, p.proname n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_fiscal_estado','ans_fiscal_salvar','ans_fiscal_token','ans_fiscal_segredo','ans_fiscal_produtos','ans_fiscal_produtos_salvar','ans_nota_preparar','ans_nota_acesso','ans_nota_resultado','ans_fiscal_notas_lista','ans_fiscal_notas_de','ans_fiscal_mes'))
       or (ns.nspname = 'ans_privado' and p.proname in ('cnpj_ok','cpf_ok','so_numeros','emite_nota','ve_nota','mes_sp','nota_json')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' and f.n not in ('ans_fiscal_segredo','ans_nota_resultado') then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
  -- quem lê o token e grava a resposta do emissor: só a função anshar-fiscal, com a chave de serviço (no PGlite de teste não existe service_role)
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.ans_fiscal_segredo(uuid, text), public.ans_nota_resultado(uuid, jsonb) to service_role';
    execute 'grant usage on schema ans_privado to service_role';
  end if;
end $$;
-- a política de leitura das notas chama estas duas
grant execute on function ans_privado.ve_nota(uuid), ans_privado.emite_nota(uuid) to authenticated;
