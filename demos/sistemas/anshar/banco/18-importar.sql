-- Anshar · importar clientes e aparelhos de uma planilha (21/12/2026). Rodar depois do 17. Manter igual em banco/ e app/banco/. Pode rodar mais de uma vez.
-- A tela lê o CSV ou o XLSX no navegador, a pessoa liga as colunas aos campos e manda as linhas prontas para cá, até 2000 por vez.
-- Cliente que já existe (mesmo documento ou mesmo telefone) não entra de novo: o aparelho da linha vai para ele.
-- Linha sem documento e sem telefone junta pelo nome (planilha com o cliente repetido em cada aparelho).
-- Devolve quantos entraram e a lista das linhas puladas com o motivo.

-- telefone só com os números, sem o 55 do Brasil e sem zero na frente; menos de 8 números não serve para comparar
create or replace function ans_privado.so_fone(t text) returns text language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(t, ''), '\D', '', 'g');
begin
  if length(d) >= 12 and left(d, 2) = '55' then d := substr(d, 3); end if;
  d := ltrim(d, '0');
  return case when length(d) between 8 and 13 then d end;
end $$;

-- CPF (11) ou CNPJ (14) só com os números
create or replace function ans_privado.so_doc(t text) returns text language sql immutable set search_path = '' as $$
  select case when length(x) in (11, 14) then x end from (select regexp_replace(coalesce(t, ''), '\D', '', 'g') x) y $$;

-- texto limpo e cortado no tamanho da coluna (o '= + - @' do começo, que o Excel trata como fórmula, sai)
create or replace function ans_privado.imp_txt(t text, n int) returns text language sql immutable set search_path = '' as $$
  select nullif(left(btrim(regexp_replace(regexp_replace(coalesce(t, ''), '[\r\n\t]+', ' ', 'g'), '^''?[=+@]+', '')), n), '') $$;

