-- Anshar · refrigeração, parte 9 (22/12/2026). Rodar depois do 49. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- 1) Problema encontrado no aparelho: vira pendência, vira orçamento com um toque e acompanha a situação.
-- 2) Tempo na rua separado: a caminho, espera pelo cliente, espera por material e execução.
-- 3) Cilindro: diferença aceitável definida pela empresa.
-- 4) Onde o aparelho fica (andar e ambiente), para achar sem a etiqueta.

-- ------------------------------------------------------------ 1) pendências dos aparelhos
create table if not exists public.ans_rf_pendencias (
  id uuid primary key default gen_random_uuid(), ref uuid unique, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  cliente_id uuid not null references public.ans_clientes(id) on delete cascade, equipamento_id uuid not null references public.ans_equipamentos(id) on delete cascade,
  pedido_id uuid references public.ans_pedidos(id) on delete set null, orcamento_id uuid references public.ans_pedidos(id) on delete set null,
  descricao text not null check (char_length(descricao) between 3 and 500), gravidade text not null default 'media' check (gravidade in ('baixa','media','alta')),
  foto text, mini text, fechada text check (fechada in ('resolvida','recusada')), fechada_em timestamptz, obs text check (char_length(obs) <= 300),
  por uuid, em timestamptz not null default now());
create index if not exists ans_rf_pendencias_e on public.ans_rf_pendencias (espaco, em);
create index if not exists ans_rf_pendencias_c on public.ans_rf_pendencias (cliente_id);
alter table public.ans_rf_pendencias enable row level security;
revoke all on public.ans_rf_pendencias from public, anon, authenticated;

-- a pendência que a pessoa pode ver: quem vê tudo, da sua unidade; o técnico, a do aparelho que ele está atendendo ou a que ele anotou
create or replace function ans_privado.rf9_pend(p_id uuid) returns public.ans_rf_pendencias language plpgsql stable security definer set search_path = '' as $$
declare x public.ans_rf_pendencias; e public.ans_equipamentos;
begin
  select * into x from public.ans_rf_pendencias where id = p_id;
  select * into e from public.ans_equipamentos where id = x.equipamento_id;
  if x.id is null or not nexo_privado.sou_membro(x.espaco) or not coalesce(ans_privado.rf_vejo_aparelho(e) or x.por = auth.uid(), false)
    or exists (select 1 from public.ans_pedidos p where p.id = x.pedido_id and not coalesce(ans_privado.na_unidade(x.espaco, p.unidade_id), false)) then raise exception 'Pendência não encontrada.'; end if;
  return x;
end $$;
revoke all on function ans_privado.rf9_pend(uuid) from public, anon, authenticated;

-- p: {ref, aparelho, descricao, gravidade, foto, mini, quando}. Anotado na OS da visita (PMOC ou avulsa)
create or replace function public.ans_rf_pend_salvar(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); e public.ans_equipamentos; i uuid; r uuid := nullif(p ->> 'ref', '')::uuid;
  d text := btrim(coalesce(p ->> 'descricao', '')); g text := coalesce(nullif(p ->> 'gravidade', ''), 'media'); q timestamptz := coalesce(nullif(p ->> 'quando', '')::timestamptz, now());
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if r is not null then select x.id into i from public.ans_rf_pendencias x where x.ref = r and x.espaco = v.espaco; if i is not null then return i; end if; end if;
  if v.etapa = 'cancelado' or (v.etapa = 'concluido' and v.concluido_em < now() - interval '7 days') then raise exception 'Pedido %: está encerrado.', v.numero; end if;
  select * into e from public.ans_equipamentos a where a.id = nullif(p ->> 'aparelho', '')::uuid and a.espaco = v.espaco and a.cliente_id = v.cliente_id;
  if e.id is null then raise exception 'Escolha um aparelho deste cliente.'; end if;
  if char_length(d) not between 3 and 500 then raise exception 'Escreva o problema (de 3 a 500 letras).'; end if;
  if g not in ('baixa','media','alta') then raise exception 'Escolha a gravidade.'; end if;
  if nullif(p ->> 'foto', '') is not null and ((p ->> 'foto') !~ '^data:image/(jpeg|png|webp);base64,' or char_length(p ->> 'foto') > 600000
     or coalesce(p ->> 'mini', '') !~ '^data:image/(jpeg|png|webp);base64,' or char_length(p ->> 'mini') > 30000) then raise exception 'A foto não serviu. Tire de novo.'; end if;
  if q > now() + interval '5 minutes' or q < now() - interval '7 days' then q := now(); end if;
  insert into public.ans_rf_pendencias (ref, espaco, cliente_id, equipamento_id, pedido_id, descricao, gravidade, foto, mini, por, em)
    values (r, v.espaco, v.cliente_id, e.id, v.id, d, g, nullif(p ->> 'foto', ''), case when nullif(p ->> 'foto', '') is not null then p ->> 'mini' end, auth.uid(), q) returning id into i;
  return i;
