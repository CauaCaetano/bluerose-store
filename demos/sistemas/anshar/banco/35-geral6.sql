-- Anshar · geral, parte 6 (21/12/2026). Vale para todos os ramos. Rodar depois do 34. Manter igual em banco/ e app/banco/. Pode rodar de novo sem estragar.
-- 1 cobrança mensal dos contratos (gera os meses que faltam, reajuste anual com histórico, renovação e clientes em atraso com histórico de cobrança)
-- 2 estoque por local (depósito e carro de cada técnico, transferência, contagem, baixa da OS pelo carro, lote por local, inclusive o lote da dedetização)
-- 3 painel Resultado por tipo de serviço, contrato, cliente e técnico, com o tempo médio de cada OS (chegada e saída)
-- 4 funil de orçamentos (motivo da perda em 1 toque, lembrete) · 5 concluídos sem receber · 6 número da nota da prefeitura na OS e no pedido
-- Só acrescenta: colunas novas, tabelas novas, gatilhos novos e funções novas. Nenhuma função antiga é trocada.

-- ============================================================ colunas novas
alter table public.ans_contratos add column if not exists reajuste_pct numeric(6,2) not null default 0 check (reajuste_pct between 0 and 100),
  add column if not exists reajuste_em date;
alter table public.ans_config add column if not exists g6_sem_receber int not null default 7 check (g6_sem_receber between 1 and 120),
  add column if not exists g6_orc_dias int not null default 3 check (g6_orc_dias between 1 and 60);
alter table public.ans_pedidos add column if not exists nota_prefeitura text check (char_length(nota_prefeitura) between 1 and 30),
  add column if not exists inicio_em timestamptz, add column if not exists fim_em timestamptz, add column if not exists chegou_em timestamptz, add column if not exists saiu_em timestamptz,
  add column if not exists orc_em timestamptz, add column if not exists orc_saida text check (orc_saida in ('aprovado','perdido')), add column if not exists orc_saida_em timestamptz,
  add column if not exists orc_lembrado_em timestamptz, add column if not exists orc_lembretes int not null default 0;
create index if not exists ans_pedidos_orc on public.ans_pedidos (espaco, orc_em) where orc_em is not null;
create index if not exists ans_pedidos_concl on public.ans_pedidos (espaco, concluido_em) where etapa = 'concluido';

-- o que já existia: próximo reajuste no aniversário do contrato; orçamento, começo e fim pela história do pedido (sem disparar avisos)
update public.ans_contratos set reajuste_em = (inicio + make_interval(years => extract(year from age(ans_privado.hoje(), inicio))::int + 1))::date where reajuste_em is null;
alter table public.ans_pedidos disable trigger user;
update public.ans_pedidos p set orc_em = p.criado where p.orc_em is null and (p.etapa = 'orcamento' or p.resposta is not null or p.etapa_antes = 'orcamento'
  or exists (select 1 from public.ans_notas n where n.pedido_id = p.id and n.tipo = 'evento' and n.texto = 'Pôs na fila'));
update public.ans_pedidos p set orc_saida = case when p.etapa = 'cancelado' then 'perdido' else 'aprovado' end, orc_saida_em = coalesce(p.resposta_em, p.etapa_desde)
  where p.orc_em is not null and p.orc_saida is null and p.etapa <> 'orcamento';
update public.ans_pedidos p set inicio_em = (select min(n.criado) from public.ans_notas n where n.pedido_id = p.id and n.tipo = 'evento' and n.texto = 'Começou')
  where p.inicio_em is null and p.etapa in ('fazendo','pronto','concluido');
update public.ans_pedidos p set fim_em = (select min(n.criado) from public.ans_notas n where n.pedido_id = p.id and n.tipo = 'evento' and n.texto in ('Marcou como pronto','Entregou'))
  where p.fim_em is null and p.etapa in ('pronto','concluido');
update public.ans_pedidos p set chegou_em = (select min(n.criado) from public.ans_notas n where n.pedido_id = p.id and n.texto like 'Chegou ao local%'),
  saiu_em = (select max(n.criado) from public.ans_notas n where n.pedido_id = p.id and n.texto like 'Saiu do local%')
  where p.chegou_em is null and p.saiu_em is null and exists (select 1 from public.ans_notas n where n.pedido_id = p.id and (n.texto like 'Chegou ao local%' or n.texto like 'Saiu do local%'));
alter table public.ans_pedidos enable trigger user;

-- ============================================================ tabelas novas
-- histórico de cada mudança de mensalidade do contrato (reajuste automático, manual ou na renovação)
create table if not exists public.ans_contrato_reajustes (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  contrato_id uuid not null references public.ans_contratos(id) on delete cascade, em date not null, pct numeric(8,2), valor_antes numeric(12,2) not null, valor_depois numeric(12,2) not null,
  como text not null check (como in ('automatico','manual','renovacao')), por uuid, criado timestamptz not null default clock_timestamp());
create index if not exists ans_creaj_c on public.ans_contrato_reajustes (contrato_id, criado desc);
create index if not exists ans_creaj_e on public.ans_contrato_reajustes (espaco, criado desc);
-- locais de estoque além do depósito: o carro de cada técnico ou aplicador. O depósito é o que sobra na unidade.
create table if not exists public.ans_est_locais (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  unidade_id uuid not null references public.ans_unidades(id) on delete cascade, nome text not null check (char_length(btrim(nome)) between 1 and 60), usuario uuid,
  ativo boolean not null default true, criado timestamptz not null default now());
