-- Anshar · funções novas de Estoque (21/12/2026). Rodar depois do 06. Manter igual em banco/ e app/banco/.
-- E1 histórico de custo · E2 estoque para revisar · E4 lote e validade · E5 transferência entre unidades · E7 motivo das perdas.
-- Só acrescenta tabelas e funções; a única função antiga trocada é ans_entrada (mesma assinatura, faz o mesmo e mais: lote, custo e motivo).

alter table public.ans_config add column est_alerta_custo numeric(5,2) not null default 15 check (est_alerta_custo between 1 and 500);

-- E1: cada entrada com custo fica guardada, com o custo de antes e o custo médio depois dela
create table public.ans_custo_hist (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, item_id uuid not null references public.ans_itens(id) on delete cascade, unidade_id uuid references public.ans_unidades(id) on delete set null,
  origem text not null default 'compra' check (origem in ('compra','correcao')), fornecedor text check (char_length(fornecedor) <= 80), qtd numeric(14,3) not null default 0, custo numeric(12,2) not null check (custo >= 0), custo_antes numeric(12,2) not null default 0, medio numeric(14,4) not null default 0,
  conferido boolean not null default false, criado_por uuid default auth.uid(), criado timestamptz not null default clock_timestamp());
create index ans_custo_hist_i on public.ans_custo_hist (item_id, criado desc);
create index ans_custo_hist_e on public.ans_custo_hist (espaco, criado desc);
-- E4: lote e validade, com o saldo de cada lote e para onde cada pedaço saiu
create table public.ans_lotes (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, item_id uuid not null references public.ans_itens(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id) on delete cascade,
  lote text check (char_length(lote) <= 40), validade date, entrou numeric(14,3) not null check (entrou >= 0), saldo numeric(14,3) not null check (saldo >= 0), custo numeric(12,2) not null default 0, fornecedor text check (char_length(fornecedor) <= 80),
  origem text not null default 'compra' check (origem in ('compra','transferencia')), criado_por uuid default auth.uid(), criado timestamptz not null default clock_timestamp(), check (lote is not null or validade is not null));
create index ans_lotes_iu on public.ans_lotes (item_id, unidade_id, validade) where saldo > 0;
create index ans_lotes_val on public.ans_lotes (espaco, unidade_id, validade) where saldo > 0;
create table public.ans_lote_saidas (id bigint generated always as identity primary key, espaco uuid not null references public.nexo_espacos(id) on delete cascade, lote_id uuid not null references public.ans_lotes(id) on delete cascade, movimento_id uuid references public.ans_movimentos(id) on delete set null,
  pedido_id uuid references public.ans_pedidos(id) on delete set null, tipo text not null, qtd numeric(14,3) not null, criado timestamptz not null default clock_timestamp());
create index ans_lote_saidas_l on public.ans_lote_saidas (lote_id, criado desc);
create index ans_lote_saidas_m on public.ans_lote_saidas (movimento_id);
create index ans_lote_saidas_p on public.ans_lote_saidas (pedido_id) where pedido_id is not null;
-- E7: toda saída sem venda (perda, quebra, vencido, furto, uso interno, diferença de contagem) vira linha com motivo e valor
create table public.ans_perdas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id) on delete cascade, item_id uuid not null references public.ans_itens(id) on delete cascade,
  razao text not null check (razao in ('perda','quebra','vencido','furto','uso_interno','erro_contagem','nao_informado')), qtd numeric(14,3) not null check (qtd > 0), custo numeric(12,2) not null default 0, valor numeric(14,2) not null default 0,
  origem text not null check (origem in ('contagem','baixa','transferencia')), obs text check (char_length(obs) <= 200), lote_id uuid references public.ans_lotes(id) on delete set null, movimento_id uuid references public.ans_movimentos(id) on delete set null, transferencia_id uuid,
  criado_por uuid default auth.uid(), criado timestamptz not null default clock_timestamp());
create index ans_perdas_e on public.ans_perdas (espaco, criado desc);
create index ans_perdas_u on public.ans_perdas (unidade_id, criado desc);
create index ans_perdas_i on public.ans_perdas (item_id);
-- E2: última contagem de cada produto em cada unidade (também quando bateu e nada mudou) e avisos que a empresa dispensou
create table public.ans_contado (item_id uuid not null references public.ans_itens(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade, em timestamptz not null default now(), por uuid, primary key (item_id, unidade_id));
create index ans_contado_u on public.ans_contado (unidade_id);
create table public.ans_est_dispensa (item_id uuid not null references public.ans_itens(id) on delete cascade, tipo text not null check (tipo in ('sem_minimo')), espaco uuid not null references public.nexo_espacos(id) on delete cascade, por uuid default auth.uid(), criado timestamptz not null default now(), primary key (item_id, tipo));
create index ans_est_dispensa_e on public.ans_est_dispensa (espaco);
-- E5: transferência que fica "a caminho" até o destino confirmar
create table public.ans_transferencias (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, numero int not null, origem uuid not null references public.ans_unidades(id), destino uuid not null references public.ans_unidades(id),
  etapa text not null default 'caminho' check (etapa in ('caminho','recebida','cancelada')), itens jsonb not null check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) between 1 and 200), recebidos jsonb check (recebidos is null or jsonb_typeof(recebidos) = 'array'),
  obs text check (char_length(obs) <= 300), obs_chegada text check (char_length(obs_chegada) <= 300), enviado_por uuid default auth.uid(), enviado_em timestamptz not null default now(), recebido_por uuid, recebido_em timestamptz, falta_valor numeric(14,2) not null default 0,
  unique (espaco, numero), check (origem <> destino));
