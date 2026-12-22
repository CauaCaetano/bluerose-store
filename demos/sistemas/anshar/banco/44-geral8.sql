-- Anshar · geral, parte 8: Pix com valor na cobrança, cliente em atraso, comissão a descontar, preço praticado, garantias a vencer,
-- fechamento do mês para o contador, busca geral e cópia das fichas da assistência. Rodar depois do 43. Pode rodar de novo.

-- ------------------------------------------------------------ escolhas da empresa
alter table public.ans_config add column if not exists g8_pix_tipo text check (g8_pix_tipo in ('cpf','cnpj','celular','email','aleatoria'));
alter table public.ans_config add column if not exists g8_pix_nome text check (char_length(g8_pix_nome) <= 25);
alter table public.ans_config add column if not exists g8_pix_cidade text check (char_length(g8_pix_cidade) <= 15);
alter table public.ans_config add column if not exists g8_atraso_modo text not null default 'avisar' check (g8_atraso_modo in ('nao','avisar','bloquear'));
alter table public.ans_config add column if not exists g8_atraso_n int check (g8_atraso_n between 1 and 99);
alter table public.ans_config add column if not exists g8_atraso_valor numeric(12,2) check (g8_atraso_valor > 0);

create or replace function public.ans_g8_config(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if not coalesce(ans_privado.pode(p_espaco, 'admin') or ans_privado.pode(p_espaco, 'financeiro'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  update public.ans_config set g8_pix_tipo = nullif(p ->> 'pix_tipo', ''), g8_pix_nome = left(nullif(btrim(p ->> 'pix_nome'), ''), 25), g8_pix_cidade = left(nullif(btrim(p ->> 'pix_cidade'), ''), 15),
    g8_atraso_modo = coalesce(nullif(p ->> 'atraso_modo', ''), 'avisar'), g8_atraso_n = nullif(p ->> 'atraso_n', '')::int, g8_atraso_valor = nullif(p ->> 'atraso_valor', '')::numeric
  where espaco = p_espaco;
end $$;

-- ------------------------------------------------------------ 2 · cliente em atraso
create table if not exists public.ans_g8_liberacoes (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  cliente_id uuid not null references public.ans_clientes(id) on delete cascade, pedido_id uuid references public.ans_pedidos(id) on delete set null,
  motivo text not null check (char_length(motivo) between 3 and 300), por uuid not null, em timestamptz not null default clock_timestamp());
create index if not exists ans_g8_lib_c on public.ans_g8_liberacoes (espaco, cliente_id, em desc);
alter table public.ans_g8_liberacoes enable row level security; revoke all on public.ans_g8_liberacoes from public, anon, authenticated;

-- contas vencidas do cliente e o que a empresa escolheu fazer
create or replace function ans_privado.g8_atraso(e uuid, c uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('n', a.n, 'total', a.total, 'dias', a.dias, 'modo', cf.g8_atraso_modo,
    'bloqueia', coalesce(cf.g8_atraso_modo = 'bloquear' and a.n > 0 and ((cf.g8_atraso_n is null and cf.g8_atraso_valor is null) or a.n >= cf.g8_atraso_n or a.total >= cf.g8_atraso_valor), false))
  from (select count(*)::int n, coalesce(sum(l.valor), 0) total, coalesce(ans_privado.hoje() - min(l.vencimento), 0) dias from public.ans_lancamentos l
      where l.espaco = e and l.cliente_id = c and l.tipo = 'entrada' and l.pago_em is null and l.estorno_de is null and l.vencimento < ans_privado.hoje()
        and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = l.id)) a
  left join public.ans_config cf on cf.espaco = e $$;

create or replace function public.ans_g8_atraso(p_cliente uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e uuid; r jsonb; lib record;
begin
  select espaco into e from public.ans_clientes where id = p_cliente;
  if e is null or not nexo_privado.sou_membro(e) or not coalesce(ans_privado.pode(e, 'vertudo') or exists (select 1 from public.ans_pedidos p where p.cliente_id = p_cliente and p.responsavel = auth.uid()), false) then raise exception 'Cliente não encontrado.'; end if;
  r := ans_privado.g8_atraso(e, p_cliente);
  select l.motivo, ans_privado.nome_de(e, l.por) quem into lib from public.ans_g8_liberacoes l where l.espaco = e and l.cliente_id = p_cliente and l.pedido_id is null and l.em > now() - interval '24 hours' order by l.em desc limit 1;
  r := r || jsonb_build_object('pode_liberar', coalesce(ans_privado.pode(e, 'gestao'), false), 'liberado', case when lib.quem is not null then lib.quem end);
  -- técnico não vê valor
  if not coalesce(ans_privado.pode(e, 'vender') or ans_privado.pode(e, 'receber') or ans_privado.pode(e, 'financeiro'), false) then r := r - 'total'; end if;
  return r;
end $$;

create or replace function public.ans_g8_liberar(p_cliente uuid, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare e uuid;
begin
  select espaco into e from public.ans_clientes where id = p_cliente;
  if e is null or not nexo_privado.sou_membro(e) then raise exception 'Cliente não encontrado.'; end if;
  perform ans_privado.exige(e, 'gestao');
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo da liberação.'; end if;
  insert into public.ans_g8_liberacoes (espaco, cliente_id, motivo, por) values (e, p_cliente, left(btrim(p_motivo), 300), auth.uid());
end $$;

create or replace function public.ans_g8_liberacoes(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'gestao'), false) then raise exception 'Esta lista é só para a gestão.'; end if;
  return (select coalesce(jsonb_agg(z.j order by z.em desc), '[]') from (select l.em, jsonb_build_object('em', l.em, 'cliente', c.nome, 'motivo', l.motivo, 'quem', ans_privado.nome_de(p_espaco, l.por), 'pedido_id', p.id, 'numero', p.numero) j
      from public.ans_g8_liberacoes l join public.ans_clientes c on c.id = l.cliente_id left join public.ans_pedidos p on p.id = l.pedido_id
      where l.espaco = p_espaco order by l.em desc limit 100) z);
end $$;

create or replace function ans_privado.g8_atraso_pedido() returns trigger language plpgsql security definer set search_path = '' as $$
declare a jsonb; lib uuid; fila boolean := coalesce(current_setting('ans.g8_fila', true), '') = '1'; txt text;
begin
  if new.cliente_id is null or auth.uid() is null or coalesce(current_setting('ans.limpando', true), '') = '1' then return null; end if;
  if tg_op = 'UPDATE' then
    if new.cliente_id is not distinct from old.cliente_id or (old.cliente_id is not null and new.etapa in ('concluido','cancelado')) then return null; end if;
  end if;
  a := ans_privado.g8_atraso(new.espaco, new.cliente_id);
  if (a ->> 'n')::int = 0 or coalesce(a ->> 'modo', 'nao') = 'nao' then return null; end if;
  txt := 'Cliente com conta vencida (' || (a ->> 'n') || case when a ->> 'n' = '1' then ' conta, há ' else ' contas, há ' end || (a ->> 'dias') || case when a ->> 'dias' = '1' then ' dia)' else ' dias)' end;
  -- visita de contrato e retorno em garantia só avisam; o que foi vendido sem internet já aconteceu: entra com aviso
  if (a ->> 'bloqueia')::boolean and new.contrato_id is null and new.garantia_de is null then
    if fila then txt := txt || '. Gravado sem internet, entrou com aviso';
    else
      select id into lib from public.ans_g8_liberacoes where espaco = new.espaco and cliente_id = new.cliente_id and em > now() - interval '24 hours' and (pedido_id is null or pedido_id = new.id) order by pedido_id nulls last, em desc limit 1 for update;
      if lib is null then raise exception '%. Só a gestão libera: abra o aviso na ficha do cliente e escreva o motivo.', txt; end if;
      update public.ans_g8_liberacoes set pedido_id = new.id where id = lib;
      select txt || '. Liberado por ' || ans_privado.nome_de(new.espaco, l.por) || ': ' || l.motivo into txt from public.ans_g8_liberacoes l where l.id = lib;
    end if;
  end if;
  if not exists (select 1 from public.ans_notas n where n.pedido_id = new.id and n.tipo = 'evento' and n.texto like 'Cliente com conta vencida%') then
    insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (new.espaco, new.id, 'evento', left(txt, 2000)); end if;
  return null;
end $$;
drop trigger if exists g8_atraso on public.ans_pedidos; create trigger g8_atraso after insert or update of cliente_id on public.ans_pedidos for each row execute function ans_privado.g8_atraso_pedido();

-- venda que ficou guardada no aparelho sem internet: a mercadoria já saiu, então entra e gera aviso
create or replace function public.ans_g8_vender_fila(p_espaco uuid, p jsonb, p_pagamentos jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  if nullif(p ->> 'ref', '') is null then raise exception 'Venda sem código. Faça a venda de novo.'; end if;
  perform set_config('ans.g8_fila', '1', true);
  r := public.ans_vender(p_espaco, p, p_pagamentos);
  perform set_config('ans.g8_fila', '', true);
  return r;
end $$;

-- ------------------------------------------------------------ 3 · comissão depois do estorno
create table if not exists public.ans_g8_abates (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, usuario uuid not null,
  mes_origem date not null, mes_pago date not null, valor numeric(12,2) not null check (valor > 0), lancamento_id uuid references public.ans_lancamentos(id) on delete cascade,
  por uuid default auth.uid(), criado timestamptz not null default now());
create index if not exists ans_g8_abates_e on public.ans_g8_abates (espaco, usuario, mes_origem);
alter table public.ans_g8_abates enable row level security; revoke all on public.ans_g8_abates from public, anon, authenticated;

-- meses em que a pessoa recebeu mais do que o liberado hoje (houve estorno ou devolução depois do pagamento)
create or replace function ans_privado.g8_dividas(e uuid, u uuid, menos date) returns table (mes date, valor numeric) language sql stable security definer set search_path = '' as $$
  with ms as (select distinct c.mes m from public.ans_comissao_pagas c where c.espaco = e and c.usuario = u and c.mes <> menos and c.mes >= (menos - interval '24 months')),
  s as (select ms.m,
    coalesce((select round(sum(z.v * case when p.total > 0 then least(1, greatest(0, p.pago / p.total)) else 1 end), 2)
      from (select l.pedido_id, sum(l.valor) v from ans_privado.comissao_linhas(e, (select coalesce(array_agg(x.id), '{}') from public.ans_pedidos x where x.espaco = e and x.etapa = 'concluido'
          and x.concluido_em >= ms.m::timestamp at time zone 'America/Sao_Paulo' and x.concluido_em < (ms.m + interval '1 month')::timestamp at time zone 'America/Sao_Paulo')) l where l.usuario = u group by 1) z
      join public.ans_pedidos p on p.id = z.pedido_id), 0) liberado,
    coalesce((select sum(c.valor) from public.ans_comissao_pagas c where c.espaco = e and c.usuario = u and c.mes = ms.m and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = c.lancamento_id)), 0)
    + coalesce((select sum(case when a.mes_pago = ms.m then a.valor else 0 end - case when a.mes_origem = ms.m then a.valor else 0 end) from public.ans_g8_abates a where a.espaco = e and a.usuario = u and (a.mes_pago = ms.m or a.mes_origem = ms.m)
        and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = a.lancamento_id)), 0) pago
    from ms)
  select s.m, s.pago - s.liberado from s where s.pago - s.liberado > 0.004 $$;

-- igual ao 10-financeiro.sql, com o que foi descontado de outros meses entrando na conta do "pago"
create or replace function public.ans_comissoes_mes(p_espaco uuid, p_mes date, p_usuario uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
  mv as (select c.usuario, c.valor, x.pago_em is not null quitado from public.ans_comissao_pagas c join public.ans_lancamentos x on x.id = c.lancamento_id
      where c.espaco = p_espaco and c.mes = m and (p_usuario is null or c.usuario = p_usuario) and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = c.lancamento_id)
    union all select a.usuario, case when a.mes_pago = m then a.valor else -a.valor end, true from public.ans_g8_abates a
      where a.espaco = p_espaco and (a.mes_pago = m or a.mes_origem = m) and (p_usuario is null or a.usuario = p_usuario) and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = a.lancamento_id)),
  pg as (select mv.usuario, round(sum(mv.valor) filter (where mv.quitado), 2) pago, round(sum(mv.valor) filter (where not mv.quitado), 2) agendado from mv group by 1),
  gente as (select usuario from pe union select usuario from pg)
  select jsonb_build_object('mes', m, 'todos', ve,
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('usuario', g.usuario, 'nome', ans_privado.nome_de(p_espaco, g.usuario), 'pedidos', coalesce(pe.pedidos, 0), 'vendido', coalesce(pe.vendido, 0), 'devolvido', coalesce(pe.devolvido, 0),
      'base', case when pe.usuario is null then 0 else pe.base end, 'comissao', coalesce(pe.comissao, 0), 'liberado', coalesce(pe.liberado, 0), 'pago', coalesce(pg.pago, 0), 'agendado', coalesce(pg.agendado, 0),
      'a_pagar', coalesce(pe.liberado, 0) - coalesce(pg.pago, 0) - coalesce(pg.agendado, 0), 'falta_cliente', coalesce(pe.comissao, 0) - coalesce(pe.liberado, 0))
      || coalesce((select jsonb_build_object('a_descontar', sum(d.valor)) from ans_privado.g8_dividas(p_espaco, g.usuario, m) d having sum(d.valor) > 0), '{}') order by coalesce(pe.comissao, 0) desc)
      from gente g left join pe on pe.usuario = g.usuario left join pg on pg.usuario = g.usuario), '[]'),
    'linhas', case when p_usuario is not null then coalesce((select jsonb_agg(jsonb_build_object('pedido_id', l.pedido_id, 'numero', p.numero, 'titulo', p.titulo, 'cliente', c.nome, 'dia', (p.concluido_em at time zone 'America/Sao_Paulo')::date,
      'item', l.item, 'parte', l.parte, 'venda', round(l.venda * l.parte / 100, 2), 'devolvido', round(l.devolvido * l.parte / 100, 2), 'base', case when vb or l.tipo <> 'lucro' then round(l.base, 2) end, 'tipo', l.tipo, 'pct', case when vb or l.tipo <> 'lucro' then l.pct end, 'regra', l.regra,
      'comissao', round(l.valor, 2), 'pago_cliente', case when p.total > 0 then round(least(1, greatest(0, p.pago / p.total)) * 100) else 100 end, 'liberado', round(l.valor * case when p.total > 0 then least(1, greatest(0, p.pago / p.total)) else 1 end, 2))
      order by p.concluido_em, p.numero) from l join public.ans_pedidos p on p.id = l.pedido_id left join public.ans_clientes c on c.id = p.cliente_id), '[]') end,
    'pagamentos', case when p_usuario is not null then coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'valor', c.valor, 'criado', c.criado, 'por', ans_privado.nome_de(p_espaco, c.por), 'pago_em', x.pago_em, 'vencimento', x.vencimento, 'forma', x.forma,
      'devolvido', exists (select 1 from public.ans_lancamentos y where y.estorno_de = c.lancamento_id)) order by c.criado) from public.ans_comissao_pagas c join public.ans_lancamentos x on x.id = c.lancamento_id where c.espaco = p_espaco and c.mes = m and c.usuario = p_usuario), '[]') end) into r;
  return r;
