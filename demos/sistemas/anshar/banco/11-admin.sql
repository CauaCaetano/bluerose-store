-- Anshar · funções novas de Administração (21/12/2026). Rodar depois do 10. Manter igual em banco/ e app/banco/.
-- 1. Equipe grande: lista com busca, filtro e páginas no banco; mudança em várias pessoas; convite em lote conferido linha a linha.
-- 2. Permissão por ação (A3): cancelar, apagar, desconto máximo, vender a prazo, caixa, ver custo e lucro, exportar. Por cargo ou por pessoa.
-- 3. Zona de perigo e lixeira (A1): o que se apaga fica 30 dias na lixeira; apagar em massa e apagar a empresa só a conta principal.
-- 4. Resumo da semana do dono e relatórios favoritos (A6).
-- O "Deu problema" (A7) não grava nada no banco: o texto sai do aparelho direto para o WhatsApp do suporte.
-- Para rodar sozinho todo dia no Supabase (pg_cron): select cron.schedule('anshar-lixeira', '15 6 * * *', 'select ans_privado.executar_zona()');

-- ============================================================ 2. permissão por ação
-- alvo: 'cargo:gerente' | 'cargo:equipe' | 'cargo:tecnico' | 'pessoa:<uuid>'. regras: {"cancelar":false,"apagar":false,"desconto":5,"prazo":false,"caixa":false,"custo":false,"exportar":false}
-- Sem regra, vale o que já era (pode). Administrador sempre pode tudo. A regra da pessoa vence a do cargo.
create table public.ans_regras (espaco uuid not null references public.nexo_espacos(id) on delete cascade, alvo text not null check (alvo ~ '^(cargo:(gerente|equipe|tecnico)|pessoa:[0-9a-f-]{36})$'),
  regras jsonb not null default '{}' check (jsonb_typeof(regras) = 'object' and char_length(regras::text) <= 1000), por uuid default auth.uid(), atualizado timestamptz not null default now(), primary key (espaco, alvo));
alter table public.ans_regras enable row level security; revoke all on public.ans_regras from public, anon, authenticated;

create function ans_privado.regra_de(e uuid, u uuid, k text) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when c.cargo is null or c.cargo in ('dono','admin') or not ans_privado.tem(e, 'financeiro') then null else
    coalesce((select r.regras -> k from public.ans_regras r where r.espaco = e and r.alvo = 'pessoa:' || u::text and r.regras ? k),
             (select r.regras -> k from public.ans_regras r where r.espaco = e and r.alvo = 'cargo:' || c.cargo and r.regras ? k)) end
  from (select (select ans_privado.cargo_de(m.papel, m.permissoes, e) from public.nexo_membros m where m.espaco = e and m.usuario = u) cargo) c $$;
create function ans_privado.regra(e uuid, k text) returns jsonb language sql stable security definer set search_path = '' as $$ select ans_privado.regra_de(e, auth.uid(), k) $$;
-- pode fazer a ação? sem regra, sim
create function ans_privado.acao(e uuid, k text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(current_setting('ans.limpando', true), '') = '1' or coalesce((ans_privado.regra(e, k) #>> '{}')::boolean, true) $$;
create function ans_privado.desconto_max(e uuid) returns numeric language sql stable security definer set search_path = '' as $$ select (ans_privado.regra(e, 'desconto') #>> '{}')::numeric $$;

-- o banco confere as ações que passam por ele, mesmo que alguém chame a função direto
create function ans_privado.regra_pedido() returns trigger language plpgsql security definer set search_path = '' as $$
declare lim numeric; reb numeric; ef numeric; ea numeric;
begin
  if new.etapa = 'cancelado' and old.etapa is distinct from 'cancelado' and not ans_privado.acao(new.espaco, 'cancelar') then raise exception 'O seu cargo não permite cancelar pedido. Peça para alguém da gestão.'; end if;
  if new.desconto is distinct from old.desconto or new.subtotal is distinct from old.subtotal then
    lim := ans_privado.desconto_max(new.espaco);
    if lim is not null then
      select coalesce(sum(greatest(coalesce(ans_privado.vd_preco(new.espaco, new.cliente_id, x.item_id, x.qtd), i.preco) - x.preco, 0) * x.qtd), 0) into reb from public.ans_pedido_itens x join public.ans_itens i on i.id = x.item_id and i.espaco = new.espaco where x.pedido_id = new.id; -- preço de tabela do cliente (Vendas) não conta como desconto
      ef := case when new.subtotal + reb > 0 then (new.desconto + reb) * 100 / (new.subtotal + reb) else 0 end;
      ea := case when old.subtotal > 0 then old.desconto * 100 / old.subtotal else 0 end;
      if ef > lim + 0.005 and (new.desconto > old.desconto or ef > ea + 0.005) then raise exception 'O seu limite de desconto é de % por cento. Para dar mais, peça para alguém da gestão.', replace(trim_scale(lim)::text, '.', ','); end if;
    end if;
  end if;
  return new;
end $$;
create trigger regra_acao before update on public.ans_pedidos for each row execute function ans_privado.regra_pedido();
create function ans_privado.regra_prazo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.tipo = 'entrada' and new.pedido_id is not null and new.pago_em is null and new.estorno_de is null and right(new.descricao, 8) <> ' (resto)' and not ans_privado.acao(new.espaco, 'prazo') then
    raise exception 'O seu cargo não permite vender a prazo. Receba na hora ou peça para alguém da gestão.'; end if;
  return new;
end $$;
create trigger regra_acao before insert on public.ans_lancamentos for each row execute function ans_privado.regra_prazo();
create function ans_privado.regra_caixa() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or (old.fechado_em is null and new.fechado_em is not null)) and not ans_privado.acao(new.espaco, 'caixa') then raise exception 'O seu cargo não permite abrir nem fechar o caixa.'; end if;
  return new;
end $$;
create trigger regra_acao before insert or update on public.ans_caixas for each row execute function ans_privado.regra_caixa();
create function ans_privado.regra_apagar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'ans_lancamentos' and to_jsonb(old) ->> 'pedido_id' is not null then return old; end if; -- conta do pedido sai junto com o cancelamento
  if not ans_privado.acao(old.espaco, 'apagar') then raise exception 'O seu cargo não permite apagar. Peça para alguém da gestão.'; end if;
  return old;
end $$;

-- ============================================================ 3. lixeira de 30 dias
-- o registro inteiro fica guardado; "Restaurar" põe de volta com o mesmo código, e as telas abertas voltam a mostrar
create table public.ans_lixeira (id bigint generated always as identity primary key, espaco uuid not null references public.nexo_espacos(id) on delete cascade, tabela text not null, registro uuid not null,
  titulo text, dados jsonb not null, apagado_por uuid, quando timestamptz not null default now(), lote uuid);
create index ans_lixeira_q on public.ans_lixeira (espaco, quando desc);
create index ans_lixeira_t on public.ans_lixeira (espaco, tabela, quando desc);
alter table public.ans_lixeira enable row level security; revoke all on public.ans_lixeira from public, anon, authenticated;
create function ans_privado.vai_lixeira() returns trigger language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(old);
begin
  if current_setting('ans.limpando', true) = '1' then return null; end if;
  if tg_table_name = 'ans_lancamentos' and j ->> 'pedido_id' is not null then return null; end if;
  insert into public.ans_lixeira (espaco, tabela, registro, titulo, dados, apagado_por, lote) values (old.espaco, substr(tg_table_name, 5), old.id,
    left(coalesce(j ->> 'titulo', j ->> 'descricao', j ->> 'nome', j ->> 'texto', j ->> 'legenda', j ->> 'motivo', ''), 160), j, auth.uid(), nullif(current_setting('ans.lote', true), '')::uuid);
  return null;
end $$;
-- tabelas que a equipe consegue apagar pela tela
do $$ declare t text; begin
  foreach t in array array['tarefas','notas','fotos','equipamentos','fornecedores','modelos','mural','ausencias','lancamentos'] loop
    execute format('create trigger regra_apagar before delete on public.ans_%s for each row execute function ans_privado.regra_apagar()', t);
    execute format('create trigger lixeira after delete on public.ans_%s for each row execute function ans_privado.vai_lixeira()', t);
  end loop;
end $$;

create function public.ans_lixeira(p_espaco uuid, p_texto text default null, p_tabela text default null, p_pular int default 0) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; t text := nullif(btrim(coalesce(p_texto, '')), '');
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'admin') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if ans_privado.grava(p_espaco) then delete from public.ans_lixeira where espaco = p_espaco and quando < now() - interval '30 days'; end if;
  with l as (select x.* from public.ans_lixeira x where x.espaco = p_espaco and x.quando >= now() - interval '30 days' and (p_tabela is null or x.tabela = p_tabela) and (t is null or strpos(ans_privado.liso(x.titulo), ans_privado.liso(t)) > 0))
  select jsonb_build_object('total', (select count(*) from l), 'por_tipo', coalesce((select jsonb_object_agg(tabela, n) from (select x.tabela, count(*) n from public.ans_lixeira x where x.espaco = p_espaco and x.quando >= now() - interval '30 days' group by 1) y), '{}'),
    'linhas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'tabela', x.tabela, 'titulo', x.titulo, 'quem', x.apagado_por, 'quando', x.quando, 'lote', x.lote,
      'quem_nome', (select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), split_part(m.email, '@', 1)) from public.nexo_membros m where m.espaco = p_espaco and m.usuario = x.apagado_por)) order by x.quando desc, x.id desc)
      from (select * from l order by quando desc, id desc limit 50 offset greatest(coalesce(p_pular, 0), 0)) x), '[]')) into r;
  return r;
