-- Hersa 2 / revisão de segurança do portal (lado do servidor)
-- 1. nexo_portal_responder, links hersarelatorio: aceite/contestação só dentro do prazo (dados.prazo; sem ele,
--    dados.publicadoEm + dados.contestacaoH horas, 1..720, padrão 48) e UMA resposta final por link (aceite OU
--    contestação). A linha do link fica travada (for update) durante a checagem: dois envios ao mesmo tempo não passam.
--    hersapedido continua aceitando várias respostas; hersavizinho aceita 'abriu' e 'recebi' (o app ignora repetição).
-- 2. nexo_portal_ler e nexo_portal_responder recusam link com dados.expira no passado (todos os apps; hoje só a Hersa usa).
-- 3. Links da Hersa: resposta com campo isca ('site' ou 'isca') preenchido é recusada; ação fora da lista do tipo também.
-- 4. hersa_portal_link (usado por hersa_portal_lacre / hersa_portal_arquivo na Edge Function hersa-portal) passa a aceitar
--    só hersarelatorio. O aviso ao vizinho não abre lacre nem arquivo, mesmo que o app ponha aplicacoes/arquivos no link.
-- 5. Link revogado (ativo = false) não volta a ativo por upsert/update comum do app: o gatilho mantém ativo = false.
--    Reativar só pela ação explícita public.nexo_link_reativar(token) (SECURITY INVOKER: vale a RLS pode_escrever).
--    Quem não é anon/authenticated (painel SQL, service_role) não é afetado.
-- Nada é apagado; nenhuma função nova fica exposta para anon.

