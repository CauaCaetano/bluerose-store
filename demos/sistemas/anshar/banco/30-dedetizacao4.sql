-- Anshar · dedetização, parte 4 (21/12/2026). Rodar depois do 27 (e de novo sempre que o 27 rodar). Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- O que os juízes (donos de dedetizadora com 3 aplicadores) ainda pediam:
--  1. nunca ficar sem certificado: o aplicador "finaliza" e, se faltar algo, a aplicação fica salva como "Certificado pendente: falta X";
--     quando o escritório acerta (pagamento, lote, RT...) e conclui, o certificado sai sozinho, sem duplicar. Lista de pendentes no painel.
--     Segurança: produto do catálogo com lotes cadastrados só aceita lote cadastrado; lote e validade nunca vêm de quem chama.
--  2. campos técnicos sempre do cadastro (produto, modelo); reentrada, método e cuidados em branco vêm do produto e do modelo.
--  3. "RT conferiu" (nome e hora, no certificado) e a opção da empresa de exigir a conferência antes de emitir.
--  5. opção da empresa: o aplicador vê o total e o pago do pedido dele (padrão desligado), também no banco (vista ans_pedidos_campo).
--  6. tipo do retorno: garantia (sem custo), preventivo do contrato, visita cobrada.
--  7. até 4 fotos da aplicação no certificado.
-- Nada daqui devolve dinheiro, menos o total e o pago da vista do aplicador quando a empresa liga a opção 5.

-- ------------------------------------------------------------ empresa: exigir o RT e aplicador ver o valor
alter table public.ans_config add column if not exists dd_exige_rt boolean not null default false,
  add column if not exists dd_aplicador_valor boolean not null default false;

-- ------------------------------------------------------------ aplicação: conferência do RT, pedido de certificado e fotos do certificado
alter table public.ans_aplicacoes add column if not exists rt_conferiu_em timestamptz, add column if not exists rt_conferiu_por uuid,
  add column if not exists rt_nome text check (char_length(rt_nome) <= 120),
  add column if not exists cert_pedido_em timestamptz, add column if not exists cert_pedido_por uuid,
  add column if not exists cert_fotos jsonb not null default '[]';
alter table public.ans_aplicacoes drop constraint if exists ans_aplicacoes_fotos_ck;
alter table public.ans_aplicacoes add constraint ans_aplicacoes_fotos_ck check (jsonb_typeof(cert_fotos) = 'array' and jsonb_array_length(cert_fotos) <= 4);

-- ------------------------------------------------------------ retorno: tipo
alter table public.ans_dedet_retornos add column if not exists tipo text;
update public.ans_dedet_retornos r set tipo = case when exists (select 1 from public.ans_pedidos p where p.id = r.pedido_id and p.contrato_id is not null) then 'preventivo' else 'cobrado' end where r.tipo is null;
alter table public.ans_dedet_retornos alter column tipo set not null;
alter table public.ans_dedet_retornos drop constraint if exists ans_dedet_ret_tipo;
alter table public.ans_dedet_retornos add constraint ans_dedet_ret_tipo check (tipo in ('garantia','preventivo','cobrado'));
create or replace function ans_privado.dd_ret_tipo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.tipo is null then new.tipo := case when exists (select 1 from public.ans_pedidos p where p.id = new.pedido_id and p.contrato_id is not null) then 'preventivo' else 'cobrado' end; end if;
  return new;
end $$;
drop trigger if exists dd_ret_tipo on public.ans_dedet_retornos;
create trigger dd_ret_tipo before insert on public.ans_dedet_retornos for each row execute function ans_privado.dd_ret_tipo();

