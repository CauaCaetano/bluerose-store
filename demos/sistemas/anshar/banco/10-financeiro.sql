-- Anshar · funções novas de Financeiro (21/12/2026). Rodar depois do 06 (e do 07 ao 09). Manter igual em banco/ e app/banco/.
-- F1 comissão de verdade · F5 quem me deve e régua de cobrança · F4 orçamento por categoria · F10 fechamento de caixa por pessoa · F9 lucro por pedido.
-- Tudo por função (security definer) ou leitura com RLS; nada de gravar direto nas tabelas novas.

-- ============================================================ quem recebeu cada pagamento (F10)
-- até hoje só se sabia quem criou a conta; quem deu a baixa fica gravado daqui para a frente
alter table public.ans_lancamentos add column if not exists recebido_por uuid;
create function ans_privado.quem_recebeu() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.pago_em is null then new.recebido_por := null;
  elsif tg_op = 'INSERT' or old.pago_em is null then new.recebido_por := coalesce(auth.uid(), new.criado_por); end if;
  return new;
end $$;
create trigger quem_recebeu before insert or update of pago_em on public.ans_lancamentos for each row execute function ans_privado.quem_recebeu();
create index if not exists ans_lanc_un_pago on public.ans_lancamentos (unidade_id, pago_em) where pago_em is not null;
create index if not exists ans_lanc_receber on public.ans_lancamentos (espaco, vencimento) where pago_em is null and tipo = 'entrada';
create index if not exists ans_mov_ped_item on public.ans_movimentos (pedido_id, item_id) where pedido_id is not null;

-- ============================================================ tabelas novas
-- F9: custo que aparece depois (frete, comissão de fora, deslocamento...), mesmo com o pedido entregue
create table public.ans_pedido_custos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  tipo text not null check (tipo in ('frete','comissao','deslocamento','embalagem','taxa','outro')), descricao text check (char_length(descricao) <= 120), valor numeric(12,2) not null check (valor > 0 and valor <= 10000000),
  criado_por uuid default auth.uid(), criado timestamptz not null default now());
create index ans_pcustos_p on public.ans_pedido_custos (pedido_id);
create index ans_pcustos_e on public.ans_pedido_custos (espaco, criado desc);

-- F1: regra de comissão. Pessoa sem item = regra geral dela (sobre o vendido ou sobre o lucro). Item sem pessoa = regra do produto ou serviço para todos.
-- Item com pessoa = regra só dela naquele item. "fixo" = valor em reais por unidade vendida do item. A regra mais específica vence e a tela mostra qual venceu.
create table public.ans_comissao_regras (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  usuario uuid, item_id uuid references public.ans_itens(id) on delete cascade, base text not null default 'venda' check (base in ('venda','lucro','fixo')),
  pct numeric(5,2) check (pct between 0 and 100), valor numeric(12,2) check (valor between 0 and 1000000),
  check ((base = 'fixo' and valor is not null and item_id is not null) or (base <> 'fixo' and pct is not null)), check (usuario is not null or item_id is not null),
  criado_por uuid default auth.uid(), criado timestamptz not null default now());
create unique index ans_creg_u on public.ans_comissao_regras (espaco, coalesce(usuario, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(item_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index ans_creg_item on public.ans_comissao_regras (item_id) where item_id is not null;
-- duas pessoas dividindo a mesma venda (ex.: vendedor 70%, quem indicou 30%). Sem linha aqui, vai 100% para o responsável do pedido.
create table public.ans_comissao_partes (espaco uuid not null references public.nexo_espacos(id) on delete cascade, pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  usuario uuid not null, parte numeric(5,2) not null check (parte > 0 and parte <= 100), primary key (pedido_id, usuario));
create index ans_cpartes_u on public.ans_comissao_partes (espaco, usuario);
-- comissão paga (ou lançada para pagar). Apagar a conta a pagar desfaz; devolver o pagamento também.
create table public.ans_comissao_pagas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, usuario uuid not null,
  mes date not null check (extract(day from mes) = 1), valor numeric(12,2) not null check (valor > 0), lancamento_id uuid not null references public.ans_lancamentos(id) on delete cascade,
  por uuid default auth.uid(), criado timestamptz not null default now());
create index ans_cpagas on public.ans_comissao_pagas (espaco, mes, usuario);
create index ans_cpagas_l on public.ans_comissao_pagas (lancamento_id);

-- F5: régua de cobrança da empresa e cada cobrança feita (uma por conta por dia: ninguém cobra duas vezes)
create table public.ans_regua (espaco uuid primary key references public.nexo_espacos(id) on delete cascade, ativa boolean not null default true,
  antes int not null default 3 check (antes between 0 and 30), no_dia boolean not null default true,
  depois int[] not null default '{3,10}' check (cardinality(depois) <= 6 and 1 <= all(depois) and 120 >= all(depois)),
  textos jsonb not null default '{}' check (jsonb_typeof(textos) = 'object' and char_length(textos::text) <= 3000), atualizado timestamptz not null default now(), por uuid);
create table public.ans_cobrancas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  lancamento_id uuid not null references public.ans_lancamentos(id) on delete cascade, cliente_id uuid references public.ans_clientes(id) on delete set null,
  etapa text not null check (etapa in ('antes','dia','depois','avulsa')), valor numeric(12,2) not null, dia date not null, por uuid, criado timestamptz not null default now(), unique (lancamento_id, dia));
create index ans_cobr_e on public.ans_cobrancas (espaco, dia desc);

-- F4: meta de gasto do mês por categoria
create table public.ans_metas_gasto (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  categoria text not null check (char_length(btrim(categoria)) between 1 and 60), valor numeric(12,2) not null check (valor > 0 and valor <= 100000000),
  criado_por uuid default auth.uid(), criado timestamptz not null default now(), unique (espaco, categoria));

-- F10: fechamento de cada pessoa no dia, por forma, assinado por quem fechou
create table public.ans_fechamentos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id),
  dia date not null, usuario uuid not null, esperado jsonb not null, contado jsonb not null, diferenca numeric(12,2) not null, obs text check (char_length(obs) <= 300),
  assinado text not null check (char_length(btrim(assinado)) between 2 and 80), assinatura text check (char_length(assinatura) <= 40000 and assinatura ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$'),
  fechado_por uuid not null, fechado_em timestamptz not null default now(), unique (unidade_id, dia, usuario));
create index ans_fech_e on public.ans_fechamentos (espaco, dia desc);

-- ============================================================ segurança das tabelas novas: só leitura direta, gravação só pelas funções
do $$ declare t text; begin
  foreach t in array array['pedido_custos','comissao_regras','comissao_partes','comissao_pagas','regua','cobrancas','metas_gasto','fechamentos'] loop
    execute format('alter table public.ans_%s enable row level security', t);
    execute format('revoke all on public.ans_%s from public, anon, authenticated', t);
    execute format('grant select on public.ans_%s to authenticated', t);
  end loop;
  foreach t in array array['pedido_custos','comissao_regras','comissao_partes','cobrancas','fechamentos'] loop execute format('create trigger mesmo_espaco before insert or update on public.ans_%s for each row execute function ans_privado.mesmo_espaco()', t); end loop;
  foreach t in array array['pedido_custos','comissao_regras','metas_gasto','fechamentos','regua'] loop execute format('create trigger anota after insert or update or delete on public.ans_%s for each row execute function ans_privado.anota()', t); end loop;
