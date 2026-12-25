-- Anshar 62: custo do prato pelos ingredientes. Cada produto guarda a sua receita; mudou o preço de um ingrediente, o custo muda em todos os pratos que usam.
create table if not exists public.ans_receitas (item_id uuid primary key references public.ans_itens(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade, linhas jsonb not null, mudado timestamptz not null default now());
create index if not exists ans_receitas_e on public.ans_receitas (espaco);
alter table public.ans_receitas enable row level security; revoke all on public.ans_receitas from public, anon, authenticated;

create or replace function ans_privado.rc_custo(p jsonb) returns numeric language sql immutable set search_path = '' as $$
  select coalesce(round(sum((x ->> 'qtd')::numeric * (x ->> 'preco')::numeric * case when x ->> 'un' in ('g','ml') then 0.001 else 1 end), 2), 0) from jsonb_array_elements(p) x $$;

create or replace function public.ans_receita_ver(p_espaco uuid, p_item uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) then raise exception 'Empresa não encontrada.'; end if;
  perform ans_privado.exige(p_espaco, 'estoque');
  if not coalesce(ans_privado.acao(p_espaco, 'custo'), false) then raise exception 'O seu cargo não permite ver custo e lucro.'; end if;
  return jsonb_build_object('linhas', coalesce((select r.linhas from public.ans_receitas r where r.espaco = p_espaco and r.item_id = p_item), '[]'),
    'outros', coalesce((select jsonb_agg(jsonb_build_object('nome', l ->> 'nome', 'por', l ->> 'por', 'preco', (l ->> 'preco')::numeric, 'prato', i.nome) order by r.mudado desc)
      from public.ans_receitas r join public.ans_itens i on i.id = r.item_id cross join lateral jsonb_array_elements(r.linhas) l where r.espaco = p_espaco and i.ativo and r.item_id is distinct from p_item), '[]'));
end $$;

create or replace function public.ans_receita_salvar(p_item uuid, p_linhas jsonb, p_outros boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.ans_itens; x jsonb; l jsonb := '[]'; c numeric; r record; nv jsonb; ant numeric; mud jsonb := '[]'; n text;
begin
  select * into s from public.ans_itens where id = p_item for update;
  if s.id is null or not coalesce(nexo_privado.sou_membro(s.espaco), false) then raise exception 'Produto não encontrado.'; end if;
  perform ans_privado.exige(s.espaco, 'estoque');
  if not coalesce(ans_privado.acao(s.espaco, 'custo'), false) then raise exception 'O seu cargo não permite ver custo e lucro.'; end if;
  if s.tipo <> 'produto' then raise exception 'A receita é do produto.'; end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) > 60 then raise exception 'A receita vai até 60 ingredientes.'; end if;
  if jsonb_array_length(p_linhas) = 0 then delete from public.ans_receitas where item_id = s.id; return jsonb_build_object('custo', s.custo, 'mudou', mud); end if;
  for x in select * from jsonb_array_elements(p_linhas) loop
    n := left(btrim(coalesce(x ->> 'nome', '')), 80); if n = '' then raise exception 'Falta o nome de um ingrediente.'; end if;
    if not coalesce((x ->> 'un', x ->> 'por') in (('g','kg'), ('kg','kg'), ('ml','l'), ('l','l'), ('un','un')), false) then raise exception 'Confira a medida de %.', n; end if;
    if ans_privado.p8_num(x ->> 'qtd', 'a quantidade de ' || n, 100000) <= 0 or ans_privado.p8_num(x ->> 'preco', 'o preço de ' || n, 100000) <= 0 then raise exception 'Confira a quantidade e o preço de %.', n; end if;
    l := l || jsonb_build_object('nome', n, 'qtd', round((x ->> 'qtd')::numeric, 3), 'un', x ->> 'un', 'por', x ->> 'por', 'preco', round((x ->> 'preco')::numeric, 2));
  end loop;
  c := ans_privado.rc_custo(l);
  insert into public.ans_receitas (item_id, espaco, linhas) values (s.id, s.espaco, l) on conflict (item_id) do update set linhas = excluded.linhas, mudado = now();
  update public.ans_itens set custo = c where id = s.id and custo is distinct from c;
  if coalesce(p_outros, false) then
    for r in select z.item_id, z.linhas, i.nome, i.preco, i.custo from public.ans_receitas z join public.ans_itens i on i.id = z.item_id where z.espaco = s.espaco and z.item_id <> s.id order by z.item_id for update of z, i loop
      select jsonb_agg(coalesce((select o || jsonb_build_object('preco', m -> 'preco') from jsonb_array_elements(l) m where lower(m ->> 'nome') = lower(o ->> 'nome') and m ->> 'por' = o ->> 'por' limit 1), o) order by k) into nv from jsonb_array_elements(r.linhas) with ordinality t(o, k);
      if nv is distinct from r.linhas then
        ant := r.custo; c := ans_privado.rc_custo(nv); update public.ans_receitas set linhas = nv, mudado = now() where item_id = r.item_id; update public.ans_itens set custo = c where id = r.item_id;
        mud := mud || jsonb_build_object('nome', r.nome, 'de', ant, 'para', c, 'preco', r.preco);
      end if;
    end loop;
  end if;
  return jsonb_build_object('custo', ans_privado.rc_custo(l), 'mudou', mud);
end $$;
revoke all on function ans_privado.rc_custo(jsonb) from public, anon, authenticated;
revoke all on function public.ans_receita_ver(uuid, uuid), public.ans_receita_salvar(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.ans_receita_ver(uuid, uuid), public.ans_receita_salvar(uuid, jsonb, boolean) to authenticated;
