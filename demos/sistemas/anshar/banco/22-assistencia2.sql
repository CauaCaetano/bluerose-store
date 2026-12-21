-- Anshar · assistência técnica, parte 2 (21/12/2026). Rodar depois do 20. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- 1 registro de quem viu a senha do aparelho (só dono e gerente consultam) e quando ela foi apagada
-- 2 conferência de entrada item por item (tela, carcaça, câmera...): ok, avaria ou não deu para testar
-- 3 aprovação do orçamento guardada com data, hora, valor e por onde veio; se o valor sobe depois de aprovado, volta a pedir aprovação
-- 4 registro de "aviso de pronto enviado" · 5 situação da bancada (subsituação dentro da etapa) · 6 peça reservada e dados da peça
-- 7 retorno na garantia já leva a ficha do aparelho · 8 acessório somado na OS · 9 quem retirou, documento e assinatura na entrega
-- 10 telefone com mais de um cliente pede a escolha · 12 produção por técnico no mês

-- ------------------------------------------------------------ colunas novas da ficha
alter table public.ans_os_entrada add column if not exists checklist jsonb not null default '{}' check (jsonb_typeof(checklist) = 'object' and char_length(checklist::text) <= 400);
alter table public.ans_os_entrada add column if not exists situacao text check (situacao in ('diagnostico','aprovacao','peca','teste'));
alter table public.ans_os_entrada add column if not exists senha_apagada_em timestamptz;
alter table public.ans_os_entrada add column if not exists senha_apagada_por text check (senha_apagada_por in ('entrega','cancelamento'));

-- ------------------------------------------------------------ 1 quem viu a senha: tabela fechada, ninguém lê direto
create table if not exists public.ans_os_senha_log (
  id bigint generated always as identity primary key,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  usuario uuid, acao text not null check (acao in ('guardou','viu','apagou')), motivo text check (char_length(motivo) <= 40),
  em timestamptz not null default clock_timestamp());
create index if not exists ans_os_senha_log_p on public.ans_os_senha_log (pedido_id, em);
alter table public.ans_os_senha_log enable row level security;
revoke all on public.ans_os_senha_log from public, anon, authenticated;

-- ------------------------------------------------------------ 3 aprovações do orçamento
create table if not exists public.ans_os_aprovacoes (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  valor numeric(12,2) not null, como text not null check (como in ('balcao','link','telefone','whatsapp','equipe')),
  nome text check (char_length(nome) <= 80), por uuid, em timestamptz not null default clock_timestamp());
create index if not exists ans_os_aprovacoes_p on public.ans_os_aprovacoes (pedido_id, em);

-- ------------------------------------------------------------ 4 avisos mandados ao cliente
create table if not exists public.ans_os_avisos (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  tipo text not null check (tipo in ('recebido','orcamento','pronto')), por uuid, em timestamptz not null default clock_timestamp());
create index if not exists ans_os_avisos_p on public.ans_os_avisos (pedido_id, em);

