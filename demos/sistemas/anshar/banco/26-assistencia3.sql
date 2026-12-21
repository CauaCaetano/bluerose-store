-- Anshar · assistência técnica, parte 3 (21/12/2026). Rodar depois do 22. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- 2 conferência de entrada própria de notebook (carregador, bateria, dobradiça, teclado...) · a de celular continua igual
-- 3 fim sem conserto: "Sem conserto", "Orçamento recusado" e "Devolvido sem reparo"; o aparelho volta pela entrega de sempre (quem retirou e assinatura),
--   sem cobrar o conserto; cobra só a taxa de diagnóstico se a empresa tiver configurado e o atendente marcar
-- 4 OS esperando o cliente aprovar não vai para reparo, teste nem pronto, e não recebe peça · 5 senha só para o técnico da OS, a gestão ou o balcão
-- 7 cliente aprovou peça original e o técnico vai pôr outra qualidade: só com confirmação, que fica anotada

-- ------------------------------------------------------------ colunas novas
alter table public.ans_os_entrada add column if not exists fim text check (fim in ('sem_conserto','recusado','devolvido'));
alter table public.ans_os_entrada add column if not exists fim_motivo text check (char_length(fim_motivo) <= 300);
alter table public.ans_os_entrada add column if not exists fim_em timestamptz;
alter table public.ans_os_entrada add column if not exists fim_por uuid;
alter table public.ans_config add column if not exists os_taxa_diagnostico numeric(12,2) not null default 0 check (os_taxa_diagnostico between 0 and 100000);

-- ------------------------------------------------------------ 7 peça de outra qualidade usada no lugar da original aprovada
create table if not exists public.ans_os_pecas_trocadas (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  item_id uuid references public.ans_itens(id) on delete set null,
  qualidade text not null check (qualidade in ('oem','paralela')), motivo text check (char_length(motivo) <= 300),
  por uuid, em timestamptz not null default clock_timestamp());
create index if not exists ans_os_pecas_trocadas_p on public.ans_os_pecas_trocadas (pedido_id, em);
alter table public.ans_os_pecas_trocadas enable row level security;
revoke all on public.ans_os_pecas_trocadas from public, anon, authenticated;
grant select on public.ans_os_pecas_trocadas to authenticated;
drop policy if exists le on public.ans_os_pecas_trocadas;
create policy le on public.ans_os_pecas_trocadas for select to authenticated using (exists (select 1 from public.ans_pedidos p where p.id = ans_os_pecas_trocadas.pedido_id));

