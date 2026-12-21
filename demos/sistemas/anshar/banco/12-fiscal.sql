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

-- ============================================================ 12b · NFS-e (nota fiscal de SERVIÇO) pelo mesmo emissor da empresa (21/12/2026)
-- Idempotente: roda em cima do 12 já aplicado (add column if not exists, create or replace, drop ... if exists). Este bloco está no fim do 12-fiscal.sql
-- e também sozinho em banco/12b-nfse-migracao.sql (só ele vai para a produção). Manter os três iguais.
-- Começa pela NFS-e Nacional (padrão nacional, endpoint /v2/nfsen do Focus NFe). Cidade que ainda não está no padrão nacional: a tela avisa e a nota não sai.
-- Regra da casa: o código do serviço, a alíquota do ISS e se o cliente empresa retém o ISS vêm do contador. O Anshar não calcula imposto: manda o que está cadastrado.

-- ------------------------------------------------------------ 1. empresa: dados da nota de serviço (padrão para todos os serviços)
alter table public.ans_fiscal add column if not exists nfse boolean not null default false;
alter table public.ans_fiscal add column if not exists municipio_ibge text check (municipio_ibge ~ '^[0-9]{7}$');
alter table public.ans_fiscal add column if not exists nfse_padrao text not null default 'nacional' check (nfse_padrao in ('nacional','municipal'));
alter table public.ans_fiscal add column if not exists nfse_simples text not null default '3' check (nfse_simples in ('2','3')); -- 2 = MEI, 3 = ME/EPP (opSimpNac)
alter table public.ans_fiscal add column if not exists nfse_codigo text check (nfse_codigo ~ '^[0-9]{6}$');               -- código de tributação nacional (cTribNac, LC 116)
alter table public.ans_fiscal add column if not exists nfse_codigo_municipal text check (nfse_codigo_municipal ~ '^[0-9A-Za-z]{1,3}$');
alter table public.ans_fiscal add column if not exists nfse_aliquota numeric(5,2) check (nfse_aliquota between 0 and 5);
alter table public.ans_fiscal add column if not exists nfse_retem_pj boolean not null default false;                    -- cliente empresa retém o ISS

