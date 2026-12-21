-- Anshar · sexta parte (21/12/2026): mais gente por plano e índices para empresa grande. Rodar depois do 05.
-- Essencial até 10 pessoas, Equipe até 50, Operação sem limite.
create or replace function ans_privado.limite(e uuid) returns int language sql stable security definer set search_path = '' as $$ select case ans_privado.plano(e) when 'operacao' then 1000000 when 'equipe' then 50 else 10 end $$;
create index if not exists ans_fixos_cliente on public.ans_fixos (cliente_id);
create index if not exists ans_fixos_espaco on public.ans_fixos (espaco);
create index if not exists ans_fotos_espaco on public.ans_fotos (espaco);
create index if not exists ans_lanc_cliente on public.ans_lancamentos (cliente_id);
create index if not exists ans_lanc_unidade on public.ans_lancamentos (unidade_id);
create index if not exists ans_pitens_item on public.ans_pedido_itens (item_id);
create index if not exists ans_pedidos_unidade on public.ans_pedidos (unidade_id);
create index if not exists ans_saldos_unidade on public.ans_saldos (unidade_id);
create index if not exists ans_tarefas_pedido on public.ans_tarefas (pedido_id);
create index if not exists ans_unidades_espaco on public.ans_unidades (espaco);
