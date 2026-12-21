-- Anshar · dedetização, parte 5 (21/12/2026). Rodar depois do 30 (e do 31, 32 e 33). Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- O que os juízes (dono de dedetizadora, 3 aplicadores, casas e restaurantes) ainda pediam:
--  1. assinatura do cliente ou do gerente no local, no celular do aplicador (sem internet: a tela guarda e manda depois); sai no certificado.
--  2. contrato mensal de restaurante: mapa de pontos de isca e armadilha por setor (cozinha, estoque, salão...) e, em cada visita,
--     a situação de cada ponto (consumida, intacta, danificada, trocada) em toques; relatório de pontos por visita.
--  3. aplicador anota o que recebeu na porta (dinheiro, Pix, cartão e valor) mesmo sem ver o preço; o dono confere e o valor entra
--     no financeiro no nome do aplicador (aparece no fechamento por pessoa).
--  5. estoque mínimo de cada produto do catálogo (na unidade de uso, ml ou g), com aviso "comprar".
--  6 e 9. histórico por endereço (cliente com vários imóveis ou unidades) e relatório consolidado dos certificados do período.
--  7. aplicação parcial: os ambientes que ficaram para depois saem do certificado e a volta é agendada.
-- Só acrescenta: tabelas e funções novas. Não troca nenhuma função do 19, 23, 27 e 30 nem as do "RT conferiu" (31): chama ans_dedet_salvar quando precisa.
-- O certificado emitido não muda: o que é desta parte (assinatura, ambientes que ficaram, pontos) é fotografado na hora da emissão numa tabela ao lado
-- e lido junto pela página do certificado (ans_dedet_cert_extra, pelo mesmo link secreto do certificado).
-- Nada daqui mostra ao aplicador valor de serviço: ele só vê o que ele mesmo anotou que recebeu.

-- ------------------------------------------------------------ 5. estoque mínimo do produto (na unidade de uso: ml, g, un)
alter table public.ans_dedet_produtos add column if not exists minimo numeric(14,3);
alter table public.ans_dedet_produtos drop constraint if exists ans_dedet_produtos_min_ck;
alter table public.ans_dedet_produtos add constraint ans_dedet_produtos_min_ck check (minimo is null or (minimo >= 0 and minimo <= 100000000));

-- ------------------------------------------------------------ 1 e 7. execução no local: assinatura e ambientes que ficaram para outra visita
create table if not exists public.ans_dedet_execucao (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  assinatura text check (assinatura is null or (char_length(assinatura) <= 60000 and assinatura ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$')),
  assinou text check (char_length(assinou) <= 80), assinou_cargo text check (char_length(assinou_cargo) <= 60), assinou_em timestamptz, assinou_por uuid,
  pendentes jsonb not null default '[]' check (jsonb_typeof(pendentes) = 'array' and jsonb_array_length(pendentes) <= 20 and char_length(pendentes::text) <= 4000),
  resto_quando timestamptz, resto_obs text check (char_length(resto_obs) <= 300),
  resto_pedido uuid references public.ans_pedidos(id) on delete set null, resto_de uuid references public.ans_pedidos(id) on delete set null,
  atualizado timestamptz not null default now());
create index if not exists ans_dedet_execucao_e on public.ans_dedet_execucao (espaco) where jsonb_array_length(pendentes) > 0;

-- ------------------------------------------------------------ 2. pontos de isca e armadilha do cliente (por setor) e a situação em cada visita
create table if not exists public.ans_dedet_pontos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  cliente_id uuid not null references public.ans_clientes(id) on delete cascade, local_id uuid references public.ans_locais(id) on delete set null,
  setor text not null check (char_length(btrim(setor)) between 1 and 40), codigo text not null check (char_length(btrim(codigo)) between 1 and 20),
  tipo text not null default 'isca' check (tipo in ('isca','placa','armadilha','luminosa','outro')), obs text check (char_length(obs) <= 200),
  ativo boolean not null default true, criado timestamptz not null default now());
create unique index if not exists ans_dedet_pontos_cod on public.ans_dedet_pontos (cliente_id, coalesce(local_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(codigo)));
create index if not exists ans_dedet_pontos_e on public.ans_dedet_pontos (espaco, cliente_id);
create table if not exists public.ans_dedet_pontos_visita (
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, ponto_id uuid not null references public.ans_dedet_pontos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  situacao text not null check (situacao in ('consumida','intacta','danificada','trocada','sem_acesso')), obs text check (char_length(obs) <= 200),
  por uuid, em timestamptz not null default now(), primary key (pedido_id, ponto_id));
create index if not exists ans_dedet_pontos_visita_p on public.ans_dedet_pontos_visita (ponto_id, em desc);

-- ------------------------------------------------------------ 3. recebido na porta pelo aplicador (o dono confere)
create table if not exists public.ans_dedet_recebidos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, ref uuid not null unique,
  valor numeric(12,2) not null check (valor > 0 and valor <= 1000000), forma text not null check (forma in ('dinheiro','pix','debito','credito')),
  obs text check (char_length(obs) <= 200), recebido_por uuid not null, recebido_em timestamptz not null,
  situacao text not null default 'conferir' check (situacao in ('conferir','conferido','nao_bateu')),
  conferido_por uuid, conferido_em timestamptz, conferido_obs text check (char_length(conferido_obs) <= 200),
  lancamento_id uuid references public.ans_lancamentos(id) on delete set null, criado timestamptz not null default now());