end $$;
create policy le on public.ans_pedido_custos for select to authenticated using (espaco in (select ans_privado.meus('financeiro')) and ans_privado.vejo_pedido(pedido_id));
create policy le on public.ans_comissao_regras for select to authenticated using (espaco in (select ans_privado.meus('financeiro')) or usuario = (select auth.uid()));
create policy le on public.ans_comissao_partes for select to authenticated using (espaco in (select ans_privado.meus('financeiro')) or usuario = (select auth.uid()));
create policy le on public.ans_comissao_pagas for select to authenticated using (espaco in (select ans_privado.meus('financeiro')) or usuario = (select auth.uid()));
create policy le on public.ans_regua for select to authenticated using (espaco in (select ans_privado.meus('financeiro')));
create policy le on public.ans_cobrancas for select to authenticated using (espaco in (select ans_privado.meus('financeiro')));
create policy le on public.ans_metas_gasto for select to authenticated using (espaco in (select ans_privado.meus('financeiro')));
create policy le on public.ans_fechamentos for select to authenticated using (unidade_id in (select ans_privado.minhas_unidades()) and (espaco in (select ans_privado.meus('financeiro')) or usuario = (select auth.uid())));

create function ans_privado.na_equipe(e uuid, u uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.nexo_membros m where m.espaco = e and m.usuario = u) $$;
create function ans_privado.nome_de(e uuid, u uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), split_part(m.email, '@', 1), 'Pessoa') from public.nexo_membros m where m.espaco = e and m.usuario = u $$;

-- ============================================================ F1 e F9: o coração da conta, linha por linha
-- cada linha do pedido entregue, já sem o desconto (rateado), sem o que voltou (devolução) e com a parte dos custos extras.
-- Uma linha por pessoa que ganha comissão (dividida pela parte de cada uma); usuario nulo = pedido sem responsável.
create function ans_privado.comissao_linhas(e uuid, ids uuid[]) returns table (pedido_id uuid, usuario uuid, parte numeric, item text, venda numeric, devolvido numeric, custo numeric, extra numeric, sem_custo boolean, regra text, tipo text, pct numeric, base numeric, valor numeric)
language sql stable security definer set search_path = '' as $$
  with p as (select x.id, x.total, x.subtotal, x.responsavel, x.criado_por from public.ans_pedidos x where x.espaco = e and x.id = any(ids) and x.etapa = 'concluido'),
  -- o que saiu do estoque por este pedido, descontado o que voltou (devolução, troca). Reabrir e entregar de novo não conta duas vezes.
  dv as (select m.pedido_id, m.item_id, -sum(m.qtd) net from public.ans_movimentos m where m.espaco = e and m.pedido_id = any(ids) group by 1, 2),
  li as (select pi.pedido_id, pi.item_id, pi.descricao, pi.qtd, pi.custo, case when p.subtotal > 0 then pi.qtd * pi.preco * p.total / p.subtotal else 0 end bruto, sum(pi.qtd) over (partition by pi.pedido_id, pi.item_id) qi
    from public.ans_pedido_itens pi join p on p.id = pi.pedido_id),
  l2 as (select li.*, case when dv.net is null then 1 else least(1, greatest(0, dv.net / nullif(li.qi, 0))) end f from li left join dv on dv.pedido_id = li.pedido_id and dv.item_id = li.item_id),
  ex as (select c.pedido_id, sum(c.valor) v from public.ans_pedido_custos c where c.espaco = e and c.pedido_id = any(ids) group by 1),
  l3 as (select l2.pedido_id, l2.item_id, l2.descricao, l2.bruto * l2.f venda, l2.bruto * (1 - l2.f) devolvido, l2.qtd * l2.custo * l2.f custo, l2.qtd * l2.f q, l2.custo = 0 sem_custo,
    coalesce(ex.v, 0) * case when sum(l2.bruto) over (partition by l2.pedido_id) > 0 then l2.bruto / sum(l2.bruto) over (partition by l2.pedido_id) else 0 end extra
    from l2 left join ex on ex.pedido_id = l2.pedido_id),
  quem as (select p.id pedido_id, coalesce(cp.usuario, p.responsavel, p.criado_por) usuario, coalesce(cp.parte, 100) parte from p left join public.ans_comissao_partes cp on cp.pedido_id = p.id),
  r as (select l3.*, qm.usuario, qm.parte, ri.base ib, ri.pct ipct, ri.valor ival, ri.k, rp.base pb, rp.pct ppct, pf.comissao cpct
    from l3 join quem qm on qm.pedido_id = l3.pedido_id
    left join lateral (select g.base, g.pct, g.valor, case when g.usuario is null then 'Regra do item' else 'Regra do item para a pessoa' end k from public.ans_comissao_regras g
      where g.espaco = e and l3.item_id is not null and g.item_id = l3.item_id and (g.usuario = qm.usuario or g.usuario is null) order by g.usuario nulls last limit 1) ri on true
    left join lateral (select g.base, g.pct from public.ans_comissao_regras g where g.espaco = e and g.item_id is null and g.usuario = qm.usuario limit 1) rp on true
    left join public.ans_perfis pf on pf.espaco = e and pf.usuario = qm.usuario)
  select r.pedido_id, r.usuario, r.parte, r.descricao, r.venda, r.devolvido, r.custo, r.extra, r.sem_custo,
    case when r.usuario is null then 'Sem responsável' when r.k is not null then r.k when r.pb is not null then 'Regra da pessoa' else 'Comissão do cadastro' end,
    coalesce(r.ib, r.pb, 'venda'), case when coalesce(r.ib, r.pb, 'venda') = 'fixo' then r.ival else coalesce(r.ipct, r.ppct, r.cpct, 0) end,
    case coalesce(r.ib, r.pb, 'venda') when 'lucro' then greatest(0, r.venda - r.custo - r.extra) when 'fixo' then r.q else r.venda end * r.parte / 100,
    case when r.usuario is null then 0 when coalesce(r.ib, r.pb, 'venda') = 'fixo' then r.ival * r.q * r.parte / 100
      else case coalesce(r.ib, r.pb, 'venda') when 'lucro' then greatest(0, r.venda - r.custo - r.extra) else r.venda end * coalesce(r.ipct, r.ppct, r.cpct, 0) / 100 * r.parte / 100 end
  from r $$;

