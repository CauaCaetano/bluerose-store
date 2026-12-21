-- Anshar · 16: conversão de unidade (compra numa unidade, vende em outra) e grade (tamanho × cor). Roda depois do 00 a 14 (no PGlite e no Supabase).
-- Ideia: o estoque e o custo ficam SEMPRE na unidade base do produto (un, kg, m). Caixa, saco, fardo e rolo são "unidades a mais" com quantos da base cada uma tem.
-- A variação da grade (Camiseta P Azul) é um produto normal (ans_itens) ligado ao pai: estoque, lote, tabela de preço, troca e nota funcionam sem mudar nada.
-- Funções antigas trocadas aqui (mesma assinatura, fazem o mesmo de antes e mais): ans_salvar_pedido (03), ans_entrada (09), ans_privado.registra_custo (09),
-- ans_privado.regra_pedido (11) e ans_nota_preparar (12, vira um invólucro da original, que passa para ans_privado.ans_nota_preparar_16).

-- ============================================================ 1. unidades de compra e venda de cada produto
create table public.ans_item_unidades (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  item_id uuid not null references public.ans_itens(id) on delete cascade, sigla text not null check (sigla ~ '^[A-Z0-9]{1,6}$'), nome text check (char_length(nome) <= 40),
  fator numeric(14,6) not null check (fator > 0 and fator <= 1000000),          -- quantos da unidade base cabem em 1 desta (caixa com 12 = 12; saco de 50 kg = 50; centímetro de um produto em metro = 0,01)
  preco numeric(12,2) check (preco >= 0),                                      -- preço desta unidade; vazio = preço da base × fator
  codigo text check (char_length(codigo) <= 60),                               -- código de barras da caixa (DUN-14) ou do saco
  compra boolean not null default false, venda boolean not null default true, criado timestamptz not null default now(), unique (item_id, sigla));
create index ans_item_unidades_e on public.ans_item_unidades (espaco);
create index ans_item_unidades_cod on public.ans_item_unidades (espaco, codigo) where codigo is not null;

-- linha do pedido vendida em outra unidade: qtd e preco continuam na unidade BASE (estoque, troca, relatórios e custo seguem iguais);
-- un, fator, qtd_un e preco_un guardam o que foi vendido de verdade (1 CX a R$ 50) para a tela, o recibo e a nota fiscal.
alter table public.ans_pedido_itens add column un text check (un ~ '^[A-Z0-9]{1,6}$'), add column fator numeric(14,6) check (fator > 0),
  add column qtd_un numeric(12,3) check (qtd_un > 0), add column preco_un numeric(12,2) check (preco_un >= 0);
alter table public.ans_pedido_itens add constraint ans_pedido_itens_un check (num_nulls(un, fator, qtd_un, preco_un) in (0, 4));
-- preço por unidade base com 8 casas: 1 caixa de 12 a R$ 50,00 = 12 × 4,16666667 e o total fecha em R$ 50,00
alter table public.ans_pedido_itens alter column preco type numeric(16,8), alter column custo type numeric(14,4);
-- custo por unidade base com 4 casas: saco de 50 kg a R$ 32,90 = R$ 0,6580 o kg (com 2 casas viraria 0,66)
alter table public.ans_itens alter column custo type numeric(14,4);
alter table public.ans_custo_hist alter column custo type numeric(14,4), alter column custo_antes type numeric(14,4);
alter table public.ans_lotes alter column custo type numeric(14,4);
grant select (un, fator, qtd_un, preco_un) on public.ans_pedido_itens to authenticated;