-- ------------------------------------------------------------ 2. dados fiscais de cada serviço (em branco = usa o padrão da empresa)
create table if not exists public.ans_itens_servico_fiscal (item_id uuid primary key references public.ans_itens(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  codigo text check (codigo ~ '^[0-9]{6}$'), codigo_municipal text check (codigo_municipal ~ '^[0-9A-Za-z]{1,3}$'), aliquota numeric(5,2) check (aliquota between 0 and 5), retem_pj boolean, nbs text check (nbs ~ '^[0-9]{9}$'),
  por uuid default auth.uid(), atualizado timestamptz not null default now());
create index if not exists ans_itens_servico_fiscal_e on public.ans_itens_servico_fiscal (espaco);
alter table public.ans_itens_servico_fiscal enable row level security; revoke all on public.ans_itens_servico_fiscal from public, anon, authenticated;
grant select on public.ans_itens_servico_fiscal to authenticated;
drop policy if exists le on public.ans_itens_servico_fiscal;
create policy le on public.ans_itens_servico_fiscal for select to authenticated using (nexo_privado.sou_membro(espaco));
drop trigger if exists mesmo_espaco on public.ans_itens_servico_fiscal;
create trigger mesmo_espaco before insert or update on public.ans_itens_servico_fiscal for each row execute function ans_privado.mesmo_espaco();

-- cidade do cliente pelo código do IBGE (a NFS-e pede o código, não o nome)
alter table public.ans_clientes_fiscal add column if not exists municipio_ibge text check (municipio_ibge ~ '^[0-9]{7}$');

-- ------------------------------------------------------------ 3. notas: a NFS-e pode vir do pedido (OS) ou da mensalidade do contrato (lançamento)
alter table public.ans_fiscal_notas alter column pedido_id drop not null;
alter table public.ans_fiscal_notas add column if not exists lancamento_id uuid references public.ans_lancamentos(id);
alter table public.ans_fiscal_notas add column if not exists contrato_id uuid references public.ans_contratos(id) on delete set null;
alter table public.ans_fiscal_notas add column if not exists competencia date;
alter table public.ans_fiscal_notas add column if not exists codigo_verificacao text check (char_length(codigo_verificacao) <= 60);
alter table public.ans_fiscal_notas add column if not exists url text check (url ~ '^https://[^\s"''<>]+$');
alter table public.ans_fiscal_notas drop constraint if exists ans_fiscal_notas_origem;
alter table public.ans_fiscal_notas add constraint ans_fiscal_notas_origem check (pedido_id is not null or lancamento_id is not null);
alter table public.ans_fiscal_notas drop constraint if exists ans_fiscal_notas_chave_check; -- NFS-e Nacional tem chave de 50 números
alter table public.ans_fiscal_notas add constraint ans_fiscal_notas_chave_check check (chave ~ '^([0-9]{44}|[0-9]{50})$');
-- uma nota de produto e uma de serviço valendo por pedido (OS com peça e mão de obra); uma por mensalidade
drop index if exists public.ans_fiscal_notas_viva;
create unique index if not exists ans_fiscal_notas_viva2 on public.ans_fiscal_notas (pedido_id, (tipo = 'nfse')) where situacao in ('pendente','autorizada') and pedido_id is not null;
create unique index if not exists ans_fiscal_notas_viva_lanc on public.ans_fiscal_notas (lancamento_id) where situacao in ('pendente','autorizada') and lancamento_id is not null;
create index if not exists ans_fiscal_notas_lanc on public.ans_fiscal_notas (lancamento_id) where lancamento_id is not null;
create index if not exists ans_fiscal_notas_contrato on public.ans_fiscal_notas (contrato_id) where contrato_id is not null;

-- quem vê a mensalidade: quem cuida do financeiro, na unidade dela. Nota de mensalidade: emite o financeiro ou o administrador
create or replace function ans_privado.vejo_lanc(l uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ans_lancamentos x where x.id = l and nexo_privado.sou_membro(x.espaco) and ans_privado.pode(x.espaco, 'financeiro') and ans_privado.na_unidade(x.espaco, x.unidade_id)) $$;
create or replace function ans_privado.vejo_nota_de(p uuid, l uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select case when p is not null then ans_privado.vejo_pedido(p) else coalesce(ans_privado.vejo_lanc(l), false) end $$;
create or replace function ans_privado.emite_nfse_mensal(e uuid) returns boolean language sql stable security definer set search_path = '' as $$ select ans_privado.pode(e, 'financeiro') or ans_privado.pode(e, 'admin') $$;
create or replace function ans_privado.cuida_servico_fiscal(e uuid) returns boolean language sql stable security definer set search_path = '' as $$ select nexo_privado.sou_membro(e) and (ans_privado.pode(e, 'admin') or ans_privado.pode(e, 'financeiro') or ans_privado.pode(e, 'estoque')) $$;
drop policy if exists le on public.ans_fiscal_notas;
create policy le on public.ans_fiscal_notas for select to authenticated using (ans_privado.ve_nota(espaco) and ans_privado.vejo_nota_de(pedido_id, lancamento_id));

create or replace function ans_privado.nota_json(n public.ans_fiscal_notas) returns jsonb language sql stable security definer set search_path = '' as $$
  select (to_jsonb(n) - 'enviado') || jsonb_build_object('pedido_numero', p.numero, 'pedido_tipo', p.tipo, 'cliente', coalesce(c.nome, c2.nome), 'cliente_id', coalesce(p.cliente_id, l.cliente_id), 'contrato_numero', k.numero, 'lancamento_descricao', l.descricao)
  from (select 1) z left join public.ans_pedidos p on p.id = n.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
    left join public.ans_lancamentos l on l.id = n.lancamento_id left join public.ans_clientes c2 on c2.id = l.cliente_id left join public.ans_contratos k on k.id = n.contrato_id $$;

-- ------------------------------------------------------------ 4. configuração: estado e salvar com a parte de serviço
create or replace function public.ans_fiscal_estado(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.ans_fiscal; s ans_privado.fiscal_segredo; adm boolean := ans_privado.pode(p_espaco, 'admin'); tk text;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  select * into f from public.ans_fiscal where espaco = p_espaco; select * into s from ans_privado.fiscal_segredo where espaco = p_espaco;
  tk := case coalesce(f.ambiente, 'homologacao') when 'producao' then s.token_producao else s.token_homologacao end;
  return jsonb_build_object(
    'configurado', f.espaco is not null, 'provedor', coalesce(f.provedor, 'focus'), 'ambiente', coalesce(f.ambiente, 'homologacao'), 'regime', 'simples',
    'cnpj', f.cnpj, 'ie', f.ie, 'im', f.im, 'razao', f.razao, 'uf', f.uf, 'nfce', coalesce(f.nfce, true), 'nfe', coalesce(f.nfe, true),
    'serie_nfce', coalesce(f.serie_nfce, 1), 'serie_nfe', coalesce(f.serie_nfe, 1), 'natureza', coalesce(f.natureza, 'Venda de mercadoria'), 'pis_cofins', coalesce(f.pis_cofins, '49'), 'csc_id', f.csc_id,
    'nfse', coalesce(f.nfse, false), 'municipio_ibge', f.municipio_ibge, 'nfse_padrao', coalesce(f.nfse_padrao, 'nacional'), 'nfse_simples', coalesce(f.nfse_simples, '3'),
    'nfse_codigo', f.nfse_codigo, 'nfse_codigo_municipal', f.nfse_codigo_municipal, 'nfse_aliquota', f.nfse_aliquota, 'nfse_retem_pj', coalesce(f.nfse_retem_pj, false),
    'token_homologacao', s.token_homologacao is not null, 'token_producao', s.token_producao is not null, 'csc', s.csc is not null,
    'token_fim', case when adm and tk is not null then right(tk, 4) end,
    'ligado', f.cnpj is not null and f.uf is not null and tk is not null,
    'nfse_ligada', f.cnpj is not null and f.uf is not null and tk is not null and coalesce(f.nfse, false) and f.municipio_ibge is not null and coalesce(f.nfse_padrao, 'nacional') = 'nacional',
    'testou', exists (select 1 from public.ans_fiscal_notas n where n.espaco = p_espaco and n.ambiente = 'homologacao' and n.situacao in ('autorizada','cancelada')),
    'sem_fiscal', (select count(*) from public.ans_itens i where i.espaco = p_espaco and i.tipo = 'produto' and i.ativo and not exists (select 1 from public.ans_itens_fiscal x where x.item_id = i.id))::int,
    'servico_sem_codigo', case when f.nfse_codigo is null then (select count(*) from public.ans_itens i where i.espaco = p_espaco and i.tipo = 'servico' and i.ativo and not exists (select 1 from public.ans_itens_servico_fiscal x where x.item_id = i.id and x.codigo is not null))::int else 0 end,
    'pode', jsonb_build_object('config', adm, 'emitir', ans_privado.emite_nota(p_espaco), 'cancelar', ans_privado.pode(p_espaco, 'gestao') and ans_privado.acao(p_espaco, 'cancelar'),
      'produtos', ans_privado.pode(p_espaco, 'estoque') or adm, 'ver', ans_privado.ve_nota(p_espaco), 'arquivo', ans_privado.pode(p_espaco, 'financeiro') or adm,
      'servicos', ans_privado.cuida_servico_fiscal(p_espaco), 'mensal', ans_privado.emite_nfse_mensal(p_espaco)));
end $$;

create or replace function public.ans_fiscal_salvar(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text := ans_privado.so_numeros(p ->> 'cnpj'); ie text := upper(nullif(btrim(coalesce(p ->> 'ie', '')), '')); amb text := coalesce(p ->> 'ambiente', 'homologacao'); uf text := upper(nullif(btrim(coalesce(p ->> 'uf', '')), ''));
  vende boolean := coalesce((p ->> 'nfce')::boolean, true) or coalesce((p ->> 'nfe')::boolean, true); f0 public.ans_fiscal;
  ns boolean; mun text; pad text; sim text; cod text; codm text; ali numeric; ret boolean;
begin
  perform ans_privado.exige(p_espaco, 'admin');
  select * into f0 from public.ans_fiscal where espaco = p_espaco;
  -- a parte de serviço: o que não veio fica como estava
  ns := coalesce((p ->> 'nfse')::boolean, f0.nfse, false);
  mun := case when p ? 'municipio_ibge' then ans_privado.so_numeros(p ->> 'municipio_ibge') else f0.municipio_ibge end;
  pad := coalesce(nullif(p ->> 'nfse_padrao', ''), f0.nfse_padrao, 'nacional'); sim := coalesce(nullif(p ->> 'nfse_simples', ''), f0.nfse_simples, '3');
  cod := case when p ? 'nfse_codigo' then ans_privado.so_numeros(p ->> 'nfse_codigo') else f0.nfse_codigo end;
  codm := case when p ? 'nfse_codigo_municipal' then nullif(btrim(coalesce(p ->> 'nfse_codigo_municipal', '')), '') else f0.nfse_codigo_municipal end;
  ali := case when p ? 'nfse_aliquota' then nullif(replace(coalesce(p ->> 'nfse_aliquota', ''), ',', '.'), '')::numeric else f0.nfse_aliquota end;
  ret := coalesce((p ->> 'nfse_retem_pj')::boolean, f0.nfse_retem_pj, false);
  if coalesce(p ->> 'regime', 'simples') <> 'simples' then raise exception 'Nesta etapa o Anshar emite nota só para empresa do Simples Nacional.'; end if;
  if c is not null and not ans_privado.cnpj_ok(c) then raise exception 'Confira o CNPJ: os números não batem.'; end if;
  if ie is not null and ie <> 'ISENTO' then ie := ans_privado.so_numeros(ie); end if;
  if ie is not null and ie !~ '^([0-9]{2,14}|ISENTO)$' then raise exception 'Confira a inscrição estadual: só números, ou ISENTO.'; end if;
  if uf is not null and uf not in ('AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO') then raise exception 'Escolha o estado da empresa.'; end if;
  if amb not in ('homologacao','producao') then raise exception 'Ambiente inválido.'; end if;
  if mun is not null and mun !~ '^[0-9]{7}$' then raise exception 'Confira o código da cidade no IBGE: são 7 números.'; end if;
  if pad not in ('nacional','municipal') then raise exception 'Escolha se a sua cidade está no padrão nacional da NFS-e.'; end if;
  if sim not in ('2','3') then raise exception 'Escolha MEI ou Microempresa/EPP.'; end if;
  if cod is not null and cod !~ '^[0-9]{6}$' then raise exception 'Confira o código do serviço (tributação nacional): são 6 números, o contador informa.'; end if;
  if codm is not null and codm !~ '^[0-9A-Za-z]{1,3}$' then raise exception 'Confira o código municipal do serviço: até 3 letras ou números.'; end if;
  if ali is not null and ali not between 0 and 5 then raise exception 'A alíquota do ISS vai de 0 a 5%%. Confira com o contador.'; end if;
  if ns and mun is null then raise exception 'Para a nota de serviço, informe o código da sua cidade no IBGE.'; end if;
  if amb = 'producao' then
    if c is null or uf is null or (vende and ie is null) then raise exception 'Para emitir de verdade, preencha CNPJ, inscrição estadual e estado.'; end if;
    if not exists (select 1 from ans_privado.fiscal_segredo where espaco = p_espaco and token_producao is not null) then raise exception 'Cole o token de produção do seu emissor antes de passar para produção.'; end if;
    if not exists (select 1 from public.ans_fiscal_notas where espaco = p_espaco and ambiente = 'homologacao' and situacao in ('autorizada','cancelada')) then raise exception 'Antes de emitir de verdade, emita pelo menos uma nota de teste (homologação) e confira com o seu contador.'; end if;
  end if;
  insert into public.ans_fiscal as f (espaco, ambiente, cnpj, ie, im, razao, uf, nfce, nfe, serie_nfce, serie_nfe, natureza, pis_cofins, csc_id, por, atualizado,
    nfse, municipio_ibge, nfse_padrao, nfse_simples, nfse_codigo, nfse_codigo_municipal, nfse_aliquota, nfse_retem_pj)
  values (p_espaco, amb, c, ie, nullif(btrim(coalesce(p ->> 'im', '')), ''), nullif(btrim(coalesce(p ->> 'razao', '')), ''), uf, coalesce((p ->> 'nfce')::boolean, true), coalesce((p ->> 'nfe')::boolean, true),
    coalesce((p ->> 'serie_nfce')::int, 1), coalesce((p ->> 'serie_nfe')::int, 1), coalesce(nullif(btrim(coalesce(p ->> 'natureza', '')), ''), 'Venda de mercadoria'),
    coalesce(nullif(btrim(coalesce(p ->> 'pis_cofins', '')), ''), '49'), ans_privado.so_numeros(p ->> 'csc_id'), auth.uid(), now(), ns, mun, pad, sim, cod, codm, ali, ret)
  on conflict (espaco) do update set ambiente = excluded.ambiente, cnpj = excluded.cnpj, ie = excluded.ie, im = excluded.im, razao = excluded.razao, uf = excluded.uf, nfce = excluded.nfce, nfe = excluded.nfe,
    serie_nfce = excluded.serie_nfce, serie_nfe = excluded.serie_nfe, natureza = excluded.natureza, pis_cofins = excluded.pis_cofins, csc_id = excluded.csc_id, por = excluded.por, atualizado = now(),
    nfse = excluded.nfse, municipio_ibge = excluded.municipio_ibge, nfse_padrao = excluded.nfse_padrao, nfse_simples = excluded.nfse_simples, nfse_codigo = excluded.nfse_codigo,
    nfse_codigo_municipal = excluded.nfse_codigo_municipal, nfse_aliquota = excluded.nfse_aliquota, nfse_retem_pj = excluded.nfse_retem_pj;
  return public.ans_fiscal_estado(p_espaco);
end $$;

-- ------------------------------------------------------------ 5. dados fiscais dos serviços (lista e edição em massa)
create or replace function public.ans_fiscal_servicos(p_espaco uuid, f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := nullif(btrim(coalesce(f ->> 'texto', '')), ''); lim int := least(greatest(coalesce((f ->> 'limite')::int, 100), 1), 300); pul int := greatest(coalesce((f ->> 'pular')::int, 0), 0); r jsonb;
begin
  if not ans_privado.cuida_servico_fiscal(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  with base as (select i.id, i.nome, i.codigo cod_item, i.categoria, i.preco, x.codigo, x.codigo_municipal, x.aliquota, x.retem_pj, x.nbs, x.item_id is not null tem
    from public.ans_itens i left join public.ans_itens_servico_fiscal x on x.item_id = i.id
    where i.espaco = p_espaco and i.tipo = 'servico' and i.ativo and (q is null or i.nome ilike '%' || q || '%' or i.codigo ilike '%' || q || '%' or x.codigo like q || '%' or i.categoria ilike '%' || q || '%'))
  select jsonb_build_object('total', (select count(*) from base)::int,
    'padrao', (select jsonb_build_object('codigo', nfse_codigo, 'codigo_municipal', nfse_codigo_municipal, 'aliquota', nfse_aliquota, 'retem_pj', nfse_retem_pj) from public.ans_fiscal where espaco = p_espaco),
    'linhas', coalesce((select jsonb_agg(to_jsonb(b) order by b.nome) from (select * from base order by nome, id limit lim offset pul) b), '[]')) into r;
  return r;
end $$;

create or replace function public.ans_fiscal_servicos_salvar(p_espaco uuid, p_linhas jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare x jsonb; nm text; n int := 0; cod text; codm text; ali numeric; nbs text; ret boolean;
begin
  perform ans_privado.exige(p_espaco);
  if not ans_privado.cuida_servico_fiscal(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) not between 1 and 500 then raise exception 'Escolha de 1 a 500 serviços.'; end if;
  for x in select * from jsonb_array_elements(p_linhas) loop
    select i.nome into nm from public.ans_itens i where i.id = (x ->> 'item_id')::uuid and i.espaco = p_espaco and i.tipo = 'servico';
    if nm is null then raise exception 'Serviço não encontrado.'; end if;
    cod := ans_privado.so_numeros(x ->> 'codigo'); codm := nullif(btrim(coalesce(x ->> 'codigo_municipal', '')), ''); nbs := ans_privado.so_numeros(x ->> 'nbs');
    ali := nullif(replace(coalesce(x ->> 'aliquota', ''), ',', '.'), '')::numeric; ret := nullif(x ->> 'retem_pj', '')::boolean;
    if cod is not null and cod !~ '^[0-9]{6}$' then raise exception 'Confira o código de "%": são 6 números (código de tributação nacional, o contador informa).', nm; end if;
    if codm is not null and codm !~ '^[0-9A-Za-z]{1,3}$' then raise exception 'Confira o código municipal de "%": até 3 letras ou números.', nm; end if;
    if ali is not null and ali not between 0 and 5 then raise exception 'A alíquota do ISS de "%" vai de 0 a 5%%.', nm; end if;
    if nbs is not null and nbs !~ '^[0-9]{9}$' then raise exception 'Confira o NBS de "%": são 9 números.', nm; end if;
    insert into public.ans_itens_servico_fiscal as t (item_id, espaco, codigo, codigo_municipal, aliquota, retem_pj, nbs, por, atualizado) values ((x ->> 'item_id')::uuid, p_espaco, cod, codm, ali, ret, nbs, auth.uid(), now())
    on conflict (item_id) do update set codigo = excluded.codigo, codigo_municipal = excluded.codigo_municipal, aliquota = excluded.aliquota, retem_pj = excluded.retem_pj, nbs = excluded.nbs, por = excluded.por, atualizado = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------ 6. preparar a NFS-e: do pedido de serviço (OS) ou da mensalidade do contrato
-- p_dest: { documento, nome, logradouro, numero, complemento, bairro, municipio, municipio_ibge, uf, cep, email, telefone, iss_retido }
create or replace function public.ans_nfse_preparar(p_pedido uuid default null, p_lancamento uuid default null, p_dest jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; l public.ans_lancamentos; k public.ans_contratos; f public.ans_fiscal; c public.ans_clientes; cf public.ans_clientes_fiscal; tk text; n public.ans_fiscal_notas; nid uuid := gen_random_uuid();
  e uuid; cli uuid; its jsonb; sv jsonb; fora text; falta text; d jsonb := coalesce(p_dest, '{}'); doc text; dest jsonb; descr text; comp date; ret boolean; qtd_cod int; valor numeric; ped jsonb;
begin
  if (p_pedido is null) = (p_lancamento is null) then raise exception 'Escolha o pedido ou a mensalidade.'; end if;
  if p_pedido is not null then
    select * into v from public.ans_pedidos where id = p_pedido for update;
    if not found or not nexo_privado.sou_membro(v.espaco) or not ans_privado.vejo_pedido(v.id) then raise exception 'Pedido não encontrado.'; end if;
    e := v.espaco; cli := v.cliente_id; perform ans_privado.exige(e);
    if not ans_privado.emite_nota(e) then raise exception 'O seu cargo não permite emitir nota. Peça para quem vende ou para o administrador.'; end if;
    if v.etapa in ('orcamento','cancelado') then raise exception 'Só dá para emitir nota de serviço de pedido fechado (não de orçamento nem de pedido cancelado).'; end if;
    if v.trava is not null then raise exception 'Este pedido espera liberação de desconto. Libere antes de emitir a nota.'; end if;
    if exists (select 1 from public.ans_fiscal_notas x where x.pedido_id = v.id and x.tipo = 'nfse' and x.situacao in ('pendente','autorizada')) then
      raise exception 'Este pedido já tem nota de serviço valendo (autorizada ou esperando a resposta). Toque em "Ver a nota".'; end if;
    select string_agg(x.descricao, ', ' order by x.ordem) into fora from public.ans_pedido_itens x where x.pedido_id = v.id and x.item_id is null;
    if fora is not null then raise exception 'Item fora do cadastro não tem dados fiscais: %. Cadastre o serviço e refaça o pedido para emitir a nota.', fora; end if;
    select jsonb_agg(jsonb_build_object('ordem', x.ordem, 'item_id', x.item_id, 'descricao', x.descricao, 'qtd', x.qtd, 'preco', x.preco, 'servico', i.tipo = 'servico',
      'codigo', coalesce(t.codigo, f2.nfse_codigo), 'codigo_municipal', coalesce(t.codigo_municipal, f2.nfse_codigo_municipal), 'aliquota', coalesce(t.aliquota, f2.nfse_aliquota),
      'retem_pj', coalesce(t.retem_pj, f2.nfse_retem_pj, false), 'nbs', t.nbs) order by x.ordem, x.id) into its
      from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id left join public.ans_itens_servico_fiscal t on t.item_id = i.id left join public.ans_fiscal f2 on f2.espaco = v.espaco where x.pedido_id = v.id;
    if not exists (select 1 from jsonb_array_elements(coalesce(its, '[]')) z where (z ->> 'servico')::boolean) then raise exception 'Este pedido não tem serviço. Para produto, use "Emitir nota" (NFC-e ou NF-e).'; end if;
    descr := left(concat_ws(E'\n', v.titulo, (select string_agg(format('%s x %s', trim(to_char(z.qtd, 'FM999999990.###')), z.descricao), '; ') from jsonb_to_recordset(its) z(qtd numeric, descricao text, servico boolean) where z.servico), case when v.objeto is not null then 'Equipamento: ' || v.objeto end, 'Pedido ' || v.numero), 2000);
    comp := coalesce((v.concluido_em at time zone 'America/Sao_Paulo')::date, ans_privado.hoje());
    ped := jsonb_build_object('id', v.id, 'numero', v.numero, 'tipo', v.tipo, 'subtotal', v.subtotal, 'desconto', v.desconto, 'total', v.total);
  else
    select * into l from public.ans_lancamentos where id = p_lancamento for update;
    if not found or not ans_privado.vejo_lanc(l.id) then raise exception 'Mensalidade não encontrada.'; end if;
    e := l.espaco; cli := l.cliente_id; perform ans_privado.exige(e);
    if not ans_privado.emite_nfse_mensal(e) then raise exception 'O seu cargo não permite emitir a nota da mensalidade. Peça para o financeiro ou para o administrador.'; end if;
    select * into k from public.ans_contratos where espaco = e and fixo_id = l.fixo_id and l.fixo_id is not null order by criado limit 1;
    if l.tipo <> 'entrada' or k.id is null then raise exception 'Esta conta não é mensalidade de contrato de manutenção.'; end if;
    if l.estorno_de is not null or exists (select 1 from public.ans_lancamentos x where x.estorno_de = l.id) then raise exception 'Esta mensalidade foi devolvida: não sai nota.'; end if;
    if exists (select 1 from public.ans_fiscal_notas x where x.lancamento_id = l.id and x.situacao in ('pendente','autorizada')) then raise exception 'Esta mensalidade já tem nota de serviço valendo.'; end if;
    comp := coalesce(l.competencia, l.vencimento); cli := coalesce(l.cliente_id, k.cliente_id);
    -- o código vem do 1º serviço do contrato com código; sem nenhum, o padrão da empresa
    select jsonb_agg(jsonb_build_object('ordem', 0, 'item_id', null, 'descricao', l.descricao, 'qtd', 1, 'preco', l.valor, 'servico', true,
      'codigo', coalesce(t.codigo, f2.nfse_codigo), 'codigo_municipal', coalesce(t.codigo_municipal, f2.nfse_codigo_municipal), 'aliquota', coalesce(t.aliquota, f2.nfse_aliquota), 'retem_pj', coalesce(t.retem_pj, f2.nfse_retem_pj, false), 'nbs', t.nbs)) into its
      from public.ans_fiscal f2 left join lateral (select s.* from jsonb_array_elements(k.itens) z join public.ans_itens_servico_fiscal s on s.item_id = (z ->> 'item_id')::uuid and s.codigo is not null limit 1) t on true where f2.espaco = e;
    descr := left(concat_ws(E'\n', format('Contrato de manutenção nº %s: %s', k.numero, k.titulo), 'Mensalidade de ' || to_char(comp, 'MM/YYYY'), (select string_agg(format('%s x %s', trim(to_char((z ->> 'qtd')::numeric, 'FM999999990.###')), z ->> 'descricao'), '; ') from jsonb_array_elements(k.itens) z)), 2000);
    ped := jsonb_build_object('id', null, 'numero', null, 'tipo', 'servico', 'subtotal', l.valor, 'desconto', 0, 'total', l.valor, 'contrato', k.numero);
  end if;
  select * into f from public.ans_fiscal where espaco = e;
  if f.espaco is null or f.cnpj is null or f.uf is null then raise exception 'Ligue o emissor da empresa primeiro: Administração, Nota fiscal.'; end if;
  if not coalesce(f.nfse, false) or f.municipio_ibge is null then raise exception 'A nota de serviço (NFS-e) ainda não foi ligada. O administrador liga em Administração, Nota fiscal: emissor.'; end if;
  if f.nfse_padrao = 'municipal' then raise exception 'A sua cidade ainda não está no padrão nacional da NFS-e. Nesta etapa o Anshar emite só pelo padrão nacional: emita esta no portal da prefeitura ou no painel do emissor.'; end if;
  select case f.ambiente when 'producao' then s.token_producao else s.token_homologacao end into tk from ans_privado.fiscal_segredo s where s.espaco = e;
  if tk is null then raise exception 'Falta o token do emissor (%). Quem cola é o administrador, em Administração, Nota fiscal.', case f.ambiente when 'producao' then 'produção' else 'homologação' end; end if;
  select string_agg(z ->> 'descricao', ', ') into falta from jsonb_array_elements(its) z where (z ->> 'servico')::boolean and z ->> 'codigo' is null;
  if falta is not null then raise exception 'Falta o código do serviço (tributação nacional) de: %. Preencha em "Dados fiscais dos serviços" com o que o contador passar.', falta; end if;
  select count(distinct z ->> 'codigo') into qtd_cod from jsonb_array_elements(its) z where (z ->> 'servico')::boolean;
  if qtd_cod > 1 then raise exception 'Este pedido tem serviços com códigos diferentes. A NFS-e Nacional leva um código por nota: separe em pedidos ou emita uma delas no painel do emissor.'; end if;
  select z into sv from jsonb_array_elements(its) z where (z ->> 'servico')::boolean limit 1;
  -- tomador (cliente)
  doc := ans_privado.so_numeros(d ->> 'documento');
  if cli is not null then select * into c from public.ans_clientes where id = cli; select * into cf from public.ans_clientes_fiscal where cliente_id = cli; end if;
  doc := coalesce(doc, ans_privado.so_numeros(c.documento));
  if doc is not null and not (ans_privado.cpf_ok(doc) or ans_privado.cnpj_ok(doc)) then raise exception 'Confira o CPF ou CNPJ do cliente: os números não batem.'; end if;
  dest := jsonb_build_object('documento', doc, 'nome', coalesce(nullif(btrim(coalesce(d ->> 'nome', '')), ''), c.nome),
    'logradouro', coalesce(nullif(btrim(coalesce(d ->> 'logradouro', '')), ''), cf.logradouro), 'numero', coalesce(nullif(btrim(coalesce(d ->> 'numero', '')), ''), cf.numero),
    'complemento', coalesce(nullif(btrim(coalesce(d ->> 'complemento', '')), ''), cf.complemento), 'bairro', coalesce(nullif(btrim(coalesce(d ->> 'bairro', '')), ''), cf.bairro),
    'municipio', coalesce(nullif(btrim(coalesce(d ->> 'municipio', '')), ''), cf.municipio), 'municipio_ibge', coalesce(ans_privado.so_numeros(d ->> 'municipio_ibge'), cf.municipio_ibge),
    'uf', upper(coalesce(nullif(btrim(coalesce(d ->> 'uf', '')), ''), cf.uf)), 'cep', coalesce(ans_privado.so_numeros(d ->> 'cep'), cf.cep),
    'email', coalesce(nullif(btrim(coalesce(d ->> 'email', '')), ''), cf.email, c.email), 'telefone', coalesce(ans_privado.so_numeros(d ->> 'telefone'), ans_privado.so_numeros(c.telefone)));
  if dest ->> 'municipio_ibge' is not null and dest ->> 'municipio_ibge' !~ '^[0-9]{7}$' then raise exception 'Confira o código da cidade do cliente no IBGE: são 7 números.'; end if;
  if dest ->> 'cep' is not null and dest ->> 'cep' !~ '^[0-9]{8}$' then raise exception 'Confira o CEP do cliente: são 8 números.'; end if;
  if length(doc) = 14 and (dest ->> 'nome' is null or dest ->> 'logradouro' is null or dest ->> 'bairro' is null or dest ->> 'cep' is null or dest ->> 'municipio_ibge' is null) then
    raise exception 'Cliente empresa (CNPJ): a NFS-e precisa da razão social e do endereço completo: rua, número, bairro, CEP e o código da cidade no IBGE.'; end if;
  if doc is null and dest ->> 'logradouro' is not null then dest := dest - 'logradouro' - 'numero' - 'complemento' - 'bairro' - 'cep' - 'municipio_ibge'; end if; -- sem documento o tomador não vai na nota
  if dest ->> 'logradouro' is not null and (dest ->> 'cep' is null or dest ->> 'municipio_ibge' is null) then raise exception 'Endereço do cliente incompleto: falta o CEP ou o código da cidade no IBGE.'; end if;
  -- retenção do ISS: a regra do cadastro (o contador informa) vale para cliente empresa; quem emite pode confirmar ou tirar na hora
  ret := case when d ? 'iss_retido' then coalesce((d ->> 'iss_retido')::boolean, false) else coalesce((sv ->> 'retem_pj')::boolean, false) and coalesce(length(doc), 0) = 14 end;
  if ret and length(coalesce(doc, '')) <> 14 then raise exception 'Só cliente empresa (CNPJ) retém o ISS.'; end if;
  if ret and (sv ->> 'aliquota') is null then raise exception 'ISS retido pelo cliente precisa da alíquota. Preencha a alíquota (o contador informa) nos dados fiscais do serviço.'; end if;
  dest := jsonb_strip_nulls(dest || jsonb_build_object('iss_retido', ret));
  if cli is not null and doc is not null and dest ->> 'logradouro' is not null then
    insert into public.ans_clientes_fiscal as t (cliente_id, espaco, logradouro, numero, complemento, bairro, municipio, municipio_ibge, uf, cep, email)
    values (cli, e, left(dest ->> 'logradouro', 60), left(dest ->> 'numero', 10), left(dest ->> 'complemento', 60), left(dest ->> 'bairro', 60), left(dest ->> 'municipio', 60), dest ->> 'municipio_ibge', nullif(dest ->> 'uf', ''), dest ->> 'cep', left(dest ->> 'email', 160))
    on conflict (cliente_id) do update set logradouro = excluded.logradouro, numero = excluded.numero, complemento = excluded.complemento, bairro = excluded.bairro, municipio = coalesce(excluded.municipio, t.municipio),
      municipio_ibge = excluded.municipio_ibge, uf = coalesce(excluded.uf, t.uf), cep = excluded.cep, email = coalesce(excluded.email, t.email), atualizado = now();
  end if;
  valor := case when p_pedido is not null then v.total else l.valor end;
  insert into public.ans_fiscal_notas (id, espaco, pedido_id, lancamento_id, contrato_id, competencia, tipo, ambiente, provedor, ref, destinatario, valor)
  values (nid, e, p_pedido, p_lancamento, case when p_pedido is not null then v.contrato_id else k.id end, comp, 'nfse', f.ambiente, f.provedor, replace(nid::text, '-', ''), dest, valor) returning * into n;
  return jsonb_build_object('nota', jsonb_build_object('id', n.id, 'ref', n.ref, 'tipo', 'nfse', 'ambiente', n.ambiente, 'provedor', n.provedor, 'espaco', n.espaco),
    'emitente', jsonb_build_object('cnpj', f.cnpj, 'im', f.im, 'uf', f.uf, 'municipio_ibge', f.municipio_ibge, 'nfse_simples', f.nfse_simples, 'regime', f.regime),
    'servico', jsonb_build_object('codigo', sv ->> 'codigo', 'codigo_municipal', sv ->> 'codigo_municipal', 'aliquota', (sv ->> 'aliquota')::numeric, 'nbs', sv ->> 'nbs', 'retido', ret, 'descricao', descr, 'competencia', comp),
    'pedido', ped, 'itens', its, 'destinatario', dest);
end $$;

-- a nota de produto manda a NFS-e para a função acima e ganha a mensagem nova para o pedido só de serviço
create or replace function public.ans_nota_preparar(p_pedido uuid, p_tipo text, p_dest jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; f public.ans_fiscal; c public.ans_clientes; cf public.ans_clientes_fiscal; tk text; n public.ans_fiscal_notas; nid uuid := gen_random_uuid(); faltam text; fora text; its jsonb; pags jsonb; d jsonb := coalesce(p_dest, '{}'); doc text; dest jsonb; ie text; ind int;
begin
  if p_tipo = 'nfse' then return public.ans_nfse_preparar(p_pedido, null, p_dest); end if;
  select * into v from public.ans_pedidos where id = p_pedido for update;
  if not found or not nexo_privado.sou_membro(v.espaco) or not ans_privado.vejo_pedido(v.id) then raise exception 'Venda não encontrada.'; end if;
  perform ans_privado.exige(v.espaco);
  if not ans_privado.emite_nota(v.espaco) then raise exception 'O seu cargo não permite emitir nota. Peça para quem vende ou para o administrador.'; end if;
  if p_tipo is null or p_tipo not in ('nfce','nfe') then raise exception 'Escolha NFC-e (cupom) ou NF-e.'; end if;
  select * into f from public.ans_fiscal where espaco = v.espaco;
  if f.espaco is null or f.cnpj is null or f.uf is null then raise exception 'Ligue o emissor da empresa primeiro: Administração, Nota fiscal.'; end if;
  select case f.ambiente when 'producao' then s.token_producao else s.token_homologacao end into tk from ans_privado.fiscal_segredo s where s.espaco = v.espaco;
  if tk is null then raise exception 'Falta o token do emissor (%). Quem cola é o administrador, em Administração, Nota fiscal.', case f.ambiente when 'producao' then 'produção' else 'homologação' end; end if;
  if (p_tipo = 'nfce' and not f.nfce) or (p_tipo = 'nfe' and not f.nfe) then raise exception 'A empresa desligou este tipo de nota na configuração fiscal.'; end if;
  if v.etapa in ('orcamento','cancelado') then raise exception 'Só dá para emitir nota de venda fechada (não de orçamento nem de venda cancelada).'; end if;
  if v.trava is not null then raise exception 'Esta venda espera liberação de desconto. Libere antes de emitir a nota.'; end if;
  select * into n from public.ans_fiscal_notas where pedido_id = v.id and tipo in ('nfce','nfe') and situacao in ('pendente','autorizada') limit 1;
  if found then raise exception '%', case n.situacao when 'autorizada' then format('Esta venda já tem nota autorizada (número %s).', n.numero) else 'Esta venda já tem uma nota esperando a resposta do emissor. Toque em "Atualizar situação".' end; end if;
  select string_agg(x.descricao, ', ' order by x.ordem) into fora from public.ans_pedido_itens x where x.pedido_id = v.id and x.item_id is null;
  if fora is not null then raise exception 'Item fora do cadastro não tem dados fiscais: %. Cadastre o produto e refaça a venda para emitir a nota.', fora; end if;
  select string_agg(i.nome, ', ' order by x.ordem) into faltam from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id
    where x.pedido_id = v.id and i.tipo = 'produto' and not exists (select 1 from public.ans_itens_fiscal t where t.item_id = i.id);
  if faltam is not null then raise exception 'Faltam os dados fiscais de: %. Preencha em "Dados fiscais dos produtos" (a regra vem do seu contador).', faltam; end if;
  if not exists (select 1 from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id where x.pedido_id = v.id and i.tipo = 'produto') then
    raise exception 'Esta venda só tem serviço. Use "Emitir nota de serviço" (NFS-e).'; end if;
  select jsonb_agg(jsonb_build_object('ordem', x.ordem, 'item_id', x.item_id, 'codigo', i.codigo, 'descricao', x.descricao, 'qtd', x.qtd, 'preco', x.preco, 'servico', i.tipo = 'servico',
    'ncm', t.ncm, 'cfop', t.cfop, 'csosn', t.csosn, 'origem', t.origem, 'unidade', t.unidade, 'cest', t.cest, 'gtin', t.gtin) order by x.ordem, x.id) into its
    from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id left join public.ans_itens_fiscal t on t.item_id = i.id where x.pedido_id = v.id;
  select coalesce(jsonb_agg(jsonb_build_object('forma', l.forma, 'valor', l.valor, 'pago', l.pago_em is not null) order by l.criado), '[]') into pags
    from public.ans_lancamentos l where l.pedido_id = v.id and l.tipo = 'entrada' and l.estorno_de is null and not exists (select 1 from public.ans_lancamentos e where e.estorno_de = l.id);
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

-- consultar e cancelar: a nota de mensalidade não tem pedido; NFS-e cancela pela gestão ou pelo financeiro (com a regra "cancelar")
create or replace function public.ans_nota_acesso(p_nota uuid, p_acao text, p_motivo text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.ans_fiscal_notas; f public.ans_fiscal; m text := btrim(p_motivo);
begin
  select * into n from public.ans_fiscal_notas where id = p_nota for update;
  if not found or not ans_privado.ve_nota(n.espaco) or not ans_privado.vejo_nota_de(n.pedido_id, n.lancamento_id) then raise exception 'Nota não encontrada.'; end if;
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

create or replace function public.ans_nota_resultado(p_nota uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.ans_fiscal_notas; s text := p ->> 'situacao';
begin
  select * into n from public.ans_fiscal_notas where id = p_nota for update; if not found then raise exception 'Nota não encontrada.'; end if;
  if s is null or s not in ('pendente','autorizada','rejeitada','cancelada') then raise exception 'Situação inválida.'; end if;
  if n.situacao = 'cancelada' and s <> 'cancelada' then raise exception 'Nota cancelada não volta.'; end if;
  if s = 'cancelada' and n.situacao <> 'autorizada' and n.situacao <> 'cancelada' then raise exception 'Só nota autorizada pode ser cancelada.'; end if;
  if n.situacao = 'autorizada' and s in ('pendente','rejeitada') then s := 'autorizada'; end if;
  update public.ans_fiscal_notas set situacao = s,
    numero = coalesce(nullif(p ->> 'numero', '')::int, numero), serie = coalesce(nullif(p ->> 'serie', '')::int, serie), chave = coalesce(nullif(p ->> 'chave', ''), chave), protocolo = coalesce(left(nullif(p ->> 'protocolo', ''), 30), protocolo),
    motivo = case when p ? 'motivo' then left(p ->> 'motivo', 2000) else motivo end, valor = coalesce(nullif(p ->> 'valor', '')::numeric, valor), enviado = coalesce(p -> 'enviado', enviado),
    xml_url = coalesce(nullif(p ->> 'xml_url', ''), xml_url), danfe_url = coalesce(nullif(p ->> 'danfe_url', ''), danfe_url), xml_cancelamento_url = coalesce(nullif(p ->> 'xml_cancelamento_url', ''), xml_cancelamento_url),
    codigo_verificacao = coalesce(left(nullif(p ->> 'codigo_verificacao', ''), 60), codigo_verificacao), url = coalesce(nullif(p ->> 'url', ''), url),
    cancel_motivo = coalesce(left(nullif(p ->> 'cancel_motivo', ''), 255), cancel_motivo),
    autorizada_em = case when s = 'autorizada' and autorizada_em is null then now() else autorizada_em end, cancelada_em = case when s = 'cancelada' and cancelada_em is null then now() else cancelada_em end, atualizado = now()
  where id = n.id returning * into n;
  return ans_privado.nota_json(n);
end $$;

-- ------------------------------------------------------------ 7. listas e arquivo do mês com a nota de mensalidade (sem pedido)
create or replace function public.ans_fiscal_notas_lista(p_espaco uuid, f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mes text := nullif(f ->> 'mes', ''); sit text := nullif(f ->> 'situacao', ''); tp text := nullif(f ->> 'tipo', ''); q text := nullif(btrim(coalesce(f ->> 'texto', '')), ''); amb text := nullif(f ->> 'ambiente', ''); nid uuid := nullif(f ->> 'id', '')::uuid; lan uuid := nullif(f ->> 'lancamento', '')::uuid;
  lim int := least(greatest(coalesce((f ->> 'limite')::int, 50), 1), 200); pul int := greatest(coalesce((f ->> 'pular')::int, 0), 0); r jsonb; v_ini timestamptz; v_fim timestamptz;
begin
  if not ans_privado.ve_nota(p_espaco) then raise exception 'O seu cargo não abre as notas fiscais.'; end if;
  if mes is not null then if mes !~ '^[0-9]{4}-[0-9]{2}$' then raise exception 'Mês inválido.'; end if; v_ini := (mes || '-01')::timestamp at time zone 'America/Sao_Paulo'; v_fim := ((mes || '-01')::date + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'; end if;
  with base as (select n.*, p.numero pnum, p.tipo ptipo, coalesce(c.nome, c2.nome) cnome, k.numero knum from public.ans_fiscal_notas n left join public.ans_pedidos p on p.id = n.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
      left join public.ans_lancamentos l on l.id = n.lancamento_id left join public.ans_clientes c2 on c2.id = l.cliente_id left join public.ans_contratos k on k.id = n.contrato_id
    where n.espaco = p_espaco and ans_privado.vejo_nota_de(n.pedido_id, n.lancamento_id) and (v_ini is null or (n.criado >= v_ini and n.criado < v_fim)) and (sit is null or n.situacao = sit) and (tp is null or n.tipo = tp) and (amb is null or n.ambiente = amb) and (nid is null or n.id = nid) and (lan is null or n.lancamento_id = lan)
      and (q is null or n.numero::text = q or p.numero::text = q or k.numero::text = q or coalesce(c.nome, c2.nome) ilike '%' || q || '%' or n.chave like '%' || q || '%' or n.destinatario ->> 'nome' ilike '%' || q || '%'))
  select jsonb_build_object('total', (select count(*) from base)::int,
    'soma', jsonb_build_object('autorizada', (select coalesce(sum(valor), 0) from base where situacao = 'autorizada'), 'qtd', (select coalesce(jsonb_object_agg(situacao, k), '{}') from (select situacao, count(*)::int k from base group by situacao) z)),
    'linhas', coalesce((select jsonb_agg((to_jsonb(b) - 'enviado' - 'pnum' - 'ptipo' - 'cnome' - 'knum') || jsonb_build_object('pedido_numero', b.pnum, 'pedido_tipo', b.ptipo, 'cliente', b.cnome, 'contrato_numero', b.knum) order by b.criado desc) from (select * from base order by criado desc, id limit lim offset pul) b), '[]')) into r;
  return r;
end $$;

create or replace function public.ans_fiscal_notas_de(p_espaco uuid, p_pedidos jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(ans_privado.nota_json(n) order by n.criado desc), '[]') from public.ans_fiscal_notas n
  where n.espaco = p_espaco and ans_privado.ve_nota(p_espaco) and n.pedido_id in (select v::uuid from jsonb_array_elements_text(case when jsonb_typeof(p_pedidos) = 'array' and jsonb_array_length(p_pedidos) <= 300 then p_pedidos else '[]' end) v)
    and ans_privado.vejo_pedido(n.pedido_id) $$;

create or replace function public.ans_fiscal_mes(p_espaco uuid, p_mes text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_ini timestamptz; v_fim timestamptz; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not (ans_privado.pode(p_espaco, 'financeiro') or ans_privado.pode(p_espaco, 'admin')) then raise exception 'O arquivo do mês é para o financeiro e a administração.'; end if;
  if p_mes is null or p_mes !~ '^[0-9]{4}-[0-9]{2}$' then raise exception 'Escolha o mês.'; end if;
  v_ini := (p_mes || '-01')::timestamp at time zone 'America/Sao_Paulo'; v_fim := ((p_mes || '-01')::date + interval '1 month')::timestamp at time zone 'America/Sao_Paulo';
  with base as (select n.*, p.numero pnum, coalesce(c.nome, c2.nome) cnome, k.numero knum from public.ans_fiscal_notas n left join public.ans_pedidos p on p.id = n.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
      left join public.ans_lancamentos l on l.id = n.lancamento_id left join public.ans_clientes c2 on c2.id = l.cliente_id left join public.ans_contratos k on k.id = n.contrato_id
    where n.espaco = p_espaco and n.criado >= v_ini and n.criado < v_fim and ans_privado.vejo_nota_de(n.pedido_id, n.lancamento_id))
  select jsonb_build_object('mes', p_mes, 'cnpj', (select cnpj from public.ans_fiscal where espaco = p_espaco), 'fechado', v_fim <= now(),
    'resumo', coalesce((select jsonb_agg(jsonb_build_object('tipo', tipo, 'ambiente', ambiente, 'situacao', situacao, 'qtd', k, 'valor', v) order by tipo, ambiente, situacao) from (select tipo, ambiente, situacao, count(*)::int k, sum(valor) v from base group by tipo, ambiente, situacao) z), '[]'),
    'linhas', coalesce((select jsonb_agg(jsonb_build_object('tipo', tipo, 'ambiente', ambiente, 'situacao', situacao, 'numero', numero, 'serie', serie, 'chave', chave, 'valor', valor, 'criado', criado, 'autorizada_em', autorizada_em, 'cancelada_em', cancelada_em,
      'pedido', pnum, 'contrato', knum, 'cliente', coalesce(destinatario ->> 'nome', cnome), 'documento', destinatario ->> 'documento', 'xml_url', xml_url, 'xml_cancelamento_url', xml_cancelamento_url, 'motivo', motivo, 'codigo_verificacao', codigo_verificacao) order by criado) from (select * from base order by criado limit 20000) b), '[]')) into r;
  return r;
end $$;

-- ------------------------------------------------------------ 8. mensalidades dos contratos do mês, com a nota de cada uma (lote do fim do mês)
create or replace function public.ans_nfse_mes(p_espaco uuid, p_mes text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ini date; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.emite_nfse_mensal(p_espaco) then raise exception 'As notas das mensalidades são para o financeiro e a administração.'; end if;
  if p_mes is null or p_mes !~ '^[0-9]{4}-[0-9]{2}$' then raise exception 'Escolha o mês.'; end if;
  ini := (p_mes || '-01')::date;
  with base as (select l.id, l.descricao, l.valor, l.vencimento, l.competencia, l.pago_em, l.cliente_id, c.nome cliente, k.id contrato_id, k.numero contrato, k.titulo,
      (select ans_privado.nota_json(n) from public.ans_fiscal_notas n where n.lancamento_id = l.id order by (n.situacao in ('pendente','autorizada')) desc, n.criado desc limit 1) nota
    from public.ans_lancamentos l join public.ans_contratos k on k.espaco = l.espaco and k.fixo_id = l.fixo_id left join public.ans_clientes c on c.id = l.cliente_id
    where l.espaco = p_espaco and l.fixo_id is not null and l.tipo = 'entrada' and l.estorno_de is null and not exists (select 1 from public.ans_lancamentos e where e.estorno_de = l.id)
      and coalesce(l.competencia, l.vencimento) >= ini and coalesce(l.competencia, l.vencimento) < (ini + interval '1 month')::date and ans_privado.vejo_lanc(l.id))
  select jsonb_build_object('mes', p_mes, 'total', (select count(*) from base)::int, 'valor', (select coalesce(sum(valor), 0) from base),
    'sem_nota', (select count(*) from base where nota is null or nota ->> 'situacao' in ('rejeitada','cancelada'))::int,
    'linhas', coalesce((select jsonb_agg(to_jsonb(b) order by b.contrato) from (select * from base order by contrato limit 2000) b), '[]')) into r;
  return r;
end $$;

-- ------------------------------------------------------------ 9. permissões das funções novas e trocadas
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e, p.proname n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_fiscal_estado','ans_fiscal_salvar','ans_fiscal_servicos','ans_fiscal_servicos_salvar','ans_nfse_preparar','ans_nota_preparar','ans_nota_acesso','ans_nota_resultado','ans_fiscal_notas_lista','ans_fiscal_notas_de','ans_fiscal_mes','ans_nfse_mes'))
       or (ns.nspname = 'ans_privado' and p.proname in ('vejo_lanc','vejo_nota_de','emite_nfse_mensal','cuida_servico_fiscal','nota_json')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' and f.n <> 'ans_nota_resultado' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then execute 'grant execute on function public.ans_nota_resultado(uuid, jsonb) to service_role'; end if;
end $$;
-- a política de leitura das notas chama estas
grant execute on function ans_privado.vejo_nota_de(uuid, uuid), ans_privado.vejo_lanc(uuid) to authenticated;

-- ============================================================ 12c · NFS-e MUNICIPAL (prefeitura com sistema próprio, fora do padrão nacional) pelo Focus NFe da empresa (21/12/2026)
-- Idempotente: roda em cima do 12 e do 12b já aplicados (add column if not exists, create or replace). Este bloco está no fim do 12-fiscal.sql
-- e também sozinho em banco/12c-nfse-municipal.sql (só ele vai para a produção). Manter os três iguais.
-- O modo da empresa (nfse_padrao) agora escolhe a rota em vez de bloquear: 'nacional' = /v2/nfsen do Focus; 'municipal' = /v2/nfse (layout da prefeitura).
-- Regra da casa: item da lista de serviços (LC 116), código tributário do município, CNAE, alíquota, natureza da operação e retenção vêm do contador.
-- Login e senha do portal da prefeitura, série e número do RPS ficam no painel do Focus (o emissor numera o RPS sozinho); o Anshar não guarda senha de prefeitura.
-- Junto (pedido do coordenador, pesquisa-2/contingencia-nfce.md, opção A): NFC-e que o Focus emitiu em contingência quando a SEFAZ caiu fica marcada na nota
-- (contingencia_offline / contingencia_offline_efetivada da resposta do Focus), com contagem no estado para avisar perto do prazo de transmissão.

-- ------------------------------------------------------------ 1. empresa: dados da NFS-e da prefeitura
alter table public.ans_fiscal add column if not exists nfse_item_lista text check (nfse_item_lista ~ '^[0-9A-Za-z.-]{1,10}$');               -- item da lista de serviços (LC 116), ex.: 14.01
alter table public.ans_fiscal add column if not exists nfse_codigo_tributario text check (nfse_codigo_tributario ~ '^[0-9A-Za-z./-]{1,20}$'); -- código tributário do município (tabela da prefeitura)
alter table public.ans_fiscal add column if not exists nfse_cnae text check (nfse_cnae ~ '^[0-9]{7}$');
alter table public.ans_fiscal add column if not exists nfse_natureza text not null default '1' check (nfse_natureza in ('1','2','3','4','5','6'));
alter table public.ans_fiscal add column if not exists nfse_regime_especial text check (nfse_regime_especial in ('1','2','3','4','5','6')); -- em branco = pelo enquadramento (MEI 5, ME/EPP 6)
alter table public.ans_fiscal add column if not exists nfse_cidade jsonb; -- o que a prefeitura exige, lido do emissor (GET /v2/municipios/{ibge})

-- dados de cada serviço para a prefeitura (em branco = padrão da empresa)
alter table public.ans_itens_servico_fiscal add column if not exists item_lista text check (item_lista ~ '^[0-9A-Za-z.-]{1,10}$');
alter table public.ans_itens_servico_fiscal add column if not exists codigo_tributario text check (codigo_tributario ~ '^[0-9A-Za-z./-]{1,20}$');
alter table public.ans_itens_servico_fiscal add column if not exists cnae text check (cnae ~ '^[0-9]{7}$');

-- a nota guarda por qual rota saiu: consultar e cancelar vão pela mesma, mesmo que a empresa mude o modo depois
alter table public.ans_fiscal_notas add column if not exists rota text check (rota in ('nfsen','nfse'));
update public.ans_fiscal_notas set rota = 'nfsen' where tipo = 'nfse' and rota is null;

-- NFC-e emitida em contingência pelo emissor (SEFAZ fora): o emissor transmite depois; o Anshar só mostra e avisa
alter table public.ans_fiscal_notas add column if not exists contingencia boolean not null default false;
alter table public.ans_fiscal_notas add column if not exists contingencia_efetivada boolean;
create index if not exists ans_fiscal_notas_conting on public.ans_fiscal_notas (espaco, autorizada_em) where contingencia and contingencia_efetivada is not true and situacao = 'autorizada';

-- ------------------------------------------------------------ 2. estado e salvar: o modo escolhe a rota
create or replace function public.ans_fiscal_estado(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.ans_fiscal; s ans_privado.fiscal_segredo; adm boolean := ans_privado.pode(p_espaco, 'admin'); tk text; mun boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  select * into f from public.ans_fiscal where espaco = p_espaco; select * into s from ans_privado.fiscal_segredo where espaco = p_espaco;
  tk := case coalesce(f.ambiente, 'homologacao') when 'producao' then s.token_producao else s.token_homologacao end;
  mun := coalesce(f.nfse_padrao, 'nacional') = 'municipal';
  return jsonb_build_object(
    'configurado', f.espaco is not null, 'provedor', coalesce(f.provedor, 'focus'), 'ambiente', coalesce(f.ambiente, 'homologacao'), 'regime', 'simples',
    'cnpj', f.cnpj, 'ie', f.ie, 'im', f.im, 'razao', f.razao, 'uf', f.uf, 'nfce', coalesce(f.nfce, true), 'nfe', coalesce(f.nfe, true),
    'serie_nfce', coalesce(f.serie_nfce, 1), 'serie_nfe', coalesce(f.serie_nfe, 1), 'natureza', coalesce(f.natureza, 'Venda de mercadoria'), 'pis_cofins', coalesce(f.pis_cofins, '49'), 'csc_id', f.csc_id,
    'nfse', coalesce(f.nfse, false), 'municipio_ibge', f.municipio_ibge, 'nfse_padrao', coalesce(f.nfse_padrao, 'nacional'), 'nfse_simples', coalesce(f.nfse_simples, '3'),
    'nfse_codigo', f.nfse_codigo, 'nfse_codigo_municipal', f.nfse_codigo_municipal, 'nfse_aliquota', f.nfse_aliquota, 'nfse_retem_pj', coalesce(f.nfse_retem_pj, false),
    'nfse_item_lista', f.nfse_item_lista, 'nfse_codigo_tributario', f.nfse_codigo_tributario, 'nfse_cnae', f.nfse_cnae, 'nfse_natureza', coalesce(f.nfse_natureza, '1'),
    'nfse_regime_especial', f.nfse_regime_especial, 'nfse_cidade', case when f.nfse_cidade ->> 'codigo' = f.municipio_ibge then f.nfse_cidade end,
    'nfse_rota', case when mun then 'nfse' else 'nfsen' end,
    'token_homologacao', s.token_homologacao is not null, 'token_producao', s.token_producao is not null, 'csc', s.csc is not null,
    'token_fim', case when adm and tk is not null then right(tk, 4) end,
    'ligado', f.cnpj is not null and f.uf is not null and tk is not null,
    'nfse_ligada', f.cnpj is not null and f.uf is not null and tk is not null and coalesce(f.nfse, false) and f.municipio_ibge is not null and (not mun or f.im is not null),
    'testou', exists (select 1 from public.ans_fiscal_notas n where n.espaco = p_espaco and n.ambiente = 'homologacao' and n.situacao in ('autorizada','cancelada')),
    'contingencia_pendente', case when ans_privado.ve_nota(p_espaco) then (select count(*) from public.ans_fiscal_notas n where n.espaco = p_espaco and n.contingencia and n.contingencia_efetivada is not true and n.situacao = 'autorizada')::int else 0 end,
    'contingencia_perto', case when ans_privado.ve_nota(p_espaco) then (select count(*) from public.ans_fiscal_notas n where n.espaco = p_espaco and n.contingencia and n.contingencia_efetivada is not true and n.situacao = 'autorizada'
      and coalesce(n.autorizada_em, n.criado) < now() - interval '20 hours')::int else 0 end,
    'sem_fiscal', (select count(*) from public.ans_itens i where i.espaco = p_espaco and i.tipo = 'produto' and i.ativo and not exists (select 1 from public.ans_itens_fiscal x where x.item_id = i.id))::int,
    'servico_sem_codigo', case when (case when mun then f.nfse_item_lista else f.nfse_codigo end) is null then (select count(*) from public.ans_itens i where i.espaco = p_espaco and i.tipo = 'servico' and i.ativo
      and not exists (select 1 from public.ans_itens_servico_fiscal x where x.item_id = i.id and (case when mun then x.item_lista else x.codigo end) is not null))::int else 0 end,
    'pode', jsonb_build_object('config', adm, 'emitir', ans_privado.emite_nota(p_espaco), 'cancelar', ans_privado.pode(p_espaco, 'gestao') and ans_privado.acao(p_espaco, 'cancelar'),
      'produtos', ans_privado.pode(p_espaco, 'estoque') or adm, 'ver', ans_privado.ve_nota(p_espaco), 'arquivo', ans_privado.pode(p_espaco, 'financeiro') or adm,
      'servicos', ans_privado.cuida_servico_fiscal(p_espaco), 'mensal', ans_privado.emite_nfse_mensal(p_espaco)));
end $$;

create or replace function public.ans_fiscal_salvar(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text := ans_privado.so_numeros(p ->> 'cnpj'); ie text := upper(nullif(btrim(coalesce(p ->> 'ie', '')), '')); amb text := coalesce(p ->> 'ambiente', 'homologacao'); uf text := upper(nullif(btrim(coalesce(p ->> 'uf', '')), ''));
  vende boolean := coalesce((p ->> 'nfce')::boolean, true) or coalesce((p ->> 'nfe')::boolean, true); f0 public.ans_fiscal; im text := nullif(btrim(coalesce(p ->> 'im', '')), '');
  ns boolean; mun text; pad text; sim text; cod text; codm text; ali numeric; ret boolean; il text; ct text; cn text; nat text; reg text; cid jsonb;
begin
  perform ans_privado.exige(p_espaco, 'admin');
  select * into f0 from public.ans_fiscal where espaco = p_espaco;
  -- a parte de serviço: o que não veio fica como estava
  ns := coalesce((p ->> 'nfse')::boolean, f0.nfse, false);
  mun := case when p ? 'municipio_ibge' then ans_privado.so_numeros(p ->> 'municipio_ibge') else f0.municipio_ibge end;
  pad := coalesce(nullif(p ->> 'nfse_padrao', ''), f0.nfse_padrao, 'nacional'); sim := coalesce(nullif(p ->> 'nfse_simples', ''), f0.nfse_simples, '3');
  cod := case when p ? 'nfse_codigo' then ans_privado.so_numeros(p ->> 'nfse_codigo') else f0.nfse_codigo end;
  codm := case when p ? 'nfse_codigo_municipal' then nullif(btrim(coalesce(p ->> 'nfse_codigo_municipal', '')), '') else f0.nfse_codigo_municipal end;
  ali := case when p ? 'nfse_aliquota' then nullif(replace(coalesce(p ->> 'nfse_aliquota', ''), ',', '.'), '')::numeric else f0.nfse_aliquota end;
  ret := coalesce((p ->> 'nfse_retem_pj')::boolean, f0.nfse_retem_pj, false);
  il := case when p ? 'nfse_item_lista' then nullif(btrim(coalesce(p ->> 'nfse_item_lista', '')), '') else f0.nfse_item_lista end;
  ct := case when p ? 'nfse_codigo_tributario' then nullif(btrim(coalesce(p ->> 'nfse_codigo_tributario', '')), '') else f0.nfse_codigo_tributario end;
  cn := case when p ? 'nfse_cnae' then ans_privado.so_numeros(p ->> 'nfse_cnae') else f0.nfse_cnae end;
  nat := coalesce(nullif(p ->> 'nfse_natureza', ''), f0.nfse_natureza, '1');
  reg := case when p ? 'nfse_regime_especial' then nullif(p ->> 'nfse_regime_especial', '') else f0.nfse_regime_especial end;
  cid := case when mun is not distinct from f0.municipio_ibge then f0.nfse_cidade end; -- trocou a cidade: o que a prefeitura exige precisa ser consultado de novo
  if coalesce(p ->> 'regime', 'simples') <> 'simples' then raise exception 'Nesta etapa o Anshar emite nota só para empresa do Simples Nacional.'; end if;
  if c is not null and not ans_privado.cnpj_ok(c) then raise exception 'Confira o CNPJ: os números não batem.'; end if;
  if ie is not null and ie <> 'ISENTO' then ie := ans_privado.so_numeros(ie); end if;
  if ie is not null and ie !~ '^([0-9]{2,14}|ISENTO)$' then raise exception 'Confira a inscrição estadual: só números, ou ISENTO.'; end if;
  if uf is not null and uf not in ('AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO') then raise exception 'Escolha o estado da empresa.'; end if;
  if amb not in ('homologacao','producao') then raise exception 'Ambiente inválido.'; end if;
  if mun is not null and mun !~ '^[0-9]{7}$' then raise exception 'Confira o código da cidade no IBGE: são 7 números.'; end if;
  if pad not in ('nacional','municipal') then raise exception 'Escolha se a sua cidade está no padrão nacional da NFS-e ou no sistema da prefeitura.'; end if;
  if sim not in ('2','3') then raise exception 'Escolha MEI ou Microempresa/EPP.'; end if;
  if cod is not null and cod !~ '^[0-9]{6}$' then raise exception 'Confira o código do serviço (tributação nacional): são 6 números, o contador informa.'; end if;
  if codm is not null and codm !~ '^[0-9A-Za-z]{1,3}$' then raise exception 'Confira o código municipal do serviço: até 3 letras ou números.'; end if;
  if ali is not null and ali not between 0 and 5 then raise exception 'A alíquota do ISS vai de 0 a 5%%. Confira com o contador.'; end if;
  if il is not null and il !~ '^[0-9A-Za-z.-]{1,10}$' then raise exception 'Confira o item da lista de serviços: até 10 números e pontos (ex.: 14.01), o contador informa.'; end if;
  if ct is not null and ct !~ '^[0-9A-Za-z./-]{1,20}$' then raise exception 'Confira o código tributário do município: até 20 letras, números, pontos ou traços.'; end if;
  if cn is not null and cn !~ '^[0-9]{7}$' then raise exception 'Confira o CNAE: são 7 números.'; end if;
  if nat not in ('1','2','3','4','5','6') then raise exception 'Escolha a natureza da operação da NFS-e.'; end if;
  if reg is not null and reg not in ('1','2','3','4','5','6') then raise exception 'Escolha o regime especial de tributação da NFS-e.'; end if;
  if ns and mun is null then raise exception 'Para a nota de serviço, informe o código da sua cidade no IBGE.'; end if;
  if ns and pad = 'municipal' and im is null then raise exception 'A NFS-e da prefeitura pede a inscrição municipal da empresa. Preencha em "Dados fiscais da empresa".'; end if;
  if amb = 'producao' then
    if c is null or uf is null or (vende and ie is null) then raise exception 'Para emitir de verdade, preencha CNPJ, inscrição estadual e estado.'; end if;
    if not exists (select 1 from ans_privado.fiscal_segredo where espaco = p_espaco and token_producao is not null) then raise exception 'Cole o token de produção do seu emissor antes de passar para produção.'; end if;
    if not exists (select 1 from public.ans_fiscal_notas where espaco = p_espaco and ambiente = 'homologacao' and situacao in ('autorizada','cancelada')) then raise exception 'Antes de emitir de verdade, emita pelo menos uma nota de teste (homologação) e confira com o seu contador.'; end if;
  end if;
  insert into public.ans_fiscal as f (espaco, ambiente, cnpj, ie, im, razao, uf, nfce, nfe, serie_nfce, serie_nfe, natureza, pis_cofins, csc_id, por, atualizado,
    nfse, municipio_ibge, nfse_padrao, nfse_simples, nfse_codigo, nfse_codigo_municipal, nfse_aliquota, nfse_retem_pj, nfse_item_lista, nfse_codigo_tributario, nfse_cnae, nfse_natureza, nfse_regime_especial, nfse_cidade)
  values (p_espaco, amb, c, ie, im, nullif(btrim(coalesce(p ->> 'razao', '')), ''), uf, coalesce((p ->> 'nfce')::boolean, true), coalesce((p ->> 'nfe')::boolean, true),
    coalesce((p ->> 'serie_nfce')::int, 1), coalesce((p ->> 'serie_nfe')::int, 1), coalesce(nullif(btrim(coalesce(p ->> 'natureza', '')), ''), 'Venda de mercadoria'),
    coalesce(nullif(btrim(coalesce(p ->> 'pis_cofins', '')), ''), '49'), ans_privado.so_numeros(p ->> 'csc_id'), auth.uid(), now(), ns, mun, pad, sim, cod, codm, ali, ret, il, ct, cn, nat, reg, cid)
  on conflict (espaco) do update set ambiente = excluded.ambiente, cnpj = excluded.cnpj, ie = excluded.ie, im = excluded.im, razao = excluded.razao, uf = excluded.uf, nfce = excluded.nfce, nfe = excluded.nfe,
    serie_nfce = excluded.serie_nfce, serie_nfe = excluded.serie_nfe, natureza = excluded.natureza, pis_cofins = excluded.pis_cofins, csc_id = excluded.csc_id, por = excluded.por, atualizado = now(),
    nfse = excluded.nfse, municipio_ibge = excluded.municipio_ibge, nfse_padrao = excluded.nfse_padrao, nfse_simples = excluded.nfse_simples, nfse_codigo = excluded.nfse_codigo,
    nfse_codigo_municipal = excluded.nfse_codigo_municipal, nfse_aliquota = excluded.nfse_aliquota, nfse_retem_pj = excluded.nfse_retem_pj, nfse_item_lista = excluded.nfse_item_lista,
    nfse_codigo_tributario = excluded.nfse_codigo_tributario, nfse_cnae = excluded.nfse_cnae, nfse_natureza = excluded.nfse_natureza, nfse_regime_especial = excluded.nfse_regime_especial, nfse_cidade = excluded.nfse_cidade;
  return public.ans_fiscal_estado(p_espaco);
end $$;

-- o que a prefeitura da empresa exige, como o emissor informa (a função anshar-fiscal consulta o Focus e chama esta). Só o administrador; só campos conhecidos.
create or replace function public.ans_fiscal_cidade_salvar(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare f public.ans_fiscal; b text[] := array['habilitada','certificado','homologacao','cancelamento','exige_endereco','exige_documento','exige_cnae','exige_item_lista','exige_codigo_tributario']; k text; c jsonb;
begin
  perform ans_privado.exige(p_espaco, 'admin');
  select * into f from public.ans_fiscal where espaco = p_espaco;
  if f.municipio_ibge is null then raise exception 'Salve primeiro o código da cidade da empresa no IBGE.'; end if;
  if ans_privado.so_numeros(p ->> 'codigo') is distinct from f.municipio_ibge then raise exception 'A cidade consultada não é a da empresa.'; end if;
  c := jsonb_build_object('codigo', f.municipio_ibge, 'nome', left(p ->> 'nome', 80), 'uf', left(p ->> 'uf', 2), 'status', left(p ->> 'status', 30), 'provedor', left(p ->> 'provedor', 80),
    'previsao', case when p ->> 'previsao' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then left(p ->> 'previsao', 10) end, 'simulada', coalesce((p ->> 'simulada')::boolean, false), 'consultado', now());
  foreach k in array b loop c := c || jsonb_build_object(k, case when jsonb_typeof(p -> k) = 'boolean' then p -> k else 'null'::jsonb end); end loop;
  update public.ans_fiscal set nfse_cidade = c, atualizado = now() where espaco = p_espaco;
  return public.ans_fiscal_estado(p_espaco);
end $$;

-- ------------------------------------------------------------ 3. dados fiscais dos serviços com os campos da prefeitura
create or replace function public.ans_fiscal_servicos(p_espaco uuid, f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := nullif(btrim(coalesce(f ->> 'texto', '')), ''); lim int := least(greatest(coalesce((f ->> 'limite')::int, 100), 1), 300); pul int := greatest(coalesce((f ->> 'pular')::int, 0), 0); r jsonb;
begin
  if not ans_privado.cuida_servico_fiscal(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  with base as (select i.id, i.nome, i.codigo cod_item, i.categoria, i.preco, x.codigo, x.codigo_municipal, x.aliquota, x.retem_pj, x.nbs, x.item_lista, x.codigo_tributario, x.cnae, x.item_id is not null tem
    from public.ans_itens i left join public.ans_itens_servico_fiscal x on x.item_id = i.id
    where i.espaco = p_espaco and i.tipo = 'servico' and i.ativo and (q is null or i.nome ilike '%' || q || '%' or i.codigo ilike '%' || q || '%' or x.codigo like q || '%' or x.item_lista like q || '%' or i.categoria ilike '%' || q || '%'))
  select jsonb_build_object('total', (select count(*) from base)::int,
    'padrao', (select jsonb_build_object('codigo', nfse_codigo, 'codigo_municipal', nfse_codigo_municipal, 'aliquota', nfse_aliquota, 'retem_pj', nfse_retem_pj,
      'item_lista', nfse_item_lista, 'codigo_tributario', nfse_codigo_tributario, 'cnae', nfse_cnae, 'modo', coalesce(nfse_padrao, 'nacional')) from public.ans_fiscal where espaco = p_espaco),
    'linhas', coalesce((select jsonb_agg(to_jsonb(b) order by b.nome) from (select * from base order by nome, id limit lim offset pul) b), '[]')) into r;
  return r;
end $$;

-- cada linha manda só os campos que a tela mostra; o que não veio fica como estava
create or replace function public.ans_fiscal_servicos_salvar(p_espaco uuid, p_linhas jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare x jsonb; nm text; n int := 0; o public.ans_itens_servico_fiscal; cod text; codm text; ali numeric; nbs text; ret boolean; il text; ct text; cn text;
begin
  perform ans_privado.exige(p_espaco);
  if not ans_privado.cuida_servico_fiscal(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) not between 1 and 500 then raise exception 'Escolha de 1 a 500 serviços.'; end if;
  for x in select * from jsonb_array_elements(p_linhas) loop
    select i.nome into nm from public.ans_itens i where i.id = (x ->> 'item_id')::uuid and i.espaco = p_espaco and i.tipo = 'servico';
    if nm is null then raise exception 'Serviço não encontrado.'; end if;
    o := null; select * into o from public.ans_itens_servico_fiscal where item_id = (x ->> 'item_id')::uuid;
    cod := case when x ? 'codigo' then ans_privado.so_numeros(x ->> 'codigo') else o.codigo end;
    codm := case when x ? 'codigo_municipal' then nullif(btrim(coalesce(x ->> 'codigo_municipal', '')), '') else o.codigo_municipal end;
    nbs := case when x ? 'nbs' then ans_privado.so_numeros(x ->> 'nbs') else o.nbs end;
    ali := case when x ? 'aliquota' then nullif(replace(coalesce(x ->> 'aliquota', ''), ',', '.'), '')::numeric else o.aliquota end;
    ret := case when x ? 'retem_pj' then nullif(x ->> 'retem_pj', '')::boolean else o.retem_pj end;
    il := case when x ? 'item_lista' then nullif(btrim(coalesce(x ->> 'item_lista', '')), '') else o.item_lista end;
    ct := case when x ? 'codigo_tributario' then nullif(btrim(coalesce(x ->> 'codigo_tributario', '')), '') else o.codigo_tributario end;
    cn := case when x ? 'cnae' then ans_privado.so_numeros(x ->> 'cnae') else o.cnae end;
    if cod is not null and cod !~ '^[0-9]{6}$' then raise exception 'Confira o código de "%": são 6 números (código de tributação nacional, o contador informa).', nm; end if;
    if codm is not null and codm !~ '^[0-9A-Za-z]{1,3}$' then raise exception 'Confira o código municipal de "%": até 3 letras ou números.', nm; end if;
    if ali is not null and ali not between 0 and 5 then raise exception 'A alíquota do ISS de "%" vai de 0 a 5%%.', nm; end if;
    if nbs is not null and nbs !~ '^[0-9]{9}$' then raise exception 'Confira o NBS de "%": são 9 números.', nm; end if;
    if il is not null and il !~ '^[0-9A-Za-z.-]{1,10}$' then raise exception 'Confira o item da lista de serviços de "%": até 10 números e pontos (ex.: 14.01).', nm; end if;
    if ct is not null and ct !~ '^[0-9A-Za-z./-]{1,20}$' then raise exception 'Confira o código tributário do município de "%": até 20 letras, números, pontos ou traços.', nm; end if;
    if cn is not null and cn !~ '^[0-9]{7}$' then raise exception 'Confira o CNAE de "%": são 7 números.', nm; end if;
    insert into public.ans_itens_servico_fiscal as t (item_id, espaco, codigo, codigo_municipal, aliquota, retem_pj, nbs, item_lista, codigo_tributario, cnae, por, atualizado)
    values ((x ->> 'item_id')::uuid, p_espaco, cod, codm, ali, ret, nbs, il, ct, cn, auth.uid(), now())
    on conflict (item_id) do update set codigo = excluded.codigo, codigo_municipal = excluded.codigo_municipal, aliquota = excluded.aliquota, retem_pj = excluded.retem_pj, nbs = excluded.nbs,
      item_lista = excluded.item_lista, codigo_tributario = excluded.codigo_tributario, cnae = excluded.cnae, por = excluded.por, atualizado = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------ 4. preparar a NFS-e: a rota (nacional ou prefeitura) sai do modo da empresa e fica gravada na nota
create or replace function public.ans_nfse_preparar(p_pedido uuid default null, p_lancamento uuid default null, p_dest jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; l public.ans_lancamentos; k public.ans_contratos; f public.ans_fiscal; c public.ans_clientes; cf public.ans_clientes_fiscal; tk text; n public.ans_fiscal_notas; nid uuid := gen_random_uuid();
  e uuid; cli uuid; its jsonb; sv jsonb; fora text; falta text; d jsonb := coalesce(p_dest, '{}'); doc text; dest jsonb; descr text; comp date; ret boolean; qtd_cod int; valor numeric; ped jsonb;
  rota text; mun boolean; cid jsonb; pref text;
begin
  if (p_pedido is null) = (p_lancamento is null) then raise exception 'Escolha o pedido ou a mensalidade.'; end if;
  if p_pedido is not null then
    select * into v from public.ans_pedidos where id = p_pedido for update;
    if not found or not nexo_privado.sou_membro(v.espaco) or not ans_privado.vejo_pedido(v.id) then raise exception 'Pedido não encontrado.'; end if;
    e := v.espaco; cli := v.cliente_id; perform ans_privado.exige(e);
    if not ans_privado.emite_nota(e) then raise exception 'O seu cargo não permite emitir nota. Peça para quem vende ou para o administrador.'; end if;
    if v.etapa in ('orcamento','cancelado') then raise exception 'Só dá para emitir nota de serviço de pedido fechado (não de orçamento nem de pedido cancelado).'; end if;
    if v.trava is not null then raise exception 'Este pedido espera liberação de desconto. Libere antes de emitir a nota.'; end if;
    if exists (select 1 from public.ans_fiscal_notas x where x.pedido_id = v.id and x.tipo = 'nfse' and x.situacao in ('pendente','autorizada')) then
      raise exception 'Este pedido já tem nota de serviço valendo (autorizada ou esperando a resposta). Toque em "Ver a nota".'; end if;
    select string_agg(x.descricao, ', ' order by x.ordem) into fora from public.ans_pedido_itens x where x.pedido_id = v.id and x.item_id is null;
    if fora is not null then raise exception 'Item fora do cadastro não tem dados fiscais: %. Cadastre o serviço e refaça o pedido para emitir a nota.', fora; end if;
    select jsonb_agg(jsonb_build_object('ordem', x.ordem, 'item_id', x.item_id, 'descricao', x.descricao, 'qtd', x.qtd, 'preco', x.preco, 'servico', i.tipo = 'servico',
      'codigo', coalesce(t.codigo, f2.nfse_codigo), 'codigo_municipal', coalesce(t.codigo_municipal, f2.nfse_codigo_municipal), 'aliquota', coalesce(t.aliquota, f2.nfse_aliquota),
      'retem_pj', coalesce(t.retem_pj, f2.nfse_retem_pj, false), 'nbs', t.nbs,
      'item_lista', coalesce(t.item_lista, f2.nfse_item_lista), 'codigo_tributario', coalesce(t.codigo_tributario, f2.nfse_codigo_tributario), 'cnae', coalesce(t.cnae, f2.nfse_cnae)) order by x.ordem, x.id) into its
      from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id left join public.ans_itens_servico_fiscal t on t.item_id = i.id left join public.ans_fiscal f2 on f2.espaco = v.espaco where x.pedido_id = v.id;
    if not exists (select 1 from jsonb_array_elements(coalesce(its, '[]')) z where (z ->> 'servico')::boolean) then raise exception 'Este pedido não tem serviço. Para produto, use "Emitir nota" (NFC-e ou NF-e).'; end if;
    descr := left(concat_ws(E'\n', v.titulo, (select string_agg(format('%s x %s', trim(to_char(z.qtd, 'FM999999990.###')), z.descricao), '; ') from jsonb_to_recordset(its) z(qtd numeric, descricao text, servico boolean) where z.servico), case when v.objeto is not null then 'Equipamento: ' || v.objeto end, 'Pedido ' || v.numero), 2000);
    comp := coalesce((v.concluido_em at time zone 'America/Sao_Paulo')::date, ans_privado.hoje());
    ped := jsonb_build_object('id', v.id, 'numero', v.numero, 'tipo', v.tipo, 'subtotal', v.subtotal, 'desconto', v.desconto, 'total', v.total);
  else
    select * into l from public.ans_lancamentos where id = p_lancamento for update;
    if not found or not ans_privado.vejo_lanc(l.id) then raise exception 'Mensalidade não encontrada.'; end if;
    e := l.espaco; cli := l.cliente_id; perform ans_privado.exige(e);
    if not ans_privado.emite_nfse_mensal(e) then raise exception 'O seu cargo não permite emitir a nota da mensalidade. Peça para o financeiro ou para o administrador.'; end if;
    select * into k from public.ans_contratos where espaco = e and fixo_id = l.fixo_id and l.fixo_id is not null order by criado limit 1;
    if l.tipo <> 'entrada' or k.id is null then raise exception 'Esta conta não é mensalidade de contrato de manutenção.'; end if;
    if l.estorno_de is not null or exists (select 1 from public.ans_lancamentos x where x.estorno_de = l.id) then raise exception 'Esta mensalidade foi devolvida: não sai nota.'; end if;
    if exists (select 1 from public.ans_fiscal_notas x where x.lancamento_id = l.id and x.situacao in ('pendente','autorizada')) then raise exception 'Esta mensalidade já tem nota de serviço valendo.'; end if;
    comp := coalesce(l.competencia, l.vencimento); cli := coalesce(l.cliente_id, k.cliente_id);
    -- o código vem do 1º serviço do contrato com código (nacional ou da prefeitura); sem nenhum, o padrão da empresa
    select jsonb_agg(jsonb_build_object('ordem', 0, 'item_id', null, 'descricao', l.descricao, 'qtd', 1, 'preco', l.valor, 'servico', true,
      'codigo', coalesce(t.codigo, f2.nfse_codigo), 'codigo_municipal', coalesce(t.codigo_municipal, f2.nfse_codigo_municipal), 'aliquota', coalesce(t.aliquota, f2.nfse_aliquota), 'retem_pj', coalesce(t.retem_pj, f2.nfse_retem_pj, false), 'nbs', t.nbs,
      'item_lista', coalesce(t.item_lista, f2.nfse_item_lista), 'codigo_tributario', coalesce(t.codigo_tributario, f2.nfse_codigo_tributario), 'cnae', coalesce(t.cnae, f2.nfse_cnae))) into its
      from public.ans_fiscal f2 left join lateral (select s.* from jsonb_array_elements(k.itens) z join public.ans_itens_servico_fiscal s on s.item_id = (z ->> 'item_id')::uuid
        and (case when f2.nfse_padrao = 'municipal' then s.item_lista else s.codigo end) is not null limit 1) t on true where f2.espaco = e;
    descr := left(concat_ws(E'\n', format('Contrato de manutenção nº %s: %s', k.numero, k.titulo), 'Mensalidade de ' || to_char(comp, 'MM/YYYY'), (select string_agg(format('%s x %s', trim(to_char((z ->> 'qtd')::numeric, 'FM999999990.###')), z ->> 'descricao'), '; ') from jsonb_array_elements(k.itens) z)), 2000);
    ped := jsonb_build_object('id', null, 'numero', null, 'tipo', 'servico', 'subtotal', l.valor, 'desconto', 0, 'total', l.valor, 'contrato', k.numero);
  end if;
  select * into f from public.ans_fiscal where espaco = e;
  if f.espaco is null or f.cnpj is null or f.uf is null then raise exception 'Ligue o emissor da empresa primeiro: Administração, Nota fiscal.'; end if;
  if not coalesce(f.nfse, false) or f.municipio_ibge is null then raise exception 'A nota de serviço (NFS-e) ainda não foi ligada. O administrador liga em Administração, Nota fiscal: emissor.'; end if;
  -- a rota: padrão nacional (/v2/nfsen) ou sistema próprio da prefeitura (/v2/nfse)
  mun := f.nfse_padrao = 'municipal'; rota := case when mun then 'nfse' else 'nfsen' end;
  cid := case when mun and f.nfse_cidade ->> 'codigo' = f.municipio_ibge then f.nfse_cidade else '{}'::jsonb end;
  pref := coalesce('a prefeitura de ' || (cid ->> 'nome'), 'a sua prefeitura');
  if mun and f.im is null then raise exception 'A NFS-e da prefeitura pede a inscrição municipal da empresa. O administrador preenche em Administração, Nota fiscal: emissor.'; end if;
  if mun and cid ->> 'habilitada' = 'false' then raise exception 'O emissor ainda não emite NFS-e na sua cidade (%). Emita esta no portal da prefeitura e confira com o contador.', coalesce(cid ->> 'nome', f.municipio_ibge); end if;
  if mun and cid ->> 'status' in ('fora_do_ar','pausado') then raise exception 'O sistema de NFS-e da sua cidade está % no emissor agora. Tente mais tarde ou emita no portal da prefeitura.', case cid ->> 'status' when 'pausado' then 'pausado' else 'fora do ar' end; end if;
  select case f.ambiente when 'producao' then s.token_producao else s.token_homologacao end into tk from ans_privado.fiscal_segredo s where s.espaco = e;
  if tk is null then raise exception 'Falta o token do emissor (%). Quem cola é o administrador, em Administração, Nota fiscal.', case f.ambiente when 'producao' then 'produção' else 'homologação' end; end if;
  if mun then
    select string_agg(z ->> 'descricao', ', ') into falta from jsonb_array_elements(its) z where (z ->> 'servico')::boolean and z ->> 'item_lista' is null;
    if falta is not null then raise exception 'Falta o item da lista de serviços (LC 116) de: %. Preencha em "Dados fiscais dos serviços" com o que o contador passar.', falta; end if;
    if cid ->> 'exige_codigo_tributario' = 'true' then
      select string_agg(z ->> 'descricao', ', ') into falta from jsonb_array_elements(its) z where (z ->> 'servico')::boolean and z ->> 'codigo_tributario' is null;
      if falta is not null then raise exception '% exige o código tributário do município. Falta em: %. O contador informa.', initcap(left(pref, 1)) || substr(pref, 2), falta; end if;
    end if;
    if cid ->> 'exige_cnae' = 'true' then
      select string_agg(z ->> 'descricao', ', ') into falta from jsonb_array_elements(its) z where (z ->> 'servico')::boolean and z ->> 'cnae' is null;
      if falta is not null then raise exception '% exige o CNAE do serviço. Falta em: %. O contador informa.', initcap(left(pref, 1)) || substr(pref, 2), falta; end if;
    end if;
    select count(distinct concat_ws('|', z ->> 'item_lista', z ->> 'codigo_tributario', z ->> 'cnae')) into qtd_cod from jsonb_array_elements(its) z where (z ->> 'servico')::boolean;
  else
    select string_agg(z ->> 'descricao', ', ') into falta from jsonb_array_elements(its) z where (z ->> 'servico')::boolean and z ->> 'codigo' is null;
    if falta is not null then raise exception 'Falta o código do serviço (tributação nacional) de: %. Preencha em "Dados fiscais dos serviços" com o que o contador passar.', falta; end if;
    select count(distinct z ->> 'codigo') into qtd_cod from jsonb_array_elements(its) z where (z ->> 'servico')::boolean;
  end if;
  if qtd_cod > 1 then raise exception 'Este pedido tem serviços com códigos diferentes. A NFS-e leva um código por nota: separe em pedidos ou emita uma delas no painel do emissor.'; end if;
  select z into sv from jsonb_array_elements(its) z where (z ->> 'servico')::boolean limit 1;
  -- tomador (cliente)
  doc := ans_privado.so_numeros(d ->> 'documento');
  if cli is not null then select * into c from public.ans_clientes where id = cli; select * into cf from public.ans_clientes_fiscal where cliente_id = cli; end if;
  doc := coalesce(doc, ans_privado.so_numeros(c.documento));
  if doc is not null and not (ans_privado.cpf_ok(doc) or ans_privado.cnpj_ok(doc)) then raise exception 'Confira o CPF ou CNPJ do cliente: os números não batem.'; end if;
  if doc is null and cid ->> 'exige_documento' = 'true' then raise exception '% exige o CPF ou CNPJ do cliente na nota de serviço.', initcap(left(pref, 1)) || substr(pref, 2); end if;
  dest := jsonb_build_object('documento', doc, 'nome', coalesce(nullif(btrim(coalesce(d ->> 'nome', '')), ''), c.nome),
    'logradouro', coalesce(nullif(btrim(coalesce(d ->> 'logradouro', '')), ''), cf.logradouro), 'numero', coalesce(nullif(btrim(coalesce(d ->> 'numero', '')), ''), cf.numero),
    'complemento', coalesce(nullif(btrim(coalesce(d ->> 'complemento', '')), ''), cf.complemento), 'bairro', coalesce(nullif(btrim(coalesce(d ->> 'bairro', '')), ''), cf.bairro),
    'municipio', coalesce(nullif(btrim(coalesce(d ->> 'municipio', '')), ''), cf.municipio), 'municipio_ibge', coalesce(ans_privado.so_numeros(d ->> 'municipio_ibge'), cf.municipio_ibge),
    'uf', upper(coalesce(nullif(btrim(coalesce(d ->> 'uf', '')), ''), cf.uf)), 'cep', coalesce(ans_privado.so_numeros(d ->> 'cep'), cf.cep),
    'email', coalesce(nullif(btrim(coalesce(d ->> 'email', '')), ''), cf.email, c.email), 'telefone', coalesce(ans_privado.so_numeros(d ->> 'telefone'), ans_privado.so_numeros(c.telefone)));
  if dest ->> 'municipio_ibge' is not null and dest ->> 'municipio_ibge' !~ '^[0-9]{7}$' then raise exception 'Confira o código da cidade do cliente no IBGE: são 7 números.'; end if;
  if dest ->> 'cep' is not null and dest ->> 'cep' !~ '^[0-9]{8}$' then raise exception 'Confira o CEP do cliente: são 8 números.'; end if;
  if length(doc) = 14 and (dest ->> 'nome' is null or dest ->> 'logradouro' is null or dest ->> 'bairro' is null or dest ->> 'cep' is null or dest ->> 'municipio_ibge' is null) then
    raise exception 'Cliente empresa (CNPJ): a NFS-e precisa da razão social e do endereço completo: rua, número, bairro, CEP e o código da cidade no IBGE.'; end if;
  if doc is not null and cid ->> 'exige_endereco' = 'true' and (dest ->> 'logradouro' is null or dest ->> 'bairro' is null or dest ->> 'cep' is null or dest ->> 'municipio_ibge' is null) then
    raise exception '% exige o endereço do cliente: rua, número, bairro, CEP e o código da cidade no IBGE.', initcap(left(pref, 1)) || substr(pref, 2); end if;
  if doc is null and dest ->> 'logradouro' is not null then dest := dest - 'logradouro' - 'numero' - 'complemento' - 'bairro' - 'cep' - 'municipio_ibge'; end if; -- sem documento o tomador não vai na nota
  if dest ->> 'logradouro' is not null and (dest ->> 'cep' is null or dest ->> 'municipio_ibge' is null) then raise exception 'Endereço do cliente incompleto: falta o CEP ou o código da cidade no IBGE.'; end if;
  -- retenção do ISS: a regra do cadastro (o contador informa) vale para cliente empresa; quem emite pode confirmar ou tirar na hora
  ret := case when d ? 'iss_retido' then coalesce((d ->> 'iss_retido')::boolean, false) else coalesce((sv ->> 'retem_pj')::boolean, false) and coalesce(length(doc), 0) = 14 end;
  if ret and length(coalesce(doc, '')) <> 14 then raise exception 'Só cliente empresa (CNPJ) retém o ISS.'; end if;
  if ret and (sv ->> 'aliquota') is null then raise exception 'ISS retido pelo cliente precisa da alíquota. Preencha a alíquota (o contador informa) nos dados fiscais do serviço.'; end if;
  dest := jsonb_strip_nulls(dest || jsonb_build_object('iss_retido', ret));
  if cli is not null and doc is not null and dest ->> 'logradouro' is not null then
    insert into public.ans_clientes_fiscal as t (cliente_id, espaco, logradouro, numero, complemento, bairro, municipio, municipio_ibge, uf, cep, email)
    values (cli, e, left(dest ->> 'logradouro', 60), left(dest ->> 'numero', 10), left(dest ->> 'complemento', 60), left(dest ->> 'bairro', 60), left(dest ->> 'municipio', 60), dest ->> 'municipio_ibge', nullif(dest ->> 'uf', ''), dest ->> 'cep', left(dest ->> 'email', 160))
    on conflict (cliente_id) do update set logradouro = excluded.logradouro, numero = excluded.numero, complemento = excluded.complemento, bairro = excluded.bairro, municipio = coalesce(excluded.municipio, t.municipio),
      municipio_ibge = excluded.municipio_ibge, uf = coalesce(excluded.uf, t.uf), cep = excluded.cep, email = coalesce(excluded.email, t.email), atualizado = now();
  end if;
  valor := case when p_pedido is not null then v.total else l.valor end;
  insert into public.ans_fiscal_notas (id, espaco, pedido_id, lancamento_id, contrato_id, competencia, tipo, ambiente, provedor, ref, destinatario, valor, rota)
  values (nid, e, p_pedido, p_lancamento, case when p_pedido is not null then v.contrato_id else k.id end, comp, 'nfse', f.ambiente, f.provedor, replace(nid::text, '-', ''), dest, valor, rota) returning * into n;
  return jsonb_build_object('nota', jsonb_build_object('id', n.id, 'ref', n.ref, 'tipo', 'nfse', 'rota', rota, 'ambiente', n.ambiente, 'provedor', n.provedor, 'espaco', n.espaco),
    'emitente', jsonb_build_object('cnpj', f.cnpj, 'im', f.im, 'uf', f.uf, 'municipio_ibge', f.municipio_ibge, 'nfse_simples', f.nfse_simples, 'regime', f.regime,
      'natureza', coalesce(f.nfse_natureza, '1'), 'regime_especial', f.nfse_regime_especial, 'cidade', cid),
    'servico', jsonb_build_object('codigo', sv ->> 'codigo', 'codigo_municipal', sv ->> 'codigo_municipal', 'aliquota', (sv ->> 'aliquota')::numeric, 'nbs', sv ->> 'nbs', 'retido', ret, 'descricao', descr, 'competencia', comp,
      'item_lista', sv ->> 'item_lista', 'codigo_tributario', sv ->> 'codigo_tributario', 'cnae', sv ->> 'cnae'),
    'pedido', ped, 'itens', its, 'destinatario', dest);
end $$;

-- consultar e cancelar devolvem a rota gravada na nota (nota antiga sem rota = padrão nacional)
create or replace function public.ans_nota_acesso(p_nota uuid, p_acao text, p_motivo text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.ans_fiscal_notas; f public.ans_fiscal; m text := btrim(p_motivo);
begin
  select * into n from public.ans_fiscal_notas where id = p_nota for update;
  if not found or not ans_privado.ve_nota(n.espaco) or not ans_privado.vejo_nota_de(n.pedido_id, n.lancamento_id) then raise exception 'Nota não encontrada.'; end if;
  select * into f from public.ans_fiscal where espaco = n.espaco;
  if p_acao = 'consultar' then null;
  elsif p_acao = 'cancelar' then
    perform ans_privado.exige(n.espaco);
    if not ans_privado.pode(n.espaco, 'gestao') or not ans_privado.acao(n.espaco, 'cancelar') then raise exception 'O seu cargo não permite cancelar nota. Peça para alguém da gestão.'; end if;
    if n.situacao <> 'autorizada' then raise exception 'Só dá para cancelar nota autorizada.'; end if;
    if m is null or char_length(m) not between 15 and 255 then raise exception 'Escreva o motivo do cancelamento com 15 a 255 letras (a SEFAZ exige).'; end if;
  else raise exception 'Ação inválida.'; end if;
  return jsonb_build_object('id', n.id, 'espaco', n.espaco, 'ref', n.ref, 'tipo', n.tipo, 'rota', case when n.tipo = 'nfse' then coalesce(n.rota, 'nfsen') end,
    'ambiente', n.ambiente, 'provedor', n.provedor, 'situacao', n.situacao, 'cnpj', f.cnpj, 'motivo', m);
end $$;

-- ------------------------------------------------------------ 5. resposta do emissor: guarda também a contingência (uma vez em contingência, fica marcada; efetivada não volta)
create or replace function public.ans_nota_resultado(p_nota uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.ans_fiscal_notas; s text := p ->> 'situacao';
begin
  select * into n from public.ans_fiscal_notas where id = p_nota for update; if not found then raise exception 'Nota não encontrada.'; end if;
  if s is null or s not in ('pendente','autorizada','rejeitada','cancelada') then raise exception 'Situação inválida.'; end if;
  if n.situacao = 'cancelada' and s <> 'cancelada' then raise exception 'Nota cancelada não volta.'; end if;
  if s = 'cancelada' and n.situacao <> 'autorizada' and n.situacao <> 'cancelada' then raise exception 'Só nota autorizada pode ser cancelada.'; end if;
  if n.situacao = 'autorizada' and s in ('pendente','rejeitada') then s := 'autorizada'; end if;
  update public.ans_fiscal_notas set situacao = s,
    numero = coalesce(nullif(p ->> 'numero', '')::int, numero), serie = coalesce(nullif(p ->> 'serie', '')::int, serie), chave = coalesce(nullif(p ->> 'chave', ''), chave), protocolo = coalesce(left(nullif(p ->> 'protocolo', ''), 30), protocolo),
    motivo = case when p ? 'motivo' then left(p ->> 'motivo', 2000) else motivo end, valor = coalesce(nullif(p ->> 'valor', '')::numeric, valor), enviado = coalesce(p -> 'enviado', enviado),
    xml_url = coalesce(nullif(p ->> 'xml_url', ''), xml_url), danfe_url = coalesce(nullif(p ->> 'danfe_url', ''), danfe_url), xml_cancelamento_url = coalesce(nullif(p ->> 'xml_cancelamento_url', ''), xml_cancelamento_url),
    codigo_verificacao = coalesce(left(nullif(p ->> 'codigo_verificacao', ''), 60), codigo_verificacao), url = coalesce(nullif(p ->> 'url', ''), url),
    cancel_motivo = coalesce(left(nullif(p ->> 'cancel_motivo', ''), 255), cancel_motivo),
    contingencia = contingencia or coalesce(case when jsonb_typeof(p -> 'contingencia') = 'boolean' then (p ->> 'contingencia')::boolean end, false),
    contingencia_efetivada = case when jsonb_typeof(p -> 'contingencia_efetivada') = 'boolean' then coalesce(contingencia_efetivada, false) or (p ->> 'contingencia_efetivada')::boolean else contingencia_efetivada end,
    autorizada_em = case when s = 'autorizada' and autorizada_em is null then now() else autorizada_em end, cancelada_em = case when s = 'cancelada' and cancelada_em is null then now() else cancelada_em end, atualizado = now()
  where id = n.id returning * into n;
  return ans_privado.nota_json(n);
end $$;

-- ------------------------------------------------------------ 6. permissões (create or replace mantém as antigas; a função nova precisa das suas)
do $$ declare f record; begin
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'public' and p.proname = 'ans_fiscal_cidade_salvar' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    execute format('grant execute on function %s to authenticated', f.s);
  end loop;
end $$;

-- ============================================================ 12d · SUBSTITUIÇÃO TRIBUTÁRIA (ICMS-ST) no Simples Nacional: revenda de mercadoria com ST já retido (CSOSN 500) (21/12/2026)
-- Idempotente: roda em cima do 12, 12b e 12c já aplicados (add column if not exists, create or replace, drop ... if exists). Este bloco está no fim do 12-fiscal.sql
-- e também sozinho em banco/12d-st.sql (só ele vai para a produção). Manter os três iguais.
-- Regra da casa: o Anshar NÃO calcula imposto. CSOSN, CEST e os valores do ST retido anteriormente vêm do contador e da nota de compra (por unidade);
-- na venda o Anshar só multiplica o valor por unidade pela quantidade vendida e manda ao emissor.
-- O que é obrigatório (doc. de campos do Focus NFe; NT 2018.005; Convênio ICMS 142/2018):
--   · CEST: obrigatório em produto com ST (cláusula vigésima do Convênio 142/2018). Sem CEST, venda com CSOSN 500 não sai com nota.
--   · Grupo do ST retido anteriormente (vBCSTRet, pST, vICMSSubstituto, vICMSSTRet): vai junto, os quatro. A SEFAZ rejeita (938) a NF-e para quem não é
--     consumidor final (revenda) sem ele; na NFC-e e na NF-e para consumidor final fica a critério da UF. A empresa escolhe em st_exigir:
--     'revenda' = exige só na NF-e para contribuinte (padrão nacional); 'sempre' = exige em toda nota com CSOSN 500 (UF que pede; o contador confirma).
--   · FCP-ST retido (vBCFCPSTRet, pFCPSTRet, vFCPSTRet): opcional, os três juntos, quando houve FCP na compra.
--   · Fora desta etapa: ICMS efetivo (pRedBCEfet, vBCEfet, pICMSEfet, vICMSEfet, opcional a critério da UF), CSOSN 201/202/203 (a loja como substituta: pede MVA e base do ST), regime normal.

-- ------------------------------------------------------------ 1. produto: ST retido anteriormente, por unidade (vem da nota de compra)
alter table public.ans_itens_fiscal add column if not exists st_bc numeric check (st_bc >= 0);                            -- base do ST retido (vBCSTRet) por unidade
alter table public.ans_itens_fiscal add column if not exists st_aliq numeric check (st_aliq between 0 and 100);            -- alíquota suportada pelo consumidor final (pST), com o FCP
alter table public.ans_itens_fiscal add column if not exists st_substituto numeric check (st_substituto >= 0);            -- ICMS próprio do substituto (vICMSSubstituto) por unidade
alter table public.ans_itens_fiscal add column if not exists st_valor numeric check (st_valor >= 0);                      -- ICMS-ST retido (vICMSSTRet) por unidade
alter table public.ans_itens_fiscal add column if not exists fcp_bc numeric check (fcp_bc >= 0);                          -- base do FCP-ST retido (vBCFCPSTRet) por unidade
alter table public.ans_itens_fiscal add column if not exists fcp_aliq numeric check (fcp_aliq between 0 and 100);         -- pFCPSTRet
alter table public.ans_itens_fiscal add column if not exists fcp_valor numeric check (fcp_valor >= 0);                    -- vFCPSTRet por unidade
alter table public.ans_itens_fiscal add column if not exists st_fonte text check (st_fonte in ('manual','nota_compra'));
alter table public.ans_itens_fiscal add column if not exists st_nota text check (char_length(st_nota) <= 60);             -- chave ou número da nota de compra de onde veio
alter table public.ans_itens_fiscal add column if not exists st_quando timestamptz;
-- os grupos vão inteiros ou não vão (o XML da SEFAZ pede os quatro do ST juntos e os três do FCP juntos)
alter table public.ans_itens_fiscal drop constraint if exists ans_itens_fiscal_st_grupo;
alter table public.ans_itens_fiscal add constraint ans_itens_fiscal_st_grupo check (num_nulls(st_bc, st_aliq, st_substituto, st_valor) in (0, 4) and num_nulls(fcp_bc, fcp_aliq, fcp_valor) in (0, 3));
create index if not exists ans_itens_fiscal_st on public.ans_itens_fiscal (espaco) where csosn = '500' and cest is null;

-- ------------------------------------------------------------ 2. empresa: quando a nota precisa levar o ST retido
alter table public.ans_fiscal add column if not exists st_exigir text not null default 'revenda';
alter table public.ans_fiscal drop constraint if exists ans_fiscal_st_exigir;
alter table public.ans_fiscal add constraint ans_fiscal_st_exigir check (st_exigir in ('revenda','sempre'));

create or replace function public.ans_fiscal_st_regra(p_espaco uuid, p_exigir text) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco);
  if not ans_privado.pode(p_espaco, 'admin') then raise exception 'Só o administrador muda esta regra.'; end if;
  if p_exigir is null or p_exigir not in ('revenda','sempre') then raise exception 'Escolha quando a nota leva o ST retido.'; end if;
  if not exists (select 1 from public.ans_fiscal where espaco = p_espaco) then raise exception 'Preencha os dados fiscais da empresa primeiro: Administração, Nota fiscal.'; end if;
  update public.ans_fiscal set st_exigir = p_exigir, atualizado = now() where espaco = p_espaco;
  return p_exigir;
end $$;

-- ------------------------------------------------------------ 3. lista dos produtos: filtros "com ST" e "com ST sem CEST", e os valores do ST
create or replace function public.ans_fiscal_produtos(p_espaco uuid, f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := nullif(btrim(coalesce(f ->> 'texto', '')), ''); qual text := coalesce(f ->> 'qual', 'faltando'); lim int := least(greatest(coalesce((f ->> 'limite')::int, 100), 1), 300); pul int := greatest(coalesce((f ->> 'pular')::int, 0), 0); r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not (ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'admin')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  with base as (select i.id, i.nome, i.codigo, i.unidade, i.categoria, x.ncm, x.cfop, x.csosn, x.origem, x.unidade unid_fiscal, x.cest, x.gtin, x.item_id is not null tem,
      x.st_bc, x.st_aliq, x.st_substituto, x.st_valor, x.fcp_bc, x.fcp_aliq, x.fcp_valor, x.st_fonte, x.st_nota, x.st_quando
    from public.ans_itens i left join public.ans_itens_fiscal x on x.item_id = i.id
    where i.espaco = p_espaco and i.tipo = 'produto' and i.ativo
      and case qual when 'faltando' then x.item_id is null when 'st' then x.csosn = '500' when 'st_sem_cest' then x.csosn = '500' and x.cest is null else true end
      and (q is null or i.nome ilike '%' || q || '%' or i.codigo ilike '%' || q || '%' or x.ncm like q || '%' or x.cest like q || '%' or i.categoria ilike '%' || q || '%'))
  select jsonb_build_object('total', (select count(*) from base)::int,
    'faltando', (select count(*) from public.ans_itens i where i.espaco = p_espaco and i.tipo = 'produto' and i.ativo and not exists (select 1 from public.ans_itens_fiscal x where x.item_id = i.id))::int,
    'st', (select count(*) from public.ans_itens_fiscal x join public.ans_itens i on i.id = x.item_id where x.espaco = p_espaco and x.csosn = '500' and i.ativo)::int,
    'st_sem_cest', (select count(*) from public.ans_itens_fiscal x join public.ans_itens i on i.id = x.item_id where x.espaco = p_espaco and x.csosn = '500' and x.cest is null and i.ativo)::int,
    'st_exigir', coalesce((select st_exigir from public.ans_fiscal where espaco = p_espaco), 'revenda'),
    'admin', ans_privado.pode(p_espaco, 'admin'),
    'linhas', coalesce((select jsonb_agg(to_jsonb(b) order by b.nome) from (select * from base order by nome, id limit lim offset pul) b), '[]')) into r;
  return r;
end $$;

-- ------------------------------------------------------------ 4. salvar: CEST conferido; ST retido por unidade (os campos que não vierem ficam como estavam)
-- CSOSN 500 sem CEST pode ser salvo (para preencher aos poucos), mas a venda com ele não sai com nota até ter o CEST.
create or replace function public.ans_fiscal_produtos_salvar(p_espaco uuid, p_linhas jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare x jsonb; nm text; n int := 0; ncm text; cfop text; cs text; org int; un text; ce text; gt text; o public.ans_itens_fiscal; v numeric[]; k text; i int;
  st text[] := array['st_bc','st_aliq','st_substituto','st_valor','fcp_bc','fcp_aliq','fcp_valor']; mexeu boolean;
begin
  perform ans_privado.exige(p_espaco);
  if not (ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'admin')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) not between 1 and 500 then raise exception 'Escolha de 1 a 500 produtos.'; end if;
  for x in select * from jsonb_array_elements(p_linhas) loop
    select it.nome into nm from public.ans_itens it where it.id = (x ->> 'item_id')::uuid and it.espaco = p_espaco and it.tipo = 'produto';
    if nm is null then raise exception 'Produto não encontrado.'; end if;
    select * into o from public.ans_itens_fiscal where item_id = (x ->> 'item_id')::uuid;
    ncm := ans_privado.so_numeros(x ->> 'ncm'); cfop := ans_privado.so_numeros(x ->> 'cfop'); cs := ans_privado.so_numeros(x ->> 'csosn'); org := coalesce(nullif(x ->> 'origem', '')::int, 0);
    un := upper(coalesce(nullif(btrim(coalesce(x ->> 'unidade', '')), ''), 'UN')); ce := ans_privado.so_numeros(x ->> 'cest'); gt := ans_privado.so_numeros(x ->> 'gtin');
    if ncm is null or ncm !~ '^[0-9]{8}$' then raise exception 'Confira o NCM de "%": são 8 números (o contador informa).', nm; end if;
    if cfop is null or cfop !~ '^5[0-9]{3}$' then raise exception 'Confira o CFOP de "%": 4 números começando com 5 (venda dentro do estado).', nm; end if;
    if cs in ('201','202','203') then raise exception 'O CSOSN de "%" (%) é de quem RETÉM o ST e pede cálculo de MVA e base do ST, que o Anshar não faz. Na revenda de mercadoria que já veio com ST, o comum é 500 — confirme com o contador. Se for mesmo %, emita essa nota no site do seu emissor.', nm, cs, cs; end if;
    if cs is null or cs not in ('102','103','300','400','500') then raise exception 'O CSOSN de "%" precisa ser 102, 103, 300, 400 ou 500. Os outros (com crédito ou cálculo de ST) ainda não saem pelo Anshar.', nm; end if;
    if org not between 0 and 8 then raise exception 'Confira a origem de "%".', nm; end if;
    if un !~ '^[A-Z0-9]{1,6}$' then raise exception 'Confira a unidade de "%": até 6 letras, como UN, KG, CX.', nm; end if;
    if ce is not null and ce !~ '^[0-9]{7}$' then raise exception 'Confira o CEST de "%": são 7 números (ex.: 01.001.00). O contador informa, pela tabela do Convênio ICMS 142/2018.', nm; end if;
    if gt is not null and gt !~ '^([0-9]{8}|[0-9]{12,14})$' then raise exception 'Confira o código de barras de "%": 8, 12, 13 ou 14 números.', nm; end if;
    -- ST retido: só os campos que vieram mudam; número com vírgula ou ponto; vazio = tira
    v := array[o.st_bc, o.st_aliq, o.st_substituto, o.st_valor, o.fcp_bc, o.fcp_aliq, o.fcp_valor]; mexeu := false;
    for i in 1..7 loop k := st[i];
      if x ? k then mexeu := true;
        begin v[i] := nullif(replace(btrim(coalesce(x ->> k, '')), ',', '.'), '')::numeric; exception when others then raise exception 'Confira os valores do ST retido de "%": use só números.', nm; end;
        if v[i] < 0 or (k in ('st_aliq','fcp_aliq') and v[i] > 100) then raise exception 'Confira os valores do ST retido de "%".', nm; end if;
      end if;
    end loop;
    if num_nulls(v[1], v[2], v[3], v[4]) not in (0, 4) then raise exception 'O ST retido de "%" vai inteiro na nota: base, alíquota, ICMS do substituto e ICMS-ST retido (os quatro vêm da nota de compra). Preencha os quatro ou deixe os quatro vazios.', nm; end if;
    if num_nulls(v[5], v[6], v[7]) not in (0, 3) then raise exception 'O FCP-ST retido de "%" vai inteiro: base, percentual e valor. Preencha os três ou deixe vazio.', nm; end if;
    insert into public.ans_itens_fiscal as t (item_id, espaco, ncm, cfop, csosn, origem, unidade, cest, gtin, por, atualizado, st_bc, st_aliq, st_substituto, st_valor, fcp_bc, fcp_aliq, fcp_valor, st_fonte, st_nota, st_quando)
    values ((x ->> 'item_id')::uuid, p_espaco, ncm, cfop, cs, org, un, ce, gt, auth.uid(), now(), v[1], v[2], v[3], v[4], v[5], v[6], v[7],
      case when mexeu then coalesce(nullif(x ->> 'st_fonte', ''), 'manual') else o.st_fonte end, case when mexeu then left(nullif(btrim(coalesce(x ->> 'st_nota', '')), ''), 60) else o.st_nota end, case when mexeu then now() else o.st_quando end)
    on conflict (item_id) do update set ncm = excluded.ncm, cfop = excluded.cfop, csosn = excluded.csosn, origem = excluded.origem, unidade = excluded.unidade, cest = excluded.cest, gtin = excluded.gtin, por = excluded.por, atualizado = now(),
      st_bc = excluded.st_bc, st_aliq = excluded.st_aliq, st_substituto = excluded.st_substituto, st_valor = excluded.st_valor, fcp_bc = excluded.fcp_bc, fcp_aliq = excluded.fcp_aliq, fcp_valor = excluded.fcp_valor,
      st_fonte = excluded.st_fonte, st_nota = excluded.st_nota, st_quando = excluded.st_quando;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------ 5. ler a nota de compra: acha os produtos pelo código de barras ou pelo código (o navegador lê o XML; o banco só procura)
-- p_itens: [{ n, gtin, codigo, nome }]. Devolve [{ n, id, nome, unidade, tem, csosn, cest }] para os que achou.
create or replace function public.ans_fiscal_produtos_casar(p_espaco uuid, p_itens jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not (ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'admin')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) > 990 then raise exception 'A nota tem itens demais.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('n', q.n, 'id', m.id, 'nome', m.nome, 'unidade', coalesce(m.uf, m.unidade), 'tem', m.tem, 'csosn', m.csosn, 'cest', m.cest) order by q.n), '[]') into r
  from jsonb_to_recordset(p_itens) q(n int, gtin text, codigo text, nome text)
  cross join lateral (select i.id, i.nome, i.unidade, x.unidade uf, x.item_id is not null tem, x.csosn, x.cest from public.ans_itens i left join public.ans_itens_fiscal x on x.item_id = i.id
    where i.espaco = p_espaco and i.tipo = 'produto' and i.ativo
      and ((ans_privado.so_numeros(q.gtin) is not null and (x.gtin = ans_privado.so_numeros(q.gtin) or i.codigo = ans_privado.so_numeros(q.gtin)))
        or (nullif(btrim(q.codigo), '') is not null and i.codigo = btrim(q.codigo))
        or (nullif(btrim(q.nome), '') is not null and lower(i.nome) = lower(btrim(q.nome))))
    order by (x.gtin = ans_privado.so_numeros(q.gtin)) desc nulls last, (i.codigo = ans_privado.so_numeros(q.gtin)) desc nulls last, (i.codigo = btrim(q.codigo)) desc nulls last limit 1) m;
  return r;
end $$;

-- p_linhas: [{ item_id, cest, st_bc, st_aliq, st_substituto, st_valor, fcp_bc, fcp_aliq, fcp_valor }] por unidade, da nota de compra p_nota (chave ou número).
-- Só produto que já tem dados fiscais (NCM, CFOP, CSOSN); não muda o CSOSN (quem decide é o contador). CEST em branco = mantém o que estava.
create or replace function public.ans_fiscal_st_importar(p_espaco uuid, p_linhas jsonb, p_nota text default null) returns int language plpgsql security definer set search_path = '' as $$
declare x jsonb; nm text; n int := 0; ce text; v numeric[]; k text; i int; st text[] := array['st_bc','st_aliq','st_substituto','st_valor','fcp_bc','fcp_aliq','fcp_valor'];
begin
  perform ans_privado.exige(p_espaco);
  if not (ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'admin')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) not between 1 and 990 then raise exception 'Escolha pelo menos um produto da nota.'; end if;
  for x in select * from jsonb_array_elements(p_linhas) loop
    select it.nome into nm from public.ans_itens it where it.id = (x ->> 'item_id')::uuid and it.espaco = p_espaco and it.tipo = 'produto';
    if nm is null then raise exception 'Produto não encontrado.'; end if;
    if not exists (select 1 from public.ans_itens_fiscal where item_id = (x ->> 'item_id')::uuid) then raise exception '"%" ainda não tem dados fiscais (NCM, CFOP, CSOSN). Preencha primeiro com o que o contador passar e leia a nota de novo.', nm; end if;
    ce := ans_privado.so_numeros(x ->> 'cest');
    if ce is not null and ce !~ '^[0-9]{7}$' then raise exception 'Confira o CEST de "%": são 7 números.', nm; end if;
    v := array[]::numeric[];
    for i in 1..7 loop k := st[i];
      begin v[i] := nullif(replace(btrim(coalesce(x ->> k, '')), ',', '.'), '')::numeric; exception when others then raise exception 'Confira os valores do ST retido de "%": use só números.', nm; end;
      if v[i] < 0 or (k in ('st_aliq','fcp_aliq') and v[i] > 100) then raise exception 'Confira os valores do ST retido de "%".', nm; end if;
    end loop;
    if num_nulls(v[1], v[2], v[3], v[4]) <> 0 then raise exception 'Falta valor do ST retido de "%": base, alíquota, ICMS do substituto e ICMS-ST retido vão juntos. Complete com o contador.', nm; end if;
    if num_nulls(v[5], v[6], v[7]) not in (0, 3) then raise exception 'O FCP-ST retido de "%" vai inteiro: base, percentual e valor.', nm; end if;
    update public.ans_itens_fiscal set cest = coalesce(ce, cest), st_bc = v[1], st_aliq = v[2], st_substituto = v[3], st_valor = v[4], fcp_bc = v[5], fcp_aliq = v[6], fcp_valor = v[7],
      st_fonte = 'nota_compra', st_nota = left(nullif(btrim(coalesce(p_nota, '')), ''), 60), st_quando = now(), por = auth.uid(), atualizado = now()
    where item_id = (x ->> 'item_id')::uuid;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------ 6. preparar a nota: CSOSN 500 sem CEST não sai; os valores do ST e a regra da empresa vão para o núcleo
create or replace function public.ans_nota_preparar(p_pedido uuid, p_tipo text, p_dest jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; f public.ans_fiscal; c public.ans_clientes; cf public.ans_clientes_fiscal; tk text; n public.ans_fiscal_notas; nid uuid := gen_random_uuid(); faltam text; fora text; its jsonb; pags jsonb; d jsonb := coalesce(p_dest, '{}'); doc text; dest jsonb; ie text; ind int; semcest text;
begin
  if p_tipo = 'nfse' then return public.ans_nfse_preparar(p_pedido, null, p_dest); end if;
  select * into v from public.ans_pedidos where id = p_pedido for update;
  if not found or not nexo_privado.sou_membro(v.espaco) or not ans_privado.vejo_pedido(v.id) then raise exception 'Venda não encontrada.'; end if;
  perform ans_privado.exige(v.espaco);
  if not ans_privado.emite_nota(v.espaco) then raise exception 'O seu cargo não permite emitir nota. Peça para quem vende ou para o administrador.'; end if;
  if p_tipo is null or p_tipo not in ('nfce','nfe') then raise exception 'Escolha NFC-e (cupom) ou NF-e.'; end if;
  select * into f from public.ans_fiscal where espaco = v.espaco;
  if f.espaco is null or f.cnpj is null or f.uf is null then raise exception 'Ligue o emissor da empresa primeiro: Administração, Nota fiscal.'; end if;
  select case f.ambiente when 'producao' then s.token_producao else s.token_homologacao end into tk from ans_privado.fiscal_segredo s where s.espaco = v.espaco;
  if tk is null then raise exception 'Falta o token do emissor (%). Quem cola é o administrador, em Administração, Nota fiscal.', case f.ambiente when 'producao' then 'produção' else 'homologação' end; end if;
  if (p_tipo = 'nfce' and not f.nfce) or (p_tipo = 'nfe' and not f.nfe) then raise exception 'A empresa desligou este tipo de nota na configuração fiscal.'; end if;
  if v.etapa in ('orcamento','cancelado') then raise exception 'Só dá para emitir nota de venda fechada (não de orçamento nem de venda cancelada).'; end if;
  if v.trava is not null then raise exception 'Esta venda espera liberação de desconto. Libere antes de emitir a nota.'; end if;
  select * into n from public.ans_fiscal_notas where pedido_id = v.id and tipo in ('nfce','nfe') and situacao in ('pendente','autorizada') limit 1;
  if found then raise exception '%', case n.situacao when 'autorizada' then format('Esta venda já tem nota autorizada (número %s).', n.numero) else 'Esta venda já tem uma nota esperando a resposta do emissor. Toque em "Atualizar situação".' end; end if;
  select string_agg(x.descricao, ', ' order by x.ordem) into fora from public.ans_pedido_itens x where x.pedido_id = v.id and x.item_id is null;
  if fora is not null then raise exception 'Item fora do cadastro não tem dados fiscais: %. Cadastre o produto e refaça a venda para emitir a nota.', fora; end if;
  select string_agg(i.nome, ', ' order by x.ordem) into faltam from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id
    where x.pedido_id = v.id and i.tipo = 'produto' and not exists (select 1 from public.ans_itens_fiscal t where t.item_id = i.id);
  if faltam is not null then raise exception 'Faltam os dados fiscais de: %. Preencha em "Dados fiscais dos produtos" (a regra vem do seu contador).', faltam; end if;
  select string_agg(i.nome, ', ' order by x.ordem) into semcest from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id join public.ans_itens_fiscal t on t.item_id = i.id
    where x.pedido_id = v.id and i.tipo = 'produto' and t.csosn = '500' and t.cest is null;
  if semcest is not null then raise exception 'Falta o CEST de: %. Produto com substituição tributária (CSOSN 500) só sai na nota com o CEST (Convênio ICMS 142/2018). Preencha em "Dados fiscais dos produtos" com o código que o contador passar.', semcest; end if;
  if not exists (select 1 from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id where x.pedido_id = v.id and i.tipo = 'produto') then
    raise exception 'Esta venda só tem serviço. Use "Emitir nota de serviço" (NFS-e).'; end if;
  select jsonb_agg(jsonb_build_object('ordem', x.ordem, 'item_id', x.item_id, 'codigo', i.codigo, 'descricao', x.descricao, 'qtd', x.qtd, 'preco', x.preco, 'servico', i.tipo = 'servico',
    'ncm', t.ncm, 'cfop', t.cfop, 'csosn', t.csosn, 'origem', t.origem, 'unidade', t.unidade, 'cest', t.cest, 'gtin', t.gtin,
    'st_bc', t.st_bc, 'st_aliq', t.st_aliq, 'st_substituto', t.st_substituto, 'st_valor', t.st_valor, 'fcp_bc', t.fcp_bc, 'fcp_aliq', t.fcp_aliq, 'fcp_valor', t.fcp_valor) order by x.ordem, x.id) into its
    from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id left join public.ans_itens_fiscal t on t.item_id = i.id where x.pedido_id = v.id;
  select coalesce(jsonb_agg(jsonb_build_object('forma', l.forma, 'valor', l.valor, 'pago', l.pago_em is not null) order by l.criado), '[]') into pags
    from public.ans_lancamentos l where l.pedido_id = v.id and l.tipo = 'entrada' and l.estorno_de is null and not exists (select 1 from public.ans_lancamentos e where e.estorno_de = l.id);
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
    'emitente', jsonb_build_object('cnpj', f.cnpj, 'uf', f.uf, 'ie', f.ie, 'natureza', f.natureza, 'serie', case p_tipo when 'nfce' then f.serie_nfce else f.serie_nfe end, 'pis_cofins', f.pis_cofins, 'regime', f.regime, 'st_exigir', f.st_exigir),
    'pedido', jsonb_build_object('id', v.id, 'numero', v.numero, 'tipo', v.tipo, 'subtotal', v.subtotal, 'desconto', v.desconto, 'total', v.total, 'descricao', v.descricao),
    'itens', its, 'pagamentos', pags, 'destinatario', jsonb_strip_nulls(dest));
end $$;

-- ------------------------------------------------------------ 7. permissões das funções novas (create or replace mantém as das trocadas)
do $$ declare f record; begin
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'public' and p.proname in ('ans_fiscal_st_regra','ans_fiscal_produtos_casar','ans_fiscal_st_importar') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    execute format('grant execute on function %s to authenticated', f.s);
  end loop;
end $$;
