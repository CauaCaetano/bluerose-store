-- Hersa 2 / P3 — lacre no servidor (arquitetura.md 2.3)
-- Tabela só-inclusão: UPDATE, DELETE e TRUNCATE são recusados por gatilho, inclusive para o service role
-- (que também não recebe o privilégio de UPDATE/DELETE). Encadeamento por empresa conferido no próprio banco.
-- Não altera nenhuma tabela existente.

create table public.hersa_lacres (
  id               bigint generated always as identity primary key,
  espaco           uuid not null references public.nexo_espacos(id) on delete restrict,
  tipo             text not null check (tipo in ('aplicacao','mapa_mes','correcao','dossie')),
  ref              text not null check (char_length(ref) between 1 and 80 and ref !~ '[[:cntrl:]]'),
  versao           int  not null default 1 check (versao >= 1),
  hash             text not null check (hash ~ '^[0-9a-f]{64}$'),
  retrato          jsonb not null check (jsonb_typeof(retrato) = 'object' and pg_column_size(retrato) <= 200000),
  anexos           jsonb not null default '[]' check (jsonb_typeof(anexos) = 'array' and jsonb_array_length(anexos) <= 50),
  anterior         text check (anterior is null or anterior ~ '^[0-9a-f]{64}$'),
  cadeia           text not null check (cadeia ~ '^[0-9a-f]{64}$'),
  assinatura       text not null check (assinatura ~ '^[A-Za-z0-9_-]{86}$'),
  chave_id         text not null check (chave_id ~ '^[a-z0-9-]{3,40}$'),
  lacrado_aparelho timestamptz,
  recebido         timestamptz not null default now(),
  autor            uuid not null,
  motivo           text check (motivo is null or char_length(motivo) <= 500),
  constraint hersa_lacres_motivo_versao check (versao = 1 or char_length(btrim(coalesce(motivo, ''))) >= 3),
  constraint hersa_lacres_versao_unica unique (espaco, tipo, ref, versao),
  -- a cadeia da empresa é uma linha só: cada lacre tem no máximo um sucessor
  constraint hersa_lacres_sucessor_unico unique (espaco, anterior)
);
-- só o primeiro lacre da empresa pode não ter anterior
create unique index hersa_lacres_primeiro on public.hersa_lacres (espaco) where anterior is null;

comment on table public.hersa_lacres is 'Hersa: lacres (só inclusão). cadeia = sha256(anterior || hash || recebido ISO-ms UTC); assinatura Ed25519 (base64url) sobre a mensagem canônica v3 (ver supabase/hersa/funcoes/hersa-lacre/nucleo.js).';

alter table public.hersa_lacres enable row level security;
revoke all on public.hersa_lacres from public, anon, authenticated, service_role;
grant select on public.hersa_lacres to authenticated;
grant select, insert on public.hersa_lacres to service_role;
create policy hersa_lacres_ler on public.hersa_lacres for select to authenticated using (nexo_privado.sou_membro(espaco));
-- sem política de insert/update/delete: só a Edge Function hersa-lacre (service role) insere

-- ---------------------------------------------------------------- imutabilidade
create or replace function nexo_privado.hersa_lacre_imutavel() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- única exceção: expurgo LGPD feito por nexo_privado.hersa_lacres_expurgo (dono da função, dentro da transação)
  if tg_op = 'DELETE' and current_setting('hersa.expurgo', true) = 'sim' and current_user = 'postgres' then
    return old;
  end if;
  raise exception 'lacre não se altera nem se apaga' using errcode = 'P0001';
end $$;

create trigger hersa_lacres_trava before update or delete on public.hersa_lacres
  for each row execute function nexo_privado.hersa_lacre_imutavel();
create trigger hersa_lacres_trava_truncate before truncate on public.hersa_lacres
  for each statement execute function nexo_privado.hersa_lacre_imutavel();

