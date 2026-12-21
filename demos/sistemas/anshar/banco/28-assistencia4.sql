-- Anshar · assistência técnica, parte 4 (21/12/2026). Rodar depois do 27. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- Segurança (revisão do 26):
-- a) a trava da aprovação passa a olhar se existe aprovação que cobre o total de agora (não mais a situação "diagnóstico", que qualquer um mudava).
--    Só ans_os_aprovar (equipe registra) e a resposta do cliente no link criam aprovação; mover a OS nunca grava aprovação "pela equipe".
--    Voltar de "Aguardando aprovação" para "Em diagnóstico" com valor na OS só a gestão.
-- b) fim sem conserto depois de aprovado, em reparo ou pronto só a gestão ou o financeiro; as contas em aberto da OS não somem:
--    vão inteiras para ans_lancamentos_cancelados e o antes (total, itens, contas) fica em ans_os_fim_log.
-- Juízes (donos de assistência):
-- 1 senha do aparelho cifrada (pgcrypto, chave no Supabase Vault 'ans_os_senha_chave'; no PGlite da demonstração, chave fixa de demonstração)
-- 2 esperando o cliente: há quantos dias, lembrete no WhatsApp anotado · 3 balcão: obrigatório só cliente, tipo e modelo do aparelho e defeito
-- 4 o link do cliente mostra a qualidade da peça (original, OEM, paralela) · 5 taxa de diagnóstico avisada na entrada, no comprovante e no link

-- ------------------------------------------------------------ colunas e tabelas novas
alter table public.ans_os_entrada add column if not exists taxa_diagnostico numeric(12,2) check (taxa_diagnostico between 0 and 100000);
alter table public.ans_os_entrada add column if not exists taxa_avisada boolean;
alter table public.ans_os_senhas add column if not exists cifra bytea;
alter table public.ans_os_senhas drop constraint if exists ans_os_senhas_check;
alter table public.ans_os_senhas drop constraint if exists ans_os_senhas_tem;
alter table public.ans_os_senhas add constraint ans_os_senhas_tem check (cifra is not null or senha is not null or padrao is not null);
alter table public.ans_os_avisos drop constraint if exists ans_os_avisos_tipo_check;
alter table public.ans_os_avisos add constraint ans_os_avisos_tipo_check check (tipo in ('recebido','orcamento','pronto','lembrete'));

-- o antes do fim sem conserto: total, itens e contas em aberto, quem marcou e por quê. Ninguém grava direto; lê quem vê a OS
create table if not exists public.ans_os_fim_log (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  fim text not null check (fim in ('sem_conserto','recusado','devolvido')), motivo text check (char_length(motivo) <= 300), etapa text,
  total_anterior numeric(12,2) not null, pago numeric(12,2) not null default 0, taxa numeric(12,2) not null default 0,
  itens jsonb not null default '[]', lancamentos jsonb not null default '[]',
  por uuid, em timestamptz not null default clock_timestamp());
create index if not exists ans_os_fim_log_p on public.ans_os_fim_log (pedido_id, em);
alter table public.ans_os_fim_log enable row level security;
revoke all on public.ans_os_fim_log from public, anon, authenticated;
grant select on public.ans_os_fim_log to authenticated;
drop policy if exists le on public.ans_os_fim_log;
create policy le on public.ans_os_fim_log for select to authenticated using (exists (select 1 from public.ans_pedidos p where p.id = ans_os_fim_log.pedido_id));

-- conta cancelada: a linha inteira como estava (dados), o motivo e quem. Sai da lista de contas, mas não se perde. Lê quem vê o financeiro
create table if not exists public.ans_lancamentos_cancelados (
  id uuid primary key,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid references public.ans_pedidos(id) on delete set null,
  dados jsonb not null, motivo text check (char_length(motivo) <= 300), por uuid, em timestamptz not null default clock_timestamp());
