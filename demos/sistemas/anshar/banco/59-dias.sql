-- Anshar · parte 59: lançar o total vendido em dias que passaram em branco (24/12/2026). Pode rodar de novo sem estragar nada.
-- Cada dia vira uma venda entregue e recebida naquele dia. A mesma referência não lança duas vezes.
create or replace function public.ans_lancar_dias(p_espaco uuid, p jsonb) returns integer language plpgsql security definer set search_path = '' as $$
declare x jsonb; dia date; x_dia date; val numeric; r uuid; v uuid; q timestamptz; n int := 0; u uuid := nullif(p ->> 'unidade_id', '')::uuid; dias jsonb := p -> 'dias';
begin
  perform ans_privado.exige(p_espaco, 'vender'); perform ans_privado.exige(p_espaco, 'receber'); perform ans_privado.exige(p_espaco, 'financeiro'); -- mexe no resultado de dias passados
  u := coalesce(u, (select id from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1)); perform ans_privado.exige_unidade(p_espaco, u);
  perform pg_advisory_xact_lock(hashtextextended('ans_dias:' || u::text, 0)); -- dois aparelhos ao mesmo tempo não lançam o mesmo dia
  if jsonb_typeof(dias) is distinct from 'array' or jsonb_array_length(dias) not between 1 and 14 then raise exception 'Escreva o total de pelo menos um dia.'; end if;
  for x in select * from jsonb_array_elements(dias) loop
    begin dia := (x ->> 'dia')::date; val := round((x ->> 'valor')::numeric, 2); r := (x ->> 'ref')::uuid; exception when others then raise exception 'Confira os dias e os valores.'; end;
    if dia is null or dia >= ans_privado.hoje() or dia < ans_privado.hoje() - 31 then raise exception 'Só dá para lançar aqui dias que já passaram, até um mês atrás.'; end if;
    if val is null or val <= 0 or val > 9999999 then raise exception 'Confira o valor de cada dia.'; end if;
    if r is null then raise exception 'Confira os dias e os valores.'; end if;
    if exists (select 1 from public.ans_pedidos where espaco = p_espaco and ref = r) then continue; end if;
    x_dia := dia;
    if exists (select 1 from public.ans_fechamentos where unidade_id = u and ans_fechamentos.dia = x_dia) then raise exception 'O caixa de % já foi fechado. Reabra o fechamento antes de lançar.', to_char(dia, 'DD/MM'); end if;
    q := dia::timestamp at time zone 'America/Sao_Paulo';
    if exists (select 1 from public.ans_pedidos where espaco = p_espaco and unidade_id = u and etapa = 'concluido' and titulo is distinct from 'Fiado do caderno' and concluido_em >= q and concluido_em < q + interval '1 day') then raise exception 'O dia % já tem venda lançada.', to_char(dia, 'DD/MM'); end if;
    v := public.ans_vender(p_espaco, jsonb_build_object('ref', r, 'titulo', 'Total do dia', 'unidade_id', u, 'desconto', 0, 'responsavel', auth.uid(), 'itens', jsonb_build_array(jsonb_build_object('item_id', null, 'descricao', 'Total do dia', 'qtd', 1, 'preco', val))),
      jsonb_build_array(jsonb_build_object('valor', val, 'forma', 'outro')));
    q := (dia + time '18:00') at time zone 'America/Sao_Paulo';
    update public.ans_pedidos set concluido_em = q where id = v and espaco = p_espaco and etapa = 'concluido';
    update public.ans_lancamentos set pago_em = q, vencimento = dia where pedido_id = v and espaco = p_espaco and pago_em is not null;
    perform ans_privado.g7_anota(p_espaco, u, v, v, 'pedido', 'dia', 'Total do dia lançado depois', null, dia::text || ' ' || val::text);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.ans_lancar_dias(uuid, jsonb) from public, anon;
grant execute on function public.ans_lancar_dias(uuid, jsonb) to authenticated;
