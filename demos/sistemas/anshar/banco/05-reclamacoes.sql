-- Anshar · quinta parte, nascida das reclamações: pessoa que só vê o que é dela, dados do impresso, regra de venda sem estoque e saldo real para a previsão. Rodar depois do 04.

alter table public.ans_clientes add column criado_por uuid default auth.uid();
alter table public.ans_config add column documento text check (char_length(documento) <= 24), add column site text check (char_length(site) <= 120), add column termo text check (char_length(termo) <= 2000), add column garantia_padrao int not null default 0 check (garantia_padrao between 0 and 3650),
  add column papel text not null default '80' check (papel in ('a4','80','58')), add column sem_estoque text not null default 'avisa' check (sem_estoque in ('livre','avisa','bloqueia')),
  add column dias_cartao int not null default 1 check (dias_cartao between 0 and 60);

-- conta da equipe marcada para ver só os próprios pedidos e clientes
create function ans_privado.so_meus(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select m.papel <> 'dono' and coalesce(m.permissoes ->> 'ans_cargo', 'equipe') = 'equipe' and m.permissoes ->> 'ans_so_meus' = 'true' and not ans_privado.areas_de(m.papel, m.permissoes) ? 'financeiro' from public.nexo_membros m where m.espaco = e and m.usuario = auth.uid()), false) $$;
revoke all on function ans_privado.so_meus(uuid) from public, anon, authenticated;
create or replace function ans_privado.pode(e uuid, rec text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(case rec when 'admin' then ans_privado.cargo(e) in ('dono','admin') when 'gestao' then ans_privado.cargo(e) in ('dono','admin','gerente')
    when 'financeiro' then ans_privado.na_area(e, 'financeiro') and ans_privado.cargo(e) <> 'tecnico' when 'estoque' then ans_privado.na_area(e, 'estoque') and ans_privado.cargo(e) <> 'tecnico'
    when 'vender' then ans_privado.na_area(e, 'vendas') and ans_privado.cargo(e) <> 'tecnico' when 'receber' then (ans_privado.na_area(e, 'vendas') or ans_privado.na_area(e, 'financeiro')) and ans_privado.cargo(e) <> 'tecnico'
    when 'mover' then ans_privado.na_area(e, 'vendas') or ans_privado.na_area(e, 'servicos') or ans_privado.cargo(e) = 'tecnico'
    when 'cadastra' then (ans_privado.na_area(e, 'vendas') or ans_privado.na_area(e, 'servicos') or ans_privado.na_area(e, 'financeiro')) and ans_privado.cargo(e) <> 'tecnico'
    when 'vertudo' then (ans_privado.na_area(e, 'vendas') or ans_privado.na_area(e, 'servicos') or ans_privado.na_area(e, 'financeiro')) and ans_privado.cargo(e) <> 'tecnico' and not ans_privado.so_meus(e) else false end, false) $$;
create or replace function ans_privado.vejo_pedido(p uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ans_pedidos x where x.id = p and nexo_privado.sou_membro(x.espaco) and ans_privado.na_unidade(x.espaco, x.unidade_id) and (ans_privado.pode(x.espaco, 'vertudo') or x.responsavel = auth.uid() or (x.criado_por = auth.uid() and ans_privado.pode(x.espaco, 'vender')))) $$;
create or replace function public.ans_contexto(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  select jsonb_build_object('eu', auth.uid(), 'plano', ans_privado.plano(p_espaco), 'limite', ans_privado.limite(p_espaco), 'cargo', ans_privado.cargo(p_espaco), 'grava', ans_privado.grava(p_espaco),
    'areas', (select ans_privado.areas_de(m.papel, m.permissoes) from public.nexo_membros m where m.espaco = p_espaco and m.usuario = auth.uid()), 'todas_unidades', ans_privado.na_unidade(p_espaco, null), 'so_meus', ans_privado.so_meus(p_espaco),
    'convites', case when ans_privado.pode(p_espaco, 'admin') then coalesce((select jsonb_agg(jsonb_build_object('email', c.email, 'nome', c.permissoes ->> 'ans_nome', 'cargo', coalesce(c.permissoes ->> 'ans_cargo', 'equipe'), 'areas', ans_privado.areas_de('membro', c.permissoes), 'so_meus', coalesce(c.permissoes ->> 'ans_so_meus', '') = 'true', 'unidades', case when jsonb_typeof(c.permissoes -> 'ans_unidades') = 'array' then c.permissoes -> 'ans_unidades' end) order by c.criado) from public.nexo_convites c where c.espaco = p_espaco), '[]') end,
    'equipe', (select jsonb_agg(jsonb_build_object('id', m.usuario, 'nome', coalesce(nullif(m.permissoes ->> 'ans_nome', ''), split_part(m.email, '@', 1)), 'email', case when ans_privado.pode(p_espaco, 'admin') then m.email end,
      'cargo', ans_privado.cargo_de(m.papel, m.permissoes, p_espaco), 'areas', ans_privado.areas_de(m.papel, m.permissoes), 'so_meus', coalesce(m.permissoes ->> 'ans_so_meus', '') = 'true', 'unidades', case when m.papel <> 'dono' and jsonb_typeof(m.permissoes -> 'ans_unidades') = 'array' then m.permissoes -> 'ans_unidades' end) order by (m.papel = 'dono') desc, m.criado, m.usuario) from public.nexo_membros m where m.espaco = p_espaco)) into r;
  return r;
end $$;
create or replace function ans_privado.acesso(e uuid, a jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c text := coalesce(nullif(a ->> 'cargo', ''), 'equipe'); ar jsonb := coalesce(a -> 'areas', '[]'); un jsonb := a -> 'unidades'; n text := btrim(coalesce(a ->> 'nome', '')); r jsonb;
begin
  if char_length(n) not between 1 and 60 then raise exception 'Escreva um nome de até 60 letras.'; end if;
  if c not in ('admin','gerente','equipe','tecnico') then raise exception 'Cargo inválido.'; end if;
  if c = 'admin' and not nexo_privado.sou_dono(e) then raise exception 'Só o administrador principal cria outro administrador.'; end if;
  if c = 'tecnico' then perform ans_privado.exige_plano(e, 'cargos'); end if;
  r := jsonb_build_object('ans_nome', n, 'ans_cargo', c, 'ans_areas', null, 'ans_unidades', null, 'ans_so_meus', null);
  if c = 'admin' then return r; end if;
  if c = 'tecnico' then ar := '["servicos"]'; end if;
  if jsonb_typeof(ar) <> 'array' or jsonb_array_length(ar) = 0 then raise exception 'Escolha pelo menos uma área.'; end if;
  if exists (select 1 from jsonb_array_elements(ar) x where x #>> '{}' is null or x #>> '{}' not in ('vendas','servicos','estoque','financeiro')) then raise exception 'Área inválida.'; end if;
  r := r || jsonb_build_object('ans_areas', ar);
  if c = 'equipe' and a ->> 'so_meus' = 'true' then
    perform ans_privado.exige_plano(e, 'agenda');
    if ar ? 'financeiro' then raise exception 'Quem entra no Financeiro vê o dinheiro de todo mundo. Tire essa área ou desmarque “só o que é dela”.'; end if;
    r := r || '{"ans_so_meus":true}';
  end if;
  if jsonb_typeof(un) = 'array' then
    perform ans_privado.exige_plano(e, 'unidades');
    if jsonb_array_length(un) = 0 then raise exception 'Escolha pelo menos uma unidade.'; end if;
    if exists (select 1 from jsonb_array_elements_text(un) x where not exists (select 1 from public.ans_unidades u where u.espaco = e and u.id::text = x)) then raise exception 'Unidade não encontrada.'; end if;
    r := r || jsonb_build_object('ans_unidades', un);
  end if;
  return r;
end $$;

drop policy le on public.ans_pedidos; drop policy le on public.ans_clientes; drop policy cria on public.ans_clientes; drop policy muda on public.ans_clientes;
create policy le on public.ans_pedidos for select to authenticated using (unidade_id in (select ans_privado.minhas_unidades()) and (espaco in (select ans_privado.meus('vertudo')) or responsavel = (select auth.uid()) or (criado_por = (select auth.uid()) and espaco in (select ans_privado.meus('vender')))));
create policy le on public.ans_clientes for select to authenticated using (espaco in (select ans_privado.meus('vertudo')) or (criado_por = (select auth.uid()) and espaco in (select ans_privado.meus('cadastra'))) or exists (select 1 from public.ans_pedidos p where p.cliente_id = ans_clientes.id and (p.responsavel = (select auth.uid()) or p.criado_por = (select auth.uid()))));
create policy cria on public.ans_clientes for insert to authenticated with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'cadastra') and (criado_por is null or criado_por = (select auth.uid())));
create policy muda on public.ans_clientes for update to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'cadastra')) with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'cadastra'));
drop policy le on public.ans_equipamentos; drop policy cria on public.ans_equipamentos; drop policy muda on public.ans_equipamentos; drop policy apaga on public.ans_equipamentos;
create policy le on public.ans_equipamentos for select to authenticated using (espaco in (select ans_privado.meus('vertudo')) or exists (select 1 from public.ans_clientes c where c.id = ans_equipamentos.cliente_id));
create policy cria on public.ans_equipamentos for insert to authenticated with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'cadastra') and exists (select 1 from public.ans_clientes c where c.id = cliente_id));
create policy muda on public.ans_equipamentos for update to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'cadastra')) with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'cadastra'));
create policy apaga on public.ans_equipamentos for delete to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'cadastra'));