create or replace function public.ans_dedet_retorno_tipo(p_retorno uuid, p_tipo text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_retornos;
begin
  select * into r from public.ans_dedet_retornos where id = p_retorno; if not found then raise exception 'Retorno não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'vertudo');
  if p_tipo is null or p_tipo not in ('garantia','preventivo','cobrado') then raise exception 'Escolha o tipo do retorno.'; end if;
  update public.ans_dedet_retornos set tipo = p_tipo where id = r.id;
end $$;

-- ------------------------------------------------------------ quem pode marcar "RT conferiu": dono, administrador, gerente ou a pessoa com o nome do RT da empresa
create or replace function ans_privado.dd_rt_pode(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.nexo_membros m left join public.ans_config cf on cf.espaco = m.espaco where m.espaco = e and m.usuario = auth.uid()
    and (ans_privado.cargo_de(m.papel, m.permissoes, e) in ('dono','admin','gerente')
      or (nullif(btrim(cf.resp_tecnico), '') is not null and lower(btrim(m.permissoes ->> 'ans_nome')) = lower(btrim(cf.resp_tecnico))))) $$;

-- a mesma lista em outra ordem é a mesma coisa (a tela pode mandar pragas e ambientes em outra ordem)
create or replace function ans_privado.dd_ordena(j jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce((select jsonb_agg(x order by x::text) from jsonb_array_elements(case when jsonb_typeof(j) = 'array' then j else '[]' end) x), '[]') $$;

-- ------------------------------------------------------------ gravar a aplicação (troca a do 27)
-- + produto do catálogo com lotes cadastrados: só lote cadastrado (por lote_id, ou pelo número exato); lote e validade vêm de ans_dedet_lotes.
-- + campos técnicos do produto do catálogo vêm do catálogo; reentrada, método e cuidados em branco vêm dos produtos e do modelo.
-- + mudou ambiente, praga ou produto depois da conferência do RT: a conferência cai.
create or replace function public.ans_dedet_salvar(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; o public.ans_aplicacoes; dc public.ans_dedet_clientes; dp public.ans_dedet_produtos; lt public.ans_dedet_lotes; pr jsonb := '[]'; pg jsonb := '[]'; am jsonb := '[]'; x jsonb; t text; g int; r int; ar numeric;
  pid uuid; lid uuid; nl int; na int; ltx text; uso numeric; un text; ini timestamptz; fim timestamptz; mid uuid; md public.ans_dedet_modelos;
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
      pid := ans_privado.dd_uuid(x, 'produto_id'); lid := ans_privado.dd_uuid(x, 'lote_id'); ltx := ans_privado.dd_txt(x, 'lote', 40); dp := null; lt := null; nl := 0; na := 0;
      if pid is not null then
        select * into dp from public.ans_dedet_produtos d where d.id = pid and d.espaco = v.espaco; if not found then raise exception 'Produto do catálogo não encontrado.'; end if;
        select count(*), count(*) filter (where l.ativo) into nl, na from public.ans_dedet_lotes l where l.produto_id = pid;
        if lid is not null then
          select * into lt from public.ans_dedet_lotes l where l.id = lid and l.produto_id = pid and l.espaco = v.espaco;
          if not found then raise exception 'Lote não encontrado para %.', dp.nome; end if;
        elsif nl > 0 and ltx is not null then -- número escrito: só vale se for exatamente um lote cadastrado
          select * into lt from public.ans_dedet_lotes l where l.produto_id = pid and l.lote = ltx;
          if not found then raise exception 'Escolha um lote cadastrado de %.', dp.nome; end if;
        elsif na = 1 then
          select * into lt from public.ans_dedet_lotes l where l.produto_id = pid and l.ativo;
        end if;
      elsif lid is not null then raise exception 'Escolha o produto do lote.';
      end if;
      t := coalesce(dp.nome, ans_privado.dd_txt(x, 'nome', 80)); if t is null then continue; end if;
      uso := ans_privado.dd_num(x, 'uso'); if uso > 1000000 then raise exception 'Confira a quantidade usada de %.', t; end if;
      un := coalesce(dp.un_uso, ans_privado.dd_txt(x, 'un', 10));
      pr := pr || jsonb_strip_nulls(jsonb_build_object('nome', t, 'produto_id', pid, 'lote_id', lt.id, 'fabricante', coalesce(dp.fabricante, ans_privado.dd_txt(x, 'fabricante', 80)),
        'ativo', coalesce(dp.principio, ans_privado.dd_txt(x, 'ativo', 120)), 'concentracao', coalesce(dp.concentracao, ans_privado.dd_txt(x, 'concentracao', 40)),
        'registro', coalesce(dp.registro, ans_privado.dd_txt(x, 'registro', 40)), 'grupo', coalesce(dp.grupo, ans_privado.dd_txt(x, 'grupo', 60)), 'antidoto', coalesce(dp.antidoto, ans_privado.dd_txt(x, 'antidoto', 160)),
        'diluicao', coalesce(ans_privado.dd_txt(x, 'diluicao', 60), dp.diluicao),
        -- produto com lotes cadastrados: lote e validade só do cadastro do lote
        'lote', case when nl > 0 then lt.lote when pid is not null then coalesce(ltx, dp.lote) else ltx end,
        'validade', case when nl > 0 then lt.validade when pid is not null then coalesce(ans_privado.dd_data(x, 'validade'), dp.validade) else ans_privado.dd_data(x, 'validade') end,
        'uso', uso, 'un', case when uso is not null then un end,
        'qtd', coalesce(case when uso is null then ans_privado.dd_txt(x, 'qtd', 40) end, case when uso is not null then replace(trim_scale(uso)::text, '.', ',') || ' ' || coalesce(un, '') end)));
    end loop; end if;
  if jsonb_array_length(pr) > 15 then raise exception 'No máximo 15 produtos por aplicação.'; end if;
  if o.pedido_id is not null then
    if not p ? 'pragas' then pg := o.pragas; end if; if not p ? 'produtos' then pr := o.produtos; end if; if not p ? 'ambientes' then am := o.ambientes; end if;
    p := jsonb_build_object('metodo', o.metodo, 'area', o.area::text, 'local_tipo', o.local_tipo, 'obs', o.obs, 'inicio', o.inicio, 'fim', o.fim, 'reentrada', o.reentrada, 'cuidados', o.cuidados, 'modelo_id', o.modelo_id) || p;
  end if;
  g := coalesce(nullif(p ->> 'garantia_dias', '')::int, dc.garantia_dias, o.garantia_dias, (select max(gp.dias) from public.ans_dedet_garantias gp where gp.espaco = v.espaco and pg ? gp.praga), 90);
  r := coalesce(nullif(p ->> 'retorno_dias', '')::int, dc.retorno_dias, (select c.cada_meses * 30 from public.ans_contratos c where c.id = v.contrato_id), o.retorno_dias, 90);
  ar := ans_privado.dd_num(p, 'area');
  if g not between 0 and 730 or r not between 0 and 730 then raise exception 'Garantia e retorno vão de 0 a 730 dias.'; end if;
  ini := nullif(p ->> 'inicio', '')::timestamptz; fim := nullif(p ->> 'fim', '')::timestamptz;
  if ini is not null and fim is not null and fim < ini then raise exception 'O horário de fim está antes do início.'; end if;
  mid := ans_privado.dd_uuid(p, 'modelo_id'); select * into md from public.ans_dedet_modelos m where m.id = mid and m.espaco = v.espaco; if not found then mid := null; end if;
  insert into public.ans_aplicacoes (pedido_id, espaco, pragas, produtos, ambientes, metodo, area, local_tipo, garantia_dias, retorno_dias, obs, inicio, fim, reentrada, cuidados, modelo_id, atualizado, atualizado_por)
    values (v.id, v.espaco, pg, pr, am,
      coalesce(ans_privado.dd_txt(p, 'metodo', 200), md.metodo, left((select string_agg(distinct y ->> 'metodo', ', ') from jsonb_array_elements(am) y where y ->> 'metodo' is not null), 200)),
      ar, ans_privado.dd_txt(p, 'local_tipo', 40), g, r, ans_privado.dd_txt(p, 'obs', 1000), ini, fim,
      coalesce(ans_privado.dd_txt(p, 'reentrada', 80), (select d.reentrada from jsonb_array_elements(pr) with ordinality y(j, n) join public.ans_dedet_produtos d on d.id = ans_privado.dd_uuid(y.j, 'produto_id') where d.reentrada is not null order by y.n limit 1)),
      coalesce(ans_privado.dd_txt(p, 'cuidados', 600), md.cuidados, left((select string_agg(distinct d.cuidados, ' ') from jsonb_array_elements(pr) y join public.ans_dedet_produtos d on d.id = ans_privado.dd_uuid(y, 'produto_id') where d.cuidados is not null), 600)),
      mid, now(), auth.uid())
    on conflict (pedido_id) do update set pragas = excluded.pragas, produtos = excluded.produtos, ambientes = excluded.ambientes, metodo = excluded.metodo, area = excluded.area, local_tipo = excluded.local_tipo,
      garantia_dias = excluded.garantia_dias, retorno_dias = excluded.retorno_dias, obs = excluded.obs, inicio = excluded.inicio, fim = excluded.fim, reentrada = excluded.reentrada, cuidados = excluded.cuidados,
      modelo_id = excluded.modelo_id, atualizado = now(), atualizado_por = auth.uid();
  -- o RT conferiu outra coisa: a conferência cai
  if o.rt_conferiu_em is not null and (ans_privado.dd_ordena(o.pragas), ans_privado.dd_ordena(o.produtos), ans_privado.dd_ordena(o.ambientes)) is distinct from (ans_privado.dd_ordena(pg), ans_privado.dd_ordena(pr), ans_privado.dd_ordena(am)) then
    update public.ans_aplicacoes set rt_conferiu_em = null, rt_conferiu_por = null, rt_nome = null where pedido_id = v.id;
  end if;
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

-- ------------------------------------------------------------ o que falta para emitir (troca a do 27)
-- + validade relida do cadastro do lote (não confia no que ficou gravado); produto com lotes sem lote cadastrado trava;
-- + aplicação ainda não concluída; + conferência do RT quando a empresa exige.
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
  if cf.dd_exige_rt and a.rt_conferiu_em is null then f := f || to_jsonb('Falta o responsável técnico conferir (botão "RT conferiu").'::text); end if;
  return f;
end $$;

-- ------------------------------------------------------------ certificado (troca a do 27): + conferência do RT e fotos escolhidas (só quando há: os já emitidos não "mudam")
create or replace function ans_privado.dedet_cert_dados(p_pedido uuid) returns jsonb language sql stable security definer set search_path = '' as $$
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
    || jsonb_strip_nulls(jsonb_build_object('rt_conferiu', case when a.rt_conferiu_em is not null then jsonb_build_object('nome', coalesce(a.rt_nome, 'Responsável técnico'), 'em', a.rt_conferiu_em) end,
      'fotos', (select jsonb_agg(jsonb_build_object('foto', f.foto, 'legenda', f.legenda) order by e.n) from jsonb_array_elements_text(a.cert_fotos) with ordinality e(fid, n) join public.ans_fotos f on f.id::text = e.fid and f.pedido_id = a.pedido_id)))
  from public.ans_aplicacoes a join public.ans_pedidos p on p.id = a.pedido_id join public.ans_config cf on cf.espaco = p.espaco
    left join public.ans_clientes c on c.id = p.cliente_id left join public.ans_unidades u on u.id = p.unidade_id
  where a.pedido_id = p_pedido $$;

-- ------------------------------------------------------------ emitir sem checar quem chama (uso interno: finalizar e conclusão). Mesma assinatura: devolve o vigente, não duplica.
create or replace function ans_privado.dd_emite(p_pedido uuid, p_motivo text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; vig public.ans_certificados; d jsonb; h text; n int; cod text; novo public.ans_certificados;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then return null; end if;
  d := ans_privado.dedet_cert_dados(v.id); if d is null then return null; end if;
  h := ans_privado.dedet_cert_assina(d);
  select * into vig from public.ans_certificados where pedido_id = v.id and substituido_em is null for update;
  if found and vig.assinatura = h then return jsonb_build_object('id', vig.id, 'versao', vig.versao, 'codigo', vig.codigo, 'token', vig.token, 'emitido', vig.emitido, 'novo', false); end if;
  select coalesce(max(versao), 0) + 1 into n from public.ans_certificados where pedido_id = v.id;
  loop cod := upper(substr(md5(gen_random_uuid()::text), 1, 4) || '-' || substr(md5(gen_random_uuid()::text), 1, 4)); exit when not exists (select 1 from public.ans_certificados where codigo = cod); end loop;
  if vig.id is not null then update public.ans_certificados set substituido_em = now() where id = vig.id; end if;
  insert into public.ans_certificados (espaco, pedido_id, versao, codigo, dados, assinatura, motivo, emitido_por)
    values (v.espaco, v.id, n, cod, d, h, case when vig.id is not null then left(btrim(p_motivo), 300) end, auth.uid()) returning * into novo;
  if vig.id is not null then update public.ans_certificados set substituido_por = novo.id where id = vig.id; end if;
  return jsonb_build_object('id', novo.id, 'versao', novo.versao, 'codigo', novo.codigo, 'token', novo.token, 'emitido', novo.emitido, 'novo', true);
end $$;

-- ------------------------------------------------------------ o aplicador finaliza: conclui se puder (senão "pronta"), emite se puder (senão fica pendente com o que falta).
-- Pode chamar quantas vezes quiser (a fila sem internet chama de novo): nunca duplica.
create or replace function public.ans_dedet_finalizar(p_pedido uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; vig public.ans_certificados; pe jsonb; r jsonb;
begin
  select * into v from public.ans_pedidos where id = p_pedido for update; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not ans_privado.vejo_pedido(v.id) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if v.etapa in ('orcamento','cancelado') then raise exception 'Esta aplicação não está em andamento.'; end if;
  update public.ans_aplicacoes set cert_pedido_em = coalesce(cert_pedido_em, now()), cert_pedido_por = coalesce(cert_pedido_por, auth.uid()) where pedido_id = v.id;
  if not found then raise exception 'Faltam os dados da aplicação: ambientes, pragas e produtos.'; end if;
  if v.etapa <> 'concluido' then
    begin perform public.ans_mover_pedido(v.id, 'concluido'); -- concluiu: o certificado sai na conclusão (gatilho abaixo)
    exception when others then
      if v.etapa in ('fila','fazendo') then begin perform public.ans_mover_pedido(v.id, 'pronto'); exception when others then null; end; end if;
    end;
    select * into v from public.ans_pedidos where id = p_pedido;
  end if;
  select * into vig from public.ans_certificados where pedido_id = v.id and substituido_em is null;
  if v.etapa = 'concluido' then
    if vig.id is not null then
      if vig.assinatura <> ans_privado.dedet_cert_assina(ans_privado.dedet_cert_dados(v.id)) then
        return jsonb_build_object('situacao', 'mudou', 'etapa', v.etapa, 'codigo', vig.codigo, 'versao', vig.versao, 'token', vig.token, 'falta', '["Os dados mudaram depois da emissão: o escritório emite a correção."]'::jsonb);
      end if;
      return jsonb_build_object('situacao', 'emitido', 'etapa', v.etapa, 'codigo', vig.codigo, 'versao', vig.versao, 'token', vig.token, 'novo', false);
    end if;
    pe := ans_privado.dedet_pendencias(v.id);
    if jsonb_array_length(pe) = 0 then r := ans_privado.dd_emite(v.id, null); return r || jsonb_build_object('situacao', 'emitido', 'etapa', v.etapa); end if;
  end if;
  return jsonb_build_object('situacao', 'pendente', 'etapa', v.etapa, 'falta', coalesce(pe, ans_privado.dedet_pendencias(v.id)));
end $$;

-- concluiu (pelo escritório, depois de receber) uma aplicação que o aplicador já finalizou e nada falta: o certificado sai sozinho.
create or replace function ans_privado.dd_cert_auto() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.ans_aplicacoes a where a.pedido_id = new.id and a.cert_pedido_em is not null)
    and not exists (select 1 from public.ans_certificados c where c.pedido_id = new.id and c.substituido_em is null)
    and jsonb_array_length(ans_privado.dedet_pendencias(new.id)) = 0 then
    begin perform ans_privado.dd_emite(new.id, null); exception when others then null; end; -- nunca atrapalha a conclusão
  end if;
  return null;
end $$;
drop trigger if exists zz_dedet_cert on public.ans_pedidos;
create trigger zz_dedet_cert after update of etapa on public.ans_pedidos for each row when (new.etapa = 'concluido' and old.etapa is distinct from 'concluido') execute function ans_privado.dd_cert_auto();

-- ------------------------------------------------------------ RT conferiu (ou desfaz)
create or replace function public.ans_dedet_rt(p_pedido uuid, p_ok boolean default true) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; nm text;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco);
  if not ans_privado.vejo_pedido(v.id) or not ans_privado.dd_rt_pode(v.espaco) then raise exception 'Quem confere é o responsável técnico ou a gestão.'; end if;
  select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), 'Responsável técnico') into nm from public.nexo_membros m where m.espaco = v.espaco and m.usuario = auth.uid();
  update public.ans_aplicacoes set rt_conferiu_em = case when coalesce(p_ok, true) then now() end, rt_conferiu_por = case when coalesce(p_ok, true) then auth.uid() end,
    rt_nome = case when coalesce(p_ok, true) then left(nm, 120) end where pedido_id = v.id;
  if not found then raise exception 'Faltam os dados da aplicação: ambientes, pragas e produtos.'; end if;
  return (select to_jsonb(a) - 'espaco' from public.ans_aplicacoes a where a.pedido_id = v.id);
end $$;

-- ------------------------------------------------------------ fotos que vão no certificado (até 4, do próprio pedido)
create or replace function public.ans_dedet_fotos_cert(p_pedido uuid, p_fotos jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; l jsonb := '[]'; x text;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not ans_privado.vejo_pedido(v.id) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  if p_fotos is null or jsonb_typeof(p_fotos) <> 'array' then raise exception 'Dados inválidos.'; end if;
  for x in select * from jsonb_array_elements_text(p_fotos) loop
    if x !~ '^[0-9a-f-]{36}$' or not exists (select 1 from public.ans_fotos f where f.id = x::uuid and f.pedido_id = v.id) then raise exception 'Foto não encontrada nesta aplicação.'; end if;
    if not l ? x then l := l || to_jsonb(x); end if;
  end loop;
  if jsonb_array_length(l) > 4 then raise exception 'No máximo 4 fotos no certificado.'; end if;
  update public.ans_aplicacoes set cert_fotos = l where pedido_id = v.id;
  if not found then raise exception 'Faltam os dados da aplicação: ambientes, pragas e produtos.'; end if;
  return l;
end $$;

-- ------------------------------------------------------------ versões e o que falta (troca a do 27): a lista vem também com a aplicação "pronta"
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
    'rt_pode', ans_privado.dd_rt_pode(v.espaco));
end $$;

-- ------------------------------------------------------------ painel (troca o do 27): + certificados pendentes, último lote de cada produto, tipo do retorno, RT
create or replace function public.ans_dedet_painel(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje(); av int := coalesce((select cf.dd_aviso_dias from public.ans_config cf where cf.espaco = p_espaco), 30);
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return jsonb_build_object(
    'aviso_dias', av, 'rt_pode', ans_privado.dd_rt_pode(p_espaco),
    'aplicacoes', coalesce((select jsonb_agg(jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'titulo', p.titulo, 'etapa', p.etapa, 'cliente_id', p.cliente_id, 'cliente', c.nome, 'responsavel', p.responsavel,
        'agendado', p.agendado, 'concluido_em', p.concluido_em, 'endereco', coalesce(p.endereco, c.endereco), 'pragas', a.pragas, 'produtos', jsonb_array_length(a.produtos), 'garantia_dias', a.garantia_dias,
        'garantia_ate', case when p.etapa = 'concluido' then (p.concluido_em at time zone 'America/Sao_Paulo')::date + a.garantia_dias end, 'retorno_dias', a.retorno_dias, 'token', a.token,
        'rt', a.rt_conferiu_em is not null, 'cert_pedido_em', a.cert_pedido_em,
        'cert', (select jsonb_build_object('versao', z.versao, 'codigo', z.codigo, 'token', z.token) from public.ans_certificados z where z.pedido_id = p.id and z.substituido_em is null))
        order by coalesce(p.concluido_em, p.agendado, p.criado) desc)
      from (select * from public.ans_aplicacoes x where x.espaco = p_espaco) a join public.ans_pedidos p on p.id = a.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
      where p.etapa <> 'cancelado' and ans_privado.vejo_pedido(p.id)), '[]'),
    'pendentes', coalesce((select jsonb_agg(s.x order by s.k desc) from (select jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'titulo', p.titulo, 'cliente_id', p.cliente_id, 'cliente', c.nome,
        'etapa', p.etapa, 'concluido_em', p.concluido_em, 'pedido_em', a.cert_pedido_em, 'responsavel', p.responsavel, 'falta', ans_privado.dedet_pendencias(p.id)) x, coalesce(a.cert_pedido_em, p.concluido_em) k
      from public.ans_aplicacoes a join public.ans_pedidos p on p.id = a.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
      where a.espaco = p_espaco and ans_privado.vejo_pedido(p.id) and not exists (select 1 from public.ans_certificados z where z.pedido_id = p.id and z.substituido_em is null)
        and ((p.etapa = 'concluido' and p.concluido_em > now() - interval '120 days') or (p.etapa = 'pronto' and a.cert_pedido_em is not null))
      order by k desc limit 60) s), '[]'),
    'retornos', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'pedido_id', r.pedido_id, 'numero', p.numero, 'titulo', p.titulo, 'cliente_id', r.cliente_id, 'cliente', c.nome, 'telefone', c.telefone,
        'data', r.data, 'situacao', r.situacao, 'tipo', r.tipo, 'avisado_em', r.avisado_em, 'novo_pedido', r.novo_pedido, 'pragas', a.pragas, 'concluido_em', p.concluido_em, 'retorno_dias', a.retorno_dias,
        'intervalo', (select dc.retorno_dias from public.ans_dedet_clientes dc where dc.cliente_id = r.cliente_id),
        'tentativas', (select count(*) from public.ans_dedet_contatos k where k.retorno_id = r.id),
        'contatos', (select coalesce(jsonb_agg(jsonb_build_object('quando', k.quando, 'canal', k.canal, 'resultado', k.resultado, 'obs', k.obs) order by k.quando desc), '[]') from (select * from public.ans_dedet_contatos k0 where k0.retorno_id = r.id order by k0.quando desc limit 5) k)) order by r.data)
      from public.ans_dedet_retornos r join public.ans_pedidos p on p.id = r.pedido_id left join public.ans_aplicacoes a on a.pedido_id = r.pedido_id left join public.ans_clientes c on c.id = r.cliente_id
      where r.espaco = p_espaco and ans_privado.vejo_pedido(r.pedido_id)), '[]'),
    'produtos', coalesce((select jsonb_agg(to_jsonb(d) - 'espaco' order by d.nome) from public.ans_dedet_produtos d where d.espaco = p_espaco), '[]'),
    'lotes', coalesce((select jsonb_agg(to_jsonb(l) - 'espaco' order by l.validade nulls last, l.lote) from public.ans_dedet_lotes l where l.espaco = p_espaco), '[]'),
    -- o último lote usado de cada produto: já vem escolhido na próxima aplicação
    'ultimos', coalesce((select jsonb_object_agg(s.pid, s.lid) from (select distinct on (y ->> 'produto_id') y ->> 'produto_id' pid, y ->> 'lote_id' lid
        from public.ans_aplicacoes a, jsonb_array_elements(a.produtos) y where a.espaco = p_espaco and y ? 'produto_id' and y ? 'lote_id' order by y ->> 'produto_id', a.atualizado desc) s), '{}'),
    'modelos', coalesce((select jsonb_agg(to_jsonb(m) - 'espaco' order by m.pronto, m.nome) from public.ans_dedet_modelos m where m.espaco = p_espaco), '[]'),
    'garantias', coalesce((select jsonb_agg(to_jsonb(g) - 'espaco' order by g.praga) from public.ans_dedet_garantias g where g.espaco = p_espaco), '[]'),
    'clientes', coalesce((select jsonb_agg(to_jsonb(dc) - 'espaco') from public.ans_dedet_clientes dc where dc.espaco = p_espaco), '[]'),
    'alertas', coalesce((select jsonb_agg(s.x order by s.x ->> 'validade') from (
        select jsonb_build_object('tipo', 'licenca', 'nome', 'Licença sanitária' || coalesce(' ' || cf.licenca_sanitaria, ''), 'validade', cf.licenca_validade) x from public.ans_config cf where cf.espaco = p_espaco and cf.licenca_validade <= h + av
        union all select jsonb_build_object('tipo', 'rt', 'nome', 'Documento do responsável técnico' || coalesce(' (' || cf.rt_documento || ')', ''), 'validade', cf.rt_validade) from public.ans_config cf where cf.espaco = p_espaco and cf.rt_validade <= h + av
        union all select jsonb_build_object('tipo', 'produto', 'id', d.id, 'nome', d.nome || coalesce(', lote ' || d.lote, ''), 'validade', d.validade) from public.ans_dedet_produtos d
          where d.espaco = p_espaco and d.ativo and d.validade <= h + av and not exists (select 1 from public.ans_dedet_lotes l where l.produto_id = d.id)
        union all select jsonb_build_object('tipo', 'produto', 'id', d.id, 'lote_id', l.id, 'nome', d.nome || ', lote ' || l.lote, 'validade', l.validade) from public.ans_dedet_lotes l join public.ans_dedet_produtos d on d.id = l.produto_id
          where l.espaco = p_espaco and l.ativo and d.ativo and l.validade <= h + av and (l.saldo is null or l.saldo > 0)) s), '[]'));
