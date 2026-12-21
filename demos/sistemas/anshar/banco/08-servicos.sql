-- Anshar · funções novas de Serviços (21/12/2026). Rodar depois do 06. Manter igual em banco/ e app/banco/.
-- R60 contrato de manutenção que cria a visita e a mensalidade sozinho · R62 voltou em garantia · R64 prazo por etapa e link de acompanhamento
-- R65 vários locais por cliente · R67 cancelar com motivo e reabrir. Só acrescenta: não troca nenhuma função que já existe.

-- ------------------------------------------------------------ R65 locais do cliente (matriz, filial, casa de praia)
create table public.ans_locais (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, cliente_id uuid not null references public.ans_clientes(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 80), endereco text check (char_length(endereco) <= 240), contato text check (char_length(contato) <= 120), telefone text check (char_length(telefone) <= 30),
  horario text check (char_length(horario) <= 120), obs text check (char_length(obs) <= 1000), ativo boolean not null default true, criado timestamptz not null default now());
create index ans_locais_cliente on public.ans_locais (cliente_id);
create index ans_locais_espaco on public.ans_locais (espaco);
alter table public.ans_equipamentos add column local_id uuid references public.ans_locais(id) on delete set null;
create index ans_equip_local on public.ans_equipamentos (local_id) where local_id is not null;

-- ------------------------------------------------------------ R60 contratos de manutenção
create table public.ans_contratos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, unidade_id uuid not null references public.ans_unidades(id), numero int not null,
  cliente_id uuid not null references public.ans_clientes(id) on delete cascade, local_id uuid references public.ans_locais(id) on delete set null,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 160), itens jsonb not null default '[]' check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 50),
  equipamentos uuid[] not null default '{}' check (cardinality(equipamentos) <= 300), lista jsonb not null default '[]' check (jsonb_typeof(lista) = 'array' and jsonb_array_length(lista) <= 60),
  cada_meses int not null check (cada_meses in (1,2,3,4,6,12)), inicio date not null, fim date, proxima date not null, hora time not null default '08:00', duracao int not null default 60 check (duracao between 15 and 1440),
  antecedencia int not null default 15 check (antecedencia between 0 and 60), valor numeric(12,2) not null default 0 check (valor >= 0), dia_cobranca int check (dia_cobranca between 1 and 28),
  fixo_id uuid references public.ans_fixos(id) on delete set null, responsavel uuid, situacao text not null default 'ativo' check (situacao in ('ativo','encerrado')), obs text check (char_length(obs) <= 1000),
  criado_por uuid default auth.uid(), criado timestamptz not null default now(), check (fim is null or fim >= inicio), unique (espaco, numero));
create index ans_contratos_prox on public.ans_contratos (espaco, situacao, proxima);
create index ans_contratos_cliente on public.ans_contratos (cliente_id);
create index ans_contratos_unidade on public.ans_contratos (unidade_id);
create index ans_contratos_fixo on public.ans_contratos (fixo_id) where fixo_id is not null;
create index ans_contratos_local on public.ans_contratos (local_id) where local_id is not null;

-- ------------------------------------------------------------ o que o pedido ganha
alter table public.ans_config add column prazo_etapas jsonb not null default '{"orcamento":3,"fila":3,"fazendo":5,"pronto":3}' check (jsonb_typeof(prazo_etapas) = 'object' and char_length(prazo_etapas::text) <= 300);
alter table public.ans_pedidos add column local_id uuid references public.ans_locais(id) on delete set null,
  add column garantia_de uuid references public.ans_pedidos(id) on delete set null, add column garantia_cobra boolean not null default false,
  add column contrato_id uuid references public.ans_contratos(id) on delete set null, add column contrato_data date,
  add column etapa_desde timestamptz, add column etapa_antes text check (etapa_antes in ('orcamento','fila','fazendo','pronto','concluido','cancelado')),
  add column motivo_tipo text check (motivo_tipo in ('desistiu','preco','prazo','outro_lugar','sem_peca','duplicado','erro','contrato','outro')), add column cancelado_por uuid, add column cancelado_em timestamptz,
  add column token_acomp uuid not null default gen_random_uuid(), add column recado_cliente text check (char_length(recado_cliente) <= 300);
-- desde quando o pedido está na etapa: pela última mudança registrada no histórico do pedido (sem disparar avisos nem histórico para os pedidos antigos)
alter table public.ans_pedidos disable trigger user;
update public.ans_pedidos p set etapa_desde = coalesce((select max(n.criado) from public.ans_notas n where n.pedido_id = p.id and n.tipo = 'evento'), case when p.etapa = 'concluido' then p.concluido_em end, p.criado),
  cancelado_em = case when p.etapa = 'cancelado' then coalesce((select max(n.criado) from public.ans_notas n where n.pedido_id = p.id and n.tipo = 'evento' and n.texto like 'Cancelou%'), p.criado) end;
alter table public.ans_pedidos enable trigger user;
alter table public.ans_pedidos alter column etapa_desde set default now(), alter column etapa_desde set not null;
create unique index ans_pedidos_acomp on public.ans_pedidos (token_acomp);
create index ans_pedidos_local on public.ans_pedidos (local_id) where local_id is not null;
create index ans_pedidos_garantia on public.ans_pedidos (garantia_de) where garantia_de is not null;
create index ans_pedidos_garantia_q on public.ans_pedidos (espaco, criado desc) where garantia_de is not null;
create unique index ans_pedidos_contrato on public.ans_pedidos (contrato_id, contrato_data) where contrato_id is not null;
create index ans_pedidos_cancelado on public.ans_pedidos (espaco, cancelado_em desc) where etapa = 'cancelado';
create index ans_pedidos_vivos on public.ans_pedidos (espaco, etapa, etapa_desde) where etapa in ('orcamento','fila','fazendo','pronto');

