-- Anshar · dedetização, parte 10 (22/12/2026). Rodar depois do 49 e do 52. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
--  1. aviso de preparo na véspera.          2. responsável técnico de fora confere por link (sem conta).   3. plaquinha com QR abre o ponto.
--  4. croqui com versão por data.           6. acerto do aplicador no fim do dia.                           7. comissão no retorno em garantia.
--  5 (documento vencendo) e 8 (o que a garantia não cobre) já existiam (38, 41, 52): aqui não há SQL para eles.
-- Redefine: public.ans_comissoes_mes (do 49), ans_privado.g8_dividas (do 44) e public.ans_dedet9_visita (do 52).
-- PÚBLICAS PARA anon: ans_dedet10_rt_ver e ans_dedet10_rt_responder. Todo o resto só para quem entrou.

create table if not exists public.ans_dedet10_preparo (
  espaco uuid not null references public.nexo_espacos(id) on delete cascade, chave text not null check (char_length(chave) <= 80),
  texto text not null check (char_length(texto) between 3 and 700), por uuid, atualizado timestamptz not null default now(), primary key (espaco, chave));
create table if not exists public.ans_dedet10_avisado (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  por uuid, em timestamptz not null default now());
create table if not exists public.ans_dedet10_link (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, token_hash text not null unique, rt_nome text not null,
  por uuid, em timestamptz not null default now(), expira timestamptz not null, cancelado_em timestamptz,
  usado_em timestamptz, acao text check (acao in ('aprovou','devolveu')), nome text check (char_length(nome) <= 120), motivo text check (char_length(motivo) <= 300),
  aberturas int not null default 0, tentativas int not null default 0);
create index if not exists ans_dedet10_link_p on public.ans_dedet10_link (pedido_id, em desc);
-- versão do croqui e dos pontos de um setor em um dia (sem índice único de propósito: juntar clientes repetidos não pode travar aqui)
create table if not exists public.ans_dedet10_croqui (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  cliente_id uuid not null references public.ans_clientes(id) on delete cascade, local_id uuid references public.ans_locais(id) on delete set null,
  setor text not null, dia date not null, croqui text, pontos jsonb not null default '[]');
create index if not exists ans_dedet10_croqui_c on public.ans_dedet10_croqui (cliente_id, dia desc);
create table if not exists public.ans_dedet10_acerto (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  unidade_id uuid references public.ans_unidades(id) on delete set null, pessoa uuid not null, dia date not null,
  troco numeric(12,2) not null default 0 check (troco >= 0), gasto numeric(12,2) not null default 0 check (gasto >= 0), motivo text check (char_length(motivo) <= 160),
  recebido numeric(12,2) not null default 0, devolver numeric(12,2) not null, devolvido numeric(12,2) not null,
  lancamento_id uuid references public.ans_lancamentos(id) on delete set null, por uuid, em timestamptz not null default now(), cancelado_em timestamptz);
create index if not exists ans_dedet10_acerto_e on public.ans_dedet10_acerto (espaco, dia desc);
create table if not exists public.ans_dedet10_regra (
  espaco uuid primary key references public.nexo_espacos(id) on delete cascade, ligada boolean not null default false,
  voltou_valor numeric(12,2) not null default 0 check (voltou_valor >= 0 and voltou_valor <= 100000), perde boolean not null default false,
  desde date not null, por uuid, atualizado timestamptz not null default now());
alter table public.ans_dedet_recebidos add column if not exists acerto10 uuid references public.ans_dedet10_acerto(id) on delete set null;
alter table public.ans_dedet9_rt_hist add column if not exists nome text check (char_length(nome) <= 160);

alter table public.ans_dedet10_preparo enable row level security;
alter table public.ans_dedet10_avisado enable row level security;
alter table public.ans_dedet10_link enable row level security;
alter table public.ans_dedet10_croqui enable row level security;
alter table public.ans_dedet10_acerto enable row level security;
alter table public.ans_dedet10_regra enable row level security;
revoke all on public.ans_dedet10_preparo, public.ans_dedet10_avisado, public.ans_dedet10_link, public.ans_dedet10_croqui, public.ans_dedet10_acerto, public.ans_dedet10_regra from public, anon, authenticated;

-- ------------------------------------------------------------ 1. aviso de preparo
create or replace function ans_privado.dd10_textos(e uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(t.chave, t.texto), '{}') from public.ans_dedet10_preparo t where t.espaco = e $$;
create or replace function ans_privado.dd10_visita_json(v public.ans_pedidos) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('pedido_id', v.id, 'numero', v.numero, 'quando', v.agendado, 'cliente', c.nome, 'telefone', c.telefone,
    'pragas', coalesce((select a.pragas from public.ans_aplicacoes a where a.pedido_id = v.id), '[]'),
    'servicos', coalesce((select jsonb_agg(i.descricao order by i.ordem) from public.ans_pedido_itens i where i.pedido_id = v.id), '[]'),
    'avisado_em', (select x.em from public.ans_dedet10_avisado x where x.pedido_id = v.id))
  from (select 1) z left join public.ans_clientes c on c.id = v.cliente_id $$;
