-- RDC 622/2022, art. 19, XI e art. 20: razão social, licença ambiental e validade no certificado e no cartaz.
-- Os campos entram por jsonb_strip_nulls: quem não preencheu continua com a mesma assinatura de certificado.
alter table public.ans_config add column if not exists razao_social text check (char_length(razao_social) <= 160);
alter table public.ans_config add column if not exists licenca_ambiental text check (char_length(licenca_ambiental) <= 80);
alter table public.ans_config add column if not exists licenca_ambiental_validade date;
do $m$
declare d text; v text;
begin
  d := pg_get_functiondef('ans_privado.dd_cert_base(uuid)'::regprocedure);
  if position('licenca_ambiental' in d) = 0 then
    v := '|| jsonb_strip_nulls(jsonb_build_object(';
    if (length(d) - length(replace(d, v, ''))) / length(v) <> 1 then raise exception 'dd_cert_base mudou: confira'; end if;
    execute replace(d, v, v || '''razao_social'', cf.razao_social, ''licenca_ambiental'', cf.licenca_ambiental, ''licenca_ambiental_validade'', cf.licenca_ambiental_validade,');
  end if;
  d := pg_get_functiondef('public.ans_dedet_painel(uuid)'::regprocedure);
  if position('licenca_ambiental' in d) = 0 then
    v := 'union all select jsonb_build_object(''tipo'', ''rt'',';
    if (length(d) - length(replace(d, v, ''))) / length(v) <> 1 then raise exception 'ans_dedet_painel mudou: confira'; end if;
    execute replace(d, v, 'union all select jsonb_build_object(''tipo'', ''licenca'', ''nome'', ''Licença ambiental'' || coalesce('' '' || cf.licenca_ambiental, ''''), ''validade'', cf.licenca_ambiental_validade) from public.ans_config cf where cf.espaco = p_espaco and cf.licenca_ambiental_validade <= h + av
        ' || v);
  end if;
end $m$;