create index if not exists ans_lanc_cancelados_e on public.ans_lancamentos_cancelados (espaco, em desc);
alter table public.ans_lancamentos_cancelados enable row level security;
revoke all on public.ans_lancamentos_cancelados from public, anon, authenticated;
grant select on public.ans_lancamentos_cancelados to authenticated;
drop policy if exists le on public.ans_lancamentos_cancelados;
create policy le on public.ans_lancamentos_cancelados for select to authenticated using (espaco in (select ans_privado.meus('financeiro')));

-- ------------------------------------------------------------ 1 senha cifrada
-- chave: no Supabase fica no Vault (criada aqui na primeira vez, ninguém vê); sem Vault (PGlite da demonstração) usa a chave fixa de demonstração
do $$ declare n int; begin
  if to_regclass('vault.secrets') is not null then
    execute 'select count(*) from vault.secrets where name = $1' into n using 'ans_os_senha_chave';
    if n = 0 then execute 'select vault.create_secret($1, $2, $3)' using gen_random_uuid()::text || gen_random_uuid()::text, 'ans_os_senha_chave', 'Anshar: chave das senhas de aparelho da assistência'; end if;
  end if;
end $$;
create or replace function ans_privado.os_chave() returns text language plpgsql stable security definer set search_path = '' as $$
declare k text;
begin
  if to_regclass('vault.decrypted_secrets') is not null then
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 order by created_at desc limit 1' into k using 'ans_os_senha_chave';
    if k is null or char_length(k) < 16 then raise exception 'A chave das senhas de aparelho não está configurada.'; end if;
    return k;
  end if;
  return 'anshar-demonstracao-chave-fixa-nao-usar-em-producao';