create or replace function public.ans_dedet10_preparo(p_espaco uuid, p_dia date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := coalesce(p_dia, ans_privado.hoje() + 1);
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return jsonb_build_object('dia', d, 'textos', ans_privado.dd10_textos(p_espaco),
    'lista', coalesce((select jsonb_agg(ans_privado.dd10_visita_json(p) order by p.agendado) from public.ans_pedidos p
      where p.espaco = p_espaco and p.tipo = 'servico' and p.etapa in ('fila','fazendo') and (p.agendado at time zone 'America/Sao_Paulo')::date = d and coalesce(ans_privado.vejo_pedido(p.id), false)), '[]'));
end $$;
create or replace function public.ans_dedet10_preparo_de(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Aplicação não encontrada.'; end if;
  return jsonb_build_object('textos', ans_privado.dd10_textos(v.espaco), 'visita', ans_privado.dd10_visita_json(v));
end $$;
create or replace function public.ans_dedet10_avisado(p_pedido uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Esta aplicação não está no seu nome.'; end if;
  insert into public.ans_dedet10_avisado (pedido_id, espaco, por) values (v.id, v.espaco, auth.uid()) on conflict (pedido_id) do update set por = excluded.por, em = now();
end $$;
-- chave: nome da praga ou do serviço; vazia vale para o resto. Texto em branco volta ao texto pronto.
create or replace function public.ans_dedet10_texto(p_espaco uuid, p_chave text, p_texto text) returns void language plpgsql security definer set search_path = '' as $$
declare k text := left(btrim(coalesce(p_chave, '')), 80); t text := btrim(coalesce(p_texto, ''));
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if t = '' then delete from public.ans_dedet10_preparo where espaco = p_espaco and chave = k; return; end if;
  if char_length(t) < 3 or char_length(t) > 700 then raise exception 'O texto vai de 3 a 700 letras.'; end if;
  if (select count(*) from public.ans_dedet10_preparo x where x.espaco = p_espaco) >= 60 then raise exception 'Já há muitos textos guardados.'; end if;
  insert into public.ans_dedet10_preparo (espaco, chave, texto, por) values (p_espaco, k, t, auth.uid())
    on conflict (espaco, chave) do update set texto = excluded.texto, por = excluded.por, atualizado = now();
end $$;

-- ------------------------------------------------------------ 2. responsável técnico de fora, por link
create or replace function ans_privado.dd10_nome(t text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(btrim(translate(lower(coalesce(t, '')), 'áàâãäéèêëíìîïóòôõöúùûüç.', 'aaaaaeeeeiiiiooooouuuuc ')), '\s+', ' ', 'g') $$;
create or replace function ans_privado.dd10_hash(t text) returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex') $$;
-- o que impede conferir esta aplicação agora (as mesmas travas da tela do responsável técnico). Vazio: pode.
create or replace function ans_privado.dd10_rt_trava(v public.ans_pedidos) returns text language plpgsql stable security definer set search_path = '' as $$
declare cf public.ans_config;
begin
  select * into cf from public.ans_config where espaco = v.espaco;
  if not coalesce(cf.dd_exige_rt, false) then return 'A conferência do responsável técnico está desligada.'; end if;
  if nullif(btrim(cf.resp_tecnico), '') is null then return 'Cadastre o nome do responsável técnico nos dados da empresa.'; end if;
  if v.etapa not in ('pronto','concluido') then return 'Esta aplicação ainda não foi feita.'; end if;
  if not exists (select 1 from public.ans_aplicacoes a where a.pedido_id = v.id) then return 'Faltam os dados da aplicação.'; end if;
  if exists (select 1 from public.ans_certificados z where z.pedido_id = v.id and z.substituido_em is null) then return 'O certificado desta aplicação já foi emitido.'; end if;
  if ans_privado.dd_rt_vale(v.id) then return 'Esta aplicação já foi conferida.'; end if;
  return null;
end $$;
-- só quem já pode aprovar (responsável técnico marcado ou gestão) cria o link: assim o link nunca dá poder a mais
create or replace function public.ans_dedet10_rt_link(p_pedido uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; t text; m text; nm text; ate timestamptz := now() + interval '7 days';
begin
  select * into v from public.ans_pedidos where id = p_pedido for update; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco);
  if not coalesce(ans_privado.dd_rt_pode(v.espaco) and ans_privado.na_unidade(v.espaco, v.unidade_id), false) then raise exception 'Quem manda o link é o responsável técnico marcado ou a gestão.'; end if;
  m := ans_privado.dd10_rt_trava(v); if m is not null then raise exception '%', m; end if;
  if (select count(*) from public.ans_dedet10_link l where l.pedido_id = v.id and l.em > now() - interval '1 day') >= 10 then raise exception 'Já foram criados muitos links hoje para esta aplicação.'; end if;
  select btrim(c.resp_tecnico) into nm from public.ans_config c where c.espaco = v.espaco;
  update public.ans_dedet10_link set cancelado_em = now() where pedido_id = v.id and usado_em is null and cancelado_em is null;
  t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.ans_dedet10_link (espaco, pedido_id, token_hash, rt_nome, por, expira) values (v.espaco, v.id, ans_privado.dd10_hash(t), nm, auth.uid(), ate);
  return jsonb_build_object('token', t, 'expira', ate, 'rt', nm);
end $$;
create or replace function public.ans_dedet10_rt_estado(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(ans_privado.vejo_pedido(v.id), false) then raise exception 'Aplicação não encontrada.'; end if;
  return jsonb_build_object('pode', coalesce(ans_privado.dd_rt_pode(v.espaco) and ans_privado.grava(v.espaco), false) and ans_privado.dd10_rt_trava(v) is null,
    'link', (select jsonb_build_object('expira', l.expira, 'venceu', l.expira < now(), 'usado_em', l.usado_em, 'acao', l.acao, 'nome', l.nome) from public.ans_dedet10_link l
      where l.pedido_id = v.id and l.cancelado_em is null order by l.em desc limit 1));
end $$;
-- confere o link sem gravar nada. Devolve a mensagem do que impede, ou vazio.
create or replace function ans_privado.dd10_link_trava(l public.ans_dedet10_link) returns text language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  if l.id is null or l.cancelado_em is not null then return 'Link não encontrado. Peça um link novo para a empresa.'; end if;
  if l.usado_em is not null then return 'Este link já foi usado. Para conferir de novo, peça um link novo.'; end if;
  if l.expira < now() then return 'Este link venceu. Peça um link novo para a empresa.'; end if;
  if l.tentativas >= 5 or l.aberturas >= 40 then return 'Este link foi bloqueado por excesso de tentativas. Peça um link novo.'; end if;
  if not exists (select 1 from public.nexo_espacos s where s.id = l.espaco and (s.plano = 'ativo' or (s.plano = 'teste' and s.teste_ate >= current_date))) then return 'A conferência está parada nesta empresa. Fale com ela.'; end if;
  select * into v from public.ans_pedidos where id = l.pedido_id and espaco = l.espaco;
  if v.id is null then return 'Aplicação não encontrada.'; end if;
  if ans_privado.dd10_nome((select c.resp_tecnico from public.ans_config c where c.espaco = l.espaco)) is distinct from ans_privado.dd10_nome(l.rt_nome) then return 'O responsável técnico da empresa mudou. Peça um link novo.'; end if;
  return ans_privado.dd10_rt_trava(v);
end $$;
-- página pública: só o que é preciso para conferir aquela aplicação (sem endereço, telefone, documento nem valor)
create or replace function public.ans_dedet10_rt_ver(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.ans_dedet10_link; m text;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('erro', 'Link não encontrado. Peça um link novo para a empresa.'); end if;
  select * into l from public.ans_dedet10_link where token_hash = ans_privado.dd10_hash(p_token) for update;
  m := ans_privado.dd10_link_trava(l);
  if m is not null then return jsonb_build_object('erro', m); end if;
  update public.ans_dedet10_link set aberturas = aberturas + 1 where id = l.id;
  return (select jsonb_build_object('empresa', cf.nome, 'numero', p.numero, 'cliente', c.nome, 'quando', coalesce(a.inicio, p.concluido_em, p.agendado),
      'aplicador', ans_privado.nome_de(p.espaco, p.responsavel), 'pragas', a.pragas, 'ambientes', a.ambientes, 'expira', l.expira, 'versao', ans_privado.dd_rt_hash(p.id),
      'produtos', (select coalesce(jsonb_agg(jsonb_build_object('nome', y ->> 'nome', 'registro', y ->> 'registro', 'ativo', y ->> 'ativo', 'concentracao', y ->> 'concentracao', 'lote', y ->> 'lote', 'validade', y ->> 'validade', 'diluicao', y ->> 'diluicao', 'qtd', y ->> 'qtd')), '[]') from jsonb_array_elements(a.produtos) y),
      'falta', (select coalesce(jsonb_agg(f), '[]') from jsonb_array_elements_text(ans_privado.dedet_pendencias(p.id)) f where f not like 'Falta o responsável técnico conferir%' and f not like 'O RT precisa%'))
    from public.ans_pedidos p join public.ans_aplicacoes a on a.pedido_id = p.id join public.ans_config cf on cf.espaco = p.espaco left join public.ans_clientes c on c.id = p.cliente_id where p.id = l.pedido_id);
end $$;
-- erro volta como resposta (e não como exceção) para a tentativa ficar contada
create or replace function public.ans_dedet10_rt_responder(p_token text, p_nome text, p_ok boolean, p_motivo text default null, p_versao text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.ans_dedet10_link; v public.ans_pedidos; m text; n text := left(btrim(coalesce(p_nome, '')), 120); mo text := left(btrim(coalesce(p_motivo, '')), 300);
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('erro', 'Link não encontrado. Peça um link novo para a empresa.'); end if;
  select * into l from public.ans_dedet10_link where token_hash = ans_privado.dd10_hash(p_token) for update;
  m := ans_privado.dd10_link_trava(l);
  if m is not null then return jsonb_build_object('erro', m); end if;
  if ans_privado.dd10_nome(n) is distinct from ans_privado.dd10_nome(l.rt_nome) then
    update public.ans_dedet10_link set tentativas = tentativas + 1 where id = l.id;
    return jsonb_build_object('erro', 'O nome não é o do responsável técnico cadastrado. Escreva o nome completo.');
  end if;
  if p_ok is null then return jsonb_build_object('erro', 'Escolha aprovar ou devolver.'); end if;
  if not p_ok and char_length(mo) < 3 then return jsonb_build_object('erro', 'Escreva o que precisa ser corrigido.'); end if;
  select * into v from public.ans_pedidos where id = l.pedido_id for update;
  if p_versao is distinct from ans_privado.dd_rt_hash(v.id) then return jsonb_build_object('erro', 'O serviço mudou depois que a página foi aberta. Atualize a página e confira de novo.', 'mudou', true); end if;
  update public.ans_dedet10_link set usado_em = now(), acao = case when p_ok then 'aprovou' else 'devolveu' end, nome = n, motivo = case when p_ok then null else mo end where id = l.id;
  if p_ok then
    update public.ans_aplicacoes set rt_conferiu_em = now(), rt_conferiu_por = null, rt_nome = left(l.rt_nome, 120), rt_hash = ans_privado.dd_rt_hash(v.id) where pedido_id = v.id;
    insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Responsável técnico aprovou pelo link: ' || n, 300));
    if v.etapa = 'concluido' and jsonb_array_length(ans_privado.dedet_pendencias(v.id)) = 0 then
      begin perform ans_privado.dd_emite(v.id, null); exception when others then null; end;
    end if;
  else
    update public.ans_aplicacoes set rt_conferiu_em = null, rt_conferiu_por = null, rt_nome = null, rt_hash = null where pedido_id = v.id;
    insert into public.ans_dedet9_rt_hist (espaco, pedido_id, acao, motivo, nome) values (v.espaco, v.id, 'devolveu', mo, left(n || ', pelo link', 160));
    insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('O responsável técnico devolveu pelo link: ' || mo, 300));
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- o devolvido pelo link aparece com o nome de quem devolveu (troca a do 52)
create or replace function public.ans_dedet9_visita(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(nexo_privado.sou_membro(v.espaco) and ans_privado.vejo_pedido(v.id), false) then raise exception 'Aplicação não encontrada.'; end if;
  return jsonb_build_object(
    'sobras', coalesce((select jsonb_agg(ans_privado.dd9_descarte_json(x) order by x.criado) from public.ans_dedet9_descarte x where x.pedido_id = v.id and x.cancelado_em is null), '[]'),
    'acidentes', (select count(*) from public.ans_dedet9_acidente x where x.pedido_id = v.id),
    'rt', (select case when h.acao = 'devolveu' then jsonb_build_object('motivo', h.motivo, 'em', h.em, 'por', coalesce(ans_privado.nome_de(v.espaco, h.por), h.nome)) end from public.ans_dedet9_rt_hist h where h.pedido_id = v.id order by h.em desc limit 1));
end $$;

-- ------------------------------------------------------------ 3. plaquinha com QR: o que o ponto lido precisa mostrar
create or replace function public.ans_dedet10_ponto(p_ponto uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.ans_dedet_pontos; h date := ans_privado.hoje();
begin
  select * into t from public.ans_dedet_pontos where id = p_ponto;
  if not found or not coalesce(nexo_privado.sou_membro(t.espaco) and (ans_privado.pode(t.espaco, 'vertudo') or ans_privado.dd_cliente_meu(t.cliente_id)), false) then raise exception 'Ponto não encontrado.'; end if;
  return jsonb_build_object('id', t.id, 'codigo', t.codigo, 'setor', t.setor, 'tipo', t.tipo, 'obs', t.obs, 'ativo', t.ativo, 'cliente_id', t.cliente_id,
    'cliente', (select c.nome from public.ans_clientes c where c.id = t.cliente_id),
    'aplicacao', (select jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'situacao', (select y.situacao from public.ans_dedet_pontos_visita y where y.pedido_id = p.id and y.ponto_id = t.id))
      from public.ans_pedidos p where p.espaco = t.espaco and p.cliente_id = t.cliente_id and p.etapa in ('fila','fazendo','pronto') and (t.local_id is null or p.local_id is null or p.local_id = t.local_id)
        and coalesce(ans_privado.vejo_pedido(p.id), false) and (p.etapa = 'fazendo' or (p.agendado at time zone 'America/Sao_Paulo')::date between h - 1 and h)
      order by (p.etapa = 'fazendo') desc, p.agendado desc limit 1));
end $$;

-- ------------------------------------------------------------ 4. croqui com versão
create or replace function ans_privado.dd10_foto(c uuid, l uuid, s text, d date) returns void language plpgsql security definer set search_path = '' as $$
declare e uuid; cr text; pts jsonb; z uuid;
begin
  select x.espaco into e from public.ans_clientes x join public.nexo_espacos n on n.id = x.espaco where x.id = c; if e is null then return; end if;
  select x.croqui into cr from public.ans_dedet_setores x where x.cliente_id = c and lower(btrim(x.setor)) = lower(btrim(s)) and (x.local_id is null or x.local_id is not distinct from l)
    order by (x.local_id is not null) desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('codigo', t.codigo, 'tipo', t.tipo) order by char_length(t.codigo), t.codigo), '[]') into pts from public.ans_dedet_pontos t
    where t.cliente_id = c and t.ativo and lower(btrim(t.setor)) = lower(btrim(s)) and t.local_id is not distinct from l;
  select x.id into z from public.ans_dedet10_croqui x where x.cliente_id = c and x.local_id is not distinct from l and lower(btrim(x.setor)) = lower(btrim(s)) and x.dia = d limit 1;
  if z is null then insert into public.ans_dedet10_croqui (espaco, cliente_id, local_id, setor, dia, croqui, pontos) values (e, c, l, btrim(s), d, cr, pts);
  else update public.ans_dedet10_croqui set croqui = cr, pontos = pts where id = z; end if;
end $$;
create or replace function ans_privado.dd10_croqui_muda() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'ans_dedet_pontos' then
    if tg_op = 'UPDATE' and lower(btrim(old.setor)) <> lower(btrim(new.setor)) then perform ans_privado.dd10_foto(old.cliente_id, old.local_id, old.setor, ans_privado.hoje()); end if;
  end if;
  perform ans_privado.dd10_foto(new.cliente_id, new.local_id, new.setor, ans_privado.hoje());
  return null;
end $$;
drop trigger if exists dd10_croqui on public.ans_dedet_pontos;
create trigger dd10_croqui after insert or update of setor, codigo, tipo, ativo, local_id on public.ans_dedet_pontos for each row execute function ans_privado.dd10_croqui_muda();
drop trigger if exists dd10_croqui on public.ans_dedet_setores;
create trigger dd10_croqui after insert or update of croqui on public.ans_dedet_setores for each row execute function ans_privado.dd10_croqui_muda();
-- o que já existe vira a primeira versão
select ans_privado.dd10_foto(z.cliente_id, z.local_id, z.setor, z.d) from (
  select x.cliente_id, x.local_id, min(x.setor) setor, max(x.d) d from (
    select t.cliente_id, t.local_id, t.setor, (t.criado at time zone 'America/Sao_Paulo')::date d from public.ans_dedet_pontos t
    union all select s.cliente_id, s.local_id, s.setor, (s.atualizado at time zone 'America/Sao_Paulo')::date from public.ans_dedet_setores s) x
  group by x.cliente_id, x.local_id, lower(btrim(x.setor))) z
where not exists (select 1 from public.ans_dedet10_croqui q where q.cliente_id = z.cliente_id and q.local_id is not distinct from z.local_id and lower(btrim(q.setor)) = lower(btrim(z.setor)));
create or replace function public.ans_dedet10_croqui(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; d date;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(nexo_privado.sou_membro(v.espaco) and ans_privado.vejo_pedido(v.id), false) then raise exception 'Aplicação não encontrada.'; end if;
  d := (coalesce(v.concluido_em, v.agendado, v.criado) at time zone 'America/Sao_Paulo')::date;
  return jsonb_build_object('dia', d, 'setores', coalesce((select jsonb_agg(jsonb_build_object('setor', z.setor, 'desde', z.dia, 'depois', z.dia > d, 'croqui', z.croqui, 'pontos', z.pontos) order by z.setor)
    from (select distinct on (q.local_id, lower(btrim(q.setor))) q.* from public.ans_dedet10_croqui q
      where q.cliente_id = v.cliente_id and q.espaco = v.espaco and (q.local_id is null or v.local_id is null or q.local_id = v.local_id)
      order by q.local_id, lower(btrim(q.setor)), (q.dia <= d) desc, case when q.dia <= d then q.dia end desc, q.dia) z), '[]'));
end $$;

-- ------------------------------------------------------------ 6. acerto do aplicador
-- o dinheiro recebido na porta entra no caixa uma vez só (a conferência de sempre); o troco sai e volta para a mesma gaveta; só o gasto vira lançamento
create or replace function public.ans_dedet10_acertos(p_espaco uuid, p_dia date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := coalesce(p_dia, ans_privado.hoje());
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco) and ans_privado.pode(p_espaco, 'receber'), false) then raise exception 'O seu cargo não permite fazer o acerto.'; end if;
  return jsonb_build_object('dia', d,
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('pessoa', z.u, 'nome', ans_privado.nome_de(p_espaco, z.u), 'dinheiro', z.v, 'n', z.n) order by ans_privado.nome_de(p_espaco, z.u)) from (
      select r.recebido_por u, sum(r.valor) v, count(*) n from public.ans_dedet_recebidos r join public.ans_pedidos p on p.id = r.pedido_id
      where r.espaco = p_espaco and r.forma = 'dinheiro' and r.situacao in ('conferir','conferido') and r.acerto10 is null and (r.recebido_em at time zone 'America/Sao_Paulo')::date = d and ans_privado.na_unidade(p_espaco, p.unidade_id)
      group by 1) z), '[]'),
    'equipe', coalesce((select jsonb_agg(jsonb_build_object('id', m.usuario, 'nome', ans_privado.nome_de(p_espaco, m.usuario)) order by ans_privado.nome_de(p_espaco, m.usuario)) from public.nexo_membros m where m.espaco = p_espaco), '[]'),
    'feitos', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nome', ans_privado.nome_de(p_espaco, x.pessoa), 'troco', x.troco, 'recebido', x.recebido, 'gasto', x.gasto, 'motivo', x.motivo, 'devolver', x.devolver, 'devolvido', x.devolvido, 'em', x.em) order by x.em desc)
      from public.ans_dedet10_acerto x where x.espaco = p_espaco and x.dia = d and x.cancelado_em is null and (x.unidade_id is null or ans_privado.na_unidade(p_espaco, x.unidade_id))), '[]'));