-- ------------------------------------------------------------ 2 conferência: aceita a lista do celular e a do notebook (troca a do 22)
create or replace function ans_privado.os_checklist(c jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  c := coalesce(c, '{}'::jsonb);
  if jsonb_typeof(c) <> 'object' or exists (select 1 from jsonb_each(c) x where x.key not in ('tela','traseira','camera','botoes','som','conector','biometria','liga','molhado','riscos',
      'carregador','bateria','dobradica','teclado','touchpad','usb','armazenamento') or jsonb_typeof(x.value) <> 'string' or x.value #>> '{}' not in ('ok','avaria','nt'))
    then raise exception 'Confira a conferência de entrada do aparelho.'; end if;
  return c;
end $$;
-- e cada aparelho só com a sua lista: notebook com a de notebook, celular e tablet com a de celular ("outro" aceita as duas)
create or replace function ans_privado.os_checklist(c jsonb, ap text) returns jsonb language plpgsql immutable set search_path = '' as $$
declare k text[] := case ap when 'notebook' then array['carregador','bateria','tela','dobradica','teclado','touchpad','usb','armazenamento','molhado','liga']
  when 'outro' then null else array['tela','traseira','camera','botoes','som','conector','biometria','liga','molhado','riscos'] end;
begin
  c := ans_privado.os_checklist(c);
  if k is not null and exists (select 1 from jsonb_object_keys(c) x where x <> all (k)) then raise exception 'Confira a conferência de entrada do aparelho.'; end if;
  return c;
end $$;
create or replace function ans_privado.os_checklist_tipo() returns trigger language plpgsql security definer set search_path = '' as $$
begin new.checklist := ans_privado.os_checklist(new.checklist, new.aparelho); return new; end $$;
drop trigger if exists os3_checklist on public.ans_os_entrada;
create trigger os3_checklist before insert or update of checklist, aparelho on public.ans_os_entrada for each row execute function ans_privado.os_checklist_tipo();

-- ------------------------------------------------------------ 4 trava: esperando o cliente aprovar, a OS não sai do orçamento para a bancada
-- só passa pela aprovação registrada (ans_os_aprovar), pela resposta do cliente no link ou pelo fim sem conserto.
-- Em diagnóstico (ainda montando o valor) pode ir para "Aguardando peça", mas nunca direto para reparo, teste ou pronto com valor em aberto.
create or replace function ans_privado.os_trava_aprovacao() returns trigger language plpgsql security definer set search_path = '' as $$
declare f public.ans_os_entrada;
begin
  select * into f from public.ans_os_entrada where pedido_id = new.id;
  if not found or f.fim is not null or old.total <= 0 then return new; end if;
  if coalesce(current_setting('ans.os_como', true), '') <> '' or (new.resposta = 'aceito' and old.resposta is distinct from 'aceito') then return new; end if;
  if new.etapa in ('fazendo','pronto') or coalesce(f.situacao, '') <> 'diagnostico' then
    raise exception 'Esta OS espera o cliente aprovar o orçamento. Registre em “Cliente aprovou” antes de começar o conserto.'; end if;
  return new;
end $$;
drop trigger if exists os3_trava on public.ans_pedidos;
create trigger os3_trava before update of etapa on public.ans_pedidos for each row when (old.etapa = 'orcamento' and new.etapa in ('fila','fazendo','pronto')) execute function ans_privado.os_trava_aprovacao();

-- reabriu (voltou para orçamento, fila ou bancada): o fim sem conserto sai
create or replace function ans_privado.os_fim_limpa() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.ans_os_entrada set fim = null, fim_motivo = null, fim_em = null, fim_por = null where pedido_id = new.id and fim is not null;
  return null;
end $$;
drop trigger if exists os3_fim_limpa on public.ans_pedidos;
create trigger os3_fim_limpa after update of etapa on public.ans_pedidos for each row when (old.etapa is distinct from new.etapa and new.etapa in ('orcamento','fila','fazendo')) execute function ans_privado.os_fim_limpa();

-- aprovação anotada (troca a do 22): fim sem conserto não é aprovação
create or replace function ans_privado.os_aprova() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.ans_os_entrada f where f.pedido_id = new.id and f.fim is null) then return null; end if;
  if new.resposta = 'aceito' and old.resposta is distinct from 'aceito' then
    insert into public.ans_os_aprovacoes (espaco, pedido_id, valor, como, nome) values (new.espaco, new.id, new.total, 'link', left(new.resposta_nome, 80));
  elsif old.etapa = 'orcamento' and new.etapa in ('fila','fazendo','pronto') and new.resposta is not distinct from old.resposta then
    insert into public.ans_os_aprovacoes (espaco, pedido_id, valor, como, nome, por) values (new.espaco, new.id, new.total, coalesce(nullif(current_setting('ans.os_como', true), ''), 'equipe'), nullif(left(current_setting('ans.os_nome', true), 80), ''), auth.uid());
  end if;
  return null;
end $$;

-- ------------------------------------------------------------ 3 fim sem conserto: o aparelho fica pronto para devolver, sem cobrar o conserto
-- sem_conserto: o técnico não conseguiu consertar · recusado: o cliente não aprovou o orçamento · devolvido: o cliente pediu o aparelho de volta
create or replace function public.ans_os_fim(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); f public.ans_os_entrada; k text := nullif(p ->> 'fim', ''); m text := left(btrim(coalesce(p ->> 'motivo', '')), 300);
  tx numeric := 0; cob boolean := coalesce((p ->> 'taxa')::boolean, false);
begin
  select * into f from public.ans_os_entrada where pedido_id = v.id;
  if not found then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  if k is null or k not in ('sem_conserto','recusado','devolvido') then raise exception 'Escolha como termina: sem conserto, orçamento recusado ou devolvido sem reparo.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if f.fim is not null then raise exception 'Esta OS já está marcada para devolver sem conserto.'; end if;
  if k = 'sem_conserto' and not ans_privado.pode(v.espaco, 'mover') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if k <> 'sem_conserto' and not ans_privado.pode(v.espaco, 'vender') then raise exception 'Quem registra a resposta do cliente é o balcão ou a gestão.'; end if;
  if k = 'recusado' and v.etapa <> 'orcamento' then raise exception 'Só dá para marcar orçamento recusado enquanto a OS espera a aprovação.'; end if;
  if char_length(m) < 3 then raise exception 'Escreva o motivo em poucas palavras (ex.: placa sem conserto).'; end if;
  if cob then select coalesce(c.os_taxa_diagnostico, 0) into tx from public.ans_config c where c.espaco = v.espaco; end if;
  if v.pago > tx then raise exception 'Esta OS já tem % pago. Devolva a diferença ao cliente antes de marcar sem conserto.', replace(to_char(v.pago, 'FM999G999G990D00'), ',', '.'); end if;
  -- sai o conserto e as peças (a reserva some e nada baixa do estoque na entrega); entra só a taxa, se for cobrar
  delete from public.ans_pedido_itens where pedido_id = v.id;
  if tx > 0 then insert into public.ans_pedido_itens (espaco, pedido_id, ordem, descricao, qtd, preco) values (v.espaco, v.id, 1, 'Taxa de diagnóstico', 1, tx); end if;
  delete from public.ans_lancamentos where pedido_id = v.id and pago_em is null;
  update public.ans_os_entrada set fim = k, fim_motivo = m, fim_em = clock_timestamp(), fim_por = auth.uid() where pedido_id = v.id;
  perform set_config('ans.os_acessorio', v.id::text, true);
  update public.ans_pedidos set subtotal = tx, desconto = 0, total = tx, trava = null, garantia_dias = 0, etapa = 'pronto' where id = v.id;
  perform set_config('ans.os_acessorio', '', true);
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', case k when 'sem_conserto' then 'Sem conserto' when 'recusado' then 'Orçamento recusado' else 'Devolvido sem reparo' end
    || ': ' || m || case when tx > 0 then '. Cobra a taxa de diagnóstico de ' || replace(to_char(tx, 'FM999G999G990D00'), ',', '.') else '. Sem cobrança' end);