create index ans_transf_o on public.ans_transferencias (origem, enviado_em desc);
create index ans_transf_d on public.ans_transferencias (destino, enviado_em desc);
create index ans_transf_e on public.ans_transferencias (espaco, etapa);
-- buscas da revisão: movimentos por unidade e produto
create index if not exists ans_mov_un_item on public.ans_movimentos (unidade_id, item_id, tipo);

do $$ declare t text; begin
  foreach t in array array['custo_hist','lotes','lote_saidas','perdas','contado','est_dispensa','transferencias'] loop
    execute format('alter table public.ans_%s enable row level security', t); execute format('revoke all on public.ans_%s from public, anon, authenticated', t); execute format('grant select on public.ans_%s to authenticated', t);
  end loop;
  foreach t in array array['custo_hist','lotes','perdas','contado'] loop execute format('create trigger mesmo_espaco before insert or update on public.ans_%s for each row execute function ans_privado.mesmo_espaco()', t); end loop;
  execute 'create trigger anota after insert or update or delete on public.ans_transferencias for each row execute function ans_privado.anota()';
end $$;
-- só leitura direta; gravar, só pelas funções abaixo
create policy le on public.ans_custo_hist for select to authenticated using (espaco in (select ans_privado.meus('estoque')) or espaco in (select ans_privado.meus('financeiro')));
create policy le on public.ans_lotes for select to authenticated using (espaco in (select ans_privado.meus('estoque')) and unidade_id in (select ans_privado.minhas_unidades()));
create policy le on public.ans_lote_saidas for select to authenticated using (exists (select 1 from public.ans_lotes l where l.id = ans_lote_saidas.lote_id));
create policy le on public.ans_perdas for select to authenticated using ((espaco in (select ans_privado.meus('estoque')) or espaco in (select ans_privado.meus('financeiro'))) and unidade_id in (select ans_privado.minhas_unidades()));
create policy le on public.ans_contado for select to authenticated using (espaco in (select ans_privado.meus('estoque')) and unidade_id in (select ans_privado.minhas_unidades()));
create policy le on public.ans_est_dispensa for select to authenticated using (espaco in (select ans_privado.meus('estoque')));
create policy le on public.ans_transferencias for select to authenticated using (espaco in (select ans_privado.meus('estoque')) and (origem in (select ans_privado.minhas_unidades()) or destino in (select ans_privado.minhas_unidades())));

-- ------------------------------------------------------------ peças internas
create function ans_privado.razao_nome(r text) returns text language sql immutable set search_path = '' as $$
  select case r when 'perda' then 'Perda' when 'quebra' then 'Quebra' when 'vencido' then 'Vencido' when 'furto' then 'Furto' when 'uso_interno' then 'Uso interno' when 'erro_contagem' then 'Erro de contagem' else 'Sem motivo' end $$;
-- registra o custo de uma entrada: custo de antes e custo médio ponderado pelo que já havia em estoque (todas as unidades)
create function ans_privado.registra_custo(e uuid, i uuid, u uuid, q numeric, c numeric, f text, o text) returns void language plpgsql security definer set search_path = '' as $$
declare antes numeric; tem numeric; med numeric;
begin
  select custo into antes from public.ans_itens where id = i;
  select coalesce(sum(qtd), 0) into tem from public.ans_saldos where item_id = i;
  select h.medio into med from public.ans_custo_hist h where h.item_id = i order by h.criado desc limit 1;
  med := coalesce(med, antes, 0);
  insert into public.ans_custo_hist (espaco, item_id, unidade_id, origem, fornecedor, qtd, custo, custo_antes, medio) values (e, i, u, o, left(f, 80), coalesce(q, 0), round(c, 2), coalesce(antes, 0),
    case when o = 'correcao' then round(c, 4) when tem > 0 and med > 0 and q > 0 then round((tem * med + q * c) / (tem + q), 4) else round(c, 4) end);
end $$;
-- movimento de estoque com o id de volta (o mesmo que ans_privado.mexe_estoque faz)
create function ans_privado.mexe_id(e uuid, i uuid, u uuid, q numeric, t text, m text) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid; begin
  insert into public.ans_saldos (espaco, item_id, unidade_id, qtd) values (e, i, u, q) on conflict (item_id, unidade_id) do update set qtd = public.ans_saldos.qtd + excluded.qtd;
  insert into public.ans_movimentos (espaco, item_id, unidade_id, tipo, qtd, motivo, criado_por) values (e, i, u, t, q, left(m, 200), auth.uid()) returning id into r; return r;
