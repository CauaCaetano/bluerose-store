-- Anshar · geral, parte 7: histórico de mudança em dinheiro, custo do quilômetro, ocupação da agenda, contrato mês a mês e serviços sem nota.
-- Vale para todos os ramos. Rodar depois do 42. Só create or replace / if not exists: pode rodar de novo.
-- Comissão por serviço e divisão entre técnicos já existem no 10-financeiro.sql (nada muda aqui).

-- ------------------------------------------------------------ 1 · histórico de mudança em dinheiro
create table if not exists public.ans_hist_dinheiro (id bigint generated always as identity primary key, espaco uuid not null, unidade_id uuid, pedido_id uuid, registro uuid,
  alvo text not null check (alvo in ('lancamento','pedido','item_pedido','item')), campo text not null, rotulo text, de text, para text, usuario uuid, criado timestamptz not null default now());
create index if not exists ans_hist_din_e on public.ans_hist_dinheiro (espaco, criado desc);
create index if not exists ans_hist_din_p on public.ans_hist_dinheiro (pedido_id);
alter table public.ans_hist_dinheiro enable row level security; revoke all on public.ans_hist_dinheiro from public, anon, authenticated;
-- preço dos itens antes de o pedido ser regravado (o salvar apaga e insere de novo); só dura a própria gravação
create table if not exists public.ans_hist_rascunho (espaco uuid not null, pedido_id uuid not null, chave text not null, rotulo text, preco numeric(12,2) not null, tx bigint not null default txid_current());
create index if not exists ans_hist_rasc_p on public.ans_hist_rascunho (pedido_id, tx);
alter table public.ans_hist_rascunho enable row level security; revoke all on public.ans_hist_rascunho from public, anon, authenticated;

-- ninguém muda nem apaga o histórico; só a exclusão da empresa inteira (limpar_empresa) leva junto
create or replace function ans_privado.g7_hist_fixo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('ans.limpando', true), '') = '1' and tg_op = 'DELETE' then return old; end if;
  raise exception 'O histórico de dinheiro não pode ser mudado nem apagado.';
end $$;
drop trigger if exists g7_fixo on public.ans_hist_dinheiro; create trigger g7_fixo before update or delete on public.ans_hist_dinheiro for each row execute function ans_privado.g7_hist_fixo();

create or replace function ans_privado.g7_anota(e uuid, u uuid, ped uuid, reg uuid, alvo text, campo text, rotulo text, de text, para text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('ans.limpando', true), '') = '1' then return; end if;
  insert into public.ans_hist_dinheiro (espaco, unidade_id, pedido_id, registro, alvo, campo, rotulo, de, para, usuario) values (e, u, ped, reg, alvo, campo, left(rotulo, 200), de, para, auth.uid());
exception when others then raise warning 'histórico de dinheiro: %', sqlerrm; -- nunca derruba a gravação original
end $$;

create or replace function ans_privado.g7_lanc() returns trigger language plpgsql security definer set search_path = '' as $$
declare o public.ans_lancamentos;
begin
  if tg_op = 'INSERT' then
    if new.estorno_de is not null then
      select * into o from public.ans_lancamentos where id = new.estorno_de;
      perform ans_privado.g7_anota(new.espaco, new.unidade_id, coalesce(new.pedido_id, o.pedido_id), new.estorno_de, 'lancamento', 'estorno', coalesce(o.descricao, new.descricao), o.valor::text, null);
    end if;
  elsif tg_op = 'DELETE' then
    perform ans_privado.g7_anota(old.espaco, old.unidade_id, old.pedido_id, old.id, 'lancamento', 'apagou', old.descricao, old.valor::text, null);
  elsif old.criado is distinct from now() then -- o que a própria criação ajusta não é mudança
    if new.valor is distinct from old.valor then perform ans_privado.g7_anota(new.espaco, new.unidade_id, new.pedido_id, new.id, 'lancamento', 'valor', new.descricao, old.valor::text, new.valor::text); end if;
    if new.vencimento is distinct from old.vencimento then perform ans_privado.g7_anota(new.espaco, new.unidade_id, new.pedido_id, new.id, 'lancamento', 'vencimento', new.descricao, old.vencimento::text, new.vencimento::text); end if;
    if new.forma is distinct from old.forma and old.forma is not null then perform ans_privado.g7_anota(new.espaco, new.unidade_id, new.pedido_id, new.id, 'lancamento', 'forma', new.descricao, old.forma, new.forma); end if;
    if new.pago_em is distinct from old.pago_em and old.pago_em is not null then perform ans_privado.g7_anota(new.espaco, new.unidade_id, new.pedido_id, new.id, 'lancamento', 'pagamento', new.descricao, old.pago_em::text, new.pago_em::text); end if;
  end if;
  return null;
