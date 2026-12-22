-- Anshar 53: geral10. Hoje em uma tela, fila de mensagens, passar o dia, taxa do cartão, retirada do dono,
-- devolução de compra paga do bolso e vale com fornecedor. Pode rodar de novo.
alter table public.ans_lancamentos add column if not exists g10_parcelas smallint check (g10_parcelas between 1 and 24);

create table if not exists public.ans_g10_chamados (espaco uuid not null references public.nexo_espacos(id) on delete cascade, tipo text not null check (tipo in ('cobranca','retorno','lembrete')),
  ref uuid not null, dia date not null, por uuid, desfeito boolean not null default false, primary key (espaco, tipo, ref, dia));
create table if not exists public.ans_g10_taxas (espaco uuid not null references public.nexo_espacos(id) on delete cascade, forma text not null check (forma in ('debito','credito')),
  parcelas smallint not null check (parcelas between 1 and 24), pct numeric(5,2) check (pct between 0 and 30), primary key (espaco, forma, parcelas));
create table if not exists public.ans_g10_vales (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  fornecedor_id uuid not null references public.ans_fornecedores(id) on delete cascade, valor numeric(12,2) not null check (valor <> 0), lancamento_id uuid references public.ans_lancamentos(id) on delete set null,
  obs text check (char_length(obs) <= 200), por uuid, criado timestamptz not null default now());
create index if not exists ans_g10_vales_e on public.ans_g10_vales (espaco, fornecedor_id);
alter table public.ans_g10_chamados enable row level security; revoke all on public.ans_g10_chamados from public, anon, authenticated;
alter table public.ans_g10_taxas enable row level security; revoke all on public.ans_g10_taxas from public, anon, authenticated;
alter table public.ans_g10_vales enable row level security; revoke all on public.ans_g10_vales from public, anon, authenticated;

