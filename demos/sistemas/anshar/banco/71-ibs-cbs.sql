-- 71 · IBS e CBS na nota de venda do Simples Nacional (NT 2026.005): código da atividade e as duas alíquotas efetivas, que o contador informa.
-- O Anshar não calcula a alíquota. O núcleo da nota (nucleo.js) só manda os campos a partir de 01/03/2027, ou antes no ambiente de teste.
alter table public.ans_fiscal add column if not exists sn_atividade text not null default '01' check (sn_atividade in ('01','02','03','04','90')),
  add column if not exists sn_ibs numeric(7,4) check (sn_ibs between 0 and 100), add column if not exists sn_cbs numeric(7,4) check (sn_cbs between 0 and 100), add column if not exists sn_em date;
create or replace function public.ans_fiscal_simples_salvar(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i numeric; c numeric; a text := coalesce(nullif(p ->> 'atividade', ''), '01');
begin
  perform ans_privado.exige(p_espaco, 'admin');
  begin i := nullif(replace(btrim(coalesce(p ->> 'ibs', '')), ',', '.'), '')::numeric; c := nullif(replace(btrim(coalesce(p ->> 'cbs', '')), ',', '.'), '')::numeric;
  exception when others then raise exception 'Escreva a alíquota só com números, por exemplo 0,08.'; end;
  if (i is null) <> (c is null) then raise exception 'Preencha as duas alíquotas, IBS e CBS. Se uma for zero, escreva 0.'; end if;
  if i not between 0 and 30 or c not between 0 and 30 then raise exception 'Confira as alíquotas: elas são em porcentagem, por exemplo 0,08.'; end if;
  if a not in ('01','02','03','04','90') then raise exception 'Escolha a atividade da lista.'; end if;
  update public.ans_fiscal set sn_atividade = a, sn_ibs = i, sn_cbs = c, sn_em = (now() at time zone 'America/Sao_Paulo')::date, por = auth.uid(), atualizado = now() where espaco = p_espaco;
  if not found then raise exception 'Salve antes os dados fiscais da empresa.'; end if;
  return public.ans_fiscal_estado(p_espaco);
end $$;
do $m$
declare d text; a text; o oid; n int;
begin
  d := pg_get_functiondef('public.ans_fiscal_estado(uuid)'::regprocedure); a := '''csc_id'', f.csc_id,';
  if position('sn_ibs' in d) = 0 then
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'ans_fiscal_estado mudou: confira'; end if;
    execute replace(d, a, a || ' ''sn_atividade'', coalesce(f.sn_atividade, ''01''), ''sn_ibs'', f.sn_ibs, ''sn_cbs'', f.sn_cbs, ''sn_em'', f.sn_em,');
  end if;
  -- quem monta o emitente é a ans_nota_preparar de verdade; o arquivo 16 pôs outra por cima e guardou esta em ans_privado
  a := '''st_exigir'', f.st_exigir'; n := 0;
  for o in select p.oid from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public', 'ans_privado') and p.proname like 'ans\_nota\_preparar%' and p.prokind = 'f' loop
    d := pg_get_functiondef(o);
    if position('''sn_ibs''' in d) > 0 then n := n + 1;
    elsif (length(d) - length(replace(d, a, ''))) / length(a) = 1 then execute replace(d, a, a || ', ''sn_atividade'', f.sn_atividade, ''sn_ibs'', f.sn_ibs, ''sn_cbs'', f.sn_cbs'); n := n + 1; end if;
  end loop;
  if n <> 1 then raise exception 'ans_nota_preparar mudou: confira (%)', n; end if;
end $m$;
revoke all on function public.ans_fiscal_simples_salvar(uuid, jsonb) from public, anon;
grant execute on function public.ans_fiscal_simples_salvar(uuid, jsonb) to authenticated;
