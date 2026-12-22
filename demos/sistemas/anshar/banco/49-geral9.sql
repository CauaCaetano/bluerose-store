-- Anshar 49: geral9. Atendimento rápido, jeito simples na rua, material padrão do serviço, manutenção do carro,
-- contatos do cliente, acordo de dívida, linha do tempo do atendimento e comissão só depois da garantia. Pode rodar de novo.
alter table public.ans_config add column if not exists g9_rua text not null default 'completo' check (g9_rua in ('essencial','completo'));
alter table public.ans_config add column if not exists g9_comissao_garantia boolean not null default false;

create or replace function public.ans_g9_config(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if p ? 'rua' then
    if coalesce(p ->> 'rua', '') not in ('essencial','completo') then raise exception 'Escolha: só o essencial ou completo.'; end if;
    update public.ans_config set g9_rua = p ->> 'rua' where espaco = p_espaco;
  end if;
  if p ? 'comissao_garantia' then
    perform ans_privado.exige(p_espaco, 'financeiro'); perform ans_privado.exige_plano(p_espaco, 'financeiro');
    update public.ans_config set g9_comissao_garantia = coalesce((p ->> 'comissao_garantia')::boolean, false) where espaco = p_espaco;
  end if;
end $$;

-- ------------------------------------------------------------ 1 · atendimento rápido: cliente, o que precisa, quando e quem, numa gravação só
create or replace function public.ans_g9_rapido(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.ans_clientes; it public.ans_itens; v public.ans_pedidos; cid uuid := nullif(p ->> 'cliente_id', '')::uuid; r uuid := nullif(p ->> 'ref', '')::uuid; iid uuid := nullif(p ->> 'item_id', '')::uuid; q uuid := nullif(p ->> 'responsavel', '')::uuid;
  n text := btrim(coalesce(p ->> 'nome', '')); tel text := nullif(btrim(coalesce(p ->> 'telefone', '')), ''); dg text; t text := btrim(coalesce(p ->> 'texto', '')); novo boolean := false; dia date; hora text := nullif(btrim(coalesce(p ->> 'hora', '')), ''); g int; pid uuid;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if r is not null then select * into v from public.ans_pedidos where espaco = p_espaco and ref = r; -- toque repetido ou internet que caiu: devolve o mesmo
    if found then if not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Pedido não encontrado.'; end if; return jsonb_build_object('id', v.id, 'numero', v.numero, 'cliente_id', v.cliente_id, 'cliente_novo', false); end if; end if;
  if iid is not null then select * into it from public.ans_itens where id = iid and espaco = p_espaco and ativo; if not found then raise exception 'Serviço não encontrado no cadastro.'; end if; end if;
  t := left(coalesce(nullif(t, ''), it.nome, ''), 160);
  if char_length(t) < 2 then raise exception 'Escreva o que o cliente precisa.'; end if;
  begin dia := coalesce(nullif(p ->> 'dia', '')::date, ans_privado.hoje()); exception when others then raise exception 'Confira o dia.'; end;
  if dia < ans_privado.hoje() - 60 or dia > ans_privado.hoje() + 730 then raise exception 'Confira o dia.'; end if;
  if hora is not null and hora !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'Confira a hora.'; end if;
  if q is not null and not coalesce(ans_privado.na_equipe(p_espaco, q), false) then raise exception 'Essa pessoa não está na equipe.'; end if;
  if cid is not null then
    select * into c from public.ans_clientes where id = cid and espaco = p_espaco and ativo; if not found then raise exception 'Cliente não encontrado.'; end if;
  else
    dg := regexp_replace(coalesce(tel, ''), '\D', '', 'g'); if char_length(dg) > 11 and left(dg, 2) = '55' then dg := substr(dg, 3); end if;
    if tel is not null and char_length(dg) not between 8 and 13 then raise exception 'Confira o telefone, com DDD.'; end if;
    if n = '' and dg = '' then raise exception 'Escreva o nome ou o telefone do cliente.'; end if;
    -- só aproveita cadastro que a pessoa já enxerga
    if char_length(dg) >= 10 then
      select * into c from public.ans_clientes x where x.espaco = p_espaco and x.ativo and right(regexp_replace(coalesce(x.telefone, ''), '\D', '', 'g'), char_length(dg)) = dg and (ans_privado.pode(p_espaco, 'vertudo') or x.criado_por = auth.uid()) order by x.criado limit 1;
    elsif dg = '' and (select count(*) from public.ans_clientes x where x.espaco = p_espaco and x.ativo and lower(x.nome) = lower(n) and (ans_privado.pode(p_espaco, 'vertudo') or x.criado_por = auth.uid())) = 1 then
      select * into c from public.ans_clientes x where x.espaco = p_espaco and x.ativo and lower(x.nome) = lower(n) and (ans_privado.pode(p_espaco, 'vertudo') or x.criado_por = auth.uid());
    end if;
    if c.id is null then
      perform ans_privado.exige(p_espaco, 'cadastra');
      insert into public.ans_clientes (espaco, nome, telefone, criado_por) values (p_espaco, left(coalesce(nullif(n, ''), 'Cliente ' || tel), 120), left(tel, 30), auth.uid()) returning * into c; novo := true;
    end if;
  end if;
  select nullif(garantia_padrao, 0) into g from public.ans_config where espaco = p_espaco;
  pid := public.ans_salvar_pedido(p_espaco, jsonb_build_object('ref', r, 'titulo', t, 'tipo', 'servico', 'etapa', 'fila', 'cliente_id', c.id, 'endereco', c.endereco, 'responsavel', q, 'unidade_id', nullif(p ->> 'unidade_id', ''), 'garantia_dias', g,
    'agendado', case when hora is not null then ((dia::text || ' ' || hora)::timestamp at time zone 'America/Sao_Paulo')::text end, 'prazo', case when hora is null then dia end,
    'itens', case when it.id is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('item_id', it.id, 'descricao', left(it.nome, 200), 'qtd', 1, 'preco', it.preco)) end));
  -- dedetização: já nasce como aplicação. Produto, dose, lote e EPI continuam sendo pedidos na ficha
  if exists (select 1 from public.ans_perfil f where f.espaco = p_espaco and f.ramo = 'dedetizacao') and coalesce(ans_privado.pode(p_espaco, 'mover') and ans_privado.vejo_pedido(pid), false) then perform public.ans_dedet_salvar(pid, '{}'::jsonb); end if;
  select * into v from public.ans_pedidos where id = pid;
  return jsonb_build_object('id', v.id, 'numero', v.numero, 'cliente_id', c.id, 'cliente', c.nome, 'cliente_novo', novo);
end $$;

-- ------------------------------------------------------------ 3 · material padrão do serviço e previsto x usado
create table if not exists public.ans_servico_materiais (espaco uuid not null references public.nexo_espacos(id) on delete cascade, servico_id uuid not null references public.ans_itens(id) on delete cascade,
  item_id uuid not null references public.ans_itens(id) on delete cascade, qtd numeric(12,3) not null check (qtd > 0), cobrar boolean not null default false, primary key (servico_id, item_id));
create index if not exists ans_serv_mat_e on public.ans_servico_materiais (espaco);
create table if not exists public.ans_pedido_previsto (espaco uuid not null references public.nexo_espacos(id) on delete cascade, pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  item_id uuid not null references public.ans_itens(id) on delete cascade, qtd numeric(12,3) not null check (qtd > 0), cobrar boolean not null default false, por uuid, criado timestamptz not null default now(), primary key (pedido_id, item_id));
create index if not exists ans_ped_prev_e on public.ans_pedido_previsto (espaco);
alter table public.ans_servico_materiais enable row level security; revoke all on public.ans_servico_materiais from public, anon, authenticated;
alter table public.ans_pedido_previsto enable row level security; revoke all on public.ans_pedido_previsto from public, anon, authenticated;

create or replace function public.ans_g9_material(p_servico uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.ans_itens;
begin
  select * into s from public.ans_itens where id = p_servico;
  if s.id is null or not coalesce(nexo_privado.sou_membro(s.espaco), false) then raise exception 'Serviço não encontrado.'; end if;
  return jsonb_build_object('cobrar', coalesce((select bool_or(m.cobrar) from public.ans_servico_materiais m where m.servico_id = s.id), false),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('item_id', i.id, 'nome', i.nome, 'unidade', i.unidade, 'qtd', m.qtd) order by i.nome) from public.ans_servico_materiais m join public.ans_itens i on i.id = m.item_id where m.servico_id = s.id), '[]'));
