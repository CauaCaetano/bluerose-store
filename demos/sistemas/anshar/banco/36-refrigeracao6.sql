-- Anshar · refrigeração, parte 6 (21/12/2026). Rodar depois do 34 (e do 35). Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- O que o dono de uma refrigeração com 4 técnicos, avulsos e 3 contratos de PMOC pediu:
-- 1) Retorno em garantia: abrir pela OS entregue já existia (ans_voltou_garantia, do 08, botão "Voltou em garantia" e tela #/retornos).
--    Aqui: a causa do retorno (técnico, peça, cliente ou aparelho), peça e gás lançados na OS de garantia sem cobrar do cliente
--    (o custo fica como custo da garantia) e a fila "Retornos em garantia" com motivo, causa e o total gasto no período.
-- 2) Ficha do aparelho: fabricante, modelo, BTU, série e fluido já existiam (marca, serie e extra). Aqui: foto da etiqueta e o código curto
--    de 6 letras e números que vai na etiqueta com QR para colar na máquina; ler o código (câmera ou digitado) abre a ficha.
--    A tensão é mais um campo do extra (perfil-regras.js).
-- 3) Peças trocadas em cada aparelho (compressor, capacitor, placa...), com a data e a OS. Também pela fila sem internet do app (ref).
-- 4) Aviso "PMOC do mês atrasado": contrato de PMOC com a visita do mês não feita, sem data ou com a data passada, e os dias até o fim do mês.
-- 5) "Não consegui concluir" com a nova data já remarcava a mesma OS (agenda, mesmo técnico) e avisava o escritório (25 e 29). Nada muda aqui.
-- 6) Histórico do "Lembrar o cliente" das limpezas: cada vez, quem, quando e o que o cliente respondeu. Ninguém lembra duas vezes no mesmo dia.
-- 7) Responsável técnico (nome e registro) do contrato para o relatório do cliente (o plano PMOC já saía com ele, com logo e dados da empresa).
-- 8) Ferramentas e instrumentos (manifold, bomba de vácuo, alicate amperímetro...): com quem está cada um, com entrega e devolução registradas.

-- ------------------------------------------------------------ quem vê o aparelho: quem vê tudo, ou o técnico com visita aberta naquele cliente
create or replace function ans_privado.rf_vejo_aparelho(e public.ans_equipamentos) returns boolean language sql stable security definer set search_path = '' as $$
  select e.id is not null and nexo_privado.sou_membro(e.espaco) and (ans_privado.pode(e.espaco, 'vertudo') or exists (select 1 from public.ans_pedidos p where p.espaco = e.espaco and p.cliente_id = e.cliente_id
    and p.responsavel = auth.uid() and p.etapa in ('fila','fazendo','pronto') and ans_privado.vejo_pedido(p.id))) $$;
revoke all on function ans_privado.rf_vejo_aparelho(public.ans_equipamentos) from public, anon;

-- ------------------------------------------------------------ 1) retorno em garantia: causa, peça e gás sem cobrar, fila e custo
create table if not exists public.ans_rf_garantia_causa (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  causa text not null check (causa in ('tecnico','peca','cliente','aparelho')), obs text check (char_length(obs) <= 300), por uuid, em timestamptz not null default now());
create index if not exists ans_rf_garantia_causa_e on public.ans_rf_garantia_causa (espaco);
alter table public.ans_rf_garantia_causa enable row level security;
revoke all on public.ans_rf_garantia_causa from public, anon, authenticated;

-- p: {causa: tecnico | peca | cliente | aparelho, obs}. Só no retorno (pedido ligado ao original); quem vê tudo marca e troca
create or replace function public.ans_rf_garantia_causa(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); c text := p ->> 'causa'; o text := nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), '');
  nomes jsonb := '{"tecnico":"serviço mal feito (técnico)","peca":"peça com defeito","cliente":"uso ou cuidado do cliente","aparelho":"defeito do próprio aparelho"}';
begin
  perform ans_privado.exige(v.espaco, 'vertudo');
  if v.garantia_de is null then raise exception 'Pedido %: não é um retorno em garantia.', v.numero; end if;
  if c is null or not nomes ? c then raise exception 'Escolha a causa do retorno.'; end if;
  insert into public.ans_rf_garantia_causa as g (pedido_id, espaco, causa, obs, por) values (v.id, v.espaco, c, o, auth.uid())
    on conflict (pedido_id) do update set causa = excluded.causa, obs = excluded.obs, por = excluded.por, em = now();
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Causa do retorno: ' || (nomes ->> c) || coalesce('. ' || o, '') || '.', 2000));
  return jsonb_build_object('pedido', v.id, 'causa', c, 'obs', o);
end $$;

