-- CDC (Lei 8.078/1990), art. 40: o orçamento diz mão de obra, peças, condições de pagamento e datas de início e término.
-- O CNPJ aparece; CPF de quem trabalha sozinho não vai para o link do cliente.
alter table public.ans_config add column if not exists orc_pagamento text check (char_length(orc_pagamento) <= 300);
do $m$
declare d text; a text := '''recado'', c.recado,'; b text := '''preco'', i.preco) order by i.ordem)';
begin
  d := pg_get_functiondef('public.ans_orcamento(uuid)'::regprocedure);
  if position('orc_pagamento' in d) = 0 then
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 or (length(d) - length(replace(d, b, ''))) / length(b) <> 1 then raise exception 'ans_orcamento mudou: confira'; end if;
    d := replace(d, a, a || ' ''documento'', case when length(regexp_replace(coalesce(c.documento, ''''), ''\D'', '''', ''g'')) = 14 then c.documento end, ''prazo'', p.prazo, ''pagamento'', c.orc_pagamento,');
    d := replace(d, b, '''preco'', i.preco, ''tipo'', (select t.tipo from public.ans_itens t where t.id = i.item_id)) order by i.ordem)');
    execute d;
  end if;
end $m$;
