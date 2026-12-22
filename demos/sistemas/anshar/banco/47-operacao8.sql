-- Anshar · parte 8, operação. Vale para todos os ramos. Rodar depois do 46. Só create or replace / if not exists: pode rodar de novo.
-- 1 pedido de compra do técnico · 2 produtividade · 3 custos da OS · 4 abastecimento · 5 mínimo por local · 6 motivo na contagem
-- 7 equipamentos e EPI · 8 ocorrências · 9 compra recebida em partes · 11 preço por BTU, reserva de material.

-- ============================================================ ajudantes
create or replace function ans_privado.p8_membro(e uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin if e is null or not coalesce(nexo_privado.sou_membro(e), false) then raise exception 'Você não tem acesso a esta empresa.'; end if; end $$;
create or replace function ans_privado.p8_gestao(e uuid) returns boolean language sql stable security definer set search_path = '' as $$ select coalesce(ans_privado.pode(e, 'gestao'), false) $$;
create or replace function ans_privado.p8_foto(f text) returns text language plpgsql immutable set search_path = '' as $$
begin
  if f is null or f = '' then return null; end if;
  if char_length(f) > 400000 or f !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' then raise exception 'A foto não serviu. Tire outra.'; end if;
  return f;
end $$;
create or replace function ans_privado.p8_num(t text, nome text, maximo numeric default 10000000) returns numeric language plpgsql immutable set search_path = '' as $$
declare v numeric;
begin
  begin v := nullif(btrim(coalesce(t, '')), '')::numeric; exception when others then raise exception 'Confira %.', nome; end;
  if v is null or v <= 0 or v > maximo then raise exception 'Confira %.', nome; end if;
  return v;
end $$;

-- ============================================================ 1 · pedido de compra do técnico
create table if not exists public.ans_compras_tec (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id),
  pedido_id uuid references public.ans_pedidos(id) on delete set null, pedido_por uuid not null, descricao text not null check (char_length(descricao) between 2 and 200),
  qtd numeric(12,3) not null check (qtd > 0), valor_est numeric(12,2) not null check (valor_est > 0), motivo text not null check (char_length(motivo) between 3 and 300), foto text,
  situacao text not null default 'pendente' check (situacao in ('pendente','aprovada','recusada','comprada','cancelada')),
  valor_aprovado numeric(12,2), resposta text check (char_length(resposta) <= 300), respondido_por uuid, respondido_em timestamptz,
  pago_valor numeric(12,2), pago_forma text, nota_foto text, comprado_em timestamptz, lancamento_id uuid references public.ans_lancamentos(id) on delete set null, criado timestamptz not null default now());
create index if not exists ans_compras_tec_e on public.ans_compras_tec (espaco, situacao, criado desc);
create index if not exists ans_compras_tec_p on public.ans_compras_tec (pedido_id);
alter table public.ans_compras_tec enable row level security; revoke all on public.ans_compras_tec from public, anon, authenticated;

create or replace function ans_privado.p8_ct(p_id uuid) returns public.ans_compras_tec language plpgsql security definer set search_path = '' as $$
declare c public.ans_compras_tec;
begin
  select * into c from public.ans_compras_tec where id = p_id for update;
  if not found or not coalesce(nexo_privado.sou_membro(c.espaco), false) or not coalesce(c.pedido_por = auth.uid()
      or ((ans_privado.pode(c.espaco, 'gestao') or ans_privado.pode(c.espaco, 'financeiro')) and ans_privado.na_unidade(c.espaco, c.unidade_id)), false) then raise exception 'Pedido de compra não encontrado.'; end if;
  perform ans_privado.exige(c.espaco);
  return c;
end $$;

