-- Anshar · assistência técnica (21/12/2026). Rodar depois do 17. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- Ficha de entrada do aparelho na OS: tipo, marca, modelo, IMEI ou série, acessórios, estado e defeito relatado.
-- Fotos e assinatura do cliente vão em ans_fotos (pela ans_anexar, que já existe). Quem lê a ficha é quem lê a OS.
-- A senha ou o padrão de desbloqueio fica numa tabela sem acesso nenhum: só sai pela ans_os_senha, para quem vê a OS,
-- nunca em lista nem no comprovante, e some sozinha quando o aparelho é entregue ou a OS é cancelada.

create table if not exists public.ans_os_entrada (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  aparelho text not null default 'celular' check (aparelho in ('celular','notebook','tablet','outro')),
  marca text check (char_length(marca) <= 60), modelo text check (char_length(modelo) <= 80), serie text check (char_length(serie) <= 40),
  acessorios jsonb not null default '[]' check (jsonb_typeof(acessorios) = 'array' and jsonb_array_length(acessorios) <= 12 and char_length(acessorios::text) <= 600),
  estado jsonb not null default '[]' check (jsonb_typeof(estado) = 'array' and jsonb_array_length(estado) <= 12 and char_length(estado::text) <= 600),
  defeito text check (char_length(defeito) <= 1000), obs text check (char_length(obs) <= 500),
  tem_senha boolean not null default false, criado_por uuid default auth.uid(), criado timestamptz not null default now());
create index if not exists ans_os_entrada_e on public.ans_os_entrada (espaco, criado desc);
create index if not exists ans_os_entrada_serie on public.ans_os_entrada (espaco, lower(serie)) where serie is not null;
alter table public.ans_os_entrada enable row level security;
revoke all on public.ans_os_entrada from public, anon, authenticated;
grant select on public.ans_os_entrada to authenticated;
drop policy if exists le on public.ans_os_entrada;
create policy le on public.ans_os_entrada for select to authenticated using (exists (select 1 from public.ans_pedidos p where p.id = ans_os_entrada.pedido_id));

create table if not exists public.ans_os_senhas (
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  senha text check (char_length(senha) <= 60), padrao text check (padrao ~ '^[1-9](-[1-9]){3,8}$'),
  por uuid, em timestamptz not null default now(), check (senha is not null or padrao is not null));
alter table public.ans_os_senhas enable row level security;
revoke all on public.ans_os_senhas from public, anon, authenticated;