end $$;
drop trigger if exists g7_dinheiro on public.ans_lancamentos; create trigger g7_dinheiro after insert or update or delete on public.ans_lancamentos for each row execute function ans_privado.g7_lanc();

create or replace function ans_privado.g7_pedido() returns trigger language plpgsql security definer set search_path = '' as $$
declare t text := '';
begin
  if tg_op = 'DELETE' then
    if old.total <> 0 then perform ans_privado.g7_anota(old.espaco, old.unidade_id, old.id, old.id, 'pedido', 'apagou', old.numero || ' ' || old.titulo, old.total::text, null); end if;
  elsif old.criado is distinct from now() then
    if new.total is distinct from old.total then perform ans_privado.g7_anota(new.espaco, new.unidade_id, new.id, new.id, 'pedido', 'total', new.numero || ' ' || new.titulo, old.total::text, new.total::text); end if;
    if new.desconto is distinct from old.desconto then perform ans_privado.g7_anota(new.espaco, new.unidade_id, new.id, new.id, 'pedido', 'desconto', new.numero || ' ' || new.titulo, old.desconto::text, new.desconto::text); end if;
  end if;
  return null;
end $$;
drop trigger if exists g7_dinheiro on public.ans_pedidos; create trigger g7_dinheiro after update or delete on public.ans_pedidos for each row execute function ans_privado.g7_pedido();

create or replace function ans_privado.g7_item_pedido() returns trigger language plpgsql security definer set search_path = '' as $$
declare p public.ans_pedidos;
begin
  begin
    select * into p from public.ans_pedidos where id = old.pedido_id;
    if p.id is null or p.criado = now() or coalesce(current_setting('ans.limpando', true), '') = '1' then return null; end if;
    if tg_op = 'UPDATE' then
      if round(new.preco, 2) is distinct from round(old.preco, 2) then perform ans_privado.g7_anota(p.espaco, p.unidade_id, p.id, new.id, 'item_pedido', 'preco', p.numero || ' · ' || new.descricao, round(old.preco, 2)::text, round(new.preco, 2)::text); end if;
    else insert into public.ans_hist_rascunho (espaco, pedido_id, chave, rotulo, preco) values (old.espaco, old.pedido_id, coalesce(old.item_id::text, '') || '|' || old.descricao, old.descricao, old.preco); end if;
  exception when others then raise warning 'histórico de dinheiro: %', sqlerrm; end;
  return null;
end $$;
drop trigger if exists g7_dinheiro on public.ans_pedido_itens; create trigger g7_dinheiro after update or delete on public.ans_pedido_itens for each row execute function ans_privado.g7_item_pedido();
-- no fim da gravação compara o que saiu com o que ficou
create or replace function ans_privado.g7_item_fecha() returns trigger language plpgsql security definer set search_path = '' as $$
declare p public.ans_pedidos; x record; novo numeric; achou boolean;
begin
  begin
    select * into p from public.ans_pedidos where id = old.pedido_id;
    for x in delete from public.ans_hist_rascunho r where r.pedido_id = old.pedido_id and r.tx = txid_current() returning * loop
      if p.id is null then continue; end if;
      select true, round(i.preco, 2) into achou, novo from public.ans_pedido_itens i where i.pedido_id = x.pedido_id and coalesce(i.item_id::text, '') || '|' || i.descricao = x.chave order by (round(i.preco, 2) = x.preco) desc limit 1;
      if not found then perform ans_privado.g7_anota(p.espaco, p.unidade_id, p.id, null, 'item_pedido', 'tirou', p.numero || ' · ' || x.rotulo, x.preco::text, null);
      elsif novo <> x.preco then perform ans_privado.g7_anota(p.espaco, p.unidade_id, p.id, null, 'item_pedido', 'preco', p.numero || ' · ' || x.rotulo, x.preco::text, novo::text); end if;
    end loop;
  exception when others then raise warning 'histórico de dinheiro: %', sqlerrm; end;
  return null;