-- p: {pedido_id?, unidade_id?, descricao, qtd, valor, motivo, foto?}
create or replace function public.ans_p8_compra_pedir(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; u uuid := nullif(p ->> 'unidade_id', '')::uuid; d text := btrim(coalesce(p ->> 'descricao', '')); m text := btrim(coalesce(p ->> 'motivo', '')); r uuid;
begin
  perform ans_privado.p8_membro(p_espaco); perform ans_privado.exige(p_espaco);
  if nullif(p ->> 'pedido_id', '') is not null then
    select * into v from public.ans_pedidos where id = (p ->> 'pedido_id')::uuid and espaco = p_espaco;
    if v.id is null or not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Pedido não encontrado.'; end if;
    u := v.unidade_id;
  end if;
  if u is null then select x.id into u from public.ans_unidades x where x.espaco = p_espaco and x.id in (select ans_privado.minhas_unidades()) order by x.criado limit 1; end if;
  if u is null or not exists (select 1 from public.ans_unidades x where x.id = u and x.espaco = p_espaco) then raise exception 'Escolha a unidade.'; end if;
  perform ans_privado.exige_unidade(p_espaco, u);
  if char_length(d) not between 2 and 200 then raise exception 'Escreva o que precisa comprar.'; end if;
  if char_length(m) not between 3 and 300 then raise exception 'Escreva o motivo.'; end if;
  insert into public.ans_compras_tec (espaco, unidade_id, pedido_id, pedido_por, descricao, qtd, valor_est, motivo, foto)
    values (p_espaco, u, v.id, auth.uid(), d, ans_privado.p8_num(p ->> 'qtd', 'a quantidade', 100000), round(ans_privado.p8_num(p ->> 'valor', 'o valor estimado'), 2), m, ans_privado.p8_foto(p ->> 'foto')) returning id into r;
  return r;
end $$;

-- p: {aprova, valor?, motivo?}. Só a gestão. Pode aprovar um valor menor que o pedido.
create or replace function public.ans_p8_compra_responder(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_compras_tec := ans_privado.p8_ct(p_id); m text := nullif(btrim(coalesce(p ->> 'motivo', '')), ''); v numeric; ok boolean := coalesce((p ->> 'aprova')::boolean, false);
begin
  perform ans_privado.exige(c.espaco, 'gestao');
  if c.situacao <> 'pendente' then raise exception 'Este pedido já foi respondido.'; end if;
  if ok then v := round(ans_privado.p8_num(coalesce(nullif(p ->> 'valor', ''), c.valor_est::text), 'o valor aprovado'), 2);
  elsif char_length(coalesce(m, '')) < 3 then raise exception 'Escreva o motivo da recusa.'; end if;
  update public.ans_compras_tec set situacao = case when ok then 'aprovada' else 'recusada' end, valor_aprovado = v, resposta = left(m, 300), respondido_por = auth.uid(), respondido_em = now() where id = c.id;
end $$;

-- p: {valor, forma, foto, porque?}. forma 'bolso' = a pessoa pagou do próprio dinheiro: vira conta a pagar para ela.
create or replace function public.ans_p8_compra_comprei(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_compras_tec := ans_privado.p8_ct(p_id); v numeric; f text := coalesce(p ->> 'forma', ''); img text := ans_privado.p8_foto(p ->> 'foto'); q text := nullif(btrim(coalesce(p ->> 'porque', '')), ''); l uuid; num int; quem text;
begin
  if c.situacao <> 'aprovada' then raise exception 'Só compra aprovada pode ser marcada como feita.'; end if;
  v := round(ans_privado.p8_num(p ->> 'valor', 'o valor pago'), 2);
  if f not in ('dinheiro','pix','debito','credito','boleto','transferencia','outro','bolso') then raise exception 'Escolha como foi pago.'; end if;
  if img is null then raise exception 'Tire a foto da nota.'; end if;
  if v > c.valor_aprovado and char_length(coalesce(q, '')) < 3 then raise exception 'Passou do valor aprovado. Escreva o porquê.'; end if;
  select numero into num from public.ans_pedidos where id = c.pedido_id; quem := coalesce(ans_privado.nome_de(c.espaco, c.pedido_por), 'Equipe');
  insert into public.ans_lancamentos (espaco, unidade_id, tipo, descricao, categoria, favorecido, valor, vencimento, pago_em, forma, criado_por)
    values (c.espaco, c.unidade_id, 'saida', left('Compra da equipe: ' || c.descricao || coalesce(' (pedido ' || num || ')', ''), 200), 'Compras da equipe', left(case when f = 'bolso' then 'Devolver para ' || quem else quem end, 80), v,
      ans_privado.hoje() + case when f = 'bolso' then 7 else 0 end, case when f = 'bolso' then null else now() end, case when f = 'bolso' then null else f end, auth.uid()) returning id into l;
  update public.ans_compras_tec set situacao = 'comprada', pago_valor = v, pago_forma = f, nota_foto = img, comprado_em = now(), lancamento_id = l,
    resposta = left(concat_ws(' · ', resposta, case when v > c.valor_aprovado then 'Acima do aprovado: ' || q end), 300) where id = c.id;
end $$;

create or replace function public.ans_p8_compra_cancelar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_compras_tec := ans_privado.p8_ct(p_id);
begin
  if c.situacao not in ('pendente','aprovada') then raise exception 'Este pedido já foi encerrado.'; end if;
  update public.ans_compras_tec set situacao = 'cancelada' where id = c.id;
end $$;

create or replace function public.ans_p8_compras(p_espaco uuid, p_pedido uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare g boolean; t boolean;
begin
  perform ans_privado.p8_membro(p_espaco);
  g := ans_privado.p8_gestao(p_espaco); t := g or coalesce(ans_privado.pode(p_espaco, 'financeiro'), false);
  return jsonb_build_object('aprova', g and coalesce(ans_privado.grava(p_espaco), false), 'todos', t,
    'lista', coalesce((select jsonb_agg(z.j order by z.criado desc) from (select c.criado, jsonb_build_object('id', c.id, 'pedido_id', c.pedido_id, 'numero', p.numero, 'quem', ans_privado.nome_de(p_espaco, c.pedido_por), 'meu', c.pedido_por = auth.uid(),
        'descricao', c.descricao, 'qtd', c.qtd, 'valor', c.valor_est, 'motivo', c.motivo, 'tem_foto', c.foto is not null, 'situacao', c.situacao, 'aprovado', c.valor_aprovado, 'resposta', c.resposta,
        'por', case when c.respondido_por is not null then ans_privado.nome_de(p_espaco, c.respondido_por) end, 'respondido_em', c.respondido_em, 'pago', c.pago_valor, 'forma', c.pago_forma, 'tem_nota', c.nota_foto is not null, 'comprado_em', c.comprado_em, 'criado', c.criado) j
      from public.ans_compras_tec c left join public.ans_pedidos p on p.id = c.pedido_id
      where c.espaco = p_espaco and (p_pedido is null or c.pedido_id = p_pedido) and (c.pedido_por = auth.uid() or (t and c.unidade_id in (select ans_privado.minhas_unidades())))
      order by c.criado desc limit 300) z), '[]'));
end $$;

create or replace function public.ans_p8_compra_foto(p_id uuid, p_qual text) returns text language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_compras_tec;
begin
  select * into c from public.ans_compras_tec where id = p_id;
  if not found or not coalesce(nexo_privado.sou_membro(c.espaco), false) or not coalesce(c.pedido_por = auth.uid()
      or ((ans_privado.pode(c.espaco, 'gestao') or ans_privado.pode(c.espaco, 'financeiro')) and ans_privado.na_unidade(c.espaco, c.unidade_id)), false) then raise exception 'Pedido de compra não encontrado.'; end if;
  return case p_qual when 'nota' then c.nota_foto else c.foto end;
end $$;

-- ============================================================ 3 · custos da OS
create table if not exists public.ans_os_custos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  tipo text not null check (tipo in ('pedagio','estacionamento','hora_extra','noturno','combustivel','outro')), valor numeric(12,2) not null check (valor > 0), obs text check (char_length(obs) <= 200),
  por uuid not null, em timestamptz not null default now());
create index if not exists ans_os_custos_p on public.ans_os_custos (pedido_id);
create index if not exists ans_os_custos_e on public.ans_os_custos (espaco);
alter table public.ans_os_custos enable row level security; revoke all on public.ans_os_custos from public, anon, authenticated;

create or replace function public.ans_p8_custos(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; ve boolean;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(ans_privado.vejo_pedido(p_pedido), false) then raise exception 'Pedido não encontrado.'; end if;
  ve := coalesce(ans_privado.g7_ve_custo(v.espaco), false);
  return jsonb_build_object('pode', coalesce(v.etapa <> 'cancelado' and ans_privado.grava(v.espaco) and (ans_privado.pode(v.espaco, 'gestao') or ans_privado.pode(v.espaco, 'vender') or v.responsavel = auth.uid()), false), 've', ve,
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'valor', c.valor, 'obs', c.obs, 'quem', ans_privado.nome_de(v.espaco, c.por), 'meu', c.por = auth.uid(), 'em', c.em) order by c.em)
      from public.ans_os_custos c where c.pedido_id = p_pedido and (ve or c.por = auth.uid())), '[]'));
end $$;
create or replace function public.ans_p8_custo_salvar(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); t text := coalesce(p ->> 'tipo', ''); o text := nullif(btrim(coalesce(p ->> 'obs', '')), '');
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if not coalesce(ans_privado.pode(v.espaco, 'gestao') or ans_privado.pode(v.espaco, 'vender') or v.responsavel = auth.uid(), false) then raise exception 'Só quem faz o serviço, quem vende ou a gestão lança custo.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Este pedido foi cancelado.'; end if;
  if t not in ('pedagio','estacionamento','hora_extra','noturno','combustivel','outro') then raise exception 'Escolha o tipo de custo.'; end if;
  if t = 'outro' and char_length(coalesce(o, '')) < 3 then raise exception 'Escreva o que é este custo.'; end if;
  insert into public.ans_os_custos (espaco, pedido_id, tipo, valor, obs, por) values (v.espaco, v.id, t, round(ans_privado.p8_num(p ->> 'valor', 'o valor'), 2), left(o, 200), auth.uid());
