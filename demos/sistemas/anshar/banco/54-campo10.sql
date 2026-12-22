-- Anshar · campo, parte 10 (refrigeração e assistência). Rodar depois do 53. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- 1 cilindros cheios, em uso e vazios · 2 destino da peça retirada · 3 taxa de visita perdida · 4 taxa de deslocamento
-- 5 horário corrigido pelo escritório · 6 cliente assina depois por link · 7 onde o aparelho está guardado
-- 8 passar a OS para outro técnico · 9 troca rápida de acessório com defeito
-- Abertas sem login, só duas (o link de assinatura): ans_c10_assinar_ver e ans_c10_assinar.

-- ------------------------------------------------------------ tabelas
create table if not exists public.ans_c10_config (
  espaco uuid primary key references public.nexo_espacos(id) on delete cascade,
  visita numeric(10,2) check (visita > 0 and visita <= 100000), km numeric(10,2) check (km > 0 and km <= 1000),
  regioes jsonb not null default '[]' check (jsonb_typeof(regioes) = 'array' and jsonb_array_length(regioes) <= 10),
  lugares jsonb not null default '[]' check (jsonb_typeof(lugares) = 'array' and jsonb_array_length(lugares) <= 10));
create table if not exists public.ans_c10_horarios (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  motivo text not null check (char_length(motivo) between 3 and 200), chegou_antes timestamptz, saiu_antes timestamptz, por uuid, em timestamptz not null default now());
-- só o resumo (hash) do código fica guardado: nem a cópia em Excel nem quem lê o banco consegue montar o link
create table if not exists public.ans_c10_assinaturas (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  token_hash text not null unique, expira_em timestamptz not null, tentativas int not null default 0,
  respondido_em timestamptz, nome text check (char_length(nome) <= 80), confirmou boolean, obs text check (char_length(obs) <= 400), por uuid, em timestamptz not null default now());
create table if not exists public.ans_c10_guardado (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  lugar text not null check (char_length(lugar) between 1 and 40), por uuid, em timestamptz not null default now());
create index if not exists ans_c10_guardado_e on public.ans_c10_guardado (espaco);
do $$ declare t text; begin
  foreach t in array array['config','horarios','assinaturas','guardado'] loop
    execute format('alter table public.ans_c10_%s enable row level security', t);
    execute format('revoke all on public.ans_c10_%s from public, anon, authenticated', t);
  end loop;
end $$;

-- 1) situação e local do cilindro (sem local = na loja)
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ans_rf_cilindros' and column_name = 'estado') then
    alter table public.ans_rf_cilindros add column estado text not null default 'cheio' check (estado in ('cheio','uso','vazio'));
    alter table public.ans_rf_cilindros add column local_id uuid references public.ans_est_locais(id) on delete set null;
    update public.ans_rf_cilindros c set estado = 'uso' where exists (select 1 from public.ans_rf_pesagens w where w.cilindro_id = c.id and w.volta_em is null);
  end if;
end $$;
-- 2) destino da peça retirada
alter table public.ans_rf_pecas add column if not exists destino text check (destino in ('cliente','garantia','descarte','oficina'));
-- 9) a troca com o fornecedor também aceita acessório trocado no balcão, sem OS
alter table public.ans_os_rma alter column pedido_id drop not null;
alter table public.ans_os_rma add column if not exists unidade_id uuid references public.ans_unidades(id) on delete set null;

-- ------------------------------------------------------------ 1) cilindros
-- saiu para a rua (pesagem de saída): fica em uso, no carro de quem levou
create or replace function ans_privado.c10_saiu() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.ans_rf_cilindros c set estado = 'uso', local_id = (select l.id from public.ans_est_locais l where l.espaco = new.espaco and l.usuario = new.pessoa and l.ativo limit 1) where c.id = new.cilindro_id;
  return null;
end $$;
drop trigger if exists c10_saiu on public.ans_rf_pesagens;
create trigger c10_saiu after insert on public.ans_rf_pesagens for each row execute function ans_privado.c10_saiu();

