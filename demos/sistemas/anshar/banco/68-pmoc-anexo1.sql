-- PMOC completo conforme o Anexo I da Portaria 3.523/1998: quem responde pelo imóvel, tipo de atividade, ocupantes flutuantes,
-- CPF ou CNPJ e contato do responsável técnico, e as recomendações para falha e emergência (art. 6º, alínea a).
alter table public.ans_pmoc add column if not exists quem text check (quem in ('Proprietário','Locatário','Preposto')),
  add column if not exists atividade text check (char_length(atividade) <= 60), add column if not exists flutuantes int check (flutuantes between 0 and 999999),
  add column if not exists rt_doc text check (char_length(rt_doc) <= 30), add column if not exists rt_contato text check (char_length(rt_contato) <= 200),
  add column if not exists emergencia text check (char_length(emergencia) <= 1500);
do $m$
declare d text;
  procedure_salvar constant text := 'public.ans_pmoc_salvar(uuid,jsonb)'; a text; b text;
begin
  d := pg_get_functiondef(procedure_salvar::regprocedure);
  if position('emergencia' in d) = 0 then
    a := '''art_tipo'',''art_validade''] then'; b := E'      por = auth.uid(), atualizado = now()\n';
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 or (length(d) - length(replace(d, b, ''))) / length(b) <> 1 then raise exception 'ans_pmoc_salvar mudou: confira'; end if;
    d := replace(d, a, '''art_tipo'',''art_validade'',''quem'',''atividade'',''flutuantes'',''rt_doc'',''rt_contato'',''emergencia''] then
    if nullif(p ->> ''quem'', '''') is not null and (p ->> ''quem'') not in (''Proprietário'',''Locatário'',''Preposto'') then raise exception ''Escolha proprietário, locatário ou preposto.''; end if;');
    d := replace(d, b, $x$      quem = case when p ? 'quem' then nullif(p ->> 'quem', '') else x.quem end,
      atividade = case when p ? 'atividade' then nullif(left(btrim(coalesce(p ->> 'atividade', '')), 60), '') else x.atividade end,
      flutuantes = case when p ? 'flutuantes' then nullif(left(regexp_replace(coalesce(p ->> 'flutuantes', ''), '\D', '', 'g'), 6), '')::int else x.flutuantes end,
      rt_doc = case when p ? 'rt_doc' then nullif(left(btrim(coalesce(p ->> 'rt_doc', '')), 30), '') else x.rt_doc end,
      rt_contato = case when p ? 'rt_contato' then nullif(left(btrim(coalesce(p ->> 'rt_contato', '')), 200), '') else x.rt_contato end,
      emergencia = case when p ? 'emergencia' then nullif(left(btrim(coalesce(p ->> 'emergencia', '')), 1500), '') else x.emergencia end,
$x$ || b);
    execute d;
  end if;
  d := pg_get_functiondef('public.ans_pmoc_plano(uuid)'::regprocedure);
  if position('emergencia' in d) = 0 then
    a := '''ocupantes'', x.ocupantes, ''obs'', x.obs)';
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'ans_pmoc_plano mudou: confira'; end if;
    d := replace(d, a, '''ocupantes'', x.ocupantes, ''obs'', x.obs, ''quem'', x.quem, ''atividade'', x.atividade, ''flutuantes'', x.flutuantes, ''rt_doc'', x.rt_doc, ''rt_contato'', x.rt_contato, ''emergencia'', x.emergencia)');
    execute d;
  end if;
  d := pg_get_functiondef('ans_privado.rf_hist_pmoc()'::regprocedure);
  if position('emergencia' in d) = 0 then
    a := '  if new.obs is distinct from old.obs then';
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'rf_hist_pmoc mudou: confira'; end if;
    d := replace(d, a, $x$  if new.quem is distinct from old.quem then l := l || ('responsável pelo imóvel ' || coalesce(new.quem, 'apagado')); end if;
  if new.atividade is distinct from old.atividade then l := l || ('atividade ' || coalesce(new.atividade, 'apagada')); end if;
  if new.flutuantes is distinct from old.flutuantes then l := l || ('visitantes por dia ' || coalesce(new.flutuantes::text, 'apagado')); end if;
  if new.rt_doc is distinct from old.rt_doc or new.rt_contato is distinct from old.rt_contato then l := l || 'dados do responsável técnico'::text; end if;
  if new.emergencia is distinct from old.emergencia then l := l || 'recomendações de emergência'::text; end if;
$x$ || a);
    execute d;
  end if;
end $m$;
