-- Anshar · quarta parte: equipamentos, fornecedores, pedidos de compra, modelos, ausências, mural, baixa em lote e parcial, giro do estoque e painel do resultado. Rodar depois do 02.

alter table public.ans_clientes add column retorno date, add column retorno_nota text check (char_length(retorno_nota) <= 200), add column origem text check (char_length(origem) <= 40);
alter table public.ans_unidades add column endereco text check (char_length(endereco) <= 200), add column telefone text check (char_length(telefone) <= 30);
alter table public.ans_perfis add column meta numeric(12,2) not null default 0 check (meta >= 0);
alter table public.ans_config add column mensagens jsonb not null default '{}' check (jsonb_typeof(mensagens) = 'object' and char_length(mensagens::text) <= 8000), add column horario text check (char_length(horario) <= 120),
  add column taxa_debito numeric(5,2) not null default 0 check (taxa_debito between 0 and 30), add column taxa_credito numeric(5,2) not null default 0 check (taxa_credito between 0 and 30),
  add column multa numeric(5,2) not null default 0 check (multa between 0 and 10), add column juros numeric(5,2) not null default 0 check (juros between 0 and 10);
alter table public.ans_tarefas add column urgente boolean not null default false, add column obs text check (char_length(obs) <= 1000), add column lista jsonb not null default '[]' check (jsonb_typeof(lista) = 'array' and jsonb_array_length(lista) <= 40);
grant insert (urgente, obs, lista), update (urgente, obs, lista) on public.ans_tarefas to authenticated;

create table public.ans_equipamentos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, cliente_id uuid not null references public.ans_clientes(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 160), marca text check (char_length(marca) <= 80), serie text check (char_length(serie) <= 80), instalado date, revisar_meses int not null default 0 check (revisar_meses between 0 and 120), proxima date, obs text check (char_length(obs) <= 1000), criado timestamptz not null default now());
create index ans_equip_c on public.ans_equipamentos (cliente_id); create index ans_equip_e on public.ans_equipamentos (espaco, proxima);
create table public.ans_fornecedores (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, nome text not null check (char_length(btrim(nome)) between 1 and 80), telefone text check (char_length(telefone) <= 30), contato text check (char_length(contato) <= 80), email text check (char_length(email) <= 160),
  documento text check (char_length(documento) <= 24), prazo_dias int not null default 0 check (prazo_dias between 0 and 365), pagamento text check (char_length(pagamento) <= 80), obs text check (char_length(obs) <= 1000), criado timestamptz not null default now());
create unique index ans_fornec_nome on public.ans_fornecedores (espaco, lower(nome));
create table public.ans_compras (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id), numero int not null, fornecedor text check (char_length(fornecedor) <= 80),
  etapa text not null default 'aberta' check (etapa in ('aberta','enviada','chegou','cancelada')), previsto date, itens jsonb not null check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) between 1 and 200), obs text check (char_length(obs) <= 500), criado_por uuid default auth.uid(), criado timestamptz not null default now(), recebido_em timestamptz, unique (espaco, numero));
create index ans_compras_u on public.ans_compras (unidade_id);
create table public.ans_modelos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, nome text not null check (char_length(btrim(nome)) between 1 and 80), dados jsonb not null check (jsonb_typeof(dados) = 'object' and char_length(dados::text) <= 30000), criado_por uuid default auth.uid(), criado timestamptz not null default now());
create index ans_modelos_e on public.ans_modelos (espaco);
create table public.ans_ausencias (id uuid primary key default gen_random_uuid(), espaco uuid not null, usuario uuid not null, de date not null, ate date not null, motivo text not null default 'Folga' check (char_length(motivo) between 1 and 60), criado timestamptz not null default now(), check (ate >= de and ate - de <= 370),
  foreign key (espaco, usuario) references public.nexo_membros (espaco, usuario) on delete cascade);
create index ans_ausencias_e on public.ans_ausencias (espaco, ate); create index ans_ausencias_u on public.ans_ausencias (espaco, usuario);
create table public.ans_mural (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, texto text not null check (char_length(btrim(texto)) between 1 and 600), ate date, lidos uuid[] not null default '{}', criado_por uuid default auth.uid(), criado timestamptz not null default now());
create index ans_mural_e on public.ans_mural (espaco, criado desc);