-- ============================================================ 2. grade: o pai guarda os eixos, cada variação é um produto
create table public.ans_grades (item_id uuid primary key references public.ans_itens(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  eixo1 text not null default 'Tamanho' check (char_length(btrim(eixo1)) between 1 and 20), eixo2 text check (char_length(btrim(eixo2)) between 1 and 20),
  valores1 text[] not null check (cardinality(valores1) between 1 and 40), valores2 text[] not null default '{}' check (cardinality(valores2) <= 40),
  criado timestamptz not null default now(), check ((eixo2 is null) = (cardinality(valores2) = 0)));
create index ans_grades_e on public.ans_grades (espaco);
create table public.ans_variacoes (item_id uuid primary key references public.ans_itens(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pai_id uuid not null references public.ans_grades(item_id) on delete cascade, v1 text not null check (char_length(v1) between 1 and 20), v2 text not null default '' check (char_length(v2) <= 20),
  preco_proprio boolean not null default false, unique (pai_id, v1, v2));
create index ans_variacoes_pai on public.ans_variacoes (pai_id);
create index ans_variacoes_e on public.ans_variacoes (espaco);

alter table public.ans_item_unidades enable row level security; alter table public.ans_grades enable row level security; alter table public.ans_variacoes enable row level security;
revoke all on public.ans_item_unidades, public.ans_grades, public.ans_variacoes from public, anon, authenticated;
grant select on public.ans_item_unidades, public.ans_grades, public.ans_variacoes to authenticated; -- gravação só pelas funções abaixo
create policy le on public.ans_item_unidades for select to authenticated using (nexo_privado.sou_membro(espaco));
create policy le on public.ans_grades for select to authenticated using (nexo_privado.sou_membro(espaco));
create policy le on public.ans_variacoes for select to authenticated using (nexo_privado.sou_membro(espaco));

-- ============================================================ 3. peças comuns
-- fator da unidade escrita na linha: 1 = unidade base (vazia ou igual à do cadastro); null = não existe neste produto
create function ans_privado.gr_fator(e uuid, i uuid, s text) returns numeric language sql stable security definer set search_path = '' as $$
  select case when nullif(btrim(coalesce(s, '')), '') is null then 1
    else coalesce((select u.fator from public.ans_item_unidades u where u.item_id = i and u.espaco = e and u.sigla = upper(btrim(s))),
                  (select 1 from public.ans_itens x where x.id = i and x.espaco = e and upper(btrim(x.unidade)) = upper(btrim(s)))) end $$;
-- a sigla é uma unidade a mais (caixa, saco) e não a base?
create function ans_privado.gr_alt(e uuid, i uuid, s text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ans_item_unidades u where u.item_id = i and u.espaco = e and u.sigla = upper(btrim(coalesce(s, '')))) $$;
-- preço de referência de 1 da unidade (para saber o que é desconto): o preço da caixa, ou o da base × fator
create function ans_privado.gr_ref(e uuid, i uuid, s text) returns numeric language sql stable security definer set search_path = '' as $$
  select case when ans_privado.gr_alt(e, i, s) then (select coalesce(u.preco, x.preco * u.fator) from public.ans_item_unidades u join public.ans_itens x on x.id = u.item_id where u.item_id = i and u.sigla = upper(btrim(s)))
    else (select x.preco from public.ans_itens x where x.id = i and x.espaco = e) end $$;
create function ans_privado.gr_pai(i uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.ans_grades g where g.item_id = i) $$;

-- ============================================================ 4. pedido e venda: aceitam "un" em cada item (qtd e preco vêm na unidade escolhida)
create or replace function public.ans_salvar_pedido(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; it jsonb; sub numeric := 0; d numeric; tot numeric; aberto numeric; n int := 0; novo boolean; un uuid; cfg public.ans_config; mudou boolean; reb numeric := 0; ef numeric; va numeric := 0; vs numeric := 0;
  iid uuid; uu text; f numeric; q numeric; pr numeric;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if nullif(p ->> 'ref', '') is not null and nullif(p ->> 'id', '') is null then select * into v from public.ans_pedidos where espaco = p_espaco and ref = (p ->> 'ref')::uuid; if found then return v.id; end if; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') > 200 then raise exception 'Confira os itens do pedido.'; end if;
  for it in select * from jsonb_array_elements(p -> 'itens') loop
    if coalesce((it ->> 'qtd')::numeric, 0) <= 0 or coalesce((it ->> 'preco')::numeric, -1) < 0 then raise exception 'Confira quantidade e preço de cada item.'; end if;
    sub := sub + round((it ->> 'qtd')::numeric * (it ->> 'preco')::numeric, 2);
    -- 16: a unidade da linha (CX, SC...) precisa estar cadastrada no produto
    if ans_privado.gr_fator(p_espaco, nullif(it ->> 'item_id', '')::uuid, it ->> 'un') is null then
      raise exception 'A unidade % não está cadastrada em %.', upper(btrim(it ->> 'un')), coalesce(nullif(btrim(it ->> 'descricao'), ''), 'um item'); end if;
  end loop;
  d := round(coalesce((p ->> 'desconto')::numeric, 0), 2);
  if d < 0 or d > sub then raise exception 'O desconto não pode passar do valor dos itens.'; end if;
  tot := sub - d;
  -- baixar o preço do cadastro também é desconto: conta para o limite (16: comparando com o preço da unidade vendida, e não com o da base)
  select coalesce(sum(greatest(ans_privado.gr_ref(p_espaco, i.id, x ->> 'un') - (x ->> 'preco')::numeric, 0) * (x ->> 'qtd')::numeric), 0) into reb from jsonb_array_elements(p -> 'itens') x join public.ans_itens i on i.id = nullif(x ->> 'item_id', '')::uuid and i.espaco = p_espaco;
  ef := case when sub + reb > 0 then (d + reb) * 100 / (sub + reb) else 0 end;
  select * into cfg from public.ans_config where espaco = p_espaco for update;
  novo := nullif(p ->> 'id', '') is null;
  if novo then
    un := coalesce(nullif(p ->> 'unidade_id', '')::uuid, (select id from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1));
    perform ans_privado.exige_unidade(p_espaco, un);
    update public.ans_config set prox_numero = prox_numero + 1 where espaco = p_espaco;
    insert into public.ans_pedidos (espaco, unidade_id, numero, titulo, tipo, etapa, criado_por, ref, validade)
      values (p_espaco, un, cfg.prox_numero, coalesce(nullif(btrim(p ->> 'titulo'), ''), 'Pedido'), coalesce(nullif(p ->> 'tipo', ''), 'servico'), case when p ->> 'etapa' = 'fila' then 'fila' else 'orcamento' end, auth.uid(), nullif(p ->> 'ref', '')::uuid, ans_privado.hoje() + cfg.validade_dias) returning * into v;
  else
    select * into v from public.ans_pedidos where id = (p ->> 'id')::uuid and espaco = p_espaco for update;
    if not found or not ans_privado.na_unidade(p_espaco, v.unidade_id) then raise exception 'Pedido não encontrado.'; end if;
    if v.etapa in ('concluido','cancelado') then raise exception 'Este pedido já foi encerrado. Reabra antes de mudar.'; end if;
    select coalesce(sum(valor), 0) into aberto from public.ans_lancamentos where pedido_id = v.id and tipo = 'entrada' and pago_em is null;
    if tot < v.pago + aberto then raise exception 'O total ficou menor que o já pago ou combinado a prazo.'; end if;
  end if;
  -- desconto que o pedido já tinha, medido do mesmo jeito: trocar item mantendo o total não escapa da liberação
  if not novo then select v.desconto + coalesce(sum(greatest(case when x.un is null then i.preco - x.preco else ans_privado.gr_ref(p_espaco, i.id, x.un) - x.preco_un end, 0) * coalesce(x.qtd_un, x.qtd)), 0),
    v.subtotal + coalesce(sum(greatest(case when x.un is null then i.preco - x.preco else ans_privado.gr_ref(p_espaco, i.id, x.un) - x.preco_un end, 0) * coalesce(x.qtd_un, x.qtd)), 0) into va, vs
    from public.ans_pedido_itens x left join public.ans_itens i on i.id = x.item_id and i.espaco = p_espaco where x.pedido_id = v.id; end if;
  mudou := not novo and tot <> v.total;
  delete from public.ans_pedido_itens where pedido_id = v.id;
  for it in select * from jsonb_array_elements(p -> 'itens') loop n := n + 1;
    iid := nullif(it ->> 'item_id', '')::uuid; q := (it ->> 'qtd')::numeric; pr := (it ->> 'preco')::numeric;
    uu := case when ans_privado.gr_alt(p_espaco, iid, it ->> 'un') then upper(btrim(it ->> 'un')) end;
    if uu is null then
      insert into public.ans_pedido_itens (espaco, pedido_id, item_id, ordem, descricao, qtd, preco, custo) values (p_espaco, v.id, iid, n, coalesce(nullif(btrim(it ->> 'descricao'), ''), 'Item'), q, pr, coalesce((select i.custo from public.ans_itens i where i.id = iid and i.espaco = p_espaco), 0));
    else -- 16: vendeu em caixa/saco: o estoque sai na base (1 CX = 12 un) e o preço da base fica com 8 casas para o total fechar
      f := ans_privado.gr_fator(p_espaco, iid, uu);
      if round(q * f, 3) <= 0 then raise exception 'Confira a quantidade de %.', coalesce(nullif(btrim(it ->> 'descricao'), ''), 'um item'); end if;
      insert into public.ans_pedido_itens (espaco, pedido_id, item_id, ordem, descricao, qtd, preco, custo, un, fator, qtd_un, preco_un)
        values (p_espaco, v.id, iid, n, coalesce(nullif(btrim(it ->> 'descricao'), ''), 'Item'), round(q * f, 3), round(pr / f, 8), coalesce((select i.custo from public.ans_itens i where i.id = iid and i.espaco = p_espaco), 0), uu, f, q, pr);
    end if;
  end loop;
  update public.ans_pedidos set titulo = coalesce(nullif(btrim(p ->> 'titulo'), ''), 'Pedido'), tipo = coalesce(nullif(p ->> 'tipo', ''), tipo), cliente_id = nullif(p ->> 'cliente_id', '')::uuid, descricao = nullif(p ->> 'descricao', ''), endereco = nullif(p ->> 'endereco', ''),
    responsavel = nullif(p ->> 'responsavel', '')::uuid, agendado = nullif(p ->> 'agendado', '')::timestamptz, prazo = nullif(p ->> 'prazo', '')::date, subtotal = sub, desconto = d, total = tot,
    objeto = case when p ? 'objeto' then nullif(btrim(p ->> 'objeto'), '') else objeto end, prioridade = coalesce((p ->> 'prioridade')::boolean, prioridade), duracao = coalesce(nullif(p ->> 'duracao', '')::int, duracao), garantia_dias = case when p ? 'garantia_dias' then nullif(p ->> 'garantia_dias', '')::int else garantia_dias end,
    lista = case when jsonb_typeof(p -> 'lista') = 'array' then (select coalesce(jsonb_agg(jsonb_build_object('t', left(btrim(x ->> 't'), 160), 'ok', coalesce((x ->> 'ok')::boolean, false))), '[]') from jsonb_array_elements(p -> 'lista') x where btrim(coalesce(x ->> 't', '')) <> '') else lista end,
    resposta = case when mudou then null else resposta end, resposta_em = case when mudou then null else resposta_em end, resposta_nome = case when mudou then null else resposta_nome end,
    trava = case when ans_privado.tem(p_espaco, 'liberacao') and not ans_privado.pode(p_espaco, 'gestao') and ef > cfg.desconto_max and (novo or d > v.desconto or trava is not null or tot < v.total or d + reb > va or ef > va * 100 / nullif(vs, 0)) then 'desconto'
                 when ans_privado.pode(p_espaco, 'gestao') or ef <= cfg.desconto_max or not ans_privado.tem(p_espaco, 'liberacao') then null else trava end
    where id = v.id;
  return v.id;
end $$;

-- linha do pedido: o pai da grade não se vende (não tem estoque; o certo é a variação); preço da base mudou (tabela de preço) = o da unidade acompanha
create function ans_privado.gr_linha() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.item_id is not null and (tg_op = 'INSERT' or new.item_id is distinct from old.item_id) and ans_privado.gr_pai(new.item_id) then
    raise exception '% tem grade: escolha o tamanho e a cor.', (select nome from public.ans_itens where id = new.item_id); end if;
  if tg_op = 'UPDATE' and new.un is not null and new.preco is distinct from old.preco then new.preco_un := round(new.preco * new.fator, 2); end if;
  return new;
end $$;
create trigger gr_linha before insert or update on public.ans_pedido_itens for each row execute function ans_privado.gr_linha();

-- limite de desconto por cargo (11): o preço da caixa/saco não conta como desconto
create or replace function ans_privado.regra_pedido() returns trigger language plpgsql security definer set search_path = '' as $$
declare lim numeric; reb numeric; ef numeric; ea numeric;
begin
  if new.etapa = 'cancelado' and old.etapa is distinct from 'cancelado' and not ans_privado.acao(new.espaco, 'cancelar') then raise exception 'O seu cargo não permite cancelar pedido. Peça para alguém da gestão.'; end if;
  if new.desconto is distinct from old.desconto or new.subtotal is distinct from old.subtotal then
    lim := ans_privado.desconto_max(new.espaco);
    if lim is not null then
      select coalesce(sum(case when x.un is null then greatest(coalesce(ans_privado.vd_preco(new.espaco, new.cliente_id, x.item_id, x.qtd), i.preco) - x.preco, 0) * x.qtd
        else greatest(ans_privado.gr_ref(new.espaco, i.id, x.un) - x.preco_un, 0) * x.qtd_un end), 0) into reb from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id and i.espaco = new.espaco where x.pedido_id = new.id; -- preço de tabela do cliente (Vendas) não conta como desconto
      ef := case when new.subtotal + reb > 0 then (new.desconto + reb) * 100 / (new.subtotal + reb) else 0 end;
      ea := case when old.subtotal > 0 then old.desconto * 100 / old.subtotal else 0 end;
      if ef > lim + 0.005 and (new.desconto > old.desconto or ef > ea + 0.005) then raise exception 'O seu limite de desconto é de % por cento. Para dar mais, peça para alguém da gestão.', replace(trim_scale(lim)::text, '.', ','); end if;
    end if;
  end if;
  return new;
end $$;

-- ============================================================ 5. entrada de mercadoria: chega em caixa/saco e entra na base, com o custo por unidade base
create or replace function ans_privado.registra_custo(e uuid, i uuid, u uuid, q numeric, c numeric, f text, o text) returns void language plpgsql security definer set search_path = '' as $$
declare antes numeric; tem numeric; med numeric;
begin
  select custo into antes from public.ans_itens where id = i;
  select coalesce(sum(qtd), 0) into tem from public.ans_saldos where item_id = i;
  select h.medio into med from public.ans_custo_hist h where h.item_id = i order by h.criado desc limit 1;
  med := coalesce(med, antes, 0);
  insert into public.ans_custo_hist (espaco, item_id, unidade_id, origem, fornecedor, qtd, custo, custo_antes, medio) values (e, i, u, o, left(f, 80), coalesce(q, 0), round(c, 4), coalesce(antes, 0),
    case when o = 'correcao' then round(c, 4) when tem > 0 and med > 0 and q > 0 then round((tem * med + q * c) / (tem + q), 4) else round(c, 4) end);
end $$;
create or replace function public.ans_entrada(p_espaco uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare x jsonb; u uuid := (p ->> 'unidade_id')::uuid; f text := nullif(btrim(p ->> 'fornecedor'), ''); t text := p ->> 'tipo'; n int := 0; tot numeric := 0; it uuid; q numeric; c numeric; lo text; va date; ra text;
  mo text := nullif(btrim(p ->> 'motivo'), ''); fa numeric;
begin
  perform ans_privado.exige(p_espaco, 'estoque');
  if t is null or t not in ('compra','ajuste') then raise exception 'Movimento inválido.'; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') not between 1 and 300 then raise exception 'Ponha pelo menos um item.'; end if;
  for x in select * from jsonb_array_elements(p -> 'itens') loop
    it := (x ->> 'item_id')::uuid; q := (x ->> 'qtd')::numeric; c := case when t = 'compra' then nullif(x ->> 'custo', '')::numeric end;
    lo := nullif(btrim(x ->> 'lote'), ''); va := nullif(x ->> 'validade', '')::date; ra := nullif(x ->> 'razao', '');
    if not exists (select 1 from public.ans_itens where id = it and espaco = p_espaco) then raise exception 'Produto não encontrado.'; end if;
    -- 16: o pai da grade não tem estoque; caixa/saco vira unidade base e o custo vira custo da base
    if ans_privado.gr_pai(it) then raise exception '% tem grade: dê entrada em cada tamanho e cor.', (select nome from public.ans_itens where id = it); end if;
    fa := ans_privado.gr_fator(p_espaco, it, x ->> 'un');
    if fa is null then raise exception 'A unidade % não está cadastrada em %.', upper(btrim(x ->> 'un')), (select nome from public.ans_itens where id = it); end if;
    if fa <> 1 then q := round(q * fa, 3); c := c / fa; end if;
    if ra is not null and ra not in ('perda','quebra','vencido','furto','uso_interno','erro_contagem','nao_informado') then raise exception 'Motivo inválido.'; end if;
    if c is not null and c < 0 then raise exception 'Confira o custo.'; end if;
    if t = 'compra' and c is not null and q > 0 then perform ans_privado.registra_custo(p_espaco, it, u, q, c, coalesce(f, mo), 'compra'); end if;
    perform set_config('ans.razao', coalesce(ra, ''), true);
    perform public.ans_mover_estoque(it, u, t, q, case when t = 'compra' then coalesce(left(mo, 80), left(f, 80), 'Chegada de mercadoria') else 'Contagem' end, null, round(c, 4));
    perform set_config('ans.razao', '', true);
    if t = 'compra' and (lo is not null or va is not null) and q > 0 then
      insert into public.ans_lotes (espaco, item_id, unidade_id, lote, validade, entrou, saldo, custo, fornecedor) select p_espaco, it, u, left(lo, 40), va, q, q, coalesce(round(c, 4), i.custo), left(f, 80) from public.ans_itens i where i.id = it;
    end if;
    if t = 'ajuste' then insert into public.ans_contado (item_id, unidade_id, espaco, em, por) values (it, u, p_espaco, now(), auth.uid()) on conflict (item_id, unidade_id) do update set em = excluded.em, por = excluded.por; end if;
    if t = 'compra' and f is not null then update public.ans_itens set fornecedor = left(f, 80) where id = it and fornecedor is null; end if;
    tot := tot + round(q * coalesce(c, 0), 2); n := n + 1;
  end loop;
  if t = 'compra' and nullif(p ->> 'vencimento', '') is not null and tot > 0 then
    perform public.ans_parcelar(p_espaco, jsonb_build_object('tipo', 'saida', 'descricao', 'Compra de mercadoria', 'favorecido', left(f, 80), 'categoria', 'Fornecedores', 'valor', tot, 'vencimento', p ->> 'vencimento', 'unidade_id', u), coalesce((p ->> 'parcelas')::int, 1));
  end if;
  return n;
end $$;

-- ============================================================ 6. nota fiscal: a linha em caixa/saco sai com a unidade, a quantidade e o preço da venda
-- A função do 12 continua fazendo tudo (regras, destinatário, nota); este invólucro só troca, nas linhas vendidas em outra unidade,
-- unidade (CX), qtd (1), preco (50,00), gtin (o da caixa, se for GTIN) e os valores de ST por unidade (× fator).
alter function public.ans_nota_preparar(uuid, text, jsonb) rename to ans_nota_preparar_16;
alter function public.ans_nota_preparar_16(uuid, text, jsonb) set schema ans_privado;
create function public.ans_nota_preparar(p_pedido uuid, p_tipo text, p_dest jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb := ans_privado.ans_nota_preparar_16(p_pedido, p_tipo, p_dest);
begin
  if p_tipo = 'nfse' or coalesce(jsonb_typeof(r -> 'itens'), '') <> 'array' or not exists (select 1 from public.ans_pedido_itens x where x.pedido_id = p_pedido and x.un is not null) then return r; end if;
  return jsonb_set(r, '{itens}', (select jsonb_agg(case when x.un is null then e else e || jsonb_build_object('unidade', x.un, 'qtd', x.qtd_un, 'preco', x.preco_un,
      'gtin', case when ans_privado.so_numeros(u.codigo) ~ '^([0-9]{8}|[0-9]{12,14})$' then ans_privado.so_numeros(u.codigo) end,
      'st_bc', (e ->> 'st_bc')::numeric * x.fator, 'st_substituto', (e ->> 'st_substituto')::numeric * x.fator, 'st_valor', (e ->> 'st_valor')::numeric * x.fator,
      'fcp_bc', (e ->> 'fcp_bc')::numeric * x.fator, 'fcp_valor', (e ->> 'fcp_valor')::numeric * x.fator) end order by (e ->> 'ordem')::int)
    from jsonb_array_elements(r -> 'itens') e left join public.ans_pedido_itens x on x.pedido_id = p_pedido and x.ordem = (e ->> 'ordem')::int
    left join public.ans_item_unidades u on u.item_id = x.item_id and u.sigla = x.un));
end $$;

-- ============================================================ 7. cadastro das unidades de compra e venda
-- p: [{sigla, nome, fator, preco (vazio = base × fator), codigo, compra, venda}] — troca a lista inteira do produto
create function public.ans_unidades_salvar(p_espaco uuid, p_item uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i public.ans_itens; x jsonb; s text; cod text; ja text; fa numeric; pr numeric; n int := 0;
begin
  perform ans_privado.exige(p_espaco, 'estoque'); perform ans_privado.exige_plano(p_espaco, 'estoque');
  select * into i from public.ans_itens where id = p_item and espaco = p_espaco for update;
  if not found then raise exception 'Produto não encontrado.'; end if;
  if i.tipo <> 'produto' then raise exception 'Serviço não tem caixa nem saco.'; end if;
  if ans_privado.gr_pai(i.id) then raise exception 'Produto com grade: ponha a caixa em cada tamanho e cor.'; end if;
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 10 then raise exception 'Até 10 unidades por produto.'; end if;
  delete from public.ans_item_unidades where item_id = i.id;
  for x in select * from jsonb_array_elements(p) loop
    s := upper(btrim(coalesce(x ->> 'sigla', ''))); fa := nullif(replace(x ->> 'fator', ',', '.'), '')::numeric; pr := nullif(replace(coalesce(x ->> 'preco', ''), ',', '.'), '')::numeric; cod := nullif(btrim(coalesce(x ->> 'codigo', '')), '');
    if s = '' then continue; end if;
    if s !~ '^[A-Z0-9]{1,6}$' then raise exception 'A unidade % precisa ter até 6 letras ou números, sem espaço (ex.: CX, SC, FD).', s; end if;
    if s = upper(btrim(i.unidade)) then raise exception '% já é a unidade do cadastro. Escolha outro nome (ex.: CX, SC).', s; end if;
    if fa is null or fa <= 0 then raise exception 'Diga quantos % cabem em 1 %.', i.unidade, s; end if;
    if fa = 1 and pr is null then raise exception '% com 1 % é igual à unidade do cadastro: ponha o preço dela ou apague.', s, i.unidade; end if;
    if pr is not null and pr < 0 then raise exception 'Confira o preço de %.', s; end if;
    if cod is not null then
      select nome into ja from public.ans_itens where espaco = p_espaco and codigo = cod and id <> i.id limit 1;
      if ja is null then select x2.nome into ja from public.ans_item_unidades u2 join public.ans_itens x2 on x2.id = u2.item_id where u2.espaco = p_espaco and u2.codigo = cod and u2.item_id <> i.id limit 1; end if;
      if ja is not null then raise exception 'O código % já é de %.', cod, ja; end if;
    end if;
    begin
      insert into public.ans_item_unidades (espaco, item_id, sigla, nome, fator, preco, codigo, compra, venda) values (p_espaco, i.id, s, left(nullif(btrim(x ->> 'nome'), ''), 40), fa, pr, left(cod, 60),
        coalesce((x ->> 'compra')::boolean, false), coalesce((x ->> 'venda')::boolean, true));
    exception when unique_violation then raise exception 'A unidade % apareceu duas vezes.', s; end;
    n := n + 1;
  end loop;
  if (select count(*) from public.ans_item_unidades where item_id = i.id and compra) > 1 then raise exception 'Marque só uma unidade de compra.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(u) order by u.fator) from public.ans_item_unidades u where u.item_id = i.id), '[]');
end $$;
-- produtos com unidade a mais, para a tela (com busca e páginas no banco)
create function public.ans_unidades_lista(p_espaco uuid, p_texto text default null, p_pular int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(x) from (select i.id, i.nome, i.codigo, i.unidade, i.preco, (select jsonb_agg(to_jsonb(u) order by u.fator) from public.ans_item_unidades u where u.item_id = i.id) unidades
    from public.ans_itens i where i.espaco = p_espaco and i.ativo and exists (select 1 from public.ans_item_unidades u where u.item_id = i.id)
      and (nullif(btrim(p_texto), '') is null or strpos(lower(concat_ws(' ', i.nome, i.codigo)), lower(btrim(p_texto))) > 0)
    order by i.nome, i.id limit 101 offset greatest(coalesce(p_pular, 0), 0)) x), '[]');
end $$;

-- ============================================================ 8. grade: cadastro em massa
-- p: {id (pai, vazio = novo), nome, codigo, categoria, unidade, preco, custo, eixo1, eixo2, valores1: [P,M,G], valores2: [Azul,Preto]}
-- Cria uma variação para cada combinação que ainda não existe; a que saiu da lista fica arquivada (o histórico continua).
create function public.ans_grade_salvar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare pai public.ans_itens; g public.ans_grades; v1s text[]; v2s text[]; a text; b text; vid uuid; nm text; cod text; e2 text := nullif(btrim(coalesce(p ->> 'eixo2', '')), ''); n int := 0;
begin
  perform ans_privado.exige(p_espaco, 'estoque'); perform ans_privado.exige_plano(p_espaco, 'estoque');
  select coalesce(array_agg(t order by o), '{}') into v1s from (select distinct on (lower(btrim(t))) btrim(t) t, o from jsonb_array_elements_text(coalesce(p -> 'valores1', '[]')) with ordinality y(t, o) where btrim(t) <> '' order by lower(btrim(t)), o) z;
  select coalesce(array_agg(t order by o), '{}') into v2s from (select distinct on (lower(btrim(t))) btrim(t) t, o from jsonb_array_elements_text(coalesce(p -> 'valores2', '[]')) with ordinality y(t, o) where btrim(t) <> '' order by lower(btrim(t)), o) z;
  if cardinality(v1s) = 0 then raise exception 'Escreva pelo menos um valor de %.', coalesce(nullif(btrim(p ->> 'eixo1'), ''), 'tamanho'); end if;
  if e2 is null then v2s := '{}'; elsif cardinality(v2s) = 0 then raise exception 'Escreva pelo menos um valor de %, ou deixe a grade com um eixo só.', e2; end if;
  if exists (select 1 from unnest(v1s || v2s) t where char_length(t) > 20) then raise exception 'Cada tamanho ou cor vai até 20 letras.'; end if;
  if cardinality(v1s) * greatest(cardinality(v2s), 1) > 400 then raise exception 'A grade vai até 400 combinações.'; end if;
  if nullif(btrim(coalesce(p ->> 'nome', '')), '') is null then raise exception 'Escreva o nome do produto.'; end if;
  cod := nullif(btrim(coalesce(p ->> 'codigo', '')), '');
  if nullif(p ->> 'id', '') is null then
    insert into public.ans_itens (espaco, tipo, nome, codigo, unidade, categoria, preco, custo, controla)
      values (p_espaco, 'produto', left(btrim(p ->> 'nome'), 160), left(cod, 60), coalesce(nullif(btrim(p ->> 'unidade'), ''), 'un'), left(nullif(btrim(coalesce(p ->> 'categoria', '')), ''), 40),
        coalesce(nullif(p ->> 'preco', '')::numeric, 0), coalesce(nullif(p ->> 'custo', '')::numeric, 0), false) returning * into pai;
    insert into public.ans_grades (item_id, espaco, eixo1, eixo2, valores1, valores2) values (pai.id, p_espaco, coalesce(nullif(btrim(p ->> 'eixo1'), ''), 'Tamanho'), e2, v1s, v2s);
  else
    select * into pai from public.ans_itens where id = (p ->> 'id')::uuid and espaco = p_espaco for update;
    if not found then raise exception 'Produto não encontrado.'; end if;
    if not ans_privado.gr_pai(pai.id) then
      -- produto comum vira grade só se nunca mexeu no estoque nem vendeu (senão o histórico ficaria no pai)
      if pai.tipo <> 'produto' or ans_privado.gr_var(pai.id) or exists (select 1 from public.ans_movimentos m where m.item_id = pai.id) or exists (select 1 from public.ans_pedido_itens x where x.item_id = pai.id) or exists (select 1 from public.ans_item_unidades u where u.item_id = pai.id) then
        raise exception 'Este produto já tem movimento, venda ou caixa. Crie a grade como produto novo e arquive este.'; end if;
      insert into public.ans_grades (item_id, espaco, eixo1, eixo2, valores1, valores2) values (pai.id, p_espaco, coalesce(nullif(btrim(p ->> 'eixo1'), ''), 'Tamanho'), e2, v1s, v2s);
    else
      update public.ans_grades set eixo1 = coalesce(nullif(btrim(p ->> 'eixo1'), ''), 'Tamanho'), eixo2 = e2, valores1 = v1s, valores2 = v2s where item_id = pai.id;
    end if;
    update public.ans_itens set nome = left(btrim(p ->> 'nome'), 160), codigo = left(cod, 60), unidade = coalesce(nullif(btrim(p ->> 'unidade'), ''), unidade), categoria = left(nullif(btrim(coalesce(p ->> 'categoria', '')), ''), 40),
      preco = coalesce(nullif(p ->> 'preco', '')::numeric, preco), custo = coalesce(nullif(p ->> 'custo', '')::numeric, custo), controla = false, ativo = true where id = pai.id returning * into pai;
  end if;
  select * into g from public.ans_grades where item_id = pai.id;
  -- cada combinação vira (ou volta a ser) um produto
  foreach a in array v1s loop
    foreach b in array (case when cardinality(v2s) = 0 then array[''] else v2s end) loop
      nm := left(pai.nome || ' ' || a || case when b <> '' then ' ' || b else '' end, 160);
      select v.item_id into vid from public.ans_variacoes v where v.pai_id = pai.id and lower(v.v1) = lower(a) and lower(v.v2) = lower(b);
      if vid is null then
        insert into public.ans_itens (espaco, tipo, nome, codigo, unidade, categoria, fornecedor, local, preco, custo, controla)
          values (p_espaco, 'produto', nm, case when pai.codigo is not null then left(pai.codigo || '-' || upper(left(regexp_replace(a, '\s', '', 'g'), 6)) || case when b <> '' then '-' || upper(left(regexp_replace(b, '\s', '', 'g'), 6)) else '' end, 60) end,
            pai.unidade, pai.categoria, pai.fornecedor, pai.local, pai.preco, pai.custo, true) returning id into vid;
        insert into public.ans_variacoes (item_id, espaco, pai_id, v1, v2) values (vid, p_espaco, pai.id, a, b);
        -- dados fiscais do pai valem para a variação (o código de barras é de cada uma)
        insert into public.ans_itens_fiscal select (jsonb_populate_record(null::public.ans_itens_fiscal, to_jsonb(f) || jsonb_build_object('item_id', vid, 'gtin', null))).* from public.ans_itens_fiscal f where f.item_id = pai.id;
        n := n + 1;
      else
        update public.ans_variacoes set v1 = a, v2 = b where item_id = vid;
        update public.ans_itens set nome = nm, ativo = true, unidade = pai.unidade, categoria = pai.categoria where id = vid;
      end if;
    end loop;
  end loop;
  update public.ans_itens i set ativo = false from public.ans_variacoes v where v.pai_id = pai.id and v.item_id = i.id and i.ativo
    and not (lower(v.v1) in (select lower(t) from unnest(v1s) t) and lower(v.v2) in (select lower(t) from unnest(case when cardinality(v2s) = 0 then array[''] else v2s end) t));
  return pai.id;
end $$;
create function ans_privado.gr_var(i uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.ans_variacoes v where v.item_id = i) $$;
-- p: [{item_id, codigo, preco (vazio = o do pai), ativo}] — códigos e preços de várias variações de uma vez
create function public.ans_grade_variacoes(p_espaco uuid, p_pai uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare x jsonb; v public.ans_variacoes; pai public.ans_itens; cod text; ja text; pr numeric; n int := 0;
begin
  perform ans_privado.exige(p_espaco, 'estoque'); perform ans_privado.exige_plano(p_espaco, 'estoque');
  select * into pai from public.ans_itens where id = p_pai and espaco = p_espaco; if not found or not ans_privado.gr_pai(p_pai) then raise exception 'Grade não encontrada.'; end if;
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 400 then raise exception 'Confira as variações.'; end if;
  for x in select * from jsonb_array_elements(p) loop
    select * into v from public.ans_variacoes where item_id = nullif(x ->> 'item_id', '')::uuid and pai_id = p_pai; if not found then raise exception 'Variação não encontrada.'; end if;
    cod := nullif(btrim(coalesce(x ->> 'codigo', '')), ''); pr := nullif(replace(coalesce(x ->> 'preco', ''), ',', '.'), '')::numeric;
    if pr is not null and pr < 0 then raise exception 'Confira o preço de % %.', v.v1, v.v2; end if;
    if cod is not null then
      select nome into ja from public.ans_itens where espaco = p_espaco and codigo = cod and id <> v.item_id limit 1;
      if ja is null then select x2.nome into ja from public.ans_item_unidades u2 join public.ans_itens x2 on x2.id = u2.item_id where u2.espaco = p_espaco and u2.codigo = cod limit 1; end if;
      if ja is not null then raise exception 'O código % já é de %.', cod, ja; end if;
    end if;
    update public.ans_variacoes set preco_proprio = pr is not null and pr <> pai.preco where item_id = v.item_id;
    update public.ans_itens set codigo = left(cod, 60), preco = coalesce(pr, pai.preco), ativo = coalesce((x ->> 'ativo')::boolean, ativo) where id = v.item_id;
    n := n + 1;
  end loop;
  return n;
end $$;
-- preço do pai mudou: as variações sem preço próprio acompanham. Preço de uma variação mudou no cadastro: ela passa a ter preço próprio (ou volta a herdar).
create function ans_privado.gr_preco() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if ans_privado.gr_pai(new.id) then
    update public.ans_itens i set preco = new.preco from public.ans_variacoes v where v.pai_id = new.id and v.item_id = i.id and not v.preco_proprio and i.preco is distinct from new.preco;
  elsif ans_privado.gr_var(new.id) then
    update public.ans_variacoes v set preco_proprio = (new.preco is distinct from (select x.preco from public.ans_itens x where x.id = v.pai_id)) where v.item_id = new.id;
  end if;
  return null;
end $$;
create trigger gr_preco after update of preco on public.ans_itens for each row when (old.preco is distinct from new.preco) execute function ans_privado.gr_preco();

-- ============================================================ 9. grade: ver (estoque e venda por variação) e resumo (somado pelo pai)
-- p_unidade vazia = todas as unidades que a pessoa vê
create function public.ans_grade_ver(p_espaco uuid, p_pai uuid, p_unidade uuid default null, p_dias int default 30) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; vv boolean := ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'vertudo'); d int := least(greatest(coalesce(p_dias, 30), 1), 730);
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if p_unidade is not null then perform ans_privado.exige_unidade(p_espaco, p_unidade); end if;
  select jsonb_build_object('pai', jsonb_build_object('id', i.id, 'nome', i.nome, 'codigo', i.codigo, 'unidade', i.unidade, 'categoria', i.categoria, 'preco', i.preco, 'ativo', i.ativo),
    'grade', jsonb_build_object('eixo1', g.eixo1, 'eixo2', g.eixo2, 'valores1', to_jsonb(g.valores1), 'valores2', to_jsonb(g.valores2)), 'dias', d, 've_venda', vv,
    'variacoes', coalesce((select jsonb_agg(jsonb_build_object('item_id', x.id, 'v1', v.v1, 'v2', v.v2, 'codigo', x.codigo, 'preco', x.preco, 'preco_proprio', v.preco_proprio, 'ativo', x.ativo, 'minimo', x.minimo,
        'saldo', (select coalesce(sum(s.qtd), 0) from public.ans_saldos s where s.item_id = x.id and (s.unidade_id = p_unidade or (p_unidade is null and ans_privado.na_unidade(p_espaco, s.unidade_id)))),
        'vendido', case when vv then (select coalesce(sum(pi.qtd), 0) from public.ans_pedido_itens pi join public.ans_pedidos pd on pd.id = pi.pedido_id
          where pi.item_id = x.id and pd.etapa = 'concluido' and pd.concluido_em > now() - make_interval(days => d) and (pd.unidade_id = p_unidade or (p_unidade is null and ans_privado.na_unidade(p_espaco, pd.unidade_id)))) end)
      order by array_position(g.valores1, v.v1), array_position(g.valores2, v.v2)) from public.ans_variacoes v join public.ans_itens x on x.id = v.item_id where v.pai_id = g.item_id), '[]'))
  into r from public.ans_grades g join public.ans_itens i on i.id = g.item_id where g.item_id = p_pai and g.espaco = p_espaco;
  if r is null then raise exception 'Grade não encontrada.'; end if;
  return r;
end $$;
-- lista dos produtos com grade, somados pelo pai: variações, estoque, vendido e valor vendido no período
create function public.ans_grade_resumo(p_espaco uuid, p_unidade uuid default null, p_dias int default 30, p_texto text default null, p_pular int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare vv boolean := ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'vertudo'); d int := least(greatest(coalesce(p_dias, 30), 1), 730);
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if p_unidade is not null then perform ans_privado.exige_unidade(p_espaco, p_unidade); end if;
  return coalesce((select jsonb_agg(x) from (
    select i.id, i.nome, i.codigo, i.categoria, i.preco, i.ativo, g.eixo1, g.eixo2, cardinality(g.valores1) n1, cardinality(g.valores2) n2,
      (select count(*) from public.ans_variacoes v join public.ans_itens y on y.id = v.item_id and y.ativo where v.pai_id = i.id) variacoes,
      (select coalesce(sum(s.qtd), 0) from public.ans_variacoes v join public.ans_saldos s on s.item_id = v.item_id where v.pai_id = i.id and (s.unidade_id = p_unidade or (p_unidade is null and ans_privado.na_unidade(p_espaco, s.unidade_id)))) estoque,
      (select count(*) from public.ans_variacoes v join public.ans_itens y on y.id = v.item_id and y.ativo where v.pai_id = i.id
        and coalesce((select sum(s.qtd) from public.ans_saldos s where s.item_id = v.item_id and (s.unidade_id = p_unidade or (p_unidade is null and ans_privado.na_unidade(p_espaco, s.unidade_id)))), 0) <= 0) zeradas,
      case when vv then (select coalesce(sum(pi.qtd), 0) from public.ans_variacoes v join public.ans_pedido_itens pi on pi.item_id = v.item_id join public.ans_pedidos pd on pd.id = pi.pedido_id
        where v.pai_id = i.id and pd.etapa = 'concluido' and pd.concluido_em > now() - make_interval(days => d) and (pd.unidade_id = p_unidade or (p_unidade is null and ans_privado.na_unidade(p_espaco, pd.unidade_id)))) end vendido,
      case when vv then (select coalesce(sum(round(pi.qtd * pi.preco, 2)), 0) from public.ans_variacoes v join public.ans_pedido_itens pi on pi.item_id = v.item_id join public.ans_pedidos pd on pd.id = pi.pedido_id
        where v.pai_id = i.id and pd.etapa = 'concluido' and pd.concluido_em > now() - make_interval(days => d) and (pd.unidade_id = p_unidade or (p_unidade is null and ans_privado.na_unidade(p_espaco, pd.unidade_id)))) end valor
    from public.ans_grades g join public.ans_itens i on i.id = g.item_id
    where g.espaco = p_espaco and (nullif(btrim(p_texto), '') is null or strpos(lower(concat_ws(' ', i.nome, i.codigo, i.categoria)), lower(btrim(p_texto))) > 0)
    order by i.ativo desc, i.nome, i.id limit 101 offset greatest(coalesce(p_pular, 0), 0)) x), '[]');
end $$;

-- ============================================================ 10. permissões das funções
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_unidades_salvar','ans_unidades_lista','ans_grade_salvar','ans_grade_variacoes','ans_grade_ver','ans_grade_resumo','ans_nota_preparar'))
       or (ns.nspname = 'ans_privado' and p.proname in ('gr_fator','gr_alt','gr_ref','gr_pai','gr_var','gr_linha','gr_preco','ans_nota_preparar_16')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
