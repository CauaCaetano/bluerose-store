-- Segurança, parte 2: correções da revisão nas funções do 37 e do 38.
-- 1. compra de usado paga em crédito: só a gestão gera crédito (igual ao ans_os_credito_gerar), com o mesmo teto; fotos e assinatura conferidas antes de gravar.
-- 2. desconto do aplicador acertado: só quem vê o pedido.
-- 3. desfazer recebido na porta: quem não anotou precisa ver o pedido.
-- 4. resolver reclamação: só o responsável ou quem vê o pedido.
-- Roda depois do 38. Pode rodar de novo sem erro. Só troca o corpo das funções; mantém as permissões de cada uma.

-- ------------------------------------------------------------ 1 compra de aparelho usado (troca a do 37)
create or replace function public.ans_os_usado_comprar(p_espaco uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid; val numeric; pv numeric; fo text; cli uuid; mo text; se text; vn text; vd text; nome text; it uuid; r uuid; l uuid;
begin
  perform ans_privado.exige(p_espaco);
  if not (ans_privado.pode(p_espaco, 'vender') or ans_privado.pode(p_espaco, 'estoque') or ans_privado.pode(p_espaco, 'gestao')) then raise exception 'O seu cargo não permite fazer isso.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Dados inválidos.'; end if;
  u := nullif(p ->> 'unidade_id', '')::uuid;
  if u is null then select id into u from public.ans_unidades where espaco = p_espaco and ativa and ans_privado.na_unidade(p_espaco, id) order by criado limit 1; end if;
  if u is null or not exists (select 1 from public.ans_unidades where id = u and espaco = p_espaco) then raise exception 'Escolha a unidade.'; end if;
  perform ans_privado.exige_unidade(p_espaco, u);
  val := round(nullif(p ->> 'valor', '')::numeric, 2); pv := round(coalesce(nullif(p ->> 'preco_venda', '')::numeric, 0), 2);
  fo := coalesce(nullif(p ->> 'forma', ''), 'dinheiro'); cli := nullif(p ->> 'cliente_id', '')::uuid;
  mo := btrim(coalesce(p ->> 'modelo', '')); se := btrim(coalesce(p ->> 'serie', '')); vn := btrim(coalesce(p ->> 'vendedor_nome', '')); vd := btrim(coalesce(p ->> 'vendedor_doc', ''));
  if char_length(mo) < 2 then raise exception 'Escreva o modelo do aparelho.'; end if;
  if char_length(se) < 5 then raise exception 'Escreva o IMEI ou o número de série.'; end if;
  if val is null or val <= 0 then raise exception 'Escreva quanto a loja pagou.'; end if;
  if pv < 0 then raise exception 'Confira o preço de venda.'; end if;
  if char_length(vn) < 3 then raise exception 'Escreva o nome de quem está vendendo.'; end if;
  if char_length(vd) < 5 then raise exception 'Escreva o documento (RG ou CPF) de quem está vendendo.'; end if;
  if coalesce(p ->> 'foto_doc', '') = '' then raise exception 'Tire a foto do documento de quem está vendendo.'; end if;
  if coalesce(p ->> 'foto_aparelho', '') = '' then raise exception 'Tire a foto do aparelho.'; end if;
  if coalesce(p ->> 'assinatura', '') = '' then raise exception 'Falta a assinatura no termo de procedência.'; end if;
  -- novo: só imagem enviada pelo app (mesmo formato que a tabela aceita), conferida antes de gravar qualquer coisa
  if char_length(p ->> 'foto_doc') > 400000 or (p ->> 'foto_doc') !~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$' then raise exception 'A foto do documento não veio certa. Tire de novo.'; end if;
  if char_length(p ->> 'foto_aparelho') > 400000 or (p ->> 'foto_aparelho') !~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$' then raise exception 'A foto do aparelho não veio certa. Tire de novo.'; end if;
  if char_length(p ->> 'assinatura') > 300000 or (p ->> 'assinatura') !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$' then raise exception 'A assinatura não veio certa. Assine de novo.'; end if;
  if fo not in ('dinheiro','pix','credito') then raise exception 'Escolha como a loja vai pagar.'; end if;
  if cli is not null and not exists (select 1 from public.ans_clientes where id = cli and espaco = p_espaco) then raise exception 'Cliente não encontrado.'; end if;
  if fo = 'credito' and cli is null then raise exception 'Para virar crédito na loja, escolha o cliente.'; end if;
  -- novo: pagar em crédito gera crédito para o cliente: mesma permissão e mesmo teto do ans_os_credito_gerar
  if fo = 'credito' then
    perform ans_privado.exige(p_espaco, 'gestao');
    if val > 100000 then raise exception 'Crédito acima do limite: confira o valor.'; end if;
  end if;
  nome := left('Seminovo ' || concat_ws(' ', nullif(btrim(p ->> 'marca'), ''), mo, nullif(btrim(p ->> 'armazenamento'), ''), nullif(btrim(p ->> 'cor'), '')), 160);
  insert into public.ans_itens (espaco, tipo, nome, codigo, categoria, preco, custo, minimo, controla) values (p_espaco, 'produto', nome, left(se, 60), 'Seminovos', pv, val, 0, true) returning id into it;
  perform ans_privado.mexe_estoque(p_espaco, it, u, 1, 'compra', left('Compra de usado de ' || vn, 200), null);
  if fo = 'credito' then
    insert into public.ans_credito_mov (espaco, cliente_id, valor, motivo) values (p_espaco, cli, val, left('Aparelho usado na troca: ' || nome, 200));
  else
    insert into public.ans_lancamentos (espaco, unidade_id, tipo, favorecido, descricao, categoria, valor, vencimento, pago_em, forma, caixa_id, criado_por)
      values (p_espaco, u, 'saida', left(vn, 80), left('Compra de aparelho usado: ' || nome, 200), 'Compra de usados', val, ans_privado.hoje(), now(), fo, ans_privado.caixa(p_espaco, u, fo), auth.uid()) returning id into l;
  end if;
  insert into public.ans_os_usados (espaco, unidade_id, item_id, cliente_id, aparelho, marca, modelo, serie, cor, armazenamento, estado, valor, forma, vendedor_nome, vendedor_doc, foto_doc, foto_aparelho, assinatura, termo, lancamento_id)
    values (p_espaco, u, it, cli, coalesce(nullif(p ->> 'aparelho', ''), 'celular'), nullif(left(btrim(coalesce(p ->> 'marca', '')), 60), ''), left(mo, 80), left(se, 40), nullif(left(btrim(coalesce(p ->> 'cor', '')), 40), ''),
      nullif(left(btrim(coalesce(p ->> 'armazenamento', '')), 20), ''), nullif(left(btrim(coalesce(p ->> 'estado', '')), 300), ''), val, fo, left(vn, 120), left(vd, 30), p ->> 'foto_doc', p ->> 'foto_aparelho', p ->> 'assinatura', left(btrim(coalesce(p ->> 'termo', '')), 2000), l)
    returning id into r;
  return jsonb_build_object('id', r, 'item_id', it);
end $$;

-- ------------------------------------------------------------ 2 desconto do aplicador acertado (troca a do 38)
create or replace function public.ans_dedet6_acertado(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_recebidos;
begin
  select * into r from public.ans_dedet_recebidos where id = p_id for update; if not found then raise exception 'Recebimento não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'receber');
  if not ans_privado.vejo_pedido(r.pedido_id) then raise exception 'Recebimento não encontrado.'; end if;
  if r.decisao is distinct from 'descontar' then raise exception 'Este recebimento não tem desconto do aplicador.'; end if;
  if r.acertado_em is not null then raise exception 'Já foi acertado.'; end if;
  update public.ans_dedet_recebidos set acertado_em = now(), acertado_por = auth.uid() where id = r.id returning * into r;
  return to_jsonb(r) - 'espaco';
end $$;

-- ------------------------------------------------------------ 3 desfazer recebido na porta (troca a do 38): quem não anotou precisa ver o pedido
create or replace function public.ans_dedet_receber_desfaz(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_recebidos; rec boolean;
begin
  select * into r from public.ans_dedet_recebidos where id = p_id for update; if not found then raise exception 'Recebimento não encontrado.'; end if;
  perform ans_privado.exige(r.espaco, 'mover');
  rec := ans_privado.pode(r.espaco, 'receber');
  if r.recebido_por <> auth.uid() and not rec then raise exception 'Só quem anotou ou o escritório desfaz.'; end if;
  if r.recebido_por is distinct from auth.uid() and not ans_privado.vejo_pedido(r.pedido_id) then raise exception 'Recebimento não encontrado.'; end if;
  if r.situacao = 'conferido' then raise exception 'Já foi conferido e lançado no caixa: o escritório devolve pelo pedido.'; end if;
  if r.situacao = 'desfeito' then return; end if;
  if r.situacao = 'nao_bateu' and not rec then raise exception 'O escritório marcou que não bateu: só ele mexe neste recebimento.'; end if;
  if r.situacao = 'nao_bateu' and r.decisao is not null then raise exception 'A diferença já foi decidida: não dá para desfazer.'; end if;
  update public.ans_dedet_recebidos set situacao = 'desfeito', desfeito_por = auth.uid(), desfeito_em = now() where id = r.id;
  insert into public.ans_notas (espaco, pedido_id, tipo, texto) values (r.espaco, r.pedido_id, 'evento', 'Recebimento na porta desfeito por ' || coalesce(ans_privado.nome_de(r.espaco, auth.uid()), 'alguém da equipe') || '.');
end $$;

-- ------------------------------------------------------------ 4 resolver reclamação (troca a do 38): só o responsável ou quem vê o pedido (pedido_id é not null na tabela)
create or replace function public.ans_dedet6_ocorrencia_resolver(p_id uuid, p_resolucao text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.ans_dedet_ocorrencias;
begin
  select * into r from public.ans_dedet_ocorrencias where id = p_id for update; if not found then raise exception 'Reclamação não encontrada.'; end if;
  perform ans_privado.exige(r.espaco, 'mover');
  if not (ans_privado.pode(r.espaco, 'vender') or coalesce(r.responsavel = auth.uid(), false)) then raise exception 'Só o escritório ou o responsável resolve.'; end if;
  if not (coalesce(r.responsavel = auth.uid(), false) or ans_privado.vejo_pedido(r.pedido_id)) then raise exception 'Reclamação não encontrada.'; end if;
  if r.situacao = 'resolvida' then raise exception 'Esta reclamação já foi resolvida.'; end if;
  if char_length(btrim(coalesce(p_resolucao, ''))) < 3 then raise exception 'Escreva como foi resolvida.'; end if;
  update public.ans_dedet_ocorrencias set situacao = 'resolvida', resolvida_em = now(), resolvida_por = auth.uid(), resolucao = left(btrim(p_resolucao), 600) where id = r.id returning * into r;
  return to_jsonb(r) - 'espaco';
end $$;

-- ------------------------------------------------------------ permissões: as mesmas que cada função já tinha
do $$ declare f record; begin
  -- do 37: só quem entrou na conta
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'public' and p.proname = 'ans_os_usado_comprar' loop
    execute format('revoke all on function %s from public, anon', f.s);
    execute format('grant execute on function %s to authenticated', f.s);
  end loop;
  -- do 38: só quem entrou na conta
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname in ('ans_dedet6_acertado','ans_dedet_receber_desfaz','ans_dedet6_ocorrencia_resolver') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    execute format('grant execute on function %s to authenticated', f.s);
  end loop;
end $$;
