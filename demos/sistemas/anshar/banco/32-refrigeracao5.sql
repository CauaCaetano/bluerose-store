-- Anshar · refrigeração, parte 5 (21/12/2026). Rodar depois do 29 (e do 31). Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- Para quem vive de serviço avulso (instalação, limpeza, carga de gás, conserto) além dos contratos de PMOC:
-- 1) Configuração: próxima limpeza em quantos meses (6 de padrão) e garantia da instalação e dos outros serviços (90 dias de padrão).
-- 2) Lembrete de limpeza: pedido avulso de limpeza ou instalação concluído marca a próxima limpeza do cliente (ou do aparelho).
--    Lista "Limpezas vencendo" com quem já foi lembrado, adiar e "o cliente não quer mais".
-- 3) Material fracionado lançado pelo técnico na OS (3,5 m de tubulação, 0,8 kg de gás): entra no pedido com o preço do cadastro
--    e baixa do estoque, com as casas decimais, quando o pedido é entregue (a baixa é a de sempre, do ans_mover_pedido).
-- 4) Assinaturas do cliente nas visitas do contrato, para o relatório.
-- 5) Histórico de manutenção de antes do Anshar, importado de planilha (data, aparelho, serviço), para a ficha não começar vazia.
-- "Contratos sem plano oficial (falta ART)", o comprovante com garantia e os botões da agenda são do app (refrigeracao-avulso.js).

-- ------------------------------------------------------------ 1) configuração
alter table public.ans_rf_config add column if not exists limpeza_meses int not null default 6 check (limpeza_meses between 1 and 24);
alter table public.ans_rf_config add column if not exists garantia_inst int not null default 90 check (garantia_inst between 0 and 3650);
alter table public.ans_rf_config add column if not exists garantia_serv int not null default 90 check (garantia_serv between 0 and 3650);

create or replace function public.ans_rf_config(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_build_object('aviso_dias', c.aviso_dias, 'motivos', c.motivos, 'limpeza_meses', c.limpeza_meses, 'garantia_inst', c.garantia_inst, 'garantia_serv', c.garantia_serv)
    from public.ans_rf_config c where c.espaco = p_espaco), jsonb_build_object('aviso_dias', 30, 'motivos', '[]'::jsonb, 'limpeza_meses', 6, 'garantia_inst', 90, 'garantia_serv', 90));
end $$;

