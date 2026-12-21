-- Anshar · segurança (21/12/2026): correções da revisão do 28 e do 30. Rodar depois do 30 (e de novo sempre que o 28 ou o 30 rodarem). Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- 1 (28) ans_os_fim_log guarda o JSON das contas canceladas e os valores de antes: a tabela passa a ser lida só por quem tem o financeiro
--   (a mesma regra de ans_lancamentos_cancelados). Quem só vê a OS continua vendo o resumo pela função ans_os_ficha (total de antes, taxa, quantas contas).
-- 2 (28) senha do aparelho falha fechado: a chave fixa e o formato 'ANSDEMO1' só valem na demonstração (PGlite).
--   Como reconhecer a demonstração: (a) não existe o papel 'authenticator' (o Supabase cria em todo projeto; só superusuário cria ou apaga papel)
--   e (b) auth.uid() é a imitação do 00-local.sql, que lê o setting 'app.uid' (no Supabase auth.uid() lê o JWT e pertence ao supabase_auth_admin).
--   Os dois juntos; nenhum deles pode ser mudado por quem entra pelo app. Um setting (GUC) ligado pelo demo.js não serve: set_config() é liberado para qualquer sessão.
--   Fora da demonstração: sem Vault, exceção; sem pgcrypto, exceção; cifra 'ANSDEMO1', recusada.
-- 3 (30) "RT conferiu" vale só para o certificado que o RT viu: na conferência guarda o md5 do que sai no certificado
--   (ans_privado.dd_rt_hash: os dados do certificado sem a própria conferência e sem as datas que nascem na conclusão: feito_em, garantia_ate, retorno e o 'ate' das garantias;
--   pragas, produtos e ambientes em ordem fixa). Mudou qualquer coisa depois: a conferência não vale (some do certificado;
--   se a empresa exige o RT, pendência "O RT precisa conferir de novo: o serviço mudou.").

-- ------------------------------------------------------------ 1 registro do fim sem conserto: só o financeiro lê a tabela
drop policy if exists le on public.ans_os_fim_log;
create policy le on public.ans_os_fim_log for select to authenticated
  using (espaco in (select ans_privado.meus('financeiro')) and exists (select 1 from public.ans_pedidos p where p.id = ans_os_fim_log.pedido_id));
revoke all on public.ans_os_fim_log from public, anon, authenticated;
grant select on public.ans_os_fim_log to authenticated;

-- ------------------------------------------------------------ 2 senha do aparelho: demonstração só no PGlite
create or replace function ans_privado.modo_demo() returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from pg_catalog.pg_roles r where r.rolname = 'authenticator')
    and exists (select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'auth' and p.proname = 'uid' and p.prosrc like '%app.uid%') $$;

create or replace function ans_privado.os_chave() returns text language plpgsql stable security definer set search_path = '' as $$
declare k text;
begin
  if to_regclass('vault.decrypted_secrets') is not null then
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 order by created_at desc limit 1' into k using 'ans_os_senha_chave';
    if k is null or char_length(k) < 16 then raise exception 'A chave das senhas de aparelho não está configurada.'; end if;
    return k;
  end if;
  if ans_privado.modo_demo() then return 'anshar-demonstracao-chave-fixa-nao-usar-em-producao'; end if;
  raise exception 'A chave das senhas de aparelho não está configurada (falta o Vault).';
end $$;

create or replace function ans_privado.os_cifra(t text) returns bytea language plpgsql volatile security definer set search_path = '' as $$
declare k text; r bytea;
begin
  if t is null then return null; end if;
  k := ans_privado.os_chave();
  if to_regprocedure('extensions.pgp_sym_encrypt(text,text)') is not null then execute 'select extensions.pgp_sym_encrypt($1, $2)' into r using t, k; return r; end if;
  if to_regprocedure('public.pgp_sym_encrypt(text,text)') is not null then execute 'select public.pgp_sym_encrypt($1, $2)' into r using t, k; return r; end if;
  if not ans_privado.modo_demo() then raise exception 'Falta a extensão pgcrypto para guardar a senha do aparelho.'; end if;
  return convert_to('ANSDEMO1', 'UTF8') || ans_privado.os_embaralha(convert_to(t, 'UTF8'), k);
end $$;

