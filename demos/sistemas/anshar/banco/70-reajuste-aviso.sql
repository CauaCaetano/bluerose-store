-- 70 · telefone do cliente na lista de reajustes, para o botão "Avisar o cliente"
do $m$
declare d text; o oid; a text := '''novo'', round(cs.valor * (1 + cs.reajuste_pct / 100), 2)';
begin
  select p.oid into strict o from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosrc like '%proximos_reajustes%' and p.proname like 'ans%';
  d := pg_get_functiondef(o);
  if position('''novo'', round(cs.valor * (1 + cs.reajuste_pct / 100), 2), ''telefone''' in d) = 0 then
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'lista de reajustes mudou: confira'; end if;
    execute replace(d, a, a || ', ''telefone'', cs.telefone');
  end if;
end $m$;