end $$;
-- cifra de demonstração (só quando não há pgcrypto, no navegador): embaralha com a chave; o banco de verdade usa pgp_sym_encrypt
create or replace function ans_privado.os_embaralha(d bytea, k text) returns bytea language plpgsql immutable set search_path = '' as $$
declare i int; m bytea;
begin
  for i in 0 .. length(d) - 1 loop
    if i % 16 = 0 then m := decode(md5(k || ':' || (i / 16)::text), 'hex'); end if;
    d := set_byte(d, i, get_byte(d, i) # get_byte(m, i % 16));
  end loop;
  return d;
end $$;
create or replace function ans_privado.os_cifra(t text) returns bytea language plpgsql volatile security definer set search_path = '' as $$
declare k text; r bytea;
begin
  if t is null then return null; end if;
  k := ans_privado.os_chave();
  if to_regprocedure('extensions.pgp_sym_encrypt(text,text)') is not null then execute 'select extensions.pgp_sym_encrypt($1, $2)' into r using t, k; return r; end if;
  if to_regprocedure('public.pgp_sym_encrypt(text,text)') is not null then execute 'select public.pgp_sym_encrypt($1, $2)' into r using t, k; return r; end if;
  if to_regclass('vault.secrets') is not null then raise exception 'Falta a extensão pgcrypto para guardar a senha do aparelho.'; end if;
  return convert_to('ANSDEMO1', 'UTF8') || ans_privado.os_embaralha(convert_to(t, 'UTF8'), k);
end $$;
create or replace function ans_privado.os_decifra(b bytea) returns text language plpgsql stable security definer set search_path = '' as $$
declare k text; r text;
begin
  if b is null then return null; end if;
  k := ans_privado.os_chave();
  if substring(b from 1 for 8) = convert_to('ANSDEMO1', 'UTF8') then return convert_from(ans_privado.os_embaralha(substring(b from 9), k), 'UTF8'); end if;
  if to_regprocedure('extensions.pgp_sym_decrypt(bytea,text)') is not null then execute 'select extensions.pgp_sym_decrypt($1, $2)' into r using b, k; return r; end if;
  execute 'select public.pgp_sym_decrypt($1, $2)' into r using b, k; return r;
end $$;
-- as senhas que já estavam guardadas viram cifra; o texto aberto sai da tabela
update public.ans_os_senhas set cifra = ans_privado.os_cifra(jsonb_build_object('senha', senha, 'padrao', padrao)::text), senha = null, padrao = null where cifra is null and (senha is not null or padrao is not null);

-- abrir a senha (troca a do 26): mesmas regras de quem abre e o registro; decifra só aqui
create or replace function public.ans_os_senha(p_pedido uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; v public.ans_pedidos; s public.ans_os_senhas; j jsonb;
begin
  if p_pedido is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  select * into v from public.ans_pedidos where id = p_pedido;
  if not (v.responsavel is not distinct from auth.uid() or ans_privado.pode(v.espaco, 'gestao') or ans_privado.pode(v.espaco, 'vender')) then
    raise exception 'Só o técnico da OS ou a gestão abrem a senha.'; end if;
  select * into s from public.ans_os_senhas where pedido_id = p_pedido;
  if not found then return null; end if;
  j := case when s.cifra is not null then ans_privado.os_decifra(s.cifra)::jsonb end;
  r := jsonb_build_object('senha', coalesce(j ->> 'senha', s.senha), 'padrao', coalesce(j ->> 'padrao', s.padrao));
  insert into public.ans_os_senha_log (espaco, pedido_id, usuario, acao) values (v.espaco, p_pedido, auth.uid(), 'viu');
  return r;
end $$;

-- ------------------------------------------------------------ 3 e 5 receber o aparelho (troca a do 22)
-- obrigatório: cliente (nome e telefone, ou escolhido), tipo e modelo do aparelho e o defeito. O resto é opcional.
-- senha guardada cifrada; a taxa de diagnóstico da empresa fica anotada na ficha com "cliente avisado" (sim ou não)
create or replace function public.ans_receber_aparelho(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare cli uuid; nome text; tel text; ap text; obj text; ped uuid; num int; valor numeric; aprovado boolean; sen text; pad text; eq uuid; ser text; mar text; mode text; ac jsonb; es jsonb; ck jsonb; n int; def text; tx numeric;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados do recebimento inválidos.'; end if;
  ap := coalesce(nullif(p ->> 'aparelho', ''), 'celular');
  if ap not in ('celular','notebook','tablet','outro') then raise exception 'Escolha o tipo do aparelho.'; end if;
  mar := nullif(left(btrim(coalesce(p ->> 'marca', '')), 60), ''); mode := nullif(left(btrim(coalesce(p ->> 'modelo', '')), 80), ''); ser := nullif(left(btrim(coalesce(p ->> 'serie', '')), 40), '');
  def := nullif(left(btrim(coalesce(p ->> 'defeito', '')), 1000), '');
  if mode is null then raise exception 'Escreva o modelo do aparelho (ex.: Galaxy A54).'; end if;
  if char_length(coalesce(def, '')) < 3 then raise exception 'Escreva o defeito que o cliente contou.'; end if;
  ac := coalesce(p -> 'acessorios', '[]'); es := coalesce(p -> 'estado', '[]'); ck := ans_privado.os_checklist(p -> 'checklist', ap);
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
    'descricao', def,
    'itens', case when valor > 0 then jsonb_build_array(jsonb_build_object('descricao', left('Conserto: ' || coalesce(def, obj), 200), 'qtd', 1, 'preco', valor)) else '[]'::jsonb end));
  if exists (select 1 from public.ans_os_entrada x where x.pedido_id = ped) then return (select jsonb_build_object('id', v.id, 'numero', v.numero, 'cliente_id', v.cliente_id) from public.ans_pedidos v where v.id = ped); end if;
  select nullif(c.os_taxa_diagnostico, 0) into tx from public.ans_config c where c.espaco = p_espaco;
  insert into public.ans_os_entrada (pedido_id, espaco, aparelho, marca, modelo, serie, acessorios, estado, checklist, defeito, obs, tem_senha, situacao, taxa_diagnostico, taxa_avisada)
    values (ped, p_espaco, ap, mar, mode, ser, ac, es, ck, def, nullif(left(btrim(coalesce(p ->> 'obs', '')), 500), ''), sen is not null or pad is not null, case when valor > 0 and not aprovado then 'aprovacao' end,
      tx, case when tx is not null then coalesce((p ->> 'taxa_avisada')::boolean, false) end);
  if sen is not null or pad is not null then
    insert into public.ans_os_senhas (pedido_id, espaco, cifra, por) values (ped, p_espaco, ans_privado.os_cifra(jsonb_build_object('senha', sen, 'padrao', pad)::text), auth.uid());
    insert into public.ans_os_senha_log (espaco, pedido_id, usuario, acao) values (p_espaco, ped, auth.uid(), 'guardou');
  end if;
  if valor > 0 and aprovado then insert into public.ans_os_aprovacoes (espaco, pedido_id, valor, como, nome, por) values (p_espaco, ped, valor, 'balcao', (select c.nome from public.ans_clientes c where c.id = cli), auth.uid()); end if;
  select e.id into eq from public.ans_equipamentos e where e.cliente_id = cli and ((ser is not null and lower(e.serie) = lower(ser)) or (ser is null and lower(e.nome) = lower(obj))) limit 1;
  if eq is null then insert into public.ans_equipamentos (espaco, cliente_id, nome, marca, serie, extra) values (p_espaco, cli, obj, mar, ser, jsonb_build_object('aparelho', ap)); end if;
  select numero into num from public.ans_pedidos where id = ped;
  return jsonb_build_object('id', ped, 'numero', num, 'cliente_id', cli);
end $$;

-- ------------------------------------------------------------ a) aprovação: só vale a que cobre o total de agora
create or replace function ans_privado.os_coberto(p_pedido uuid, p_total numeric) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_total, 0) <= 0 or exists (select 1 from public.ans_os_aprovacoes a where a.pedido_id = p_pedido and a.valor >= p_total) $$;