end $$;

-- ------------------------------------------------------------ 5. aplicador vê o valor do serviço dele (opção da empresa, padrão desligado)
-- empresas em que quem chama é membro e a empresa ligou a opção. Uma consulta só por leitura (initplan).
create or replace function ans_privado.dd_com_valor() returns setof uuid language sql stable security definer set search_path = '' as $$
  select cf.espaco from public.ans_config cf join public.nexo_membros m on m.espaco = cf.espaco and m.usuario = auth.uid() where cf.dd_aplicador_valor $$;
-- a vista do aplicador (troca a do 27): total e pago só quando a opção está ligada. Subtotal, desconto, preço dos itens e os links continuam fora.
do $$ declare c text; begin
  select string_agg(case when column_name in ('subtotal','desconto') then format('null::numeric as %I', column_name)
    when column_name in ('total','pago') then format('case when p.espaco in (select ans_privado.dd_com_valor()) then p.%1$I end as %1$I', column_name)
    when column_name in ('token','token_acomp') then format('null::uuid as %I', column_name) else format('p.%I', column_name) end, ', ' order by ordinal_position) into c
    from information_schema.columns where table_schema = 'public' and table_name = 'ans_pedidos';
  execute 'drop view if exists public.ans_pedidos_campo';
  execute format('create view public.ans_pedidos_campo with (security_barrier = true) as select %s from public.ans_pedidos p where p.unidade_id in (select ans_privado.minhas_unidades())'
    || ' and (p.espaco in (select ans_privado.meus(''vertudo'')) or p.responsavel = (select auth.uid()) or (p.criado_por = (select auth.uid()) and p.espaco in (select ans_privado.meus(''vender''))))', c);
end $$;
revoke all on public.ans_pedidos_campo from public, anon, authenticated;
grant select on public.ans_pedidos_campo to authenticated;

-- ------------------------------------------------------------ permissões das funções desta parte
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_dedet_salvar','ans_dedet_certs','ans_dedet_painel','ans_dedet_finalizar','ans_dedet_rt','ans_dedet_fotos_cert','ans_dedet_retorno_tipo'))
      or (ns.nspname = 'ans_privado' and p.proname in ('dedet_pendencias','dedet_cert_dados','dd_emite','dd_cert_auto','dd_rt_pode','dd_com_valor','dd_ret_tipo','dd_ordena')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
-- usada dentro da vista do aplicador: quem lê precisa poder chamar
grant execute on function ans_privado.dd_com_valor() to authenticated;