end $$;

-- taxa de diagnóstico da empresa (0 = não cobra): dono, administrador e gerente mudam
create or replace function public.ans_os_taxa(p_espaco uuid, p_valor numeric) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  p_valor := round(coalesce(p_valor, 0), 2);
  if p_valor < 0 or p_valor > 100000 then raise exception 'Confira o valor da taxa de diagnóstico.'; end if;
  update public.ans_config set os_taxa_diagnostico = p_valor where espaco = p_espaco;
end $$;

-- ------------------------------------------------------------ situação da bancada (troca a do 22): respeita a trava e o fim sem conserto
create or replace function public.ans_os_situacao(p_pedido uuid, p_sit text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); f public.ans_os_entrada; alvo text; sub text;
begin
  select * into f from public.ans_os_entrada where pedido_id = v.id;
  if not found then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  select x.e, x.s into alvo, sub from (values ('recebido','orcamento',null::text), ('diagnostico','orcamento','diagnostico'), ('aprovacao','orcamento','aprovacao'), ('peca','fila','peca'), ('fila','fila',null), ('reparo','fazendo',null), ('teste','fazendo','teste'), ('pronto','pronto',null)) x(k, e, s) where x.k = p_sit;
  if alvo is null then raise exception 'Situação inválida. Para entregar, use o botão Entregar.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if f.fim is not null and v.etapa = 'pronto' then raise exception 'Este aparelho volta sem conserto. Para devolver, use “Devolver ao cliente”.'; end if;
  if v.etapa <> alvo then perform public.ans_mover_pedido(v.id, alvo); end if;
  update public.ans_os_entrada set situacao = sub where pedido_id = v.id;