-- vínculos sempre do mesmo cliente e da mesma empresa
create function ans_privado.servico_vinculos() returns trigger language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new);
begin
  if j ->> 'local_id' is not null and not exists (select 1 from public.ans_locais l where l.id = (j ->> 'local_id')::uuid and l.espaco = new.espaco and (j ->> 'cliente_id' is null or l.cliente_id = (j ->> 'cliente_id')::uuid)) then raise exception 'Este local é de outro cliente.'; end if;
  if j ->> 'garantia_de' is not null and not exists (select 1 from public.ans_pedidos x where x.id = (j ->> 'garantia_de')::uuid and x.espaco = new.espaco) then raise exception 'Vínculo inválido: registro de outra empresa.'; end if;
  if j ->> 'contrato_id' is not null and not exists (select 1 from public.ans_contratos x where x.id = (j ->> 'contrato_id')::uuid and x.espaco = new.espaco) then raise exception 'Vínculo inválido: registro de outra empresa.'; end if;
  if tg_table_name = 'ans_locais' and tg_op = 'UPDATE' and new.cliente_id <> old.cliente_id then raise exception 'O local não muda de cliente.'; end if;
  return new;
end $$;
create trigger servico_vinculos before insert or update on public.ans_pedidos for each row execute function ans_privado.servico_vinculos();
create trigger servico_vinculos before insert or update on public.ans_equipamentos for each row execute function ans_privado.servico_vinculos();
create trigger servico_vinculos before insert or update on public.ans_contratos for each row execute function ans_privado.servico_vinculos();
create trigger servico_vinculos before insert or update on public.ans_locais for each row execute function ans_privado.servico_vinculos();
create trigger mesmo_espaco before insert or update on public.ans_locais for each row execute function ans_privado.mesmo_espaco();
create trigger mesmo_espaco before insert or update on public.ans_contratos for each row execute function ans_privado.mesmo_espaco();
create trigger anota after insert or update or delete on public.ans_contratos for each row execute function ans_privado.anota();

-- contrato com produto (mercadoria que sai do estoque): só a gestão monta, muda ou renova. Contrato só de serviço segue com quem vende
create function ans_privado.contrato_tem_produto(e uuid, its jsonb) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from jsonb_array_elements(coalesce(its, '[]')) x join public.ans_itens i on i.id = nullif(x ->> 'item_id', '')::uuid and i.espaco = e where i.tipo <> 'servico') $$;
-- etapa: guarda desde quando, de onde veio e quem cancelou. Visita de contrato e retorno dentro da garantia não cobram serviço: não esperam liberação de desconto.
-- Produto a preço baixo continua esperando o gerente (a visita gerada de contrato aprovado pela gestão já sai liberada em gerar_visitas_de)
create function ans_privado.etapa_muda() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.etapa is distinct from old.etapa then
    new.etapa_desde := now(); new.etapa_antes := old.etapa;
    if new.etapa = 'cancelado' then new.cancelado_por := auth.uid(); new.cancelado_em := now(); else new.motivo_tipo := null; new.cancelado_por := null; new.cancelado_em := null; end if;
  end if;
  if new.trava is not null and (new.contrato_id is not null or (new.garantia_de is not null and not new.garantia_cobra))
    and not exists (select 1 from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id where x.pedido_id = new.id and i.tipo <> 'servico') then new.trava := null; end if;
  return new;
end $$;
create trigger etapa_muda before update on public.ans_pedidos for each row execute function ans_privado.etapa_muda();

-- ------------------------------------------------------------ segurança por linha
alter table public.ans_locais enable row level security; revoke all on public.ans_locais from anon, authenticated;
alter table public.ans_contratos enable row level security; revoke all on public.ans_contratos from anon, authenticated;
grant select, delete, insert (espaco, cliente_id, nome, endereco, contato, telefone, horario, obs), update (nome, endereco, contato, telefone, horario, obs, ativo) on public.ans_locais to authenticated;
grant select on public.ans_contratos to authenticated; -- contrato só muda pelas funções
grant insert (local_id), update (local_id) on public.ans_equipamentos to authenticated;
create policy le on public.ans_locais for select to authenticated using (espaco in (select ans_privado.meus('vertudo')) or exists (select 1 from public.ans_clientes c where c.id = ans_locais.cliente_id));
create policy cria on public.ans_locais for insert to authenticated with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'cadastra') and exists (select 1 from public.ans_clientes c where c.id = cliente_id));
create policy muda on public.ans_locais for update to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'cadastra')) with check (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'cadastra'));
create policy apaga on public.ans_locais for delete to authenticated using (ans_privado.grava(espaco) and ans_privado.pode(espaco, 'cadastra'));
create policy le on public.ans_contratos for select to authenticated using (espaco in (select ans_privado.meus('vertudo')) and unidade_id in (select ans_privado.minhas_unidades()));

-- ------------------------------------------------------------ R65 pedido no local do cliente; R64 recado que o cliente lê no acompanhamento
create function public.ans_servico_dados(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); l public.ans_locais;
begin
  if p ? 'local_id' then
    if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
    if v.etapa in ('concluido','cancelado') then raise exception 'Este pedido já foi encerrado. Reabra antes de mudar.'; end if;
    if nullif(p ->> 'local_id', '') is null then update public.ans_pedidos set local_id = null where id = v.id;
    else
      select * into l from public.ans_locais where id = (p ->> 'local_id')::uuid and espaco = v.espaco;
      if not found or l.cliente_id is distinct from v.cliente_id then raise exception 'Este local é de outro cliente.'; end if;
      update public.ans_pedidos set local_id = l.id, endereco = coalesce(nullif(btrim(l.endereco), ''), endereco) where id = v.id;
    end if;
  end if;
  if p ? 'recado_cliente' then
    if not ans_privado.pode(v.espaco, 'mover') then raise exception 'O seu cargo não permite fazer isso.'; end if;
    if v.etapa = 'cancelado' then raise exception 'Este pedido foi cancelado.'; end if;
    update public.ans_pedidos set recado_cliente = nullif(left(btrim(p ->> 'recado_cliente'), 300), '') where id = v.id;
    if nullif(btrim(p ->> 'recado_cliente'), '') is not null then insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Deixou recado para o cliente: ' || left(btrim(p ->> 'recado_cliente'), 300)); end if;
  end if;
