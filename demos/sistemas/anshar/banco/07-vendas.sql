-- Anshar · funções novas de Vendas (21/12/2026). Rodar depois do 06. Manter igual em banco/ e app/banco/.
-- R51 troca e devolução · R53 limite de crédito e fiado · R54 tabela de preço · R56 comanda (pré-venda) · R58 vendas item por item.
-- Não troca nenhuma função antiga: tudo entra por funções novas e por gatilhos (preço da tabela, liberação do desconto, aviso de fiado).

-- o que fazer quando vende a prazo para quem passou do limite ou tem conta vencida
alter table public.ans_config add column fiado text not null default 'avisa' check (fiado in ('livre','avisa','bloqueia'));

-- ------------------------------------------------------------ tabelas
-- R54: tabela de preço. "padrao" é a faixa por quantidade que vale para todos os clientes; as outras valem para o grupo ou para o cliente escolhido.
create table public.ans_tabelas_preco (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 60), grupo text check (char_length(grupo) <= 40), padrao boolean not null default false, criado timestamptz not null default now());
create unique index ans_tabpreco_nome on public.ans_tabelas_preco (espaco, lower(nome));
create unique index ans_tabpreco_padrao on public.ans_tabelas_preco (espaco) where padrao;
create unique index ans_tabpreco_grupo on public.ans_tabelas_preco (espaco, lower(grupo)) where grupo is not null;
create table public.ans_precos_tabela (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, tabela_id uuid not null references public.ans_tabelas_preco(id) on delete cascade,
  item_id uuid not null references public.ans_itens(id) on delete cascade, a_partir numeric(12,3) not null default 1 check (a_partir > 0), preco numeric(12,2) not null check (preco >= 0), atualizado timestamptz not null default now(), unique (tabela_id, item_id, a_partir));
create index ans_precos_item on public.ans_precos_tabela (item_id);
create index ans_precos_espaco on public.ans_precos_tabela (espaco);
-- R53 e R54: condição de venda de cada cliente (limite de crédito e tabela). Só a gestão muda, pela função.
create table public.ans_cliente_venda (cliente_id uuid primary key references public.ans_clientes(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  limite numeric(12,2) check (limite >= 0), tabela_id uuid references public.ans_tabelas_preco(id) on delete set null, por uuid, atualizado timestamptz not null default now());
create index ans_cliven_espaco on public.ans_cliente_venda (espaco);
create index ans_cliven_tabela on public.ans_cliente_venda (tabela_id);
-- R51: crédito do cliente. Saldo = soma dos movimentos (entra na devolução, sai quando usa)
create table public.ans_credito_mov (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, cliente_id uuid not null references public.ans_clientes(id) on delete cascade,
  valor numeric(12,2) not null check (valor <> 0), motivo text not null check (char_length(motivo) between 1 and 200), devolucao_id uuid, pedido_id uuid references public.ans_pedidos(id), criado_por uuid default auth.uid(), criado timestamptz not null default now());
create index ans_credmov_cliente on public.ans_credito_mov (cliente_id, criado desc);
create index ans_credmov_espaco on public.ans_credito_mov (espaco);
create index ans_credmov_pedido on public.ans_credito_mov (pedido_id) where pedido_id is not null;
-- R51: troca e devolução. A venda original nunca é cancelada: a devolução fica ao lado dela
create table public.ans_devolucoes (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id),
  pedido_id uuid not null references public.ans_pedidos(id), cliente_id uuid references public.ans_clientes(id) on delete set null, destino text not null check (destino in ('dinheiro','credito','troca')),
  valor numeric(12,2) not null check (valor > 0), abatido numeric(12,2) not null default 0, dinheiro numeric(12,2) not null default 0, credito numeric(12,2) not null default 0, forma text, novo_pedido_id uuid references public.ans_pedidos(id),
  motivo text check (char_length(motivo) <= 200), criado_por uuid default auth.uid(), criado timestamptz not null default now());
create index ans_devol_pedido on public.ans_devolucoes (pedido_id);
create index ans_devol_espaco on public.ans_devolucoes (espaco, criado desc);
create index ans_devol_cliente on public.ans_devolucoes (cliente_id) where cliente_id is not null;
create index ans_devol_unidade on public.ans_devolucoes (unidade_id);
create index ans_devol_novo on public.ans_devolucoes (novo_pedido_id) where novo_pedido_id is not null;
create table public.ans_devolucao_itens (id uuid primary key default gen_random_uuid(), espaco uuid not null, devolucao_id uuid not null references public.ans_devolucoes(id) on delete cascade,
  pedido_item_id uuid not null references public.ans_pedido_itens(id), item_id uuid references public.ans_itens(id) on delete set null, descricao text not null check (char_length(descricao) between 1 and 200),
  qtd numeric(12,3) not null check (qtd > 0), valor numeric(12,2) not null check (valor >= 0), defeito boolean not null default false);
create index ans_devitem_dev on public.ans_devolucao_itens (devolucao_id);
create index ans_devitem_pi on public.ans_devolucao_itens (pedido_item_id);
-- R56: comanda. O vendedor monta, o caixa abre pelo número e cobra com o preço de agora
create table public.ans_comandas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id),
  numero int not null, cliente_id uuid references public.ans_clientes(id) on delete set null, vendedor uuid,
  itens jsonb not null check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) between 1 and 200), total numeric(12,2) not null default 0, obs text check (char_length(obs) <= 200),
  criado_por uuid default auth.uid(), criado timestamptz not null default now(), atualizado timestamptz not null default now(), cobrada_em timestamptz, cobrada_por uuid, pedido_id uuid references public.ans_pedidos(id),
  cancelada_em timestamptz, motivo text check (char_length(motivo) <= 200), unique (espaco, numero));
create index ans_comandas_abertas on public.ans_comandas (unidade_id, criado) where cobrada_em is null and cancelada_em is null;
create index ans_comandas_pedido on public.ans_comandas (pedido_id) where pedido_id is not null;
create index ans_comandas_cliente on public.ans_comandas (cliente_id) where cliente_id is not null;
-- R58: filtros salvos de cada pessoa
create table public.ans_filtros_salvos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, usuario uuid not null default auth.uid(),
  tela text not null check (char_length(tela) between 1 and 30), nome text not null check (char_length(btrim(nome)) between 1 and 60), filtro jsonb not null check (jsonb_typeof(filtro) = 'object' and char_length(filtro::text) <= 2000), criado timestamptz not null default now());
create index ans_filtros_dono on public.ans_filtros_salvos (espaco, usuario, tela);

do $$ declare t text; begin
  foreach t in array array['tabelas_preco','precos_tabela','cliente_venda','credito_mov','devolucoes','devolucao_itens','comandas','filtros_salvos'] loop
    execute format('alter table public.ans_%s enable row level security', t); execute format('revoke all on public.ans_%s from public, anon, authenticated', t); end loop;
  foreach t in array array['precos_tabela','cliente_venda','credito_mov','devolucoes','comandas'] loop execute format('create trigger mesmo_espaco before insert or update on public.ans_%s for each row execute function ans_privado.mesmo_espaco()', t); end loop;
  foreach t in array array['tabelas_preco','cliente_venda','devolucoes'] loop execute format('create trigger anota after insert or update or delete on public.ans_%s for each row execute function ans_privado.anota()', t); end loop;
