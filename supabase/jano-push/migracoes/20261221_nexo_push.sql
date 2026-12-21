-- Jano · aviso de vencimento do plano por Web Push (chega com o app fechado). 21/12/2026.
-- Só objetos novos com prefixo nexo_push. Não altera tabela, função ou edge function existentes.
-- Os segredos (chave VAPID privada, segredo do cron e a URL da função) ficam no Vault, criados à parte:
--   nexo_push_vapid_privada, nexo_push_vapid_publica, nexo_push_cron, nexo_push_url

create table public.nexo_push_inscricoes (
  id bigint generated always as identity primary key,
  usuario uuid not null default auth.uid() references auth.users (id) on delete cascade,
  app text not null check (app ~ '^[a-z0-9-]{2,40}$'),
  endpoint text not null unique check (endpoint ~ '^https://[^\s]+$' and length(endpoint) between 20 and 1000),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]+={0,2}$' and length(p256dh) between 80 and 100),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]+={0,2}$' and length(auth) between 16 and 32),
  criado timestamptz not null default now(),
  ultimo_aviso date
);
create index nexo_push_inscricoes_usuario on public.nexo_push_inscricoes (usuario, app);

alter table public.nexo_push_inscricoes enable row level security;
revoke all on public.nexo_push_inscricoes from anon, authenticated, public;
grant select, insert, delete on public.nexo_push_inscricoes to authenticated;

create policy nexo_push_ve on public.nexo_push_inscricoes for select to authenticated using (usuario = (select auth.uid()));
create policy nexo_push_insere on public.nexo_push_inscricoes for insert to authenticated with check (usuario = (select auth.uid()));
create policy nexo_push_apaga on public.nexo_push_inscricoes for delete to authenticated using (usuario = (select auth.uid()));

