-- Anshar nova · tabelas ans_*, regras por plano e funções. Só acrescenta: não mexe em nenhuma tabela existente.
create schema if not exists ans_privado;
revoke all on schema ans_privado from public;
grant usage on schema ans_privado to authenticated;

create table public.ans_config (
  espaco uuid primary key references public.nexo_espacos(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 120), telefone text check (char_length(telefone) <= 30), endereco text check (char_length(endereco) <= 200),
  ramo text check (char_length(ramo) <= 40), pix text check (char_length(pix) <= 140), recado text check (char_length(recado) <= 600),
  desconto_max numeric(5,2) not null default 10 check (desconto_max between 0 and 100), meta_mes numeric(12,2) not null default 0 check (meta_mes >= 0),
  validade_dias int not null default 7 check (validade_dias between 1 and 120), logo text check (char_length(logo) <= 90000 and logo ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'), prox_numero int not null default 1);
create table public.ans_unidades (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, nome text not null check (char_length(nome) between 1 and 80), ativa boolean not null default true, criado timestamptz not null default now());
create table public.ans_clientes (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 120), telefone text check (char_length(telefone) <= 30), email text check (char_length(email) <= 160), documento text check (char_length(documento) <= 24),
  endereco text check (char_length(endereco) <= 240), contato text check (char_length(contato) <= 120), grupo text check (char_length(grupo) <= 40), aniversario date, obs text check (char_length(obs) <= 2000), ativo boolean not null default true, criado timestamptz not null default now());
create table public.ans_itens (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, tipo text not null check (tipo in ('produto','servico')),
  nome text not null check (char_length(nome) between 1 and 160), codigo text check (char_length(codigo) <= 60), unidade text not null default 'un' check (char_length(unidade) <= 10), categoria text check (char_length(categoria) <= 40), fornecedor text check (char_length(fornecedor) <= 80), local text check (char_length(local) <= 40),
  preco numeric(12,2) not null default 0 check (preco >= 0), custo numeric(12,2) not null default 0 check (custo >= 0), minimo numeric(12,3) not null default 0 check (minimo >= 0),
  controla boolean not null default true, ativo boolean not null default true, criado timestamptz not null default now());
create table public.ans_saldos (espaco uuid not null references public.nexo_espacos(id) on delete cascade, item_id uuid not null references public.ans_itens(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id) on delete cascade, qtd numeric(14,3) not null default 0, primary key (item_id, unidade_id));
create table public.ans_pedidos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id),
  numero int not null, cliente_id uuid references public.ans_clientes(id), tipo text not null default 'servico' check (tipo in ('servico','entrega','balcao')),
  etapa text not null default 'orcamento' check (etapa in ('orcamento','fila','fazendo','pronto','concluido','cancelado')),
  titulo text not null check (char_length(titulo) between 1 and 160), descricao text check (char_length(descricao) <= 4000), endereco text check (char_length(endereco) <= 240),
  responsavel uuid, agendado timestamptz, prazo date, subtotal numeric(12,2) not null default 0, desconto numeric(12,2) not null default 0, total numeric(12,2) not null default 0, pago numeric(12,2) not null default 0,
  trava text check (trava = 'desconto'), token uuid not null default gen_random_uuid(), validade date, resposta text check (resposta in ('aceito','recusado')), resposta_em timestamptz, resposta_nome text,
  ref uuid, criado_por uuid, criado timestamptz not null default now(), concluido_em timestamptz, motivo text check (char_length(motivo) <= 300),
  objeto text check (char_length(objeto) <= 160), prioridade boolean not null default false, duracao int not null default 60 check (duracao between 15 and 1440), garantia_dias int check (garantia_dias between 0 and 3650),
  lista jsonb not null default '[]' check (jsonb_typeof(lista) = 'array' and jsonb_array_length(lista) <= 60), unique (espaco, numero), unique (token));
create unique index ans_pedidos_ref on public.ans_pedidos (espaco, ref) where ref is not null;
create index ans_pedidos_etapa on public.ans_pedidos (espaco, etapa, criado desc);
create index ans_pedidos_cliente on public.ans_pedidos (cliente_id);
create table public.ans_pedido_itens (id uuid primary key default gen_random_uuid(), espaco uuid not null, pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, item_id uuid references public.ans_itens(id),
  ordem int not null default 0, descricao text not null check (char_length(descricao) between 1 and 200), qtd numeric(12,3) not null check (qtd > 0), preco numeric(12,2) not null check (preco >= 0), custo numeric(12,2) not null default 0);
create index ans_pedido_itens_p on public.ans_pedido_itens (pedido_id);
create table public.ans_fixos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, tipo text not null check (tipo in ('entrada','saida')), cliente_id uuid references public.ans_clientes(id),
  descricao text not null check (char_length(descricao) between 1 and 160), categoria text check (char_length(categoria) <= 60), valor numeric(12,2) not null check (valor > 0), dia int not null check (dia between 1 and 28), inicio date not null default current_date, ativo boolean not null default true, criado timestamptz not null default now());
create table public.ans_caixas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id), aberto_em timestamptz not null default now(), aberto_por uuid, fundo numeric(12,2) not null default 0 check (fundo >= 0),
  fechado_em timestamptz, fechado_por uuid, contado numeric(12,2), esperado numeric(12,2), obs text check (char_length(obs) <= 300));
create unique index ans_caixa_aberto on public.ans_caixas (unidade_id) where fechado_em is null;
create table public.ans_lancamentos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, unidade_id uuid references public.ans_unidades(id), tipo text not null check (tipo in ('entrada','saida')),
  descricao text not null check (char_length(descricao) between 1 and 200), categoria text not null default 'Outros' check (char_length(categoria) <= 60), favorecido text check (char_length(favorecido) <= 80), valor numeric(12,2) not null check (valor > 0), vencimento date not null, pago_em timestamptz,
  forma text check (forma in ('dinheiro','pix','debito','credito','boleto','transferencia','outro')), pedido_id uuid references public.ans_pedidos(id), cliente_id uuid references public.ans_clientes(id), caixa_id uuid references public.ans_caixas(id),
  fixo_id uuid references public.ans_fixos(id) on delete set null, competencia date, estorno_de uuid references public.ans_lancamentos(id), criado_por uuid, criado timestamptz not null default now());
create unique index ans_lanc_fixo on public.ans_lancamentos (fixo_id, competencia) where fixo_id is not null;
create unique index ans_lanc_estorno on public.ans_lancamentos (estorno_de) where estorno_de is not null;
create index ans_lanc_venc on public.ans_lancamentos (espaco, vencimento);
create index ans_lanc_pedido on public.ans_lancamentos (pedido_id);
create index ans_lanc_caixa on public.ans_lancamentos (caixa_id);
create table public.ans_movimentos (id uuid primary key default gen_random_uuid(), espaco uuid not null, item_id uuid not null references public.ans_itens(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id), tipo text not null check (tipo in ('compra','venda','devolucao','ajuste','perda','transferencia')),
  qtd numeric(14,3) not null, motivo text check (char_length(motivo) <= 200), pedido_id uuid references public.ans_pedidos(id), criado_por uuid, criado timestamptz not null default now());
create index ans_mov_item on public.ans_movimentos (item_id, criado desc);
create table public.ans_tarefas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, titulo text not null check (char_length(titulo) between 1 and 200), para uuid, prazo date not null default current_date, repetir text not null default 'nao' check (repetir in ('nao','dia','semana','mes')), pedido_id uuid references public.ans_pedidos(id), feita_em timestamptz, feita_por uuid, criado_por uuid default auth.uid(), criado timestamptz not null default now());
create index ans_tarefas_p on public.ans_tarefas (espaco, prazo) where feita_em is null;
create table public.ans_historico (id bigint generated always as identity primary key, espaco uuid not null, tabela text not null, registro uuid, acao text not null, usuario uuid, antes jsonb, depois jsonb, criado timestamptz not null default now());
create index ans_hist on public.ans_historico (espaco, criado desc);