create or replace function public.ans_c10_cilindros(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return jsonb_build_object('mexe', coalesce(ans_privado.grava(p_espaco) and ans_privado.pode(p_espaco, 'mover'), false),
    'locais', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'nome', l.nome) order by l.nome) from public.ans_est_locais l where l.espaco = p_espaco and l.ativo and coalesce(ans_privado.na_unidade(p_espaco, l.unidade_id), false)), '[]'),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'codigo', c.codigo, 'gas', c.gas, 'estado', c.estado, 'local_id', c.local_id,
        'local', coalesce((select l.nome from public.ans_est_locais l where l.id = c.local_id), 'Loja')) order by c.gas, c.codigo)
      from public.ans_rf_cilindros c where c.espaco = p_espaco and c.ativo), '[]'));
end $$;

-- p: {estado, local (vazio = loja)}
create or replace function public.ans_c10_cilindro(p_cilindro uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_rf_cilindros; l uuid;
begin
  select * into c from public.ans_rf_cilindros where id = p_cilindro for update;
  if not found or not coalesce(nexo_privado.sou_membro(c.espaco), false) then raise exception 'Cilindro não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'mover');
  if p ? 'estado' and coalesce(p ->> 'estado', '') not in ('cheio','uso','vazio') then raise exception 'Escolha cheio, em uso ou vazio.'; end if;
  l := nullif(p ->> 'local', '')::uuid;
  if l is not null and not exists (select 1 from public.ans_est_locais x where x.id = l and x.espaco = c.espaco and x.ativo) then raise exception 'Local não encontrado.'; end if;
  update public.ans_rf_cilindros set estado = coalesce(p ->> 'estado', estado), local_id = case when p ? 'local' then l else local_id end where id = c.id;
end $$;

-- vazio por cheio na loja. Se o fornecedor entregou outro cilindro, o número novo entra e o antigo sai da lista
create or replace function public.ans_c10_troquei(p_cilindro uuid, p_codigo text default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.ans_rf_cilindros; n text := nullif(btrim(coalesce(p_codigo, '')), ''); i uuid;
begin
  select * into c from public.ans_rf_cilindros where id = p_cilindro for update;
  if not found or not coalesce(nexo_privado.sou_membro(c.espaco), false) then raise exception 'Cilindro não encontrado.'; end if;
  perform ans_privado.exige(c.espaco, 'mover');
  if not c.ativo or c.estado <> 'vazio' then raise exception 'Só dá para trocar um cilindro vazio.'; end if;
  if n is null or n = c.codigo then update public.ans_rf_cilindros set estado = 'cheio', local_id = null where id = c.id; return c.id; end if;
  if char_length(n) > 40 then raise exception 'O número do cilindro tem até 40 letras.'; end if;
  if exists (select 1 from public.ans_rf_cilindros x where x.espaco = c.espaco and x.ativo and x.codigo = n) then raise exception 'Já tem um cilindro com o número %.', n; end if;
  if exists (select 1 from public.ans_rf_pesagens w where w.cilindro_id = c.id and w.volta_em is null) then raise exception 'Pese a volta deste cilindro antes de entregar na loja.'; end if;
  update public.ans_rf_cilindros set ativo = false where id = c.id;
  insert into public.ans_rf_cilindros (espaco, codigo, gas) values (c.espaco, n, c.gas) returning id into i;
  return i;
end $$;

-- ------------------------------------------------------------ 2) destino da peça retirada
create or replace function public.ans_c10_destino(p_peca uuid, p_destino text) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_rf_pecas;
begin
  select * into x from public.ans_rf_pecas where id = p_peca for update;
  if not found or not coalesce(nexo_privado.sou_membro(x.espaco), false) or not coalesce(ans_privado.vejo_pedido(x.pedido_id), false) then raise exception 'Peça não encontrada.'; end if;
  perform ans_privado.exige(x.espaco, 'mover');
  if p_destino is not null and p_destino not in ('cliente','garantia','descarte','oficina') then raise exception 'Escolha o que foi feito com a peça.'; end if;
  update public.ans_rf_pecas set destino = p_destino where id = x.id;
end $$;

-- ------------------------------------------------------------ 3 e 4) taxas
-- o pedido que a pessoa pode cobrar na rua: quem vende, ou o responsável pelo serviço
create or replace function ans_privado.c10_cobra(p_pedido uuid) returns public.ans_pedidos language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido);
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if not coalesce(ans_privado.pode(v.espaco, 'vender') or v.responsavel = auth.uid(), false) then raise exception 'Só quem faz o serviço ou quem vende cobra taxa.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Este pedido já foi encerrado.'; end if;
  return v;