end $$;
create or replace function public.ans_p8_custo_apagar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_os_custos;
begin
  select * into c from public.ans_os_custos where id = p_id;
  if not found or not coalesce(nexo_privado.sou_membro(c.espaco) and ans_privado.vejo_pedido(c.pedido_id) and (c.por = auth.uid() or ans_privado.pode(c.espaco, 'gestao')), false) then raise exception 'Custo não encontrado.'; end if;
  perform ans_privado.exige(c.espaco);
  delete from public.ans_os_custos where id = p_id;
end $$;

-- o Resultado dos serviços do 45 (43 + serviço em terceiro), somando só os custos da OS e as compras da equipe ligadas a ela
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
        + coalesce((select sum(cl2.valor) from public.ans_compras_tec ct join public.ans_lancamentos cl2 on cl2.id = ct.lancamento_id where ct.pedido_id = p.id and ct.situacao = 'comprada' and not exists (select 1 from public.ans_lancamentos es where es.estorno_de = cl2.id)), 0) extra,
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


-- ============================================================ 2 · produtividade por pessoa
-- gestão vê a equipe; os outros, só a própria linha. "recebido" só para quem vê dinheiro.
create or replace function public.ans_p8_produtividade(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; todos boolean; din boolean; r jsonb;
begin
  perform ans_privado.p8_membro(p_espaco);
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 400 then raise exception 'Escolha um período de até um ano.'; end if;
  todos := ans_privado.p8_gestao(p_espaco);
  din := coalesce(ans_privado.pode(p_espaco, 'financeiro') or ans_privado.g7_ve_custo(p_espaco), false);
  with ped as (select p.* from public.ans_pedidos p where p.espaco = p_espaco and p.unidade_id in (select ans_privado.minhas_unidades())),
  feitos as (select p.id, p.responsavel u,
      case when coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em) >= interval '2 minutes' and coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em) < interval '3 days'
        then extract(epoch from coalesce(p.saiu_em, p.fim_em) - coalesce(p.chegou_em, p.inicio_em)) / 60 end minutos,
      (select coalesce(sum(x.valor), 0) from public.ans_lancamentos x where x.pedido_id = p.id and x.tipo = 'entrada' and x.pago_em is not null and x.estorno_de is null and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = x.id)) recebido
    from ped p where p.etapa = 'concluido' and p.concluido_em >= i and p.concluido_em < f and p.tipo <> 'balcao'),
  ret as (select o.responsavel u, count(*) n from ped p join public.ans_pedidos o on o.id = p.garantia_de where p.criado >= i and p.criado < f and p.etapa <> 'cancelado' group by 1),
  par as (select p.responsavel u, count(*) n from ped p where p.etapa in ('fila','fazendo') and p.tipo <> 'balcao' and p.etapa_desde < now() - interval '3 days' and (p.agendado is null or p.agendado < now()) group by 1),
  g as (select m.usuario u from public.nexo_membros m where m.espaco = p_espaco and (todos or m.usuario = auth.uid())
      and (m.usuario = auth.uid() or ans_privado.cargo_de(m.papel, m.permissoes, p_espaco) = 'tecnico' or m.usuario in (select u from feitos union select u from ret union select u from par)))
  select jsonb_build_object('ini', p_ini, 'fim', p_fim, 'todos', todos, 've_dinheiro', din,
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('usuario', g.u, 'nome', ans_privado.nome_de(p_espaco, g.u),
        'concluidos', (select count(*) from feitos x where x.u = g.u), 'com_tempo', (select count(x.minutos) from feitos x where x.u = g.u),
        'minutos', (select round(coalesce(sum(x.minutos), 0)) from feitos x where x.u = g.u), 'media', (select round(avg(x.minutos)) from feitos x where x.u = g.u),
        'retornos', coalesce((select n from ret where ret.u = g.u), 0), 'parados', coalesce((select n from par where par.u = g.u), 0),
        'recebido', case when din then (select coalesce(sum(x.recebido), 0) from feitos x where x.u = g.u) end) order by ans_privado.nome_de(p_espaco, g.u)) from g), '[]')) into r;
  return r;
end $$;

-- ============================================================ 4 · abastecimento por carro
create table if not exists public.ans_veiculos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 60), placa text check (char_length(placa) <= 10), usuario uuid, ativo boolean not null default true, criado timestamptz not null default now());
create index if not exists ans_veiculos_e on public.ans_veiculos (espaco);
create table if not exists public.ans_abastecimentos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, veiculo_id uuid not null references public.ans_veiculos(id) on delete cascade,
  dia date not null, litros numeric(8,2) not null check (litros > 0), valor numeric(10,2) not null check (valor > 0), hodometro int not null check (hodometro > 0), foto text, por uuid not null, criado timestamptz not null default now());
create index if not exists ans_abast_v on public.ans_abastecimentos (veiculo_id, hodometro);
create index if not exists ans_abast_e on public.ans_abastecimentos (espaco);
alter table public.ans_veiculos enable row level security; revoke all on public.ans_veiculos from public, anon, authenticated;
alter table public.ans_abastecimentos enable row level security; revoke all on public.ans_abastecimentos from public, anon, authenticated;