end $$;
create or replace function public.ans_dedet10_acerto(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := ans_privado.dd_uuid(p, 'pessoa'); d date := coalesce(ans_privado.dd_data(p, 'dia'), ans_privado.hoje()); tr numeric := round(coalesce(ans_privado.dd_num(p, 'troco'), 0), 2);
  ga numeric := round(coalesce(ans_privado.dd_num(p, 'gasto'), 0), 2); mo text := ans_privado.dd_txt(p, 'motivo', 160); dv numeric := round(ans_privado.dd_num(p, 'devolveu'), 2);
  rec numeric := 0; i uuid; un uuid; cx uuid; l uuid; r record; devo numeric;
begin
  perform ans_privado.exige(p_espaco, 'receber');
  if u is null or not ans_privado.na_equipe(p_espaco, u) then raise exception 'Escolha a pessoa.'; end if;
  if d > ans_privado.hoje() or d < ans_privado.hoje() - 15 then raise exception 'Escolha um dia dos últimos 15.'; end if;
  if tr < 0 or ga < 0 or tr > 100000 or ga > 100000 then raise exception 'Confira os valores.'; end if;
  if ga > 0 and (mo is null or char_length(mo) < 3) then raise exception 'Escreva com o que gastou.'; end if;
  perform pg_advisory_xact_lock(hashtext('dd10a' || p_espaco::text || u::text));
  insert into public.ans_dedet10_acerto (espaco, pessoa, dia, troco, gasto, motivo, devolver, devolvido, por) values (p_espaco, u, d, tr, ga, mo, 0, 0, auth.uid()) returning id into i;
  for r in select x.id, x.valor, x.situacao, p2.unidade_id from public.ans_dedet_recebidos x join public.ans_pedidos p2 on p2.id = x.pedido_id
      where x.espaco = p_espaco and x.recebido_por = u and x.forma = 'dinheiro' and x.situacao in ('conferir','conferido') and x.acerto10 is null and (x.recebido_em at time zone 'America/Sao_Paulo')::date = d
        and ans_privado.na_unidade(p_espaco, p2.unidade_id) order by x.recebido_em for update of x loop
    if r.situacao = 'conferir' then perform public.ans_dedet_conferir(r.id, true, 'Acerto do dia'); end if;
    update public.ans_dedet_recebidos set acerto10 = i where id = r.id;
    rec := rec + r.valor; un := coalesce(un, r.unidade_id);
  end loop;
  if rec = 0 and tr = 0 and ga = 0 then raise exception 'Não há nada para acertar: escreva o troco ou o gasto.'; end if;
  if un is null then select y into un from ans_privado.minhas_unidades() y limit 1; end if;
  devo := tr + rec - ga;
  if ga > 0 then
    select c.id into cx from public.ans_caixas c where c.espaco = p_espaco and c.unidade_id = un and c.fechado_em is null;
    insert into public.ans_lancamentos (espaco, unidade_id, tipo, descricao, categoria, favorecido, valor, vencimento, pago_em, forma, caixa_id, criado_por)
      values (p_espaco, un, 'saida', left('Gasto na rua: ' || mo, 200), 'Despesas da rua', left(ans_privado.nome_de(p_espaco, u), 80), ga, d, now(), 'dinheiro', cx, auth.uid()) returning id into l;
  end if;
  update public.ans_dedet10_acerto set unidade_id = un, recebido = rec, devolver = devo, devolvido = coalesce(dv, devo), lancamento_id = l where id = i;
  return jsonb_build_object('id', i, 'recebido', rec, 'devolver', devo, 'devolvido', coalesce(dv, devo), 'sem_caixa', ga > 0 and cx is null);
end $$;
create or replace function public.ans_dedet10_acerto_desfazer(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.ans_dedet10_acerto; cx uuid;
begin
  select * into a from public.ans_dedet10_acerto where id = p_id for update; if not found then raise exception 'Acerto não encontrado.'; end if;
  perform ans_privado.exige(a.espaco, 'receber');
  if a.unidade_id is not null then perform ans_privado.exige_unidade(a.espaco, a.unidade_id); end if;
  if a.cancelado_em is not null then raise exception 'Este acerto já foi desfeito.'; end if;
  if a.lancamento_id is not null and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = a.lancamento_id) then
    select c.id into cx from public.ans_caixas c where c.espaco = a.espaco and c.unidade_id = a.unidade_id and c.fechado_em is null;
    insert into public.ans_lancamentos (espaco, unidade_id, tipo, descricao, categoria, valor, vencimento, pago_em, forma, caixa_id, estorno_de, criado_por)
      select espaco, unidade_id, 'entrada', left('Desfeito: ' || descricao, 200), categoria, valor, ans_privado.hoje(), now(), forma, cx, id, auth.uid() from public.ans_lancamentos where id = a.lancamento_id;
  end if;
  update public.ans_dedet_recebidos set acerto10 = null where acerto10 = a.id;
  update public.ans_dedet10_acerto set cancelado_em = now() where id = a.id;
end $$;

-- ------------------------------------------------------------ 7. comissão no retorno em garantia
create or replace function public.ans_dedet10_regra(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco) and ans_privado.pode(p_espaco, 'financeiro'), false) then raise exception 'O seu cargo não permite ver a regra.'; end if;
  return coalesce((select jsonb_build_object('ligada', r.ligada, 'voltou_valor', r.voltou_valor, 'perde', r.perde, 'desde', r.desde) from public.ans_dedet10_regra r where r.espaco = p_espaco), '{"ligada": false, "voltou_valor": 0, "perde": false}');