end $$;

-- "Pagar comissão" agora abate primeiro o que foi pago a mais em outros meses. p_valor é o quanto quitar do mês; sai do caixa só a diferença.
create or replace function public.ans_pagar_comissao(p_espaco uuid, p_usuario uuid, p_mes date, p_valor numeric, p_forma text, p_vencimento date default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare m date := date_trunc('month', p_mes)::date; disp numeric; val numeric := round(p_valor, 2); u uuid; l uuid; n text; pg boolean := p_forma is not null; din numeric; resta numeric; dv jsonb; d record; q numeric;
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
  -- as dívidas são lidas antes de gravar o pagamento, para a conta não se mexer no meio
  select coalesce(jsonb_agg(jsonb_build_object('mes', x.mes, 'valor', x.valor) order by x.mes), '[]'), greatest(val - coalesce(sum(x.valor), 0), 0) into dv, din from ans_privado.g8_dividas(p_espaco, p_usuario, m) x;
  resta := val - din;
  if din > 0 then
    u := (select id from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1);
    n := ans_privado.nome_de(p_espaco, p_usuario);
    insert into public.ans_lancamentos (espaco, unidade_id, tipo, favorecido, descricao, categoria, valor, vencimento, pago_em, forma, caixa_id, criado_por)
      values (p_espaco, u, 'saida', left(n, 80), left('Comissão de ' || to_char(m, 'MM/YYYY') || ': ' || n, 200), 'Comissões', din, coalesce(p_vencimento, ans_privado.hoje()), case when pg then now() end, case when pg then p_forma end,
        case when pg then ans_privado.caixa(p_espaco, u, p_forma) end, auth.uid()) returning id into l;
    insert into public.ans_comissao_pagas (espaco, usuario, mes, valor, lancamento_id) values (p_espaco, p_usuario, m, din, l);
  end if;
  for d in select (x.value ->> 'mes')::date mes, (x.value ->> 'valor')::numeric valor from jsonb_array_elements(dv) x order by 1 loop
    exit when resta <= 0;
    q := least(resta, d.valor); resta := resta - q;
    insert into public.ans_g8_abates (espaco, usuario, mes_origem, mes_pago, valor, lancamento_id) values (p_espaco, p_usuario, d.mes, m, q, l);
  end loop;
  return l;
end $$;

-- ------------------------------------------------------------ 4 · preço praticado (só para quem vende ou é gestão; custo só para quem vê custo)
create or replace function public.ans_g8_precos(p_espaco uuid, p_cliente uuid, p_itens jsonb, p_pedido uuid default null, p_responsavel uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ve boolean; quem uuid := coalesce(p_responsavel, auth.uid()); r jsonb; km numeric;
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'gestao'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  ve := ans_privado.g7_ve_custo(p_espaco);
  select coalesce(jsonb_object_agg(i.id, coalesce((select jsonb_build_object('preco', pi.preco, 'em', (coalesce(p.concluido_em, p.criado) at time zone 'America/Sao_Paulo')::date)
          from public.ans_pedido_itens pi join public.ans_pedidos p on p.id = pi.pedido_id
          where p_cliente is not null and p.espaco = p_espaco and p.cliente_id = p_cliente and pi.item_id = i.id and p.etapa not in ('orcamento','cancelado') and p.id is distinct from p_pedido and ans_privado.vejo_pedido(p.id)
          order by coalesce(p.concluido_em, p.criado) desc limit 1), '{}')
      || case when not ve then '{}'::jsonb else jsonb_build_object('custo', i.custo, 'base', coalesce(ri.base, rp.base, 'venda'), 'pct', coalesce(ri.pct, rp.pct, pf.comissao, 0), 'fixo', coalesce(ri.valor, 0)) end), '{}') into r
  from public.ans_itens i
  left join lateral (select g.base, g.pct, g.valor from public.ans_comissao_regras g where g.espaco = p_espaco and g.item_id = i.id and (g.usuario = quem or g.usuario is null) order by g.usuario nulls last limit 1) ri on true
  left join lateral (select g.base, g.pct from public.ans_comissao_regras g where g.espaco = p_espaco and g.item_id is null and g.usuario = quem limit 1) rp on true
  left join public.ans_perfis pf on pf.espaco = p_espaco and pf.usuario = quem
  where i.espaco = p_espaco and i.id::text in (select jsonb_array_elements_text(case when jsonb_typeof(p_itens) = 'array' then p_itens else '[]' end));
  if ve and p_pedido is not null then
    select round(k.km * coalesce(k.valor_km, cf.g7_km_valor, 0), 2) into km from public.ans_pedido_km k join public.ans_config cf on cf.espaco = k.espaco where k.pedido_id = p_pedido and k.espaco = p_espaco;
  end if;
  return jsonb_build_object('ve_custo', ve, 'km', km, 'itens', r);
end $$;

-- ------------------------------------------------------------ 5 · garantias a vencer (sem valores)
create or replace function public.ans_g8_garantias(p_espaco uuid, p_cliente uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje(); r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'mover') or ans_privado.pode(p_espaco, 'gestao'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  with p as (select x.id, x.numero, x.titulo, x.objeto, x.tipo, x.cliente_id, x.garantia_dias, (x.concluido_em at time zone 'America/Sao_Paulo')::date dia from public.ans_pedidos x
      where x.espaco = p_espaco and x.etapa = 'concluido' and x.concluido_em > now() - interval '11 years' and x.cliente_id is not null and (p_cliente is null or x.cliente_id = p_cliente)
        and x.unidade_id in (select ans_privado.minhas_unidades()) and (ans_privado.pode(p_espaco, 'vertudo') or x.responsavel = auth.uid())),
  g as (select p.id, case when p.tipo = 'balcao' then 'Produto' else 'Serviço' end tipo, p.titulo oque, p.dia + p.garantia_dias ate from p where coalesce(p.garantia_dias, 0) > 0
    union all select p.id, 'Peça', pi.descricao, p.dia + coalesce(k.garantia_dias, c.os_garantia_peca) from p
      join public.ans_os_entrada os on os.pedido_id = p.id join public.ans_pedido_itens pi on pi.pedido_id = p.id join public.ans_itens i on i.id = pi.item_id and i.tipo = 'produto'
      left join public.ans_itens_peca k on k.item_id = pi.item_id left join public.ans_config c on c.espaco = p_espaco
      where coalesce(k.garantia_dias, c.os_garantia_peca) > 0)
  select coalesce(jsonb_agg(z.j order by z.ate, z.numero), '[]') into r from (select g.ate, p.numero, jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'cliente_id', p.cliente_id, 'cliente', c.nome, 'telefone', c.telefone,
      'aparelho', p.objeto, 'oque', g.oque, 'tipo', g.tipo, 'ate', g.ate, 'faltam', g.ate - h) j
    from g join p on p.id = g.id join public.ans_clientes c on c.id = p.cliente_id where g.ate >= h order by g.ate, p.numero limit 1000) z;
  return r;
end $$;

-- ------------------------------------------------------------ 6 · fechamento do mês para o contador (regime de caixa)
create or replace function public.ans_g8_fechamento(p_espaco uuid, p_mes date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m date := date_trunc('month', coalesce(p_mes, ans_privado.hoje()))::date; fim date; i timestamptz; f timestamptz; todas boolean; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'financeiro'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'financeiro');
  fim := (m + interval '1 month')::date; i := m::timestamp at time zone 'America/Sao_Paulo'; f := fim::timestamp at time zone 'America/Sao_Paulo'; todas := coalesce(ans_privado.na_unidade(p_espaco, null), false);
  with l as (select x.*, c.nome cliente, c.documento, p.numero pedido from public.ans_lancamentos x left join public.ans_clientes c on c.id = x.cliente_id left join public.ans_pedidos p on p.id = x.pedido_id
      where x.espaco = p_espaco and (x.unidade_id in (select ans_privado.minhas_unidades()) or (x.unidade_id is null and todas))),
  s as (select p.* from public.ans_pedidos p where p.espaco = p_espaco and p.etapa = 'concluido' and p.concluido_em >= i and p.concluido_em < f and p.total > 0 and p.unidade_id in (select ans_privado.minhas_unidades())),
  nt as (select s.numero pedido, s.nota_prefeitura nota, 'Anotada à mão'::text origem, (s.concluido_em at time zone 'America/Sao_Paulo')::date dia, s.total valor, s.cliente_id from s where s.nota_prefeitura is not null
    union all select p.numero, coalesce(n.numero::text, n.ref), upper(n.tipo), (p.concluido_em at time zone 'America/Sao_Paulo')::date, n.valor, p.cliente_id from public.ans_fiscal_notas n join s p on p.id = n.pedido_id where n.situacao = 'autorizada' and n.ambiente = 'producao')
  select jsonb_build_object('mes', m, 'empresa', (select jsonb_build_object('nome', nome, 'documento', documento) from public.ans_config where espaco = p_espaco),
    'receitas', (select coalesce(jsonb_agg(jsonb_build_object('dia', (pago_em at time zone 'America/Sao_Paulo')::date, 'descricao', descricao, 'categoria', categoria, 'cliente', cliente, 'documento', documento, 'pedido', pedido, 'forma', forma, 'valor', valor) order by pago_em), '[]') from l where tipo = 'entrada' and estorno_de is null and pago_em >= i and pago_em < f),
    'despesas', (select coalesce(jsonb_agg(jsonb_build_object('dia', (pago_em at time zone 'America/Sao_Paulo')::date, 'descricao', descricao, 'categoria', coalesce(categoria, 'Sem categoria'), 'favorecido', favorecido, 'forma', forma, 'valor', valor) order by coalesce(categoria, ''), pago_em), '[]') from l where tipo = 'saida' and estorno_de is null and pago_em >= i and pago_em < f),
    'estornos', (select coalesce(jsonb_agg(jsonb_build_object('dia', (pago_em at time zone 'America/Sao_Paulo')::date, 'descricao', descricao, 'sentido', tipo, 'forma', forma, 'valor', valor) order by pago_em), '[]') from l where estorno_de is not null and pago_em >= i and pago_em < f),
    'a_receber', (select coalesce(jsonb_agg(jsonb_build_object('vencimento', vencimento, 'descricao', descricao, 'cliente', cliente, 'documento', documento, 'pedido', pedido, 'valor', valor) order by vencimento), '[]') from l where tipo = 'entrada' and estorno_de is null and criado < f and (pago_em is null or pago_em >= f)),
    'sem_nota', (select coalesce(jsonb_agg(jsonb_build_object('pedido', s.numero, 'dia', (s.concluido_em at time zone 'America/Sao_Paulo')::date, 'titulo', s.titulo, 'cliente', c.nome, 'documento', c.documento, 'valor', s.total) order by s.numero), '[]') from s left join public.ans_clientes c on c.id = s.cliente_id where s.tipo = 'servico' and not exists (select 1 from nt where nt.pedido = s.numero)),
    'notas', (select coalesce(jsonb_agg(jsonb_build_object('pedido', nt.pedido, 'nota', nt.nota, 'origem', nt.origem, 'dia', nt.dia, 'cliente', c.nome, 'documento', c.documento, 'valor', nt.valor) order by nt.pedido), '[]') from nt left join public.ans_clientes c on c.id = nt.cliente_id)) into r;
  return r;
end $$;

-- ------------------------------------------------------------ 7 · busca também por série, IMEI, etiqueta, endereço e documento
create or replace function public.ans_g8_buscar(p_espaco uuid, p_texto text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := ans_privado.liso(btrim(coalesce(p_texto, ''))); s text; d text; todos boolean; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if char_length(q) < 3 then return '[]'; end if;
  s := regexp_replace(q, '[^a-z0-9]', '', 'g'); if char_length(s) < 3 then s := null; end if;
  d := regexp_replace(q, '[^0-9]', '', 'g'); if char_length(d) < 5 or q ~ '[a-z]' then d := null; end if;
  todos := coalesce(ans_privado.pode(p_espaco, 'vertudo'), false);
  with cli as (select c.* from public.ans_clientes c where c.espaco = p_espaco and (todos or exists (select 1 from public.ans_pedidos p where p.cliente_id = c.id and p.responsavel = auth.uid()))),
  eq as (select e.cliente_id, e.nome, case when strpos(regexp_replace(lower(coalesce(e.serie, '')), '[^a-z0-9]', '', 'g'), s) > 0 then 'série ' || e.serie
        when strpos(regexp_replace(lower(coalesce(e.extra ->> 'etiqueta', '')), '[^a-z0-9]', '', 'g'), s) > 0 then 'etiqueta ' || (e.extra ->> 'etiqueta') else 'etiqueta ' || f.codigo end achou
      from public.ans_equipamentos e left join public.ans_rf_ficha f on f.equipamento_id = e.id
      where e.espaco = p_espaco and s is not null and (strpos(regexp_replace(lower(coalesce(e.serie, '')), '[^a-z0-9]', '', 'g'), s) > 0 or strpos(regexp_replace(lower(coalesce(e.extra ->> 'etiqueta', '')), '[^a-z0-9]', '', 'g'), s) > 0 or lower(f.codigo) = s)),
  ach as (
    select 1 o, p.criado em, 'pedido/' || p.id id, p.numero || ' ' || p.titulo nome, concat_ws(', ', c.nome, case when strpos(regexp_replace(lower(coalesce(os.serie, '')), '[^a-z0-9]', '', 'g'), s) > 0 then 'IMEI ou série ' || os.serie
          when strpos(ans_privado.liso(p.endereco), q) > 0 then p.endereco else p.objeto end) det
      from public.ans_pedidos p left join public.ans_clientes c on c.id = p.cliente_id left join public.ans_os_entrada os on os.pedido_id = p.id
      where p.espaco = p_espaco and p.unidade_id in (select ans_privado.minhas_unidades()) and (todos or p.responsavel = auth.uid())
        and (strpos(regexp_replace(lower(coalesce(os.serie, '')), '[^a-z0-9]', '', 'g'), s) > 0 or strpos(ans_privado.liso(concat_ws(' ', p.endereco, p.objeto)), q) > 0)
    union all select 0, null, 'cliente/' || c.id, c.nome, concat_ws(', ', eq.nome, eq.achou) from eq join cli c on c.id = eq.cliente_id
    union all select 2, null, 'cliente/' || c.id, c.nome, case when strpos(regexp_replace(coalesce(c.documento, ''), '[^0-9]', '', 'g'), d) > 0 then 'CPF/CNPJ ' || c.documento when strpos(ans_privado.liso(c.endereco), q) > 0 then c.endereco else 'Telefone ' || c.telefone end
      from cli c where strpos(regexp_replace(coalesce(c.documento, ''), '[^0-9]', '', 'g'), d) > 0 or strpos(ans_privado.liso(c.endereco), q) > 0 or strpos(regexp_replace(coalesce(c.telefone, ''), '[^0-9]', '', 'g'), d) > 0)
  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'nome', z.nome, 'det', z.det) order by z.o, z.em desc nulls last, z.nome), '[]') into r from (select * from ach order by o, em desc nulls last, nome limit 8) z;
  return r;