create unique index if not exists ans_est_locais_u on public.ans_est_locais (espaco, usuario) where usuario is not null and ativo;
create index if not exists ans_est_locais_e on public.ans_est_locais (espaco, unidade_id);
create table if not exists public.ans_est_local_saldos (local_id uuid not null references public.ans_est_locais(id) on delete cascade, item_id uuid not null references public.ans_itens(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade, qtd numeric(14,3) not null default 0 check (qtd >= 0), primary key (local_id, item_id));
create index if not exists ans_est_lsald_i on public.ans_est_local_saldos (item_id);
create table if not exists public.ans_est_local_lotes (local_id uuid not null references public.ans_est_locais(id) on delete cascade, lote_id uuid not null references public.ans_lotes(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade, qtd numeric(14,3) not null default 0 check (qtd >= 0), primary key (local_id, lote_id));
create index if not exists ans_est_llote_l on public.ans_est_local_lotes (lote_id);
-- lote da dedetização (na unidade de uso: ml, g) no carro do aplicador
create table if not exists public.ans_est_local_ddlotes (local_id uuid not null references public.ans_est_locais(id) on delete cascade, lote_id uuid not null references public.ans_dedet_lotes(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade, qtd numeric(14,3) not null default 0 check (qtd >= 0), primary key (local_id, lote_id));
create index if not exists ans_est_lddl_l on public.ans_est_local_ddlotes (lote_id);
create table if not exists public.ans_est_local_movs (id bigint generated always as identity primary key, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  local_id uuid not null references public.ans_est_locais(id) on delete cascade, item_id uuid references public.ans_itens(id) on delete cascade, lote_id uuid references public.ans_lotes(id) on delete set null,
  dd_lote_id uuid references public.ans_dedet_lotes(id) on delete cascade, tipo text not null check (tipo in ('leva','devolve','baixa_os','volta_os','contagem','acerto')), qtd numeric(14,3) not null,
  pedido_id uuid references public.ans_pedidos(id) on delete set null, obs text check (char_length(obs) <= 200), por uuid default auth.uid(), criado timestamptz not null default clock_timestamp());
create index if not exists ans_est_lmov_l on public.ans_est_local_movs (local_id, criado desc);
create index if not exists ans_est_lmov_p on public.ans_est_local_movs (pedido_id) where pedido_id is not null;
create index if not exists ans_est_lmov_e on public.ans_est_local_movs (espaco, criado desc);

do $$ declare t text; begin
  foreach t in array array['contrato_reajustes','est_locais','est_local_saldos','est_local_lotes','est_local_ddlotes','est_local_movs'] loop
    execute format('alter table public.ans_%s enable row level security', t); execute format('revoke all on public.ans_%s from public, anon, authenticated', t); execute format('grant select on public.ans_%s to authenticated', t);
    execute format('drop policy if exists le on public.ans_%s', t);
  end loop;
  foreach t in array array['contrato_reajustes','est_locais','est_local_movs'] loop
    execute format('drop trigger if exists mesmo_espaco on public.ans_%s', t); execute format('create trigger mesmo_espaco before insert or update on public.ans_%s for each row execute function ans_privado.mesmo_espaco()', t);
  end loop;
  drop trigger if exists anota on public.ans_est_locais; create trigger anota after insert or update or delete on public.ans_est_locais for each row execute function ans_privado.anota();
end $$;
create policy le on public.ans_contrato_reajustes for select to authenticated using (espaco in (select ans_privado.meus('vertudo')) and exists (select 1 from public.ans_contratos c where c.id = contrato_id));
create policy le on public.ans_est_locais for select to authenticated using (nexo_privado.sou_membro(espaco) and unidade_id in (select ans_privado.minhas_unidades()));
create policy le on public.ans_est_local_saldos for select to authenticated using (espaco in (select ans_privado.meus('estoque')) or exists (select 1 from public.ans_est_locais l where l.id = local_id and l.usuario = (select auth.uid())));
create policy le on public.ans_est_local_lotes for select to authenticated using (espaco in (select ans_privado.meus('estoque')) or exists (select 1 from public.ans_est_locais l where l.id = local_id and l.usuario = (select auth.uid())));
create policy le on public.ans_est_local_ddlotes for select to authenticated using (espaco in (select ans_privado.meus('estoque')) or exists (select 1 from public.ans_est_locais l where l.id = local_id and l.usuario = (select auth.uid())));
create policy le on public.ans_est_local_movs for select to authenticated using (espaco in (select ans_privado.meus('estoque')) or exists (select 1 from public.ans_est_locais l where l.id = local_id and l.usuario = (select auth.uid())));

-- ============================================================ gatilhos do pedido: orçamento, começo, fim, chegada e saída
create or replace function ans_privado.g6_pedido() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.etapa = 'orcamento' and new.orc_em is null then new.orc_em := coalesce(new.criado, now()); end if;
    return new;
  end if;
  if new.etapa is distinct from old.etapa then
    if new.etapa = 'orcamento' then new.orc_em := coalesce(new.orc_em, now()); new.orc_saida := null; new.orc_saida_em := null;
    elsif old.etapa = 'orcamento' and new.orc_em is not null then new.orc_saida := case when new.etapa = 'cancelado' then 'perdido' else 'aprovado' end; new.orc_saida_em := now(); end if;
    if new.etapa = 'fazendo' and new.inicio_em is null then new.inicio_em := now(); end if;
    if new.etapa in ('pronto','concluido') and old.etapa in ('fila','fazendo') and new.fim_em is null then new.fim_em := now(); new.inicio_em := coalesce(new.inicio_em, case when old.etapa = 'fazendo' then old.etapa_desde end); end if;
    if new.etapa in ('fila','fazendo') and old.etapa in ('pronto','concluido') then new.fim_em := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists g6_pedido on public.ans_pedidos;
create trigger g6_pedido before insert or update of etapa on public.ans_pedidos for each row execute function ans_privado.g6_pedido();
-- "Marcar que cheguei" e "Marcar que saí" (botões que já existiam no pedido) passam a contar como chegada e saída da OS
create or replace function ans_privado.g6_ponto() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.pedido_id is null then return null; end if;
  if new.texto like 'Chegou ao local%' then update public.ans_pedidos set chegou_em = least(coalesce(chegou_em, new.criado), new.criado) where id = new.pedido_id;
  elsif new.texto like 'Saiu do local%' then update public.ans_pedidos set saiu_em = greatest(coalesce(saiu_em, new.criado), new.criado) where id = new.pedido_id; end if;
  return null;
end $$;
drop trigger if exists g6_ponto on public.ans_notas;
create trigger g6_ponto after insert on public.ans_notas for each row execute function ans_privado.g6_ponto();
-- toda mudança da mensalidade do contrato fica no histórico (a renovação com reajuste e a edição também)
create or replace function ans_privado.g6_contrato_valor() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.valor is distinct from old.valor and old.valor > 0 then
    insert into public.ans_contrato_reajustes (espaco, contrato_id, em, pct, valor_antes, valor_depois, como, por)
      values (new.espaco, new.id, ans_privado.hoje(), round((new.valor - old.valor) * 100 / old.valor, 2), old.valor, new.valor,
        coalesce(nullif(current_setting('ans.g6_como', true), ''), case when new.fim is distinct from old.fim then 'renovacao' else 'manual' end), auth.uid());
  end if;
  return null;
end $$;
drop trigger if exists g6_contrato_valor on public.ans_contratos;
create trigger g6_contrato_valor after update of valor on public.ans_contratos for each row execute function ans_privado.g6_contrato_valor();

-- ============================================================ 1 · cobrança mensal dos contratos
-- reajuste que chegou + mensalidades que faltam (até 3 meses para trás, sem duplicar: uma conta por contrato por mês)
create or replace function public.ans_contratos_cobrar(p_espaco uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare h date := ans_privado.hoje(); c public.ans_contratos; f uuid; m date; v date; n int := 0; k int; r int := 0; novo numeric;
begin
  perform ans_privado.exige(p_espaco);
  if not ans_privado.tem(p_espaco, 'fixos') then return jsonb_build_object('lancadas', 0, 'reajustados', 0); end if;
  perform pg_advisory_xact_lock(hashtext('g6cobrar' || p_espaco::text));
  for c in select * from public.ans_contratos x where x.espaco = p_espaco and x.situacao = 'ativo' and x.reajuste_em is not null and x.reajuste_em <= h for update loop
    if c.reajuste_pct > 0 and c.valor > 0 then
      novo := round(c.valor * (1 + c.reajuste_pct / 100), 2);
      perform set_config('ans.g6_como', 'automatico', true);
      update public.ans_contratos set valor = novo where id = c.id returning * into c;
      perform set_config('ans.g6_como', '', true);
      perform ans_privado.fixo_contrato(c);
      update public.ans_lancamentos l set valor = novo where c.fixo_id is not null and l.fixo_id = c.fixo_id and l.pago_em is null and l.vencimento >= c.reajuste_em;
      r := r + 1;
    end if;
    update public.ans_contratos set reajuste_em = (reajuste_em + make_interval(years => greatest(1, extract(year from age(h, reajuste_em))::int + 1)))::date where id = c.id;
  end loop;
  for c in select * from public.ans_contratos x where x.espaco = p_espaco and x.situacao = 'ativo' and x.valor > 0 and x.dia_cobranca is not null loop
    f := c.fixo_id;
    if f is null or not exists (select 1 from public.ans_fixos where id = f and ativo) then f := ans_privado.fixo_contrato(c); update public.ans_contratos set fixo_id = f where id = c.id; end if;
    m := greatest(date_trunc('month', c.inicio)::date, (date_trunc('month', h) - interval '2 months')::date);
    while m <= date_trunc('month', h)::date loop
      v := m + (c.dia_cobranca - 1);
      if v >= c.inicio and (c.fim is null or v <= c.fim) then
        insert into public.ans_lancamentos (espaco, tipo, descricao, categoria, valor, vencimento, cliente_id, fixo_id, competencia)
          values (c.espaco, 'entrada', left('Contrato ' || c.numero || ': ' || c.titulo, 160), 'Contratos', c.valor, v, c.cliente_id, f, m)
          on conflict (fixo_id, competencia) where fixo_id is not null do nothing;
        get diagnostics k = row_count; n := n + k;
      end if;
      m := (m + interval '1 month')::date;
    end loop;
  end loop;
  return jsonb_build_object('lancadas', n, 'reajustados', r);
end $$;

-- percentual e data do reajuste anual. Com p_agora, aplica já (fica no histórico como manual)
create or replace function public.ans_contrato_reajuste(p_contrato uuid, p_pct numeric, p_em date default null, p_agora boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.ans_contratos; novo numeric;
begin
  select * into c from public.ans_contratos where id = p_contrato for update;
  if not found or not nexo_privado.sou_membro(c.espaco) or not ans_privado.na_unidade(c.espaco, c.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'gestao');
  if c.situacao <> 'ativo' then raise exception 'Este contrato foi encerrado.'; end if;
  if p_pct is null or p_pct < 0 or p_pct > 100 then raise exception 'O reajuste vai de 0 a 100%%.'; end if;
  if p_em is not null and (p_em < ans_privado.hoje() - 31 or p_em > ans_privado.hoje() + 800) then raise exception 'Escolha uma data de reajuste nos próximos 2 anos.'; end if;
  if coalesce(p_agora, false) then
    if p_pct = 0 then raise exception 'Escreva o percentual do reajuste.'; end if;
    novo := round(c.valor * (1 + p_pct / 100), 2);
    perform set_config('ans.g6_como', 'manual', true);
    update public.ans_contratos set valor = novo, reajuste_pct = p_pct, reajuste_em = coalesce(p_em, (ans_privado.hoje() + interval '1 year')::date) where id = c.id returning * into c;
    perform set_config('ans.g6_como', '', true);
    perform ans_privado.fixo_contrato(c);
    update public.ans_lancamentos l set valor = novo where c.fixo_id is not null and l.fixo_id = c.fixo_id and l.pago_em is null and l.vencimento >= ans_privado.hoje();
  else
    update public.ans_contratos set reajuste_pct = round(p_pct, 2), reajuste_em = coalesce(p_em, reajuste_em, (inicio + interval '1 year')::date) where id = c.id returning * into c;
  end if;
  return jsonb_build_object('valor', c.valor, 'reajuste_pct', c.reajuste_pct, 'reajuste_em', c.reajuste_em);
end $$;

-- painel da cobrança dos contratos. Quem não é do Financeiro vê mensalidades, reajustes e renovações; atraso e histórico só o Financeiro
create or replace function public.ans_contratos_cobranca(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje(); fin boolean; m date := date_trunc('month', ans_privado.hoje())::date; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not (ans_privado.pode(p_espaco, 'vertudo') or ans_privado.pode(p_espaco, 'financeiro')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  fin := ans_privado.pode(p_espaco, 'financeiro');
  with cs as (select c.*, cl.nome cliente, cl.telefone from public.ans_contratos c join public.ans_clientes cl on cl.id = c.cliente_id
      where c.espaco = p_espaco and c.situacao = 'ativo' and c.unidade_id in (select ans_privado.minhas_unidades()))
  select jsonb_build_object('hoje', h, 'financeiro', fin,
    'mes', coalesce((select jsonb_agg(jsonb_build_object('id', cs.id, 'numero', cs.numero, 'titulo', cs.titulo, 'cliente', cs.cliente, 'cliente_id', cs.cliente_id, 'valor', cs.valor, 'dia', cs.dia_cobranca,
        'conta', l.id, 'vencimento', l.vencimento, 'pago_em', l.pago_em, 'conta_valor', l.valor) order by cs.dia_cobranca nulls last, cs.numero)
      from cs left join public.ans_lancamentos l on l.fixo_id = cs.fixo_id and cs.fixo_id is not null and l.competencia = m where cs.valor > 0), '[]'),
    'reajustes', coalesce((select jsonb_agg(jsonb_build_object('id', cs.id, 'numero', cs.numero, 'titulo', cs.titulo, 'cliente', cs.cliente, 'valor', cs.valor, 'pct', cs.reajuste_pct, 'em', cs.reajuste_em,
        'novo', round(cs.valor * (1 + cs.reajuste_pct / 100), 2), 'dias', cs.reajuste_em - h) order by cs.reajuste_em) from cs where cs.reajuste_em <= h + 30 and cs.valor > 0), '[]'),
    'renovar', coalesce((select jsonb_agg(jsonb_build_object('id', cs.id, 'numero', cs.numero, 'titulo', cs.titulo, 'cliente', cs.cliente, 'telefone', cs.telefone, 'valor', cs.valor, 'fim', cs.fim, 'dias', cs.fim - h) order by cs.fim)
      from cs where cs.fim is not null and cs.fim <= h + 30), '[]'),
    'proximos_reajustes', coalesce((select jsonb_agg(jsonb_build_object('id', cs.id, 'numero', cs.numero, 'cliente', cs.cliente, 'valor', cs.valor, 'pct', cs.reajuste_pct, 'em', cs.reajuste_em) order by cs.reajuste_em) from cs where cs.valor > 0), '[]'),
    'historico_reajustes', coalesce((select jsonb_agg(x.j order by x.criado desc) from (select jsonb_build_object('numero', c.numero, 'cliente', cl.nome, 'em', z.em, 'pct', z.pct, 'de', z.valor_antes, 'para', z.valor_depois, 'como', z.como,
        'por', case when z.por is not null then ans_privado.nome_de(p_espaco, z.por) end) j, z.criado from public.ans_contrato_reajustes z join public.ans_contratos c on c.id = z.contrato_id join public.ans_clientes cl on cl.id = c.cliente_id
        where z.espaco = p_espaco and c.unidade_id in (select ans_privado.minhas_unidades()) order by z.criado desc limit 40) x), '[]'),
    'atraso', case when fin then coalesce((select jsonb_agg(y.j order by y.dias desc, y.total desc) from (
        select jsonb_build_object('cliente_id', a.cliente_id, 'nome', coalesce(k.nome, 'Sem cliente'), 'telefone', k.telefone, 'total', sum(a.valor), 'dias', max(h - a.vencimento), 'n', count(*),
          'contrato', bool_or(a.fixo_id is not null and exists (select 1 from public.ans_contratos c where c.fixo_id = a.fixo_id)),
          'contas', jsonb_agg(jsonb_build_object('id', a.id, 'descricao', a.descricao, 'valor', a.valor, 'vencimento', a.vencimento, 'atraso', h - a.vencimento) order by a.vencimento),
          'ultima', (select jsonb_build_object('por', ans_privado.nome_de(p_espaco, b.por), 'em', b.criado) from public.ans_cobrancas b where b.cliente_id is not distinct from a.cliente_id and b.espaco = p_espaco order by b.criado desc limit 1),
          'vezes', (select count(*) from public.ans_cobrancas b where b.espaco = p_espaco and b.lancamento_id = any(array_agg(a.id)))) j, max(h - a.vencimento) dias, sum(a.valor) total
        from public.ans_lancamentos a left join public.ans_clientes k on k.id = a.cliente_id
        where a.espaco = p_espaco and a.tipo = 'entrada' and a.pago_em is null and a.estorno_de is null and a.vencimento < h
          and (a.unidade_id in (select ans_privado.minhas_unidades()) or (a.unidade_id is null and ans_privado.na_unidade(p_espaco, null)))
        group by a.cliente_id, k.nome, k.telefone order by max(h - a.vencimento) desc limit 300) y), '[]') end,
    'cobrancas', case when fin then coalesce((select jsonb_agg(x.j order by x.criado desc) from (select jsonb_build_object('id', b.id, 'cliente', coalesce(k.nome, 'Sem cliente'), 'conta', l.descricao, 'valor', b.valor,
        'etapa', b.etapa, 'por', ans_privado.nome_de(p_espaco, b.por), 'em', b.criado, 'pago', l.pago_em is not null) j, b.criado
        from public.ans_cobrancas b join public.ans_lancamentos l on l.id = b.lancamento_id left join public.ans_clientes k on k.id = b.cliente_id
        where b.espaco = p_espaco and (l.unidade_id in (select ans_privado.minhas_unidades()) or (l.unidade_id is null and ans_privado.na_unidade(p_espaco, null))) order by b.criado desc limit 80) x), '[]') end) into r;
  return r;
end $$;

-- ============================================================ 2 · estoque por local
-- carro (ou outro local) de um técnico ou aplicador. Só quem cuida do estoque cria e muda.
create or replace function public.ans_est_local_salvar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := nullif(p ->> 'id', '')::uuid; u uuid := nullif(p ->> 'unidade_id', '')::uuid; q uuid := nullif(p ->> 'usuario', '')::uuid; nm text := btrim(coalesce(p ->> 'nome', '')); at boolean := coalesce((p ->> 'ativo')::boolean, true); r uuid;
begin
  perform ans_privado.exige(p_espaco, 'estoque'); perform ans_privado.exige_plano(p_espaco, 'estoque');
  if char_length(nm) not between 1 and 60 then raise exception 'Dê um nome ao local (ex.: Carro do Jonas).'; end if;
  if u is null or not exists (select 1 from public.ans_unidades where id = u and espaco = p_espaco) then raise exception 'Escolha a unidade do local.'; end if;
  perform ans_privado.exige_unidade(p_espaco, u);
  if q is not null and not exists (select 1 from public.nexo_membros where espaco = p_espaco and usuario = q) then raise exception 'Essa pessoa não está na equipe.'; end if;
  if q is not null and at and exists (select 1 from public.ans_est_locais where espaco = p_espaco and usuario = q and ativo and id is distinct from i) then raise exception 'Essa pessoa já tem um carro cadastrado.'; end if;
  if i is null then insert into public.ans_est_locais (espaco, unidade_id, nome, usuario, ativo) values (p_espaco, u, nm, q, at) returning id into r;
  else
    if not exists (select 1 from public.ans_est_locais where id = i and espaco = p_espaco) then raise exception 'Local não encontrado.'; end if;
    if not at and exists (select 1 from public.ans_est_local_saldos where local_id = i and qtd > 0) then raise exception 'Este local ainda tem material. Devolva tudo ao depósito antes de desativar.'; end if;
    if exists (select 1 from public.ans_est_locais where id = i and unidade_id <> u) and exists (select 1 from public.ans_est_local_saldos where local_id = i and qtd > 0) then raise exception 'Com material dentro, o local não muda de unidade.'; end if;
    update public.ans_est_locais set nome = nm, unidade_id = u, usuario = q, ativo = at where id = i returning id into r;
  end if;
  return r;
end $$;
-- quanto está no depósito (o que a unidade tem menos o que está nos carros)
create or replace function ans_privado.g6_deposito(i uuid, u uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select s.qtd from public.ans_saldos s where s.item_id = i and s.unidade_id = u), 0)
    - coalesce((select sum(x.qtd) from public.ans_est_local_saldos x join public.ans_est_locais l on l.id = x.local_id where x.item_id = i and l.unidade_id = u), 0) $$;
-- carro da pessoa na unidade
create or replace function ans_privado.g6_carro(e uuid, pessoa uuid, u uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select l.id from public.ans_est_locais l where l.espaco = e and l.usuario = pessoa and l.ativo and (u is null or l.unidade_id = u) limit 1 $$;

-- leva do depósito para o carro (ou devolve, com volta = true). Cada linha: item_id e qtd, e lote_id (lote do estoque) ou dd_lote_id (lote da dedetização)
create or replace function public.ans_est_transferir(p_espaco uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare lc public.ans_est_locais; x jsonb; it public.ans_itens; q numeric; lt public.ans_lotes; dl public.ans_dedet_lotes; vol boolean := coalesce((p ->> 'volta')::boolean, false); tem_ numeric; ob text := nullif(left(btrim(coalesce(p ->> 'obs', '')), 200), ''); n int := 0;
begin
  perform ans_privado.exige(p_espaco, 'estoque'); perform ans_privado.exige_plano(p_espaco, 'estoque');
  select * into lc from public.ans_est_locais where id = nullif(p ->> 'local_id', '')::uuid and espaco = p_espaco and ativo for update;
  if not found then raise exception 'Escolha o carro.'; end if;
  perform ans_privado.exige_unidade(p_espaco, lc.unidade_id);
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') = 0 or jsonb_array_length(p -> 'itens') > 100 then raise exception 'Escolha o que vai.'; end if;
  perform pg_advisory_xact_lock(hashtext('g6est' || lc.unidade_id::text));
  for x in select * from jsonb_array_elements(p -> 'itens') loop
    q := round(coalesce((x ->> 'qtd')::numeric, 0), 3);
    if q <= 0 or q > 1000000 then raise exception 'Confira as quantidades.'; end if;
    if nullif(x ->> 'dd_lote_id', '') is not null then
      select * into dl from public.ans_dedet_lotes where id = (x ->> 'dd_lote_id')::uuid and espaco = p_espaco; if not found then raise exception 'Lote não encontrado.'; end if;
      select coalesce(sum(z.qtd), 0) into tem_ from public.ans_est_local_ddlotes z where z.lote_id = dl.id;
      if not vol and dl.saldo is not null and coalesce(dl.saldo, dl.qtd) - tem_ < q then raise exception 'No depósito só tem % do lote %.', replace(trim_scale(round(greatest(coalesce(dl.saldo, dl.qtd) - tem_, 0), 3))::text, '.', ','), dl.lote; end if;
      if vol and coalesce((select z.qtd from public.ans_est_local_ddlotes z where z.local_id = lc.id and z.lote_id = dl.id), 0) < q then raise exception 'O carro não tem tudo isso do lote %.', dl.lote; end if;
      insert into public.ans_est_local_ddlotes (local_id, lote_id, espaco, qtd) values (lc.id, dl.id, p_espaco, case when vol then 0 else q end) on conflict (local_id, lote_id) do update set qtd = public.ans_est_local_ddlotes.qtd + case when vol then -q else q end;
      insert into public.ans_est_local_movs (espaco, local_id, dd_lote_id, tipo, qtd, obs) values (p_espaco, lc.id, dl.id, case when vol then 'devolve' else 'leva' end, case when vol then -q else q end, ob);
      n := n + 1; continue;
    end if;
    select * into it from public.ans_itens where id = nullif(x ->> 'item_id', '')::uuid and espaco = p_espaco;
    if not found or it.tipo <> 'produto' then raise exception 'Produto não encontrado.'; end if;
    if not vol and ans_privado.g6_deposito(it.id, lc.unidade_id) < q then raise exception 'No depósito só tem % de %.', replace(trim_scale(round(greatest(ans_privado.g6_deposito(it.id, lc.unidade_id), 0), 3))::text, '.', ','), it.nome; end if;
    if vol and coalesce((select z.qtd from public.ans_est_local_saldos z where z.local_id = lc.id and z.item_id = it.id), 0) < q then raise exception 'O carro não tem tudo isso de %.', it.nome; end if;
    lt := null;
    if nullif(x ->> 'lote_id', '') is not null then
      select * into lt from public.ans_lotes where id = (x ->> 'lote_id')::uuid and item_id = it.id and unidade_id = lc.unidade_id; if not found then raise exception 'Lote não encontrado.'; end if;
      select coalesce(sum(z.qtd), 0) into tem_ from public.ans_est_local_lotes z where z.lote_id = lt.id;
      if not vol and lt.saldo - tem_ < q then raise exception 'No depósito só tem % desse lote.', replace(trim_scale(round(greatest(lt.saldo - tem_, 0), 3))::text, '.', ','); end if;
      if vol and coalesce((select z.qtd from public.ans_est_local_lotes z where z.local_id = lc.id and z.lote_id = lt.id), 0) < q then raise exception 'O carro não tem tudo isso desse lote.'; end if;
      insert into public.ans_est_local_lotes (local_id, lote_id, espaco, qtd) values (lc.id, lt.id, p_espaco, case when vol then 0 else q end) on conflict (local_id, lote_id) do update set qtd = public.ans_est_local_lotes.qtd + case when vol then -q else q end;
    end if;
    insert into public.ans_est_local_saldos (local_id, item_id, espaco, qtd) values (lc.id, it.id, p_espaco, case when vol then 0 else q end) on conflict (local_id, item_id) do update set qtd = public.ans_est_local_saldos.qtd + case when vol then -q else q end;
    insert into public.ans_est_local_movs (espaco, local_id, item_id, lote_id, tipo, qtd, obs) values (p_espaco, lc.id, it.id, lt.id, case when vol then 'devolve' else 'leva' end, case when vol then -q else q end, ob);
    n := n + 1;
  end loop;
  return n;
end $$;

-- contagem de um local: o carro (local_id) ou o depósito (sem local_id). A diferença acerta o estoque da unidade e fica anotada.
create or replace function public.ans_est_contar_local(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := nullif(p ->> 'unidade_id', '')::uuid; lc public.ans_est_locais; x jsonb; it public.ans_itens; q numeric; atual numeric; d numeric; n int := 0; dif int := 0; nome text;
begin
  perform ans_privado.exige(p_espaco, 'estoque'); perform ans_privado.exige_plano(p_espaco, 'estoque');
  if nullif(p ->> 'local_id', '') is not null then
    select * into lc from public.ans_est_locais where id = (p ->> 'local_id')::uuid and espaco = p_espaco and ativo; if not found then raise exception 'Local não encontrado.'; end if; u := lc.unidade_id; nome := lc.nome;
  else nome := 'depósito'; end if;
  if u is null or not exists (select 1 from public.ans_unidades where id = u and espaco = p_espaco) then raise exception 'Escolha a unidade.'; end if;
  perform ans_privado.exige_unidade(p_espaco, u);
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') = 0 or jsonb_array_length(p -> 'itens') > 500 then raise exception 'Conte pelo menos um produto.'; end if;
  perform pg_advisory_xact_lock(hashtext('g6est' || u::text));
  perform set_config('ans.razao', 'erro_contagem', true);
  for x in select * from jsonb_array_elements(p -> 'itens') loop
    select * into it from public.ans_itens where id = nullif(x ->> 'item_id', '')::uuid and espaco = p_espaco and tipo = 'produto'; if not found then raise exception 'Produto não encontrado.'; end if;
    q := round(coalesce((x ->> 'qtd')::numeric, -1), 3); if q < 0 or q > 10000000 then raise exception 'Confira a quantidade de %.', it.nome; end if;
    if lc.id is not null then
      atual := coalesce((select z.qtd from public.ans_est_local_saldos z where z.local_id = lc.id and z.item_id = it.id), 0); d := q - atual;
      if d <> 0 then
        insert into public.ans_est_local_saldos (local_id, item_id, espaco, qtd) values (lc.id, it.id, p_espaco, q) on conflict (local_id, item_id) do update set qtd = excluded.qtd;
        insert into public.ans_est_local_movs (espaco, local_id, item_id, tipo, qtd, obs) values (p_espaco, lc.id, it.id, 'contagem', d, 'Contagem: tinha ' || replace(trim_scale(atual)::text, '.', ',') || ', contou ' || replace(trim_scale(q)::text, '.', ','));
      end if;
    else
      atual := ans_privado.g6_deposito(it.id, u); d := q - atual;
    end if;
    if d <> 0 then perform ans_privado.mexe_estoque(p_espaco, it.id, u, d, 'ajuste', left('Contagem do ' || nome, 200), null); dif := dif + 1; end if;
    if d = 0 then insert into public.ans_contado (item_id, unidade_id, espaco, em, por) values (it.id, u, p_espaco, now(), auth.uid()) on conflict (item_id, unidade_id) do update set em = excluded.em, por = excluded.por; end if;
    n := n + 1;
  end loop;
  perform set_config('ans.razao', '', true);
  return jsonb_build_object('contados', n, 'diferencas', dif);
end $$;

-- a OS que dá baixa no material: sai do carro de quem é responsável pela OS (o que faltar sai do depósito). Devolução volta para o mesmo carro.
-- o lote do carro tem preferência na baixa (o 09 lê ans.lote)
create or replace function ans_privado.g6_mov_antes() returns trigger language plpgsql security definer set search_path = '' as $$
declare lid uuid;
begin
  if new.pedido_id is null or new.qtd >= 0 or coalesce(current_setting('ans.lote', true), '') <> '' then return new; end if;
  select ll.lote_id into lid from public.ans_est_local_lotes ll join public.ans_lotes l on l.id = ll.lote_id join public.ans_est_locais c on c.id = ll.local_id join public.ans_pedidos p on p.id = new.pedido_id
    where c.usuario = p.responsavel and c.ativo and c.unidade_id = new.unidade_id and l.item_id = new.item_id and ll.qtd > 0 and l.saldo > 0 order by l.validade nulls last, l.criado limit 1;
  if lid is not null then perform set_config('ans.lote', lid::text, true); perform set_config('ans.g6_lote', '1', true); end if;
  return new;
end $$;
create or replace function ans_privado.g6_mov_carro() returns trigger language plpgsql security definer set search_path = '' as $$
declare car uuid; tira numeric; r record; resto numeric; tot numeric; noc numeric;
begin
  if coalesce(current_setting('ans.g6_lote', true), '') = '1' then perform set_config('ans.lote', '', true); perform set_config('ans.g6_lote', '', true); end if;
  if new.pedido_id is not null and new.qtd < 0 then
    select ans_privado.g6_carro(new.espaco, p.responsavel, new.unidade_id) into car from public.ans_pedidos p where p.id = new.pedido_id;
    if car is not null then
      tira := least(coalesce((select z.qtd from public.ans_est_local_saldos z where z.local_id = car and z.item_id = new.item_id), 0), -new.qtd);
      if tira > 0 then
        update public.ans_est_local_saldos set qtd = qtd - tira where local_id = car and item_id = new.item_id;
        insert into public.ans_est_local_movs (espaco, local_id, item_id, tipo, qtd, pedido_id, obs, por) values (new.espaco, car, new.item_id, 'baixa_os', -tira, new.pedido_id, left(new.motivo, 200), new.criado_por);
      end if;
      for r in select s.lote_id, s.qtd from public.ans_lote_saidas s where s.movimento_id = new.id and s.qtd > 0 loop
        tira := least(coalesce((select z.qtd from public.ans_est_local_lotes z where z.local_id = car and z.lote_id = r.lote_id), 0), r.qtd);
        if tira > 0 then
          update public.ans_est_local_lotes set qtd = qtd - tira where local_id = car and lote_id = r.lote_id;
          insert into public.ans_est_local_movs (espaco, local_id, item_id, lote_id, tipo, qtd, pedido_id, por) values (new.espaco, car, new.item_id, r.lote_id, 'baixa_os', 0, new.pedido_id, new.criado_por);
        end if;
      end loop;
    end if;
  elsif new.pedido_id is not null and new.qtd > 0 then
    resto := new.qtd;
    for r in select m.local_id, -sum(m.qtd) q from public.ans_est_local_movs m where m.pedido_id = new.pedido_id and m.item_id = new.item_id and m.lote_id is null and m.tipo in ('baixa_os','volta_os') group by m.local_id having -sum(m.qtd) > 0 loop
      exit when resto <= 0; tira := least(r.q, resto);
      insert into public.ans_est_local_saldos (local_id, item_id, espaco, qtd) values (r.local_id, new.item_id, new.espaco, tira) on conflict (local_id, item_id) do update set qtd = public.ans_est_local_saldos.qtd + tira;
      insert into public.ans_est_local_movs (espaco, local_id, item_id, tipo, qtd, pedido_id, obs, por) values (new.espaco, r.local_id, new.item_id, 'volta_os', tira, new.pedido_id, left(new.motivo, 200), new.criado_por);
      resto := resto - tira;
    end loop;
  end if;
  -- nunca mais no carro do que a unidade tem: quando o total cai (perda, contagem, outra baixa), o carro acompanha
  if new.qtd < 0 then
    select coalesce(s.qtd, 0) into tot from public.ans_saldos s where s.item_id = new.item_id and s.unidade_id = new.unidade_id;
    select coalesce(sum(z.qtd), 0) into noc from public.ans_est_local_saldos z join public.ans_est_locais l on l.id = z.local_id where z.item_id = new.item_id and l.unidade_id = new.unidade_id;
    resto := noc - greatest(coalesce(tot, 0), 0);
    if resto > 0 then
      for r in select z.local_id, z.qtd from public.ans_est_local_saldos z join public.ans_est_locais l on l.id = z.local_id where z.item_id = new.item_id and l.unidade_id = new.unidade_id and z.qtd > 0 order by z.qtd desc loop
        exit when resto <= 0; tira := least(r.qtd, resto);
        update public.ans_est_local_saldos set qtd = qtd - tira where local_id = r.local_id and item_id = new.item_id;
        insert into public.ans_est_local_movs (espaco, local_id, item_id, tipo, qtd, obs, por) values (new.espaco, r.local_id, new.item_id, 'acerto', -tira, 'O estoque da unidade ficou menor que o do carro', new.criado_por);
        resto := resto - tira;
      end loop;
    end if;
    for r in select l.id, l.saldo, coalesce(sum(z.qtd), 0) noc from public.ans_lote_saidas s join public.ans_lotes l on l.id = s.lote_id join public.ans_est_local_lotes z on z.lote_id = l.id where s.movimento_id = new.id group by l.id, l.saldo having coalesce(sum(z.qtd), 0) > l.saldo loop
      resto := r.noc - r.saldo;
      update public.ans_est_local_lotes z set qtd = greatest(0, z.qtd - least(z.qtd, resto)) where z.lote_id = r.id and z.local_id = (select y.local_id from public.ans_est_local_lotes y where y.lote_id = r.id order by y.qtd desc limit 1);
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists g6_mov_antes on public.ans_movimentos;
create trigger g6_mov_antes before insert on public.ans_movimentos for each row execute function ans_privado.g6_mov_antes();
drop trigger if exists zz_g6_mov_carro on public.ans_movimentos; -- o nome com zz roda depois do mov_estoque (que baixa o lote)
create trigger zz_g6_mov_carro after insert on public.ans_movimentos for each row execute function ans_privado.g6_mov_carro();
-- dedetização: o produto usado de cada lote (baixa_lotes da aplicação) sai do carro do aplicador; o acerto para menos volta ao mesmo carro
create or replace function ans_privado.g6_ddlote_carro() returns trigger language plpgsql security definer set search_path = '' as $$
declare k text; d numeric; car uuid; tira numeric; r record; resto numeric; resp uuid; un uuid; tot numeric;
begin
  if new.baixa_lotes is not distinct from old.baixa_lotes then return null; end if;
  select p.responsavel, p.unidade_id into resp, un from public.ans_pedidos p where p.id = new.pedido_id;
  car := coalesce(ans_privado.g6_carro(new.espaco, resp, un), ans_privado.g6_carro(new.espaco, resp, null));
  for k in select jsonb_object_keys(coalesce(new.baixa_lotes, '{}')) union select jsonb_object_keys(coalesce(old.baixa_lotes, '{}')) loop
    d := coalesce((new.baixa_lotes ->> k)::numeric, 0) - coalesce((old.baixa_lotes ->> k)::numeric, 0);
    if d > 0 and car is not null then
      tira := least(coalesce((select z.qtd from public.ans_est_local_ddlotes z where z.local_id = car and z.lote_id = k::uuid), 0), d);
      if tira > 0 then
        update public.ans_est_local_ddlotes set qtd = qtd - tira where local_id = car and lote_id = k::uuid;
        insert into public.ans_est_local_movs (espaco, local_id, dd_lote_id, tipo, qtd, pedido_id, obs) values (new.espaco, car, k::uuid, 'baixa_os', -tira, new.pedido_id, 'Produto usado na aplicação');
      end if;
    elsif d < 0 then
      resto := -d;
      for r in select m.local_id, -sum(m.qtd) q from public.ans_est_local_movs m where m.pedido_id = new.pedido_id and m.dd_lote_id = k::uuid and m.tipo in ('baixa_os','volta_os') group by m.local_id having -sum(m.qtd) > 0 loop
        exit when resto <= 0; tira := least(r.q, resto);
        update public.ans_est_local_ddlotes set qtd = qtd + tira where local_id = r.local_id and lote_id = k::uuid;
        insert into public.ans_est_local_movs (espaco, local_id, dd_lote_id, tipo, qtd, pedido_id, obs) values (new.espaco, r.local_id, k::uuid, 'volta_os', tira, new.pedido_id, 'Acerto do que foi usado');
        resto := resto - tira;
      end loop;
    end if;
    -- o carro nunca fica com mais do que o lote tem
    select coalesce(l.saldo, l.qtd) into tot from public.ans_dedet_lotes l where l.id = k::uuid;
    if tot is not null then
      resto := coalesce((select sum(z.qtd) from public.ans_est_local_ddlotes z where z.lote_id = k::uuid), 0) - greatest(tot, 0);
      for r in select z.local_id, z.qtd from public.ans_est_local_ddlotes z where z.lote_id = k::uuid and z.qtd > 0 order by z.qtd desc loop
        exit when resto <= 0; tira := least(r.qtd, resto); update public.ans_est_local_ddlotes set qtd = qtd - tira where local_id = r.local_id and lote_id = k::uuid; resto := resto - tira;
      end loop;
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists g6_ddlote_carro on public.ans_aplicacoes;
create trigger g6_ddlote_carro after update of baixa_lotes on public.ans_aplicacoes for each row execute function ans_privado.g6_ddlote_carro();

-- saldo por local na unidade. Quem cuida do estoque vê tudo; o técnico vê só o carro dele.
create or replace function public.ans_est_por_local(p_espaco uuid, p_unidade uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := p_unidade; tudo boolean; meu uuid; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'estoque');
  tudo := ans_privado.pode(p_espaco, 'estoque');
  if not tudo then
    select l.id, l.unidade_id into meu, u from public.ans_est_locais l where l.espaco = p_espaco and l.usuario = auth.uid() and l.ativo limit 1;
    if meu is null then return jsonb_build_object('tudo', false, 'locais', '[]'::jsonb, 'itens', '[]'::jsonb, 'lotes', '[]'::jsonb, 'ddlotes', '[]'::jsonb, 'movs', '[]'::jsonb); end if;
  end if;
  if u is null then select x.id into u from public.ans_unidades x where x.espaco = p_espaco and x.id in (select ans_privado.minhas_unidades()) order by x.criado limit 1; end if;
  if u is null or not ans_privado.na_unidade(p_espaco, u) then raise exception 'A sua conta não tem acesso a esta unidade.'; end if;
  with lc as (select l.* from public.ans_est_locais l where l.espaco = p_espaco and l.unidade_id = u and l.ativo and (tudo or l.id = meu)),
  it as (select i.id, i.nome, i.unidade, i.codigo, coalesce(s.qtd, 0) total, i.minimo from public.ans_itens i left join public.ans_saldos s on s.item_id = i.id and s.unidade_id = u
    where i.espaco = p_espaco and i.tipo = 'produto' and i.controla and i.ativo and (tudo or exists (select 1 from public.ans_est_local_saldos z where z.item_id = i.id and z.local_id = meu and z.qtd > 0)))
  select jsonb_build_object('tudo', tudo, 'unidade', u, 'meu', meu,
    'locais', coalesce((select jsonb_agg(jsonb_build_object('id', lc.id, 'nome', lc.nome, 'usuario', lc.usuario, 'pessoa', case when lc.usuario is not null then ans_privado.nome_de(p_espaco, lc.usuario) end) order by lc.nome) from lc), '[]'),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('id', it.id, 'nome', it.nome, 'unidade', it.unidade, 'codigo', it.codigo, 'total', case when tudo then it.total end, 'minimo', it.minimo,
        'deposito', case when tudo then it.total - coalesce((select sum(z.qtd) from public.ans_est_local_saldos z join lc on lc.id = z.local_id where z.item_id = it.id), 0) end,
        'locais', coalesce((select jsonb_object_agg(z.local_id, z.qtd) from public.ans_est_local_saldos z join lc on lc.id = z.local_id where z.item_id = it.id and z.qtd > 0), '{}')) order by it.nome) from it), '[]'),
    'lotes', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'item_id', l.item_id, 'item', i.nome, 'lote', l.lote, 'validade', l.validade, 'saldo', case when tudo then l.saldo end,
        'locais', coalesce((select jsonb_object_agg(z.local_id, z.qtd) from public.ans_est_local_lotes z join lc on lc.id = z.local_id where z.lote_id = l.id and z.qtd > 0), '{}')) order by i.nome, l.validade nulls last)
      from public.ans_lotes l join public.ans_itens i on i.id = l.item_id where l.espaco = p_espaco and l.unidade_id = u and l.saldo > 0 and (tudo or exists (select 1 from public.ans_est_local_lotes z where z.lote_id = l.id and z.local_id = meu and z.qtd > 0))), '[]'),
    'ddlotes', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'produto', dp.nome, 'lote', l.lote, 'validade', l.validade, 'saldo', case when tudo then coalesce(l.saldo, l.qtd) end, 'unidade', dp.un_uso,
        'locais', coalesce((select jsonb_object_agg(z.local_id, z.qtd) from public.ans_est_local_ddlotes z join lc on lc.id = z.local_id where z.lote_id = l.id and z.qtd > 0), '{}')) order by dp.nome, l.validade nulls last)
      from public.ans_dedet_lotes l join public.ans_dedet_produtos dp on dp.id = l.produto_id where l.espaco = p_espaco and l.ativo
        and (tudo or exists (select 1 from public.ans_est_local_ddlotes z where z.lote_id = l.id and z.local_id = meu and z.qtd > 0))), '[]'),
    'movs', coalesce((select jsonb_agg(x.j order by x.criado desc) from (select jsonb_build_object('id', m.id, 'local', lc.nome, 'item', coalesce(i.nome, dp.nome), 'lote', coalesce(l.lote, dl.lote), 'tipo', m.tipo, 'qtd', m.qtd,
        'pedido_id', m.pedido_id, 'numero', p.numero, 'obs', m.obs, 'por', case when m.por is not null then ans_privado.nome_de(p_espaco, m.por) end, 'em', m.criado) j, m.criado
      from public.ans_est_local_movs m join lc on lc.id = m.local_id left join public.ans_itens i on i.id = m.item_id left join public.ans_lotes l on l.id = m.lote_id
        left join public.ans_dedet_lotes dl on dl.id = m.dd_lote_id left join public.ans_dedet_produtos dp on dp.id = dl.produto_id left join public.ans_pedidos p on p.id = m.pedido_id
      where not (m.tipo = 'baixa_os' and m.qtd = 0) order by m.criado desc limit 80) x), '[]')) into r;
  return r;
