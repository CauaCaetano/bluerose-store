-- Anshar · dedetização, parte 6. Rodar depois do 34-dedetizacao5.sql (e do 35, 36 e 37, que são de outras partes). Pode rodar de novo.
-- Pedido dos juízes (dono de dedetizadora, aplicadores, vigilância sanitária e clientes de restaurante):
--  1. FISPQ (FDS) e bula de cada produto (PDF ou foto), EPI exigido e reentrada em horas. O link do certificado mostra os documentos dos produtos usados,
--     congelados na emissão de cada versão (o documento trocado depois não muda o certificado já emitido).
--  2. EPI do dia: o aplicador confirma em um toque o EPI pedido pelos produtos das aplicações do dia; o dono vê quem saiu sem confirmar.
--  4. Pragas encontradas, grau de infestação, recomendações e reentrada em horas, congelados na emissão (iguais ao 34: tabela ao lado do certificado).
--  5 e 6. Croqui (foto) por setor, mínimo de pontos por setor, foto por ponto; alertas: consumida 2 visitas seguidas, danificada repetido, setor abaixo do mínimo.
--  7. Reclamações depois da aplicação: tipo, responsável, prazo; retorno sem cobrar ligado à aplicação original; contagem por cliente e por praga.
--  8. Habilitação dos aplicadores (treinamentos e certificados com validade).
--  9 e 10. Certificado para mandar: o envio fica registrado por versão; a versão nova (correção) pede para avisar o cliente.
-- 11. Recebido na porta que não bateu: cobrar a diferença do cliente (conta a receber) ou descontar do aplicador, com motivo. Desfazer nunca apaga:
--     marca 'desfeito' com quem e quando (correção de segurança: o aplicador não some mais com um registro que o escritório marcou como não bateu).
-- 13. Tentativas de retorno por endereço (data, quem, resultado).
-- 14. Coordenadas da empresa e dos clientes para ordenar a rota do dia pela menor distância.
-- O certificado emitido não muda: nada aqui mexe em ans_certificados, no hash, na versão nem nas funções do 28, 30 e 31.

-- ------------------------------------------------------------ 1. produto: EPI exigido e reentrada em horas; modelo: reentrada e recomendações
alter table public.ans_dedet_produtos add column if not exists epi jsonb not null default '[]';
alter table public.ans_dedet_produtos add column if not exists reentrada_horas numeric(5,1);
alter table public.ans_dedet_produtos drop constraint if exists ans_dedet_produtos_epi_ck;
alter table public.ans_dedet_produtos add constraint ans_dedet_produtos_epi_ck check (jsonb_typeof(epi) = 'array' and jsonb_array_length(epi) <= 8 and char_length(epi::text) <= 200 and (reentrada_horas is null or reentrada_horas between 0 and 720));
alter table public.ans_dedet_modelos add column if not exists reentrada_horas numeric(5,1);
alter table public.ans_dedet_modelos add column if not exists recomendacoes text;
alter table public.ans_dedet_modelos drop constraint if exists ans_dedet_modelos_d6_ck;
alter table public.ans_dedet_modelos add constraint ans_dedet_modelos_d6_ck check ((reentrada_horas is null or reentrada_horas between 0 and 720) and char_length(recomendacoes) <= 1000);

-- documentos do produto: nunca mudam depois de gravados (trocar = novo documento; o antigo sai de uso e continua valendo nos certificados já emitidos)
create table if not exists public.ans_dedet_docs (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  produto_id uuid not null references public.ans_dedet_produtos(id), tipo text not null check (tipo in ('fispq','bula')),
  nome text not null check (char_length(btrim(nome)) between 1 and 120),
  arquivo text not null check (char_length(arquivo) <= 4200000 and arquivo ~ '^data:(application/pdf|image/(png|jpeg|webp));base64,[A-Za-z0-9+/=]+$'),
  tamanho int, ativo boolean not null default true, trocado_em timestamptz, criado_por uuid, criado timestamptz not null default now());
create index if not exists ans_dedet_docs_p on public.ans_dedet_docs (produto_id) where ativo;
create or replace function ans_privado.dd6_doc_trava() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.arquivo is distinct from old.arquivo or new.nome is distinct from old.nome or new.tipo is distinct from old.tipo or new.produto_id is distinct from old.produto_id or new.espaco is distinct from old.espaco
    or (old.ativo = false and new.ativo = true) then raise exception 'Documento gravado não muda: anexe um novo.'; end if;
  return new;
end $$;
drop trigger if exists dd6_doc_trava on public.ans_dedet_docs;
create trigger dd6_doc_trava before update on public.ans_dedet_docs for each row execute function ans_privado.dd6_doc_trava();

-- ------------------------------------------------------------ 4. o que o aplicador achou no local (vai para o certificado na emissão)
create table if not exists public.ans_dedet_achados (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  encontradas jsonb not null default '[]' check (jsonb_typeof(encontradas) = 'array' and jsonb_array_length(encontradas) <= 20 and char_length(encontradas::text) <= 900),
  grau text check (grau in ('baixo','medio','alto')), recomendacoes text check (char_length(recomendacoes) <= 1000),
  reentrada_horas numeric(5,1) check (reentrada_horas between 0 and 720), atualizado timestamptz not null default now(), atualizado_por uuid);

-- ------------------------------------------------------------ 2. EPI confirmado na saída (um por pessoa por dia)
create table if not exists public.ans_dedet_epi (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pessoa uuid not null, dia date not null, ref uuid unique,
  itens jsonb not null check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 10 and char_length(itens::text) <= 200),
  exigidos jsonb not null default '[]', em timestamptz not null default now(), unique (espaco, pessoa, dia));