end $$;

-- a lista, com a situação tirada do orçamento ligado. p_cliente e p_contrato filtram (relatório do PMOC)
create or replace function public.ans_rf_pendencias(p_espaco uuid, p_cliente uuid default null, p_contrato uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare tudo boolean; h date := ans_privado.hoje(); k public.ans_contratos;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  tudo := coalesce(ans_privado.pode(p_espaco, 'vertudo'), false);
  if p_contrato is not null then
    select * into k from public.ans_contratos c where c.id = p_contrato and c.espaco = p_espaco;
    if k.id is null or not tudo or not coalesce(ans_privado.na_unidade(p_espaco, k.unidade_id), false) then raise exception 'Contrato não encontrado.'; end if;
  end if;
  return jsonb_build_object(
    'orca', coalesce(ans_privado.grava(p_espaco) and ans_privado.pode(p_espaco, 'vender'), false),
    'resolve', coalesce(ans_privado.grava(p_espaco) and (ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'mover')), false),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'cliente_id', x.cliente_id, 'cliente', c.nome, 'equipamento_id', x.equipamento_id, 'aparelho', e.nome,
        'onde', nullif(concat_ws(', ', e.extra ->> 'andar', e.extra ->> 'local'), ''), 'descricao', x.descricao, 'gravidade', x.gravidade, 'tem_foto', x.foto is not null,
        'em', x.em, 'por', ans_privado.rf_nome(x.espaco, x.por), 'numero', v.numero, 'situacao', s.s, 'orcamento_id', case when tudo then o.id end, 'orcamento_numero', case when tudo then o.numero end,
        'fim', s.f, 'dias', greatest(coalesce((s.f at time zone 'America/Sao_Paulo')::date, h) - (x.em at time zone 'America/Sao_Paulo')::date, 0), 'obs', x.obs)
      order by (s.f is not null), x.em)
      from public.ans_rf_pendencias x
        join public.ans_equipamentos e on e.id = x.equipamento_id join public.ans_clientes c on c.id = x.cliente_id
        left join public.ans_pedidos v on v.id = x.pedido_id left join public.ans_pedidos o on o.id = x.orcamento_id
        cross join lateral (select coalesce(x.fechada, case when o.id is null then 'aberta' when o.etapa = 'orcamento' then 'orcada' when o.etapa = 'cancelado' then 'recusada'
            when o.etapa = 'concluido' then 'resolvida' else 'aprovada' end) s,
          coalesce(x.fechada_em, case when x.fechada is null and o.etapa in ('cancelado','concluido') then coalesce(o.concluido_em, o.etapa_desde) end) f) s
      where x.espaco = p_espaco and (p_cliente is null or x.cliente_id = p_cliente)
        and (tudo or x.por = auth.uid() or ans_privado.rf_vejo_aparelho(e))
        and (v.id is null or coalesce(ans_privado.na_unidade(p_espaco, v.unidade_id), false))
        and (k.id is null or (x.cliente_id = k.cliente_id and (v.contrato_id = k.id or x.equipamento_id in (select a.id from ans_privado.rf_aparelhos(k) a))))), '[]'));
end $$;