end $$;

-- lista da bancada (troca a do 22): traz também o fim sem conserto
create or replace function public.ans_os_bancada(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('pedido_id', f.pedido_id, 'situacao', f.situacao, 'fim', f.fim, 'aparelho', f.aparelho, 'serie', f.serie, 'tem_senha', f.tem_senha,
      'aprovado_em', (select max(a.em) from public.ans_os_aprovacoes a where a.pedido_id = f.pedido_id), 'avisado_em', (select max(a.em) from public.ans_os_avisos a where a.pedido_id = f.pedido_id and a.tipo = 'pronto')))
    from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id
    where f.espaco = p_espaco and p.etapa in ('orcamento','fila','fazendo','pronto') and ans_privado.vejo_pedido(p.id)), '[]');
end $$;

-- ------------------------------------------------------------ 5 senha (troca a do 22): só o técnico da OS, a gestão ou o balcão abrem; cada abertura fica anotada
create or replace function public.ans_os_senha(p_pedido uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; v public.ans_pedidos;
begin
  if p_pedido is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  select * into v from public.ans_pedidos where id = p_pedido;
  if not (v.responsavel is not distinct from auth.uid() or ans_privado.pode(v.espaco, 'gestao') or ans_privado.pode(v.espaco, 'vender')) then
    raise exception 'Só o técnico da OS ou a gestão abrem a senha.'; end if;
  select jsonb_build_object('senha', s.senha, 'padrao', s.padrao) into r from public.ans_os_senhas s where s.pedido_id = p_pedido;
  if r is not null then insert into public.ans_os_senha_log (espaco, pedido_id, usuario, acao) values (v.espaco, p_pedido, auth.uid(), 'viu'); end if;
  return r;
end $$;

-- ------------------------------------------------------------ 4 e 7 pôr peça ou acessório na OS, com as travas novas
-- peça (item com dados de peça ou na categoria Peças) não entra enquanto o cliente não aprovou;
-- se ele aprovou peça original e esta é OEM ou paralela, só entra com p_confirma, e fica anotado quem confirmou e por quê
create or replace function public.ans_os_somar_peca(p_pedido uuid, p_item uuid, p_qtd numeric default 1, p_confirma boolean default false, p_motivo text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); i public.ans_itens; s numeric; f public.ans_os_entrada; q text; peca boolean;
begin
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  select * into i from public.ans_itens where id = p_item and espaco = v.espaco and ativo;
  if not found then raise exception 'Item não encontrado.'; end if;
  p_qtd := coalesce(p_qtd, 1); if p_qtd <= 0 or p_qtd > 99 then raise exception 'Confira a quantidade.'; end if;
  select * into f from public.ans_os_entrada where pedido_id = v.id;
  select k.qualidade into q from public.ans_itens_peca k where k.item_id = i.id;
  peca := i.tipo = 'produto' and (exists (select 1 from public.ans_itens_peca k where k.item_id = i.id) or lower(coalesce(i.categoria, '')) like 'pe_as%');
  if f.pedido_id is not null and f.fim is not null then raise exception 'Este aparelho volta sem conserto: não dá para pôr peça.'; end if;
  if f.pedido_id is not null and peca and v.etapa = 'orcamento' and v.total > 0 and coalesce(f.situacao, '') <> 'diagnostico' then
    raise exception 'Esta OS espera o cliente aprovar o orçamento. A peça só entra depois da aprovação.'; end if;
  if f.pedido_id is not null and peca and q in ('oem','paralela') and exists (select 1 from public.ans_os_aprovacoes a where a.pedido_id = v.id)
    and exists (select 1 from public.ans_pedido_itens pi join public.ans_itens_peca k on k.item_id = pi.item_id where pi.pedido_id = v.id and k.qualidade = 'original') then
    if not coalesce(p_confirma, false) then raise exception 'O cliente aprovou peça original e esta é %. Confirme para usar mesmo assim.', case q when 'oem' then 'OEM' else 'paralela' end; end if;
    insert into public.ans_os_pecas_trocadas (espaco, pedido_id, item_id, qualidade, motivo, por) values (v.espaco, v.id, i.id, q, nullif(left(btrim(coalesce(p_motivo, '')), 300), ''), auth.uid());
    insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Usou peça ' || case q when 'oem' then 'OEM' else 'paralela' end || ' no lugar da original aprovada: ' || i.nome
      || coalesce('. Motivo: ' || nullif(btrim(p_motivo), ''), ''), 2000));
  end if;
  insert into public.ans_pedido_itens (espaco, pedido_id, item_id, ordem, descricao, qtd, preco, custo)
    values (v.espaco, v.id, i.id, coalesce((select max(ordem) from public.ans_pedido_itens where pedido_id = v.id), 0) + 1, left(i.nome, 200), p_qtd, i.preco, i.custo);
  select coalesce(sum(round(qtd * preco, 2)), 0) into s from public.ans_pedido_itens where pedido_id = v.id;
  -- só produto (acessório, peça) entra sem nova aprovação; serviço somado depois volta para o cliente aprovar (os_valor_subiu)
  if i.tipo = 'produto' then perform set_config('ans.os_acessorio', v.id::text, true); end if;
  update public.ans_pedidos set subtotal = s, total = s - desconto where id = v.id;
  perform set_config('ans.os_acessorio', '', true);
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'Somou na OS: ' || left(i.nome, 120));
end $$;
-- o caminho antigo (troca a do 22) passa pelas mesmas travas, sem confirmação
create or replace function public.ans_os_somar_item(p_pedido uuid, p_item uuid, p_qtd numeric default 1) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.ans_os_somar_peca(p_pedido, p_item, p_qtd, false, null); end $$;