end $$;
-- põe (ou troca) a linha da taxa e refaz o total
create or replace function ans_privado.c10_linha(p_pedido uuid, p_prefixo text, p_descricao text, p_valor numeric) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; li uuid; s numeric; t numeric; aberto numeric;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  select i.id into li from public.ans_pedido_itens i where i.pedido_id = v.id and i.item_id is null and starts_with(i.descricao, p_prefixo) order by i.ordem limit 1;
  if li is not null then update public.ans_pedido_itens set descricao = p_descricao, qtd = 1, preco = p_valor where id = li;
  else insert into public.ans_pedido_itens (espaco, pedido_id, item_id, ordem, descricao, qtd, preco, custo)
    values (v.espaco, v.id, null, coalesce((select max(ordem) + 1 from public.ans_pedido_itens where pedido_id = v.id), 1), p_descricao, 1, p_valor, 0); end if;
  select coalesce(sum(round(qtd * preco, 2)), 0) into s from public.ans_pedido_itens where pedido_id = v.id;
  t := s - least(v.desconto, s);
  select coalesce(sum(valor), 0) into aberto from public.ans_lancamentos where pedido_id = v.id and tipo = 'entrada' and pago_em is null;
  if t < v.pago + aberto then raise exception 'O total ficaria menor que o já pago ou combinado a prazo.'; end if;
  -- o total mudou: a resposta que o cliente deu ao orçamento não vale mais
  update public.ans_pedidos set subtotal = s, desconto = least(desconto, s), total = t,
    resposta = case when etapa = 'orcamento' and t <> total then null else resposta end, resposta_em = case when etapa = 'orcamento' and t <> total then null else resposta_em end,
    resposta_nome = case when etapa = 'orcamento' and t <> total then null else resposta_nome end where id = v.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Somado na conta: ' || p_descricao || '.', 500));
  return jsonb_build_object('total', t);
end $$;

