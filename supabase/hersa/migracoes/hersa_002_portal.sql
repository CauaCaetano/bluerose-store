-- Hersa 2 / P3 — portal do produtor (arquitetura.md 2.4)
-- O portal fala com a Edge Function hersa-portal (verify_jwt = false), que chama estas RPCs com o service role.
-- As RPCs NÃO são liberadas para anon: assim nenhuma função SECURITY DEFINER nova fica exposta direto na API.
--
-- Tipos de link (nexo_links.tipo só aceita ^[a-z]{2,20}$, sem "_"):
--   hersarelatorio  relatório/OS para o produtor (lacre + arquivos)
--   hersavizinho    aviso ao vizinho (lacre + arquivos, se a empresa publicar)
--   hersapedido     link de pedido (sem lacre e sem arquivos)
-- Contrato com o app (quem publica o link):
--   nexo_links.ref            id da aplicação (ou da OS)
--   nexo_links.dados.aplicacoes  [ids de aplicação] cujos lacres o portal pode conferir (máx. 50)
--   nexo_links.dados.arquivos    [caminho | {caminho, nome}] no bucket nexo-anexos, pasta {espaco}/hersa/...
--   nexo_links.dados.expira      ISO 8601; depois disso o link deixa de funcionar
--   nexo_links.ativo = false     revoga na hora

create table nexo_privado.hersa_portal_uso (
  chave text not null check (char_length(chave) between 3 and 100),
  hora  timestamptz not null,
  n     int not null default 0,
  primary key (chave, hora)
);
alter table nexo_privado.hersa_portal_uso enable row level security;
revoke all on nexo_privado.hersa_portal_uso from public, anon, authenticated, service_role;
create policy hersa_portal_uso_nega on nexo_privado.hersa_portal_uso for all to anon, authenticated using (false) with check (false);

-- conta um uso na hora corrente; devolve false se passou do limite
create or replace function nexo_privado.hersa_portal_limite(p_chave text, p_max int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare h timestamptz := date_trunc('hour', now()); n int;
begin
  insert into nexo_privado.hersa_portal_uso as u (chave, hora, n) values (p_chave, h, 1)
  on conflict (chave, hora) do update set n = u.n + 1
  returning u.n into n;
  if random() < 0.02 then delete from nexo_privado.hersa_portal_uso where hora < now() - interval '2 days'; end if;
  return n <= p_max;
end $$;
revoke all on function nexo_privado.hersa_portal_limite(text, int) from public, anon, authenticated;

-- valida o token e devolve o que o link pode mostrar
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
  if not found or not l.ativo or l.tipo not in ('hersarelatorio', 'hersavizinho') then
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

-- lacres do servidor para os registros do link (o navegador do produtor confere hash e assinatura)
create or replace function public.hersa_portal_lacre(p_token text, p_ip text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k jsonb; r jsonb;
begin
  k := nexo_privado.hersa_portal_link(p_token, p_ip);
  if k ? 'erro' then return k; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'tipo', l.tipo, 'ref', l.ref, 'versao', l.versao, 'hash', l.hash, 'retrato', l.retrato,
           'anexos', l.anexos, 'anterior', l.anterior, 'cadeia', l.cadeia, 'assinatura', l.assinatura, 'chave_id', l.chave_id,
           'espaco', l.espaco,
           'recebido', to_char(l.recebido at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           'lacrado_aparelho', l.lacrado_aparelho, 'motivo', l.motivo) order by l.ref, l.tipo, l.versao), '[]'::jsonb)
    into r
    from (select * from public.hersa_lacres h
           where h.espaco = (k->>'espaco')::uuid and h.tipo <> 'mapa_mes'
             and h.ref = any (array(select jsonb_array_elements_text(k->'refs')))
           order by h.id desc limit 60) l;
  return jsonb_build_object('ok', true, 'lacres', r);
end $$;

-- confere se o arquivo pertence ao link; a Edge Function só gera a URL assinada se vier ok
create or replace function public.hersa_portal_arquivo(p_token text, p_caminho text, p_ip text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k jsonb; esp text;
begin
  k := nexo_privado.hersa_portal_link(p_token, p_ip);
  if k ? 'erro' then return k; end if;
  esp := k->>'espaco';
  if p_caminho is null or char_length(p_caminho) > 300 or p_caminho like '%..%' or p_caminho like '%//%'
     or p_caminho !~ '^[0-9a-f-]{36}/hersa/[A-Za-z0-9._/ -]+$' or left(p_caminho, 37 + 6) <> esp || '/hersa/' then
    return jsonb_build_object('erro', 'Arquivo não encontrado neste link.', 'status', 404);
  end if;
  if exists (
       select 1 from jsonb_array_elements(case when jsonb_typeof(k->'dados'->'arquivos') = 'array'
                                               then k->'dados'->'arquivos' else '[]'::jsonb end) a
        where (jsonb_typeof(a) = 'string' and a #>> '{}' = p_caminho)
           or (jsonb_typeof(a) = 'object' and a->>'caminho' = p_caminho))
     or exists (
       select 1 from public.hersa_lacres h, jsonb_array_elements(h.anexos) x
        where h.espaco = esp::uuid and h.ref = any (array(select jsonb_array_elements_text(k->'refs')))
          and x->>'caminho' = p_caminho) then
    return jsonb_build_object('ok', true, 'caminho', p_caminho);
  end if;
  return jsonb_build_object('erro', 'Arquivo não encontrado neste link.', 'status', 404);
end $$;

revoke all on function public.hersa_portal_lacre(text, text) from public, anon, authenticated;
revoke all on function public.hersa_portal_arquivo(text, text, text) from public, anon, authenticated;
grant execute on function public.hersa_portal_lacre(text, text) to service_role;
grant execute on function public.hersa_portal_arquivo(text, text, text) to service_role;