-- ============================================================ F1 comissão de verdade
-- extrato do mês: por pessoa, vendido, base, comissão, liberado (na proporção do que o cliente já pagou), pago e a pagar.
-- Com p_usuario, vem também linha por linha. Quem não é do Financeiro vê só a própria comissão.
create function public.ans_comissoes_mes(p_espaco uuid, p_mes date, p_usuario uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m date := date_trunc('month', coalesce(p_mes, ans_privado.hoje()))::date; i timestamptz; f timestamptz; ve boolean; vb boolean; ids uuid[]; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'financeiro');
  i := m::timestamp at time zone 'America/Sao_Paulo'; f := (m + interval '1 month')::timestamp at time zone 'America/Sao_Paulo';
  ve := ans_privado.pode(p_espaco, 'financeiro'); if not ve then p_usuario := auth.uid(); end if;
  vb := ve and ans_privado.acao(p_espaco, 'custo'); -- base de comissão sobre lucro mostra o lucro: só para quem vê custo e lucro (acao: 11-admin)
  select coalesce(array_agg(x.id), '{}') into ids from public.ans_pedidos x where x.espaco = p_espaco and x.etapa = 'concluido' and x.concluido_em >= i and x.concluido_em < f
    and (not ve or x.unidade_id in (select ans_privado.minhas_unidades()))
    and (p_usuario is null or coalesce(x.responsavel, x.criado_por) = p_usuario or exists (select 1 from public.ans_comissao_partes cp where cp.pedido_id = x.id and cp.usuario = p_usuario));
  with l as (select * from ans_privado.comissao_linhas(p_espaco, ids) x where x.usuario is not null and (p_usuario is null or x.usuario = p_usuario)),
  pp as (select l.pedido_id, l.usuario, sum(l.venda * l.parte / 100) venda, sum(l.devolvido * l.parte / 100) devolvido, sum(l.base) base, sum(l.valor) comissao from l group by 1, 2),
  pz as (select pp.*, case when p.total > 0 then least(1, greatest(0, p.pago / p.total)) else 1 end fp from pp join public.ans_pedidos p on p.id = pp.pedido_id),
  pe as (select z.usuario, count(*) pedidos, round(sum(z.venda), 2) vendido, round(sum(z.devolvido), 2) devolvido, case when vb or not exists (select 1 from l where l.usuario = z.usuario and l.tipo = 'lucro') then round(sum(z.base), 2) end base, round(sum(z.comissao), 2) comissao, round(sum(z.comissao * z.fp), 2) liberado from pz z group by 1),
  pg as (select c.usuario, round(sum(c.valor) filter (where x.pago_em is not null), 2) pago, round(sum(c.valor) filter (where x.pago_em is null), 2) agendado from public.ans_comissao_pagas c join public.ans_lancamentos x on x.id = c.lancamento_id
    where c.espaco = p_espaco and c.mes = m and (p_usuario is null or c.usuario = p_usuario) and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = c.lancamento_id) group by 1),
  gente as (select usuario from pe union select usuario from pg)
  select jsonb_build_object('mes', m, 'todos', ve,
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('usuario', g.usuario, 'nome', ans_privado.nome_de(p_espaco, g.usuario), 'pedidos', coalesce(pe.pedidos, 0), 'vendido', coalesce(pe.vendido, 0), 'devolvido', coalesce(pe.devolvido, 0),
      'base', case when pe.usuario is null then 0 else pe.base end, 'comissao', coalesce(pe.comissao, 0), 'liberado', coalesce(pe.liberado, 0), 'pago', coalesce(pg.pago, 0), 'agendado', coalesce(pg.agendado, 0),
      'a_pagar', coalesce(pe.liberado, 0) - coalesce(pg.pago, 0) - coalesce(pg.agendado, 0), 'falta_cliente', coalesce(pe.comissao, 0) - coalesce(pe.liberado, 0)) order by coalesce(pe.comissao, 0) desc)
      from gente g left join pe on pe.usuario = g.usuario left join pg on pg.usuario = g.usuario), '[]'),
    'linhas', case when p_usuario is not null then coalesce((select jsonb_agg(jsonb_build_object('pedido_id', l.pedido_id, 'numero', p.numero, 'titulo', p.titulo, 'cliente', c.nome, 'dia', (p.concluido_em at time zone 'America/Sao_Paulo')::date,
      'item', l.item, 'parte', l.parte, 'venda', round(l.venda * l.parte / 100, 2), 'devolvido', round(l.devolvido * l.parte / 100, 2), 'base', case when vb or l.tipo <> 'lucro' then round(l.base, 2) end, 'tipo', l.tipo, 'pct', case when vb or l.tipo <> 'lucro' then l.pct end, 'regra', l.regra,
      'comissao', round(l.valor, 2), 'pago_cliente', case when p.total > 0 then round(least(1, greatest(0, p.pago / p.total)) * 100) else 100 end, 'liberado', round(l.valor * case when p.total > 0 then least(1, greatest(0, p.pago / p.total)) else 1 end, 2))
      order by p.concluido_em, p.numero) from l join public.ans_pedidos p on p.id = l.pedido_id left join public.ans_clientes c on c.id = p.cliente_id), '[]') end,
    'pagamentos', case when p_usuario is not null then coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'valor', c.valor, 'criado', c.criado, 'por', ans_privado.nome_de(p_espaco, c.por), 'pago_em', x.pago_em, 'vencimento', x.vencimento, 'forma', x.forma,
      'devolvido', exists (select 1 from public.ans_lancamentos y where y.estorno_de = c.lancamento_id)) order by c.criado) from public.ans_comissao_pagas c join public.ans_lancamentos x on x.id = c.lancamento_id where c.espaco = p_espaco and c.mes = m and c.usuario = p_usuario), '[]') end) into r;
  return r;
end $$;

