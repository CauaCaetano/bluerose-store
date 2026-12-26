-- 72 · CNPJ com letra (IN RFB 2.229/2024): a Receita emite desde 31/07/2026. 12 posições com número ou letra e 2 dígitos no fim; a conta usa o código ASCII menos 48.
-- doc_fiscal (nota e boleto): o CNPJ com letra quando a conta fecha, senão só os números, para a conferência dizer o que está errado.
-- so_doc (importar planilha, de 18-importar.sql) continua devolvendo só documento completo, para não juntar dois clientes por um pedaço de RG; agora aceita o com letra.
create or replace function ans_privado.cnpj_ok(c text) returns boolean language plpgsql immutable set search_path = '' as $$
declare d int[]; s int; r int; p1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2]; p2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
begin
  if c is null or c !~ '^[0-9A-Z]{12}[0-9]{2}$' or c ~ '^(.)\1{13}$' then return false; end if;
  select array_agg(ascii(substr(c, n, 1)) - 48 order by n) into d from generate_series(1, 14) n;
  s := 0; for i in 1..12 loop s := s + d[i] * p1[i]; end loop; r := s % 11; if (case when r < 2 then 0 else 11 - r end) <> d[13] then return false; end if;
  s := 0; for i in 1..13 loop s := s + d[i] * p2[i]; end loop; r := s % 11; return (case when r < 2 then 0 else 11 - r end) = d[14];
end $$;
create or replace function ans_privado.doc_fiscal(t text) returns text language sql immutable set search_path = '' as $$
  select case when l ~ '[A-Z]' and ans_privado.cnpj_ok(l) then l else ans_privado.so_numeros(t) end from (select upper(regexp_replace(coalesce(t, ''), '[^0-9A-Za-z]', '', 'g')) l) x $$;
create or replace function ans_privado.so_doc(t text) returns text language sql immutable set search_path = '' as $$
  select case when d ~ '[A-Z]' or length(d) in (11, 14) then d end from (select ans_privado.doc_fiscal(t) d) x $$;
revoke all on function ans_privado.doc_fiscal(text) from public, anon; revoke all on function ans_privado.so_doc(text) from public, anon;
alter table public.ans_fiscal drop constraint if exists ans_fiscal_cnpj_check;
alter table public.ans_fiscal add constraint ans_fiscal_cnpj_check check (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$');
-- a chave da nota leva o CNPJ dentro: 44 posições na nota de produto, 50 na de serviço
alter table public.ans_fiscal_notas drop constraint if exists ans_fiscal_notas_chave_check;
alter table public.ans_fiscal_notas add constraint ans_fiscal_notas_chave_check check (chave ~ '^([0-9]{6}[0-9A-Z]{12}[0-9]{26}|[0-9]{9}[0-9A-Z]{12}[0-9]{29})$');
do $m$
declare f record; a text; d text; n int := 0;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname in ('public', 'ans_privado') and p.prokind = 'f' and p.proname like 'ans\_%' and (p.prosrc ~ 'so_numeros\([a-z]+ ->> ''(documento|cnpj)''\)|so_numeros\(c\.documento\)' or p.proname = 'ans_orcamento') loop
    a := pg_get_functiondef(f.oid);
    d := regexp_replace(a, 'so_numeros\(([a-z]+ ->> ''(documento|cnpj)''|c\.documento)\)', 'doc_fiscal(\1)', 'g');
    d := replace(d, $x$length(regexp_replace(coalesce(c.documento, ''), '\D', '', 'g')) = 14$x$, 'length(ans_privado.doc_fiscal(c.documento)) = 14');
    if d <> a then execute d; n := n + 1; end if;
  end loop;
  if n < 4 and not exists (select 1 from pg_proc where prosrc like '%doc_fiscal(c.documento)%') then raise exception 'cnpj com letra: só % funções mudaram', n; end if;
end $m$;
