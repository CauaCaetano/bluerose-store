-- Anshar · segunda parte: recados e fotos do pedido, perfis, compras, sincronização rápida e leitura por conjunto. Rodar logo depois do 01.

-- ------------------------------------------------------------ perfis: só a administração escreve (não existe permissão de gravar na tabela, só pela função)
create table public.ans_perfis (espaco uuid not null, usuario uuid not null, foto text check (char_length(foto) <= 45000 and foto ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'), funcao text check (char_length(funcao) <= 40), telefone text check (char_length(telefone) <= 30),
  comissao numeric(5,2) not null default 0 check (comissao between 0 and 100), atualizado timestamptz not null default now(), primary key (espaco, usuario), foreign key (espaco, usuario) references public.nexo_membros (espaco, usuario) on delete cascade);
-- recados e acontecimentos do pedido; recados do cliente
create table public.ans_notas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, pedido_id uuid references public.ans_pedidos(id) on delete cascade, cliente_id uuid references public.ans_clientes(id) on delete cascade,
  tipo text not null default 'nota' check (tipo in ('nota','evento')), texto text not null check (char_length(btrim(texto)) between 1 and 2000), criado_por uuid default auth.uid(), criado timestamptz not null default clock_timestamp(), check (num_nonnulls(pedido_id, cliente_id) = 1));
create index ans_notas_p on public.ans_notas (pedido_id, criado); create index ans_notas_e on public.ans_notas (espaco, criado desc); create index ans_notas_c on public.ans_notas (cliente_id, criado) where cliente_id is not null;
create table public.ans_fotos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  foto text not null check (char_length(foto) <= 400000 and foto ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'), mini text not null check (char_length(mini) <= 16000 and mini ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'), legenda text check (char_length(legenda) <= 120), criado_por uuid default auth.uid(), criado timestamptz not null default now());
create index ans_fotos_p on public.ans_fotos (pedido_id, criado);
-- o que foi apagado, para as outras telas abertas tirarem da lista
create table public.ans_apagados (id bigint generated always as identity primary key, espaco uuid not null, tabela text not null, registro uuid not null, quando timestamptz not null default clock_timestamp());
create index ans_apagados_q on public.ans_apagados (espaco, quando);

create function ans_privado.toca() returns trigger language plpgsql set search_path = '' as $$ begin new.atualizado := clock_timestamp(); return new; end $$;
create function ans_privado.apagou() returns trigger language plpgsql security definer set search_path = '' as $$ begin insert into public.ans_apagados (espaco, tabela, registro) values (old.espaco, substr(tg_table_name, 5), old.id); return null; end $$;
do $$ declare t text; begin
  foreach t in array array['clientes','itens','saldos','pedidos','lancamentos','tarefas','caixas'] loop
    execute format('alter table public.ans_%s add column atualizado timestamptz not null default now()', t);
    execute format('create index ans_%s_atual on public.ans_%s (espaco, atualizado)', t, t);
    execute format('create trigger toca before insert or update on public.ans_%s for each row execute function ans_privado.toca()', t);
  end loop;
  foreach t in array array['lancamentos','tarefas'] loop execute format('create trigger apagou after delete on public.ans_%s for each row execute function ans_privado.apagou()', t); end loop;
  foreach t in array array['notas','fotos'] loop execute format('create trigger mesmo_espaco before insert or update on public.ans_%s for each row execute function ans_privado.mesmo_espaco()', t); end loop;
  foreach t in array array['perfis','notas','fotos','apagados'] loop execute format('alter table public.ans_%s enable row level security', t); execute format('revoke all on public.ans_%s from anon, authenticated', t); end loop;
end $$;
-- listas de data: o que está vivo, o que acabou há pouco, o que está em aberto
create index ans_pedidos_criado on public.ans_pedidos (espaco, criado desc);
create index ans_pedidos_fim on public.ans_pedidos (espaco, concluido_em desc) where concluido_em is not null;
create index ans_pedidos_resp on public.ans_pedidos (responsavel) where responsavel is not null;
create index ans_lanc_aberto on public.ans_lancamentos (espaco, vencimento) where pago_em is null;
create index ans_lanc_pago on public.ans_lancamentos (espaco, pago_em desc) where pago_em is not null;
create index ans_mov_un on public.ans_movimentos (unidade_id, criado desc);
create index ans_mov_pedido on public.ans_movimentos (pedido_id) where pedido_id is not null;