-- "Pagar comissão": cria a conta a pagar já paga (ou para pagar depois) e baixa do extrato junto. Não deixa pagar mais do que está liberado.
create function public.ans_pagar_comissao(p_espaco uuid, p_usuario uuid, p_mes date, p_valor numeric, p_forma text, p_vencimento date default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare m date := date_trunc('month', p_mes)::date; disp numeric; val numeric := round(p_valor, 2); u uuid; l uuid; n text; pg boolean := p_forma is not null;
begin
  perform ans_privado.exige(p_espaco, 'financeiro'); perform ans_privado.exige_plano(p_espaco, 'financeiro');
  if p_mes is null then raise exception 'Escolha o mês.'; end if;
  perform 1 from public.nexo_membros where espaco = p_espaco and usuario = p_usuario for update; -- uma baixa por vez para a mesma pessoa
  if not found then raise exception 'Essa pessoa não está na equipe.'; end if;
  if pg and p_forma not in ('dinheiro','pix','debito','credito','boleto','transferencia','outro') then raise exception 'Escolha a forma de pagamento.'; end if;
  if not pg and p_vencimento is null then raise exception 'Escolha a forma de pagamento ou a data para pagar.'; end if;
  select coalesce((public.ans_comissoes_mes(p_espaco, m, p_usuario) -> 'pessoas' -> 0 ->> 'a_pagar')::numeric, 0) into disp;
  if val is null or val <= 0 then raise exception 'Digite o valor.'; end if;
  if val > disp then raise exception 'O valor passa do que está liberado para pagar: R$ %.', replace(to_char(disp, 'FM9999999990.00'), '.', ','); end if;
  u := (select id from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1);
  n := ans_privado.nome_de(p_espaco, p_usuario);
  insert into public.ans_lancamentos (espaco, unidade_id, tipo, favorecido, descricao, categoria, valor, vencimento, pago_em, forma, caixa_id, criado_por)
    values (p_espaco, u, 'saida', left(n, 80), left('Comissão de ' || to_char(m, 'MM/YYYY') || ': ' || n, 200), 'Comissões', val, coalesce(p_vencimento, ans_privado.hoje()), case when pg then now() end, case when pg then p_forma end,
      case when pg then ans_privado.caixa(p_espaco, u, p_forma) end, auth.uid()) returning id into l;
  insert into public.ans_comissao_pagas (espaco, usuario, mes, valor, lancamento_id) values (p_espaco, p_usuario, m, val, l);
  return l;
end $$;

-- regra de comissão: só gestão do Financeiro (dono, administrador ou gerente com a área)
create function public.ans_salvar_regra_comissao(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid; u uuid := nullif(p ->> 'usuario', '')::uuid; it uuid := nullif(p ->> 'item_id', '')::uuid; b text := coalesce(nullif(p ->> 'base', ''), 'venda');
begin
  perform ans_privado.exige(p_espaco, 'financeiro'); perform ans_privado.exige(p_espaco, 'gestao'); perform ans_privado.exige_plano(p_espaco, 'financeiro');
  if u is not null and not ans_privado.na_equipe(p_espaco, u) then raise exception 'Essa pessoa não está na equipe.'; end if;
  if u is null and it is null then raise exception 'Escolha a pessoa ou o produto/serviço.'; end if;
  if b not in ('venda','lucro','fixo') then raise exception 'Escolha sobre o quê a comissão é calculada.'; end if;
  if b = 'fixo' and it is null then raise exception 'Valor fixo é por produto ou serviço: escolha qual.'; end if;
  if b <> 'fixo' and coalesce((p ->> 'pct')::numeric, -1) not between 0 and 100 then raise exception 'A porcentagem vai de 0 a 100.'; end if;
  if b = 'fixo' and coalesce((p ->> 'valor')::numeric, -1) < 0 then raise exception 'Digite o valor por unidade.'; end if;
  delete from public.ans_comissao_regras g where g.espaco = p_espaco and g.usuario is not distinct from u and g.item_id is not distinct from it;
  insert into public.ans_comissao_regras (espaco, usuario, item_id, base, pct, valor) values (p_espaco, u, it, b, case when b <> 'fixo' then round((p ->> 'pct')::numeric, 2) end, case when b = 'fixo' then round((p ->> 'valor')::numeric, 2) end) returning id into r;
  return r;
end $$;
create function public.ans_apagar_regra_comissao(p_regra uuid) returns void language plpgsql security definer set search_path = '' as $$
declare e uuid; begin
  select espaco into e from public.ans_comissao_regras where id = p_regra; if e is null or not nexo_privado.sou_membro(e) then raise exception 'Regra não encontrada.'; end if;
  perform ans_privado.exige(e, 'financeiro'); perform ans_privado.exige(e, 'gestao'); delete from public.ans_comissao_regras where id = p_regra;
end $$;
-- dividir a comissão de um pedido entre pessoas (partes somam 100). Lista vazia: volta a ir toda para o responsável.
create function public.ans_dividir_comissao(p_pedido uuid, p_partes jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; s numeric;
begin
  select * into v from public.ans_pedidos where id = p_pedido for update; if not found or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  perform ans_privado.exige(v.espaco, 'financeiro'); perform ans_privado.exige(v.espaco, 'gestao'); perform ans_privado.exige_plano(v.espaco, 'financeiro');
  if jsonb_typeof(p_partes) is distinct from 'array' or jsonb_array_length(p_partes) > 5 then raise exception 'Divida entre até 5 pessoas.'; end if;
  if exists (select 1 from jsonb_array_elements(p_partes) x where not ans_privado.na_equipe(v.espaco, nullif(x ->> 'usuario', '')::uuid) or coalesce((x ->> 'parte')::numeric, 0) <= 0) then raise exception 'Confira as pessoas e a parte de cada uma.'; end if;
  select coalesce(sum((x ->> 'parte')::numeric), 0) into s from jsonb_array_elements(p_partes) x;
  if jsonb_array_length(p_partes) > 0 and s <> 100 then raise exception 'As partes precisam somar 100%%.'; end if;
  if (select count(distinct x ->> 'usuario') from jsonb_array_elements(p_partes) x) <> jsonb_array_length(p_partes) then raise exception 'A mesma pessoa aparece duas vezes.'; end if;
  delete from public.ans_comissao_partes where pedido_id = v.id;
  insert into public.ans_comissao_partes (espaco, pedido_id, usuario, parte) select v.espaco, v.id, (x ->> 'usuario')::uuid, round((x ->> 'parte')::numeric, 2) from jsonb_array_elements(p_partes) x;
end $$;

-- ============================================================ F5 quem me deve e régua de cobrança
create function public.ans_salvar_regua(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare d int[];
begin
  perform ans_privado.exige(p_espaco, 'financeiro'); perform ans_privado.exige(p_espaco, 'gestao'); perform ans_privado.exige_plano(p_espaco, 'financeiro');
  if jsonb_typeof(p -> 'depois') is distinct from 'array' then raise exception 'Confira os dias depois do vencimento.'; end if;
  select coalesce(array_agg(distinct x::int order by x::int), '{}') into d from jsonb_array_elements_text(p -> 'depois') x where x ~ '^\d{1,3}$';
  if cardinality(d) > 6 or exists (select 1 from unnest(d) n where n not between 1 and 120) then raise exception 'Use até 6 lembretes depois, de 1 a 120 dias.'; end if;
  if coalesce((p ->> 'antes')::int, -1) not between 0 and 30 then raise exception 'Lembrete antes: de 0 a 30 dias.'; end if;
  if p ? 'textos' and (jsonb_typeof(p -> 'textos') <> 'object' or exists (select 1 from jsonb_each(p -> 'textos') x where jsonb_typeof(x.value) <> 'string' or char_length(x.value #>> '{}') > 600 or x.key not in ('antes','dia','depois'))) then raise exception 'Mensagem grande demais (até 600 letras).'; end if;
  insert into public.ans_regua (espaco, ativa, antes, no_dia, depois, textos, atualizado, por) values (p_espaco, coalesce((p ->> 'ativa')::boolean, true), (p ->> 'antes')::int, coalesce((p ->> 'no_dia')::boolean, true), d, coalesce(p -> 'textos', '{}'), now(), auth.uid())
    on conflict (espaco) do update set ativa = excluded.ativa, antes = excluded.antes, no_dia = excluded.no_dia, depois = excluded.depois, textos = case when p ? 'textos' then excluded.textos else public.ans_regua.textos end, atualizado = now(), por = auth.uid();
end $$;

-- tudo o que os clientes devem, por idade da dívida, com multa e juros e o passo da régua de cada conta
create function public.ans_quem_deve(p_espaco uuid, p_unidade uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje(); cf public.ans_config; g public.ans_regua; passos int[]; todas boolean; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'financeiro') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'financeiro');
  select * into cf from public.ans_config where espaco = p_espaco; select * into g from public.ans_regua where espaco = p_espaco;
  if g.espaco is null then g.ativa := true; g.antes := 3; g.no_dia := true; g.depois := '{3,10}'; g.textos := '{}'; end if;
  passos := (case when g.antes > 0 then array[-g.antes] else '{}'::int[] end) || (case when g.no_dia then array[0] else '{}'::int[] end) || g.depois;
  todas := ans_privado.na_unidade(p_espaco, null);
  with a as (select l.id, l.cliente_id, l.descricao, l.valor, l.vencimento, h - l.vencimento atraso from public.ans_lancamentos l
      where l.espaco = p_espaco and l.tipo = 'entrada' and l.pago_em is null and l.estorno_de is null
        and (p_unidade is null or l.unidade_id = p_unidade or l.unidade_id is null) and (l.unidade_id in (select ans_privado.minhas_unidades()) or (l.unidade_id is null and todas))),
  c as (select a.*, round(a.valor + case when a.atraso > 0 then a.valor * coalesce(cf.multa, 0) / 100 + a.valor * coalesce(cf.juros, 0) / 100 / 30 * a.atraso else 0 end, 2) atual,
      case when a.atraso <= 0 then 'avencer' when a.atraso <= 15 then 'd1' when a.atraso <= 30 then 'd16' when a.atraso <= 60 then 'd31' else 'd60' end faixa,
      (select max(n) from unnest(passos) n where n <= a.atraso) passo from a),
  d as (select c.*, k.ultima, coalesce(k.vezes, 0) vezes, k.hoje_por, k.hoje_em, (g.ativa and c.passo is not null and (k.ultima is null or k.ultima < c.vencimento + c.passo)) cobrar
      from c left join lateral (select max(x.dia) ultima, count(*) vezes, max(x.por::text) filter (where x.dia = h) hoje_por, max(x.criado) filter (where x.dia = h) hoje_em from public.ans_cobrancas x where x.lancamento_id = c.id) k on true),
  cl as (select d.cliente_id, sum(d.valor) total, sum(d.atual) atual, max(d.atraso) maior, bool_or(d.cobrar) cobrar, bool_or(d.hoje_por is not null) cobrado_hoje, count(*) n,
      jsonb_build_object('avencer', coalesce(sum(d.valor) filter (where d.faixa = 'avencer'), 0), 'd1', coalesce(sum(d.valor) filter (where d.faixa = 'd1'), 0), 'd16', coalesce(sum(d.valor) filter (where d.faixa = 'd16'), 0), 'd31', coalesce(sum(d.valor) filter (where d.faixa = 'd31'), 0), 'd60', coalesce(sum(d.valor) filter (where d.faixa = 'd60'), 0)) faixas,
      jsonb_agg(jsonb_build_object('id', d.id, 'descricao', d.descricao, 'valor', d.valor, 'vencimento', d.vencimento, 'atraso', d.atraso, 'atual', d.atual, 'faixa', d.faixa,
        'etapa', case when d.passo < 0 then 'antes' when d.passo = 0 then 'dia' when d.passo > 0 then 'depois' end, 'passo', d.passo, 'cobrar', d.cobrar, 'ultima', d.ultima, 'vezes', d.vezes,
        'hoje_por', case when d.hoje_por is not null then ans_privado.nome_de(p_espaco, d.hoje_por::uuid) end, 'hoje_em', d.hoje_em) order by d.vencimento) contas
      from d group by 1)
  select jsonb_build_object('hoje', h, 'multa', coalesce(cf.multa, 0), 'juros', coalesce(cf.juros, 0), 'pix', cf.pix,
    'regua', jsonb_build_object('ativa', g.ativa, 'antes', g.antes, 'no_dia', g.no_dia, 'depois', to_jsonb(g.depois), 'textos', g.textos),
    'faixas', (select jsonb_object_agg(k, jsonb_build_object('valor', coalesce((select sum(valor) from d where faixa = k), 0), 'n', (select count(*) from d where faixa = k))) from unnest(array['avencer','d1','d16','d31','d60']) k),
    'total', coalesce((select sum(valor) from d), 0), 'atual', coalesce((select sum(atual) from d), 0), 'contas', (select count(*) from d),
    'cobrar_hoje', (select count(*) from d where cobrar), 'cobradas_hoje', (select count(*) from d where hoje_por is not null), 'clientes_total', (select count(*) from cl),
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', y.cliente_id, 'nome', coalesce(k.nome, 'Sem cliente'), 'telefone', k.telefone, 'total', y.total, 'atual', y.atual, 'maior', y.maior, 'cobrar', y.cobrar,
      'cobrado_hoje', y.cobrado_hoje, 'n', y.n, 'faixas', y.faixas, 'contas', y.contas) order by y.cobrar desc, y.maior desc, y.total desc)
      from (select * from cl order by cl.cobrar desc, cl.maior desc, cl.total desc limit 400) y left join public.ans_clientes k on k.id = y.cliente_id), '[]')) into r;
  return r;
end $$;

-- marca as contas como cobradas hoje. Devolve quantas eram novas e quem já tinha cobrado (para não cobrar duas vezes).
create function public.ans_marcar_cobrado(p_ids jsonb, p_etapa text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare e uuid; h date := ans_privado.hoje(); n int; ja jsonb; ids uuid[];
begin
  if jsonb_typeof(p_ids) is distinct from 'array' or jsonb_array_length(p_ids) = 0 or jsonb_array_length(p_ids) > 200 then raise exception 'Escolha as contas.'; end if;
  select array_agg(x::uuid) into ids from jsonb_array_elements_text(p_ids) x;
  if (select count(distinct espaco) from public.ans_lancamentos where id = any(ids)) <> 1 then raise exception 'Conta não encontrada.'; end if;
  select espaco into e from public.ans_lancamentos where id = ids[1];
  perform ans_privado.exige(e, 'financeiro'); perform ans_privado.exige_plano(e, 'financeiro');
  if p_etapa is null or p_etapa not in ('antes','dia','depois','avulsa') then raise exception 'Etapa da cobrança inválida.'; end if;
  select jsonb_agg(jsonb_build_object('lancamento', c.lancamento_id, 'por', ans_privado.nome_de(e, c.por), 'hora', c.criado)) into ja from public.ans_cobrancas c where c.lancamento_id = any(ids) and c.dia = h;
  insert into public.ans_cobrancas (espaco, lancamento_id, cliente_id, etapa, valor, dia, por)
    select l.espaco, l.id, l.cliente_id, p_etapa, l.valor, h, auth.uid() from public.ans_lancamentos l
    where l.id = any(ids) and l.espaco = e and l.tipo = 'entrada' and l.pago_em is null and ans_privado.na_unidade(e, l.unidade_id)
    on conflict (lancamento_id, dia) do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('novos', n, 'ja', coalesce(ja, '[]'));
end $$;

-- ============================================================ F4 orçamento por categoria
create function public.ans_salvar_meta_gasto(p_espaco uuid, p_categoria text, p_valor numeric) returns void language plpgsql security definer set search_path = '' as $$
declare c text := btrim(coalesce(p_categoria, ''));
begin
  perform ans_privado.exige(p_espaco, 'financeiro'); perform ans_privado.exige(p_espaco, 'gestao'); perform ans_privado.exige_plano(p_espaco, 'financeiro');
  if char_length(c) not between 1 and 60 then raise exception 'Escolha a categoria.'; end if;
  if p_valor is null or p_valor <= 0 then delete from public.ans_metas_gasto where espaco = p_espaco and lower(categoria) = lower(c); return; end if;
  if p_valor > 100000000 then raise exception 'Confira o valor da meta.'; end if;
  delete from public.ans_metas_gasto where espaco = p_espaco and lower(categoria) = lower(c) and categoria <> c;
  insert into public.ans_metas_gasto (espaco, categoria, valor) values (p_espaco, c, round(p_valor, 2)) on conflict (espaco, categoria) do update set valor = excluded.valor;
end $$;
-- gasto do mês por categoria × meta, o que ainda vai vencer no mês e os 3 meses anteriores
create function public.ans_orcamento_gastos(p_espaco uuid, p_mes date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m date := date_trunc('month', coalesce(p_mes, ans_privado.hoje()))::date; i timestamptz; f timestamptz; todas boolean; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'financeiro') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'financeiro');
  i := (m - interval '3 months')::timestamp at time zone 'America/Sao_Paulo'; f := (m + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'; todas := ans_privado.na_unidade(p_espaco, null);
  with l as (select l.categoria, l.tipo, l.estorno_de, l.valor, l.pago_em, l.vencimento from public.ans_lancamentos l where l.espaco = p_espaco
      and (l.unidade_id in (select ans_privado.minhas_unidades()) or (l.unidade_id is null and todas))
      and ((l.pago_em >= i and l.pago_em < f and ((l.tipo = 'saida' and l.estorno_de is null) or (l.tipo = 'entrada' and l.estorno_de is not null)))
        or (l.pago_em is null and l.tipo = 'saida' and l.vencimento >= m and l.vencimento < (m + interval '1 month')::date))),
  g as (select l.categoria, date_trunc('month', l.pago_em at time zone 'America/Sao_Paulo')::date mes, sum(case when l.tipo = 'saida' then l.valor else -l.valor end) v from l where l.pago_em is not null group by 1, 2),
  ab as (select l.categoria, sum(l.valor) v from l where l.pago_em is null group by 1),
  cats as (select categoria from g union select categoria from ab union select categoria from public.ans_metas_gasto where espaco = p_espaco),
  t as (select c.categoria, mt.valor meta, coalesce((select v from g where g.categoria = c.categoria and g.mes = m), 0) pago, coalesce(ab.v, 0) aberto,
      coalesce((select v from g where g.categoria = c.categoria and g.mes = (m - interval '1 month')::date), 0) m1, coalesce((select v from g where g.categoria = c.categoria and g.mes = (m - interval '2 months')::date), 0) m2,
      coalesce((select v from g where g.categoria = c.categoria and g.mes = (m - interval '3 months')::date), 0) m3
    from cats c left join public.ans_metas_gasto mt on mt.espaco = p_espaco and mt.categoria = c.categoria left join ab on ab.categoria = c.categoria)
  select jsonb_build_object('mes', m, 'hoje', ans_privado.hoje(),
    'categorias', coalesce((select jsonb_agg(jsonb_build_object('categoria', t.categoria, 'meta', t.meta, 'pago', round(t.pago, 2), 'aberto', round(t.aberto, 2), 'm1', round(t.m1, 2), 'm2', round(t.m2, 2), 'm3', round(t.m3, 2), 'media', round((t.m1 + t.m2 + t.m3) / 3, 2),
      'pct', case when t.meta > 0 then round(t.pago * 100 / t.meta, 1) end, 'pct_previsto', case when t.meta > 0 then round((t.pago + t.aberto) * 100 / t.meta, 1) end,
      'nivel', case when t.meta is null then null when t.pago >= t.meta then 'passou' when t.pago >= t.meta * 0.9 then 'perto' when t.pago + t.aberto > t.meta then 'vai_passar' else 'ok' end)
      order by (t.meta is null), case when t.meta > 0 then t.pago / t.meta end desc nulls last, t.pago desc) from t where t.meta is not null or t.pago <> 0 or t.aberto <> 0 or t.m1 <> 0 or t.m2 <> 0 or t.m3 <> 0), '[]'),
    'total', (select jsonb_build_object('meta', coalesce(sum(meta), 0), 'pago', round(coalesce(sum(pago) filter (where meta is not null), 0), 2), 'aberto', round(coalesce(sum(aberto) filter (where meta is not null), 0), 2), 'fora', round(coalesce(sum(pago) filter (where meta is null), 0), 2)) from t)) into r;
  return r;
end $$;

-- ============================================================ F9 lucro por pedido
create function public.ans_custo_pedido(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; c uuid; val numeric := round((p ->> 'valor')::numeric, 2); t text := coalesce(nullif(p ->> 'tipo', ''), 'outro'); d text := nullif(btrim(p ->> 'descricao'), '');
  nomes jsonb := '{"frete":"Frete","comissao":"Comissão de fora","deslocamento":"Deslocamento","embalagem":"Embalagem","taxa":"Taxa","outro":"Custo"}';
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  perform ans_privado.exige(v.espaco, 'financeiro'); perform ans_privado.exige_plano(v.espaco, 'resultado');
  if v.etapa = 'cancelado' then raise exception 'Este pedido foi cancelado.'; end if;
  if t not in ('frete','comissao','deslocamento','embalagem','taxa','outro') then raise exception 'Escolha o tipo do custo.'; end if;
  if val is null or val <= 0 then raise exception 'Digite o valor.'; end if;
  if char_length(d) > 120 then raise exception 'Descrição de até 120 letras.'; end if;
  insert into public.ans_pedido_custos (espaco, pedido_id, tipo, descricao, valor) values (v.espaco, v.id, t, d, val) returning id into c;
  -- se pedir, já cria a conta a pagar (sem ligar ao pedido: a conta do pedido é só do que o cliente paga)
  if coalesce((p ->> 'conta')::boolean, false) then
    insert into public.ans_lancamentos (espaco, unidade_id, tipo, favorecido, descricao, categoria, valor, vencimento, criado_por)
      values (v.espaco, v.unidade_id, 'saida', left(nullif(btrim(p ->> 'favorecido'), ''), 80), left((nomes ->> t) || ' do pedido ' || v.numero || coalesce(': ' || d, ''), 200), case t when 'frete' then 'Transporte' when 'deslocamento' then 'Transporte' when 'comissao' then 'Comissões' else 'Outros' end,
        val, coalesce(nullif(p ->> 'vencimento', '')::date, ans_privado.hoje()), auth.uid());
  end if;
  return c;
end $$;
create function public.ans_tirar_custo(p_custo uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_pedido_custos; begin
  select * into c from public.ans_pedido_custos where id = p_custo; if not found or not ans_privado.vejo_pedido(c.pedido_id) then raise exception 'Custo não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'financeiro'); delete from public.ans_pedido_custos where id = p_custo;
end $$;
-- pedidos entregues no período: receita (sem desconto e devolução), custo dos produtos, custos extras, comissão calculada e lucro. Prejuízo primeiro.
create function public.ans_lucro_pedidos(p_espaco uuid, p_ini date, p_fim date, p_unidade uuid default null, p_so_prejuizo boolean default false, p_pular int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; ids uuid[]; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'financeiro') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if not ans_privado.acao(p_espaco, 'custo') then raise exception 'O seu cargo não permite ver custo e lucro.'; end if; -- acao: 11-admin
  perform ans_privado.exige_plano(p_espaco, 'resultado');
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 400 then raise exception 'Escolha um período de até um ano.'; end if;
  select coalesce(array_agg(x.id), '{}') into ids from public.ans_pedidos x where x.espaco = p_espaco and x.etapa = 'concluido' and x.concluido_em >= i and x.concluido_em < f
    and x.unidade_id in (select ans_privado.minhas_unidades()) and (p_unidade is null or x.unidade_id = p_unidade);
  with l as (select * from ans_privado.comissao_linhas(p_espaco, ids)),
  pe as (select l.pedido_id, sum(l.venda * l.parte / 100) receita, sum(l.devolvido * l.parte / 100) devolvido, sum(l.custo * l.parte / 100) custo, sum(l.valor) comissao, bool_or(l.sem_custo) sem_custo from l group by 1),
  ex as (select c.pedido_id, sum(c.valor) extras, jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'descricao', c.descricao, 'valor', c.valor) order by c.criado) lista from public.ans_pedido_custos c where c.espaco = p_espaco and c.pedido_id = any(ids) group by 1),
  z as (select p.id, p.numero, p.titulo, p.cliente_id, p.unidade_id, p.concluido_em, p.total, round(coalesce(pe.receita, 0), 2) receita, round(coalesce(pe.devolvido, 0), 2) devolvido, round(coalesce(pe.custo, 0), 2) custo,
      round(coalesce(ex.extras, 0), 2) extras, round(coalesce(pe.comissao, 0), 2) comissao, coalesce(pe.sem_custo, false) sem_custo, coalesce(ex.lista, '[]') lista
    from public.ans_pedidos p left join pe on pe.pedido_id = p.id left join ex on ex.pedido_id = p.id where p.id = any(ids)),
  z2 as (select z.*, z.receita - z.custo - z.extras - z.comissao lucro from z)
  select jsonb_build_object(
    'resumo', (select jsonb_build_object('pedidos', count(*), 'receita', coalesce(sum(receita), 0), 'devolvido', coalesce(sum(devolvido), 0), 'custo', coalesce(sum(custo), 0), 'extras', coalesce(sum(extras), 0), 'comissao', coalesce(sum(comissao), 0),
      'lucro', coalesce(sum(lucro), 0), 'prejuizo', count(*) filter (where lucro < 0), 'perdido', coalesce(sum(lucro) filter (where lucro < 0), 0), 'sem_custo', count(*) filter (where sem_custo)) from z2),
    'pedidos', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'numero', y.numero, 'titulo', y.titulo, 'cliente', c.nome, 'dia', (y.concluido_em at time zone 'America/Sao_Paulo')::date, 'receita', y.receita, 'devolvido', y.devolvido, 'custo', y.custo,
      'extras', y.extras, 'comissao', y.comissao, 'lucro', y.lucro, 'pct', case when y.receita > 0 then round(y.lucro * 100 / y.receita, 1) end, 'sem_custo', y.sem_custo, 'lista', y.lista) order by (y.lucro < 0) desc, y.concluido_em desc, y.numero desc)
      from (select * from z2 where not coalesce(p_so_prejuizo, false) or z2.lucro < 0 order by (z2.lucro < 0) desc, z2.concluido_em desc, z2.numero desc offset greatest(coalesce(p_pular, 0), 0) limit 100) y left join public.ans_clientes c on c.id = y.cliente_id), '[]'),
    'mais', (select count(*) from z2 where not coalesce(p_so_prejuizo, false) or z2.lucro < 0) > greatest(coalesce(p_pular, 0), 0) + 100) into r;
  return r;