-- ------------------------------------------------------------ plano, cargo e permissão
create function ans_privado.plano(e uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select case when a.produto like 'a-sis-anshar-operacao%' then 'operacao' when a.produto like 'a-sis-anshar-equipe%' then 'equipe' else 'essencial' end
    from public.nexo_espacos s join public.nexo_assinaturas a on a.usuario = s.dono and a.app = 'anshar'
    where s.id = e and a.status in ('ativa','paga','teste','cancelada') order by (a.status in ('ativa','paga','teste')) desc, a.criado desc limit 1), 'essencial') $$;
create function ans_privado.limite(e uuid) returns int language sql stable security definer set search_path = '' as $$ select case ans_privado.plano(e) when 'operacao' then 20 when 'equipe' then 8 else 3 end $$;
create function ans_privado.tem(e uuid, rec text) returns boolean language sql stable security definer set search_path = '' as $$
  select case when rec in ('estoque','financeiro','fixos','resultado','agenda') then ans_privado.plano(e) in ('equipe','operacao')
              when rec in ('unidades','liberacao','cargos','historico','meta') then ans_privado.plano(e) = 'operacao' else false end $$;
create function ans_privado.cargo_de(papel text, p jsonb, e uuid) returns text language sql stable security definer set search_path = '' as $$
  select case when papel = 'dono' then 'dono' when p ->> 'ans_cargo' in ('admin','gerente') then p ->> 'ans_cargo'
    when p ->> 'ans_cargo' = 'tecnico' and ans_privado.tem(e, 'cargos') then 'tecnico' else 'equipe' end $$;
create function ans_privado.cargo(e uuid) returns text language sql stable security definer set search_path = '' as $$
  select ans_privado.cargo_de(m.papel, m.permissoes, e) from public.nexo_membros m where m.espaco = e and m.usuario = auth.uid() $$;
-- áreas liberadas. Administrador entra em todas; sem lista definida, vale só o básico (vendas e serviços)
create function ans_privado.areas_de(papel text, p jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when papel = 'dono' or p ->> 'ans_cargo' = 'admin' then '["vendas","servicos","estoque","financeiro"]'::jsonb
    when jsonb_typeof(p -> 'ans_areas') = 'array' then p -> 'ans_areas' else '["vendas","servicos"]'::jsonb end $$;
create function ans_privado.na_area(e uuid, a text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select ans_privado.areas_de(m.papel, m.permissoes) ? a from public.nexo_membros m where m.espaco = e and m.usuario = auth.uid()), false) $$;
-- unidades liberadas: sem lista, todas. Registro da empresa inteira (u nula) só para quem vê todas
create function ans_privado.na_unidade(e uuid, u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select m.papel = 'dono' or m.permissoes ->> 'ans_cargo' = 'admin' or jsonb_typeof(m.permissoes -> 'ans_unidades') is distinct from 'array' or coalesce(m.permissoes -> 'ans_unidades' ? u::text, false)
    from public.nexo_membros m where m.espaco = e and m.usuario = auth.uid()), false) $$;