create or replace function ans_privado.g10_membro(e uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin if e is null or not coalesce(nexo_privado.sou_membro(e), false) then raise exception 'Você não tem acesso a esta empresa.'; end if; end $$;

-- ------------------------------------------------------------ 1 · Hoje em uma tela (cada linha só aparece para quem pode ver)
create or replace function public.ans_g10_hoje(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje(); ini timestamptz := ans_privado.hoje()::timestamp at time zone 'America/Sao_Paulo'; vende boolean; recebe boolean; din boolean; est boolean; r jsonb := '{}';
begin
  perform ans_privado.g10_membro(p_espaco);
  vende := coalesce(ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'gestao'), false);
  recebe := coalesce(ans_privado.pode(p_espaco, 'receber'), false);
  din := coalesce(ans_privado.pode(p_espaco, 'financeiro'), false);
  est := coalesce((ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'gestao')) and ans_privado.tem(p_espaco, 'estoque'), false);
  if not (vende or recebe or din) then return r; end if;
  if vende then r := r || jsonb_build_object(
    'sem_tecnico', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'titulo', p.titulo, 'agendado', p.agendado, 'cliente', (select c.nome from public.ans_clientes c where c.id = p.cliente_id)) order by p.agendado nulls last, p.numero)
      from public.ans_pedidos p where p.espaco = p_espaco and p.etapa = 'fila' and p.tipo <> 'balcao' and p.responsavel is null and coalesce((p.agendado at time zone 'America/Sao_Paulo')::date, p.prazo) = h and coalesce(ans_privado.vejo_pedido(p.id), false)), '[]'),
    'retornos', (select count(*) from public.ans_clientes c where c.espaco = p_espaco and c.ativo and c.retorno <= h and coalesce(ans_privado.pode(p_espaco, 'vertudo') or c.criado_por = auth.uid(), false)
      and not exists (select 1 from public.ans_g10_chamados k where k.espaco = p_espaco and k.tipo = 'retorno' and k.ref = c.id and not k.desfeito and k.dia > h - 3))); end if;
  if recebe or din then r := r || jsonb_build_object('cobrar', (select jsonb_build_object('n', count(*), 'total', coalesce(sum(l.valor), 0)) from public.ans_lancamentos l
      where l.espaco = p_espaco and l.tipo = 'entrada' and l.pago_em is null and l.vencimento <= h and (l.unidade_id is null or l.unidade_id in (select ans_privado.minhas_unidades())))); end if;
  if din then r := r || jsonb_build_object(
    'entrou', (select coalesce(sum(case when l.tipo = 'entrada' and l.estorno_de is null then l.valor when l.tipo = 'saida' and l.estorno_de is not null then -l.valor end), 0) from public.ans_lancamentos l
      where l.espaco = p_espaco and l.pago_em >= ini and l.pago_em < ini + interval '1 day' and l.categoria <> 'Reforço do caixa' and (l.unidade_id is null or l.unidade_id in (select ans_privado.minhas_unidades()))),
    'devolver', (select jsonb_build_object('n', count(*), 'total', coalesce(sum(l.valor), 0)) from public.ans_compras_tec c join public.ans_lancamentos l on l.id = c.lancamento_id
      where c.espaco = p_espaco and c.pago_forma = 'bolso' and l.pago_em is null and c.unidade_id in (select ans_privado.minhas_unidades()))); end if;
  -- material dos serviços de hoje e de amanhã (o que está no atendimento mais a lista do serviço ainda não puxada) contra o saldo da unidade
  if est then r := r || jsonb_build_object('material', coalesce((
    with p as (select x.id, x.unidade_id from public.ans_pedidos x where x.espaco = p_espaco and x.etapa in ('fila','fazendo') and x.tipo = 'servico' and x.unidade_id in (select ans_privado.minhas_unidades())
        and coalesce((x.agendado at time zone 'America/Sao_Paulo')::date, x.prazo) between h and h + 1),
    n as (select p.unidade_id, pi.item_id, pi.qtd from p join public.ans_pedido_itens pi on pi.pedido_id = p.id where pi.item_id is not null
      union all select p.unidade_id, m.item_id, m.qtd * pi.qtd from p join public.ans_pedido_itens pi on pi.pedido_id = p.id join public.ans_servico_materiais m on m.servico_id = pi.item_id
        where not exists (select 1 from public.ans_pedido_previsto v where v.pedido_id = p.id) and not exists (select 1 from public.ans_pedido_itens o where o.pedido_id = p.id and o.item_id = m.item_id)),
    f as (select n.item_id, sum(n.qtd) precisa, coalesce((select s.qtd from public.ans_saldos s where s.item_id = n.item_id and s.unidade_id = n.unidade_id), 0) tem from n group by n.unidade_id, n.item_id)
    select jsonb_agg(jsonb_build_object('item_id', i.id, 'nome', i.nome, 'unidade', i.unidade, 'fornecedor', i.fornecedor, 'falta', z.falta) order by i.nome)
    from (select f.item_id, sum(f.precisa - greatest(f.tem, 0)) falta from f where f.precisa > greatest(f.tem, 0) group by f.item_id) z join public.ans_itens i on i.id = z.item_id and i.tipo = 'produto' and i.controla and i.ativo), '[]')); end if;
  return r;
end $$;

-- ------------------------------------------------------------ 2 · fila de mensagens: só anota quem já foi chamado (quem envia é a pessoa, no WhatsApp)
create or replace function public.ans_g10_chamados(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ans_privado.g10_membro(p_espaco);
  if not coalesce(ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'receber'), false) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('tipo', k.tipo, 'ref', k.ref, 'dia', k.dia)) from public.ans_g10_chamados k where k.espaco = p_espaco and not k.desfeito and k.dia > ans_privado.hoje() - 3), '[]');