end $$;

-- ============================================================ 3 · painel Resultado (só gestão)
-- serviços entregues no período: o que já foi recebido deles, o custo de entrada do material, a comissão e a margem.
-- Mensalidades de contrato recebidas no período entram no contrato e no cliente. Tempo da OS: da chegada (ou do começo) até a saída (ou o fim); menos de 2 minutos ou mais de 3 dias não conta (botão tocado sem querer).
create or replace function public.ans_resultado_geral(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; ids uuid[]; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'gestao') then raise exception 'O painel Resultado é só para a gestão.'; end if;
  if not ans_privado.acao(p_espaco, 'custo') then raise exception 'O seu cargo não permite ver custo e lucro.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'resultado');
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 400 then raise exception 'Escolha um período de até um ano.'; end if;
  select coalesce(array_agg(x.id), '{}') into ids from public.ans_pedidos x where x.espaco = p_espaco and x.etapa = 'concluido' and x.concluido_em >= i and x.concluido_em < f and x.unidade_id in (select ans_privado.minhas_unidades());
  with l as (select cl.pedido_id, sum(cl.custo * cl.parte / 100) custo, sum(cl.valor) comissao from ans_privado.comissao_linhas(p_espaco, ids) cl group by 1),
  rc as (select x.pedido_id, sum(x.valor) v from public.ans_lancamentos x where x.espaco = p_espaco and x.pedido_id = any(ids) and x.tipo = 'entrada' and x.pago_em is not null and x.estorno_de is null
      and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = x.id) group by 1),
  z as (select p.id pedido_id, p.cliente_id, p.contrato_id, p.responsavel,
      coalesce((select pi.descricao from public.ans_pedido_itens pi join public.ans_itens it on it.id = pi.item_id and it.tipo = 'servico' where pi.pedido_id = p.id order by pi.qtd * pi.preco desc, pi.ordem limit 1), p.titulo) tipo,
      coalesce(rc.v, 0) recebido, coalesce(l.custo, 0) material, coalesce(l.comissao, 0) comissao,
      case when coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em) >= interval '2 minutes' and coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em) < interval '3 days'
        then extract(epoch from coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em)) / 60 end minutos
    from public.ans_pedidos p left join l on l.pedido_id = p.id left join rc on rc.pedido_id = p.id where p.id = any(ids)),
  mz as (select null::uuid pedido_id, c.cliente_id, c.id contrato_id, null::uuid responsavel, 'Mensalidade de contrato'::text tipo, sum(x.valor) recebido, 0::numeric material, 0::numeric comissao, null::numeric minutos
    from public.ans_lancamentos x join public.ans_contratos c on c.fixo_id = x.fixo_id and c.espaco = p_espaco
    where x.espaco = p_espaco and x.tipo = 'entrada' and x.fixo_id is not null and x.pago_em >= i and x.pago_em < f and x.estorno_de is null and c.unidade_id in (select ans_privado.minhas_unidades()) group by c.cliente_id, c.id),
  t as (select * from z union all select * from mz),
  b as (select 'tipo' d, t.tipo k, t.tipo nome, t.* from t
    union all select 'cliente', coalesce(t.cliente_id::text, '-'), coalesce((select c.nome from public.ans_clientes c where c.id = t.cliente_id), 'Sem cliente'), t.* from t
    union all select 'tecnico', coalesce(t.responsavel::text, '-'), case when t.responsavel is null then case when t.pedido_id is null then 'Mensalidades (sem técnico)' else 'Sem responsável' end else ans_privado.nome_de(p_espaco, t.responsavel) end, t.* from t
    union all select 'contrato', t.contrato_id::text, (select 'Contrato ' || c.numero || ': ' || c.titulo from public.ans_contratos c where c.id = t.contrato_id), t.* from t where t.contrato_id is not null),
  g as (select b.d, b.k, max(b.nome) nome, count(b.pedido_id) n, round(sum(b.recebido), 2) recebido, round(sum(b.material), 2) material, round(sum(b.comissao), 2) comissao,
      round(sum(b.recebido) - sum(b.material) - sum(b.comissao), 2) margem, round(avg(b.minutos)) minutos, count(b.minutos) com_tempo from b group by b.d, b.k)
  select jsonb_build_object('ini', p_ini, 'fim', p_fim,
    'resumo', (select jsonb_build_object('servicos', count(t.pedido_id), 'recebido', round(coalesce(sum(t.recebido), 0), 2), 'mensalidades', round(coalesce(sum(t.recebido) filter (where t.pedido_id is null), 0), 2),
      'material', round(coalesce(sum(t.material), 0), 2), 'comissao', round(coalesce(sum(t.comissao), 0), 2), 'margem', round(coalesce(sum(t.recebido) - sum(t.material) - sum(t.comissao), 0), 2),
      'minutos', round(avg(t.minutos)), 'com_tempo', count(t.minutos)) from t),
    'grupos', coalesce((select jsonb_object_agg(q.d, q.l) from (select g.d, jsonb_agg(jsonb_build_object('chave', g.k, 'nome', g.nome, 'n', g.n, 'recebido', g.recebido, 'material', g.material, 'comissao', g.comissao, 'margem', g.margem,
        'pct', case when g.recebido > 0 then round(g.margem * 100 / g.recebido, 1) end, 'minutos', g.minutos, 'com_tempo', g.com_tempo) order by g.recebido desc, g.nome) l from g group by g.d) q), '{}')) into r;
  return r;