-- peça e gás usados no retorno em garantia sem cobrar: entram com preço zero e o custo do cadastro (é o custo da garantia).
-- p_itens: [{item_id, qtd}] (até 30), só produto ativo do cadastro, com até 3 casas depois da vírgula. Baixa do estoque na entrega, como sempre.
create or replace function public.ans_rf_garantia_material(p_pedido uuid, p_itens jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); x jsonb; it public.ans_itens; q numeric; s numeric; n int := 0; txt text := ''; li uuid; cu numeric := 0;
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if v.garantia_de is null or v.garantia_cobra then raise exception 'Pedido %: só no retorno em garantia que não é cobrado.', v.numero; end if;
  if v.etapa not in ('fila','fazendo','pronto') then raise exception 'Pedido %: só dá para lançar com o serviço aberto.', v.numero; end if;
  if not (ans_privado.pode(v.espaco, 'vender') or v.responsavel = auth.uid()) then raise exception 'Só quem faz o serviço ou quem vende lança peça e gás.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Escolha a peça ou o gás e a quantidade.'; end if;
  if jsonb_array_length(p_itens) > 30 then raise exception 'Lance até 30 de uma vez.'; end if;
  for x in select * from jsonb_array_elements(p_itens) loop
    if jsonb_typeof(x) <> 'object' or coalesce(x ->> 'item_id', '') !~ '^[0-9a-f-]{36}$' then raise exception 'Material inválido.'; end if;
    select * into it from public.ans_itens i where i.id = (x ->> 'item_id')::uuid and i.espaco = v.espaco and i.ativo and i.tipo = 'produto';
    if it.id is null then raise exception 'Escolha uma peça ou gás do cadastro.'; end if;
    if coalesce(x ->> 'qtd', '') !~ '^\d{1,4}(\.\d{1,3})?$' then raise exception 'Confira a quantidade de % (até 3 casas depois da vírgula).', it.nome; end if;
    q := (x ->> 'qtd')::numeric;
    if q <= 0 then raise exception 'Confira a quantidade de %.', it.nome; end if;
    select pi.id into li from public.ans_pedido_itens pi where pi.pedido_id = v.id and pi.item_id = it.id and pi.un is null and pi.preco = 0 order by pi.ordem limit 1;
    if li is not null then update public.ans_pedido_itens set qtd = qtd + q where id = li;
    else insert into public.ans_pedido_itens (espaco, pedido_id, item_id, ordem, descricao, qtd, preco, custo)
      values (v.espaco, v.id, it.id, coalesce((select max(ordem) + 1 from public.ans_pedido_itens where pedido_id = v.id), 0), left(it.nome, 200), q, 0, it.custo); end if;
    n := n + 1; cu := cu + round(q * coalesce(it.custo, 0), 2);
    txt := txt || case when n > 1 then ', ' else '' end || replace(trim_scale(q)::text, '.', ',') || ' ' || coalesce(nullif(it.unidade, ''), 'un') || ' de ' || it.nome;
  end loop;
  select coalesce(sum(round(qtd * preco, 2)), 0) into s from public.ans_pedido_itens where pedido_id = v.id;
  update public.ans_pedidos set subtotal = s, desconto = least(desconto, s), total = s - least(desconto, s) where id = v.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Garantia, sem cobrar do cliente: ' || txt || ' (lançado por ' || coalesce(ans_privado.rf_nome(v.espaco, auth.uid()), 'alguém da equipe') || ').', 2000));
  return (select jsonb_build_object('total', p2.total, 'itens', n, 'custo', case when ans_privado.acao(v.espaco, 'custo') and (ans_privado.pode(v.espaco, 'financeiro') or ans_privado.pode(v.espaco, 'estoque')) then cu end) from public.ans_pedidos p2 where p2.id = v.id);
end $$;

-- fila "Retornos em garantia": os abertos sempre, e os do período (até 13 meses). Motivo, causa, quem fez o original e o custo (só para quem vê custo)
create or replace function public.ans_rf_garantias(p_espaco uuid, p_de date, p_ate date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz; f timestamptz; ve boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'vertudo') then raise exception 'O seu cargo não permite ver esta lista.'; end if;
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 400 then raise exception 'Escolha um período de até 13 meses.'; end if;
  i := p_de::timestamp at time zone 'America/Sao_Paulo'; f := (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo';
  ve := (ans_privado.pode(p_espaco, 'financeiro') or ans_privado.pode(p_espaco, 'estoque')) and ans_privado.acao(p_espaco, 'custo');
  return (with g as (
    select r.id, r.numero, r.titulo, r.etapa, r.criado, r.agendado, r.concluido_em, r.garantia_cobra cobra, r.objeto, r.cliente_id, c.nome cliente,
      nullif(split_part(coalesce(r.descricao, ''), E'\n', 1), '') motivo, ans_privado.rf_nome(r.espaco, r.responsavel) atende,
      o.id oid, o.numero onum, o.titulo otitulo, o.concluido_em oconcluido, o.responsavel otec, ans_privado.rf_nome(r.espaco, o.responsavel) otecnico,
      k.causa, k.obs causa_obs,
      (select coalesce(sum(round(pi.qtd * pi.custo, 2)), 0) from public.ans_pedido_itens pi left join public.ans_itens it on it.id = pi.item_id where pi.pedido_id = r.id and coalesce(it.tipo, 'produto') = 'produto') c_pecas,
      (select coalesce(sum(round(pi.qtd * pi.custo, 2)), 0) from public.ans_pedido_itens pi join public.ans_itens it on it.id = pi.item_id where pi.pedido_id = r.id and it.tipo = 'servico') c_serv,
      (select count(*) from public.ans_rf_pecas x where x.pedido_id = r.id) pecas
    from public.ans_pedidos r join public.ans_pedidos o on o.id = r.garantia_de left join public.ans_clientes c on c.id = r.cliente_id
      left join public.ans_rf_garantia_causa k on k.pedido_id = r.id
    where r.espaco = p_espaco and r.etapa <> 'cancelado' and ans_privado.na_unidade(p_espaco, r.unidade_id)
      and (r.etapa in ('orcamento','fila','fazendo','pronto') or (r.criado >= i and r.criado < f))
    order by r.criado desc limit 300)
  select jsonb_build_object('de', p_de, 'ate', p_ate, 've_custo', ve,
    'abertos', (select count(*) from g where etapa <> 'concluido'),
    'periodo', (select count(*) from g where criado >= i and criado < f),
    'sem_causa', (select count(*) from g where causa is null),
    'custo', case when ve then (select coalesce(sum(c_pecas + c_serv), 0) from g where not cobra and criado >= i and criado < f) end,
    'custo_pecas', case when ve then (select coalesce(sum(c_pecas), 0) from g where not cobra and criado >= i and criado < f) end,
    'causas', coalesce((select jsonb_agg(jsonb_build_object('causa', z.causa, 'n', z.n, 'custo', case when ve then z.custo end) order by z.n desc) from (
      select coalesce(causa, 'sem') causa, count(*) n, sum(case when not cobra then c_pecas + c_serv else 0 end) custo from g where criado >= i and criado < f group by coalesce(causa, 'sem')) z), '[]'),
    'tecnicos', coalesce((select jsonb_agg(jsonb_build_object('id', z.otec, 'nome', z.nome, 'n', z.n, 'do_tecnico', z.dt) order by z.n desc) from (
      select otec, max(otecnico) nome, count(*) n, count(*) filter (where causa = 'tecnico') dt from g where criado >= i and criado < f group by otec) z), '[]'),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'numero', g.numero, 'titulo', g.titulo, 'etapa', g.etapa, 'criado', g.criado, 'agendado', g.agendado, 'concluido_em', g.concluido_em,
        'cobra', g.cobra, 'objeto', g.objeto, 'cliente_id', g.cliente_id, 'cliente', g.cliente, 'motivo', g.motivo, 'atende', g.atende, 'causa', g.causa, 'causa_obs', g.causa_obs, 'pecas', g.pecas,
        'original', jsonb_build_object('id', g.oid, 'numero', g.onum, 'titulo', g.otitulo, 'concluido_em', g.oconcluido, 'tecnico', g.otecnico),
        'custo_pecas', case when ve then g.c_pecas end, 'custo_servico', case when ve then g.c_serv end) order by (g.etapa = 'concluido'), g.criado desc) from g), '[]')));