end $$;
create or replace function public.ans_dedet10_regra_salvar(p_espaco uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v numeric := round(coalesce(ans_privado.dd_num(p, 'voltou_valor'), 0), 2);
begin
  perform ans_privado.exige(p_espaco, 'gestao'); perform ans_privado.exige(p_espaco, 'financeiro');
  if v < 0 or v > 100000 then raise exception 'Confira o valor.'; end if;
  insert into public.ans_dedet10_regra (espaco, ligada, voltou_valor, perde, desde, por) values (p_espaco, coalesce((p ->> 'ligada')::boolean, false), v, coalesce((p ->> 'perde')::boolean, false), ans_privado.hoje(), auth.uid())
    on conflict (espaco) do update set ligada = excluded.ligada, voltou_valor = excluded.voltou_valor, perde = excluded.perde, por = excluded.por, atualizado = now(),
      desde = case when public.ans_dedet10_regra.ligada then public.ans_dedet10_regra.desde else excluded.desde end;
end $$;
-- as linhas de comissão de sempre (10) com a regra da empresa. Com a regra desligada sai exatamente comissao_linhas.
create or replace function ans_privado.dd10_linhas(e uuid, ids uuid[]) returns table (pedido_id uuid, usuario uuid, parte numeric, item text, venda numeric, devolvido numeric, custo numeric, extra numeric, sem_custo boolean, regra text, tipo text, pct numeric, base numeric, valor numeric)
language sql stable security definer set search_path = '' as $$
  with rg as (select * from public.ans_dedet10_regra x where x.espaco = e and x.ligada),
  par as (select t.novo_pedido volta, t.pedido_id primeiro from public.ans_dedet_retornos t where t.espaco = e and t.tipo = 'garantia' and t.novo_pedido is not null
    union select o.retorno_pedido, o.pedido_id from public.ans_dedet_ocorrencias o where o.espaco = e and o.retorno_pedido is not null
    union select p.id, p.garantia_de from public.ans_pedidos p where p.espaco = e and p.garantia_de is not null and not p.garantia_cobra),
  -- só retorno sem cobrança. A regra vale do dia em que foi ligada em diante.
  g as (select par.volta, par.primeiro, (p.etapa = 'concluido' and (p.concluido_em at time zone 'America/Sao_Paulo')::date >= rg.desde) feito
    from par join rg on true join public.ans_pedidos p on p.id = par.volta where p.espaco = e and coalesce(p.total, 0) = 0)
  select l.pedido_id, l.usuario, l.parte, l.item, l.venda, l.devolvido, l.custo, l.extra, l.sem_custo,
    case when x.sim then 'Perdeu: voltou em garantia' else l.regra end, l.tipo, l.pct, l.base, case when x.sim then 0 else l.valor end
  from ans_privado.comissao_linhas(e, ids) l
  cross join lateral (select exists (select 1 from g join rg on rg.perde where g.primeiro = l.pedido_id and g.feito) sim) x
  where not exists (select 1 from g where g.volta = l.pedido_id and g.feito)
  union all
  select p.id, coalesce(cp.usuario, p.responsavel, p.criado_por), coalesce(cp.parte, 100), 'Retorno em garantia', 0::numeric, 0::numeric, 0::numeric, 0::numeric, false, 'Retorno em garantia', 'fixo',
    rg.voltou_valor, coalesce(cp.parte, 100) / 100, case when coalesce(cp.usuario, p.responsavel, p.criado_por) is null then 0 else rg.voltou_valor * coalesce(cp.parte, 100) / 100 end
  from rg join public.ans_pedidos p on p.espaco = e and p.id = any(ids) and p.etapa = 'concluido' left join public.ans_comissao_partes cp on cp.pedido_id = p.id
  where exists (select 1 from g where g.volta = p.id and g.feito) $$;

-- comissão do mês (troca a do 49) e o que ficou devendo de meses pagos (troca a do 44): só muda de onde vêm as linhas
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
  with l as (select * from ans_privado.dd10_linhas(p_espaco, ids) x where x.usuario is not null and (p_usuario is null or x.usuario = p_usuario)),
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
create or replace function ans_privado.g8_dividas(e uuid, u uuid, menos date) returns table (mes date, valor numeric) language sql stable security definer set search_path = '' as $$
  with ms as (select distinct c.mes m from public.ans_comissao_pagas c where c.espaco = e and c.usuario = u and c.mes <> menos and c.mes >= (menos - interval '24 months')),
  s as (select ms.m,
    coalesce((select round(sum(z.v * case when p.total > 0 then least(1, greatest(0, p.pago / p.total)) else 1 end), 2)
      from (select l.pedido_id, sum(l.valor) v from ans_privado.dd10_linhas(e, (select coalesce(array_agg(x.id), '{}') from public.ans_pedidos x where x.espaco = e and x.etapa = 'concluido'
          and x.concluido_em >= ms.m::timestamp at time zone 'America/Sao_Paulo' and x.concluido_em < (ms.m + interval '1 month')::timestamp at time zone 'America/Sao_Paulo')) l where l.usuario = u group by 1) z
      join public.ans_pedidos p on p.id = z.pedido_id), 0) liberado,
    coalesce((select sum(c.valor) from public.ans_comissao_pagas c where c.espaco = e and c.usuario = u and c.mes = ms.m and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = c.lancamento_id)), 0)
    + coalesce((select sum(case when a.mes_pago = ms.m then a.valor else 0 end - case when a.mes_origem = ms.m then a.valor else 0 end) from public.ans_g8_abates a where a.espaco = e and a.usuario = u and (a.mes_pago = ms.m or a.mes_origem = ms.m)
        and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = a.lancamento_id)), 0) pago
    from ms)
  select s.m, s.pago - s.liberado from s where s.pago - s.liberado > 0.004 $$;

-- ------------------------------------------------------------ quem pode chamar o quê
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e, p.proname n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and (p.proname like 'ans\_dedet10\_%' or p.proname in ('ans_dedet9_visita','ans_comissoes_mes'))) or (ns.nspname = 'ans_privado' and (p.proname like 'dd10\_%' or p.proname = 'g8_dividas')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
    if f.e = 'public' and f.n in ('ans_dedet10_rt_ver','ans_dedet10_rt_responder') then execute format('grant execute on function %s to anon', f.s); end if;
  end loop;
end $$;