end $$;

-- início e fim da OS pelo celular (também sem internet: o horário vem do aparelho, até 3 dias para trás)
create or replace function public.ans_os_tempo(p_pedido uuid, p_qual text, p_em timestamptz default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); em timestamptz := coalesce(p_em, now()); hora text;
begin
  if not ans_privado.pode(v.espaco, 'mover') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p_qual not in ('chegou','saiu') then raise exception 'Marque a chegada ou a saída.'; end if;
  if v.etapa in ('orcamento','cancelado') then raise exception 'Este pedido não está em andamento.'; end if;
  if em > now() + interval '5 minutes' or em < now() - interval '3 days' then raise exception 'Confira a hora do aparelho.'; end if;
  hora := to_char(em at time zone 'America/Sao_Paulo', 'HH24:MI');
  insert into public.ans_notas (espaco, pedido_id, tipo, texto, criado) values (v.espaco, v.id, 'nota', case when p_qual = 'chegou' then 'Chegou ao local às ' else 'Saiu do local às ' end || hora || '.', em);
  select * into v from public.ans_pedidos where id = v.id;
  return jsonb_build_object('chegou_em', v.chegou_em, 'saiu_em', v.saiu_em);
end $$;

-- ============================================================ 4 · funil de orçamentos
create or replace function public.ans_funil_orcamentos(p_espaco uuid, p_ini date, p_fim date, p_dias int default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; dd int; so_meus boolean; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not (ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'gestao')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 400 then raise exception 'Escolha um período de até um ano.'; end if;
  select coalesce(p_dias, c.g6_orc_dias, 3) into dd from public.ans_config c where c.espaco = p_espaco; dd := least(greatest(coalesce(dd, 3), 1), 60);
  so_meus := not ans_privado.pode(p_espaco, 'vertudo');
  with o as (select p.*, case when p.orc_saida = 'aprovado' then 'aprovado' when p.orc_saida = 'perdido' or (p.etapa = 'orcamento' and p.resposta = 'recusado') then 'perdido' when p.etapa = 'orcamento' then 'aberto' else 'aprovado' end sit
      from public.ans_pedidos p where p.espaco = p_espaco and p.orc_em >= i and p.orc_em < f and p.unidade_id in (select ans_privado.minhas_unidades()) and (not so_meus or p.criado_por = auth.uid() or p.responsavel = auth.uid())),
  sr as (select p.id, p.numero, p.titulo, p.cliente_id, p.total, p.orc_em, p.validade, p.orc_lembretes, p.orc_lembrado_em, (ans_privado.hoje() - (coalesce(p.orc_lembrado_em, p.orc_em) at time zone 'America/Sao_Paulo')::date) dias
      from public.ans_pedidos p where p.espaco = p_espaco and p.etapa = 'orcamento' and p.resposta is null and p.trava is null and p.orc_em is not null and p.unidade_id in (select ans_privado.minhas_unidades())
        and (not so_meus or p.criado_por = auth.uid() or p.responsavel = auth.uid()) and coalesce(p.orc_lembrado_em, p.orc_em) <= now() - make_interval(days => dd))
  select jsonb_build_object('dias', dd,
    'enviados', (select count(*) from o), 'aprovados', (select count(*) from o where sit = 'aprovado'), 'perdidos', (select count(*) from o where sit = 'perdido'), 'abertos', (select count(*) from o where sit = 'aberto'),
    'valor_enviado', (select coalesce(sum(total), 0) from o), 'valor_aprovado', (select coalesce(sum(total), 0) from o where sit = 'aprovado'), 'valor_perdido', (select coalesce(sum(total), 0) from o where sit = 'perdido'),
    'taxa', (select case when count(*) > 0 then round(count(*) filter (where sit = 'aprovado') * 100.0 / count(*), 1) end from o),
    'taxa_decididos', (select case when count(*) filter (where sit <> 'aberto') > 0 then round(count(*) filter (where sit = 'aprovado') * 100.0 / count(*) filter (where sit <> 'aberto'), 1) end from o),
    'ticket', (select round(avg(total), 2) from o where sit = 'aprovado'), 'dias_aprovar', (select round(avg(extract(epoch from orc_saida_em - orc_em) / 86400)::numeric, 1) from o where sit = 'aprovado' and orc_saida_em is not null),
    'motivos', coalesce((select jsonb_agg(jsonb_build_object('motivo', m.k, 'n', m.n, 'valor', m.v) order by m.n desc) from (select coalesce(case when o.etapa = 'orcamento' and o.resposta = 'recusado' then 'link' end, o.motivo_tipo, 'sem') k, count(*) n, sum(o.total) v from o where sit = 'perdido' group by 1) m), '[]'),
    'sem_resposta', coalesce((select jsonb_agg(jsonb_build_object('id', sr.id, 'numero', sr.numero, 'titulo', sr.titulo, 'cliente_id', sr.cliente_id, 'cliente', c.nome, 'telefone', c.telefone, 'total', sr.total, 'orc_em', sr.orc_em,
        'validade', sr.validade, 'lembretes', sr.orc_lembretes, 'lembrado_em', sr.orc_lembrado_em, 'dias', sr.dias) order by sr.dias desc, sr.total desc) from (select * from sr order by sr.dias desc limit 200) sr left join public.ans_clientes c on c.id = sr.cliente_id), '[]')) into r;
  return r;
end $$;
-- lembrei o cliente do orçamento (a mensagem sai pelo WhatsApp do aparelho; aqui fica anotado quem e quando)
create or replace function public.ans_orc_lembrei(p_pedido uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido);
begin
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa <> 'orcamento' then raise exception 'Este pedido não é mais orçamento.'; end if;
  update public.ans_pedidos set orc_lembrado_em = now(), orc_lembretes = orc_lembretes + 1, orc_em = coalesce(orc_em, criado) where id = v.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Lembrou o cliente do orçamento');
end $$;
-- orçamento perdido em 1 toque: cancela com o motivo escolhido (o mesmo cancelamento de sempre, que dá para reabrir)
create or replace function public.ans_orc_perdido(p_pedido uuid, p_tipo text, p_obs text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido);
begin
  if v.etapa <> 'orcamento' then raise exception 'Só orçamento é marcado como perdido. Para cancelar um pedido, use “Cancelar”.'; end if;
  if p_tipo is null or p_tipo not in ('preco','outro_lugar','desistiu','prazo','sem_peca','outro') then raise exception 'Escolha o motivo da perda.'; end if;
  if v.orc_em is null then update public.ans_pedidos set orc_em = criado where id = v.id; end if;
  perform public.ans_cancelar(p_pedido, p_tipo, coalesce(nullif(btrim(p_obs), ''), 'Orçamento perdido'), false);
end $$;

-- ============================================================ 5 · concluídos sem receber
create or replace function public.ans_sem_receber(p_espaco uuid, p_dias int default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare dd int; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'receber') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  select coalesce(p_dias, c.g6_sem_receber, 7) into dd from public.ans_config c where c.espaco = p_espaco; dd := least(greatest(coalesce(dd, 7), 1), 365);
  with s as (select p.id, p.numero, p.titulo, p.cliente_id, p.total, p.pago, p.concluido_em, ans_privado.hoje() - (p.concluido_em at time zone 'America/Sao_Paulo')::date dias,
      (select coalesce(sum(l.valor), 0) from public.ans_lancamentos l where l.pedido_id = p.id and l.tipo = 'entrada' and l.pago_em is null and l.estorno_de is null) aberto,
      (select min(l.vencimento) from public.ans_lancamentos l where l.pedido_id = p.id and l.tipo = 'entrada' and l.pago_em is null and l.estorno_de is null) vencimento
    from public.ans_pedidos p where p.espaco = p_espaco and p.etapa = 'concluido' and p.total > p.pago and p.concluido_em < now() - make_interval(days => dd) and p.unidade_id in (select ans_privado.minhas_unidades()))
  select jsonb_build_object('dias', dd, 'n', count(*), 'total', coalesce(sum(s.total - s.pago), 0),
    'lista', coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'numero', s.numero, 'titulo', s.titulo, 'cliente_id', s.cliente_id, 'cliente', c.nome, 'telefone', c.telefone, 'falta', s.total - s.pago, 'concluido_em', s.concluido_em,
      'dias', s.dias, 'vencimento', s.vencimento) order by s.dias desc, s.total desc) filter (where s.id is not null), '[]')) into r
  from (select * from s order by s.dias desc limit 200) s left join public.ans_clientes c on c.id = s.cliente_id;
  return r;