end $$;
create or replace function public.ans_g9_material_salvar(p_servico uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare s public.ans_itens; x jsonb; it public.ans_itens; q numeric; cb boolean := coalesce((p ->> 'cobrar')::boolean, false);
begin
  select * into s from public.ans_itens where id = p_servico for update;
  if s.id is null or not coalesce(nexo_privado.sou_membro(s.espaco), false) then raise exception 'Serviço não encontrado.'; end if;
  perform ans_privado.exige(s.espaco, 'estoque');
  if s.tipo <> 'servico' then raise exception 'A lista de material é do serviço.'; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') > 30 then raise exception 'A lista vai até 30 materiais.'; end if;
  delete from public.ans_servico_materiais where servico_id = s.id;
  for x in select * from jsonb_array_elements(p -> 'itens') loop
    select * into it from public.ans_itens i where i.id = nullif(x ->> 'item_id', '')::uuid and i.espaco = s.espaco and i.tipo = 'produto';
    if it.id is null then raise exception 'Escolha um material do cadastro.'; end if;
    if ans_privado.gr_pai(it.id) then raise exception '% tem grade: escolha o tamanho e a cor.', it.nome; end if;
    q := round(ans_privado.p8_num(x ->> 'qtd', 'a quantidade de ' || it.nome, 9999), 3); if q <= 0 then raise exception 'Confira a quantidade de %.', it.nome; end if;
    insert into public.ans_servico_materiais (espaco, servico_id, item_id, qtd, cobrar) values (s.espaco, s.id, it.id, q, cb)
      on conflict (servico_id, item_id) do update set qtd = public.ans_servico_materiais.qtd + excluded.qtd;
  end loop;
end $$;
-- quem mexe no material do atendimento: quem vende ou quem faz o serviço
create or replace function ans_privado.g9_mexe(v public.ans_pedidos) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(ans_privado.grava(v.espaco) and ans_privado.pode(v.espaco, 'mover') and v.etapa in ('fila','fazendo','pronto') and (ans_privado.pode(v.espaco, 'vender') or v.responsavel = auth.uid()), false) $$;
create or replace function public.ans_g9_previsto(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  if not coalesce(ans_privado.vejo_pedido(p_pedido), false) then raise exception 'Pedido não encontrado.'; end if;
  select * into v from public.ans_pedidos where id = p_pedido;
  return jsonb_build_object('mexe', ans_privado.g9_mexe(v), 'puxado', exists (select 1 from public.ans_pedido_previsto r where r.pedido_id = v.id),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('item_id', z.id, 'nome', z.nome, 'unidade', z.unidade, 'qtd', z.q) order by z.nome) from (select i.id, i.nome, i.unidade, sum(m.qtd * pi.qtd) q
      from public.ans_pedido_itens pi join public.ans_servico_materiais m on m.servico_id = pi.item_id join public.ans_itens i on i.id = m.item_id and i.ativo where pi.pedido_id = v.id group by i.id, i.nome, i.unidade) z), '[]'),
    'linhas', coalesce((select jsonb_agg(jsonb_build_object('item_id', i.id, 'nome', i.nome, 'unidade', i.unidade, 'previsto', coalesce(r.qtd, 0), 'usado', coalesce(u.q, 0), 'da_lista', r.item_id is not null) order by r.item_id is null, i.nome)
      from (select * from public.ans_pedido_previsto o where o.pedido_id = v.id) r full join (select pi.item_id, sum(pi.qtd) q from public.ans_pedido_itens pi join public.ans_itens k on k.id = pi.item_id and k.tipo = 'produto' where pi.pedido_id = v.id group by 1) u on u.item_id = r.item_id
      join public.ans_itens i on i.id = coalesce(r.item_id, u.item_id)), '[]'));
end $$;
-- refaz o total do atendimento depois de mexer no material; nunca deixa menor que o já pago ou combinado
create or replace function ans_privado.g9_soma(p uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; s numeric; ab numeric;
begin
  select * into v from public.ans_pedidos where id = p;
  select coalesce(sum(round(coalesce(qtd_un, qtd) * coalesce(preco_un, preco), 2)), 0) into s from public.ans_pedido_itens where pedido_id = p;
  if s = v.subtotal then return; end if;
  select coalesce(sum(valor), 0) into ab from public.ans_lancamentos where pedido_id = p and tipo = 'entrada' and pago_em is null;
  if s - least(v.desconto, s) < v.pago + ab then raise exception 'O total ficou menor que o já pago ou combinado a prazo.'; end if;
  update public.ans_pedidos set subtotal = s, desconto = least(desconto, s), total = s - least(desconto, s) where id = p;
end $$;
create or replace function public.ans_g9_puxar(p_pedido uuid) returns int language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); x record; n int := 0;
begin
  if not ans_privado.g9_mexe(v) then raise exception 'Só dá para puxar o material com o serviço aberto, por quem faz ou por quem vende.'; end if;
  if exists (select 1 from public.ans_pedido_previsto where pedido_id = v.id) then return 0; end if;
  for x in select i.id, i.nome, i.preco, i.custo, sum(m.qtd * pi.qtd) q, bool_or(m.cobrar) cobrar from public.ans_pedido_itens pi join public.ans_servico_materiais m on m.servico_id = pi.item_id join public.ans_itens i on i.id = m.item_id and i.ativo
      where pi.pedido_id = v.id group by i.id, i.nome, i.preco, i.custo order by i.nome loop
    insert into public.ans_pedido_previsto (espaco, pedido_id, item_id, qtd, cobrar, por) values (v.espaco, v.id, x.id, x.q, x.cobrar, auth.uid());
    -- já estava no pedido: não soma de novo
    if not exists (select 1 from public.ans_pedido_itens where pedido_id = v.id and item_id = x.id) then
      insert into public.ans_pedido_itens (espaco, pedido_id, item_id, ordem, descricao, qtd, preco, custo) values (v.espaco, v.id, x.id, coalesce((select max(ordem) + 1 from public.ans_pedido_itens where pedido_id = v.id), 0), left(x.nome, 200), x.q, case when x.cobrar then x.preco else 0 end, x.custo);
    end if;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'O serviço deste atendimento não tem lista de material.'; end if;
  perform ans_privado.g9_soma(v.id);
  return n;
end $$;
create or replace function public.ans_g9_usado(p_pedido uuid, p_itens jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); x jsonb; r public.ans_pedido_previsto; it public.ans_itens; q numeric; li uuid; tem numeric;
begin
  if not ans_privado.g9_mexe(v) then raise exception 'Só dá para mudar o material com o serviço aberto, por quem faz ou por quem vende.'; end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 60 then raise exception 'Confira as quantidades.'; end if;
  for x in select * from jsonb_array_elements(p_itens) loop
    select * into r from public.ans_pedido_previsto where pedido_id = v.id and item_id = nullif(x ->> 'item_id', '')::uuid; if r.item_id is null then raise exception 'Este material não está na lista do serviço.'; end if;
    select * into it from public.ans_itens where id = r.item_id;
    if coalesce(x ->> 'qtd', '') !~ '^\d{1,6}(\.\d{1,3})?$' then raise exception 'Confira a quantidade de % (até 3 casas depois da vírgula).', it.nome; end if;
    q := (x ->> 'qtd')::numeric; select coalesce(sum(qtd), 0) into tem from public.ans_pedido_itens where pedido_id = v.id and item_id = r.item_id;
    if q = tem then continue; end if;
    if exists (select 1 from public.ans_pedido_itens where pedido_id = v.id and item_id = r.item_id and un is not null) then raise exception '% foi lançado em caixa ou pacote. Mude a quantidade na lista de itens do pedido.', it.nome; end if;
    select id into li from public.ans_pedido_itens where pedido_id = v.id and item_id = r.item_id order by ordem limit 1;
    delete from public.ans_pedido_itens where pedido_id = v.id and item_id = r.item_id and (id <> li or q = 0);
    if q > 0 then
      if li is not null then update public.ans_pedido_itens set qtd = q where id = li;
      else insert into public.ans_pedido_itens (espaco, pedido_id, item_id, ordem, descricao, qtd, preco, custo) values (v.espaco, v.id, it.id, coalesce((select max(ordem) + 1 from public.ans_pedido_itens where pedido_id = v.id), 0), left(it.nome, 200), q, case when r.cobrar then it.preco else 0 end, it.custo); end if;
    end if;
  end loop;
  perform ans_privado.g9_soma(v.id);