-- trava (troca a do 26): sair do orçamento para fila, bancada, pronto ou entrega só com aprovação que cobre o total,
-- com o cliente aceitando no link nesta mesma mudança, ou pelo fim sem conserto. OS sem valor (garantia, cortesia) segue livre.
create or replace function ans_privado.os_trava_aprovacao() returns trigger language plpgsql security definer set search_path = '' as $$
declare f public.ans_os_entrada;
begin
  select * into f from public.ans_os_entrada where pedido_id = new.id;
  if not found or f.fim is not null or coalesce(new.total, 0) <= 0 then return new; end if;
  if new.resposta = 'aceito' and old.resposta is distinct from 'aceito' then return new; end if;
  if ans_privado.os_coberto(new.id, new.total) then return new; end if;
  raise exception 'Esta OS espera o cliente aprovar o orçamento de %. Registre em “Cliente aprovou” antes de seguir.', replace(to_char(new.total, 'FM999G999G990D00'), ',', '.');
end $$;
drop trigger if exists os3_trava on public.ans_pedidos;
create trigger os3_trava before update of etapa on public.ans_pedidos for each row when (old.etapa = 'orcamento' and new.etapa in ('fila','fazendo','pronto','concluido')) execute function ans_privado.os_trava_aprovacao();

-- aprovação anotada (troca a do 26): só a resposta do cliente no link. Mover a OS não aprova nada
create or replace function ans_privado.os_aprova() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.ans_os_entrada f where f.pedido_id = new.id and f.fim is null) then return null; end if;
  if new.resposta = 'aceito' and old.resposta is distinct from 'aceito' then
    insert into public.ans_os_aprovacoes (espaco, pedido_id, valor, como, nome) values (new.espaco, new.id, new.total, 'link', left(new.resposta_nome, 80));
  end if;
  return null;
