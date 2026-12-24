-- Anshar · parte 58: plano Início (R$ 59, até 2 pessoas) e agenda, estoque, contas e resultado em todos os planos (pedido do dono, 24/12/2026).
-- Só no Equipe e no Operação: comissão, pedido de compra, extrato do banco e conta que vê só o que é dela. Pode rodar de novo sem estragar nada.
create or replace function ans_privado.plano(e uuid) returns text language sql stable security definer set search_path to '' as $f$
  select coalesce((select case when a.produto like 'a-sis-anshar-operacao%' then 'operacao' when a.produto like 'a-sis-anshar-equipe%' then 'equipe' when a.produto like 'a-sis-anshar-inicio%' then 'inicio' else 'essencial' end
    from public.nexo_espacos s join public.nexo_assinaturas a on a.usuario = s.dono and a.app = 'anshar'
    where s.id = e and a.status in ('ativa','paga','teste','cancelada') order by (a.status in ('ativa','paga','teste')) desc, a.criado desc limit 1), 'essencial') $f$;
create or replace function ans_privado.limite(e uuid) returns integer language sql stable security definer set search_path to '' as $f$
  select case ans_privado.plano(e) when 'operacao' then 1000000 when 'equipe' then 50 when 'inicio' then 2 else 10 end $f$;
create or replace function ans_privado.tem(e uuid, rec text) returns boolean language sql stable security definer set search_path to '' as $f$
  select case when rec in ('estoque','financeiro','fixos','resultado','agenda') then true
              when rec in ('comissao','compras','extrato','so_meus') then ans_privado.plano(e) in ('equipe','operacao')
              when rec in ('unidades','liberacao','cargos','historico','meta') then ans_privado.plano(e) = 'operacao' else false end $f$;
-- troca só o nome da função do plano dentro de cada rotina; se o trecho não estiver lá, para tudo
do $$ declare r record; d text; v text; n text; begin
  for r in select * from (values ('public','ans_salvar_regra_comissao','p_espaco','financeiro','comissao'), ('public','ans_dividir_comissao','v.espaco','financeiro','comissao'), ('public','ans_pagar_comissao','p_espaco','financeiro','comissao'),
      ('public','ans_comissoes_mes','p_espaco','financeiro','comissao'), ('public','ans_salvar_compra','p_espaco','estoque','compras'), ('public','ans_extrato_conferir','p_espaco','financeiro','extrato'),
      ('ans_privado','extrato_exige','e','financeiro','extrato'), ('ans_privado','acesso','e','agenda','so_meus')) x(esq, f, alvo, de, para) loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = r.esq and p.proname = r.f;
    v := format('exige_plano(%s, %L)', r.alvo, r.de); n := format('exige_plano(%s, %L)', r.alvo, r.para);
    if position(n in d) = 0 then if position(v in d) = 0 then raise exception 'Trecho não encontrado em %', r.f; end if; execute replace(d, v, n); end if;
  end loop; end $$;
