-- Teste da migração hersa_004_portal_regras. Roda tudo num bloco e termina com erro de propósito:
-- se todos os casos passarem, a mensagem final é 'HERSA_004_OK' e NADA fica gravado (rollback).
-- Qualquer outra mensagem de erro aponta o caso que falhou.
do $$
declare
  u uuid; esp uuid; esp2 uuid; r jsonb; n int; at boolean;
  tk_rel  text := 'teste004relatorioAAAAAAAA';   -- relatório no prazo
  tk_venc text := 'teste004prazovencidoAAAAA';   -- relatório com prazo vencido
  tk_base text := 'teste004publicadoEmAAAAAA';   -- sem prazo: publicadoEm + contestacaoH
  tk_exp  text := 'teste004expiradoAAAAAAAAA';   -- link vencido (dados.expira)
  tk_ped  text := 'teste004pedidoAAAAAAAAAAA';   -- pedido aceita várias respostas
  tk_viz  text := 'teste004vizinhoAAAAAAAAAA';   -- aviso ao vizinho
  tk_rev  text := 'teste004revogadoAAAAAAAAA';   -- link revogado
  tk_out  text := 'teste004outroappAAAAAAAAA';   -- link de outro app
begin
  select id into u from auth.users order by created_at limit 1;
  if u is null then raise exception 'sem usuário em auth.users para montar o teste'; end if;
  insert into public.nexo_espacos (app, nome, dono, plano) values ('hersa', 'Teste 004', u, 'ativo') returning id into esp;
  insert into public.nexo_espacos (app, nome, dono, plano) values ('agenda', 'Teste 004 outro', u, 'ativo') returning id into esp2;
  insert into public.nexo_membros (espaco, usuario, email) values (esp, u, 'teste004@exemplo.invalid') on conflict do nothing;

  insert into public.nexo_links (token, espaco, tipo, ref, dados) values
    (tk_rel,  esp, 'hersarelatorio', 'ap-1', jsonb_build_object('prazo', now() + interval '1 day', 'expira', now() + interval '30 days', 'aplicacoes', jsonb_build_array('ap-1'))),
    (tk_venc, esp, 'hersarelatorio', 'ap-2', jsonb_build_object('prazo', now() - interval '1 minute', 'expira', now() + interval '30 days')),
    (tk_base, esp, 'hersarelatorio', 'ap-3', jsonb_build_object('publicadoEm', now() - interval '50 hours', 'contestacaoH', 48)),
    (tk_exp,  esp, 'hersarelatorio', 'ap-4', jsonb_build_object('expira', now() - interval '1 minute')),
    (tk_ped,  esp, 'hersapedido',    '',     '{}'::jsonb),
    (tk_viz,  esp, 'hersavizinho',   'aviso-ap-1-viz-1', jsonb_build_object('aplicacoes', jsonb_build_array('ap-1'), 'expira', now() + interval '15 days')),
    (tk_out,  esp2, 'agendar',       '',     jsonb_build_object('site', 'x'));
  insert into public.nexo_links (token, espaco, tipo, ref, dados, ativo) values (tk_rev, esp, 'hersarelatorio', 'ap-5', '{}'::jsonb, false);

  -- 1. prazo e resposta única
  r := public.nexo_portal_responder(tk_rel, 'aceite', '{"nome":"Fulano de Tal"}');
  if r->>'ok' is distinct from 'true' then raise exception '1a aceite no prazo devia passar: %', r; end if;
  r := public.nexo_portal_responder(tk_rel, 'aceite', '{"nome":"Fulano de Tal"}');
  if not r ? 'erro' then raise exception '1b segundo aceite devia ser recusado: %', r; end if;
  r := public.nexo_portal_responder(tk_rel, 'contestacao', '{"nome":"Fulano de Tal","motivo":"chuva","texto":"choveu depois"}');
  if not r ? 'erro' then raise exception '1c contestação depois do aceite devia ser recusada: %', r; end if;
  r := public.nexo_portal_responder(tk_rel, 'abriu', '{}');
  if r->>'ok' is distinct from 'true' then raise exception '1d abriu continua valendo: %', r; end if;
  select count(*) into n from public.nexo_link_respostas where token = tk_rel and acao in ('aceite', 'contestacao');
  if n <> 1 then raise exception '1e devia haver 1 resposta final, há %', n; end if;
  r := public.nexo_portal_responder(tk_venc, 'contestacao', '{"nome":"Fulano de Tal"}');
  if not r ? 'erro' or r->>'erro' !~ 'prazo' then raise exception '1f contestação fora do prazo devia ser recusada: %', r; end if;
  r := public.nexo_portal_responder(tk_base, 'aceite', '{"nome":"Fulano de Tal"}');
  if not r ? 'erro' then raise exception '1g publicadoEm + 48h já passou, devia recusar: %', r; end if;

  -- 2. link vencido
  r := public.nexo_portal_ler(tk_exp);
  if r->>'erro' is distinct from 'Este link venceu.' or r ? 'dados' then raise exception '2a ler link vencido não pode devolver dados: %', r; end if;
  r := public.nexo_portal_responder(tk_exp, 'abriu', '{}');
  if not r ? 'erro' then raise exception '2b responder em link vencido devia recusar: %', r; end if;
  r := public.nexo_portal_ler(tk_rel);
  if not r ? 'dados' then raise exception '2c link em dia devia abrir: %', r; end if;

  -- 3. isca e ação fora da lista (só links da Hersa)
  r := public.nexo_portal_responder(tk_ped, 'pedido', '{"nome":"Robo","site":"http://spam"}');
  if not r ? 'erro' then raise exception '3a isca preenchida devia ser recusada: %', r; end if;
  r := public.nexo_portal_responder(tk_ped, 'pedido', '{"nome":"Fulano","site":""}');
  if r->>'ok' is distinct from 'true' then raise exception '3b isca vazia passa: %', r; end if;
  r := public.nexo_portal_responder(tk_ped, 'pedido', '{"nome":"Fulano 2"}');
  if r->>'ok' is distinct from 'true' then raise exception '3c pedido aceita várias respostas: %', r; end if;
  r := public.nexo_portal_responder(tk_ped, 'aceite', '{}');
  if not r ? 'erro' then raise exception '3d ação fora da lista do pedido devia ser recusada: %', r; end if;
  r := public.nexo_portal_responder(tk_viz, 'recebi', '{"nome":"Vizinho"}');
  if r->>'ok' is distinct from 'true' then raise exception '3e vizinho recebi: %', r; end if;
  r := public.nexo_portal_responder(tk_out, 'agendar', '{"site":"campo do outro app"}');
  if r->>'ok' is distinct from 'true' then raise exception '3f outro app não é afetado pela isca: %', r; end if;

  -- 4. link do vizinho não abre lacre nem arquivo na hersa-portal
  r := public.hersa_portal_lacre(tk_viz, null);
  if r->>'status' is distinct from '404' then raise exception '4a vizinho não pode ver lacre: %', r; end if;
  r := public.hersa_portal_arquivo(tk_viz, esp::text || '/hersa/x.pdf', null);
  if r->>'status' is distinct from '404' then raise exception '4b vizinho não pode abrir arquivo: %', r; end if;
  r := public.hersa_portal_lacre(tk_rel, null);
  if r->>'ok' is distinct from 'true' then raise exception '4c relatório continua lendo lacre: %', r; end if;

  -- 5. link revogado não reativa por upsert do app; só por nexo_link_reativar
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.nexo_links (token, espaco, tipo, ref, dados, ativo) values (tk_rev, esp, 'hersarelatorio', 'ap-5', '{"v":2}', true)
    on conflict (token) do update set dados = excluded.dados, ativo = true, atualizado = now();
  update public.nexo_links set ativo = true where token = tk_rev;
  execute 'reset role';
  select ativo into at from public.nexo_links where token = tk_rev;
  if at then raise exception '5a upsert/update comum reativou link revogado'; end if;
  if (select dados->>'v' from public.nexo_links where token = tk_rev) is distinct from '2' then raise exception '5b o resto do upsert devia valer'; end if;
  execute 'set local role authenticated';
  r := public.nexo_link_reativar(tk_rev);
  execute 'reset role';
  select ativo into at from public.nexo_links where token = tk_rev;
  if r->>'ok' is distinct from 'true' or not at then raise exception '5c reativar explícito devia funcionar: %', r; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  update public.nexo_links set ativo = false where token = tk_rev;
  execute 'set local role authenticated';
  r := public.nexo_link_reativar(tk_rev);
  execute 'reset role';
  if not r ? 'erro' then raise exception '5d quem não é da empresa não reativa: %', r; end if;

  raise exception 'HERSA_004_OK';
end $$;