end $$;
drop trigger if exists g7_fecha on public.ans_pedido_itens; create constraint trigger g7_fecha after delete on public.ans_pedido_itens deferrable initially deferred for each row execute function ans_privado.g7_item_fecha();

create or replace function ans_privado.g7_item() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.preco is distinct from old.preco then perform ans_privado.g7_anota(new.espaco, null, null, new.id, 'item', 'preco', new.nome, old.preco::text, new.preco::text); end if;
  return null;
end $$;
drop trigger if exists g7_dinheiro on public.ans_itens; create trigger g7_dinheiro after update on public.ans_itens for each row execute function ans_privado.g7_item();

-- só a gestão vê; o que é de lançamento, só quem também vê o Financeiro
create or replace function public.ans_hist_dinheiro(p_espaco uuid, p_pedido uuid default null, p_limite int default 200) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare fin boolean; todas boolean; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'gestao'), false) then raise exception 'O histórico de dinheiro é só para a gestão.'; end if;
  if p_pedido is not null and (not ans_privado.vejo_pedido(p_pedido) or not exists (select 1 from public.ans_pedidos where id = p_pedido and espaco = p_espaco)) then raise exception 'Pedido não encontrado.'; end if;
  fin := coalesce(ans_privado.pode(p_espaco, 'financeiro'), false); todas := coalesce(ans_privado.na_unidade(p_espaco, null), false);
  select coalesce(jsonb_agg(z.j order by z.id desc), '[]') into r from (select h.id, jsonb_build_object('em', h.criado, 'quem', case when h.usuario is null then 'Sistema ou cliente pelo link' else coalesce(ans_privado.nome_de(p_espaco, h.usuario), 'Conta removida') end,
      'alvo', h.alvo, 'campo', h.campo, 'rotulo', h.rotulo, 'de', h.de, 'para', h.para, 'pedido_id', h.pedido_id) j from public.ans_hist_dinheiro h
    where h.espaco = p_espaco and (p_pedido is null or h.pedido_id = p_pedido) and (fin or h.alvo <> 'lancamento') and (todas or h.unidade_id is null or h.unidade_id in (select ans_privado.minhas_unidades()))
    order by h.id desc limit least(greatest(coalesce(p_limite, 200), 1), 2000)) z;
  return r;
end $$;

-- ------------------------------------------------------------ 3 · custo do quilômetro
alter table public.ans_config add column if not exists g7_km_valor numeric(8,2) check (g7_km_valor between 0 and 1000);
create table if not exists public.ans_pedido_km (pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade, espaco uuid not null, km numeric(8,1) not null check (km > 0 and km <= 100000),
  valor_km numeric(8,2), por uuid, em timestamptz not null default now());
create index if not exists ans_pedido_km_e on public.ans_pedido_km (espaco);
alter table public.ans_pedido_km enable row level security; revoke all on public.ans_pedido_km from public, anon, authenticated;