end $$;
create trigger toca before update on public.ans_precos_tabela for each row execute function ans_privado.toca();
create trigger toca before update on public.ans_comandas for each row execute function ans_privado.toca();
grant select on public.ans_tabelas_preco, public.ans_precos_tabela, public.ans_cliente_venda, public.ans_credito_mov, public.ans_devolucoes, public.ans_devolucao_itens, public.ans_comandas to authenticated;
grant select, delete, insert (espaco, tela, nome, filtro) on public.ans_filtros_salvos to authenticated;
create policy le on public.ans_tabelas_preco for select to authenticated using (espaco in (select ans_privado.meus('membro')));
create policy le on public.ans_precos_tabela for select to authenticated using (espaco in (select ans_privado.meus('membro')));
create policy le on public.ans_cliente_venda for select to authenticated using (espaco in (select ans_privado.meus('vender')) or espaco in (select ans_privado.meus('financeiro')));
create policy le on public.ans_credito_mov for select to authenticated using (espaco in (select ans_privado.meus('receber')));
create policy le on public.ans_devolucoes for select to authenticated using (espaco in (select ans_privado.meus('receber')) and unidade_id in (select ans_privado.minhas_unidades()));
create policy le on public.ans_devolucao_itens for select to authenticated using (exists (select 1 from public.ans_devolucoes d where d.id = ans_devolucao_itens.devolucao_id));
create policy le on public.ans_comandas for select to authenticated using ((espaco in (select ans_privado.meus('vender')) or espaco in (select ans_privado.meus('receber'))) and unidade_id in (select ans_privado.minhas_unidades()));
create policy le on public.ans_filtros_salvos for select to authenticated using (usuario = (select auth.uid()) and espaco in (select ans_privado.meus('membro')));
create policy cria on public.ans_filtros_salvos for insert to authenticated with check (usuario = (select auth.uid()) and ans_privado.grava(espaco) and espaco in (select ans_privado.meus('membro')));
create function ans_privado.vd_filtro() returns trigger language plpgsql security definer set search_path = '' as $$
begin if (select count(*) from public.ans_filtros_salvos f where f.espaco = new.espaco and f.usuario = new.usuario) >= 40 then raise exception 'São até 40 filtros salvos por pessoa. Apague algum antes.'; end if; return new; end $$;
create trigger vd_filtro before insert on public.ans_filtros_salvos for each row execute function ans_privado.vd_filtro();
create policy apaga on public.ans_filtros_salvos for delete to authenticated using (usuario = (select auth.uid()));

