-- Assistência técnica, parte 7: tempo em cada situação e fila de atrasadas, peça encomendada ligada à OS (e o destino dela se o cliente
-- desiste), defeito descoberto depois da compra de um usado, margem por aparelho, aparelho travado fora da venda, lista para apagar dados
-- antes de vender e teste por componente antes e depois do conserto.
-- Roda depois do 39. Pode rodar de novo sem erro.

-- ------------------------------------------------------------ colunas e tabelas
alter table public.ans_os_entrada add column if not exists situacao_desde timestamptz;
alter table public.ans_os_usados add column if not exists bloqueado boolean not null default false;
alter table public.ans_os_usados add column if not exists bloqueio_motivo text check (char_length(bloqueio_motivo) <= 200);
alter table public.ans_os_usados add column if not exists devolvido_em timestamptz;

create table if not exists public.ans_os_encomendas (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  item_id uuid references public.ans_itens(id) on delete set null,
  descricao text not null check (char_length(descricao) between 2 and 160), qtd int not null default 1 check (qtd between 1 and 99),
  fornecedor text check (char_length(fornecedor) <= 80), custo numeric(12,2) check (custo >= 0), previsao date,
  pedido_em date not null default (now() at time zone 'America/Sao_Paulo')::date, chegou_em timestamptz, no_estoque boolean not null default false,
  situacao text not null default 'encomendada' check (situacao in ('encomendada','chegou','estoque','devolvida','cancelada')),
  obs text check (char_length(obs) <= 300), por uuid default auth.uid(), em timestamptz not null default clock_timestamp(), decidido_por uuid, decidido_em timestamptz);
create index if not exists ans_os_encomendas_p on public.ans_os_encomendas (pedido_id);
create table if not exists public.ans_os_usado_defeitos (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  usado_id uuid not null references public.ans_os_usados(id) on delete cascade,
  descricao text not null check (char_length(descricao) between 3 and 300), decisao text not null check (decisao in ('devolver','abater','assumir')),
  valor numeric(12,2) not null default 0 check (valor >= 0), forma text check (forma in ('dinheiro','pix','credito')),
  lancamento_id uuid, por uuid default auth.uid(), em timestamptz not null default clock_timestamp());
create index if not exists ans_os_usado_defeitos_u on public.ans_os_usado_defeitos (usado_id);
create table if not exists public.ans_os_usado_limpeza (
  usado_id uuid primary key references public.ans_os_usados(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  itens jsonb not null default '[]' check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 10),
  por uuid, em timestamptz not null default clock_timestamp());
create table if not exists public.ans_os_testes (
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  momento text not null check (momento in ('antes','depois')),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  itens jsonb not null check (jsonb_typeof(itens) = 'object'),
  por uuid, em timestamptz not null default clock_timestamp(), primary key (pedido_id, momento));

-- o app lê as tabelas em ordem de id: estas não tinham a coluna (as quatro primeiras são do 37)
do $$ declare t text; begin
  foreach t in array array['os_conferencia','os_retirada_doc','os_abandono','os_retrabalho','os_testes'] loop
    execute format('alter table public.ans_%s add column if not exists id uuid not null default gen_random_uuid()', t);
  end loop;
end $$;

-- custo de peça e de aparelho só sai pelas funções (que escondem de quem não vê custo): sem leitura direta
do $$ declare t text; begin
  foreach t in array array['os_encomendas','os_usado_defeitos','os_usado_limpeza','os_testes'] loop
    execute format('alter table public.ans_%s enable row level security', t);
    execute format('revoke all on public.ans_%s from public, anon, authenticated', t);
  end loop;
end $$;
grant select on public.ans_os_testes to authenticated;
drop policy if exists le on public.ans_os_testes;
create policy le on public.ans_os_testes for select to authenticated using (exists (select 1 from public.ans_pedidos p where p.id = ans_os_testes.pedido_id));

