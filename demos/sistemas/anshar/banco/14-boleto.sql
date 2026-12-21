-- Anshar · boleto com Pix pela conta da PRÓPRIA empresa (21/12/2026). Rodar depois do 13. Manter igual em banco/ e app/banco/.
-- A empresa abre a conta dela no provedor de cobrança (Asaas nesta etapa: sem mensalidade, paga só pelo boleto recebido), gera a chave da API e cola aqui.
-- O Anshar junta os dados da conta a receber, a função anshar-boleto (Supabase Edge Function, pasta supabase/functions/anshar-boleto) registra o boleto
-- (com Pix copia-e-cola junto) na conta da empresa e grava a resposta. Quando o cliente paga, o provedor avisa a função (webhook), que confere o aviso,
-- pergunta de novo ao provedor se o pagamento existe mesmo e só então dá baixa na conta a receber. A Blue Rose não paga boleto e não recebe o dinheiro.
-- A CHAVE da API e o token do aviso nunca voltam para o navegador: ficam em ans_privado.boleto_segredo (sem permissão para anon e authenticated)
-- e só o service_role (a função anshar-boleto) lê, por ans_boleto_segredo.

-- ============================================================ 1. configuração da empresa
create table public.ans_boleto_conf (espaco uuid primary key references public.nexo_espacos(id) on delete cascade,
  provedor text not null default 'asaas' check (provedor in ('asaas')),
  ambiente text not null default 'sandbox' check (ambiente in ('sandbox','producao')),
  multa numeric(5,2) not null default 2 check (multa between 0 and 2),          -- multa por atraso: até 2% (Código de Defesa do Consumidor)
  juros numeric(5,2) not null default 1 check (juros between 0 and 1),          -- juros de mora: até 1% ao mês
  dias_baixa int not null default 30 check (dias_baixa between 1 and 120),      -- dias depois do vencimento em que o boleto deixa de ser aceito pelo banco
  instrucoes text check (char_length(instrucoes) <= 200),
  por uuid default auth.uid(), atualizado timestamptz not null default now());
alter table public.ans_boleto_conf enable row level security; revoke all on public.ans_boleto_conf from public, anon, authenticated;
grant select on public.ans_boleto_conf to authenticated;
create policy le on public.ans_boleto_conf for select to authenticated using (nexo_privado.sou_membro(espaco));

-- o segredo: fora do schema público, sem nenhuma permissão para quem usa o app
create table ans_privado.boleto_segredo (espaco uuid primary key references public.nexo_espacos(id) on delete cascade,
  token_sandbox text check (char_length(token_sandbox) <= 400), token_producao text check (char_length(token_producao) <= 400),
  aviso_token text check (char_length(aviso_token) between 32 and 255), aviso_ambiente text check (aviso_ambiente in ('sandbox','producao')), aviso_em timestamptz,
  atualizado timestamptz not null default now(), por uuid);
alter table ans_privado.boleto_segredo enable row level security; revoke all on ans_privado.boleto_segredo from public, anon, authenticated;
-- o cadastro do cliente dentro do provedor (para não criar o mesmo pagador duas vezes)
create table ans_privado.boleto_clientes (cliente_id uuid not null references public.ans_clientes(id) on delete cascade, espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  provedor text not null, ambiente text not null, externo text not null check (char_length(externo) <= 80), primary key (cliente_id, provedor, ambiente));
alter table ans_privado.boleto_clientes enable row level security; revoke all on ans_privado.boleto_clientes from public, anon, authenticated;

-- ============================================================ 2. os boletos (um por conta a receber; o carnê é um boleto por parcela, com o mesmo carne_id)
create table public.ans_boletos (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  lancamento_id uuid references public.ans_lancamentos(id) on delete set null, pedido_id uuid references public.ans_pedidos(id), cliente_id uuid not null references public.ans_clientes(id), unidade_id uuid references public.ans_unidades(id),
  carne_id uuid not null, parcela int not null default 1 check (parcela between 1 and 48), parcelas int not null default 1 check (parcelas between 1 and 48),
  provedor text not null check (char_length(provedor) <= 20), ambiente text not null check (ambiente in ('sandbox','producao')), externo text check (char_length(externo) <= 80),
  situacao text not null default 'pendente' check (situacao in ('pendente','emitido','vencido','pago','cancelado','falhou')),
  descricao text not null check (char_length(descricao) between 1 and 200), valor numeric(12,2) not null check (valor > 0), vencimento date not null,
  multa numeric(5,2) not null default 0, juros numeric(5,2) not null default 0,
  linha_digitavel text check (linha_digitavel ~ '^[0-9]{47,48}$'), codigo_barras text check (codigo_barras ~ '^[0-9]{44}$'), nosso_numero text check (char_length(nosso_numero) <= 40),
  pix_copia text check (char_length(pix_copia) <= 1000), pdf_url text check (pdf_url ~ '^https://[^\s"''<>]+$'), fatura_url text check (fatura_url ~ '^https://[^\s"''<>]+$'),
  valor_pago numeric(12,2), pago_em timestamptz, forma_paga text check (forma_paga in ('boleto','pix')), motivo text check (char_length(motivo) <= 1000),
  criado_por uuid default auth.uid(), criado timestamptz not null default now(), cancelado_em timestamptz, atualizado timestamptz not null default now());
create unique index ans_boletos_vivo on public.ans_boletos (lancamento_id) where situacao in ('pendente','emitido','vencido','pago'); -- um boleto valendo por conta
create unique index ans_boletos_externo on public.ans_boletos (provedor, ambiente, externo) where externo is not null;
create index ans_boletos_lanc on public.ans_boletos (lancamento_id);
create index ans_boletos_venc on public.ans_boletos (espaco, vencimento desc);
create index ans_boletos_sit on public.ans_boletos (espaco, situacao, vencimento);
create index ans_boletos_carne on public.ans_boletos (carne_id);
create index ans_boletos_pedido on public.ans_boletos (pedido_id);
create index ans_boletos_cliente on public.ans_boletos (cliente_id);
create trigger mesmo_espaco before insert or update on public.ans_boletos for each row execute function ans_privado.mesmo_espaco();
alter table public.ans_boletos enable row level security; revoke all on public.ans_boletos from public, anon, authenticated;
grant select on public.ans_boletos to authenticated;

-- quem vê: o financeiro (na unidade dele), ou quem recebe e enxerga o pedido. Quem emite e cancela: o mesmo (conta sem pedido = só o financeiro)
create function ans_privado.ve_boleto(e uuid, u uuid, p uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select nexo_privado.sou_membro(e) and ans_privado.na_unidade(e, u) and (ans_privado.pode(e, 'financeiro') or (p is not null and ans_privado.pode(e, 'receber') and ans_privado.vejo_pedido(p))) $$;
create policy le on public.ans_boletos for select to authenticated using (ans_privado.ve_boleto(espaco, unidade_id, pedido_id));

-- conta com boleto valendo não muda valor, vencimento nem cliente, e não se apaga: primeiro cancela o boleto (senão o banco cobra uma coisa e o Anshar mostra outra)
create function ans_privado.conta_com_boleto() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.ans_boletos where lancamento_id = old.id and situacao in ('pendente','emitido','vencido')) then
    if tg_op = 'DELETE' then raise exception 'Esta conta tem boleto emitido. Cancele o boleto (em Boletos) antes de apagar a conta.'; end if;
    if new.valor <> old.valor or new.vencimento <> old.vencimento or new.cliente_id is distinct from old.cliente_id then
      raise exception 'Esta conta tem boleto emitido. Cancele o boleto (em Boletos) antes de mudar o valor, o vencimento ou o cliente.'; end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger boleto_vivo before update or delete on public.ans_lancamentos for each row execute function ans_privado.conta_com_boleto();

create function ans_privado.boleto_json(b public.ans_boletos) returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(b) || jsonb_build_object('efetiva', case when b.situacao = 'emitido' and b.vencimento < ans_privado.hoje() then 'vencido' else b.situacao end,
    'cliente', c.nome, 'telefone', c.telefone, 'pedido_numero', p.numero, 'conta_paga', l.pago_em is not null)
  from public.ans_clientes c left join public.ans_pedidos p on p.id = b.pedido_id left join public.ans_lancamentos l on l.id = b.lancamento_id where c.id = b.cliente_id $$;