end $$;
-- todo movimento passa aqui: a saída baixa do lote que vence primeiro (ou do lote pedido), a devolução volta para o lote de onde saiu,
-- perda e contagem com falta viram linha de perda com motivo, e a contagem fica anotada
create function ans_privado.mov_estoque() returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; falta numeric; tira numeric; pref uuid := nullif(current_setting('ans.lote', true), '')::uuid; ra text := nullif(current_setting('ans.razao', true), ''); c numeric;
begin
  if new.qtd < 0 then
    falta := -new.qtd;
    for r in select l.id, l.saldo from public.ans_lotes l where l.item_id = new.item_id and l.unidade_id = new.unidade_id and l.saldo > 0 order by (l.id = pref) desc nulls last, l.validade nulls last, l.criado for update loop
      exit when falta <= 0; tira := least(r.saldo, falta);
      update public.ans_lotes set saldo = saldo - tira where id = r.id;
      insert into public.ans_lote_saidas (espaco, lote_id, movimento_id, pedido_id, tipo, qtd) values (new.espaco, r.id, new.id, new.pedido_id, new.tipo, tira);
      falta := falta - tira;
    end loop;
    if new.tipo in ('perda','ajuste') then
      select custo into c from public.ans_itens where id = new.item_id;
      insert into public.ans_perdas (espaco, unidade_id, item_id, razao, qtd, custo, valor, origem, obs, lote_id, movimento_id)
        values (new.espaco, new.unidade_id, new.item_id, case when ra in ('perda','quebra','vencido','furto','uso_interno','erro_contagem') then ra else 'nao_informado' end, -new.qtd, coalesce(c, 0), round(-new.qtd * coalesce(c, 0), 2),
          case new.tipo when 'perda' then 'baixa' else 'contagem' end, left(nullif(current_setting('ans.obs', true), ''), 200), pref, new.id);
    end if;
  elsif new.tipo = 'devolucao' and new.pedido_id is not null then
    falta := new.qtd;
    for r in select s.lote_id, sum(s.qtd) q from public.ans_lote_saidas s join public.ans_lotes l on l.id = s.lote_id where s.pedido_id = new.pedido_id and l.item_id = new.item_id and l.unidade_id = new.unidade_id group by s.lote_id, l.validade order by l.validade desc nulls first loop
      exit when falta <= 0; continue when r.q <= 0; tira := least(r.q, falta);
      update public.ans_lotes set saldo = saldo + tira where id = r.lote_id;
      insert into public.ans_lote_saidas (espaco, lote_id, movimento_id, pedido_id, tipo, qtd) values (new.espaco, r.lote_id, new.id, new.pedido_id, 'devolucao', -tira);
      falta := falta - tira;
    end loop;
  end if;
  if new.tipo = 'ajuste' then insert into public.ans_contado (item_id, unidade_id, espaco, em, por) values (new.item_id, new.unidade_id, new.espaco, now(), auth.uid()) on conflict (item_id, unidade_id) do update set em = excluded.em, por = excluded.por; end if;
  return null;