end $$;

-- ------------------------------------------------------------ 2) ficha do aparelho: código da etiqueta e foto da etiqueta de fábrica
create table if not exists public.ans_rf_ficha (
  equipamento_id uuid primary key references public.ans_equipamentos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  codigo text not null check (codigo ~ '^[A-HJ-NP-Z2-9]{6}$'), foto text check (char_length(foto) <= 600000), mini text check (char_length(mini) <= 30000),
  foto_em timestamptz, foto_por uuid, criado timestamptz not null default now(), unique (espaco, codigo));
alter table public.ans_rf_ficha enable row level security;
revoke all on public.ans_rf_ficha from public, anon, authenticated;

-- 6 letras e números sem os que confundem (0/O, 1/I/L)
create or replace function ans_privado.rf_codigo() returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '') from generate_series(1, 6) $$;
revoke all on function ans_privado.rf_codigo() from public, anon;

-- o código do aparelho para a etiqueta (cria na primeira vez)
create or replace function public.ans_rf_etiqueta(p_equipamento uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.ans_equipamentos; k text; t int := 0;
begin
  select * into e from public.ans_equipamentos where id = p_equipamento;
  if not found or not ans_privado.rf_vejo_aparelho(e) then raise exception 'Aparelho não encontrado.'; end if;
  select f.codigo into k from public.ans_rf_ficha f where f.equipamento_id = e.id;
  if k is null then
    perform ans_privado.exige(e.espaco);
    loop
      k := ans_privado.rf_codigo(); t := t + 1;
      begin
        insert into public.ans_rf_ficha (equipamento_id, espaco, codigo) values (e.id, e.espaco, k) on conflict (equipamento_id) do nothing;
        exit;
      exception when unique_violation then if t > 20 then raise exception 'Não deu para criar o código. Tente de novo.'; end if;
      end;
    end loop;
    select f.codigo into k from public.ans_rf_ficha f where f.equipamento_id = e.id;
  end if;
  return jsonb_build_object('id', e.id, 'codigo', k, 'nome', e.nome, 'cliente', (select c.nome from public.ans_clientes c where c.id = e.cliente_id),
    'etiqueta', e.extra ->> 'etiqueta', 'marca', e.marca, 'modelo', e.extra ->> 'modelo', 'btu', e.extra ->> 'btu', 'serie', e.serie);
end $$;

-- ler a etiqueta: o código (com ou sem traço e espaço) vira o aparelho, se a pessoa pode ver
create or replace function public.ans_rf_achar(p_espaco uuid, p_codigo text) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare k text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g')); e public.ans_equipamentos;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if k !~ '^[A-Z0-9]{6}$' then raise exception 'O código tem 6 letras e números. Confira na etiqueta.'; end if;
  select a.* into e from public.ans_rf_ficha f join public.ans_equipamentos a on a.id = f.equipamento_id where f.espaco = p_espaco and f.codigo = k;
  if e.id is null then raise exception 'Etiqueta não encontrada. Confira as 6 letras e números.'; end if;
  if not ans_privado.rf_vejo_aparelho(e) then raise exception 'Este aparelho não está numa visita sua. Peça ao escritório para abrir a OS.'; end if;
  return e.id;
end $$;

-- a ficha completa: dados técnicos, código, foto da etiqueta e as peças trocadas
create or replace function public.ans_rf_ficha(p_equipamento uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e public.ans_equipamentos; f public.ans_rf_ficha;
begin
  select * into e from public.ans_equipamentos where id = p_equipamento;
  if not found or not ans_privado.rf_vejo_aparelho(e) then raise exception 'Aparelho não encontrado.'; end if;
  select * into f from public.ans_rf_ficha x where x.equipamento_id = e.id;
  return jsonb_build_object(
    'aparelho', jsonb_build_object('id', e.id, 'nome', e.nome, 'cliente_id', e.cliente_id, 'cliente', (select c.nome from public.ans_clientes c where c.id = e.cliente_id), 'marca', e.marca, 'serie', e.serie,
      'extra', e.extra, 'instalado', e.instalado, 'proxima', e.proxima, 'desativado', e.desativado, 'local', (select l.nome from public.ans_locais l where l.id = e.local_id)),
    'codigo', f.codigo, 'foto', f.foto, 'foto_em', f.foto_em, 'foto_por', ans_privado.rf_nome(e.espaco, f.foto_por),
    'edita', ans_privado.grava(e.espaco) and (ans_privado.pode(e.espaco, 'cadastra') or not ans_privado.pode(e.espaco, 'vertudo')),
    'pecas', public.ans_rf_pecas_de(e.id));
end $$;

-- as peças trocadas de um aparelho (para a ficha e o histórico), da mais nova para a mais velha
create or replace function public.ans_rf_pecas_de(p_equipamento uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e public.ans_equipamentos;
begin
  select * into e from public.ans_equipamentos where id = p_equipamento;
  if not found or not ans_privado.rf_vejo_aparelho(e) then raise exception 'Aparelho não encontrado.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'componente', x.componente, 'descricao', x.descricao, 'data', x.data, 'pedido_id', x.pedido_id, 'numero', p.numero,
      'tecnico', ans_privado.rf_nome(e.espaco, x.por), 'garantia', p.garantia_de is not null, 'apaga', (x.por = auth.uid() and x.em > now() - interval '1 day') or ans_privado.pode(e.espaco, 'gestao')) order by x.data desc, x.em desc)
    from (select * from public.ans_rf_pecas y where y.equipamento_id = e.id order by y.data desc, y.em desc limit 100) x left join public.ans_pedidos p on p.id = x.pedido_id), '[]');