end $$;
-- igual ao 16-grade.sql; muda só isto: material que já está no preço do serviço (sai a zero pela lista) não conta como desconto
create or replace function ans_privado.regra_pedido() returns trigger language plpgsql security definer set search_path = '' as $$
declare lim numeric; reb numeric; ef numeric; ea numeric;
begin
  if new.etapa = 'cancelado' and old.etapa is distinct from 'cancelado' and not ans_privado.acao(new.espaco, 'cancelar') then raise exception 'O seu cargo não permite cancelar pedido. Peça para alguém da gestão.'; end if;
  if new.desconto is distinct from old.desconto or new.subtotal is distinct from old.subtotal then
    lim := ans_privado.desconto_max(new.espaco);
    if lim is not null then
      select coalesce(sum(case when x.un is null then greatest(coalesce(ans_privado.vd_preco(new.espaco, new.cliente_id, x.item_id, x.qtd), i.preco) - x.preco, 0) * x.qtd
        else greatest(ans_privado.gr_ref(new.espaco, i.id, x.un) - x.preco_un, 0) * x.qtd_un end), 0) into reb from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id and i.espaco = new.espaco where x.pedido_id = new.id -- preço de tabela do cliente (Vendas) não conta como desconto
        and not (x.preco = 0 and exists (select 1 from public.ans_pedido_previsto pv where pv.pedido_id = new.id and pv.item_id = x.item_id and not pv.cobrar));
      ef := case when new.subtotal + reb > 0 then (new.desconto + reb) * 100 / (new.subtotal + reb) else 0 end;
      ea := case when old.subtotal > 0 then old.desconto * 100 / old.subtotal else 0 end;
      if ef > lim + 0.005 and (new.desconto > old.desconto or ef > ea + 0.005) then raise exception 'O seu limite de desconto é de % por cento. Para dar mais, peça para alguém da gestão.', replace(trim_scale(lim)::text, '.', ','); end if;
    end if;
  end if;
  return new;
end $$;

-- ------------------------------------------------------------ 4 · manutenção do carro: por data ou por quilômetro
create table if not exists public.ans_veiculo_cuidados (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, veiculo_id uuid not null references public.ans_veiculos(id) on delete cascade,
  tipo text not null check (tipo in ('oleo','pneus','revisao','seguro','licenciamento','outro')), nome text check (char_length(nome) <= 60), feito_em date, km int check (km > 0), custo numeric(10,2) check (custo >= 0), nota text check (char_length(nota) <= 200),
  prox_dia date, prox_km int check (prox_km > 0), por uuid, criado timestamptz not null default now(), cancelado_em timestamptz, cancelado_por uuid, check (feito_em is not null or prox_dia is not null or prox_km is not null));
create index if not exists ans_vcuid_v on public.ans_veiculo_cuidados (veiculo_id, criado desc);
create index if not exists ans_vcuid_e on public.ans_veiculo_cuidados (espaco);
alter table public.ans_veiculo_cuidados enable row level security; revoke all on public.ans_veiculo_cuidados from public, anon, authenticated;

create or replace function ans_privado.g9_carro_km(v uuid) returns int language sql stable security definer set search_path = '' as $$
  select greatest((select max(a.hodometro) from public.ans_abastecimentos a where a.veiculo_id = v), (select max(c.km) from public.ans_veiculo_cuidados c where c.veiculo_id = v and c.cancelado_em is null)) $$;
create or replace function public.ans_g9_cuidado_salvar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_veiculos; t text := p ->> 'tipo'; f date := nullif(p ->> 'feito_em', '')::date; pd date := nullif(p ->> 'prox_dia', '')::date; k int; pk int; c numeric; h date := ans_privado.hoje(); i uuid;
begin
  perform ans_privado.p8_membro(p_espaco); perform ans_privado.exige(p_espaco);
  if not ans_privado.p8_cuida(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  select * into v from public.ans_veiculos where id = nullif(p ->> 'veiculo_id', '')::uuid and espaco = p_espaco; if v.id is null then raise exception 'Carro não encontrado.'; end if;
  if coalesce(t, '') not in ('oleo','pneus','revisao','seguro','licenciamento','outro') then raise exception 'Escolha o que foi feito.'; end if;
  if t = 'outro' and char_length(btrim(coalesce(p ->> 'nome', ''))) < 2 then raise exception 'Escreva o que foi feito.'; end if;
  if nullif(p ->> 'km', '') is not null then k := round(ans_privado.p8_num(p ->> 'km', 'o quilômetro', 5000000))::int; end if;
  if nullif(p ->> 'prox_km', '') is not null then pk := round(ans_privado.p8_num(p ->> 'prox_km', 'o próximo quilômetro', 5000000))::int; end if;
  if nullif(p ->> 'custo', '') is not null and (p ->> 'custo')::numeric <> 0 then c := round(ans_privado.p8_num(p ->> 'custo', 'o custo', 1000000), 2); end if;
  if f > h or f < h - 3650 then raise exception 'Confira a data do serviço.'; end if;
  if f is null and pd is null and pk is null then raise exception 'Escreva quando foi feito ou quando vence.'; end if;
  if pd is not null and pd <= coalesce(f, h - 366) then raise exception 'A próxima data precisa ser depois do serviço.'; end if;
  if pd > h + 3650 then raise exception 'Confira a próxima data.'; end if;
  if pk is not null and k is not null and pk <= k then raise exception 'O próximo quilômetro precisa ser maior que o de agora.'; end if;
  insert into public.ans_veiculo_cuidados (espaco, veiculo_id, tipo, nome, feito_em, km, custo, nota, prox_dia, prox_km, por)
    values (p_espaco, v.id, t, case when t = 'outro' then left(btrim(p ->> 'nome'), 60) end, f, k, c, nullif(left(btrim(coalesce(p ->> 'nota', '')), 200), ''), pd, pk, auth.uid()) returning id into i;
  return i;
end $$;
create or replace function public.ans_g9_cuidado_cancelar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_veiculo_cuidados;
begin
  select * into c from public.ans_veiculo_cuidados where id = p_id and cancelado_em is null;
  if c.id is null or not coalesce(nexo_privado.sou_membro(c.espaco) and ans_privado.p8_cuida(c.espaco), false) then raise exception 'Registro não encontrado.'; end if;
  perform ans_privado.exige(c.espaco);
  update public.ans_veiculo_cuidados set cancelado_em = now(), cancelado_por = auth.uid() where id = c.id;
end $$;
-- quem cuida vê tudo e o custo; quem dirige vê só o que vence no carro dele
create or replace function public.ans_g9_carros(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c boolean;
begin
  perform ans_privado.p8_membro(p_espaco); c := ans_privado.p8_cuida(p_espaco);
  return jsonb_build_object('cuida', coalesce(c and ans_privado.grava(p_espaco), false), 've_custo', c, 'carros', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'nome', v.nome, 'km', ans_privado.g9_carro_km(v.id),
      'vence', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'tipo', u.tipo, 'nome', u.nome, 'prox_dia', u.prox_dia, 'prox_km', u.prox_km))
        from (select distinct on (x.tipo, lower(coalesce(x.nome, ''))) x.* from public.ans_veiculo_cuidados x where x.veiculo_id = v.id and x.cancelado_em is null order by x.tipo, lower(coalesce(x.nome, '')), coalesce(x.feito_em, x.criado::date) desc, x.criado desc) u where u.prox_dia is not null or u.prox_km is not null), '[]'),
      'historico', case when c then coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'nome', x.nome, 'feito_em', x.feito_em, 'km', x.km, 'custo', x.custo, 'nota', x.nota, 'quem', ans_privado.nome_de(p_espaco, x.por)) order by coalesce(x.feito_em, x.criado::date) desc, x.criado desc)
        from public.ans_veiculo_cuidados x where x.veiculo_id = v.id and x.cancelado_em is null and x.feito_em is not null), '[]') end) order by v.nome)
    from public.ans_veiculos v where v.espaco = p_espaco and v.ativo and (c or v.usuario = auth.uid())), '[]'));