end $$;

-- ------------------------------------------------------------ R60 contrato: salvar, gerar visitas, renovar, encerrar, painel
create function ans_privado.fixo_contrato(c public.ans_contratos) returns uuid language plpgsql security definer set search_path = '' as $$
declare f uuid := c.fixo_id; des text := left('Contrato ' || c.numero || ': ' || c.titulo, 160);
begin
  if c.valor > 0 and c.dia_cobranca is not null and c.situacao = 'ativo' then
    if f is not null and exists (select 1 from public.ans_fixos where id = f) then update public.ans_fixos set valor = c.valor, dia = c.dia_cobranca, descricao = des, cliente_id = c.cliente_id, ativo = true where id = f;
    else insert into public.ans_fixos (espaco, tipo, cliente_id, descricao, categoria, valor, dia, inicio) values (c.espaco, 'entrada', c.cliente_id, des, 'Contratos', c.valor, c.dia_cobranca, c.inicio) returning id into f; end if;
  elsif f is not null then update public.ans_fixos set ativo = false where id = f; end if;
  return f;
end $$;
create function public.ans_salvar_contrato(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.ans_contratos; novo boolean := nullif(p ->> 'id', '') is null; un uuid; cli uuid := nullif(p ->> 'cliente_id', '')::uuid; loc uuid := nullif(p ->> 'local_id', '')::uuid; eqs uuid[]; its jsonb; n int;
  ini date := coalesce(nullif(p ->> 'inicio', '')::date, ans_privado.hoje()); fi date := nullif(p ->> 'fim', '')::date; cada int := nullif(p ->> 'cada_meses', '')::int; val numeric := round(coalesce(nullif(p ->> 'valor', '')::numeric, 0), 2); dia int := nullif(p ->> 'dia_cobranca', '')::int;
begin
  perform ans_privado.exige(p_espaco, 'vender'); perform ans_privado.exige_plano(p_espaco, 'agenda');
  if char_length(btrim(coalesce(p ->> 'titulo', ''))) not between 1 and 160 then raise exception 'Escreva o que o contrato cobre (ex.: limpeza de 12 aparelhos).'; end if;
  if cada is null or cada not in (1,2,3,4,6,12) then raise exception 'Escolha de quanto em quanto tempo é a visita.'; end if;
  if cli is null or not exists (select 1 from public.ans_clientes where id = cli and espaco = p_espaco) then raise exception 'Escolha o cliente do contrato.'; end if;
  if loc is not null and not exists (select 1 from public.ans_locais where id = loc and cliente_id = cli) then raise exception 'Este local é de outro cliente.'; end if;
  if fi is not null and fi < ini then raise exception 'O fim do contrato vem antes do começo.'; end if;
  if val < 0 or val > 9999999 then raise exception 'Confira o valor da mensalidade.'; end if;
  if val > 0 and (dia is null or dia not between 1 and 28) then raise exception 'Escolha o dia da mensalidade (1 a 28).'; end if;
  select coalesce(array_agg(x::uuid), '{}') into eqs from jsonb_array_elements_text(coalesce(p -> 'equipamentos', '[]')) x;
  if exists (select 1 from unnest(eqs) e where not exists (select 1 from public.ans_equipamentos q where q.id = e and q.cliente_id = cli)) then raise exception 'Algum equipamento escolhido é de outro cliente.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('item_id', nullif(x ->> 'item_id', ''), 'descricao', left(btrim(x ->> 'descricao'), 200), 'qtd', (x ->> 'qtd')::numeric)), '[]') into its from jsonb_array_elements(coalesce(p -> 'itens', '[]')) x where btrim(coalesce(x ->> 'descricao', '')) <> '';
  if exists (select 1 from jsonb_array_elements(its) x where coalesce((x ->> 'qtd')::numeric, 0) <= 0) then raise exception 'Confira a quantidade de cada serviço do contrato.'; end if;
  if exists (select 1 from jsonb_array_elements(its) x where x ->> 'item_id' is not null and not exists (select 1 from public.ans_itens i where i.id = (x ->> 'item_id')::uuid and i.espaco = p_espaco)) then raise exception 'Vínculo inválido: registro de outra empresa.'; end if;
  if ans_privado.contrato_tem_produto(p_espaco, its) and not ans_privado.pode(p_espaco, 'gestao') then raise exception 'Contrato com produto sai de graça do estoque: só a gestão monta. Deixe só os serviços ou peça ao gerente.'; end if;
  if novo then
    un := coalesce(nullif(p ->> 'unidade_id', '')::uuid, (select id from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1)); perform ans_privado.exige_unidade(p_espaco, un);
    perform pg_advisory_xact_lock(hashtext('contrato' || p_espaco::text)); select coalesce(max(numero), 0) + 1 into n from public.ans_contratos where espaco = p_espaco;
    insert into public.ans_contratos (espaco, unidade_id, numero, cliente_id, titulo, cada_meses, inicio, proxima) values (p_espaco, un, n, cli, btrim(p ->> 'titulo'), cada, ini, coalesce(nullif(p ->> 'proxima', '')::date, ini)) returning * into c;
  else
    select * into c from public.ans_contratos where id = (p ->> 'id')::uuid and espaco = p_espaco for update;
    if not found or not ans_privado.na_unidade(p_espaco, c.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
    if c.situacao = 'encerrado' then raise exception 'Este contrato foi encerrado.'; end if;
  end if;
  update public.ans_contratos set cliente_id = cli, local_id = loc, titulo = btrim(p ->> 'titulo'), itens = its, equipamentos = eqs,
    lista = (select coalesce(jsonb_agg(jsonb_build_object('t', left(btrim(x ->> 't'), 160))), '[]') from jsonb_array_elements(coalesce(p -> 'lista', '[]')) x where btrim(coalesce(x ->> 't', '')) <> ''),
    cada_meses = cada, inicio = ini, fim = fi, proxima = coalesce(nullif(p ->> 'proxima', '')::date, proxima), hora = coalesce(nullif(p ->> 'hora', '')::time, hora), duracao = coalesce(nullif(p ->> 'duracao', '')::int, duracao),
    antecedencia = coalesce(nullif(p ->> 'antecedencia', '')::int, antecedencia), valor = val, dia_cobranca = case when val > 0 then dia end, responsavel = nullif(p ->> 'responsavel', '')::uuid, obs = nullif(left(btrim(p ->> 'obs'), 1000), '')
    where id = c.id returning * into c;
  update public.ans_contratos set fixo_id = ans_privado.fixo_contrato(c) where id = c.id;
  return c.id;
end $$;
-- cria as visitas que estão chegando (pedido na agenda, no responsável, com os itens e a lista). Pode rodar quantas vezes quiser: a mesma visita nunca sai duas vezes
-- parte interna: não confere quem chama (quem chama confere). Grava com a pessoa logada na transação (ans_salvar_pedido)
create function ans_privado.gerar_visitas_de(p_espaco uuid) returns int language plpgsql security definer set search_path = '' as $$
declare c public.ans_contratos; h date := ans_privado.hoje(); n int := 0; k int; pid uuid; endr text; descr text;
begin
  perform pg_advisory_xact_lock(hashtext('visitas' || p_espaco::text));
  for c in select * from public.ans_contratos x where x.espaco = p_espaco and x.situacao = 'ativo' and x.proxima <= h + x.antecedencia and (x.fim is null or x.proxima <= x.fim) and ans_privado.na_unidade(p_espaco, x.unidade_id) order by x.proxima for update loop
    k := 0;
    select coalesce(nullif(btrim(l.endereco), ''), cl.endereco) into endr from public.ans_clientes cl left join public.ans_locais l on l.id = c.local_id where cl.id = c.cliente_id;
    select string_agg(e.nome, ', ' order by e.nome) into descr from public.ans_equipamentos e where e.id = any(c.equipamentos);
    while c.proxima <= h + c.antecedencia and (c.fim is null or c.proxima <= c.fim) and k < 12 loop
      if not exists (select 1 from public.ans_pedidos where contrato_id = c.id and contrato_data = c.proxima) then
        pid := public.ans_salvar_pedido(p_espaco, jsonb_build_object('unidade_id', c.unidade_id, 'titulo', left(c.titulo, 160), 'tipo', 'servico', 'etapa', 'fila', 'cliente_id', c.cliente_id, 'responsavel', c.responsavel, 'endereco', endr, 'duracao', c.duracao,
          'descricao', left(concat_ws(E'\n', 'Visita do contrato ' || c.numero || ', coberta pela mensalidade.', case when descr is not null then 'Equipamentos: ' || descr end, c.obs), 4000),
          'agendado', ((c.proxima + c.hora)::timestamp at time zone 'America/Sao_Paulo'), 'itens', (select coalesce(jsonb_agg(x || '{"preco":0}'), '[]') from jsonb_array_elements(c.itens) x),
          'lista', (select coalesce(jsonb_agg(jsonb_build_object('t', x ->> 't', 'ok', false)), '[]') from jsonb_array_elements(c.lista) x)));
        update public.ans_pedidos set contrato_id = c.id, contrato_data = c.proxima, local_id = c.local_id, trava = null where id = pid;
        n := n + 1;
      end if;
      c.proxima := (c.proxima + make_interval(months => c.cada_meses))::date; k := k + 1;
    end loop;
    update public.ans_contratos set proxima = c.proxima where id = c.id;
  end loop;
  return n;
end $$;
create function public.ans_gerar_visitas(p_espaco uuid) returns int language plpgsql security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.grava(p_espaco) or not ans_privado.pode(p_espaco, 'vender') or not ans_privado.tem(p_espaco, 'agenda') then return 0; end if;
  return ans_privado.gerar_visitas_de(p_espaco);
end $$;
-- roda todo dia no Supabase (pg_cron): select cron.schedule('anshar-visitas', '0 7 * * *', 'select ans_privado.cron_visitas()');
-- cada empresa com contrato ativo gera as visitas em nome do dono (só a transação do agendamento: auth.uid() volta vazio no fim). Empresa com gravação parada ou sem agenda no plano fica de fora
create function ans_privado.cron_visitas() returns int language plpgsql security definer set search_path = '' as $$
declare e record; n int := 0;
begin
  for e in select m.espaco, m.usuario from public.nexo_membros m where m.papel = 'dono' and exists (select 1 from public.ans_contratos c where c.espaco = m.espaco and c.situacao = 'ativo') loop
    begin
      perform set_config('app.uid', e.usuario::text, true); perform set_config('request.jwt.claim.sub', e.usuario::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', e.usuario, 'role', 'authenticated')::text, true);
      if ans_privado.grava(e.espaco) and ans_privado.tem(e.espaco, 'agenda') then n := n + ans_privado.gerar_visitas_de(e.espaco); end if;
    exception when others then raise warning 'anshar-visitas: empresa % ficou para amanhã: %', e.espaco, sqlerrm; -- uma empresa com problema não para as outras
    end;
  end loop;
  perform set_config('app.uid', '', true); perform set_config('request.jwt.claim.sub', '', true); perform set_config('request.jwt.claims', '', true);
  return n;
end $$;
create function public.ans_renovar_contrato(p_contrato uuid, p_meses int, p_reajuste numeric default 0) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_contratos;
begin
  select * into c from public.ans_contratos where id = p_contrato for update;
  if not found or not nexo_privado.sou_membro(c.espaco) or not ans_privado.na_unidade(c.espaco, c.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'vender'); perform ans_privado.exige_plano(c.espaco, 'agenda');
  if ans_privado.contrato_tem_produto(c.espaco, c.itens) and not ans_privado.pode(c.espaco, 'gestao') then raise exception 'Contrato com produto: só a gestão renova.'; end if;
  if c.situacao = 'encerrado' then raise exception 'Este contrato foi encerrado.'; end if;
  if p_meses is null or p_meses not between 1 and 60 then raise exception 'Renove por 1 a 60 meses.'; end if;
  if coalesce(p_reajuste, 0) not between -50 and 100 then raise exception 'Confira o reajuste (entre -50%% e 100%%).'; end if;
  update public.ans_contratos set fim = (greatest(coalesce(fim, ans_privado.hoje()), ans_privado.hoje() - 1) + make_interval(months => p_meses))::date, valor = round(valor * (1 + coalesce(p_reajuste, 0) / 100), 2) where id = c.id returning * into c;
  perform ans_privado.fixo_contrato(c);
end $$;
create function public.ans_encerrar_contrato(p_contrato uuid, p_motivo text) returns int language plpgsql security definer set search_path = '' as $$
declare c public.ans_contratos; r record; n int := 0;
begin
  select * into c from public.ans_contratos where id = p_contrato for update;
  if not found or not nexo_privado.sou_membro(c.espaco) or not ans_privado.na_unidade(c.espaco, c.unidade_id) then raise exception 'Contrato não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'vender');
  if c.situacao = 'encerrado' then return 0; end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo do encerramento.'; end if;
  update public.ans_contratos set situacao = 'encerrado', obs = left(concat_ws(E'\n', obs, 'Encerrado em ' || to_char(ans_privado.hoje(), 'DD/MM/YYYY') || ': ' || btrim(p_motivo)), 1000) where id = c.id returning * into c;
  perform ans_privado.fixo_contrato(c);
  -- visitas ainda não começadas saem da agenda
  for r in select id from public.ans_pedidos where contrato_id = c.id and etapa = 'fila' and pago = 0 loop
    perform public.ans_mover_pedido(r.id, 'cancelado', 'Contrato encerrado'); update public.ans_pedidos set motivo_tipo = 'contrato' where id = r.id; n := n + 1;
  end loop;
  return n;
end $$;
-- painel: roda com a permissão de quem pergunta (cada um vê os contratos das unidades dele)
create function public.ans_contratos_painel(p_espaco uuid, p_texto text default null, p_situacao text default 'ativo') returns jsonb language sql stable set search_path = '' as $$
  with h as (select (now() at time zone 'America/Sao_Paulo')::date d),
  cs as (select c.*, cl.nome cliente, cl.telefone, l.nome local_nome from public.ans_contratos c join public.ans_clientes cl on cl.id = c.cliente_id left join public.ans_locais l on l.id = c.local_id
    where c.espaco = p_espaco and (p_situacao is null or c.situacao = p_situacao) and (nullif(btrim(p_texto), '') is null or c.numero::text = btrim(p_texto) or strpos(ans_privado.liso(concat_ws(' ', c.titulo, cl.nome, l.nome)), ans_privado.liso(btrim(p_texto))) > 0)),
  vs as (select p.contrato_id, count(*) filter (where p.etapa = 'concluido' and p.concluido_em > now() - interval '12 months') feitas, count(*) filter (where p.etapa in ('fila','fazendo','pronto')) abertas,
      count(*) filter (where p.etapa in ('fila','fazendo') and p.agendado < (select d from h)::timestamp at time zone 'America/Sao_Paulo') atrasadas, max(p.concluido_em) ultima, min(p.agendado) filter (where p.etapa in ('fila','fazendo','pronto')) marcada
    from public.ans_pedidos p where p.espaco = p_espaco and p.contrato_id in (select id from cs) group by 1)
  select jsonb_build_object(
    'lista', coalesce((select jsonb_agg(to_jsonb(x) order by x.atrasadas desc, x.vence nulls last, x.proxima) from (
      select cs.id, cs.numero, cs.cliente_id, cs.cliente, cs.telefone, cs.local_id, cs.local_nome, cs.titulo, cs.cada_meses, cs.inicio, cs.fim, cs.proxima, cs.hora, cs.valor, cs.dia_cobranca, cs.responsavel, cs.situacao, cs.unidade_id, cs.itens, cs.equipamentos, cs.lista, cs.duracao, cs.antecedencia, cs.obs, cs.fixo_id,
        coalesce(v.feitas, 0) feitas, coalesce(v.abertas, 0) abertas, coalesce(v.atrasadas, 0) atrasadas, v.ultima, v.marcada,
        case when cs.situacao = 'ativo' and cs.fim is not null and cs.fim <= (select d from h) + 60 then cs.fim end vence,
        (12 / cs.cada_meses) por_ano
      from cs left join vs v on v.contrato_id = cs.id order by coalesce(v.atrasadas, 0) desc, cs.proxima limit 300) x), '[]'),
    'ativos', (select count(*) from public.ans_contratos c where c.espaco = p_espaco and c.situacao = 'ativo'),
    'mensal', (select coalesce(sum(c.valor), 0) from public.ans_contratos c where c.espaco = p_espaco and c.situacao = 'ativo'),
    'atrasadas', (select count(*) from public.ans_pedidos p where p.espaco = p_espaco and p.contrato_id is not null and p.etapa in ('fila','fazendo') and p.agendado < (select d from h)::timestamp at time zone 'America/Sao_Paulo'),
    'vencendo', (select count(*) from public.ans_contratos c where c.espaco = p_espaco and c.situacao = 'ativo' and c.fim is not null and c.fim <= (select d from h) + 60),
    'mes', (select count(*) from public.ans_pedidos p where p.espaco = p_espaco and p.contrato_id is not null and p.etapa <> 'cancelado' and p.contrato_data >= date_trunc('month', (select d from h)) and p.contrato_data < date_trunc('month', (select d from h)) + interval '1 month'),
    'mes_feitas', (select count(*) from public.ans_pedidos p where p.espaco = p_espaco and p.contrato_id is not null and p.etapa = 'concluido' and p.contrato_data >= date_trunc('month', (select d from h)) and p.contrato_data < date_trunc('month', (select d from h)) + interval '1 month')) $$;

-- ------------------------------------------------------------ R62 voltou em garantia
create function public.ans_voltou_garantia(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); ate date; dentro boolean; exc boolean := coalesce((p ->> 'excecao')::boolean, false); cobra boolean; its jsonb; novo uuid; q text := btrim(coalesce(p ->> 'motivo', ''));
begin
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa <> 'concluido' then raise exception 'Só um pedido entregue volta em garantia.'; end if;
  if char_length(q) < 3 then raise exception 'Escreva o que voltou a acontecer.'; end if;
  ate := (v.concluido_em at time zone 'America/Sao_Paulo')::date + coalesce(v.garantia_dias, 0);
  dentro := coalesce(v.garantia_dias, 0) > 0 and ate >= ans_privado.hoje();
  if exc and dentro then exc := false; end if;
  if exc and not ans_privado.pode(v.espaco, 'gestao') then raise exception 'Só a gestão atende como garantia depois do prazo.'; end if;
  cobra := not (dentro or exc);
  -- dentro da garantia: os mesmos serviços, sem cobrar. Fora: os mesmos serviços pelo preço de hoje. Produto não entra (não baixa o estoque de novo)
  select coalesce(jsonb_agg(jsonb_build_object('item_id', pi.item_id, 'descricao', pi.descricao, 'qtd', pi.qtd, 'preco', case when cobra then coalesce(i.preco, pi.preco) else 0 end) order by pi.ordem), '[]') into its
    from public.ans_pedido_itens pi left join public.ans_itens i on i.id = pi.item_id where pi.pedido_id = v.id and (i.id is null or i.tipo = 'servico');
  novo := public.ans_salvar_pedido(v.espaco, jsonb_build_object('unidade_id', v.unidade_id, 'titulo', left(case when cobra then 'Retorno: ' else 'Garantia: ' end || v.titulo, 160), 'tipo', v.tipo, 'etapa', 'fila', 'cliente_id', v.cliente_id,
    'responsavel', coalesce(nullif(p ->> 'responsavel', ''), v.responsavel::text), 'endereco', v.endereco, 'objeto', v.objeto, 'prioridade', true, 'duracao', v.duracao, 'garantia_dias', v.garantia_dias, 'itens', its,
    'descricao', left(q || E'\n' || 'Voltou do pedido ' || v.numero || ', entregue em ' || to_char(v.concluido_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '.', 4000), 'lista', '[]'::jsonb));
  update public.ans_pedidos set garantia_de = v.id, garantia_cobra = cobra, local_id = v.local_id, trava = case when cobra then trava end where id = novo;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values
    (v.espaco, v.id, 'evento', 'Voltou em garantia: pedido ' || (select numero from public.ans_pedidos where id = novo) || '. ' || left(q, 200)),
    (v.espaco, novo, 'evento', case when dentro then 'Retorno dentro da garantia (vale até ' || to_char(ate, 'DD/MM/YYYY') || '): sem cobrar'
      when exc then 'Retorno fora da garantia (venceu em ' || to_char(ate, 'DD/MM/YYYY') || ') atendido como garantia, por exceção'
      when coalesce(v.garantia_dias, 0) = 0 then 'Retorno de pedido sem garantia: é cobrado'
      else 'Retorno fora da garantia (venceu em ' || to_char(ate, 'DD/MM/YYYY') || '): é cobrado' end);
  return novo;
end $$;
-- acha o serviço entregue sem precisar do papel: número, nome, telefone, equipamento ou endereço
create function public.ans_achar_entregue(p_espaco uuid, p_texto text) returns jsonb language sql stable set search_path = '' as $$
  with t as (select btrim(coalesce(p_texto, '')) s, regexp_replace(coalesce(p_texto, ''), '\D', '', 'g') d)
  select coalesce(jsonb_agg(to_jsonb(x) order by x.concluido_em desc), '[]') from (
    select p.id, p.numero, p.titulo, p.objeto, p.endereco, p.responsavel, p.concluido_em, p.garantia_dias, p.unidade_id, c.nome cliente, c.telefone,
      ((p.concluido_em at time zone 'America/Sao_Paulo')::date + coalesce(p.garantia_dias, 0)) garantia_ate, (select count(*) from public.ans_pedidos g where g.garantia_de = p.id) voltou
    from public.ans_pedidos p left join public.ans_clientes c on c.id = p.cliente_id, t
    where p.espaco = p_espaco and p.etapa = 'concluido' and char_length(t.s) >= 2
      and (p.numero::text = t.s or strpos(ans_privado.liso(concat_ws(' ', p.titulo, p.objeto, p.endereco, c.nome)), ans_privado.liso(t.s)) > 0 or (char_length(t.d) >= 4 and strpos(regexp_replace(coalesce(c.telefone, ''), '\D', '', 'g'), t.d) > 0))
    order by p.concluido_em desc limit 20) x $$;
-- retrabalho: quantos voltaram, de quem e de qual serviço, e quanto custou (custo só para quem vê custo)
create function public.ans_retornos(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'; ve boolean := (ans_privado.pode(p_espaco, 'financeiro') or ans_privado.pode(p_espaco, 'estoque')) and ans_privado.acao(p_espaco, 'custo'); r jsonb; -- acao: 11-admin
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'vertudo') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 400 then raise exception 'Escolha um período de até um ano.'; end if;
  with ent as (select p.id, p.responsavel, p.titulo from public.ans_pedidos p where p.espaco = p_espaco and p.etapa = 'concluido' and p.tipo = 'servico' and p.garantia_de is null and p.concluido_em >= i and p.concluido_em < f and ans_privado.na_unidade(p_espaco, p.unidade_id)),
  vol as (select g.id, g.numero, g.titulo, g.etapa, g.criado, g.garantia_cobra, g.cliente_id, g.total, o.id oid, o.numero onum, o.responsavel tecnico, coalesce((select pi.descricao from public.ans_pedido_itens pi where pi.pedido_id = o.id order by pi.ordem limit 1), o.titulo) servico,
      (select coalesce(sum(pi.qtd * pi.custo), 0) from public.ans_pedido_itens pi where pi.pedido_id = g.id) custo
    from public.ans_pedidos g join public.ans_pedidos o on o.id = g.garantia_de where g.espaco = p_espaco and g.etapa <> 'cancelado' and g.criado >= i and g.criado < f and ans_privado.na_unidade(p_espaco, g.unidade_id)),
  srv as (select coalesce((select pi.descricao from public.ans_pedido_itens pi where pi.pedido_id = e.id order by pi.ordem limit 1), e.titulo) servico from ent e)
  select jsonb_build_object('entregues', (select count(*) from ent), 'voltaram', (select count(*) from vol), 'sem_cobrar', (select count(*) from vol where not garantia_cobra),
    'custo', case when ve then (select coalesce(sum(custo), 0) from vol where not garantia_cobra) end,
    'tecnicos', coalesce((select jsonb_agg(x order by x.voltaram desc, x.entregues desc) from (select k.id, coalesce((select count(*) from ent where ent.responsavel is not distinct from k.id), 0) entregues, coalesce((select count(*) from vol where vol.tecnico is not distinct from k.id), 0) voltaram
      from (select responsavel id from ent union select tecnico from vol) k) x), '[]'),
    'servicos', coalesce((select jsonb_agg(x order by x.voltaram desc, x.entregues desc) from (select s.servico nome, (select count(*) from srv where srv.servico = s.servico) entregues, (select count(*) from vol where vol.servico = s.servico) voltaram
      from (select servico from srv union select servico from vol) s) x), '[]'),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'numero', v.numero, 'titulo', v.titulo, 'etapa', v.etapa, 'criado', v.criado, 'cobra', v.garantia_cobra, 'cliente_id', v.cliente_id, 'original', v.oid, 'original_numero', v.onum, 'tecnico', v.tecnico, 'servico', v.servico, 'custo', case when ve then v.custo end) order by v.criado desc) from (select * from vol order by criado desc limit 200) v), '[]')) into r;
  return r;