create or replace function ans_privado.os7_loja(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(ans_privado.pode(e, 'vender'), false) or coalesce(ans_privado.pode(e, 'estoque'), false) or coalesce(ans_privado.pode(e, 'gestao'), false) $$;
create or replace function ans_privado.os7_custo(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(ans_privado.pode(e, 'gestao'), false) or (ans_privado.os7_loja(e) and coalesce(ans_privado.acao(e, 'custo'), false)) $$;

-- ------------------------------------------------------------ 1 há quanto tempo está na situação e o que está atrasado
create or replace function ans_privado.os7_desde() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.situacao is distinct from old.situacao then new.situacao_desde := clock_timestamp(); end if;
  return new;
end $$;
drop trigger if exists os7_desde on public.ans_os_entrada;
create trigger os7_desde before update of situacao on public.ans_os_entrada for each row execute function ans_privado.os7_desde();

create or replace function public.ans_os_fila(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(z) order by z.atraso desc, z.desde) from (
    select p.id pedido_id, p.numero, p.objeto, p.titulo, p.cliente_id, p.unidade_id, p.responsavel, p.prazo, p.etapa, p.total, f.situacao, f.fim,
      greatest(coalesce(p.etapa_desde, p.criado), coalesce(f.situacao_desde, p.criado)) desde,
      case when p.etapa <> 'pronto' and p.prazo < ans_privado.hoje() then ans_privado.hoje() - p.prazo else 0 end atraso,
      (select jsonb_build_object('peca', e.descricao, 'previsao', e.previsao, 'quantas', count(*) over ()) from public.ans_os_encomendas e where e.pedido_id = p.id and e.situacao = 'encomendada' order by e.previsao nulls last limit 1) encomenda
    from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id
    where f.espaco = p_espaco and p.etapa in ('orcamento','fila','fazendo','pronto') and ans_privado.vejo_pedido(p.id)) z), '[]');
end $$;

-- ------------------------------------------------------------ 2 peça encomendada ligada à OS
create or replace function public.ans_os_encomendas_de(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e uuid; vc boolean;
begin
  if p_pedido is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  select espaco into e from public.ans_pedidos where id = p_pedido; vc := ans_privado.os7_custo(e);
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'descricao', x.descricao, 'qtd', x.qtd, 'fornecedor', x.fornecedor, 'custo', case when vc then x.custo end,
    'previsao', x.previsao, 'pedido_em', x.pedido_em, 'chegou_em', x.chegou_em, 'situacao', x.situacao, 'obs', x.obs) order by x.em) from public.ans_os_encomendas x where x.pedido_id = p_pedido), '[]');
end $$;

create or replace function public.ans_os_encomendar(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); it uuid; d text; fo text; dt date; q int; c numeric; r uuid;
begin
  if not (coalesce(ans_privado.pode(v.espaco, 'mover'), false) or ans_privado.os7_loja(v.espaco)) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if not exists (select 1 from public.ans_os_entrada where pedido_id = v.id) then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  it := nullif(p ->> 'item_id', '')::uuid; d := btrim(coalesce(p ->> 'descricao', ''));
  if it is not null then
    select case when d = '' then nome else d end into d from public.ans_itens where id = it and espaco = v.espaco and tipo = 'produto';
    if not found then raise exception 'Peça não encontrada.'; end if;
  end if;
  if char_length(d) < 2 then raise exception 'Escreva qual peça foi encomendada.'; end if;
  fo := nullif(left(btrim(coalesce(p ->> 'fornecedor', '')), 80), ''); dt := nullif(p ->> 'previsao', '')::date;
  q := coalesce(nullif(p ->> 'qtd', '')::int, 1); c := case when ans_privado.os7_custo(v.espaco) then round(nullif(p ->> 'custo', '')::numeric, 2) end;
  if q < 1 or q > 99 or c < 0 then raise exception 'Confira a quantidade e o custo.'; end if;
  if dt < ans_privado.hoje() - 1 then raise exception 'A previsão de chegada já passou. Confira a data.'; end if;
  insert into public.ans_os_encomendas (espaco, pedido_id, item_id, descricao, qtd, fornecedor, custo, previsao) values (v.espaco, v.id, it, left(d, 160), q, fo, c, dt) returning id into r;
  -- OS aprovada: aparece também como "Aguardando peça"
  if v.etapa in ('fila','fazendo') and coalesce(ans_privado.pode(v.espaco, 'mover'), false) then
    perform public.ans_os_aguardar_peca(v.id, jsonb_build_object('peca', left(d, 160), 'fornecedor', fo, 'previsao', dt));
  else
    insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Peça encomendada: ' || d || coalesce(' (' || fo || ')', ''), 2000));
  end if;
  return r;