create or replace function public.ans_rf_pend_foto(p_id uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare x public.ans_rf_pendencias := ans_privado.rf9_pend(p_id);
begin return x.foto; end $$;

-- um toque: abre o orçamento com o cliente, o aparelho, o problema e a foto. Quem põe o preço é o escritório
create or replace function public.ans_rf_pend_orcar(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare x public.ans_rf_pendencias := ans_privado.rf9_pend(p_id); e public.ans_equipamentos; o uuid; un uuid;
begin
  perform ans_privado.exige(x.espaco, 'vender');
  select * into x from public.ans_rf_pendencias where id = p_id for update;
  if x.fechada is not null then raise exception 'Esta pendência já foi encerrada. Reabra antes de orçar.'; end if;
  if exists (select 1 from public.ans_pedidos p where p.id = x.orcamento_id and p.etapa <> 'cancelado') then
    return (select jsonb_build_object('pedido', p.id, 'numero', p.numero) from public.ans_pedidos p where p.id = x.orcamento_id); end if;
  select * into e from public.ans_equipamentos where id = x.equipamento_id;
  select p.unidade_id into un from public.ans_pedidos p where p.id = x.pedido_id;
  o := public.ans_salvar_pedido(x.espaco, jsonb_build_object('titulo', left('Reparo: ' || e.nome, 120), 'tipo', 'servico', 'etapa', 'orcamento', 'unidade_id', un,
    'cliente_id', x.cliente_id, 'objeto', left(e.nome, 160), 'desconto', 0, 'itens', '[]'::jsonb, 'lista', '[]'::jsonb));
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (x.espaco, o, 'nota', 'Problema encontrado no aparelho: ' || x.descricao);
  if x.foto is not null then perform public.ans_anexar(o, x.foto, x.mini, 'Problema encontrado'); end if;
  update public.ans_rf_pendencias set orcamento_id = o where id = x.id;
  return (select jsonb_build_object('pedido', p.id, 'numero', p.numero) from public.ans_pedidos p where p.id = o);
end $$;

-- p_como: resolvida, recusada (o cliente não quis) ou reaberta
create or replace function public.ans_rf_pend_fechar(p_id uuid, p_como text, p_obs text default null) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_rf_pendencias := ans_privado.rf9_pend(p_id);
begin
  perform ans_privado.exige(x.espaco);
  if coalesce(p_como, '') not in ('resolvida','recusada','reaberta') then raise exception 'Ação inválida.'; end if;
  if not coalesce(ans_privado.pode(x.espaco, 'vender') or (p_como = 'resolvida' and ans_privado.pode(x.espaco, 'mover')), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p_como = 'reaberta' then
    update public.ans_rf_pendencias u set fechada = null, fechada_em = null, obs = null,
      orcamento_id = (select p.id from public.ans_pedidos p where p.id = u.orcamento_id and p.etapa not in ('cancelado','concluido')) where u.id = x.id;
  else
    update public.ans_rf_pendencias set fechada = p_como, fechada_em = now(), obs = nullif(left(btrim(coalesce(p_obs, '')), 300), '') where id = x.id;
  end if;
end $$;

-- ------------------------------------------------------------ 2) tempo na rua: a caminho e esperas (a chegada e a saída continuam na OS)
create table if not exists public.ans_rf_tempos (
  id uuid primary key default gen_random_uuid(), ref uuid unique, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, usuario uuid not null,
  tipo text not null check (tipo in ('caminho','espera_cliente','espera_material')), ini timestamptz not null, fim timestamptz);
create index if not exists ans_rf_tempos_p on public.ans_rf_tempos (pedido_id);
create index if not exists ans_rf_tempos_e on public.ans_rf_tempos (espaco);
alter table public.ans_rf_tempos enable row level security;
revoke all on public.ans_rf_tempos from public, anon, authenticated;

-- um toque. p_tipo: caminho, espera_cliente, espera_material ou volta (voltou a trabalhar). Só o responsável marca; para os outros não faz nada
create or replace function public.ans_rf_tempo_marcar(p_pedido uuid, p_tipo text, p_em timestamptz default null, p_ref uuid default null) returns boolean language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); em timestamptz := coalesce(p_em, now());
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if coalesce(p_tipo, '') not in ('caminho','espera_cliente','espera_material','volta') then raise exception 'Toque inválido.'; end if;
  if v.responsavel is distinct from auth.uid() then return false; end if;
  if v.etapa in ('orcamento','cancelado') then raise exception 'Este pedido não está em andamento.'; end if;
  if em > now() + interval '5 minutes' or em < now() - interval '3 days' then raise exception 'Confira a hora do aparelho.'; end if;
  if p_ref is not null and exists (select 1 from public.ans_rf_tempos t where t.ref = p_ref) then return true; end if;
  if exists (select 1 from public.ans_rf_tempos t where t.pedido_id = v.id and t.fim is null and t.tipo = p_tipo and t.ini > em - interval '6 hours') then return true; end if;
  -- o caminho em aberto acaba na chegada, não no toque seguinte
  update public.ans_rf_tempos set fim = greatest(case when tipo = 'caminho' and v.chegou_em >= ini then least(v.chegou_em, em) else em end, ini) where pedido_id = v.id and fim is null;
  if p_tipo <> 'volta' then insert into public.ans_rf_tempos (ref, espaco, pedido_id, usuario, tipo, ini) values (p_ref, v.espaco, v.id, auth.uid(), p_tipo, em); end if;
  return true;
end $$;

-- os minutos de um atendimento. Sem "voltei", a espera fecha na saída; o caminho fecha na chegada. Menos de 1 minuto ou mais de 12 horas não conta.
-- execução = tempo no local (a mesma conta das horas trabalhadas) menos as esperas dentro dele
create or replace function ans_privado.rf9_tempo(p public.ans_pedidos) returns table (deslocamento int, espera_cliente int, espera_material int, execucao int) language sql stable security definer set search_path = '' as $$
  with j as (select coalesce(p.chegou_em, p.inicio_em) a, coalesce(p.saiu_em, p.fim_em) b),
  t as (select t.tipo, t.ini, coalesce(t.fim, case when t.tipo = 'caminho' then case when p.chegou_em >= t.ini then p.chegou_em end else case when p.saiu_em >= t.ini then p.saiu_em end end) fim
    from public.ans_rf_tempos t where t.pedido_id = p.id),
  d as (select t.tipo, t.ini, t.fim, extract(epoch from t.fim - t.ini) / 60 m from t where t.fim - t.ini between interval '1 minute' and interval '12 hours'),
  n as (select case when j.b - j.a >= interval '2 minutes' and j.b - j.a < interval '3 days' then extract(epoch from j.b - j.a) / 60 end total,
      coalesce((select sum(greatest(extract(epoch from least(d.fim, j.b) - greatest(d.ini, j.a)) / 60, 0)) from d where d.tipo <> 'caminho'), 0) parado from j)
  select round(coalesce((select sum(d.m) from d where d.tipo = 'caminho'), 0))::int, round(coalesce((select sum(d.m) from d where d.tipo = 'espera_cliente'), 0))::int,
    round(coalesce((select sum(d.m) from d where d.tipo = 'espera_material'), 0))::int, round(greatest(n.total - n.parado, 0))::int from n $$;
revoke all on function ans_privado.rf9_tempo(public.ans_pedidos) from public, anon, authenticated;

create or replace function public.ans_rf_tempo_pedido(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(ans_privado.vejo_pedido(p_pedido), false) then raise exception 'Pedido não encontrado.'; end if;
  return (select to_jsonb(x) from ans_privado.rf9_tempo(v) x) || jsonb_build_object(
    'marca', coalesce(ans_privado.grava(v.espaco) and v.responsavel = auth.uid() and v.etapa in ('fila','fazendo','pronto'), false),
    'aberto', (select jsonb_build_object('tipo', t.tipo, 'ini', t.ini) from public.ans_rf_tempos t where t.pedido_id = v.id and t.fim is null and t.ini > now() - interval '12 hours'
      and not (t.tipo = 'caminho' and v.chegou_em is not null and v.chegou_em >= t.ini) and not (v.saiu_em is not null and v.saiu_em >= t.ini) order by t.ini desc limit 1));
end $$;

-- por técnico, nos mesmos pedidos entregues que a tela de produtividade soma
create or replace function public.ans_rf_tempos_resumo(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; todos boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 400 then raise exception 'Escolha um período de até um ano.'; end if;
  todos := coalesce(ans_privado.p8_gestao(p_espaco), false);
  return coalesce((select jsonb_agg(jsonb_build_object('usuario', g.u, 'nome', ans_privado.rf_nome(p_espaco, g.u), 'deslocamento', g.d, 'espera_cliente', g.c, 'espera_material', g.m, 'execucao', g.x) order by ans_privado.rf_nome(p_espaco, g.u))
    from (select p.responsavel u, sum(t.deslocamento) d, sum(t.espera_cliente) c, sum(t.espera_material) m, sum(t.execucao) x
      from public.ans_pedidos p cross join lateral ans_privado.rf9_tempo(p) t
      where p.espaco = p_espaco and p.unidade_id in (select ans_privado.minhas_unidades()) and p.etapa = 'concluido' and p.concluido_em >= i and p.concluido_em < f and p.tipo <> 'balcao'
        and p.responsavel is not null and (todos or p.responsavel = auth.uid())
      group by 1) g where g.d + g.c + g.m > 0), '[]');
end $$;

-- ------------------------------------------------------------ 3) cilindro: diferença aceitável (sem nada definido, vale 50 g)
alter table public.ans_rf_config add column if not exists cil_tol numeric(8,2) check (cil_tol between 0 and 5000);
alter table public.ans_rf_config add column if not exists cil_tol_tipo text not null default 'g' check (cil_tol_tipo in ('g','pct'));
create or replace function public.ans_rf_cil_tol(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_build_object('valor', c.cil_tol, 'tipo', c.cil_tol_tipo) from public.ans_rf_config c where c.espaco = p_espaco and c.cil_tol is not null), '{"valor":50,"tipo":"g"}');
end $$;
create or replace function public.ans_rf_cil_tol_salvar(p_espaco uuid, p_valor numeric, p_tipo text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco);
  if not coalesce(ans_privado.rf_cuida_ferr(p_espaco), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p_tipo is null or p_tipo not in ('g','pct') or p_valor is null or p_valor < 0 or p_valor > (case when p_tipo = 'pct' then 100 else 5000 end) then raise exception 'Confira a diferença aceitável.'; end if;
  insert into public.ans_rf_config (espaco, cil_tol, cil_tol_tipo) values (p_espaco, p_valor, p_tipo)
    on conflict (espaco) do update set cil_tol = excluded.cil_tol, cil_tol_tipo = excluded.cil_tol_tipo;
end $$;

-- ------------------------------------------------------------ 4) onde o aparelho fica
create or replace function public.ans_rf_onde_salvar(p_equipamento uuid, p_andar text, p_ambiente text) returns void language plpgsql security definer set search_path = '' as $$
declare e public.ans_equipamentos; a text := nullif(btrim(coalesce(p_andar, '')), ''); b text := nullif(btrim(coalesce(p_ambiente, '')), '');
begin
  select * into e from public.ans_equipamentos where id = p_equipamento for update;
  if not found or not coalesce(ans_privado.rf_vejo_aparelho(e), false) then raise exception 'Aparelho não encontrado.'; end if;
  perform ans_privado.exige(e.espaco);
  if ans_privado.pode(e.espaco, 'vertudo') and not ans_privado.pode(e.espaco, 'cadastra') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if char_length(a) > 30 or char_length(b) > 60 then raise exception 'Confira o andar e o ambiente: está grande demais.'; end if;
  update public.ans_equipamentos set extra = (coalesce(extra, '{}') - 'andar' - 'local') || jsonb_strip_nulls(jsonb_build_object('andar', a, 'local', b)) where id = e.id;
end $$;

-- ------------------------------------------------------------ permissões
do $$ declare f text; begin
  foreach f in array array['ans_rf_pend_salvar(uuid, jsonb)', 'ans_rf_pendencias(uuid, uuid, uuid)', 'ans_rf_pend_foto(uuid)', 'ans_rf_pend_orcar(uuid)', 'ans_rf_pend_fechar(uuid, text, text)',
    'ans_rf_tempo_marcar(uuid, text, timestamptz, uuid)', 'ans_rf_tempo_pedido(uuid)', 'ans_rf_tempos_resumo(uuid, date, date)', 'ans_rf_cil_tol(uuid)', 'ans_rf_cil_tol_salvar(uuid, numeric, text)', 'ans_rf_onde_salvar(uuid, text, text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