end $$;

-- ------------------------------------------------------------ R64 acompanhamento que o cliente abre pelo link (sem login e sem valores)
create function public.ans_acompanhar(p_token uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('empresa', c.nome, 'logo', c.logo, 'telefone', coalesce(u.telefone, c.telefone), 'horario', c.horario, 'numero', p.numero, 'titulo', p.titulo, 'objeto', p.objeto, 'tipo', p.tipo, 'etapa', p.etapa, 'etapa_desde', p.etapa_desde,
    'agendado', p.agendado, 'prazo', p.prazo, 'recado', p.recado_cliente, 'concluido_em', p.concluido_em, 'garantia_dias', p.garantia_dias, 'local', (select l.nome from public.ans_locais l where l.id = p.local_id),
    'quem', split_part((select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), 'Equipe') from public.nexo_membros m where m.espaco = p.espaco and m.usuario = p.responsavel), ' ', 1),
    'passos', (select coalesce(jsonb_agg(jsonb_build_object('t', case when n.texto = 'Criou o pedido' then 'Pedido recebido' when n.texto = 'Pôs na fila' then 'Entrou na fila' when n.texto = 'Começou' then 'Serviço começou' when n.texto = 'Marcou como pronto' then 'Ficou pronto'
        when n.texto = 'Entregou' then 'Entregue' when n.texto = 'Reabriu o pedido' then 'Voltou para o serviço' when n.texto like 'Remarcou para %' then 'Nova data: ' || substr(n.texto, 15) when n.texto like 'Cliente aprovou%' then 'Orçamento aprovado' end, 'em', n.criado) order by n.criado), '[]')
      from (select * from public.ans_notas n2 where n2.pedido_id = p.id and n2.tipo = 'evento' and (n2.texto in ('Criou o pedido','Pôs na fila','Começou','Marcou como pronto','Entregou','Reabriu o pedido') or n2.texto like 'Remarcou para %' or n2.texto like 'Cliente aprovou%') order by n2.criado desc limit 30) n))
  from public.ans_pedidos p join public.ans_config c on c.espaco = p.espaco left join public.ans_unidades u on u.id = p.unidade_id where p.token_acomp = p_token $$;