-- p_linhas: [{ linha, nome, telefone, documento, email, endereco, aparelho: { descricao, marca, modelo, serie, extra: {...} } }]
create or replace function public.ans_importar_planilha(p_espaco uuid, p_linhas jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l jsonb; n int; num int; ap jsonb; ex jsonb; cid uuid; v_nome text; fone text; doc text; descr text; v_marca text; v_serie text;
  c_novos int := 0; c_achados int := 0; a_novos int := 0; pul jsonb := '[]'; npul int := 0; novo boolean; criou boolean; criados uuid[] := '{}';
begin
  perform ans_privado.exige(p_espaco, 'cadastra');
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' then raise exception 'Planilha inválida.'; end if;
  if jsonb_array_length(p_linhas) > 2000 then raise exception 'Mande no máximo 2000 linhas por vez. Divida a planilha em partes.'; end if;

  for l, n in select v, o::int from jsonb_array_elements(p_linhas) with ordinality as x(v, o) loop
    num := case when jsonb_typeof(l -> 'linha') = 'number' then least(greatest((l ->> 'linha')::numeric, 0), 1000000)::int else n end;
    if jsonb_typeof(l) <> 'object' then npul := npul + 1; if npul <= 300 then pul := pul || jsonb_build_object('linha', num, 'motivo', 'linha ilegível'); end if; continue; end if;
    begin
      v_nome := ans_privado.imp_txt(l ->> 'nome', 120); fone := ans_privado.so_fone(l ->> 'telefone'); doc := ans_privado.so_doc(l ->> 'documento');
      ap := case when jsonb_typeof(l -> 'aparelho') = 'object' then l -> 'aparelho' end;
      descr := ans_privado.imp_txt(ap ->> 'descricao', 160);
      v_marca := ans_privado.imp_txt(concat_ws(' ', ans_privado.imp_txt(ap ->> 'marca', 80), ans_privado.imp_txt(ap ->> 'modelo', 80)), 80);
      v_serie := ans_privado.imp_txt(ap ->> 'serie', 80);
      -- aparelho sem descrição: usa o tipo ou a marca, para não perder a linha
      if descr is null and ap is not null then descr := coalesce(ans_privado.imp_txt(ap #>> '{extra,tipo}', 160), v_marca, case when v_serie is not null then 'Aparelho' end); end if;

      if v_nome is null and fone is null and doc is null and descr is null then
        npul := npul + 1; if npul <= 300 then pul := pul || jsonb_build_object('linha', num, 'motivo', 'linha vazia'); end if; continue;
      end if;

      -- acha o cliente: documento, depois telefone; sem os dois, pelo nome
      cid := null; novo := false; criou := false;
      if doc is not null then select c.id into cid from public.ans_clientes c where c.espaco = p_espaco and ans_privado.so_doc(c.documento) = doc order by c.criado limit 1; end if;
      if cid is null and fone is not null then select c.id into cid from public.ans_clientes c where c.espaco = p_espaco and ans_privado.so_fone(c.telefone) = fone order by c.criado limit 1; end if;
      if cid is null and doc is null and fone is null and v_nome is not null then select c.id into cid from public.ans_clientes c where c.espaco = p_espaco and lower(btrim(c.nome)) = lower(v_nome) order by c.criado limit 1; end if;

      if cid is null then
        if v_nome is null then npul := npul + 1; if npul <= 300 then pul := pul || jsonb_build_object('linha', num, 'motivo', 'sem o nome do cliente'); end if; continue; end if;
        insert into public.ans_clientes (espaco, nome, telefone, documento, email, endereco, origem)
          values (p_espaco, v_nome, ans_privado.imp_txt(l ->> 'telefone', 30), ans_privado.imp_txt(l ->> 'documento', 24), ans_privado.imp_txt(l ->> 'email', 160), ans_privado.imp_txt(l ->> 'endereco', 240), 'Planilha')
          returning id into cid;
        c_novos := c_novos + 1; novo := true; criou := true; criados := criados || cid;
      elsif cid = any(criados) then novo := true; -- cliente que entrou numa linha de cima desta mesma planilha
      end if;

      if descr is null then
        if not novo then c_achados := c_achados + 1; end if;
        if not criou then npul := npul + 1; if npul <= 300 then pul := pul || jsonb_build_object('linha', num, 'motivo', case when novo then 'cliente repetido na planilha' else 'cliente já cadastrado' end); end if; end if;
        continue;
      end if;
      if not novo then c_achados := c_achados + 1; end if;

      -- mesmo número de série no mesmo cliente: já está cadastrado
      if v_serie is not null and exists (select 1 from public.ans_equipamentos e where e.espaco = p_espaco and e.cliente_id = cid and lower(e.serie) = lower(v_serie)) then
        npul := npul + 1; if npul <= 300 then pul := pul || jsonb_build_object('linha', num, 'motivo', 'aparelho já cadastrado (mesma série)'); end if; continue;
      end if;

      -- campos do ramo: só chave curta e texto curto
      select coalesce(jsonb_object_agg(k, left(btrim(v), 160)), '{}') into ex
        from jsonb_each_text(case when jsonb_typeof(ap -> 'extra') = 'object' then ap -> 'extra' else '{}' end) as e(k, v)
        where k ~ '^[a-z_]{1,30}$' and btrim(coalesce(v, '')) <> '';
      if char_length(ex::text) > 2000 then ex := '{}'; end if;

      -- sem série: o mesmo aparelho (descrição, marca e campos do ramo iguais) que já estava antes desta importação não entra de novo
      if v_serie is null and exists (select 1 from public.ans_equipamentos e where e.espaco = p_espaco and e.cliente_id = cid and e.serie is null and e.criado < now()
          and lower(e.nome) = lower(descr) and lower(coalesce(e.marca, '')) = lower(coalesce(v_marca, '')) and e.extra = ex) then
        npul := npul + 1; if npul <= 300 then pul := pul || jsonb_build_object('linha', num, 'motivo', 'aparelho já cadastrado'); end if; continue;
      end if;

      insert into public.ans_equipamentos (espaco, cliente_id, nome, marca, serie, extra) values (p_espaco, cid, descr, v_marca, v_serie, ex);
      a_novos := a_novos + 1;
    exception when others then
      npul := npul + 1; if npul <= 300 then pul := pul || jsonb_build_object('linha', num, 'motivo', left(sqlerrm, 120)); end if;
    end;
  end loop;
  return jsonb_build_object('clientes', c_novos, 'ja_existiam', c_achados, 'aparelhos', a_novos, 'pulados', npul, 'motivos', pul);
end $$;

revoke all on function public.ans_importar_planilha(uuid, jsonb) from public, anon;
grant execute on function public.ans_importar_planilha(uuid, jsonb) to authenticated;
revoke all on function ans_privado.so_fone(text) from public, anon;
revoke all on function ans_privado.so_doc(text) from public, anon;
revoke all on function ans_privado.imp_txt(text, int) from public, anon;
