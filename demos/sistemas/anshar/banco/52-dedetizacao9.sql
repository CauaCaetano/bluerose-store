-- Anshar · dedetização, parte 9 (22/12/2026). Rodar depois do 46 e do 47. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
--  1. sobra de calda e descarte de produto.   2. rendimento do rótulo (litros pela área).   3. responsável técnico marcado, fila e devolução.
--  4. produtos que não vão juntos.            5. acidente ou derramamento.                  6. entrega de EPI com assinatura.
--  7. motivo do retorno e valor do último serviço.   8. documentos do cliente por local (usa os ans_rf_docs do 41).
-- Redefine ans_privado.dd_rt_pode (do 30): a pessoa marcada como responsável técnico também pode conferir. Nada daqui é lido direto pelo app.

create table if not exists public.ans_dedet9_descarte (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  tipo text not null check (tipo in ('calda','produto')), pedido_id uuid references public.ans_pedidos(id) on delete cascade,
  produto_id uuid references public.ans_dedet_produtos(id) on delete set null, lote_id uuid references public.ans_dedet_lotes(id) on delete set null,
  lotes text check (char_length(lotes) <= 600), qtd numeric(14,3) not null check (qtd > 0), un text check (char_length(un) <= 12),
  motivo text not null check (motivo in ('sobra','vencido','estragado')),
  destino text not null check (destino in ('reaplicada','guardada','separado','recolhida','fornecedor')),
  onde text check (char_length(onde) <= 160), destinado_em date, comprovante text check (char_length(comprovante) <= 4200000),
  estoque numeric(14,4), unidade_id uuid, por uuid, criado timestamptz not null default now(), cancelado_em timestamptz);
create index if not exists ans_dedet9_descarte_e on public.ans_dedet9_descarte (espaco, criado desc);
create table if not exists public.ans_dedet9_rendimento (
  produto_id uuid primary key references public.ans_dedet_produtos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  por_litro numeric(12,3) not null check (por_litro > 0 and por_litro <= 100000), un text not null check (un in ('m2','m3')), por uuid, atualizado timestamptz not null default now());
create table if not exists public.ans_dedet9_par (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  a uuid not null references public.ans_dedet_produtos(id) on delete cascade, b uuid not null references public.ans_dedet_produtos(id) on delete cascade,
  modo text not null default 'avisa' check (modo in ('avisa','impede')), motivo text check (char_length(motivo) <= 200), ativo boolean not null default true,
  criado timestamptz not null default now(), check (a < b));
create unique index if not exists ans_dedet9_par_u on public.ans_dedet9_par (a, b);
create table if not exists public.ans_dedet9_rt (
  espaco uuid primary key references public.nexo_espacos(id) on delete cascade, pessoa uuid not null, atualizado timestamptz not null default now(), por uuid);
create table if not exists public.ans_dedet9_rt_hist (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade, acao text not null check (acao in ('aprovou','devolveu')),
  motivo text check (char_length(motivo) <= 300), por uuid, em timestamptz not null default now());