end $$;
create trigger mov_estoque after insert on public.ans_movimentos for each row execute function ans_privado.mov_estoque();
create function ans_privado.exige_estoque(e uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(e) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if not (ans_privado.pode(e, 'estoque') or ans_privado.pode(e, 'financeiro')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  perform ans_privado.exige_plano(e, 'estoque');
end $$;

-- ------------------------------------------------------------ chegada e contagem (troca a do 02): lote e validade por item, histórico de custo e motivo da diferença
create or replace function public.ans_entrada(p_espaco uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare x jsonb; u uuid := (p ->> 'unidade_id')::uuid; f text := nullif(btrim(p ->> 'fornecedor'), ''); t text := p ->> 'tipo'; n int := 0; tot numeric := 0; it uuid; q numeric; c numeric; lo text; va date; ra text;
  mo text := nullif(btrim(p ->> 'motivo'), '');
begin
  perform ans_privado.exige(p_espaco, 'estoque');
  if t is null or t not in ('compra','ajuste') then raise exception 'Movimento inválido.'; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') not between 1 and 300 then raise exception 'Ponha pelo menos um item.'; end if;
  for x in select * from jsonb_array_elements(p -> 'itens') loop
    it := (x ->> 'item_id')::uuid; q := (x ->> 'qtd')::numeric; c := case when t = 'compra' then nullif(x ->> 'custo', '')::numeric end;
    lo := nullif(btrim(x ->> 'lote'), ''); va := nullif(x ->> 'validade', '')::date; ra := nullif(x ->> 'razao', '');
    if not exists (select 1 from public.ans_itens where id = it and espaco = p_espaco) then raise exception 'Produto não encontrado.'; end if;
    if ra is not null and ra not in ('perda','quebra','vencido','furto','uso_interno','erro_contagem','nao_informado') then raise exception 'Motivo inválido.'; end if;
    if c is not null and c < 0 then raise exception 'Confira o custo.'; end if;
    if t = 'compra' and c is not null and q > 0 then perform ans_privado.registra_custo(p_espaco, it, u, q, c, coalesce(f, mo), 'compra'); end if;
    perform set_config('ans.razao', coalesce(ra, ''), true);
    perform public.ans_mover_estoque(it, u, t, q, case when t = 'compra' then coalesce(left(mo, 80), left(f, 80), 'Chegada de mercadoria') else 'Contagem' end, null, c);
    perform set_config('ans.razao', '', true);
    if t = 'compra' and (lo is not null or va is not null) and q > 0 then
      insert into public.ans_lotes (espaco, item_id, unidade_id, lote, validade, entrou, saldo, custo, fornecedor) select p_espaco, it, u, left(lo, 40), va, q, q, coalesce(c, i.custo), left(f, 80) from public.ans_itens i where i.id = it;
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

-- ------------------------------------------------------------ E1: histórico de custo
create function public.ans_custo_produto(p_espaco uuid, p_item uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform ans_privado.exige_estoque(p_espaco);
  if not ans_privado.acao(p_espaco, 'custo') then raise exception 'O seu cargo não permite ver custo e lucro.'; end if; -- acao: 11-admin
  select jsonb_build_object('item_id', i.id, 'ultimo', i.custo, 'preco', i.preco, 'medio', coalesce((select h.medio from public.ans_custo_hist h where h.item_id = i.id order by h.criado desc limit 1), i.custo),
    'entradas', (select count(*) from public.ans_custo_hist h where h.item_id = i.id and h.origem = 'compra'),
    'linhas', coalesce((select jsonb_agg(x order by x.criado desc) from (select h.id, h.criado, h.origem, h.fornecedor, h.unidade_id, h.qtd, h.custo, h.custo_antes, h.medio, h.conferido, h.criado_por from public.ans_custo_hist h where h.item_id = i.id order by h.criado desc limit 120) x), '[]'))
  into r from public.ans_itens i where i.id = p_item and i.espaco = p_espaco;
  if r is null then raise exception 'Produto não encontrado.'; end if;
  return r;
end $$;
-- a última entrada de cada produto num período, com quanto o custo mudou
create function public.ans_custos_mudaram(p_espaco uuid, p_dias int) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ans_privado.exige_estoque(p_espaco);
  if not ans_privado.acao(p_espaco, 'custo') then raise exception 'O seu cargo não permite ver custo e lucro.'; end if; -- acao: 11-admin
  if p_dias is null or p_dias not between 1 and 730 then raise exception 'Escolha de 1 a 730 dias.'; end if;
  return coalesce((select jsonb_agg(x order by abs(x.muda) desc nulls first, x.criado desc) from (
    select distinct on (h.item_id) h.item_id, h.criado, h.fornecedor, h.custo_antes, h.custo, h.qtd, h.conferido, case when h.custo_antes > 0 then round((h.custo - h.custo_antes) * 100 / h.custo_antes, 1) end muda
    from public.ans_custo_hist h where h.espaco = p_espaco and h.origem = 'compra' and h.criado > now() - make_interval(days => p_dias) order by h.item_id, h.criado desc limit 2000) x), '[]');
end $$;
create function public.ans_corrigir_custo(p_item uuid, p_custo numeric) returns void language plpgsql security definer set search_path = '' as $$
declare i public.ans_itens;
begin
  select * into i from public.ans_itens where id = p_item for update; if not found or not nexo_privado.sou_membro(i.espaco) then raise exception 'Produto não encontrado.'; end if;
  perform ans_privado.exige(i.espaco, 'estoque'); perform ans_privado.exige_plano(i.espaco, 'estoque');
  if p_custo is null or p_custo < 0 or p_custo > 9999999999 then raise exception 'Confira o custo.'; end if;
  perform ans_privado.registra_custo(i.espaco, i.id, null, 0, p_custo, 'Custo corrigido', 'correcao');
  update public.ans_itens set custo = round(p_custo, 2) where id = i.id;
  update public.ans_custo_hist set conferido = true where item_id = i.id and not conferido;
end $$;
create function public.ans_custo_conferido(p_item uuid) returns void language plpgsql security definer set search_path = '' as $$
declare e uuid;
begin
  select espaco into e from public.ans_itens where id = p_item; if e is null or not nexo_privado.sou_membro(e) then raise exception 'Produto não encontrado.'; end if;
  perform ans_privado.exige(e, 'estoque');
  update public.ans_custo_hist set conferido = true where item_id = p_item and not conferido;
end $$;

-- ------------------------------------------------------------ E2: estoque para revisar
create function public.ans_revisar_estoque(p_espaco uuid, p_unidade uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare lim numeric := coalesce((select est_alerta_custo from public.ans_config where espaco = p_espaco), 15); r jsonb; vc boolean := ans_privado.acao(p_espaco, 'custo'); -- acao: 11-admin
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'estoque') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'estoque'); perform ans_privado.exige_unidade(p_espaco, p_unidade);
  if not exists (select 1 from public.ans_unidades where id = p_unidade and espaco = p_espaco) then raise exception 'Unidade não encontrada.'; end if;
  with pr as (select i.id, i.custo, i.minimo, i.criado from public.ans_itens i where i.espaco = p_espaco and i.tipo = 'produto' and i.controla and i.ativo),
  sd as (select s.item_id, s.qtd from public.ans_saldos s where s.unidade_id = p_unidade),
  mv as (select m.item_id, bool_or(m.tipo = 'venda') vendeu, bool_or(m.qtd > 0 and m.tipo in ('compra','ajuste','transferencia')) entrou, min(m.criado) primeiro, max(m.criado) filter (where m.tipo = 'venda') ultima_venda
    from public.ans_movimentos m where m.unidade_id = p_unidade group by 1),
  uh as (select distinct on (h.item_id) h.item_id, h.custo, h.custo_antes, h.criado, h.conferido from public.ans_custo_hist h where h.espaco = p_espaco and h.criado > now() - interval '120 days' order by h.item_id, h.criado desc),
  ct as (select c.item_id, c.em from public.ans_contado c where c.unidade_id = p_unidade),
  l as (
    select 'negativo' tipo, pr.id item_id, sd.qtd qtd, null::numeric muda, null::timestamptz quando, null::numeric custo, null::numeric antes from pr join sd on sd.item_id = pr.id where sd.qtd < 0
    union all select 'sem_entrada', pr.id, coalesce(sd.qtd, 0), null, mv.ultima_venda, null, null from pr join mv on mv.item_id = pr.id left join sd on sd.item_id = pr.id where mv.vendeu and not mv.entrou
    union all select 'custo_zero', pr.id, coalesce(sd.qtd, 0), null, null, null, null from pr left join sd on sd.item_id = pr.id left join mv on mv.item_id = pr.id where pr.custo = 0 and (sd.item_id is not null or mv.item_id is not null)
    union all select 'custo_saltou', pr.id, coalesce(sd.qtd, 0), round((uh.custo - uh.custo_antes) * 100 / uh.custo_antes, 1), uh.criado, uh.custo, uh.custo_antes from pr join uh on uh.item_id = pr.id left join sd on sd.item_id = pr.id
      where vc and not uh.conferido and uh.custo > 0 and uh.custo_antes > 0 and abs(uh.custo - uh.custo_antes) * 100 / uh.custo_antes > lim
    union all select 'sem_minimo', pr.id, coalesce(sd.qtd, 0), null, null, null, null from pr join mv on mv.item_id = pr.id left join sd on sd.item_id = pr.id
      where pr.minimo = 0 and not exists (select 1 from public.ans_est_dispensa d where d.item_id = pr.id and d.tipo = 'sem_minimo')
    union all select 'contagem', pr.id, sd.qtd, null, ct.em, null, null from pr join sd on sd.item_id = pr.id left join ct on ct.item_id = pr.id left join mv on mv.item_id = pr.id
      where sd.qtd > 0 and coalesce(ct.em, mv.primeiro, pr.criado) < now() - interval '90 days')
  select jsonb_build_object('alerta', lim, 'dias_contagem', 90,
    'conta', coalesce((select jsonb_object_agg(z.tipo, z.n) from (select tipo, count(*) n from l group by 1) z), '{}'),
    'linhas', coalesce((select jsonb_agg(jsonb_build_object('tipo', z.tipo, 'item_id', z.item_id, 'qtd', z.qtd, 'muda', z.muda, 'quando', z.quando, 'custo', z.custo, 'antes', z.antes)) from (select * from l order by array_position(array['negativo','sem_entrada','custo_zero','custo_saltou','contagem','sem_minimo'], tipo), quando nulls first limit 3000) z), '[]')) into r;
  return r;
end $$;
create function public.ans_dispensar(p_item uuid, p_tipo text) returns void language plpgsql security definer set search_path = '' as $$
declare e uuid;
begin
  select espaco into e from public.ans_itens where id = p_item; if e is null or not nexo_privado.sou_membro(e) then raise exception 'Produto não encontrado.'; end if;
  perform ans_privado.exige(e, 'estoque');
  if p_tipo is distinct from 'sem_minimo' then raise exception 'Aviso inválido.'; end if;
  insert into public.ans_est_dispensa (item_id, tipo, espaco) values (p_item, p_tipo, e) on conflict do nothing;
end $$;

-- ------------------------------------------------------------ E7: perdas com motivo
create function public.ans_baixar_perda(p_item uuid, p_unidade uuid, p_qtd numeric, p_razao text, p_obs text default null, p_lote uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare i public.ans_itens;
begin
  select * into i from public.ans_itens where id = p_item; if not found or not nexo_privado.sou_membro(i.espaco) then raise exception 'Produto não encontrado.'; end if;
  perform ans_privado.exige(i.espaco, 'estoque');
  if p_razao is null or p_razao not in ('perda','quebra','vencido','furto','uso_interno','erro_contagem') then raise exception 'Escolha o motivo.'; end if;
  if p_qtd is null or p_qtd <= 0 then raise exception 'Confira a quantidade.'; end if;
  if p_lote is not null and not exists (select 1 from public.ans_lotes where id = p_lote and item_id = p_item and unidade_id = p_unidade and saldo >= p_qtd) then raise exception 'Esse lote não tem essa quantidade.'; end if;
  perform set_config('ans.razao', p_razao, true); perform set_config('ans.obs', coalesce(btrim(p_obs), ''), true); perform set_config('ans.lote', coalesce(p_lote::text, ''), true);
  perform public.ans_mover_estoque(p_item, p_unidade, 'perda', p_qtd, left(ans_privado.razao_nome(p_razao) || coalesce(': ' || nullif(btrim(p_obs), ''), ''), 200));
  perform set_config('ans.razao', '', true); perform set_config('ans.obs', '', true); perform set_config('ans.lote', '', true);
end $$;
-- p_unidade nula = todas as unidades que a pessoa enxerga
create function public.ans_perdas_mes(p_espaco uuid, p_unidade uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; i0 timestamptz := (p_ini - interval '1 month')::timestamp at time zone 'America/Sao_Paulo'; r jsonb;
begin
  perform ans_privado.exige_estoque(p_espaco);
  if not ans_privado.acao(p_espaco, 'custo') then raise exception 'O seu cargo não permite ver custo e lucro.'; end if; -- acao: 11-admin -- as perdas são contadas pelo custo
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 400 then raise exception 'Confira o período.'; end if;
  if p_unidade is not null then perform ans_privado.exige_unidade(p_espaco, p_unidade); end if;
  with un as (select u.id from public.ans_unidades u where u.espaco = p_espaco and ans_privado.na_unidade(p_espaco, u.id) and (p_unidade is null or u.id = p_unidade)),
  pd as (select p.* from public.ans_perdas p where p.espaco = p_espaco and p.criado >= i and p.criado < f and p.unidade_id in (select id from un)),
  so as (select coalesce(sum(m.qtd * it.custo), 0) v, count(*) n from public.ans_movimentos m join public.ans_itens it on it.id = m.item_id where m.espaco = p_espaco and m.tipo = 'ajuste' and m.qtd > 0 and m.criado >= i and m.criado < f and m.unidade_id in (select id from un))
  select jsonb_build_object('total', coalesce((select sum(valor) from pd), 0), 'n', (select count(*) from pd),
    'antes', coalesce((select sum(p.valor) from public.ans_perdas p where p.espaco = p_espaco and p.criado >= i0 and p.criado < i and p.unidade_id in (select id from un) and p_fim - p_ini <= 31), 0),
    'sobras', (select round(v, 2) from so), 'sobras_n', (select n from so),
    'razoes', coalesce((select jsonb_agg(x order by x.valor desc) from (select razao, sum(valor) valor, sum(qtd) qtd, count(*) n from pd group by 1) x), '[]'),
    'linhas', coalesce((select jsonb_agg(x order by x.criado desc) from (select id, criado, unidade_id, item_id, razao, qtd, custo, valor, origem, obs, criado_por, transferencia_id from pd order by criado desc limit 500) x), '[]')) into r;
  -- por produto, com os motivos de cada um
  r := r || jsonb_build_object('produtos', coalesce((select jsonb_agg(x order by x.valor desc) from (
    select p.item_id, sum(p.valor) valor, sum(p.qtd) qtd, (select jsonb_object_agg(z.razao, z.v) from (select q.razao, sum(q.valor) v from public.ans_perdas q where q.item_id = p.item_id and q.espaco = p_espaco and q.criado >= i and q.criado < f and q.unidade_id in (select u.id from public.ans_unidades u where u.espaco = p_espaco and ans_privado.na_unidade(p_espaco, u.id) and (p_unidade is null or u.id = p_unidade)) group by 1) z) razoes
    from public.ans_perdas p where p.espaco = p_espaco and p.criado >= i and p.criado < f and p.unidade_id in (select u.id from public.ans_unidades u where u.espaco = p_espaco and ans_privado.na_unidade(p_espaco, u.id) and (p_unidade is null or u.id = p_unidade))
    group by p.item_id order by 2 desc limit 100) x), '[]'));
  return r;
end $$;

-- ------------------------------------------------------------ E4: vencendo e rastreio do lote
create function public.ans_vencendo(p_espaco uuid, p_unidade uuid, p_dias int) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje(); r jsonb; vc boolean := ans_privado.acao(p_espaco, 'custo'); -- acao: 11-admin. Sem ver custo: sai sem custo e sem valor
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'estoque') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'estoque'); perform ans_privado.exige_unidade(p_espaco, p_unidade);
  with lt as (select l.*, case when vc then coalesce(nullif(l.custo, 0), i.custo) end cu, row_number() over (partition by l.item_id order by l.validade nulls last, l.criado) ordem, count(*) over (partition by l.item_id) lotes
    from public.ans_lotes l join public.ans_itens i on i.id = l.item_id where l.espaco = p_espaco and l.unidade_id = p_unidade and l.saldo > 0)
  select jsonb_build_object('hoje', h,
    'faixas', (select jsonb_build_object(
      'vencido', jsonb_build_object('n', count(*) filter (where validade < h), 'qtd', coalesce(sum(saldo) filter (where validade < h), 0), 'valor', case when vc then coalesce(round(sum(saldo * cu) filter (where validade < h), 2), 0) end),
      'd30', jsonb_build_object('n', count(*) filter (where validade between h and h + 30), 'qtd', coalesce(sum(saldo) filter (where validade between h and h + 30), 0), 'valor', case when vc then coalesce(round(sum(saldo * cu) filter (where validade between h and h + 30), 2), 0) end),
      'd60', jsonb_build_object('n', count(*) filter (where validade between h and h + 60), 'qtd', coalesce(sum(saldo) filter (where validade between h and h + 60), 0), 'valor', case when vc then coalesce(round(sum(saldo * cu) filter (where validade between h and h + 60), 2), 0) end),
      'd90', jsonb_build_object('n', count(*) filter (where validade between h and h + 90), 'qtd', coalesce(sum(saldo) filter (where validade between h and h + 90), 0), 'valor', case when vc then coalesce(round(sum(saldo * cu) filter (where validade between h and h + 90), 2), 0) end),
      'todos', jsonb_build_object('n', count(*), 'qtd', coalesce(sum(saldo), 0), 'valor', case when vc then coalesce(round(sum(saldo * cu), 2), 0) end)) from lt),
    'lotes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'item_id', item_id, 'lote', lote, 'validade', validade, 'saldo', saldo, 'entrou', entrou, 'custo', cu, 'valor', round(saldo * cu, 2), 'fornecedor', fornecedor, 'criado', criado, 'primeiro', ordem = 1 and lotes > 1) order by validade nulls last, criado)
      from (select * from lt where p_dias is null or validade <= h + p_dias order by validade nulls last, criado limit 1000) z), '[]')) into r;
  return r;
end $$;
create function public.ans_lote(p_lote uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare l public.ans_lotes; r jsonb;
begin
  select * into l from public.ans_lotes where id = p_lote; if not found or not nexo_privado.sou_membro(l.espaco) or not ans_privado.pode(l.espaco, 'estoque') or not ans_privado.na_unidade(l.espaco, l.unidade_id) then raise exception 'Lote não encontrado.'; end if;
  select jsonb_build_object('lote', to_jsonb(l) - case when ans_privado.acao(l.espaco, 'custo') then '' else 'custo' end, 'saidas', coalesce((select jsonb_agg(x order by x.criado desc) from (
    select s.criado, s.tipo, s.qtd, p.numero, case when ans_privado.pode(l.espaco, 'vertudo') then c.nome end cliente, case when ans_privado.vejo_pedido(p.id) then p.id end pedido_id, m.motivo
    from public.ans_lote_saidas s left join public.ans_pedidos p on p.id = s.pedido_id left join public.ans_clientes c on c.id = p.cliente_id left join public.ans_movimentos m on m.id = s.movimento_id
    where s.lote_id = l.id order by s.criado desc limit 300) x), '[]')) into r;
  return r;
end $$;

-- ------------------------------------------------------------ E5: transferência entre unidades
create function public.ans_transferir(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare o uuid := nullif(p ->> 'origem', '')::uuid; d uuid := nullif(p ->> 'destino', '')::uuid; x jsonb; its jsonb := '[]'; it public.ans_itens; q numeric; mv uuid; num int; nm text; r uuid; tem numeric; ids uuid[] := '{}';
begin
  perform ans_privado.exige(p_espaco, 'estoque'); perform ans_privado.exige_plano(p_espaco, 'unidades');
  if o is null or d is null or o = d then raise exception 'Escolha a unidade que vai receber.'; end if;
  perform ans_privado.exige_unidade(p_espaco, o);
  if not exists (select 1 from public.ans_unidades where id = o and espaco = p_espaco) or not exists (select 1 from public.ans_unidades where id = d and espaco = p_espaco and ativa) then raise exception 'Unidade não encontrada.'; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') not between 1 and 200 then raise exception 'Coloque de 1 a 200 produtos.'; end if;
  perform pg_advisory_xact_lock(hashtext('transf' || p_espaco::text));
  num := coalesce((select max(numero) from public.ans_transferencias where espaco = p_espaco), 0) + 1; nm := (select nome from public.ans_unidades where id = d);
  for x in select * from jsonb_array_elements(p -> 'itens') loop
    select * into it from public.ans_itens where id = nullif(x ->> 'item_id', '')::uuid and espaco = p_espaco;
    if not found or it.tipo <> 'produto' then raise exception 'Produto não encontrado.'; end if;
    if it.id = any (ids) then raise exception 'O produto % está repetido na lista.', it.nome; end if; ids := ids || it.id;
    q := (x ->> 'qtd')::numeric; if q is null or q <= 0 then raise exception 'Confira a quantidade de %.', it.nome; end if;
    select qtd into tem from public.ans_saldos where item_id = it.id and unidade_id = o for update;
    if coalesce(tem, 0) < q then raise exception 'Não tem % suficiente para enviar: tem %.', it.nome, trim_scale(coalesce(tem, 0)); end if;
    mv := ans_privado.mexe_id(p_espaco, it.id, o, -q, 'transferencia', 'Enviado para ' || nm || ' (transferência ' || num || ')');
    its := its || jsonb_build_array(jsonb_build_object('item_id', it.id, 'qtd', q, 'custo', it.custo, 'lotes', coalesce((select jsonb_agg(jsonb_build_object('lote', l.lote, 'validade', l.validade, 'custo', l.custo, 'fornecedor', l.fornecedor, 'qtd', s.qtd) order by l.validade nulls last, l.criado) from public.ans_lote_saidas s join public.ans_lotes l on l.id = s.lote_id where s.movimento_id = mv), '[]')));
  end loop;
  insert into public.ans_transferencias (espaco, numero, origem, destino, itens, obs) values (p_espaco, num, o, d, its, nullif(left(btrim(p ->> 'obs'), 300), '')) returning id into r;
  return r;
end $$;
-- lotes que viajaram: recriados na unidade que recebe, até a quantidade que chegou
create function ans_privado.recria_lotes(e uuid, it uuid, u uuid, lts jsonb, q numeric) returns void language plpgsql security definer set search_path = '' as $$
declare l jsonb; a numeric; resta numeric := q;
begin
  for l in select * from jsonb_array_elements(coalesce(lts, '[]')) loop
    exit when resta <= 0; a := least(resta, (l ->> 'qtd')::numeric); continue when a <= 0;
    insert into public.ans_lotes (espaco, item_id, unidade_id, lote, validade, entrou, saldo, custo, fornecedor, origem) values (e, it, u, l ->> 'lote', nullif(l ->> 'validade', '')::date, a, a, coalesce((l ->> 'custo')::numeric, 0), l ->> 'fornecedor', 'transferencia');
    resta := resta - a;
  end loop;
end $$;
create function public.ans_receber_transferencia(p_transf uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare tr public.ans_transferencias; x jsonb; y jsonb; it uuid; q numeric; ch numeric; ra text; nm text; rec jsonb := '[]'; fv numeric := 0; dif int := 0; mv uuid;
begin
  select * into tr from public.ans_transferencias where id = p_transf for update; if not found or not nexo_privado.sou_membro(tr.espaco) then raise exception 'Transferência não encontrada.'; end if;
  perform ans_privado.exige(tr.espaco, 'estoque'); perform ans_privado.exige_plano(tr.espaco, 'unidades');
  if not ans_privado.na_unidade(tr.espaco, tr.destino) then raise exception 'Quem confirma a chegada é a unidade que recebe.'; end if;
  if tr.etapa <> 'caminho' then raise exception 'Esta transferência já foi encerrada.'; end if;
  nm := (select nome from public.ans_unidades where id = tr.origem);
  for x in select * from jsonb_array_elements(tr.itens) loop
    it := (x ->> 'item_id')::uuid; q := (x ->> 'qtd')::numeric;
    select z into y from jsonb_array_elements(coalesce(p -> 'itens', '[]')) z where z ->> 'item_id' = it::text limit 1;
    ch := coalesce(nullif(y ->> 'qtd', '')::numeric, q); ra := nullif(y ->> 'razao', '');
    if ch < 0 then raise exception 'Confira a quantidade que chegou.'; end if;
    if ch > q then raise exception 'Chegou mais do que saiu da outra unidade. Confira, ou lance a sobra numa contagem.'; end if;
    if ra is not null and ra not in ('perda','quebra','vencido','furto','uso_interno','erro_contagem') then raise exception 'Motivo inválido.'; end if;
    if ch > 0 then
      mv := ans_privado.mexe_id(tr.espaco, it, tr.destino, ch, 'transferencia', 'Recebido de ' || nm || ' (transferência ' || tr.numero || ')');
      perform ans_privado.recria_lotes(tr.espaco, it, tr.destino, x -> 'lotes', ch);
    end if;
    if ch < q then
      insert into public.ans_perdas (espaco, unidade_id, item_id, razao, qtd, custo, valor, origem, obs, transferencia_id) values (tr.espaco, tr.origem, it, coalesce(ra, 'perda'), q - ch, coalesce((x ->> 'custo')::numeric, 0), round((q - ch) * coalesce((x ->> 'custo')::numeric, 0), 2), 'transferencia', left('Faltou na transferência ' || tr.numero, 200), tr.id);
      fv := fv + round((q - ch) * coalesce((x ->> 'custo')::numeric, 0), 2);
    end if;
    if ch <> q then dif := dif + 1; end if;
    rec := rec || jsonb_build_array(jsonb_build_object('item_id', it, 'enviado', q, 'chegou', ch, 'razao', case when ch < q then coalesce(ra, 'perda') end));
  end loop;
  update public.ans_transferencias set etapa = 'recebida', recebidos = rec, recebido_por = auth.uid(), recebido_em = now(), obs_chegada = nullif(left(btrim(p ->> 'obs'), 300), ''), falta_valor = fv where id = tr.id;
  return jsonb_build_object('diferentes', dif, 'falta_valor', fv);
end $$;
create function public.ans_cancelar_transferencia(p_transf uuid) returns void language plpgsql security definer set search_path = '' as $$
declare tr public.ans_transferencias; x jsonb;
begin
  select * into tr from public.ans_transferencias where id = p_transf for update; if not found or not nexo_privado.sou_membro(tr.espaco) then raise exception 'Transferência não encontrada.'; end if;
  perform ans_privado.exige(tr.espaco, 'estoque');
  if not ans_privado.na_unidade(tr.espaco, tr.origem) then raise exception 'Quem cancela é a unidade que enviou.'; end if;
  if tr.etapa <> 'caminho' then raise exception 'Esta transferência já foi encerrada.'; end if;
  for x in select * from jsonb_array_elements(tr.itens) loop
    perform ans_privado.mexe_id(tr.espaco, (x ->> 'item_id')::uuid, tr.origem, (x ->> 'qtd')::numeric, 'transferencia', 'Transferência ' || tr.numero || ' cancelada: voltou');
    perform ans_privado.recria_lotes(tr.espaco, (x ->> 'item_id')::uuid, tr.origem, x -> 'lotes', (x ->> 'qtd')::numeric);
  end loop;
  update public.ans_transferencias set etapa = 'cancelada', recebido_por = auth.uid(), recebido_em = now() where id = tr.id;
end $$;
create function public.ans_transferencias(p_espaco uuid, p_unidade uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'estoque') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'unidades'); perform ans_privado.exige_unidade(p_espaco, p_unidade);
  return jsonb_build_object(
    'unidades', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome) order by u.criado) from public.ans_unidades u where u.espaco = p_espaco and u.ativa), '[]'),
    'lista', coalesce((select jsonb_agg(to_jsonb(x) order by x.etapa <> 'caminho', x.enviado_em desc) from (
      select t.id, t.numero, t.origem, t.destino, t.etapa, case when ans_privado.acao(p_espaco, 'custo') then t.itens else (select coalesce(jsonb_agg((i - 'custo') || case when jsonb_typeof(i -> 'lotes') = 'array' then jsonb_build_object('lotes', (select coalesce(jsonb_agg(l - 'custo'), '[]') from jsonb_array_elements(i -> 'lotes') l)) else '{}' end), '[]') from jsonb_array_elements(t.itens) i) end as itens, t.recebidos, t.obs, t.obs_chegada, t.enviado_por, t.enviado_em, t.recebido_por, t.recebido_em, case when ans_privado.acao(p_espaco, 'custo') then t.falta_valor end as falta_valor
      from public.ans_transferencias t where t.espaco = p_espaco and (t.origem = p_unidade or t.destino = p_unidade) and (t.etapa = 'caminho' or t.enviado_em > now() - interval '120 days') order by t.enviado_em desc limit 300) x), '[]'));
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_custo_produto','ans_custos_mudaram','ans_corrigir_custo','ans_custo_conferido','ans_revisar_estoque','ans_dispensar','ans_baixar_perda','ans_perdas_mes','ans_vencendo','ans_lote','ans_transferir','ans_receber_transferencia','ans_cancelar_transferencia','ans_transferencias'))
       or (ns.nspname = 'ans_privado' and p.proname in ('razao_nome','registra_custo','mexe_id','mov_estoque','exige_estoque','recria_lotes')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