end $$;

-- ------------------------------------------------------------ 8 · fichas da assistência para a cópia completa (a senha do aparelho não sai)
create or replace function public.ans_g8_copia(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t text; l jsonb; r jsonb := '{}'; ve boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'admin'), false) then raise exception 'A cópia completa é para quem administra.'; end if;
  ve := coalesce(ans_privado.acao(p_espaco, 'custo'), false);
  for t in select k.relname::text from pg_catalog.pg_class k join pg_catalog.pg_namespace n on n.oid = k.relnamespace join pg_catalog.pg_attribute a on a.attrelid = k.oid and a.attname = 'espaco' and not a.attisdropped
    where n.nspname = 'public' and k.relkind = 'r' and (k.relname like 'ans\_os\_%' or k.relname like 'ans\_g8\_%') and k.relname <> 'ans_os_senhas' order by 1 loop
    execute format('select jsonb_agg(to_jsonb(x) - ''token'' - ''senha'' - ''espaco'') from public.%I x where x.espaco = $1', t) into l using p_espaco;
    if l is not null and not ve then select jsonb_agg((select coalesce(jsonb_object_agg(c.key, c.value), '{}') from jsonb_each(v.value) c where c.key !~ '(custo|valor|preco)')) into l from jsonb_array_elements(l) v; end if;
    if l is not null then r := r || jsonb_build_object(substr(t, 5), l); end if;
  end loop;
  return r;
end $$;

-- ------------------------------------------------------------ quem pode chamar o quê
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_g8_config','ans_g8_atraso','ans_g8_liberar','ans_g8_liberacoes','ans_g8_vender_fila','ans_comissoes_mes','ans_pagar_comissao','ans_g8_precos','ans_g8_garantias','ans_g8_fechamento','ans_g8_buscar','ans_g8_copia'))
       or (ns.nspname = 'ans_privado' and p.proname in ('g8_atraso','g8_atraso_pedido','g8_dividas')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