-- ---------------------------------------------------------------- 1 + 2 + 3: responder
create or replace function public.nexo_portal_responder(p_token text, p_acao text, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare l public.nexo_links; e public.nexo_espacos; n int; exp timestamptz; prazo timestamptz; base timestamptz; h numeric;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{16,64}$' or p_acao is null or p_acao !~ '^[a-z_]{2,30}$' then return jsonb_build_object('erro', 'pedido inválido'); end if;
  if pg_column_size(coalesce(p_dados, '{}'::jsonb)) > 20000 then return jsonb_build_object('erro', 'dados grandes demais'); end if;
  select * into l from public.nexo_links where token = p_token;
  if not found or not l.ativo then return jsonb_build_object('erro', 'Este link não está mais disponível.'); end if;
  begin exp := (l.dados->>'expira')::timestamptz; exception when others then exp := null; end;
  if exp is not null and exp < now() then return jsonb_build_object('erro', 'Este link venceu.'); end if;
  select * into e from public.nexo_espacos where id = l.espaco;
  if e.plano = 'suspenso' or (e.plano = 'teste' and e.teste_ate < current_date) then return jsonb_build_object('erro', 'Este link não está disponível no momento.'); end if;

  if l.tipo in ('hersarelatorio', 'hersapedido', 'hersavizinho') then
    if jsonb_typeof(p_dados) = 'object' and (coalesce(btrim(p_dados->>'site'), '') <> '' or coalesce(btrim(p_dados->>'isca'), '') <> '') then
      return jsonb_build_object('erro', 'pedido inválido');
    end if;
    if not ((l.tipo = 'hersarelatorio' and p_acao in ('abriu', 'aceite', 'contestacao'))
         or (l.tipo = 'hersapedido' and p_acao in ('abriu', 'pedido'))
         or (l.tipo = 'hersavizinho' and p_acao in ('abriu', 'recebi'))) then
      return jsonb_build_object('erro', 'pedido inválido');
    end if;
  end if;

  select count(*) into n from public.nexo_link_respostas where token = p_token and criado > now() - interval '1 hour';
  if n >= 40 then return jsonb_build_object('erro', 'Muitas respostas seguidas. Tente de novo mais tarde.'); end if;
  if p_acao = 'abriu' and exists (select 1 from public.nexo_link_respostas where token = p_token and acao = 'abriu' and criado > now() - interval '6 hours') then return jsonb_build_object('ok', true); end if;

  if l.tipo = 'hersarelatorio' and p_acao in ('aceite', 'contestacao') then
    perform 1 from public.nexo_links where token = p_token for update;  -- serializa respostas finais do mesmo link
    begin prazo := (l.dados->>'prazo')::timestamptz; exception when others then prazo := null; end;
    if prazo is null then
      begin base := (l.dados->>'publicadoEm')::timestamptz; exception when others then base := null; end;
      begin h := round((l.dados->>'contestacaoH')::numeric); exception when others then h := null; end;
      if h is null or h < 1 or h > 720 then h := 48; end if;
      if base is not null then prazo := base + make_interval(hours => h::int); end if;
    end if;
    if prazo is not null and now() > prazo then
      return jsonb_build_object('erro', 'O prazo para aceitar ou contestar por esta página terminou. Fale com a empresa.');
    end if;
    if exists (select 1 from public.nexo_link_respostas where token = p_token and acao in ('aceite', 'contestacao')) then
      return jsonb_build_object('erro', 'Este relatório já tem uma resposta registrada.');
    end if;
  end if;

  insert into public.nexo_link_respostas (token, espaco, acao, dados) values (p_token, l.espaco, p_acao, coalesce(p_dados, '{}'::jsonb));
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- 2: ler
create or replace function public.nexo_portal_ler(p_token text)
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare l public.nexo_links; e public.nexo_espacos; exp timestamptz;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{16,64}$' then return jsonb_build_object('erro', 'link inválido'); end if;
  select * into l from public.nexo_links where token = p_token;
  if not found or not l.ativo then return jsonb_build_object('erro', 'Este link não está mais disponível.'); end if;
  begin exp := (l.dados->>'expira')::timestamptz; exception when others then exp := null; end;
  if exp is not null and exp < now() then return jsonb_build_object('erro', 'Este link venceu.'); end if;
  select * into e from public.nexo_espacos where id = l.espaco;
  if e.plano = 'suspenso' or (e.plano = 'teste' and e.teste_ate < current_date) then return jsonb_build_object('erro', 'Este link não está disponível no momento.'); end if;
  return jsonb_build_object('tipo', l.tipo, 'app', e.app, 'empresa', e.nome, 'dados', l.dados, 'atualizado', l.atualizado);
end $$;

-- os grants existentes (anon, authenticated, service_role) continuam: create or replace não mexe neles

-- ---------------------------------------------------------------- 4: lacre/arquivo só para hersarelatorio
create or replace function nexo_privado.hersa_portal_link(p_token text, p_ip text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.nexo_links; e public.nexo_espacos; refs text[]; exp timestamptz;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{16,64}$' then return jsonb_build_object('erro', 'link inválido', 'status', 400); end if;
  if p_ip is not null and p_ip ~ '^[0-9a-f]{16,64}$' and not nexo_privado.hersa_portal_limite('ip:' || p_ip, 300) then
    return jsonb_build_object('erro', 'Muitos acessos seguidos. Tente de novo mais tarde.', 'status', 429);
  end if;
  if not nexo_privado.hersa_portal_limite('tk:' || p_token, 120) then
    return jsonb_build_object('erro', 'Muitos acessos seguidos. Tente de novo mais tarde.', 'status', 429);
  end if;
  select * into l from public.nexo_links where token = p_token;
  if not found or not l.ativo or l.tipo <> 'hersarelatorio' then
    return jsonb_build_object('erro', 'Este link não está mais disponível.', 'status', 404);
  end if;
  begin exp := (l.dados->>'expira')::timestamptz; exception when others then exp := null; end;
  if exp is not null and exp < now() then return jsonb_build_object('erro', 'Este link venceu.', 'status', 410); end if;
  select * into e from public.nexo_espacos where id = l.espaco;
  if e.app is distinct from 'hersa' or e.plano = 'suspenso' or (e.plano = 'teste' and e.teste_ate < current_date) then
    return jsonb_build_object('erro', 'Este link não está disponível no momento.', 'status', 403);
  end if;
  select array_agg(distinct x) into refs from (
    select l.ref as x where l.ref <> ''
    union all
    select v from (select jsonb_array_elements_text(case when jsonb_typeof(l.dados->'aplicacoes') = 'array'
                                                          then l.dados->'aplicacoes' else '[]'::jsonb end) v limit 50) a
  ) t where char_length(x) between 1 and 80;
  return jsonb_build_object('ok', true, 'espaco', l.espaco, 'refs', to_jsonb(coalesce(refs, '{}'::text[])), 'dados', l.dados);
end $$;
revoke all on function nexo_privado.hersa_portal_link(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- 5: link revogado não reativa sozinho
create or replace function nexo_privado.nexo_link_nao_reativa() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.ativo = false and new.ativo = true and current_user in ('anon', 'authenticated')
     and coalesce(current_setting('nexo.reativar_link', true), '') is distinct from old.token then
    new.ativo := false;  -- mantém revogado; o resto da atualização (dados) segue, para a fila do app não travar
  end if;
  return new;
end $$;
revoke all on function nexo_privado.nexo_link_nao_reativa() from public, anon, authenticated;

drop trigger if exists nexo_links_nao_reativa on public.nexo_links;
create trigger nexo_links_nao_reativa before update on public.nexo_links
  for each row execute function nexo_privado.nexo_link_nao_reativa();

-- ação explícita de reativar (a RLS nexo_links_mudar exige pode_escrever na empresa)
create or replace function public.nexo_link_reativar(p_token text) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare n int;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{16,64}$' then return jsonb_build_object('erro', 'link inválido'); end if;
  perform set_config('nexo.reativar_link', p_token, true);
  update public.nexo_links set ativo = true, atualizado = now() where token = p_token;
  get diagnostics n = row_count;
  perform set_config('nexo.reativar_link', '', true);
  if n = 0 then return jsonb_build_object('erro', 'Link não encontrado ou sem permissão.'); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.nexo_link_reativar(text) from public, anon;
grant execute on function public.nexo_link_reativar(text) to authenticated, service_role;