create index if not exists ans_dedet9_rt_hist_p on public.ans_dedet9_rt_hist (pedido_id, em desc);
create table if not exists public.ans_dedet9_acidente (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid references public.ans_pedidos(id) on delete set null, produto_id uuid references public.ans_dedet_produtos(id) on delete set null,
  tipo text not null check (tipo in ('derramamento','intoxicacao','contato','outro')), gravidade text not null check (gravidade in ('leve','media','grave')),
  quando timestamptz not null default now(), pessoa text check (char_length(pessoa) <= 80), descricao text not null check (char_length(descricao) between 3 and 600),
  providencia text check (char_length(providencia) <= 600),
  foto text check (char_length(foto) <= 400000 and foto ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$'),
  acompanhamento jsonb not null default '[]' check (jsonb_typeof(acompanhamento) = 'array' and jsonb_array_length(acompanhamento) <= 40),
  encerrado_em timestamptz, por uuid, criado timestamptz not null default now());
create index if not exists ans_dedet9_acidente_e on public.ans_dedet9_acidente (espaco, quando desc);
create table if not exists public.ans_dedet9_epi (
  id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade, pessoa uuid not null,
  item text not null check (char_length(item) between 2 and 80), tamanho text check (char_length(tamanho) <= 20), ca text check (char_length(ca) <= 20),
  qtd int not null default 1 check (qtd between 1 and 999), entregue_em date not null, troca boolean not null default false,
  devolvido_em date, devolvido_obs text check (char_length(devolvido_obs) <= 200),
  assinatura text check (char_length(assinatura) <= 90000 and assinatura ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$'), assinado_em timestamptz,
  equip_id uuid references public.ans_equip_venc(id) on delete set null, por uuid, criado timestamptz not null default now());
create index if not exists ans_dedet9_epi_e on public.ans_dedet9_epi (espaco, pessoa, entregue_em desc);
create table if not exists public.ans_dedet9_retorno (
  retorno_id uuid primary key references public.ans_dedet_retornos(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  motivo text not null check (motivo in ('garantia','falha','ausente','comercial')), por uuid, atualizado timestamptz not null default now());
alter table public.ans_rf_docs add column if not exists local_id uuid references public.ans_locais(id) on delete set null;

alter table public.ans_dedet9_descarte enable row level security;
alter table public.ans_dedet9_rendimento enable row level security;
alter table public.ans_dedet9_par enable row level security;
alter table public.ans_dedet9_rt enable row level security;
alter table public.ans_dedet9_rt_hist enable row level security;
alter table public.ans_dedet9_acidente enable row level security;
alter table public.ans_dedet9_epi enable row level security;
alter table public.ans_dedet9_retorno enable row level security;
revoke all on public.ans_dedet9_descarte, public.ans_dedet9_rendimento, public.ans_dedet9_par, public.ans_dedet9_rt, public.ans_dedet9_rt_hist,
  public.ans_dedet9_acidente, public.ans_dedet9_epi, public.ans_dedet9_retorno from public, anon, authenticated;

create or replace function ans_privado.dd9_membro(e uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin if not coalesce(nexo_privado.sou_membro(e), false) then raise exception 'Você não tem acesso a esta empresa.'; end if; end $$;
create or replace function ans_privado.dd9_escritorio(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(nexo_privado.sou_membro(e) and ans_privado.pode(e, 'vertudo'), false) $$;

-- ------------------------------------------------------------ 1. sobra de calda e descarte
-- produto: a quantidade sai do lote (unidade de uso), dos carros e do estoque; calda: só o registro (o produto dela já saiu na aplicação)
create or replace function public.ans_dedet9_descarte(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := ans_privado.dd_uuid(p, 'id'); r public.ans_dedet9_descarte; t text := coalesce(p ->> 'tipo', ''); ds text := coalesce(p ->> 'destino', ''); q numeric := ans_privado.dd_num(p, 'qtd');
  v public.ans_pedidos; a public.ans_aplicacoes; l public.ans_dedet_lotes; d public.ans_dedet_produtos; mo text := coalesce(p ->> 'motivo', ''); onde text := ans_privado.dd_txt(p, 'onde', 160);
  dia date := ans_privado.dd_data(p, 'destinado_em'); arq text := nullif(p ->> 'comprovante', ''); lts text; tem numeric; u uuid; est numeric; resto numeric; tira numeric; z record;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  perform ans_privado.dd9_membro(p_espaco);
  if arq is not null and (char_length(arq) > 4200000 or arq !~ '^data:(application/pdf|image/(png|jpeg|webp));base64,[A-Za-z0-9+/=]+$') then raise exception 'Mande um PDF ou uma foto de até 3 MB.'; end if;
  if dia > ans_privado.hoje() then raise exception 'A data não pode ser no futuro.'; end if;
  if i is not null then
    select * into r from public.ans_dedet9_descarte where id = i and espaco = p_espaco and cancelado_em is null for update; if not found then raise exception 'Registro não encontrado.'; end if;
    perform ans_privado.exige(p_espaco, case when r.tipo = 'produto' then 'cadastra' else 'mover' end);
    if r.tipo = 'calda' and not coalesce(ans_privado.vejo_pedido(r.pedido_id), false) then raise exception 'Registro não encontrado.'; end if;
    if r.destino not in ('guardada','separado') and not coalesce((p ->> 'cancelar')::boolean, false) and r.comprovante is not null then raise exception 'Este registro já está fechado.'; end if;
    if coalesce((p ->> 'cancelar')::boolean, false) then
      if r.comprovante is not null then raise exception 'Já tem comprovante: não dá para desfazer.'; end if;
      if r.tipo = 'produto' then
        update public.ans_dedet_lotes set saldo = case when saldo is null and qtd is null then null else coalesce(saldo, qtd) + r.qtd end where id = r.lote_id and espaco = p_espaco;
        if r.estoque > 0 and r.unidade_id is not null then
          select * into d from public.ans_dedet_produtos where id = r.produto_id and espaco = p_espaco;
          if d.item_id is not null then perform ans_privado.mexe_estoque(p_espaco, d.item_id, r.unidade_id, r.estoque, 'ajuste', 'Descarte desfeito', null); end if;
        end if;
      end if;
      update public.ans_dedet9_descarte set cancelado_em = now() where id = r.id; return r.id;
    end if;
    ds := coalesce(nullif(ds, ''), r.destino);
    if (r.tipo = 'calda' and ds not in ('reaplicada','guardada','recolhida')) or (r.tipo = 'produto' and ds not in ('separado','recolhida','fornecedor')) then raise exception 'Escolha o destino.'; end if;
    if r.tipo = 'produto' and ds <> 'separado' and coalesce(arq, r.comprovante) is null then raise exception 'Anexe o comprovante de quem recolheu ou recebeu.'; end if;
    update public.ans_dedet9_descarte set destino = ds, onde = coalesce(ans_privado.dd_txt(p, 'onde', 160), public.ans_dedet9_descarte.onde), destinado_em = coalesce(dia, ans_privado.hoje()), comprovante = coalesce(arq, comprovante) where id = r.id;
    return r.id;
  end if;
  if q is null or q <= 0 or q > 100000000 then raise exception 'Escreva a quantidade.'; end if;
  if t = 'calda' then
    select * into v from public.ans_pedidos where id = ans_privado.dd_uuid(p, 'pedido_id') and espaco = p_espaco; if not found then raise exception 'Aplicação não encontrada.'; end if;
    perform ans_privado.exige(p_espaco, 'mover');
    if not coalesce(ans_privado.vejo_pedido(v.id), false) or v.etapa in ('orcamento','cancelado') then raise exception 'Esta aplicação não está no seu nome.'; end if;
    select * into a from public.ans_aplicacoes where pedido_id = v.id; if not found then raise exception 'Anote os produtos da aplicação antes.'; end if;
    if q > 10000 then raise exception 'Confira os litros de sobra.'; end if;
    if ds not in ('reaplicada','guardada','recolhida') then raise exception 'Diga o que foi feito com a sobra.'; end if;
    if ds = 'guardada' and onde is null then raise exception 'Escreva como a calda foi identificada e onde ficou.'; end if;
    select left(string_agg(concat_ws(' ', y ->> 'nome', 'lote ' || nullif(y ->> 'lote', '')), ', '), 600) into lts from jsonb_array_elements(a.produtos) y;
    insert into public.ans_dedet9_descarte (espaco, tipo, pedido_id, lotes, qtd, un, motivo, destino, onde, destinado_em, comprovante, por)
      values (p_espaco, 'calda', v.id, lts, q, 'L', 'sobra', ds, onde, ans_privado.hoje(), arq, auth.uid()) returning id into i;
    return i;
  end if;
  if t <> 'produto' then raise exception 'Dados inválidos.'; end if;
  perform ans_privado.exige(p_espaco, 'cadastra');
  select * into l from public.ans_dedet_lotes where id = ans_privado.dd_uuid(p, 'lote_id') and espaco = p_espaco for update; if not found then raise exception 'Escolha o lote.'; end if;
  select * into d from public.ans_dedet_produtos where id = l.produto_id and espaco = p_espaco;
  if mo not in ('vencido','estragado') then raise exception 'Diga por que vai descartar.'; end if;
  if ds not in ('separado','recolhida','fornecedor') then raise exception 'Escolha o destino.'; end if;
  if ds <> 'separado' and arq is null then raise exception 'Anexe o comprovante de quem recolheu ou recebeu.'; end if;
  tem := coalesce(l.saldo, l.qtd); if tem is not null and q > tem then raise exception 'O lote tem só % %.', replace(rtrim(rtrim(tem::text, '0'), '.'), '.', ','), coalesce(d.un_uso, ''); end if;
  if tem is not null then update public.ans_dedet_lotes set saldo = tem - q where id = l.id; end if;
  -- os carros nunca ficam com mais do que o lote tem
  if tem is not null then
    resto := coalesce((select sum(x.qtd) from public.ans_est_local_ddlotes x where x.lote_id = l.id), 0) - greatest(tem - q, 0);
    for z in select x.local_id, x.qtd from public.ans_est_local_ddlotes x where x.lote_id = l.id and x.qtd > 0 order by x.qtd desc loop
      exit when resto <= 0; tira := least(z.qtd, resto); update public.ans_est_local_ddlotes set qtd = qtd - tira where local_id = z.local_id and lote_id = l.id; resto := resto - tira;
    end loop;
  end if;
  if ans_privado.tem(p_espaco, 'estoque') and exists (select 1 from public.ans_itens x where x.id = d.item_id and x.espaco = p_espaco and x.controla) then
    select s.unidade_id into u from public.ans_saldos s where s.item_id = d.item_id and s.espaco = p_espaco order by s.qtd desc limit 1;
    if u is not null then est := round(q / coalesce(nullif(d.fator, 0), 1), 4); if est > 0 then perform ans_privado.mexe_estoque(p_espaco, d.item_id, u, -est, 'perda', left('Descarte de produto ' || mo || ', lote ' || l.lote, 200), null); end if; end if;
  end if;
  insert into public.ans_dedet9_descarte (espaco, tipo, produto_id, lote_id, lotes, qtd, un, motivo, destino, onde, destinado_em, comprovante, estoque, unidade_id, por)
    values (p_espaco, 'produto', d.id, l.id, left(d.nome || ' lote ' || l.lote, 600), q, d.un_uso, mo, ds, onde, coalesce(dia, ans_privado.hoje()), arq, est, u, auth.uid()) returning id into i;
  return i;
end $$;

create or replace function ans_privado.dd9_descarte_json(x public.ans_dedet9_descarte) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'tipo', x.tipo, 'pedido_id', x.pedido_id, 'numero', p.numero, 'cliente', c.nome, 'lotes', x.lotes, 'lote_id', x.lote_id, 'qtd', x.qtd, 'un', x.un, 'motivo', x.motivo,
    'destino', x.destino, 'onde', x.onde, 'quando', x.criado, 'destinado_em', x.destinado_em, 'tem_comprovante', x.comprovante is not null, 'por', ans_privado.nome_de(x.espaco, x.por))
  from (select 1) z left join public.ans_pedidos p on p.id = x.pedido_id left join public.ans_clientes c on c.id = p.cliente_id $$;

create or replace function public.ans_dedet9_descartes(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t boolean;
begin
  perform ans_privado.dd9_membro(p_espaco); t := ans_privado.dd9_escritorio(p_espaco) or coalesce(ans_privado.pode(p_espaco, 'estoque'), false);
  return coalesce((select jsonb_agg(ans_privado.dd9_descarte_json(x) order by x.criado desc) from (select * from public.ans_dedet9_descarte y
    where y.espaco = p_espaco and y.cancelado_em is null and (t or y.por = auth.uid()) order by y.criado desc limit 200) x), '[]');
end $$;
create or replace function public.ans_dedet9_comprovante(p_id uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare r public.ans_dedet9_descarte;
begin
  select * into r from public.ans_dedet9_descarte where id = p_id;
  if not found or not (ans_privado.dd9_escritorio(r.espaco) or coalesce(nexo_privado.sou_membro(r.espaco) and (ans_privado.pode(r.espaco, 'estoque') or r.por = auth.uid()), false)) then raise exception 'Comprovante não encontrado.'; end if;
  return r.comprovante;
end $$;

-- ------------------------------------------------------------ 2. rendimento copiado do rótulo: quantos m² ou m³ um litro de calda cobre
create or replace function public.ans_dedet9_rendimento(p_produto uuid, p_valor text, p_un text) returns void language plpgsql security definer set search_path = '' as $$
declare d public.ans_dedet_produtos; v numeric := ans_privado.dd_num(jsonb_build_object('v', p_valor), 'v');
begin
  select * into d from public.ans_dedet_produtos where id = p_produto; if not found then raise exception 'Produto não encontrado.'; end if;
  perform ans_privado.exige(d.espaco, 'cadastra');
  if v is null then delete from public.ans_dedet9_rendimento where produto_id = d.id; return; end if;
  if v <= 0 or v > 100000 or p_un is null or p_un not in ('m2','m3') then raise exception 'Confira o rendimento do rótulo.'; end if;
  insert into public.ans_dedet9_rendimento (produto_id, espaco, por_litro, un, por) values (d.id, d.espaco, v, p_un, auth.uid())
    on conflict (produto_id) do update set por_litro = excluded.por_litro, un = excluded.un, por = excluded.por, atualizado = now();
end $$;

-- ------------------------------------------------------------ 4. produtos que não podem ir juntos (a empresa cadastra pelo rótulo)
create or replace function public.ans_dedet9_par(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := ans_privado.dd_uuid(p, 'id'); x uuid := ans_privado.dd_uuid(p, 'a'); y uuid := ans_privado.dd_uuid(p, 'b'); m text := coalesce(p ->> 'modo', 'avisa');
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if i is not null and coalesce((p ->> 'tirar')::boolean, false) then
    update public.ans_dedet9_par set ativo = false where id = i and espaco = p_espaco; if not found then raise exception 'Par não encontrado.'; end if; return i;
  end if;
  if x is null or y is null or x = y then raise exception 'Escolha dois produtos diferentes.'; end if;
  if (select count(*) from public.ans_dedet_produtos d where d.id in (x, y) and d.espaco = p_espaco) <> 2 then raise exception 'Produto não encontrado.'; end if;
  if m not in ('avisa','impede') then raise exception 'Escolha se o sistema avisa ou impede.'; end if;
  insert into public.ans_dedet9_par (espaco, a, b, modo, motivo) values (p_espaco, least(x, y), greatest(x, y), m, ans_privado.dd_txt(p, 'motivo', 200))
    on conflict (a, b) do update set modo = excluded.modo, motivo = excluded.motivo, ativo = true returning id into i;
  return i;
end $$;
-- rendimentos e pares: todo mundo da empresa lê (o aplicador precisa na hora)
create or replace function public.ans_dedet9_regras(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ans_privado.dd9_membro(p_espaco);
  return jsonb_build_object(
    'rendimentos', coalesce((select jsonb_object_agg(r.produto_id, jsonb_build_object('por_litro', r.por_litro, 'un', r.un)) from public.ans_dedet9_rendimento r where r.espaco = p_espaco), '{}'),
    'pares', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'a', q.a, 'b', q.b, 'na', da.nome, 'nb', db.nome, 'modo', q.modo, 'motivo', q.motivo) order by da.nome, db.nome)
      from public.ans_dedet9_par q join public.ans_dedet_produtos da on da.id = q.a join public.ans_dedet_produtos db on db.id = q.b where q.espaco = p_espaco and q.ativo), '[]'));
end $$;
-- só barra quando o par entra agora: aplicação que já tinha os dois continua podendo ser corrigida (o salvar usa insert ... on conflict)
create or replace function ans_privado.dd9_par_trava() returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; antes jsonb;
begin
  select x.produtos into antes from public.ans_aplicacoes x where x.pedido_id = new.pedido_id;
  select da.nome na, db.nome nb, q.motivo into r from public.ans_dedet9_par q join public.ans_dedet_produtos da on da.id = q.a join public.ans_dedet_produtos db on db.id = q.b
    where q.espaco = new.espaco and q.ativo and q.modo = 'impede'
      and exists (select 1 from jsonb_array_elements(new.produtos) y where y ->> 'produto_id' = q.a::text) and exists (select 1 from jsonb_array_elements(new.produtos) y where y ->> 'produto_id' = q.b::text)
      and not (exists (select 1 from jsonb_array_elements(coalesce(antes, '[]')) y where y ->> 'produto_id' = q.a::text) and exists (select 1 from jsonb_array_elements(coalesce(antes, '[]')) y where y ->> 'produto_id' = q.b::text))
    limit 1;
  if found then raise exception '% e % não podem ir na mesma aplicação (regra da empresa%). Tire um dos dois.', r.na, r.nb, coalesce(': ' || r.motivo, ''); end if;
  return new;
end $$;
drop trigger if exists dd9_par_trava on public.ans_aplicacoes;
create trigger dd9_par_trava before insert or update of produtos on public.ans_aplicacoes for each row execute function ans_privado.dd9_par_trava();

-- ------------------------------------------------------------ 3. responsável técnico: pessoa marcada, fila, aprova ou devolve
-- quem confere (troca a do 30): as mesmas pessoas de antes e a pessoa marcada como responsável técnico
create or replace function ans_privado.dd_rt_pode(e uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.nexo_membros m left join public.ans_config cf on cf.espaco = m.espaco where m.espaco = e and m.usuario = auth.uid()
    and (ans_privado.cargo_de(m.papel, m.permissoes, e) in ('dono','admin','gerente')
      or exists (select 1 from public.ans_dedet9_rt t where t.espaco = e and t.pessoa = m.usuario)
      or (nullif(btrim(cf.resp_tecnico), '') is not null and lower(btrim(m.permissoes ->> 'ans_nome')) = lower(btrim(cf.resp_tecnico))))) $$;

create or replace function ans_privado.dd9_rt_log() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.rt_conferiu_em is not null and new.rt_conferiu_em is distinct from old.rt_conferiu_em then
    insert into public.ans_dedet9_rt_hist (espaco, pedido_id, acao, por) values (new.espaco, new.pedido_id, 'aprovou', new.rt_conferiu_por);
  end if;
  return null;
end $$;
drop trigger if exists dd9_rt_log on public.ans_aplicacoes;
create trigger dd9_rt_log after update of rt_conferiu_em on public.ans_aplicacoes for each row execute function ans_privado.dd9_rt_log();

create or replace function public.ans_dedet9_rt_pessoa(p_espaco uuid, p_pessoa uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if p_pessoa is null then delete from public.ans_dedet9_rt where espaco = p_espaco; return; end if;
  if not ans_privado.na_equipe(p_espaco, p_pessoa) then raise exception 'Essa pessoa não está na equipe.'; end if;
  insert into public.ans_dedet9_rt (espaco, pessoa, por) values (p_espaco, p_pessoa, auth.uid()) on conflict (espaco) do update set pessoa = excluded.pessoa, atualizado = now(), por = excluded.por;
end $$;

create or replace function public.ans_dedet9_rt_fila(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare exige boolean; pode boolean;
begin
  perform ans_privado.dd9_membro(p_espaco);
  select coalesce(c.dd_exige_rt, false) into exige from public.ans_config c where c.espaco = p_espaco;
  pode := coalesce(ans_privado.dd_rt_pode(p_espaco), false);
  return jsonb_build_object('exige', coalesce(exige, false), 'pode', pode, 'gestao', coalesce(ans_privado.pode(p_espaco, 'gestao'), false),
    'pessoa', (select t.pessoa from public.ans_dedet9_rt t where t.espaco = p_espaco),
    'lista', case when not (pode and coalesce(exige, false)) then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object(
        'pedido_id', p.id, 'numero', p.numero, 'cliente', c.nome, 'etapa', p.etapa, 'quando', coalesce(a.inicio, p.concluido_em, p.agendado), 'aplicador', ans_privado.nome_de(p_espaco, p.responsavel),
        'pragas', a.pragas, 'ambientes', a.ambientes, 'produtos', a.produtos,
        'falta', (select coalesce(jsonb_agg(f), '[]') from jsonb_array_elements_text(ans_privado.dedet_pendencias(p.id)) f where f not like 'Falta o responsável técnico conferir%' and f not like 'O RT precisa%'),
        'devolvido', (select jsonb_build_object('motivo', h.motivo, 'em', h.em, 'por', ans_privado.nome_de(p_espaco, h.por)) from public.ans_dedet9_rt_hist h where h.pedido_id = p.id and h.acao = 'devolveu' order by h.em desc limit 1))
        order by coalesce(a.inicio, p.concluido_em, p.agendado))
      from public.ans_aplicacoes a join public.ans_pedidos p on p.id = a.pedido_id left join public.ans_clientes c on c.id = p.cliente_id
      where a.espaco = p_espaco and p.etapa in ('pronto','concluido') and coalesce(p.concluido_em, p.agendado, p.criado) > now() - interval '120 days' and ans_privado.na_unidade(p_espaco, p.unidade_id)
        and not exists (select 1 from public.ans_certificados z where z.pedido_id = p.id and z.substituido_em is null) and not ans_privado.dd_rt_vale(p.id)), '[]') end);
end $$;

create or replace function public.ans_dedet9_rt_decidir(p_pedido uuid, p_ok boolean, p_motivo text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos; m text := left(btrim(coalesce(p_motivo, '')), 300); nm text; cert jsonb;
begin
  select * into v from public.ans_pedidos where id = p_pedido for update; if not found then raise exception 'Aplicação não encontrada.'; end if;
  perform ans_privado.exige(v.espaco);
  if not coalesce(ans_privado.dd_rt_pode(v.espaco) and ans_privado.na_unidade(v.espaco, v.unidade_id), false) then raise exception 'Quem confere é o responsável técnico ou a gestão.'; end if;
  if v.etapa not in ('pronto','concluido') then raise exception 'Esta aplicação ainda não foi feita.'; end if;
  if p_ok is null then raise exception 'Escolha aprovar ou devolver.'; end if;
  select ans_privado.nome_de(v.espaco, auth.uid()) into nm;
  if p_ok then
    update public.ans_aplicacoes set rt_conferiu_em = now(), rt_conferiu_por = auth.uid(), rt_nome = left(nm, 120), rt_hash = ans_privado.dd_rt_hash(v.id) where pedido_id = v.id;
    if not found then raise exception 'Faltam os dados da aplicação.'; end if;
    if v.etapa = 'concluido' and not exists (select 1 from public.ans_certificados z where z.pedido_id = v.id and z.substituido_em is null) and jsonb_array_length(ans_privado.dedet_pendencias(v.id)) = 0 then
      begin cert := ans_privado.dd_emite(v.id, null); exception when others then cert := null; end;
    end if;
  else
    if char_length(m) < 3 then raise exception 'Escreva o que precisa ser corrigido.'; end if;
    update public.ans_aplicacoes set rt_conferiu_em = null, rt_conferiu_por = null, rt_nome = null, rt_hash = null where pedido_id = v.id;
    if not found then raise exception 'Faltam os dados da aplicação.'; end if;
    insert into public.ans_dedet9_rt_hist (espaco, pedido_id, acao, motivo, por) values (v.espaco, v.id, 'devolveu', m, auth.uid());
    insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('O responsável técnico devolveu: ' || m, 300));
  end if;
  return jsonb_build_object('certificado', cert ->> 'codigo');
end $$;

-- ------------------------------------------------------------ o que esta parte mostra dentro de uma aplicação
create or replace function public.ans_dedet9_visita(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  select * into v from public.ans_pedidos where id = p_pedido;
  if not found or not coalesce(nexo_privado.sou_membro(v.espaco) and ans_privado.vejo_pedido(v.id), false) then raise exception 'Aplicação não encontrada.'; end if;
  return jsonb_build_object(
    'sobras', coalesce((select jsonb_agg(ans_privado.dd9_descarte_json(x) order by x.criado) from public.ans_dedet9_descarte x where x.pedido_id = v.id and x.cancelado_em is null), '[]'),
    'acidentes', (select count(*) from public.ans_dedet9_acidente x where x.pedido_id = v.id),
    'rt', (select case when h.acao = 'devolveu' then jsonb_build_object('motivo', h.motivo, 'em', h.em, 'por', ans_privado.nome_de(v.espaco, h.por)) end from public.ans_dedet9_rt_hist h where h.pedido_id = v.id order by h.em desc limit 1));
end $$;

-- ------------------------------------------------------------ 5. acidente ou derramamento
create or replace function public.ans_dedet9_acidente(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := ans_privado.dd_uuid(p, 'id'); r public.ans_dedet9_acidente; pd uuid := ans_privado.dd_uuid(p, 'pedido_id'); pr uuid := ans_privado.dd_uuid(p, 'produto_id');
  t text := coalesce(p ->> 'tipo', ''); g text := coalesce(p ->> 'gravidade', ''); ds text := ans_privado.dd_txt(p, 'descricao', 600); f text := nullif(p ->> 'foto', ''); n text := ans_privado.dd_txt(p, 'nota', 400);
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  perform ans_privado.exige(p_espaco, 'mover');
  if i is not null then
    select * into r from public.ans_dedet9_acidente where id = i and espaco = p_espaco for update;
    if not found or not (ans_privado.dd9_escritorio(p_espaco) or r.por = auth.uid()) then raise exception 'Registro não encontrado.'; end if;
    if r.encerrado_em is not null then raise exception 'Este registro já foi encerrado.'; end if;
    if n is null then raise exception 'Escreva o que foi feito.'; end if;
    if jsonb_array_length(r.acompanhamento) >= 40 then raise exception 'Acompanhamento cheio.'; end if;
    update public.ans_dedet9_acidente set acompanhamento = acompanhamento || jsonb_build_object('em', now(), 'por', ans_privado.nome_de(p_espaco, auth.uid()), 'texto', n),
      encerrado_em = case when coalesce((p ->> 'encerrar')::boolean, false) then now() end where id = r.id;
    return r.id;
  end if;
  if t not in ('derramamento','intoxicacao','contato','outro') then raise exception 'Escolha o que houve.'; end if;
  if g not in ('leve','media','grave') then raise exception 'Escolha a gravidade.'; end if;
  if ds is null or char_length(ds) < 3 then raise exception 'Conte o que aconteceu.'; end if;
  if pd is not null and not exists (select 1 from public.ans_pedidos x where x.id = pd and x.espaco = p_espaco and ans_privado.vejo_pedido(x.id)) then raise exception 'Aplicação não encontrada.'; end if;
  if pr is not null and not exists (select 1 from public.ans_dedet_produtos x where x.id = pr and x.espaco = p_espaco) then raise exception 'Produto não encontrado.'; end if;
  if f is not null and (char_length(f) > 400000 or f !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$') then raise exception 'A foto ficou grande demais ou não é imagem.'; end if;
  insert into public.ans_dedet9_acidente (espaco, pedido_id, produto_id, tipo, gravidade, pessoa, descricao, providencia, foto, por)
    values (p_espaco, pd, pr, t, g, ans_privado.dd_txt(p, 'pessoa', 80), ds, ans_privado.dd_txt(p, 'providencia', 600), f, auth.uid()) returning id into i;
  if pd is not null then insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (p_espaco, pd, 'evento', left('Acidente registrado: ' || ds, 300)); end if;
  return i;
end $$;
create or replace function ans_privado.dd9_acidente_json(x public.ans_dedet9_acidente) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'tipo', x.tipo, 'gravidade', x.gravidade, 'quando', x.quando, 'pessoa', x.pessoa, 'descricao', x.descricao, 'providencia', x.providencia,
    'acompanhamento', x.acompanhamento, 'encerrado_em', x.encerrado_em, 'tem_foto', x.foto is not null, 'por', ans_privado.nome_de(x.espaco, x.por),
    'pedido_id', x.pedido_id, 'numero', p.numero, 'cliente', c.nome, 'produto', d.nome, 'antidoto', d.antidoto)
  from (select 1) z left join public.ans_pedidos p on p.id = x.pedido_id left join public.ans_clientes c on c.id = p.cliente_id left join public.ans_dedet_produtos d on d.id = x.produto_id $$;
create or replace function public.ans_dedet9_acidentes(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t boolean;
begin
  perform ans_privado.dd9_membro(p_espaco); t := ans_privado.dd9_escritorio(p_espaco);
  return jsonb_build_object('ceatox', (select c.ceatox from public.ans_config c where c.espaco = p_espaco),
    'lista', coalesce((select jsonb_agg(ans_privado.dd9_acidente_json(x) order by (x.encerrado_em is not null), x.quando desc) from (select * from public.ans_dedet9_acidente y
      where y.espaco = p_espaco and (t or y.por = auth.uid()) order by y.quando desc limit 100) x), '[]'));
end $$;
create or replace function public.ans_dedet9_acidente_foto(p_id uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare r public.ans_dedet9_acidente;
begin
  select * into r from public.ans_dedet9_acidente where id = p_id;
  if not found or not coalesce(nexo_privado.sou_membro(r.espaco) and (ans_privado.pode(r.espaco, 'vertudo') or r.por = auth.uid()), false) then raise exception 'Foto não encontrada.'; end if;
  return r.foto;
end $$;

-- ------------------------------------------------------------ 6. entrega de EPI. O vencimento vai para "Ferramentas e EPI" (ans_equip_venc, do 47)
create or replace function public.ans_dedet9_epi(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := ans_privado.dd_uuid(p, 'id'); r public.ans_dedet9_epi; u uuid := ans_privado.dd_uuid(p, 'pessoa'); it text := ans_privado.dd_txt(p, 'item', 80); q int := coalesce(ans_privado.dd_num(p, 'qtd'), 1)::int;
  d date := coalesce(ans_privado.dd_data(p, 'entregue_em'), ans_privado.hoje()); vl date := ans_privado.dd_data(p, 'validade'); ca text := ans_privado.dd_txt(p, 'ca', 20); eq uuid; antes uuid := ans_privado.dd_uuid(p, 'troca_de');
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  perform ans_privado.exige(p_espaco);
  if not coalesce(ans_privado.p8_cuida(p_espaco), false) then raise exception 'O seu cargo não permite registrar entrega de EPI.'; end if;
  if i is not null then -- devolução
    select * into r from public.ans_dedet9_epi where id = i and espaco = p_espaco for update; if not found then raise exception 'Entrega não encontrada.'; end if;
    if r.devolvido_em is not null then raise exception 'Já foi devolvido.'; end if;
    d := coalesce(ans_privado.dd_data(p, 'devolvido_em'), ans_privado.hoje()); if d > ans_privado.hoje() or d < r.entregue_em then raise exception 'Confira a data da devolução.'; end if;
    update public.ans_dedet9_epi set devolvido_em = d, devolvido_obs = ans_privado.dd_txt(p, 'obs', 200) where id = r.id;
    update public.ans_equip_venc set ativo = false where id = r.equip_id and espaco = p_espaco;
    return r.id;
  end if;
  if u is null or not ans_privado.na_equipe(p_espaco, u) then raise exception 'Escolha quem recebeu.'; end if;
  if it is null or char_length(it) < 2 then raise exception 'Escreva o que foi entregue.'; end if;
  if q not between 1 and 999 then raise exception 'Confira a quantidade.'; end if;
  if d > ans_privado.hoje() then raise exception 'A entrega não pode ser no futuro.'; end if;
  if antes is not null then
    update public.ans_dedet9_epi set devolvido_em = greatest(d, entregue_em), devolvido_obs = 'Trocado' where id = antes and espaco = p_espaco and pessoa = u and devolvido_em is null;
    if not found then raise exception 'A entrega que seria trocada não foi encontrada.'; end if;
    update public.ans_equip_venc set ativo = false where espaco = p_espaco and id = (select x.equip_id from public.ans_dedet9_epi x where x.id = antes);
  end if;
  if vl is not null then
    insert into public.ans_equip_venc (espaco, tipo, nome, codigo, servico, usuario, proxima) values (p_espaco, 'epi', it, case when ca is not null then left('CA ' || ca, 40) end, 'validade', u, vl) returning id into eq;
  end if;
  insert into public.ans_dedet9_epi (espaco, pessoa, item, tamanho, ca, qtd, entregue_em, troca, equip_id, por) values (p_espaco, u, it, ans_privado.dd_txt(p, 'tamanho', 20), ca, q, d, antes is not null, eq, auth.uid()) returning id into i;
  return i;
end $$;
create or replace function public.ans_dedet9_epi_lista(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t boolean;
begin
  perform ans_privado.dd9_membro(p_espaco); t := coalesce(ans_privado.p8_cuida(p_espaco), false);
  return jsonb_build_object('cuida', coalesce(t and ans_privado.grava(p_espaco), false), 'eu', auth.uid(),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'pessoa', x.pessoa, 'nome', ans_privado.nome_de(p_espaco, x.pessoa), 'item', x.item, 'tamanho', x.tamanho, 'ca', x.ca, 'qtd', x.qtd,
        'entregue_em', x.entregue_em, 'troca', x.troca, 'devolvido_em', x.devolvido_em, 'devolvido_obs', x.devolvido_obs, 'assinado_em', x.assinado_em, 'assinatura', x.assinatura,
        'validade', (select e.proxima from public.ans_equip_venc e where e.id = x.equip_id and e.espaco = p_espaco)) order by x.entregue_em desc, x.criado desc)
      from (select * from public.ans_dedet9_epi y where y.espaco = p_espaco and (t or y.pessoa = auth.uid()) order by y.entregue_em desc limit 500) x), '[]'));
end $$;
-- uma assinatura vale para tudo o que a pessoa ainda não assinou
create or replace function public.ans_dedet9_epi_assinar(p_espaco uuid, p_pessoa uuid, p_assinatura text) returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform ans_privado.exige(p_espaco);
  if p_pessoa is null or not (p_pessoa = auth.uid() or coalesce(ans_privado.p8_cuida(p_espaco), false)) then raise exception 'Só a própria pessoa ou quem entrega o EPI colhe a assinatura.'; end if;
  if p_assinatura is null or char_length(p_assinatura) > 90000 or p_assinatura !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$' then raise exception 'Assine no quadro antes de salvar.'; end if;
  update public.ans_dedet9_epi set assinatura = p_assinatura, assinado_em = now() where espaco = p_espaco and pessoa = p_pessoa and assinatura is null;
  get diagnostics n = row_count; if n = 0 then raise exception 'Não há nada esperando assinatura.'; end if;
  return n;
end $$;

-- ------------------------------------------------------------ 7. retornos: valor do último serviço (só para quem vende ou cuida do dinheiro) e motivo
create or replace function public.ans_dedet9_retornos(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v boolean;
begin
  if not ans_privado.dd9_escritorio(p_espaco) then raise exception 'O seu cargo não permite ver os retornos.'; end if;
  v := coalesce(ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'financeiro'), false);
  return coalesce((select jsonb_object_agg(r.id, jsonb_build_object('motivo', m.motivo,
      'contrato', exists (select 1 from public.ans_contratos k where k.espaco = p_espaco and k.cliente_id = r.cliente_id and k.situacao = 'ativo'),
      'valor', case when v then nullif(p.total, 0) end))
    from public.ans_dedet_retornos r join public.ans_pedidos p on p.id = r.pedido_id left join public.ans_dedet9_retorno m on m.retorno_id = r.id
    where r.espaco = p_espaco and r.situacao in ('aberto','avisado','sem_resposta') and ans_privado.vejo_pedido(p.id)), '{}');
end $$;
create or replace function public.ans_dedet9_retorno_motivo(p_retorno uuid, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_retornos;
begin
  select * into r from public.ans_dedet_retornos where id = p_retorno; if not found then raise exception 'Retorno não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'mover');
  if not (ans_privado.dd9_escritorio(r.espaco) and coalesce(ans_privado.vejo_pedido(r.pedido_id), false)) then raise exception 'Retorno não encontrado.'; end if;
  if coalesce(p_motivo, '') = '' then delete from public.ans_dedet9_retorno where retorno_id = r.id; return; end if;
  if p_motivo not in ('garantia','falha','ausente','comercial') then raise exception 'Escolha o motivo.'; end if;
  insert into public.ans_dedet9_retorno (retorno_id, espaco, motivo, por) values (r.id, r.espaco, p_motivo, auth.uid()) on conflict (retorno_id) do update set motivo = excluded.motivo, por = excluded.por, atualizado = now();
end $$;

-- ------------------------------------------------------------ 8. documentos do cliente por local (o documento é o ans_rf_docs de sempre)
create or replace function public.ans_dedet9_doc_local(p_id uuid, p_local uuid) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_rf_docs := ans_privado.rf7_doc(p_id);
begin
  perform ans_privado.exige(x.espaco, 'cadastra');
  if p_local is not null and not exists (select 1 from public.ans_locais l where l.id = p_local and l.cliente_id = x.cliente_id and l.espaco = x.espaco) then raise exception 'Este local não é deste cliente.'; end if;
  update public.ans_rf_docs set local_id = p_local where id = x.id;
end $$;
create or replace function public.ans_dedet9_docs_locais(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not ans_privado.dd9_escritorio(p_espaco) then raise exception 'O seu cargo não permite ver os documentos.'; end if;
  return coalesce((select jsonb_object_agg(x.id, jsonb_build_object('local_id', l.id, 'local', l.nome)) from public.ans_rf_docs x join public.ans_locais l on l.id = x.local_id where x.espaco = p_espaco), '{}');
end $$;

-- ------------------------------------------------------------ avisos do início e pasta para a vigilância
create or replace function public.ans_dedet9_hoje(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare rt int := 0; h date := ans_privado.hoje();
begin
  perform ans_privado.dd9_membro(p_espaco);
  if coalesce(ans_privado.dd_rt_pode(p_espaco), false) and coalesce((select c.dd_exige_rt from public.ans_config c where c.espaco = p_espaco), false) then
    rt := jsonb_array_length(public.ans_dedet9_rt_fila(p_espaco) -> 'lista');
  end if;
  return jsonb_build_object('rt', rt, 'epi', (select count(*) from public.ans_dedet9_epi x where x.espaco = p_espaco and x.pessoa = auth.uid() and x.assinatura is null and x.devolvido_em is null),
    'docs', case when ans_privado.dd9_escritorio(p_espaco) then (select count(*) from public.ans_rf_docs x where x.espaco = p_espaco and x.vence <= h + coalesce(ans_privado.rf_aviso_dias(p_espaco), 30)) else 0 end);
end $$;
create or replace function public.ans_dedet9_pasta(p_espaco uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c uuid := ans_privado.dd_uuid(p, 'cliente_id'); lid uuid := ans_privado.dd_uuid(p, 'local_id'); i date := coalesce(ans_privado.dd_data(p, 'ini'), ans_privado.hoje() - 365); f date := coalesce(ans_privado.dd_data(p, 'fim'), ans_privado.hoje());
begin
  if not ans_privado.dd9_escritorio(p_espaco) then raise exception 'O seu cargo não permite montar a pasta.'; end if;
  if not exists (select 1 from public.ans_clientes x where x.id = c and x.espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
  return jsonb_build_object(
    'descartes', coalesce((select jsonb_agg(ans_privado.dd9_descarte_json(x) order by x.criado) from public.ans_dedet9_descarte x left join public.ans_pedidos o on o.id = x.pedido_id
      where x.espaco = p_espaco and x.cancelado_em is null and (x.criado at time zone 'America/Sao_Paulo')::date between i and f
        and (x.tipo = 'produto' or (o.cliente_id = c and (lid is null or o.local_id = lid) and ans_privado.vejo_pedido(o.id)))), '[]'),
    'acidentes', coalesce((select jsonb_agg(ans_privado.dd9_acidente_json(x) order by x.quando) from public.ans_dedet9_acidente x join public.ans_pedidos o on o.id = x.pedido_id
      where x.espaco = p_espaco and o.cliente_id = c and (lid is null or o.local_id = lid) and ans_privado.vejo_pedido(o.id) and (x.quando at time zone 'America/Sao_Paulo')::date between i and f), '[]'));
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname like 'ans\_dedet9\_%') or (ns.nspname = 'ans_privado' and (p.proname like 'dd9\_%' or p.proname = 'dd_rt_pode')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