create or replace function ans_privado.g7_ve_custo(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((ans_privado.pode(e, 'gestao') or ans_privado.pode(e, 'financeiro')) and ans_privado.acao(e, 'custo'), false) $$;
create or replace function public.ans_km_valor(p_espaco uuid, p_valor numeric) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if not ans_privado.g7_ve_custo(p_espaco) then raise exception 'O seu cargo não permite ver custo e lucro.'; end if;
  if p_valor is not null and p_valor not between 0 and 1000 then raise exception 'Confira o valor do quilômetro.'; end if;
  update public.ans_config set g7_km_valor = round(p_valor, 2) where espaco = p_espaco;
end $$;
create or replace function public.ans_km_pedido(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e uuid; k public.ans_pedido_km; vk numeric; ve boolean;
begin
  select espaco into e from public.ans_pedidos where id = p_pedido;
  if e is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  select * into k from public.ans_pedido_km where pedido_id = p_pedido; select g7_km_valor into vk from public.ans_config where espaco = e;
  ve := ans_privado.g7_ve_custo(e); vk := coalesce(k.valor_km, vk);
  return jsonb_build_object('km', k.km, 've_custo', ve, 'valor_km', case when ve then vk end, 'custo', case when ve then round(k.km * vk, 2) end);
end $$;
-- quem faz o serviço anota; o valor do km fica guardado junto, então mudar o valor depois não mexe no passado
create or replace function public.ans_km_anotar(p_pedido uuid, p_km numeric) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido);
begin
  if not coalesce(ans_privado.pode(v.espaco, 'mover'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Este pedido foi cancelado.'; end if;
  if p_km is null or p_km = 0 then delete from public.ans_pedido_km where pedido_id = v.id;
  else
    if p_km < 0 or p_km > 100000 then raise exception 'Confira os quilômetros.'; end if;
    insert into public.ans_pedido_km (pedido_id, espaco, km, valor_km, por) values (v.id, v.espaco, round(p_km, 1), (select g7_km_valor from public.ans_config where espaco = v.espaco), auth.uid())
      on conflict (pedido_id) do update set km = excluded.km, valor_km = coalesce(public.ans_pedido_km.valor_km, excluded.valor_km), por = excluded.por, em = now();
  end if;
  return public.ans_km_pedido(p_pedido);
end $$;

-- o Resultado dos serviços (35) com o custo do km na margem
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
      coalesce((select round(k.km * coalesce(k.valor_km, cf.g7_km_valor, 0), 2) from public.ans_pedido_km k left join public.ans_config cf on cf.espaco = k.espaco where k.pedido_id = p.id), 0) km,
      case when coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em) >= interval '2 minutes' and coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em) < interval '3 days'
        then extract(epoch from coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em)) / 60 end minutos
    from public.ans_pedidos p left join l on l.pedido_id = p.id left join rc on rc.pedido_id = p.id where p.id = any(ids)),
  mz as (select null::uuid pedido_id, c.cliente_id, c.id contrato_id, null::uuid responsavel, 'Mensalidade de contrato'::text tipo, sum(x.valor) recebido, 0::numeric material, 0::numeric comissao, 0::numeric km, null::numeric minutos
    from public.ans_lancamentos x join public.ans_contratos c on c.fixo_id = x.fixo_id and c.espaco = p_espaco
    where x.espaco = p_espaco and x.tipo = 'entrada' and x.fixo_id is not null and x.pago_em >= i and x.pago_em < f and x.estorno_de is null and c.unidade_id in (select ans_privado.minhas_unidades()) group by c.cliente_id, c.id),
  t as (select * from z union all select * from mz),
  b as (select 'tipo' d, t.tipo k, t.tipo nome, t.* from t
    union all select 'cliente', coalesce(t.cliente_id::text, '-'), coalesce((select c.nome from public.ans_clientes c where c.id = t.cliente_id), 'Sem cliente'), t.* from t
    union all select 'tecnico', coalesce(t.responsavel::text, '-'), case when t.responsavel is null then case when t.pedido_id is null then 'Mensalidades (sem técnico)' else 'Sem responsável' end else ans_privado.nome_de(p_espaco, t.responsavel) end, t.* from t
    union all select 'contrato', t.contrato_id::text, (select 'Contrato ' || c.numero || ': ' || c.titulo from public.ans_contratos c where c.id = t.contrato_id), t.* from t where t.contrato_id is not null),
  g as (select b.d, b.k, max(b.nome) nome, count(b.pedido_id) n, round(sum(b.recebido), 2) recebido, round(sum(b.material), 2) material, round(sum(b.comissao), 2) comissao, round(sum(b.km), 2) km,
      round(sum(b.recebido) - sum(b.material) - sum(b.comissao) - sum(b.km), 2) margem, round(avg(b.minutos)) minutos, count(b.minutos) com_tempo from b group by b.d, b.k)
  select jsonb_build_object('ini', p_ini, 'fim', p_fim,
    'resumo', (select jsonb_build_object('servicos', count(t.pedido_id), 'recebido', round(coalesce(sum(t.recebido), 0), 2), 'mensalidades', round(coalesce(sum(t.recebido) filter (where t.pedido_id is null), 0), 2),
      'material', round(coalesce(sum(t.material), 0), 2), 'comissao', round(coalesce(sum(t.comissao), 0), 2), 'km', round(coalesce(sum(t.km), 0), 2), 'margem', round(coalesce(sum(t.recebido) - sum(t.material) - sum(t.comissao) - sum(t.km), 0), 2),
      'minutos', round(avg(t.minutos)), 'com_tempo', count(t.minutos)) from t),
    'grupos', coalesce((select jsonb_object_agg(q.d, q.l) from (select g.d, jsonb_agg(jsonb_build_object('chave', g.k, 'nome', g.nome, 'n', g.n, 'recebido', g.recebido, 'material', g.material, 'comissao', g.comissao, 'km', g.km, 'margem', g.margem,
        'pct', case when g.recebido > 0 then round(g.margem * 100 / g.recebido, 1) end, 'minutos', g.minutos, 'com_tempo', g.com_tempo) order by g.recebido desc, g.nome) l from g group by g.d) q), '{}')) into r;
  return r;