do $$ declare t text; begin
  foreach t in array array['equipamentos','fornecedores','compras','modelos','ausencias','mural'] loop execute format('alter table public.ans_%s enable row level security', t); execute format('revoke all on public.ans_%s from anon, authenticated', t); execute format('grant select on public.ans_%s to authenticated', t); end loop;
  foreach t in array array['equipamentos','compras'] loop execute format('create trigger mesmo_espaco before insert or update on public.ans_%s for each row execute function ans_privado.mesmo_espaco()', t); end loop;
  foreach t in array array['compras','fornecedores'] loop execute format('create trigger anota after insert or update or delete on public.ans_%s for each row execute function ans_privado.anota()', t); end loop;
end $$;
grant delete, insert (espaco, cliente_id, nome, marca, serie, instalado, revisar_meses, proxima, obs), update (nome, marca, serie, instalado, revisar_meses, proxima, obs) on public.ans_equipamentos to authenticated;
grant delete, insert (espaco, nome, telefone, contato, email, documento, prazo_dias, pagamento, obs), update (nome, telefone, contato, email, documento, prazo_dias, pagamento, obs) on public.ans_fornecedores to authenticated;
grant delete, insert (espaco, nome, dados), update (nome, dados) on public.ans_modelos to authenticated;
grant delete, insert (espaco, usuario, de, ate, motivo) on public.ans_ausencias to authenticated;
grant delete, insert (espaco, texto, ate) on public.ans_mural to authenticated; -- quem leu só muda pela função

create policy le on public.ans_equipamentos for select to authenticated using (espaco in (select ans_privado.meus('vertudo')) or exists (select 1 from public.ans_pedidos p where p.cliente_id = ans_equipamentos.cliente_id and p.responsavel = (select auth.uid())));
create policy cria on public.ans_equipamentos for insert to authenticated with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'vertudo'));
create policy muda on public.ans_equipamentos for update to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'vertudo')) with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'vertudo'));
create policy apaga on public.ans_equipamentos for delete to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'vertudo'));
create policy le on public.ans_fornecedores for select to authenticated using (espaco in (select ans_privado.meus('estoque')) or espaco in (select ans_privado.meus('financeiro')));
create policy cria on public.ans_fornecedores for insert to authenticated with check (ans_privado.grava(espaco) and (ans_privado.pode(espaco, 'estoque') or ans_privado.pode(espaco, 'financeiro')));
create policy muda on public.ans_fornecedores for update to authenticated using (ans_privado.grava(espaco) and (ans_privado.pode(espaco, 'estoque') or ans_privado.pode(espaco, 'financeiro'))) with check (ans_privado.grava(espaco) and (ans_privado.pode(espaco, 'estoque') or ans_privado.pode(espaco, 'financeiro')));
create policy apaga on public.ans_fornecedores for delete to authenticated using (ans_privado.grava(espaco) and (ans_privado.pode(espaco, 'estoque') or ans_privado.pode(espaco, 'financeiro')));
create policy le on public.ans_compras for select to authenticated using (espaco in (select ans_privado.meus('estoque')) and unidade_id in (select ans_privado.minhas_unidades()));
create policy le on public.ans_modelos for select to authenticated using (espaco in (select ans_privado.meus('vender')));
create policy cria on public.ans_modelos for insert to authenticated with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'vender'));
create policy muda on public.ans_modelos for update to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'vender') and (criado_por = (select auth.uid()) or ans_privado.pode(espaco, 'gestao'))) with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'vender') and (criado_por = (select auth.uid()) or ans_privado.pode(espaco, 'gestao')));
create policy apaga on public.ans_modelos for delete to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'vender') and (criado_por = (select auth.uid()) or ans_privado.pode(espaco, 'gestao')));
create policy le on public.ans_ausencias for select to authenticated using (espaco in (select ans_privado.meus('membro')));
create policy cria on public.ans_ausencias for insert to authenticated with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'gestao') and ans_privado.tem(espaco, 'agenda'));
create policy apaga on public.ans_ausencias for delete to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'gestao'));
create policy le on public.ans_mural for select to authenticated using (espaco in (select ans_privado.meus('membro')));
create policy cria on public.ans_mural for insert to authenticated with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'gestao') and criado_por = (select auth.uid()));
create policy apaga on public.ans_mural for delete to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'gestao'));

