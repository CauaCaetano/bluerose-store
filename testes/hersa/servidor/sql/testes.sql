-- Testes SQL do P3 (lacre e portal). Rodam no banco SEM deixar rastro: o bloco termina com RAISE EXCEPTION,
-- que desfaz tudo (empresas, membros, links e lacres de teste). O resultado vem na mensagem do erro:
--   RESULTADO_TESTES total=N falhas=F  seguido de uma linha "ok"/"FALHOU" por verificação.
-- Para testar antes de aplicar: rode o conteúdo das migrações 001–003 e este arquivo no mesmo envio.
-- Depois de aplicadas, basta este arquivo.
do $teste$
declare
  r text[] := '{}';
  falhas int := 0;
  A uuid := gen_random_uuid(); B uuid := gen_random_uuid(); C uuid := gen_random_uuid();
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uL uuid := gen_random_uuid();
  h1 text := encode(extensions.digest('retrato-1', 'sha256'), 'hex');
  h2 text := encode(extensions.digest('retrato-2', 'sha256'), 'hex');
  ass text := repeat('A', 86);
  rec timestamptz; cad1 text; cad2 text; j jsonb; n int; id1 bigint;
  anexo text;
  fmt constant text := 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"';
begin
  -- ---------------------------------------------------------------- dados de teste
  insert into public.nexo_espacos (id, app, nome, dono, plano, teste_ate) values
    (A, 'hersa', 'Teste P3 A', uA, 'ativo', current_date + 30), (B, 'hersa', 'Teste P3 B', uB, 'ativo', current_date + 30), (C, 'outro', 'Teste P3 C', uA, 'ativo', current_date + 30);
  insert into public.nexo_membros (espaco, usuario, email, papel, permissoes) values
    (A, uA, 'a@teste.invalid', 'dono', '{}'), (B, uB, 'b@teste.invalid', 'dono', '{}'),
    (A, uL, 'l@teste.invalid', 'membro', '{"so_leitura": true}'), (C, uA, 'a@teste.invalid', 'dono', '{}');
  anexo := A::text || '/hersa/trajetos/v1.json.gz';

  -- ---------------------------------------------------------------- gravação pela RPC (o que a Edge Function chama)
  rec := date_trunc('milliseconds', now());
  cad1 := encode(extensions.digest(h1 || to_char(rec at time zone 'UTC', fmt), 'sha256'), 'hex');
  j := public.hersa_lacre_gravar(A, uA, 'aplicacao', 'ap1', 1, h1, '{"v":3}', jsonb_build_array(jsonb_build_object('caminho', anexo, 'sha256', h2)),
                                 null, cad1, ass, 'hersa-teste', null, rec, null);
  id1 := (j->>'id')::bigint;
  r := r || (case when j ? 'ok' then 'ok' else 'FALHOU' end || ' 01 membro com escrita grava o 1º lacre ' || j::text);

  j := public.hersa_lacre_gravar(A, uB, 'aplicacao', 'ap9', 1, h1, '{}', '[]', cad1, cad1, ass, 'hersa-teste', null, rec, null);
  r := r || (case when j->>'erro' = 'sem_permissao' then 'ok' else 'FALHOU' end || ' 02 usuário de outra empresa não lacra ' || j::text);
  j := public.hersa_lacre_gravar(A, uL, 'aplicacao', 'ap9', 1, h1, '{}', '[]', cad1, cad1, ass, 'hersa-teste', null, rec, null);
  r := r || (case when j->>'erro' = 'sem_permissao' then 'ok' else 'FALHOU' end || ' 03 membro só leitura não lacra ' || j::text);
  j := public.hersa_lacre_gravar(C, uA, 'aplicacao', 'ap9', 1, h1, '{}', '[]', null, cad1, ass, 'hersa-teste', null, rec, null);
  r := r || (case when j->>'erro' = 'sem_permissao' then 'ok' else 'FALHOU' end || ' 04 empresa que não é Hersa não lacra ' || j::text);

  j := public.hersa_lacre_gravar(A, uA, 'aplicacao', 'ap2', 1, h1, '{}', '[]', null, cad1, ass, 'hersa-teste', null, rec, null);
  r := r || (case when (j->>'conflito')::boolean then 'ok' else 'FALHOU' end || ' 05 segundo lacre sem anterior = conflito (sem bifurcar a cadeia) ' || j::text);

  cad2 := encode(extensions.digest(cad1 || h2 || to_char(rec at time zone 'UTC', fmt), 'sha256'), 'hex');
  j := public.hersa_lacre_gravar(A, uA, 'aplicacao', 'ap1', 2, h2, '{}', '[]', cad1, cad2, ass, 'hersa-teste', null, rec, null);
  r := r || (case when j->>'erro' = 'dados_invalidos' then 'ok' else 'FALHOU' end || ' 06 versão 2 sem motivo é recusada ' || j::text);
  j := public.hersa_lacre_gravar(A, uA, 'aplicacao', 'ap1', 2, h2, '{}', '[]', cad1, cad2, ass, 'hersa-teste', null, rec, '   ');
  r := r || (case when j->>'erro' = 'dados_invalidos' then 'ok' else 'FALHOU' end || ' 07 versão 2 com motivo em branco é recusada ' || j::text);
  j := public.hersa_lacre_gravar(A, uA, 'aplicacao', 'ap1', 3, h2, '{}', '[]', cad1, cad2, ass, 'hersa-teste', null, rec, 'pulando versão');
  r := r || (case when (j->>'conflito')::boolean then 'ok' else 'FALHOU' end || ' 08 versão fora de ordem = conflito ' || j::text);
  j := public.hersa_lacre_gravar(A, uA, 'aplicacao', 'ap1', 2, h2, '{}', '[]', cad1, repeat('0', 64), ass, 'hersa-teste', null, rec, 'área corrigida');
  r := r || (case when j->>'erro' like '%cadeia%' then 'ok' else 'FALHOU' end || ' 09 cadeia que não confere é recusada ' || j::text);
  j := public.hersa_lacre_gravar(A, uA, 'aplicacao', 'ap1', 2, h2, '{}', '[]', cad1, cad2, ass, 'hersa-teste', null, rec - interval '1 hour', 'área corrigida');
  r := r || (case when j ? 'erro' then 'ok' else 'FALHOU' end || ' 10 hora de recebimento fora do relógio do servidor é recusada ' || j::text);
  j := public.hersa_lacre_gravar(A, uA, 'aplicacao', 'ap1', 2, h2, '{}', '[]', cad1, cad2, ass, 'hersa-teste', null, rec, 'área corrigida');
  r := r || (case when j ? 'ok' then 'ok' else 'FALHOU' end || ' 11 versão 2 com motivo e cadeia certa grava ' || j::text);

  j := public.hersa_lacre_estado(A, uA, 'aplicacao', 'ap1');
  r := r || (case when (j->>'versao')::int = 3 and j->>'anterior' = cad2 then 'ok' else 'FALHOU' end || ' 12 estado devolve próxima versão e ponta da cadeia ' || j::text);
  j := public.hersa_lacre_estado(A, uA, 'aplicacao', 'ap1', h1);
  r := r || (case when (j->'existente'->>'versao')::int = 1 and j->'existente'->>'cadeia' = cad1 then 'ok' else 'FALHOU' end || ' 12b reenvio do mesmo hash devolve o lacre existente ' || j::text);
  j := public.hersa_lacre_estado(A, uB, 'aplicacao', 'ap1');
  r := r || (case when j->>'erro' = 'sem_permissao' then 'ok' else 'FALHOU' end || ' 13 estado recusa usuário de outra empresa');

  -- ---------------------------------------------------------------- imutabilidade (critério 1)
  begin update public.hersa_lacres set hash = h2 where id = id1; r := r || 'FALHOU 14 UPDATE como dono do banco passou'::text;
  exception when others then r := r || ('ok 14 UPDATE como dono do banco falha: ' || sqlerrm); end;
  begin delete from public.hersa_lacres where id = id1; r := r || 'FALHOU 15 DELETE como dono do banco passou'::text;
  exception when others then r := r || ('ok 15 DELETE como dono do banco falha: ' || sqlerrm); end;
  begin truncate public.hersa_lacres; r := r || 'FALHOU 16 TRUNCATE passou'::text;
  exception when others then r := r || ('ok 16 TRUNCATE falha: ' || sqlerrm); end;
  begin
    execute 'set local role service_role';
    update public.hersa_lacres set motivo = 'x' where id = id1;
    r := r || 'FALHOU 17 UPDATE como service_role passou'::text;
  exception when others then r := r || ('ok 17 UPDATE como service_role falha: ' || sqlerrm); end;
  begin
    execute 'set local role service_role';
    delete from public.hersa_lacres where id = id1;
    r := r || 'FALHOU 18 DELETE como service_role passou'::text;
  exception when others then r := r || ('ok 18 DELETE como service_role falha: ' || sqlerrm); end;
  begin
    execute 'set local role service_role';
    insert into public.hersa_lacres (espaco, tipo, ref, hash, retrato, cadeia, assinatura, chave_id, autor)
    values (A, 'aplicacao', 'ap7', h1, '{}', repeat('1', 64), ass, 'hersa-teste', uA);
    r := r || 'FALHOU 19 inserção direta fora da cadeia passou'::text;
  exception when others then r := r || ('ok 19 inserção direta fora da cadeia falha: ' || sqlerrm); end;
  begin
    perform nexo_privado.hersa_lacres_expurgo(A, now());
    r := r || 'FALHOU 20 expurgo antes de 2 anos passou'::text;
  exception when others then r := r || ('ok 20 expurgo antes de 2 anos falha: ' || sqlerrm); end;
  n := nexo_privado.hersa_lacres_expurgo(A, now() - interval '3 years');
  select count(*) into n from public.hersa_lacres where espaco = A;
  r := r || (case when n = 2 then 'ok' else 'FALHOU' end || ' 21 expurgo de 3 anos atrás não apaga lacre novo (restam ' || n || ')');

  -- ---------------------------------------------------------------- RLS por empresa (critério 2)
  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', jsonb_build_object('sub', uA, 'role', 'authenticated')::text, true);
    select count(*) into n from public.hersa_lacres where espaco = A;
    r := r || (case when n = 2 then 'ok' else 'FALHOU' end || ' 22 membro lê os lacres da própria empresa (' || n || ')');
    perform set_config('request.jwt.claims', jsonb_build_object('sub', uB, 'role', 'authenticated')::text, true);
    select count(*) into n from public.hersa_lacres where espaco = A;
    r := r || (case when n = 0 then 'ok' else 'FALHOU' end || ' 23 usuário de outra empresa não lê (' || n || ')');
    raise exception 'volta_papel';
  exception when others then if sqlerrm <> 'volta_papel' then r := r || ('FALHOU 22/23 ' || sqlerrm); end if; end;
  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', jsonb_build_object('sub', uA, 'role', 'authenticated')::text, true);
    insert into public.hersa_lacres (espaco, tipo, ref, hash, retrato, cadeia, assinatura, chave_id, autor)
    values (A, 'aplicacao', 'ap8', h1, '{}', cad1, ass, 'hersa-teste', uA);
    r := r || 'FALHOU 24 membro inseriu direto'::text;
  exception when others then r := r || ('ok 24 membro não insere direto: ' || sqlerrm); end;
  begin
    execute 'set local role authenticated';
    perform public.hersa_lacre_gravar(A, uA, 'aplicacao', 'ap8', 1, h1, '{}', '[]', cad2, cad1, ass, 'hersa-teste', null, rec, null);
    r := r || 'FALHOU 25 authenticated executou hersa_lacre_gravar'::text;
  exception when others then r := r || ('ok 25 authenticated não executa hersa_lacre_gravar: ' || sqlerrm); end;
  begin
    execute 'set local role anon';
    select count(*) into n from public.hersa_lacres;
    r := r || 'FALHOU 26 anon leu hersa_lacres'::text;
  exception when others then r := r || ('ok 26 anon não lê hersa_lacres: ' || sqlerrm); end;
  begin
    execute 'set local role anon';
    perform public.hersa_portal_lacre('abcdefghijklmnopqrstuv', null);
    r := r || 'FALHOU 27 anon executou hersa_portal_lacre direto'::text;
  exception when others then r := r || ('ok 27 anon não chama a RPC do portal direto (só pela Edge Function): ' || sqlerrm); end;

  -- ---------------------------------------------------------------- portal (critério 7)
  insert into public.nexo_links (token, espaco, tipo, ref, dados, ativo) values
    ('tokenP3relatorioAAAAAAAAAAAAAAA1', A, 'hersarelatorio', 'ap1', jsonb_build_object('arquivos', jsonb_build_array(A::text || '/hersa/anexos/rel-ap1.pdf'), 'expira', now() + interval '180 days'), true),
    ('tokenP3revogadoAAAAAAAAAAAAAAAA2', A, 'hersarelatorio', 'ap1x', jsonb_build_object('arquivos', jsonb_build_array(A::text || '/hersa/anexos/rel-ap1.pdf')), false),
    ('tokenP3vencidoAAAAAAAAAAAAAAAAA3', A, 'hersavizinho', 'ap1', jsonb_build_object('expira', now() - interval '1 day'), true),
    ('tokenP3pedidoAAAAAAAAAAAAAAAAAA4', A, 'hersapedido', 'pedido', '{}', true),
    ('tokenP3outraEmpresaAAAAAAAAAAAA5', B, 'hersarelatorio', 'ap1', '{}', true);

  j := public.hersa_portal_lacre('tokenP3relatorioAAAAAAAAAAAAAAA1', null);
  r := r || (case when jsonb_array_length(j->'lacres') = 2 and j->'lacres'->1->>'recebido' = to_char(rec at time zone 'UTC', fmt) then 'ok' else 'FALHOU' end
             || ' 28 portal devolve as 2 versões do lacre com recebido em ISO-ms ' || left(j::text, 200));
  j := public.hersa_portal_arquivo('tokenP3relatorioAAAAAAAAAAAAAAA1', A::text || '/hersa/anexos/rel-ap1.pdf', null);
  r := r || (case when j ? 'ok' then 'ok' else 'FALHOU' end || ' 29 arquivo publicado no link é liberado ' || j::text);
  j := public.hersa_portal_arquivo('tokenP3relatorioAAAAAAAAAAAAAAA1', anexo, null);
  r := r || (case when j ? 'ok' then 'ok' else 'FALHOU' end || ' 30 anexo citado no lacre da OS é liberado ' || j::text);
  j := public.hersa_portal_arquivo('tokenP3relatorioAAAAAAAAAAAAAAA1', A::text || '/hersa/anexos/rel-ap2.pdf', null);
  r := r || (case when j->>'status' = '404' then 'ok' else 'FALHOU' end || ' 31 arquivo de outra OS é negado ' || j::text);
  j := public.hersa_portal_arquivo('tokenP3relatorioAAAAAAAAAAAAAAA1', B::text || '/hersa/anexos/rel-ap1.pdf', null);
  r := r || (case when j->>'status' = '404' then 'ok' else 'FALHOU' end || ' 32 arquivo de outra empresa é negado ' || j::text);
  j := public.hersa_portal_arquivo('tokenP3relatorioAAAAAAAAAAAAAAA1', A::text || '/hersa/anexos/../../' || B::text || '/x.pdf', null);
  r := r || (case when j->>'status' = '404' then 'ok' else 'FALHOU' end || ' 33 caminho com .. é negado ' || j::text);
  j := public.hersa_portal_arquivo('tokenP3revogadoAAAAAAAAAAAAAAAA2', A::text || '/hersa/anexos/rel-ap1.pdf', null);
  r := r || (case when j->>'status' = '404' then 'ok' else 'FALHOU' end || ' 34 token revogado = erro ' || j::text);
  j := public.hersa_portal_lacre('tokenP3vencidoAAAAAAAAAAAAAAAAA3', null);
  r := r || (case when j->>'status' = '410' then 'ok' else 'FALHOU' end || ' 35 token vencido = erro ' || j::text);
  j := public.hersa_portal_lacre('tokenP3pedidoAAAAAAAAAAAAAAAAAA4', null);
  r := r || (case when j ? 'erro' then 'ok' else 'FALHOU' end || ' 36 link de pedido não mostra lacre ' || j::text);
  j := public.hersa_portal_lacre('tokenP3outraEmpresaAAAAAAAAAAAA5', null);
  r := r || (case when jsonb_array_length(j->'lacres') = 0 then 'ok' else 'FALHOU' end || ' 37 link de outra empresa com mesmo ref não vê lacres de A ' || j::text);
  j := public.hersa_portal_lacre('naoexisteAAAAAAAAAAAAAAAAAAAAAA6', null);
  r := r || (case when j->>'status' = '404' then 'ok' else 'FALHOU' end || ' 38 token inexistente = erro');
  update public.nexo_links set ativo = false where token = 'tokenP3relatorioAAAAAAAAAAAAAAA1';
  j := public.hersa_portal_arquivo('tokenP3relatorioAAAAAAAAAAAAAAA1', A::text || '/hersa/anexos/rel-ap1.pdf', null);
  r := r || (case when j->>'status' = '404' then 'ok' else 'FALHOU' end || ' 39 revogar na hora corta o acesso ' || j::text);
  for n in 1..125 loop j := public.hersa_portal_lacre('tokenP3outraEmpresaAAAAAAAAAAAA5', 'ffffffffffffffffffffffffffffffff'); end loop;
  r := r || (case when j->>'status' = '429' then 'ok' else 'FALHOU' end || ' 40 limite de 120 consultas/hora por token ' || j::text);

  -- ---------------------------------------------------------------- cadeia diária
  n := nexo_privado.hersa_cadeia_dia_gravar();
  select count(*) into n from public.hersa_cadeia_dia where espaco = A and cadeia = cad2;
  r := r || (case when n = 1 then 'ok' else 'FALHOU' end || ' 41 cadeia do dia guarda a ponta da empresa');
  begin delete from public.hersa_cadeia_dia where espaco = A; r := r || 'FALHOU 42 cadeia do dia apagável'::text;
  exception when others then r := r || ('ok 42 cadeia do dia não se apaga: ' || sqlerrm); end;

  select count(*) into falhas from unnest(r) x where x like 'FALHOU%';
  raise exception E'RESULTADO_TESTES total=% falhas=%\n%', array_length(r, 1), falhas, array_to_string(r, E'\n');
end
$teste$;