end $$;
-- prazos dos avisos (dias para "concluído sem receber" e "orçamento sem resposta")
create or replace function public.ans_g6_config(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if p ? 'sem_receber' and ((p ->> 'sem_receber')::int not between 1 and 120) then raise exception 'Escolha de 1 a 120 dias.'; end if;
  if p ? 'orc_dias' and ((p ->> 'orc_dias')::int not between 1 and 60) then raise exception 'Escolha de 1 a 60 dias.'; end if;
  update public.ans_config set g6_sem_receber = coalesce((p ->> 'sem_receber')::int, g6_sem_receber), g6_orc_dias = coalesce((p ->> 'orc_dias')::int, g6_orc_dias) where espaco = p_espaco;
end $$;
-- os avisos do Hoje numa viagem só (cada um só para quem pode ver)
create or replace function public.ans_avisos_g6(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje(); r jsonb := '{}'; x jsonb; u boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if ans_privado.pode(p_espaco, 'receber') then
    x := public.ans_sem_receber(p_espaco, null);
    r := r || jsonb_build_object('sem_receber', jsonb_build_object('dias', x -> 'dias', 'n', x -> 'n', 'total', x -> 'total', 'lista', (select coalesce(jsonb_agg(e), '[]') from (select e from jsonb_array_elements(x -> 'lista') e limit 6) z)));
  end if;
  if ans_privado.pode(p_espaco, 'vertudo') then
    r := r || jsonb_build_object('contratos', (select jsonb_build_object('reajustes', count(*) filter (where c.valor > 0 and c.reajuste_pct > 0 and c.reajuste_em <= h + 30), 'renovar', count(*) filter (where c.fim is not null and c.fim <= h + 30))
      from public.ans_contratos c where c.espaco = p_espaco and c.situacao = 'ativo' and c.unidade_id in (select ans_privado.minhas_unidades())));
  end if;
  return r;
end $$;

-- ============================================================ 6 · número da nota da prefeitura (a empresa emite no site da prefeitura e só anota aqui)
create or replace function public.ans_nota_prefeitura(p_pedido uuid, p_numero text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); n text := nullif(btrim(coalesce(p_numero, '')), '');
begin
  if not (ans_privado.pode(v.espaco, 'vender') or ans_privado.pode(v.espaco, 'receber') or ans_privado.pode(v.espaco, 'gestao')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Este pedido foi cancelado.'; end if;
  if n is not null and (char_length(n) > 30 or n !~ '^[0-9A-Za-z./ -]+$') then raise exception 'Escreva só o número da nota (até 30 letras e números).'; end if;
  if n is not distinct from v.nota_prefeitura then return; end if;
  update public.ans_pedidos set nota_prefeitura = n where id = v.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', case when n is null then 'Tirou o número da nota da prefeitura' else 'Anotou a nota da prefeitura nº ' || n end);
end $$;

-- ============================================================ quem pode chamar o quê
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_contratos_cobrar','ans_contrato_reajuste','ans_contratos_cobranca','ans_est_local_salvar','ans_est_transferir','ans_est_contar_local','ans_est_por_local',
      'ans_resultado_geral','ans_os_tempo','ans_funil_orcamentos','ans_orc_lembrei','ans_orc_perdido','ans_sem_receber','ans_g6_config','ans_avisos_g6','ans_nota_prefeitura'))
       or (ns.nspname = 'ans_privado' and p.proname in ('g6_pedido','g6_ponto','g6_contrato_valor','g6_deposito','g6_carro','g6_mov_antes','g6_mov_carro','g6_ddlote_carro')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