create or replace function public.ans_c10_visita(p_pedido uuid, p_motivo text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.c10_cobra(p_pedido); val numeric; pre text := 'Taxa de visita (' || to_char(ans_privado.hoje(), 'DD/MM') || ')';
begin
  if coalesce(p_motivo, '') not in ('cliente ausente','local fechado','sem autorização') then raise exception 'Escolha por que a visita foi perdida.'; end if;
  select visita into val from public.ans_c10_config where espaco = v.espaco;
  if val is null then raise exception 'A empresa ainda não definiu o valor da visita.'; end if;
  if exists (select 1 from public.ans_pedido_itens i where i.pedido_id = v.id and i.item_id is null and starts_with(i.descricao, pre)) then raise exception 'A taxa de visita de hoje já está na conta.'; end if;
  return ans_privado.c10_linha(v.id, pre, pre || ': ' || p_motivo, val);
end $$;

-- p: {km} ou {regiao}. Clicar de novo troca o deslocamento, não soma duas vezes
create or replace function public.ans_c10_deslocar(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.c10_cobra(p_pedido); cf public.ans_c10_config; val numeric; d text; k text := replace(btrim(coalesce(p ->> 'km', '')), ',', '.'); r text := nullif(p ->> 'regiao', '');
begin
  select * into cf from public.ans_c10_config where espaco = v.espaco;
  if r is not null then
    select (x ->> 'valor')::numeric into val from jsonb_array_elements(cf.regioes) x where x ->> 'nome' = r limit 1;
    if val is null then raise exception 'Região não encontrada.'; end if;
    d := 'Deslocamento: ' || r;
  else
    if cf.km is null then raise exception 'A empresa ainda não definiu o valor por km.'; end if;
    if k !~ '^\d{1,4}(\.\d)?$' or k::numeric <= 0 then raise exception 'Escreva quantos km.'; end if;
    val := round(k::numeric * cf.km, 2); d := 'Deslocamento (' || replace(trim_scale(k::numeric)::text, '.', ',') || ' km)';
  end if;
  return ans_privado.c10_linha(v.id, 'Deslocamento', d, val);
end $$;

-- p: só o que mudou. {visita, km, regioes: [{nome, valor}], lugares: [texto]}
create or replace function public.ans_c10_config_salvar(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x jsonb; rg jsonb := '[]'; lg jsonb := '[]'; vi numeric; vkm numeric; n text;
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  vi := nullif(p ->> 'visita', '')::numeric; vkm := nullif(p ->> 'km', '')::numeric;
  if coalesce(vi, 1) <= 0 or coalesce(vkm, 1) <= 0 then raise exception 'Os valores precisam ser maiores que zero.'; end if;
  if p ? 'regioes' then
    for x in select * from jsonb_array_elements(p -> 'regioes') loop
      n := left(btrim(coalesce(x ->> 'nome', '')), 40);
      if n = '' or coalesce((x ->> 'valor')::numeric, 0) <= 0 then raise exception 'Cada região precisa de nome e valor.'; end if;
      if exists (select 1 from jsonb_array_elements(rg) y where y ->> 'nome' = n) then raise exception 'A região % apareceu duas vezes.', n; end if;
      rg := rg || jsonb_build_object('nome', n, 'valor', round((x ->> 'valor')::numeric, 2));
    end loop;
    if jsonb_array_length(rg) > 10 then raise exception 'São até 10 regiões.'; end if;
  end if;
  if p ? 'lugares' then
    select coalesce(jsonb_agg(y.l order by y.o), '[]') into lg from (select left(btrim(e.t), 40) l, min(e.o) o from jsonb_array_elements_text(p -> 'lugares') with ordinality e(t, o) where btrim(e.t) <> '' group by 1) y;
    if jsonb_array_length(lg) > 10 then raise exception 'São até 10 lugares.'; end if;
  end if;
  insert into public.ans_c10_config (espaco) values (p_espaco) on conflict (espaco) do nothing;
  update public.ans_c10_config c set visita = case when p ? 'visita' then vi else c.visita end, km = case when p ? 'km' then vkm else c.km end,
    regioes = case when p ? 'regioes' then rg else c.regioes end, lugares = case when p ? 'lugares' then lg else c.lugares end where c.espaco = p_espaco;
end $$;

-- ------------------------------------------------------------ 5) horário esquecido
-- p: {chegou, saiu (data e hora), motivo}. Só o escritório
create or replace function public.ans_c10_horario(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); ch timestamptz; sa timestamptz; m text := left(btrim(coalesce(p ->> 'motivo', '')), 200);
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if not coalesce(ans_privado.pode(v.espaco, 'vertudo'), false) then raise exception 'Só o escritório corrige horário.'; end if;
  if v.etapa in ('orcamento','cancelado') then raise exception 'Este pedido não está em andamento.'; end if;
  ch := coalesce(nullif(p ->> 'chegou', '')::timestamptz, v.chegou_em); sa := coalesce(nullif(p ->> 'saiu', '')::timestamptz, v.saiu_em);
  if ch is not distinct from v.chegou_em and sa is not distinct from v.saiu_em then raise exception 'Mude a chegada ou a saída.'; end if;
  if char_length(m) < 3 then raise exception 'Escreva o motivo da correção.'; end if;
  if ch > now() + interval '5 minutes' or sa > now() + interval '5 minutes' then raise exception 'O horário não pode ser no futuro.'; end if;
  if ch < now() - interval '90 days' or sa < now() - interval '90 days' then raise exception 'A correção vale para os últimos 90 dias.'; end if;
  if sa < ch then raise exception 'A saída não pode ser antes da chegada.'; end if;
  insert into public.ans_c10_horarios (pedido_id, espaco, motivo, chegou_antes, saiu_antes, por) values (v.id, v.espaco, m, v.chegou_em, v.saiu_em, auth.uid())
    on conflict (pedido_id) do update set motivo = excluded.motivo, por = excluded.por, em = now(); -- o "antes" fica o primeiro
  update public.ans_pedidos set chegou_em = ch, saiu_em = sa where id = v.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Horário corrigido pelo escritório:'
    || coalesce(' chegada ' || to_char(ch at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'), '') || coalesce(' saída ' || to_char(sa at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'), '') || '. Motivo: ' || m, 500));
