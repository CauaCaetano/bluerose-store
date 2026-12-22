-- Anshar 48: cópia completa em Excel. A empresa baixa tudo o que é dela, tabela por tabela, também com a mensalidade vencida.
-- Só leitura. Quem administra e enxerga todas as unidades. Senha de aparelho, chave de link e coisa interna nunca saem.
-- Foto e PDF não cabem em planilha: no lugar sai um aviso, e o arquivo continua abrindo no sistema.
create or replace function ans_privado.copia_tabelas(e uuid) returns setof text language sql stable security definer set search_path = '' as $$
  select k.relname::text from pg_catalog.pg_class k join pg_catalog.pg_namespace n on n.oid = k.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid = k.oid and a.attname = 'espaco' and not a.attisdropped
   where n.nspname = 'public' and k.relkind = 'r' and k.relname like 'ans\_%'
     and k.relname not in ('ans_os_senhas','ans_filtros_salvos','ans_favoritos','ans_apagados','ans_hist_rascunho','ans_zona','ans_campo_feitos','ans_lixeira','ans_perfil')
     and (ans_privado.pode(e, 'financeiro') or k.relname not in ('ans_lancamentos','ans_lancamentos_cancelados','ans_fixos','ans_banco','ans_extrato_contas','ans_extrato_importacoes','ans_extrato_linhas','ans_boletos','ans_boleto_conf','ans_cobrancas','ans_caixas','ans_fechamentos','ans_metas_gasto','ans_hist_dinheiro','ans_comissao_pagas','ans_comissao_partes','ans_comissao_regras','ans_credito_mov'))
     and (coalesce(ans_privado.acao(e, 'custo'), false) or k.relname not in ('ans_custo_hist','ans_os_custos','ans_pedido_custos')) $$;

create or replace function public.ans_copia(p_espaco uuid, p_tabela text default null, p_pular int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t text; n bigint; r jsonb := '[]'; cols text; ve boolean; tira text;
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'admin'), false) then raise exception 'A cópia completa é para quem administra.'; end if;
  if exists (select 1 from public.ans_unidades u where u.espaco = p_espaco and not coalesce(ans_privado.na_unidade(p_espaco, u.id), false)) then raise exception 'A cópia completa é para quem administra todas as unidades.'; end if;
  if p_tabela is null then
    for t in select x from ans_privado.copia_tabelas(p_espaco) x order by 1 loop
      execute format('select count(*) from public.%I where espaco = $1', t) into n using p_espaco;
      if n > 0 then r := r || jsonb_build_object('t', substr(t, 5), 'n', n); end if;
    end loop;
    return r;
  end if;
  t := 'ans_' || p_tabela;
  if not exists (select 1 from ans_privado.copia_tabelas(p_espaco) x where x = t) then raise exception 'Essa parte não entra na cópia.'; end if;
  ve := coalesce(ans_privado.acao(p_espaco, 'custo'), false);
  tira := case when ve then '^$' when t like 'ans\_os%' then '(custo|valor|preco)' else '(custo|margem|lucro)' end;
  select string_agg(case when a.atttypid in ('text'::regtype, 'jsonb'::regtype)
      then format('case when pg_catalog.pg_column_size(x.%1$I) > 8000 then to_jsonb(''(arquivo guardado no sistema)''::text) else to_jsonb(x.%1$I) end as %1$I', a.attname)
      else format('x.%I', a.attname) end, ', ' order by a.attnum) into cols
    from pg_catalog.pg_attribute a where a.attrelid = ('public.' || quote_ident(t))::regclass and a.attnum > 0 and not a.attisdropped
     and a.atttypid <> 'bytea'::regtype and a.attname <> 'espaco' and a.attname !~ '^(token.*|senha|cifra|.*_hash)$' and a.attname !~ tira;
  execute format('select coalesce(jsonb_agg(to_jsonb(y)), ''[]'') from (select %s from public.%I x where x.espaco = $1 order by x.ctid offset $2 limit 500) y', cols, t) into r using p_espaco, greatest(0, coalesce(p_pular, 0));
  return r;
end $$;

revoke all on function ans_privado.copia_tabelas(uuid) from public, anon, authenticated;
revoke all on function public.ans_copia(uuid, text, int) from public, anon, authenticated;
grant execute on function public.ans_copia(uuid, text, int) to authenticated;