end $$;

-- ============================================================ F10 fechamento de caixa por pessoa
-- cada real que entrou ou saiu na unidade no dia, de todas as origens, com quem recebeu
create function ans_privado.caixa_pessoas(e uuid, u uuid, d date) returns table (usuario uuid, origem text, forma text, valor numeric, hora timestamptz, motivo text)
language sql stable security definer set search_path = '' as $$
  select coalesce(l.recebido_por, l.criado_por),
    case when l.estorno_de is not null then 'devolucao' when l.pedido_id is not null and l.tipo = 'entrada' and p.tipo = 'balcao' then 'venda'
      when l.pedido_id is not null and l.tipo = 'entrada' and l.pago_em - l.criado < interval '2 minutes' then 'pedido'
      when l.pedido_id is null and l.tipo = 'entrada' and l.categoria = 'Reforço do caixa' then 'suprimento' when l.tipo = 'saida' and l.categoria = 'Retirada do caixa' then 'sangria'
      when l.tipo = 'entrada' then 'conta' else 'pagamento' end,
    coalesce(l.forma, 'outro'), case when l.tipo = 'entrada' then l.valor else -l.valor end, l.pago_em, l.descricao
  from public.ans_lancamentos l left join public.ans_pedidos p on p.id = l.pedido_id
  where l.espaco = e and l.unidade_id = u and l.pago_em >= d::timestamp at time zone 'America/Sao_Paulo' and l.pago_em < (d + 1)::timestamp at time zone 'America/Sao_Paulo'
    and (l.tipo = 'entrada' or l.estorno_de is not null or l.forma = 'dinheiro') -- conta paga por Pix ou cartão sai do banco, não da gaveta de ninguém
  union all
  select c.aberto_por, 'fundo', 'dinheiro', c.fundo, c.aberto_em, 'Fundo de troco' from public.ans_caixas c
  where c.espaco = e and c.unidade_id = u and c.fundo > 0 and c.aberto_em >= d::timestamp at time zone 'America/Sao_Paulo' and c.aberto_em < (d + 1)::timestamp at time zone 'America/Sao_Paulo' $$;