-- o pedido conta a própria história, para todo mundo que enxerga ele
create function ans_privado.conta_pedido() returns trigger language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  if tg_op = 'INSERT' then insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (new.espaco, new.id, 'evento', 'Criou o pedido'); return null; end if;
  if new.resposta is distinct from old.resposta and new.resposta is not null then t := 'Cliente ' || case new.resposta when 'aceito' then 'aprovou' else 'recusou' end || ' o orçamento pelo link: ' || coalesce(new.resposta_nome, '');
  elsif new.etapa <> old.etapa then t := case new.etapa when 'orcamento' then 'Voltou para orçamento' when 'fila' then 'Pôs na fila' when 'fazendo' then case when old.etapa in ('concluido','cancelado') then 'Reabriu o pedido' else 'Começou' end when 'pronto' then 'Marcou como pronto' when 'concluido' then 'Entregou' else 'Cancelou: ' || coalesce(new.motivo, '') end;
  elsif old.trava is not null and new.trava is null then t := 'Liberou o desconto'; end if;
  if t is not null then insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (new.espaco, new.id, 'evento', t); end if;
  if old.agendado is not null and new.agendado is distinct from old.agendado then insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (new.espaco, new.id, 'evento', case when new.agendado is null then 'Tirou a data marcada' else 'Remarcou para ' || to_char(new.agendado at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') end); end if;
  return null;
end $$;
create trigger conta_pedido after insert or update of etapa, resposta, trava, agendado on public.ans_pedidos for each row execute function ans_privado.conta_pedido();

-- ------------------------------------------------------------ leitura por conjunto: a permissão é calculada uma vez por consulta, e não uma vez por linha
create function ans_privado.meus(rec text) returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.espaco from public.nexo_membros m join public.nexo_espacos s on s.id = m.espaco and s.app = 'anshar' where m.usuario = auth.uid() and case rec when 'membro' then true when 'todas' then ans_privado.na_unidade(m.espaco, null) else ans_privado.pode(m.espaco, rec) end $$;
create function ans_privado.minhas_unidades() returns setof uuid language sql stable security definer set search_path = '' as $$
  select u.id from public.ans_unidades u join public.nexo_membros m on m.espaco = u.espaco and m.usuario = auth.uid() where ans_privado.na_unidade(u.espaco, u.id) $$;
do $$ declare t text; begin foreach t in array array['clientes','itens','saldos','pedidos','pedido_itens','lancamentos','movimentos','caixas'] loop execute format('drop policy le on public.ans_%s', t); end loop; drop policy tudo on public.ans_tarefas; end $$;
create policy le on public.ans_clientes for select to authenticated using (espaco in (select ans_privado.meus('vertudo')) or exists (select 1 from public.ans_pedidos p where p.cliente_id = ans_clientes.id and p.responsavel = (select auth.uid())));
create policy le on public.ans_itens for select to authenticated using (espaco in (select ans_privado.meus('membro')));
create policy le on public.ans_saldos for select to authenticated using (unidade_id in (select ans_privado.minhas_unidades()));
create policy le on public.ans_pedidos for select to authenticated using (unidade_id in (select ans_privado.minhas_unidades()) and (espaco in (select ans_privado.meus('vertudo')) or responsavel = (select auth.uid())));
create policy le on public.ans_pedido_itens for select to authenticated using (exists (select 1 from public.ans_pedidos p where p.id = ans_pedido_itens.pedido_id));
create policy le on public.ans_lancamentos for select to authenticated using (espaco in (select ans_privado.meus('financeiro')) and (unidade_id in (select ans_privado.minhas_unidades()) or (unidade_id is null and espaco in (select ans_privado.meus('todas')))));
create policy le on public.ans_movimentos for select to authenticated using (espaco in (select ans_privado.meus('estoque')) and unidade_id in (select ans_privado.minhas_unidades()));
create policy le on public.ans_caixas for select to authenticated using (espaco in (select ans_privado.meus('receber')) and unidade_id in (select ans_privado.minhas_unidades()));
create policy le on public.ans_tarefas for select to authenticated using (espaco in (select ans_privado.meus('membro')));

grant select (categoria, fornecedor, local, atualizado) on public.ans_itens to authenticated;
grant select (atualizado) on public.ans_caixas to authenticated;
grant select (espaco, usuario, foto, funcao, telefone, atualizado) on public.ans_perfis to authenticated; -- a comissão só sai por função
grant select, delete on public.ans_notas, public.ans_fotos to authenticated;
grant insert (espaco, pedido_id, cliente_id, texto) on public.ans_notas to authenticated;
grant select on public.ans_apagados to authenticated;
create policy le on public.ans_perfis for select to authenticated using (espaco in (select ans_privado.meus('membro')));
create policy le on public.ans_apagados for select to authenticated using (espaco in (select ans_privado.meus('membro')));
create policy le on public.ans_notas for select to authenticated using (case when pedido_id is not null then exists (select 1 from public.ans_pedidos p where p.id = ans_notas.pedido_id) else espaco in (select ans_privado.meus('vertudo')) end);
create policy cria on public.ans_notas for insert to authenticated with check (ans_privado.grava(espaco) and tipo = 'nota' and criado_por = (select auth.uid()) and case when pedido_id is not null then ans_privado.vejo_pedido(pedido_id) else ans_privado.pode(espaco, 'vertudo') end);
create policy apaga on public.ans_notas for delete to authenticated using (tipo = 'nota' and ans_privado.grava(espaco) and (criado_por = (select auth.uid()) or ans_privado.pode(espaco, 'gestao')));
create policy le on public.ans_fotos for select to authenticated using (exists (select 1 from public.ans_pedidos p where p.id = ans_fotos.pedido_id));
create policy apaga on public.ans_fotos for delete to authenticated using (ans_privado.grava(espaco) and (criado_por = (select auth.uid()) or ans_privado.pode(espaco, 'gestao')));

-- ------------------------------------------------------------ funções
-- abre a empresa numa viagem só
create function public.ans_abrir(p_espaco uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ini timestamptz := clock_timestamp();
begin
  perform public.ans_iniciar(p_espaco);
  begin perform public.ans_gerar_fixos(p_espaco); exception when others then null; end;
  delete from public.ans_apagados where espaco = p_espaco and quando < now() - interval '3 days';
  return jsonb_build_object('agora', ini, 'ctx', public.ans_contexto(p_espaco), 'cfg', (select to_jsonb(c) from public.ans_config c where c.espaco = p_espaco));
end $$;
-- só o que mudou desde a última vez. Roda com a permissão de quem pergunta: cada um recebe o que pode ver
create function public.ans_novidades(p_espaco uuid, p_desde timestamptz) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('agora', clock_timestamp(),
    'clientes', (select jsonb_agg(to_jsonb(x)) from public.ans_clientes x where x.espaco = p_espaco and x.atualizado >= p_desde),
    'itens', (select jsonb_agg(to_jsonb(x)) from (select i.id, i.espaco, i.tipo, i.nome, i.codigo, i.unidade, i.categoria, i.fornecedor, i.local, i.preco, i.minimo, i.controla, i.ativo, i.criado from public.ans_itens i where i.espaco = p_espaco and i.atualizado >= p_desde) x),
    'saldos', (select jsonb_agg(to_jsonb(x)) from public.ans_saldos x where x.espaco = p_espaco and x.atualizado >= p_desde),
    'pedidos', (select jsonb_agg(to_jsonb(x)) from public.ans_pedidos x where x.espaco = p_espaco and x.atualizado >= p_desde),
    'lancamentos', (select jsonb_agg(to_jsonb(x)) from public.ans_lancamentos x where x.espaco = p_espaco and x.atualizado >= p_desde),
    'tarefas', (select jsonb_agg(to_jsonb(x)) from public.ans_tarefas x where x.espaco = p_espaco and x.atualizado >= p_desde),
    'caixas', (select jsonb_agg(to_jsonb(x)) from (select c.id, c.espaco, c.unidade_id, c.aberto_em, c.aberto_por, c.fundo, c.fechado_em, c.fechado_por, c.obs from public.ans_caixas c where c.espaco = p_espaco and c.atualizado >= p_desde) x),
    'apagados', (select jsonb_agg(jsonb_build_array(x.tabela, x.registro)) from public.ans_apagados x where x.espaco = p_espaco and x.quando >= p_desde)) $$;
create function ans_privado.liso(t text) returns text language sql immutable set search_path = '' as $$ select translate(lower(coalesce(t, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') $$;
-- pedidos encerrados, buscados no banco de 60 em 60
create function public.ans_encerrados(p_espaco uuid, p_unidade uuid, p_texto text default null, p_de date default null, p_ate date default null, p_quem uuid default null, p_pular int default 0) returns setof public.ans_pedidos language sql stable set search_path = '' as $$
  select p.* from public.ans_pedidos p left join public.ans_clientes c on c.id = p.cliente_id
  where p.espaco = p_espaco and p.unidade_id = p_unidade and p.etapa in ('concluido','cancelado') and (p_quem is null or p.responsavel = p_quem)
    and (p_de is null or coalesce(p.concluido_em, p.criado) >= p_de::timestamp at time zone 'America/Sao_Paulo') and (p_ate is null or coalesce(p.concluido_em, p.criado) < (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
    and (nullif(btrim(p_texto), '') is null or p.numero::text = btrim(p_texto) or strpos(ans_privado.liso(concat_ws(' ', p.titulo, p.objeto, p.endereco, c.nome)), ans_privado.liso(btrim(p_texto))) > 0)
  order by coalesce(p.concluido_em, p.criado) desc, p.id limit 61 offset greatest(p_pular, 0) $$;
create function public.ans_resumo_clientes(p_espaco uuid) returns table (id uuid, deve numeric, ultima date, comprou numeric, pedidos bigint) language sql stable set search_path = '' as $$
  select p.cliente_id, sum(case when p.etapa in ('pronto','concluido') then greatest(p.total - p.pago, 0) else 0 end), max((p.criado at time zone 'America/Sao_Paulo')::date), sum(case when p.etapa = 'concluido' then p.total else 0 end), count(*)
  from public.ans_pedidos p where p.espaco = p_espaco and p.cliente_id is not null and p.etapa <> 'cancelado' group by 1 $$;

-- perfil de uma pessoa: nome, foto, função, telefone e comissão. Só administrador; perfil de administrador, só o principal (ou o próprio administrador, o dele)
create function public.ans_definir_perfil(p_espaco uuid, p_usuario uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare m public.nexo_membros; n text := btrim(coalesce(p ->> 'nome', ''));
begin
  perform ans_privado.exige(p_espaco, 'admin');
  select * into m from public.nexo_membros where espaco = p_espaco and usuario = p_usuario for update;
  if not found then raise exception 'Essa conta não está na equipe.'; end if;
  if p_usuario <> auth.uid() and m.papel = 'dono' then raise exception 'O perfil do administrador principal só ele muda.'; end if;
  if p_usuario <> auth.uid() and m.permissoes ->> 'ans_cargo' = 'admin' and not nexo_privado.sou_dono(p_espaco) then raise exception 'Só o administrador principal muda outro administrador.'; end if;
  if char_length(n) not between 1 and 60 then raise exception 'Escreva um nome de até 60 letras.'; end if;
  update public.nexo_membros set permissoes = coalesce(permissoes, '{}') || jsonb_build_object('ans_nome', n) where espaco = p_espaco and usuario = p_usuario;
  insert into public.ans_perfis (espaco, usuario, foto, funcao, telefone, comissao) values (p_espaco, p_usuario, nullif(p ->> 'foto', ''), nullif(btrim(p ->> 'funcao'), ''), nullif(btrim(p ->> 'telefone'), ''), coalesce((p ->> 'comissao')::numeric, 0))
    on conflict (espaco, usuario) do update set foto = case when p ? 'foto' then excluded.foto else public.ans_perfis.foto end, funcao = excluded.funcao, telefone = excluded.telefone, comissao = case when p ? 'comissao' then excluded.comissao else public.ans_perfis.comissao end, atualizado = now();
end $$;
create function public.ans_comissoes(p_espaco uuid) returns table (usuario uuid, comissao numeric) language sql stable security definer set search_path = '' as $$ select f.usuario, f.comissao from public.ans_perfis f where f.espaco = p_espaco and ans_privado.pode(p_espaco, 'admin') $$;

-- o plano e a próxima cobrança: só administrador recebe
create function public.ans_meu_plano(p_espaco uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', a.status, 'desde', a.criado, 'teste_ate', a.teste_ate, 'pago_ate', a.pago_ate, 'proxima', a.proxima_cobranca, 'valor', a.valor, 'anual', a.produto like '%-anual')
  from public.nexo_espacos s join public.nexo_assinaturas a on a.usuario = s.dono and a.app = 'anshar'
  where s.id = p_espaco and ans_privado.pode(p_espaco, 'admin') and a.status in ('ativa','paga','teste','cancelada') order by (a.status in ('ativa','paga','teste')) desc, a.criado desc limit 1 $$;

create function ans_privado.trava_pedido(p uuid) returns public.ans_pedidos language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; begin select * into v from public.ans_pedidos where id = p for update; if not found or not ans_privado.vejo_pedido(p) then raise exception 'Pedido não encontrado.'; end if; perform ans_privado.exige(v.espaco); return v; end $$;
create function public.ans_marcar(p_pedido uuid, p_n int, p_ok boolean) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido);
begin
  if v.etapa in ('concluido','cancelado') then raise exception 'Este pedido já foi encerrado.'; end if;
  if p_ok is null or p_n is null or p_n < 0 or p_n >= jsonb_array_length(v.lista) then raise exception 'Item não encontrado.'; end if;
  update public.ans_pedidos set lista = jsonb_set(lista, array[p_n::text, 'ok'], to_jsonb(p_ok)) where id = v.id;
end $$;
create function public.ans_anexar(p_pedido uuid, p_foto text, p_mini text, p_legenda text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido);
begin
  if (select count(*) from public.ans_fotos where pedido_id = v.id) >= 12 then raise exception 'Cada pedido guarda até 12 fotos. Apague uma para pôr outra.'; end if;
  insert into public.ans_fotos (espaco, pedido_id, foto, mini, legenda) values (v.espaco, v.id, p_foto, p_mini, nullif(btrim(p_legenda), ''));
end $$;
create function public.ans_remarcar(p_pedido uuid, p_quando timestamptz, p_responsavel uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido);
begin
  perform ans_privado.exige_plano(v.espaco, 'agenda');
  if not ans_privado.pode(v.espaco, 'mover') or ans_privado.cargo(v.espaco) = 'tecnico' then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Este pedido já foi encerrado.'; end if;
  update public.ans_pedidos set agendado = p_quando, responsavel = p_responsavel where id = v.id;
end $$;
-- o mesmo serviço de novo, nas próximas datas (contrato, manutenção, limpeza)
create function public.ans_repetir(p_pedido uuid, p_cada text, p_vezes int) returns int language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); passo interval; i int; its jsonb;
begin
  perform ans_privado.exige(v.espaco, 'vender'); perform ans_privado.exige_plano(v.espaco, 'agenda');
  passo := case p_cada when 'semana' then interval '7 days' when 'quinzena' then interval '14 days' when 'mes' then interval '1 month' when 'trimestre' then interval '3 months' when 'semestre' then interval '6 months' end;
  if passo is null or p_vezes is null or p_vezes not between 1 and 24 then raise exception 'Escolha de quanto em quanto tempo e até 24 vezes.'; end if;
  if v.agendado is null then raise exception 'Marque o dia e a hora deste pedido antes de repetir.'; end if;
  select jsonb_agg(jsonb_build_object('item_id', item_id, 'descricao', descricao, 'qtd', qtd, 'preco', preco) order by ordem) into its from public.ans_pedido_itens where pedido_id = v.id;
  for i in 1..p_vezes loop
    perform public.ans_salvar_pedido(v.espaco, jsonb_build_object('unidade_id', v.unidade_id, 'titulo', v.titulo, 'tipo', v.tipo, 'etapa', 'fila', 'cliente_id', v.cliente_id, 'responsavel', v.responsavel, 'endereco', v.endereco, 'descricao', v.descricao, 'desconto', v.desconto, 'objeto', v.objeto, 'duracao', v.duracao, 'garantia_dias', v.garantia_dias, 'itens', coalesce(its, '[]'),
      'lista', (select coalesce(jsonb_agg(x || '{"ok":false}'), '[]') from jsonb_array_elements(v.lista) x), 'agendado', ((v.agendado at time zone 'America/Sao_Paulo') + passo * i) at time zone 'America/Sao_Paulo'));
  end loop;
  return p_vezes;
end $$;
-- conta parcelada: uma linha por mês
create function public.ans_parcelar(p_espaco uuid, p jsonb, p_vezes int) returns void language plpgsql security definer set search_path = '' as $$
declare tot numeric := round((p ->> 'valor')::numeric, 2); base numeric; i int; d date := (p ->> 'vencimento')::date;
begin
  if p_vezes is null or p_vezes not between 1 and 48 then raise exception 'Escolha de 1 a 48 parcelas.'; end if;
  if d is null or tot is null or tot < p_vezes * 0.01 then raise exception 'Confira o valor e o vencimento.'; end if;
  base := trunc(tot / p_vezes, 2);
  for i in 1..p_vezes loop
    perform public.ans_lancar(p_espaco, p || jsonb_build_object('pago', false, 'valor', case when i = p_vezes then tot - base * (p_vezes - 1) else base end, 'vencimento', (d + make_interval(months => i - 1))::date, 'descricao', left(btrim(p ->> 'descricao'), 190) || case when p_vezes > 1 then ' (' || i || '/' || p_vezes || ')' else '' end));
  end loop;
end $$;
create function public.ans_editar_conta(p_lanc uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare l public.ans_lancamentos;
begin
  select * into l from public.ans_lancamentos where id = p_lanc for update; if not found or not nexo_privado.sou_membro(l.espaco) then raise exception 'Conta não encontrada.'; end if;
  perform ans_privado.exige(l.espaco, 'financeiro'); perform ans_privado.exige_unidade(l.espaco, l.unidade_id);
  if l.pago_em is not null then raise exception 'Esta conta já foi paga.'; end if;
  if l.pedido_id is not null then update public.ans_lancamentos set vencimento = (p ->> 'vencimento')::date where id = l.id; return; end if; -- de pedido: só muda o vencimento
  update public.ans_lancamentos set descricao = btrim(p ->> 'descricao'), valor = round((p ->> 'valor')::numeric, 2), vencimento = (p ->> 'vencimento')::date, categoria = coalesce(nullif(btrim(p ->> 'categoria'), ''), 'Outros'), favorecido = nullif(btrim(p ->> 'favorecido'), ''), cliente_id = nullif(p ->> 'cliente_id', '')::uuid where id = l.id;
end $$;
-- chegada de mercadoria ou contagem com vários itens de uma vez, com a conta do fornecedor se quiser
create function public.ans_entrada(p_espaco uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare x jsonb; u uuid := (p ->> 'unidade_id')::uuid; f text := nullif(btrim(p ->> 'fornecedor'), ''); t text := p ->> 'tipo'; n int := 0; tot numeric := 0;
begin
  perform ans_privado.exige(p_espaco, 'estoque');
  if t is null or t not in ('compra','ajuste') then raise exception 'Movimento inválido.'; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') not between 1 and 300 then raise exception 'Ponha pelo menos um item.'; end if;
  for x in select * from jsonb_array_elements(p -> 'itens') loop
    if not exists (select 1 from public.ans_itens where id = (x ->> 'item_id')::uuid and espaco = p_espaco) then raise exception 'Produto não encontrado.'; end if;
    perform public.ans_mover_estoque((x ->> 'item_id')::uuid, u, t, (x ->> 'qtd')::numeric, case when t = 'compra' then coalesce(left(f, 80), 'Chegada de mercadoria') else 'Contagem' end, null, case when t = 'compra' then nullif(x ->> 'custo', '')::numeric end);
    if t = 'compra' and f is not null then update public.ans_itens set fornecedor = left(f, 80) where id = (x ->> 'item_id')::uuid and fornecedor is null; end if;
    tot := tot + round((x ->> 'qtd')::numeric * coalesce(nullif(x ->> 'custo', '')::numeric, 0), 2); n := n + 1;
  end loop;
  if t = 'compra' and nullif(p ->> 'vencimento', '') is not null and tot > 0 then
    perform public.ans_parcelar(p_espaco, jsonb_build_object('tipo', 'saida', 'descricao', 'Compra de mercadoria', 'favorecido', left(f, 80), 'categoria', 'Fornecedores', 'valor', tot, 'vencimento', p ->> 'vencimento', 'unidade_id', u), coalesce((p ->> 'parcelas')::int, 1));
  end if;
  return n;
end $$;
create function public.ans_reajustar(p_espaco uuid, p_ids jsonb, p_pct numeric) returns int language plpgsql security definer set search_path = '' as $$
declare n int; begin
  perform ans_privado.exige(p_espaco, 'estoque');
  if p_pct is null or p_pct = 0 or p_pct not between -90 and 500 then raise exception 'Confira a porcentagem.'; end if;
  update public.ans_itens set preco = round(preco * (1 + p_pct / 100), 2) where espaco = p_espaco and id in (select v::uuid from jsonb_array_elements_text(p_ids) v); get diagnostics n = row_count; return n;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where (ns.nspname = 'public' and p.proname like 'ans\_%') or ns.nspname = 'ans_privado' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
    if f.n in ('ans_orcamento','ans_responder_orcamento') then execute format('grant execute on function %s to anon', f.s); end if;
    if f.e = 'ans_privado' and f.n in ('plano','limite','tem','cargo','na_unidade','pode','grava','vejo_pedido','meus','minhas_unidades','liso') then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
