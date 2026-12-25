-- Anshar · parte 63: vendas pelas notas que a empresa já emitiu em outro sistema (25/12/2026). Pode rodar de novo sem estragar nada.
-- Cada nota vira uma venda do dia dela. A mesma nota (chave) nunca entra duas vezes. Uma nota com problema fica de fora com o motivo; as outras entram.
create table if not exists public.ans_notas_lidas (espaco uuid not null references public.nexo_espacos(id) on delete cascade, chave text not null check (chave ~ '^[0-9]{44,60}$'),
  pedido_id uuid references public.ans_pedidos(id) on delete cascade, lida timestamptz not null default now(), primary key (espaco, chave));
create index if not exists ans_notas_lidas_p on public.ans_notas_lidas (pedido_id);
alter table public.ans_notas_lidas enable row level security;
revoke all on public.ans_notas_lidas from public, anon, authenticated;

create or replace function ans_privado.vn_uma(p_espaco uuid, u uuid, n jsonb, p_baixa boolean) returns void language plpgsql security definer set search_path = '' as $$
declare k text := n ->> 'chave'; d date; q timestamptz; v uuid; c uuid; dc text; fo text; tot numeric; it jsonb; g jsonb; l uuid; x int := 0; so numeric := 0; itens jsonb := '[]'; ii uuid;
begin
  if k is null or k !~ '^[0-9]{44,60}$' then raise exception 'nota sem chave'; end if;
  if exists (select 1 from public.ans_notas_lidas where espaco = p_espaco and chave = k) or exists (select 1 from public.ans_fiscal_notas where espaco = p_espaco and chave = k) then raise exception 'já lançada'; end if;
  begin d := (n ->> 'dia')::date; tot := round((n ->> 'total')::numeric, 2); q := (d + coalesce(nullif(n ->> 'hora', ''), '12:00')::time) at time zone 'America/Sao_Paulo'; exception when others then raise exception 'data ou valor que não entendi'; end;
  if d is null or d > ans_privado.hoje() or d < ans_privado.hoje() - 400 then raise exception 'data fora do último ano'; end if;
  if tot is null or tot <= 0 or tot > 9999999 then raise exception 'valor que não entendi'; end if;
  if exists (select 1 from public.ans_fechamentos f where f.unidade_id = u and f.dia = d) then raise exception 'o caixa desse dia já foi fechado'; end if;
  if exists (select 1 from public.ans_pedidos where espaco = p_espaco and unidade_id = u and etapa = 'concluido' and titulo = 'Total do dia' and (concluido_em at time zone 'America/Sao_Paulo')::date = d) then raise exception 'o total desse dia já foi lançado'; end if;
  if not coalesce((n ->> 'repete')::boolean, false) and exists (select 1 from public.ans_pedidos o where o.espaco = p_espaco and o.unidade_id = u and o.etapa <> 'cancelado' and o.total = tot
      and (coalesce(o.concluido_em, o.criado) at time zone 'America/Sao_Paulo')::date = d and not exists (select 1 from public.ans_notas_lidas z where z.pedido_id = o.id)) then raise exception 'parece uma venda que já está aqui'; end if;
  -- cliente: só junta com quem tem o mesmo CPF ou CNPJ, ou o mesmo telefone inteiro; senão entra como novo
  dc := nullif(regexp_replace(coalesce(n ->> 'doc', ''), '\D', '', 'g'), ''); fo := nullif(regexp_replace(coalesce(n ->> 'fone', ''), '\D', '', 'g'), '');
  if dc is not null then select id into c from public.ans_clientes where espaco = p_espaco and regexp_replace(coalesce(documento, ''), '\D', '', 'g') = dc order by criado limit 1; end if;
  if c is null and char_length(fo) >= 10 then select id into c from public.ans_clientes where espaco = p_espaco and right(regexp_replace(coalesce(telefone, ''), '\D', '', 'g'), 11) = right(fo, 11) and (dc is null or nullif(btrim(coalesce(documento, '')), '') is null) order by criado limit 1; end if;
  if c is null and nullif(btrim(coalesce(n ->> 'nome', '')), '') is not null then insert into public.ans_clientes (espaco, nome, documento, telefone) values (p_espaco, left(btrim(n ->> 'nome'), 120), left(dc, 24), left(fo, 30)) returning id into c; end if;
  if jsonb_typeof(n -> 'itens') is distinct from 'array' or jsonb_array_length(n -> 'itens') not between 1 and 199 then raise exception 'itens que não entendi'; end if;
  if jsonb_typeof(n -> 'pg') is distinct from 'array' or jsonb_array_length(n -> 'pg') > 60 then raise exception 'pagamento que não entendi'; end if;
  for it in select * from jsonb_array_elements(n -> 'itens') loop
    itens := itens || jsonb_build_object('item_id', case when p_baixa then it ->> 'item_id' end, 'descricao', left(coalesce(nullif(btrim(it ->> 'nome'), ''), 'Item'), 160), 'qtd', it ->> 'qtd', 'preco', it ->> 'preco');
  end loop;
  v := public.ans_salvar_pedido(p_espaco, jsonb_build_object('titulo', left('Nota ' || coalesce(nullif(n ->> 'numero', ''), right(k, 9)), 160), 'unidade_id', u, 'cliente_id', c, 'desconto', coalesce(n ->> 'desconto', '0'), 'responsavel', auth.uid(), 'etapa', 'fila', 'tipo', 'balcao', 'itens', itens));
  if (select total from public.ans_pedidos where id = v) is distinct from tot then raise exception 'a soma dos itens não bate com o total'; end if;
  -- sem mexer no estoque, o custo do produto continua contando no lucro
  if not p_baixa then for it in select * from jsonb_array_elements(n -> 'itens') loop x := x + 1; ii := nullif(it ->> 'item_id', '')::uuid;
    if ii is not null then update public.ans_pedido_itens set custo = coalesce((select i.custo from public.ans_itens i where i.id = ii and i.espaco = p_espaco), 0) where pedido_id = v and ordem = x; end if; end loop; end if;
  for g in select * from jsonb_array_elements(n -> 'pg') loop
    if nullif(g ->> 'venc', '') is not null then
      if c is null then raise exception 'vendida a prazo sem o nome do cliente'; end if;
      perform public.ans_receber(v, (g ->> 'valor')::numeric, null, (g ->> 'venc')::date);
    else
      l := public.ans_receber(v, (g ->> 'valor')::numeric, 'outro', null); -- "outro" não entra na gaveta do caixa aberto
      update public.ans_lancamentos set pago_em = least(q, now()), vencimento = d, forma = case when g ->> 'forma' in ('dinheiro','pix','debito','credito','boleto','transferencia') then g ->> 'forma' else 'outro' end where id = l;
    end if;
  end loop;
  perform public.ans_mover_pedido(v, 'concluido');
  update public.ans_pedidos set concluido_em = least(q, now()) where id = v;
  insert into public.ans_notas_lidas (espaco, chave, pedido_id) values (p_espaco, k, v);
