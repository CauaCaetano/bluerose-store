-- Anshar · mensagem do WhatsApp vira serviço: o atendimento rápido passa a guardar também o endereço que o cliente mandou.
-- Só troca a função; quem chama sem esse campo continua igual.
create or replace function public.ans_g9_rapido(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.ans_clientes; it public.ans_itens; v public.ans_pedidos; cid uuid := nullif(p ->> 'cliente_id', '')::uuid; r uuid := nullif(p ->> 'ref', '')::uuid; iid uuid := nullif(p ->> 'item_id', '')::uuid; q uuid := nullif(p ->> 'responsavel', '')::uuid;
  n text := btrim(coalesce(p ->> 'nome', '')); tel text := nullif(btrim(coalesce(p ->> 'telefone', '')), ''); dg text; t text := btrim(coalesce(p ->> 'texto', '')); novo boolean := false; dia date; hora text := nullif(btrim(coalesce(p ->> 'hora', '')), ''); g int; pid uuid; ende text := nullif(left(btrim(coalesce(p ->> 'endereco', '')), 240), '');
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if r is not null then select * into v from public.ans_pedidos where espaco = p_espaco and ref = r; -- toque repetido ou internet que caiu: devolve o mesmo
    if found then if not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Pedido não encontrado.'; end if; return jsonb_build_object('id', v.id, 'numero', v.numero, 'cliente_id', v.cliente_id, 'cliente_novo', false); end if; end if;
  if iid is not null then select * into it from public.ans_itens where id = iid and espaco = p_espaco and ativo; if not found then raise exception 'Serviço não encontrado no cadastro.'; end if; end if;
  t := left(coalesce(nullif(t, ''), it.nome, ''), 160);
  if char_length(t) < 2 then raise exception 'Escreva o que o cliente precisa.'; end if;
  begin dia := coalesce(nullif(p ->> 'dia', '')::date, ans_privado.hoje()); exception when others then raise exception 'Confira o dia.'; end;
  if dia < ans_privado.hoje() - 60 or dia > ans_privado.hoje() + 730 then raise exception 'Confira o dia.'; end if;
  if hora is not null and hora !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'Confira a hora.'; end if;
  if q is not null and not coalesce(ans_privado.na_equipe(p_espaco, q), false) then raise exception 'Essa pessoa não está na equipe.'; end if;
  if cid is not null then
    select * into c from public.ans_clientes where id = cid and espaco = p_espaco and ativo; if not found then raise exception 'Cliente não encontrado.'; end if;
  else
    dg := regexp_replace(coalesce(tel, ''), '\D', '', 'g'); if char_length(dg) > 11 and left(dg, 2) = '55' then dg := substr(dg, 3); end if;
    if tel is not null and char_length(dg) not between 8 and 13 then raise exception 'Confira o telefone, com DDD.'; end if;
    if n = '' and dg = '' then raise exception 'Escreva o nome ou o telefone do cliente.'; end if;
    -- só aproveita cadastro que a pessoa já enxerga
    if char_length(dg) >= 10 then
      select * into c from public.ans_clientes x where x.espaco = p_espaco and x.ativo and right(regexp_replace(coalesce(x.telefone, ''), '\D', '', 'g'), char_length(dg)) = dg and (ans_privado.pode(p_espaco, 'vertudo') or x.criado_por = auth.uid()) order by x.criado limit 1;
    elsif dg = '' and (select count(*) from public.ans_clientes x where x.espaco = p_espaco and x.ativo and lower(x.nome) = lower(n) and (ans_privado.pode(p_espaco, 'vertudo') or x.criado_por = auth.uid())) = 1 then
      select * into c from public.ans_clientes x where x.espaco = p_espaco and x.ativo and lower(x.nome) = lower(n) and (ans_privado.pode(p_espaco, 'vertudo') or x.criado_por = auth.uid());
    end if;
    if c.id is null then
      perform ans_privado.exige(p_espaco, 'cadastra');
      insert into public.ans_clientes (espaco, nome, telefone, endereco, criado_por) values (p_espaco, left(coalesce(nullif(n, ''), 'Cliente ' || tel), 120), left(tel, 30), ende, auth.uid()) returning * into c; novo := true;
    end if;
  end if;
  select nullif(garantia_padrao, 0) into g from public.ans_config where espaco = p_espaco;
  pid := public.ans_salvar_pedido(p_espaco, jsonb_build_object('ref', r, 'titulo', t, 'tipo', 'servico', 'etapa', 'fila', 'cliente_id', c.id, 'endereco', coalesce(ende, c.endereco), 'responsavel', q, 'unidade_id', nullif(p ->> 'unidade_id', ''), 'garantia_dias', g,
    'agendado', case when hora is not null then ((dia::text || ' ' || hora)::timestamp at time zone 'America/Sao_Paulo')::text end, 'prazo', case when hora is null then dia end,
    'itens', case when it.id is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('item_id', it.id, 'descricao', left(it.nome, 200), 'qtd', 1, 'preco', it.preco)) end));
  -- dedetização: já nasce como aplicação. Produto, dose, lote e EPI continuam sendo pedidos na ficha
  if exists (select 1 from public.ans_perfil f where f.espaco = p_espaco and f.ramo = 'dedetizacao') and coalesce(ans_privado.pode(p_espaco, 'mover') and ans_privado.vejo_pedido(pid), false) then perform public.ans_dedet_salvar(pid, '{}'::jsonb); end if;
  select * into v from public.ans_pedidos where id = pid;
  return jsonb_build_object('id', v.id, 'numero', v.numero, 'cliente_id', c.id, 'cliente', c.nome, 'cliente_novo', novo);
end $$;