-- ------------------------------------------------------------ R67 cancelar com motivo, reabrir e o relatório de cancelados
create function public.ans_cancelar(p_pedido uuid, p_tipo text, p_motivo text default null, p_devolver boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); l record; t text := btrim(coalesce(p_motivo, ''));
  nome text := case p_tipo when 'desistiu' then 'Cliente desistiu' when 'preco' then 'Achou caro' when 'prazo' then 'Demorou demais' when 'outro_lugar' then 'Fechou com outra empresa' when 'sem_peca' then 'Sem peça ou material' when 'duplicado' then 'Pedido repetido' when 'erro' then 'Lançado errado' when 'contrato' then 'Contrato encerrado' when 'outro' then 'Outro motivo' end;
begin
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa = 'cancelado' then raise exception 'Este pedido já foi cancelado.'; end if;
  if nome is null then raise exception 'Escolha o motivo do cancelamento.'; end if;
  if p_tipo = 'outro' and char_length(t) < 3 then raise exception 'Escreva o motivo do cancelamento.'; end if;
  if v.etapa = 'concluido' and not ans_privado.pode(v.espaco, 'gestao') then raise exception 'Pedido entregue só a gestão cancela.'; end if;
  if v.pago > 0 then
    if not ans_privado.pode(v.espaco, 'admin') then raise exception 'Este pedido tem pagamento: só o administrador cancela.'; end if;
    if not coalesce(p_devolver, false) then raise exception 'Confirme a devolução de R$ % antes de cancelar.', replace(to_char(v.pago, 'FM9999999990.00'), '.', ','); end if;
    for l in select x.id from public.ans_lancamentos x where x.pedido_id = v.id and x.tipo = 'entrada' and x.pago_em is not null and x.estorno_de is null and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = x.id) order by x.criado loop
      perform public.ans_devolver(l.id);
    end loop;
  end if;
  perform public.ans_mover_pedido(v.id, 'cancelado', left(case when char_length(t) >= 3 then nome || ': ' || t else nome end, 300));
  update public.ans_pedidos set motivo_tipo = p_tipo where id = v.id;
