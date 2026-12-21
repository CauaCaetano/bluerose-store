-- Anshar · extrato do banco com conferência (21/12/2026). Rodar depois do 06 e do 07 ao 11 (não depende do 12). Manter igual em banco/ e app/banco/.
-- A pessoa baixa o extrato no site do banco (OFX ou planilha CSV); o navegador lê o arquivo e manda só as linhas para cá.
-- Cada linha é casada com as contas a receber, a pagar e os lançamentos: "bateu", "sugestão" (confirmar dá baixa na conta), "sem par" (criar o lançamento) ou "ignorada".
-- Importar o mesmo arquivo de novo não duplica: a chave é o código da transação do banco (FITID) ou, sem ele, um resumo da data, valor e descrição.
-- Tudo por função (security definer) ou leitura com RLS; nada de gravar direto nas tabelas.

-- ============================================================ tabelas
-- conta do banco: identificada pelo código do banco + agência + número que vêm no OFX (ou pelo nome, no CSV)
create table public.ans_extrato_contas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 60), banco text check (char_length(banco) <= 20), agencia text check (char_length(agencia) <= 20), numero text check (char_length(numero) <= 40),
  saldo_inicial numeric(14,2) not null default 0, saldo_inicial_em date, criado_por uuid default auth.uid(), criado timestamptz not null default now());
create unique index ans_extc_num on public.ans_extrato_contas (espaco, coalesce(banco, ''), coalesce(numero, '')) where numero is not null;
create unique index ans_extc_nome on public.ans_extrato_contas (espaco, lower(btrim(nome)));
-- cada arquivo importado: período, saldo final que o banco informou e quantas linhas eram novas
create table public.ans_extrato_importacoes (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  conta_id uuid not null references public.ans_extrato_contas(id) on delete cascade, arquivo text check (char_length(arquivo) <= 120), formato text not null check (formato in ('ofx','csv')),
  inicio date, fim date, saldo_final numeric(14,2), saldo_em date, linhas int not null default 0, novas int not null default 0, casadas int not null default 0,
  criado_por uuid default auth.uid(), criado timestamptz not null default now());
create index ans_exti_conta on public.ans_extrato_importacoes (conta_id, criado desc);
-- linha do extrato. valor > 0 entrou no banco, < 0 saiu. acao: casou (conta já paga), baixou (deu baixa numa conta em aberto), criou (lançamento novo)
create table public.ans_extrato_linhas (id uuid primary key default gen_random_uuid(), espaco uuid not null references public.nexo_espacos(id) on delete cascade,
  conta_id uuid not null references public.ans_extrato_contas(id) on delete cascade, importacao_id uuid references public.ans_extrato_importacoes(id) on delete set null,
  data date not null, valor numeric(14,2) not null check (valor <> 0 and abs(valor) <= 100000000), descricao text not null check (char_length(descricao) <= 200), documento text check (char_length(documento) <= 60),
  fitid text check (char_length(fitid) <= 120), forma text not null default 'transferencia' check (forma in ('pix','debito','credito','boleto','transferencia','outro')), chave text not null,
  situacao text not null default 'pendente' check (situacao in ('pendente','conferida','ignorada')), sugestao uuid references public.ans_lancamentos(id) on delete set null,
  lancamento_id uuid references public.ans_lancamentos(id) on delete set null, acao text check (acao in ('casou','baixou','criou')), automatica boolean not null default false, motivo text check (char_length(motivo) <= 120),
  conferido_por uuid, conferido_em timestamptz, criado timestamptz not null default now(), unique (conta_id, chave));
create index ans_extl_lista on public.ans_extrato_linhas (conta_id, data desc);
create index ans_extl_pend on public.ans_extrato_linhas (conta_id, data) where situacao = 'pendente';
create unique index ans_extl_lanc on public.ans_extrato_linhas (lancamento_id) where lancamento_id is not null;
create index ans_extl_sug on public.ans_extrato_linhas (sugestao) where sugestao is not null;
-- procurar o par: valor igual perto da data
create index if not exists ans_lanc_valor on public.ans_lancamentos (espaco, valor);