end $$;
-- põe de volta: um por um, para dizer qual não voltou e por quê
create function public.ans_restaurar(p_espaco uuid, p_ids jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare x public.ans_lixeira; n int := 0; erros jsonb := '[]';
begin
  perform ans_privado.exige(p_espaco, 'admin');
  if jsonb_typeof(p_ids) is distinct from 'array' or jsonb_array_length(p_ids) not between 1 and 500 then raise exception 'Escolha de 1 a 500 itens da lixeira.'; end if;
  for x in select * from public.ans_lixeira where espaco = p_espaco and id in (select v::bigint from jsonb_array_elements_text(p_ids) v) order by id for update loop
    begin
      execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1)', 'ans_' || x.tabela, 'ans_' || x.tabela) using x.dados;
      delete from public.ans_apagados where espaco = p_espaco and registro = x.registro;
      delete from public.ans_lixeira where id = x.id; n := n + 1;
    exception when foreign_key_violation then erros := erros || jsonb_build_object('id', x.id, 'titulo', x.titulo, 'erro', 'O que estava ligado a ele (pedido, cliente ou pessoa) não existe mais.');
      when unique_violation then erros := erros || jsonb_build_object('id', x.id, 'titulo', x.titulo, 'erro', 'Já existe outro igual. Ele continua na lixeira.');
      when others then erros := erros || jsonb_build_object('id', x.id, 'titulo', x.titulo, 'erro', left(sqlerrm, 160));
    end;
  end loop;
  return jsonb_build_object('voltou', n, 'erros', erros);
end $$;

-- ============================================================ 3. zona de perigo: só a conta principal
create table public.ans_zona (espaco uuid primary key references public.nexo_espacos(id) on delete cascade, apagar_em date not null, pedido_por uuid, pedido_em timestamptz not null default now());
alter table public.ans_zona enable row level security; revoke all on public.ans_zona from public, anon, authenticated;
create function ans_privado.mesmo_nome(e uuid, n text) returns boolean language sql stable security definer set search_path = '' as $$
  select lower(regexp_replace(btrim(coalesce(n, '')), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(c.nome), '\s+', ' ', 'g')) from public.ans_config c where c.espaco = e $$;
create function ans_privado.exige_dono(e uuid, n text) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform ans_privado.exige(e);
  if not nexo_privado.sou_dono(e) then raise exception 'Só a conta principal da empresa faz isso.'; end if;
  if not coalesce(ans_privado.mesmo_nome(e, n), false) then raise exception 'O nome digitado não é igual ao nome da empresa.'; end if;