end $$;
-- p_ref: cliente (cobrança e retorno) ou atendimento (lembrete)
create or replace function public.ans_g10_marcar(p_espaco uuid, p_tipo text, p_ref uuid, p_feito boolean default true) returns void language plpgsql security definer set search_path = '' as $$
declare h date := ans_privado.hoje();
begin
  perform ans_privado.g10_membro(p_espaco);
  perform ans_privado.exige(p_espaco, case when p_tipo = 'cobranca' then 'receber' else 'vender' end);
  if p_tipo in ('cobranca','retorno') then
    if not exists (select 1 from public.ans_clientes c where c.id = p_ref and c.espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
  elsif p_tipo = 'lembrete' then
    if not exists (select 1 from public.ans_pedidos x where x.id = p_ref and x.espaco = p_espaco) or not coalesce(ans_privado.vejo_pedido(p_ref), false) then raise exception 'Pedido não encontrado.'; end if;
  else raise exception 'Escolha o tipo da mensagem.'; end if;
  if not coalesce(p_feito, true) then
    update public.ans_g10_chamados set desfeito = true where espaco = p_espaco and tipo = p_tipo and ref = p_ref and dia > h - 3; return;
  end if;
  insert into public.ans_g10_chamados (espaco, tipo, ref, dia, por) values (p_espaco, p_tipo, p_ref, h, auth.uid()) on conflict (espaco, tipo, ref, dia) do update set desfeito = false, por = excluded.por;
  if p_tipo = 'cobranca' then -- entra também no histórico da régua de cobrança
    insert into public.ans_cobrancas (espaco, lancamento_id, cliente_id, etapa, valor, dia, por)
      select l.espaco, l.id, l.cliente_id, 'avulsa', l.valor, h, auth.uid() from public.ans_lancamentos l where l.espaco = p_espaco and l.cliente_id = p_ref and l.tipo = 'entrada' and l.pago_em is null and l.vencimento <= h
        and (l.unidade_id is null or l.unidade_id in (select ans_privado.minhas_unidades())) on conflict (lancamento_id, dia) do nothing;
  end if;
end $$;

-- ------------------------------------------------------------ 3 · passar o dia de uma pessoa para outra
create or replace function public.ans_g10_passar(p_espaco uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare de uuid := nullif(p ->> 'de', '')::uuid; para uuid := nullif(p ->> 'para', '')::uuid; m text := btrim(coalesce(p ->> 'motivo', '')); dia date; x text; v public.ans_pedidos; n int := 0;
begin
  perform ans_privado.g10_membro(p_espaco); perform ans_privado.exige(p_espaco);
  if not coalesce(ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'gestao'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  begin dia := (p ->> 'dia')::date; exception when others then raise exception 'Confira o dia.'; end;
  if dia is null then raise exception 'Confira o dia.'; end if;
  if de is null or para is null or de = para or not coalesce(ans_privado.na_equipe(p_espaco, para), false) then raise exception 'Escolha quem assume, diferente de quem faltou.'; end if;
  if char_length(m) not between 2 and 200 then raise exception 'Escreva o motivo.'; end if;
  if jsonb_typeof(p -> 'ids') is distinct from 'array' or jsonb_array_length(p -> 'ids') not between 1 and 80 then raise exception 'Marque pelo menos um atendimento.'; end if;
  for x in select * from jsonb_array_elements_text(p -> 'ids') loop
    select * into v from public.ans_pedidos where id = x::uuid and espaco = p_espaco for update;
    if v.id is null or v.responsavel is distinct from de or v.etapa not in ('fila','fazendo','pronto') or coalesce((v.agendado at time zone 'America/Sao_Paulo')::date, v.prazo) is distinct from dia
      or not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'A lista mudou. Feche e abra de novo.'; end if;
    update public.ans_pedidos set responsavel = para where id = v.id;
    insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (p_espaco, v.id, 'evento', left('Passou de ' || coalesce(ans_privado.nome_de(p_espaco, de), 'alguém') || ' para ' || coalesce(ans_privado.nome_de(p_espaco, para), 'alguém') || ': ' || m, 500));
    n := n + 1;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------ 4 · taxa do cartão por forma e parcelas
create or replace function ans_privado.g10_pct(e uuid, f text, n int) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select t.pct from public.ans_g10_taxas t where t.espaco = e and t.forma = f and t.parcelas <= coalesce(n, 1) and t.pct is not null order by t.parcelas desc limit 1),
    (select case f when 'debito' then c.taxa_debito when 'credito' then c.taxa_credito end from public.ans_config c where c.espaco = e), 0) $$;
create or replace function ans_privado.g10_taxa_pedido(p uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(round(l.valor * ans_privado.g10_pct(l.espaco, l.forma, l.g10_parcelas) / 100, 2)), 0) from public.ans_lancamentos l
  where l.pedido_id = p and l.tipo = 'entrada' and l.pago_em is not null and l.forma in ('debito','credito') and l.estorno_de is null and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = l.id) $$;