-- ------------------------------------------------------------ 5 e 6. setor do cliente: croqui (foto com os números) e mínimo de pontos do contrato; foto de cada ponto
create table if not exists public.ans_dedet_setores (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  cliente_id uuid not null references public.ans_clientes(id) on delete cascade, local_id uuid references public.ans_locais(id) on delete cascade,
  setor text not null check (char_length(btrim(setor)) between 1 and 40), minimo int check (minimo between 0 and 500),
  croqui text check (char_length(croqui) <= 500000 and croqui ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'), atualizado timestamptz not null default now());
create unique index if not exists ans_dedet_setores_u on public.ans_dedet_setores (cliente_id, coalesce(local_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(setor)));
create table if not exists public.ans_dedet_ponto_fotos (
  ponto_id uuid primary key references public.ans_dedet_pontos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  foto text not null check (char_length(foto) <= 300000 and foto ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'), criado timestamptz not null default now());

-- ------------------------------------------------------------ 7. reclamações e ocorrências depois da aplicação
create table if not exists public.ans_dedet_ocorrencias (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, cliente_id uuid references public.ans_clientes(id) on delete set null,
  tipo text not null check (tipo in ('praga_voltou','cheiro','mancha','reacao','dano','outro')), praga text check (char_length(praga) <= 40),
  descricao text not null check (char_length(btrim(descricao)) between 3 and 600), responsavel uuid, prazo date,
  situacao text not null default 'aberta' check (situacao in ('aberta','resolvida')), retorno_pedido uuid references public.ans_pedidos(id) on delete set null,
  resolvida_em timestamptz, resolvida_por uuid, resolucao text check (char_length(resolucao) <= 600), criado_por uuid, criado timestamptz not null default now());
create index if not exists ans_dedet_ocorrencias_e on public.ans_dedet_ocorrencias (espaco, situacao, criado desc);
create index if not exists ans_dedet_ocorrencias_p on public.ans_dedet_ocorrencias (pedido_id);

-- ------------------------------------------------------------ 8. habilitação dos aplicadores
create table if not exists public.ans_dedet_habilitacoes (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, pessoa uuid not null,
  nome text not null check (char_length(btrim(nome)) between 2 and 80), numero text check (char_length(numero) <= 60), emissor text check (char_length(emissor) <= 80),
  emitido date, validade date, ativo boolean not null default true, criado_por uuid, criado timestamptz not null default now(), atualizado timestamptz not null default now());
create index if not exists ans_dedet_habilitacoes_e on public.ans_dedet_habilitacoes (espaco, pessoa) where ativo;

-- ------------------------------------------------------------ 9 e 10. cada vez que o link de uma versão foi mandado ao cliente
create table if not exists public.ans_dedet_cert_envios (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  certificado_id uuid not null references public.ans_certificados(id) on delete cascade, canal text not null default 'whatsapp' check (canal in ('whatsapp','link','outro')),
  por uuid, em timestamptz not null default now());
create index if not exists ans_dedet_cert_envios_c on public.ans_dedet_cert_envios (certificado_id);

-- o que esta parte põe no certificado, fotografado na emissão de cada versão (igual ao ans_dedet_cert_extra do 34)
create table if not exists public.ans_dedet_cert_extra6 (
  certificado_id uuid primary key references public.ans_certificados(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  dados jsonb not null default '{}', criado timestamptz not null default now());

-- ------------------------------------------------------------ 14. onde fica (empresa, cliente ou local), para a rota
create table if not exists public.ans_dedet_coords (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, alvo uuid not null,
  lat numeric(9,6) not null check (lat between -90 and 90), lng numeric(9,6) not null check (lng between -180 and 180), atualizado timestamptz not null default now(), por uuid, unique (espaco, alvo));

-- ------------------------------------------------------------ 11. recebido na porta: desfeito fica guardado; decisão do que não bateu
alter table public.ans_dedet_recebidos add column if not exists desfeito_por uuid;
alter table public.ans_dedet_recebidos add column if not exists desfeito_em timestamptz;
alter table public.ans_dedet_recebidos add column if not exists decisao text;
alter table public.ans_dedet_recebidos add column if not exists decisao_valor numeric(12,2);
alter table public.ans_dedet_recebidos add column if not exists decisao_motivo text;
alter table public.ans_dedet_recebidos add column if not exists decisao_por uuid;
alter table public.ans_dedet_recebidos add column if not exists decisao_em timestamptz;
alter table public.ans_dedet_recebidos add column if not exists decisao_lanc uuid references public.ans_lancamentos(id) on delete set null;
alter table public.ans_dedet_recebidos add column if not exists acertado_em timestamptz;
alter table public.ans_dedet_recebidos add column if not exists acertado_por uuid;
alter table public.ans_dedet_recebidos drop constraint if exists ans_dedet_recebidos_situacao_check;
alter table public.ans_dedet_recebidos add constraint ans_dedet_recebidos_situacao_check check (situacao in ('conferir','conferido','nao_bateu','desfeito'));
alter table public.ans_dedet_recebidos drop constraint if exists ans_dedet_recebidos_dec_ck;
alter table public.ans_dedet_recebidos add constraint ans_dedet_recebidos_dec_ck check ((decisao is null or decisao in ('cobrar','descontar')) and (decisao_valor is null or (decisao_valor > 0 and decisao_valor <= 1000000))
  and char_length(decisao_motivo) <= 200 and (situacao <> 'desfeito' or (desfeito_em is not null and desfeito_por is not null)));

-- ------------------------------------------------------------ segurança: leitura direta só do que a pessoa já vê; gravação só pelas funções
alter table public.ans_dedet_docs enable row level security;
alter table public.ans_dedet_achados enable row level security;
alter table public.ans_dedet_epi enable row level security;
alter table public.ans_dedet_setores enable row level security;
alter table public.ans_dedet_ponto_fotos enable row level security;
alter table public.ans_dedet_ocorrencias enable row level security;
alter table public.ans_dedet_habilitacoes enable row level security;
alter table public.ans_dedet_cert_envios enable row level security;
alter table public.ans_dedet_cert_extra6 enable row level security;
alter table public.ans_dedet_coords enable row level security;
revoke all on public.ans_dedet_docs, public.ans_dedet_achados, public.ans_dedet_epi, public.ans_dedet_setores, public.ans_dedet_ponto_fotos, public.ans_dedet_ocorrencias,
  public.ans_dedet_habilitacoes, public.ans_dedet_cert_envios, public.ans_dedet_cert_extra6, public.ans_dedet_coords from public, anon, authenticated;
grant select on public.ans_dedet_achados, public.ans_dedet_epi, public.ans_dedet_ocorrencias, public.ans_dedet_habilitacoes, public.ans_dedet_cert_envios to authenticated;
drop policy if exists le on public.ans_dedet_achados;
create policy le on public.ans_dedet_achados for select to authenticated using (ans_privado.vejo_pedido(pedido_id));
drop policy if exists le on public.ans_dedet_epi;
create policy le on public.ans_dedet_epi for select to authenticated using (pessoa = (select auth.uid()) or espaco in (select ans_privado.meus('vertudo')));
drop policy if exists le on public.ans_dedet_ocorrencias;
create policy le on public.ans_dedet_ocorrencias for select to authenticated using (espaco in (select ans_privado.meus('vertudo')) or responsavel = (select auth.uid()));
drop policy if exists le on public.ans_dedet_habilitacoes;
create policy le on public.ans_dedet_habilitacoes for select to authenticated using (espaco in (select ans_privado.meus('vertudo')) or pessoa = (select auth.uid()));
drop policy if exists le on public.ans_dedet_cert_envios;
create policy le on public.ans_dedet_cert_envios for select to authenticated using (espaco in (select ans_privado.meus('vertudo')));
-- docs, setores (croqui), fotos de ponto, coordenadas e o extra do certificado: só pelas funções (arquivos grandes e o que é do cliente)

-- ------------------------------------------------------------ o que vai no certificado (e na prévia)
create or replace function ans_privado.dd6_extra(p_pedido uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'encontradas', case when jsonb_array_length(coalesce(x.encontradas, '[]')) > 0 then x.encontradas end,
    'grau', x.grau,
    'recomendacoes', coalesce(nullif(btrim(x.recomendacoes), ''), nullif(btrim(m.recomendacoes), '')),
    'reentrada_horas', coalesce(x.reentrada_horas, m.reentrada_horas,
      (select max(d.reentrada_horas) from jsonb_array_elements(a.produtos) e join public.ans_dedet_produtos d on d.id::text = e ->> 'produto_id' and d.espaco = a.espaco)),
    'docs', (select jsonb_agg(jsonb_build_object('id', dc.id, 'tipo', dc.tipo, 'nome', dc.nome, 'produto', d.nome, 'registro', d.registro) order by d.nome, dc.tipo, dc.criado)
      from public.ans_dedet_docs dc join public.ans_dedet_produtos d on d.id = dc.produto_id
      where dc.ativo and dc.espaco = a.espaco and exists (select 1 from jsonb_array_elements(a.produtos) e where e ->> 'produto_id' = d.id::text))))
  from public.ans_aplicacoes a left join public.ans_dedet_achados x on x.pedido_id = a.pedido_id left join public.ans_dedet_modelos m on m.id = a.modelo_id
  where a.pedido_id = p_pedido $$;

create or replace function ans_privado.dd6_cert_extra() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ans_dedet_cert_extra6 (certificado_id, espaco, dados) values (new.id, new.espaco, coalesce(ans_privado.dd6_extra(new.pedido_id), '{}')) on conflict (certificado_id) do nothing;
  return null;
end $$;
drop trigger if exists zz_dd6_extra on public.ans_certificados;
create trigger zz_dd6_extra after insert on public.ans_certificados for each row execute function ans_privado.dd6_cert_extra();

-- a versão do certificado pelo token (o da versão, ou o da aplicação, que leva à versão que vale)
create or replace function ans_privado.dd6_cert(p_token uuid) returns public.ans_certificados language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_certificados;
begin
  select * into c from public.ans_certificados where token = p_token;
  if not found then select x.* into c from public.ans_certificados x join public.ans_aplicacoes a on a.pedido_id = x.pedido_id where a.token = p_token and x.substituido_em is null; end if;
  return c;
end $$;

-- página do certificado (sem login, pelo link secreto): o que foi congelado na emissão
create or replace function public.ans_dedet6_cert(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_certificados := ans_privado.dd6_cert(p_token);
begin
  if c.id is null then return null; end if;
  return coalesce((select e.dados from public.ans_dedet_cert_extra6 e where e.certificado_id = c.id), '{}');
end $$;
-- o arquivo de um documento, só se ele foi congelado naquela versão do certificado
create or replace function public.ans_dedet6_cert_doc(p_token uuid, p_doc uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_certificados := ans_privado.dd6_cert(p_token);
begin
  if c.id is null or not exists (select 1 from public.ans_dedet_cert_extra6 e, jsonb_array_elements(coalesce(e.dados -> 'docs', '[]')) d where e.certificado_id = c.id and d ->> 'id' = p_doc::text) then return null; end if;
  return (select jsonb_build_object('nome', dc.nome, 'tipo', dc.tipo, 'arquivo', dc.arquivo) from public.ans_dedet_docs dc where dc.id = p_doc and dc.espaco = c.espaco);
end $$;

-- ------------------------------------------------------------ 1. EPI, reentrada e documentos do produto
create or replace function ans_privado.dd6_epis(j jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(distinct e) filter (where e in ('luva','mascara','oculos','macacao','bota','kit')), '[]')
  from jsonb_array_elements_text(case when jsonb_typeof(j) = 'array' then j else '[]'::jsonb end) e $$;
create or replace function public.ans_dedet6_produto(p_produto uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.ans_dedet_produtos; h numeric := ans_privado.dd_num(p, 'reentrada_horas');
begin
  select * into d from public.ans_dedet_produtos where id = p_produto; if not found then raise exception 'Produto não encontrado.'; end if;
  perform ans_privado.exige(d.espaco, 'cadastra');
  if h is not null and (h < 0 or h > 720) then raise exception 'Reentrada vai de 0 a 720 horas.'; end if;
  update public.ans_dedet_produtos set epi = case when p ? 'epi' then ans_privado.dd6_epis(p -> 'epi') else epi end, reentrada_horas = case when p ? 'reentrada_horas' then round(h, 1) else reentrada_horas end, atualizado = now()
    where id = d.id returning * into d;
  return to_jsonb(d) - 'espaco';
end $$;
create or replace function public.ans_dedet6_modelo(p_modelo uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.ans_dedet_modelos; h numeric := ans_privado.dd_num(p, 'reentrada_horas');
begin
  select * into m from public.ans_dedet_modelos where id = p_modelo; if not found then raise exception 'Modelo não encontrado.'; end if;
  perform ans_privado.exige(m.espaco, 'cadastra');
  if h is not null and (h < 0 or h > 720) then raise exception 'Reentrada vai de 0 a 720 horas.'; end if;
  update public.ans_dedet_modelos set reentrada_horas = case when p ? 'reentrada_horas' then round(h, 1) else reentrada_horas end,
    recomendacoes = case when p ? 'recomendacoes' then ans_privado.dd_txt(p, 'recomendacoes', 1000) else recomendacoes end where id = m.id returning * into m;
  return to_jsonb(m) - 'espaco';
end $$;
create or replace function public.ans_dedet6_doc_anexar(p_produto uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.ans_dedet_produtos; t text := p ->> 'tipo'; n text := ans_privado.dd_txt(p, 'nome', 120); a text := p ->> 'arquivo'; r public.ans_dedet_docs;
begin
  select * into d from public.ans_dedet_produtos where id = p_produto; if not found then raise exception 'Produto não encontrado.'; end if;
  perform ans_privado.exige(d.espaco, 'cadastra');
  if t is null or t not in ('fispq','bula') then raise exception 'Escolha se é a FISPQ ou a bula.'; end if;
  if a is null or char_length(a) > 4200000 then raise exception 'O arquivo passa de 3 MB. Mande um PDF menor ou uma foto.'; end if;
  if a !~ '^data:(application/pdf|image/(png|jpeg|webp));base64,[A-Za-z0-9+/=]+$' then raise exception 'Mande um PDF ou uma foto (JPG, PNG ou WEBP).'; end if;
  if (select count(*) from public.ans_dedet_docs x where x.produto_id = d.id) >= 40 then raise exception 'Este produto já tem 40 documentos guardados.'; end if;
  update public.ans_dedet_docs set ativo = false, trocado_em = now() where produto_id = d.id and tipo = t and ativo; -- o anterior sai de uso (continua nos certificados já emitidos)
  insert into public.ans_dedet_docs (espaco, produto_id, tipo, nome, arquivo, tamanho, criado_por)
    values (d.espaco, d.id, t, coalesce(n, case t when 'fispq' then 'FISPQ ' else 'Bula ' end || d.nome), a, (char_length(a) * 3 / 4), auth.uid()) returning * into r;
  return to_jsonb(r) - 'espaco' - 'arquivo';
end $$;
create or replace function public.ans_dedet6_doc_tirar(p_doc uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_docs;
begin
  select * into r from public.ans_dedet_docs where id = p_doc; if not found then raise exception 'Documento não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'cadastra');
  update public.ans_dedet_docs set ativo = false, trocado_em = now() where id = r.id and ativo;
end $$;
create or replace function public.ans_dedet6_docs(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(d) - 'espaco' - 'arquivo' order by d.produto_id, d.tipo) from public.ans_dedet_docs d where d.espaco = p_espaco and d.ativo), '[]');
end $$;
create or replace function public.ans_dedet6_doc(p_doc uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r public.ans_dedet_docs;
begin
  select * into r from public.ans_dedet_docs where id = p_doc; if not found or not nexo_privado.sou_membro(r.espaco) then raise exception 'Documento não encontrado.'; end if;
  return jsonb_build_object('nome', r.nome, 'tipo', r.tipo, 'arquivo', r.arquivo);
end $$;

-- ------------------------------------------------------------ 4. pragas encontradas, grau, recomendações e reentrada (o aplicador ajusta; o padrão vem do modelo e do produto)
create or replace function public.ans_dedet6_aplic(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; enc jsonb := '[]'; t text; g text := nullif(p ->> 'grau', ''); h numeric := ans_privado.dd_num(p, 'reentrada_horas'); r public.ans_dedet_achados;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not ans_privado.vejo_pedido(v.id) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Esta aplicação foi cancelada.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  if jsonb_typeof(p -> 'encontradas') = 'array' then
    for t in select btrim(e) from jsonb_array_elements_text(p -> 'encontradas') e loop if char_length(t) between 1 and 40 and not enc ? t then enc := enc || to_jsonb(t); end if; end loop; end if;
  if jsonb_array_length(enc) > 20 then raise exception 'No máximo 20 pragas encontradas.'; end if;
  if g is not null and g not in ('baixo','medio','alto') then raise exception 'Grau de infestação: baixo, médio ou alto.'; end if;
  if h is not null and (h < 0 or h > 720) then raise exception 'Reentrada vai de 0 a 720 horas.'; end if;
  insert into public.ans_dedet_achados (pedido_id, espaco, encontradas, grau, recomendacoes, reentrada_horas, atualizado, atualizado_por)
    values (v.id, v.espaco, enc, g, ans_privado.dd_txt(p, 'recomendacoes', 1000), round(h, 1), now(), auth.uid())
    on conflict (pedido_id) do update set encontradas = excluded.encontradas, grau = excluded.grau, recomendacoes = excluded.recomendacoes, reentrada_horas = excluded.reentrada_horas, atualizado = now(), atualizado_por = auth.uid()
    returning * into r;
  return to_jsonb(r) - 'espaco';
end $$;

-- ------------------------------------------------------------ 2. EPI do dia: o que os produtos das aplicações pedem
create or replace function ans_privado.dd6_epi_pede(e uuid, u uuid, d date) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(distinct x) filter (where x is not null), '[]') from (
    select jsonb_array_elements_text(pr.epi) x
    from public.ans_pedidos p left join public.ans_aplicacoes a on a.pedido_id = p.id left join public.ans_dedet_clientes dc on dc.cliente_id = p.cliente_id
      left join public.ans_dedet_modelos m on m.id = coalesce(a.modelo_id, dc.modelo_id)
      join public.ans_dedet_produtos pr on pr.espaco = e and (
        exists (select 1 from jsonb_array_elements(coalesce(a.produtos, '[]')) y where y ->> 'produto_id' = pr.id::text)
        or (jsonb_array_length(coalesce(a.produtos, '[]')) = 0 and exists (select 1 from jsonb_array_elements(coalesce(m.produtos, '[]')) y where y ->> 'produto_id' = pr.id::text)))
    where p.espaco = e and p.responsavel = u and p.tipo = 'servico' and p.etapa not in ('cancelado') and (p.agendado at time zone 'America/Sao_Paulo')::date = d) z $$;
create or replace function public.ans_dedet6_epi(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d date := coalesce(ans_privado.dd_data(p, 'dia'), ans_privado.hoje()); rf uuid := ans_privado.dd_uuid(p, 'ref'); it jsonb := ans_privado.dd6_epis(p -> 'itens'); pede jsonb; falta text; r public.ans_dedet_epi;
begin
  perform ans_privado.exige(p_espaco, 'mover');
  if d not between ans_privado.hoje() - 1 and ans_privado.hoje() + 1 then raise exception 'O EPI é confirmado no dia da saída.'; end if;
  if rf is not null then select * into r from public.ans_dedet_epi where ref = rf; if found then if r.pessoa <> auth.uid() then raise exception 'Anotação repetida.'; end if; return to_jsonb(r) - 'espaco'; end if; end if;
  pede := ans_privado.dd6_epi_pede(p_espaco, auth.uid(), d);
  select string_agg(case x when 'luva' then 'luvas' when 'mascara' then 'máscara' when 'oculos' then 'óculos' when 'macacao' then 'macacão' when 'bota' then 'botas' else 'kit de emergência' end, ', ')
    into falta from jsonb_array_elements_text(pede) x where not it ? x;
  if falta is not null then raise exception 'Falta confirmar: %.', falta; end if;
  if jsonb_array_length(it) = 0 then raise exception 'Marque o EPI que você está levando.'; end if;
  insert into public.ans_dedet_epi (espaco, pessoa, dia, ref, itens, exigidos) values (p_espaco, auth.uid(), d, rf, it, pede)
    on conflict (espaco, pessoa, dia) do update set itens = excluded.itens, exigidos = excluded.exigidos, em = now() returning * into r;
  return to_jsonb(r) - 'espaco';
end $$;

-- ------------------------------------------------------------ 8. habilitação: quem não tem nenhuma válida no dia
create or replace function ans_privado.dd6_habil_ok(e uuid, u uuid, d date) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ans_dedet_habilitacoes h where h.espaco = e and h.pessoa = u and h.ativo and (h.validade is null or h.validade >= d)) $$;

-- o dia de trabalho: EPI pedido e confirmado (meu e, para o escritório, de cada aplicador), habilitação e documentos da empresa vencidos no dia
create or replace function public.ans_dedet6_dia(p_espaco uuid, p_dia date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := coalesce(p_dia, ans_privado.hoje()); vt boolean; cf public.ans_config;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  vt := ans_privado.pode(p_espaco, 'vertudo'); select * into cf from public.ans_config where espaco = p_espaco;
  return jsonb_build_object('dia', d,
    'eu', jsonb_build_object('visitas', (select count(*) from public.ans_pedidos p where p.espaco = p_espaco and p.responsavel = auth.uid() and p.tipo = 'servico' and p.etapa not in ('cancelado') and (p.agendado at time zone 'America/Sao_Paulo')::date = d),
      'pede', ans_privado.dd6_epi_pede(p_espaco, auth.uid(), d), 'epi', (select to_jsonb(x) - 'espaco' from public.ans_dedet_epi x where x.espaco = p_espaco and x.pessoa = auth.uid() and x.dia = d),
      'habilitado', ans_privado.dd6_habil_ok(p_espaco, auth.uid(), d)),
    'equipe', case when vt then coalesce((select jsonb_agg(jsonb_build_object('pessoa', q.u, 'nome', ans_privado.nome_de(p_espaco, q.u), 'visitas', q.n, 'saida', q.saida,
        'pede', ans_privado.dd6_epi_pede(p_espaco, q.u, d), 'epi', (select to_jsonb(x) - 'espaco' from public.ans_dedet_epi x where x.espaco = p_espaco and x.pessoa = q.u and x.dia = d),
        'habilitado', ans_privado.dd6_habil_ok(p_espaco, q.u, d)) order by q.saida)
      from (select p.responsavel u, count(*) n, min(p.agendado) saida from public.ans_pedidos p where p.espaco = p_espaco and p.responsavel is not null and p.tipo = 'servico' and p.etapa not in ('cancelado')
              and (p.agendado at time zone 'America/Sao_Paulo')::date = d and ans_privado.na_unidade(p_espaco, p.unidade_id) group by p.responsavel) q), '[]') end,
    'vencidos', jsonb_strip_nulls(jsonb_build_object('licenca', case when cf.licenca_validade < d then cf.licenca_validade end, 'rt', case when (to_jsonb(cf) ->> 'rt_validade')::date < d then (to_jsonb(cf) ->> 'rt_validade')::date end)));
end $$;

-- ------------------------------------------------------------ 8. cadastro da habilitação e a lista com o aviso de vencimento
create or replace function public.ans_dedet6_habilitacao(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i uuid := ans_privado.dd_uuid(p, 'id'); u uuid := ans_privado.dd_uuid(p, 'pessoa'); n text := ans_privado.dd_txt(p, 'nome', 80); r public.ans_dedet_habilitacoes;
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if i is not null then
    select * into r from public.ans_dedet_habilitacoes where id = i and espaco = p_espaco; if not found then raise exception 'Habilitação não encontrada.'; end if;
    if coalesce((p ->> 'tirar')::boolean, false) then update public.ans_dedet_habilitacoes set ativo = false, atualizado = now() where id = i returning * into r; return to_jsonb(r) - 'espaco'; end if;
    u := r.pessoa;
  end if;
  if u is null or not exists (select 1 from public.nexo_membros m where m.espaco = p_espaco and m.usuario = u) then raise exception 'Escolha a pessoa da equipe.'; end if;
  if n is null or char_length(n) < 2 then raise exception 'Escreva o nome do treinamento ou certificado.'; end if;
  if ans_privado.dd_data(p, 'validade') is not null and ans_privado.dd_data(p, 'emitido') is not null and ans_privado.dd_data(p, 'validade') < ans_privado.dd_data(p, 'emitido') then raise exception 'A validade vem depois da emissão.'; end if;
  if i is null then
    if (select count(*) from public.ans_dedet_habilitacoes h where h.espaco = p_espaco and h.pessoa = u and h.ativo) >= 30 then raise exception 'Esta pessoa já tem 30 habilitações.'; end if;
    insert into public.ans_dedet_habilitacoes (espaco, pessoa, nome, numero, emissor, emitido, validade, criado_por)
      values (p_espaco, u, n, ans_privado.dd_txt(p, 'numero', 60), ans_privado.dd_txt(p, 'emissor', 80), ans_privado.dd_data(p, 'emitido'), ans_privado.dd_data(p, 'validade'), auth.uid()) returning * into r;
  else
    update public.ans_dedet_habilitacoes set nome = n, numero = ans_privado.dd_txt(p, 'numero', 60), emissor = ans_privado.dd_txt(p, 'emissor', 80), emitido = ans_privado.dd_data(p, 'emitido'),
      validade = ans_privado.dd_data(p, 'validade'), atualizado = now() where id = i returning * into r;
  end if;
  return to_jsonb(r) - 'espaco';
end $$;
create or replace function public.ans_dedet6_habilitacoes(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare vt boolean; av int;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  vt := ans_privado.pode(p_espaco, 'vertudo'); av := coalesce((select (to_jsonb(c) ->> 'dd_aviso_dias')::int from public.ans_config c where c.espaco = p_espaco), 30);
  return jsonb_build_object('aviso_dias', av, 'pessoas', coalesce((select jsonb_agg(jsonb_build_object('pessoa', m.usuario, 'nome', ans_privado.nome_de(p_espaco, m.usuario),
      'cargo', ans_privado.cargo_de(m.papel, m.permissoes, p_espaco), 'valida', ans_privado.dd6_habil_ok(p_espaco, m.usuario, ans_privado.hoje()),
      'lista', coalesce((select jsonb_agg(to_jsonb(h) - 'espaco' order by h.validade nulls last, h.nome) from public.ans_dedet_habilitacoes h where h.espaco = p_espaco and h.pessoa = m.usuario and h.ativo), '[]'))
      order by ans_privado.nome_de(p_espaco, m.usuario))
    from public.nexo_membros m where m.espaco = p_espaco and (vt or m.usuario = auth.uid())
      and (m.usuario = auth.uid() or ans_privado.cargo_de(m.papel, m.permissoes, p_espaco) = 'tecnico' or exists (select 1 from public.ans_dedet_habilitacoes h where h.espaco = p_espaco and h.pessoa = m.usuario and h.ativo)
        or exists (select 1 from public.ans_aplicacoes a join public.ans_pedidos p on p.id = a.pedido_id where a.espaco = p_espaco and p.responsavel = m.usuario))), '[]'));
end $$;

-- ------------------------------------------------------------ 5 e 6. croqui e mínimo por setor, foto do ponto, alertas dos pontos
create or replace function public.ans_dedet6_setor(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c uuid := ans_privado.dd_uuid(p, 'cliente_id'); l uuid := ans_privado.dd_uuid(p, 'local_id'); s text := ans_privado.dd_txt(p, 'setor', 40); mi int; cr text := p ->> 'croqui'; r public.ans_dedet_setores;
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if c is null or not exists (select 1 from public.ans_clientes x where x.id = c and x.espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
  if l is not null and not exists (select 1 from public.ans_locais x where x.id = l and x.cliente_id = c) then raise exception 'Endereço não encontrado.'; end if;
  if s is null then raise exception 'Escreva o setor.'; end if;
  mi := nullif(p ->> 'minimo', '')::int; if mi is not null and (mi < 0 or mi > 500) then raise exception 'O mínimo vai de 0 a 500 pontos.'; end if;
  if cr is not null and cr <> '' and (char_length(cr) > 500000 or cr !~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$') then raise exception 'Mande uma foto (JPG, PNG ou WEBP) menor.'; end if;
  select * into r from public.ans_dedet_setores x where x.cliente_id = c and coalesce(x.local_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(l, '00000000-0000-0000-0000-000000000000'::uuid) and lower(btrim(x.setor)) = lower(s);
  if found then
    update public.ans_dedet_setores set minimo = case when p ? 'minimo' then nullif(mi, 0) else minimo end, croqui = case when p ? 'croqui' then nullif(cr, '') else croqui end, atualizado = now() where id = r.id returning * into r;
  else
    insert into public.ans_dedet_setores (espaco, cliente_id, local_id, setor, minimo, croqui) values (p_espaco, c, l, s, nullif(mi, 0), nullif(cr, '')) returning * into r;
  end if;
  return to_jsonb(r) - 'espaco' - 'croqui' || jsonb_build_object('croqui', r.croqui is not null);
end $$;
create or replace function public.ans_dedet6_ponto_foto(p_ponto uuid, p_foto text) returns void language plpgsql security definer set search_path = '' as $$
declare pt public.ans_dedet_pontos;
begin
  select * into pt from public.ans_dedet_pontos where id = p_ponto; if not found then raise exception 'Ponto não encontrado.'; end if;
  perform ans_privado.exige(pt.espaco, 'mover');
  if not (ans_privado.pode(pt.espaco, 'vertudo') or ans_privado.dd_cliente_meu(pt.cliente_id)) then raise exception 'Ponto não encontrado.'; end if;
  if p_foto is null or p_foto = '' then delete from public.ans_dedet_ponto_fotos where ponto_id = pt.id; return; end if;
  if char_length(p_foto) > 300000 or p_foto !~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$' then raise exception 'Mande uma foto (JPG, PNG ou WEBP) menor.'; end if;
  insert into public.ans_dedet_ponto_fotos (ponto_id, espaco, foto) values (pt.id, pt.espaco, p_foto) on conflict (ponto_id) do update set foto = excluded.foto, criado = now();
end $$;
-- uma imagem: croqui de um setor (id do setor) ou foto de um ponto (id do ponto)
create or replace function public.ans_dedet6_imagem(p_id uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare s public.ans_dedet_setores; pt public.ans_dedet_pontos;
begin
  select * into s from public.ans_dedet_setores where id = p_id;
  if found then if not (s.espaco in (select ans_privado.meus('vertudo')) or ans_privado.dd_cliente_meu(s.cliente_id)) then return null; end if; return s.croqui; end if;
  select * into pt from public.ans_dedet_pontos where id = p_id;
  if not found or not (pt.espaco in (select ans_privado.meus('vertudo')) or ans_privado.dd_cliente_meu(pt.cliente_id)) then return null; end if;
  return (select f.foto from public.ans_dedet_ponto_fotos f where f.ponto_id = pt.id);
end $$;

-- alertas dos pontos de um cliente (e endereço): consumida nas 2 últimas visitas, danificada em 2 das 3 últimas, setor abaixo do mínimo
create or replace function ans_privado.dd6_alertas(c uuid, l uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  with pt as (select p.* from public.ans_dedet_pontos p where p.cliente_id = c and p.ativo and (l is null or p.local_id is null or p.local_id = l)),
  ult as (select v.ponto_id, v.situacao, row_number() over (partition by v.ponto_id order by v.em desc) n from public.ans_dedet_pontos_visita v join pt on pt.id = v.ponto_id where v.situacao <> 'sem_acesso'),
  a1 as (select pt.setor, pt.codigo, 'consumida' tipo, 'Isca consumida nas 2 últimas visitas' texto from pt where (select count(*) from ult u where u.ponto_id = pt.id and u.n <= 2 and u.situacao = 'consumida') = 2),
  a2 as (select pt.setor, pt.codigo, 'danificada' tipo, 'Danificado em ' || (select count(*) from ult u where u.ponto_id = pt.id and u.n <= 3 and u.situacao = 'danificada') || ' das 3 últimas visitas' texto
         from pt where (select count(*) from ult u where u.ponto_id = pt.id and u.n <= 3 and u.situacao = 'danificada') >= 2),
  a3 as (select s.setor, null::text codigo, 'minimo' tipo, 'Tem ' || (select count(*) from pt where lower(btrim(pt.setor)) = lower(btrim(s.setor))) || ' de ' || s.minimo || ' pontos do contrato' texto
         from public.ans_dedet_setores s where s.cliente_id = c and s.minimo > 0 and (l is null or s.local_id is null or s.local_id = l)
           and (select count(*) from pt where lower(btrim(pt.setor)) = lower(btrim(s.setor)) and (s.local_id is null or pt.local_id is not distinct from s.local_id)) < s.minimo)
  select coalesce(jsonb_agg(jsonb_build_object('setor', x.setor, 'codigo', x.codigo, 'tipo', x.tipo, 'texto', x.texto) order by x.tipo, x.setor, x.codigo), '[]') from (select * from a1 union all select * from a2 union all select * from a3) x $$;

-- na visita: setores com croqui e mínimo, pontos com foto, alertas e o que o aplicador achou
create or replace function public.ans_dedet6_visita(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not nexo_privado.sou_membro(v.espaco) or not ans_privado.vejo_pedido(v.id) then raise exception 'Aplicação não encontrada.'; end if;
  return jsonb_build_object(
    'setores', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'setor', s.setor, 'minimo', s.minimo, 'croqui', s.croqui is not null, 'local_id', s.local_id) order by s.setor)
      from public.ans_dedet_setores s where s.cliente_id = v.cliente_id and (v.local_id is null or s.local_id is null or s.local_id = v.local_id)), '[]'),
    'fotos', coalesce((select jsonb_agg(f.ponto_id) from public.ans_dedet_ponto_fotos f join public.ans_dedet_pontos pt on pt.id = f.ponto_id where pt.cliente_id = v.cliente_id), '[]'),
    'alertas', case when v.cliente_id is null then '[]'::jsonb else ans_privado.dd6_alertas(v.cliente_id, v.local_id) end,
    'achados', (select to_jsonb(x) - 'espaco' from public.ans_dedet_achados x where x.pedido_id = v.id),
    'ocorrencias', coalesce((select jsonb_agg(to_jsonb(o) - 'espaco' order by o.criado desc) from public.ans_dedet_ocorrencias o where o.pedido_id = v.id or o.retorno_pedido = v.id), '[]'),
    'extra', ans_privado.dd6_extra(v.id));
end $$;
-- tela de pontos do cliente: setores (com e sem croqui, mínimo e quantos pontos tem) e os alertas
create or replace function public.ans_dedet6_setores(p_cliente uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_clientes;
begin
  select * into c from public.ans_clientes where id = p_cliente;
  if not found or not nexo_privado.sou_membro(c.espaco) or not (ans_privado.pode(c.espaco, 'vertudo') or ans_privado.dd_cliente_meu(c.id)) then raise exception 'Cliente não encontrado.'; end if;
  return jsonb_build_object(
    'setores', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'setor', s.setor, 'local_id', s.local_id, 'minimo', s.minimo, 'croqui', s.croqui is not null,
        'pontos', (select count(*) from public.ans_dedet_pontos pt where pt.cliente_id = c.id and pt.ativo and lower(btrim(pt.setor)) = lower(btrim(s.setor)) and (s.local_id is null or pt.local_id is not distinct from s.local_id))) order by s.setor)
      from public.ans_dedet_setores s where s.cliente_id = c.id), '[]'),
    'fotos', coalesce((select jsonb_agg(f.ponto_id) from public.ans_dedet_ponto_fotos f join public.ans_dedet_pontos pt on pt.id = f.ponto_id where pt.cliente_id = c.id), '[]'),
    'alertas', ans_privado.dd6_alertas(c.id, null));
end $$;
-- no início do escritório: os alertas de pontos de todos os clientes com pontos
create or replace function public.ans_dedet6_alertas(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if not ans_privado.pode(p_espaco, 'vertudo') then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('cliente_id', x.cliente_id, 'cliente', c.nome, 'alertas', x.a) order by c.nome)
    from (select q.cliente_id, ans_privado.dd6_alertas(q.cliente_id, null) a from (select distinct p.cliente_id from public.ans_dedet_pontos p where p.espaco = p_espaco and p.ativo
          union select s.cliente_id from public.ans_dedet_setores s where s.espaco = p_espaco and s.minimo > 0) q) x
    join public.ans_clientes c on c.id = x.cliente_id where jsonb_array_length(x.a) > 0), '[]');
end $$;

-- ------------------------------------------------------------ 7. reclamações
create or replace function public.ans_dedet6_ocorrencia(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i uuid := ans_privado.dd_uuid(p, 'id'); pd uuid := ans_privado.dd_uuid(p, 'pedido_id'); t text := p ->> 'tipo'; ds text := ans_privado.dd_txt(p, 'descricao', 600); u uuid := ans_privado.dd_uuid(p, 'responsavel');
  v public.ans_pedidos; r public.ans_dedet_ocorrencias;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if i is not null then select * into r from public.ans_dedet_ocorrencias where id = i and espaco = p_espaco; if not found then raise exception 'Reclamação não encontrada.'; end if; pd := r.pedido_id; end if;
  select * into v from public.ans_pedidos where id = pd and espaco = p_espaco;
  if not found or not ans_privado.vejo_pedido(v.id) or not exists (select 1 from public.ans_aplicacoes a where a.pedido_id = v.id) then raise exception 'Escolha a aplicação que gerou a reclamação.'; end if;
  if t is null or t not in ('praga_voltou','cheiro','mancha','reacao','dano','outro') then raise exception 'Escolha o tipo da reclamação.'; end if;
  if ds is null or char_length(ds) < 3 then raise exception 'Escreva o que o cliente reclamou.'; end if;
  if u is not null and not exists (select 1 from public.nexo_membros m where m.espaco = p_espaco and m.usuario = u) then raise exception 'Escolha o responsável da equipe.'; end if;
  if i is null then
    insert into public.ans_dedet_ocorrencias (espaco, pedido_id, cliente_id, tipo, praga, descricao, responsavel, prazo, criado_por)
      values (p_espaco, v.id, v.cliente_id, t, ans_privado.dd_txt(p, 'praga', 40), ds, u, ans_privado.dd_data(p, 'prazo'), auth.uid()) returning * into r;
    insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (p_espaco, v.id, 'evento', left('Reclamação do cliente: ' || ds, 300));
  else
    update public.ans_dedet_ocorrencias set tipo = t, praga = ans_privado.dd_txt(p, 'praga', 40), descricao = ds, responsavel = u, prazo = ans_privado.dd_data(p, 'prazo') where id = i returning * into r;
  end if;
  return to_jsonb(r) - 'espaco';
end $$;
-- retorno sem cobrar ligado à aplicação original (garantia; fora do prazo só a gestão, igual ao "voltou em garantia")
create or replace function public.ans_dedet6_ocorrencia_retorno(p_id uuid, p_quando timestamptz default null, p_responsavel uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_ocorrencias; novo uuid;
begin
  select * into r from public.ans_dedet_ocorrencias where id = p_id for update; if not found then raise exception 'Reclamação não encontrada.'; end if;
  perform ans_privado.exige(r.espaco, 'vender');
  if not ans_privado.vejo_pedido(r.pedido_id) then raise exception 'Reclamação não encontrada.'; end if;
  if r.situacao = 'resolvida' then raise exception 'Esta reclamação já foi resolvida.'; end if;
  if r.retorno_pedido is not null and exists (select 1 from public.ans_pedidos x where x.id = r.retorno_pedido and x.etapa <> 'cancelado') then raise exception 'O retorno desta reclamação já foi marcado.'; end if;
  novo := public.ans_voltou_garantia(r.pedido_id, jsonb_build_object('motivo', left('Reclamação: ' || r.descricao, 300), 'excecao', true, 'responsavel', coalesce(p_responsavel, r.responsavel)));
  if (select garantia_cobra from public.ans_pedidos where id = novo) then raise exception 'Este retorno seria cobrado.'; end if;
  if p_quando is not null then perform public.ans_remarcar(novo, p_quando, coalesce(p_responsavel, r.responsavel, (select responsavel from public.ans_pedidos where id = novo))); end if;
  update public.ans_dedet_ocorrencias set retorno_pedido = novo, responsavel = coalesce(p_responsavel, responsavel) where id = r.id returning * into r;
  return to_jsonb(r) - 'espaco' || jsonb_build_object('numero', (select numero from public.ans_pedidos where id = novo));
end $$;
create or replace function public.ans_dedet6_ocorrencia_resolver(p_id uuid, p_resolucao text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_ocorrencias;
begin
  select * into r from public.ans_dedet_ocorrencias where id = p_id for update; if not found then raise exception 'Reclamação não encontrada.'; end if;
  perform ans_privado.exige(r.espaco, 'mover');
  if not (ans_privado.pode(r.espaco, 'vender') or r.responsavel = auth.uid()) then raise exception 'Só o escritório ou o responsável resolve.'; end if;
  if r.situacao = 'resolvida' then raise exception 'Esta reclamação já foi resolvida.'; end if;
  if char_length(btrim(coalesce(p_resolucao, ''))) < 3 then raise exception 'Escreva como foi resolvida.'; end if;
  update public.ans_dedet_ocorrencias set situacao = 'resolvida', resolvida_em = now(), resolvida_por = auth.uid(), resolucao = left(btrim(p_resolucao), 600) where id = r.id returning * into r;
  return to_jsonb(r) - 'espaco';
end $$;
create or replace function public.ans_dedet6_ocorrencias(p_espaco uuid, p_ini date default null, p_fim date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i date := coalesce(p_ini, ans_privado.hoje() - 365); f date := coalesce(p_fim, ans_privado.hoje()); vt boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if f < i or f - i > 1100 then raise exception 'Escolha um período de até 3 anos.'; end if;
  vt := ans_privado.pode(p_espaco, 'vertudo');
  return (with o as (select x.*, p.numero, p.concluido_em, c.nome cliente, rp.numero retorno_numero, rp.etapa retorno_etapa, rp.agendado retorno_agendado,
        coalesce(x.praga, (select a.pragas ->> 0 from public.ans_aplicacoes a where a.pedido_id = x.pedido_id)) praga_ef
      from public.ans_dedet_ocorrencias x join public.ans_pedidos p on p.id = x.pedido_id left join public.ans_clientes c on c.id = x.cliente_id left join public.ans_pedidos rp on rp.id = x.retorno_pedido
      where x.espaco = p_espaco and (vt or x.responsavel = auth.uid()) and ans_privado.na_unidade(p_espaco, p.unidade_id)
        and (x.situacao = 'aberta' or (x.criado at time zone 'America/Sao_Paulo')::date between i and f))
    select jsonb_build_object('ini', i, 'fim', f, 'todos', vt,
      'lista', coalesce((select jsonb_agg(to_jsonb(o) - 'espaco' - 'praga_ef' || jsonb_build_object('praga', o.praga_ef, 'responsavel_nome', ans_privado.nome_de(p_espaco, o.responsavel)) order by o.situacao, o.prazo nulls last, o.criado desc) from o), '[]'),
      'por_cliente', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', s.cliente_id, 'cliente', s.cliente, 'n', s.n, 'abertas', s.ab) order by s.n desc, s.cliente)
        from (select o.cliente_id, min(o.cliente) cliente, count(*) n, count(*) filter (where o.situacao = 'aberta') ab from o group by o.cliente_id) s), '[]'),
      'por_praga', coalesce((select jsonb_agg(jsonb_build_object('praga', s.praga, 'n', s.n) order by s.n desc, s.praga)
        from (select coalesce(o.praga_ef, 'Sem praga') praga, count(*) n from o group by 1) s), '[]')) from (select 1) z);
end $$;

-- ------------------------------------------------------------ 9 e 10. certificados para mandar ao cliente e o registro do envio
create or replace function public.ans_dedet6_enviado(p_token uuid, p_canal text default 'whatsapp') returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.ans_certificados; r public.ans_dedet_cert_envios;
begin
  select * into c from public.ans_certificados where token = p_token; if not found then raise exception 'Certificado não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'vender');
  if not ans_privado.vejo_pedido(c.pedido_id) then raise exception 'Certificado não encontrado.'; end if;
  insert into public.ans_dedet_cert_envios (espaco, certificado_id, canal, por) values (c.espaco, c.id, case when p_canal in ('whatsapp','link','outro') then p_canal else 'outro' end, auth.uid()) returning * into r;
  return to_jsonb(r) - 'espaco';
end $$;
-- vigentes ainda não mandados (a versão nova de uma correção entra como "versão nova"); e os envios de cada versão de uma aplicação
create or replace function public.ans_dedet6_para_mandar(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if not ans_privado.pode(p_espaco, 'vender') then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'titulo', p.titulo, 'cliente_id', p.cliente_id, 'cliente', cl.nome, 'telefone', cl.telefone,
      'token', c.token, 'codigo', c.codigo, 'versao', c.versao, 'emitido', c.emitido, 'motivo', c.motivo,
      'anterior_mandada', exists (select 1 from public.ans_dedet_cert_envios e join public.ans_certificados z on z.id = e.certificado_id where z.pedido_id = c.pedido_id and z.versao < c.versao)) order by c.emitido desc)
    from public.ans_certificados c join public.ans_pedidos p on p.id = c.pedido_id left join public.ans_clientes cl on cl.id = p.cliente_id
    where c.espaco = p_espaco and c.substituido_em is null and c.emitido > now() - interval '45 days' and ans_privado.vejo_pedido(p.id)
      and not exists (select 1 from public.ans_dedet_cert_envios e where e.certificado_id = c.id)), '[]');
end $$;
create or replace function public.ans_dedet6_envios(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not nexo_privado.sou_membro(v.espaco) or not ans_privado.vejo_pedido(v.id) then raise exception 'Aplicação não encontrada.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('versao', c.versao, 'token', c.token, 'em', e.em, 'canal', e.canal, 'por', ans_privado.nome_de(v.espaco, e.por)) order by e.em desc)
    from public.ans_dedet_cert_envios e join public.ans_certificados c on c.id = e.certificado_id where c.pedido_id = v.id), '[]');
end $$;

-- ------------------------------------------------------------ 11. recebido na porta (redefine o desfazer, o conferir, a lista e a visita do 34)
-- desfazer: o aplicador só desfaz o que ainda está para conferir; o que não bateu só o escritório mexe; conferido não se desfaz. Nada é apagado.
create or replace function public.ans_dedet_receber_desfaz(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_recebidos; rec boolean;
begin
  select * into r from public.ans_dedet_recebidos where id = p_id for update; if not found then raise exception 'Recebimento não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'mover');
  rec := ans_privado.pode(r.espaco, 'receber');
  if r.recebido_por <> auth.uid() and not rec then raise exception 'Só quem anotou ou o escritório desfaz.'; end if;
  if r.situacao = 'conferido' then raise exception 'Já foi conferido e lançado no caixa: o escritório devolve pelo pedido.'; end if;
  if r.situacao = 'desfeito' then return; end if;
  if r.situacao = 'nao_bateu' and not rec then raise exception 'O escritório marcou que não bateu: só ele mexe neste recebimento.'; end if;
  if r.situacao = 'nao_bateu' and r.decisao is not null then raise exception 'A diferença já foi decidida: não dá para desfazer.'; end if;
  update public.ans_dedet_recebidos set situacao = 'desfeito', desfeito_por = auth.uid(), desfeito_em = now() where id = r.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (r.espaco, r.pedido_id, 'evento', 'Recebimento na porta desfeito por ' || coalesce(ans_privado.nome_de(r.espaco, auth.uid()), 'alguém da equipe') || '.');
end $$;
create or replace function public.ans_dedet_conferir(p_id uuid, p_ok boolean, p_obs text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_recebidos; l uuid;
begin
  select * into r from public.ans_dedet_recebidos where id = p_id for update; if not found then raise exception 'Recebimento não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'receber');
  if not ans_privado.vejo_pedido(r.pedido_id) then raise exception 'Recebimento não encontrado.'; end if;
  if r.situacao = 'conferido' then raise exception 'Este recebimento já foi conferido.'; end if;
  if r.situacao = 'desfeito' then raise exception 'Este recebimento foi desfeito.'; end if;
  if r.decisao is not null then raise exception 'A diferença deste recebimento já foi decidida.'; end if;
  if coalesce(p_ok, false) then
    l := public.ans_receber(r.pedido_id, r.valor, r.forma, null);
    update public.ans_lancamentos set recebido_por = r.recebido_por where id = l; -- entra na parte do aplicador no fechamento do dia
    update public.ans_dedet_recebidos set situacao = 'conferido', conferido_por = auth.uid(), conferido_em = now(), conferido_obs = nullif(left(btrim(p_obs), 200), ''), lancamento_id = l where id = r.id;
  else
    if char_length(btrim(coalesce(p_obs, ''))) < 3 then raise exception 'Escreva o que não bateu.'; end if;
    update public.ans_dedet_recebidos set situacao = 'nao_bateu', conferido_por = auth.uid(), conferido_em = now(), conferido_obs = left(btrim(p_obs), 200) where id = r.id;
  end if;
  return (select to_jsonb(x) - 'espaco' from public.ans_dedet_recebidos x where x.id = r.id);
end $$;
-- não bateu: cobrar a diferença do cliente (conta a receber no pedido) ou descontar do aplicador (fica pendente no fechamento dele)
create or replace function public.ans_dedet6_diferenca(p_id uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_recebidos; a text := p ->> 'acao'; val numeric := round(ans_privado.dd_num(p, 'valor'), 2); m text := ans_privado.dd_txt(p, 'motivo', 200); l uuid; v public.ans_pedidos;
begin
  select * into r from public.ans_dedet_recebidos where id = p_id for update; if not found then raise exception 'Recebimento não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'receber');
  if not ans_privado.vejo_pedido(r.pedido_id) then raise exception 'Recebimento não encontrado.'; end if;
  if r.situacao <> 'nao_bateu' then raise exception 'Só o recebimento que não bateu tem diferença para decidir.'; end if;
  if r.decisao is not null then raise exception 'A diferença já foi decidida.'; end if;
  if a is null or a not in ('cobrar','descontar') then raise exception 'Escolha: cobrar do cliente ou descontar do aplicador.'; end if;
  if val is null or val <= 0 or val > 1000000 then raise exception 'Escreva o valor da diferença.'; end if;
  if m is null or char_length(m) < 3 then raise exception 'Escreva o motivo.'; end if;
  if a = 'cobrar' then
    select * into v from public.ans_pedidos where id = r.pedido_id;
    l := public.ans_receber(r.pedido_id, val, null, ans_privado.hoje() + 7); -- conta a receber do cliente, vence em 7 dias
    update public.ans_lancamentos set descricao = left('Diferença do recebido na porta, pedido ' || v.numero || ': ' || m, 200) where id = l;
  end if;
  update public.ans_dedet_recebidos set decisao = a, decisao_valor = val, decisao_motivo = m, decisao_por = auth.uid(), decisao_em = now(), decisao_lanc = l where id = r.id returning * into r;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (r.espaco, r.pedido_id, 'evento',
    left(case a when 'cobrar' then 'Diferença do recebido na porta vai ser cobrada do cliente: ' else 'Diferença do recebido na porta vai ser descontada do aplicador: ' end || m, 300));
  return to_jsonb(r) - 'espaco';
end $$;
-- o desconto do aplicador foi acertado (no pagamento dele ou devolvido em dinheiro)
create or replace function public.ans_dedet6_acertado(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_recebidos;
begin
  select * into r from public.ans_dedet_recebidos where id = p_id for update; if not found then raise exception 'Recebimento não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'receber');
  if r.decisao is distinct from 'descontar' then raise exception 'Este recebimento não tem desconto do aplicador.'; end if;
  if r.acertado_em is not null then raise exception 'Já foi acertado.'; end if;
  update public.ans_dedet_recebidos set acertado_em = now(), acertado_por = auth.uid() where id = r.id returning * into r;
  return to_jsonb(r) - 'espaco';
end $$;
-- a lista do 34, sem os desfeitos e com a decisão do que não bateu (e o pendente de cada aplicador)
create or replace function public.ans_dedet_recebidos_lista(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare rec boolean; i date := coalesce(p_ini, ans_privado.hoje() - 30); f date := coalesce(p_fim, ans_privado.hoje());
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if f - i > 400 then raise exception 'Escolha até 400 dias.'; end if;
  rec := ans_privado.pode(p_espaco, 'receber');
  return jsonb_build_object('todos', rec, 'lista', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'pedido_id', r.pedido_id, 'numero', p.numero, 'titulo', p.titulo, 'cliente', c.nome,
      'valor', r.valor, 'forma', r.forma, 'obs', r.obs, 'recebido_por', r.recebido_por, 'por', ans_privado.nome_de(p_espaco, r.recebido_por), 'recebido_em', r.recebido_em,
      'situacao', r.situacao, 'conferido_em', r.conferido_em, 'conferido_obs', r.conferido_obs, 'conferiu', ans_privado.nome_de(p_espaco, r.conferido_por),
      'decisao', r.decisao, 'decisao_valor', r.decisao_valor, 'decisao_motivo', r.decisao_motivo, 'decisao_em', r.decisao_em, 'acertado_em', r.acertado_em,
      'total', case when rec then p.total end, 'pago', case when rec then p.pago end) order by r.recebido_em desc)
    from public.ans_dedet_recebidos r join public.ans_pedidos p on p.id = r.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
    where r.espaco = p_espaco and r.situacao <> 'desfeito' and (rec or r.recebido_por = auth.uid()) and ans_privado.na_unidade(p_espaco, p.unidade_id)
      and (r.situacao = 'conferir' or (r.situacao = 'nao_bateu' and (r.decisao is null or (r.decisao = 'descontar' and r.acertado_em is null)))
        or (r.recebido_em at time zone 'America/Sao_Paulo')::date between i and f)), '[]'));
end $$;
-- a visita do 34, sem os desfeitos
create or replace function public.ans_dedet_visita(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; rec boolean;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not nexo_privado.sou_membro(v.espaco) or not ans_privado.vejo_pedido(v.id) then raise exception 'Aplicação não encontrada.'; end if;
  rec := ans_privado.pode(v.espaco, 'receber');
  return jsonb_build_object(
    'execucao', (select to_jsonb(e) - 'espaco' from public.ans_dedet_execucao e where e.pedido_id = v.id),
    'resto', (select jsonb_build_object('id', r.id, 'numero', r.numero, 'agendado', r.agendado, 'etapa', r.etapa) from public.ans_dedet_execucao e join public.ans_pedidos r on r.id = e.resto_pedido where e.pedido_id = v.id),
    'resto_de', (select jsonb_build_object('id', o.id, 'numero', o.numero) from public.ans_dedet_execucao e join public.ans_pedidos o on o.id = e.resto_de where e.pedido_id = v.id),
    'pontos', coalesce((select jsonb_agg(jsonb_build_object('id', pt.id, 'setor', pt.setor, 'codigo', pt.codigo, 'tipo', pt.tipo, 'obs', pt.obs, 'situacao', y.situacao, 'nota', y.obs)
        order by pt.setor, char_length(pt.codigo), pt.codigo)
      from public.ans_dedet_pontos pt left join public.ans_dedet_pontos_visita y on y.ponto_id = pt.id and y.pedido_id = v.id
      where pt.cliente_id = v.cliente_id and (pt.ativo or y.pedido_id is not null) and (v.local_id is null or pt.local_id is null or pt.local_id = v.local_id)), '[]'),
    'recebidos', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'ref', r.ref, 'valor', r.valor, 'forma', r.forma, 'obs', r.obs, 'recebido_em', r.recebido_em, 'situacao', r.situacao,
        'por', ans_privado.nome_de(v.espaco, r.recebido_por), 'conferido_obs', r.conferido_obs, 'decisao', r.decisao) order by r.recebido_em)
      from public.ans_dedet_recebidos r where r.pedido_id = v.id and r.situacao <> 'desfeito' and (rec or r.recebido_por = auth.uid())), '[]'),
    'falta', case when rec then (select greatest(v.total - v.pago, 0)) end,
    'extra', ans_privado.dd5_extra(v.id));
end $$;

-- ------------------------------------------------------------ 13. tentativas de retorno por endereço (mesma chave do histórico por endereço do 34)
create or replace function public.ans_dedet6_tentativas(p_espaco uuid, p_cliente uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if not ans_privado.pode(p_espaco, 'vertudo') then raise exception 'O histórico por endereço é de quem atende os clientes.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('chave', g.chave, 'tentativas', g.l)) from (
    select coalesce(l.id::text, lower(regexp_replace(coalesce(nullif(btrim(p.endereco), ''), nullif(btrim(c.endereco), ''), ''), '\s+', ' ', 'g'))) chave,
      jsonb_agg(jsonb_build_object('retorno_id', r.id, 'data', r.data, 'tipo', r.tipo, 'situacao', r.situacao, 'numero', p.numero, 'quando', k.quando, 'canal', k.canal, 'resultado', k.resultado, 'obs', k.obs,
        'por', ans_privado.nome_de(p_espaco, k.por)) order by k.quando desc) l
    from public.ans_dedet_retornos r join public.ans_pedidos p on p.id = r.pedido_id left join public.ans_clientes c on c.id = p.cliente_id left join public.ans_locais l on l.id = p.local_id
      join public.ans_dedet_contatos k on k.retorno_id = r.id
    where r.espaco = p_espaco and p.cliente_id = p_cliente and ans_privado.vejo_pedido(p.id) group by 1) g), '[]');
end $$;

-- ------------------------------------------------------------ 14. onde fica a empresa, o cliente ou o endereço (para ordenar a rota)
create or replace function public.ans_dedet6_onde(p_espaco uuid, p_alvo uuid, p_lat numeric, p_lng numeric) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'mover');
  if p_alvo is null then raise exception 'Escolha onde é.'; end if;
  if not (p_alvo = p_espaco and ans_privado.pode(p_espaco, 'admin')
      or exists (select 1 from public.ans_clientes c where c.id = p_alvo and c.espaco = p_espaco and (ans_privado.pode(p_espaco, 'vertudo') or ans_privado.dd_cliente_meu(c.id)))
      or exists (select 1 from public.ans_locais l where l.id = p_alvo and l.espaco = p_espaco and (ans_privado.pode(p_espaco, 'vertudo') or ans_privado.dd_cliente_meu(l.cliente_id)))) then raise exception 'Endereço não encontrado.'; end if;
  if p_lat is null or p_lng is null then delete from public.ans_dedet_coords where espaco = p_espaco and alvo = p_alvo; return; end if;
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 or (p_lat = 0 and p_lng = 0) then raise exception 'Confira a localização.'; end if;
  insert into public.ans_dedet_coords (espaco, alvo, lat, lng, por) values (p_espaco, p_alvo, round(p_lat, 6), round(p_lng, 6), auth.uid())
    on conflict (espaco, alvo) do update set lat = excluded.lat, lng = excluded.lng, atualizado = now(), por = auth.uid();
end $$;
create or replace function public.ans_dedet6_coords(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_object_agg(k.alvo, jsonb_build_array(k.lat, k.lng)) from public.ans_dedet_coords k where k.espaco = p_espaco
    and (ans_privado.pode(p_espaco, 'vertudo') or k.alvo = p_espaco or ans_privado.dd_cliente_meu(k.alvo)
      or exists (select 1 from public.ans_locais l where l.id = k.alvo and ans_privado.dd_cliente_meu(l.cliente_id)))), '{}');
end $$;

-- ------------------------------------------------------------ permissões das funções desta parte
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and (p.proname like 'ans\_dedet6\_%' or p.proname in ('ans_dedet_receber_desfaz','ans_dedet_conferir','ans_dedet_recebidos_lista','ans_dedet_visita')))
      or (ns.nspname = 'ans_privado' and p.proname like 'dd6\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
    -- a página do certificado abre sem login, pelo link secreto (igual ao ans_certificado_ver do 23 e ao ans_dedet_cert_extra do 34)
    if f.n in ('ans_dedet6_cert','ans_dedet6_cert_doc') then execute format('grant execute on function %s to anon', f.s); end if;
  end loop;
end $$;