end $$;

-- p: {marca, serie, modelo, btu, gas, tensao, foto, mini} (só as chaves que vierem; texto vazio apaga). foto nula apaga a foto.
-- Quem cadastra cliente muda; o técnico muda os aparelhos do cliente que ele está atendendo
create or replace function public.ans_rf_ficha_salvar(p_equipamento uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.ans_equipamentos; x jsonb; k text; v text; mudou text[] := '{}';
  nomes jsonb := '{"marca":"fabricante","serie":"número de série","modelo":"modelo","btu":"BTU","gas":"fluido","tensao":"tensão"}';
begin
  select * into e from public.ans_equipamentos where id = p_equipamento for update;
  if not found or not ans_privado.rf_vejo_aparelho(e) then raise exception 'Aparelho não encontrado.'; end if;
  perform ans_privado.exige(e.espaco);
  if ans_privado.pode(e.espaco, 'vertudo') and not ans_privado.pode(e.espaco, 'cadastra') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Nada para salvar.'; end if;
  x := coalesce(e.extra, '{}');
  for k in select unnest(array['marca','serie','modelo','btu','gas','tensao']) loop
    if p ? k then
      v := nullif(regexp_replace(btrim(coalesce(p ->> k, '')), '\s+', ' ', 'g'), '');
      if char_length(v) > (case when k in ('marca','serie') then 80 else 60 end) then raise exception 'Confira o campo %: está grande demais.', nomes ->> k; end if;
      if k = 'marca' then if e.marca is distinct from v then e.marca := v; mudou := mudou || (nomes ->> k); end if;
      elsif k = 'serie' then if e.serie is distinct from v then e.serie := v; mudou := mudou || (nomes ->> k); end if;
      elsif (x ->> k) is distinct from v then x := case when v is null then x - k else x || jsonb_build_object(k, v) end; mudou := mudou || (nomes ->> k); end if;
    end if;
  end loop;
  update public.ans_equipamentos set marca = e.marca, serie = e.serie, extra = x where id = e.id;
  if p ? 'foto' then
    if p ->> 'foto' is null then update public.ans_rf_ficha set foto = null, mini = null, foto_em = null, foto_por = null where equipamento_id = e.id; mudou := mudou || 'foto da etiqueta (tirada)'::text;
    else
      if (p ->> 'foto') !~ '^data:image/(jpeg|png|webp);base64,' or char_length(p ->> 'foto') > 600000 or coalesce(p ->> 'mini', '') !~ '^data:image/(jpeg|png|webp);base64,' or char_length(p ->> 'mini') > 30000 then
        raise exception 'A foto não serviu. Tire de novo, mais de perto.'; end if;
      perform public.ans_rf_etiqueta(e.id);
      update public.ans_rf_ficha set foto = p ->> 'foto', mini = p ->> 'mini', foto_em = now(), foto_por = auth.uid() where equipamento_id = e.id; mudou := mudou || 'foto da etiqueta'::text;
    end if;
  end if;
  return jsonb_build_object('mudou', to_jsonb(mudou));
end $$;

-- ------------------------------------------------------------ 3) peças trocadas em cada aparelho
create table if not exists public.ans_rf_pecas (
  id uuid primary key default gen_random_uuid(), ref uuid unique, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  equipamento_id uuid not null references public.ans_equipamentos(id) on delete cascade, pedido_id uuid references public.ans_pedidos(id) on delete set null,
  componente text not null check (char_length(componente) between 2 and 60), descricao text check (char_length(descricao) <= 160),
  data date not null, por uuid, em timestamptz not null default now());