end $$;

-- não falta mais nenhuma encomenda: a OS volta para a fila
create or replace function ans_privado.os7_libera(p uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.ans_os_encomendas where pedido_id = p and situacao = 'encomendada') then
    update public.ans_os_entrada set situacao = null where pedido_id = p and situacao = 'peca';
  end if;
end $$;

create or replace function public.ans_os_encomenda_chegou(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os_encomendas; v public.ans_pedidos;
begin
  select * into x from public.ans_os_encomendas where id = p_id; if not found then raise exception 'Encomenda não encontrada.'; end if;
  v := ans_privado.trava_pedido(x.pedido_id);
  select * into x from public.ans_os_encomendas where id = p_id for update;
  if not (coalesce(ans_privado.pode(v.espaco, 'mover'), false) or ans_privado.os7_loja(v.espaco)) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if x.situacao <> 'encomendada' then raise exception 'Esta encomenda já foi resolvida.'; end if;
  -- peça do cadastro entra no estoque ao chegar (a baixa acontece na entrega da OS, como sempre)
  if x.item_id is not null and exists (select 1 from public.ans_itens where id = x.item_id and controla) then
    perform ans_privado.mexe_estoque(x.espaco, x.item_id, v.unidade_id, x.qtd, 'compra', left('Encomenda da OS ' || v.numero, 200), null);
    x.no_estoque := true;
  end if;
  update public.ans_os_encomendas set situacao = 'chegou', chegou_em = clock_timestamp(), no_estoque = x.no_estoque where id = x.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Chegou a peça encomendada: ' || x.descricao, 2000));
  perform ans_privado.os7_libera(v.id);
end $$;

-- o cliente desistiu: a peça fica no estoque da loja ou volta ao fornecedor
create or replace function public.ans_os_encomenda_desistiu(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os_encomendas; v public.ans_pedidos; d text := coalesce(p ->> 'destino', ''); o text := nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''); novo text; it uuid;
begin
  select * into x from public.ans_os_encomendas where id = p_id; if not found then raise exception 'Encomenda não encontrada.'; end if;
  v := ans_privado.trava_pedido(x.pedido_id);
  select * into x from public.ans_os_encomendas where id = p_id for update;
  if not ans_privado.os7_loja(v.espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if d not in ('estoque','fornecedor') then raise exception 'Escolha: a peça fica no estoque ou volta ao fornecedor.'; end if;
  if x.situacao not in ('encomendada','chegou') then raise exception 'Esta encomenda já foi resolvida.'; end if;
  it := x.item_id;
  if d = 'estoque' then
    if x.situacao <> 'chegou' then raise exception 'A peça ainda não chegou. Marque a chegada ou cancele com o fornecedor.'; end if;
    novo := 'estoque';
    if not x.no_estoque then
      if it is null then
        insert into public.ans_itens (espaco, tipo, nome, categoria, preco, custo, minimo, controla) values (x.espaco, 'produto', x.descricao, 'Peças', 0, coalesce(x.custo, 0), 0, true) returning id into it;
      end if;
      perform ans_privado.mexe_estoque(x.espaco, it, v.unidade_id, x.qtd, 'compra', left('Sobrou da OS ' || v.numero || ': cliente desistiu', 200), null);
    end if;
  else
    novo := case when x.situacao = 'chegou' then 'devolvida' else 'cancelada' end;
    if x.no_estoque then
      if coalesce((select s.qtd from public.ans_saldos s where s.item_id = it and s.unidade_id = v.unidade_id), 0) < x.qtd then raise exception 'A peça já saiu do estoque. Confira antes de devolver.'; end if;
      perform ans_privado.mexe_estoque(x.espaco, it, v.unidade_id, -x.qtd, 'devolucao', left('Devolvida ao fornecedor, OS ' || v.numero, 200), null);
    end if;
  end if;
  update public.ans_os_encomendas set situacao = novo, item_id = it, obs = o, decidido_por = auth.uid(), decidido_em = clock_timestamp() where id = x.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Cliente desistiu. ' || x.descricao || ': ' ||
    case novo when 'estoque' then 'ficou no estoque' when 'devolvida' then 'voltou ao fornecedor' else 'encomenda cancelada com o fornecedor' end || coalesce('. ' || o, ''), 2000));
  perform ans_privado.os7_libera(v.id);
