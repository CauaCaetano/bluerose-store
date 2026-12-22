-- Assistência técnica, parte 9: o que apareceu depois de abrir o aparelho (cliente aceita pelo link), peça testada que não serviu,
-- decisão da garantia reclamada, entrega com conta em aberto, aparelho reserva, sucata para peças e peças paradas.
-- Roda depois do 45. Pode rodar de novo sem erro.

-- ------------------------------------------------------------ tabelas
create table if not exists public.ans_os9_achados (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  texto text not null check (char_length(texto) between 5 and 600),
  fotos jsonb not null default '[]',
  token uuid not null unique default gen_random_uuid(),
  cancelado boolean not null default false,
  respondido_em timestamptz, respondeu text check (char_length(respondeu) <= 80), aceitou boolean, obs text check (char_length(obs) <= 400),
  por uuid default auth.uid(), em timestamptz not null default clock_timestamp());
create index if not exists ans_os9_achados_p on public.ans_os9_achados (pedido_id);
create table if not exists public.ans_os9_garantia (
  id uuid not null default gen_random_uuid(),
  pedido_id uuid primary key references public.ans_pedidos(id) on delete cascade,
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  diagnostico text not null check (char_length(diagnostico) between 3 and 600),
  decisao text not null check (decisao in ('cobre','nao')),
  motivo text not null check (char_length(motivo) between 3 and 300),
  foto text check (char_length(foto) <= 400000 and foto ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'),
  linha_id uuid, por uuid, em timestamptz not null default clock_timestamp());
create table if not exists public.ans_os9_naoserviu (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  pedido_id uuid not null references public.ans_pedidos(id) on delete cascade,
  item_id uuid references public.ans_itens(id) on delete set null,
  unidade_id uuid references public.ans_unidades(id) on delete set null,
  rma_id uuid references public.ans_os_rma(id) on delete set null,
  qtd numeric(14,3) not null check (qtd > 0),
  destino text not null check (destino in ('estoque','defeito','estragou')),
  motivo text not null check (char_length(motivo) between 3 and 300),
  baixou boolean not null default false,
  volta text not null default 'fora' check (volta in ('fora','voltou','perdido')),
  por uuid default auth.uid(), em timestamptz not null default clock_timestamp());
create index if not exists ans_os9_naoserviu_p on public.ans_os9_naoserviu (pedido_id);
create index if not exists ans_os9_naoserviu_r on public.ans_os9_naoserviu (rma_id);
create table if not exists public.ans_os9_config (
  espaco uuid primary key references public.nexo_espacos(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  conta_modo text not null default 'avisar' check (conta_modo in ('avisar','gestao')));
create table if not exists public.ans_os9_sucata (
  id uuid primary key default gen_random_uuid(),
  espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  unidade_id uuid not null references public.ans_unidades(id) on delete cascade,
  modelo text not null check (char_length(modelo) between 2 and 80), serie text check (char_length(serie) <= 40),
  vendedor_nome text not null check (char_length(vendedor_nome) between 3 and 120), vendedor_doc text not null check (char_length(vendedor_doc) between 5 and 30),
  valor numeric(12,2) not null check (valor > 0), forma text not null check (forma in ('dinheiro','pix')), lancamento_id uuid,
  pecas jsonb not null default '[]', desmontado_em timestamptz, por uuid default auth.uid(), em timestamptz not null default clock_timestamp());
create index if not exists ans_os9_sucata_e on public.ans_os9_sucata (espaco, em desc);
-- aparelho reserva usa as ferramentas emprestadas da parte 7 (41); aqui só fica de qual OS saiu
alter table public.ans_rf_ferr_mov add column if not exists pedido_id uuid references public.ans_pedidos(id) on delete set null;

do $$ declare t text; begin
  foreach t in array array['os9_achados','os9_garantia','os9_naoserviu','os9_config','os9_sucata'] loop
    execute format('alter table public.ans_%s enable row level security', t);
    execute format('revoke all on public.ans_%s from public, anon, authenticated', t);
  end loop;
end $$;

-- ------------------------------------------------------------ tudo da parte 9 de uma OS
create or replace function public.ans_os9_os(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos;
begin
  if p_pedido is null or not coalesce(ans_privado.vejo_pedido(p_pedido), false) then raise exception 'Pedido não encontrado.'; end if;
  select * into v from public.ans_pedidos where id = p_pedido;
  return jsonb_build_object(
    'achados', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'texto', a.texto, 'fotos', a.fotos, 'token', a.token, 'em', a.em, 'por', a.por,
      'respondido_em', a.respondido_em, 'respondeu', a.respondeu, 'aceitou', a.aceitou, 'obs', a.obs) order by a.em) from public.ans_os9_achados a where a.pedido_id = v.id and not a.cancelado), '[]'),
    'garantia', (select jsonb_build_object('diagnostico', g.diagnostico, 'decisao', g.decisao, 'motivo', g.motivo, 'foto', g.foto, 'em', g.em, 'por', g.por) from public.ans_os9_garantia g where g.pedido_id = v.id),
    'reserva', case when ans_privado.os7_loja(v.espaco) then coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'nome', f.nome, 'codigo', f.codigo, 'devolver', f.devolver, 'atrasado', f.devolver < ans_privado.hoje()) order by f.devolver)
      from public.ans_rf_ferramentas f where f.espaco = v.espaco and f.cliente_id = v.cliente_id), '[]') else '[]'::jsonb end);