-- serviço entregue no equipamento: a próxima revisão anda sozinha
create function ans_privado.revisou() returns trigger language plpgsql security definer set search_path = '' as $$ begin
  update public.ans_equipamentos set proxima = (ans_privado.hoje() + make_interval(months => revisar_meses))::date where espaco = new.espaco and cliente_id = new.cliente_id and revisar_meses > 0 and lower(nome) = lower(new.objeto); return null; end $$;
create trigger revisou after update of etapa on public.ans_pedidos for each row when (new.etapa = 'concluido' and old.etapa <> 'concluido' and new.objeto is not null and new.cliente_id is not null) execute function ans_privado.revisou();

-- listas pequenas, todas numa viagem só. Roda com a permissão de quem pergunta
create function public.ans_extras(p_espaco uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'equipamentos', coalesce((select jsonb_agg(to_jsonb(x) order by x.nome) from public.ans_equipamentos x where x.espaco = p_espaco), '[]'),
    'fornecedores', coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.nome)) from public.ans_fornecedores x where x.espaco = p_espaco), '[]'),
    'compras', coalesce((select jsonb_agg(to_jsonb(x) order by x.numero desc) from (select * from public.ans_compras c where c.espaco = p_espaco and (c.etapa in ('aberta','enviada') or c.criado > now() - interval '120 days') order by c.numero desc limit 300) x), '[]'),
    'modelos', coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.nome)) from public.ans_modelos x where x.espaco = p_espaco), '[]'),
    'ausencias', coalesce((select jsonb_agg(to_jsonb(x) order by x.de) from public.ans_ausencias x where x.espaco = p_espaco and x.ate >= current_date - 60), '[]'),
    'mural', coalesce((select jsonb_agg(to_jsonb(x) order by x.criado desc) from (select * from public.ans_mural m where m.espaco = p_espaco and (m.ate is null or m.ate >= current_date - 1) order by m.criado desc limit 30) x), '[]')) $$;
create function public.ans_ler_mural(p_aviso uuid) returns void language plpgsql security definer set search_path = '' as $$
declare e uuid; begin select espaco into e from public.ans_mural where id = p_aviso; if e is null or not nexo_privado.sou_membro(e) then raise exception 'Aviso não encontrado.'; end if;
  update public.ans_mural set lidos = lidos || auth.uid() where id = p_aviso and not (auth.uid() = any (lidos)); end $$;