end $$;

-- ------------------------------------------------------------ 4 teste por componente, antes e depois
create or replace function public.ans_os_teste_salvar(p_pedido uuid, p_momento text, p_itens jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); j jsonb;
begin
  if not (coalesce(ans_privado.pode(v.espaco, 'mover'), false) or coalesce(ans_privado.pode(v.espaco, 'vender'), false)) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if not exists (select 1 from public.ans_os_entrada where pedido_id = v.id) then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  if p_momento is null or p_momento not in ('antes','depois') then raise exception 'Diga se é o teste de antes ou de depois.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'object' then raise exception 'Dados inválidos.'; end if;
  select jsonb_object_agg(k, p_itens ->> k) into j from unnest(array['tela','toque','camera_frontal','camera_traseira','som','microfone','carga','botoes','rede','biometria']) k where p_itens ->> k in ('ok','defeito','nt');
  if j is null then raise exception 'Marque pelo menos um item do teste.'; end if;
  insert into public.ans_os_testes (pedido_id, momento, espaco, itens, por) values (v.id, p_momento, v.espaco, j, auth.uid())
    on conflict (pedido_id, momento) do update set itens = excluded.itens, por = excluded.por, em = clock_timestamp();
end $$;

-- ------------------------------------------------------------ 3 e 5 aparelho usado: trava, lista antes de vender, defeito depois da compra, margem
-- o que impede a venda deste item (null = pode vender ou não é seminovo)
create or replace function ans_privado.os7_impede(i uuid) returns text language sql stable security definer set search_path = '' as $$
  select case when x.devolvido_em is not null then 'foi devolvido a quem vendeu'
    when x.bloqueado then 'está travado ou bloqueado' || coalesce(' (' || x.bloqueio_motivo || ')', '')
    when not coalesce((select l.itens ?& array['contas','buscar','fabrica','chip','senha'] from public.ans_os_usado_limpeza l where l.usado_id = x.id), false) then 'falta completar a lista de apagar dados e remover a conta'
    end from public.ans_os_usados x where x.item_id = i $$;
create or replace function ans_privado.os7_trava_item() returns trigger language plpgsql security definer set search_path = '' as $$
declare m text;
begin
  if new.item_id is null then return new; end if;
  m := ans_privado.os7_impede(new.item_id);
  if m is not null then raise exception 'Não dá para vender %: o aparelho %.', (select nome from public.ans_itens where id = new.item_id), m; end if;
  return new;