create or replace function ans_privado.p8_cuida(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(ans_privado.pode(e, 'gestao') or ans_privado.pode(e, 'estoque'), false) $$;
create or replace function public.ans_p8_veiculo_salvar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := nullif(p ->> 'id', '')::uuid; n text := btrim(coalesce(p ->> 'nome', '')); u uuid := nullif(p ->> 'usuario', '')::uuid; pl text := nullif(upper(btrim(coalesce(p ->> 'placa', ''))), '');
begin
  perform ans_privado.p8_membro(p_espaco); perform ans_privado.exige(p_espaco);
  if not ans_privado.p8_cuida(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if char_length(n) not between 2 and 60 then raise exception 'Dê um nome ao carro (de 2 a 60 letras).'; end if;
  if char_length(coalesce(pl, '')) > 10 then raise exception 'Confira a placa.'; end if;
  if u is not null and not ans_privado.na_equipe(p_espaco, u) then raise exception 'Essa pessoa não está na equipe.'; end if;
  if i is null then insert into public.ans_veiculos (espaco, nome, placa, usuario) values (p_espaco, n, pl, u) returning id into i;
  else update public.ans_veiculos set nome = n, placa = pl, usuario = u, ativo = coalesce((p ->> 'ativo')::boolean, ativo) where id = i and espaco = p_espaco;
    if not found then raise exception 'Carro não encontrado.'; end if;
  end if;
  return i;
end $$;
create or replace function public.ans_p8_abastecer(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_veiculos; d date; h int; r uuid;
begin
  perform ans_privado.p8_membro(p_espaco); perform ans_privado.exige(p_espaco);
  select * into v from public.ans_veiculos where id = nullif(p ->> 'veiculo_id', '')::uuid and espaco = p_espaco and ativo;
  if v.id is null or not coalesce(ans_privado.p8_cuida(p_espaco) or v.usuario is null or v.usuario = auth.uid(), false) then raise exception 'Carro não encontrado.'; end if;
  d := coalesce(nullif(p ->> 'dia', '')::date, ans_privado.hoje());
  if d > ans_privado.hoje() or d < ans_privado.hoje() - 400 then raise exception 'Confira a data.'; end if;
  h := round(ans_privado.p8_num(p ->> 'hodometro', 'o hodômetro', 5000000))::int;
  insert into public.ans_abastecimentos (espaco, veiculo_id, dia, litros, valor, hodometro, foto, por)
    values (p_espaco, v.id, d, round(ans_privado.p8_num(p ->> 'litros', 'os litros', 1000), 2), round(ans_privado.p8_num(p ->> 'valor', 'o valor', 100000), 2), h, ans_privado.p8_foto(p ->> 'foto'), auth.uid()) returning id into r;
  return r;
end $$;
create or replace function public.ans_p8_abast_apagar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.ans_abastecimentos;
begin
  select * into a from public.ans_abastecimentos where id = p_id;
  if not found or not coalesce(nexo_privado.sou_membro(a.espaco) and (a.por = auth.uid() or ans_privado.p8_cuida(a.espaco)), false) then raise exception 'Abastecimento não encontrado.'; end if;
  perform ans_privado.exige(a.espaco);
  delete from public.ans_abastecimentos where id = p_id;
end $$;
create or replace function public.ans_p8_abast_foto(p_id uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare a public.ans_abastecimentos;
begin
  select * into a from public.ans_abastecimentos where id = p_id;
  if not found or not coalesce(nexo_privado.sou_membro(a.espaco) and (a.por = auth.uid() or ans_privado.p8_cuida(a.espaco)), false) then raise exception 'Abastecimento não encontrado.'; end if;
  return a.foto;
end $$;
create or replace function public.ans_p8_abast(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c boolean; ve boolean;
begin
  perform ans_privado.p8_membro(p_espaco);
  c := ans_privado.p8_cuida(p_espaco); ve := coalesce(ans_privado.g7_ve_custo(p_espaco), false);
  return jsonb_build_object('cuida', coalesce(c and ans_privado.grava(p_espaco), false), 've_custo', ve, 'valor_km', case when ve then (select g7_km_valor from public.ans_config where espaco = p_espaco) end,
    'muda_km', coalesce(ve and ans_privado.pode(p_espaco, 'gestao') and ans_privado.grava(p_espaco), false),
    'carros', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'nome', v.nome, 'placa', v.placa, 'usuario', v.usuario, 'pessoa', case when v.usuario is not null then ans_privado.nome_de(p_espaco, v.usuario) end, 'ativo', v.ativo,
        'registros', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'dia', a.dia, 'litros', a.litros, 'valor', a.valor, 'hodometro', a.hodometro, 'tem_foto', a.foto is not null, 'quem', ans_privado.nome_de(p_espaco, a.por), 'meu', a.por = auth.uid()) order by a.hodometro)
          from (select * from public.ans_abastecimentos x where x.veiculo_id = v.id and (c or v.usuario = auth.uid() or x.por = auth.uid()) order by x.hodometro desc limit 100) a), '[]')) order by v.ativo desc, v.nome)
      from public.ans_veiculos v where v.espaco = p_espaco and (c or v.usuario = auth.uid() or v.usuario is null)), '[]'));
end $$;

-- ============================================================ 5 · mínimo por local (depósito e cada carro)
create table if not exists public.ans_est_minimos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id) on delete cascade,
  local_id uuid references public.ans_est_locais(id) on delete cascade, item_id uuid not null references public.ans_itens(id) on delete cascade, minimo numeric(12,3) not null check (minimo > 0));
create unique index if not exists ans_est_minimos_u on public.ans_est_minimos (unidade_id, coalesce(local_id, '00000000-0000-0000-0000-000000000000'::uuid), item_id);
create index if not exists ans_est_minimos_e on public.ans_est_minimos (espaco);
alter table public.ans_est_minimos enable row level security; revoke all on public.ans_est_minimos from public, anon, authenticated;

create or replace function public.ans_p8_minimos(p_espaco uuid, p_unidade uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := p_unidade;
begin
  perform ans_privado.p8_membro(p_espaco);
  if not coalesce(ans_privado.pode(p_espaco, 'estoque'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'estoque');
  if u is null then select x.id into u from public.ans_unidades x where x.espaco = p_espaco and x.id in (select ans_privado.minhas_unidades()) order by x.criado limit 1; end if;
  if u is null or not exists (select 1 from public.ans_unidades x where x.id = u and x.espaco = p_espaco) then raise exception 'Escolha a unidade.'; end if;
  perform ans_privado.exige_unidade(p_espaco, u);
  return jsonb_build_object('unidade', u,
    'locais', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'nome', l.nome, 'pessoa', case when l.usuario is not null then ans_privado.nome_de(p_espaco, l.usuario) end) order by l.nome) from public.ans_est_locais l where l.espaco = p_espaco and l.unidade_id = u and l.ativo), '[]'),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'nome', i.nome, 'unidade', i.unidade, 'deposito', ans_privado.g6_deposito(i.id, u),
        'locais', coalesce((select jsonb_object_agg(s.local_id, s.qtd) from public.ans_est_local_saldos s join public.ans_est_locais l on l.id = s.local_id where s.item_id = i.id and l.unidade_id = u), '{}'),
        'min_deposito', (select m.minimo from public.ans_est_minimos m where m.unidade_id = u and m.local_id is null and m.item_id = i.id),
        'min', coalesce((select jsonb_object_agg(m.local_id, m.minimo) from public.ans_est_minimos m where m.unidade_id = u and m.local_id is not null and m.item_id = i.id), '{}')) order by i.nome)
      from public.ans_itens i where i.espaco = p_espaco and i.tipo = 'produto' and i.controla and i.ativo), '[]'));