end $$;

-- ------------------------------------------------------------ 4 · ocupação da agenda (jornada de cada pessoa)
-- usuario nulo = jornada padrão da empresa. dias: 0 domingo a 6 sábado.
create table if not exists public.ans_jornadas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, usuario uuid,
  dias int[] not null check (cardinality(dias) between 1 and 7 and 0 <= all(dias) and 6 >= all(dias)), ini time not null, fim time not null, pausa_ini time, pausa_fim time, check (fim > ini),
  check ((pausa_ini is null and pausa_fim is null) or (pausa_ini is not null and pausa_fim is not null and pausa_ini >= ini and pausa_fim <= fim and pausa_fim > pausa_ini)));
create unique index if not exists ans_jornadas_u on public.ans_jornadas (espaco, coalesce(usuario, '00000000-0000-0000-0000-000000000000'::uuid));
alter table public.ans_jornadas enable row level security; revoke all on public.ans_jornadas from public, anon, authenticated;

-- p vazio (sem dias) apaga: a pessoa volta para a jornada padrão
create or replace function public.ans_jornada_salvar(p_espaco uuid, p_usuario uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare d int[];
begin
  perform ans_privado.exige(p_espaco, 'gestao'); perform ans_privado.exige_plano(p_espaco, 'agenda');
  if p_usuario is not null and not ans_privado.na_equipe(p_espaco, p_usuario) then raise exception 'Essa pessoa não está na equipe.'; end if;
  select coalesce(array_agg(distinct x::int order by x::int), '{}') into d from jsonb_array_elements_text(case when jsonb_typeof(p -> 'dias') = 'array' then p -> 'dias' else '[]' end) x where x ~ '^[0-6]$';
  delete from public.ans_jornadas where espaco = p_espaco and usuario is not distinct from p_usuario;
  if cardinality(d) = 0 then return; end if;
  begin
    insert into public.ans_jornadas (espaco, usuario, dias, ini, fim, pausa_ini, pausa_fim) values (p_espaco, p_usuario, d, (p ->> 'ini')::time, (p ->> 'fim')::time, nullif(p ->> 'pausa_ini', '')::time, nullif(p ->> 'pausa_fim', '')::time);
  exception when others then raise exception 'Confira os horários da jornada.'; end;
end $$;
-- gestão vê a equipe; os outros, só a própria semana. Sai só o horário marcado, sem cliente nem valor.
create or replace function public.ans_ocupacao(p_espaco uuid, p_segunda date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s date := date_trunc('week', coalesce(p_segunda, ans_privado.hoje()))::date; todos boolean; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'agenda');
  todos := coalesce(ans_privado.pode(p_espaco, 'gestao'), false);
  with o as (select p.responsavel u, p.id, p.numero, (p.agendado at time zone 'America/Sao_Paulo') q, p.duracao from public.ans_pedidos p
      where p.espaco = p_espaco and p.responsavel is not null and p.etapa not in ('orcamento','cancelado') and p.agendado >= s::timestamp at time zone 'America/Sao_Paulo' and p.agendado < (s + 7)::timestamp at time zone 'America/Sao_Paulo'
        and p.unidade_id in (select ans_privado.minhas_unidades())),
  g as (select m.usuario u from public.nexo_membros m where m.espaco = p_espaco and (todos or m.usuario = auth.uid())
      and (exists (select 1 from o where o.u = m.usuario) or exists (select 1 from public.ans_jornadas j where j.espaco = p_espaco and j.usuario = m.usuario) or ans_privado.cargo_de(m.papel, m.permissoes, p_espaco) = 'tecnico' or m.usuario = auth.uid()))
  select jsonb_build_object('segunda', s, 'todos', todos,
    'padrao', (select jsonb_build_object('dias', j.dias, 'ini', to_char(j.ini, 'HH24:MI'), 'fim', to_char(j.fim, 'HH24:MI'), 'pausa_ini', to_char(j.pausa_ini, 'HH24:MI'), 'pausa_fim', to_char(j.pausa_fim, 'HH24:MI')) from public.ans_jornadas j where j.espaco = p_espaco and j.usuario is null),
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('usuario', g.u, 'nome', ans_privado.nome_de(p_espaco, g.u),
        'jornada', (select jsonb_build_object('dias', j.dias, 'ini', to_char(j.ini, 'HH24:MI'), 'fim', to_char(j.fim, 'HH24:MI'), 'pausa_ini', to_char(j.pausa_ini, 'HH24:MI'), 'pausa_fim', to_char(j.pausa_fim, 'HH24:MI')) from public.ans_jornadas j where j.espaco = p_espaco and j.usuario = g.u),
        'marcados', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'numero', o.numero, 'dia', o.q::date, 'ini', to_char(o.q, 'HH24:MI'), 'min', o.duracao) order by o.q) from o where o.u = g.u), '[]')) order by ans_privado.nome_de(p_espaco, g.u)) from g), '[]')) into r;
  return r;
