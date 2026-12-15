-- Hersa 2 / P3 — retrato diário da ponta da cadeia de cada empresa (arquitetura.md 2.3, opcional)
-- Às 23h50 de Brasília (02h50 UTC) grava a última "cadeia" de cada empresa. Também só-inclusão.

create table public.hersa_cadeia_dia (
  espaco    uuid not null references public.nexo_espacos(id) on delete restrict,
  dia       date not null,
  ultimo_id bigint not null,
  cadeia    text not null check (cadeia ~ '^[0-9a-f]{64}$'),
  gravado   timestamptz not null default now(),
  primary key (espaco, dia)
);
alter table public.hersa_cadeia_dia enable row level security;
revoke all on public.hersa_cadeia_dia from public, anon, authenticated, service_role;
grant select on public.hersa_cadeia_dia to authenticated, service_role;
create policy hersa_cadeia_dia_ler on public.hersa_cadeia_dia for select to authenticated using (nexo_privado.sou_membro(espaco));

create trigger hersa_cadeia_dia_trava before update or delete on public.hersa_cadeia_dia
  for each row execute function nexo_privado.hersa_lacre_imutavel();
create trigger hersa_cadeia_dia_trava_truncate before truncate on public.hersa_cadeia_dia
  for each statement execute function nexo_privado.hersa_lacre_imutavel();

create or replace function nexo_privado.hersa_cadeia_dia_gravar() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.hersa_cadeia_dia (espaco, dia, ultimo_id, cadeia)
  select l.espaco, (now() at time zone 'America/Sao_Paulo')::date, l.id, l.cadeia
    from public.hersa_lacres l
   where not exists (select 1 from public.hersa_lacres m where m.espaco = l.espaco and m.anterior = l.cadeia)
  on conflict (espaco, dia) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function nexo_privado.hersa_cadeia_dia_gravar() from public, anon, authenticated, service_role;

select cron.schedule('hersa-cadeia-dia', '50 2 * * *', 'select nexo_privado.hersa_cadeia_dia_gravar()');