end $$;

-- a equipe registra que o cliente aprovou (troca a do 22): grava a aprovação primeiro, depois vai para a fila
create or replace function public.ans_os_aprovar(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); c text := coalesce(nullif(p ->> 'como', ''), 'telefone');
begin
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if not exists (select 1 from public.ans_os_entrada f where f.pedido_id = v.id) then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  if v.etapa <> 'orcamento' then raise exception 'Esta OS não está esperando aprovação.'; end if;
  if c not in ('balcao','telefone','whatsapp') then raise exception 'Diga como o cliente aprovou.'; end if;
  if v.total <= 0 then raise exception 'Ponha o valor do conserto antes de aprovar.'; end if;
  if v.trava is not null then raise exception 'O desconto deste pedido espera a liberação do gerente.'; end if;
  insert into public.ans_os_aprovacoes (espaco, pedido_id, valor, como, nome, por) values (v.espaco, v.id, v.total, c, nullif(left(btrim(coalesce(p ->> 'nome', '')), 80), ''), auth.uid());
  perform public.ans_mover_pedido(v.id, 'fila');
end $$;

-- o valor subiu na bancada (troca a do 22): se nenhuma aprovação cobre o total novo, volta para o cliente aprovar. Peça e acessório somados não contam
create or replace function ans_privado.os_valor_subiu() returns trigger language plpgsql security definer set search_path = '' as $$
declare dias int;
begin
  if coalesce(current_setting('ans.os_acessorio', true), '') = new.id::text then return null; end if;
  if not exists (select 1 from public.ans_os_entrada f where f.pedido_id = new.id and f.fim is null) or ans_privado.os_coberto(new.id, new.total) then return null; end if;
  select validade_dias into dias from public.ans_config where espaco = new.espaco;
  update public.ans_pedidos set etapa = 'orcamento', resposta = null, resposta_em = null, resposta_nome = null, validade = ans_privado.hoje() + coalesce(dias, 7) where id = new.id;
  update public.ans_os_entrada set situacao = 'aprovacao' where pedido_id = new.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (new.espaco, new.id, 'evento', 'O valor subiu de ' || replace(to_char(old.total, 'FM999G999G990D00'), ',', '.') || ' para ' || replace(to_char(new.total, 'FM999G999G990D00'), ',', '.') || ': precisa de nova aprovação do cliente');
  return null;
end $$;

-- situação da bancada (troca a do 26): com valor na OS, voltar de "Aguardando aprovação" para "Em diagnóstico" só a gestão
create or replace function public.ans_os_situacao(p_pedido uuid, p_sit text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); f public.ans_os_entrada; alvo text; sub text;
begin
  select * into f from public.ans_os_entrada where pedido_id = v.id;
  if not found then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  select x.e, x.s into alvo, sub from (values ('recebido','orcamento',null::text), ('diagnostico','orcamento','diagnostico'), ('aprovacao','orcamento','aprovacao'), ('peca','fila','peca'), ('fila','fila',null), ('reparo','fazendo',null), ('teste','fazendo','teste'), ('pronto','pronto',null)) x(k, e, s) where x.k = p_sit;
  if alvo is null then raise exception 'Situação inválida. Para entregar, use o botão Entregar.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if f.fim is not null and v.etapa = 'pronto' then raise exception 'Este aparelho volta sem conserto. Para devolver, use “Devolver ao cliente”.'; end if;
  if p_sit = 'diagnostico' and v.etapa = 'orcamento' and v.total > 0 and coalesce(f.situacao, '') <> 'diagnostico' and not ans_privado.pode(v.espaco, 'gestao') then
    raise exception 'Esta OS já tem orçamento e espera o cliente. Para voltar ao diagnóstico, peça ao dono ou ao gerente. Enquanto espera, dá para testar e anotar no recado.'; end if;
  if v.etapa <> alvo then perform public.ans_mover_pedido(v.id, alvo); end if;
  update public.ans_os_entrada set situacao = sub where pedido_id = v.id;