-- p_id: o pagamento ou o pedido (vale para os pagamentos no crédito dele)
create or replace function public.ans_g10_parcelas(p_id uuid, p_parcelas int) returns void language plpgsql security definer set search_path = '' as $$
declare l record; n int := 0;
begin
  if p_parcelas is null or p_parcelas not between 1 and 24 then raise exception 'Confira em quantas vezes.'; end if;
  for l in select * from public.ans_lancamentos x where (x.id = p_id or x.pedido_id = p_id) and x.tipo = 'entrada' and x.forma = 'credito' and x.estorno_de is null loop
    perform ans_privado.g10_membro(l.espaco); perform ans_privado.exige(l.espaco, 'receber'); perform ans_privado.exige_unidade(l.espaco, l.unidade_id);
    if l.pedido_id is not null and not coalesce(ans_privado.vejo_pedido(l.pedido_id), false) then raise exception 'Pagamento não encontrado.'; end if;
    update public.ans_lancamentos set g10_parcelas = p_parcelas where id = l.id; n := n + 1;
  end loop;
  if n = 0 then raise exception 'Pagamento não encontrado.'; end if;
end $$;
create or replace function public.ans_g10_taxas_salvar(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare r record; t text; v numeric;
begin
  perform ans_privado.g10_membro(p_espaco); perform ans_privado.exige(p_espaco, 'financeiro');
  if not coalesce(ans_privado.acao(p_espaco, 'custo'), false) then raise exception 'O seu cargo não permite ver custo e lucro.'; end if;
  for r in select * from (values ('debito','debito',1), ('c1','credito',1), ('c2','credito',2), ('c7','credito',7)) z(k, forma, parc) loop
    t := replace(btrim(coalesce(p ->> r.k, '')), ',', '.'); v := null;
    if t <> '' then
      if t !~ '^\d{1,2}(\.\d{1,2})?$' or t::numeric > 30 then raise exception 'Confira a taxa: um número de 0 a 30.'; end if;
      v := t::numeric;
    end if;
    insert into public.ans_g10_taxas (espaco, forma, parcelas, pct) values (p_espaco, r.forma, r.parc, v) on conflict (espaco, forma, parcelas) do update set pct = excluded.pct;
  end loop;
end $$;

-- ------------------------------------------------------------ 4 e 5 · o mês: taxa do cartão (quem vê custo) e retirada do dono
create or replace function public.ans_g10_mes(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; ve boolean;
begin
  perform ans_privado.g10_membro(p_espaco);
  if not coalesce(ans_privado.pode(p_espaco, 'financeiro'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 400 then raise exception 'Escolha um período de até um ano.'; end if;
  ve := coalesce(ans_privado.acao(p_espaco, 'custo'), false);
  return (with l as (select x.* from public.ans_lancamentos x where x.espaco = p_espaco and x.pago_em >= i and x.pago_em < f and (x.unidade_id is null or x.unidade_id in (select ans_privado.minhas_unidades()))
      and x.estorno_de is null and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = x.id))
    select jsonb_build_object('retirada', coalesce((select sum(l.valor) from l where l.tipo = 'saida' and l.categoria in ('Retirada do dono','Retirada dos sócios')), 0),
      'dono', coalesce(ans_privado.pode(p_espaco, 'admin'), false))
    || case when ve then jsonb_build_object('taxa', coalesce((select sum(round(l.valor * ans_privado.g10_pct(p_espaco, l.forma, l.g10_parcelas) / 100, 2)) from l where l.tipo = 'entrada' and l.forma in ('debito','credito')), 0),
      'taxas', jsonb_build_object('debito', ans_privado.g10_pct(p_espaco, 'debito', 1), 'c1', ans_privado.g10_pct(p_espaco, 'credito', 1), 'c2', ans_privado.g10_pct(p_espaco, 'credito', 2), 'c7', ans_privado.g10_pct(p_espaco, 'credito', 7))) else '{}'::jsonb end);
end $$;
create or replace function public.ans_g10_retirada(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare f text := coalesce(p ->> 'forma', ''); v text := replace(btrim(coalesce(p ->> 'valor', '')), ',', '.'); o text := btrim(coalesce(p ->> 'obs', ''));
begin
  perform ans_privado.g10_membro(p_espaco); perform ans_privado.exige(p_espaco, 'admin');
  if f not in ('dinheiro','pix','transferencia') then raise exception 'Escolha de onde saiu.'; end if;
  if v !~ '^\d{1,9}(\.\d{1,2})?$' or v::numeric <= 0 then raise exception 'Digite o valor.'; end if;
  return public.ans_lancar(p_espaco, jsonb_build_object('tipo', 'saida', 'categoria', 'Retirada do dono', 'descricao', left('Retirada do dono' || case when o <> '' then ': ' || o else '' end, 200), 'valor', v::numeric, 'pago', true, 'forma', f, 'unidade_id', p ->> 'unidade_id'));
end $$;

-- ------------------------------------------------------------ 6 · compra na rua: quem pagou do bolso recebe de volta; dinheiro da loja sai do caixa aberto
create or replace function ans_privado.g10_caixa_compra() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.pago_forma = 'dinheiro' and new.lancamento_id is not null then
    update public.ans_lancamentos l set caixa_id = (select c.id from public.ans_caixas c where c.unidade_id = new.unidade_id and c.fechado_em is null limit 1) where l.id = new.lancamento_id and l.caixa_id is null;
  end if;
  return new;
end $$;
drop trigger if exists g10_caixa_compra on public.ans_compras_tec;
create trigger g10_caixa_compra after update of lancamento_id on public.ans_compras_tec for each row execute function ans_privado.g10_caixa_compra();
create or replace function public.ans_g10_devolver(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ans_privado.g10_membro(p_espaco);
  if not coalesce(ans_privado.pode(p_espaco, 'financeiro'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('lanc', l.id, 'quem', ans_privado.nome_de(p_espaco, c.pedido_por), 'descricao', c.descricao, 'valor', l.valor, 'em', c.comprado_em) order by c.comprado_em)
    from public.ans_compras_tec c join public.ans_lancamentos l on l.id = c.lancamento_id where c.espaco = p_espaco and c.pago_forma = 'bolso' and l.pago_em is null and c.unidade_id in (select ans_privado.minhas_unidades())), '[]');
end $$;

-- ------------------------------------------------------------ 7 · vale com o fornecedor (devolução que virou crédito)
create or replace function public.ans_g10_vales(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ans_privado.g10_membro(p_espaco);
  if not coalesce(ans_privado.pode(p_espaco, 'financeiro') or ans_privado.pode(p_espaco, 'estoque'), false) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'nome', f.nome, 'saldo', s.saldo,
      'contas', case when ans_privado.pode(p_espaco, 'financeiro') then coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'descricao', l.descricao, 'valor', l.valor, 'vencimento', l.vencimento) order by l.vencimento) from public.ans_lancamentos l
        where l.espaco = p_espaco and l.tipo = 'saida' and l.pago_em is null and lower(btrim(l.favorecido)) = lower(btrim(f.nome)) and (l.unidade_id is null or l.unidade_id in (select ans_privado.minhas_unidades()))), '[]') else '[]'::jsonb end) order by f.nome)
    from public.ans_fornecedores f join (select v.fornecedor_id, sum(v.valor) saldo from public.ans_g10_vales v where v.espaco = p_espaco group by 1) s on s.fornecedor_id = f.id where f.espaco = p_espaco and s.saldo > 0), '[]');