create index if not exists ans_rf_pecas_eq on public.ans_rf_pecas (equipamento_id, data desc);
create index if not exists ans_rf_pecas_p on public.ans_rf_pecas (pedido_id);
alter table public.ans_rf_pecas enable row level security;
revoke all on public.ans_rf_pecas from public, anon, authenticated;

-- p: {ref (código da alteração, para não entrar duas vezes vindo sem internet), aparelho, componente, descricao, quando}
-- quem faz o serviço ou quem vende; OS aberta ou entregue há até 2 dias; o aparelho é do cliente da OS
create or replace function public.ans_rf_peca_trocada(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; e public.ans_equipamentos; r uuid; c text; d text; q timestamptz := now(); id0 uuid;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Escolha o aparelho e a peça.'; end if;
  if coalesce(p ->> 'ref', '') ~ '^[0-9a-f-]{36}$' then r := (p ->> 'ref')::uuid; select x.id into id0 from public.ans_rf_pecas x where x.ref = r and nexo_privado.sou_membro(x.espaco); if id0 is not null then return id0; end if; end if;
  v := ans_privado.trava_pedido(p_pedido);
  perform ans_privado.exige(v.espaco, 'mover');
  if not (ans_privado.pode(v.espaco, 'vender') or v.responsavel = auth.uid()) then raise exception 'Só quem faz o serviço ou quem vende registra peça trocada.'; end if;
  if not (v.etapa in ('fila','fazendo','pronto') or (v.etapa = 'concluido' and v.concluido_em > now() - interval '2 days')) then raise exception 'Pedido %: registre a peça com o serviço aberto (ou até 2 dias depois de entregue).', v.numero; end if;
  select * into e from public.ans_equipamentos x where x.id = nullif(p ->> 'aparelho', '')::uuid and x.espaco = v.espaco and x.cliente_id = v.cliente_id;
  if e.id is null then raise exception 'Escolha um aparelho deste cliente.'; end if;
  c := regexp_replace(btrim(coalesce(p ->> 'componente', '')), '\s+', ' ', 'g'); d := nullif(left(regexp_replace(btrim(coalesce(p ->> 'descricao', '')), '\s+', ' ', 'g'), 160), '');
  if char_length(c) not between 2 and 60 then raise exception 'Escolha a peça trocada.'; end if;
  if nullif(p ->> 'quando', '') is not null then q := least(now(), greatest(now() - interval '7 days', (p ->> 'quando')::timestamptz)); end if;
  insert into public.ans_rf_pecas (ref, espaco, equipamento_id, pedido_id, componente, descricao, data, por, em)
    values (r, v.espaco, e.id, v.id, c, d, (q at time zone 'America/Sao_Paulo')::date, auth.uid(), q) on conflict (ref) do nothing returning id into id0;
  if id0 is null then select x.id into id0 from public.ans_rf_pecas x where x.ref = r; return id0; end if;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Peça trocada em ' || e.nome || ': ' || c || coalesce(' (' || d || ')', '') || '.', 2000));
  return id0;
end $$;

-- tirar um registro errado: quem lançou, no mesmo dia, ou a gestão
create or replace function public.ans_rf_peca_apagar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_rf_pecas;
begin
  select * into x from public.ans_rf_pecas where id = p_id for update;
  if not found or not nexo_privado.sou_membro(x.espaco) then raise exception 'Registro não encontrado.'; end if;
  perform ans_privado.exige(x.espaco);
  if not (ans_privado.pode(x.espaco, 'gestao') or (x.por = auth.uid() and x.em > now() - interval '1 day')) then raise exception 'Só quem lançou (no mesmo dia) ou a gestão tira este registro.'; end if;
  delete from public.ans_rf_pecas where id = x.id;
  if x.pedido_id is not null then insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (x.espaco, x.pedido_id, 'evento', left('Registro de peça trocada tirado: ' || x.componente || '.', 2000)); end if;
end $$;

-- ------------------------------------------------------------ 4) PMOC do mês atrasado
-- contrato ativo de PMOC (com plano no 21 ou "PMOC" no título) que tem visita prevista neste mês e ela não foi feita, não tem data ou a data já passou
create or replace function public.ans_rf_pmoc_mes(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje(); mi date := date_trunc('month', ans_privado.hoje())::date; mf date := (date_trunc('month', ans_privado.hoje()) + interval '1 month - 1 day')::date;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'vertudo') then raise exception 'O seu cargo não permite ver esta lista.'; end if;
  return jsonb_build_object('hoje', h, 'fim_mes', mf, 'faltam', mf - h, 'lista', coalesce((select jsonb_agg(z order by z.ordem, z.numero) from (
    select k.id contrato_id, k.numero, k.titulo, c.nome cliente, k.cliente_id, ans_privado.rf_nome(k.espaco, k.responsavel) tecnico, v.id pedido_id, v.numero pedido_numero, v.agendado, v.etapa,
      case when v.id is null then 'sem_visita' when v.agendado is null then 'sem_data' when ans_privado.rf_frustrada(v.id) then 'nao_concluiu' else 'passou' end situacao,
      case when v.id is null then 1 when v.agendado is null then 2 else 3 end ordem
    from public.ans_contratos k join public.ans_clientes c on c.id = k.cliente_id
      left join lateral (select p.* from public.ans_pedidos p where p.contrato_id = k.id and p.contrato_data between mi and mf and p.etapa <> 'cancelado' order by (p.etapa = 'concluido'), p.contrato_data limit 1) v on true
    where k.espaco = p_espaco and k.situacao = 'ativo' and ans_privado.na_unidade(p_espaco, k.unidade_id)
      and (exists (select 1 from public.ans_pmoc x where x.contrato_id = k.id) or k.titulo ~* 'pmoc')
      and exists (select 1 from generate_series(0, 600 / k.cada_meses) i where (k.inicio + make_interval(months => i * k.cada_meses))::date between greatest(mi, k.inicio) and least(mf, coalesce(k.fim, mf)))
      and not exists (select 1 from public.ans_pedidos p where p.contrato_id = k.id and p.contrato_data between mi and mf and p.etapa = 'concluido' and not ans_privado.rf_frustrada(p.id))
      and (v.id is null or v.agendado is null or (v.agendado at time zone 'America/Sao_Paulo')::date < h)) z), '[]'));
