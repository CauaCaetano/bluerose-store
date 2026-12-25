-- Anshar · parte 60: plano Individual (R$ 29, 1 pessoa). Tem o mesmo que o Início; só muda o limite de contas. Pode rodar de novo.
create or replace function ans_privado.plano(e uuid) returns text language sql stable security definer set search_path to '' as $f$
  select coalesce((select case when a.produto like 'a-sis-anshar-operacao%' then 'operacao' when a.produto like 'a-sis-anshar-equipe%' then 'equipe' when a.produto like 'a-sis-anshar-inicio%' then 'inicio' when a.produto like 'a-sis-anshar-individual%' then 'individual' else 'essencial' end
    from public.nexo_espacos s join public.nexo_assinaturas a on a.usuario = s.dono and a.app = 'anshar'
    where s.id = e and a.status in ('ativa','paga','teste','cancelada') order by (a.status in ('ativa','paga','teste')) desc, a.criado desc limit 1), 'essencial') $f$;
create or replace function ans_privado.limite(e uuid) returns integer language sql stable security definer set search_path to '' as $f$
  select case ans_privado.plano(e) when 'operacao' then 1000000 when 'equipe' then 50 when 'inicio' then 10 when 'individual' then 1 else 30 end $f$;
do $$ declare d text; v text := $a$raise exception 'O seu plano vai até % contas.', ans_privado.limite(p_espaco);$a$;
  n text := $a$raise exception '%', case when ans_privado.limite(p_espaco) = 1 then 'O plano Individual é para uma pessoa só. Para dar acesso a mais gente, mude para o Início, que vai até 10.' else format('O seu plano vai até %s contas.', ans_privado.limite(p_espaco)) end;$a$;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = 'ans_criar_conta';
  if position('O plano Individual é' in d) = 0 then if position(v in d) = 0 then raise exception 'Trecho não encontrado'; end if; execute replace(d, v, n); end if;
end $$;