end $$;
create or replace function public.ans_g10_vale(p_fornecedor uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare f public.ans_fornecedores; v text := replace(btrim(coalesce(p ->> 'valor', '')), ',', '.');
begin
  select * into f from public.ans_fornecedores where id = p_fornecedor;
  if f.id is null or not coalesce(nexo_privado.sou_membro(f.espaco), false) then raise exception 'Fornecedor não encontrado.'; end if;
  perform ans_privado.exige(f.espaco);
  if not coalesce(ans_privado.pode(f.espaco, 'financeiro') or ans_privado.pode(f.espaco, 'estoque'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v !~ '^\d{1,9}(\.\d{1,2})?$' or v::numeric <= 0 then raise exception 'Digite o valor do vale.'; end if;
  insert into public.ans_g10_vales (espaco, fornecedor_id, valor, obs, por) values (f.espaco, f.id, v::numeric, nullif(left(btrim(coalesce(p ->> 'obs', '')), 200), ''), auth.uid());
end $$;
create or replace function public.ans_g10_vale_usar(p_fornecedor uuid, p_lanc uuid) returns numeric language plpgsql security definer set search_path = '' as $$
declare f public.ans_fornecedores; l public.ans_lancamentos; s numeric; v numeric;
begin
  select * into f from public.ans_fornecedores where id = p_fornecedor for update;
  if f.id is null or not coalesce(nexo_privado.sou_membro(f.espaco), false) then raise exception 'Fornecedor não encontrado.'; end if;
  perform ans_privado.exige(f.espaco, 'financeiro');
  select * into l from public.ans_lancamentos where id = p_lanc and espaco = f.espaco for update;
  if l.id is null or l.tipo <> 'saida' or l.pago_em is not null or lower(btrim(coalesce(l.favorecido, ''))) <> lower(btrim(f.nome)) then raise exception 'Conta não encontrada.'; end if;
  perform ans_privado.exige_unidade(f.espaco, l.unidade_id);
  select coalesce(sum(valor), 0) into s from public.ans_g10_vales where espaco = f.espaco and fornecedor_id = f.id;
  v := least(s, l.valor);
  if v <= 0 then raise exception 'Não há vale sobrando com este fornecedor.'; end if;
  insert into public.ans_g10_vales (espaco, fornecedor_id, valor, lancamento_id, obs, por) values (f.espaco, f.id, -v, l.id, left('Abatido em ' || l.descricao, 200), auth.uid());
  if v = l.valor then perform public.ans_apagar_conta(l.id); -- o vale pagou tudo: a conta sai do A pagar e fica nas canceladas
  else update public.ans_lancamentos set valor = valor - v, descricao = left(descricao || ' (vale abatido: ' || replace(to_char(v, 'FM999999990.00'), '.', ',') || ')', 200) where id = l.id; end if;
  return v;
end $$;

-- ------------------------------------------------------------ 4 · redefinidas (última versão: 47 e 10): só somam a taxa do cartão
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
      coalesce(rc.v, 0) recebido, coalesce(l.custo, 0) + coalesce((select sum(t8.custo_final) from public.ans_os8_fora t8 where t8.pedido_id = p.id and t8.confirmado_em is not null), 0) material, coalesce(l.comissao, 0) comissao,
      coalesce((select round(k.km * coalesce(k.valor_km, cf.g7_km_valor, 0), 2) from public.ans_pedido_km k left join public.ans_config cf on cf.espaco = k.espaco where k.pedido_id = p.id), 0) km,
      coalesce((select sum(cu.valor) from public.ans_os_custos cu where cu.pedido_id = p.id), 0)
        + coalesce((select sum(cl2.valor) from public.ans_compras_tec ct join public.ans_lancamentos cl2 on cl2.id = ct.lancamento_id where ct.pedido_id = p.id and ct.situacao = 'comprada' and not exists (select 1 from public.ans_lancamentos es where es.estorno_de = cl2.id)), 0)
        + ans_privado.g10_taxa_pedido(p.id) extra,
      case when coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em) >= interval '2 minutes' and coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em) < interval '3 days'
        then extract(epoch from coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em)) / 60 end minutos
    from public.ans_pedidos p left join l on l.pedido_id = p.id left join rc on rc.pedido_id = p.id where p.id = any(ids)),
  mz as (select null::uuid pedido_id, c.cliente_id, c.id contrato_id, null::uuid responsavel, 'Mensalidade de contrato'::text tipo, sum(x.valor) recebido, 0::numeric material, 0::numeric comissao, 0::numeric km, 0::numeric extra, null::numeric minutos
    from public.ans_lancamentos x join public.ans_contratos c on c.fixo_id = x.fixo_id and c.espaco = p_espaco
    where x.espaco = p_espaco and x.tipo = 'entrada' and x.fixo_id is not null and x.pago_em >= i and x.pago_em < f and x.estorno_de is null and c.unidade_id in (select ans_privado.minhas_unidades()) group by c.cliente_id, c.id),
  t as (select * from z union all select * from mz),
  b as (select 'tipo' d, t.tipo k, t.tipo nome, t.* from t
    union all select 'cliente', coalesce(t.cliente_id::text, '-'), coalesce((select c.nome from public.ans_clientes c where c.id = t.cliente_id), 'Sem cliente'), t.* from t
    union all select 'tecnico', coalesce(t.responsavel::text, '-'), case when t.responsavel is null then case when t.pedido_id is null then 'Mensalidades (sem técnico)' else 'Sem responsável' end else ans_privado.nome_de(p_espaco, t.responsavel) end, t.* from t
    union all select 'contrato', t.contrato_id::text, (select 'Contrato ' || c.numero || ': ' || c.titulo from public.ans_contratos c where c.id = t.contrato_id), t.* from t where t.contrato_id is not null),
  g as (select b.d, b.k, max(b.nome) nome, count(b.pedido_id) n, round(sum(b.recebido), 2) recebido, round(sum(b.material), 2) material, round(sum(b.comissao), 2) comissao, round(sum(b.km), 2) km, round(sum(b.extra), 2) extra,
      round(sum(b.recebido) - sum(b.material) - sum(b.comissao) - sum(b.km) - sum(b.extra), 2) margem, round(avg(b.minutos)) minutos, count(b.minutos) com_tempo from b group by b.d, b.k)
  select jsonb_build_object('ini', p_ini, 'fim', p_fim,
    'resumo', (select jsonb_build_object('servicos', count(t.pedido_id), 'recebido', round(coalesce(sum(t.recebido), 0), 2), 'mensalidades', round(coalesce(sum(t.recebido) filter (where t.pedido_id is null), 0), 2),
      'material', round(coalesce(sum(t.material), 0), 2), 'comissao', round(coalesce(sum(t.comissao), 0), 2), 'km', round(coalesce(sum(t.km), 0), 2), 'extra', round(coalesce(sum(t.extra), 0), 2), 'margem', round(coalesce(sum(t.recebido) - sum(t.material) - sum(t.comissao) - sum(t.km) - sum(t.extra), 0), 2),
      'minutos', round(avg(t.minutos)), 'com_tempo', count(t.minutos)) from t),
    'grupos', coalesce((select jsonb_object_agg(q.d, q.l) from (select g.d, jsonb_agg(jsonb_build_object('chave', g.k, 'nome', g.nome, 'n', g.n, 'recebido', g.recebido, 'material', g.material, 'comissao', g.comissao, 'km', g.km, 'extra', g.extra, 'margem', g.margem,
        'pct', case when g.recebido > 0 then round(g.margem * 100 / g.recebido, 1) end, 'minutos', g.minutos, 'com_tempo', g.com_tempo) order by g.recebido desc, g.nome) l from g group by g.d) q), '{}')) into r;
  return r;