end $$;

-- ------------------------------------------------------------ 6) histórico do "Lembrar o cliente" das limpezas
create table if not exists public.ans_rf_lembretes (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  limpeza_id uuid not null references public.ans_rf_limpezas(id) on delete cascade, cliente_id uuid not null references public.ans_clientes(id) on delete cascade,
  em timestamptz not null default now(), dia date not null, por uuid, resposta text check (resposta in ('quer','nao_agora','nao_quer')),
  obs text check (char_length(obs) <= 300), respondido_em timestamptz);
create index if not exists ans_rf_lembretes_c on public.ans_rf_lembretes (cliente_id, em desc);
create index if not exists ans_rf_lembretes_l on public.ans_rf_lembretes (limpeza_id);
alter table public.ans_rf_lembretes enable row level security;
revoke all on public.ans_rf_lembretes from public, anon, authenticated;

-- p: {resposta: quer | nao_agora | nao_quer (ou nada: ainda não respondeu), obs, data (nao_agora: quando lembrar de novo)}.
-- O mesmo cliente uma vez por dia: no mesmo dia, só dá para anotar a resposta do lembrete que já foi
create or replace function public.ans_rf_lembrar(p_limpeza uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.ans_rf_limpezas; h date := ans_privado.hoje(); r text := nullif(p ->> 'resposta', ''); o text := nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''); x public.ans_rf_lembretes; dt date;
begin
  select * into l from public.ans_rf_limpezas where id = p_limpeza for update;
  if not found or not nexo_privado.sou_membro(l.espaco) or not ans_privado.pode(l.espaco, 'vertudo') or (l.unidade_id is not null and not ans_privado.na_unidade(l.espaco, l.unidade_id)) then raise exception 'Lembrete não encontrado.'; end if;
  perform ans_privado.exige(l.espaco, 'vertudo');
  if l.fechado is not null then raise exception 'Este lembrete já foi encerrado.'; end if;
  if r is not null and r not in ('quer','nao_agora','nao_quer') then raise exception 'Resposta inválida.'; end if;
  if r = 'nao_agora' then
    if coalesce(p ->> 'data', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Escolha quando lembrar de novo.'; end if;
    dt := (p ->> 'data')::date;
    if dt <= h or dt > h + 400 then raise exception 'Lembrar de novo vai de amanhã até 13 meses à frente.'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('rf-lembra' || l.cliente_id::text));
  select * into x from public.ans_rf_lembretes y where y.cliente_id = l.cliente_id and y.dia = h order by y.em desc limit 1;
  if x.id is not null then
    if r is null or x.resposta is not null then
      raise exception '% já lembrou este cliente hoje, às %. Amanhã dá para lembrar de novo.', coalesce(ans_privado.rf_nome(l.espaco, x.por), 'Alguém da equipe'), to_char(x.em at time zone 'America/Sao_Paulo', 'HH24:MI'); end if;
    update public.ans_rf_lembretes set resposta = r, obs = coalesce(o, obs), respondido_em = now() where id = x.id;
  else
    insert into public.ans_rf_lembretes (espaco, limpeza_id, cliente_id, dia, por, resposta, obs, respondido_em) values (l.espaco, l.id, l.cliente_id, h, auth.uid(), r, o, case when r is not null then now() end) returning * into x;
    update public.ans_rf_limpezas set lembrado_em = now(), lembrado_por = auth.uid(), vezes = vezes + 1 where id = l.id;
  end if;
  if r = 'nao_quer' then update public.ans_rf_limpezas set fechado = 'desistiu', fechado_em = now(), fechado_por = auth.uid() where id = l.id;
  elsif r = 'nao_agora' then update public.ans_rf_limpezas set vence = dt where id = l.id; end if;
  return (select jsonb_build_object('id', y.id, 'em', y.em, 'resposta', y.resposta, 'vezes', z.vezes, 'vence', z.vence, 'fechado', z.fechado) from public.ans_rf_lembretes y, public.ans_rf_limpezas z where y.id = x.id and z.id = l.id);