create or replace function ans_privado.os_decifra(b bytea) returns text language plpgsql stable security definer set search_path = '' as $$
declare k text; r text;
begin
  if b is null then return null; end if;
  if substring(b from 1 for 8) = convert_to('ANSDEMO1', 'UTF8') then
    if not ans_privado.modo_demo() then raise exception 'Senha guardada no formato de demonstração: recusada.'; end if;
    return convert_from(ans_privado.os_embaralha(substring(b from 9), ans_privado.os_chave()), 'UTF8');
  end if;
  k := ans_privado.os_chave();
  if to_regprocedure('extensions.pgp_sym_decrypt(bytea,text)') is not null then execute 'select extensions.pgp_sym_decrypt($1, $2)' into r using b, k; return r; end if;
  if to_regprocedure('public.pgp_sym_decrypt(bytea,text)') is not null then execute 'select public.pgp_sym_decrypt($1, $2)' into r using b, k; return r; end if;
  raise exception 'Falta a extensão pgcrypto para abrir a senha do aparelho.';
end $$;

-- ------------------------------------------------------------ 3 RT conferiu: vale só para o que o RT viu
alter table public.ans_aplicacoes add column if not exists rt_hash text;

-- o que sai no certificado, sem a conferência do RT (igual ao dedet_cert_dados do 30, menos 'rt_conferiu')
create or replace function ans_privado.dd_cert_base(p_pedido uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('empresa', cf.nome, 'logo', cf.logo, 'documento', cf.documento, 'endereco_empresa', coalesce(u.endereco, cf.endereco), 'telefone', coalesce(u.telefone, cf.telefone), 'site', cf.site,
    'licenca', cf.licenca_sanitaria, 'licenca_validade', cf.licenca_validade, 'resp_tecnico', cf.resp_tecnico, 'resp_registro', cf.resp_registro, 'rt_documento', cf.rt_documento, 'rt_validade', cf.rt_validade,
    'ceatox', cf.ceatox, 'garantia_texto', cf.garantia_texto,
    'numero', p.numero, 'titulo', p.titulo, 'cliente', c.nome, 'cliente_doc', c.documento, 'endereco', coalesce((select l.endereco from public.ans_locais l where l.id = p.local_id), p.endereco, c.endereco),
    'local', (select l.nome from public.ans_locais l where l.id = p.local_id), 'feito_em', p.concluido_em, 'inicio', a.inicio, 'fim', a.fim, 'pragas', a.pragas, 'produtos', a.produtos, 'ambientes', a.ambientes,
    'metodo', a.metodo, 'area', a.area, 'local_tipo', a.local_tipo, 'reentrada', a.reentrada, 'cuidados', a.cuidados,
    'garantia_dias', a.garantia_dias, 'garantia_ate', (p.concluido_em at time zone 'America/Sao_Paulo')::date + a.garantia_dias, 'retorno_dias', a.retorno_dias,
    'retorno', (select r.data from public.ans_dedet_retornos r where r.pedido_id = p.id and r.situacao not in ('cancelado','recusou')),
    'garantias', (select jsonb_agg(jsonb_build_object('praga', g.praga, 'dias', g.dias, 'ate', (p.concluido_em at time zone 'America/Sao_Paulo')::date + g.dias, 'exclusoes', g.exclusoes) order by g.dias desc, g.praga)
      from public.ans_dedet_garantias g where g.espaco = p.espaco and a.pragas ? g.praga),
    'aplicador', (select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), 'Equipe') from public.nexo_membros m where m.espaco = p.espaco and m.usuario = p.responsavel), 'obs', a.obs)
    || jsonb_strip_nulls(jsonb_build_object(
      'fotos', (select jsonb_agg(jsonb_build_object('foto', f.foto, 'legenda', f.legenda) order by e.n) from jsonb_array_elements_text(a.cert_fotos) with ordinality e(fid, n) join public.ans_fotos f on f.id::text = e.fid and f.pedido_id = a.pedido_id)))
  from public.ans_aplicacoes a join public.ans_pedidos p on p.id = a.pedido_id join public.ans_config cf on cf.espaco = p.espaco
    left join public.ans_clientes c on c.id = p.cliente_id left join public.ans_unidades u on u.id = p.unidade_id
  where a.pedido_id = p_pedido $$;

-- a impressão digital do que o RT confere: sem as datas que nascem na conclusão, listas em ordem fixa
create or replace function ans_privado.dd_rt_hash(p_pedido uuid) returns text language sql stable security definer set search_path = '' as $$
  select md5((b - 'feito_em' - 'garantia_ate' - 'retorno' - 'rt_conferiu'
    || jsonb_build_object('pragas', ans_privado.dd_ordena(b -> 'pragas'), 'produtos', ans_privado.dd_ordena(b -> 'produtos'), 'ambientes', ans_privado.dd_ordena(b -> 'ambientes'),
      'garantias', coalesce((select jsonb_agg(g - 'ate' order by (g - 'ate')::text) from jsonb_array_elements(case when jsonb_typeof(b -> 'garantias') = 'array' then b -> 'garantias' else '[]' end) g), '[]')))::text)
  from (select ans_privado.dd_cert_base(p_pedido) b) s where b is not null $$;