end $$;
drop trigger if exists os7_usado on public.ans_pedido_itens;
create trigger os7_usado before insert or update of item_id on public.ans_pedido_itens for each row execute function ans_privado.os7_trava_item();
-- orçamento feito antes da trava: não conclui
create or replace function ans_privado.os7_trava_fim() returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select i.nome, ans_privado.os7_impede(i.id) m into r from public.ans_pedido_itens pi join public.ans_itens i on i.id = pi.item_id where pi.pedido_id = new.id and ans_privado.os7_impede(i.id) is not null limit 1;
  if found then raise exception 'Não dá para vender %: o aparelho %.', r.nome, r.m; end if;
  return new;
end $$;
drop trigger if exists os7_usado_fim on public.ans_pedidos;
create trigger os7_usado_fim before update of etapa on public.ans_pedidos for each row when (new.etapa = 'concluido' and old.etapa is distinct from 'concluido') execute function ans_privado.os7_trava_fim();

-- confere empresa, unidade e cargo de quem mexe num aparelho usado
create or replace function ans_privado.os7_usado(p_id uuid) returns public.ans_os_usados language plpgsql security definer set search_path = '' as $$
declare x public.ans_os_usados;
begin
  select * into x from public.ans_os_usados where id = p_id for update;
  if not found or not coalesce(nexo_privado.sou_membro(x.espaco), false) or not coalesce(ans_privado.na_unidade(x.espaco, x.unidade_id), false) then raise exception 'Aparelho não encontrado.'; end if;
  perform ans_privado.exige(x.espaco);
  if not ans_privado.os7_loja(x.espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  return x;
end $$;

-- troca a do 37: confere a unidade e não põe à venda aparelho travado ou devolvido
create or replace function public.ans_os_usado_situacao(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os_usados := ans_privado.os7_usado(p_id); s text := coalesce(p ->> 'situacao', ''); c numeric := round(coalesce(nullif(p ->> 'custo', '')::numeric, 0), 2); pv numeric := round(nullif(p ->> 'preco', '')::numeric, 2);
begin
  if s not in ('venda','reparo') then raise exception 'Escolha: em reparo ou à venda.'; end if;
  if c < 0 or (pv is not null and pv < 0) then raise exception 'Confira os valores.'; end if;
  if x.devolvido_em is not null then raise exception 'Este aparelho foi devolvido a quem vendeu.'; end if;
  if s = 'venda' and x.bloqueado then raise exception 'Aparelho travado ou bloqueado não vai para venda.'; end if;
  update public.ans_os_usados set situacao = s, reparo_obs = coalesce(nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''), reparo_obs) where id = x.id;
  if x.item_id is not null then update public.ans_itens set custo = custo + c, preco = coalesce(pv, preco) where id = x.item_id; end if;
end $$;

create or replace function public.ans_os_usado_bloqueio(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os_usados := ans_privado.os7_usado(p_id); b boolean := coalesce((p ->> 'bloqueado')::boolean, false); m text := nullif(left(btrim(coalesce(p ->> 'motivo', '')), 200), '');
begin
  if b and char_length(coalesce(m, '')) < 3 then raise exception 'Escreva o que está travado ou bloqueado.'; end if;
  update public.ans_os_usados set bloqueado = b, bloqueio_motivo = case when b then m end where id = x.id;
end $$;

create or replace function public.ans_os_usado_limpeza(p_id uuid, p_itens jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os_usados := ans_privado.os7_usado(p_id); j jsonb;
begin
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'Dados inválidos.'; end if;
  select coalesce(jsonb_agg(k), '[]') into j from unnest(array['contas','buscar','fabrica','chip','senha']) k where p_itens ? k;
  insert into public.ans_os_usado_limpeza (usado_id, espaco, itens, por) values (x.id, x.espaco, j, auth.uid())
    on conflict (usado_id) do update set itens = excluded.itens, por = excluded.por, em = clock_timestamp();
end $$;

create or replace function public.ans_os_usado_defeito(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_os_usados := ans_privado.os7_usado(p_id); d text := coalesce(p ->> 'decisao', ''); de text := btrim(coalesce(p ->> 'descricao', ''));
  fo text := coalesce(nullif(p ->> 'forma', ''), 'dinheiro'); val numeric := 0; ab numeric; u uuid; l uuid; nome text;
begin
  if char_length(de) < 3 then raise exception 'Escreva o defeito que apareceu.'; end if;
  if d not in ('devolver','abater','assumir') then raise exception 'Escolha: devolver ao vendedor, abater ou assumir.'; end if;
  if x.devolvido_em is not null then raise exception 'Este aparelho foi devolvido a quem vendeu.'; end if;
  if d <> 'assumir' then
    perform ans_privado.exige(x.espaco, 'gestao');
    select s.unidade_id into u from public.ans_saldos s where s.item_id = x.item_id and s.qtd > 0 and ans_privado.na_unidade(x.espaco, s.unidade_id) order by (s.unidade_id = x.unidade_id) desc limit 1;
    if u is null then raise exception 'Este aparelho já saiu do estoque. Só dá para anotar como assumido pela loja.'; end if;
    select coalesce(sum(valor), 0) into ab from public.ans_os_usado_defeitos where usado_id = x.id and decisao = 'abater';
    val := case when d = 'devolver' then x.valor - ab else round(nullif(p ->> 'valor', '')::numeric, 2) end;
    if d = 'abater' and (val is null or val <= 0 or val >= x.valor - ab) then raise exception 'O abatimento vai de R$ 0,01 até menos do que a loja pagou.'; end if;
    if fo not in ('dinheiro','pix','credito') then raise exception 'Escolha como o vendedor devolve o dinheiro.'; end if;
    select i.nome into nome from public.ans_itens i where i.id = x.item_id;
    if val > 0 and fo = 'credito' then
      if x.forma <> 'credito' or x.cliente_id is null then raise exception 'Esta compra não foi paga em crédito.'; end if;
      if coalesce((select sum(m.valor) from public.ans_credito_mov m where m.cliente_id = x.cliente_id), 0) < val then raise exception 'O cliente já usou o crédito. Escolha dinheiro ou Pix.'; end if;
      insert into public.ans_credito_mov (espaco, cliente_id, valor, motivo) values (x.espaco, x.cliente_id, -val, left('Defeito no aparelho comprado: ' || nome, 200));
    elsif val > 0 then
      insert into public.ans_lancamentos (espaco, unidade_id, tipo, favorecido, descricao, categoria, valor, vencimento, pago_em, forma, caixa_id, criado_por)
        values (x.espaco, u, 'entrada', left(x.vendedor_nome, 80), left(case d when 'devolver' then 'Devolução de aparelho usado: ' else 'Abatimento de aparelho usado: ' end || nome, 200), 'Compra de usados', val, ans_privado.hoje(), now(), fo, ans_privado.caixa(x.espaco, u, fo), auth.uid()) returning id into l;
    end if;
    if d = 'devolver' then
      perform ans_privado.mexe_estoque(x.espaco, x.item_id, u, -1, 'devolucao', left('Devolvido a quem vendeu: ' || de, 200), null);
      update public.ans_os_usados set devolvido_em = clock_timestamp() where id = x.id;
    else
      update public.ans_itens set custo = greatest(custo - val, 0) where id = x.item_id;
    end if;
  end if;
  insert into public.ans_os_usado_defeitos (espaco, usado_id, descricao, decisao, valor, forma, lancamento_id) values (x.espaco, x.id, left(de, 300), d, val, case when d <> 'assumir' then fo end, l);
end $$;

-- um por aparelho: trava, lista, defeitos e margem (custo e margem só para quem vê custo)
create or replace function public.ans_os_usado_resumo(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare vc boolean;
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) or not ans_privado.os7_loja(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  vc := ans_privado.os7_custo(p_espaco);
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'bloqueado', x.bloqueado, 'motivo', x.bloqueio_motivo, 'devolvido', x.devolvido_em is not null,
      'lista', coalesce((select l.itens from public.ans_os_usado_limpeza l where l.usado_id = x.id), '[]'),
      'impede', ans_privado.os7_impede(x.item_id), 'vendido', v.preco is not null,
      'defeitos', coalesce((select jsonb_agg(jsonb_build_object('descricao', d.descricao, 'decisao', d.decisao, 'valor', case when vc or d.decisao <> 'assumir' then d.valor end, 'em', d.em) order by d.em) from public.ans_os_usado_defeitos d where d.usado_id = x.id), '[]'),
      'margem', case when vc and x.devolvido_em is null and i.id is not null then jsonb_build_object('pago', x.valor - a.ab, 'reparos', i.custo - (x.valor - a.ab), 'custo', i.custo,
        'preco', coalesce(v.preco, i.preco), 'margem', coalesce(v.preco, i.preco) - i.custo) end) order by x.criado desc)
    from public.ans_os_usados x
    left join public.ans_itens i on i.id = x.item_id
    cross join lateral (select coalesce(sum(d.valor), 0) ab from public.ans_os_usado_defeitos d where d.usado_id = x.id and d.decisao = 'abater') a
    left join lateral (select round(pi.preco * (1 - coalesce(p.desconto / nullif(p.subtotal, 0), 0)), 2) preco from public.ans_pedido_itens pi join public.ans_pedidos p on p.id = pi.pedido_id
      where pi.item_id = x.item_id and p.etapa = 'concluido' order by p.concluido_em desc nulls last limit 1) v on true
    where x.espaco = p_espaco and ans_privado.na_unidade(x.espaco, x.unidade_id)), '[]');
end $$;

-- troca a do 37: a venda rápida também avisa por que o seminovo não sai
create or replace function public.ans_os_reservadas(p_espaco uuid, p_unidade uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  perform ans_privado.exige_unidade(p_espaco, p_unidade);
  return coalesce((select jsonb_agg(jsonb_build_object('item_id', y.item_id, 'aviso', ans_privado.os7_impede(y.item_id))) from public.ans_os_usados y where y.espaco = p_espaco and y.item_id is not null and ans_privado.os7_impede(y.item_id) is not null), '[]')
    || coalesce((select jsonb_agg(jsonb_build_object('item_id', x.item_id, 'reservado', x.reservado, 'fisico', x.fisico, 'livre', greatest(x.fisico - x.reservado, 0), 'os', to_jsonb(x.numeros)))
      from ans_privado.os6_reservadas(p_espaco, p_unidade) x), '[]')
    || coalesce((select jsonb_agg(jsonb_build_object('item_id', y.item_id, 'reparo', true)) from public.ans_os_usados y where y.espaco = p_espaco and y.situacao = 'reparo' and y.item_id is not null), '[]');
end $$;

-- ------------------------------------------------------------ permissões
do $$ declare f text; begin
  foreach f in array array['ans_os_fila(uuid)','ans_os_encomendas_de(uuid)','ans_os_encomendar(uuid, jsonb)','ans_os_encomenda_chegou(uuid)','ans_os_encomenda_desistiu(uuid, jsonb)','ans_os_teste_salvar(uuid, text, jsonb)',
    'ans_os_usado_situacao(uuid, jsonb)','ans_os_usado_bloqueio(uuid, jsonb)','ans_os_usado_limpeza(uuid, jsonb)','ans_os_usado_defeito(uuid, jsonb)','ans_os_usado_resumo(uuid)','ans_os_reservadas(uuid, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['os7_custo(uuid)','os7_loja(uuid)','os7_desde()','os7_libera(uuid)','os7_impede(uuid)','os7_trava_item()','os7_trava_fim()','os7_usado(uuid)'] loop
    execute format('revoke all on function ans_privado.%s from public, anon, authenticated', f);
  end loop;
end $$;