end $$;

-- ------------------------------------------------------------ 6) cliente assina depois, por link
create or replace function ans_privado.c10_assinado(p_pedido uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ans_fotos f where f.pedido_id = p_pedido and f.legenda like 'Assinatura de %') $$;

-- cria o link (o anterior deixa de valer). Devolve o código uma única vez
create or replace function public.ans_c10_assinar_link(p_pedido uuid) returns text language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if v.etapa not in ('fazendo','pronto','concluido') then raise exception 'O link sai depois que o serviço começar.'; end if;
  if v.etapa = 'concluido' and v.concluido_em < now() - interval '30 days' then raise exception 'Este serviço foi entregue há mais de 30 dias.'; end if;
  if ans_privado.c10_assinado(v.id) or exists (select 1 from public.ans_c10_assinaturas a where a.pedido_id = v.id and a.confirmou) then raise exception 'Este serviço já tem a assinatura ou a confirmação do cliente.'; end if;
  insert into public.ans_c10_assinaturas (pedido_id, espaco, token_hash, expira_em, por) values (v.id, v.espaco, encode(sha256(convert_to(t, 'UTF8')), 'hex'), now() + interval '7 days', auth.uid())
    on conflict (pedido_id) do update set token_hash = excluded.token_hash, expira_em = excluded.expira_em, por = excluded.por, em = now(), tentativas = 0, respondido_em = null, nome = null, confirmou = null, obs = null;
  return t;
end $$;