end $$;

-- ------------------------------------------------------------ b) fim sem conserto (troca a do 26)
-- antes do conserto (orçamento ou fila, sem aprovação): quem move a OS marca sem conserto; o balcão marca recusado e devolvido.
-- depois de aprovado, em reparo ou pronto: só a gestão ou o financeiro. As contas em aberto vão para ans_lancamentos_cancelados e o antes fica em ans_os_fim_log
create or replace function public.ans_os_fim(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); f public.ans_os_entrada; k text := nullif(p ->> 'fim', ''); m text := left(btrim(coalesce(p ->> 'motivo', '')), 300);
  tx numeric := 0; cob boolean := coalesce((p ->> 'taxa')::boolean, false); its jsonb; ls jsonb;
begin
  select * into f from public.ans_os_entrada where pedido_id = v.id;
  if not found then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  if k is null or k not in ('sem_conserto','recusado','devolvido') then raise exception 'Escolha como termina: sem conserto, orçamento recusado ou devolvido sem reparo.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if f.fim is not null then raise exception 'Esta OS já está marcada para devolver sem conserto.'; end if;
  if k = 'recusado' and v.etapa <> 'orcamento' then raise exception 'Só dá para marcar orçamento recusado enquanto a OS espera a aprovação.'; end if;
  if v.etapa in ('fazendo','pronto') or exists (select 1 from public.ans_os_aprovacoes a where a.pedido_id = v.id) then
    if not (ans_privado.pode(v.espaco, 'gestao') or ans_privado.pode(v.espaco, 'financeiro')) then
      raise exception 'O cliente já aprovou este conserto (ou ele já começou). Só o dono, o gerente ou o financeiro tiram o conserto da conta agora.'; end if;
  elsif k = 'sem_conserto' and not ans_privado.pode(v.espaco, 'mover') then raise exception 'O seu cargo não permite fazer isso.';
  elsif k <> 'sem_conserto' and not ans_privado.pode(v.espaco, 'vender') then raise exception 'Quem registra a resposta do cliente é o balcão ou a gestão.'; end if;
  if char_length(m) < 3 then raise exception 'Escreva o motivo em poucas palavras (ex.: placa sem conserto).'; end if;
  if exists (select 1 from public.ans_boletos b where b.pedido_id = v.id and b.situacao in ('pendente','emitido','vencido')) then raise exception 'Esta OS tem boleto em aberto. Cancele o boleto antes de marcar sem conserto.'; end if;
  if cob then select coalesce(nullif(f.taxa_diagnostico, 0), c.os_taxa_diagnostico, 0) into tx from public.ans_config c where c.espaco = v.espaco; end if;
  if v.pago > tx then raise exception 'Esta OS já tem % pago. Devolva a diferença ao cliente antes de marcar sem conserto.', replace(to_char(v.pago, 'FM999G999G990D00'), ',', '.'); end if;
  -- o antes fica guardado: itens e contas em aberto
  select coalesce(jsonb_agg(to_jsonb(pi) - 'espaco' order by pi.ordem), '[]') into its from public.ans_pedido_itens pi where pi.pedido_id = v.id;
  select coalesce(jsonb_agg(to_jsonb(l) order by l.vencimento), '[]') into ls from public.ans_lancamentos l where l.pedido_id = v.id and l.pago_em is null;
  insert into public.ans_os_fim_log (espaco, pedido_id, fim, motivo, etapa, total_anterior, pago, taxa, itens, lancamentos, por) values (v.espaco, v.id, k, m, v.etapa, v.total, v.pago, tx, its, ls, auth.uid());
  insert into public.ans_lancamentos_cancelados (id, espaco, pedido_id, dados, motivo, por)
    select l.id, l.espaco, l.pedido_id, to_jsonb(l), left('OS ' || v.numero || ' sem conserto: ' || m, 300), auth.uid() from public.ans_lancamentos l where l.pedido_id = v.id and l.pago_em is null
    on conflict (id) do nothing;
  delete from public.ans_lancamentos where pedido_id = v.id and pago_em is null;
  -- sai o conserto e as peças (a reserva some e nada baixa do estoque na entrega); entra só a taxa, se for cobrar
  delete from public.ans_pedido_itens where pedido_id = v.id;
  if tx > 0 then insert into public.ans_pedido_itens (espaco, pedido_id, ordem, descricao, qtd, preco) values (v.espaco, v.id, 1, 'Taxa de diagnóstico', 1, tx); end if;
  update public.ans_os_entrada set fim = k, fim_motivo = m, fim_em = clock_timestamp(), fim_por = auth.uid() where pedido_id = v.id;
  perform set_config('ans.os_acessorio', v.id::text, true);
  update public.ans_pedidos set subtotal = tx, desconto = 0, total = tx, trava = null, garantia_dias = 0, etapa = 'pronto' where id = v.id;
  perform set_config('ans.os_acessorio', '', true);
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', case k when 'sem_conserto' then 'Sem conserto' when 'recusado' then 'Orçamento recusado' else 'Devolvido sem reparo' end
    || ': ' || m || '. Antes: ' || replace(to_char(v.total, 'FM999G999G990D00'), ',', '.') || case when tx > 0 then '. Cobra a taxa de diagnóstico de ' || replace(to_char(tx, 'FM999G999G990D00'), ',', '.') else '. Sem cobrança' end);