-- p: {aviso_dias, motivos, limpeza_meses, garantia_inst, garantia_serv} (só as chaves que vierem). Só a gestão muda
create or replace function public.ans_rf_config_salvar(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d int; m jsonb; lm int; gi int; gs int;
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Configuração inválida.'; end if;
  if p ? 'aviso_dias' then
    if coalesce(p ->> 'aviso_dias', '') !~ '^\d{1,3}$' or (p ->> 'aviso_dias')::int not between 1 and 180 then raise exception 'O aviso da ART vai de 1 a 180 dias antes.'; end if;
    d := (p ->> 'aviso_dias')::int;
  end if;
  if p ? 'motivos' then
    if jsonb_typeof(p -> 'motivos') <> 'array' or jsonb_array_length(p -> 'motivos') > 15 or exists (select 1 from jsonb_array_elements(p -> 'motivos') x
      where jsonb_typeof(x) <> 'string' or char_length(regexp_replace(btrim(x #>> '{}'), '\s+', ' ', 'g')) not between 3 and 60) then raise exception 'Cada motivo tem de 3 a 60 letras, até 15 motivos.'; end if;
    select coalesce(jsonb_agg(to_jsonb(t) order by o), '[]') into m from (select distinct on (lower(t)) t, o from (select regexp_replace(btrim(x #>> '{}'), '\s+', ' ', 'g') t, o from jsonb_array_elements(p -> 'motivos') with ordinality e(x, o)) a order by lower(t), o) b;
  end if;
  if p ? 'limpeza_meses' then
    if coalesce(p ->> 'limpeza_meses', '') !~ '^\d{1,2}$' or (p ->> 'limpeza_meses')::int not between 1 and 24 then raise exception 'A próxima limpeza vai de 1 a 24 meses depois.'; end if;
    lm := (p ->> 'limpeza_meses')::int;
  end if;
  if p ? 'garantia_inst' then
    if coalesce(p ->> 'garantia_inst', '') !~ '^\d{1,4}$' or (p ->> 'garantia_inst')::int > 3650 then raise exception 'A garantia da instalação vai de 0 a 3650 dias.'; end if;
    gi := (p ->> 'garantia_inst')::int;
  end if;
  if p ? 'garantia_serv' then
    if coalesce(p ->> 'garantia_serv', '') !~ '^\d{1,4}$' or (p ->> 'garantia_serv')::int > 3650 then raise exception 'A garantia dos outros serviços vai de 0 a 3650 dias.'; end if;
    gs := (p ->> 'garantia_serv')::int;
  end if;
  insert into public.ans_rf_config as c (espaco, aviso_dias, motivos, limpeza_meses, garantia_inst, garantia_serv, por)
    values (p_espaco, coalesce(d, 30), coalesce(m, '[]'), coalesce(lm, 6), coalesce(gi, 90), coalesce(gs, 90), auth.uid())
    on conflict (espaco) do update set aviso_dias = coalesce(d, c.aviso_dias), motivos = coalesce(m, c.motivos), limpeza_meses = coalesce(lm, c.limpeza_meses),
      garantia_inst = coalesce(gi, c.garantia_inst), garantia_serv = coalesce(gs, c.garantia_serv), por = auth.uid(), atualizado = now();
  return public.ans_rf_config(p_espaco);
end $$;

-- ------------------------------------------------------------ 2) lembrete de limpeza do cliente avulso
create table if not exists public.ans_rf_limpezas (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  unidade_id uuid references public.ans_unidades(id) on delete set null,
  cliente_id uuid not null references public.ans_clientes(id) on delete cascade,
  equipamento_id uuid references public.ans_equipamentos(id) on delete cascade,
  aparelho text check (char_length(aparelho) <= 160),
  pedido_id uuid references public.ans_pedidos(id) on delete set null,
  servico text not null check (servico in ('limpeza','instalacao')),
  feito date not null, vence date not null,
  lembrado_em timestamptz, lembrado_por uuid, vezes int not null default 0,
  fechado text check (fechado in ('feito','desistiu')), fechado_em timestamptz, fechado_por uuid,
  criado timestamptz not null default now());
create index if not exists ans_rf_limpezas_v on public.ans_rf_limpezas (espaco, vence) where fechado is null;
create index if not exists ans_rf_limpezas_c on public.ans_rf_limpezas (cliente_id);
alter table public.ans_rf_limpezas enable row level security;
revoke all on public.ans_rf_limpezas from public, anon, authenticated;

-- "limpeza" (limpeza, higienização) ou "instalacao" (instalação, mas não desinstalação); senão nada
create or replace function ans_privado.rf_tipo_avulso(t text) returns text language sql immutable set search_path = '' as $$
  select case when coalesce(t, '') ~* '(limpeza|higieniza)' then 'limpeza' when coalesce(t, '') ~* 'instala' and coalesce(t, '') !~* 'desinstala' then 'instalacao' end $$;
revoke all on function ans_privado.rf_tipo_avulso(text) from public, anon;

-- marca a próxima limpeza: fecha a anterior do mesmo cliente e aparelho; uma mais nova que esta não é trocada
create or replace function ans_privado.rf_marca_limpeza(e uuid, u uuid, c uuid, eq uuid, ap text, p uuid, s text, f date) returns uuid language plpgsql security definer set search_path = '' as $$
declare m int; r uuid; a text := nullif(left(btrim(coalesce(ap, '')), 160), '');
begin
  if s not in ('limpeza','instalacao') or f is null then return null; end if;
  select coalesce((select x.limpeza_meses from public.ans_rf_config x where x.espaco = e), 6) into m;
  -- já tem uma mais nova (aberta, feita ou que o cliente recusou): o que chega é mais velho e não muda nada
  if exists (select 1 from public.ans_rf_limpezas l where l.espaco = e and l.cliente_id = c and l.feito > f
      and (l.equipamento_id = eq or (eq is null and l.equipamento_id is null and lower(coalesce(l.aparelho, '')) = lower(coalesce(a, ''))))) then return null; end if;
  update public.ans_rf_limpezas l set fechado = 'feito', fechado_em = now(), fechado_por = auth.uid()
    where l.espaco = e and l.cliente_id = c and l.fechado is null
      and (l.equipamento_id = eq or (eq is null and l.equipamento_id is null and lower(coalesce(l.aparelho, '')) = lower(coalesce(a, ''))));
  insert into public.ans_rf_limpezas (espaco, unidade_id, cliente_id, equipamento_id, aparelho, pedido_id, servico, feito, vence)
    values (e, u, c, eq, case when eq is null then a end, p, s, f, (f + make_interval(months => m))::date) returning id into r;
  return r;
end $$;
revoke all on function ans_privado.rf_marca_limpeza(uuid, uuid, uuid, uuid, text, uuid, text, date) from public, anon;

-- pedido avulso (sem contrato) de limpeza ou instalação entregue, na empresa do ramo refrigeração
create or replace function ans_privado.rf5_concluiu() returns trigger language plpgsql security definer set search_path = '' as $$
declare s text; eq uuid; its text;
begin
  if new.cliente_id is null or new.contrato_id is not null or new.tipo <> 'servico' then return null; end if;
  if not exists (select 1 from public.ans_perfil f where f.espaco = new.espaco and f.ramo = 'refrigeracao') then return null; end if;
  select string_agg(i.descricao, ' ') into its from public.ans_pedido_itens i where i.pedido_id = new.id;
  s := coalesce(ans_privado.rf_tipo_avulso(new.titulo), ans_privado.rf_tipo_avulso(its));
  if s is null then return null; end if;
  if nullif(btrim(coalesce(new.objeto, '')), '') is not null then
    select x.id into eq from public.ans_equipamentos x where x.espaco = new.espaco and x.cliente_id = new.cliente_id and x.desativado is null and lower(x.nome) = lower(btrim(new.objeto)) order by x.criado limit 1;
  end if;
  perform ans_privado.rf_marca_limpeza(new.espaco, new.unidade_id, new.cliente_id, eq, new.objeto, new.id, s, coalesce((new.concluido_em at time zone 'America/Sao_Paulo')::date, ans_privado.hoje()));
  return null;
end $$;
revoke all on function ans_privado.rf5_concluiu() from public, anon;
drop trigger if exists rf5_limpeza on public.ans_pedidos;
create trigger rf5_limpeza after update of etapa on public.ans_pedidos for each row when (new.etapa = 'concluido' and old.etapa is distinct from 'concluido') execute function ans_privado.rf5_concluiu();

-- limpezas vencendo (e as já vencidas) até p_dias à frente. Quem cuida dos clientes vê; o técnico não
create or replace function public.ans_rf_limpezas(p_espaco uuid, p_dias int default 30) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje();
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'vertudo') then raise exception 'O seu cargo não permite ver esta lista.'; end if;
  return jsonb_build_object('hoje', h, 'meses', coalesce((select c.limpeza_meses from public.ans_rf_config c where c.espaco = p_espaco), 6),
    'lista', coalesce((select jsonb_agg(z order by z.vence, z.cliente) from (
      select l.id, l.cliente_id, c.nome cliente, c.telefone, l.equipamento_id, coalesce(e.nome, l.aparelho) aparelho, l.servico, l.feito, l.vence, l.vence - h dias,
        l.pedido_id, p.numero, l.lembrado_em, ans_privado.rf_nome(l.espaco, l.lembrado_por) lembrado_por, l.vezes,
        (select a.id from public.ans_pedidos a where a.espaco = l.espaco and a.cliente_id = l.cliente_id and a.etapa in ('orcamento','fila','fazendo','pronto')
          and ans_privado.rf_tipo_avulso(a.titulo) = 'limpeza' order by a.criado desc limit 1) aberto
      from public.ans_rf_limpezas l join public.ans_clientes c on c.id = l.cliente_id
        left join public.ans_equipamentos e on e.id = l.equipamento_id left join public.ans_pedidos p on p.id = l.pedido_id
      where l.espaco = p_espaco and l.fechado is null and l.vence <= h + least(greatest(coalesce(p_dias, 30), 0), 365)
        and (l.unidade_id is null or ans_privado.na_unidade(p_espaco, l.unidade_id)) and (e.id is null or e.desativado is null)
      order by l.vence limit 400) z), '[]'));
end $$;

-- p: {acao: 'lembrei' | 'adiar' (com data) | 'desistiu'}
create or replace function public.ans_rf_limpeza_acao(p_id uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.ans_rf_limpezas; a text := coalesce(p ->> 'acao', ''); dt date;
begin
  select * into l from public.ans_rf_limpezas where id = p_id for update;
  if not found or not nexo_privado.sou_membro(l.espaco) or not ans_privado.pode(l.espaco, 'vertudo') or (l.unidade_id is not null and not ans_privado.na_unidade(l.espaco, l.unidade_id)) then raise exception 'Lembrete não encontrado.'; end if;
  perform ans_privado.exige(l.espaco, 'vertudo');
  if l.fechado is not null then raise exception 'Este lembrete já foi encerrado.'; end if;
  if a = 'lembrei' then update public.ans_rf_limpezas set lembrado_em = now(), lembrado_por = auth.uid(), vezes = vezes + 1 where id = l.id;
  elsif a = 'adiar' then
    if coalesce(p ->> 'data', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Escolha a nova data.'; end if;
    dt := (p ->> 'data')::date;
    if dt < ans_privado.hoje() or dt > ans_privado.hoje() + 400 then raise exception 'A nova data vai de hoje até 13 meses à frente.'; end if;
    update public.ans_rf_limpezas set vence = dt where id = l.id;
  elsif a = 'desistiu' then update public.ans_rf_limpezas set fechado = 'desistiu', fechado_em = now(), fechado_por = auth.uid() where id = l.id;
  else raise exception 'Ação inválida.'; end if;
  return (select jsonb_build_object('id', x.id, 'vence', x.vence, 'lembrado_em', x.lembrado_em, 'vezes', x.vezes, 'fechado', x.fechado) from public.ans_rf_limpezas x where x.id = l.id);
end $$;

-- ------------------------------------------------------------ 3) material lançado pelo técnico na OS, com quantidade quebrada
-- p_itens: [{item_id, qtd}] (até 30). Só produto ativo do cadastro; preço e custo do cadastro; o mesmo item soma na linha que já existe
create or replace function public.ans_rf_material(p_pedido uuid, p_itens jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); x jsonb; it public.ans_itens; q numeric; s numeric; n int := 0; txt text := ''; li uuid;
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if v.etapa not in ('fila','fazendo','pronto') then raise exception 'Pedido %: só dá para lançar material com o serviço aberto.', v.numero; end if;
  if not (ans_privado.pode(v.espaco, 'vender') or v.responsavel = auth.uid()) then raise exception 'Só quem faz o serviço ou quem vende lança material.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Escolha o material e a quantidade.'; end if;
  if jsonb_array_length(p_itens) > 30 then raise exception 'Lance até 30 materiais de uma vez.'; end if;
  for x in select * from jsonb_array_elements(p_itens) loop
    if jsonb_typeof(x) <> 'object' or coalesce(x ->> 'item_id', '') !~ '^[0-9a-f-]{36}$' then raise exception 'Material inválido.'; end if;
    select * into it from public.ans_itens i where i.id = (x ->> 'item_id')::uuid and i.espaco = v.espaco and i.ativo and i.tipo = 'produto';
    if it.id is null then raise exception 'Escolha um material do cadastro.'; end if;
    if coalesce(x ->> 'qtd', '') !~ '^\d{1,4}(\.\d{1,3})?$' then raise exception 'Confira a quantidade de % (até 3 casas depois da vírgula).', it.nome; end if;
    q := (x ->> 'qtd')::numeric;
    if q <= 0 then raise exception 'Confira a quantidade de %.', it.nome; end if;
    select pi.id into li from public.ans_pedido_itens pi where pi.pedido_id = v.id and pi.item_id = it.id and pi.un is null order by pi.ordem limit 1;
    if li is not null then update public.ans_pedido_itens set qtd = qtd + q where id = li;
    else insert into public.ans_pedido_itens (espaco, pedido_id, item_id, ordem, descricao, qtd, preco, custo)
      values (v.espaco, v.id, it.id, coalesce((select max(ordem) + 1 from public.ans_pedido_itens where pedido_id = v.id), 0), left(it.nome, 200), q, it.preco, it.custo); end if;
    n := n + 1; txt := txt || case when n > 1 then ', ' else '' end || replace(trim_scale(q)::text, '.', ',') || ' ' || coalesce(nullif(it.unidade, ''), 'un') || ' de ' || it.nome;
  end loop;
  select coalesce(sum(round(qtd * preco, 2)), 0) into s from public.ans_pedido_itens where pedido_id = v.id;
  update public.ans_pedidos set subtotal = s, desconto = least(desconto, s), total = s - least(desconto, s) where id = v.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Material lançado por ' || coalesce(ans_privado.rf_nome(v.espaco, auth.uid()), 'alguém da equipe') || ': ' || txt || '.', 2000));
  return (select jsonb_build_object('subtotal', p2.subtotal, 'total', p2.total, 'itens', n) from public.ans_pedidos p2 where p2.id = v.id);
end $$;

-- ------------------------------------------------------------ 4) assinaturas do cliente nas visitas do contrato (a última de cada visita)
create or replace function public.ans_rf_assinaturas(p_contrato uuid, p_de date, p_ate date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k public.ans_contratos;
begin
  select * into k from public.ans_contratos where id = p_contrato;
  if not found or not nexo_privado.sou_membro(k.espaco) or not ans_privado.pode(k.espaco, 'vertudo') or not ans_privado.na_unidade(k.espaco, k.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 400 then raise exception 'Confira o período do relatório.'; end if;
  return coalesce((select jsonb_agg(z order by z.quando) from (
    select distinct on (p.id) p.id pedido, p.numero, coalesce(p.concluido_em, p.agendado, p.criado) quando, substr(f.legenda, 15) nome, f.foto, f.criado em
    from public.ans_pedidos p join public.ans_fotos f on f.pedido_id = p.id and f.legenda like 'Assinatura de %'
    where p.contrato_id = k.id and p.etapa <> 'cancelado'
      and (coalesce(p.concluido_em, p.agendado, p.criado) at time zone 'America/Sao_Paulo')::date between p_de and p_ate
    order by p.id, f.criado desc limit 40) z), '[]');
end $$;

-- ------------------------------------------------------------ 5) histórico de antes do Anshar
create table if not exists public.ans_rf_hist_antigo (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  cliente_id uuid not null references public.ans_clientes(id) on delete cascade,
  equipamento_id uuid references public.ans_equipamentos(id) on delete cascade,
  data date not null, servico text not null check (char_length(servico) between 1 and 200),
  tecnico text check (char_length(tecnico) <= 80), valor numeric(12,2) check (valor >= 0), obs text check (char_length(obs) <= 500),
  por uuid, criado timestamptz not null default now());
create index if not exists ans_rf_hist_antigo_c on public.ans_rf_hist_antigo (cliente_id, data desc);
create index if not exists ans_rf_hist_antigo_e on public.ans_rf_hist_antigo (equipamento_id) where equipamento_id is not null;
alter table public.ans_rf_hist_antigo enable row level security;
revoke all on public.ans_rf_hist_antigo from public, anon, authenticated;

-- p_linhas: [{linha, nome, telefone, documento, aparelho, data (AAAA-MM-DD), servico, tecnico, valor, obs}], até 2000 por vez.
-- O cliente é achado pelo CPF/CNPJ, pelo telefone ou pelo nome (igual à importação de clientes); sem cadastro, entra novo.
-- O aparelho é achado pelo nome no cliente; sem cadastro, entra novo. A mesma linha (cliente, aparelho, data e serviço) não entra duas vezes.
-- A última limpeza ou instalação de cada aparelho já marca a próxima limpeza.
create or replace function public.ans_rf_importar_historico(p_espaco uuid, p_linhas jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l jsonb; n int; num int; cid uuid; eq uuid; v_nome text; fone text; doc text; ap text; sv text; dt date; vl numeric;
  c_novos int := 0; a_novos int := 0; ok int := 0; rep int := 0; npul int := 0; pul jsonb := '[]'; r record; toc jsonb := '[]';
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' then raise exception 'Planilha inválida.'; end if;
  if jsonb_array_length(p_linhas) > 2000 then raise exception 'Mande no máximo 2000 linhas por vez. Divida a planilha em partes.'; end if;
  for l, n in select v, o::int from jsonb_array_elements(p_linhas) with ordinality as x(v, o) loop
    num := case when jsonb_typeof(l -> 'linha') = 'number' then least(greatest((l ->> 'linha')::numeric, 0), 1000000)::int else n end;
    begin
      if jsonb_typeof(l) <> 'object' then raise exception 'linha ilegível'; end if;
      v_nome := ans_privado.imp_txt(l ->> 'nome', 120); fone := ans_privado.so_fone(l ->> 'telefone'); doc := ans_privado.so_doc(l ->> 'documento');
      ap := ans_privado.imp_txt(l ->> 'aparelho', 160); sv := ans_privado.imp_txt(l ->> 'servico', 200);
      if v_nome is null and fone is null and doc is null and sv is null then raise exception 'linha vazia'; end if;
      if sv is null then raise exception 'sem o serviço feito'; end if;
      if coalesce(l ->> 'data', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'data inválida (use 31/12/2025)'; end if;
      begin dt := (l ->> 'data')::date; exception when others then raise exception 'data inválida (use 31/12/2025)'; end;
      if dt < date '1990-01-01' or dt > ans_privado.hoje() then raise exception 'data fora do período (de 1990 até hoje)'; end if;
      vl := null;
      if nullif(btrim(coalesce(l ->> 'valor', '')), '') is not null then
        if (l ->> 'valor') !~ '^\d{1,9}(\.\d{1,2})?$' then raise exception 'valor inválido'; end if;
        vl := (l ->> 'valor')::numeric;
      end if;
      cid := null;
      if doc is not null then select c.id into cid from public.ans_clientes c where c.espaco = p_espaco and ans_privado.so_doc(c.documento) = doc order by c.criado limit 1; end if;
      if cid is null and fone is not null then select c.id into cid from public.ans_clientes c where c.espaco = p_espaco and ans_privado.so_fone(c.telefone) = fone order by c.criado limit 1; end if;
      if cid is null and v_nome is not null then select c.id into cid from public.ans_clientes c where c.espaco = p_espaco and lower(btrim(c.nome)) = lower(v_nome) order by c.criado limit 1; end if;
      if cid is null then
        if v_nome is null then raise exception 'sem o nome do cliente'; end if;
        insert into public.ans_clientes (espaco, nome, telefone, documento, origem) values (p_espaco, v_nome, ans_privado.imp_txt(l ->> 'telefone', 30), ans_privado.imp_txt(l ->> 'documento', 24), 'Planilha') returning id into cid;
        c_novos := c_novos + 1;
      end if;
      eq := null;
      if ap is not null then
        select e.id into eq from public.ans_equipamentos e where e.espaco = p_espaco and e.cliente_id = cid and lower(btrim(e.nome)) = lower(ap) order by (e.desativado is null) desc, e.criado limit 1;
        if eq is null then insert into public.ans_equipamentos (espaco, cliente_id, nome) values (p_espaco, cid, ap) returning id into eq; a_novos := a_novos + 1; end if;
      end if;
      if exists (select 1 from public.ans_rf_hist_antigo h where h.espaco = p_espaco and h.cliente_id = cid and h.equipamento_id is not distinct from eq and h.data = dt and lower(h.servico) = lower(sv)) then
        rep := rep + 1; continue;
      end if;
      insert into public.ans_rf_hist_antigo (espaco, cliente_id, equipamento_id, data, servico, tecnico, valor, obs, por)
        values (p_espaco, cid, eq, dt, sv, ans_privado.imp_txt(l ->> 'tecnico', 80), vl, ans_privado.imp_txt(l ->> 'obs', 500), auth.uid());
      ok := ok + 1;
      if ans_privado.rf_tipo_avulso(sv) is not null then toc := toc || jsonb_build_object('c', cid, 'e', eq); end if;
    exception when others then
      npul := npul + 1; if npul <= 300 then pul := pul || jsonb_build_object('linha', num, 'motivo', left(sqlerrm, 120)); end if;
    end;
  end loop;
  -- a última limpeza ou instalação de cada aparelho (ou do cliente, sem aparelho) marca a próxima limpeza
  for r in select distinct on (t.cliente_id, t.equipamento_id) t.cliente_id, t.equipamento_id, h.data, h.servico
      from (select distinct (y ->> 'c')::uuid cliente_id, nullif(y ->> 'e', '')::uuid equipamento_id from jsonb_array_elements(toc) y) t
      join public.ans_rf_hist_antigo h on h.espaco = p_espaco and h.cliente_id = t.cliente_id and h.equipamento_id is not distinct from t.equipamento_id and ans_privado.rf_tipo_avulso(h.servico) is not null
      order by t.cliente_id, t.equipamento_id, h.data desc loop
    perform ans_privado.rf_marca_limpeza(p_espaco, null, r.cliente_id, r.equipamento_id, null, null, ans_privado.rf_tipo_avulso(r.servico), r.data);
  end loop;
  return jsonb_build_object('entraram', ok, 'repetidos', rep, 'clientes', c_novos, 'aparelhos', a_novos, 'pulados', npul, 'motivos', pul);
end $$;

-- o histórico importado de um cliente (todos os aparelhos). O técnico vê o do cliente que ele está atendendo
create or replace function public.ans_rf_hist_antigo(p_cliente uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_clientes;
begin
  select * into c from public.ans_clientes where id = p_cliente;
  if not found or not nexo_privado.sou_membro(c.espaco) or not (ans_privado.pode(c.espaco, 'vertudo') or exists (select 1 from public.ans_pedidos p where p.espaco = c.espaco and p.cliente_id = c.id
    and p.responsavel = auth.uid() and p.etapa in ('fila','fazendo','pronto') and ans_privado.vejo_pedido(p.id))) then raise exception 'Cliente não encontrado.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'equipamento_id', h.equipamento_id, 'aparelho', e.nome, 'data', h.data, 'servico', h.servico, 'tecnico', h.tecnico, 'valor', h.valor, 'obs', h.obs) order by h.data desc)
    from (select * from public.ans_rf_hist_antigo x where x.cliente_id = c.id order by x.data desc limit 300) h left join public.ans_equipamentos e on e.id = h.equipamento_id), '[]');
end $$;

-- ------------------------------------------------------------ permissões
revoke all on function public.ans_rf_config(uuid) from public, anon;
revoke all on function public.ans_rf_config_salvar(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_limpezas(uuid, int) from public, anon;
revoke all on function public.ans_rf_limpeza_acao(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_material(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_assinaturas(uuid, date, date) from public, anon;
revoke all on function public.ans_rf_importar_historico(uuid, jsonb) from public, anon;
revoke all on function public.ans_rf_hist_antigo(uuid) from public, anon;
grant execute on function public.ans_rf_config(uuid) to authenticated;
grant execute on function public.ans_rf_config_salvar(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_limpezas(uuid, int) to authenticated;
grant execute on function public.ans_rf_limpeza_acao(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_material(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_assinaturas(uuid, date, date) to authenticated;
grant execute on function public.ans_rf_importar_historico(uuid, jsonb) to authenticated;
grant execute on function public.ans_rf_hist_antigo(uuid) to authenticated;