-- a conferência vale: existe e o certificado de agora é o que o RT conferiu
create or replace function ans_privado.dd_rt_vale(p_pedido uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select a.rt_conferiu_em is not null and a.rt_hash is not null and a.rt_hash = ans_privado.dd_rt_hash(p_pedido)
    from public.ans_aplicacoes a where a.pedido_id = p_pedido), false) $$;

-- conferências feitas antes deste arquivo: valem para o que está gravado agora (a partir daqui, mudou, caiu)
update public.ans_aplicacoes set rt_hash = ans_privado.dd_rt_hash(pedido_id) where rt_conferiu_em is not null and rt_hash is null;

-- certificado (troca a do 30): a conferência só entra quando vale. Com conferência válida, o resultado é o mesmo do 30.
create or replace function ans_privado.dedet_cert_dados(p_pedido uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select s.b || jsonb_strip_nulls(jsonb_build_object('rt_conferiu', case when ans_privado.dd_rt_vale(p_pedido) then
      (select jsonb_build_object('nome', coalesce(a.rt_nome, 'Responsável técnico'), 'em', a.rt_conferiu_em) from public.ans_aplicacoes a where a.pedido_id = p_pedido) end))
  from (select ans_privado.dd_cert_base(p_pedido) b) s where s.b is not null $$;

-- RT conferiu (troca a do 30): guarda a impressão digital do que foi conferido
create or replace function public.ans_dedet_rt(p_pedido uuid, p_ok boolean default true) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; nm text; ok boolean := coalesce(p_ok, true);
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco);
  if not ans_privado.vejo_pedido(v.id) or not ans_privado.dd_rt_pode(v.espaco) then raise exception 'Quem confere é o responsável técnico ou a gestão.'; end if;
  select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), 'Responsável técnico') into nm from public.nexo_membros m where m.espaco = v.espaco and m.usuario = auth.uid();
  update public.ans_aplicacoes set rt_conferiu_em = case when ok then now() end, rt_conferiu_por = case when ok then auth.uid() end,
    rt_nome = case when ok then left(nm, 120) end, rt_hash = case when ok then ans_privado.dd_rt_hash(v.id) end where pedido_id = v.id;
  if not found then raise exception 'Faltam os dados da aplicação: ambientes, pragas e produtos.'; end if;
  return (select to_jsonb(a) - 'espaco' - 'rt_hash' || jsonb_build_object('rt_vale', ans_privado.dd_rt_vale(v.id)) from public.ans_aplicacoes a where a.pedido_id = v.id);
end $$;