-- página pública: só a empresa, o número, o serviço e o dia. Sem cliente, endereço, valor, foto ou nome de gente
create or replace function public.ans_c10_assinar_ver(p_token text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('empresa', cf.nome, 'telefone', cf.telefone, 'numero', p.numero, 'titulo', p.titulo, 'data', coalesce(p.chegou_em, p.fim_em, p.concluido_em, a.em),
      'respondido', a.respondido_em is not null or ans_privado.c10_assinado(p.id), 'expirou', a.expira_em < now(), 'travado', a.tentativas >= 10)
  from public.ans_c10_assinaturas a join public.ans_pedidos p on p.id = a.pedido_id join public.ans_config cf on cf.espaco = a.espaco
  where p_token ~ '^[0-9a-f]{64}$' and a.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and p.etapa <> 'cancelado' $$;

-- resposta do cliente, uma vez só. Erro volta como {ok:false} para a tentativa ficar contada (um raise apagaria a conta)
create or replace function public.ans_c10_assinar(p_token text, p_nome text, p_ok boolean, p_obs text default null, p_foto text default null, p_mini text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.ans_c10_assinaturas; n text := left(btrim(coalesce(p_nome, '')), 80); o text := nullif(left(btrim(coalesce(p_obs, '')), 400), ''); er text;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok', false, 'erro', 'Link não encontrado.'); end if;
  select * into a from public.ans_c10_assinaturas where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') for update;
  if not found or exists (select 1 from public.ans_pedidos p where p.id = a.pedido_id and p.etapa = 'cancelado') then return jsonb_build_object('ok', false, 'erro', 'Link não encontrado.'); end if;
  if a.respondido_em is not null or ans_privado.c10_assinado(a.pedido_id) then return jsonb_build_object('ok', false, 'erro', 'Este serviço já foi respondido.'); end if;
  if a.expira_em < now() then return jsonb_build_object('ok', false, 'erro', 'Este link venceu. Peça um novo para a empresa.'); end if;
  if a.tentativas >= 10 then return jsonb_build_object('ok', false, 'erro', 'Este link travou por muitas tentativas. Peça um novo para a empresa.'); end if;
  er := case when char_length(n) < 2 then 'Escreva o seu nome.' when p_ok is null then 'Escolha se o serviço foi feito.' when not p_ok and o is null then 'Escreva o que aconteceu.'
    when p_foto is not null and (char_length(p_foto) > 200000 or p_foto !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$' or coalesce(p_mini, '') !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$' or char_length(p_mini) > 16000) then 'A assinatura não veio certa. Assine de novo.' end;
  if er is not null then
    update public.ans_c10_assinaturas set tentativas = tentativas + 1 where pedido_id = a.pedido_id;
    return jsonb_build_object('ok', false, 'erro', er);
  end if;
  update public.ans_c10_assinaturas set respondido_em = now(), nome = n, confirmou = p_ok, obs = o where pedido_id = a.pedido_id;
  if p_ok and p_foto is not null then insert into public.ans_fotos (espaco, pedido_id, foto, mini, legenda) values (a.espaco, a.pedido_id, p_foto, p_mini, left('Assinatura de ' || n, 120)); end if;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (a.espaco, a.pedido_id, 'nota',
    left(case when not p_ok then 'O cliente respondeu pelo link que há problema (' || n || ').' when p_foto is not null then 'O cliente assinou pelo link (' || n || ').' else 'O cliente confirmou o serviço pelo link (' || n || ').' end || coalesce(' ' || o, ''), 500));
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------ 7) onde o aparelho está
create or replace function ans_privado.c10_lugares(e uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select lugares from public.ans_c10_config where espaco = e and jsonb_array_length(lugares) > 0), '["Balcão","Bancada","Prateleira de prontos","Armário"]'::jsonb) $$;
create or replace function public.ans_c10_guardados(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return jsonb_build_object('lugares', ans_privado.c10_lugares(p_espaco), 'mapa', coalesce((select jsonb_object_agg(g.pedido_id, g.lugar) from public.ans_c10_guardado g join public.ans_pedidos p on p.id = g.pedido_id
    where g.espaco = p_espaco and p.etapa not in ('concluido','cancelado') and coalesce(ans_privado.vejo_pedido(p.id), false)), '{}'));
end $$;
create or replace function public.ans_c10_guardar(p_pedido uuid, p_lugar text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido);
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if not ans_privado.c10_lugares(v.espaco) ? coalesce(p_lugar, '') then raise exception 'Escolha um lugar da lista.'; end if;
  insert into public.ans_c10_guardado (pedido_id, espaco, lugar, por) values (v.id, v.espaco, p_lugar, auth.uid())
    on conflict (pedido_id) do update set lugar = excluded.lugar, por = excluded.por, em = now();
end $$;

-- ------------------------------------------------------------ 8) passar a OS para outro técnico
-- p_como: tudo (a comissão vai toda para quem assume) | meio (metade para cada um)
create or replace function public.ans_c10_passar(p_pedido uuid, p_para uuid, p_como text default 'tudo') returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); ja boolean;
begin
  perform ans_privado.exige(v.espaco, 'mover');
  if not coalesce(ans_privado.pode(v.espaco, 'vertudo'), false) then raise exception 'Só o escritório passa a OS para outra pessoa.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Este pedido já foi encerrado.'; end if;
  if p_para is null or not coalesce(ans_privado.na_equipe(v.espaco, p_para), false) then raise exception 'Escolha quem vai assumir.'; end if;
  if p_para is not distinct from v.responsavel then raise exception 'A OS já é desta pessoa.'; end if;
  if p_como not in ('tudo','meio') then raise exception 'Escolha como fica a comissão.'; end if;
  if p_como = 'meio' and v.responsavel is null then raise exception 'A OS não tinha técnico: não há com quem dividir.'; end if;
  ja := exists (select 1 from public.ans_comissao_partes c where c.pedido_id = v.id);
  update public.ans_pedidos set responsavel = p_para where id = v.id;
  -- a divisão que já existe confere sozinha quem pode mexer em comissão
  if p_como = 'meio' then perform public.ans_dividir_comissao(v.id, jsonb_build_array(jsonb_build_object('usuario', v.responsavel, 'parte', 50), jsonb_build_object('usuario', p_para, 'parte', 50)));
  elsif ja then perform public.ans_dividir_comissao(v.id, '[]'); end if;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', 'OS passada para ' || coalesce(ans_privado.nome_de(v.espaco, p_para), 'outra pessoa')
    || case when p_como = 'meio' then ', comissão dividida ao meio.' else ', com a comissão.' end);