end $$;

-- ------------------------------------------------------------ 5 · contatos do cliente: quem contrata, acompanha, paga e assina
create table if not exists public.ans_cliente_contatos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, cliente_id uuid not null references public.ans_clientes(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 80), telefone text check (char_length(telefone) <= 30), papeis text[] not null default '{}' check (papeis <@ array['contrata','acompanha','paga','assina']),
  criado_por uuid, criado timestamptz not null default now(), tirado_em timestamptz, tirado_por uuid);
create index if not exists ans_ccont_c on public.ans_cliente_contatos (cliente_id) where tirado_em is null;
create index if not exists ans_ccont_e on public.ans_cliente_contatos (espaco);
alter table public.ans_cliente_contatos enable row level security; revoke all on public.ans_cliente_contatos from public, anon, authenticated;

-- a mesma regra de quem enxerga o cliente
create or replace function ans_privado.g9_vejo_cliente(c public.ans_clientes) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(c.id is not null and nexo_privado.sou_membro(c.espaco) and (ans_privado.pode(c.espaco, 'vertudo') or (c.criado_por = auth.uid() and ans_privado.pode(c.espaco, 'cadastra'))
    or exists (select 1 from public.ans_pedidos p where p.cliente_id = c.id and (p.responsavel = auth.uid() or p.criado_por = auth.uid()))), false) $$;
create or replace function public.ans_g9_contatos(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t boolean;
begin
  perform ans_privado.p8_membro(p_espaco); t := coalesce(ans_privado.pode(p_espaco, 'vertudo'), false);
  return coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'cliente_id', k.cliente_id, 'nome', k.nome, 'telefone', k.telefone, 'papeis', to_jsonb(k.papeis)) order by k.criado, k.nome)
    from public.ans_cliente_contatos k join public.ans_clientes c on c.id = k.cliente_id where k.espaco = p_espaco and k.tirado_em is null and (t or ans_privado.g9_vejo_cliente(c))), '[]');
end $$;
create or replace function public.ans_g9_contato_salvar(p_cliente uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.ans_clientes; i uuid := nullif(p ->> 'id', '')::uuid; n text := btrim(coalesce(p ->> 'nome', '')); t text := nullif(btrim(coalesce(p ->> 'telefone', '')), ''); pp text[];
begin
  select * into c from public.ans_clientes where id = p_cliente for update;
  if not ans_privado.g9_vejo_cliente(c) then raise exception 'Cliente não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'cadastra');
  if char_length(n) not between 2 and 80 then raise exception 'Escreva o nome do contato.'; end if;
  if t is not null and char_length(regexp_replace(t, '\D', '', 'g')) not between 8 and 13 then raise exception 'Confira o telefone, com DDD.'; end if;
  select coalesce(array_agg(distinct x), '{}') into pp from jsonb_array_elements_text(case when jsonb_typeof(p -> 'papeis') = 'array' then p -> 'papeis' else '[]' end) x where x in ('contrata','acompanha','paga','assina');
  if i is null then
    if (select count(*) from public.ans_cliente_contatos where cliente_id = c.id and tirado_em is null) >= 20 then raise exception 'Cada cliente guarda até 20 contatos.'; end if;
    insert into public.ans_cliente_contatos (espaco, cliente_id, nome, telefone, papeis, criado_por) values (c.espaco, c.id, n, left(t, 30), pp, auth.uid()) returning id into i;
  else update public.ans_cliente_contatos set nome = n, telefone = left(t, 30), papeis = pp where id = i and cliente_id = c.id and tirado_em is null; if not found then raise exception 'Contato não encontrado.'; end if; end if;
  return i;
end $$;
create or replace function public.ans_g9_contato_tirar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare k public.ans_cliente_contatos; c public.ans_clientes;
begin
  select * into k from public.ans_cliente_contatos where id = p_id and tirado_em is null; select * into c from public.ans_clientes where id = k.cliente_id;
  if not ans_privado.g9_vejo_cliente(c) then raise exception 'Contato não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'cadastra');
  update public.ans_cliente_contatos set tirado_em = now(), tirado_por = auth.uid() where id = k.id;
end $$;

-- ------------------------------------------------------------ 6 · acordo de dívida
-- As contas originais continuam sendo as contas: cada uma é dividida nas parcelas do acordo, presa ao mesmo pedido, contrato e categoria.
-- Por isso o total do cliente não muda, nada entra duas vezes no caixa e a comissão segue liberando conforme cada pedido é pago.
create table if not exists public.ans_acordos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, cliente_id uuid not null references public.ans_clientes(id), total numeric(12,2) not null check (total > 0), parcelas int not null check (parcelas between 1 and 36),
  obs text check (char_length(obs) <= 300), por uuid, criado timestamptz not null default now(), desfeito_em timestamptz, desfeito_por uuid);
create index if not exists ans_acordos_c on public.ans_acordos (cliente_id);
create index if not exists ans_acordos_e on public.ans_acordos (espaco);
create table if not exists public.ans_acordo_contas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, acordo_id uuid not null references public.ans_acordos(id) on delete cascade,
  lancamento_id uuid not null, pedido_id uuid, descricao text not null, valor numeric(12,2) not null, vencimento date not null, unique (acordo_id, lancamento_id));
create index if not exists ans_acontas_e on public.ans_acordo_contas (espaco);
create table if not exists public.ans_acordo_parcelas (lancamento_id uuid primary key references public.ans_lancamentos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade, acordo_id uuid not null references public.ans_acordos(id) on delete cascade,
  conta_id uuid not null references public.ans_acordo_contas(id) on delete cascade, parcela int not null);
create index if not exists ans_aparc_a on public.ans_acordo_parcelas (acordo_id, parcela);
create index if not exists ans_aparc_e on public.ans_acordo_parcelas (espaco);
create index if not exists ans_aparc_c on public.ans_acordo_parcelas (conta_id);
do $$ declare t text; begin foreach t in array array['acordos','acordo_contas','acordo_parcelas'] loop
  execute format('revoke all on public.ans_%s from public, anon, authenticated', t); end loop; end $$;
alter table public.ans_acordos enable row level security;
alter table public.ans_acordo_contas enable row level security;
alter table public.ans_acordo_parcelas enable row level security;

-- parcela de acordo não muda de valor nem de data por fora; reajuste de contrato não mexe em dívida já acordada; receber uma parte continua valendo
create or replace function ans_privado.g9_acordo_guarda() returns trigger language plpgsql security definer set search_path = '' as $$
declare pilha text;
begin
  if coalesce(current_setting('ans.g9_acordo', true), '') = '1' or coalesce(current_setting('ans.limpando', true), '') = '1' or old.pago_em is not null or (new.valor = old.valor and new.vencimento = old.vencimento and new.cliente_id is not distinct from old.cliente_id) then return new; end if;
  if not exists (select 1 from public.ans_acordo_parcelas x join public.ans_acordos a on a.id = x.acordo_id and a.desfeito_em is null where x.lancamento_id = old.id) then return new; end if;
  get diagnostics pilha = pg_context;
  if pilha like '%ans_baixar_parte(%' then perform set_config('ans.g9_resto', old.id::text, true); return new; end if;
  if pilha like '%ans_unir_clientes(%' then return new; end if;
  if array_length(regexp_split_to_array(pilha, 'function '), 1) > 2 and new.fixo_id is not null then new.valor := old.valor; new.vencimento := old.vencimento; return new; end if;
  raise exception 'Esta conta é parcela de um acordo. Para mudar valor ou data, desfaça o acordo na ficha do cliente e faça outro.';