end $$;
-- volta uma etapa. Cancelado volta para onde estava; entregue volta para pronto (o estoque volta junto)
create function public.ans_reabrir(p_pedido uuid) returns text language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); alvo text;
begin
  alvo := case v.etapa when 'cancelado' then case coalesce(v.etapa_antes, 'fila') when 'concluido' then 'pronto' when 'cancelado' then 'fila' else coalesce(v.etapa_antes, 'fila') end
    when 'concluido' then 'pronto' when 'pronto' then 'fazendo' when 'fazendo' then 'fila' when 'fila' then 'orcamento' end;
  if alvo is null then raise exception 'Este pedido já está no começo.'; end if;
  if v.etapa in ('cancelado','concluido') and not ans_privado.pode(v.espaco, 'gestao') then raise exception 'Só a gestão reabre um pedido encerrado.'; end if;
  perform public.ans_mover_pedido(v.id, alvo);
  if v.etapa in ('cancelado','concluido') then insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Reabriu: estava ' || case v.etapa when 'cancelado' then 'cancelado' else 'entregue' end || ', voltou para ' || case alvo when 'orcamento' then 'orçamento' when 'fila' then 'a fila' when 'fazendo' then 'fazendo' else 'pronto' end); end if;
  return alvo;
end $$;
create function public.ans_cancelados(p_espaco uuid, p_ini date, p_fim date) returns jsonb language sql stable set search_path = '' as $$
  with c as (select p.* from public.ans_pedidos p where p.espaco = p_espaco and p.etapa = 'cancelado' and p.cancelado_em >= p_ini::timestamp at time zone 'America/Sao_Paulo' and p.cancelado_em < (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo')
  select jsonb_build_object('total', (select count(*) from c), 'valor', (select coalesce(sum(total), 0) from c),
    'motivos', coalesce((select jsonb_agg(x order by x.n desc) from (select coalesce(motivo_tipo, 'sem') tipo, count(*) n, sum(total) valor from c group by 1) x), '[]'),
    'pessoas', coalesce((select jsonb_agg(x order by x.n desc) from (select cancelado_por id, count(*) n from c group by 1) x), '[]'),
    'etapas', coalesce((select jsonb_agg(x order by x.n desc) from (select coalesce(etapa_antes, 'fila') etapa, count(*) n from c group by 1) x), '[]'),
    'lista', coalesce((select jsonb_agg(to_jsonb(x) order by x.cancelado_em desc) from (select id, numero, titulo, cliente_id, total, motivo_tipo, motivo, cancelado_em, cancelado_por, etapa_antes, unidade_id from c order by cancelado_em desc limit 200) x), '[]')) $$;

-- ------------------------------------------------------------ permissões das funções desta parte
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_servico_dados','ans_salvar_contrato','ans_gerar_visitas','ans_renovar_contrato','ans_encerrar_contrato','ans_contratos_painel','ans_voltou_garantia','ans_achar_entregue','ans_retornos','ans_acompanhar','ans_cancelar','ans_reabrir','ans_cancelados'))
       or (ns.nspname = 'ans_privado' and p.proname in ('servico_vinculos','etapa_muda','fixo_contrato','gerar_visitas_de','cron_visitas','contrato_tem_produto')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
    if f.n = 'ans_acompanhar' then execute format('grant execute on function %s to anon', f.s); end if;
  end loop;
end $$;