-- ------------------------------------------------------------ a OS numa leitura (troca a do 22): também as peças trocadas
create or replace function public.ans_os_ficha(p_pedido uuid, p_assinatura boolean default false) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_pedido is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  return (select jsonb_build_object('ficha', to_jsonb(f),
    'aprovacoes', coalesce((select jsonb_agg(jsonb_build_object('valor', a.valor, 'como', a.como, 'nome', a.nome, 'por', a.por, 'em', a.em) order by a.em) from public.ans_os_aprovacoes a where a.pedido_id = p_pedido), '[]'),
    'avisos', coalesce((select jsonb_agg(jsonb_build_object('tipo', a.tipo, 'por', a.por, 'em', a.em) order by a.em) from public.ans_os_avisos a where a.pedido_id = p_pedido), '[]'),
    'trocas', coalesce((select jsonb_agg(jsonb_build_object('item', i.nome, 'qualidade', t.qualidade, 'motivo', t.motivo, 'por', t.por, 'em', t.em) order by t.em) from public.ans_os_pecas_trocadas t left join public.ans_itens i on i.id = t.item_id where t.pedido_id = p_pedido), '[]'),
    'retirada', (select jsonb_build_object('quem', r.quem, 'nome', r.nome, 'documento', r.documento, 'por', r.por, 'em', r.em, 'assinou', r.assinatura is not null, 'assinatura', case when p_assinatura then r.assinatura end) from public.ans_os_retiradas r where r.pedido_id = p_pedido))
    from public.ans_os_entrada f where f.pedido_id = p_pedido);
end $$;

-- ------------------------------------------------------------ permissões
do $$ declare f text; begin
  foreach f in array array['ans_os_fim(uuid, jsonb)','ans_os_taxa(uuid, numeric)','ans_os_situacao(uuid, text)','ans_os_bancada(uuid)','ans_os_senha(uuid)',
    'ans_os_somar_peca(uuid, uuid, numeric, boolean, text)','ans_os_somar_item(uuid, uuid, numeric)','ans_os_ficha(uuid, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['os_checklist(jsonb)','os_checklist(jsonb, text)','os_checklist_tipo()','os_trava_aprovacao()','os_fim_limpa()','os_aprova()'] loop
    execute format('revoke all on function ans_privado.%s from public, anon, authenticated', f);
  end loop;
end $$;