end $$;
-- p: {unidade_id, local_id (vazio = depósito), itens: [{item_id, minimo}]}. Mínimo vazio ou zero tira.
create or replace function public.ans_p8_minimos_salvar(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := nullif(p ->> 'unidade_id', '')::uuid; l uuid := nullif(p ->> 'local_id', '')::uuid; x jsonb; it uuid; m numeric;
begin
  perform ans_privado.p8_membro(p_espaco); perform ans_privado.exige(p_espaco, 'estoque'); perform ans_privado.exige_plano(p_espaco, 'estoque');
  if u is null or not exists (select 1 from public.ans_unidades z where z.id = u and z.espaco = p_espaco) then raise exception 'Escolha a unidade.'; end if;
  perform ans_privado.exige_unidade(p_espaco, u);
  if l is not null and not exists (select 1 from public.ans_est_locais z where z.id = l and z.espaco = p_espaco and z.unidade_id = u) then raise exception 'Local não encontrado.'; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') > 500 then raise exception 'Confira os produtos.'; end if;
  for x in select * from jsonb_array_elements(p -> 'itens') loop
    select id into it from public.ans_itens where id = nullif(x ->> 'item_id', '')::uuid and espaco = p_espaco and tipo = 'produto';
    if not found then raise exception 'Produto não encontrado.'; end if;
    begin m := coalesce(nullif(x ->> 'minimo', '')::numeric, 0); exception when others then raise exception 'Confira o mínimo.'; end;
    if m < 0 or m > 10000000 then raise exception 'Confira o mínimo.'; end if;
    delete from public.ans_est_minimos where unidade_id = u and item_id = it and local_id is not distinct from l;
    if m > 0 then insert into public.ans_est_minimos (espaco, unidade_id, local_id, item_id, minimo) values (p_espaco, u, l, it, round(m, 3)); end if;
  end loop;
end $$;

-- ============================================================ 6 · motivo na contagem (quem fez já era guardado). Troca a do 35: só acrescenta o motivo.
create or replace function public.ans_est_contar_local(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := nullif(p ->> 'unidade_id', '')::uuid; lc public.ans_est_locais; x jsonb; it public.ans_itens; q numeric; atual numeric; d numeric; n int := 0; dif int := 0; nome text; mot text := nullif(left(btrim(coalesce(p ->> 'motivo', '')), 100), '');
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
        insert into public.ans_est_local_movs (espaco, local_id, item_id, tipo, qtd, obs) values (p_espaco, lc.id, it.id, 'contagem', d, 'Contagem: tinha ' || replace(trim_scale(atual)::text, '.', ',') || ', contou ' || replace(trim_scale(q)::text, '.', ',') || coalesce('. Motivo: ' || mot, ''));
      end if;
    else
      atual := ans_privado.g6_deposito(it.id, u); d := q - atual;
    end if;
    if d <> 0 then perform ans_privado.mexe_estoque(p_espaco, it.id, u, d, 'ajuste', left('Contagem do ' || nome || coalesce('. Motivo: ' || mot, ''), 200), null); dif := dif + 1; end if;
    if d = 0 then insert into public.ans_contado (item_id, unidade_id, espaco, em, por) values (it.id, u, p_espaco, now(), auth.uid()) on conflict (item_id, unidade_id) do update set em = excluded.em, por = excluded.por; end if;
    n := n + 1;
  end loop;
  perform set_config('ans.razao', '', true);
  return jsonb_build_object('contados', n, 'diferencas', dif);
end $$;


-- ============================================================ 7 · equipamentos e EPI com vencimento
create table if not exists public.ans_equip_venc (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  tipo text not null check (tipo in ('equipamento','epi')), nome text not null check (char_length(nome) between 2 and 80), codigo text check (char_length(codigo) <= 40),
  servico text not null check (servico in ('manutencao','calibracao','validade')), usuario uuid, ferramenta_id uuid references public.ans_rf_ferramentas(id) on delete set null,
  cada_meses int check (cada_meses between 1 and 120), proxima date, obs text check (char_length(obs) <= 300), ativo boolean not null default true, criado timestamptz not null default now());
create index if not exists ans_equip_venc_e on public.ans_equip_venc (espaco, proxima);
create table if not exists public.ans_equip_venc_hist (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, equip_id uuid not null references public.ans_equip_venc(id) on delete cascade,
  feito_em date not null, obs text check (char_length(obs) <= 300), proxima date, por uuid not null, criado timestamptz not null default now());
create index if not exists ans_equip_venc_hist_q on public.ans_equip_venc_hist (equip_id, feito_em desc);
alter table public.ans_equip_venc enable row level security; revoke all on public.ans_equip_venc from public, anon, authenticated;
alter table public.ans_equip_venc_hist enable row level security; revoke all on public.ans_equip_venc_hist from public, anon, authenticated;

-- gestão e estoque veem tudo; os outros, o que está no nome deles (ou a ferramenta que está com eles)
create or replace function public.ans_p8_equip(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c boolean;
begin
  perform ans_privado.p8_membro(p_espaco); c := ans_privado.p8_cuida(p_espaco);
  return jsonb_build_object('cuida', coalesce(c and ans_privado.grava(p_espaco), false), 'hoje', ans_privado.hoje(),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'tipo', q.tipo, 'nome', q.nome, 'codigo', q.codigo, 'servico', q.servico, 'usuario', q.usuario, 'ferramenta_id', q.ferramenta_id,
        'pessoa', case when coalesce(q.usuario, f.com) is not null then ans_privado.nome_de(p_espaco, coalesce(q.usuario, f.com)) end, 'cada_meses', q.cada_meses, 'proxima', q.proxima, 'obs', q.obs, 'ativo', q.ativo,
        'hist', coalesce((select jsonb_agg(jsonb_build_object('em', h.feito_em, 'obs', h.obs, 'proxima', h.proxima, 'por', ans_privado.nome_de(p_espaco, h.por)) order by h.feito_em desc, h.criado desc)
          from (select * from public.ans_equip_venc_hist h0 where h0.equip_id = q.id order by h0.feito_em desc limit 12) h), '[]')) order by q.ativo desc, q.proxima nulls last, q.nome)
      from public.ans_equip_venc q left join public.ans_rf_ferramentas f on f.id = q.ferramenta_id where q.espaco = p_espaco and (c or q.usuario = auth.uid() or f.com = auth.uid())), '[]'));
end $$;
-- p: {id?, tipo, nome, codigo, servico, usuario?, ferramenta_id?, cada_meses?, proxima?, obs, ativo?}
create or replace function public.ans_p8_equip_salvar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := nullif(p ->> 'id', '')::uuid; t text := coalesce(p ->> 'tipo', ''); s text := coalesce(p ->> 'servico', ''); n text := btrim(coalesce(p ->> 'nome', '')); u uuid := nullif(p ->> 'usuario', '')::uuid;
  fe uuid := nullif(p ->> 'ferramenta_id', '')::uuid; m int := nullif(p ->> 'cada_meses', '')::int; px date := nullif(p ->> 'proxima', '')::date; co text := nullif(btrim(coalesce(p ->> 'codigo', '')), ''); ob text := nullif(btrim(coalesce(p ->> 'obs', '')), '');