create function ans_privado.pode(e uuid, rec text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(case rec when 'admin' then ans_privado.cargo(e) in ('dono','admin') when 'gestao' then ans_privado.cargo(e) in ('dono','admin','gerente')
    when 'financeiro' then ans_privado.na_area(e, 'financeiro') and ans_privado.cargo(e) <> 'tecnico' when 'estoque' then ans_privado.na_area(e, 'estoque') and ans_privado.cargo(e) <> 'tecnico'
    when 'vender' then ans_privado.na_area(e, 'vendas') and ans_privado.cargo(e) <> 'tecnico' when 'receber' then (ans_privado.na_area(e, 'vendas') or ans_privado.na_area(e, 'financeiro')) and ans_privado.cargo(e) <> 'tecnico'
    when 'mover' then ans_privado.na_area(e, 'vendas') or ans_privado.na_area(e, 'servicos') or ans_privado.cargo(e) = 'tecnico'
    when 'vertudo' then (ans_privado.na_area(e, 'vendas') or ans_privado.na_area(e, 'servicos') or ans_privado.na_area(e, 'financeiro')) and ans_privado.cargo(e) <> 'tecnico' else false end, false) $$;
-- grava quem está em dia e dentro do limite de pessoas do plano (dono primeiro, depois por ordem de entrada); quem passa do limite continua lendo
create function ans_privado.grava(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select nexo_privado.pode_escrever(e) and exists (select 1 from (select m.usuario, row_number() over (order by (m.papel = 'dono') desc, m.criado, m.usuario) n from public.nexo_membros m where m.espaco = e) x
    where x.usuario = auth.uid() and x.n <= ans_privado.limite(e)) $$;
create function ans_privado.exige(e uuid, rec text default null) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(e) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  if not ans_privado.grava(e) then raise exception 'Gravação parada: confira a mensalidade e o número de pessoas do plano. Ver e exportar continuam liberados.'; end if;
  if rec is not null and not ans_privado.pode(e, rec) then raise exception 'O seu cargo não permite fazer isso.'; end if;
end $$;
create function ans_privado.exige_unidade(e uuid, u uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin if not ans_privado.na_unidade(e, u) then raise exception 'A sua conta não tem acesso a esta unidade.'; end if; end $$;
create function ans_privado.exige_plano(e uuid, rec text) returns void language plpgsql stable security definer set search_path = '' as $$
begin if not ans_privado.tem(e, rec) then raise exception 'PLANO: esta função não está no seu plano.'; end if; end $$;
create function ans_privado.vejo_pedido(p uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ans_pedidos x where x.id = p and nexo_privado.sou_membro(x.espaco) and ans_privado.na_unidade(x.espaco, x.unidade_id) and (ans_privado.pode(x.espaco, 'vertudo') or x.responsavel = auth.uid())) $$;
create function ans_privado.hoje() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- vínculos sempre da mesma empresa
create function ans_privado.mesmo_espaco() returns trigger language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new); a text[]; ok boolean;
begin
  foreach a slice 1 in array array[['cliente_id','ans_clientes'],['item_id','ans_itens'],['unidade_id','ans_unidades'],['pedido_id','ans_pedidos'],['fixo_id','ans_fixos'],['caixa_id','ans_caixas']] loop
    if j ->> a[1] is not null then execute format('select exists (select 1 from public.%I where id = $1 and espaco = $2)', a[2]) into ok using (j ->> a[1])::uuid, new.espaco;
      if not ok then raise exception 'Vínculo inválido: registro de outra empresa.'; end if; end if;
  end loop;
  foreach a slice 1 in array array[['responsavel'],['para']] loop
    if j ->> a[1] is not null and not exists (select 1 from public.nexo_membros m where m.espaco = new.espaco and m.usuario = (j ->> a[1])::uuid) then raise exception 'Essa pessoa não está na equipe.'; end if;
  end loop;
  if tg_op = 'UPDATE' and new.espaco <> old.espaco then raise exception 'Não dá para trocar a empresa de um registro.'; end if;
  return new;
end $$;
create function ans_privado.anota() returns trigger language plpgsql security definer set search_path = '' as $$
declare n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end; o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end; a jsonb; d jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k.key, o -> k.key), jsonb_object_agg(k.key, k.value) into a, d from jsonb_each(n) k where k.value is distinct from o -> k.key and k.key not in ('prox_numero','token','atualizado','logo','lista');
    if d is null then return null; end if;
  else a := o; d := n; end if;
  insert into public.ans_historico (espaco, tabela, registro, acao, usuario, antes, depois) values (coalesce(n ->> 'espaco', o ->> 'espaco')::uuid, substr(tg_table_name, 5), coalesce(n ->> 'id', o ->> 'id')::uuid, lower(tg_op), auth.uid(), a, d);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['saldos','pedidos','pedido_itens','fixos','caixas','lancamentos','movimentos','tarefas'] loop execute format('create trigger mesmo_espaco before insert or update on public.ans_%s for each row execute function ans_privado.mesmo_espaco()', t); end loop;
  foreach t in array array['pedidos','lancamentos','itens','clientes','config','caixas','fixos'] loop execute format('create trigger anota after insert or update or delete on public.ans_%s for each row execute function ans_privado.anota()', t); end loop;
end $$;

-- ------------------------------------------------------------ segurança por linha
do $$ declare t text; begin
  foreach t in array array['config','unidades','clientes','itens','saldos','pedidos','pedido_itens','fixos','caixas','lancamentos','movimentos','tarefas','historico'] loop
    execute format('alter table public.ans_%s enable row level security', t);
    execute format('revoke all on public.ans_%s from anon, authenticated', t);
  end loop;
end $$;
grant select, update on public.ans_config to authenticated;
grant select, insert, update on public.ans_unidades, public.ans_clientes, public.ans_fixos to authenticated;
grant select, delete, insert (espaco, titulo, para, prazo, repetir, pedido_id), update (titulo, para, prazo, repetir, pedido_id) on public.ans_tarefas to authenticated;
grant insert, update on public.ans_itens to authenticated;
grant select (id, espaco, tipo, nome, codigo, unidade, preco, minimo, controla, ativo, criado) on public.ans_itens to authenticated; -- custo só por função
grant select (id, espaco, pedido_id, item_id, ordem, descricao, qtd, preco) on public.ans_pedido_itens to authenticated;
grant select (id, espaco, unidade_id, aberto_em, aberto_por, fundo, fechado_em, fechado_por, obs) on public.ans_caixas to authenticated; -- valor esperado só para a gestão
grant select on public.ans_saldos, public.ans_pedidos, public.ans_lancamentos, public.ans_movimentos, public.ans_historico to authenticated;

create policy le on public.ans_config for select to authenticated using (nexo_privado.sou_membro(espaco));
create policy muda on public.ans_config for update to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco,'admin')) with check (ans_privado.grava(espaco) and ans_privado.pode(espaco,'admin'));
create policy le on public.ans_unidades for select to authenticated using (nexo_privado.sou_membro(espaco) and ans_privado.na_unidade(espaco, id));
create policy cria on public.ans_unidades for insert to authenticated with check (ans_privado.grava(espaco) and ans_privado.pode(espaco,'admin') and ans_privado.tem(espaco,'unidades'));
create policy muda on public.ans_unidades for update to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco,'admin')) with check (ans_privado.grava(espaco) and ans_privado.pode(espaco,'admin'));
create policy le on public.ans_clientes for select to authenticated using (nexo_privado.sou_membro(espaco) and (ans_privado.pode(espaco,'vertudo') or exists (select 1 from public.ans_pedidos p where p.cliente_id = ans_clientes.id and p.responsavel = (select auth.uid()))));
create policy cria on public.ans_clientes for insert to authenticated with check (ans_privado.grava(espaco) and ans_privado.pode(espaco,'vertudo'));
create policy muda on public.ans_clientes for update to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco,'vertudo')) with check (ans_privado.grava(espaco) and ans_privado.pode(espaco,'vertudo'));
create policy le on public.ans_itens for select to authenticated using (nexo_privado.sou_membro(espaco));
create policy cria on public.ans_itens for insert to authenticated with check (ans_privado.grava(espaco) and ans_privado.pode(espaco,'estoque'));
create policy muda on public.ans_itens for update to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco,'estoque')) with check (ans_privado.grava(espaco) and ans_privado.pode(espaco,'estoque'));
create policy le on public.ans_saldos for select to authenticated using (nexo_privado.sou_membro(espaco) and ans_privado.na_unidade(espaco, unidade_id));
create policy le on public.ans_pedidos for select to authenticated using (nexo_privado.sou_membro(espaco) and ans_privado.na_unidade(espaco, unidade_id) and (ans_privado.pode(espaco,'vertudo') or responsavel = (select auth.uid())));
create policy le on public.ans_pedido_itens for select to authenticated using (ans_privado.vejo_pedido(pedido_id));
create policy le on public.ans_fixos for select to authenticated using (ans_privado.na_unidade(espaco, null) and ans_privado.pode(espaco,'financeiro'));
create policy cria on public.ans_fixos for insert to authenticated with check (ans_privado.grava(espaco) and ans_privado.na_unidade(espaco, null) and ans_privado.pode(espaco,'financeiro') and ans_privado.tem(espaco,'fixos'));
create policy muda on public.ans_fixos for update to authenticated using (ans_privado.na_unidade(espaco, null) and ans_privado.grava(espaco) and ans_privado.pode(espaco,'financeiro')) with check (ans_privado.grava(espaco) and ans_privado.pode(espaco,'financeiro'));
create policy le on public.ans_caixas for select to authenticated using (nexo_privado.sou_membro(espaco) and ans_privado.na_unidade(espaco, unidade_id) and ans_privado.pode(espaco,'receber'));
create policy le on public.ans_lancamentos for select to authenticated using (nexo_privado.sou_membro(espaco) and ans_privado.na_unidade(espaco, unidade_id) and ans_privado.pode(espaco,'financeiro'));
create policy le on public.ans_movimentos for select to authenticated using (nexo_privado.sou_membro(espaco) and ans_privado.na_unidade(espaco, unidade_id) and ans_privado.pode(espaco,'estoque'));
create policy tudo on public.ans_tarefas for select to authenticated using (nexo_privado.sou_membro(espaco));
create policy cria on public.ans_tarefas for insert to authenticated with check (ans_privado.grava(espaco));
create policy muda on public.ans_tarefas for update to authenticated using (ans_privado.grava(espaco)) with check (ans_privado.grava(espaco));
create policy apaga on public.ans_tarefas for delete to authenticated using (ans_privado.grava(espaco) and (criado_por = (select auth.uid()) or ans_privado.pode(espaco,'gestao')));
create policy le on public.ans_historico for select to authenticated using (ans_privado.pode(espaco,'admin') and ans_privado.tem(espaco,'historico'));

-- ------------------------------------------------------------ funções do app
create function public.ans_iniciar(p_espaco uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) or not exists (select 1 from public.nexo_espacos where id = p_espaco and app = 'anshar') then raise exception 'Você não tem acesso a esta empresa.'; end if;
  insert into public.ans_config (espaco, nome) select id, nome from public.nexo_espacos where id = p_espaco on conflict do nothing;
  if found then insert into public.ans_unidades (espaco, nome) values (p_espaco, 'Principal'); end if;
