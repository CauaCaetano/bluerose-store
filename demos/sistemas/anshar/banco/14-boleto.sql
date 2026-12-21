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