-- saldo do banco fica fora da configuração, que todo mundo da empresa lê: só o Financeiro vê, só administrador informa
create table public.ans_banco (espaco uuid primary key references public.nexo_espacos(id) on delete cascade, saldo numeric(14,2) not null, em date not null, por uuid);
alter table public.ans_banco enable row level security;
revoke all on public.ans_banco from public, anon, authenticated;
grant select on public.ans_banco to authenticated;
create policy le on public.ans_banco for select to authenticated using (espaco in (select ans_privado.meus('financeiro')));
create function public.ans_informar_saldo(p_espaco uuid, p_saldo numeric) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'admin');
  if p_saldo is null then raise exception 'Escreva o saldo do banco.'; end if;
  insert into public.ans_banco (espaco, saldo, em, por) values (p_espaco, round(p_saldo, 2), ans_privado.hoje(), auth.uid()) on conflict (espaco) do update set saldo = excluded.saldo, em = excluded.em, por = excluded.por;
end $$;
revoke all on function public.ans_informar_saldo(uuid, numeric) from public, anon;
grant execute on function public.ans_informar_saldo(uuid, numeric) to authenticated;
create or replace function public.ans_extras(p_espaco uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'equipamentos', coalesce((select jsonb_agg(to_jsonb(x) order by x.nome) from public.ans_equipamentos x where x.espaco = p_espaco), '[]'),
    'fornecedores', coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.nome)) from public.ans_fornecedores x where x.espaco = p_espaco), '[]'),
    'compras', coalesce((select jsonb_agg(to_jsonb(x) order by x.numero desc) from (select * from public.ans_compras c where c.espaco = p_espaco and (c.etapa in ('aberta','enviada') or c.criado > now() - interval '120 days') order by c.numero desc limit 300) x), '[]'),
    'modelos', coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.nome)) from public.ans_modelos x where x.espaco = p_espaco), '[]'),
    'ausencias', coalesce((select jsonb_agg(to_jsonb(x) order by x.de) from public.ans_ausencias x where x.espaco = p_espaco and x.ate >= current_date - 60), '[]'),
    'banco', coalesce((select jsonb_agg(to_jsonb(x)) from public.ans_banco x where x.espaco = p_espaco), '[]'),
    'mural', coalesce((select jsonb_agg(to_jsonb(x) order by x.criado desc) from (select * from public.ans_mural m where m.espaco = p_espaco and (m.ate is null or m.ate >= current_date - 1) order by m.criado desc limit 30) x), '[]')) $$;