end $$;
create function public.ans_contexto(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  select jsonb_build_object('eu', auth.uid(), 'plano', ans_privado.plano(p_espaco), 'limite', ans_privado.limite(p_espaco), 'cargo', ans_privado.cargo(p_espaco), 'grava', ans_privado.grava(p_espaco),
    'areas', (select ans_privado.areas_de(m.papel, m.permissoes) from public.nexo_membros m where m.espaco = p_espaco and m.usuario = auth.uid()), 'todas_unidades', ans_privado.na_unidade(p_espaco, null),
    'convites', case when ans_privado.pode(p_espaco, 'admin') then coalesce((select jsonb_agg(jsonb_build_object('email', c.email, 'nome', c.permissoes ->> 'ans_nome', 'cargo', coalesce(c.permissoes ->> 'ans_cargo', 'equipe'), 'areas', ans_privado.areas_de('membro', c.permissoes), 'unidades', case when jsonb_typeof(c.permissoes -> 'ans_unidades') = 'array' then c.permissoes -> 'ans_unidades' end) order by c.criado) from public.nexo_convites c where c.espaco = p_espaco), '[]') end,
    'equipe', (select jsonb_agg(jsonb_build_object('id', m.usuario, 'nome', coalesce(nullif(m.permissoes ->> 'ans_nome', ''), split_part(m.email, '@', 1)), 'email', case when ans_privado.pode(p_espaco, 'admin') then m.email end,
      'cargo', ans_privado.cargo_de(m.papel, m.permissoes, p_espaco), 'areas', ans_privado.areas_de(m.papel, m.permissoes), 'unidades', case when m.papel <> 'dono' and jsonb_typeof(m.permissoes -> 'ans_unidades') = 'array' then m.permissoes -> 'ans_unidades' end) order by (m.papel = 'dono') desc, m.criado, m.usuario) from public.nexo_membros m where m.espaco = p_espaco)) into r;
  return r;
end $$;
-- confere e monta o acesso de uma conta: {nome, cargo, areas:[...], unidades:[...] ou nulo}
create function ans_privado.acesso(e uuid, a jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c text := coalesce(nullif(a ->> 'cargo', ''), 'equipe'); ar jsonb := coalesce(a -> 'areas', '[]'); un jsonb := a -> 'unidades'; n text := btrim(coalesce(a ->> 'nome', '')); r jsonb;
begin
  if char_length(n) not between 1 and 60 then raise exception 'Escreva um nome de até 60 letras.'; end if;
  if c not in ('admin','gerente','equipe','tecnico') then raise exception 'Cargo inválido.'; end if;
  if c = 'admin' and not nexo_privado.sou_dono(e) then raise exception 'Só o administrador principal cria outro administrador.'; end if;
  if c = 'tecnico' then perform ans_privado.exige_plano(e, 'cargos'); end if;
  r := jsonb_build_object('ans_nome', n, 'ans_cargo', c, 'ans_areas', null, 'ans_unidades', null);
  if c = 'admin' then return r; end if;
  if c = 'tecnico' then ar := '["servicos"]'; end if;
  if jsonb_typeof(ar) <> 'array' or jsonb_array_length(ar) = 0 then raise exception 'Escolha pelo menos uma área.'; end if;
  if exists (select 1 from jsonb_array_elements(ar) x where x #>> '{}' is null or x #>> '{}' not in ('vendas','servicos','estoque','financeiro')) then raise exception 'Área inválida.'; end if;
  r := r || jsonb_build_object('ans_areas', ar);
  if jsonb_typeof(un) = 'array' then
    perform ans_privado.exige_plano(e, 'unidades');
    if jsonb_array_length(un) = 0 then raise exception 'Escolha pelo menos uma unidade.'; end if;
    if exists (select 1 from jsonb_array_elements_text(un) x where not exists (select 1 from public.ans_unidades u where u.espaco = e and u.id::text = x)) then raise exception 'Unidade não encontrada.'; end if;
    r := r || jsonb_build_object('ans_unidades', un);
  end if;
  return r;
end $$;
create function public.ans_definir_pessoa(p_espaco uuid, p_usuario uuid, p_acesso jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare m public.nexo_membros; n text := btrim(coalesce(p_acesso ->> 'nome', ''));
begin
  perform ans_privado.exige(p_espaco, 'admin');
  select * into m from public.nexo_membros where espaco = p_espaco and usuario = p_usuario for update;
  if not found then raise exception 'Essa conta não está na equipe.'; end if;
  if m.papel = 'dono' then
    if p_usuario <> auth.uid() then raise exception 'A conta do administrador principal só ele muda.'; end if;
    if char_length(n) not between 1 and 60 then raise exception 'Escreva um nome de até 60 letras.'; end if;
    update public.nexo_membros set permissoes = coalesce(permissoes, '{}') || jsonb_build_object('ans_nome', n) where espaco = p_espaco and usuario = p_usuario; return;
  end if;
  if m.permissoes ->> 'ans_cargo' = 'admin' and not nexo_privado.sou_dono(p_espaco) then raise exception 'Só o administrador principal muda outro administrador.'; end if;
  update public.nexo_membros set permissoes = coalesce(permissoes, '{}') || ans_privado.acesso(p_espaco, p_acesso) where espaco = p_espaco and usuario = p_usuario;
end $$;
create function public.ans_criar_conta(p_espaco uuid, p_email text, p_acesso jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare m text := lower(btrim(coalesce(p_email, ''))); n int;
begin
  perform ans_privado.exige(p_espaco, 'admin');
  if m !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(m) > 160 then raise exception 'Confira o e-mail.'; end if;
  perform pg_advisory_xact_lock(hashtext(p_espaco::text));
  if exists (select 1 from public.nexo_membros where espaco = p_espaco and lower(email) = m) or exists (select 1 from public.nexo_convites where espaco = p_espaco and lower(email) = m) then raise exception 'Já existe uma conta com esse e-mail.'; end if;
  select (select count(*) from public.nexo_membros where espaco = p_espaco) + (select count(*) from public.nexo_convites where espaco = p_espaco) into n;
  if n >= ans_privado.limite(p_espaco) then raise exception 'O seu plano vai até % contas.', ans_privado.limite(p_espaco); end if;
  insert into public.nexo_convites (espaco, email, papel, permissoes) values (p_espaco, m, 'membro', ans_privado.acesso(p_espaco, p_acesso));
end $$;
create function public.ans_tirar_conta(p_espaco uuid, p_usuario uuid default null, p_email text default null) returns void language plpgsql security definer set search_path = '' as $$
declare m public.nexo_membros; c text;
begin
  if not ans_privado.pode(p_espaco, 'admin') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p_usuario is not null then
    select * into m from public.nexo_membros where espaco = p_espaco and usuario = p_usuario; if not found then raise exception 'Essa conta não está na equipe.'; end if;
    if m.papel = 'dono' or p_usuario = auth.uid() then raise exception 'Esta conta não pode ser tirada.'; end if;
    if m.permissoes ->> 'ans_cargo' = 'admin' and not nexo_privado.sou_dono(p_espaco) then raise exception 'Só o administrador principal tira outro administrador.'; end if;
    delete from public.nexo_membros where espaco = p_espaco and usuario = p_usuario;
  else
    select permissoes ->> 'ans_cargo' into c from public.nexo_convites where espaco = p_espaco and lower(email) = lower(p_email);
    if c = 'admin' and not nexo_privado.sou_dono(p_espaco) then raise exception 'Só o administrador principal tira outro administrador.'; end if;
    delete from public.nexo_convites where espaco = p_espaco and lower(email) = lower(p_email);
  end if;
end $$;

create function public.ans_salvar_pedido(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; it jsonb; sub numeric := 0; d numeric; tot numeric; aberto numeric; n int := 0; novo boolean; un uuid; cfg public.ans_config; mudou boolean; reb numeric := 0; ef numeric; va numeric := 0; vs numeric := 0;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if nullif(p ->> 'ref', '') is not null and nullif(p ->> 'id', '') is null then select * into v from public.ans_pedidos where espaco = p_espaco and ref = (p ->> 'ref')::uuid; if found then return v.id; end if; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') > 200 then raise exception 'Confira os itens do pedido.'; end if;
  for it in select * from jsonb_array_elements(p -> 'itens') loop
    if coalesce((it ->> 'qtd')::numeric, 0) <= 0 or coalesce((it ->> 'preco')::numeric, -1) < 0 then raise exception 'Confira quantidade e preço de cada item.'; end if;
    sub := sub + round((it ->> 'qtd')::numeric * (it ->> 'preco')::numeric, 2);
  end loop;
  d := round(coalesce((p ->> 'desconto')::numeric, 0), 2);
  if d < 0 or d > sub then raise exception 'O desconto não pode passar do valor dos itens.'; end if;
  tot := sub - d;
  -- baixar o preço do cadastro também é desconto: conta para o limite
  select coalesce(sum(greatest(i.preco - (x ->> 'preco')::numeric, 0) * (x ->> 'qtd')::numeric), 0) into reb from jsonb_array_elements(p -> 'itens') x join public.ans_itens i on i.id = nullif(x ->> 'item_id', '')::uuid and i.espaco = p_espaco;
  ef := case when sub + reb > 0 then (d + reb) * 100 / (sub + reb) else 0 end;
  select * into cfg from public.ans_config where espaco = p_espaco for update;
  novo := nullif(p ->> 'id', '') is null;
  if novo then
    un := coalesce(nullif(p ->> 'unidade_id', '')::uuid, (select id from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1));
    perform ans_privado.exige_unidade(p_espaco, un);
    update public.ans_config set prox_numero = prox_numero + 1 where espaco = p_espaco;
    insert into public.ans_pedidos (espaco, unidade_id, numero, titulo, tipo, etapa, criado_por, ref, validade)
      values (p_espaco, un, cfg.prox_numero, coalesce(nullif(btrim(p ->> 'titulo'), ''), 'Pedido'), coalesce(nullif(p ->> 'tipo', ''), 'servico'), case when p ->> 'etapa' = 'fila' then 'fila' else 'orcamento' end, auth.uid(), nullif(p ->> 'ref', '')::uuid, ans_privado.hoje() + cfg.validade_dias) returning * into v;
  else
    select * into v from public.ans_pedidos where id = (p ->> 'id')::uuid and espaco = p_espaco for update;
    if not found or not ans_privado.na_unidade(p_espaco, v.unidade_id) then raise exception 'Pedido não encontrado.'; end if;
    if v.etapa in ('concluido','cancelado') then raise exception 'Este pedido já foi encerrado. Reabra antes de mudar.'; end if;
    select coalesce(sum(valor), 0) into aberto from public.ans_lancamentos where pedido_id = v.id and tipo = 'entrada' and pago_em is null;
    if tot < v.pago + aberto then raise exception 'O total ficou menor que o já pago ou combinado a prazo.'; end if;
  end if;
  -- desconto que o pedido já tinha, medido do mesmo jeito: trocar item mantendo o total não escapa da liberação
  if not novo then select v.desconto + coalesce(sum(greatest(i.preco - x.preco, 0) * x.qtd), 0), v.subtotal + coalesce(sum(greatest(i.preco - x.preco, 0) * x.qtd), 0) into va, vs from public.ans_pedido_itens x left join public.ans_itens i on i.id = x.item_id and i.espaco = p_espaco where x.pedido_id = v.id; end if;
  mudou := not novo and tot <> v.total;
  delete from public.ans_pedido_itens where pedido_id = v.id;
  for it in select * from jsonb_array_elements(p -> 'itens') loop n := n + 1;
    insert into public.ans_pedido_itens (espaco, pedido_id, item_id, ordem, descricao, qtd, preco, custo) values (p_espaco, v.id, nullif(it ->> 'item_id', '')::uuid, n, coalesce(nullif(btrim(it ->> 'descricao'), ''), 'Item'), (it ->> 'qtd')::numeric, (it ->> 'preco')::numeric, coalesce((select i.custo from public.ans_itens i where i.id = nullif(it ->> 'item_id', '')::uuid and i.espaco = p_espaco), 0));
  end loop;
  update public.ans_pedidos set titulo = coalesce(nullif(btrim(p ->> 'titulo'), ''), 'Pedido'), tipo = coalesce(nullif(p ->> 'tipo', ''), tipo), cliente_id = nullif(p ->> 'cliente_id', '')::uuid, descricao = nullif(p ->> 'descricao', ''), endereco = nullif(p ->> 'endereco', ''),
    responsavel = nullif(p ->> 'responsavel', '')::uuid, agendado = nullif(p ->> 'agendado', '')::timestamptz, prazo = nullif(p ->> 'prazo', '')::date, subtotal = sub, desconto = d, total = tot,
    objeto = case when p ? 'objeto' then nullif(btrim(p ->> 'objeto'), '') else objeto end, prioridade = coalesce((p ->> 'prioridade')::boolean, prioridade), duracao = coalesce(nullif(p ->> 'duracao', '')::int, duracao), garantia_dias = case when p ? 'garantia_dias' then nullif(p ->> 'garantia_dias', '')::int else garantia_dias end,
    lista = case when jsonb_typeof(p -> 'lista') = 'array' then (select coalesce(jsonb_agg(jsonb_build_object('t', left(btrim(x ->> 't'), 160), 'ok', coalesce((x ->> 'ok')::boolean, false))), '[]') from jsonb_array_elements(p -> 'lista') x where btrim(coalesce(x ->> 't', '')) <> '') else lista end,
    resposta = case when mudou then null else resposta end, resposta_em = case when mudou then null else resposta_em end, resposta_nome = case when mudou then null else resposta_nome end,
    trava = case when ans_privado.tem(p_espaco, 'liberacao') and not ans_privado.pode(p_espaco, 'gestao') and ef > cfg.desconto_max and (novo or d > v.desconto or trava is not null or tot < v.total or d + reb > va or ef > va * 100 / nullif(vs, 0)) then 'desconto'
                 when ans_privado.pode(p_espaco, 'gestao') or ef <= cfg.desconto_max or not ans_privado.tem(p_espaco, 'liberacao') then null else trava end
    where id = v.id;
  return v.id;
end $$;

create function ans_privado.mexe_estoque(e uuid, i uuid, u uuid, q numeric, t text, m text, p uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ans_saldos (espaco, item_id, unidade_id, qtd) values (e, i, u, q) on conflict (item_id, unidade_id) do update set qtd = public.ans_saldos.qtd + excluded.qtd;
  insert into public.ans_movimentos (espaco, item_id, unidade_id, tipo, qtd, motivo, pedido_id, criado_por) values (e, i, u, t, q, m, p, auth.uid());
end $$;
create function public.ans_mover_pedido(p_pedido uuid, p_etapa text, p_motivo text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; r record;
begin
  select * into v from public.ans_pedidos where id = p_pedido for update;
  if not found or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  perform ans_privado.exige(v.espaco);
  if not ans_privado.pode(v.espaco, 'mover') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p_etapa not in ('orcamento','fila','fazendo','pronto','concluido','cancelado') or p_etapa is null then raise exception 'Etapa inválida.'; end if;
  if p_etapa = v.etapa then return; end if;
  if v.trava is not null and p_etapa <> 'cancelado' then raise exception 'O desconto deste pedido espera a liberação do gerente.'; end if;
  if ans_privado.cargo(v.espaco) = 'tecnico' and (p_etapa in ('orcamento','cancelado') or v.etapa in ('orcamento','concluido','cancelado')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa in ('concluido','cancelado') and not ans_privado.pode(v.espaco, 'gestao') then raise exception 'Só a gestão reabre um pedido encerrado.'; end if;
  if p_etapa = 'cancelado' then
    if v.pago > 0 then raise exception 'Este pedido tem pagamento. Devolva o valor antes de cancelar.'; end if;
    if char_length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo do cancelamento.'; end if;
    delete from public.ans_lancamentos where pedido_id = v.id and pago_em is null;
  end if;
  if p_etapa = 'concluido' and v.total > 0 and v.pago + (select coalesce(sum(valor), 0) from public.ans_lancamentos where pedido_id = v.id and tipo = 'entrada' and pago_em is null) < v.total then raise exception 'Falta receber ou combinar o prazo do que falta antes de entregar.'; end if;
  if (p_etapa = 'concluido' or v.etapa = 'concluido') and ans_privado.tem(v.espaco, 'estoque') then
    for r in select pi.item_id, sum(pi.qtd) q from public.ans_pedido_itens pi join public.ans_itens i on i.id = pi.item_id and i.tipo = 'produto' and i.controla where pi.pedido_id = v.id group by 1 order by 1 loop
      if p_etapa = 'concluido' then perform ans_privado.mexe_estoque(v.espaco, r.item_id, v.unidade_id, -r.q, 'venda', 'Pedido ' || v.numero, v.id);
      else -- reabriu: devolve exatamente o que este pedido tirou
        r.q := -(select coalesce(sum(m.qtd), 0) from public.ans_movimentos m where m.pedido_id = v.id and m.item_id = r.item_id);
        if r.q <> 0 then perform ans_privado.mexe_estoque(v.espaco, r.item_id, v.unidade_id, r.q, 'devolucao', 'Pedido ' || v.numero || ' reaberto', v.id); end if;
      end if;
    end loop;
  end if;
  update public.ans_pedidos set etapa = p_etapa, concluido_em = case when p_etapa = 'concluido' then now() end, motivo = case when p_etapa = 'cancelado' then left(btrim(p_motivo), 300) end where id = v.id;
end $$;
create function public.ans_liberar(p_pedido uuid) returns void language plpgsql security definer set search_path = '' as $$
declare e uuid; begin select espaco into e from public.ans_pedidos where id = p_pedido; if e is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if; perform ans_privado.exige(e, 'gestao'); update public.ans_pedidos set trava = null where id = p_pedido; end $$;

create function ans_privado.caixa(e uuid, u uuid, f text) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare c uuid; begin
  if f is distinct from 'dinheiro' then return null; end if;
  select id into c from public.ans_caixas where espaco = e and unidade_id = u and fechado_em is null;
  if c is null then raise exception 'CAIXA: abra o caixa para mexer com dinheiro.'; end if; return c;
end $$;
create function public.ans_receber(p_pedido uuid, p_valor numeric, p_forma text, p_vencimento date default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; aberto numeric; l uuid; val numeric := round(p_valor, 2);
begin
  select * into v from public.ans_pedidos where id = p_pedido for update;
  if not found or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  perform ans_privado.exige(v.espaco, 'receber');
  if v.etapa = 'cancelado' then raise exception 'Este pedido foi cancelado.'; end if;
  if v.trava is not null then raise exception 'O desconto deste pedido espera a liberação do gerente.'; end if;
  select coalesce(sum(valor), 0) into aberto from public.ans_lancamentos where pedido_id = v.id and tipo = 'entrada' and pago_em is null;
  if val is null or val <= 0 or val > v.total - v.pago - aberto then raise exception 'O valor passa do que falta receber neste pedido.'; end if;
  if p_vencimento is not null then
    if v.cliente_id is null then raise exception 'Para vender a prazo, escolha o cliente.'; end if;
  elsif p_forma is null then raise exception 'Escolha a forma de pagamento.'; end if;
  insert into public.ans_lancamentos (espaco, unidade_id, tipo, descricao, categoria, valor, vencimento, pago_em, forma, pedido_id, cliente_id, caixa_id, criado_por)
    values (v.espaco, v.unidade_id, 'entrada', 'Pedido ' || v.numero, 'Vendas', val, coalesce(p_vencimento, ans_privado.hoje()), case when p_vencimento is null then now() end, case when p_vencimento is null then p_forma end, v.id, v.cliente_id, case when p_vencimento is null then ans_privado.caixa(v.espaco, v.unidade_id, p_forma) end, auth.uid()) returning id into l;
  if p_vencimento is null then update public.ans_pedidos set pago = pago + val where id = v.id; end if;
  return l;
end $$;
create function public.ans_vender(p_espaco uuid, p jsonb, p_pagamentos jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; g jsonb;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if nullif(p ->> 'ref', '') is not null then select id into v from public.ans_pedidos where espaco = p_espaco and ref = (p ->> 'ref')::uuid; if found then return v; end if; end if;
  v := public.ans_salvar_pedido(p_espaco, p || '{"etapa":"fila","tipo":"balcao"}');
  if exists (select 1 from public.ans_pedidos where id = v and trava is not null) then return v; end if; -- desconto espera o gerente: fica na fila
  for g in select * from jsonb_array_elements(p_pagamentos) loop perform public.ans_receber(v, (g ->> 'valor')::numeric, g ->> 'forma', nullif(g ->> 'vencimento', '')::date); end loop;
  perform public.ans_mover_pedido(v, 'concluido');
  return v;
end $$;
-- contas de um pedido para quem recebe no balcão (a lista geral é só do financeiro)
create function public.ans_contas_pedido(p_pedido uuid) returns table (id uuid, tipo text, valor numeric, vencimento date, pago_em timestamptz, forma text, estorno_de uuid) language plpgsql stable security definer set search_path = '' as $$
begin if not ans_privado.vejo_pedido(p_pedido) then return; end if;
  return query select l.id, l.tipo, l.valor, l.vencimento, l.pago_em, l.forma, l.estorno_de from public.ans_lancamentos l join public.ans_pedidos p on p.id = l.pedido_id where l.pedido_id = p_pedido and ans_privado.pode(p.espaco, 'receber') order by l.criado; end $$;
create function public.ans_baixar(p_lanc uuid, p_forma text, p_unidade uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare l public.ans_lancamentos; u uuid;
begin
  select * into l from public.ans_lancamentos where id = p_lanc for update;
  if not found or not nexo_privado.sou_membro(l.espaco) then raise exception 'Conta não encontrada.'; end if;
  perform ans_privado.exige(l.espaco, case when l.pedido_id is null then 'financeiro' else 'receber' end); perform ans_privado.exige_unidade(l.espaco, l.unidade_id);
  if l.pago_em is not null then raise exception 'Esta conta já foi paga.'; end if;
  if p_forma is null then raise exception 'Escolha a forma de pagamento.'; end if;
  u := coalesce(l.unidade_id, p_unidade, (select id from public.ans_unidades where espaco = l.espaco and ativa order by criado limit 1)); perform ans_privado.exige_unidade(l.espaco, u);
  update public.ans_lancamentos set pago_em = now(), forma = p_forma, unidade_id = u, caixa_id = ans_privado.caixa(l.espaco, u, p_forma) where id = l.id;
  if l.pedido_id is not null then update public.ans_pedidos set pago = pago + l.valor where id = l.pedido_id; end if;
end $$;
create function public.ans_devolver(p_lanc uuid) returns void language plpgsql security definer set search_path = '' as $$
declare l public.ans_lancamentos;
begin
  select * into l from public.ans_lancamentos where id = p_lanc for update;
  if not found or not nexo_privado.sou_membro(l.espaco) then raise exception 'Pagamento não encontrado.'; end if;
  perform ans_privado.exige(l.espaco, 'financeiro'); perform ans_privado.exige_unidade(l.espaco, l.unidade_id);
  if l.pago_em is null or l.estorno_de is not null then raise exception 'Só dá para devolver um pagamento recebido ou feito.'; end if;
  if exists (select 1 from public.ans_lancamentos where estorno_de = l.id) then raise exception 'Este pagamento já foi devolvido.'; end if;
  insert into public.ans_lancamentos (espaco, unidade_id, tipo, descricao, categoria, valor, vencimento, pago_em, forma, pedido_id, cliente_id, caixa_id, estorno_de, criado_por)
    values (l.espaco, l.unidade_id, case l.tipo when 'entrada' then 'saida' else 'entrada' end, 'Devolução: ' || left(l.descricao, 180), l.categoria, l.valor, ans_privado.hoje(), now(), l.forma, l.pedido_id, l.cliente_id, ans_privado.caixa(l.espaco, l.unidade_id, l.forma), l.id, auth.uid());
  if l.pedido_id is not null then update public.ans_pedidos set pago = pago - l.valor where id = l.pedido_id; end if;
end $$;
create function public.ans_lancar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare l uuid; u uuid; pg boolean := coalesce((p ->> 'pago')::boolean, false); f text := nullif(p ->> 'forma', '');
begin
  -- retirada ou reforço de dinheiro do caixa: todos os planos. Contas a pagar e receber: plano Equipe para cima.
  if pg and f = 'dinheiro' then perform ans_privado.exige(p_espaco, 'receber'); else perform ans_privado.exige(p_espaco, 'financeiro'); perform ans_privado.exige_plano(p_espaco, 'financeiro'); end if;
  if pg and f is null then raise exception 'Escolha a forma de pagamento.'; end if;
  u := coalesce(nullif(p ->> 'unidade_id', '')::uuid, (select id from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1)); perform ans_privado.exige_unidade(p_espaco, u);
  insert into public.ans_lancamentos (espaco, unidade_id, tipo, favorecido, descricao, categoria, valor, vencimento, pago_em, forma, cliente_id, caixa_id, criado_por)
    values (p_espaco, u, p ->> 'tipo', nullif(btrim(p ->> 'favorecido'), ''), btrim(p ->> 'descricao'), coalesce(nullif(p ->> 'categoria', ''), 'Outros'), round((p ->> 'valor')::numeric, 2), coalesce(nullif(p ->> 'vencimento', '')::date, ans_privado.hoje()), case when pg then now() end, case when pg then f end, nullif(p ->> 'cliente_id', '')::uuid, case when pg then ans_privado.caixa(p_espaco, u, f) end, auth.uid()) returning id into l;
  return l;
end $$;
create function public.ans_apagar_conta(p_lanc uuid) returns void language plpgsql security definer set search_path = '' as $$
declare l public.ans_lancamentos; begin
  select * into l from public.ans_lancamentos where id = p_lanc; if not found or not nexo_privado.sou_membro(l.espaco) then raise exception 'Conta não encontrada.'; end if;
  perform ans_privado.exige(l.espaco, 'financeiro'); perform ans_privado.exige_unidade(l.espaco, l.unidade_id); if l.pago_em is not null then raise exception 'Conta paga não se apaga: use Devolver.'; end if;
  if l.pedido_id is not null and (select etapa from public.ans_pedidos where id = l.pedido_id) = 'concluido' then raise exception 'Esta conta é de um pedido entregue. Reabra o pedido para mudar.'; end if;
  delete from public.ans_lancamentos where id = p_lanc;
end $$;

create function public.ans_abrir_caixa(p_unidade uuid, p_fundo numeric) returns uuid language plpgsql security definer set search_path = '' as $$
declare e uuid; c uuid; begin select espaco into e from public.ans_unidades where id = p_unidade; if e is null then raise exception 'Unidade não encontrada.'; end if; perform ans_privado.exige(e, 'receber'); perform ans_privado.exige_unidade(e, p_unidade);
  if exists (select 1 from public.ans_caixas where unidade_id = p_unidade and fechado_em is null) then raise exception 'O caixa já está aberto.'; end if;
  insert into public.ans_caixas (espaco, unidade_id, aberto_por, fundo) values (e, p_unidade, auth.uid(), coalesce(p_fundo, 0)) returning id into c; return c; end $$;
-- fechamento às cegas: quem fecha conta primeiro e só depois vê o esperado
create function public.ans_fechar_caixa(p_caixa uuid, p_contado numeric, p_obs text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.ans_caixas; esp numeric;
begin
  select * into c from public.ans_caixas where id = p_caixa for update; if not found or not nexo_privado.sou_membro(c.espaco) then raise exception 'Caixa não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'receber'); perform ans_privado.exige_unidade(c.espaco, c.unidade_id); if c.fechado_em is not null then raise exception 'Este caixa já foi fechado.'; end if;
  if p_contado is null or p_contado < 0 then raise exception 'Digite quanto dinheiro tem no caixa.'; end if;
  select c.fundo + coalesce(sum(case tipo when 'entrada' then valor else -valor end), 0) into esp from public.ans_lancamentos where caixa_id = c.id;
  update public.ans_caixas set fechado_em = now(), fechado_por = auth.uid(), contado = p_contado, esperado = esp, obs = nullif(btrim(p_obs), '') where id = c.id;
  return jsonb_build_object('esperado', esp, 'contado', p_contado, 'diferenca', p_contado - esp);
end $$;
create function public.ans_caixas_gestao(p_espaco uuid) returns table (id uuid, unidade_id uuid, aberto_em timestamptz, fechado_em timestamptz, fechado_por uuid, fundo numeric, contado numeric, esperado numeric, obs text) language sql stable security definer set search_path = '' as $$
  select c.id, c.unidade_id, c.aberto_em, c.fechado_em, c.fechado_por, c.fundo, c.contado, case when c.fechado_em is null then c.fundo + coalesce((select sum(case l.tipo when 'entrada' then l.valor else -l.valor end) from public.ans_lancamentos l where l.caixa_id = c.id), 0) else c.esperado end, c.obs
  from public.ans_caixas c where c.espaco = p_espaco and ans_privado.pode(p_espaco, 'financeiro') and ans_privado.na_unidade(p_espaco, c.unidade_id) order by c.aberto_em desc limit 60 $$;
create function public.ans_custos(p_espaco uuid) returns table (id uuid, custo numeric) language sql stable security definer set search_path = '' as $$ select i.id, i.custo from public.ans_itens i where i.espaco = p_espaco and (ans_privado.pode(p_espaco, 'financeiro') or ans_privado.pode(p_espaco, 'estoque')) $$;

create function public.ans_mover_estoque(p_item uuid, p_unidade uuid, p_tipo text, p_qtd numeric, p_motivo text default null, p_destino uuid default null, p_custo numeric default null) returns void language plpgsql security definer set search_path = '' as $$
declare i public.ans_itens; atual numeric;
begin
  select * into i from public.ans_itens where id = p_item; if not found or not nexo_privado.sou_membro(i.espaco) then raise exception 'Produto não encontrado.'; end if;
  perform ans_privado.exige(i.espaco, 'estoque'); perform ans_privado.exige_plano(i.espaco, 'estoque'); perform ans_privado.exige_unidade(i.espaco, p_unidade);
  if i.tipo <> 'produto' then raise exception 'Serviço não tem estoque.'; end if;
  if p_qtd is null or p_qtd < 0 or (p_qtd = 0 and p_tipo <> 'ajuste') then raise exception 'Confira a quantidade.'; end if;
  if p_tipo = 'compra' then perform ans_privado.mexe_estoque(i.espaco, i.id, p_unidade, p_qtd, 'compra', p_motivo, null); if p_custo is not null then update public.ans_itens set custo = p_custo where id = i.id; end if;
  elsif p_tipo = 'perda' then perform ans_privado.mexe_estoque(i.espaco, i.id, p_unidade, -p_qtd, 'perda', p_motivo, null);
  elsif p_tipo = 'ajuste' then select qtd into atual from public.ans_saldos where item_id = i.id and unidade_id = p_unidade for update; if p_qtd <> coalesce(atual, 0) then perform ans_privado.mexe_estoque(i.espaco, i.id, p_unidade, p_qtd - coalesce(atual, 0), 'ajuste', coalesce(p_motivo, 'Contagem'), null); end if;
  elsif p_tipo = 'transferencia' then perform ans_privado.exige_plano(i.espaco, 'unidades'); if p_destino is null or p_destino = p_unidade then raise exception 'Escolha outra unidade de destino.'; end if;
    perform ans_privado.mexe_estoque(i.espaco, i.id, p_unidade, -p_qtd, 'transferencia', p_motivo, null); perform ans_privado.mexe_estoque(i.espaco, i.id, p_destino, p_qtd, 'transferencia', p_motivo, null);
  else raise exception 'Movimento inválido.'; end if;
end $$;
create function public.ans_gerar_fixos(p_espaco uuid) returns int language plpgsql security definer set search_path = '' as $$
declare m date := date_trunc('month', ans_privado.hoje())::date; n int;
begin
  if not ans_privado.grava(p_espaco) or not ans_privado.tem(p_espaco, 'fixos') then return 0; end if;
  insert into public.ans_lancamentos (espaco, tipo, descricao, categoria, valor, vencimento, cliente_id, fixo_id, competencia)
    select f.espaco, f.tipo, f.descricao, coalesce(f.categoria, case f.tipo when 'entrada' then 'Mensalidades' else 'Contas fixas' end), f.valor, m + (f.dia - 1), f.cliente_id, f.id, m from public.ans_fixos f where f.espaco = p_espaco and f.ativo and f.inicio <= m + (f.dia - 1)
    on conflict (fixo_id, competencia) where fixo_id is not null do nothing;
  get diagnostics n = row_count; return n;
end $$;
create function public.ans_concluir_tarefa(p_tarefa uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t public.ans_tarefas; h date := ans_privado.hoje(); px date;
begin
  select * into t from public.ans_tarefas where id = p_tarefa for update; if not found or not nexo_privado.sou_membro(t.espaco) then raise exception 'Tarefa não encontrada.'; end if;
  perform ans_privado.exige(t.espaco); if t.feita_em is not null then return; end if;
  update public.ans_tarefas set feita_em = now(), feita_por = auth.uid() where id = t.id;
  if t.repetir <> 'nao' then px := t.prazo; loop px := (px + case t.repetir when 'dia' then interval '1 day' when 'semana' then interval '7 days' else interval '1 month' end)::date; exit when px > h; end loop;
    insert into public.ans_tarefas (espaco, titulo, para, prazo, repetir, criado_por) values (t.espaco, t.titulo, t.para, px, t.repetir, t.criado_por); end if;
end $$;
create function public.ans_resultado(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; r jsonb;
begin
  if not ans_privado.pode(p_espaco, 'financeiro') then raise exception 'O seu cargo não permite fazer isso.'; end if; perform ans_privado.exige_plano(p_espaco, 'resultado');
  with ped as (select * from public.ans_pedidos where espaco = p_espaco and etapa = 'concluido' and concluido_em >= i and concluido_em < f and ans_privado.na_unidade(p_espaco, unidade_id)),
  it as (select pi.*, p.unidade_id, p.responsavel, p.criado_por, case when p.subtotal > 0 then pi.qtd * pi.preco * p.total / p.subtotal else 0 end venda from public.ans_pedido_itens pi join ped p on p.id = pi.pedido_id),
  lan as (select * from public.ans_lancamentos where espaco = p_espaco and pago_em >= i and pago_em < f and ans_privado.na_unidade(p_espaco, unidade_id))
  select jsonb_build_object('vendido', coalesce((select sum(total) from ped), 0), 'pedidos', (select count(*) from ped), 'custo', coalesce((select round(sum(qtd * custo), 2) from it), 0),
    'entrou', coalesce((select sum(case when tipo = 'entrada' and estorno_de is null then valor when tipo = 'saida' and estorno_de is not null then -valor end) from lan), 0),
    'saiu', coalesce((select sum(case when tipo = 'saida' and estorno_de is null then valor when tipo = 'entrada' and estorno_de is not null then -valor end) from lan), 0),
    'gastos', coalesce((select jsonb_agg(x order by x.valor desc) from (select categoria nome, sum(case when tipo = 'saida' then valor else -valor end) valor from lan where (tipo = 'saida' and estorno_de is null) or (tipo = 'entrada' and estorno_de is not null) group by 1) x), '[]'),
    'itens', coalesce((select jsonb_agg(x) from (select descricao nome, sum(qtd) qtd, round(sum(venda), 2) venda, round(sum(venda - qtd * custo), 2) lucro from it group by 1 order by 3 desc limit 15) x), '[]'),
    'pessoas', coalesce((select jsonb_agg(x) from (select g.id, g.pedidos, g.venda, coalesce(pf.comissao, 0) pct, round(g.venda * coalesce(pf.comissao, 0) / 100, 2) comissao from (select coalesce(responsavel, criado_por) id, count(*) pedidos, sum(total) venda from ped group by 1) g left join public.ans_perfis pf on pf.espaco = p_espaco and pf.usuario = g.id order by 3 desc) x), '[]'),
    'unidades', case when ans_privado.tem(p_espaco, 'unidades') then coalesce((select jsonb_agg(x) from (select unidade_id id, round(sum(venda), 2) venda, round(sum(venda - qtd * custo), 2) lucro from it group by 1 order by 2 desc) x), '[]') end) into r;
  return r;
end $$;

-- ------------------------------------------------------------ orçamento que o cliente da empresa abre pelo link (sem login)
create function public.ans_orcamento(p_token uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('empresa', c.nome, 'logo', c.logo, 'objeto', p.objeto, 'garantia_dias', p.garantia_dias, 'telefone', c.telefone, 'endereco', c.endereco, 'recado', c.recado, 'numero', p.numero, 'titulo', p.titulo, 'descricao', p.descricao, 'subtotal', p.subtotal, 'desconto', p.desconto, 'total', p.total, 'validade', p.validade,
    'resposta', p.resposta, 'resposta_em', p.resposta_em, 'etapa', p.etapa, 'pix', case when p.etapa <> 'orcamento' then c.pix end, 'pago', p.pago, 'agendado', p.agendado, 'vencido', p.etapa = 'orcamento' and p.validade < ans_privado.hoje(), 'em_revisao', p.trava is not null,
    'cliente', split_part((select nome from public.ans_clientes where id = p.cliente_id), ' ', 1),
    'itens', (select jsonb_agg(jsonb_build_object('descricao', i.descricao, 'qtd', i.qtd, 'preco', i.preco) order by i.ordem) from public.ans_pedido_itens i where i.pedido_id = p.id))
  from public.ans_pedidos p join public.ans_config c on c.espaco = p.espaco where p.token = p_token and p.etapa <> 'cancelado' $$;
create function public.ans_responder_orcamento(p_token uuid, p_aceita boolean, p_nome text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where token = p_token for update; if not found then raise exception 'Orçamento não encontrado.'; end if;
  if v.etapa <> 'orcamento' or v.resposta is not null then raise exception 'Este orçamento já foi respondido.'; end if;
  if v.trava is not null then raise exception 'A empresa ainda está revisando este orçamento.'; end if;
  if v.validade < ans_privado.hoje() then raise exception 'Este orçamento venceu. Peça um novo para a empresa.'; end if;
  if char_length(btrim(coalesce(p_nome, ''))) not between 2 and 80 or p_aceita is null then raise exception 'Escreva o seu nome para responder.'; end if;
  update public.ans_pedidos set resposta = case when p_aceita then 'aceito' else 'recusado' end, resposta_em = now(), resposta_nome = btrim(p_nome), etapa = case when p_aceita then 'fila' else etapa end where id = v.id;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where (ns.nspname = 'public' and p.proname like 'ans\_%') or ns.nspname = 'ans_privado' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
    if f.n in ('ans_orcamento','ans_responder_orcamento') then execute format('grant execute on function %s to anon', f.s); end if;
    if f.e = 'ans_privado' and f.n in ('plano','limite','tem','cargo','na_unidade','pode','grava','vejo_pedido') then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
-- produtos: entram desligados (ativo = false) até o dono aprovar a venda
insert into public.nexo_catalogo (id, nome, tipo, mensal, app, ativo, meses, nivel) values
  ('a-sis-anshar-essencial','Anshar Essencial','assinatura',149,'anshar',false,1,'basico'), ('a-sis-anshar-essencial-anual','Anshar Essencial (anual)','assinatura',1490,'anshar',false,12,'basico'),
  ('a-sis-anshar-equipe','Anshar Equipe','assinatura',349,'anshar',false,1,'basico'), ('a-sis-anshar-equipe-anual','Anshar Equipe (anual)','assinatura',3490,'anshar',false,12,'basico'),
  ('a-sis-anshar-operacao','Anshar Operação','assinatura',699,'anshar',false,1,'basico'), ('a-sis-anshar-operacao-anual','Anshar Operação (anual)','assinatura',6990,'anshar',false,12,'basico');