end $$;
drop trigger if exists g9_acordo on public.ans_lancamentos; create trigger g9_acordo before update of valor, vencimento, cliente_id on public.ans_lancamentos for each row execute function ans_privado.g9_acordo_guarda();
-- o resto de uma parcela recebida em parte continua na mesma parcela
create or replace function ans_privado.g9_acordo_resto() returns trigger language plpgsql security definer set search_path = '' as $$
declare o text := coalesce(current_setting('ans.g9_resto', true), '');
begin
  if o <> '' and right(new.descricao, 8) = ' (resto)' then perform set_config('ans.g9_resto', '', true);
    insert into public.ans_acordo_parcelas (lancamento_id, espaco, acordo_id, conta_id, parcela) select new.id, x.espaco, x.acordo_id, x.conta_id, x.parcela from public.ans_acordo_parcelas x where x.lancamento_id = o::uuid and x.espaco = new.espaco; end if;
  return null;
end $$;
drop trigger if exists g9_resto on public.ans_lancamentos; create trigger g9_resto after insert on public.ans_lancamentos for each row execute function ans_privado.g9_acordo_resto();

create or replace function public.ans_g9_acordo_fazer(p_cliente uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.ans_clientes; l public.ans_lancamentos; x jsonb; ids uuid[]; tot numeric := 0; som numeric := 0; n int; a uuid; k uuid; i int := 0; resta numeric; falta numeric; fatia numeric; pv date; ant date; prim boolean; nl uuid; cp date; h date := ans_privado.hoje(); d text; vis boolean := false;
begin
  select * into c from public.ans_clientes where id = p_cliente for update;
  if not ans_privado.g9_vejo_cliente(c) then raise exception 'Cliente não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'financeiro'); perform ans_privado.exige_plano(c.espaco, 'financeiro');
  if jsonb_typeof(p -> 'contas') is distinct from 'array' or jsonb_array_length(p -> 'contas') not between 1 and 60 then raise exception 'Escolha as contas do acordo.'; end if;
  if jsonb_typeof(p -> 'parcelas') is distinct from 'array' or jsonb_array_length(p -> 'parcelas') not between 1 and 36 then raise exception 'O acordo vai de 1 a 36 parcelas.'; end if;
  select array_agg(distinct y::uuid) into ids from jsonb_array_elements_text(p -> 'contas') y; n := jsonb_array_length(p -> 'parcelas');
  -- trava os pedidos antes das contas, na mesma ordem de quem recebe pelo pedido
  perform 1 from public.ans_pedidos where id in (select z.pedido_id from public.ans_lancamentos z where z.id = any(ids)) order by id for update;
  for l in select * from public.ans_lancamentos where id = any(ids) order by vencimento, criado, id for update loop
    if l.espaco <> c.espaco or l.cliente_id is distinct from c.id or l.tipo <> 'entrada' or l.estorno_de is not null then raise exception 'Conta não encontrada.'; end if;
    if l.unidade_id is not null then perform ans_privado.exige_unidade(l.espaco, l.unidade_id); end if;
    if l.pago_em is not null then raise exception 'A conta “%” já foi paga. Atualize a tela.', l.descricao; end if;
    if exists (select 1 from public.ans_acordo_parcelas z join public.ans_acordos w on w.id = z.acordo_id and w.desfeito_em is null where z.lancamento_id = l.id) then raise exception 'A conta “%” já está em um acordo. Desfaça o acordo antes de fazer outro.', l.descricao; end if;
    if exists (select 1 from public.ans_boletos b where b.lancamento_id = l.id and b.situacao in ('pendente','emitido','vencido')) then raise exception 'A conta “%” tem boleto emitido. Cancele o boleto antes de fazer o acordo.', l.descricao; end if;
    tot := tot + l.valor; vis := vis or l.vencimento < h; i := i + 1;
  end loop;
  if i <> cardinality(ids) then raise exception 'Conta não encontrada.'; end if;
  if not vis then raise exception 'O acordo é para conta vencida. Escolha pelo menos uma.'; end if;
  for x in select * from jsonb_array_elements(p -> 'parcelas') loop
    fatia := round((x ->> 'valor')::numeric, 2); pv := (x ->> 'vencimento')::date;
    if fatia is null or fatia <= 0 then raise exception 'Confira o valor das parcelas.'; end if;
    if pv is null or pv < h or pv > h + 1900 or pv < ant then raise exception 'Confira as datas das parcelas: de hoje em diante e em ordem.'; end if;
    ant := pv; som := som + fatia;
  end loop;
  if som <> tot then raise exception 'A soma das parcelas precisa dar %, o total das contas.', ans_privado.vd_reais(tot); end if;
  insert into public.ans_acordos (espaco, cliente_id, total, parcelas, obs, por) values (c.espaco, c.id, tot, n, nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''), auth.uid()) returning id into a;
  perform set_config('ans.g9_acordo', '1', true);
  i := 0; resta := 0;
  for l in select * from public.ans_lancamentos where id = any(ids) order by vencimento, criado, id loop
    insert into public.ans_acordo_contas (espaco, acordo_id, lancamento_id, pedido_id, descricao, valor, vencimento) values (l.espaco, a, l.id, l.pedido_id, l.descricao, l.valor, l.vencimento) returning id into k;
    falta := l.valor; prim := true;
    while falta > 0 loop
      if resta = 0 then x := (p -> 'parcelas') -> i; i := i + 1; resta := round((x ->> 'valor')::numeric, 2); pv := (x ->> 'vencimento')::date; end if;
      fatia := least(falta, resta); falta := falta - fatia; resta := resta - fatia; d := left(l.descricao, 175) || ' · acordo ' || i || '/' || n;
      if prim then update public.ans_lancamentos set valor = fatia, vencimento = pv, descricao = d where id = l.id; nl := l.id; prim := false;
      else
        -- cada fatia de conta de contrato fica no mesmo mês de competência, em outro dia, para o contrato somar certo
        cp := l.competencia; if l.fixo_id is not null then select min(g)::date into cp from generate_series(date_trunc('month', l.competencia), date_trunc('month', l.competencia) + interval '1 month - 1 day', interval '1 day') g
          where not exists (select 1 from public.ans_lancamentos z where z.fixo_id = l.fixo_id and z.competencia = g::date); if cp is null then raise exception 'Use menos parcelas para a conta “%”.', l.descricao; end if; end if;
        -- não é venda nova: entra sem cliente e recebe o cliente em seguida, para não cair no aviso de fiado
        insert into public.ans_lancamentos (espaco, unidade_id, tipo, descricao, categoria, favorecido, valor, vencimento, pedido_id, fixo_id, competencia, criado_por) values (l.espaco, l.unidade_id, l.tipo, left(l.descricao, 175) || ' (resto)', l.categoria, l.favorecido, fatia, pv, l.pedido_id, l.fixo_id, cp, auth.uid()) returning id into nl;
        update public.ans_lancamentos set cliente_id = l.cliente_id, descricao = d where id = nl;
      end if;
      insert into public.ans_acordo_parcelas (lancamento_id, espaco, acordo_id, conta_id, parcela) values (nl, l.espaco, a, k, i) on conflict (lancamento_id) do update set acordo_id = excluded.acordo_id, conta_id = excluded.conta_id, parcela = excluded.parcela;
    end loop;
  end loop;
  perform set_config('ans.g9_acordo', '', true);
  insert into public.ans_notas (espaco, cliente_id, tipo, texto) values (c.espaco, c.id, 'evento', 'Fez acordo de ' || ans_privado.vd_reais(tot) || ' em ' || n || case when n = 1 then ' parcela' else ' parcelas' end);
  return a;
