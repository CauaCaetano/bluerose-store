-- Certificado de limpeza de caixa d'água, um por serviço. RDC Anvisa 216/2004 (4.4.4, 4.11.5, 4.11.7) e Portaria CVS-SP 3/2026 (arts. 122 e 176).
-- Só se lê e grava pelas funções. Salvar de novo corrige e mantém o número. Marca no cliente a data de ligar para a próxima limpeza.
create table if not exists public.ans_caixas_dagua (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  numero int not null check (numero > 0), dados jsonb not null check (jsonb_typeof(dados) = 'object'), proxima date, por uuid, criado timestamptz not null default now(), atualizado timestamptz not null default now(), unique (espaco, numero));
alter table public.ans_caixas_dagua enable row level security;
revoke all on public.ans_caixas_dagua from public, anon, authenticated;

create or replace function public.ans_caixa_dagua(p_pedido uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select x.dados || jsonb_build_object('numero', x.numero, 'proxima', x.proxima, 'atualizado', x.atualizado) from public.ans_caixas_dagua x where x.pedido_id = p_pedido and ans_privado.vejo_pedido(p_pedido) $$;

create or replace function public.ans_caixa_dagua_salvar(p_pedido uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; o jsonb := '{}'; k text; cx jsonb; ps jsonb; dia date := ans_privado.dd_data(p, 'dia'); prox date := ans_privado.dd_data(p, 'proxima');
begin
  select * into v from public.ans_pedidos where id = p_pedido; if not found or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Serviço não encontrado.'; end if;
  perform ans_privado.exige(v.espaco, 'mover');
  if v.etapa = 'cancelado' then raise exception 'Este serviço foi cancelado.'; end if;
  if dia is null or dia > ans_privado.hoje() or dia < ans_privado.hoje() - 400 then raise exception 'Confira o dia do serviço.'; end if;
  if prox is not null and (prox <= dia or prox > dia + 370) then raise exception 'Confira a data da próxima limpeza.'; end if;
  if jsonb_typeof(p -> 'caixas') is distinct from 'array' or jsonb_array_length(p -> 'caixas') not between 1 and 10 then raise exception 'Escreva qual caixa foi limpa (até 10).'; end if;
  foreach k in array array['inicio','fim','produto','ativo','registro','concentracao','contato','temperatura','cloro','obs','executor','endereco'] loop o := o || jsonb_build_object(k, ans_privado.dd_txt(p, k, 200)); end loop;
  select jsonb_agg(jsonb_build_object('nome', ans_privado.dd_txt(c, 'nome', 80), 'litros', nullif(least(coalesce(ans_privado.dd_num(c, 'litros'), 0), 9999999), 0), 'material', ans_privado.dd_txt(c, 'material', 40), 'estado', ans_privado.dd_txt(c, 'estado', 120))) into cx from jsonb_array_elements(p -> 'caixas') c where jsonb_typeof(c) = 'object';
  select coalesce(jsonb_agg(left(t, 120)), '[]') into ps from (select t from jsonb_array_elements_text(case when jsonb_typeof(p -> 'passos') = 'array' then p -> 'passos' else '[]' end) t limit 12) q;
  o := jsonb_strip_nulls(o) || jsonb_build_object('dia', dia, 'caixas', coalesce(cx, '[]'), 'passos', ps);
  perform 1 from public.ans_config where espaco = v.espaco for update; -- um número por vez
  insert into public.ans_caixas_dagua (pedido_id, espaco, numero, dados, proxima, por) values (v.id, v.espaco, (select coalesce(max(numero), 0) + 1 from public.ans_caixas_dagua where espaco = v.espaco), o, prox, auth.uid())
    on conflict (pedido_id) do update set dados = excluded.dados, proxima = excluded.proxima, por = excluded.por, atualizado = now();
  -- não passa por cima de outro combinado que ainda vai vencer
  if prox is not null and v.cliente_id is not null then
    update public.ans_clientes set retorno = prox, retorno_nota = 'Limpar a caixa d’água de novo' where id = v.cliente_id and (retorno is null or retorno < ans_privado.hoje() or retorno_nota = 'Limpar a caixa d’água de novo');
  end if;
  return public.ans_caixa_dagua(p_pedido);
end $$;
revoke all on function public.ans_caixa_dagua(uuid), public.ans_caixa_dagua_salvar(uuid, jsonb) from public, anon;
grant execute on function public.ans_caixa_dagua(uuid), public.ans_caixa_dagua_salvar(uuid, jsonb) to authenticated;
