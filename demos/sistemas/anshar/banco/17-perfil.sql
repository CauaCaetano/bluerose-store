-- Anshar · perfil da empresa (21/12/2026). Rodar depois do 16. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- O questionário da primeira entrada guarda aqui o ramo, as respostas e as telas que ficam escondidas do menu.
-- Esconder não é bloquear: a tela continua abrindo pelo endereço. Quem grava é só administrador; todo mundo da empresa lê.
-- Guardamos as ESCONDIDAS (e não as ligadas): tela nova que entrar no sistema depois aparece sozinha.

create table if not exists public.ans_perfil (
  espaco uuid primary key references public.nexo_espacos(id) on delete cascade,
  ramo text check (ramo ~ '^[a-z_]{1,30}$'),
  respostas jsonb not null default '{}' check (jsonb_typeof(respostas) = 'object' and char_length(respostas::text) <= 4000),
  escondidas jsonb not null default '[]' check (jsonb_typeof(escondidas) = 'array' and jsonb_array_length(escondidas) <= 300 and char_length(escondidas::text) <= 12000),
  feito_por uuid, feito_em timestamptz not null default now());
alter table public.ans_perfil enable row level security;
revoke all on public.ans_perfil from public, anon, authenticated;
grant select on public.ans_perfil to authenticated;
drop policy if exists le on public.ans_perfil;
create policy le on public.ans_perfil for select to authenticated using (nexo_privado.sou_membro(espaco));

-- campos extras do aparelho ou equipamento do cliente, conforme o ramo (BTU, gás, defeito relatado, acessórios...)
alter table public.ans_equipamentos add column if not exists extra jsonb not null default '{}' check (jsonb_typeof(extra) = 'object' and char_length(extra::text) <= 2000);
grant insert (extra), update (extra) on public.ans_equipamentos to authenticated;

-- ler: qualquer pessoa da empresa. Sem questionário respondido, devolve nulo (o sistema aparece completo).
create or replace function public.ans_perfil_ler(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return (select to_jsonb(x) - 'espaco' from public.ans_perfil x where x.espaco = p_espaco);
end $$;

-- gravar: só administrador, com a gravação liberada. Lista de telas: só textos curtos.
create or replace function public.ans_perfil_gravar(p_espaco uuid, p_ramo text, p_respostas jsonb, p_escondidas jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco);
  if not ans_privado.pode(p_espaco, 'admin') then raise exception 'Só o administrador monta o sistema da empresa.'; end if;
  if p_ramo is not null and p_ramo !~ '^[a-z_]{1,30}$' then raise exception 'Ramo inválido.'; end if;
  if p_respostas is null or jsonb_typeof(p_respostas) <> 'object' then raise exception 'Respostas inválidas.'; end if;
  if p_escondidas is null or jsonb_typeof(p_escondidas) <> 'array' or exists (select 1 from jsonb_array_elements(p_escondidas) v where jsonb_typeof(v) <> 'string' or char_length(v #>> '{}') not between 1 and 80) then raise exception 'Lista de telas inválida.'; end if;
  insert into public.ans_perfil (espaco, ramo, respostas, escondidas, feito_por, feito_em) values (p_espaco, p_ramo, p_respostas, p_escondidas, auth.uid(), now())
    on conflict (espaco) do update set ramo = excluded.ramo, respostas = excluded.respostas, escondidas = excluded.escondidas, feito_por = excluded.feito_por, feito_em = excluded.feito_em;
  return public.ans_perfil_ler(p_espaco);
end $$;

revoke all on function public.ans_perfil_ler(uuid) from public, anon;
revoke all on function public.ans_perfil_gravar(uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.ans_perfil_ler(uuid) to authenticated;
grant execute on function public.ans_perfil_gravar(uuid, text, jsonb, jsonb) to authenticated;