-- ---------------------------------------------------------------- encadeamento conferido no banco
create or replace function nexo_privado.hersa_lacre_encadear() returns trigger
language plpgsql set search_path = '' as $$
declare ult text; prox int; esperado text;
begin
  perform pg_advisory_xact_lock(hashtextextended('hersa_lacre:' || new.espaco::text, 0));
  if not exists (select 1 from public.nexo_espacos s where s.id = new.espaco and s.app = 'hersa') then
    raise exception 'hersa: empresa não é da Hersa' using errcode = 'P0001';
  end if;
  -- ponta da cadeia: o lacre cujo valor de cadeia ainda não foi usado como anterior
  select l.cadeia into ult from public.hersa_lacres l
   where l.espaco = new.espaco
     and not exists (select 1 from public.hersa_lacres m where m.espaco = new.espaco and m.anterior = l.cadeia)
   limit 1;
  if new.anterior is distinct from ult then
    raise exception 'hersa_conflito: anterior' using errcode = 'P0001';
  end if;
  select coalesce(max(l.versao), 0) + 1 into prox from public.hersa_lacres l
   where l.espaco = new.espaco and l.tipo = new.tipo and l.ref = new.ref;
  if new.versao <> prox then
    raise exception 'hersa_conflito: versao' using errcode = 'P0001';
  end if;
  if new.recebido <> date_trunc('milliseconds', new.recebido) or abs(extract(epoch from (new.recebido - now()))) > 300 then
    raise exception 'hersa: hora de recebimento inválida' using errcode = 'P0001';
  end if;
  esperado := encode(extensions.digest(coalesce(new.anterior, '') || new.hash
              || to_char(new.recebido at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'sha256'), 'hex');
  if new.cadeia <> esperado then
    raise exception 'hersa: cadeia não confere' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger hersa_lacres_encadear before insert on public.hersa_lacres
  for each row execute function nexo_privado.hersa_lacre_encadear();

-- ---------------------------------------------------------------- permissão (mesma regra de nexo_privado.pode_escrever, com o usuário explícito)
create or replace function nexo_privado.hersa_pode_escrever(p_espaco uuid, p_usuario uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.nexo_espacos s where s.id = p_espaco and s.app = 'hersa'
                   and (s.plano = 'ativo' or (s.plano = 'teste' and s.teste_ate >= current_date)))
     and exists (select 1 from public.nexo_membros m where m.espaco = p_espaco and m.usuario = p_usuario
                   and not coalesce((m.permissoes ->> 'so_leitura')::boolean, false));
$$;
revoke all on function nexo_privado.hersa_pode_escrever(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- RPCs usadas só pela Edge Function (service role)
-- p_hash: se já existe lacre com o mesmo (espaco, tipo, ref, hash), devolve-o em "existente" (reenvio idempotente)
create or replace function public.hersa_lacre_estado(p_espaco uuid, p_usuario uuid, p_tipo text, p_ref text, p_hash text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare ult text; prox int; ex jsonb;
begin
  if p_espaco is null or p_usuario is null or not nexo_privado.hersa_pode_escrever(p_espaco, p_usuario) then
    return jsonb_build_object('erro', 'sem_permissao');
  end if;
  if p_hash is not null then
    select jsonb_build_object('id', l.id, 'versao', l.versao, 'hash', l.hash, 'anterior', l.anterior, 'cadeia', l.cadeia,
             'assinatura', l.assinatura, 'chave_id', l.chave_id,
             'recebido', to_char(l.recebido at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
      into ex from public.hersa_lacres l
     where l.espaco = p_espaco and l.tipo = p_tipo and l.ref = p_ref and l.hash = p_hash
     order by l.versao desc limit 1;
    if ex is not null then return jsonb_build_object('ok', true, 'existente', ex); end if;
  end if;
  select l.cadeia into ult from public.hersa_lacres l
   where l.espaco = p_espaco
     and not exists (select 1 from public.hersa_lacres m where m.espaco = p_espaco and m.anterior = l.cadeia)
   limit 1;
  select coalesce(max(l.versao), 0) + 1 into prox from public.hersa_lacres l
   where l.espaco = p_espaco and l.tipo = p_tipo and l.ref = p_ref;
  return jsonb_build_object('ok', true, 'versao', prox, 'anterior', ult);
end $$;

create or replace function public.hersa_lacre_gravar(
  p_espaco uuid, p_usuario uuid, p_tipo text, p_ref text, p_versao int, p_hash text, p_retrato jsonb, p_anexos jsonb,
  p_anterior text, p_cadeia text, p_assinatura text, p_chave_id text, p_lacrado_aparelho timestamptz,
  p_recebido timestamptz, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare novo bigint;
begin
  if p_espaco is null or p_usuario is null or not nexo_privado.hersa_pode_escrever(p_espaco, p_usuario) then
    return jsonb_build_object('erro', 'sem_permissao');
  end if;
  insert into public.hersa_lacres (espaco, tipo, ref, versao, hash, retrato, anexos, anterior, cadeia, assinatura, chave_id,
                                   lacrado_aparelho, recebido, autor, motivo)
  values (p_espaco, p_tipo, p_ref, p_versao, p_hash, p_retrato, coalesce(p_anexos, '[]'::jsonb), p_anterior, p_cadeia,
          p_assinatura, p_chave_id, p_lacrado_aparelho, p_recebido, p_usuario, nullif(btrim(coalesce(p_motivo, '')), ''))
  returning id into novo;
  return jsonb_build_object('ok', true, 'id', novo);
exception
  when unique_violation then return jsonb_build_object('conflito', true);
  when raise_exception then
    if sqlerrm like 'hersa_conflito%' then return jsonb_build_object('conflito', true); end if;
    return jsonb_build_object('erro', sqlerrm);
  when check_violation then return jsonb_build_object('erro', 'dados_invalidos', 'detalhe', sqlerrm);
end $$;

-- grava a chave Ed25519 do servidor UMA vez (nunca sobrescreve), cifrada como os demais segredos de nexo_config_servidor
create or replace function public.hersa_lacre_chave_gravar(p_valor text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare j jsonb; n int;
begin
  j := p_valor::jsonb;
  if coalesce(j->>'chave_id', '') !~ '^[a-z0-9-]{3,40}$' or coalesce(j->>'privada', '') = '' or coalesce(j->>'publica', '') = '' then
    raise exception 'chave inválida';
  end if;
  insert into public.nexo_config_servidor (chave, valor) values ('hersa_lacre_chave', nexo_privado.cifrar(p_valor))
  on conflict (chave) do nothing;
  get diagnostics n = row_count;
  return n = 1;
end $$;

revoke all on function public.hersa_lacre_estado(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.hersa_lacre_gravar(uuid, uuid, text, text, int, text, jsonb, jsonb, text, text, text, text, timestamptz, timestamptz, text) from public, anon, authenticated;
revoke all on function public.hersa_lacre_chave_gravar(text) from public, anon, authenticated;
grant execute on function public.hersa_lacre_estado(uuid, uuid, text, text, text) to service_role;
grant execute on function public.hersa_lacre_gravar(uuid, uuid, text, text, int, text, jsonb, jsonb, text, text, text, text, timestamptz, timestamptz, text) to service_role;
grant execute on function public.hersa_lacre_chave_gravar(text) to service_role;

-- ---------------------------------------------------------------- expurgo LGPD (só depois do prazo legal de 2 anos)
-- Não é chamado sozinho: ligar em nexo_limpeza_lgpd é tarefa à parte (não alteramos funções existentes aqui).
create or replace function nexo_privado.hersa_lacres_expurgo(p_espaco uuid, p_antes timestamptz) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if p_antes > now() - interval '2 years' then
    raise exception 'expurgo só de lacres com mais de 2 anos';
  end if;
  perform set_config('hersa.expurgo', 'sim', true);
  delete from public.hersa_lacres where espaco = p_espaco and recebido < p_antes;
  get diagnostics n = row_count;
  perform set_config('hersa.expurgo', '', true);
  insert into public.nexo_limpezas (simulacao, resultado)
  values (false, jsonb_build_object('hersa_lacres', n, 'espaco', p_espaco, 'antes', p_antes));
  return n;
end $$;
revoke all on function nexo_privado.hersa_lacres_expurgo(uuid, timestamptz) from public, anon, authenticated, service_role;