end $$;

-- ------------------------------------------------------------ 2 esperando o cliente: aviso "lembrete" e há quantos dias
create or replace function public.ans_os_avisou(p_pedido uuid, p_tipo text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido);
begin
  if p_tipo not in ('recebido','orcamento','pronto','lembrete') then raise exception 'Aviso inválido.'; end if;
  if not ans_privado.pode(v.espaco, 'vender') then raise exception 'O seu cargo não permite fazer isso.'; end if;
  insert into public.ans_os_avisos (espaco, pedido_id, tipo, por) values (v.espaco, v.id, p_tipo, auth.uid());
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', case p_tipo when 'pronto' then 'Aviso de pronto para retirar enviado no WhatsApp' when 'orcamento' then 'Orçamento enviado no WhatsApp'
    when 'lembrete' then 'Cliente lembrado do orçamento no WhatsApp' else 'Aviso de recebimento enviado no WhatsApp' end);
end $$;

-- lista da bancada (troca a do 26): também desde quando espera o cliente, quando mandou o orçamento e o último lembrete
create or replace function public.ans_os_bancada(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('pedido_id', f.pedido_id, 'situacao', f.situacao, 'fim', f.fim, 'aparelho', f.aparelho, 'serie', f.serie, 'tem_senha', f.tem_senha,
      'aprovado_em', (select max(a.em) from public.ans_os_aprovacoes a where a.pedido_id = f.pedido_id), 'avisado_em', (select max(a.em) from public.ans_os_avisos a where a.pedido_id = f.pedido_id and a.tipo = 'pronto'),
      'orcamento_em', (select max(a.em) from public.ans_os_avisos a where a.pedido_id = f.pedido_id and a.tipo = 'orcamento'), 'lembrado_em', (select max(a.em) from public.ans_os_avisos a where a.pedido_id = f.pedido_id and a.tipo = 'lembrete'),
      'espera_desde', greatest(f.criado, (select max(a.em) from public.ans_os_aprovacoes a where a.pedido_id = f.pedido_id))))
    from public.ans_os_entrada f join public.ans_pedidos p on p.id = f.pedido_id
    where f.espaco = p_espaco and p.etapa in ('orcamento','fila','fazendo','pronto') and ans_privado.vejo_pedido(p.id)), '[]');
end $$;