end $$;

-- os lembretes de um cliente (p_cliente) ou da empresa no último ano. Quem cuida dos clientes vê; o técnico não
create or replace function public.ans_rf_lembretes(p_espaco uuid, p_cliente uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'vertudo') then raise exception 'O seu cargo não permite ver esta lista.'; end if;
  return coalesce((select jsonb_agg(z order by z.em desc) from (
    select y.id, y.limpeza_id, y.cliente_id, y.em, y.dia, ans_privado.rf_nome(y.espaco, y.por) por, y.resposta, y.obs, y.respondido_em, coalesce(e.nome, l.aparelho) aparelho
    from public.ans_rf_lembretes y join public.ans_rf_limpezas l on l.id = y.limpeza_id left join public.ans_equipamentos e on e.id = l.equipamento_id
    where y.espaco = p_espaco and (p_cliente is null or y.cliente_id = p_cliente) and y.em > now() - interval '400 days'
      and (l.unidade_id is null or ans_privado.na_unidade(p_espaco, l.unidade_id))
    order by y.em desc limit 400) z), '[]');
end $$;

-- ------------------------------------------------------------ 7) responsável técnico do contrato (o do contrato; sem ele, o da empresa)
create or replace function public.ans_rf_rt(p_contrato uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k public.ans_contratos; x public.ans_pmoc; c public.ans_config;
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found or not nexo_privado.sou_membro(k.espaco) or not ans_privado.pode(k.espaco, 'vertudo') or not ans_privado.na_unidade(k.espaco, k.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  select * into x from public.ans_pmoc where contrato_id = k.id;
  select * into c from public.ans_config where espaco = k.espaco;
  return case when nullif(btrim(coalesce(x.resp_tecnico, '')), '') is not null then jsonb_build_object('nome', x.resp_tecnico, 'registro', x.resp_registro, 'do_contrato', true, 'art', x.art, 'art_tipo', x.art_tipo)
    else jsonb_build_object('nome', c.resp_tecnico, 'registro', c.resp_registro, 'do_contrato', false, 'art', x.art, 'art_tipo', x.art_tipo) end;
end $$;

-- ------------------------------------------------------------ 8) ferramentas e instrumentos com o técnico
create table if not exists public.ans_rf_ferramentas (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 80), tipo text check (char_length(tipo) <= 40), codigo text check (char_length(codigo) <= 60),
  obs text check (char_length(obs) <= 300), ativo boolean not null default true, com uuid, desde timestamptz, criado timestamptz not null default now());
create index if not exists ans_rf_ferramentas_e on public.ans_rf_ferramentas (espaco);
alter table public.ans_rf_ferramentas enable row level security;
revoke all on public.ans_rf_ferramentas from public, anon, authenticated;
create table if not exists public.ans_rf_ferr_mov (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  ferramenta_id uuid not null references public.ans_rf_ferramentas(id) on delete cascade, acao text not null check (acao in ('entrega','devolucao')),
  pessoa uuid, por uuid, em timestamptz not null default now(), obs text check (char_length(obs) <= 300));
create index if not exists ans_rf_ferr_mov_f on public.ans_rf_ferr_mov (ferramenta_id, em desc);
alter table public.ans_rf_ferr_mov enable row level security;
revoke all on public.ans_rf_ferr_mov from public, anon, authenticated;

-- quem cuida: a gestão ou quem é do estoque
create or replace function ans_privado.rf_cuida_ferr(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select ans_privado.pode(e, 'gestao') or ans_privado.pode(e, 'estoque') $$;
revoke all on function ans_privado.rf_cuida_ferr(uuid) from public, anon;

-- todos da empresa veem com quem está cada ferramenta (o técnico confere o que está com ele)
create or replace function public.ans_rf_ferramentas(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return jsonb_build_object('cuida', ans_privado.rf_cuida_ferr(p_espaco) and ans_privado.grava(p_espaco),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'nome', f.nome, 'tipo', f.tipo, 'codigo', f.codigo, 'obs', f.obs, 'ativo', f.ativo, 'com', f.com, 'com_nome', ans_privado.rf_nome(f.espaco, f.com), 'desde', f.desde,
        'mov', coalesce((select jsonb_agg(jsonb_build_object('acao', m.acao, 'pessoa', ans_privado.rf_nome(m.espaco, m.pessoa), 'por', ans_privado.rf_nome(m.espaco, m.por), 'em', m.em, 'obs', m.obs) order by m.em desc)
          from (select * from public.ans_rf_ferr_mov m0 where m0.ferramenta_id = f.id order by m0.em desc limit 6) m), '[]')) order by f.ativo desc, f.nome)
      from public.ans_rf_ferramentas f where f.espaco = p_espaco), '[]'));
end $$;