-- ------------------------------------------------------------ 9 quem retirou o aparelho
create table if not exists public.ans_os_retiradas (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  quem text not null check (quem in ('cliente','outro')), nome text not null check (char_length(nome) between 2 and 120),
  documento text check (char_length(documento) <= 30),
  assinatura text check (char_length(assinatura) <= 300000 and assinatura ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$'),
  por uuid, em timestamptz not null default clock_timestamp());

-- ------------------------------------------------------------ 6 dados da peça: modelo compatível, qualidade e garantia
create table if not exists public.ans_itens_peca (
  item_id uuid primary key references public.ans_itens(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  compativel text check (char_length(compativel) <= 200), qualidade text check (qualidade in ('original','oem','paralela')),
  garantia_dias int check (garantia_dias between 0 and 3650), atualizado timestamptz not null default now());

-- leitura: quem vê a OS vê as aprovações, avisos e a retirada; quem é da empresa vê os dados das peças
do $$ declare t text; begin
  foreach t in array array['os_aprovacoes','os_avisos','os_retiradas'] loop
    execute format('alter table public.ans_%s enable row level security', t);
    execute format('revoke all on public.ans_%s from public, anon, authenticated', t);
    execute format('grant select on public.ans_%s to authenticated', t);
    execute format('drop policy if exists le on public.ans_%s', t);
    execute format('create policy le on public.ans_%1$s for select to authenticated using (exists (select 1 from public.ans_pedidos p where p.id = ans_%1$s.pedido_id))', t);
  end loop;
end $$;
alter table public.ans_itens_peca enable row level security;
revoke all on public.ans_itens_peca from public, anon, authenticated;
grant select on public.ans_itens_peca to authenticated;
drop policy if exists le on public.ans_itens_peca;
create policy le on public.ans_itens_peca for select to authenticated using (espaco in (select ans_privado.meus('membro')));

-- ------------------------------------------------------------ conferência de entrada: chaves fixas, valor ok / avaria / nt (não deu para testar)
create or replace function ans_privado.os_checklist(c jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  c := coalesce(c, '{}'::jsonb);
  if jsonb_typeof(c) <> 'object' or exists (select 1 from jsonb_each(c) x where x.key not in ('tela','traseira','camera','botoes','som','conector','biometria','liga','molhado','riscos') or x.value #>> '{}' not in ('ok','avaria','nt') or jsonb_typeof(x.value) <> 'string')
    then raise exception 'Confira a conferência de entrada do aparelho.'; end if;
  return c;
end $$;

-- ------------------------------------------------------------ receber o aparelho (troca a do 20): conferência item por item, telefone com mais de um cliente, aprovação no balcão e registro da senha
create or replace function public.ans_receber_aparelho(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare cli uuid; nome text; tel text; ap text; obj text; ped uuid; num int; valor numeric; aprovado boolean; sen text; pad text; eq uuid; ser text; mar text; mode text; ac jsonb; es jsonb; ck jsonb; n int;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados do recebimento inválidos.'; end if;
  ap := coalesce(nullif(p ->> 'aparelho', ''), 'celular');
  if ap not in ('celular','notebook','tablet','outro') then raise exception 'Escolha o tipo do aparelho.'; end if;
  mar := nullif(left(btrim(coalesce(p ->> 'marca', '')), 60), ''); mode := nullif(left(btrim(coalesce(p ->> 'modelo', '')), 80), ''); ser := nullif(left(btrim(coalesce(p ->> 'serie', '')), 40), '');
  ac := coalesce(p -> 'acessorios', '[]'); es := coalesce(p -> 'estado', '[]'); ck := ans_privado.os_checklist(p -> 'checklist');
  if jsonb_typeof(ac) <> 'array' or jsonb_typeof(es) <> 'array' or exists (select 1 from jsonb_array_elements(ac || es) x where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') not between 1 and 40) then raise exception 'Confira os acessórios e o estado do aparelho.'; end if;
  sen := nullif(left(coalesce(p ->> 'senha', ''), 60), ''); pad := nullif(p ->> 'padrao', '');
  if pad is not null and pad !~ '^[1-9](-[1-9]){3,8}$' then raise exception 'O padrão precisa ligar pelo menos 4 pontos.'; end if;
  valor := round(coalesce(nullif(p ->> 'valor', '')::numeric, 0), 2); aprovado := coalesce((p ->> 'aprovado')::boolean, false);
  if valor < 0 then raise exception 'O valor do orçamento não pode ser negativo.'; end if;
  cli := nullif(p ->> 'cliente_id', '')::uuid;
  if cli is not null then
    if not exists (select 1 from public.ans_clientes c where c.id = cli and c.espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
  else
    nome := left(btrim(coalesce(p ->> 'cliente_nome', '')), 120); tel := left(btrim(coalesce(p ->> 'cliente_telefone', '')), 30);
    if char_length(nome) < 2 then raise exception 'Escreva o nome do cliente.'; end if;
    if char_length(regexp_replace(tel, '\D', '', 'g')) < 10 then raise exception 'Escreva o telefone com DDD: é por ele que o cliente recebe o aviso.'; end if;
    -- mesmo telefone em mais de um cliente (pai e filho, empresa e dono): não escolhe sozinho
    select count(*), min(c.id::text)::uuid into n, cli from public.ans_clientes c where c.espaco = p_espaco and c.ativo and regexp_replace(coalesce(c.telefone, ''), '\D', '', 'g') = regexp_replace(tel, '\D', '', 'g');
    if coalesce((p ->> 'novo_cliente')::boolean, false) then cli := null;
    elsif n > 1 then
      if nullif(p ->> 'ref', '') is not null and exists (select 1 from public.ans_pedidos x where x.espaco = p_espaco and x.ref = (p ->> 'ref')::uuid) then select x.cliente_id into cli from public.ans_pedidos x where x.espaco = p_espaco and x.ref = (p ->> 'ref')::uuid;
      else raise exception 'Tem % clientes com esse telefone. Escolha qual é na lista.', n; end if;
    end if;
    if cli is null then
      if not ans_privado.pode(p_espaco, 'cadastra') then raise exception 'O seu cargo não cadastra cliente novo.'; end if;
      insert into public.ans_clientes (espaco, nome, telefone) values (p_espaco, nome, tel) returning id into cli;
    end if;
  end if;
  obj := left(concat_ws(' ', case ap when 'celular' then 'Celular' when 'notebook' then 'Notebook' when 'tablet' then 'Tablet' else 'Aparelho' end, mar, mode), 160);
  ped := public.ans_salvar_pedido(p_espaco, jsonb_build_object(
    'titulo', left('Conserto ' || lower(left(obj, 1)) || substr(obj, 2), 160), 'tipo', 'servico', 'etapa', case when valor > 0 and aprovado then 'fila' else 'orcamento' end,
    'cliente_id', cli, 'objeto', obj, 'responsavel', nullif(p ->> 'responsavel', ''), 'prazo', nullif(p ->> 'previsao', ''), 'garantia_dias', 90, 'ref', nullif(p ->> 'ref', ''), 'unidade_id', nullif(p ->> 'unidade_id', ''),
    'descricao', nullif(left(btrim(coalesce(p ->> 'defeito', '')), 1000), ''),
    'itens', case when valor > 0 then jsonb_build_array(jsonb_build_object('descricao', left('Conserto: ' || coalesce(nullif(btrim(p ->> 'defeito'), ''), obj), 200), 'qtd', 1, 'preco', valor)) else '[]'::jsonb end));
  if exists (select 1 from public.ans_os_entrada x where x.pedido_id = ped) then return (select jsonb_build_object('id', v.id, 'numero', v.numero, 'cliente_id', v.cliente_id) from public.ans_pedidos v where v.id = ped); end if;
  insert into public.ans_os_entrada (pedido_id, espaco, aparelho, marca, modelo, serie, acessorios, estado, checklist, defeito, obs, tem_senha, situacao)
    values (ped, p_espaco, ap, mar, mode, ser, ac, es, ck, nullif(left(btrim(coalesce(p ->> 'defeito', '')), 1000), ''), nullif(left(btrim(coalesce(p ->> 'obs', '')), 500), ''), sen is not null or pad is not null, case when valor > 0 and not aprovado then 'aprovacao' end);
  if sen is not null or pad is not null then
    insert into public.ans_os_senhas (pedido_id, espaco, senha, padrao, por) values (ped, p_espaco, sen, pad, auth.uid());
    insert into public.ans_os_senha_log (espaco, pedido_id, usuario, acao) values (p_espaco, ped, auth.uid(), 'guardou');
  end if;
  if valor > 0 and aprovado then insert into public.ans_os_aprovacoes (espaco, pedido_id, valor, como, nome, por) values (p_espaco, ped, valor, 'balcao', (select c.nome from public.ans_clientes c where c.id = cli), auth.uid()); end if;
  select e.id into eq from public.ans_equipamentos e where e.cliente_id = cli and ((ser is not null and lower(e.serie) = lower(ser)) or (ser is null and lower(e.nome) = lower(obj))) limit 1;
  if eq is null then insert into public.ans_equipamentos (espaco, cliente_id, nome, marca, serie, extra) values (p_espaco, cli, obj, mar, ser, jsonb_build_object('aparelho', ap)); end if;
  select numero into num from public.ans_pedidos where id = ped;
  return jsonb_build_object('id', ped, 'numero', num, 'cliente_id', cli);
end $$;

-- ------------------------------------------------------------ 1 senha: cada vez que alguém abre, fica anotado (troca a do 20)
create or replace function public.ans_os_senha(p_pedido uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; e uuid;
begin
  if p_pedido is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  select s.espaco, jsonb_build_object('senha', s.senha, 'padrao', s.padrao) into e, r from public.ans_os_senhas s where s.pedido_id = p_pedido;
  if r is not null then insert into public.ans_os_senha_log (espaco, pedido_id, usuario, acao) values (e, p_pedido, auth.uid(), 'viu'); end if;
  return r;
end $$;
-- quem viu a senha e quando: só dono, administrador e gerente
create or replace function public.ans_os_senha_quem(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e uuid;
begin
  select espaco into e from public.ans_pedidos where id = p_pedido;
  if e is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  if not ans_privado.pode(e, 'gestao') then raise exception 'Só o dono ou o gerente vê quem abriu a senha.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('usuario', l.usuario, 'acao', l.acao, 'motivo', l.motivo, 'em', l.em) order by l.em) from public.ans_os_senha_log l where l.pedido_id = p_pedido), '[]');
end $$;
-- entregou ou cancelou: a senha some e fica anotado quando e por quê (troca a do 20; o gatilho continua o mesmo)
create or replace function ans_privado.os_tira_senha() returns trigger language plpgsql security definer set search_path = '' as $$
declare m text := case new.etapa when 'concluido' then 'entrega' else 'cancelamento' end;
begin
  with x as (delete from public.ans_os_senhas where pedido_id = new.id returning espaco)
  insert into public.ans_os_senha_log (espaco, pedido_id, usuario, acao, motivo) select x.espaco, new.id, auth.uid(), 'apagou', m from x;
  if found then update public.ans_os_entrada set tem_senha = false, senha_apagada_em = now(), senha_apagada_por = m where pedido_id = new.id; end if;
  return null;
end $$;
drop trigger if exists os_tira_senha on public.ans_pedidos;
create trigger os_tira_senha after update of etapa on public.ans_pedidos for each row when (new.etapa in ('concluido','cancelado') and old.etapa is distinct from new.etapa) execute function ans_privado.os_tira_senha();

-- ------------------------------------------------------------ 3 aprovação: pelo link, pela equipe (passou de orçamento para a bancada) ou no balcão
create or replace function ans_privado.os_aprova() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.ans_os_entrada f where f.pedido_id = new.id) then return null; end if;
  if new.resposta = 'aceito' and old.resposta is distinct from 'aceito' then
    insert into public.ans_os_aprovacoes (espaco, pedido_id, valor, como, nome) values (new.espaco, new.id, new.total, 'link', left(new.resposta_nome, 80));
  elsif old.etapa = 'orcamento' and new.etapa in ('fila','fazendo','pronto') and new.resposta is not distinct from old.resposta then
    insert into public.ans_os_aprovacoes (espaco, pedido_id, valor, como, nome, por) values (new.espaco, new.id, new.total, coalesce(nullif(current_setting('ans.os_como', true), ''), 'equipe'), nullif(left(current_setting('ans.os_nome', true), 80), ''), auth.uid());
  end if;
  return null;
end $$;
drop trigger if exists os2_aprova on public.ans_pedidos;
create trigger os2_aprova after update of etapa, resposta on public.ans_pedidos for each row execute function ans_privado.os_aprova();

-- o valor subiu depois de aprovado (achou outro defeito, peça mais cara): volta para orçamento e o cliente aprova de novo. Acessório somado no balcão não conta.
create or replace function ans_privado.os_valor_subiu() returns trigger language plpgsql security definer set search_path = '' as $$
declare dias int;
begin
  if coalesce(current_setting('ans.os_acessorio', true), '') = new.id::text then return null; end if;
  if not exists (select 1 from public.ans_os_entrada f where f.pedido_id = new.id) or not exists (select 1 from public.ans_os_aprovacoes a where a.pedido_id = new.id) then return null; end if;
  select validade_dias into dias from public.ans_config where espaco = new.espaco;
  update public.ans_pedidos set etapa = 'orcamento', resposta = null, resposta_em = null, resposta_nome = null, validade = ans_privado.hoje() + coalesce(dias, 7) where id = new.id;
  update public.ans_os_entrada set situacao = 'aprovacao' where pedido_id = new.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (new.espaco, new.id, 'evento', 'O valor subiu de ' || replace(to_char(old.total, 'FM999G999G990D00'), ',', '.') || ' para ' || replace(to_char(new.total, 'FM999G999G990D00'), ',', '.') || ': precisa de nova aprovação do cliente');
  return null;
end $$;
drop trigger if exists os2_valor on public.ans_pedidos;
create trigger os2_valor after update of total on public.ans_pedidos for each row when (new.total > old.total and new.etapa in ('fila','fazendo')) execute function ans_privado.os_valor_subiu();

-- a equipe registra que o cliente aprovou por telefone, WhatsApp ou no balcão: vai para a bancada com a aprovação anotada
create or replace function public.ans_os_aprovar(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); c text := coalesce(nullif(p ->> 'como', ''), 'telefone');
begin
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa <> 'orcamento' then raise exception 'Esta OS não está esperando aprovação.'; end if;
  if c not in ('balcao','telefone','whatsapp') then raise exception 'Diga como o cliente aprovou.'; end if;
  if v.total <= 0 then raise exception 'Ponha o valor do conserto antes de aprovar.'; end if;
  perform set_config('ans.os_como', c, true); perform set_config('ans.os_nome', left(btrim(coalesce(p ->> 'nome', '')), 80), true);
  perform public.ans_mover_pedido(v.id, 'fila');
  perform set_config('ans.os_como', '', true); perform set_config('ans.os_nome', '', true);
end $$;

-- ------------------------------------------------------------ 4 aviso mandado: fica na OS com data e hora
create or replace function public.ans_os_avisou(p_pedido uuid, p_tipo text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido);
begin
  if p_tipo not in ('recebido','orcamento','pronto') then raise exception 'Aviso inválido.'; end if;
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  insert into public.ans_os_avisos (espaco, pedido_id, tipo, por) values (v.espaco, v.id, p_tipo, auth.uid());
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', case p_tipo when 'pronto' then 'Aviso de pronto para retirar enviado no WhatsApp' when 'orcamento' then 'Orçamento enviado no WhatsApp' else 'Aviso de recebimento enviado no WhatsApp' end);
end $$;

-- ------------------------------------------------------------ 5 situação da bancada: Recebido, Em diagnóstico, Aguardando aprovação (orçamento) · Aguardando peça (fila) · Em reparo, Em teste (fazendo) · Pronto
create or replace function public.ans_os_situacao(p_pedido uuid, p_sit text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); alvo text; sub text;
begin
  if not exists (select 1 from public.ans_os_entrada f where f.pedido_id = v.id) then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  select x.e, x.s into alvo, sub from (values ('recebido','orcamento',null::text), ('diagnostico','orcamento','diagnostico'), ('aprovacao','orcamento','aprovacao'), ('peca','fila','peca'), ('fila','fila',null), ('reparo','fazendo',null), ('teste','fazendo','teste'), ('pronto','pronto',null)) x(k, e, s) where x.k = p_sit;
  if alvo is null then raise exception 'Situação inválida. Para entregar, use o botão Entregar.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if v.etapa <> alvo then perform public.ans_mover_pedido(v.id, alvo); end if;
  update public.ans_os_entrada set situacao = sub where pedido_id = v.id;
end $$;
-- mudou a etapa por outro caminho: a subsituação que não combina com a etapa nova sai
create or replace function ans_privado.os_sub_limpa() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.ans_os_entrada set situacao = null where pedido_id = new.id and situacao is not null
    and not ((situacao in ('diagnostico','aprovacao') and new.etapa = 'orcamento') or (situacao = 'peca' and new.etapa = 'fila') or (situacao = 'teste' and new.etapa = 'fazendo'));
  return null;
end $$;
drop trigger if exists os2_sub on public.ans_pedidos;
create trigger os2_sub after update of etapa on public.ans_pedidos for each row when (old.etapa is distinct from new.etapa) execute function ans_privado.os_sub_limpa();

-- lista da bancada: OS abertas com aparelho, situação, aprovação e aviso
create or replace function public.ans_os_bancada(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('pedido_id', f.pedido_id, 'situacao', f.situacao, 'aparelho', f.aparelho, 'serie', f.serie, 'tem_senha', f.tem_senha,
      'aprovado_em', (select max(a.em) from public.ans_os_aprovacoes a where a.pedido_id = f.pedido_id), 'avisado_em', (select max(a.em) from public.ans_os_avisos a where a.pedido_id = f.pedido_id and a.tipo = 'pronto')))
    from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id
    where f.espaco = p_espaco and p.etapa in ('orcamento','fila','fazendo','pronto') and ans_privado.vejo_pedido(p.id)), '[]');
end $$;

-- ------------------------------------------------------------ 6 peças: reservada na OS aberta (disponível = físico - reservado); baixa continua na entrega
create or replace function public.ans_os_reservas(p_espaco uuid, p_unidade uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  perform ans_privado.exige_unidade(p_espaco, p_unidade);
  return coalesce((select jsonb_agg(jsonb_build_object('item_id', i.id, 'nome', i.nome, 'codigo', i.codigo, 'categoria', i.categoria, 'preco', i.preco, 'fisico', coalesce(s.qtd, 0), 'reservado', coalesce(r.q, 0),
      'disponivel', coalesce(s.qtd, 0) - coalesce(r.q, 0), 'pedidos', coalesce(r.ns, '[]'), 'compativel', k.compativel, 'qualidade', k.qualidade, 'garantia_dias', k.garantia_dias) order by i.categoria nulls last, i.nome)
    from public.ans_itens i
    left join public.ans_saldos s on s.item_id = i.id and s.unidade_id = p_unidade
    left join lateral (select sum(pi.qtd) q, jsonb_agg(distinct p.numero) ns from public.ans_pedido_itens pi join public.ans_pedidos p on p.id = pi.pedido_id
      where pi.item_id = i.id and p.unidade_id = p_unidade and p.etapa in ('orcamento','fila','fazendo','pronto')) r on true
    left join public.ans_itens_peca k on k.item_id = i.id
    where i.espaco = p_espaco and i.tipo = 'produto' and i.ativo and i.controla), '[]');
end $$;
create or replace function public.ans_salvar_peca(p_item uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare e uuid; q text := nullif(p ->> 'qualidade', ''); g int := nullif(p ->> 'garantia_dias', '')::int;
begin
  select espaco into e from public.ans_itens where id = p_item and tipo = 'produto';
  if e is null then raise exception 'Peça não encontrada.'; end if;
  perform ans_privado.exige(e);
  if not (ans_privado.pode(e, 'estoque') or ans_privado.pode(e, 'vender')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if q is not null and q not in ('original','oem','paralela') then raise exception 'Escolha a qualidade: original, OEM ou paralela.'; end if;
  if g is not null and g not between 0 and 3650 then raise exception 'A garantia da peça vai de 0 a 3650 dias.'; end if;
  insert into public.ans_itens_peca (item_id, espaco, compativel, qualidade, garantia_dias) values (p_item, e, nullif(left(btrim(coalesce(p ->> 'compativel', '')), 200), ''), q, g)
    on conflict (item_id) do update set compativel = excluded.compativel, qualidade = excluded.qualidade, garantia_dias = excluded.garantia_dias, atualizado = now();
end $$;

-- ------------------------------------------------------------ 7 voltou na garantia: a OS nova já vem com a ficha do aparelho da original
create or replace function ans_privado.os_garantia_ficha() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ans_os_entrada (pedido_id, espaco, aparelho, marca, modelo, serie, defeito, obs)
    select new.id, new.espaco, f.aparelho, f.marca, f.modelo, f.serie, left(split_part(coalesce(new.descricao, ''), E'\n', 1), 1000), left('Voltou na garantia da OS ' || o.numero, 500)
    from public.ans_os_entrada f join public.ans_pedidos o on o.id = f.pedido_id where f.pedido_id = new.garantia_de
  on conflict (pedido_id) do nothing;
  return null;
end $$;
drop trigger if exists os2_garantia on public.ans_pedidos;
create trigger os2_garantia after update of garantia_de on public.ans_pedidos for each row when (new.garantia_de is not null and old.garantia_de is null) execute function ans_privado.os_garantia_ficha();

-- ------------------------------------------------------------ 8 película, capinha ou cabo na mesma conta da OS (não pede nova aprovação: o cliente comprou na hora)
create or replace function public.ans_os_somar_item(p_pedido uuid, p_item uuid, p_qtd numeric default 1) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); i public.ans_itens; s numeric;
begin
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  select * into i from public.ans_itens where id = p_item and espaco = v.espaco and ativo;
  if not found then raise exception 'Item não encontrado.'; end if;
  p_qtd := coalesce(p_qtd, 1); if p_qtd <= 0 or p_qtd > 99 then raise exception 'Confira a quantidade.'; end if;
  insert into public.ans_pedido_itens (espaco, pedido_id, item_id, ordem, descricao, qtd, preco, custo)
    values (v.espaco, v.id, i.id, coalesce((select max(ordem) from public.ans_pedido_itens where pedido_id = v.id), 0) + 1, left(i.nome, 200), p_qtd, i.preco, i.custo);
  select coalesce(sum(round(qtd * preco, 2)), 0) into s from public.ans_pedido_itens where pedido_id = v.id;
  -- só produto (acessório, peça) entra sem nova aprovação; serviço somado depois volta para o cliente aprovar (os_valor_subiu)
  if i.tipo = 'produto' then perform set_config('ans.os_acessorio', v.id::text, true); end if;
  update public.ans_pedidos set subtotal = s, total = s - desconto where id = v.id;
  perform set_config('ans.os_acessorio', '', true);
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Somou na OS: ' || left(i.nome, 120));
end $$;

-- ------------------------------------------------------------ 9 entrega: quem retirou (o próprio ou outra pessoa, com documento) e assinatura; sem isso a OS de aparelho não fecha
create or replace function public.ans_os_entregar(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); q text := coalesce(nullif(p ->> 'quem', ''), 'cliente'); n text; d text; a text := nullif(p ->> 'assinatura', '');
begin
  if not exists (select 1 from public.ans_os_entrada f where f.pedido_id = v.id) then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite entregar.'; end if;
  if q not in ('cliente','outro') then raise exception 'Diga quem retirou.'; end if;
  n := left(btrim(coalesce(nullif(btrim(p ->> 'nome'), ''), case when q = 'cliente' then (select c.nome from public.ans_clientes c where c.id = v.cliente_id) end, '')), 120);
  d := nullif(left(btrim(coalesce(p ->> 'documento', '')), 30), '');
  if char_length(n) < 2 then raise exception 'Escreva o nome de quem retirou.'; end if;
  if q = 'outro' and char_length(regexp_replace(coalesce(d, ''), '[^0-9A-Za-z]', '', 'g')) < 5 then raise exception 'Outra pessoa retirando: anote o documento dela (RG ou CPF).'; end if;
  if a is not null and (char_length(a) > 300000 or a !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$') then raise exception 'A assinatura não veio certa. Assine de novo.'; end if;
  insert into public.ans_os_retiradas (pedido_id, espaco, quem, nome, documento, assinatura, por) values (v.id, v.espaco, q, n, d, a, auth.uid())
    on conflict (pedido_id) do update set quem = excluded.quem, nome = excluded.nome, documento = excluded.documento, assinatura = excluded.assinatura, por = excluded.por, em = clock_timestamp();
  perform public.ans_mover_pedido(v.id, 'concluido');
end $$;
create or replace function ans_privado.os_exige_retirada() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.ans_os_entrada f where f.pedido_id = new.id) and not exists (select 1 from public.ans_os_retiradas r where r.pedido_id = new.id) then
    raise exception 'Anote quem retirou o aparelho: use o botão “Entregar ao cliente” da OS.'; end if;
  return new;
end $$;
drop trigger if exists os2_retirada on public.ans_pedidos;
create trigger os2_retirada before update of etapa on public.ans_pedidos for each row when (new.etapa = 'concluido' and old.etapa is distinct from 'concluido') execute function ans_privado.os_exige_retirada();

-- ------------------------------------------------------------ 12 produção por técnico no mês: OS entregues, serviço, peças e retornos
create or replace function public.ans_os_producao(p_espaco uuid, p_mes date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz; f timestamptz; g boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  i := (date_trunc('month', coalesce(p_mes, ans_privado.hoje()))::date)::timestamp at time zone 'America/Sao_Paulo'; f := ((date_trunc('month', coalesce(p_mes, ans_privado.hoje())) + interval '1 month')::date)::timestamp at time zone 'America/Sao_Paulo';
  g := ans_privado.pode(p_espaco, 'gestao');
  return jsonb_build_object('mes', to_char(i at time zone 'America/Sao_Paulo', 'YYYY-MM'), 'todos', g, 'pessoas', coalesce((select jsonb_agg(to_jsonb(x) order by x.servicos + x.pecas desc) from (
    select p.responsavel usuario, count(*) entregues, coalesce(sum(p.total), 0) total,
      coalesce(sum((select sum(round(pi.qtd * pi.preco, 2)) from public.ans_pedido_itens pi left join public.ans_itens it on it.id = pi.item_id where pi.pedido_id = p.id and (it.id is null or it.tipo = 'servico'))), 0) servicos,
      coalesce(sum((select sum(round(pi.qtd * pi.preco, 2)) from public.ans_pedido_itens pi join public.ans_itens it on it.id = pi.item_id where pi.pedido_id = p.id and it.tipo = 'produto')), 0) pecas,
      (select count(*) from public.ans_pedidos r join public.ans_pedidos o on o.id = r.garantia_de where r.espaco = p_espaco and r.criado >= i and r.criado < f and r.etapa <> 'cancelado' and o.responsavel is not distinct from p.responsavel) retornos,
      (select count(*) from public.ans_pedidos a where a.espaco = p_espaco and a.etapa in ('fila','fazendo') and a.responsavel is not distinct from p.responsavel) na_bancada
    from public.ans_pedidos p
    where p.espaco = p_espaco and p.etapa = 'concluido' and p.tipo = 'servico' and p.concluido_em >= i and p.concluido_em < f and ans_privado.na_unidade(p_espaco, p.unidade_id) and (g or p.responsavel = auth.uid())
    group by p.responsavel) x), '[]'));
end $$;

-- ------------------------------------------------------------ tudo da OS de aparelho numa leitura: ficha, aprovações, avisos e retirada (a assinatura só quando for imprimir)
create or replace function public.ans_os_ficha(p_pedido uuid, p_assinatura boolean default false) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_pedido is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  return (select jsonb_build_object('ficha', to_jsonb(f),
    'aprovacoes', coalesce((select jsonb_agg(jsonb_build_object('valor', a.valor, 'como', a.como, 'nome', a.nome, 'por', a.por, 'em', a.em) order by a.em) from public.ans_os_aprovacoes a where a.pedido_id = p_pedido), '[]'),
    'avisos', coalesce((select jsonb_agg(jsonb_build_object('tipo', a.tipo, 'por', a.por, 'em', a.em) order by a.em) from public.ans_os_avisos a where a.pedido_id = p_pedido), '[]'),
    'retirada', (select jsonb_build_object('quem', r.quem, 'nome', r.nome, 'documento', r.documento, 'por', r.por, 'em', r.em, 'assinou', r.assinatura is not null, 'assinatura', case when p_assinatura then r.assinatura end) from public.ans_os_retiradas r where r.pedido_id = p_pedido))
    from public.ans_os_entrada f where f.pedido_id = p_pedido);
end $$;

-- ------------------------------------------------------------ permissões
do $$ declare f text; begin
  foreach f in array array['ans_receber_aparelho(uuid, jsonb)','ans_os_senha(uuid)','ans_os_senha_quem(uuid)','ans_os_aprovar(uuid, jsonb)','ans_os_avisou(uuid, text)','ans_os_situacao(uuid, text)','ans_os_bancada(uuid)',
    'ans_os_reservas(uuid, uuid)','ans_salvar_peca(uuid, jsonb)','ans_os_somar_item(uuid, uuid, numeric)','ans_os_entregar(uuid, jsonb)','ans_os_producao(uuid, date)','ans_os_ficha(uuid, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['os_checklist(jsonb)','os_tira_senha()','os_aprova()','os_valor_subiu()','os_sub_limpa()','os_garantia_ficha()','os_exige_retirada()'] loop
    execute format('revoke all on function ans_privado.%s from public, anon, authenticated', f);
  end loop;
end $$;