-- ------------------------------------------------------------ ajudantes
create function ans_privado.vd_reais(n numeric) returns text language sql immutable set search_path = '' as $$ select 'R$ ' || replace(to_char(coalesce(n, 0), 'FM999999999990.00'), '.', ',') $$;
-- tabela do cliente: a escolhida na ficha; sem ela, a do grupo dele
create function ans_privado.vd_tabela(e uuid, cli uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select case when cli is null then null else coalesce((select v.tabela_id from public.ans_cliente_venda v where v.cliente_id = cli and v.espaco = e),
    (select t.id from public.ans_tabelas_preco t join public.ans_clientes c on c.id = cli and c.espaco = e and lower(btrim(c.grupo)) = lower(btrim(t.grupo)) where t.espaco = e and not t.padrao limit 1)) end $$;
-- preço de um item para um cliente e uma quantidade. Vale o menor entre o da tabela do cliente (ou o do cadastro) e o da faixa por quantidade de todos
create function ans_privado.vd_preco(e uuid, cli uuid, it uuid, q numeric) returns numeric language plpgsql stable security definer set search_path = '' as $$
declare cad numeric; t uuid; pt numeric; pp numeric;
begin
  select preco into cad from public.ans_itens where id = it and espaco = e; if not found then return null; end if;
  if not ans_privado.tem(e, 'estoque') then return cad; end if;
  t := ans_privado.vd_tabela(e, cli);
  if t is not null then select x.preco into pt from public.ans_precos_tabela x where x.tabela_id = t and x.item_id = it and x.a_partir <= coalesce(q, 1) order by x.a_partir desc limit 1; end if;
  select x.preco into pp from public.ans_precos_tabela x join public.ans_tabelas_preco y on y.id = x.tabela_id and y.padrao and y.espaco = e where x.item_id = it and x.a_partir <= coalesce(q, 1) order by x.a_partir desc limit 1;
  return least(coalesce(pt, cad), coalesce(pp, pt, cad));
end $$;
create function ans_privado.vd_credito(cli uuid) returns numeric language sql stable security definer set search_path = '' as $$ select coalesce(sum(valor), 0) from public.ans_credito_mov where cliente_id = cli $$;
-- usa o crédito do cliente num pedido: o pedido fica pago nessa parte, sem entrar dinheiro novo no caixa (ele já entrou na venda devolvida)
create function ans_privado.vd_usa_credito(p uuid, val numeric) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; aberto numeric; s numeric;
begin
  select * into v from public.ans_pedidos where id = p for update;
  if v.cliente_id is null then raise exception 'Para usar crédito, escolha o cliente.'; end if;
  val := round(val, 2); if val is null or val <= 0 then raise exception 'Digite quanto do crédito usar.'; end if;
  perform pg_advisory_xact_lock(hashtext('credito' || v.cliente_id::text));
  s := ans_privado.vd_credito(v.cliente_id); if val > s then raise exception 'O cliente tem só % de crédito.', ans_privado.vd_reais(s); end if;
  select coalesce(sum(valor), 0) into aberto from public.ans_lancamentos where pedido_id = v.id and tipo = 'entrada' and pago_em is null;
  if val > v.total - v.pago - aberto then raise exception 'O crédito passa do que falta pagar neste pedido.'; end if;
  insert into public.ans_credito_mov (espaco, cliente_id, valor, motivo, pedido_id) values (v.espaco, v.cliente_id, -val, 'Usado no pedido ' || v.numero, v.id);
  update public.ans_pedidos set pago = pago + val where id = v.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Usou ' || ans_privado.vd_reais(val) || ' do crédito do cliente');
end $$;

-- ------------------------------------------------------------ gatilhos
-- itens do pedido entraram: o pedido confere a tabela de preço na gravação dele (aí o cliente já está escolhido)
create function ans_privado.vd_item() returns trigger language plpgsql security definer set search_path = '' as $$ begin perform set_config('ans.vd_itens', new.pedido_id::text, true); return null; end $$;
create trigger vd_item after insert on public.ans_pedido_itens for each row execute function ans_privado.vd_item();
create function ans_privado.vd_pedido() returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; alvo numeric; cad numeric; t uuid; pd uuid; mudou boolean := false; s numeric; aberto numeric; reb numeric := 0; ef numeric; mx numeric;
begin
  -- R51: venda com troca ou devolução não reabre (o estoque e o dinheiro já voltaram)
  if old.etapa = 'concluido' and new.etapa <> 'concluido' and exists (select 1 from public.ans_devolucoes d where d.pedido_id = new.id) then raise exception 'Esta venda tem troca ou devolução registrada e não pode ser reaberta. Faça um pedido novo.'; end if;
  if not ans_privado.tem(new.espaco, 'estoque') then return new; end if;
  -- R54: pedido de venda (não o balcão, que já chega com o preço certo) ganha o preço da tabela do cliente e da quantidade
  if new.tipo <> 'balcao' and new.etapa not in ('concluido','cancelado') and current_setting('ans.vd_itens', true) = new.id::text then
    perform set_config('ans.vd_itens', '', true);
    t := ans_privado.vd_tabela(new.espaco, new.cliente_id); select id into pd from public.ans_tabelas_preco where espaco = new.espaco and padrao;
    for r in select pi.id, pi.item_id, pi.qtd, pi.preco from public.ans_pedido_itens pi where pi.pedido_id = new.id and pi.item_id is not null loop
      alvo := ans_privado.vd_preco(new.espaco, new.cliente_id, r.item_id, r.qtd);
      if alvo is null or alvo = r.preco then continue; end if;
      select preco into cad from public.ans_itens where id = r.item_id;
      -- só troca o preço que veio do cadastro ou de uma tabela: preço digitado à mão fica
      if r.preco = cad or exists (select 1 from public.ans_precos_tabela x where x.item_id = r.item_id and x.preco = r.preco and x.tabela_id in (t, pd)) then
        update public.ans_pedido_itens set preco = alvo where id = r.id; mudou := true; end if;
    end loop;
    if mudou then
      select coalesce(sum(round(qtd * preco, 2)), 0) into s from public.ans_pedido_itens where pedido_id = new.id;
      new.subtotal := s; new.desconto := least(new.desconto, s); new.total := s - new.desconto;
      select coalesce(sum(valor), 0) into aberto from public.ans_lancamentos where pedido_id = new.id and tipo = 'entrada' and pago_em is null;
      if new.total < new.pago + aberto then raise exception 'Com o preço da tabela do cliente, o total fica menor que o já pago ou combinado. Ajuste o pagamento antes.'; end if;
    end if;
  end if;
  -- R54: preço da tabela não conta como desconto para a liberação do gerente
  if new.trava = 'desconto' and new.subtotal > 0 then
    select coalesce(sum(greatest(coalesce(ans_privado.vd_preco(new.espaco, new.cliente_id, pi.item_id, pi.qtd), pi.preco) - pi.preco, 0) * pi.qtd), 0) into reb from public.ans_pedido_itens pi where pi.pedido_id = new.id and pi.item_id is not null;
    select desconto_max into mx from public.ans_config where espaco = new.espaco;
    ef := (new.desconto + reb) * 100 / (new.subtotal + reb);
    if ef <= mx then new.trava := null; end if;
  end if;
  return new;
end $$;
create trigger vd_pedido before update on public.ans_pedidos for each row execute function ans_privado.vd_pedido();

-- R53: conta a prazo de cliente acima do limite ou com conta vencida: a empresa escolhe se avisa (fica anotado no pedido) ou trava (só a gestão passa)
create function ans_privado.vd_fiado() returns trigger language plpgsql security definer set search_path = '' as $$
declare r text; lim numeric; ab numeric; ven date; msg text;
begin
  if new.tipo <> 'entrada' or new.pago_em is not null or new.pedido_id is null or new.cliente_id is null or new.estorno_de is not null then return new; end if;
  select fiado into r from public.ans_config where espaco = new.espaco; if r is null or r = 'livre' then return new; end if;
  select limite into lim from public.ans_cliente_venda where cliente_id = new.cliente_id;
  select coalesce(sum(valor), 0), min(vencimento) filter (where vencimento < ans_privado.hoje()) into ab, ven from public.ans_lancamentos where cliente_id = new.cliente_id and tipo = 'entrada' and pago_em is null and estorno_de is null;
  if ven is not null then msg := 'tem conta vencida desde ' || to_char(ven, 'DD/MM/YYYY');
  elsif lim is not null and ab + new.valor > lim then msg := 'passa do limite de crédito: limite de ' || ans_privado.vd_reais(lim) || ', já deve ' || ans_privado.vd_reais(ab); end if;
  if msg is null then return new; end if;
  if r = 'bloqueia' and not ans_privado.pode(new.espaco, 'gestao') then raise exception 'Venda a prazo travada: o cliente %. Receba à vista ou peça para o gerente fazer a venda.', msg; end if;
  if not exists (select 1 from public.ans_notas n where n.pedido_id = new.pedido_id and n.tipo = 'evento' and n.texto like 'Venda a prazo com aviso%') then
    insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (new.espaco, new.pedido_id, 'evento', left('Venda a prazo com aviso: o cliente ' || msg, 2000)); end if;
  return new;
end $$;
create trigger vd_fiado before insert on public.ans_lancamentos for each row execute function ans_privado.vd_fiado();

-- cliente com crédito sobrando não some (nem ao juntar cadastros): o dinheiro dele ficaria perdido
create function ans_privado.vd_cliente_some() returns trigger language plpgsql security definer set search_path = '' as $$
declare s numeric := ans_privado.vd_credito(old.id);
begin if s <> 0 then raise exception '% tem % de crédito. Use o crédito antes de apagar ou juntar este cadastro.', old.nome, ans_privado.vd_reais(s); end if; return old; end $$;
create trigger vd_cliente_some before delete on public.ans_clientes for each row execute function ans_privado.vd_cliente_some();

-- ------------------------------------------------------------ R54 tabela de preço
create function public.ans_salvar_tabela(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid; g text := nullif(btrim(p ->> 'grupo'), '');
begin
  perform ans_privado.exige(p_espaco, 'estoque'); perform ans_privado.exige_plano(p_espaco, 'estoque');
  if char_length(btrim(coalesce(p ->> 'nome', ''))) not between 1 and 60 then raise exception 'Dê um nome de até 60 letras para a tabela.'; end if;
  if nullif(p ->> 'id', '') is null then
    if (select count(*) from public.ans_tabelas_preco where espaco = p_espaco) >= 30 then raise exception 'São até 30 tabelas por empresa.'; end if;
    insert into public.ans_tabelas_preco (espaco, nome, grupo) values (p_espaco, btrim(p ->> 'nome'), g) returning id into r;
  else
    update public.ans_tabelas_preco set nome = btrim(p ->> 'nome'), grupo = case when padrao then null else g end where id = (p ->> 'id')::uuid and espaco = p_espaco returning id into r;
    if r is null then raise exception 'Tabela não encontrada.'; end if;
  end if;
  return r;
end $$;
create function public.ans_tabela_padrao(p_espaco uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  select id into r from public.ans_tabelas_preco where espaco = p_espaco and padrao; if r is not null then return r; end if;
  perform ans_privado.exige(p_espaco, 'estoque'); perform ans_privado.exige_plano(p_espaco, 'estoque');
  insert into public.ans_tabelas_preco (espaco, nome, padrao) values (p_espaco, 'Todos os clientes', true) on conflict do nothing returning id into r;
  return coalesce(r, (select id from public.ans_tabelas_preco where espaco = p_espaco and padrao));
end $$;
create function public.ans_apagar_tabela(p_tabela uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t public.ans_tabelas_preco;
begin
  select * into t from public.ans_tabelas_preco where id = p_tabela; if not found or not nexo_privado.sou_membro(t.espaco) then raise exception 'Tabela não encontrada.'; end if;
  perform ans_privado.exige(t.espaco, 'estoque'); perform ans_privado.exige_plano(t.espaco, 'estoque');
  delete from public.ans_tabelas_preco where id = t.id;
end $$;
-- preços de um produto numa tabela: [{a_partir, preco}], a lista nova troca a antiga
create function public.ans_definir_precos(p_tabela uuid, p_item uuid, p_faixas jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare t public.ans_tabelas_preco; x jsonb; n int := 0;
begin
  select * into t from public.ans_tabelas_preco where id = p_tabela; if not found or not nexo_privado.sou_membro(t.espaco) then raise exception 'Tabela não encontrada.'; end if;
  perform ans_privado.exige(t.espaco, 'estoque'); perform ans_privado.exige_plano(t.espaco, 'estoque');
  if not exists (select 1 from public.ans_itens where id = p_item and espaco = t.espaco) then raise exception 'Produto não encontrado.'; end if;
  if jsonb_typeof(p_faixas) is distinct from 'array' or jsonb_array_length(p_faixas) > 10 then raise exception 'Use até 10 faixas de preço por produto.'; end if;
  delete from public.ans_precos_tabela where tabela_id = t.id and item_id = p_item;
  for x in select * from jsonb_array_elements(p_faixas) loop
    if coalesce((x ->> 'a_partir')::numeric, 0) <= 0 or coalesce((x ->> 'preco')::numeric, -1) < 0 then raise exception 'Confira a quantidade e o preço de cada faixa.'; end if;
    insert into public.ans_precos_tabela (espaco, tabela_id, item_id, a_partir, preco) values (t.espaco, t.id, p_item, round((x ->> 'a_partir')::numeric, 3), round((x ->> 'preco')::numeric, 2));
    n := n + 1;
  end loop;
  return n;
exception when unique_violation then raise exception 'Tem duas faixas com a mesma quantidade.';
end $$;
-- preencher a tabela a partir do preço do cadastro, com acréscimo ou desconto
create function public.ans_copiar_precos(p_tabela uuid, p_pct numeric, p_so_faltando boolean default true) returns int language plpgsql security definer set search_path = '' as $$
declare t public.ans_tabelas_preco; n int;
begin
  select * into t from public.ans_tabelas_preco where id = p_tabela; if not found or not nexo_privado.sou_membro(t.espaco) then raise exception 'Tabela não encontrada.'; end if;
  perform ans_privado.exige(t.espaco, 'estoque'); perform ans_privado.exige_plano(t.espaco, 'estoque');
  if p_pct is null or p_pct not between -90 and 500 then raise exception 'Confira a porcentagem.'; end if;
  if t.padrao then raise exception 'A tabela de todos os clientes só guarda preço por quantidade.'; end if;
  if coalesce(p_so_faltando, true) then
    insert into public.ans_precos_tabela (espaco, tabela_id, item_id, a_partir, preco) select t.espaco, t.id, i.id, 1, round(i.preco * (1 + p_pct / 100), 2) from public.ans_itens i where i.espaco = t.espaco and i.ativo and i.preco > 0 on conflict (tabela_id, item_id, a_partir) do nothing;
  else
    insert into public.ans_precos_tabela (espaco, tabela_id, item_id, a_partir, preco) select t.espaco, t.id, i.id, 1, round(i.preco * (1 + p_pct / 100), 2) from public.ans_itens i where i.espaco = t.espaco and i.ativo and i.preco > 0 on conflict (tabela_id, item_id, a_partir) do update set preco = excluded.preco, atualizado = now();
  end if;
  get diagnostics n = row_count; return n;
end $$;

-- ------------------------------------------------------------ R53 crédito e fiado
create function public.ans_condicoes_cliente(p_cliente uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_clientes; lim numeric; tb uuid;
begin
  select * into c from public.ans_clientes where id = p_cliente; if not found or not nexo_privado.sou_membro(c.espaco) then raise exception 'Cliente não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'gestao');
  lim := case when p ? 'limite' then round(nullif(p ->> 'limite', '')::numeric, 2) else (select limite from public.ans_cliente_venda where cliente_id = c.id) end;
  if lim < 0 then raise exception 'O limite não pode ser negativo.'; end if;
  tb := case when p ? 'tabela_id' then nullif(p ->> 'tabela_id', '')::uuid else (select tabela_id from public.ans_cliente_venda where cliente_id = c.id) end;
  if tb is not null and not exists (select 1 from public.ans_tabelas_preco where id = tb and espaco = c.espaco and not padrao) then raise exception 'Tabela não encontrada.'; end if;
  if tb is not null and p ? 'tabela_id' then perform ans_privado.exige_plano(c.espaco, 'estoque'); end if;
  insert into public.ans_cliente_venda (cliente_id, espaco, limite, tabela_id, por) values (c.id, c.espaco, lim, tb, auth.uid())
    on conflict (cliente_id) do update set limite = excluded.limite, tabela_id = excluded.tabela_id, por = excluded.por, atualizado = now();
end $$;
-- tudo o que o balcão precisa saber do cliente: crédito, limite, quanto ainda pode comprar a prazo, vencidos e tabela
create function public.ans_credito_cliente(p_espaco uuid, p_cliente uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; lim numeric; tb uuid; ab numeric; ven numeric; desde date;
begin
  if not nexo_privado.sou_membro(p_espaco) or not (ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'receber')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if not exists (select 1 from public.ans_clientes where id = p_cliente and espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
  select limite into lim from public.ans_cliente_venda where cliente_id = p_cliente; tb := ans_privado.vd_tabela(p_espaco, p_cliente);
  select coalesce(sum(valor), 0), coalesce(sum(valor) filter (where vencimento < ans_privado.hoje()), 0), min(vencimento) filter (where vencimento < ans_privado.hoje()) into ab, ven, desde
    from public.ans_lancamentos where cliente_id = p_cliente and tipo = 'entrada' and pago_em is null and estorno_de is null;
  select jsonb_build_object('limite', lim, 'aberto', ab, 'vencido', ven, 'vencido_desde', desde, 'pode', case when lim is null then null else greatest(lim - ab, 0) end, 'credito', ans_privado.vd_credito(p_cliente),
    'tabela_id', tb, 'tabela', (select nome from public.ans_tabelas_preco where id = tb), 'regra', (select fiado from public.ans_config where espaco = p_espaco),
    'movimentos', coalesce((select jsonb_agg(jsonb_build_object('valor', m.valor, 'motivo', m.motivo, 'criado', m.criado, 'pedido_id', m.pedido_id) order by m.criado desc) from (select * from public.ans_credito_mov where cliente_id = p_cliente order by criado desc limit 30) m), '[]')) into r;
  return r;
end $$;
-- lista do crédito e do fiado: quem tem limite, quem deve, quem passou, quem tem crédito para usar
create function public.ans_fiado_lista(p_espaco uuid, p_texto text default null, p_qual text default 'todos', p_pular int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; h date := ans_privado.hoje();
begin
  if not ans_privado.pode(p_espaco, 'vertudo') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  with ab as (select l.cliente_id, sum(l.valor) aberto, coalesce(sum(l.valor) filter (where l.vencimento < h), 0) vencido, min(l.vencimento) filter (where l.vencimento < h) desde from public.ans_lancamentos l where l.espaco = p_espaco and l.tipo = 'entrada' and l.pago_em is null and l.estorno_de is null and l.cliente_id is not null group by 1),
  cr as (select m.cliente_id, sum(m.valor) credito from public.ans_credito_mov m where m.espaco = p_espaco group by 1 having sum(m.valor) <> 0),
  cv as (select v.cliente_id, v.limite, v.tabela_id from public.ans_cliente_venda v where v.espaco = p_espaco),
  ids as (select cliente_id from ab union select cliente_id from cr union select cliente_id from cv where limite is not null),
  l as (select c.id, c.nome, c.telefone, cv.limite, coalesce(ab.aberto, 0) aberto, coalesce(ab.vencido, 0) vencido, ab.desde, coalesce(cr.credito, 0) credito, case when cv.limite is null then null else greatest(cv.limite - coalesce(ab.aberto, 0), 0) end pode
    from ids join public.ans_clientes c on c.id = ids.cliente_id left join ab on ab.cliente_id = c.id left join cr on cr.cliente_id = c.id left join cv on cv.cliente_id = c.id
    where (nullif(btrim(p_texto), '') is null or strpos(ans_privado.liso(concat_ws(' ', c.nome, c.telefone, c.documento)), ans_privado.liso(btrim(p_texto))) > 0)
      and case coalesce(p_qual, 'todos') when 'passou' then cv.limite is not null and coalesce(ab.aberto, 0) > cv.limite when 'vencidos' then ab.desde is not null when 'credito' then coalesce(cr.credito, 0) > 0 when 'limite' then cv.limite is not null else true end)
  select jsonb_build_object('linhas', coalesce((select jsonb_agg(to_jsonb(x)) from (select * from l order by (desde is not null) desc, aberto desc, nome, id limit 101 offset greatest(p_pular, 0)) x), '[]'),
    'soma', (select jsonb_build_object('clientes', count(*), 'aberto', coalesce(sum(aberto), 0), 'vencido', coalesce(sum(vencido), 0), 'credito', coalesce(sum(credito), 0), 'passou', count(*) filter (where limite is not null and aberto > limite)) from l),
    'regra', (select fiado from public.ans_config where espaco = p_espaco)) into r;
  return r;
end $$;
create function public.ans_usar_credito(p_pedido uuid, p_valor numeric) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido for update;
  if not found or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  perform ans_privado.exige(v.espaco, 'receber'); perform ans_privado.exige_unidade(v.espaco, v.unidade_id);
  if v.etapa = 'cancelado' then raise exception 'Este pedido foi cancelado.'; end if;
  if v.trava is not null then raise exception 'O desconto deste pedido espera a liberação do gerente.'; end if;
  perform ans_privado.vd_usa_credito(v.id, p_valor);
end $$;

-- ------------------------------------------------------------ R51 troca e devolução
-- p: {itens:[{id (item da venda), qtd, defeito}], destino: dinheiro|credito|troca, forma, motivo, novos:[itens da troca], pagamentos:[diferença], sobra: credito|dinheiro}
create function public.ans_trocar(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; x jsonb; pit public.ans_pedido_itens; i public.ans_itens; ja numeric; q numeric; val numeric := 0; vi numeric; fator numeric; dest text := p ->> 'destino'; ab numeric := 0; resto numeric; l record; tira numeric;
  d uuid; novo uuid; nt numeric; usa numeric; f text := nullif(p ->> 'forma', ''); fs text; din numeric := 0; cred numeric := 0; est boolean; n int := 0; antes numeric; def boolean;
begin
  select * into v from public.ans_pedidos where id = p_pedido for update;
  if not found or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Venda não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'vender'); perform ans_privado.exige_unidade(v.espaco, v.unidade_id);
  if v.etapa <> 'concluido' then raise exception 'Só dá para trocar ou devolver uma venda entregue.'; end if;
  if dest is null or dest not in ('dinheiro','credito','troca') then raise exception 'Escolha o que fazer com o valor devolvido.'; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') not between 1 and 200 then raise exception 'Marque o que o cliente está devolvendo.'; end if;
  fator := case when v.subtotal > 0 then v.total / v.subtotal else 0 end; est := ans_privado.tem(v.espaco, 'estoque');
  insert into public.ans_devolucoes (espaco, unidade_id, pedido_id, cliente_id, destino, valor, motivo) values (v.espaco, v.unidade_id, v.id, v.cliente_id, dest, 0.01, left(nullif(btrim(p ->> 'motivo'), ''), 200)) returning id into d;
  for x in select * from jsonb_array_elements(p -> 'itens') loop
    q := round(coalesce(nullif(x ->> 'qtd', '')::numeric, 0), 3); if q <= 0 then continue; end if;
    select * into pit from public.ans_pedido_itens where id = nullif(x ->> 'id', '')::uuid and pedido_id = v.id for update;
    if not found then raise exception 'Item não encontrado nesta venda.'; end if;
    select coalesce(sum(di.qtd), 0) into ja from public.ans_devolucao_itens di where di.pedido_item_id = pit.id;
    if q > pit.qtd - ja then raise exception 'De % só dá para devolver %.', pit.descricao, trim_scale(pit.qtd - ja); end if;
    vi := round(q * pit.preco * fator, 2); val := val + vi; n := n + 1; def := coalesce((x ->> 'defeito')::boolean, false);
    insert into public.ans_devolucao_itens (espaco, devolucao_id, pedido_item_id, item_id, descricao, qtd, valor, defeito) values (v.espaco, d, pit.id, pit.item_id, pit.descricao, q, vi, def);
    if est and pit.item_id is not null then
      select * into i from public.ans_itens where id = pit.item_id;
      if found and i.tipo = 'produto' and i.controla then
        perform ans_privado.mexe_estoque(v.espaco, i.id, v.unidade_id, q, 'devolucao', 'Troca/devolução da venda ' || v.numero, v.id);
        if def then perform ans_privado.mexe_estoque(v.espaco, i.id, v.unidade_id, -q, 'perda', 'Voltou com defeito na venda ' || v.numero, v.id); end if;
      end if;
    end if;
  end loop;
  if n = 0 then raise exception 'Marque o que o cliente está devolvendo.'; end if;
  select coalesce(sum(valor), 0) into antes from public.ans_devolucoes where pedido_id = v.id and id <> d;
  val := least(val, v.total - antes); -- arredondamento nunca devolve mais que a venda
  if val <= 0 then raise exception 'Esta venda já foi toda devolvida.'; end if;
  -- o que ainda está em aberto da venda (fiado) é abatido primeiro: o cliente não paga pelo que devolveu
  for l in select id, valor from public.ans_lancamentos where pedido_id = v.id and tipo = 'entrada' and pago_em is null order by vencimento desc, criado desc for update loop
    exit when ab >= val; tira := least(l.valor, val - ab);
    if tira = l.valor then delete from public.ans_lancamentos where id = l.id; else update public.ans_lancamentos set valor = valor - tira where id = l.id; end if;
    ab := ab + tira;
  end loop;
  if ab > 0 then update public.ans_pedidos set pago = pago + ab where id = v.id; end if;
  resto := val - ab;
  if dest = 'troca' then
    if jsonb_typeof(p -> 'novos') is distinct from 'array' or jsonb_array_length(p -> 'novos') = 0 then raise exception 'Escolha o que o cliente vai levar na troca.'; end if;
    novo := public.ans_salvar_pedido(v.espaco, jsonb_build_object('unidade_id', v.unidade_id, 'titulo', 'Troca da venda ' || v.numero, 'tipo', 'balcao', 'etapa', 'fila', 'cliente_id', v.cliente_id, 'responsavel', auth.uid(), 'itens', p -> 'novos'));
    if (select trava from public.ans_pedidos where id = novo) is not null then raise exception 'O preço do que vai levar passou do desconto permitido. Use o preço da tabela ou peça ao gerente.'; end if;
    select total into nt from public.ans_pedidos where id = novo;
    usa := least(resto, nt);
    if usa > 0 then perform ans_privado.exige(v.espaco, 'receber'); end if; -- o valor devolvido paga o pedido novo: é receber
    if usa > 0 then update public.ans_pedidos set pago = pago + usa where id = novo; end if;
    resto := resto - usa;
    if nt > usa then for x in select * from jsonb_array_elements(coalesce(p -> 'pagamentos', '[]')) loop perform public.ans_receber(novo, (x ->> 'valor')::numeric, nullif(x ->> 'forma', ''), nullif(x ->> 'vencimento', '')::date); end loop; end if;
    if (select total - pago from public.ans_pedidos where id = novo) - (select coalesce(sum(valor), 0) from public.ans_lancamentos where pedido_id = novo and tipo = 'entrada' and pago_em is null) > 0 then raise exception 'Falta receber a diferença da troca: %.', ans_privado.vd_reais(nt - usa); end if;
    perform public.ans_mover_pedido(novo, 'concluido');
  end if;
  if resto > 0 then
    fs := case when dest = 'troca' then coalesce(nullif(p ->> 'sobra', ''), case when v.cliente_id is null then 'dinheiro' else 'credito' end) else dest end;
    if fs = 'credito' then
      if v.cliente_id is null then raise exception 'Para deixar como crédito, a venda precisa ter cliente. Escolha devolver o dinheiro.'; end if;
      perform ans_privado.exige(v.espaco, 'receber'); -- virar crédito do cliente é mexer em dinheiro dele
      insert into public.ans_credito_mov (espaco, cliente_id, valor, motivo, devolucao_id, pedido_id) values (v.espaco, v.cliente_id, resto, 'Devolução da venda ' || v.numero, d, v.id); cred := resto;
    else
      if f is null or f not in ('dinheiro','pix','debito','credito','transferencia','outro') then raise exception 'Escolha como o dinheiro volta para o cliente.'; end if;
      perform ans_privado.exige(v.espaco, 'receber');
      insert into public.ans_lancamentos (espaco, unidade_id, tipo, descricao, categoria, favorecido, valor, vencimento, pago_em, forma, cliente_id, caixa_id, criado_por)
        values (v.espaco, v.unidade_id, 'saida', 'Devolução da venda ' || v.numero, 'Devoluções', left((select nome from public.ans_clientes where id = v.cliente_id), 80), resto, ans_privado.hoje(), now(), f, v.cliente_id, ans_privado.caixa(v.espaco, v.unidade_id, f), auth.uid());
      din := resto;
    end if;
  end if;
  update public.ans_devolucoes set valor = val, abatido = ab, dinheiro = din, credito = cred, forma = case when din > 0 then f end, novo_pedido_id = novo where id = d;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left(case dest when 'troca' then 'Troca' else 'Devolução' end || ' de ' || ans_privado.vd_reais(val) || concat_ws('', case when ab > 0 then ', abatido do que faltava pagar ' || ans_privado.vd_reais(ab) end, case when din > 0 then ', devolvido em dinheiro ' || ans_privado.vd_reais(din) end, case when cred > 0 then ', virou crédito do cliente ' || ans_privado.vd_reais(cred) end, case when novo is not null then ', levou outros itens na venda ' || (select numero from public.ans_pedidos where id = novo) end), 2000));
  return jsonb_build_object('id', d, 'valor', val, 'abatido', ab, 'dinheiro', din, 'credito', cred, 'novo_pedido_id', novo);
end $$;

-- lista das trocas e devoluções do período, com os itens e as somas (vendido − devolvido = líquido)
create function public.ans_trocas_lista(p_espaco uuid, p_de date, p_ate date, p_texto text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz; fim timestamptz; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'receber') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  i := coalesce(p_de, ans_privado.hoje() - 30)::timestamp at time zone 'America/Sao_Paulo'; fim := (coalesce(p_ate, ans_privado.hoje()) + 1)::timestamp at time zone 'America/Sao_Paulo';
  if fim <= i or fim - i > interval '400 days' then raise exception 'Escolha um período de até 13 meses.'; end if;
  with d as (select d.*, p.numero, c.nome cliente, n.numero novo_numero from public.ans_devolucoes d join public.ans_pedidos p on p.id = d.pedido_id left join public.ans_clientes c on c.id = d.cliente_id left join public.ans_pedidos n on n.id = d.novo_pedido_id
    where d.espaco = p_espaco and d.criado >= i and d.criado < fim and d.unidade_id in (select ans_privado.minhas_unidades())
      and (nullif(btrim(p_texto), '') is null or p.numero::text = btrim(p_texto) or strpos(ans_privado.liso(coalesce(c.nome, '')), ans_privado.liso(btrim(p_texto))) > 0)),
  v as (select coalesce(sum(p.total), 0) t from public.ans_pedidos p where p.espaco = p_espaco and p.etapa = 'concluido' and p.concluido_em >= i and p.concluido_em < fim and p.unidade_id in (select ans_privado.minhas_unidades()))
  select jsonb_build_object('linhas', coalesce((select jsonb_agg(to_jsonb(x) order by x.criado desc) from (select d.*, (select jsonb_agg(jsonb_build_object('descricao', di.descricao, 'qtd', di.qtd, 'valor', di.valor, 'defeito', di.defeito)) from public.ans_devolucao_itens di where di.devolucao_id = d.id) itens from d order by d.criado desc limit 300) x), '[]'),
    'soma', (select jsonb_build_object('trocas', count(*), 'valor', coalesce(sum(valor), 0), 'dinheiro', coalesce(sum(dinheiro), 0), 'credito', coalesce(sum(credito), 0), 'abatido', coalesce(sum(abatido), 0), 'troca', coalesce(sum(valor - dinheiro - credito - abatido), 0)) from d),
    'vendido', (select t from v), 'credito_total', (select coalesce(sum(valor), 0) from public.ans_credito_mov where espaco = p_espaco)) into r;
  return r;
end $$;

-- ------------------------------------------------------------ R56 comanda (pré-venda)
create function public.ans_salvar_comanda(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.ans_comandas; x jsonb; its jsonb := '[]'; tot numeric := 0; cli uuid := nullif(p ->> 'cliente_id', '')::uuid; vend uuid := coalesce(nullif(p ->> 'vendedor', '')::uuid, auth.uid()); u uuid; it uuid; q numeric; pr numeric; base numeric; nm text;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if not exists (select 1 from public.nexo_membros where espaco = p_espaco and usuario = vend) then raise exception 'Essa pessoa não está na equipe.'; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') not between 1 and 200 then raise exception 'Ponha pelo menos um item na comanda.'; end if;
  for x in select * from jsonb_array_elements(p -> 'itens') loop
    it := nullif(x ->> 'item_id', '')::uuid; q := round(coalesce(nullif(x ->> 'qtd', '')::numeric, 0), 3); pr := round(coalesce(nullif(x ->> 'preco', '')::numeric, -1), 2);
    if q <= 0 or pr < 0 then raise exception 'Confira quantidade e preço de cada item.'; end if;
    if it is not null then select i.nome into nm from public.ans_itens i where i.id = it and i.espaco = p_espaco and i.ativo; if not found then raise exception 'Produto não encontrado.'; end if; base := ans_privado.vd_preco(p_espaco, cli, it, q);
    else nm := left(btrim(coalesce(x ->> 'descricao', '')), 200); base := pr; if nm = '' then raise exception 'Escreva o nome do item.'; end if; end if;
    its := its || jsonb_build_array(jsonb_build_object('item_id', it, 'descricao', coalesce(nullif(left(btrim(x ->> 'descricao'), 200), ''), nm), 'qtd', q, 'preco', pr, 'base', base));
    tot := tot + round(q * pr, 2);
  end loop;
  if nullif(p ->> 'id', '') is null then
    u := coalesce(nullif(p ->> 'unidade_id', '')::uuid, (select id from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1)); perform ans_privado.exige_unidade(p_espaco, u);
    perform pg_advisory_xact_lock(hashtext('comanda' || p_espaco::text));
    insert into public.ans_comandas (espaco, unidade_id, numero, cliente_id, vendedor, itens, total, obs) values (p_espaco, u, coalesce((select max(numero) from public.ans_comandas where espaco = p_espaco), 0) + 1, cli, vend, its, tot, nullif(left(btrim(p ->> 'obs'), 200), '')) returning * into c;
  else
    select * into c from public.ans_comandas where id = (p ->> 'id')::uuid and espaco = p_espaco for update; if not found then raise exception 'Comanda não encontrada.'; end if;
    perform ans_privado.exige_unidade(p_espaco, c.unidade_id);
    if c.cobrada_em is not null or c.cancelada_em is not null then raise exception 'Esta comanda já foi fechada.'; end if;
    update public.ans_comandas set cliente_id = cli, vendedor = vend, itens = its, total = tot, obs = nullif(left(btrim(p ->> 'obs'), 200), '') where id = c.id returning * into c;
  end if;
  return jsonb_build_object('id', c.id, 'numero', c.numero, 'total', c.total);
end $$;
-- o caixa abre pelo número: devolve os itens com o preço de agora ao lado do preço da comanda
create function public.ans_abrir_comanda(p_espaco uuid, p_numero int) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_comandas;
begin
  if not nexo_privado.sou_membro(p_espaco) or not (ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'receber')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  select * into c from public.ans_comandas where espaco = p_espaco and numero = p_numero;
  if not found or not ans_privado.na_unidade(p_espaco, c.unidade_id) then raise exception 'Não existe comanda com o número %.', p_numero; end if;
  if c.cancelada_em is not null then raise exception 'A comanda % foi cancelada.', p_numero; end if;
  if c.cobrada_em is not null then raise exception 'A comanda % já foi cobrada em %.', p_numero, to_char(c.cobrada_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI'); end if;
  return jsonb_build_object('id', c.id, 'numero', c.numero, 'unidade_id', c.unidade_id, 'cliente_id', c.cliente_id, 'vendedor', c.vendedor, 'obs', c.obs, 'criado', c.criado, 'total', c.total,
    'itens', (select jsonb_agg(x || jsonb_build_object('agora', case when x ->> 'item_id' is null then (x ->> 'preco')::numeric else ans_privado.vd_preco(p_espaco, c.cliente_id, (x ->> 'item_id')::uuid, (x ->> 'qtd')::numeric) end,
      'ativo', x ->> 'item_id' is null or exists (select 1 from public.ans_itens i where i.id = (x ->> 'item_id')::uuid and i.ativo))) from jsonb_array_elements(c.itens) x));
end $$;
create function public.ans_cancelar_comanda(p_comanda uuid, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_comandas;
begin
  select * into c from public.ans_comandas where id = p_comanda for update; if not found or not nexo_privado.sou_membro(c.espaco) then raise exception 'Comanda não encontrada.'; end if;
  perform ans_privado.exige(c.espaco, 'vender'); perform ans_privado.exige_unidade(c.espaco, c.unidade_id);
  if c.cobrada_em is not null or c.cancelada_em is not null then raise exception 'Esta comanda já foi fechada.'; end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo do cancelamento.'; end if;
  update public.ans_comandas set cancelada_em = now(), cobrada_por = auth.uid(), motivo = left(btrim(p_motivo), 200) where id = c.id;
end $$;
create function public.ans_comandas_abertas(p_espaco uuid, p_unidade uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(c) order by c.numero), '[]') from (select * from public.ans_comandas c where c.espaco = p_espaco and c.unidade_id = p_unidade and c.cobrada_em is null and c.cancelada_em is null
    and nexo_privado.sou_membro(p_espaco) and (ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'receber')) and ans_privado.na_unidade(p_espaco, p_unidade) order by c.numero limit 500) c $$;
-- venda do balcão com crédito do cliente e/ou vinda de comanda: como ans_vender, numa transação só
create function public.ans_vender_mais(p_espaco uuid, p jsonb, p_pagamentos jsonb, p_credito numeric default 0, p_comanda uuid default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; g jsonb; c public.ans_comandas; cred numeric := round(coalesce(p_credito, 0), 2);
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if nullif(p ->> 'ref', '') is not null then select id into v from public.ans_pedidos where espaco = p_espaco and ref = (p ->> 'ref')::uuid; if found then return v; end if; end if;
  if p_comanda is not null then
    select * into c from public.ans_comandas where id = p_comanda and espaco = p_espaco for update; if not found then raise exception 'Comanda não encontrada.'; end if;
    perform ans_privado.exige_unidade(p_espaco, c.unidade_id);
    if c.cobrada_em is not null or c.cancelada_em is not null then raise exception 'A comanda % já foi fechada.', c.numero; end if;
    p := p || jsonb_build_object('responsavel', coalesce(c.vendedor, nullif(p ->> 'responsavel', '')::uuid), 'unidade_id', c.unidade_id);
  end if;
  if cred < 0 then raise exception 'Confira o crédito.'; end if;
  if cred > 0 and nullif(p ->> 'cliente_id', '') is null then raise exception 'Para usar crédito, escolha o cliente.'; end if;
  if cred > 0 then perform ans_privado.exige(p_espaco, 'receber'); end if; -- usar crédito é receber (como ans_usar_credito)
  v := public.ans_salvar_pedido(p_espaco, p || '{"etapa":"fila","tipo":"balcao"}');
  if p_comanda is not null then update public.ans_comandas set cobrada_em = now(), cobrada_por = auth.uid(), pedido_id = v where id = p_comanda; end if;
  if exists (select 1 from public.ans_pedidos where id = v and trava is not null) then return v; end if; -- desconto espera o gerente: fica na fila
  if cred > 0 then perform ans_privado.vd_usa_credito(v, cred); end if;
  for g in select * from jsonb_array_elements(coalesce(p_pagamentos, '[]')) loop perform public.ans_receber(v, (g ->> 'valor')::numeric, nullif(g ->> 'forma', ''), nullif(g ->> 'vencimento', '')::date); end loop;
  perform public.ans_mover_pedido(v, 'concluido');
  return v;
end $$;

-- ------------------------------------------------------------ R58 vendas item por item, com a situação do recebimento
-- f: {de, ate, vendedor, cliente, unidade, situacao: pago|parcial|receber|vencido, produto, limite, pular}
create function public.ans_vendas_itens(p_espaco uuid, f jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz; fim timestamptz; vt boolean; vc boolean; lim int := least(greatest(coalesce(nullif(f ->> 'limite', '')::int, 300), 1), 5000); pul int := greatest(coalesce(nullif(f ->> 'pular', '')::int, 0), 0); r jsonb; h date := ans_privado.hoje();
begin
  if not nexo_privado.sou_membro(p_espaco) or not (ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'vertudo')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  vt := ans_privado.pode(p_espaco, 'vertudo'); vc := (ans_privado.pode(p_espaco, 'financeiro') or ans_privado.pode(p_espaco, 'estoque')) and ans_privado.acao(p_espaco, 'custo'); -- acao: 11-admin
  i := coalesce(nullif(f ->> 'de', '')::date, h - 30)::timestamp at time zone 'America/Sao_Paulo'; fim := (coalesce(nullif(f ->> 'ate', '')::date, h) + 1)::timestamp at time zone 'America/Sao_Paulo';
  if fim <= i then raise exception 'A data final vem antes da inicial.'; end if;
  if fim - i > interval '400 days' then raise exception 'Escolha um período de até 13 meses.'; end if;
  with ped as (select p.* from public.ans_pedidos p where p.espaco = p_espaco and p.etapa = 'concluido' and p.concluido_em >= i and p.concluido_em < fim and p.unidade_id in (select ans_privado.minhas_unidades())
      and (vt or p.responsavel = auth.uid() or p.criado_por = auth.uid())
      and (nullif(f ->> 'vendedor', '') is null or coalesce(p.responsavel, p.criado_por) = (f ->> 'vendedor')::uuid)
      and (nullif(f ->> 'cliente', '') is null or p.cliente_id = (f ->> 'cliente')::uuid)
      and (nullif(f ->> 'unidade', '') is null or p.unidade_id = (f ->> 'unidade')::uuid)),
  sit as (select ped.id, x.venc, case when ped.total - ped.pago <= 0.004 then 'pago' when x.venc < h then 'vencido' when ped.pago > 0 then 'parcial' else 'receber' end s
    from ped left join lateral (select min(l.vencimento) venc from public.ans_lancamentos l where l.pedido_id = ped.id and l.tipo = 'entrada' and l.pago_em is null) x on true),
  lin as (select pi.id, p.concluido_em quando, p.numero, p.id pedido_id, p.cliente_id, (select c.nome from public.ans_clientes c where c.id = p.cliente_id) cliente, coalesce(p.responsavel, p.criado_por) vendedor, p.unidade_id,
      pi.item_id, pi.descricao, pi.qtd, pi.preco, round(pi.qtd * pi.preco, 2) bruto, round(pi.qtd * pi.preco * (case when p.subtotal > 0 then p.total / p.subtotal else 0 end), 2) valor, round(pi.qtd * pi.custo, 2) custo,
      s.s situacao, s.venc, coalesce(dv.qtd, 0) devolvido_qtd, coalesce(dv.valor, 0) devolvido
    from ped p join sit s on s.id = p.id join public.ans_pedido_itens pi on pi.pedido_id = p.id
    left join lateral (select sum(di.qtd) qtd, sum(di.valor) valor from public.ans_devolucao_itens di where di.pedido_item_id = pi.id) dv on true
    where (nullif(f ->> 'situacao', '') is null or s.s = f ->> 'situacao')
      and (nullif(btrim(f ->> 'produto'), '') is null or pi.item_id::text = btrim(f ->> 'produto') or strpos(ans_privado.liso(pi.descricao), ans_privado.liso(btrim(f ->> 'produto'))) > 0))
  select jsonb_build_object(
    'linhas', coalesce((select jsonb_agg(to_jsonb(x) - (case when vc then '{}'::text[] else array['custo'] end)) from (select * from lin order by quando desc, numero desc, id limit lim offset pul) x), '[]'),
    'soma', (select jsonb_build_object('linhas', count(*), 'pedidos', count(distinct pedido_id), 'qtd', coalesce(sum(qtd), 0), 'bruto', coalesce(sum(bruto), 0), 'valor', coalesce(sum(valor), 0), 'devolvido', coalesce(sum(devolvido), 0),
      'liquido', coalesce(sum(valor - devolvido), 0), 'custo', case when vc then coalesce(sum(custo), 0) end,
      'situacao', jsonb_build_object('pago', coalesce(sum(valor) filter (where situacao = 'pago'), 0), 'parcial', coalesce(sum(valor) filter (where situacao = 'parcial'), 0), 'receber', coalesce(sum(valor) filter (where situacao = 'receber'), 0), 'vencido', coalesce(sum(valor) filter (where situacao = 'vencido'), 0))) from lin),
    've_custo', vc) into r;
  return r;
end $$;

-- ------------------------------------------------------------ permissões das funções desta parte
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_salvar_tabela','ans_tabela_padrao','ans_apagar_tabela','ans_definir_precos','ans_copiar_precos','ans_condicoes_cliente','ans_credito_cliente','ans_fiado_lista','ans_usar_credito','ans_trocar',
      'ans_salvar_comanda','ans_abrir_comanda','ans_cancelar_comanda','ans_comandas_abertas','ans_vender_mais','ans_vendas_itens','ans_trocas_lista'))
      or (ns.nspname = 'ans_privado' and p.proname in ('vd_reais','vd_tabela','vd_preco','vd_credito','vd_usa_credito','vd_item','vd_pedido','vd_fiado','vd_cliente_some','vd_filtro')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