-- ============================================================ segurança: só leitura direta, gravação só pelas funções
do $$ declare t text; begin
  foreach t in array array['extrato_contas','extrato_importacoes','extrato_linhas'] loop
    execute format('alter table public.ans_%s enable row level security', t);
    execute format('revoke all on public.ans_%s from public, anon, authenticated', t);
    execute format('grant select on public.ans_%s to authenticated', t);
    execute format('create policy le on public.ans_%s for select to authenticated using (espaco in (select ans_privado.meus(''financeiro'')))', t);
  end loop;
end $$;
create trigger anota after insert or update or delete on public.ans_extrato_contas for each row execute function ans_privado.anota();

-- ============================================================ peças internas
-- palavras que contam para "nome parecido": sem acento, maiúsculas, 3 letras ou mais, sem as palavras de banco
create function ans_privado.extrato_palavras(t text) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct w), '{}') from regexp_split_to_table(translate(upper(coalesce(t, '')), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC'), '[^A-Z0-9]+') w
  where char_length(w) >= 3 and w !~ '^[0-9]+$' and w not in ('PIX','TED','DOC','TEF','TRANSF','TRANSFERENCIA','ENVIADO','ENVIADA','RECEBIDO','RECEBIDA','PAGAMENTO','PAGTO','PGTO','COMPRA','DEBITO','CREDITO','CARTAO',
    'LTDA','EIRELI','DOS','DAS','PARA','COM','CONTA','BOLETO','TITULO','CEL','INT','SISPAG','DEP','DEPOSITO','REM','QRS','QRCODE','EM','PELO','PELA') $$;
-- 0 a 1: quanto das palavras do lançamento aparece na descrição do banco. O lado do sistema pode vir em partes separadas por "|" (favorecido|cliente|descrição): vale a melhor parte.
create function ans_privado.extrato_parecido(banco text, sistema text) returns numeric language sql immutable set search_path = '' as $$
  select coalesce(max(case when cardinality(s) = 0 or cardinality(b) = 0 then 0 else round((select count(*) from unnest(s) x where x = any(b))::numeric / cardinality(s), 2) end), 0)
  from (select ans_privado.extrato_palavras(banco) b) z, lateral (select ans_privado.extrato_palavras(p) s from unnest(string_to_array(coalesce(sistema, ''), '|')) p) y $$;
-- dia do banco vira hora do meio-dia em Brasília (para o pago_em)
create function ans_privado.extrato_quando(d date) returns timestamptz language sql immutable set search_path = '' as $$ select (d + time '12:00') at time zone 'America/Sao_Paulo' $$;
create function ans_privado.extrato_dia0(d date) returns timestamptz language sql immutable set search_path = '' as $$ select d::timestamp at time zone 'America/Sao_Paulo' $$;
-- quem pode conferir: Financeiro, no plano Equipe ou Operação, gravando
create function ans_privado.extrato_exige(e uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin perform ans_privado.exige(e, 'financeiro'); perform ans_privado.exige_plano(e, 'financeiro'); end $$;
-- candidatos a par de uma linha: só das unidades que a pessoa vê; mesmo sentido, mesmo valor, ainda sem linha. Já pago: até 5 dias de distância. Em aberto: vencimento de 45 dias antes a 15 depois.
create function ans_privado.extrato_candidatos(e uuid, p_data date, p_valor numeric, p_desc text, p_tolera boolean default false)
returns table (id uuid, pago boolean, dias int, parecido numeric, nota numeric) language sql stable security definer set search_path = '' as $$
  select l.id, l.pago_em is not null, abs(coalesce((l.pago_em at time zone 'America/Sao_Paulo')::date, l.vencimento) - p_data),
    ans_privado.extrato_parecido(p_desc, concat_ws('|', l.favorecido, c.nome, l.descricao)) pa,
    abs(coalesce((l.pago_em at time zone 'America/Sao_Paulo')::date, l.vencimento) - p_data) - 8 * ans_privado.extrato_parecido(p_desc, concat_ws('|', l.favorecido, c.nome, l.descricao)) + case when l.pago_em is null then 1 else 0 end
  from public.ans_lancamentos l left join public.ans_clientes c on c.id = l.cliente_id
  where l.espaco = e and l.tipo = case when p_valor > 0 then 'entrada' else 'saida' end and l.estorno_de is null and ans_privado.na_unidade(e, l.unidade_id)
    and (l.valor = abs(p_valor) or (p_tolera and l.pago_em is null and l.valor > abs(p_valor)))
    and not exists (select 1 from public.ans_extrato_linhas x where x.lancamento_id = l.id)
    and not exists (select 1 from public.ans_lancamentos d where d.estorno_de = l.id)
    and ((l.pago_em is not null and l.forma is distinct from 'dinheiro' and l.pago_em >= ans_privado.extrato_dia0(p_data - (case when p_tolera then 30 else 5 end)) and l.pago_em < ans_privado.extrato_dia0(p_data + (case when p_tolera then 30 else 5 end) + 1))
      or (l.pago_em is null and l.vencimento between p_data - (case when p_tolera then 120 else 45 end) and p_data + (case when p_tolera then 60 else 15 end)))
$$;

-- casa as linhas que ainda faltam conferir: cada conta vira par de uma linha só. "Bateu" sozinho quando é a única conta já paga com o mesmo valor, até 3 dias de distância com nome parecido (ou no máximo 1 dia).
create function ans_privado.extrato_sugerir(p_conta uuid) returns int language plpgsql security definer set search_path = '' as $$
declare x record; c record; usados uuid[] := '{}'; n int := 0;
begin
  update public.ans_extrato_linhas set sugestao = null where conta_id = p_conta and situacao = 'pendente' and sugestao is not null;
  for x in select id, espaco, data, valor, descricao from public.ans_extrato_linhas where conta_id = p_conta and situacao = 'pendente' order by data, criado, id loop
    select k.* into c from (select z.*, count(*) filter (where z.pago and z.dias <= 5) over () pagos from ans_privado.extrato_candidatos(x.espaco, x.data, x.valor, x.descricao) z) k where not (k.id = any(usados)) order by k.nota, k.dias, k.id limit 1;
    if c.id is null then continue; end if;
    usados := usados || c.id;
    if c.pago and c.dias <= 3 and c.pagos = 1 and (c.parecido >= 0.34 or c.dias <= 1) then
      update public.ans_extrato_linhas set situacao = 'conferida', lancamento_id = c.id, acao = 'casou', automatica = true, conferido_em = now() where id = x.id; n := n + 1;
    else update public.ans_extrato_linhas set sugestao = c.id where id = x.id; end if;
  end loop;
  return n;
end $$;
create function ans_privado.extrato_linha(p_linha uuid) returns public.ans_extrato_linhas language plpgsql security definer set search_path = '' as $$
declare x public.ans_extrato_linhas;
begin
  select * into x from public.ans_extrato_linhas where id = p_linha for update;
  if not found or not nexo_privado.sou_membro(x.espaco) then raise exception 'Linha do extrato não encontrada.'; end if;
  perform ans_privado.extrato_exige(x.espaco); return x;
end $$;

-- linhas que vieram do navegador, limpas: sem valor zero, descrição sem espaços sobrando, forma conhecida
create function ans_privado.extrato_entrada(j jsonb) returns table (n bigint, data date, valor numeric, descricao text, documento text, fitid text, forma text) language sql immutable set search_path = '' as $$
  select r.o, r.data, round(r.valor, 2), coalesce(nullif(left(regexp_replace(btrim(coalesce(r.descricao, '')), '\s+', ' ', 'g'), 200), ''), 'Sem descrição'), left(nullif(btrim(r.documento), ''), 60), left(nullif(btrim(r.fitid), ''), 120),
    case when r.forma in ('pix','debito','credito','boleto','transferencia','outro') then r.forma else 'transferencia' end
  from rows from (jsonb_to_recordset(j) as (data date, valor numeric, descricao text, documento text, fitid text, forma text)) with ordinality as r(data, valor, descricao, documento, fitid, forma, o) where r.data is not null and round(coalesce(r.valor, 0), 2) <> 0 $$;

-- ============================================================ importar
-- p = { conta_id?, conta: {nome, banco, agencia, numero}, arquivo, formato, saldo_final, saldo_em, linhas: [{data, valor, descricao, documento, fitid, forma}] }
create function public.ans_importar_extrato(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ct public.ans_extrato_contas; imp uuid; tot int; nov int; bat int; ini date; fim date; sf numeric := nullif(p ->> 'saldo_final', '')::numeric; se date := nullif(p ->> 'saldo_em', '')::date;
  bco text := nullif(btrim(p #>> '{conta,banco}'), ''); num text := nullif(regexp_replace(coalesce(p #>> '{conta,numero}', ''), '\s', '', 'g'), ''); nm text := nullif(btrim(p #>> '{conta,nome}'), '');
begin
  perform ans_privado.extrato_exige(p_espaco);
  if jsonb_typeof(p -> 'linhas') is distinct from 'array' or jsonb_array_length(p -> 'linhas') = 0 then raise exception 'O arquivo não tem nenhum lançamento.'; end if;
  if jsonb_array_length(p -> 'linhas') > 5000 then raise exception 'Arquivo grande demais: baixe no máximo 5.000 lançamentos por vez (um ou dois meses).'; end if;
  if p ->> 'formato' not in ('ofx','csv') then raise exception 'Formato de arquivo não reconhecido.'; end if;
  -- a conta: a escolhida, a que tem o mesmo banco e número, ou uma nova
  if nullif(p ->> 'conta_id', '') is not null then
    select * into ct from public.ans_extrato_contas where id = (p ->> 'conta_id')::uuid and espaco = p_espaco; if not found then raise exception 'Conta do banco não encontrada.'; end if;
  else
    if num is not null then select * into ct from public.ans_extrato_contas where espaco = p_espaco and coalesce(banco, '') = coalesce(bco, '') and numero = num; end if;
    if ct.id is null and nm is not null then select * into ct from public.ans_extrato_contas where espaco = p_espaco and lower(btrim(nome)) = lower(nm); end if;
    if ct.id is null then
      insert into public.ans_extrato_contas (espaco, nome, banco, agencia, numero) values (p_espaco, left(coalesce(nm, concat_ws(' ', bco, num), 'Conta do banco'), 60), left(bco, 20), left(nullif(btrim(p #>> '{conta,agencia}'), ''), 20), left(num, 40)) returning * into ct;
    end if;
  end if;
  select count(*), min(data), max(data) into tot, ini, fim from ans_privado.extrato_entrada(p -> 'linhas');
  if tot = 0 then raise exception 'O arquivo não tem nenhum lançamento com data e valor.'; end if;
  if exists (select 1 from ans_privado.extrato_entrada(p -> 'linhas') where abs(valor) > 100000000 or data < date '2000-01-01' or data > ans_privado.hoje() + 400) then raise exception 'Há linhas com data ou valor fora do normal. Confira as colunas escolhidas.'; end if;
  insert into public.ans_extrato_importacoes (espaco, conta_id, arquivo, formato, inicio, fim, saldo_final, saldo_em, linhas) values (p_espaco, ct.id, left(p ->> 'arquivo', 120), p ->> 'formato', ini, fim, sf, coalesce(se, case when sf is not null then fim end), tot) returning id into imp;
  -- a chave não muda se o mesmo arquivo (ou um período que se sobrepõe) vier de novo
  insert into public.ans_extrato_linhas (espaco, conta_id, importacao_id, data, valor, descricao, documento, fitid, forma, chave)
    select p_espaco, ct.id, imp, data, valor, descricao, documento, fitid, forma, md5(b || '|' || valor::text || '|' || row_number() over (partition by b, valor order by n))
    from (select *, coalesce('f' || fitid, 'h' || data::text || '|' || upper(descricao) || '|' || coalesce(documento, '')) b from ans_privado.extrato_entrada(p -> 'linhas')) t
    on conflict (conta_id, chave) do nothing;
  get diagnostics nov = row_count;
  -- conta nova: o saldo de antes do primeiro dia sai do saldo final que o banco informou
  if ct.saldo_inicial_em is null then
    update public.ans_extrato_contas set saldo_inicial_em = ini - 1, saldo_inicial = coalesce(sf - (select coalesce(sum(valor), 0) from ans_privado.extrato_entrada(p -> 'linhas') where data <= coalesce(se, fim)), 0) where id = ct.id;
  end if;
  bat := ans_privado.extrato_sugerir(ct.id);
  update public.ans_extrato_importacoes set novas = nov, casadas = bat where id = imp;
  return jsonb_build_object('conta_id', ct.id, 'importacao_id', imp, 'linhas', tot, 'novas', nov, 'repetidas', tot - nov, 'bateu', bat,
    'sugestoes', (select count(*) from public.ans_extrato_linhas where conta_id = ct.id and situacao = 'pendente' and sugestao is not null),
    'sem_par', (select count(*) from public.ans_extrato_linhas where conta_id = ct.id and situacao = 'pendente' and sugestao is null));
end $$;

-- ============================================================ ver a conferência de uma conta (100 linhas por vez)
create function public.ans_extrato_conferir(p_espaco uuid, p_conta uuid default null, p_estado text default null, p_pagina int default 0, p_busca text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ct public.ans_extrato_contas; r jsonb; ult record; b text := nullif(btrim(p_busca), '');
begin
  if not nexo_privado.sou_membro(p_espaco) or not ans_privado.pode(p_espaco, 'financeiro') then raise exception 'Você não tem acesso a esta empresa.'; end if;
  perform ans_privado.exige_plano(p_espaco, 'financeiro');
  if p_conta is not null then select * into ct from public.ans_extrato_contas where id = p_conta and espaco = p_espaco; end if;
  if ct.id is null then select c.* into ct from public.ans_extrato_contas c left join lateral (select max(criado) m from public.ans_extrato_importacoes i where i.conta_id = c.id) i on true where c.espaco = p_espaco order by i.m desc nulls last, c.criado limit 1; end if;
  r := jsonb_build_object('contas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'banco', c.banco, 'agencia', c.agencia, 'numero', c.numero,
    'pendentes', (select count(*) from public.ans_extrato_linhas l where l.conta_id = c.id and l.situacao = 'pendente')) order by c.nome) from public.ans_extrato_contas c where c.espaco = p_espaco), '[]'::jsonb));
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
    'conta_estados', (select jsonb_build_object('bateu', count(*) filter (where situacao = 'conferida'), 'sugestao', count(*) filter (where situacao = 'pendente' and sugestao is not null),
        'sem_par', count(*) filter (where situacao = 'pendente' and sugestao is null), 'ignorada', count(*) filter (where situacao = 'ignorada'), 'todas', count(*)) from public.ans_extrato_linhas where conta_id = ct.id),
    'importacoes', coalesce((select jsonb_agg(to_jsonb(i) order by i.criado desc) from (select id, arquivo, formato, inicio, fim, saldo_final, linhas, novas, casadas, criado from public.ans_extrato_importacoes where conta_id = ct.id order by criado desc limit 10) i), '[]'::jsonb),
    'pagina', p_pagina,
    'linhas', coalesce((select jsonb_agg(z order by z.ord) from (
      select row_number() over (order by l.data desc, l.criado desc, l.id) ord, l.id, l.data, l.valor, l.descricao, l.documento, l.forma, l.motivo, l.acao, l.automatica,
        case when l.situacao = 'conferida' then 'bateu' when l.situacao = 'ignorada' then 'ignorada' when l.sugestao is not null then 'sugestao' else 'sem_par' end estado,
        (select jsonb_build_object('id', x.id, 'descricao', x.descricao, 'favorecido', x.favorecido, 'cliente', c.nome, 'categoria', x.categoria, 'valor', x.valor, 'vencimento', x.vencimento, 'pago_em', x.pago_em, 'pedido_id', x.pedido_id,
           'parecido', ans_privado.extrato_parecido(l.descricao, concat_ws('|', x.favorecido, c.nome, x.descricao)))
          from public.ans_lancamentos x left join public.ans_clientes c on c.id = x.cliente_id where x.id = coalesce(l.lancamento_id, l.sugestao) and ans_privado.na_unidade(p_espaco, x.unidade_id)) par
      from public.ans_extrato_linhas l where l.conta_id = ct.id
        and (p_estado is null or p_estado = 'todas' or (p_estado = 'conferir' and l.situacao = 'pendente') or (p_estado = 'bateu' and l.situacao = 'conferida') or (p_estado = 'ignorada' and l.situacao = 'ignorada')
          or (p_estado = 'sugestao' and l.situacao = 'pendente' and l.sugestao is not null) or (p_estado = 'sem_par' and l.situacao = 'pendente' and l.sugestao is null))
        and (b is null or l.descricao ilike '%' || b || '%' or l.documento ilike '%' || b || '%' or abs(l.valor)::text = replace(replace(b, '.', ''), ',', '.'))
      order by l.data desc, l.criado desc, l.id offset greatest(p_pagina, 0) * 100 limit 101) z), '[]'::jsonb),
    -- pago pelo banco no sistema (Pix, transferência, boleto) no período do extrato e que não apareceu em nenhuma linha
    'fora', coalesce((select jsonb_agg(to_jsonb(f)) from (select l.id, l.tipo, l.descricao, l.favorecido, l.valor, l.forma, l.pago_em from public.ans_lancamentos l
        where l.espaco = p_espaco and l.pago_em is not null and l.forma in ('pix','transferencia','boleto') and l.estorno_de is null
          and l.pago_em >= ans_privado.extrato_dia0((select min(data) from public.ans_extrato_linhas where conta_id = ct.id)) and l.pago_em < ans_privado.extrato_dia0((select max(data) from public.ans_extrato_linhas where conta_id = ct.id) + 1)
          and not exists (select 1 from public.ans_extrato_linhas x where x.lancamento_id = l.id or (x.sugestao = l.id and x.situacao = 'pendente')) and ans_privado.na_unidade(p_espaco, l.unidade_id)
        order by l.pago_em desc limit 30) f), '[]'::jsonb));
end $$;

-- ============================================================ conferir uma linha
-- confirmar o par: conta já paga só liga; conta em aberto ganha a baixa com a data do banco (valor menor que a conta: baixa parcial, o resto continua em aberto)
create function public.ans_extrato_confirmar(p_linha uuid, p_lanc uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare x public.ans_extrato_linhas := ans_privado.extrato_linha(p_linha); l public.ans_lancamentos; a text; v numeric := abs(x.valor);
begin
  if x.situacao <> 'pendente' then raise exception 'Esta linha já foi conferida.'; end if;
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
  update public.ans_extrato_linhas set situacao = 'conferida', lancamento_id = l.id, sugestao = null, acao = a, automatica = false, motivo = null, conferido_por = auth.uid(), conferido_em = now() where id = x.id;
  if exists (select 1 from public.ans_extrato_linhas where conta_id = x.conta_id and sugestao = l.id) then perform ans_privado.extrato_sugerir(x.conta_id); end if;
  return jsonb_build_object('acao', a, 'lancamento_id', l.id);
end $$;
-- confirmar todas as sugestões da conta de uma vez (até 300 por clique)
create function public.ans_extrato_confirmar_todas(p_espaco uuid, p_conta uuid) returns int language plpgsql security definer set search_path = '' as $$
declare i uuid; n int := 0;
begin
  perform ans_privado.extrato_exige(p_espaco);
  if not exists (select 1 from public.ans_extrato_contas where id = p_conta and espaco = p_espaco) then raise exception 'Conta do banco não encontrada.'; end if;
  -- só as sugestões de contas das unidades que a pessoa vê
  for i in select x.id from public.ans_extrato_linhas x join public.ans_lancamentos l on l.id = x.sugestao where x.conta_id = p_conta and x.situacao = 'pendente' and ans_privado.na_unidade(p_espaco, l.unidade_id) order by x.data limit 300 loop
    if (select sugestao from public.ans_extrato_linhas where id = i) is not null then perform public.ans_extrato_confirmar(i); n := n + 1; end if;
  end loop;
  return n;
end $$;
-- linha sem par: vira lançamento pago na data do banco, com a categoria escolhida
create function public.ans_extrato_criar(p_linha uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare x public.ans_extrato_linhas := ans_privado.extrato_linha(p_linha); l uuid;
begin
  if x.situacao <> 'pendente' then raise exception 'Esta linha já foi conferida.'; end if;
  l := public.ans_lancar(x.espaco, jsonb_build_object('tipo', case when x.valor > 0 then 'entrada' else 'saida' end, 'descricao', left(coalesce(nullif(btrim(p ->> 'descricao'), ''), x.descricao), 200),
    'categoria', left(coalesce(nullif(btrim(p ->> 'categoria'), ''), 'Outros'), 60), 'favorecido', left(nullif(btrim(p ->> 'favorecido'), ''), 80), 'valor', abs(x.valor), 'pago', true, 'forma', x.forma,
    'vencimento', x.data, 'cliente_id', nullif(p ->> 'cliente_id', ''), 'unidade_id', nullif(p ->> 'unidade_id', '')));
  update public.ans_lancamentos set pago_em = ans_privado.extrato_quando(x.data) where id = l;
  update public.ans_extrato_linhas set situacao = 'conferida', lancamento_id = l, sugestao = null, acao = 'criou', automatica = false, motivo = null, conferido_por = auth.uid(), conferido_em = now() where id = x.id;
  return l;
end $$;
-- ignorar: transferência entre contas da própria empresa, aplicação, estorno do banco...
create function public.ans_extrato_ignorar(p_linha uuid, p_motivo text default null) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_extrato_linhas := ans_privado.extrato_linha(p_linha); s uuid := x.sugestao;
begin
  if x.situacao <> 'pendente' then raise exception 'Esta linha já foi conferida.'; end if;
  update public.ans_extrato_linhas set situacao = 'ignorada', sugestao = null, motivo = left(nullif(btrim(p_motivo), ''), 120), conferido_por = auth.uid(), conferido_em = now() where id = x.id;
  if s is not null then perform ans_privado.extrato_sugerir(x.conta_id); end if;
end $$;
-- desfazer: volta a linha para "conferir". Baixa feita aqui volta a ficar em aberto; lançamento criado aqui é apagado.
-- Só quem vê a unidade do lançamento; nunca depois do caixa ou do fechamento do dia daquele lançamento.
create function public.ans_extrato_desfazer(p_linha uuid) returns void language plpgsql security definer set search_path = '' as $$
declare x public.ans_extrato_linhas := ans_privado.extrato_linha(p_linha); l public.ans_lancamentos;
begin
  if x.situacao = 'pendente' then raise exception 'Esta linha ainda não foi conferida.'; end if;
  if x.lancamento_id is not null then select * into l from public.ans_lancamentos where id = x.lancamento_id for update; end if;
  if l.id is not null then perform ans_privado.exige_unidade(l.espaco, l.unidade_id); end if;
  if l.id is not null and x.acao in ('baixou','criou') then
    if l.caixa_id is not null and exists (select 1 from public.ans_caixas where id = l.caixa_id and fechado_em is not null) then raise exception 'O caixa deste lançamento já foi fechado. Não dá para desfazer.'; end if;
    if l.pago_em is not null and (l.tipo = 'entrada' or l.forma = 'dinheiro') and exists (select 1 from public.ans_fechamentos f where f.unidade_id = l.unidade_id and f.dia = (l.pago_em at time zone 'America/Sao_Paulo')::date
        and f.usuario = coalesce(l.recebido_por, l.criado_por)) then raise exception 'O fechamento do dia deste lançamento já foi assinado. Reabra o fechamento antes de desfazer.'; end if;
  end if;
  update public.ans_extrato_linhas set situacao = 'pendente', lancamento_id = null, acao = null, automatica = false, motivo = null, conferido_por = null, conferido_em = null where id = x.id;
  if l.id is not null and x.acao = 'baixou' then
    if exists (select 1 from public.ans_lancamentos where estorno_de = l.id) then raise exception 'Este pagamento já foi devolvido no sistema.'; end if;
    update public.ans_lancamentos set pago_em = null, forma = null, caixa_id = null where id = l.id;
    if l.pedido_id is not null then update public.ans_pedidos set pago = pago - l.valor where id = l.pedido_id; end if;
  elsif l.id is not null and x.acao = 'criou' then
    if exists (select 1 from public.ans_lancamentos where estorno_de = l.id) then raise exception 'Este pagamento já foi devolvido no sistema.'; end if;
    delete from public.ans_lancamentos where id = l.id;
  end if;
  perform ans_privado.extrato_sugerir(x.conta_id);
end $$;
-- procurar outra conta para a linha: mesmo valor até 30 dias, ou conta em aberto maior (baixa parcial)
create function public.ans_extrato_procurar(p_linha uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare x public.ans_extrato_linhas;
begin
  select * into x from public.ans_extrato_linhas where id = p_linha;
  if not found or not nexo_privado.sou_membro(x.espaco) or not ans_privado.pode(x.espaco, 'financeiro') then raise exception 'Linha do extrato não encontrada.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'descricao', l.descricao, 'favorecido', l.favorecido, 'cliente', c.nome, 'categoria', l.categoria, 'valor', l.valor, 'vencimento', l.vencimento, 'pago_em', l.pago_em,
      'dias', k.dias, 'parecido', k.parecido, 'parcial', l.pago_em is null and l.valor > abs(x.valor)) order by k.nota, k.dias)
    from (select * from ans_privado.extrato_candidatos(x.espaco, x.data, x.valor, x.descricao, true) order by nota, dias limit 15) k join public.ans_lancamentos l on l.id = k.id left join public.ans_clientes c on c.id = l.cliente_id), '[]'::jsonb);
end $$;
-- procurar o par de novo (depois de lançar contas novas no sistema)
create function public.ans_extrato_recasar(p_espaco uuid, p_conta uuid) returns int language plpgsql security definer set search_path = '' as $$
begin
  perform ans_privado.extrato_exige(p_espaco);
  if not exists (select 1 from public.ans_extrato_contas where id = p_conta and espaco = p_espaco) then raise exception 'Conta do banco não encontrada.'; end if;
  return ans_privado.extrato_sugerir(p_conta);
end $$;
-- nome e saldo de partida da conta
create function public.ans_extrato_salvar_conta(p_conta uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare c public.ans_extrato_contas;
begin
  select * into c from public.ans_extrato_contas where id = p_conta for update; if not found or not nexo_privado.sou_membro(c.espaco) then raise exception 'Conta do banco não encontrada.'; end if;
  perform ans_privado.extrato_exige(c.espaco);
  if char_length(btrim(coalesce(p ->> 'nome', ''))) not between 1 and 60 then raise exception 'Dê um nome à conta (até 60 letras).'; end if;
  if exists (select 1 from public.ans_extrato_contas where espaco = c.espaco and id <> c.id and lower(btrim(nome)) = lower(btrim(p ->> 'nome'))) then raise exception 'Já existe outra conta com esse nome.'; end if;
  update public.ans_extrato_contas set nome = btrim(p ->> 'nome'), saldo_inicial = coalesce(round(nullif(p ->> 'saldo_inicial', '')::numeric, 2), saldo_inicial) where id = c.id;
end $$;
-- arquivo importado na conta errada: apaga as linhas dele (as que deram baixa ou criaram lançamento precisam ser desfeitas antes)
create function public.ans_extrato_apagar_importacao(p_importacao uuid) returns int language plpgsql security definer set search_path = '' as $$
declare i public.ans_extrato_importacoes; n int;
begin
  select * into i from public.ans_extrato_importacoes where id = p_importacao; if not found or not nexo_privado.sou_membro(i.espaco) then raise exception 'Importação não encontrada.'; end if;
  perform ans_privado.extrato_exige(i.espaco);
  if exists (select 1 from public.ans_extrato_linhas where importacao_id = i.id and acao in ('baixou','criou')) then raise exception 'Este arquivo já deu baixa ou criou lançamentos. Desfaça essas linhas antes de apagar.'; end if;
  delete from public.ans_extrato_linhas where importacao_id = i.id; get diagnostics n = row_count;
  delete from public.ans_extrato_importacoes where id = i.id;
  perform ans_privado.extrato_sugerir(i.conta_id);
  return n;
end $$;

-- ============================================================ quem pode chamar o quê
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, ns.nspname e from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where (ns.nspname = 'public' and p.proname in ('ans_importar_extrato','ans_extrato_conferir','ans_extrato_confirmar','ans_extrato_confirmar_todas','ans_extrato_criar','ans_extrato_ignorar','ans_extrato_desfazer',
      'ans_extrato_procurar','ans_extrato_recasar','ans_extrato_salvar_conta','ans_extrato_apagar_importacao'))
       or (ns.nspname = 'ans_privado' and p.proname in ('extrato_palavras','extrato_parecido','extrato_quando','extrato_dia0','extrato_exige','extrato_candidatos','extrato_sugerir','extrato_linha','extrato_entrada')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.e = 'public' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