-- ============================================================ configuração (Administração)
create function public.ans_boleto_estado(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.ans_boleto_conf; s ans_privado.boleto_segredo; cf public.ans_config; adm boolean := ans_privado.pode(p_espaco, 'admin'); amb text; tk text; rec boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  select * into f from public.ans_boleto_conf where espaco = p_espaco; select * into s from ans_privado.boleto_segredo where espaco = p_espaco; select * into cf from public.ans_config where espaco = p_espaco;
  amb := coalesce(f.ambiente, 'sandbox'); tk := case amb when 'producao' then s.token_producao else s.token_sandbox end;
  rec := ans_privado.pode(p_espaco, 'receber') or ans_privado.pode(p_espaco, 'financeiro');
  return jsonb_build_object('configurado', f.espaco is not null, 'provedor', coalesce(f.provedor, 'asaas'), 'ambiente', amb,
    'multa', coalesce(f.multa, least(coalesce(cf.multa, 2), 2)), 'juros', coalesce(f.juros, least(coalesce(cf.juros, 1), 1)), 'dias_baixa', coalesce(f.dias_baixa, 30), 'instrucoes', f.instrucoes,
    'token_sandbox', s.token_sandbox is not null, 'token_producao', s.token_producao is not null, 'token_fim', case when adm and tk is not null then right(tk, 4) end,
    'aviso', s.aviso_token is not null and s.aviso_ambiente = amb, 'aviso_em', case when s.aviso_ambiente = amb then s.aviso_em end,
    'ligado', tk is not null, 'plano', ans_privado.tem(p_espaco, 'financeiro'),
    'testou', exists (select 1 from public.ans_boletos b where b.espaco = p_espaco and b.ambiente = 'sandbox' and b.externo is not null),
    'pode', jsonb_build_object('config', adm, 'ver', rec, 'emitir', rec and ans_privado.grava(p_espaco), 'financeiro', ans_privado.pode(p_espaco, 'financeiro')));
end $$;

create function public.ans_boleto_salvar(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare amb text := coalesce(nullif(p ->> 'ambiente', ''), 'sandbox'); mu numeric := coalesce(nullif(p ->> 'multa', '')::numeric, 2); ju numeric := coalesce(nullif(p ->> 'juros', '')::numeric, 1); di int := coalesce(nullif(p ->> 'dias_baixa', '')::int, 30);
begin
  perform ans_privado.exige(p_espaco, 'admin');
  if coalesce(p ->> 'provedor', 'asaas') <> 'asaas' then raise exception 'Nesta etapa o Anshar emite boleto pelo Asaas.'; end if;
  if amb not in ('sandbox','producao') then raise exception 'Ambiente inválido.'; end if;
  if mu not between 0 and 2 then raise exception 'A multa por atraso vai de 0 a 2%% (limite do Código de Defesa do Consumidor).'; end if;
  if ju not between 0 and 1 then raise exception 'Os juros vão de 0 a 1%% ao mês.'; end if;
  if di not between 1 and 120 then raise exception 'O prazo para pagar depois do vencimento vai de 1 a 120 dias.'; end if;
  if amb = 'producao' then
    if not exists (select 1 from ans_privado.boleto_segredo where espaco = p_espaco and token_producao is not null) then raise exception 'Cole a chave da API de produção antes de passar para produção.'; end if;
    if not exists (select 1 from public.ans_boletos where espaco = p_espaco and ambiente = 'sandbox' and externo is not null) then raise exception 'Antes de cobrar de verdade, gere pelo menos um boleto de teste (sandbox) e confira.'; end if;
  end if;
  insert into public.ans_boleto_conf as f (espaco, provedor, ambiente, multa, juros, dias_baixa, instrucoes, por, atualizado)
  values (p_espaco, 'asaas', amb, round(mu, 2), round(ju, 2), di, nullif(left(btrim(coalesce(p ->> 'instrucoes', '')), 200), ''), auth.uid(), now())
  on conflict (espaco) do update set ambiente = excluded.ambiente, multa = excluded.multa, juros = excluded.juros, dias_baixa = excluded.dias_baixa, instrucoes = excluded.instrucoes, por = excluded.por, atualizado = now();
  return public.ans_boleto_estado(p_espaco);
end $$;

-- guarda a chave da API. null = não mexe; '' = tira. Nunca devolve o valor.
create function public.ans_boleto_token(p_espaco uuid, p_ambiente text, p_token text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text := btrim(p_token);
begin
  perform ans_privado.exige(p_espaco, 'admin');
  if p_ambiente is null or p_ambiente not in ('sandbox','producao') then raise exception 'Ambiente inválido.'; end if;
  if t is not null and t <> '' and (t !~ '^[A-Za-z0-9$_.:=+/-]+$' or char_length(t) not between 20 and 400) then raise exception 'Confira a chave da API: copie de novo do painel do Asaas (Integrações), sem espaços.'; end if;
  if t = '' and p_ambiente = 'producao' and exists (select 1 from public.ans_boleto_conf where espaco = p_espaco and ambiente = 'producao') then raise exception 'Volte para o teste (sandbox) antes de tirar a chave de produção.'; end if;
  insert into public.ans_boleto_conf (espaco, por) values (p_espaco, auth.uid()) on conflict (espaco) do nothing;
  insert into ans_privado.boleto_segredo (espaco, por) values (p_espaco, auth.uid()) on conflict (espaco) do nothing;
  if t is not null then
    if p_ambiente = 'producao' then update ans_privado.boleto_segredo set token_producao = nullif(t, ''), atualizado = now(), por = auth.uid() where espaco = p_espaco;
    else update ans_privado.boleto_segredo set token_sandbox = nullif(t, ''), atualizado = now(), por = auth.uid() where espaco = p_espaco; end if;
  end if;
  return public.ans_boleto_estado(p_espaco);
end $$;

-- só a função anshar-boleto (service_role) chama: a chave da API e o token do aviso. Sem ambiente = o do aviso (webhook) ou o atual.
create function public.ans_boleto_segredo(p_espaco uuid, p_ambiente text default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('token', case a.amb when 'producao' then s.token_producao when 'sandbox' then s.token_sandbox end, 'ambiente', a.amb, 'provedor', coalesce(f.provedor, 'asaas'),
    'aviso_token', s.aviso_token, 'aviso_ambiente', s.aviso_ambiente)
  from ans_privado.boleto_segredo s left join public.ans_boleto_conf f on f.espaco = s.espaco
  cross join lateral (select coalesce(p_ambiente, s.aviso_ambiente, f.ambiente, 'sandbox') amb) a where s.espaco = p_espaco $$;

-- ligar a baixa automática: o administrador pede; a função gera o token do aviso, registra no provedor e guarda aqui
create function public.ans_boleto_aviso_pedir(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.ans_boleto_conf;
begin
  perform ans_privado.exige(p_espaco, 'admin');
  select * into f from public.ans_boleto_conf where espaco = p_espaco;
  if not exists (select 1 from ans_privado.boleto_segredo s where s.espaco = p_espaco and case coalesce(f.ambiente, 'sandbox') when 'producao' then s.token_producao else s.token_sandbox end is not null) then
    raise exception 'Cole a chave da API primeiro.'; end if;
  return jsonb_build_object('espaco', p_espaco, 'provedor', coalesce(f.provedor, 'asaas'), 'ambiente', coalesce(f.ambiente, 'sandbox'),
    'email', (select m.email from public.nexo_membros m where m.espaco = p_espaco and m.usuario = auth.uid()));
end $$;
create function public.ans_boleto_aviso_guardar(p_espaco uuid, p_ambiente text, p_token text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_ambiente not in ('sandbox','producao') then raise exception 'Ambiente inválido.'; end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,255}$' then raise exception 'Token do aviso inválido.'; end if;
  update ans_privado.boleto_segredo set aviso_token = p_token, aviso_ambiente = p_ambiente, aviso_em = now(), atualizado = now() where espaco = p_espaco;
  if not found then raise exception 'Cole a chave da API primeiro.'; end if;
end $$;

-- ============================================================ emitir: o banco confere quem pede, divide a conta em parcelas (carnê) e devolve o que a função precisa (sem chave)
-- p: { parcelas (1 = boleto só; 2 a 48 = carnê), vencimento (1º), documento (CPF/CNPJ de quem paga, se o cadastro não tiver), multa, juros }
create function public.ans_boleto_preparar(p_lanc uuid, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.ans_lancamentos; f public.ans_boleto_conf; c public.ans_clientes; tk text; doc text; n int := coalesce(nullif(p ->> 'parcelas', '')::int, 1); v1 date;
  mu numeric; ju numeric; carne uuid := gen_random_uuid(); base numeric; val numeric; venc date; i int; lid uuid; bid uuid; desc0 text; bols jsonb := '[]'; ext text; cfg public.ans_config;
begin
  select * into l from public.ans_lancamentos where id = p_lanc for update;
  if not found or not nexo_privado.sou_membro(l.espaco) or (l.pedido_id is not null and not ans_privado.vejo_pedido(l.pedido_id)) then raise exception 'Conta não encontrada.'; end if;
  perform ans_privado.exige(l.espaco, case when l.pedido_id is null then 'financeiro' else 'receber' end); perform ans_privado.exige_unidade(l.espaco, l.unidade_id);
  perform ans_privado.exige_plano(l.espaco, 'financeiro');
  if l.tipo <> 'entrada' then raise exception 'Boleto é só para conta a receber.'; end if;
  if l.pago_em is not null then raise exception 'Esta conta já foi recebida.'; end if;
  if l.cliente_id is null then raise exception 'Escolha o cliente da conta antes de gerar o boleto (o banco pede o nome e o CPF ou CNPJ de quem paga).'; end if;
  if exists (select 1 from public.ans_boletos where lancamento_id = l.id and situacao in ('pendente','emitido','vencido','pago')) then raise exception 'Esta conta já tem boleto. Abra o boleto para ver, reenviar ou cancelar.'; end if;
  select * into f from public.ans_boleto_conf where espaco = l.espaco;
  select case coalesce(f.ambiente, 'sandbox') when 'producao' then s.token_producao else s.token_sandbox end into tk from ans_privado.boleto_segredo s where s.espaco = l.espaco;
  if f.espaco is null or tk is null then raise exception 'Ligue a conta de boleto da empresa primeiro: Administração, Boleto e Pix.'; end if;
  if n is null or n not between 1 and 48 then raise exception 'O carnê vai de 1 a 48 parcelas.'; end if;
  v1 := coalesce(nullif(p ->> 'vencimento', '')::date, greatest(l.vencimento, ans_privado.hoje()));
  if v1 < ans_privado.hoje() then raise exception 'O vencimento do boleto precisa ser hoje ou depois.'; end if;
  if v1 > ans_privado.hoje() + 365 then raise exception 'O primeiro vencimento pode ser até um ano para a frente.'; end if;
  if floor(l.valor * 100 / n) / 100 < 5 then raise exception 'Cada boleto precisa ser de pelo menos R$ 5,00. Diminua o número de parcelas.'; end if;
  mu := coalesce(nullif(p ->> 'multa', '')::numeric, f.multa); ju := coalesce(nullif(p ->> 'juros', '')::numeric, f.juros);
  if mu not between 0 and 2 then raise exception 'A multa por atraso vai de 0 a 2%%.'; end if;
  if ju not between 0 and 1 then raise exception 'Os juros vão de 0 a 1%% ao mês.'; end if;
  -- quem paga
  select * into c from public.ans_clientes where id = l.cliente_id;
  doc := coalesce(ans_privado.so_numeros(p ->> 'documento'), ans_privado.so_numeros(c.documento));
  if doc is null then raise exception 'O boleto precisa do CPF ou CNPJ de quem paga.'; end if;
  if not (ans_privado.cpf_ok(doc) or ans_privado.cnpj_ok(doc)) then raise exception 'Confira o CPF ou CNPJ de quem paga: os números não batem.'; end if;
  if ans_privado.so_numeros(c.documento) is distinct from doc then update public.ans_clientes set documento = doc where id = c.id; end if; -- fica guardado no cliente
  -- carnê: a conta vira uma conta por parcela, todo mês no mesmo dia (a última leva o centavo que sobrar)
  base := floor(l.valor * 100 / n) / 100; desc0 := left(regexp_replace(l.descricao, ' \(parcela [0-9]+/[0-9]+\)$', ''), 170);
  for i in 1..n loop
    val := case when i = n then l.valor - base * (n - 1) else base end; venc := (v1 + make_interval(months => i - 1))::date;
    if i = 1 then
      update public.ans_lancamentos set valor = val, vencimento = venc, descricao = case when n > 1 then desc0 || format(' (parcela 1/%s)', n) else descricao end where id = l.id; lid := l.id;
    else
      insert into public.ans_lancamentos (espaco, unidade_id, tipo, descricao, categoria, favorecido, valor, vencimento, pedido_id, cliente_id, criado_por)
      values (l.espaco, l.unidade_id, 'entrada', desc0 || format(' (parcela %s/%s)', i, n), l.categoria, l.favorecido, val, venc, l.pedido_id, l.cliente_id, auth.uid()) returning id into lid;
    end if;
    insert into public.ans_boletos (espaco, lancamento_id, pedido_id, cliente_id, unidade_id, carne_id, parcela, parcelas, provedor, ambiente, descricao, valor, vencimento, multa, juros)
    values (l.espaco, lid, l.pedido_id, l.cliente_id, l.unidade_id, carne, i, n, f.provedor, f.ambiente, case when n > 1 then desc0 || format(' (parcela %s/%s)', i, n) else left(l.descricao, 200) end, val, venc, mu, ju) returning id into bid;
    bols := bols || jsonb_build_object('id', bid, 'lancamento_id', lid, 'parcela', i, 'parcelas', n, 'valor', val, 'vencimento', venc, 'descricao', case when n > 1 then desc0 || format(' (parcela %s/%s)', i, n) else left(l.descricao, 200) end);
  end loop;
  select externo into ext from ans_privado.boleto_clientes where cliente_id = c.id and provedor = f.provedor and ambiente = f.ambiente;
  select * into cfg from public.ans_config where espaco = l.espaco;
  return jsonb_build_object('espaco', l.espaco, 'provedor', f.provedor, 'ambiente', f.ambiente, 'carne_id', carne, 'empresa', cfg.nome,
    'conf', jsonb_build_object('multa', mu, 'juros', ju, 'dias_baixa', f.dias_baixa, 'instrucoes', f.instrucoes),
    'cliente', jsonb_strip_nulls(jsonb_build_object('id', c.id, 'nome', c.nome, 'documento', doc, 'email', c.email, 'telefone', ans_privado.so_numeros(c.telefone), 'endereco', c.endereco, 'externo', ext)),
    'boletos', bols);
end $$;

-- quem pede para consultar ou cancelar: o banco confere e devolve o que a função precisa (sem chave)
create function public.ans_boleto_acesso(p_boleto uuid, p_acao text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.ans_boletos;
begin
  select * into b from public.ans_boletos where id = p_boleto for update;
  if not found or not ans_privado.ve_boleto(b.espaco, b.unidade_id, b.pedido_id) then raise exception 'Boleto não encontrado.'; end if;
  if p_acao = 'consultar' then null;
  elsif p_acao = 'cancelar' then
    perform ans_privado.exige(b.espaco, case when b.pedido_id is null then 'financeiro' else 'receber' end); perform ans_privado.exige_unidade(b.espaco, b.unidade_id);
    if b.situacao = 'pago' then raise exception 'Boleto pago não se cancela. Se precisar devolver o dinheiro, use "Devolver" na conta.'; end if;
    if b.situacao in ('cancelado','falhou') then raise exception 'Este boleto já não vale.'; end if;
  else raise exception 'Ação inválida.'; end if;
  return jsonb_build_object('id', b.id, 'espaco', b.espaco, 'provedor', b.provedor, 'ambiente', b.ambiente, 'externo', b.externo, 'situacao', b.situacao, 'carne_id', b.carne_id);
end $$;

-- só a função anshar-boleto (service_role): de qual boleto o provedor está falando
create function public.ans_boleto_achar(p_espaco uuid, p_externo text) returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.ans_boletos where espaco = p_espaco and externo = p_externo limit 1 $$;

-- só a função anshar-boleto (service_role) grava a resposta do provedor. Pago = baixa automática na conta a receber (uma vez só).
create function public.ans_boleto_resultado(p_boleto uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.ans_boletos; s text := p ->> 'situacao'; l public.ans_lancamentos; u uuid; fp text; pg timestamptz; vp numeric;
begin
  select * into b from public.ans_boletos where id = p_boleto for update; if not found then raise exception 'Boleto não encontrado.'; end if;
  if s is null or s not in ('pendente','emitido','vencido','pago','cancelado','falhou') then raise exception 'Situação inválida.'; end if;
  if b.situacao = 'pago' then s := 'pago'; end if;                                                 -- pagamento não volta sozinho (devolução é pela conta)
  if b.situacao = 'cancelado' and s <> 'pago' then s := 'cancelado'; end if;                       -- cancelado só muda se o cliente pagou mesmo assim
  if b.situacao in ('emitido','vencido') and s in ('pendente','falhou') then s := b.situacao; end if; -- resposta atrasada não desfaz o registro
  fp := case when p ->> 'forma_paga' in ('boleto','pix') then p ->> 'forma_paga' else 'boleto' end;
  pg := coalesce(b.pago_em, nullif(p ->> 'pago_em', '')::timestamptz, now()); vp := coalesce(b.valor_pago, nullif(p ->> 'valor_pago', '')::numeric, b.valor);
  update public.ans_boletos set situacao = s, externo = coalesce(externo, nullif(p ->> 'externo', '')),
    linha_digitavel = coalesce(nullif(p ->> 'linha_digitavel', ''), linha_digitavel), codigo_barras = coalesce(nullif(p ->> 'codigo_barras', ''), codigo_barras),
    nosso_numero = coalesce(left(nullif(p ->> 'nosso_numero', ''), 40), nosso_numero), pix_copia = coalesce(left(nullif(p ->> 'pix_copia', ''), 1000), pix_copia),
    pdf_url = coalesce(nullif(p ->> 'pdf_url', ''), pdf_url), fatura_url = coalesce(nullif(p ->> 'fatura_url', ''), fatura_url),
    motivo = case when p ? 'motivo' then left(p ->> 'motivo', 1000) else motivo end,
    valor_pago = case when s = 'pago' then vp end, pago_em = case when s = 'pago' then pg end, forma_paga = case when s = 'pago' then coalesce(forma_paga, fp) end,
    cancelado_em = case when s = 'cancelado' then coalesce(cancelado_em, now()) end, atualizado = now()
  where id = b.id returning * into b;
  if nullif(p ->> 'cliente_externo', '') is not null then
    insert into ans_privado.boleto_clientes (cliente_id, espaco, provedor, ambiente, externo) values (b.cliente_id, b.espaco, b.provedor, b.ambiente, left(p ->> 'cliente_externo', 80))
    on conflict (cliente_id, provedor, ambiente) do update set externo = excluded.externo;
  end if;
  -- baixa automática: a conta a receber fica paga na data em que o cliente pagou (juros e multa entram como outra conta recebida)
  if s = 'pago' and b.lancamento_id is not null then
    select * into l from public.ans_lancamentos where id = b.lancamento_id for update;
    if found and l.pago_em is null then
      u := coalesce(l.unidade_id, (select id from public.ans_unidades where espaco = l.espaco and ativa order by criado limit 1));
      update public.ans_lancamentos set pago_em = b.pago_em, forma = b.forma_paga, unidade_id = u where id = l.id;
      if l.pedido_id is not null then update public.ans_pedidos set pago = pago + l.valor where id = l.pedido_id; end if;
      if b.valor_pago > l.valor + 0.009 then
        insert into public.ans_lancamentos (espaco, unidade_id, tipo, descricao, categoria, valor, vencimento, pago_em, forma, cliente_id)
        values (l.espaco, u, 'entrada', left('Juros e multa: ' || l.descricao, 200), 'Juros e multa', b.valor_pago - l.valor, (b.pago_em at time zone 'America/Sao_Paulo')::date, b.pago_em, b.forma_paga, l.cliente_id);
      end if;
    end if;
  end if;
  return ans_privado.boleto_json(b);
end $$;

-- ============================================================ listas (filtro e páginas no banco)
create function public.ans_boletos_lista(p_espaco uuid, f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare sit text := nullif(f ->> 'situacao', ''); q text := nullif(btrim(coalesce(f ->> 'texto', '')), ''); de date := nullif(f ->> 'de', '')::date; ate date := nullif(f ->> 'ate', '')::date;
  bid uuid := nullif(f ->> 'id', '')::uuid; car uuid := nullif(f ->> 'carne', '')::uuid; cli uuid := nullif(f ->> 'cliente', '')::uuid; amb text := nullif(f ->> 'ambiente', '');
  lim int := least(greatest(coalesce((f ->> 'limite')::int, 50), 1), 200); pul int := greatest(coalesce((f ->> 'pular')::int, 0), 0); hj date := ans_privado.hoje(); r jsonb;
begin
  if not nexo_privado.sou_membro(p_espaco) or not (ans_privado.pode(p_espaco, 'receber') or ans_privado.pode(p_espaco, 'financeiro')) then raise exception 'O seu cargo não abre os boletos.'; end if;
  if sit is not null and sit not in ('aberto','pendente','emitido','vencido','pago','cancelado','falhou','problema') then raise exception 'Filtro inválido.'; end if;
  with base as (select b.*, case when b.situacao = 'emitido' and b.vencimento < hj then 'vencido' else b.situacao end efetiva, c.nome cnome, c.telefone ctel, p.numero pnum, l.pago_em conta_pago
      from public.ans_boletos b join public.ans_clientes c on c.id = b.cliente_id left join public.ans_pedidos p on p.id = b.pedido_id left join public.ans_lancamentos l on l.id = b.lancamento_id
      where b.espaco = p_espaco and ans_privado.ve_boleto(b.espaco, b.unidade_id, b.pedido_id) and (de is null or b.vencimento >= de) and (ate is null or b.vencimento <= ate)
        and (bid is null or b.id = bid) and (car is null or b.carne_id = car) and (cli is null or b.cliente_id = cli) and (amb is null or b.ambiente = amb)
        and (q is null or c.nome ilike '%' || q || '%' or b.descricao ilike '%' || q || '%' or b.nosso_numero = q or p.numero::text = q)),
    sel as (select * from base where sit is null or (sit = 'aberto' and efetiva in ('emitido','vencido')) or (sit = 'problema' and (efetiva in ('pendente','falhou') or (efetiva in ('emitido','vencido') and conta_pago is not null))) or efetiva = sit)
  select jsonb_build_object('total', (select count(*) from sel)::int,
    'soma', jsonb_build_object('aberto', (select coalesce(sum(valor), 0) from base where efetiva in ('emitido','vencido')), 'vencido', (select coalesce(sum(valor), 0) from base where efetiva = 'vencido'),
      'pago', (select coalesce(sum(valor_pago), 0) from base where efetiva = 'pago'), 'qtd', (select coalesce(jsonb_object_agg(efetiva, k), '{}') from (select efetiva, count(*)::int k from base group by efetiva) z),
      'problema', (select count(*) from base where efetiva in ('pendente','falhou') or (efetiva in ('emitido','vencido') and conta_pago is not null))::int),
    'linhas', coalesce((select jsonb_agg((to_jsonb(x) - 'cnome' - 'ctel' - 'pnum' - 'conta_pago') || jsonb_build_object('cliente', x.cnome, 'telefone', x.ctel, 'pedido_numero', x.pnum, 'conta_paga', x.conta_pago is not null) order by x.vencimento, x.parcela, x.id)
      from (select * from sel order by vencimento, parcela, id limit lim offset pul) x), '[]')) into r;
  return r;
end $$;

-- boletos de algumas contas ou pedidos (bloco do pedido e linha da conta)
create function public.ans_boletos_de(p_espaco uuid, p_lancs jsonb default '[]', p_pedidos jsonb default '[]') returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(ans_privado.boleto_json(b) order by b.vencimento, b.parcela), '[]') from public.ans_boletos b
  where b.espaco = p_espaco and ans_privado.ve_boleto(b.espaco, b.unidade_id, b.pedido_id)
    and (b.lancamento_id in (select v::uuid from jsonb_array_elements_text(case when jsonb_typeof(p_lancs) = 'array' and jsonb_array_length(p_lancs) <= 300 then p_lancs else '[]' end) v)
      or b.pedido_id in (select v::uuid from jsonb_array_elements_text(case when jsonb_typeof(p_pedidos) = 'array' and jsonb_array_length(p_pedidos) <= 300 then p_pedidos else '[]' end) v)) $$;

-- ============================================================ permissões das funções
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e, p.proname n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_boleto_estado','ans_boleto_salvar','ans_boleto_token','ans_boleto_segredo','ans_boleto_aviso_pedir','ans_boleto_aviso_guardar','ans_boleto_preparar','ans_boleto_acesso','ans_boleto_achar','ans_boleto_resultado','ans_boletos_lista','ans_boletos_de'))
       or (ns.nspname = 'ans_privado' and p.proname in ('ve_boleto','conta_com_boleto','boleto_json')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' and f.n not in ('ans_boleto_segredo','ans_boleto_aviso_guardar','ans_boleto_achar','ans_boleto_resultado') then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
  -- quem lê a chave, guarda o token do aviso e grava a resposta do provedor: só a função anshar-boleto, com a chave de serviço (no PGlite de teste não existe service_role)
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.ans_boleto_segredo(uuid, text), public.ans_boleto_aviso_guardar(uuid, text, text), public.ans_boleto_achar(uuid, text), public.ans_boleto_resultado(uuid, jsonb) to service_role';
    execute 'grant usage on schema ans_privado to service_role';
  end if;
end $$;
-- a política de leitura dos boletos chama esta
grant execute on function ans_privado.ve_boleto(uuid, uuid, uuid) to authenticated;

-- ============================================================ 15. conciliação do boleto com o extrato do banco (21/12/2026)
-- Este bloco é o FIM do 14-boleto.sql e também o arquivo banco/15-conciliacao.sql, com o mesmo texto (o teste confere). Em produção o 13 e o 14 já rodaram: aplique só o 15. Pode rodar de novo.
-- O problema: o cliente paga o boleto, o aviso do Asaas já dá baixa na conta a receber, e dias depois o Asaas repassa o dinheiro para o banco da empresa
-- LÍQUIDO da tarifa e, muitas vezes, num crédito só ("TED ASAAS ...") de vários boletos. Na conferência do extrato isso aparecia como "sem par".
-- Agora: (1) o crédito do repasse casa com o conjunto de boletos pagos (soma do bruto menos as tarifas = valor creditado), com um clique, e a tarifa vira
-- despesa paga em "Tarifas bancárias"; (2) boleto pago que não caiu no banco até o dia do crédito + N dias úteis aparece como "pago, mas ainda não caiu";
-- (3) boleto de banco que credita direto (provedor que não repassa) continua casando pela conta a receber, pelo valor, e o nosso número na linha do extrato conta como nome igual.
-- Do Asaas (docs.asaas.com, cobrança e aviso): netValue = valor líquido depois da tarifa; estimatedCreditDate = data prevista do crédito; creditDate = data em que o crédito ficou disponível.
-- A cobrança não tem campo de tarifa: a tarifa é o bruto pago menos o líquido.

alter table public.ans_boletos add column if not exists valor_liquido numeric(12,2), add column if not exists credito_previsto date, add column if not exists credito_em date,
  add column if not exists extrato_linha_id uuid references public.ans_extrato_linhas(id) on delete set null,   -- a linha do extrato em que o repasse caiu
  add column if not exists juros_lanc_id uuid references public.ans_lancamentos(id) on delete set null;         -- a conta "Juros e multa" que a baixa criou (faz parte do bruto)
create index if not exists ans_boletos_repassar on public.ans_boletos (espaco, pago_em) where situacao = 'pago' and extrato_linha_id is null;
create index if not exists ans_boletos_linha on public.ans_boletos (extrato_linha_id) where extrato_linha_id is not null;
create index if not exists ans_boletos_juros on public.ans_boletos (juros_lanc_id) where juros_lanc_id is not null;
alter table public.ans_boleto_conf add column if not exists dias_credito int not null default 2 check (dias_credito between 1 and 15); -- dias úteis de folga até o dinheiro aparecer no banco
alter table public.ans_extrato_linhas add column if not exists repasse uuid[];                                  -- sugestão: os boletos que formam este crédito
alter table public.ans_extrato_linhas drop constraint if exists ans_extrato_linhas_acao_check;
alter table public.ans_extrato_linhas add constraint ans_extrato_linhas_acao_check check (acao in ('casou','baixou','criou','repasse'));

-- ------------------------------------------------------------ peças
-- provedor que recebe na conta dele e depois repassa ao banco da empresa (líquido). Banco que emite o próprio boleto credita direto e não entra aqui.
create or replace function ans_privado.boleto_repassa(p text) returns boolean language sql immutable set search_path = '' as $$ select coalesce(p in ('asaas','falso'), false) $$;
-- o nome do provedor na descrição do extrato ("TED RECEBIDA ASAAS GESTAO FINANCEIRA", "PIX RECEBIDO ASAAS IP")
create or replace function ans_privado.boleto_no_extrato(d text) returns boolean language sql immutable set search_path = '' as $$ select upper(coalesce(d, '')) ~ 'ASAAS' $$;
-- d + n dias úteis (sem sábado, domingo e feriado nacional fixo)
create or replace function ans_privado.dias_uteis(d date, n int) returns date language plpgsql immutable set search_path = '' as $$
declare r date := d; k int := 0;
begin
  if r is null then return null; end if;
  while k < greatest(coalesce(n, 0), 0) loop
    r := r + 1;
    if extract(isodow from r) < 6 and to_char(r, 'MM-DD') not in ('01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25') then k := k + 1; end if;
  end loop;
  return r;
end $$;
-- dia em que o dinheiro do boleto fica livre no provedor: o informado, o previsto ou o dia do pagamento
create or replace function ans_privado.boleto_credito(b public.ans_boletos) returns date language sql stable set search_path = '' as $$
  select coalesce(b.credito_em, b.credito_previsto, (b.pago_em at time zone 'America/Sao_Paulo')::date) $$;

-- boletos pagos que o provedor vai repassar e que nenhuma linha do extrato pegou; só das unidades que a pessoa vê. Só produção (o sandbox não manda dinheiro de verdade; o "falso" é a demonstração).
create or replace function ans_privado.repasse_candidatos(e uuid, p_data date)
returns table (id uuid, bruto numeric, liquido numeric, credito date) language sql stable security definer set search_path = '' as $$
  select b.id, b.valor_pago, coalesce(b.valor_liquido, b.valor_pago), ans_privado.boleto_credito(b)
  from public.ans_boletos b
  where b.espaco = e and b.situacao = 'pago' and b.extrato_linha_id is null and b.valor_pago > 0 and ans_privado.boleto_repassa(b.provedor) and (b.ambiente = 'producao' or b.provedor = 'falso')
    and ans_privado.na_unidade(e, b.unidade_id) and (b.pago_em at time zone 'America/Sao_Paulo')::date <= p_data
    and ans_privado.boleto_credito(b) between p_data - 40 and p_data + 1
$$;
-- acha os boletos que formam um crédito: soma do líquido = valor creditado. Em ordem do dia do crédito, procura a sequência seguida de boletos
-- (o provedor repassa o saldo de um período) que começa mais cedo e, empatando, a mais curta. Um dia só e um boleto só são sequências também.
-- Com o nome do provedor na descrição, aceita até R$ 5,00 a menos no banco (tarifa da transferência, que também vira tarifa).
create or replace function ans_privado.repasse_achar(e uuid, p_data date, p_valor numeric, p_desc text, p_fora uuid[] default '{}') returns uuid[] language plpgsql stable security definer set search_path = '' as $$
declare r uuid[]; fol numeric := case when ans_privado.boleto_no_extrato(p_desc) then 5 else 0.005 end;
begin
  if p_valor is null or p_valor <= 0 then return null; end if;
  with c as (select * from ans_privado.repasse_candidatos(e, p_data) k where not (k.id = any(coalesce(p_fora, '{}'))) order by k.credito, k.id limit 300),
    o as (select c.id, c.liquido, sum(c.liquido) over (order by c.credito, c.id) acum, row_number() over (order by c.credito, c.id) n from c),
    w as (select a.n i, b.n j from o a join o b on b.n >= a.n where (b.acum - a.acum + a.liquido) - p_valor between -0.005 and fol order by a.n, b.n limit 1)
  select array_agg(o.id order by o.n) into r from o, w where o.n between w.i and w.j;
  return r;
end $$;
-- o que a tela mostra de um repasse (sugerido ou já conferido)
create or replace function ans_privado.repasse_json(e uuid, ids uuid[], p_valor numeric) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('qtd', count(*), 'bruto', coalesce(sum(b.valor_pago), 0), 'tarifa', round(coalesce(sum(b.valor_pago), 0) - abs(p_valor), 2), 'provedor', (array_agg(b.provedor))[1],
    'todos', count(*) = coalesce(cardinality(ids), 0) and coalesce(bool_and(ans_privado.na_unidade(e, b.unidade_id)), false),
    'boletos', coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'descricao', b.descricao, 'cliente', c.nome, 'valor_pago', b.valor_pago, 'liquido', coalesce(b.valor_liquido, b.valor_pago),
      'pago_em', b.pago_em, 'forma', b.forma_paga, 'credito', ans_privado.boleto_credito(b)) order by b.pago_em, b.id) filter (where ans_privado.na_unidade(e, b.unidade_id)), '[]'))
  from public.ans_boletos b join public.ans_clientes c on c.id = b.cliente_id where b.espaco = e and b.id = any(coalesce(ids, '{}')) $$;

-- boleto pago cujo dinheiro não apareceu em nenhuma linha do extrato até o dia do crédito + N dias úteis (só quem já importa extrato)
create or replace function ans_privado.boletos_nao_caiu(e uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(z) order by z.prazo, z.id), '[]') from (
    select b.id, b.descricao, c.nome cliente, b.valor_pago, coalesce(b.valor_liquido, b.valor_pago) liquido, b.pago_em, b.forma_paga forma, b.provedor, k.credito, k.prazo, b.lancamento_id
    from public.ans_boletos b join public.ans_clientes c on c.id = b.cliente_id left join public.ans_boleto_conf f on f.espaco = b.espaco
      cross join lateral (select ans_privado.boleto_credito(b) credito, ans_privado.dias_uteis(ans_privado.boleto_credito(b), coalesce(f.dias_credito, 2)) prazo) k
    where b.espaco = e and b.situacao = 'pago' and (b.ambiente = 'producao' or b.provedor = 'falso') and ans_privado.na_unidade(e, b.unidade_id)
      and b.pago_em >= now() - interval '120 days' and k.prazo < ans_privado.hoje()
      and exists (select 1 from public.ans_extrato_contas x where x.espaco = e)
      and case when ans_privado.boleto_repassa(b.provedor) then b.extrato_linha_id is null
        else not exists (select 1 from public.ans_extrato_linhas x where x.lancamento_id = b.lancamento_id) end
    order by k.prazo, b.id limit 50) z $$;

-- ------------------------------------------------------------ o aviso do provedor agora guarda o líquido, a data prevista e a data do crédito
create or replace function public.ans_boleto_resultado(p_boleto uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.ans_boletos; s text := p ->> 'situacao'; l public.ans_lancamentos; u uuid; fp text; pg timestamptz; vp numeric; vl numeric; jl uuid;
begin
  select * into b from public.ans_boletos where id = p_boleto for update; if not found then raise exception 'Boleto não encontrado.'; end if;
  if s is null or s not in ('pendente','emitido','vencido','pago','cancelado','falhou') then raise exception 'Situação inválida.'; end if;
  if b.situacao = 'pago' then s := 'pago'; end if;                                                 -- pagamento não volta sozinho (devolução é pela conta)
  if b.situacao = 'cancelado' and s <> 'pago' then s := 'cancelado'; end if;                       -- cancelado só muda se o cliente pagou mesmo assim
  if b.situacao in ('emitido','vencido') and s in ('pendente','falhou') then s := b.situacao; end if; -- resposta atrasada não desfaz o registro
  fp := case when p ->> 'forma_paga' in ('boleto','pix') then p ->> 'forma_paga' else 'boleto' end;
  pg := coalesce(b.pago_em, nullif(p ->> 'pago_em', '')::timestamptz, now()); vp := coalesce(b.valor_pago, nullif(p ->> 'valor_pago', '')::numeric, b.valor);
  vl := round(nullif(p ->> 'valor_liquido', '')::numeric, 2); if vl is not null and (vl <= 0 or vl > vp) then vl := null; end if;  -- líquido maior que o pago não existe
  update public.ans_boletos set situacao = s, externo = coalesce(externo, nullif(p ->> 'externo', '')),
    linha_digitavel = coalesce(nullif(p ->> 'linha_digitavel', ''), linha_digitavel), codigo_barras = coalesce(nullif(p ->> 'codigo_barras', ''), codigo_barras),
    nosso_numero = coalesce(left(nullif(p ->> 'nosso_numero', ''), 40), nosso_numero), pix_copia = coalesce(left(nullif(p ->> 'pix_copia', ''), 1000), pix_copia),
    pdf_url = coalesce(nullif(p ->> 'pdf_url', ''), pdf_url), fatura_url = coalesce(nullif(p ->> 'fatura_url', ''), fatura_url),
    motivo = case when p ? 'motivo' then left(p ->> 'motivo', 1000) else motivo end,
    valor_pago = case when s = 'pago' then vp end, pago_em = case when s = 'pago' then pg end, forma_paga = case when s = 'pago' then coalesce(forma_paga, fp) end,
    valor_liquido = case when s = 'pago' then coalesce(vl, valor_liquido) end,
    credito_previsto = case when s = 'pago' then coalesce(nullif(p ->> 'credito_previsto', '')::date, credito_previsto) end,
    credito_em = case when s = 'pago' then coalesce(nullif(p ->> 'credito_em', '')::date, credito_em) end,
    cancelado_em = case when s = 'cancelado' then coalesce(cancelado_em, now()) end, atualizado = now()
  where id = b.id returning * into b;
  if nullif(p ->> 'cliente_externo', '') is not null then
    insert into ans_privado.boleto_clientes (cliente_id, espaco, provedor, ambiente, externo) values (b.cliente_id, b.espaco, b.provedor, b.ambiente, left(p ->> 'cliente_externo', 80))
    on conflict (cliente_id, provedor, ambiente) do update set externo = excluded.externo;
  end if;
  -- baixa automática: a conta a receber fica paga na data em que o cliente pagou (juros e multa entram como outra conta recebida)
  if s = 'pago' and b.lancamento_id is not null then
    select * into l from public.ans_lancamentos where id = b.lancamento_id for update;
    if found and l.pago_em is null then
      u := coalesce(l.unidade_id, (select id from public.ans_unidades where espaco = l.espaco and ativa order by criado limit 1));
      update public.ans_lancamentos set pago_em = b.pago_em, forma = b.forma_paga, unidade_id = u where id = l.id;
      if l.pedido_id is not null then update public.ans_pedidos set pago = pago + l.valor where id = l.pedido_id; end if;
      if b.valor_pago > l.valor + 0.009 then
        insert into public.ans_lancamentos (espaco, unidade_id, tipo, descricao, categoria, valor, vencimento, pago_em, forma, cliente_id)
        values (l.espaco, u, 'entrada', left('Juros e multa: ' || l.descricao, 200), 'Juros e multa', b.valor_pago - l.valor, (b.pago_em at time zone 'America/Sao_Paulo')::date, b.pago_em, b.forma_paga, l.cliente_id) returning id into jl;
        update public.ans_boletos set juros_lanc_id = jl where id = b.id returning * into b;
      end if;
    end if;
  end if;
  return ans_privado.boleto_json(b);
end $$;

-- ------------------------------------------------------------ dias úteis do aviso "pago, mas não caiu" (Administração, Boleto e Pix)
create or replace function public.ans_boleto_estado(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.ans_boleto_conf; s ans_privado.boleto_segredo; cf public.ans_config; adm boolean := ans_privado.pode(p_espaco, 'admin'); amb text; tk text; rec boolean;
begin
  if not nexo_privado.sou_membro(p_espaco) then raise exception 'Você não tem acesso a esta empresa.'; end if;
  select * into f from public.ans_boleto_conf where espaco = p_espaco; select * into s from ans_privado.boleto_segredo where espaco = p_espaco; select * into cf from public.ans_config where espaco = p_espaco;
  amb := coalesce(f.ambiente, 'sandbox'); tk := case amb when 'producao' then s.token_producao else s.token_sandbox end;
  rec := ans_privado.pode(p_espaco, 'receber') or ans_privado.pode(p_espaco, 'financeiro');
  return jsonb_build_object('configurado', f.espaco is not null, 'provedor', coalesce(f.provedor, 'asaas'), 'ambiente', amb,
    'multa', coalesce(f.multa, least(coalesce(cf.multa, 2), 2)), 'juros', coalesce(f.juros, least(coalesce(cf.juros, 1), 1)), 'dias_baixa', coalesce(f.dias_baixa, 30), 'instrucoes', f.instrucoes,
    'dias_credito', coalesce(f.dias_credito, 2),
    'token_sandbox', s.token_sandbox is not null, 'token_producao', s.token_producao is not null, 'token_fim', case when adm and tk is not null then right(tk, 4) end,
    'aviso', s.aviso_token is not null and s.aviso_ambiente = amb, 'aviso_em', case when s.aviso_ambiente = amb then s.aviso_em end,
    'ligado', tk is not null, 'plano', ans_privado.tem(p_espaco, 'financeiro'),
    'testou', exists (select 1 from public.ans_boletos b where b.espaco = p_espaco and b.ambiente = 'sandbox' and b.externo is not null),
    'pode', jsonb_build_object('config', adm, 'ver', rec, 'emitir', rec and ans_privado.grava(p_espaco), 'financeiro', ans_privado.pode(p_espaco, 'financeiro')));
end $$;
create or replace function public.ans_boleto_salvar(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare amb text := coalesce(nullif(p ->> 'ambiente', ''), 'sandbox'); mu numeric := coalesce(nullif(p ->> 'multa', '')::numeric, 2); ju numeric := coalesce(nullif(p ->> 'juros', '')::numeric, 1); di int := coalesce(nullif(p ->> 'dias_baixa', '')::int, 30);
  dc int := nullif(p ->> 'dias_credito', '')::int;
begin
  perform ans_privado.exige(p_espaco, 'admin');
  if coalesce(p ->> 'provedor', 'asaas') <> 'asaas' then raise exception 'Nesta etapa o Anshar emite boleto pelo Asaas.'; end if;
  if amb not in ('sandbox','producao') then raise exception 'Ambiente inválido.'; end if;
  if mu not between 0 and 2 then raise exception 'A multa por atraso vai de 0 a 2%% (limite do Código de Defesa do Consumidor).'; end if;
  if ju not between 0 and 1 then raise exception 'Os juros vão de 0 a 1%% ao mês.'; end if;
  if di not between 1 and 120 then raise exception 'O prazo para pagar depois do vencimento vai de 1 a 120 dias.'; end if;
  if dc is not null and dc not between 1 and 15 then raise exception 'O aviso de dinheiro que não caiu vai de 1 a 15 dias úteis.'; end if;
  if amb = 'producao' then
    if not exists (select 1 from ans_privado.boleto_segredo where espaco = p_espaco and token_producao is not null) then raise exception 'Cole a chave da API de produção antes de passar para produção.'; end if;
    if not exists (select 1 from public.ans_boletos where espaco = p_espaco and ambiente = 'sandbox' and externo is not null) then raise exception 'Antes de cobrar de verdade, gere pelo menos um boleto de teste (sandbox) e confira.'; end if;
  end if;
  insert into public.ans_boleto_conf as f (espaco, provedor, ambiente, multa, juros, dias_baixa, instrucoes, dias_credito, por, atualizado)
  values (p_espaco, 'asaas', amb, round(mu, 2), round(ju, 2), di, nullif(left(btrim(coalesce(p ->> 'instrucoes', '')), 200), ''), coalesce(dc, 2), auth.uid(), now())
  on conflict (espaco) do update set ambiente = excluded.ambiente, multa = excluded.multa, juros = excluded.juros, dias_baixa = excluded.dias_baixa, instrucoes = excluded.instrucoes,
    dias_credito = coalesce(dc, f.dias_credito), por = excluded.por, atualizado = now();
  return public.ans_boleto_estado(p_espaco);
end $$;
-- quem é do financeiro vê a lista de boletos pagos que não caíram (aviso na tela Boletos)
create or replace function public.ans_boletos_nao_caiu(p_espaco uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'financeiro') then raise exception 'Você não tem acesso a esta empresa.'; end if;
  return jsonb_build_object('lista', ans_privado.boletos_nao_caiu(p_espaco), 'ultimo', (select max(data) from public.ans_extrato_linhas where espaco = p_espaco));
end $$;

-- ------------------------------------------------------------ conferência: o par de cada linha agora sabe de boleto
-- conta paga por boleto que o provedor repassa não casa sozinha com uma linha (o dinheiro vem no repasse). Nosso número do boleto na linha = nome igual.
create or replace function ans_privado.extrato_candidatos(e uuid, p_data date, p_valor numeric, p_desc text, p_tolera boolean default false)
returns table (id uuid, pago boolean, dias int, parecido numeric, nota numeric) language sql stable security definer set search_path = '' as $$
  select z.id, z.pago, z.dias, z.pa, z.dias - 8 * z.pa + case when z.pago then 0 else 1 end
  from (select l.id, l.pago_em is not null pago, abs(coalesce((l.pago_em at time zone 'America/Sao_Paulo')::date, l.vencimento) - p_data) dias,
      case when exists (select 1 from public.ans_boletos b where b.lancamento_id = l.id and char_length(regexp_replace(coalesce(b.nosso_numero, ''), '\D', '', 'g')) >= 5
          and strpos(regexp_replace(coalesce(p_desc, ''), '\D', '', 'g'), regexp_replace(b.nosso_numero, '\D', '', 'g')) > 0) then 1::numeric
        else ans_privado.extrato_parecido(p_desc, concat_ws('|', l.favorecido, c.nome, l.descricao)) end pa
    from public.ans_lancamentos l left join public.ans_clientes c on c.id = l.cliente_id
    where l.espaco = e and l.tipo = case when p_valor > 0 then 'entrada' else 'saida' end and l.estorno_de is null and ans_privado.na_unidade(e, l.unidade_id)
      and (l.valor = abs(p_valor) or (p_tolera and l.pago_em is null and l.valor > abs(p_valor)))
      and not exists (select 1 from public.ans_extrato_linhas x where x.lancamento_id = l.id)
      and not exists (select 1 from public.ans_lancamentos d where d.estorno_de = l.id)
      and not exists (select 1 from public.ans_boletos b where (b.lancamento_id = l.id or b.juros_lanc_id = l.id) and b.situacao = 'pago' and ans_privado.boleto_repassa(b.provedor))
      and ((l.pago_em is not null and l.forma is distinct from 'dinheiro' and l.pago_em >= ans_privado.extrato_dia0(p_data - (case when p_tolera then 30 else 5 end)) and l.pago_em < ans_privado.extrato_dia0(p_data + (case when p_tolera then 30 else 5 end) + 1))
        or (l.pago_em is null and l.vencimento between p_data - (case when p_tolera then 120 else 45 end) and p_data + (case when p_tolera then 60 else 15 end)))) z
$$;
-- casa as linhas que faltam conferir. Crédito com o nome do provedor: primeiro procura o repasse. Os outros: primeiro a conta; sem conta, o repasse.
create or replace function ans_privado.extrato_sugerir(p_conta uuid) returns int language plpgsql security definer set search_path = '' as $$
declare x record; c record; usados uuid[] := '{}'; bols uuid[] := '{}'; rp uuid[]; n int := 0;
begin
  update public.ans_extrato_linhas set sugestao = null, repasse = null where conta_id = p_conta and situacao = 'pendente' and (sugestao is not null or repasse is not null);
  for x in select id, espaco, data, valor, descricao, documento from public.ans_extrato_linhas where conta_id = p_conta and situacao = 'pendente' order by data, criado, id loop
    rp := null;
    if x.valor > 0 and ans_privado.boleto_no_extrato(x.descricao) then rp := ans_privado.repasse_achar(x.espaco, x.data, x.valor, x.descricao, bols); end if;
    if rp is not null then bols := bols || rp; update public.ans_extrato_linhas set repasse = rp where id = x.id; continue; end if;
    select k.* into c from (select z.*, count(*) filter (where z.pago and z.dias <= 5) over () pagos from ans_privado.extrato_candidatos(x.espaco, x.data, x.valor, concat_ws(' ', x.descricao, x.documento)) z) k where not (k.id = any(usados)) order by k.nota, k.dias, k.id limit 1;
    if c.id is null then
      if x.valor > 0 then rp := ans_privado.repasse_achar(x.espaco, x.data, x.valor, x.descricao, bols); end if;
      if rp is not null then bols := bols || rp; update public.ans_extrato_linhas set repasse = rp where id = x.id; end if;
      continue;
    end if;
    usados := usados || c.id;
    if c.pago and c.dias <= 3 and c.pagos = 1 and (c.parecido >= 0.34 or c.dias <= 1) then
      update public.ans_extrato_linhas set situacao = 'conferida', lancamento_id = c.id, acao = 'casou', automatica = true, conferido_em = now() where id = x.id; n := n + 1;
    else update public.ans_extrato_linhas set sugestao = c.id where id = x.id; end if;
  end loop;
  return n;
end $$;

-- confirma um repasse: liga os boletos à linha e lança a tarifa (bruto pago menos o que caiu no banco) como despesa paga em "Tarifas bancárias"
create or replace function ans_privado.repasse_confirmar(x public.ans_extrato_linhas, p_ids uuid[]) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; q int; bru numeric; tar numeric; us uuid[]; prov text; l uuid; c uuid;
begin
  if x.valor <= 0 then raise exception 'Repasse de boleto é dinheiro que entrou. Esta linha é uma saída.'; end if;
  select array_agg(distinct v) into ids from unnest(coalesce(p_ids, '{}')) v where v is not null;
  if ids is null then raise exception 'Escolha os boletos deste repasse.'; end if;
  if cardinality(ids) > 500 then raise exception 'No máximo 500 boletos por repasse.'; end if;
  perform 1 from public.ans_boletos where id = any(ids) order by id for update;
  select count(*), sum(b.valor_pago), array_agg(distinct b.unidade_id) filter (where b.unidade_id is not null), (array_agg(b.provedor))[1] into q, bru, us, prov from public.ans_boletos b
  where b.id = any(ids) and b.espaco = x.espaco and b.situacao = 'pago' and b.extrato_linha_id is null and ans_privado.boleto_repassa(b.provedor) and ans_privado.na_unidade(x.espaco, b.unidade_id);
  if q <> cardinality(ids) then raise exception 'Algum boleto escolhido não está pago, já foi conferido em outra linha ou é de uma unidade que a sua conta não vê.'; end if;
  tar := round(bru - x.valor, 2);
  if tar < 0 then raise exception 'O banco mostra mais (%) do que os boletos pagos (%). Confira os boletos escolhidos.', to_char(x.valor, 'FM999G999G990D00'), to_char(bru, 'FM999G999G990D00'); end if;
  if tar > greatest(round(bru * 0.15, 2), 10) then raise exception 'A diferença entre os boletos (%) e o que caiu no banco (%) é grande demais para ser tarifa. Confira os boletos escolhidos.', to_char(bru, 'FM999G999G990D00'), to_char(x.valor, 'FM999G999G990D00'); end if;
  if tar > 0 then
    l := public.ans_lancar(x.espaco, jsonb_build_object('tipo', 'saida', 'categoria', 'Tarifas bancárias', 'favorecido', case when prov in ('asaas','falso') then 'Asaas' end, 'valor', tar, 'pago', true, 'forma', 'outro', 'vencimento', x.data,
      'descricao', left(format('Tarifa %s: %s (repasse de %s)', case when prov in ('asaas','falso') then 'do Asaas' else 'do boleto' end, case when q = 1 then '1 boleto' else q || ' boletos' end, to_char(x.data, 'DD/MM/YYYY')), 200),
      'unidade_id', case when cardinality(us) = 1 then us[1] end));
    update public.ans_lancamentos set pago_em = ans_privado.extrato_quando(x.data) where id = l;
  end if;
  update public.ans_boletos set extrato_linha_id = x.id where id = any(ids);
  update public.ans_extrato_linhas set situacao = 'conferida', lancamento_id = l, sugestao = null, repasse = null, acao = 'repasse', automatica = false, motivo = null, conferido_por = auth.uid(), conferido_em = now() where id = x.id;
  -- outra linha (desta ou de outra conta) que sugeria algum destes boletos procura de novo
  for c in select distinct conta_id from public.ans_extrato_linhas where espaco = x.espaco and situacao = 'pendente' and repasse && ids loop perform ans_privado.extrato_sugerir(c); end loop;
  return jsonb_build_object('acao', 'repasse', 'boletos', q, 'bruto', bru, 'tarifa', tar, 'lancamento_id', l);
end $$;
-- confirmar o repasse com os boletos escolhidos (sem lista: os sugeridos)
create or replace function public.ans_extrato_confirmar_repasse(p_linha uuid, p_boletos jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare x public.ans_extrato_linhas := ans_privado.extrato_linha(p_linha); ids uuid[];
begin
  if x.situacao <> 'pendente' then raise exception 'Esta linha já foi conferida.'; end if;
  if p_boletos is null then ids := x.repasse;
  else
    if jsonb_typeof(p_boletos) <> 'array' or jsonb_array_length(p_boletos) > 500 then raise exception 'Escolha os boletos deste repasse.'; end if;
    select array_agg(v::uuid) into ids from jsonb_array_elements_text(p_boletos) v where v ~ '^[0-9a-fA-F-]{36}$';
  end if;
  return ans_privado.repasse_confirmar(x, ids);
end $$;
-- boletos pagos que podem estar neste crédito (escolher à mão)
create or replace function public.ans_extrato_repasse_procurar(p_linha uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare x public.ans_extrato_linhas;
begin
  select * into x from public.ans_extrato_linhas where id = p_linha;
  if not found or not nexo_privado.sou_membro(x.espaco) or not ans_privado.pode(x.espaco, 'financeiro') then raise exception 'Linha do extrato não encontrada.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'descricao', b.descricao, 'cliente', c.nome, 'valor_pago', b.valor_pago, 'liquido', k.liquido, 'pago_em', b.pago_em, 'forma', b.forma_paga,
      'credito', k.credito, 'sugerido', b.id = any(coalesce(x.repasse, '{}'))) order by k.credito, b.pago_em, b.id)
    from (select * from ans_privado.repasse_candidatos(x.espaco, x.data) order by credito, id limit 200) k join public.ans_boletos b on b.id = k.id join public.ans_clientes c on c.id = b.cliente_id), '[]'::jsonb);
end $$;

-- confirmar: com repasse sugerido (e sem conta escolhida), confirma o repasse; o resto como antes
create or replace function public.ans_extrato_confirmar(p_linha uuid, p_lanc uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare x public.ans_extrato_linhas := ans_privado.extrato_linha(p_linha); l public.ans_lancamentos; a text; v numeric := abs(x.valor);
begin
  if x.situacao <> 'pendente' then raise exception 'Esta linha já foi conferida.'; end if;
  if p_lanc is null and x.sugestao is null and x.repasse is not null then return ans_privado.repasse_confirmar(x, x.repasse); end if;
  select * into l from public.ans_lancamentos where id = coalesce(p_lanc, x.sugestao) for update;
  if not found or l.espaco <> x.espaco or not ans_privado.na_unidade(x.espaco, l.unidade_id) then raise exception 'Escolha a conta que corresponde a esta linha.'; end if;
  if l.tipo <> (case when x.valor > 0 then 'entrada' else 'saida' end) then raise exception 'Esta linha é dinheiro que %. Escolha uma conta a %.', case when x.valor > 0 then 'entrou' else 'saiu' end, case when x.valor > 0 then 'receber' else 'pagar' end; end if;
  if exists (select 1 from public.ans_extrato_linhas where lancamento_id = l.id) then raise exception 'Esta conta já está ligada a outra linha do extrato.'; end if;
  if l.estorno_de is not null or exists (select 1 from public.ans_lancamentos where estorno_de = l.id) then raise exception 'Pagamento devolvido não entra na conferência.'; end if;
  if l.pago_em is not null then
    if l.valor <> v then raise exception 'O valor não bate: o banco mostra % e a conta é de %.', to_char(v, 'FM999G999G990D00'), to_char(l.valor, 'FM999G999G990D00'); end if;
    a := 'casou';
  else
    if v > l.valor then raise exception 'O banco mostra mais do que a conta. Lance a diferença (juros, multa) à parte e confira de novo.'; end if;
    if v < l.valor then perform public.ans_baixar_parte(l.id, v, x.forma); else perform public.ans_baixar(l.id, x.forma); end if;
    update public.ans_lancamentos set pago_em = ans_privado.extrato_quando(x.data) where id = l.id;
    a := 'baixou';
  end if;
  update public.ans_extrato_linhas set situacao = 'conferida', lancamento_id = l.id, sugestao = null, repasse = null, acao = a, automatica = false, motivo = null, conferido_por = auth.uid(), conferido_em = now() where id = x.id;
  if exists (select 1 from public.ans_extrato_linhas where conta_id = x.conta_id and sugestao = l.id) then perform ans_privado.extrato_sugerir(x.conta_id); end if;
  return jsonb_build_object('acao', a, 'lancamento_id', l.id);
end $$;
create or replace function public.ans_extrato_confirmar_todas(p_espaco uuid, p_conta uuid) returns int language plpgsql security definer set search_path = '' as $$
declare i uuid; n int := 0;
begin
  perform ans_privado.extrato_exige(p_espaco);
  if not exists (select 1 from public.ans_extrato_contas where id = p_conta and espaco = p_espaco) then raise exception 'Conta do banco não encontrada.'; end if;
  -- só as sugestões de contas (e de boletos) das unidades que a pessoa vê
  for i in select x.id from public.ans_extrato_linhas x left join public.ans_lancamentos l on l.id = x.sugestao where x.conta_id = p_conta and x.situacao = 'pendente'
      and ((x.sugestao is not null and ans_privado.na_unidade(p_espaco, l.unidade_id)) or (x.sugestao is null and x.repasse is not null and (ans_privado.repasse_json(p_espaco, x.repasse, x.valor) ->> 'todos')::boolean))
      order by x.data limit 300 loop
    if (select sugestao is not null or repasse is not null from public.ans_extrato_linhas where id = i and situacao = 'pendente') then perform public.ans_extrato_confirmar(i); n := n + 1; end if;
  end loop;
  return n;
end $$;
create or replace function public.ans_extrato_ignorar(p_linha uuid, p_motivo text default null) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_extrato_linhas := ans_privado.extrato_linha(p_linha);
begin
  if x.situacao <> 'pendente' then raise exception 'Esta linha já foi conferida.'; end if;
  update public.ans_extrato_linhas set situacao = 'ignorada', sugestao = null, repasse = null, motivo = left(nullif(btrim(p_motivo), ''), 120), conferido_por = auth.uid(), conferido_em = now() where id = x.id;
  if x.sugestao is not null or x.repasse is not null then perform ans_privado.extrato_sugerir(x.conta_id); end if;
end $$;
-- desfazer um repasse: os boletos voltam a esperar o repasse e a tarifa lançada ali é apagada. Mesmas travas: unidade, caixa fechado, fechamento do dia, devolução.
create or replace function public.ans_extrato_desfazer(p_linha uuid) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_extrato_linhas := ans_privado.extrato_linha(p_linha); l public.ans_lancamentos;
begin
  if x.situacao = 'pendente' then raise exception 'Esta linha ainda não foi conferida.'; end if;
  if x.lancamento_id is not null then select * into l from public.ans_lancamentos where id = x.lancamento_id for update; end if;
  if l.id is not null then perform ans_privado.exige_unidade(l.espaco, l.unidade_id); end if;
  if x.acao = 'repasse' and exists (select 1 from public.ans_boletos b where b.extrato_linha_id = x.id and not ans_privado.na_unidade(x.espaco, b.unidade_id)) then raise exception 'A sua conta não tem acesso a esta unidade.'; end if;
  if l.id is not null and x.acao in ('baixou','criou','repasse') then
    if l.caixa_id is not null and exists (select 1 from public.ans_caixas where id = l.caixa_id and fechado_em is not null) then raise exception 'O caixa deste lançamento já foi fechado. Não dá para desfazer.'; end if;
    if l.pago_em is not null and (l.tipo = 'entrada' or l.forma = 'dinheiro') and exists (select 1 from public.ans_fechamentos f where f.unidade_id = l.unidade_id and f.dia = (l.pago_em at time zone 'America/Sao_Paulo')::date
        and f.usuario = coalesce(l.recebido_por, l.criado_por)) then raise exception 'O fechamento do dia deste lançamento já foi assinado. Reabra o fechamento antes de desfazer.'; end if;
  end if;
  update public.ans_extrato_linhas set situacao = 'pendente', lancamento_id = null, acao = null, automatica = false, motivo = null, conferido_por = null, conferido_em = null where id = x.id;
  if l.id is not null and x.acao = 'baixou' then
    if exists (select 1 from public.ans_lancamentos where estorno_de = l.id) then raise exception 'Este pagamento já foi devolvido no sistema.'; end if;
    update public.ans_lancamentos set pago_em = null, forma = null, caixa_id = null where id = l.id;
    if l.pedido_id is not null then update public.ans_pedidos set pago = pago - l.valor where id = l.pedido_id; end if;
  elsif l.id is not null and x.acao in ('criou','repasse') then
    if exists (select 1 from public.ans_lancamentos where estorno_de = l.id) then raise exception 'Este pagamento já foi devolvido no sistema.'; end if;
    delete from public.ans_lancamentos where id = l.id;
  end if;
  if x.acao = 'repasse' then update public.ans_boletos set extrato_linha_id = null where extrato_linha_id = x.id; end if;
  perform ans_privado.extrato_sugerir(x.conta_id);
end $$;
create or replace function public.ans_extrato_apagar_importacao(p_importacao uuid) returns int language plpgsql security definer set search_path = '' as $$
declare i public.ans_extrato_importacoes; n int;
begin
  select * into i from public.ans_extrato_importacoes where id = p_importacao; if not found or not nexo_privado.sou_membro(i.espaco) then raise exception 'Importação não encontrada.'; end if;
  perform ans_privado.extrato_exige(i.espaco);
  if exists (select 1 from public.ans_extrato_linhas where importacao_id = i.id and acao in ('baixou','criou','repasse')) then raise exception 'Este arquivo já deu baixa, criou lançamentos ou conferiu repasse de boletos. Desfaça essas linhas antes de apagar.'; end if;
  delete from public.ans_extrato_linhas where importacao_id = i.id; get diagnostics n = row_count;
  delete from public.ans_extrato_importacoes where id = i.id;
  perform ans_privado.extrato_sugerir(i.conta_id);
  return n;
end $$;

-- a tela da conferência: estado "sugestão" também para repasse, o repasse de cada linha, os boletos pagos que não caíram e o "pago e não está no extrato" sem os boletos do provedor
create or replace function public.ans_extrato_conferir(p_espaco uuid, p_conta uuid default null, p_estado text default null, p_pagina int default 0, p_busca text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ct public.ans_extrato_contas; r jsonb; ult record; b text := nullif(btrim(p_busca), '');
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'financeiro') then raise exception 'Você não tem acesso a esta empresa.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'financeiro');
  if p_conta is not null then select * into ct from public.ans_extrato_contas where id = p_conta and espaco = p_espaco; end if;
  if ct.id is null then select c.* into ct from public.ans_extrato_contas c left join lateral (select max(criado) m from public.ans_extrato_importacoes i where i.conta_id = c.id) i on true where c.espaco = p_espaco order by i.m desc nulls last, c.criado limit 1; end if;
  r := jsonb_build_object('contas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'banco', c.banco, 'agencia', c.agencia, 'numero', c.numero,
    'pendentes', (select count(*) from public.ans_extrato_linhas l where l.conta_id = c.id and l.situacao = 'pendente')) order by c.nome) from public.ans_extrato_contas c where c.espaco = p_espaco), '[]'::jsonb),
    'nao_caiu', ans_privado.boletos_nao_caiu(p_espaco), 'ultimo', (select max(data) from public.ans_extrato_linhas where espaco = p_espaco));
  if ct.id is null then return r || jsonb_build_object('conta', null); end if;
  select saldo_final, saldo_em into ult from public.ans_extrato_importacoes where conta_id = ct.id and saldo_final is not null order by saldo_em desc, criado desc limit 1;
  return r || jsonb_build_object(
    'conta', jsonb_build_object('id', ct.id, 'nome', ct.nome, 'banco', ct.banco, 'agencia', ct.agencia, 'numero', ct.numero, 'saldo_inicial', ct.saldo_inicial, 'saldo_inicial_em', ct.saldo_inicial_em),
    'saldo', (select jsonb_build_object('banco', ult.saldo_final, 'banco_em', ult.saldo_em,
        'sistema', ct.saldo_inicial + coalesce(sum(valor) filter (where situacao = 'conferida' and data <= coalesce(ult.saldo_em, data)), 0),
        'extrato', ct.saldo_inicial + coalesce(sum(valor) filter (where data <= coalesce(ult.saldo_em, data)), 0),
        'pendente', coalesce(sum(valor) filter (where situacao = 'pendente' and data <= coalesce(ult.saldo_em, data)), 0),
        'ignorada', coalesce(sum(valor) filter (where situacao = 'ignorada' and data <= coalesce(ult.saldo_em, data)), 0),
        'inicio', min(data), 'fim', max(data)) from public.ans_extrato_linhas where conta_id = ct.id),
    'conta_estados', (select jsonb_build_object('bateu', count(*) filter (where situacao = 'conferida'), 'sugestao', count(*) filter (where situacao = 'pendente' and (sugestao is not null or repasse is not null)),
        'sem_par', count(*) filter (where situacao = 'pendente' and sugestao is null and repasse is null), 'ignorada', count(*) filter (where situacao = 'ignorada'), 'todas', count(*),
        'repasse', count(*) filter (where situacao = 'pendente' and sugestao is null and repasse is not null)) from public.ans_extrato_linhas where conta_id = ct.id),
    'importacoes', coalesce((select jsonb_agg(to_jsonb(i) order by i.criado desc) from (select id, arquivo, formato, inicio, fim, saldo_final, linhas, novas, casadas, criado from public.ans_extrato_importacoes where conta_id = ct.id order by criado desc limit 10) i), '[]'::jsonb),
    'pagina', p_pagina,
    'linhas', coalesce((select jsonb_agg(z order by z.ord) from (
      select row_number() over (order by l.data desc, l.criado desc, l.id) ord, l.id, l.data, l.valor, l.descricao, l.documento, l.forma, l.motivo, l.acao, l.automatica,
        case when l.situacao = 'conferida' then 'bateu' when l.situacao = 'ignorada' then 'ignorada' when l.sugestao is not null or l.repasse is not null then 'sugestao' else 'sem_par' end estado,
        case when l.situacao = 'pendente' and l.sugestao is null and l.repasse is not null then ans_privado.repasse_json(p_espaco, l.repasse, l.valor)
          when l.acao = 'repasse' then ans_privado.repasse_json(p_espaco, (select array_agg(x.id) from public.ans_boletos x where x.extrato_linha_id = l.id), l.valor) end repasse,
        (select jsonb_build_object('id', x.id, 'descricao', x.descricao, 'favorecido', x.favorecido, 'cliente', c.nome, 'categoria', x.categoria, 'valor', x.valor, 'vencimento', x.vencimento, 'pago_em', x.pago_em, 'pedido_id', x.pedido_id,
           'parecido', ans_privado.extrato_parecido(l.descricao, concat_ws('|', x.favorecido, c.nome, x.descricao)))
          from public.ans_lancamentos x left join public.ans_clientes c on c.id = x.cliente_id where x.id = coalesce(l.lancamento_id, l.sugestao) and ans_privado.na_unidade(p_espaco, x.unidade_id)) par
      from public.ans_extrato_linhas l where l.conta_id = ct.id
        and (p_estado is null or p_estado = 'todas' or (p_estado = 'conferir' and l.situacao = 'pendente') or (p_estado = 'bateu' and l.situacao = 'conferida') or (p_estado = 'ignorada' and l.situacao = 'ignorada')
          or (p_estado = 'sugestao' and l.situacao = 'pendente' and (l.sugestao is not null or l.repasse is not null)) or (p_estado = 'sem_par' and l.situacao = 'pendente' and l.sugestao is null and l.repasse is null))
        and (b is null or l.descricao ilike '%' || b || '%' or l.documento ilike '%' || b || '%' or abs(l.valor)::text = replace(replace(b, '.', ''), ',', '.'))
      order by l.data desc, l.criado desc, l.id offset greatest(p_pagina, 0) * 100 limit 101) z), '[]'::jsonb),
    -- pago pelo banco no sistema (Pix, transferência, boleto) no período do extrato e que não apareceu em nenhuma linha. Boleto do provedor que repassa fica de fora: ele aparece em "pago, mas não caiu".
    'fora', coalesce((select jsonb_agg(to_jsonb(f)) from (select l.id, l.tipo, l.descricao, l.favorecido, l.valor, l.forma, l.pago_em from public.ans_lancamentos l
        where l.espaco = p_espaco and l.pago_em is not null and l.forma in ('pix','transferencia','boleto') and l.estorno_de is null
          and l.pago_em >= ans_privado.extrato_dia0((select min(data) from public.ans_extrato_linhas where conta_id = ct.id)) and l.pago_em < ans_privado.extrato_dia0((select max(data) from public.ans_extrato_linhas where conta_id = ct.id) + 1)
          and not exists (select 1 from public.ans_extrato_linhas x where x.lancamento_id = l.id or (x.sugestao = l.id and x.situacao = 'pendente')) and ans_privado.na_unidade(p_espaco, l.unidade_id)
          and not exists (select 1 from public.ans_boletos bo where (bo.lancamento_id = l.id or bo.juros_lanc_id = l.id) and bo.situacao = 'pago' and ans_privado.boleto_repassa(bo.provedor))
        order by l.pago_em desc limit 30) f), '[]'::jsonb));
end $$;

-- ------------------------------------------------------------ quem pode chamar o quê (as funções que já existiam mantêm as permissões no "create or replace")
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_extrato_confirmar_repasse','ans_extrato_repasse_procurar','ans_boletos_nao_caiu'))
       or (ns.nspname = 'ans_privado' and p.proname in ('boleto_repassa','boleto_no_extrato','dias_uteis','boleto_credito','repasse_candidatos','repasse_achar','repasse_json','boletos_nao_caiu','repasse_confirmar')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