-- receber o aparelho numa chamada só: acha ou cria o cliente pelo telefone, abre a OS, guarda a ficha, a senha e o aparelho no cliente
create or replace function public.ans_receber_aparelho(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare cli uuid; nome text; tel text; ap text; obj text; ped uuid; num int; valor numeric; aprovado boolean; sen text; pad text; eq uuid; ser text; mar text; mode text; ac jsonb; es jsonb;
begin
  perform ans_privado.exige(p_espaco, 'vender');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados do recebimento inválidos.'; end if;
  ap := coalesce(nullif(p ->> 'aparelho', ''), 'celular');
  if ap not in ('celular','notebook','tablet','outro') then raise exception 'Escolha o tipo do aparelho.'; end if;
  mar := nullif(left(btrim(coalesce(p ->> 'marca', '')), 60), ''); mode := nullif(left(btrim(coalesce(p ->> 'modelo', '')), 80), ''); ser := nullif(left(btrim(coalesce(p ->> 'serie', '')), 40), '');
  ac := coalesce(p -> 'acessorios', '[]'); es := coalesce(p -> 'estado', '[]');
  if jsonb_typeof(ac) <> 'array' or jsonb_typeof(es) <> 'array' or exists (select 1 from jsonb_array_elements(ac || es) x where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') not between 1 and 40) then raise exception 'Confira os acessórios e o estado do aparelho.'; end if;
  sen := nullif(left(coalesce(p ->> 'senha', ''), 60), ''); pad := nullif(p ->> 'padrao', '');
  if pad is not null and pad !~ '^[1-9](-[1-9]){3,8}$' then raise exception 'O padrão precisa ligar pelo menos 4 pontos.'; end if;
  valor := round(coalesce(nullif(p ->> 'valor', '')::numeric, 0), 2); aprovado := coalesce((p ->> 'aprovado')::boolean, false);
  if valor < 0 then raise exception 'O valor do orçamento não pode ser negativo.'; end if;
  -- cliente: escolhido, ou achado pelo telefone, ou criado só com nome e telefone
  cli := nullif(p ->> 'cliente_id', '')::uuid;
  if cli is not null then
    if not exists (select 1 from public.ans_clientes c where c.id = cli and c.espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
  else
    nome := left(btrim(coalesce(p ->> 'cliente_nome', '')), 120); tel := left(btrim(coalesce(p ->> 'cliente_telefone', '')), 30);
    if char_length(nome) < 2 then raise exception 'Escreva o nome do cliente.'; end if;
    if char_length(regexp_replace(tel, '\D', '', 'g')) < 10 then raise exception 'Escreva o telefone com DDD: é por ele que o cliente recebe o aviso.'; end if;
    select c.id into cli from public.ans_clientes c where c.espaco = p_espaco and c.ativo and regexp_replace(coalesce(c.telefone, ''), '\D', '', 'g') = regexp_replace(tel, '\D', '', 'g') order by c.criado limit 1;
    if cli is null then
      if not ans_privado.pode(p_espaco, 'cadastra') then raise exception 'O seu cargo não cadastra cliente novo.'; end if;
      insert into public.ans_clientes (espaco, nome, telefone) values (p_espaco, nome, tel) returning id into cli;
    end if;
  end if;
  obj := left(concat_ws(' ', case ap when 'celular' then 'Celular' when 'notebook' then 'Notebook' when 'tablet' then 'Tablet' else 'Aparelho' end, mar, mode), 160);
  ped := public.ans_salvar_pedido(p_espaco, jsonb_build_object(
    'titulo', left('Conserto ' || lower(left(obj, 1)) || substr(obj, 2), 160), 'tipo', 'servico', 'etapa', case when valor > 0 and aprovado then 'fila' else 'orcamento' end,
    'cliente_id', cli, 'objeto', obj, 'responsavel', nullif(p ->> 'responsavel', ''), 'prazo', nullif(p ->> 'previsao', ''), 'garantia_dias', 90, 'ref', nullif(p ->> 'ref', ''), 'unidade_id', nullif(p ->> 'unidade_id', ''),
    'descricao', nullif(left(btrim(coalesce(p ->> 'defeito', '')), 1000), ''),
    'itens', case when valor > 0 then jsonb_build_array(jsonb_build_object('descricao', left('Conserto: ' || coalesce(nullif(btrim(p ->> 'defeito'), ''), obj), 200), 'qtd', 1, 'preco', valor)) else '[]'::jsonb end));
  -- mesmo ref chegando duas vezes (internet caiu e mandou de novo): devolve a OS que já existe
  if exists (select 1 from public.ans_os_entrada x where x.pedido_id = ped) then return (select jsonb_build_object('id', v.id, 'numero', v.numero, 'cliente_id', v.cliente_id) from public.ans_pedidos v where v.id = ped); end if;
  insert into public.ans_os_entrada (pedido_id, espaco, aparelho, marca, modelo, serie, acessorios, estado, defeito, obs, tem_senha)
    values (ped, p_espaco, ap, mar, mode, ser, ac, es, nullif(left(btrim(coalesce(p ->> 'defeito', '')), 1000), ''), nullif(left(btrim(coalesce(p ->> 'obs', '')), 500), ''), sen is not null or pad is not null);
  if sen is not null or pad is not null then insert into public.ans_os_senhas (pedido_id, espaco, senha, padrao, por) values (ped, p_espaco, sen, pad, auth.uid()); end if;
  -- o aparelho fica no cadastro do cliente (acha pelo IMEI ou série, senão pelo nome)
  select e.id into eq from public.ans_equipamentos e where e.cliente_id = cli and ((ser is not null and lower(e.serie) = lower(ser)) or (ser is null and lower(e.nome) = lower(obj))) limit 1;
  if eq is null then insert into public.ans_equipamentos (espaco, cliente_id, nome, marca, serie, extra) values (p_espaco, cli, obj, mar, ser, jsonb_build_object('aparelho', ap)); end if;
  select numero into num from public.ans_pedidos where id = ped;
  return jsonb_build_object('id', ped, 'numero', num, 'cliente_id', cli);
end $$;

-- a senha do aparelho: só para quem vê a OS
create or replace function public.ans_os_senha(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_pedido is null or not ans_privado.vejo_pedido(p_pedido) then raise exception 'Pedido não encontrado.'; end if;
  return (select jsonb_build_object('senha', s.senha, 'padrao', s.padrao) from public.ans_os_senhas s where s.pedido_id = p_pedido);
end $$;

-- entregou ou cancelou: a senha some
create or replace function ans_privado.os_tira_senha() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.ans_os_senhas where pedido_id = new.id;
  update public.ans_os_entrada set tem_senha = false where pedido_id = new.id and tem_senha;
  return null;
end $$;
drop trigger if exists os_tira_senha on public.ans_pedidos;
create trigger os_tira_senha after update of etapa on public.ans_pedidos for each row when (new.etapa in ('concluido','cancelado') and old.etapa is distinct from new.etapa) execute function ans_privado.os_tira_senha();

revoke all on function public.ans_receber_aparelho(uuid, jsonb) from public, anon;
revoke all on function public.ans_os_senha(uuid) from public, anon;
revoke all on function ans_privado.os_tira_senha() from public, anon, authenticated;
grant execute on function public.ans_receber_aparelho(uuid, jsonb) to authenticated;
grant execute on function public.ans_os_senha(uuid) to authenticated;