-- a OS numa leitura (troca a do 26): também o registro do fim sem conserto
create or replace function public.ans_os_ficha(p_pedido uuid, p_assinatura boolean default false) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_pedido is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  return (select jsonb_build_object('ficha', to_jsonb(f),
    'aprovacoes', coalesce((select jsonb_agg(jsonb_build_object('valor', a.valor, 'como', a.como, 'nome', a.nome, 'por', a.por, 'em', a.em) order by a.em) from public.ans_os_aprovacoes a where a.pedido_id = p_pedido), '[]'),
    'avisos', coalesce((select jsonb_agg(jsonb_build_object('tipo', a.tipo, 'por', a.por, 'em', a.em) order by a.em) from public.ans_os_avisos a where a.pedido_id = p_pedido), '[]'),
    'trocas', coalesce((select jsonb_agg(jsonb_build_object('item', i.nome, 'qualidade', t.qualidade, 'motivo', t.motivo, 'por', t.por, 'em', t.em) order by t.em) from public.ans_os_pecas_trocadas t left join public.ans_itens i on i.id = t.item_id where t.pedido_id = p_pedido), '[]'),
    'fim_log', coalesce((select jsonb_agg(jsonb_build_object('fim', l.fim, 'motivo', l.motivo, 'etapa', l.etapa, 'total_anterior', l.total_anterior, 'taxa', l.taxa, 'contas', jsonb_array_length(l.lancamentos), 'por', l.por, 'em', l.em) order by l.em) from public.ans_os_fim_log l where l.pedido_id = p_pedido), '[]'),
    'retirada', (select jsonb_build_object('quem', r.quem, 'nome', r.nome, 'documento', r.documento, 'por', r.por, 'em', r.em, 'assinou', r.assinatura is not null, 'assinatura', case when p_assinatura then r.assinatura end) from public.ans_os_retiradas r where r.pedido_id = p_pedido))
    from public.ans_os_entrada f where f.pedido_id = p_pedido);
end $$;

-- ------------------------------------------------------------ 4 e 5 o que o cliente vê no link além do orçamento: a qualidade de cada peça e a taxa de diagnóstico
create or replace function public.ans_os_link(p_token uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('pecas', coalesce((select jsonb_agg(jsonb_build_object('descricao', i.descricao, 'qualidade', k.qualidade) order by i.ordem) from public.ans_pedido_itens i join public.ans_itens_peca k on k.item_id = i.item_id where i.pedido_id = p.id and k.qualidade is not null), '[]'),
    'taxa', case when coalesce(f.taxa_diagnostico, 0) > 0 then f.taxa_diagnostico when coalesce(c.os_taxa_diagnostico, 0) > 0 then c.os_taxa_diagnostico end, 'etapa', p.etapa, 'fim', f.fim)
  from public.ans_pedidos p join public.ans_os_entrada f on f.pedido_id = p.id join public.ans_config c on c.espaco = p.espaco
  where p_token is not null and p.token = p_token and p.etapa <> 'cancelado' $$;

-- ------------------------------------------------------------ permissões
do $$ declare f text; begin
  foreach f in array array['ans_os_senha(uuid)','ans_receber_aparelho(uuid, jsonb)','ans_os_aprovar(uuid, jsonb)','ans_os_situacao(uuid, text)','ans_os_fim(uuid, jsonb)','ans_os_avisou(uuid, text)',
    'ans_os_bancada(uuid)','ans_os_ficha(uuid, boolean)','ans_os_link(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  grant execute on function public.ans_os_link(uuid) to anon;
  foreach f in array array['os_chave()','os_embaralha(bytea, text)','os_cifra(text)','os_decifra(bytea)','os_coberto(uuid, numeric)','os_trava_aprovacao()','os_aprova()','os_valor_subiu()'] loop
    execute format('revoke all on function ans_privado.%s from public, anon, authenticated', f);
  end loop;
end $$;