end $$;
create function public.ans_zona_estado(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'admin') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  select jsonb_build_object('dono', nexo_privado.sou_dono(p_espaco), 'nome', (select nome from public.ans_config where espaco = p_espaco),
    'dono_nome', (select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), split_part(m.email, '@', 1)) from public.nexo_membros m where m.espaco = p_espaco and m.papel = 'dono' limit 1),
    'apagar_em', (select apagar_em from public.ans_zona where espaco = p_espaco),
    'conta', jsonb_build_object('pedidos', (select count(*) from public.ans_pedidos where espaco = p_espaco), 'clientes', (select count(*) from public.ans_clientes where espaco = p_espaco),
      'itens', (select count(*) from public.ans_itens where espaco = p_espaco), 'contas', (select count(*) from public.ans_lancamentos where espaco = p_espaco),
      'tarefas', (select count(*) from public.ans_tarefas where espaco = p_espaco), 'movimentos', (select count(*) from public.ans_movimentos where espaco = p_espaco),
      'fotos', (select count(*) from public.ans_fotos where espaco = p_espaco), 'pessoas', (select count(*) from public.nexo_membros where espaco = p_espaco))) into r;
  return r;
end $$;
-- apagar em massa: o que entra em cada tipo
create function ans_privado.zona_alvo(e uuid, t text, de date, ate date) returns table (tabela text, id uuid, titulo text) language sql stable security definer set search_path = '' as $$
  select 'lancamentos', l.id, l.descricao from public.ans_lancamentos l where t = 'contas' and l.espaco = e and l.pago_em is null and l.pedido_id is null and l.fixo_id is null and l.vencimento between de and ate
  union all select 'tarefas', x.id, x.titulo from public.ans_tarefas x where t = 'tarefas' and x.espaco = e and x.feita_em is not null and (x.feita_em at time zone 'America/Sao_Paulo')::date between de and ate
  union all select 'notas', x.id, x.texto from public.ans_notas x where t = 'recados' and x.espaco = e and x.tipo = 'nota' and (x.criado at time zone 'America/Sao_Paulo')::date between de and ate
  union all select 'mural', x.id, x.texto from public.ans_mural x where t = 'mural' and x.espaco = e and (x.criado at time zone 'America/Sao_Paulo')::date between de and ate $$;