-- p: {id (para editar), nome, tipo, codigo, obs, ativo}
create or replace function public.ans_rf_ferramenta_salvar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := nullif(p ->> 'id', '')::uuid; n text := regexp_replace(btrim(coalesce(p ->> 'nome', '')), '\s+', ' ', 'g'); f public.ans_rf_ferramentas;
begin
  perform ans_privado.exige(p_espaco);
  if not ans_privado.rf_cuida_ferr(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if char_length(n) not between 2 and 80 then raise exception 'Escreva o nome da ferramenta (de 2 a 80 letras).'; end if;
  if char_length(coalesce(p ->> 'tipo', '')) > 40 or char_length(coalesce(p ->> 'codigo', '')) > 60 or char_length(coalesce(p ->> 'obs', '')) > 300 then raise exception 'Confira os campos: algum está grande demais.'; end if;
  if i is null then
    insert into public.ans_rf_ferramentas (espaco, nome, tipo, codigo, obs) values (p_espaco, n, nullif(btrim(p ->> 'tipo'), ''), nullif(btrim(p ->> 'codigo'), ''), nullif(btrim(p ->> 'obs'), '')) returning id into i;
  else
    select * into f from public.ans_rf_ferramentas where id = i and espaco = p_espaco for update;
    if not found then raise exception 'Ferramenta não encontrada.'; end if;
    if coalesce((p ->> 'ativo')::boolean, f.ativo) = false and f.com is not null then raise exception 'Está com % desde %. Registre a devolução antes de tirar da lista.', coalesce(ans_privado.rf_nome(f.espaco, f.com), 'alguém'), to_char(f.desde at time zone 'America/Sao_Paulo', 'DD/MM'); end if;
    update public.ans_rf_ferramentas set nome = n, tipo = nullif(btrim(p ->> 'tipo'), ''), codigo = nullif(btrim(p ->> 'codigo'), ''), obs = nullif(btrim(p ->> 'obs'), ''), ativo = coalesce((p ->> 'ativo')::boolean, ativo) where id = i;
  end if;
  return i;
end $$;

-- p: {acao: entrega (com pessoa) | devolucao, obs}. Entrega só de ferramenta que está na empresa; devolução só da que está com alguém
create or replace function public.ans_rf_ferramenta_mover(p_id uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare f public.ans_rf_ferramentas; a text := coalesce(p ->> 'acao', ''); pe uuid; o text := nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), '');
begin
  select * into f from public.ans_rf_ferramentas where id = p_id for update;
  if not found or not nexo_privado.sou_membro(f.espaco) then raise exception 'Ferramenta não encontrada.'; end if;
  perform ans_privado.exige(f.espaco);
  if not ans_privado.rf_cuida_ferr(f.espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if a = 'entrega' then
    if not f.ativo then raise exception 'Esta ferramenta saiu da lista.'; end if;
    if f.com is not null then raise exception 'Já está com % desde %. Registre a devolução primeiro.', coalesce(ans_privado.rf_nome(f.espaco, f.com), 'alguém'), to_char(f.desde at time zone 'America/Sao_Paulo', 'DD/MM'); end if;
    pe := nullif(p ->> 'pessoa', '')::uuid;
    if pe is null or not exists (select 1 from public.nexo_membros m where m.espaco = f.espaco and m.usuario = pe) then raise exception 'Escolha quem vai levar.'; end if;
    update public.ans_rf_ferramentas set com = pe, desde = now() where id = f.id;
  elsif a = 'devolucao' then
    if f.com is null then raise exception 'Esta ferramenta já está na empresa.'; end if;
    pe := f.com;
    update public.ans_rf_ferramentas set com = null, desde = null where id = f.id;
  else raise exception 'Ação inválida.'; end if;
  insert into public.ans_rf_ferr_mov (espaco, ferramenta_id, acao, pessoa, por, obs) values (f.espaco, f.id, a, pe, auth.uid(), o);
  return (select jsonb_build_object('id', x.id, 'com', x.com, 'desde', x.desde) from public.ans_rf_ferramentas x where x.id = f.id);
end $$;

-- ------------------------------------------------------------ permissões
revoke all on function public.ans_rf_garantia_causa(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_garantia_material(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_garantias(uuid, date, date) from public, anon;
revoke all on function public.ans_rf_etiqueta(uuid) from public, anon;
revoke all on function public.ans_rf_achar(uuid, text) from public, anon;
revoke all on function public.ans_rf_ficha(uuid) from public, anon;
revoke all on function public.ans_rf_pecas_de(uuid) from public, anon;
revoke all on function public.ans_rf_ficha_salvar(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_peca_trocada(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_peca_apagar(uuid) from public, anon;
revoke all on function public.ans_rf_pmoc_mes(uuid) from public, anon;
revoke all on function public.ans_rf_lembrar(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_lembretes(uuid, uuid) from public, anon;
revoke all on function public.ans_rf_rt(uuid) from public, anon;
revoke all on function public.ans_rf_ferramentas(uuid) from public, anon;
revoke all on function public.ans_rf_ferramenta_salvar(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_ferramenta_mover(uuid, jsonb) from public, anon;
grant execute on function public.ans_rf_garantia_causa(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_garantia_material(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_garantias(uuid, date, date) to authenticated;
grant execute on function public.ans_rf_etiqueta(uuid) to authenticated;
grant execute on function public.ans_rf_achar(uuid, text) to authenticated;
grant execute on function public.ans_rf_ficha(uuid) to authenticated;
grant execute on function public.ans_rf_pecas_de(uuid) to authenticated;
grant execute on function public.ans_rf_ficha_salvar(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_peca_trocada(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_peca_apagar(uuid) to authenticated;
grant execute on function public.ans_rf_pmoc_mes(uuid) to authenticated;
grant execute on function public.ans_rf_lembrar(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_lembretes(uuid, uuid) to authenticated;
grant execute on function public.ans_rf_rt(uuid) to authenticated;
grant execute on function public.ans_rf_ferramentas(uuid) to authenticated;
grant execute on function public.ans_rf_ferramenta_salvar(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_ferramenta_mover(uuid, jsonb) to authenticated;