end $$;

-- ------------------------------------------------------------ 5 · contrato mensal: previsto contra recebido e visitas fora do contrato
create or replace function public.ans_contratos_meses(p_espaco uuid, p_meses int default 6) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := date_trunc('month', ans_privado.hoje())::date; n int := least(greatest(coalesce(p_meses, 6), 1), 24); r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'financeiro'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'fixos');
  with m as (select (h - make_interval(months => g))::date mes from generate_series(0, n - 1) g),
  c as (select k.id, k.numero, k.titulo, k.cliente_id, k.fixo_id, k.valor, k.situacao, k.inicio, k.fim from public.ans_contratos k where k.espaco = p_espaco and k.valor > 0 and k.unidade_id in (select ans_privado.minhas_unidades())),
  v as (select m.mes, c.id, c.numero, c.titulo, c.cliente_id,
      coalesce(sum(l.valor), case when m.mes = h and c.situacao = 'ativo' and c.inicio < (h + interval '1 month') and (c.fim is null or c.fim >= h) then c.valor end) previsto,
      coalesce(sum(l.valor) filter (where l.pago_em is not null), 0) recebido
    from m cross join c left join public.ans_lancamentos l on l.espaco = p_espaco and l.fixo_id = c.fixo_id and l.tipo = 'entrada' and l.estorno_de is null and date_trunc('month', l.competencia)::date = m.mes
      and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = l.id)
    group by m.mes, c.id, c.numero, c.titulo, c.cliente_id, c.valor, c.situacao, c.inicio, c.fim),
  x as (select date_trunc('month', coalesce(p.agendado, p.concluido_em, p.criado) at time zone 'America/Sao_Paulo')::date mes, p.id, p.numero, p.titulo, p.cliente_id, p.total, p.etapa from public.ans_pedidos p
    where p.espaco = p_espaco and p.contrato_id is null and p.tipo = 'servico' and p.etapa not in ('orcamento','cancelado') and p.cliente_id in (select c.cliente_id from c where c.situacao = 'ativo') and p.unidade_id in (select ans_privado.minhas_unidades()))
  select jsonb_build_object('meses', (select jsonb_agg(jsonb_build_object('mes', m.mes,
      'previsto', coalesce((select sum(v.previsto) from v where v.mes = m.mes), 0), 'recebido', coalesce((select sum(v.recebido) from v where v.mes = m.mes), 0),
      'contratos', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'numero', v.numero, 'titulo', v.titulo, 'cliente', q.nome, 'previsto', v.previsto, 'recebido', v.recebido) order by v.numero) from v left join public.ans_clientes q on q.id = v.cliente_id where v.mes = m.mes and v.previsto is not null), '[]'),
      'extras', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'numero', x.numero, 'titulo', x.titulo, 'cliente', q.nome, 'total', x.total, 'etapa', x.etapa) order by x.numero) from x left join public.ans_clientes q on q.id = x.cliente_id where x.mes = m.mes), '[]')) order by m.mes desc) from m)) into r;
  return r;