create index if not exists ans_dedet_recebidos_e on public.ans_dedet_recebidos (espaco, situacao, recebido_em desc);
create index if not exists ans_dedet_recebidos_p on public.ans_dedet_recebidos (pedido_id);

-- ------------------------------------------------------------ o que vai no certificado além do 23/30, fotografado na emissão de cada versão
create table if not exists public.ans_dedet_cert_extra (
  certificado_id uuid primary key references public.ans_certificados(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  dados jsonb not null default '{}', criado timestamptz not null default now());

-- ------------------------------------------------------------ segurança: leitura direta só do que a pessoa já vê; gravação só pelas funções
alter table public.ans_dedet_execucao enable row level security;
alter table public.ans_dedet_pontos enable row level security;
alter table public.ans_dedet_pontos_visita enable row level security;
alter table public.ans_dedet_recebidos enable row level security;
alter table public.ans_dedet_cert_extra enable row level security;
revoke all on public.ans_dedet_execucao, public.ans_dedet_pontos, public.ans_dedet_pontos_visita, public.ans_dedet_recebidos, public.ans_dedet_cert_extra from public, anon, authenticated;
grant select on public.ans_dedet_execucao, public.ans_dedet_pontos, public.ans_dedet_pontos_visita, public.ans_dedet_recebidos to authenticated;
drop policy if exists le on public.ans_dedet_execucao;
create policy le on public.ans_dedet_execucao for select to authenticated using (ans_privado.vejo_pedido(pedido_id));
drop policy if exists le on public.ans_dedet_pontos;
create policy le on public.ans_dedet_pontos for select to authenticated using (espaco in (select ans_privado.meus('vertudo')) or ans_privado.dd_cliente_meu(cliente_id));
drop policy if exists le on public.ans_dedet_pontos_visita;
create policy le on public.ans_dedet_pontos_visita for select to authenticated using (ans_privado.vejo_pedido(pedido_id));
drop policy if exists le on public.ans_dedet_recebidos;
create policy le on public.ans_dedet_recebidos for select to authenticated using (recebido_por = (select auth.uid()) or espaco in (select ans_privado.meus('receber')));

-- ------------------------------------------------------------ resumo dos pontos de uma visita (para o certificado e o relatório)
create or replace function ans_privado.dd5_pontos(p_pedido uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when count(*) = 0 then null else jsonb_build_object('total', count(*),
    'consumida', count(*) filter (where v.situacao = 'consumida'), 'intacta', count(*) filter (where v.situacao = 'intacta'),
    'danificada', count(*) filter (where v.situacao = 'danificada'), 'trocada', count(*) filter (where v.situacao = 'trocada'), 'sem_acesso', count(*) filter (where v.situacao = 'sem_acesso'),
    'setores', (select jsonb_agg(jsonb_build_object('setor', s.setor, 'total', s.n, 'consumida', s.c, 'intacta', s.i, 'danificada', s.d, 'trocada', s.t, 'sem_acesso', s.a) order by s.setor)
      from (select pt.setor, count(*) n, count(*) filter (where y.situacao = 'consumida') c, count(*) filter (where y.situacao = 'intacta') i, count(*) filter (where y.situacao = 'danificada') d,
              count(*) filter (where y.situacao = 'trocada') t, count(*) filter (where y.situacao = 'sem_acesso') a
            from public.ans_dedet_pontos_visita y join public.ans_dedet_pontos pt on pt.id = y.ponto_id where y.pedido_id = p_pedido group by pt.setor) s),
    'lista', jsonb_agg(jsonb_build_object('codigo', pt.codigo, 'setor', pt.setor, 'tipo', pt.tipo, 'situacao', v.situacao, 'obs', v.obs) order by pt.setor, char_length(pt.codigo), pt.codigo)) end
  from public.ans_dedet_pontos_visita v join public.ans_dedet_pontos pt on pt.id = v.ponto_id where v.pedido_id = p_pedido $$;

-- o que esta parte põe no certificado (e na prévia)
create or replace function ans_privado.dd5_extra(p_pedido uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'assinatura', case when e.assinatura is not null then jsonb_build_object('nome', e.assinou, 'cargo', e.assinou_cargo, 'img', e.assinatura, 'em', e.assinou_em) end,
    'pendentes', case when jsonb_array_length(coalesce(e.pendentes, '[]')) > 0 then e.pendentes end,
    'resto', case when jsonb_array_length(coalesce(e.pendentes, '[]')) > 0 then (select r.agendado from public.ans_pedidos r where r.id = e.resto_pedido and r.etapa <> 'cancelado') end, -- só a volta marcada de verdade (a sugestão do aplicador não vai)
    'resto_de', (select o.numero from public.ans_pedidos o where o.id = e.resto_de),
    'pontos', ans_privado.dd5_pontos(p_pedido)))
  from (select 1) x left join public.ans_dedet_execucao e on e.pedido_id = p_pedido $$;

-- emitiu uma versão do certificado: guarda ao lado a assinatura, os ambientes que ficaram e os pontos daquele momento
create or replace function ans_privado.dd5_cert_extra() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ans_dedet_cert_extra (certificado_id, espaco, dados) values (new.id, new.espaco, coalesce(ans_privado.dd5_extra(new.pedido_id), '{}')) on conflict (certificado_id) do nothing;
  return null;
end $$;
drop trigger if exists zz_dd5_extra on public.ans_certificados;
create trigger zz_dd5_extra after insert on public.ans_certificados for each row execute function ans_privado.dd5_cert_extra();

-- a página do certificado (sem login, pelo link secreto) lê o extra da versão; o token da aplicação leva à versão que vale (igual ao certificado_ver)
create or replace function public.ans_dedet_cert_extra(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_certificados;
begin
  select * into c from public.ans_certificados where token = p_token;
  if not found then
    select x.* into c from public.ans_certificados x join public.ans_aplicacoes a on a.pedido_id = x.pedido_id where a.token = p_token and x.substituido_em is null;
    if not found then return null; end if;
  end if;
  return coalesce((select e.dados from public.ans_dedet_cert_extra e where e.certificado_id = c.id), '{}');
end $$;

-- ------------------------------------------------------------ 1. assinatura de quem recebeu o serviço (cliente, gerente, síndico)
create or replace function public.ans_dedet_assinar(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; nm text := ans_privado.dd_txt(p, 'nome', 80); im text := nullif(p ->> 'imagem', ''); cg text := ans_privado.dd_txt(p, 'cargo', 60);
  q timestamptz := coalesce(nullif(p ->> 'quando', '')::timestamptz, now());
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not ans_privado.vejo_pedido(v.id) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Esta aplicação foi cancelada.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  if coalesce((p ->> 'tirar')::boolean, false) then
    update public.ans_dedet_execucao set assinatura = null, assinou = null, assinou_cargo = null, assinou_em = null, assinou_por = null, atualizado = now() where pedido_id = v.id;
    return (select to_jsonb(e) - 'espaco' from public.ans_dedet_execucao e where e.pedido_id = v.id);
  end if;
  if char_length(coalesce(nm, '')) < 2 then raise exception 'Escreva o nome de quem assinou.'; end if;
  if im is null or char_length(im) > 60000 or im !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' then raise exception 'Falta a assinatura (ou ela ficou grande demais: assine de novo).'; end if;
  if q > now() + interval '10 minutes' or q < now() - interval '15 days' then q := now(); end if; -- hora do celular (assinou sem internet), dentro do razoável
  insert into public.ans_dedet_execucao (pedido_id, espaco, assinatura, assinou, assinou_cargo, assinou_em, assinou_por) values (v.id, v.espaco, im, nm, cg, q, auth.uid())
    on conflict (pedido_id) do update set assinatura = excluded.assinatura, assinou = excluded.assinou, assinou_cargo = excluded.assinou_cargo, assinou_em = excluded.assinou_em, assinou_por = excluded.assinou_por, atualizado = now();
  return (select to_jsonb(e) - 'espaco' from public.ans_dedet_execucao e where e.pedido_id = v.id);
end $$;

-- ------------------------------------------------------------ 7. aplicação parcial: o que ficou para outra visita sai do certificado; a volta é agendada
-- cria a visita do restante (sem valor: é a continuação do mesmo serviço) com os ambientes que ficaram. Quem marca na agenda é quem vende.
create or replace function public.ans_dedet_resto(p_pedido uuid, p_quando timestamptz, p_responsavel uuid default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; e public.ans_dedet_execucao; a public.ans_aplicacoes; novo uuid; nomes text;
begin
  select * into v from public.ans_pedidos where id = p_pedido for update; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'vender');
  if not ans_privado.vejo_pedido(v.id) then raise exception 'Aplicação não encontrada.'; end if;
  select * into e from public.ans_dedet_execucao where pedido_id = v.id;
  if e.pedido_id is null or jsonb_array_length(e.pendentes) = 0 then raise exception 'Nenhum ambiente ficou para outra visita.'; end if;
  if e.resto_pedido is not null and exists (select 1 from public.ans_pedidos r where r.id = e.resto_pedido and r.etapa <> 'cancelado') then return e.resto_pedido; end if;
  if p_quando is null then raise exception 'Escolha o dia e a hora da volta.'; end if;
  if p_responsavel is not null and not exists (select 1 from public.nexo_membros m where m.espaco = v.espaco and m.usuario = p_responsavel) then raise exception 'Essa pessoa não está na equipe.'; end if;
  select * into a from public.ans_aplicacoes where pedido_id = v.id;
  select string_agg(x ->> 'nome', ', ') into nomes from jsonb_array_elements(e.pendentes) x;
  novo := public.ans_salvar_pedido(v.espaco, jsonb_build_object('unidade_id', v.unidade_id, 'titulo', left('Continuação: ' || v.titulo, 160), 'tipo', 'servico', 'etapa', 'fila', 'cliente_id', v.cliente_id,
    'responsavel', coalesce(p_responsavel, v.responsavel), 'endereco', v.endereco, 'agendado', p_quando, 'duracao', least(greatest(coalesce(v.duracao, 60), 30), 480),
    'garantia_dias', v.garantia_dias, 'itens', '[]'::jsonb,
    'descricao', left('Ambientes que ficaram da aplicação nº ' || v.numero || ': ' || nomes || '.' || coalesce(' ' || e.resto_obs, ''), 2000)));
  if v.local_id is not null then update public.ans_pedidos set local_id = v.local_id where id = novo; end if;
  if a.pedido_id is not null then
    perform public.ans_dedet_salvar(novo, jsonb_build_object('pragas', a.pragas, 'ambientes', e.pendentes,
      'produtos', (select coalesce(jsonb_agg(case when x ? 'produto_id' then jsonb_build_object('produto_id', x ->> 'produto_id') else x - 'uso' - 'qtd' - 'lote_id' end), '[]') from jsonb_array_elements(a.produtos) x),
      'metodo', a.metodo, 'local_tipo', a.local_tipo, 'area', a.area, 'modelo_id', a.modelo_id, 'reentrada', a.reentrada, 'cuidados', a.cuidados,
      'garantia_dias', a.garantia_dias, 'retorno_dias', 0));
  end if;
  insert into public.ans_dedet_execucao (pedido_id, espaco, resto_de) values (novo, v.espaco, v.id) on conflict (pedido_id) do update set resto_de = excluded.resto_de;
  update public.ans_dedet_execucao set resto_pedido = novo, resto_quando = p_quando, atualizado = now() where pedido_id = v.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Volta marcada para os ambientes que ficaram: ' || nomes, 2000));
  return novo;
end $$;

-- marca (ou desfaz) os ambientes que ficaram. pendentes: [{nome, metodo}] ou nomes. Vazio desfaz: os ambientes voltam para a aplicação.
create or replace function public.ans_dedet_parcial(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; a public.ans_aplicacoes; e public.ans_dedet_execucao; pe jsonb := '[]'; fe jsonb := '[]'; x jsonb; t text; m text; q timestamptz;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not ans_privado.vejo_pedido(v.id) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Esta aplicação foi cancelada.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  select * into a from public.ans_aplicacoes where pedido_id = v.id;
  if a.pedido_id is null then raise exception 'Faltam os dados da aplicação: ambientes, pragas e produtos.'; end if;
  select * into e from public.ans_dedet_execucao where pedido_id = v.id;
  if e.resto_pedido is not null and exists (select 1 from public.ans_pedidos r where r.id = e.resto_pedido and r.etapa <> 'cancelado') then
    raise exception 'A volta para o restante já está marcada (aplicação nº %). Mude por ela.', (select r.numero from public.ans_pedidos r where r.id = e.resto_pedido);
  end if;
  if jsonb_typeof(p -> 'pendentes') = 'array' then for x in select * from jsonb_array_elements(p -> 'pendentes') loop
    t := left(btrim(case when jsonb_typeof(x) = 'object' then coalesce(x ->> 'nome', '') else x #>> '{}' end), 40);
    m := case when jsonb_typeof(x) = 'object' then ans_privado.dd_txt(x, 'metodo', 80) end;
    m := coalesce(m, (select y ->> 'metodo' from jsonb_array_elements(a.ambientes) y where y ->> 'nome' = t limit 1), (select y ->> 'metodo' from jsonb_array_elements(coalesce(e.pendentes, '[]')) y where y ->> 'nome' = t limit 1));
    if char_length(t) > 0 and not exists (select 1 from jsonb_array_elements(pe) y where y ->> 'nome' = t) then pe := pe || jsonb_strip_nulls(jsonb_build_object('nome', t, 'metodo', m)); end if;
  end loop; end if;
  if jsonb_array_length(pe) > 20 then raise exception 'No máximo 20 ambientes.'; end if;
  -- feitos: os da aplicação que não ficaram; desfazendo, os que tinham ficado voltam
  select coalesce(jsonb_agg(y), '[]') into fe from jsonb_array_elements(a.ambientes) y where not exists (select 1 from jsonb_array_elements(pe) z where z ->> 'nome' = y ->> 'nome');
  if jsonb_array_length(pe) = 0 and e.pedido_id is not null then
    select fe || coalesce(jsonb_agg(y), '[]') into fe from jsonb_array_elements(e.pendentes) y where not exists (select 1 from jsonb_array_elements(fe) z where z ->> 'nome' = y ->> 'nome');
  end if;
  if jsonb_array_length(pe) > 0 and jsonb_array_length(fe) = 0 then raise exception 'Deixe pelo menos um ambiente como feito. Se nada foi feito, remarque a aplicação.'; end if;
  q := nullif(p ->> 'quando', '')::timestamptz;
  if fe is distinct from a.ambientes then perform public.ans_dedet_salvar(v.id, jsonb_build_object('ambientes', fe)); end if;
  insert into public.ans_dedet_execucao (pedido_id, espaco, pendentes, resto_quando, resto_obs) values (v.id, v.espaco, pe, case when jsonb_array_length(pe) > 0 then q end, case when jsonb_array_length(pe) > 0 then ans_privado.dd_txt(p, 'obs', 300) end)
    on conflict (pedido_id) do update set pendentes = excluded.pendentes, resto_quando = excluded.resto_quando, resto_obs = excluded.resto_obs, atualizado = now();
  -- quem pode marcar na agenda já deixa a volta marcada
  if jsonb_array_length(pe) > 0 and q is not null and ans_privado.pode(v.espaco, 'vender') then
    perform public.ans_dedet_resto(v.id, q, ans_privado.dd_uuid(p, 'responsavel'));
  end if;
  return (select to_jsonb(z) - 'espaco' from public.ans_dedet_execucao z where z.pedido_id = v.id);
end $$;

-- ------------------------------------------------------------ 2. cadastro dos pontos (um ou vários de uma vez: "4 placas na cozinha")
create or replace function public.ans_dedet_ponto(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i uuid := ans_privado.dd_uuid(p, 'id'); cli uuid := ans_privado.dd_uuid(p, 'cliente_id'); loc uuid := ans_privado.dd_uuid(p, 'local_id');
  st text := ans_privado.dd_txt(p, 'setor', 40); tp text := coalesce(ans_privado.dd_txt(p, 'tipo', 20), 'isca'); cd text := ans_privado.dd_txt(p, 'codigo', 20);
  pf text; n int := coalesce(nullif(p ->> 'qtd', '')::int, 1); k int; j int; o public.ans_dedet_pontos; r jsonb := '[]';
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  if tp not in ('isca','placa','armadilha','luminosa','outro') then raise exception 'Tipo de ponto inválido.'; end if;
  if i is not null then
    select * into o from public.ans_dedet_pontos where id = i and espaco = p_espaco; if not found then raise exception 'Ponto não encontrado.'; end if;
    if st is null or cd is null then raise exception 'Escreva o setor e o número do ponto.'; end if;
    if exists (select 1 from public.ans_dedet_pontos x where x.cliente_id = o.cliente_id and x.local_id is not distinct from o.local_id and lower(x.codigo) = lower(cd) and x.id <> o.id) then raise exception 'Este cliente já tem o ponto %.', cd; end if;
    update public.ans_dedet_pontos set setor = st, codigo = cd, tipo = tp, obs = ans_privado.dd_txt(p, 'obs', 200), ativo = coalesce((p ->> 'ativo')::boolean, ativo) where id = o.id;
    return (select jsonb_build_array(to_jsonb(x) - 'espaco') from public.ans_dedet_pontos x where x.id = o.id);
  end if;
  if cli is null or not exists (select 1 from public.ans_clientes c where c.id = cli and c.espaco = p_espaco) then raise exception 'Escolha o cliente.'; end if;
  if loc is not null and not exists (select 1 from public.ans_locais l where l.id = loc and l.cliente_id = cli) then raise exception 'Este local é de outro cliente.'; end if;
  if st is null then raise exception 'Escreva o setor (cozinha, estoque, salão...).'; end if;
  if n not between 1 and 60 then raise exception 'De 1 a 60 pontos de uma vez.'; end if;
  if (select count(*) from public.ans_dedet_pontos x where x.cliente_id = cli) + n > 500 then raise exception 'Cada cliente guarda até 500 pontos.'; end if;
  if n = 1 and cd is not null then
    if exists (select 1 from public.ans_dedet_pontos x where x.cliente_id = cli and x.local_id is not distinct from loc and lower(x.codigo) = lower(cd)) then raise exception 'Este cliente já tem o ponto %.', cd; end if;
    insert into public.ans_dedet_pontos (espaco, cliente_id, local_id, setor, codigo, tipo, obs) values (p_espaco, cli, loc, st, cd, tp, ans_privado.dd_txt(p, 'obs', 200)) returning * into o;
    return jsonb_build_array(to_jsonb(o) - 'espaco');
  end if;
  -- numeração automática: PI-01, PI-02... seguindo a maior que o cliente já tem com o mesmo começo
  pf := upper(left(regexp_replace(coalesce(ans_privado.dd_txt(p, 'prefixo', 8), case tp when 'isca' then 'PI' when 'placa' then 'PL' when 'armadilha' then 'AR' when 'luminosa' then 'AL' else 'P' end), '[^A-Za-z0-9]', '', 'g'), 8));
  if pf = '' then pf := 'P'; end if;
  select coalesce(max(substring(x.codigo from '([0-9]+)$')::int), 0) into k from public.ans_dedet_pontos x
    where x.cliente_id = cli and x.local_id is not distinct from loc and upper(x.codigo) ~ ('^' || pf || '-?[0-9]+$');
  for j in 1..n loop
    k := k + 1;
    insert into public.ans_dedet_pontos (espaco, cliente_id, local_id, setor, codigo, tipo, obs) values (p_espaco, cli, loc, st, pf || '-' || lpad(k::text, 2, '0'), tp, ans_privado.dd_txt(p, 'obs', 200)) returning * into o;
    r := r || (to_jsonb(o) - 'espaco');
  end loop;
  return r;
end $$;

-- situação de cada ponto na visita, em lote (o celular manda o que foi tocado). situacao vazia: desfaz a marca daquele ponto
create or replace function public.ans_dedet_pontos_marcar(p_pedido uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; x jsonb; pid uuid; s text; n int := 0;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not ans_privado.vejo_pedido(v.id) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Esta aplicação foi cancelada.'; end if;
  if p is null or jsonb_typeof(p -> 'marcas') <> 'array' or jsonb_array_length(p -> 'marcas') > 500 then raise exception 'Dados inválidos.'; end if;
  for x in select * from jsonb_array_elements(p -> 'marcas') loop
    pid := ans_privado.dd_uuid(x, 'ponto_id'); s := nullif(x ->> 'situacao', '');
    if pid is null or not exists (select 1 from public.ans_dedet_pontos pt where pt.id = pid and pt.espaco = v.espaco and pt.cliente_id = v.cliente_id) then raise exception 'Ponto não encontrado neste cliente.'; end if;
    if s is null then delete from public.ans_dedet_pontos_visita where pedido_id = v.id and ponto_id = pid;
    elsif s not in ('consumida','intacta','danificada','trocada','sem_acesso') then raise exception 'Situação do ponto inválida.';
    else
      insert into public.ans_dedet_pontos_visita (pedido_id, ponto_id, espaco, situacao, obs, por, em) values (v.id, pid, v.espaco, s, ans_privado.dd_txt(x, 'obs', 200), auth.uid(), now())
        on conflict (pedido_id, ponto_id) do update set situacao = excluded.situacao, obs = coalesce(excluded.obs, public.ans_dedet_pontos_visita.obs), por = excluded.por, em = excluded.em;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- pontos de um cliente com a última situação e o histórico das visitas (tela de pontos e relatório)
create or replace function public.ans_dedet_pontos_cliente(p_cliente uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_clientes;
begin
  select * into c from public.ans_clientes where id = p_cliente; if not found or not nexo_privado.sou_membro(c.espaco) then raise exception 'Cliente não encontrado.'; end if;
  if not (ans_privado.pode(c.espaco, 'vertudo') or ans_privado.dd_cliente_meu(c.id)) then raise exception 'Cliente não encontrado.'; end if;
  return jsonb_build_object(
    'pontos', coalesce((select jsonb_agg(to_jsonb(pt) - 'espaco' || jsonb_build_object('ultima', (select jsonb_build_object('situacao', y.situacao, 'em', coalesce(pp.concluido_em, y.em), 'numero', pp.numero)
        from public.ans_dedet_pontos_visita y join public.ans_pedidos pp on pp.id = y.pedido_id where y.ponto_id = pt.id and ans_privado.vejo_pedido(pp.id) order by y.em desc limit 1))
      order by pt.setor, char_length(pt.codigo), pt.codigo) from public.ans_dedet_pontos pt where pt.cliente_id = c.id), '[]'),
    'visitas', coalesce((select jsonb_agg(s.x order by s.k desc) from (select jsonb_build_object('pedido_id', pp.id, 'numero', pp.numero, 'titulo', pp.titulo, 'feito_em', coalesce(pp.concluido_em, pp.agendado),
        'etapa', pp.etapa, 'resumo', ans_privado.dd5_pontos(pp.id) - 'lista') x, coalesce(pp.concluido_em, pp.agendado, pp.criado) k
      from public.ans_pedidos pp where pp.cliente_id = c.id and ans_privado.vejo_pedido(pp.id) and exists (select 1 from public.ans_dedet_pontos_visita y where y.pedido_id = pp.id)
      order by k desc limit 60) s), '[]'));
end $$;

-- ------------------------------------------------------------ o que a tela da aplicação precisa desta parte (o celular guarda para abrir sem internet)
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
        'por', ans_privado.nome_de(v.espaco, r.recebido_por), 'conferido_obs', r.conferido_obs) order by r.recebido_em)
      from public.ans_dedet_recebidos r where r.pedido_id = v.id and (rec or r.recebido_por = auth.uid())), '[]'),
    'falta', case when rec then (select greatest(v.total - v.pago, 0)) end,
    'extra', ans_privado.dd5_extra(v.id));
end $$;

-- ------------------------------------------------------------ 3. recebido na porta: o aplicador anota (a mesma anotação mandada duas vezes vale uma: ref)
create or replace function public.ans_dedet_receber_porta(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; rf uuid := ans_privado.dd_uuid(p, 'ref'); val numeric := round(ans_privado.dd_num(p, 'valor'), 2); f text := p ->> 'forma';
  q timestamptz := coalesce(nullif(p ->> 'quando', '')::timestamptz, now()); r public.ans_dedet_recebidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not ans_privado.vejo_pedido(v.id) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Esta aplicação foi cancelada.'; end if;
  if rf is null then rf := gen_random_uuid(); end if;
  select * into r from public.ans_dedet_recebidos where ref = rf;
  if found then if r.pedido_id <> v.id then raise exception 'Anotação repetida.'; end if; return to_jsonb(r) - 'espaco' - 'lancamento_id'; end if;
  if val is null or val <= 0 or val > 1000000 then raise exception 'Escreva o valor que o cliente pagou.'; end if;
  if f is null or f not in ('dinheiro','pix','debito','credito') then raise exception 'Escolha como o cliente pagou.'; end if;
  if q > now() + interval '10 minutes' or q < now() - interval '15 days' then q := now(); end if;
  if (select count(*) from public.ans_dedet_recebidos x where x.pedido_id = v.id) >= 10 then raise exception 'Esta aplicação já tem 10 recebimentos anotados.'; end if;
  insert into public.ans_dedet_recebidos (espaco, pedido_id, ref, valor, forma, obs, recebido_por, recebido_em) values (v.espaco, v.id, rf, val, f, ans_privado.dd_txt(p, 'obs', 200), auth.uid(), q) returning * into r;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Aplicador anotou um recebimento na porta para o escritório conferir.');
  return to_jsonb(r) - 'espaco' - 'lancamento_id';
end $$;

-- o aplicador desfaz o que anotou errado (só enquanto ninguém conferiu)
create or replace function public.ans_dedet_receber_desfaz(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_recebidos;
begin
  select * into r from public.ans_dedet_recebidos where id = p_id; if not found then raise exception 'Recebimento não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'mover');
  if r.recebido_por <> auth.uid() and not ans_privado.pode(r.espaco, 'receber') then raise exception 'Só quem anotou ou o escritório desfaz.'; end if;
  if r.situacao = 'conferido' then raise exception 'Já foi conferido e lançado no caixa: o escritório devolve pelo pedido.'; end if;
  delete from public.ans_dedet_recebidos where id = r.id;
end $$;

-- o dono (ou quem recebe) confere: bateu, o valor entra no financeiro do pedido no nome do aplicador (fechamento por pessoa); não bateu, fica anotado
create or replace function public.ans_dedet_conferir(p_id uuid, p_ok boolean, p_obs text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_recebidos; l uuid;
begin
  select * into r from public.ans_dedet_recebidos where id = p_id for update; if not found then raise exception 'Recebimento não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'receber');
  if not ans_privado.vejo_pedido(r.pedido_id) then raise exception 'Recebimento não encontrado.'; end if;
  if r.situacao = 'conferido' then raise exception 'Este recebimento já foi conferido.'; end if;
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

-- lista para conferir e para a prestação de contas de cada aplicador. Quem não recebe vê só o que ele anotou, sem o valor do serviço.
create or replace function public.ans_dedet_recebidos_lista(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare rec boolean; i date := coalesce(p_ini, ans_privado.hoje() - 30); f date := coalesce(p_fim, ans_privado.hoje());
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if f - i > 400 then raise exception 'Escolha até 400 dias.'; end if;
  rec := ans_privado.pode(p_espaco, 'receber');
  return jsonb_build_object('todos', rec, 'lista', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'pedido_id', r.pedido_id, 'numero', p.numero, 'titulo', p.titulo, 'cliente', c.nome,
      'valor', r.valor, 'forma', r.forma, 'obs', r.obs, 'recebido_por', r.recebido_por, 'por', ans_privado.nome_de(p_espaco, r.recebido_por), 'recebido_em', r.recebido_em,
      'situacao', r.situacao, 'conferido_em', r.conferido_em, 'conferido_obs', r.conferido_obs, 'conferiu', ans_privado.nome_de(p_espaco, r.conferido_por),
      'total', case when rec then p.total end, 'pago', case when rec then p.pago end) order by r.recebido_em desc)
    from public.ans_dedet_recebidos r join public.ans_pedidos p on p.id = r.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
    where r.espaco = p_espaco and (rec or r.recebido_por = auth.uid()) and ans_privado.na_unidade(p_espaco, p.unidade_id)
      and (r.situacao = 'conferir' or (r.recebido_em at time zone 'America/Sao_Paulo')::date between i and f)), '[]'));
end $$;

-- ------------------------------------------------------------ 5. estoque mínimo do produto
create or replace function public.ans_dedet_minimo(p_produto uuid, p_minimo numeric) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.ans_dedet_produtos;
begin
  select * into d from public.ans_dedet_produtos where id = p_produto; if not found then raise exception 'Produto não encontrado.'; end if;
  perform ans_privado.exige(d.espaco, 'cadastra');
  if p_minimo is not null and (p_minimo < 0 or p_minimo > 100000000) then raise exception 'Confira o estoque mínimo.'; end if;
  update public.ans_dedet_produtos set minimo = case when p_minimo = 0 then null else p_minimo end, atualizado = now() where id = d.id returning * into d;
  return to_jsonb(d) - 'espaco';
end $$;

-- ------------------------------------------------------------ 6 e 9. histórico por endereço e relatório consolidado (cliente com vários imóveis ou unidades)
-- sem cliente: os clientes com aplicação no período e quantos endereços cada um tem. Com cliente: as aplicações de cada endereço, com o certificado que vale.
create or replace function public.ans_dedet_enderecos(p_espaco uuid, p_cliente uuid default null, p_ini date default null, p_fim date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i date := coalesce(p_ini, ans_privado.hoje() - 365); f date := coalesce(p_fim, ans_privado.hoje());
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if not ans_privado.pode(p_espaco, 'vertudo') then raise exception 'O histórico por endereço é de quem atende os clientes.'; end if;
  if f < i or f - i > 1100 then raise exception 'Escolha um período de até 3 anos.'; end if;
  return (with ap as (
      select p.id, p.numero, p.titulo, p.etapa, p.cliente_id, coalesce(p.concluido_em, p.agendado, p.criado) quando, p.concluido_em, a.pragas, a.ambientes, a.garantia_dias, p.local_id,
        coalesce(nullif(btrim(l.endereco), ''), nullif(btrim(p.endereco), ''), nullif(btrim(c.endereco), ''), 'Sem endereço') ende, l.nome local_nome,
        coalesce(l.id::text, lower(regexp_replace(coalesce(nullif(btrim(p.endereco), ''), nullif(btrim(c.endereco), ''), ''), '\s+', ' ', 'g'))) chave,
        (select jsonb_build_object('codigo', z.codigo, 'versao', z.versao, 'token', z.token, 'emitido', z.emitido) from public.ans_certificados z where z.pedido_id = p.id and z.substituido_em is null) cert,
        (select e.pendentes from public.ans_dedet_execucao e where e.pedido_id = p.id and jsonb_array_length(e.pendentes) > 0) pendentes
      from public.ans_aplicacoes a join public.ans_pedidos p on p.id = a.pedido_id left join public.ans_clientes c on c.id = p.cliente_id left join public.ans_locais l on l.id = p.local_id
      where a.espaco = p_espaco and p.etapa <> 'cancelado' and ans_privado.vejo_pedido(p.id) and (p_cliente is null or p.cliente_id = p_cliente)
        and (coalesce(p.concluido_em, p.agendado, p.criado) at time zone 'America/Sao_Paulo')::date between i and f)
    select case when p_cliente is null then jsonb_build_object('ini', i, 'fim', f, 'clientes', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', s.cliente_id, 'cliente', s.nome, 'enderecos', s.ne, 'aplicacoes', s.na, 'certificados', s.nc) order by s.ne desc, s.nome)
        from (select ap.cliente_id, c.nome, count(distinct ap.chave) ne, count(*) na, count(ap.cert) nc from ap join public.ans_clientes c on c.id = ap.cliente_id group by ap.cliente_id, c.nome) s), '[]'))
    else jsonb_build_object('ini', i, 'fim', f, 'cliente', (select jsonb_build_object('id', c.id, 'nome', c.nome, 'documento', c.documento, 'endereco', c.endereco) from public.ans_clientes c where c.id = p_cliente and c.espaco = p_espaco),
      'enderecos', coalesce((select jsonb_agg(jsonb_build_object('chave', g.chave, 'endereco', g.ende, 'local', g.local_nome, 'local_id', g.local_id, 'aplicacoes', g.l) order by g.ende)
        from (select ap.chave, min(ap.ende) ende, min(ap.local_nome) local_nome, (array_agg(ap.local_id))[1] local_id,
            jsonb_agg(jsonb_build_object('pedido_id', ap.id, 'numero', ap.numero, 'titulo', ap.titulo, 'etapa', ap.etapa, 'quando', ap.quando, 'concluido_em', ap.concluido_em, 'pragas', ap.pragas,
              'ambientes', ap.ambientes, 'pendentes', ap.pendentes, 'cert', ap.cert,
              'garantia_ate', case when ap.concluido_em is not null then (ap.concluido_em at time zone 'America/Sao_Paulo')::date + ap.garantia_dias end) order by ap.quando desc) l
          from ap group by ap.chave) g), '[]')) end);
end $$;

-- ------------------------------------------------------------ permissões das funções desta parte
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_dedet_cert_extra','ans_dedet_assinar','ans_dedet_resto','ans_dedet_parcial','ans_dedet_ponto','ans_dedet_pontos_marcar','ans_dedet_pontos_cliente',
        'ans_dedet_visita','ans_dedet_receber_porta','ans_dedet_receber_desfaz','ans_dedet_conferir','ans_dedet_recebidos_lista','ans_dedet_minimo','ans_dedet_enderecos'))
      or (ns.nspname = 'ans_privado' and p.proname in ('dd5_pontos','dd5_extra','dd5_cert_extra')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
    -- a página do certificado abre sem login, pelo link secreto (igual ao ans_certificado_ver do 23)
    if f.n = 'ans_dedet_cert_extra' then execute format('grant execute on function %s to anon', f.s); end if;
  end loop;
end $$;