end $$;

create or replace function public.ans_vendas_notas(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n jsonb; u uuid := nullif(p ->> 'unidade_id', '')::uuid; ok int := 0; fora jsonb := '[]';
begin
  perform ans_privado.exige(p_espaco, 'gestao'); perform ans_privado.exige(p_espaco, 'vender'); perform ans_privado.exige(p_espaco, 'receber'); perform ans_privado.exige(p_espaco, 'financeiro'); perform ans_privado.exige(p_espaco, 'cadastra');
  u := coalesce(u, (select id from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1)); perform ans_privado.exige_unidade(p_espaco, u);
  if jsonb_typeof(p -> 'notas') is distinct from 'array' or jsonb_array_length(p -> 'notas') not between 1 and 25 then raise exception 'Escolha as notas.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ans_dias:' || u::text, 0));
  for n in select * from jsonb_array_elements(p -> 'notas') loop
    begin perform ans_privado.vn_uma(p_espaco, u, n, coalesce((p ->> 'baixa')::boolean, false)); ok := ok + 1;
    exception when others then fora := fora || jsonb_build_object('chave', n ->> 'chave', 'motivo', case when sqlstate = 'P0001' then sqlerrm else 'dados que não entendi' end); end;
  end loop;
  return jsonb_build_object('ok', ok, 'fora', fora);
end $$;
-- quais destas notas já entraram, para a tela avisar antes
create or replace function public.ans_notas_ja(p_espaco uuid, p_chaves jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if jsonb_typeof(p_chaves) is distinct from 'array' or jsonb_array_length(p_chaves) > 3000 then raise exception 'Notas demais de uma vez.'; end if;
  return coalesce((select jsonb_agg(distinct k) from jsonb_array_elements_text(p_chaves) k where exists (select 1 from public.ans_notas_lidas z where z.espaco = p_espaco and z.chave = k) or exists (select 1 from public.ans_fiscal_notas f where f.espaco = p_espaco and f.chave = k)), '[]');
end $$;
revoke all on function ans_privado.vn_uma(uuid, uuid, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.ans_vendas_notas(uuid, jsonb), public.ans_notas_ja(uuid, jsonb) from public, anon;
grant execute on function public.ans_vendas_notas(uuid, jsonb), public.ans_notas_ja(uuid, jsonb) to authenticated;