end $$;
create or replace function public.ans_g9_acordo_receber(p_acordo uuid, p_parcela int, p_forma text) returns numeric language plpgsql security definer set search_path = '' as $$
declare a public.ans_acordos; l record; t numeric := 0;
begin
  select * into a from public.ans_acordos where id = p_acordo for update;
  if a.id is null or not coalesce(nexo_privado.sou_membro(a.espaco), false) or a.desfeito_em is not null then raise exception 'Acordo não encontrado.'; end if;
  perform ans_privado.exige(a.espaco, 'financeiro');
  perform 1 from public.ans_pedidos where id in (select z.pedido_id from public.ans_lancamentos z join public.ans_acordo_parcelas x on x.lancamento_id = z.id where x.acordo_id = a.id and x.parcela = p_parcela) order by id for update;
  for l in select z.id, z.valor from public.ans_acordo_parcelas x join public.ans_lancamentos z on z.id = x.lancamento_id where x.acordo_id = a.id and x.parcela = p_parcela and z.pago_em is null order by z.id loop
    perform public.ans_baixar(l.id, p_forma); t := t + l.valor; end loop;
  if t = 0 then raise exception 'Esta parcela já foi recebida.'; end if;
  return t;
end $$;
create or replace function public.ans_g9_acordo_desfazer(p_acordo uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.ans_acordos; k public.ans_acordo_contas; l public.ans_lancamentos; s numeric; fica uuid;
begin
  select * into a from public.ans_acordos where id = p_acordo for update;
  if a.id is null or not coalesce(nexo_privado.sou_membro(a.espaco), false) or a.desfeito_em is not null then raise exception 'Acordo não encontrado.'; end if;
  perform ans_privado.exige(a.espaco, 'financeiro'); perform ans_privado.exige_plano(a.espaco, 'financeiro');
  for l in select z.* from public.ans_acordo_parcelas x join public.ans_lancamentos z on z.id = x.lancamento_id where x.acordo_id = a.id for update of z loop
    if l.unidade_id is not null then perform ans_privado.exige_unidade(l.espaco, l.unidade_id); end if;
    if exists (select 1 from public.ans_boletos b where b.lancamento_id = l.id and b.situacao in ('pendente','emitido','vencido')) then raise exception 'Uma parcela tem boleto emitido. Cancele o boleto antes de desfazer o acordo.'; end if;
  end loop;
  perform set_config('ans.g9_acordo', '1', true);
  for k in select * from public.ans_acordo_contas where acordo_id = a.id loop
    select sum(z.valor), (array_agg(z.id order by (z.id = k.lancamento_id) desc, z.criado, z.id))[1] into s, fica from public.ans_acordo_parcelas x join public.ans_lancamentos z on z.id = x.lancamento_id where x.conta_id = k.id and z.pago_em is null;
    if fica is null then continue; end if; -- tudo desta conta já foi pago
    insert into public.ans_lancamentos_cancelados (id, espaco, pedido_id, dados, motivo, por) select z.id, z.espaco, z.pedido_id, to_jsonb(z), 'Acordo desfeito: o valor voltou para a conta original', auth.uid() from public.ans_acordo_parcelas x join public.ans_lancamentos z on z.id = x.lancamento_id where x.conta_id = k.id and z.pago_em is null and z.id <> fica on conflict (id) do nothing;
    delete from public.ans_lancamentos z using public.ans_acordo_parcelas x where x.lancamento_id = z.id and x.conta_id = k.id and z.pago_em is null and z.id <> fica;
    update public.ans_lancamentos set valor = s, vencimento = k.vencimento, descricao = k.descricao where id = fica;
  end loop;
  update public.ans_acordos set desfeito_em = now(), desfeito_por = auth.uid() where id = a.id;
  perform set_config('ans.g9_acordo', '', true);
  insert into public.ans_notas (espaco, cliente_id, tipo, texto) values (a.espaco, a.cliente_id, 'evento', 'Desfez o acordo de ' || ans_privado.vd_reais(a.total) || '. O que faltava voltou para as contas originais');
end $$;
create or replace function public.ans_g9_acordos(p_cliente uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ans_clientes;
begin
  select * into c from public.ans_clientes where id = p_cliente;
  if not ans_privado.g9_vejo_cliente(c) then raise exception 'Cliente não encontrado.'; end if;
  if not coalesce(ans_privado.pode(c.espaco, 'financeiro'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  return jsonb_build_object('contas', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'descricao', l.descricao, 'valor', l.valor, 'vencimento', l.vencimento, 'boleto', exists (select 1 from public.ans_boletos b where b.lancamento_id = l.id and b.situacao in ('pendente','emitido','vencido'))) order by l.vencimento, l.criado)
      from public.ans_lancamentos l where l.cliente_id = c.id and l.espaco = c.espaco and l.tipo = 'entrada' and l.pago_em is null and l.estorno_de is null and (l.unidade_id is null or l.unidade_id in (select ans_privado.minhas_unidades()))
        and not exists (select 1 from public.ans_acordo_parcelas x join public.ans_acordos w on w.id = x.acordo_id and w.desfeito_em is null where x.lancamento_id = l.id)), '[]'),
    'acordos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'total', a.total, 'parcelas', a.parcelas, 'obs', a.obs, 'criado', a.criado, 'quem', ans_privado.nome_de(a.espaco, a.por), 'desfeito_em', a.desfeito_em, 'desfeito_por', ans_privado.nome_de(a.espaco, a.desfeito_por),
      'originais', coalesce((select jsonb_agg(jsonb_build_object('descricao', k.descricao, 'valor', k.valor, 'vencimento', k.vencimento, 'pedido_id', k.pedido_id) order by k.vencimento) from public.ans_acordo_contas k where k.acordo_id = a.id), '[]'),
      'fatias', case when a.desfeito_em is null then coalesce((select jsonb_agg(jsonb_build_object('n', q.parcela, 'valor', q.valor, 'aberto', q.aberto, 'vencimento', q.ven, 'pago_em', q.pago, 'devolvido', q.dev) order by q.parcela) from (select x.parcela, sum(l.valor) valor, coalesce(sum(l.valor) filter (where l.pago_em is null), 0) aberto, max(l.vencimento) ven, max(l.pago_em) pago, bool_or(exists (select 1 from public.ans_lancamentos y where y.estorno_de = l.id)) dev
        from public.ans_acordo_parcelas x join public.ans_lancamentos l on l.id = x.lancamento_id where x.acordo_id = a.id group by 1) q), '[]') end) order by a.criado desc) from public.ans_acordos a where a.cliente_id = c.id), '[]'));
end $$;
-- igual ao 08-servicos.sql; muda só isto: ao unir cadastros repetidos o local acompanha o cliente que fica
create or replace function ans_privado.servico_vinculos() returns trigger language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new);
begin
  if j ->> 'local_id' is not null and not exists (select 1 from public.ans_locais l where l.id = (j ->> 'local_id')::uuid and l.espaco = new.espaco and (j ->> 'cliente_id' is null or l.cliente_id = (j ->> 'cliente_id')::uuid)) then raise exception 'Este local é de outro cliente.'; end if;
  if j ->> 'garantia_de' is not null and not exists (select 1 from public.ans_pedidos x where x.id = (j ->> 'garantia_de')::uuid and x.espaco = new.espaco) then raise exception 'Vínculo inválido: registro de outra empresa.'; end if;
  if j ->> 'contrato_id' is not null and not exists (select 1 from public.ans_contratos x where x.id = (j ->> 'contrato_id')::uuid and x.espaco = new.espaco) then raise exception 'Vínculo inválido: registro de outra empresa.'; end if;
  if tg_table_name = 'ans_locais' and tg_op = 'UPDATE' and new.cliente_id <> old.cliente_id and coalesce(current_setting('ans.unindo', true), '') <> old.cliente_id::text then raise exception 'O local não muda de cliente.'; end if;
  return new;