end $$;

-- ------------------------------------------------------------ 9) troca rápida de acessório com defeito
-- p: {item, unidade, motivo, fornecedor}. Sai um bom do estoque; o ruim fica separado em "Troca com fornecedor". Nada de venda nem estorno
create or replace function public.ans_c10_troca_rapida(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i public.ans_itens; u uuid := nullif(p ->> 'unidade', '')::uuid; m text := left(btrim(coalesce(p ->> 'motivo', '')), 300); novo uuid;
begin
  perform ans_privado.exige(p_espaco);
  if not coalesce(ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'estoque'), false) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if u is null or not exists (select 1 from public.ans_unidades x where x.id = u and x.espaco = p_espaco) then raise exception 'Escolha a unidade.'; end if;
  perform ans_privado.exige_unidade(p_espaco, u);
  select * into i from public.ans_itens where id = nullif(p ->> 'item', '')::uuid and espaco = p_espaco and tipo = 'produto' and ativo;
  if i.id is null then raise exception 'Escolha o acessório.'; end if;
  if char_length(m) < 3 then raise exception 'Escreva o defeito em poucas palavras.'; end if;
  if coalesce(ans_privado.tem(p_espaco, 'estoque'), false) and i.controla then
    perform 1 from public.ans_saldos s where s.item_id = i.id and s.unidade_id = u and s.qtd >= 1 for update;
    if not found then raise exception 'Não tem % no estoque para entregar na troca.', i.nome; end if;
    perform ans_privado.mexe_estoque(p_espaco, i.id, u, -1, 'devolucao', 'Troca no balcão: saiu um bom, o com defeito ficou separado', null);
  end if;
  insert into public.ans_os_rma (espaco, pedido_id, unidade_id, item_id, descricao, fornecedor, motivo, por, atualizado_por)
    values (p_espaco, null, u, i.id, left(i.nome, 200), nullif(left(btrim(coalesce(p ->> 'fornecedor', '')), 80), ''), m, auth.uid(), auth.uid()) returning id into novo;
  return novo;
end $$;
-- o fornecedor repôs a peça de uma troca de balcão: ela volta para o estoque (e sai de novo se a situação for desfeita)
create or replace function ans_privado.c10_reposto() returns trigger language plpgsql security definer set search_path = '' as $$
declare q int := case when new.situacao = 'trocada' then 1 else -1 end;
begin
  if new.pedido_id is null and new.unidade_id is not null and (new.situacao = 'trocada') <> (old.situacao = 'trocada')
     and coalesce(ans_privado.tem(new.espaco, 'estoque'), false) and exists (select 1 from public.ans_itens i where i.id = new.item_id and i.controla) then
    perform ans_privado.mexe_estoque(new.espaco, new.item_id, new.unidade_id, q, 'devolucao', 'Troca com o fornecedor: reposição', null);
  end if;
  return null;
end $$;
drop trigger if exists c10_reposto on public.ans_os_rma;
create trigger c10_reposto after update of situacao on public.ans_os_rma for each row execute function ans_privado.c10_reposto();

-- partem da parte 5 (33): a lista passa a mostrar as trocas de balcão, sem OS, e quem vende ou cuida do estoque muda a situação delas
create or replace function public.ans_os_rma_mudar(p_rma uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare r public.ans_os_rma; s text := nullif(p ->> 'situacao', '');
begin
  select * into r from public.ans_os_rma where id = p_rma for update;
  if not found or not coalesce(ans_privado.vejo_pedido(r.pedido_id) or (nexo_privado.sou_membro(r.espaco) and (ans_privado.pode(r.espaco, 'estoque') or (r.pedido_id is null and ans_privado.pode(r.espaco, 'vender') and ans_privado.na_unidade(r.espaco, r.unidade_id)))), false) then raise exception 'Troca não encontrada.'; end if;
  perform ans_privado.exige(r.espaco);
  if not (ans_privado.pode(r.espaco, 'vender') or ans_privado.pode(r.espaco, 'estoque') or ans_privado.pode(r.espaco, 'gestao')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if s is null or s not in ('aberta','enviada','trocada','creditada','recusada') then raise exception 'Escolha a situação da troca.'; end if;
  update public.ans_os_rma set situacao = s, obs = coalesce(nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), ''), obs), atualizado = clock_timestamp(), atualizado_por = auth.uid() where id = r.id;