-- Inscrever este aparelho. Se o mesmo navegador já estava inscrito com outro login, passa para quem está logado agora
-- (só quem tem o navegador conhece o endpoint). No máximo 10 aparelhos por pessoa e app: sai o mais antigo.
create or replace function public.nexo_push_inscrever(p_app text, p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid();
begin
  if eu is null then raise exception 'Entre na conta.' using errcode = '28000'; end if;
  if p_app is null or p_app !~ '^[a-z0-9-]{2,40}$' then raise exception 'app inválido' using errcode = '22023'; end if;
  if not public.nexo_push_endpoint_ok(p_endpoint) then raise exception 'endpoint inválido' using errcode = '22023'; end if;
  insert into public.nexo_push_inscricoes (usuario, app, endpoint, p256dh, auth)
  values (eu, p_app, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set usuario = excluded.usuario, app = excluded.app, p256dh = excluded.p256dh, auth = excluded.auth,
    criado = now(), ultimo_aviso = case when public.nexo_push_inscricoes.usuario = excluded.usuario then public.nexo_push_inscricoes.ultimo_aviso end;
  delete from public.nexo_push_inscricoes where id in (
    select id from public.nexo_push_inscricoes where usuario = eu and app = p_app order by criado desc offset 10);
end $$;

create or replace function public.nexo_push_sair(p_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Entre na conta.' using errcode = '28000'; end if;
  delete from public.nexo_push_inscricoes where endpoint = p_endpoint and usuario = auth.uid();
end $$;

revoke all on function public.nexo_push_inscrever(text, text, text, text) from public, anon;
revoke all on function public.nexo_push_sair(text) from public, anon;
grant execute on function public.nexo_push_inscrever(text, text, text, text) to authenticated;
grant execute on function public.nexo_push_sair(text) to authenticated;

-- Para a edge function nexo-push-aviso (só service_role): os segredos do Vault.
create or replace function public.nexo_push_segredos()
returns jsonb language sql security definer set search_path = '' stable as $$
  select jsonb_object_agg(name, decrypted_secret) from vault.decrypted_secrets
  where name in ('nexo_push_vapid_privada', 'nexo_push_vapid_publica', 'nexo_push_cron');
$$;

-- Para a edge function (só service_role): inscrições a avisar hoje (horário de Brasília).
-- Uma assinatura por pessoa (a mesma escolha do app: ativa > paga > teste > pendente > cancelada > ...).
-- Pix ativo: pago_ate. Teste sem cartão ligado no Mercado Pago: teste_ate. Cancelada: fim do período.
-- Cartão ativo (e teste com cartão) renova sozinho: sem aviso. Sem valor (cortesia): sem aviso.
-- dias: 3 (vence em 3 dias), 0 (vence hoje) ou -1 (venceu ontem). No máximo um aviso por dia por inscrição.
create or replace function public.nexo_push_pendentes(p_app text default 'agendaessencial')
returns table (id bigint, endpoint text, p256dh text, auth text, dias integer)
language sql security definer set search_path = '' stable as $$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date d),
  escolhida as (
    select distinct on (a.usuario) a.usuario, a.status, a.forma, a.mp_id, a.valor, a.teste_ate, a.pago_ate
    from public.nexo_assinaturas a
    where a.app = p_app and a.usuario is not null and coalesce(a.tipo, '') <> 'compra'
    order by a.usuario, array_position(array['ativa','paga','teste','pendente','cancelada','recusada','expirada'], a.status) nulls last, a.criado desc
  ),
  fim as (
    select e.usuario,
      case
        when coalesce(e.valor, 0) = 0 then null
        when e.status = 'ativa' and e.forma = 'pix' then e.pago_ate
        when e.status = 'teste' and not (e.forma = 'cartao' and e.mp_id is not null) then e.teste_ate
        when e.status = 'cancelada' then greatest(e.teste_ate, e.pago_ate)
      end as ate
    from escolhida e
  )
  select i.id, i.endpoint, i.p256dh, i.auth, (f.ate - h.d)::integer as dias
  from fim f cross join hoje h
  join public.nexo_push_inscricoes i on i.usuario = f.usuario and i.app = p_app
  where f.ate is not null and (f.ate - h.d) in (3, 0, -1)
    and (i.ultimo_aviso is null or i.ultimo_aviso < h.d);
$$;

revoke all on function public.nexo_push_segredos() from public, anon, authenticated;
revoke all on function public.nexo_push_pendentes(text) from public, anon, authenticated;
grant execute on function public.nexo_push_segredos() to service_role;
grant execute on function public.nexo_push_pendentes(text) to service_role;

-- Ajuste de segurança (SSRF), mesmo dia: o endpoint só pode ser de um serviço de push conhecido
-- (o host exato ou subdomínio, com ponto antes). Vale na RPC e também no insert direto (constraint).
create or replace function public.nexo_push_endpoint_ok(p_endpoint text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    p_endpoint is not null and length(p_endpoint) between 20 and 1000
    and p_endpoint ~ '^https://[A-Za-z0-9.-]+(/[^\s]*)?$'
    and (select h !~ '\.$' and h !~ '\.\.' and (
           h in ('fcm.googleapis.com','updates.push.services.mozilla.com','notify.windows.com','web.push.apple.com')
           or h like '%.fcm.googleapis.com' or h like '%.updates.push.services.mozilla.com'
           or h like '%.notify.windows.com' or h like '%.web.push.apple.com')
         from (select lower(substring(p_endpoint from '^https://([A-Za-z0-9.-]+)')) as h) x),
    false);
$$;
revoke all on function public.nexo_push_endpoint_ok(text) from public, anon;
grant execute on function public.nexo_push_endpoint_ok(text) to authenticated, service_role;
alter table public.nexo_push_inscricoes add constraint nexo_push_endpoint_host check (public.nexo_push_endpoint_ok(endpoint));
-- nexo_push_inscrever passa a usar: if not public.nexo_push_endpoint_ok(p_endpoint) then raise exception 'endpoint inválido'