end $$;
-- igual ao 04-funcoes.sql, levando junto tudo o que é do cadastro que some
create or replace function public.ans_unir_clientes(p_fica uuid, p_some uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.ans_clientes; b public.ans_clientes; t record;
begin
  if p_fica is null or p_some is null or p_fica = p_some then raise exception 'Escolha dois clientes diferentes.'; end if;
  select * into a from public.ans_clientes where id = p_fica for update; select * into b from public.ans_clientes where id = p_some for update;
  if a.id is null or b.id is null or a.espaco <> b.espaco or not nexo_privado.sou_membro(a.espaco) then raise exception 'Cliente não encontrado.'; end if;
  perform ans_privado.exige(a.espaco, 'gestao'); if not ans_privado.na_unidade(a.espaco, null) then raise exception 'A sua conta não entra em todas as unidades.'; end if;
  -- leva tudo o que aponta para o cadastro que some (contrato, local, aparelho, documento, conta...). Crédito com saldo continua barrado pela regra de Vendas
  -- cuidados do local (criança, animal, alergia): os dois cadastros têm, vale a soma dos dois
  update public.ans_dedet_restricoes r set crianca = r.crianca or o.crianca, animal = r.animal or o.animal, aquario = r.aquario or o.aquario, alergia = r.alergia or o.alergia,
    horario = left(nullif(concat_ws(' / ', r.horario, o.horario), ''), 120), obs = left(nullif(concat_ws(' / ', r.obs, o.obs), ''), 400), atualizado = now()
    from public.ans_dedet_restricoes o where r.cliente_id = a.id and o.cliente_id = b.id and r.local_id is null and o.local_id is null;
  if found then delete from public.ans_dedet_restricoes where cliente_id = b.id and local_id is null; end if;
  perform set_config('ans.unindo', b.id::text, true);
  for t in select k.conrelid::regclass::text tab, y.attname col from pg_catalog.pg_constraint k join pg_catalog.pg_attribute y on y.attrelid = k.conrelid and y.attnum = k.conkey[1]
      where k.contype = 'f' and k.confrelid = 'public.ans_clientes'::regclass order by k.conrelid <> 'public.ans_locais'::regclass, 1 loop -- o local vai antes de quem aponta para ele
    if t.tab = 'public.ans_credito_mov' and coalesce((select sum(m.valor) from public.ans_credito_mov m where m.cliente_id = b.id), 0) <> 0 then continue; end if;
    begin
      execute format('update %s set %I = $1 where %I = $2', t.tab, t.col, t.col) using a.id, b.id;
    exception when unique_violation then
      -- uma ficha por cliente: fica a do cadastro que continua. O resto não pode sumir calado
      if t.tab not in ('public.ans_cliente_venda','public.ans_clientes_fiscal','public.ans_dedet_clientes','ans_privado.boleto_clientes') then
        raise exception 'Os dois cadastros têm % com o mesmo nome. Mude o nome em um deles e una de novo.', case t.tab when 'public.ans_dedet_pontos' then 'ponto de isca' when 'public.ans_dedet_setores' then 'setor' else 'registro' end; end if;
    end;
  end loop;
  perform set_config('ans.unindo', '', true);
  update public.ans_clientes set telefone = coalesce(telefone, b.telefone), email = coalesce(email, b.email), documento = coalesce(documento, b.documento), endereco = coalesce(endereco, b.endereco), contato = coalesce(contato, b.contato), grupo = coalesce(grupo, b.grupo), aniversario = coalesce(aniversario, b.aniversario), origem = coalesce(origem, b.origem), retorno = coalesce(retorno, b.retorno), retorno_nota = coalesce(retorno_nota, b.retorno_nota), obs = nullif(left(concat_ws(E'\n', obs, b.obs), 2000), '') where id = a.id;
  delete from public.ans_clientes where id = b.id; insert into public.ans_apagados (espaco, tabela, registro) values (b.espaco, 'clientes', b.id);
end $$;

-- ------------------------------------------------------------ 7 · linha do tempo do atendimento (sem dinheiro)
-- o salvar do pedido apaga e regrava os itens; aqui fica só a diferença de quantidade de cada gravação
create table if not exists public.ans_pedido_itens_log (espaco uuid not null references public.nexo_espacos(id) on delete cascade, pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, tx bigint not null, chave text not null, descricao text not null, qtd numeric(14,3) not null, usuario uuid, criado timestamptz not null default now(), primary key (pedido_id, tx, chave));
create index if not exists ans_pil_e on public.ans_pedido_itens_log (espaco);
alter table public.ans_pedido_itens_log enable row level security; revoke all on public.ans_pedido_itens_log from public, anon, authenticated;
create or replace function ans_privado.g9_item_log() returns trigger language plpgsql security definer set search_path = '' as $$
declare p public.ans_pedidos; x record;
begin
  if coalesce(current_setting('ans.limpando', true), '') = '1' then return null; end if;
  begin
    select * into p from public.ans_pedidos where id = case when tg_op = 'DELETE' then old.pedido_id else new.pedido_id end;
    if p.id is null or p.criado = now() then return null; end if;
    for x in select coalesce(z.item_id::text, lower(z.descricao)) chave, z.descricao, z.q from (
        select old.item_id, old.descricao, -coalesce(old.qtd_un, old.qtd) q where tg_op <> 'INSERT' union all select new.item_id, new.descricao, coalesce(new.qtd_un, new.qtd) where tg_op <> 'DELETE') z loop
      insert into public.ans_pedido_itens_log as g (espaco, pedido_id, tx, chave, descricao, qtd, usuario) values (p.espaco, p.id, txid_current(), x.chave, x.descricao, x.q, auth.uid())
        on conflict (pedido_id, tx, chave) do update set qtd = g.qtd + excluded.qtd, descricao = excluded.descricao;
    end loop;
    delete from public.ans_pedido_itens_log where pedido_id = p.id and tx = txid_current() and qtd = 0; -- regravou igual: não mudou nada
  exception when others then raise warning 'linha do tempo: %', sqlerrm; end; -- nunca derruba a gravação do pedido
  return null;
end $$;
drop trigger if exists g9_item_log on public.ans_pedido_itens;
drop trigger if exists g9_item_log_u on public.ans_pedido_itens;
create trigger g9_item_log after insert or delete on public.ans_pedido_itens for each row execute function ans_privado.g9_item_log();
create trigger g9_item_log_u after update of qtd, item_id on public.ans_pedido_itens for each row execute function ans_privado.g9_item_log();

create or replace function public.ans_g9_linha(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  if not coalesce(ans_privado.vejo_pedido(p_pedido), false) then raise exception 'Pedido não encontrado.'; end if;
  select * into v from public.ans_pedidos where id = p_pedido;
  return coalesce((select jsonb_agg(z.j order by z.em, z.o) from (
    select h.criado em, h.id::text o, jsonb_strip_nulls(jsonb_build_object('em', h.criado, 'quem', case when h.usuario is not null then ans_privado.nome_de(v.espaco, h.usuario) end, 'criou', h.acao = 'insert',
        'tecnico', case when h.depois ? 'responsavel' and (h.acao = 'update' or h.depois ->> 'responsavel' is not null) then jsonb_build_object('de', ans_privado.nome_de(v.espaco, nullif(h.antes ->> 'responsavel', '')::uuid), 'para', coalesce(ans_privado.nome_de(v.espaco, nullif(h.depois ->> 'responsavel', '')::uuid), '')) end,
        'horario', case when h.depois ? 'agendado' and (h.acao = 'update' or h.depois ->> 'agendado' is not null) then jsonb_build_object('de', h.antes ->> 'agendado', 'para', coalesce(h.depois ->> 'agendado', '')) end,
        'prazo', case when h.depois ? 'prazo' and (h.acao = 'update' or h.depois ->> 'prazo' is not null) then jsonb_build_object('de', h.antes ->> 'prazo', 'para', coalesce(h.depois ->> 'prazo', '')) end,
        'etapa', case when h.depois ? 'etapa' then jsonb_build_object('de', h.antes ->> 'etapa', 'para', h.depois ->> 'etapa') end,
        'chegou', case when h.acao = 'update' then h.depois ->> 'chegou_em' end, 'saiu', case when h.acao = 'update' then h.depois ->> 'saiu_em' end,
        'resposta', case when h.acao = 'update' then h.depois ->> 'resposta' end)) j
      from public.ans_historico h where h.espaco = v.espaco and h.tabela = 'pedidos' and h.registro = v.id
        and (h.acao = 'insert' or (h.acao = 'update' and h.depois ?| array['responsavel','agendado','prazo','etapa','chegou_em','saiu_em','resposta']))
    union all select g.criado, 'z' || g.chave, jsonb_build_object('em', g.criado, 'quem', ans_privado.nome_de(v.espaco, g.usuario), 'item', g.descricao, 'qtd', g.qtd) from public.ans_pedido_itens_log g where g.pedido_id = v.id and g.qtd <> 0) z), '[]');
end $$;
create index if not exists ans_hist_reg on public.ans_historico (registro) where tabela = 'pedidos';

-- ------------------------------------------------------------ 8 · comissão só depois da garantia (desligada por padrão)
-- igual ao 44-geral8.sql. Com a opção ligada, o que está na garantia fica "a liberar" (em_garantia). Ligar não cria dívida para quem já recebeu
create or replace function public.ans_comissoes_mes(p_espaco uuid, p_mes date, p_usuario uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m date := date_trunc('month', coalesce(p_mes, ans_privado.hoje()))::date; i timestamptz; f timestamptz; ve boolean; vb boolean; ids uuid[]; r jsonb; cg boolean; h date := ans_privado.hoje();
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'financeiro');
  i := m::timestamp at time zone 'America/Sao_Paulo'; f := (m + interval '1 month')::timestamp at time zone 'America/Sao_Paulo';
  ve := ans_privado.pode(p_espaco, 'financeiro'); if not ve then p_usuario := auth.uid(); end if;
  vb := ve and ans_privado.acao(p_espaco, 'custo'); -- base de comissão sobre lucro mostra o lucro: só para quem vê custo e lucro (acao: 11-admin)
  select coalesce(g9_comissao_garantia, false) into cg from public.ans_config where espaco = p_espaco;
  select coalesce(array_agg(x.id), '{}') into ids from public.ans_pedidos x where x.espaco = p_espaco and x.etapa = 'concluido' and x.concluido_em >= i and x.concluido_em < f
    and (not ve or x.unidade_id in (select ans_privado.minhas_unidades()))
    and (p_usuario is null or coalesce(x.responsavel, x.criado_por) = p_usuario or exists (select 1 from public.ans_comissao_partes cp where cp.pedido_id = x.id and cp.usuario = p_usuario));
  with l as (select * from ans_privado.comissao_linhas(p_espaco, ids) x where x.usuario is not null and (p_usuario is null or x.usuario = p_usuario)),
  pp as (select l.pedido_id, l.usuario, sum(l.venda * l.parte / 100) venda, sum(l.devolvido * l.parte / 100) devolvido, sum(l.base) base, sum(l.valor) comissao from l group by 1, 2),
  pz as (select pp.*, case when p.total > 0 then least(1, greatest(0, p.pago / p.total)) else 1 end fp, coalesce(cg and coalesce(p.garantia_dias, 0) > 0 and (p.concluido_em at time zone 'America/Sao_Paulo')::date + p.garantia_dias >= h, false) preso from pp join public.ans_pedidos p on p.id = pp.pedido_id),
  pe as (select z.usuario, count(*) pedidos, round(sum(z.venda), 2) vendido, round(sum(z.devolvido), 2) devolvido, case when vb or not exists (select 1 from l where l.usuario = z.usuario and l.tipo = 'lucro') then round(sum(z.base), 2) end base, round(sum(z.comissao), 2) comissao, coalesce(round(sum(z.comissao * z.fp) filter (where not z.preso), 2), 0) liberado, coalesce(round(sum(z.comissao * z.fp) filter (where z.preso), 2), 0) em_garantia from pz z group by 1),
  mv as (select c.usuario, c.valor, x.pago_em is not null quitado from public.ans_comissao_pagas c join public.ans_lancamentos x on x.id = c.lancamento_id
      where c.espaco = p_espaco and c.mes = m and (p_usuario is null or c.usuario = p_usuario) and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = c.lancamento_id)
    union all select a.usuario, case when a.mes_pago = m then a.valor else -a.valor end, true from public.ans_g8_abates a
      where a.espaco = p_espaco and (a.mes_pago = m or a.mes_origem = m) and (p_usuario is null or a.usuario = p_usuario) and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = a.lancamento_id)),
  pg as (select mv.usuario, round(sum(mv.valor) filter (where mv.quitado), 2) pago, round(sum(mv.valor) filter (where not mv.quitado), 2) agendado from mv group by 1),
  gente as (select usuario from pe union select usuario from pg)
  select jsonb_build_object('mes', m, 'todos', ve,
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('usuario', g.usuario, 'nome', ans_privado.nome_de(p_espaco, g.usuario), 'pedidos', coalesce(pe.pedidos, 0), 'vendido', coalesce(pe.vendido, 0), 'devolvido', coalesce(pe.devolvido, 0),
      'base', case when pe.usuario is null then 0 else pe.base end, 'comissao', coalesce(pe.comissao, 0), 'liberado', coalesce(pe.liberado, 0), 'pago', coalesce(pg.pago, 0), 'agendado', coalesce(pg.agendado, 0),
      'a_pagar', greatest(coalesce(pe.liberado, 0) - coalesce(pg.pago, 0) - coalesce(pg.agendado, 0), least(0, coalesce(pe.liberado, 0) + coalesce(pe.em_garantia, 0) - coalesce(pg.pago, 0) - coalesce(pg.agendado, 0))),
      'em_garantia', coalesce(pe.em_garantia, 0), 'falta_cliente', coalesce(pe.comissao, 0) - coalesce(pe.liberado, 0) - coalesce(pe.em_garantia, 0))
      || coalesce((select jsonb_build_object('a_descontar', sum(d.valor)) from ans_privado.g8_dividas(p_espaco, g.usuario, m) d having sum(d.valor) > 0), '{}') order by coalesce(pe.comissao, 0) desc)
      from gente g left join pe on pe.usuario = g.usuario left join pg on pg.usuario = g.usuario), '[]'),
    'linhas', case when p_usuario is not null then coalesce((select jsonb_agg(jsonb_build_object('pedido_id', l.pedido_id, 'numero', p.numero, 'titulo', p.titulo, 'cliente', c.nome, 'dia', (p.concluido_em at time zone 'America/Sao_Paulo')::date,
      'item', l.item, 'parte', l.parte, 'venda', round(l.venda * l.parte / 100, 2), 'devolvido', round(l.devolvido * l.parte / 100, 2), 'base', case when vb or l.tipo <> 'lucro' then round(l.base, 2) end, 'tipo', l.tipo, 'pct', case when vb or l.tipo <> 'lucro' then l.pct end, 'regra', l.regra,
      'comissao', round(l.valor, 2), 'pago_cliente', case when p.total > 0 then round(least(1, greatest(0, p.pago / p.total)) * 100) else 100 end, 'garantia_ate', gz.ate, 'liberado', case when gz.ate is not null then 0 else round(l.valor * case when p.total > 0 then least(1, greatest(0, p.pago / p.total)) else 1 end, 2) end)
      order by p.concluido_em, p.numero) from l join public.ans_pedidos p on p.id = l.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
      left join lateral (select (p.concluido_em at time zone 'America/Sao_Paulo')::date + p.garantia_dias ate where cg and coalesce(p.garantia_dias, 0) > 0 and (p.concluido_em at time zone 'America/Sao_Paulo')::date + p.garantia_dias >= h) gz on true), '[]') end,
    'pagamentos', case when p_usuario is not null then coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'valor', c.valor, 'criado', c.criado, 'por', ans_privado.nome_de(p_espaco, c.por), 'pago_em', x.pago_em, 'vencimento', x.vencimento, 'forma', x.forma,
      'devolvido', exists (select 1 from public.ans_lancamentos y where y.estorno_de = c.lancamento_id)) order by c.criado) from public.ans_comissao_pagas c join public.ans_lancamentos x on x.id = c.lancamento_id where c.espaco = p_espaco and c.mes = m and c.usuario = p_usuario), '[]') end) into r;
  return r;
end $$;

-- ------------------------------------------------------------ quem pode chamar o quê
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and (p.proname like 'ans\_g9\_%' or p.proname in ('ans_comissoes_mes','ans_unir_clientes'))) or (ns.nspname = 'ans_privado' and (p.proname like 'g9\_%' or p.proname in ('regra_pedido','servico_vinculos'))) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
