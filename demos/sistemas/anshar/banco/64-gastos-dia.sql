-- Gastos que já foram pagos, cada um no dia em que saiu (caderno e extrato do banco). O id vem do aparelho: repetir não lança em dobro.
create or replace function public.ans_gastos_dias(p_espaco uuid, p jsonb) returns integer language plpgsql security definer set search_path = '' as $$
declare x jsonb; v_dia date; val numeric; r uuid; q timestamptz; n int := 0; k int; u uuid := nullif(p ->> 'unidade_id', '')::uuid; g jsonb := p -> 'gastos';
begin
  perform ans_privado.exige(p_espaco, 'financeiro'); perform ans_privado.exige_plano(p_espaco, 'financeiro');
  u := coalesce(u, (select id from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1)); perform ans_privado.exige_unidade(p_espaco, u);
  if jsonb_typeof(g) is distinct from 'array' or jsonb_array_length(g) not between 1 and 50 then raise exception 'Traga de 1 a 50 gastos por vez.'; end if;
  for x in select * from jsonb_array_elements(g) loop
    begin v_dia := (x ->> 'dia')::date; val := round((x ->> 'valor')::numeric, 2); r := (x ->> 'ref')::uuid; exception when others then raise exception 'Confira os dias e os valores.'; end;
    if r is null or v_dia is null or val is null or val <= 0 or val > 9999999 then raise exception 'Confira os dias e os valores.'; end if;
    if v_dia > ans_privado.hoje() or v_dia < ans_privado.hoje() - 31 then raise exception 'Só dá para trazer gastos de até um mês atrás.'; end if;
    if exists (select 1 from public.ans_fechamentos f where f.unidade_id = u and f.dia = v_dia) then raise exception 'O caixa de % já foi fechado. Reabra o fechamento antes de lançar.', to_char(v_dia, 'DD/MM'); end if;
    q := case when v_dia = ans_privado.hoje() then now() else (v_dia + time '18:00') at time zone 'America/Sao_Paulo' end;
    insert into public.ans_lancamentos (id, espaco, unidade_id, tipo, descricao, categoria, valor, vencimento, pago_em, forma, criado_por)
      values (r, p_espaco, u, 'saida', left(coalesce(nullif(btrim(x ->> 'descricao'), ''), 'Gasto'), 160), left(coalesce(nullif(btrim(x ->> 'categoria'), ''), 'Outros'), 60), val, v_dia, q, 'pix', auth.uid()) on conflict (id) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
revoke all on function public.ans_gastos_dias(uuid, jsonb) from public, anon;
grant execute on function public.ans_gastos_dias(uuid, jsonb) to authenticated;