-- o dia de cada pessoa na unidade. Quem é do Financeiro vê todos, com valores. Quem só recebe vê a própria parte e, até fechar, sem o valor esperado (conta às cegas).
create function public.ans_fechamento_dia(p_espaco uuid, p_unidade uuid, p_dia date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ve boolean; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'receber') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  perform ans_privado.exige_unidade(p_espaco, p_unidade);
  if not exists (select 1 from public.ans_unidades where id = p_unidade and espaco = p_espaco) then raise exception 'Unidade não encontrada.'; end if;
  ve := ans_privado.pode(p_espaco, 'financeiro');
  with m as (select * from ans_privado.caixa_pessoas(p_espaco, p_unidade, coalesce(p_dia, ans_privado.hoje())) x where x.usuario is not null and (ve or x.usuario = auth.uid())),
  fc as (select * from public.ans_fechamentos where unidade_id = p_unidade and dia = coalesce(p_dia, ans_privado.hoje()) and (ve or usuario = auth.uid())),
  gente as (select usuario from m union select usuario from fc)
  select jsonb_build_object('dia', coalesce(p_dia, ans_privado.hoje()), 'todos', ve, 'pessoas', coalesce((select jsonb_agg(jsonb_build_object('usuario', g.usuario, 'nome', ans_privado.nome_de(p_espaco, g.usuario),
      'movimentos', (select count(*) from m where m.usuario = g.usuario and m.origem <> 'fundo'),
      'formas_usadas', coalesce((select jsonb_agg(distinct m.forma) from m where m.usuario = g.usuario), '[]'),
      'formas', case when ve or f.id is not null then (select jsonb_object_agg(x.forma, x.v) from (select m.forma, round(sum(m.valor), 2) v from m where m.usuario = g.usuario group by 1) x) end,
      'origens', case when ve or f.id is not null then (select jsonb_agg(jsonb_build_object('origem', x.origem, 'forma', x.forma, 'valor', x.v, 'n', x.n) order by x.origem, x.forma) from (select m.origem, m.forma, round(sum(m.valor), 2) v, count(*) n from m where m.usuario = g.usuario group by 1, 2) x) end,
      'retiradas', (select jsonb_agg(jsonb_build_object('origem', m.origem, 'valor', m.valor, 'hora', m.hora, 'motivo', m.motivo) order by m.hora) from m where m.usuario = g.usuario and m.origem in ('sangria','suprimento')),
      'fechamento', case when f.id is not null then jsonb_build_object('id', f.id, 'esperado', f.esperado, 'contado', f.contado, 'diferenca', f.diferenca, 'obs', f.obs, 'assinado', f.assinado, 'assinatura', f.assinatura, 'por', ans_privado.nome_de(p_espaco, f.fechado_por), 'em', f.fechado_em) end)
      order by ans_privado.nome_de(p_espaco, g.usuario)) from gente g left join fc f on f.usuario = g.usuario), '[]')) into r;
  return r;