-- pedido de compra
create function public.ans_salvar_compra(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.ans_compras; its jsonb; u uuid := nullif(p ->> 'unidade_id', '')::uuid; r uuid;
begin
  perform ans_privado.exige(p_espaco, 'estoque'); perform ans_privado.exige_plano(p_espaco, 'estoque');
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') not between 1 and 200 then raise exception 'Coloque pelo menos um produto.'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'itens') x where coalesce((x ->> 'qtd')::numeric, 0) <= 0 or coalesce(nullif(x ->> 'custo', '')::numeric, 0) < 0 or not exists (select 1 from public.ans_itens i where i.id = (x ->> 'item_id')::uuid and i.espaco = p_espaco and i.tipo = 'produto')) then raise exception 'Confira o produto e a quantidade de cada linha.'; end if;
  select jsonb_agg(jsonb_build_object('item_id', x ->> 'item_id', 'qtd', (x ->> 'qtd')::numeric, 'custo', round(coalesce(nullif(x ->> 'custo', '')::numeric, 0), 2))) into its from jsonb_array_elements(p -> 'itens') x;
  if nullif(p ->> 'id', '') is not null then
    select * into c from public.ans_compras where id = (p ->> 'id')::uuid and espaco = p_espaco for update; if not found then raise exception 'Pedido de compra não encontrado.'; end if;
    perform ans_privado.exige_unidade(p_espaco, c.unidade_id); if c.etapa not in ('aberta','enviada') then raise exception 'Este pedido de compra já foi encerrado.'; end if;
    update public.ans_compras set fornecedor = nullif(btrim(p ->> 'fornecedor'), ''), previsto = nullif(p ->> 'previsto', '')::date, obs = nullif(btrim(p ->> 'obs'), ''), itens = its where id = c.id; return c.id;
  end if;
  if u is null then raise exception 'Escolha a unidade.'; end if; perform ans_privado.exige_unidade(p_espaco, u);
  perform pg_advisory_xact_lock(hashtext('compra' || p_espaco::text));
  insert into public.ans_compras (espaco, unidade_id, numero, fornecedor, previsto, obs, itens) values (p_espaco, u, coalesce((select max(numero) from public.ans_compras where espaco = p_espaco), 0) + 1, nullif(btrim(p ->> 'fornecedor'), ''), nullif(p ->> 'previsto', '')::date, nullif(btrim(p ->> 'obs'), ''), its) returning id into r; return r;
end $$;
create function ans_privado.trava_compra(p uuid) returns public.ans_compras language plpgsql security definer set search_path = '' as $$
declare c public.ans_compras; begin select * into c from public.ans_compras where id = p for update; if not found or not nexo_privado.sou_membro(c.espaco) then raise exception 'Pedido de compra não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'estoque'); perform ans_privado.exige_unidade(c.espaco, c.unidade_id); if c.etapa not in ('aberta','enviada') then raise exception 'Este pedido de compra já foi encerrado.'; end if; return c; end $$;
create function public.ans_mudar_compra(p_compra uuid, p_etapa text) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_compras := ans_privado.trava_compra(p_compra); begin if p_etapa is null or p_etapa not in ('aberta','enviada','cancelada') then raise exception 'Etapa inválida.'; end if; update public.ans_compras set etapa = p_etapa where id = c.id; end $$;
-- chegou: entra no estoque o que veio de verdade e o pedido de compra fecha junto
create function public.ans_receber_compra(p_compra uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare c public.ans_compras := ans_privado.trava_compra(p_compra); n int;
begin
  n := public.ans_entrada(c.espaco, p || jsonb_build_object('tipo', 'compra', 'unidade_id', c.unidade_id, 'fornecedor', coalesce(nullif(btrim(p ->> 'fornecedor'), ''), c.fornecedor)));
  update public.ans_compras set etapa = 'chegou', recebido_em = now() where id = c.id; return n;
end $$;

-- vários pedidos para a mesma pessoa de uma vez
create function public.ans_atribuir(p_ids jsonb, p_responsavel uuid) returns int language plpgsql security definer set search_path = '' as $$
declare i uuid; v public.ans_pedidos; n int := 0;
begin
  if jsonb_typeof(p_ids) is distinct from 'array' or jsonb_array_length(p_ids) not between 1 and 200 then raise exception 'Escolha de 1 a 200 pedidos.'; end if;
  for i in select x::uuid from jsonb_array_elements_text(p_ids) x loop v := ans_privado.trava_pedido(i);
    if not ans_privado.pode(v.espaco, 'mover') or ans_privado.cargo(v.espaco) = 'tecnico' then raise exception 'O seu cargo não permite fazer isso.'; end if;
    if v.etapa not in ('concluido','cancelado') then update public.ans_pedidos set responsavel = p_responsavel where id = v.id; n := n + 1; end if;
  end loop; return n;
end $$;
-- contas: várias de uma vez, e recebimento de parte do valor
create function public.ans_baixar_lote(p_ids jsonb, p_forma text, p_unidade uuid default null) returns int language plpgsql security definer set search_path = '' as $$
declare i uuid; n int := 0; begin
  if jsonb_typeof(p_ids) is distinct from 'array' or jsonb_array_length(p_ids) not between 1 and 200 then raise exception 'Escolha de 1 a 200 contas.'; end if;
  for i in select distinct x::uuid from jsonb_array_elements_text(p_ids) x loop perform public.ans_baixar(i, p_forma, p_unidade); n := n + 1; end loop; return n; end $$;
create function public.ans_baixar_parte(p_lanc uuid, p_valor numeric, p_forma text, p_unidade uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare l public.ans_lancamentos; v numeric := round(p_valor, 2);
begin
  select * into l from public.ans_lancamentos where id = p_lanc for update; if not found or not nexo_privado.sou_membro(l.espaco) then raise exception 'Conta não encontrada.'; end if;
  perform ans_privado.exige(l.espaco, 'financeiro'); perform ans_privado.exige_unidade(l.espaco, l.unidade_id); if l.pago_em is not null then raise exception 'Esta conta já foi paga.'; end if;
  if v is null or v <= 0 or v >= l.valor then raise exception 'O valor precisa ser menor que o da conta.'; end if;
  update public.ans_lancamentos set valor = v where id = l.id;
  insert into public.ans_lancamentos (espaco, unidade_id, tipo, descricao, categoria, favorecido, valor, vencimento, pedido_id, cliente_id, criado_por) values (l.espaco, l.unidade_id, l.tipo, left(l.descricao, 190) || ' (resto)', l.categoria, l.favorecido, l.valor - v, l.vencimento, l.pedido_id, l.cliente_id, auth.uid());
  perform public.ans_baixar(l.id, p_forma, p_unidade);
end $$;

-- dois cadastros da mesma pessoa viram um só; tudo o que era do segundo passa para o primeiro
create function public.ans_unir_clientes(p_fica uuid, p_some uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.ans_clientes; b public.ans_clientes;
begin
  if p_fica is null or p_some is null or p_fica = p_some then raise exception 'Escolha dois clientes diferentes.'; end if;
  select * into a from public.ans_clientes where id = p_fica for update; select * into b from public.ans_clientes where id = p_some for update;
  if a.id is null or b.id is null or a.espaco <> b.espaco or not nexo_privado.sou_membro(a.espaco) then raise exception 'Cliente não encontrado.'; end if;
  perform ans_privado.exige(a.espaco, 'gestao'); if not ans_privado.na_unidade(a.espaco, null) then raise exception 'A sua conta não entra em todas as unidades.'; end if;
  update public.ans_pedidos set cliente_id = a.id where cliente_id = b.id; update public.ans_lancamentos set cliente_id = a.id where cliente_id = b.id; update public.ans_fixos set cliente_id = a.id where cliente_id = b.id;
  update public.ans_notas set cliente_id = a.id where cliente_id = b.id; update public.ans_equipamentos set cliente_id = a.id where cliente_id = b.id;
  update public.ans_clientes set telefone = coalesce(telefone, b.telefone), email = coalesce(email, b.email), documento = coalesce(documento, b.documento), endereco = coalesce(endereco, b.endereco), contato = coalesce(contato, b.contato), grupo = coalesce(grupo, b.grupo), aniversario = coalesce(aniversario, b.aniversario), origem = coalesce(origem, b.origem), retorno = coalesce(retorno, b.retorno), retorno_nota = coalesce(retorno_nota, b.retorno_nota), obs = nullif(left(concat_ws(E'\n', obs, b.obs), 2000), '') where id = a.id;
  delete from public.ans_clientes where id = b.id; insert into public.ans_apagados (espaco, tabela, registro) values (b.espaco, 'clientes', b.id);
end $$;

-- quanto cada produto sai: base da sugestão de compra, do produto parado e da curva ABC
create function public.ans_giro(p_espaco uuid, p_unidade uuid) returns table (id uuid, s30 numeric, s90 numeric, ultima date, vendeu numeric) language plpgsql stable security definer set search_path = '' as $$
begin
  if not ans_privado.na_unidade(p_espaco, p_unidade) or not (ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'financeiro')) then return; end if;
  return query with m as (select x.item_id, -sum(x.qtd) filter (where x.criado > now() - interval '30 days') a, -sum(x.qtd) b, max(x.criado) filter (where x.tipo = 'venda') u from public.ans_movimentos x where x.espaco = p_espaco and x.unidade_id = p_unidade and x.criado > now() - interval '90 days' and x.tipo in ('venda','devolucao') group by 1),
    v as (select pi.item_id, sum(case when p.subtotal > 0 then pi.qtd * pi.preco * p.total / p.subtotal else 0 end) t from public.ans_pedidos p join public.ans_pedido_itens pi on pi.pedido_id = p.id where p.espaco = p_espaco and p.unidade_id = p_unidade and p.etapa = 'concluido' and p.concluido_em > now() - interval '90 days' and pi.item_id is not null group by 1)
    select i.id, coalesce(m.a, 0), coalesce(m.b, 0), (m.u at time zone 'America/Sao_Paulo')::date, round(coalesce(v.t, 0), 2) from public.ans_itens i left join m on m.item_id = i.id left join v on v.item_id = i.id where i.espaco = p_espaco;
end $$;

-- o resto do resultado: formas, clientes, categorias, dias, doze meses, orçamentos, metas
create function public.ans_painel(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; m0 date := (date_trunc('month', p_fim::timestamp) - interval '11 months')::date; r jsonb;
begin
  if not ans_privado.pode(p_espaco, 'financeiro') then raise exception 'O seu cargo não permite fazer isso.'; end if; perform ans_privado.exige_plano(p_espaco, 'resultado');
  with un as (select u.id from public.ans_unidades u where u.espaco = p_espaco and ans_privado.na_unidade(p_espaco, u.id)), todas as (select ans_privado.na_unidade(p_espaco, null) ok),
  ano as (select p.*, (p.concluido_em at time zone 'America/Sao_Paulo')::date dia from public.ans_pedidos p where p.espaco = p_espaco and p.etapa = 'concluido' and p.concluido_em >= m0::timestamp at time zone 'America/Sao_Paulo' and p.concluido_em < f and p.unidade_id in (select id from un)),
  ped as (select * from ano where concluido_em >= i),
  lan as (select l.*, (l.pago_em at time zone 'America/Sao_Paulo')::date dia from public.ans_lancamentos l where l.espaco = p_espaco and l.pago_em >= m0::timestamp at time zone 'America/Sao_Paulo' and l.pago_em < f and (l.unidade_id in (select id from un) or (l.unidade_id is null and (select ok from todas)))),
  orc as (select * from public.ans_pedidos p where p.espaco = p_espaco and p.criado >= i and p.criado < f and p.unidade_id in (select id from un) and (p.etapa = 'orcamento' or p.resposta is not null)),
  vm as (select to_char(dia, 'YYYY-MM') mes, sum(total) v from ano group by 1),
  lm as (select to_char(dia, 'YYYY-MM') mes, sum(case when estorno_de is null and tipo = 'entrada' then valor when estorno_de is not null and tipo = 'saida' then -valor end) e, sum(case when estorno_de is null and tipo = 'saida' then valor when estorno_de is not null and tipo = 'entrada' then -valor end) s from lan group by 1)
  select jsonb_build_object(
    'formas', coalesce((select jsonb_agg(x order by x.valor desc) from (select forma nome, sum(case when tipo = 'entrada' then valor else -valor end) valor from lan where pago_em >= i and ((tipo = 'entrada' and estorno_de is null) or (tipo = 'saida' and estorno_de is not null)) group by 1) x), '[]'),
    'clientes', coalesce((select jsonb_agg(x) from (select cliente_id id, sum(total) venda, count(*) pedidos from ped where cliente_id is not null group by 1 order by 2 desc limit 10) x), '[]'),
    'categorias', coalesce((select jsonb_agg(x order by x.valor desc) from (select coalesce(it.categoria, 'Sem categoria') nome, round(sum(case when p.subtotal > 0 then pi.qtd * pi.preco * p.total / p.subtotal else 0 end), 2) valor from ped p join public.ans_pedido_itens pi on pi.pedido_id = p.id left join public.ans_itens it on it.id = pi.item_id group by 1) x), '[]'),
    'dias', coalesce((select jsonb_agg(x order by x.dia) from (select dia, sum(total) valor, count(*) pedidos from ped group by 1) x), '[]'),
    'meses', (select jsonb_agg(jsonb_build_object('mes', to_char(g, 'YYYY-MM'), 'vendeu', coalesce(vm.v, 0), 'entrou', coalesce(lm.e, 0), 'saiu', coalesce(lm.s, 0)) order by g) from generate_series(m0::timestamp, date_trunc('month', p_fim::timestamp), interval '1 month') g left join vm on vm.mes = to_char(g, 'YYYY-MM') left join lm on lm.mes = to_char(g, 'YYYY-MM')),
    'orcamentos', (select jsonb_build_object('abertos', count(*) filter (where etapa = 'orcamento' and resposta is null), 'valor_abertos', coalesce(sum(total) filter (where etapa = 'orcamento' and resposta is null), 0), 'aprovados', count(*) filter (where resposta = 'aceito'), 'valor_aprovados', coalesce(sum(total) filter (where resposta = 'aceito'), 0), 'recusados', count(*) filter (where resposta = 'recusado'), 'valor_recusados', coalesce(sum(total) filter (where resposta = 'recusado'), 0)) from orc),
    'descontos', coalesce((select sum(desconto) from ped), 0), 'novos', (select count(*) from public.ans_clientes c where c.espaco = p_espaco and c.criado >= i and c.criado < f),
    'origens', coalesce((select jsonb_agg(x order by x.valor desc) from (select coalesce(c.origem, 'Não informado') nome, sum(p.total) valor from ped p join public.ans_clientes c on c.id = p.cliente_id group by 1) x), '[]'),
    'metas', case when ans_privado.tem(p_espaco, 'meta') then coalesce((select jsonb_agg(jsonb_build_object('id', usuario, 'meta', meta)) from public.ans_perfis where espaco = p_espaco and meta > 0), '[]') else '[]'::jsonb end) into r;
  return r;
end $$;

-- a meta da pessoa entra no perfil
create or replace function public.ans_definir_perfil(p_espaco uuid, p_usuario uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare m public.nexo_membros; n text := btrim(coalesce(p ->> 'nome', ''));
begin
  perform ans_privado.exige(p_espaco, 'admin');
  select * into m from public.nexo_membros where espaco = p_espaco and usuario = p_usuario for update;
  if not found then raise exception 'Essa conta não está na equipe.'; end if;
  if p_usuario <> auth.uid() and m.papel = 'dono' then raise exception 'O perfil do administrador principal só ele muda.'; end if;
  if p_usuario <> auth.uid() and m.permissoes ->> 'ans_cargo' = 'admin' and not nexo_privado.sou_dono(p_espaco) then raise exception 'Só o administrador principal muda outro administrador.'; end if;
  if char_length(n) not between 1 and 60 then raise exception 'Escreva um nome de até 60 letras.'; end if;
  update public.nexo_membros set permissoes = coalesce(permissoes, '{}') || jsonb_build_object('ans_nome', n) where espaco = p_espaco and usuario = p_usuario;
  insert into public.ans_perfis (espaco, usuario, foto, funcao, telefone, comissao, meta) values (p_espaco, p_usuario, nullif(p ->> 'foto', ''), nullif(btrim(p ->> 'funcao'), ''), nullif(btrim(p ->> 'telefone'), ''), coalesce((p ->> 'comissao')::numeric, 0), coalesce((p ->> 'meta')::numeric, 0))
    on conflict (espaco, usuario) do update set foto = case when p ? 'foto' then excluded.foto else public.ans_perfis.foto end, funcao = excluded.funcao, telefone = excluded.telefone, comissao = case when p ? 'comissao' then excluded.comissao else public.ans_perfis.comissao end, meta = case when p ? 'meta' then excluded.meta else public.ans_perfis.meta end, atualizado = now();
end $$;
drop function public.ans_comissoes(uuid);
create function public.ans_comissoes(p_espaco uuid) returns table (usuario uuid, comissao numeric, meta numeric) language sql stable security definer set search_path = '' as $$ select f.usuario, f.comissao, f.meta from public.ans_perfis f where f.espaco = p_espaco and ans_privado.pode(p_espaco, 'admin') $$;
-- tarefa que se repete leva junto a lista, o texto e a urgência
create or replace function public.ans_concluir_tarefa(p_tarefa uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t public.ans_tarefas; h date := ans_privado.hoje(); px date;
begin
  select * into t from public.ans_tarefas where id = p_tarefa for update; if not found or not nexo_privado.sou_membro(t.espaco) then raise exception 'Tarefa não encontrada.'; end if;
  perform ans_privado.exige(t.espaco); if t.feita_em is not null then return; end if;
  update public.ans_tarefas set feita_em = now(), feita_por = auth.uid() where id = t.id;
  if t.repetir <> 'nao' then px := t.prazo; loop px := (px + case t.repetir when 'dia' then interval '1 day' when 'semana' then interval '7 days' else interval '1 month' end)::date; exit when px > h; end loop;
    insert into public.ans_tarefas (espaco, titulo, para, prazo, repetir, criado_por, urgente, obs, lista) values (t.espaco, t.titulo, t.para, px, t.repetir, t.criado_por, t.urgente, t.obs, (select coalesce(jsonb_agg(x || '{"ok":false}'), '[]') from jsonb_array_elements(t.lista) x)); end if;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where (ns.nspname = 'public' and p.proname in ('ans_extras','ans_ler_mural','ans_salvar_compra','ans_mudar_compra','ans_receber_compra','ans_atribuir','ans_baixar_lote','ans_baixar_parte','ans_unir_clientes','ans_giro','ans_painel','ans_definir_perfil','ans_comissoes','ans_concluir_tarefa')) or (ns.nspname = 'ans_privado' and p.proname in ('revisou','trava_compra')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s); if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