end $$;
create or replace function public.ans_lucro_pedidos(p_espaco uuid, p_ini date, p_fim date, p_unidade uuid default null, p_so_prejuizo boolean default false, p_pular int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
  cx as (select c.id, c.pedido_id, c.tipo, c.descricao, c.valor, c.criado from public.ans_pedido_custos c where c.espaco = p_espaco and c.pedido_id = any(ids)
    union all -- taxa do cartão calculada; quem já lançou a taxa à mão neste pedido não desconta duas vezes
    select null, t.pid, 'taxa', 'do cartão', ans_privado.g10_taxa_pedido(t.pid), now() from unnest(ids) t(pid) where ans_privado.g10_taxa_pedido(t.pid) > 0 and not exists (select 1 from public.ans_pedido_custos m where m.pedido_id = t.pid and m.tipo = 'taxa')),
  ex as (select c.pedido_id, sum(c.valor) extras, jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'descricao', c.descricao, 'valor', c.valor) order by c.criado) lista from cx c group by 1),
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

do $$ declare f record; begin
  for f in select p.oid::regprocedure s, n.nspname e from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'ans\_g10\_%' or (n.nspname = 'ans_privado' and p.proname like 'g10\_%') or (n.nspname = 'public' and p.proname in ('ans_resultado_geral','ans_lucro_pedidos')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
