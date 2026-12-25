-- 69 · nota de serviço só pelo Emissor Nacional (Resolução CGSN 191/2026, art. 59, § 1º da Resolução CGSN 140/2018): empresa do Simples desde 01/11/2026; MEI já era assim.
-- O Anshar atende só empresa do Simples, então o caminho da prefeitura deixa de ser aceito.
update public.ans_fiscal set nfse_padrao = 'nacional' where nfse_padrao = 'municipal';
do $m$
declare d text := pg_get_functiondef('public.ans_fiscal_salvar(uuid,jsonb)'::regprocedure); a text := '  if sim not in (''2'',''3'') then';
begin
  if position('Emissor Nacional' in d) = 0 then
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'ans_fiscal_salvar mudou: confira'; end if;
    execute replace(d, a, $x$  if pad = 'municipal' then raise exception 'Desde 01/11/2026, empresa do Simples emite a nota de serviço só pelo Emissor Nacional. Deixe no padrão nacional.'; end if;
$x$ || a);
  end if;
end $m$;