begin
  perform ans_privado.p8_membro(p_espaco); perform ans_privado.exige(p_espaco);
  if not ans_privado.p8_cuida(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if t not in ('equipamento','epi') or s not in ('manutencao','calibracao','validade') then raise exception 'Escolha o tipo.'; end if;
  if fe is not null then
    select f.nome into n from public.ans_rf_ferramentas f where f.id = fe and f.espaco = p_espaco; if not found then raise exception 'Ferramenta não encontrada.'; end if;
  end if;
  if char_length(n) not between 2 and 80 then raise exception 'Escreva o nome (de 2 a 80 letras).'; end if;
  if char_length(coalesce(co, '')) > 40 or char_length(coalesce(ob, '')) > 300 then raise exception 'Confira os campos: algum está grande demais.'; end if;
  if m is not null and m not between 1 and 120 then raise exception 'Repetir de 1 a 120 meses.'; end if;
  if u is not null and not ans_privado.na_equipe(p_espaco, u) then raise exception 'Essa pessoa não está na equipe.'; end if;
  if t = 'epi' and u is null then raise exception 'Escolha de quem é o EPI.'; end if;
  if px is null then raise exception 'Escreva a próxima data.'; end if;
  if i is null then insert into public.ans_equip_venc (espaco, tipo, nome, codigo, servico, usuario, ferramenta_id, cada_meses, proxima, obs) values (p_espaco, t, n, co, s, u, fe, m, px, ob) returning id into i;
  else update public.ans_equip_venc set tipo = t, nome = n, codigo = co, servico = s, usuario = u, ferramenta_id = fe, cada_meses = m, proxima = px, obs = ob, ativo = coalesce((p ->> 'ativo')::boolean, ativo) where id = i and espaco = p_espaco;
    if not found then raise exception 'Equipamento não encontrado.'; end if;
  end if;
  return i;
end $$;
-- fez a manutenção, calibrou ou trocou o EPI. Sem próxima data, soma o intervalo.
create or replace function public.ans_p8_equip_feito(p_id uuid, p jsonb) returns date language plpgsql security definer set search_path = '' as $$
declare q public.ans_equip_venc; d date; px date; ob text := nullif(btrim(coalesce(p ->> 'obs', '')), '');
begin
  select * into q from public.ans_equip_venc where id = p_id for update;
  if not found or not coalesce(nexo_privado.sou_membro(q.espaco), false) then raise exception 'Equipamento não encontrado.'; end if;
  perform ans_privado.exige(q.espaco);
  if not ans_privado.p8_cuida(q.espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  d := coalesce(nullif(p ->> 'feito_em', '')::date, ans_privado.hoje());
  if d > ans_privado.hoje() or d < ans_privado.hoje() - 3650 then raise exception 'Confira a data.'; end if;
  px := coalesce(nullif(p ->> 'proxima', '')::date, case when q.cada_meses is not null then (d + make_interval(months => q.cada_meses))::date end);
  if px is null or px <= d then raise exception 'Escreva a próxima data, depois do dia em que foi feito.'; end if;
  insert into public.ans_equip_venc_hist (espaco, equip_id, feito_em, obs, proxima, por) values (q.espaco, q.id, d, left(ob, 300), px, auth.uid());
  update public.ans_equip_venc set proxima = px where id = q.id;
  return px;
end $$;

-- ============================================================ 8 · ocorrências (reclamação do cliente)
create table if not exists public.ans_ocorrencias (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, cliente_id uuid references public.ans_clientes(id) on delete set null,
  pedido_id uuid references public.ans_pedidos(id) on delete set null, descricao text not null check (char_length(descricao) between 3 and 1000), responsavel uuid, prazo date,
  situacao text not null default 'aberta' check (situacao in ('aberta','andamento','resolvida')), solucao text check (char_length(solucao) <= 1000),
  por uuid not null, criado timestamptz not null default now(), resolvido_em timestamptz, resolvido_por uuid);
create index if not exists ans_ocorrencias_e on public.ans_ocorrencias (espaco, situacao, prazo);
create index if not exists ans_ocorrencias_c on public.ans_ocorrencias (cliente_id);
alter table public.ans_ocorrencias enable row level security; revoke all on public.ans_ocorrencias from public, anon, authenticated;

create or replace function ans_privado.p8_oc_todas(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(ans_privado.pode(e, 'gestao') or ans_privado.pode(e, 'vender'), false) $$;
create or replace function public.ans_p8_ocorrencias(p_espaco uuid, p_cliente uuid default null, p_pedido uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t boolean;
begin
  perform ans_privado.p8_membro(p_espaco); t := ans_privado.p8_oc_todas(p_espaco);
  return jsonb_build_object('todas', t, 'pode', coalesce(ans_privado.grava(p_espaco), false), 'hoje', ans_privado.hoje(),
    'lista', coalesce((select jsonb_agg(z.j order by z.ordem, z.prazo nulls last, z.criado desc) from (select case when o.situacao = 'resolvida' then 1 else 0 end ordem, o.prazo, o.criado, jsonb_build_object('id', o.id,
        'cliente_id', coalesce(p.cliente_id, o.cliente_id), 'cliente', c.nome, 'pedido_id', o.pedido_id, 'numero', p.numero, 'descricao', o.descricao, 'responsavel', o.responsavel,
        'responsavel_nome', case when o.responsavel is not null then ans_privado.nome_de(p_espaco, o.responsavel) end, 'minha', o.responsavel = auth.uid(), 'prazo', o.prazo, 'situacao', o.situacao, 'solucao', o.solucao,
        'por', ans_privado.nome_de(p_espaco, o.por), 'criado', o.criado, 'resolvido_em', o.resolvido_em) j
      from public.ans_ocorrencias o left join public.ans_pedidos p on p.id = o.pedido_id left join public.ans_clientes c on c.id = coalesce(p.cliente_id, o.cliente_id)
      where o.espaco = p_espaco and (p_cliente is null or coalesce(p.cliente_id, o.cliente_id) = p_cliente) and (p_pedido is null or o.pedido_id = p_pedido)
        and (t or o.responsavel = auth.uid() or o.por = auth.uid() or p.responsavel = auth.uid()) and (p.id is null or p.unidade_id in (select ans_privado.minhas_unidades()))
      order by case when o.situacao = 'resolvida' then 1 else 0 end, o.prazo nulls last, o.criado desc limit 300) z), '[]'));
end $$;
-- p: {id?, cliente_id, pedido_id, descricao, responsavel, prazo, situacao, solucao}. Quem só é responsável muda situação e solução.
create or replace function public.ans_p8_ocorrencia_salvar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := nullif(p ->> 'id', '')::uuid; o public.ans_ocorrencias; v public.ans_pedidos; t boolean; d text := btrim(coalesce(p ->> 'descricao', '')); cli uuid := nullif(p ->> 'cliente_id', '')::uuid;
  r uuid := nullif(p ->> 'responsavel', '')::uuid; pr date := nullif(p ->> 'prazo', '')::date; s text := coalesce(nullif(p ->> 'situacao', ''), 'aberta'); sol text := nullif(btrim(coalesce(p ->> 'solucao', '')), ''); edita boolean;
begin
  perform ans_privado.p8_membro(p_espaco); perform ans_privado.exige(p_espaco); t := ans_privado.p8_oc_todas(p_espaco);
  if s not in ('aberta','andamento','resolvida') then raise exception 'Escolha a situação.'; end if;
  if s = 'resolvida' and char_length(coalesce(sol, '')) < 3 then raise exception 'Para resolver, escreva o que foi feito.'; end if;
  if char_length(coalesce(sol, '')) > 1000 then raise exception 'A solução ficou grande demais.'; end if;
  if i is not null then
    select * into o from public.ans_ocorrencias where id = i and espaco = p_espaco for update;
    if not found or not coalesce(t or o.responsavel = auth.uid(), false) then raise exception 'Ocorrência não encontrada.'; end if;
  end if;
  edita := i is null or t;
  if edita then
    if nullif(p ->> 'pedido_id', '') is not null then
      select * into v from public.ans_pedidos where id = (p ->> 'pedido_id')::uuid and espaco = p_espaco;
      if v.id is null or not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Pedido não encontrado.'; end if;
      cli := coalesce(v.cliente_id, cli);
    end if;
    if i is null and not t and not coalesce(v.responsavel = auth.uid(), false) then raise exception 'O seu cargo não permite registrar ocorrência fora dos seus serviços.'; end if;
    if char_length(d) not between 3 and 1000 then raise exception 'Escreva o que houve.'; end if;
    if cli is not null and not exists (select 1 from public.ans_clientes c where c.id = cli and c.espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
    if cli is null then raise exception 'Escolha o cliente.'; end if;
    if r is not null and not ans_privado.na_equipe(p_espaco, r) then raise exception 'Essa pessoa não está na equipe.'; end if;
  end if;
  if i is null then
    insert into public.ans_ocorrencias (espaco, cliente_id, pedido_id, descricao, responsavel, prazo, situacao, solucao, por, resolvido_em, resolvido_por)
      values (p_espaco, cli, v.id, d, r, pr, s, sol, auth.uid(), case when s = 'resolvida' then now() end, case when s = 'resolvida' then auth.uid() end) returning id into i;
  else
    update public.ans_ocorrencias set cliente_id = case when edita then cli else cliente_id end, pedido_id = case when edita then v.id else pedido_id end, descricao = case when edita then d else descricao end,
      responsavel = case when edita then r else responsavel end, prazo = case when edita then pr else prazo end, situacao = s, solucao = sol,
      resolvido_em = case when s = 'resolvida' then coalesce(o.resolvido_em, now()) end, resolvido_por = case when s = 'resolvida' then coalesce(o.resolvido_por, auth.uid()) end where id = i;
  end if;
  return i;
end $$;

-- ============================================================ 9 · compra recebida em partes, com divergência
alter table public.ans_compras add column if not exists p8_recebido jsonb not null default '{}';
create table if not exists public.ans_compra_diverg (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, compra_id uuid not null references public.ans_compras(id) on delete cascade,
  item_id uuid not null references public.ans_itens(id) on delete cascade, tipo text not null check (tipo in ('menos','errado','quebrado')), qtd numeric(12,3) not null check (qtd > 0), obs text check (char_length(obs) <= 200),
  por uuid not null, em timestamptz not null default now());
create index if not exists ans_compra_diverg_c on public.ans_compra_diverg (compra_id);
create index if not exists ans_compra_diverg_e on public.ans_compra_diverg (espaco);
alter table public.ans_compra_diverg enable row level security; revoke all on public.ans_compra_diverg from public, anon, authenticated;

-- troca a do 04. Sem "parcial" é o de sempre (entra o que veio e a compra fecha). Com "parcial": true a compra fica aberta enquanto faltar,
-- "encerrar": true fecha mesmo faltando, e "divergencias": [{item_id, tipo, qtd, obs}] fica anotado.
create or replace function public.ans_receber_compra(p_compra uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare c public.ans_compras := ans_privado.trava_compra(p_compra); n int := 0; x jsonb; rec jsonb; parcial boolean := coalesce((p ->> 'parcial')::boolean, false); falta boolean; q numeric; it uuid;
begin
  if not parcial or (jsonb_typeof(p -> 'itens') = 'array' and jsonb_array_length(p -> 'itens') > 0) then
    n := public.ans_entrada(c.espaco, p || jsonb_build_object('tipo', 'compra', 'unidade_id', c.unidade_id, 'fornecedor', coalesce(nullif(btrim(p ->> 'fornecedor'), ''), c.fornecedor)));
  else
    perform ans_privado.exige(c.espaco, 'estoque');
  end if;
  rec := c.p8_recebido;
  for x in select * from jsonb_array_elements(case when jsonb_typeof(p -> 'itens') = 'array' then p -> 'itens' else '[]' end) loop
    rec := jsonb_set(rec, array[x ->> 'item_id'], to_jsonb(coalesce((rec ->> (x ->> 'item_id'))::numeric, 0) + coalesce((x ->> 'qtd')::numeric, 0)));
  end loop;
  if jsonb_typeof(p -> 'divergencias') = 'array' then
    if jsonb_array_length(p -> 'divergencias') > 200 then raise exception 'Confira as divergências.'; end if;
    for x in select * from jsonb_array_elements(p -> 'divergencias') loop
      it := nullif(x ->> 'item_id', '')::uuid;
      if not exists (select 1 from jsonb_array_elements(c.itens) z where (z ->> 'item_id')::uuid = it) then raise exception 'Este produto não está no pedido de compra.'; end if;
      if coalesce(x ->> 'tipo', '') not in ('menos','errado','quebrado') then raise exception 'Escolha o problema.'; end if;
      q := ans_privado.p8_num(x ->> 'qtd', 'a quantidade com problema');
      insert into public.ans_compra_diverg (espaco, compra_id, item_id, tipo, qtd, obs, por) values (c.espaco, c.id, it, x ->> 'tipo', q, nullif(left(btrim(coalesce(x ->> 'obs', '')), 200), ''), auth.uid());
    end loop;
  elsif parcial and n = 0 then raise exception 'Informe o que chegou ou o problema.'; end if;
  select exists (select 1 from (select z ->> 'item_id' i, sum((z ->> 'qtd')::numeric) q from jsonb_array_elements(c.itens) z group by 1) y where coalesce((rec ->> y.i)::numeric, 0) < y.q) into falta;
  if not parcial or coalesce((p ->> 'encerrar')::boolean, false) or not falta then update public.ans_compras set etapa = 'chegou', recebido_em = now(), p8_recebido = rec where id = c.id;
  else update public.ans_compras set etapa = 'enviada', p8_recebido = rec where id = c.id; end if;
  return n;
end $$;
create or replace function public.ans_p8_diverg(p_compra uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_compras;
begin
  select * into c from public.ans_compras where id = p_compra;
  if not found or not coalesce(nexo_privado.sou_membro(c.espaco) and ans_privado.pode(c.espaco, 'estoque') and ans_privado.na_unidade(c.espaco, c.unidade_id), false) then raise exception 'Pedido de compra não encontrado.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('item_id', d.item_id, 'nome', i.nome, 'tipo', d.tipo, 'qtd', d.qtd, 'obs', d.obs, 'quem', ans_privado.nome_de(c.espaco, d.por), 'em', d.em) order by d.em)
    from public.ans_compra_diverg d join public.ans_itens i on i.id = d.item_id where d.compra_id = c.id), '[]');
end $$;

-- ============================================================ 11 · preço do serviço por faixa de BTU
create table if not exists public.ans_rf_precos (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, item_id uuid not null references public.ans_itens(id) on delete cascade,
  ate_btu int not null check (ate_btu between 1000 and 1000000), preco numeric(12,2) not null check (preco > 0), unique (item_id, ate_btu));
create index if not exists ans_rf_precos_e on public.ans_rf_precos (espaco);
alter table public.ans_rf_precos enable row level security; revoke all on public.ans_rf_precos from public, anon, authenticated;

create or replace function public.ans_p8_btu(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ans_privado.p8_membro(p_espaco);
  if not coalesce(ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'gestao'), false) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('item_id', x.item_id, 'ate_btu', x.ate_btu, 'preco', x.preco) order by x.item_id, x.ate_btu) from public.ans_rf_precos x where x.espaco = p_espaco), '[]');
end $$;
create or replace function public.ans_p8_btu_salvar(p_espaco uuid, p_item uuid, p_faixas jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x jsonb; a int;
begin
  perform ans_privado.p8_membro(p_espaco); perform ans_privado.exige(p_espaco, 'gestao');
  if not exists (select 1 from public.ans_itens i where i.id = p_item and i.espaco = p_espaco and i.tipo = 'servico') then raise exception 'Escolha um serviço.'; end if;
  if jsonb_typeof(p_faixas) is distinct from 'array' or jsonb_array_length(p_faixas) > 20 then raise exception 'Confira as faixas.'; end if;
  delete from public.ans_rf_precos where espaco = p_espaco and item_id = p_item;
  for x in select * from jsonb_array_elements(p_faixas) loop
    a := round(ans_privado.p8_num(x ->> 'ate_btu', 'o BTU da faixa', 1000000))::int;
    if a < 1000 then raise exception 'Confira o BTU da faixa.'; end if;
    insert into public.ans_rf_precos (espaco, item_id, ate_btu, preco) values (p_espaco, p_item, a, round(ans_privado.p8_num(x ->> 'preco', 'o preço'), 2))
      on conflict (item_id, ate_btu) do update set preco = excluded.preco;
  end loop;
end $$;

-- ============================================================ 11 · reserva de material: sai junto com o item que saiu do serviço
-- (cliente aprovou só uma parte, ou o item foi tirado do orçamento). Material reservado que nunca foi item do pedido continua reservado.
create or replace function ans_privado.p8_reserva_sai() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.item_id is null or coalesce(current_setting('ans.limpando', true), '') = '1' then return null; end if;
  delete from public.ans_rf_reservas r using public.ans_pedidos p where r.pedido_id = old.pedido_id and r.item_id = old.item_id and p.id = r.pedido_id and p.etapa <> 'concluido'
    and not exists (select 1 from public.ans_pedido_itens i where i.pedido_id = old.pedido_id and i.item_id = old.item_id);
  return null;
end $$;
drop trigger if exists p8_reserva on public.ans_pedido_itens;
create constraint trigger p8_reserva after delete on public.ans_pedido_itens deferrable initially deferred for each row execute function ans_privado.p8_reserva_sai();

-- quem já reservou o quê (para avisar quando outro serviço usa o mesmo material)
create or replace function public.ans_p8_reservado(p_espaco uuid, p_unidade uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ans_privado.p8_membro(p_espaco);
  if not coalesce(ans_privado.pode(p_espaco, 'mover') or ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'estoque'), false) then return '[]'::jsonb; end if;
  perform ans_privado.exige_unidade(p_espaco, p_unidade);
  return coalesce((select jsonb_agg(jsonb_build_object('item_id', r.item_id, 'pedido_id', p.id, 'numero', p.numero, 'qtd', r.qtd, 'fisico', coalesce((select s.qtd from public.ans_saldos s where s.item_id = r.item_id and s.unidade_id = p_unidade), 0)) order by p.numero)
    from public.ans_rf_reservas r join public.ans_pedidos p on p.id = r.pedido_id where p.espaco = p_espaco and p.unidade_id = p_unidade and p.etapa in ('orcamento','fila','fazendo','pronto') and p.agendado is not null), '[]');
end $$;

-- ============================================================ sino: o que pede atenção desta parte
create or replace function public.ans_p8_avisos(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare g boolean; c boolean; h date := ans_privado.hoje();
begin
  perform ans_privado.p8_membro(p_espaco); g := ans_privado.p8_gestao(p_espaco); c := ans_privado.p8_cuida(p_espaco);
  return jsonb_build_object(
    'pendentes', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'quem', ans_privado.nome_de(p_espaco, x.pedido_por), 'descricao', x.descricao, 'valor', x.valor_est) order by x.criado)
      from public.ans_compras_tec x where g and x.espaco = p_espaco and x.situacao = 'pendente' and x.unidade_id in (select ans_privado.minhas_unidades())), '[]'),
    'respostas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'situacao', x.situacao, 'descricao', x.descricao, 'valor', x.valor_aprovado, 'motivo', x.resposta) order by x.respondido_em desc)
      from public.ans_compras_tec x where x.espaco = p_espaco and x.pedido_por = auth.uid() and x.situacao in ('aprovada','recusada') and x.respondido_por <> auth.uid() and (x.situacao = 'aprovada' or x.respondido_em > now() - interval '7 days')), '[]'),
    'vencendo', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'nome', q.nome, 'proxima', q.proxima, 'pessoa', case when q.usuario is not null then ans_privado.nome_de(p_espaco, q.usuario) end) order by q.proxima)
      from public.ans_equip_venc q where q.espaco = p_espaco and q.ativo and q.proxima <= h + 30 and (c or q.usuario = auth.uid())), '[]'),
    'ocorrencias', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'cliente', k.nome, 'prazo', o.prazo, 'minha', o.responsavel = auth.uid()) order by o.prazo nulls last)
      from public.ans_ocorrencias o left join public.ans_clientes k on k.id = o.cliente_id where o.espaco = p_espaco and o.situacao <> 'resolvida' and (o.responsavel = auth.uid() or (g and o.prazo < h))), '[]'));
end $$;

-- ============================================================ quem pode chamar o quê
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and (p.proname like 'ans\_p8\_%' or p.proname in ('ans_resultado_geral','ans_est_contar_local','ans_receber_compra')))
       or (ns.nspname = 'ans_privado' and p.proname like 'p8\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