create function public.ans_zona_previa(p_espaco uuid, p_tipo text, p_de date, p_ate date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_dono(p_espaco) then raise exception 'Só a conta principal da empresa faz isso.'; end if;
  if p_tipo is null or p_tipo not in ('contas','tarefas','recados','mural') then raise exception 'Escolha o que apagar.'; end if;
  if p_de is null or p_ate is null or p_ate < p_de then raise exception 'Confira as datas.'; end if;
  return (select jsonb_build_object('n', count(*), 'exemplos', coalesce((select jsonb_agg(left(y.titulo, 80)) from (select titulo from ans_privado.zona_alvo(p_espaco, p_tipo, p_de, p_ate) limit 5) y), '[]')) from ans_privado.zona_alvo(p_espaco, p_tipo, p_de, p_ate));
end $$;
create function public.ans_zona_apagar(p_espaco uuid, p_tipo text, p_de date, p_ate date, p_nome text) returns int language plpgsql security definer set search_path = '' as $$
declare n int := 0; c int; x record; lote uuid := gen_random_uuid();
begin
  perform ans_privado.exige_dono(p_espaco, p_nome);
  if (public.ans_zona_previa(p_espaco, p_tipo, p_de, p_ate) ->> 'n')::int > 20000 then raise exception 'São mais de 20 mil registros. Escolha um período menor.'; end if;
  perform set_config('ans.lote', lote::text, true);
  for x in select tabela, array_agg(id) ids from ans_privado.zona_alvo(p_espaco, p_tipo, p_de, p_ate) group by 1 loop
    execute format('delete from public.%I where espaco = $1 and id = any($2)', 'ans_' || x.tabela) using p_espaco, x.ids; get diagnostics c = row_count; n := n + c;
  end loop;
  perform set_config('ans.lote', '', true);
  insert into public.ans_historico (espaco, tabela, registro, acao, usuario, antes, depois) values (p_espaco, 'em massa', lote, 'delete', auth.uid(),
    jsonb_build_object('descricao', format('%s apagados (%s), de %s a %s. Ficam 30 dias na lixeira.', n, p_tipo, to_char(p_de, 'DD/MM/YYYY'), to_char(p_ate, 'DD/MM/YYYY'))), null);
  return n;
end $$;
create function public.ans_apagar_empresa(p_espaco uuid, p_nome text) returns date language plpgsql security definer set search_path = '' as $$
declare d date := ans_privado.hoje() + 30;
begin
  perform ans_privado.exige_dono(p_espaco, p_nome);
  insert into public.ans_zona (espaco, apagar_em, pedido_por) values (p_espaco, d, auth.uid()) on conflict (espaco) do update set apagar_em = excluded.apagar_em, pedido_por = excluded.pedido_por, pedido_em = now();
  insert into public.ans_historico (espaco, tabela, registro, acao, usuario, antes, depois) values (p_espaco, 'empresa', null, 'delete', auth.uid(), jsonb_build_object('descricao', 'Pediu para apagar a empresa em ' || to_char(d, 'DD/MM/YYYY')), null);
  return d;
end $$;
create function public.ans_cancelar_apagar(p_espaco uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_dono(p_espaco) then raise exception 'Só a conta principal da empresa faz isso.'; end if;
  delete from public.ans_zona where espaco = p_espaco;
  insert into public.ans_historico (espaco, tabela, registro, acao, usuario, antes, depois) values (p_espaco, 'empresa', null, 'update', auth.uid(), null, jsonb_build_object('descricao', 'Cancelou o pedido de apagar a empresa'));
end $$;
-- apaga tudo do Anshar desta empresa. Tabelas novas de outras áreas entram sozinhas (toda tabela ans_* com coluna espaco)
create function ans_privado.limpar_empresa(e uuid) returns int language plpgsql security definer set search_path = '' as $$
declare t text; faltam text[]; volta int := 0; n int := 0; c int;
begin
  perform set_config('ans.limpando', '1', true);
  select array_agg(k.relname::text order by k.relname) into faltam from pg_class k join pg_namespace s on s.oid = k.relnamespace join pg_attribute a on a.attrelid = k.oid and a.attname = 'espaco' and not a.attisdropped
    where s.nspname = 'public' and k.relkind = 'r' and k.relname like 'ans\_%' and k.relname not in ('ans_zona','ans_historico','ans_apagados','ans_lixeira');
  while coalesce(array_length(faltam, 1), 0) > 0 and volta < 15 loop volta := volta + 1;
    foreach t in array faltam loop
      begin execute format('delete from public.%I where espaco = $1', t) using e; get diagnostics c = row_count; n := n + c; faltam := array_remove(faltam, t);
      exception when foreign_key_violation then null; end;
    end loop;
  end loop;
  if coalesce(array_length(faltam, 1), 0) > 0 then raise exception 'Não deu para apagar: %', faltam; end if;
  delete from public.ans_historico where espaco = e; delete from public.ans_apagados where espaco = e; delete from public.ans_lixeira where espaco = e;
  delete from public.nexo_convites where espaco = e; delete from public.nexo_membros where espaco = e and papel <> 'dono';
  delete from public.ans_zona where espaco = e;
  perform set_config('ans.limpando', '', true);
  return n;
end $$;
-- roda uma vez por dia (pg_cron): apaga as empresas que pediram há 30 dias e esvazia a lixeira antiga
create function ans_privado.executar_zona() returns int language plpgsql security definer set search_path = '' as $$
declare z record; n int := 0;
begin
  for z in select espaco from public.ans_zona where apagar_em <= ans_privado.hoje() loop perform ans_privado.limpar_empresa(z.espaco); n := n + 1; end loop;
  delete from public.ans_lixeira where quando < now() - interval '30 days';
  return n;
end $$;

-- ============================================================ 2. permissão por ação: ler e salvar
create function ans_privado.regras_validas(r jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; o jsonb := '{}';
begin
  if jsonb_typeof(r) is distinct from 'object' then raise exception 'Regras inválidas.'; end if;
  for k, v in select * from jsonb_each(r) loop
    if k in ('cancelar','apagar','prazo','caixa','custo','exportar') then
      if jsonb_typeof(v) = 'boolean' then o := o || jsonb_build_object(k, v); elsif jsonb_typeof(v) <> 'null' then raise exception 'Regra inválida: %.', k; end if;
    elsif k = 'desconto' then
      if jsonb_typeof(v) = 'number' then if (v #>> '{}')::numeric not between 0 and 100 then raise exception 'O desconto máximo vai de 0 a 100 por cento.'; end if; o := o || jsonb_build_object(k, round((v #>> '{}')::numeric, 2));
      elsif jsonb_typeof(v) <> 'null' then raise exception 'Regra inválida: desconto.'; end if;
    else raise exception 'Regra desconhecida: %.', k; end if;
  end loop;
  return o;
end $$;
create function public.ans_regras_ler(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'admin') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  return jsonb_build_object('cargos', coalesce((select jsonb_object_agg(substr(alvo, 7), regras) from public.ans_regras where espaco = p_espaco and alvo like 'cargo:%'), '{}'),
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('id', m.usuario, 'nome', coalesce(nullif(m.permissoes ->> 'ans_nome', ''), split_part(m.email, '@', 1)), 'cargo', ans_privado.cargo_de(m.papel, m.permissoes, p_espaco), 'regras', r.regras) order by lower(coalesce(nullif(m.permissoes ->> 'ans_nome', ''), m.email)))
      from public.ans_regras r join public.nexo_membros m on m.espaco = r.espaco and 'pessoa:' || m.usuario::text = r.alvo where r.espaco = p_espaco), '[]'));
end $$;
create function public.ans_regras_salvar(p_espaco uuid, p_alvo text, p_regras jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare o jsonb; u uuid; c text;
begin
  perform ans_privado.exige(p_espaco, 'admin'); perform ans_privado.exige_plano(p_espaco, 'financeiro');
  if p_alvo is null or p_alvo !~ '^(cargo:(gerente|equipe|tecnico)|pessoa:[0-9a-f-]{36})$' then raise exception 'Escolha o cargo ou a pessoa.'; end if;
  if p_alvo like 'pessoa:%' then u := substr(p_alvo, 8)::uuid;
    select ans_privado.cargo_de(m.papel, m.permissoes, p_espaco) into c from public.nexo_membros m where m.espaco = p_espaco and m.usuario = u;
    if c is null then raise exception 'Essa conta não está na equipe.'; end if;
    if c in ('dono','admin') then raise exception 'Administrador sempre pode tudo. Mude o tipo de conta antes.'; end if;
  end if;
  o := ans_privado.regras_validas(coalesce(p_regras, '{}'));
  if o = '{}' then delete from public.ans_regras where espaco = p_espaco and alvo = p_alvo; return; end if;
  insert into public.ans_regras (espaco, alvo, regras, por) values (p_espaco, p_alvo, o, auth.uid()) on conflict (espaco, alvo) do update set regras = excluded.regras, por = excluded.por, atualizado = now();
end $$;
create function ans_privado.acoes_de(e uuid, u uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('cancelar', coalesce((ans_privado.regra_de(e, u, 'cancelar') #>> '{}')::boolean, true), 'apagar', coalesce((ans_privado.regra_de(e, u, 'apagar') #>> '{}')::boolean, true),
    'prazo', coalesce((ans_privado.regra_de(e, u, 'prazo') #>> '{}')::boolean, true), 'caixa', coalesce((ans_privado.regra_de(e, u, 'caixa') #>> '{}')::boolean, true),
    'custo', coalesce((ans_privado.regra_de(e, u, 'custo') #>> '{}')::boolean, true), 'exportar', coalesce((ans_privado.regra_de(e, u, 'exportar') #>> '{}')::boolean, true),
    'desconto', (ans_privado.regra_de(e, u, 'desconto') #>> '{}')::numeric) $$;
-- o que eu posso: o app esconde o botão; o banco confere de novo
create function public.ans_minhas_acoes(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return ans_privado.acoes_de(p_espaco, auth.uid()) || jsonb_build_object('apagar_em', case when ans_privado.pode(p_espaco, 'admin') then (select apagar_em from public.ans_zona where espaco = p_espaco) end);
end $$;
create function public.ans_acoes_de(p_espaco uuid, p_usuario uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'admin') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  return ans_privado.acoes_de(p_espaco, p_usuario);
end $$;

-- ver custo e lucro: embrulha as funções que mostram custo (mesmo as mudadas pelas outras áreas nos arquivos 07 a 10)
create function ans_privado.embrulha(f text, modo text) returns int language plpgsql set search_path = '' as $$
declare o oid; ida text; args text; res text; cham text; n int := 0;
begin
  for o in select p.oid from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = f loop
    ida := pg_get_function_identity_arguments(o);
    if exists (select 1 from pg_proc b join pg_namespace bs on bs.oid = b.pronamespace where bs.nspname = 'public' and b.proname = f || '_base' and pg_get_function_identity_arguments(b.oid) = ida) then continue; end if;
    select string_agg(format('%I => %I', a.nome, a.nome), ', ' order by a.k) into cham from (select x.nome, x.k from unnest((select proargnames from pg_proc where oid = o)) with ordinality x(nome, k)
      left join unnest((select proargmodes from pg_proc where oid = o)) with ordinality y(modo, k) on y.k = x.k where coalesce(y.modo, 'i') in ('i','b','v')) a;
    if cham is null or cham !~ '\mp_espaco\M' then continue; end if;
    args := pg_get_function_arguments(o); res := pg_get_function_result(o);
    execute format('alter function public.%I(%s) rename to %I', f, ida, f || '_base');
    if modo = 'filtra' then
      execute format('create function public.%I(%s) returns %s language sql stable security definer set search_path = '''' as $b$ select * from public.%I(%s) where ans_privado.acao(p_espaco, ''custo'') $b$', f, args, res, f || '_base', cham);
    else
      execute format('create function public.%I(%s) returns %s language plpgsql stable security definer set search_path = '''' as $b$ begin if not ans_privado.acao(p_espaco, ''custo'') then raise exception ''O seu cargo não permite ver custo e lucro.''; end if; return public.%I(%s); end $b$', f, args, res, f || '_base', cham);
    end if;
    execute format('revoke all on function public.%I(%s) from public, anon, authenticated', f || '_base', ida);
    execute format('revoke all on function public.%I(%s) from public, anon', f, ida); execute format('grant execute on function public.%I(%s) to authenticated', f, ida);
    n := n + 1;
  end loop;
  return n;
end $$;
select ans_privado.embrulha('ans_custos', 'filtra'), ans_privado.embrulha('ans_resultado', 'exige');
-- as outras funções que mostram custo, lucro ou perda em R$ (07 a 10) já conferem ans_privado.acao(p_espaco, 'custo') por dentro: recusam ou saem sem o campo.
-- leitura direta por tabela: histórico de custo, perdas (pelo custo) e custos extras do pedido só para quem vê custo; o custo do lote sai da leitura direta
-- (a tela lê o lote sem a coluna custo; ans_pedido_itens.custo e ans_itens.custo já ficam fora da leitura direta desde o 01)
alter policy le on public.ans_custo_hist using ((espaco in (select ans_privado.meus('estoque')) or espaco in (select ans_privado.meus('financeiro'))) and ans_privado.acao(espaco, 'custo'));
alter policy le on public.ans_perdas using ((espaco in (select ans_privado.meus('estoque')) or espaco in (select ans_privado.meus('financeiro'))) and unidade_id in (select ans_privado.minhas_unidades()) and ans_privado.acao(espaco, 'custo'));
alter policy le on public.ans_pedido_custos using (espaco in (select ans_privado.meus('financeiro')) and ans_privado.vejo_pedido(pedido_id) and ans_privado.acao(espaco, 'custo'));
revoke select on public.ans_lotes from authenticated;
grant select (id, espaco, item_id, unidade_id, lote, validade, entrou, saldo, fornecedor, origem, criado_por, criado) on public.ans_lotes to authenticated;
revoke select on public.ans_transferencias from authenticated;
grant select (id, espaco, numero, origem, destino, etapa, recebidos, obs, obs_chegada, enviado_por, enviado_em, recebido_por, recebido_em) on public.ans_transferencias to authenticated;

-- ============================================================ 1. equipe grande
-- pessoa e convite na mesma lista. Busca, filtro e página saem do banco: com mil pessoas, o aparelho recebe só 50
create function ans_privado.gente(e uuid) returns table (id uuid, email text, nome text, cargo text, areas jsonb, unidades jsonb, so_meus boolean, funcao text, convite boolean, criado timestamptz, ordem int)
  language sql stable security definer set search_path = '' as $$
  select m.usuario, m.email, coalesce(nullif(m.permissoes ->> 'ans_nome', ''), split_part(m.email, '@', 1)), ans_privado.cargo_de(m.papel, m.permissoes, e), ans_privado.areas_de(m.papel, m.permissoes),
    case when m.papel <> 'dono' and jsonb_typeof(m.permissoes -> 'ans_unidades') = 'array' then m.permissoes -> 'ans_unidades' end, coalesce(m.permissoes ->> 'ans_so_meus', '') = 'true',
    coalesce(f.funcao, m.permissoes ->> 'ans_funcao'), false, m.criado, case when m.papel = 'dono' then 0 else 1 end
  from public.nexo_membros m left join public.ans_perfis f on f.espaco = m.espaco and f.usuario = m.usuario where m.espaco = e
  union all
  select null, c.email, coalesce(nullif(c.permissoes ->> 'ans_nome', ''), split_part(c.email, '@', 1)), case when c.permissoes ->> 'ans_cargo' in ('admin','gerente','tecnico') then c.permissoes ->> 'ans_cargo' else 'equipe' end,
    case when c.permissoes ->> 'ans_cargo' = 'admin' then '["vendas","servicos","estoque","financeiro"]'::jsonb else ans_privado.areas_de('membro', c.permissoes) end,
    case when jsonb_typeof(c.permissoes -> 'ans_unidades') = 'array' then c.permissoes -> 'ans_unidades' end, coalesce(c.permissoes ->> 'ans_so_meus', '') = 'true', c.permissoes ->> 'ans_funcao', true, c.criado, 2
  from public.nexo_convites c where c.espaco = e $$;
create function public.ans_equipe_lista(p_espaco uuid, p_texto text default null, p_area text default null, p_cargo text default null, p_unidade uuid default null, p_pular int default 0, p_qtd int default 50, p_so_ids boolean default false) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare t text := ans_privado.liso(btrim(coalesce(p_texto, ''))); r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'admin') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  with l as (select g.* from ans_privado.gente(p_espaco) g where (t = '' or strpos(ans_privado.liso(concat_ws(' ', g.nome, g.email, g.funcao)), t) > 0)
      and (p_area is null or (p_area = 'admin' and g.cargo in ('dono','admin')) or (p_area <> 'admin' and g.areas ? p_area))
      and (p_cargo is null or (p_cargo = 'convite' and g.convite) or (p_cargo = 'admin' and g.cargo in ('dono','admin')) or (p_cargo not in ('admin','convite') and g.cargo = p_cargo and not g.convite))
      and (p_unidade is null or g.unidades is null or g.unidades ? p_unidade::text))
  select case when p_so_ids then jsonb_build_object('total', (select count(*) from l), 'ids', coalesce((select jsonb_agg(coalesce(l.id::text, l.email)) from l where l.ordem <> 0), '[]'))
    else jsonb_build_object('total', (select count(*) from l), 'todos', (select count(*) from ans_privado.gente(p_espaco)),
      'linhas', coalesce((select jsonb_agg(to_jsonb(x) - 'ordem') from (select * from l order by l.ordem, lower(l.nome), l.email limit least(greatest(coalesce(p_qtd, 50), 1), 200) offset greatest(coalesce(p_pular, 0), 0)) x), '[]')) end into r;
  return r;
end $$;
-- várias pessoas de uma vez: tipo de conta, áreas, unidades e função. Quem não pode mudar volta na lista de erros, sem travar os outros
create function public.ans_mudar_varias(p_espaco uuid, p_quem jsonb, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare q text; g record; a jsonb; ar jsonb; n int := 0; erros jsonb := '[]'; un jsonb := p -> 'unidades'; fu text := nullif(btrim(coalesce(p ->> 'funcao', '')), '');
begin
  perform ans_privado.exige(p_espaco, 'admin');
  if jsonb_typeof(p_quem) is distinct from 'array' or jsonb_array_length(p_quem) not between 1 and 1000 then raise exception 'Escolha de 1 a 1.000 pessoas.'; end if;
  if jsonb_typeof(p) is distinct from 'object' or not (p ?| array['cargo','poe_area','tira_area','unidades','funcao']) then raise exception 'Escolha o que mudar.'; end if;
  if fu is not null and char_length(fu) > 40 then raise exception 'A função vai até 40 letras.'; end if;
  for q in select distinct v from jsonb_array_elements_text(p_quem) v loop
    select * into g from ans_privado.gente(p_espaco) x where (x.id::text = q or (x.id is null and lower(x.email) = lower(q))) limit 1;
    if not found then continue; end if;
    begin
      if g.cargo = 'dono' then raise exception 'A conta principal não muda por aqui.'; end if;
      if g.id = auth.uid() and p ? 'cargo' then raise exception 'O seu próprio tipo de conta não muda por aqui.'; end if;
      if g.cargo = 'admin' and not nexo_privado.sou_dono(p_espaco) then raise exception 'Só o administrador principal muda outro administrador.'; end if;
      if p ?| array['cargo','poe_area','tira_area','unidades'] then
        ar := coalesce(g.areas, '[]');
        if p ? 'poe_area' then ar := (select jsonb_agg(distinct v) from (select jsonb_array_elements_text(ar) v union select p ->> 'poe_area') y); end if;
        if p ? 'tira_area' then ar := coalesce((select jsonb_agg(v) from jsonb_array_elements_text(ar) v where v <> p ->> 'tira_area'), '[]'); end if;
        a := jsonb_build_object('nome', g.nome, 'cargo', coalesce(p ->> 'cargo', g.cargo), 'areas', ar, 'so_meus', g.so_meus and coalesce(p ->> 'cargo', g.cargo) = 'equipe',
          'unidades', case when p ? 'unidades' then case when jsonb_typeof(un) = 'array' then un end else g.unidades end);
        if g.convite then update public.nexo_convites set permissoes = coalesce(permissoes, '{}') || ans_privado.acesso(p_espaco, a) where espaco = p_espaco and lower(email) = lower(g.email);
        else update public.nexo_membros set permissoes = coalesce(permissoes, '{}') || ans_privado.acesso(p_espaco, a) where espaco = p_espaco and usuario = g.id; end if;
      end if;
      if p ? 'funcao' then
        if g.convite then update public.nexo_convites set permissoes = coalesce(permissoes, '{}') || jsonb_build_object('ans_funcao', fu) where espaco = p_espaco and lower(email) = lower(g.email);
        else insert into public.ans_perfis (espaco, usuario, funcao) values (p_espaco, g.id, fu) on conflict (espaco, usuario) do update set funcao = excluded.funcao, atualizado = now(); end if;
      end if;
      n := n + 1;
    exception when others then erros := erros || jsonb_build_object('nome', g.nome, 'erro', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('mudou', n, 'erros', erros);
end $$;
-- convite em lote: confere cada linha (e-mail, repetido, tipo, áreas, unidade, limite do plano) e só convida as certas
create function ans_privado.area_txt(t text) returns text language sql immutable set search_path = '' as $$
  select case when x in ('vendas','venda','vender','vendedor','vendedores','comercial','loja') then 'vendas' when x in ('servicos','servico','agenda','tecnica','os') then 'servicos'
    when x in ('estoque','estoques','deposito','almoxarifado','compras') then 'estoque' when x in ('financeiro','financas','caixa','contas','dinheiro') then 'financeiro' end
  from (select btrim(ans_privado.liso(t)) x) y $$;
create function public.ans_convidar_lote(p_espaco uuid, p_linhas jsonb, p_enviar boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare l jsonb; i int := 0; nome text; em text; cg text; ct text; aviso text; ar jsonb; un jsonb; fu text; partes text[]; p text; x text; a jsonb; ok int := 0; enviadas int := 0; usados int; lim int := ans_privado.limite(p_espaco);
  vistos text[] := '{}'; saida jsonb := '[]'; erro text;
begin
  perform ans_privado.exige(p_espaco, 'admin');
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) not between 1 and 1000 then raise exception 'A planilha precisa ter de 1 a 1.000 linhas.'; end if;
  if p_enviar then perform pg_advisory_xact_lock(hashtext(p_espaco::text)); end if;
  select (select count(*) from public.nexo_membros where espaco = p_espaco) + (select count(*) from public.nexo_convites where espaco = p_espaco) into usados;
  for l in select * from jsonb_array_elements(p_linhas) loop
    i := i + 1; erro := null; aviso := null; ar := '[]'; un := null;
    nome := btrim(coalesce(l ->> 'nome', '')); em := lower(btrim(coalesce(l ->> 'email', ''))); ct := btrim(coalesce(l ->> 'cargo', '')); fu := nullif(left(btrim(coalesce(l ->> 'funcao', '')), 40), '');
    cg := case ans_privado.liso(ct) when '' then 'equipe' when 'administrador' then 'admin' when 'admin' then 'admin' when 'gerente' then 'gerente' when 'equipe' then 'equipe' when 'funcionario' then 'equipe' when 'tecnico' then 'tecnico' end;
    if cg is null then cg := 'equipe'; fu := coalesce(fu, left(ct, 40)); aviso := format('“%s” entra como função; o tipo de conta fica Equipe.', left(ct, 40)); end if;
    if char_length(nome) not between 1 and 60 then erro := 'Falta o nome (até 60 letras).';
    elsif em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(em) > 160 then erro := 'E-mail inválido.';
    elsif em = any(vistos) then erro := 'E-mail repetido na planilha.';
    elsif exists (select 1 from public.nexo_membros where espaco = p_espaco and lower(email) = em) or exists (select 1 from public.nexo_convites where espaco = p_espaco and lower(email) = em) then erro := 'Já existe uma conta com esse e-mail.';
    end if;
    vistos := vistos || em;
    if erro is null and cg not in ('admin','tecnico') then
      partes := regexp_split_to_array(coalesce(l ->> 'areas', ''), '\s*(,|;|/|\||\+|\me\M)\s*');
      foreach p in array partes loop
        continue when btrim(p) = '';
        if ans_privado.liso(btrim(p)) in ('todas','tudo') then ar := '["vendas","servicos","estoque","financeiro"]'; continue; end if;
        x := ans_privado.area_txt(p); if x is null then erro := format('Área “%s” não existe. Use vendas, serviços, estoque ou financeiro.', left(btrim(p), 30)); exit; end if;
        if not ar ? x then ar := ar || to_jsonb(x); end if;
      end loop;
      if erro is null and jsonb_array_length(ar) = 0 then erro := 'Falta a área (vendas, serviços, estoque ou financeiro).'; end if;
    end if;
    if erro is null and btrim(coalesce(l ->> 'unidade', '')) <> '' and ans_privado.liso(btrim(l ->> 'unidade')) not in ('todas','todas as unidades') and cg <> 'admin' then
      un := '[]';
      foreach p in array regexp_split_to_array(l ->> 'unidade', '\s*(,|;|/|\||\+)\s*') loop
        continue when btrim(p) = ''; a := null;
        select to_jsonb(u.id::text) into a from public.ans_unidades u where u.espaco = p_espaco and u.ativa and ans_privado.liso(u.nome) = ans_privado.liso(btrim(p)) limit 1;
        if a is null then erro := format('Unidade “%s” não encontrada.', left(btrim(p), 40)); exit; end if;
        if not un @> jsonb_build_array(a) then un := un || jsonb_build_array(a); end if;
      end loop;
    end if;
    if erro is null then
      begin a := ans_privado.acesso(p_espaco, jsonb_build_object('nome', nome, 'cargo', cg, 'areas', ar, 'unidades', un));
      exception when others then erro := sqlerrm; end;
    end if;
    if erro is null and usados + ok + 1 > lim then erro := format('Passa do limite de %s contas do plano.', lim); end if;
    if erro is null then ok := ok + 1;
      if p_enviar then insert into public.nexo_convites (espaco, email, papel, permissoes) values (p_espaco, em, 'membro', a || case when fu is not null then jsonb_build_object('ans_funcao', fu) else '{}' end); enviadas := enviadas + 1; end if;
    end if;
    saida := saida || jsonb_build_object('n', i, 'nome', left(nome, 60), 'email', left(em, 160), 'cargo', cg, 'areas', ar, 'unidades', un, 'funcao', fu, 'ok', erro is null, 'erro', erro, 'aviso', aviso);
  end loop;
  return jsonb_build_object('linhas', saida, 'certas', ok, 'enviadas', enviadas, 'erradas', i - ok);
end $$;

-- ============================================================ 4. resumo da semana do dono
create function public.ans_resumo_semana(p_espaco uuid, p_ini date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h date := ans_privado.hoje(); i date; f date; ti timestamptz; tf timestamptz; ta timestamptz; th timestamptz; r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'admin') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  i := coalesce(p_ini, h); i := i - (extract(isodow from i)::int - 1); f := i + 7;
  ti := i::timestamp at time zone 'America/Sao_Paulo'; tf := f::timestamp at time zone 'America/Sao_Paulo'; ta := (i - 7)::timestamp at time zone 'America/Sao_Paulo'; th := h::timestamp at time zone 'America/Sao_Paulo';
  with ped as (select p.id, p.total, p.unidade_id, coalesce(p.responsavel, p.criado_por) quem, p.concluido_em from public.ans_pedidos p where p.espaco = p_espaco and p.etapa = 'concluido' and p.concluido_em >= ta and p.concluido_em < tf),
  sem as (select * from ped where concluido_em >= ti),
  lan as (select l.* from public.ans_lancamentos l where l.espaco = p_espaco and l.pago_em >= ti and l.pago_em < tf),
  venc as (select l.* from public.ans_lancamentos l where l.espaco = p_espaco and l.pago_em is null and l.tipo = 'entrada' and l.vencimento < h),
  pagar as (select l.* from public.ans_lancamentos l where l.espaco = p_espaco and l.pago_em is null and l.tipo = 'saida' and l.vencimento < h + 7),
  atr as (select p.* from public.ans_pedidos p where p.espaco = p_espaco and p.etapa in ('fila','fazendo','pronto') and (p.prazo < h or p.agendado < th)),
  est as (select i2.nome, coalesce(sum(s.qtd), 0) q, i2.minimo from public.ans_itens i2 left join public.ans_saldos s on s.item_id = i2.id where ans_privado.tem(p_espaco, 'estoque') and i2.espaco = p_espaco and i2.ativo and i2.tipo = 'produto' and i2.controla and i2.minimo > 0 group by i2.id having coalesce(sum(s.qtd), 0) <= i2.minimo)
  select jsonb_build_object('ini', i, 'fim', f - 1, 'hoje', h, 'empresa', (select nome from public.ans_config where espaco = p_espaco),
    'vendas', jsonb_build_object('n', (select count(*) from sem), 'total', coalesce((select sum(total) from sem), 0)),
    'antes', jsonb_build_object('n', (select count(*) from ped where concluido_em < ti), 'total', coalesce((select sum(total) from ped where concluido_em < ti), 0)),
    'recebido', coalesce((select sum(case when tipo = 'entrada' and estorno_de is null then valor when tipo = 'saida' and estorno_de is not null then -valor else 0 end) from lan), 0),
    'pago', coalesce((select sum(case when tipo = 'saida' and estorno_de is null then valor when tipo = 'entrada' and estorno_de is not null then -valor else 0 end) from lan), 0),
    'formas', coalesce((select jsonb_agg(x order by x.valor desc) from (select forma, sum(valor) valor from lan where tipo = 'entrada' and estorno_de is null group by 1) x), '[]'),
    'vencido', jsonb_build_object('n', (select count(*) from venc), 'total', coalesce((select sum(valor) from venc), 0),
      'lista', coalesce((select jsonb_agg(x) from (select coalesce(c.nome, v.descricao) nome, sum(v.valor) valor, min(v.vencimento) desde from venc v left join public.ans_clientes c on c.id = v.cliente_id group by 1 order by 2 desc limit 5) x), '[]')),
    'pagar', jsonb_build_object('n', (select count(*) from pagar), 'total', coalesce((select sum(valor) from pagar), 0), 'vencidas', (select count(*) from pagar where vencimento < h)),
    'atrasados', jsonb_build_object('n', (select count(*) from atr), 'lista', coalesce((select jsonb_agg(x) from (select a.numero, a.titulo, (select nome from public.ans_clientes where id = a.cliente_id) cliente, least(a.prazo, (a.agendado at time zone 'America/Sao_Paulo')::date) desde from atr a order by 4 nulls last limit 6) x), '[]')),
    'orcamentos', (select jsonb_build_object('n', count(*), 'total', coalesce(sum(total), 0), 'parados', count(*) filter (where criado < now() - interval '3 days')) from public.ans_pedidos where espaco = p_espaco and etapa = 'orcamento' and resposta is null),
    'estoque', case when ans_privado.tem(p_espaco, 'estoque') then jsonb_build_object('n', (select count(*) from est), 'lista', coalesce((select jsonb_agg(x) from (select nome, q saldo, minimo from est order by q / nullif(minimo, 0), nome limit 8) x), '[]')) end,
    'gente', coalesce((select jsonb_agg(x) from (select (select coalesce(nullif(m.permissoes ->> 'ans_nome', ''), split_part(m.email, '@', 1)) from public.nexo_membros m where m.espaco = p_espaco and m.usuario = s.quem) nome, count(*) n, sum(s.total) total from sem s where s.quem is not null group by s.quem order by 3 desc limit 5) x), '[]'),
    'clientes_novos', (select count(*) from public.ans_clientes where espaco = p_espaco and criado >= ti and criado < tf),
    'unidades', case when (select count(*) from public.ans_unidades where espaco = p_espaco and ativa) > 1 then coalesce((select jsonb_agg(x order by x.total desc) from (select u.nome, coalesce(sum(s.total), 0) total from public.ans_unidades u left join sem s on s.unidade_id = u.id where u.espaco = p_espaco and u.ativa group by u.id, u.nome) x), '[]') end) into r;
  return r;
end $$;
-- relatórios favoritos: cada pessoa guarda as telas com filtro que abre sempre
create table public.ans_favoritos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, usuario uuid not null default auth.uid(),
  nome text not null check (char_length(btrim(nome)) between 1 and 60), endereco text not null check (char_length(endereco) <= 300 and endereco ~ '^[a-z][a-z0-9_-]{0,30}(/[0-9a-z-]{1,40})?(\?[A-Za-z0-9_=&%.,+-]*)?$'),
  criado timestamptz not null default now(), foreign key (espaco, usuario) references public.nexo_membros (espaco, usuario) on delete cascade);
create index ans_favoritos_u on public.ans_favoritos (espaco, usuario, criado);
alter table public.ans_favoritos enable row level security; revoke all on public.ans_favoritos from public, anon, authenticated;
grant select, delete, insert (espaco, nome, endereco) on public.ans_favoritos to authenticated;
create policy le on public.ans_favoritos for select to authenticated using (usuario = (select auth.uid()) and espaco in (select ans_privado.meus('membro')));
create function ans_privado.favoritos(e uuid) returns int language sql stable security definer set search_path = '' as $$ select count(*)::int from public.ans_favoritos where espaco = e and usuario = auth.uid() $$;
revoke all on function ans_privado.favoritos(uuid) from public, anon; grant execute on function ans_privado.favoritos(uuid) to authenticated;
create policy cria on public.ans_favoritos for insert to authenticated with check (usuario = (select auth.uid()) and ans_privado.grava(espaco) and ans_privado.favoritos(espaco) < 30);
create policy apaga on public.ans_favoritos for delete to authenticated using (usuario = (select auth.uid()) and nexo_privado.sou_membro(espaco));

-- permissões das funções novas: só quem está logado chama; as de dentro (ans_privado) ninguém chama de fora
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e, p.proname n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_lixeira','ans_restaurar','ans_zona_estado','ans_zona_previa','ans_zona_apagar','ans_apagar_empresa','ans_cancelar_apagar','ans_regras_ler','ans_regras_salvar','ans_minhas_acoes','ans_acoes_de','ans_equipe_lista','ans_mudar_varias','ans_convidar_lote','ans_resumo_semana'))
       or (ns.nspname = 'ans_privado' and p.proname in ('regra_de','regra','acao','desconto_max','regra_pedido','regra_prazo','regra_caixa','regra_apagar','vai_lixeira','mesmo_nome','exige_dono','zona_alvo','limpar_empresa','executar_zona','regras_validas','acoes_de','embrulha','gente','area_txt')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
-- a regra "ver custo e lucro" entra nas políticas de leitura (ans_custo_hist, ans_perdas, ans_pedido_custos): quem lê a tabela precisa chamar. Só responde sobre a própria pessoa
grant execute on function ans_privado.acao(uuid, text) to authenticated;