end $$;

-- fecha a parte de uma pessoa: o que ela contou em cada forma × o que o sistema esperava. Assinado por quem fechou.
create function public.ans_fechar_pessoa(p_espaco uuid, p_unidade uuid, p_dia date, p_usuario uuid, p_contado jsonb, p_assinado text, p_assinatura text default null, p_obs text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d date := coalesce(p_dia, ans_privado.hoje()); esp jsonb; dif numeric; ct jsonb;
begin
  perform ans_privado.exige(p_espaco, 'receber'); perform ans_privado.exige_unidade(p_espaco, p_unidade);
  if not exists (select 1 from public.ans_unidades where id = p_unidade and espaco = p_espaco) then raise exception 'Unidade não encontrada.'; end if;
  if p_usuario is null or not ans_privado.na_equipe(p_espaco, p_usuario) then raise exception 'Essa pessoa não está na equipe.'; end if;
  if p_usuario <> auth.uid() and not (ans_privado.pode(p_espaco, 'financeiro') and ans_privado.pode(p_espaco, 'gestao')) then raise exception 'Só a própria pessoa ou a gerência do Financeiro fecha esta parte.'; end if;
  if d > ans_privado.hoje() or d < ans_privado.hoje() - 60 then raise exception 'Escolha um dia dos últimos 60 dias.'; end if;
  if char_length(btrim(coalesce(p_assinado, ''))) < 2 then raise exception 'Escreva o nome de quem está fechando.'; end if;
  if jsonb_typeof(p_contado) is distinct from 'object' or exists (select 1 from jsonb_each(p_contado) x where x.key not in ('dinheiro','pix','debito','credito','boleto','transferencia','outro') or jsonb_typeof(x.value) <> 'number' or abs((x.value #>> '{}')::numeric) > 100000000 or (x.key = 'dinheiro' and (x.value #>> '{}')::numeric < 0)) then raise exception 'Confira os valores contados.'; end if;
  select jsonb_object_agg(x.forma, x.v) into esp from (select m.forma, round(sum(m.valor), 2) v from ans_privado.caixa_pessoas(p_espaco, p_unidade, d) m where m.usuario = p_usuario group by 1) x;
  if esp is null then raise exception 'Essa pessoa não mexeu no caixa neste dia.'; end if;
  select jsonb_object_agg(k, round(coalesce((p_contado ->> k)::numeric, 0), 2)), round(sum(coalesce((p_contado ->> k)::numeric, 0) - coalesce((esp ->> k)::numeric, 0)), 2) into ct, dif
    from (select jsonb_object_keys(esp) k union select jsonb_object_keys(p_contado)) ks;
  insert into public.ans_fechamentos (espaco, unidade_id, dia, usuario, esperado, contado, diferenca, obs, assinado, assinatura, fechado_por)
    values (p_espaco, p_unidade, d, p_usuario, esp, ct, dif, nullif(btrim(p_obs), ''), btrim(p_assinado), nullif(p_assinatura, ''), auth.uid())
    on conflict (unidade_id, dia, usuario) do nothing;
  if not found then raise exception 'A parte dessa pessoa neste dia já foi fechada.'; end if;
  return jsonb_build_object('esperado', esp, 'contado', ct, 'diferenca', dif);
end $$;
create function public.ans_reabrir_fechamento(p_fechamento uuid) returns void language plpgsql security definer set search_path = '' as $$
declare f public.ans_fechamentos; begin
  select * into f from public.ans_fechamentos where id = p_fechamento; if not found or not nexo_privado.sou_membro(f.espaco) then raise exception 'Fechamento não encontrado.'; end if;
  perform ans_privado.exige(f.espaco, 'financeiro'); perform ans_privado.exige(f.espaco, 'gestao'); perform ans_privado.exige_unidade(f.espaco, f.unidade_id);
  delete from public.ans_fechamentos where id = p_fechamento;
end $$;

-- ============================================================ quem pode chamar o quê
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_comissoes_mes','ans_pagar_comissao','ans_salvar_regra_comissao','ans_apagar_regra_comissao','ans_dividir_comissao','ans_salvar_regua','ans_quem_deve','ans_marcar_cobrado',
      'ans_salvar_meta_gasto','ans_orcamento_gastos','ans_custo_pedido','ans_tirar_custo','ans_lucro_pedidos','ans_fechamento_dia','ans_fechar_pessoa','ans_reabrir_fechamento'))
       or (ns.nspname = 'ans_privado' and p.proname in ('quem_recebeu','comissao_linhas','caixa_pessoas','na_equipe','nome_de')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