end $$;
create or replace function public.ans_os_rma_lista(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'pedido_id', r.pedido_id, 'numero', p.numero, 'retorno_id', r.retorno_id, 'retorno', (select x.numero from public.ans_pedidos x where x.id = r.retorno_id),
      'descricao', r.descricao, 'fornecedor', r.fornecedor, 'comprado_em', r.comprado_em, 'vence_forn', r.vence_forn, 'motivo', r.motivo, 'situacao', r.situacao, 'obs', r.obs, 'em', r.em, 'atualizado', r.atualizado, 'por', r.por) order by r.em desc)
    from public.ans_os_rma r left join public.ans_pedidos p on p.id = r.pedido_id where r.espaco = p_espaco and coalesce(ans_privado.vejo_pedido(p.id) or ans_privado.pode(p_espaco, 'estoque')
      or (r.pedido_id is null and ans_privado.pode(p_espaco, 'vender') and ans_privado.na_unidade(p_espaco, r.unidade_id)), false)), '[]');
end $$;

-- ------------------------------------------------------------ tudo desta parte para um atendimento
create or replace function public.ans_c10_pedido(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; cf public.ans_c10_config; ve boolean; esc boolean;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Pedido não encontrado.'; end if;
  select * into cf from public.ans_c10_config where espaco = v.espaco;
  ve := not coalesce(public.ans_dd_sem_valor(v.espaco), false); esc := coalesce(ans_privado.pode(v.espaco, 'vertudo'), false);
  return jsonb_build_object('escritorio', esc, 'gestao', coalesce(ans_privado.pode(v.espaco, 'gestao'), false),
    'divide', coalesce(ans_privado.pode(v.espaco, 'gestao') and ans_privado.pode(v.espaco, 'financeiro'), false),
    'config', case when ve then jsonb_build_object('visita', cf.visita, 'km', cf.km, 'regioes', coalesce(cf.regioes, '[]')) end,
    'lugares', ans_privado.c10_lugares(v.espaco), 'guardado', (select g.lugar from public.ans_c10_guardado g where g.pedido_id = v.id),
    'falha', (select f.motivo from public.ans_rf_falhas f where f.pedido_id = v.id order by f.em desc limit 1),
    'chegou_em', v.chegou_em, 'saiu_em', v.saiu_em,
    'corrigido', (select jsonb_build_object('motivo', h.motivo, 'em', h.em, 'por', ans_privado.nome_de(v.espaco, h.por)) from public.ans_c10_horarios h where h.pedido_id = v.id),
    'assinado', ans_privado.c10_assinado(v.id),
    'link', (select jsonb_build_object('expira', a.expira_em, 'vencido', a.expira_em < now(), 'travado', a.tentativas >= 10, 'respondido_em', a.respondido_em, 'nome', a.nome, 'confirmou', a.confirmou, 'obs', a.obs) from public.ans_c10_assinaturas a where a.pedido_id = v.id),
    'pecas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'componente', x.componente, 'destino', x.destino) order by x.em) from public.ans_rf_pecas x where x.pedido_id = v.id), '[]'));
end $$;

-- ------------------------------------------------------------ permissões: sem login, só as duas do link de assinatura
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and (p.proname like 'ans\_c10\_%' or p.proname in ('ans_os_rma_mudar','ans_os_rma_lista'))) or (ns.nspname = 'ans_privado' and p.proname like 'c10\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
    if f.n in ('ans_c10_assinar_ver','ans_c10_assinar') then execute format('grant execute on function %s to anon', f.s); end if;
  end loop;
end $$;