-- o que falta para emitir (troca a do 30): + conferência que não vale mais
create or replace function ans_privado.dedet_pendencias(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; a public.ans_aplicacoes; cf public.ans_config; dia date; f jsonb := '[]'; x jsonb; n text; falta text[]; br text := 'DD/MM/YYYY';
  lt public.ans_dedet_lotes; pid uuid; lote text; val date;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then return '["Aplicação não encontrada."]'; end if;
  select * into a from public.ans_aplicacoes where pedido_id = p_pedido;
  if not found then return '["Faltam os dados da aplicação: ambientes, pragas e produtos."]'; end if;
  select * into cf from public.ans_config where espaco = v.espaco;
  dia := (coalesce(a.inicio, v.concluido_em, v.agendado, now()) at time zone 'America/Sao_Paulo')::date;
  if v.etapa <> 'concluido' then f := f || to_jsonb('A aplicação ainda não foi concluída: o escritório conclui quando acertar o pagamento.'::text); end if;
  if v.responsavel is null then f := f || to_jsonb('Falta o aplicador: diga quem fez a aplicação.'::text); end if;
  if cf.resp_tecnico is null then f := f || to_jsonb('Falta o responsável técnico (Administração, Empresa).'::text); end if;
  if cf.licenca_sanitaria is null or cf.licenca_validade is null then f := f || to_jsonb('Falta a licença sanitária com a data de validade (Administração, Empresa).'::text);
  elsif cf.licenca_validade < dia then f := f || to_jsonb(format('A licença sanitária venceu em %s, antes da aplicação.', to_char(cf.licenca_validade, br))); end if;
  if cf.rt_validade is not null and cf.rt_validade < dia then f := f || to_jsonb(format('O documento do responsável técnico venceu em %s, antes da aplicação.', to_char(cf.rt_validade, br))); end if;
  if jsonb_array_length(a.produtos) = 0 then f := f || to_jsonb('Nenhum produto anotado.'::text); end if;
  for x in select * from jsonb_array_elements(a.produtos) loop
    n := coalesce(nullif(x ->> 'nome', ''), 'Produto'); pid := ans_privado.dd_uuid(x, 'produto_id'); lt := null;
    if ans_privado.dd_uuid(x, 'lote_id') is not null then select * into lt from public.ans_dedet_lotes l where l.id = ans_privado.dd_uuid(x, 'lote_id') and l.espaco = v.espaco; end if;
    falta := array_remove(array[case when coalesce(x ->> 'registro', '') = '' then 'registro MS/ANVISA' end, case when coalesce(x ->> 'ativo', '') = '' then 'princípio ativo' end,
      case when coalesce(x ->> 'concentracao', '') = '' then 'concentração' end, case when coalesce(x ->> 'antidoto', '') = '' then 'antídoto' end], null);
    if cardinality(falta) > 0 then f := f || to_jsonb(format('%s: falta %s.', n, case when cardinality(falta) = 1 then falta[1] else array_to_string(falta[1:cardinality(falta) - 1], ', ') || ' e ' || falta[cardinality(falta)] end)); end if;
    if lt.id is null and pid is not null and exists (select 1 from public.ans_dedet_lotes l where l.produto_id = pid) then
      f := f || to_jsonb(format('%s: escolha o lote usado (um lote cadastrado).', n)); continue;
    end if;
    lote := coalesce(lt.lote, x ->> 'lote'); val := case when lt.id is not null then lt.validade else ans_privado.dd_data(x, 'validade') end;
    if coalesce(lote, '') = '' then f := f || to_jsonb(format('%s: escolha o lote usado.', n));
    elsif val is null then f := f || to_jsonb(format('%s: falta a validade do lote %s.', n, lote));
    elsif val < dia then f := f || to_jsonb(format('%s: o lote %s venceu em %s, antes da aplicação.', n, lote, to_char(val, br))); end if;
  end loop;
  if cf.dd_exige_rt then
    if a.rt_conferiu_em is null then f := f || to_jsonb('Falta o responsável técnico conferir (botão "RT conferiu").'::text);
    elsif not ans_privado.dd_rt_vale(p_pedido) then f := f || to_jsonb('O RT precisa conferir de novo: o serviço mudou.'::text); end if;
  end if;
  return f;
end $$;

-- versões e o que falta (troca a do 30): + 'rt_vale' para a tela não mostrar "Conferido" quando a conferência caiu
create or replace function public.ans_dedet_certs(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; d jsonb;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not nexo_privado.sou_membro(v.espaco) or not ans_privado.vejo_pedido(v.id) then raise exception 'Aplicação não encontrada.'; end if;
  d := ans_privado.dedet_cert_dados(v.id);
  return jsonb_build_object('versoes', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'versao', c.versao, 'codigo', c.codigo, 'token', c.token, 'emitido', c.emitido, 'motivo', c.motivo, 'substituido_em', c.substituido_em,
      'por', (select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), 'Equipe') from public.nexo_membros m where m.espaco = c.espaco and m.usuario = c.emitido_por)) order by c.versao desc)
      from public.ans_certificados c where c.pedido_id = v.id), '[]'),
    'mudou', exists (select 1 from public.ans_certificados c where c.pedido_id = v.id and c.substituido_em is null and d is not null and c.assinatura <> ans_privado.dedet_cert_assina(d)),
    'pendencias', case when v.etapa in ('pronto','concluido') then ans_privado.dedet_pendencias(v.id) else '[]' end,
    'pedido_em', (select a.cert_pedido_em from public.ans_aplicacoes a where a.pedido_id = v.id),
    'rt_pode', ans_privado.dd_rt_pode(v.espaco), 'rt_vale', ans_privado.dd_rt_vale(v.id));
end $$;

-- painel do 30: a marca 'rt' passa a ser a conferência que vale (troca só esse trecho; se o 30 rodar de novo, rodar este de novo)
do $$ declare d text; begin
  d := pg_get_functiondef('public.ans_dedet_painel(uuid)'::regprocedure);
  if position('''rt'', a.rt_conferiu_em is not null' in d) > 0 then execute replace(d, '''rt'', a.rt_conferiu_em is not null', '''rt'', ans_privado.dd_rt_vale(p.id)'); end if;
end $$;

-- ------------------------------------------------------------ permissões
do $$ declare f text; begin
  foreach f in array array['ans_dedet_rt(uuid, boolean)','ans_dedet_certs(uuid)','ans_dedet_painel(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['modo_demo()','os_chave()','os_cifra(text)','os_decifra(bytea)','dd_cert_base(uuid)','dd_rt_hash(uuid)','dd_rt_vale(uuid)','dedet_cert_dados(uuid)','dedet_pendencias(uuid)'] loop
    execute format('revoke all on function ans_privado.%s from public, anon, authenticated', f);
  end loop;
end $$;