end $$;

-- ------------------------------------------------------------ 1 o que apareceu depois de abrir
create or replace function public.ans_os9_achado(p_pedido uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.os8_pedido(p_pedido); t text := left(btrim(coalesce(p ->> 'texto', '')), 600); fs jsonb := coalesce(p -> 'fotos', '[]'); r uuid;
begin
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if char_length(t) < 5 then raise exception 'Escreva o que apareceu no aparelho.'; end if;
  if jsonb_typeof(fs) <> 'array' or jsonb_array_length(fs) > 3 then raise exception 'Mande até 3 fotos.'; end if;
  if exists (select 1 from jsonb_array_elements(fs) x where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') > 400000 or (x #>> '{}') !~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$') then raise exception 'Uma foto não veio certa. Tire de novo.'; end if;
  if (select count(*) from public.ans_os9_achados a where a.pedido_id = v.id and not a.cancelado) >= 10 then raise exception 'São até 10 registros por OS.'; end if;
  insert into public.ans_os9_achados (espaco, pedido_id, texto, fotos) values (v.espaco, v.id, t, fs) returning id into r;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Apareceu depois de abrir o aparelho: ' || t, 2000));
  return r;
end $$;
create or replace function public.ans_os9_achado_cancelar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.ans_os9_achados; v public.ans_pedidos;
begin
  select * into a from public.ans_os9_achados where id = p_id;
  if not found then raise exception 'Registro não encontrado.'; end if;
  v := ans_privado.os8_pedido(a.pedido_id);
  select * into a from public.ans_os9_achados where id = p_id for update;
  if a.respondido_em is not null then raise exception 'O cliente já respondeu: este registro fica no histórico.'; end if;
  update public.ans_os9_achados set cancelado = true where id = a.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Registro do aparelho aberto retirado: ' || a.texto, 2000));
end $$;
-- página pública do link: só a empresa, o número, o aparelho, o texto e as fotos. Sem nome, valor, senha ou IMEI.
create or replace function public.ans_os9_achado_ver(p_token uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('empresa', cf.nome, 'telefone', cf.telefone, 'numero', p.numero, 'aparelho', p.objeto, 'texto', a.texto, 'fotos', a.fotos, 'em', a.em,
      'respondido_em', a.respondido_em, 'aceitou', a.aceitou, 'expirou', a.respondido_em is null and a.em < now() - interval '60 days')
  from public.ans_os9_achados a join public.ans_pedidos p on p.id = a.pedido_id join public.ans_config cf on cf.espaco = a.espaco
  where a.token = p_token and not a.cancelado and p.etapa <> 'cancelado' $$;
create or replace function public.ans_os9_achado_responder(p_token uuid, p_nome text, p_ok boolean, p_obs text default null) returns void language plpgsql security definer set search_path = '' as $$
declare a public.ans_os9_achados; n text := left(btrim(coalesce(p_nome, '')), 80); o text := nullif(left(btrim(coalesce(p_obs, '')), 400), '');
begin
  select x.* into a from public.ans_os9_achados x join public.ans_pedidos p on p.id = x.pedido_id where x.token = p_token and not x.cancelado and p.etapa <> 'cancelado' for update of x;
  if not found then raise exception 'Link não encontrado.'; end if;
  if a.respondido_em is not null then raise exception 'Este aviso já foi respondido.'; end if;
  if a.em < now() - interval '60 days' then raise exception 'Este link venceu. Fale com a empresa.'; end if;
  if char_length(n) < 2 then raise exception 'Escreva o seu nome.'; end if;
  if p_ok is null then raise exception 'Escolha se você está de acordo.'; end if;
  if not p_ok and o is null then raise exception 'Escreva o que você não aceita.'; end if;
  update public.ans_os9_achados set respondido_em = now(), respondeu = n, aceitou = p_ok, obs = o where id = a.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (a.espaco, a.pedido_id, 'nota',
    left(case when p_ok then 'O cliente aceitou pelo link (' || n || '): ' else 'O cliente NÃO aceitou pelo link (' || n || '): ' end || a.texto || coalesce('. ' || o, ''), 2000));
end $$;

-- ------------------------------------------------------------ 2 peça testada que não serviu: sai da OS sem virar venda
create or replace function public.ans_os9_tirar(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); l public.ans_pedido_itens; i public.ans_itens; d text := coalesce(p ->> 'destino', ''); m text := left(btrim(coalesce(p ->> 'motivo', '')), 300);
  q numeric; s numeric; x jsonb; r uuid; baixa boolean;
begin
  if not (coalesce(ans_privado.pode(v.espaco, 'mover'), false) or coalesce(ans_privado.pode(v.espaco, 'vender'), false)) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if not exists (select 1 from public.ans_os_entrada where pedido_id = v.id) then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  select * into l from public.ans_pedido_itens where id = nullif(p ->> 'linha', '')::uuid and pedido_id = v.id; if not found then raise exception 'Peça não encontrada nesta OS.'; end if;
  select * into i from public.ans_itens where id = l.item_id and espaco = v.espaco and tipo = 'produto'; if not found then raise exception 'Só peça ou produto sai da OS por aqui.'; end if;
  if d not in ('estoque','defeito','estragou') then raise exception 'Escolha o que aconteceu com a peça.'; end if;
  if char_length(m) < 3 then raise exception 'Escreva o que aconteceu com a peça.'; end if;
  q := coalesce(nullif(p ->> 'qtd', '')::numeric, l.qtd);
  if q <= 0 or q > l.qtd then raise exception 'Confira a quantidade.'; end if;
  if d = 'defeito' then
    if exists (select 1 from public.ans_os_rma o where o.pedido_id = v.id and o.item_id = i.id and o.situacao in ('aberta','enviada')) then raise exception 'Já tem troca aberta desta peça com o fornecedor.'; end if;
    select y into x from jsonb_array_elements(public.ans_os_pecas_garantia(v.id)) y where (y ->> 'pedido_id')::uuid = v.id and (y ->> 'item_id')::uuid = i.id limit 1;
    insert into public.ans_os_rma (espaco, pedido_id, item_id, descricao, fornecedor, comprado_em, vence_forn, motivo, por, atualizado_por)
      values (v.espaco, v.id, i.id, left(l.descricao, 200), x ->> 'fornecedor', (x ->> 'comprado_em')::date, (x ->> 'comprado_em')::date + (x ->> 'garantia_forn_dias')::int, m, auth.uid(), auth.uid()) returning id into r;
  end if;
  if q < l.qtd then update public.ans_pedido_itens set qtd = qtd - q where id = l.id; else delete from public.ans_pedido_itens where id = l.id; end if;
  select coalesce(sum(round(qtd * preco, 2)), 0) into s from public.ans_pedido_itens where pedido_id = v.id;
  if s - least(v.desconto, s) < v.pago + (select coalesce(sum(valor), 0) from public.ans_lancamentos where pedido_id = v.id and tipo = 'entrada' and pago_em is null) then raise exception 'O total ficaria menor que o já pago ou combinado a prazo. Devolva a diferença ao cliente antes.'; end if;
  update public.ans_pedidos set subtotal = s, desconto = least(desconto, s), total = s - least(desconto, s) where id = v.id;
  -- o estoque só baixa na entrega: quem não voltou para a prateleira precisa baixar agora
  baixa := d <> 'estoque' and i.controla and coalesce(ans_privado.tem(v.espaco, 'estoque'), false);
  if baixa then
    if d = 'estragou' then perform set_config('ans.razao', 'quebra', true); perform set_config('ans.obs', left('OS ' || v.numero || ': ' || m, 200), true); end if;
    perform ans_privado.mexe_estoque(v.espaco, i.id, v.unidade_id, -q, case when d = 'estragou' then 'perda' else 'devolucao' end,
      left(case when d = 'estragou' then 'Estragou no teste, OS ' else 'Com defeito para troca no fornecedor, OS ' end || v.numero || ': ' || m, 200), null);
    perform set_config('ans.razao', '', true); perform set_config('ans.obs', '', true);
  end if;
  insert into public.ans_os9_naoserviu (espaco, pedido_id, item_id, unidade_id, rma_id, qtd, destino, motivo, baixou) values (v.espaco, v.id, i.id, v.unidade_id, r, q, d, m, baixa);
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left(
    case d when 'estoque' then 'Peça não usada voltou para o estoque: ' when 'defeito' then 'Peça com defeito separada para troca no fornecedor: ' else 'Peça estragou no teste (perda): ' end || l.descricao || '. ' || m, 2000));
end $$;
-- o fornecedor trocou: a peça volta ao estoque. Recusou: vira perda. Vale só para as peças tiradas por aqui
create or replace function ans_privado.os9_rma_estoque() returns trigger language plpgsql security definer set search_path = '' as $$
declare n public.ans_os9_naoserviu; alvo text := case new.situacao when 'trocada' then 'voltou' when 'recusada' then 'perdido' else 'fora' end; mo text;
begin
  select * into n from public.ans_os9_naoserviu where rma_id = new.id and baixou for update;
  if not found or n.volta = alvo or n.item_id is null or n.unidade_id is null then return null; end if;
  mo := left('Troca com o fornecedor: ' || new.descricao, 200);
  if alvo = 'voltou' then perform ans_privado.mexe_estoque(n.espaco, n.item_id, n.unidade_id, n.qtd, 'devolucao', mo, null);
  elsif n.volta = 'voltou' and alvo = 'fora' then perform ans_privado.mexe_estoque(n.espaco, n.item_id, n.unidade_id, -n.qtd, 'devolucao', mo, null);
  elsif alvo = 'perdido' then
    if n.volta = 'fora' then perform ans_privado.mexe_estoque(n.espaco, n.item_id, n.unidade_id, n.qtd, 'devolucao', mo, null); end if;
    perform set_config('ans.razao', 'quebra', true); perform set_config('ans.obs', left('O fornecedor recusou a troca. ' || n.motivo, 200), true);
    perform ans_privado.mexe_estoque(n.espaco, n.item_id, n.unidade_id, -n.qtd, 'perda', mo, null);
    perform set_config('ans.razao', '', true); perform set_config('ans.obs', '', true);
  end if;
  update public.ans_os9_naoserviu set volta = alvo where id = n.id;
  return null;
end $$;
drop trigger if exists os9_rma on public.ans_os_rma;
create trigger os9_rma after update of situacao on public.ans_os_rma for each row execute function ans_privado.os9_rma_estoque();

-- ------------------------------------------------------------ 3 garantia reclamada: diagnóstico e decisão
create or replace function public.ans_os9_garantia(p_pedido uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); g public.ans_os9_garantia; d text := left(btrim(coalesce(p ->> 'diagnostico', '')), 600); dc text := coalesce(p ->> 'decisao', '');
  m text := left(btrim(coalesce(p ->> 'motivo', '')), 300); f text := nullif(p ->> 'foto', ''); val numeric := round(coalesce(nullif(p ->> 'valor', '')::numeric, 0), 2); ca text := coalesce(p ->> 'causa', ''); li uuid; s numeric;
begin
  if not (coalesce(ans_privado.pode(v.espaco, 'vender'), false) or coalesce(ans_privado.pode(v.espaco, 'gestao'), false)) then raise exception 'A decisão da garantia é do balcão ou da gestão.'; end if;
  if v.garantia_de is null then raise exception 'Esta OS não é um retorno de garantia.'; end if;
  if v.etapa in ('concluido','cancelado') then raise exception 'Esta OS já foi encerrada.'; end if;
  if not exists (select 1 from public.ans_os_entrada where pedido_id = v.id) then raise exception 'Esta OS não tem ficha de aparelho.'; end if;
  if dc not in ('cobre','nao') then raise exception 'Escolha: a garantia cobre ou não cobre.'; end if;
  if char_length(d) < 3 then raise exception 'Escreva o que o técnico encontrou.'; end if;
  if char_length(m) < 3 then raise exception 'Escreva o motivo da decisão.'; end if;
  if f is not null and (char_length(f) > 400000 or f !~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$') then raise exception 'A foto não veio certa. Tire de novo.'; end if;
  if val < 0 or val > 100000 then raise exception 'Confira o valor.'; end if;
  select * into g from public.ans_os9_garantia where pedido_id = v.id;
  if g.decisao = 'nao' and (v.resposta = 'aceito' or exists (select 1 from public.ans_os_aprovacoes a where a.pedido_id = v.id)) then raise exception 'O cliente já aprovou o orçamento: a decisão não muda mais.'; end if;
  if g.linha_id is not null then delete from public.ans_pedido_itens where id = g.linha_id and pedido_id = v.id; end if;
  if dc = 'nao' and val > 0 then
    insert into public.ans_pedido_itens (espaco, pedido_id, ordem, descricao, qtd, preco) values (v.espaco, v.id, coalesce((select max(ordem) + 1 from public.ans_pedido_itens where pedido_id = v.id), 0), 'Conserto fora da garantia', 1, val) returning id into li;
  end if;
  select coalesce(sum(round(qtd * preco, 2)), 0) into s from public.ans_pedido_itens where pedido_id = v.id;
  if s - least(v.desconto, s) < v.pago + (select coalesce(sum(valor), 0) from public.ans_lancamentos where pedido_id = v.id and tipo = 'entrada' and pago_em is null) then raise exception 'O total ficaria menor que o já pago ou combinado a prazo. Devolva a diferença ao cliente antes.'; end if;
  if dc = 'nao' then
    update public.ans_pedidos set garantia_cobra = true, subtotal = s, desconto = least(desconto, s), total = s - least(desconto, s), etapa = 'orcamento', resposta = null, resposta_em = null, resposta_nome = null where id = v.id;
    update public.ans_os_entrada set situacao = case when s > 0 then 'aprovacao' else 'diagnostico' end where pedido_id = v.id;
  else
    update public.ans_pedidos set garantia_cobra = false, subtotal = s, desconto = least(desconto, s), total = s - least(desconto, s), etapa = case when g.decisao = 'nao' and etapa = 'orcamento' then 'fila' else etapa end where id = v.id;
  end if;
  insert into public.ans_os9_garantia (pedido_id, espaco, diagnostico, decisao, motivo, foto, linha_id, por) values (v.id, v.espaco, d, dc, m, f, li, auth.uid())
    on conflict (pedido_id) do update set diagnostico = excluded.diagnostico, decisao = excluded.decisao, motivo = excluded.motivo, foto = coalesce(excluded.foto, public.ans_os9_garantia.foto), linha_id = excluded.linha_id, por = excluded.por, em = clock_timestamp();
  if ca not in ('peca','tecnico','novo','mau_uso') then ca := case when dc = 'cobre' then 'peca' else 'mau_uso' end; end if;
  perform public.ans_os_retrabalho_causa(v.id, ca, m);
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left(case when dc = 'cobre' then 'Garantia: cobre. ' else 'Garantia: não cobre, virou orçamento. ' end || m, 2000));
end $$;

-- ------------------------------------------------------------ 4 entrega: o que falta desta OS, o que é dívida antiga e a liberação da gestão
create or replace function public.ans_os9_conta(p_pedido uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.ans_pedidos; h date := ans_privado.hoje();
begin
  if p_pedido is null or not coalesce(ans_privado.vejo_pedido(p_pedido), false) then raise exception 'Pedido não encontrado.'; end if;
  select * into v from public.ans_pedidos where id = p_pedido;
  if not (coalesce(ans_privado.pode(v.espaco, 'vender'), false) or coalesce(ans_privado.pode(v.espaco, 'receber'), false)) then raise exception 'O seu cargo não permite ver a conta.'; end if;
  return jsonb_build_object(
    'falta', greatest(v.total - v.pago, 0),
    'prazo', (select coalesce(sum(valor), 0) from public.ans_lancamentos where pedido_id = v.id and tipo = 'entrada' and pago_em is null),
    'antiga', (select jsonb_build_object('n', count(*), 'total', coalesce(sum(l.valor), 0), 'dias', coalesce(h - min(l.vencimento), 0)) from public.ans_lancamentos l
      where l.espaco = v.espaco and l.cliente_id = v.cliente_id and l.pedido_id is distinct from v.id and l.tipo = 'entrada' and l.pago_em is null and l.estorno_de is null and l.vencimento < h
        and not exists (select 1 from public.ans_lancamentos y where y.estorno_de = l.id)),
    'modo', coalesce((select conta_modo from public.ans_os9_config where espaco = v.espaco), 'avisar'),
    'gestao', coalesce(ans_privado.pode(v.espaco, 'gestao'), false),
    'liberado', (select ans_privado.nome_de(v.espaco, g.por) from public.ans_g8_liberacoes g where g.espaco = v.espaco and g.pedido_id = v.id and g.motivo like 'Entrega com valor em aberto:%' order by g.em desc limit 1),
    'reserva', coalesce((select jsonb_agg(jsonb_build_object('nome', f.nome, 'codigo', f.codigo)) from public.ans_rf_ferramentas f where f.espaco = v.espaco and f.cliente_id = v.cliente_id), '[]'));
end $$;
create or replace function public.ans_os9_conta_modo(p_espaco uuid, p_modo text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.exige(p_espaco, 'gestao');
  if p_modo is null or p_modo not in ('avisar','gestao') then raise exception 'Escolha: só avisar ou exigir a gestão.'; end if;
  insert into public.ans_os9_config (espaco, conta_modo) values (p_espaco, p_modo) on conflict (espaco) do update set conta_modo = excluded.conta_modo;
end $$;
create or replace function public.ans_os9_liberar(p_pedido uuid, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.ans_pedidos := ans_privado.trava_pedido(p_pedido); m text := btrim(coalesce(p_motivo, ''));
begin
  perform ans_privado.exige(v.espaco, 'gestao');
  if v.cliente_id is null then raise exception 'Esta OS não tem cliente.'; end if;
  if char_length(m) < 3 then raise exception 'Escreva o motivo da liberação.'; end if;
  insert into public.ans_g8_liberacoes (espaco, cliente_id, motivo, por, pedido_id) values (v.espaco, v.cliente_id, left('Entrega com valor em aberto: ' || m, 300), auth.uid(), v.id);
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (v.espaco, v.id, 'evento', left('Gestão liberou a entrega com valor em aberto: ' || m, 2000));
end $$;
-- só a conta DESTA OS pode pedir a gestão. Dívida antiga nunca segura a entrega
create or replace function ans_privado.os9_entrega() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(current_setting('ans.limpando', true), '') = '1' then return new; end if;
  if new.total > new.pago and new.cliente_id is not null and exists (select 1 from public.ans_os_entrada f where f.pedido_id = new.id)
    and exists (select 1 from public.ans_os9_config c where c.espaco = new.espaco and c.conta_modo = 'gestao') and not coalesce(ans_privado.pode(new.espaco, 'gestao'), false)
    and not exists (select 1 from public.ans_g8_liberacoes g where g.espaco = new.espaco and g.pedido_id = new.id and g.motivo like 'Entrega com valor em aberto:%') then
    raise exception 'Esta OS está saindo com valor em aberto. A empresa pede a liberação da gestão antes da entrega.';
  end if;
  return new;
end $$;
drop trigger if exists os9_entrega on public.ans_pedidos;
create trigger os9_entrega before update of etapa on public.ans_pedidos for each row when (new.etapa = 'concluido' and old.etapa is distinct from 'concluido') execute function ans_privado.os9_entrega();

-- ------------------------------------------------------------ 5 aparelho reserva
create or replace function public.ans_os9_reserva_lista(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) or not ans_privado.os7_loja(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'nome', f.nome, 'codigo', f.codigo, 'obs', f.obs, 'situacao', f.situacao, 'cliente_id', f.cliente_id,
      'cliente', (select c.nome from public.ans_clientes c where c.id = f.cliente_id), 'devolver', f.devolver, 'atrasado', coalesce(f.devolver < ans_privado.hoje(), false),
      'pedido_id', m.pedido_id, 'numero', (select p.numero from public.ans_pedidos p where p.id = m.pedido_id), 'saiu', case when f.cliente_id is not null then f.desde end)
      order by (f.cliente_id is null), f.devolver, f.nome)
    from public.ans_rf_ferramentas f left join lateral (select x.pedido_id from public.ans_rf_ferr_mov x where x.ferramenta_id = f.id and x.acao = 'emprestimo' and f.cliente_id is not null order by x.em desc limit 1) m on true
    where f.espaco = p_espaco and f.ativo and f.tipo = 'Aparelho para emprestar'), '[]');
end $$;
create or replace function public.ans_os9_reserva(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare a text := coalesce(p ->> 'acao', ''); f public.ans_rf_ferramentas; i uuid := nullif(p ->> 'id', '')::uuid; n text := btrim(coalesce(p ->> 'nome', '')); im text := nullif(btrim(coalesce(p ->> 'imei', '')), '');
  cl uuid := nullif(p ->> 'cliente_id', '')::uuid; pd uuid := nullif(p ->> 'pedido_id', '')::uuid; dv date := nullif(p ->> 'devolver', '')::date; o text := nullif(left(btrim(coalesce(p ->> 'obs', '')), 300), '');
begin
  perform ans_privado.exige(p_espaco);
  if not ans_privado.os7_loja(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if a not in ('novo','emprestar','voltou') then raise exception 'Ação inválida.'; end if;
  if i is null then
    if a = 'voltou' then raise exception 'Escolha o aparelho.'; end if;
    if char_length(n) not between 2 and 80 then raise exception 'Escreva qual é o aparelho reserva.'; end if;
    if char_length(coalesce(im, '')) > 60 then raise exception 'Confira o IMEI.'; end if;
    insert into public.ans_rf_ferramentas (espaco, nome, tipo, codigo) values (p_espaco, n, 'Aparelho para emprestar', im) returning id into i;
  end if;
  select * into f from public.ans_rf_ferramentas where id = i and espaco = p_espaco and tipo = 'Aparelho para emprestar' and ativo for update;
  if not found then raise exception 'Aparelho reserva não encontrado.'; end if;
  if a = 'emprestar' then
    if f.cliente_id is not null or f.com is not null then raise exception 'Este aparelho já está emprestado.'; end if;
    if f.situacao <> 'ok' then raise exception 'Este aparelho está marcado como %.', f.situacao; end if;
    if pd is not null then
      if not coalesce(ans_privado.vejo_pedido(pd), false) then raise exception 'Pedido não encontrado.'; end if;
      select cliente_id into cl from public.ans_pedidos where id = pd and espaco = p_espaco; if not found then raise exception 'Pedido não encontrado.'; end if;
    end if;
    if cl is null or not exists (select 1 from public.ans_clientes c where c.id = cl and c.espaco = p_espaco) then raise exception 'Escolha o cliente.'; end if;
    if dv is null or dv < ans_privado.hoje() or dv > ans_privado.hoje() + 730 then raise exception 'Diga até quando o cliente fica com o aparelho.'; end if;
    update public.ans_rf_ferramentas set cliente_id = cl, devolver = dv, desde = now() where id = f.id;
    insert into public.ans_rf_ferr_mov (espaco, ferramenta_id, acao, cliente_id, por, obs, conferido, pedido_id) values (p_espaco, f.id, 'emprestimo', cl, auth.uid(), o, true, pd);
  elsif a = 'voltou' then
    if f.cliente_id is null then raise exception 'Este aparelho não está emprestado.'; end if;
    update public.ans_rf_ferramentas set cliente_id = null, devolver = null, desde = null where id = f.id;
    insert into public.ans_rf_ferr_mov (espaco, ferramenta_id, acao, cliente_id, por, obs) values (p_espaco, f.id, 'retorno_cliente', f.cliente_id, auth.uid(), o);
  end if;
  return f.id;
end $$;

-- ------------------------------------------------------------ 6 sucata para peças
create or replace function public.ans_os9_sucata_tirar(p_id uuid, p_pecas jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare s public.ans_os9_sucata; x jsonb; it uuid; q numeric; nm text; l jsonb := '[]'; tot_v numeric := 0; tot_q numeric := 0; por_preco boolean := true; parte numeric; c numeric; pr numeric;
begin
  select * into s from public.ans_os9_sucata where id = p_id for update;
  if not found or not coalesce(nexo_privado.sou_membro(s.espaco), false) or not coalesce(ans_privado.na_unidade(s.espaco, s.unidade_id), false) then raise exception 'Sucata não encontrada.'; end if;
  perform ans_privado.exige(s.espaco);
  if not ans_privado.os7_loja(s.espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if s.desmontado_em is not null then raise exception 'As peças deste aparelho já entraram no estoque.'; end if;
  if p_pecas is null or jsonb_typeof(p_pecas) <> 'array' or jsonb_array_length(p_pecas) not between 1 and 30 then raise exception 'Escreva as peças que foram aproveitadas.'; end if;
  for x in select * from jsonb_array_elements(p_pecas) loop
    q := coalesce(nullif(x ->> 'qtd', '')::numeric, 1); nm := btrim(coalesce(x ->> 'nome', '')); it := null;
    if q <= 0 or q > 100 or q <> trunc(q) then raise exception 'Confira a quantidade das peças.'; end if;
    if char_length(nm) not between 2 and 160 then raise exception 'Escreva o nome de cada peça.'; end if;
    select i.id, i.preco into it, pr from public.ans_itens i where i.espaco = s.espaco and i.tipo = 'produto' and i.ativo and lower(i.nome) = lower(nm) order by i.criado limit 1;
    if it is null then
      insert into public.ans_itens (espaco, tipo, nome, categoria, preco, custo, minimo, controla) values (s.espaco, 'produto', nm, 'Peças', 0, 0, 0, true) returning id into it; pr := 0;
    end if;
    if coalesce(pr, 0) <= 0 then por_preco := false; end if;
    tot_v := tot_v + coalesce(pr, 0) * q; tot_q := tot_q + q;
    l := l || jsonb_build_array(jsonb_build_object('item_id', it, 'nome', nm, 'qtd', q, 'preco', coalesce(pr, 0)));
  end loop;
  -- o que foi pago se divide pelo preço de venda das peças; sem preço em alguma, divide igual por unidade
  p_pecas := '[]';
  for x in select * from jsonb_array_elements(l) loop
    it := (x ->> 'item_id')::uuid; q := (x ->> 'qtd')::numeric;
    parte := case when por_preco then s.valor * (x ->> 'preco')::numeric * q / tot_v else s.valor * q / tot_q end;
    c := round(parte / q, 2);
    perform ans_privado.registra_custo(s.espaco, it, s.unidade_id, q, c, left('Sucata ' || s.modelo, 80), 'compra');
    update public.ans_itens set custo = coalesce((select round(h.medio, 2) from public.ans_custo_hist h where h.item_id = it order by h.criado desc limit 1), c) where id = it;
    perform ans_privado.mexe_estoque(s.espaco, it, s.unidade_id, q, 'compra', left('Peça tirada de sucata: ' || s.modelo, 200), null);
    p_pecas := p_pecas || jsonb_build_array(jsonb_build_object('item_id', it, 'nome', x ->> 'nome', 'qtd', q, 'custo', c));
  end loop;
  update public.ans_os9_sucata set pecas = p_pecas, desmontado_em = clock_timestamp() where id = s.id;
end $$;
create or replace function public.ans_os9_sucata_comprar(p_espaco uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid; mo text := btrim(coalesce(p ->> 'modelo', '')); vn text := btrim(coalesce(p ->> 'vendedor_nome', '')); vd text := btrim(coalesce(p ->> 'vendedor_doc', ''));
  val numeric := round(nullif(p ->> 'valor', '')::numeric, 2); fo text := coalesce(nullif(p ->> 'forma', ''), 'dinheiro'); l uuid; r uuid;
begin
  perform ans_privado.exige(p_espaco);
  if not ans_privado.os7_loja(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  u := nullif(p ->> 'unidade_id', '')::uuid;
  if u is null then select id into u from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1; end if;
  if u is null or not exists (select 1 from public.ans_unidades where id = u and espaco = p_espaco) then raise exception 'Escolha a unidade.'; end if;
  perform ans_privado.exige_unidade(p_espaco, u);
  if char_length(mo) < 2 then raise exception 'Escreva o modelo do aparelho.'; end if;
  if val is null or val <= 0 or val > 100000 then raise exception 'Escreva quanto a loja pagou.'; end if;
  if char_length(vn) < 3 then raise exception 'Escreva o nome de quem está vendendo.'; end if;
  if char_length(vd) < 5 then raise exception 'Escreva o documento (RG ou CPF) de quem está vendendo.'; end if;
  if fo not in ('dinheiro','pix') then raise exception 'Escolha dinheiro ou Pix.'; end if;
  insert into public.ans_lancamentos (espaco, unidade_id, tipo, favorecido, descricao, categoria, valor, vencimento, pago_em, forma, caixa_id, criado_por)
    values (p_espaco, u, 'saida', left(vn, 80), left('Compra de sucata para peças: ' || mo, 200), 'Compra de sucata', val, ans_privado.hoje(), now(), fo, ans_privado.caixa(p_espaco, u, fo), auth.uid()) returning id into l;
  insert into public.ans_os9_sucata (espaco, unidade_id, modelo, serie, vendedor_nome, vendedor_doc, valor, forma, lancamento_id)
    values (p_espaco, u, left(mo, 80), nullif(left(btrim(coalesce(p ->> 'serie', '')), 40), ''), left(vn, 120), left(vd, 30), val, fo, l) returning id into r;
  if jsonb_typeof(p -> 'pecas') = 'array' and jsonb_array_length(p -> 'pecas') > 0 then perform public.ans_os9_sucata_tirar(r, p -> 'pecas'); end if;
  return r;
end $$;
create or replace function public.ans_os9_sucata_lista(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare vc boolean;
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) or not ans_privado.os7_loja(p_espaco) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  vc := ans_privado.os7_custo(p_espaco);
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'unidade_id', s.unidade_id, 'modelo', s.modelo, 'serie', s.serie, 'vendedor', s.vendedor_nome, 'valor', case when vc then s.valor end, 'em', s.em, 'desmontado', s.desmontado_em is not null,
      'pecas', coalesce((select jsonb_agg(jsonb_build_object('nome', x ->> 'nome', 'qtd', x -> 'qtd', 'custo', case when vc then x -> 'custo' end)) from jsonb_array_elements(s.pecas) x), '[]')) order by (s.desmontado_em is not null), s.em desc)
    from public.ans_os9_sucata s where s.espaco = p_espaco and s.unidade_id in (select ans_privado.minhas_unidades())), '[]');
end $$;

-- ------------------------------------------------------------ 7 peças paradas e faturamento separado (só quem vê dinheiro)
create or replace function public.ans_os9_dinheiro(p_espaco uuid, p_ini date, p_fim date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo'; f timestamptz := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo';
begin
  if not coalesce(nexo_privado.sou_membro(p_espaco), false) or not (coalesce(ans_privado.pode(p_espaco, 'gestao'), false) or coalesce(ans_privado.pode(p_espaco, 'financeiro'), false)) then raise exception 'Só quem vê o dinheiro da empresa.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 400 then raise exception 'Escolha um período de até um ano.'; end if;
  return (with cls as (select it.id, it.nome, it.custo, it.controla, it.criado, it.ativo, case when it.tipo = 'servico' then 'conserto'
        when it.categoria = 'Seminovos' or exists (select 1 from public.ans_os_usados u where u.item_id = it.id) then 'usados'
        when coalesce(it.categoria, '') ~* '(acess|capa|pel[ií]cula|carregador|cabo|fone|suporte)' then 'acessorios' else 'pecas' end c
      from public.ans_itens it where it.espaco = p_espaco),
    ped as (select p.id, p.total, exists (select 1 from public.ans_os_entrada e where e.pedido_id = p.id) os, (select sum(pi.qtd * pi.preco) from public.ans_pedido_itens pi where pi.pedido_id = p.id) soma
      from public.ans_pedidos p where p.espaco = p_espaco and p.etapa = 'concluido' and p.concluido_em >= i and p.concluido_em < f and p.total > 0 and p.unidade_id in (select ans_privado.minhas_unidades())),
    fat as (select coalesce(cls.c, case when ped.os then 'conserto' else 'acessorios' end) c, pi.qtd * pi.preco * ped.total / ped.soma v
        from ped join public.ans_pedido_itens pi on pi.pedido_id = ped.id left join cls on cls.id = pi.item_id where ped.soma > 0
      union all select case when os then 'conserto' else 'acessorios' end, total from ped where coalesce(soma, 0) <= 0),
    par as (select cls.id, cls.nome, sum(s.qtd) q, round(sum(s.qtd * cls.custo), 2) v, ans_privado.hoje() - (coalesce(
          (select max(m.criado) from public.ans_movimentos m where m.item_id = cls.id and m.tipo = 'venda' and m.qtd < 0),
          (select min(m.criado) from public.ans_movimentos m where m.item_id = cls.id and m.qtd > 0), cls.criado) at time zone 'America/Sao_Paulo')::date dias
      from cls join public.ans_saldos s on s.item_id = cls.id and s.unidade_id in (select ans_privado.minhas_unidades())
      where cls.c = 'pecas' and cls.controla and cls.ativo group by cls.id, cls.nome, cls.criado having sum(s.qtd) > 0)
    select jsonb_build_object(
      'faturamento', (select jsonb_object_agg(k, coalesce((select round(sum(v), 2) from fat where fat.c = k), 0)) from unnest(array['conserto','acessorios','pecas','usados']) k),
      'paradas', (select jsonb_agg(jsonb_build_object('dias', d, 'n', (select count(*) from par where par.dias >= d), 'valor', (select coalesce(sum(v), 0) from par where par.dias >= d)) order by d) from unnest(array[60,90,180]) d),
      'lista', coalesce((select jsonb_agg(jsonb_build_object('nome', z.nome, 'qtd', z.q, 'valor', z.v, 'dias', z.dias) order by z.v desc) from (select * from par where par.dias >= 60 order by v desc limit 30) z), '[]')));
end $$;

-- ------------------------------------------------------------ permissões: só as duas do link abrem sem login
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname in ('ans_os9_os','ans_os9_achado','ans_os9_achado_cancelar','ans_os9_achado_ver','ans_os9_achado_responder','ans_os9_tirar','ans_os9_garantia','ans_os9_conta','ans_os9_conta_modo',
      'ans_os9_liberar','ans_os9_reserva_lista','ans_os9_reserva','ans_os9_sucata_tirar','ans_os9_sucata_comprar','ans_os9_sucata_lista','ans_os9_dinheiro') loop
    execute format('revoke all on function %s from public, anon', f.s);
    execute format('grant execute on function %s to authenticated', f.s);
    if f.n in ('ans_os9_achado_ver','ans_os9_achado_responder') then execute format('grant execute on function %s to anon', f.s); end if;
  end loop;
end $$;
revoke all on function ans_privado.os9_rma_estoque(), ans_privado.os9_entrega() from public, anon, authenticated;
