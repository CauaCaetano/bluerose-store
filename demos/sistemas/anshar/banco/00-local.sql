-- Só para teste e demonstração no navegador: imita o que já existe no banco real.
create role anon; create role authenticated; grant usage on schema public to anon, authenticated;
create schema auth; grant usage on schema auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create schema nexo_privado; grant usage on schema nexo_privado to authenticated;
create table public.nexo_espacos (id uuid primary key default gen_random_uuid(), app text, nome text, dono uuid, plano text, teste_ate date);
create table public.nexo_membros (espaco uuid, usuario uuid, email text, papel text, criado timestamptz default now(), permissoes jsonb default '{}', primary key (espaco, usuario));
create table public.nexo_convites (espaco uuid, email text, papel text default 'membro', criado timestamptz default now(), permissoes jsonb, enviado timestamptz, convidado_por text, primary key (espaco, email));
create table public.nexo_assinaturas (id uuid primary key default gen_random_uuid(), usuario uuid, produto text, app text, status text, criado timestamptz default now(), valor numeric, teste_ate date, pago_ate date, proxima_cobranca date);
create table public.nexo_catalogo (id text primary key, nome text, tipo text, mensal numeric, app text, ativo boolean, meses int, nivel text);
create function nexo_privado.pode_escrever(e uuid) returns boolean language sql stable security definer set search_path to '' as $$ select exists (select 1 from public.nexo_espacos s where s.id = e and (s.plano = 'ativo' or (s.plano = 'teste' and s.teste_ate >= current_date))) and exists (select 1 from public.nexo_membros m where m.espaco = e and m.usuario = auth.uid() and not coalesce((m.permissoes ->> 'so_leitura')::boolean, false)) $$;
create function nexo_privado.sou_membro(e uuid) returns boolean language sql stable security definer set search_path to '' as $$ select exists (select 1 from public.nexo_membros m where m.espaco = e and m.usuario = auth.uid()) $$;
create function nexo_privado.sou_dono(e uuid) returns boolean language sql stable security definer set search_path to '' as $$ select exists (select 1 from public.nexo_membros m where m.espaco = e and m.usuario = auth.uid() and m.papel = 'dono') $$;