end $$;

-- ------------------------------------------------------------ 6 · serviços entregues sem nota (o Anshar só junta os dados; a empresa emite onde já emite)
create or replace function public.ans_sem_nota(p_espaco uuid, p_dias int default 90) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not coalesce(ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'receber') or ans_privado.pode(p_espaco, 'gestao'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  with s as (select p.* from public.ans_pedidos p where p.espaco = p_espaco and p.tipo = 'servico' and p.etapa = 'concluido' and p.total > 0 and p.nota_prefeitura is null and p.concluido_em >= now() - make_interval(days => least(greatest(coalesce(p_dias, 90), 1), 730))
      and p.unidade_id in (select ans_privado.minhas_unidades()) and (ans_privado.pode(p_espaco, 'vertudo') or p.responsavel = auth.uid())
      and not exists (select 1 from public.ans_fiscal_notas f where f.pedido_id = p.id and f.situacao = 'autorizada' and f.ambiente = 'producao')
    order by p.concluido_em desc limit 300)
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'numero', s.numero, 'titulo', s.titulo, 'dia', (s.concluido_em at time zone 'America/Sao_Paulo')::date, 'total', s.total,
      'cliente', c.nome, 'documento', c.documento, 'endereco', coalesce(nullif(c.endereco, ''), s.endereco),
      'descricao', coalesce((select string_agg(case when i.qtd <> 1 then trim_scale(i.qtd)::text || 'x ' else '' end || i.descricao, '; ' order by i.ordem) from public.ans_pedido_itens i where i.pedido_id = s.id), s.titulo)) order by s.concluido_em desc), '[]') into r
  from s left join public.ans_clientes c on c.id = s.cliente_id;
  return r;
end $$;

-- ------------------------------------------------------------ quem pode chamar o quê
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_hist_dinheiro','ans_km_valor','ans_km_pedido','ans_km_anotar','ans_resultado_geral','ans_jornada_salvar','ans_ocupacao','ans_contratos_meses','ans_sem_nota'))
       or (ns.nspname = 'ans_privado' and p.proname in ('g7_hist_fixo','g7_anota','g7_lanc','g7_pedido','g7_item_pedido','g7_item_fecha','g7_item','g7_ve_custo')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
