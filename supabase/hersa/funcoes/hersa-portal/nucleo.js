// Lógica da Edge Function hersa-portal (verify_jwt = false), sem dependência de Supabase (testada em Node).
//
// POST { token, acao: 'lacre' }
//   200 { lacres: [{ id, tipo, ref, versao, hash, retrato, anexos, anterior, cadeia, assinatura, chave_id, espaco,
//                    recebido (ISO ms UTC), lacrado_aparelho, motivo }] }
// POST { token, arquivo: '<espaco>/hersa/...' }
//   200 { url, expira (ISO), validadeSegundos: 600 }
// Erro: { erro: mensagem para o produtor } com 400/403/404/410/429/500.
// O token é validado no banco (hersa_portal_lacre / hersa_portal_arquivo): ativo, não vencido (dados.expira),
// tipo hersarelatorio (hersavizinho não abre lacre nem arquivo desde hersa_004), empresa Hersa com plano em dia, limite por token (120/h) e por IP (300/h).
export const VALIDADE_URL = 600;
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export async function hashIp(ip) {
  if (!ip) return null;
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hersa-portal|' + ip));
  return [...new Uint8Array(b)].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ctx: { ip, agora(): number, rpc(nome, args) -> data|{erro,status}, urlAssinada(caminho, segundos) -> string|null }
export async function atender(corpo, ctx) {
  if (!corpo || typeof corpo !== 'object') return { status: 400, corpo: { erro: 'Pedido inválido.' } };
  const token = corpo.token;
  if (typeof token !== 'string' || !TOKEN.test(token)) return { status: 400, corpo: { erro: 'Link inválido.' } };
  const p_ip = await hashIp(ctx.ip);

  if (corpo.acao === 'lacre') {
    const r = await ctx.rpc('hersa_portal_lacre', { p_token: token, p_ip });
    if (!r || r.erro) return { status: (r && r.status) || 500, corpo: { erro: (r && r.erro) || 'Falha ao consultar o lacre.' } };
    return { status: 200, corpo: { lacres: r.lacres || [] } };
  }

  if (typeof corpo.arquivo === 'string') {
    if (corpo.arquivo.length > 300) return { status: 400, corpo: { erro: 'Arquivo inválido.' } };
    const r = await ctx.rpc('hersa_portal_arquivo', { p_token: token, p_caminho: corpo.arquivo, p_ip });
    if (!r || r.erro || !r.ok) return { status: (r && r.status) || 500, corpo: { erro: (r && r.erro) || 'Falha ao abrir o arquivo.' } };
    const url = await ctx.urlAssinada(r.caminho, VALIDADE_URL);
    if (!url) return { status: 404, corpo: { erro: 'Arquivo ainda não foi enviado pela empresa.' } };
    return { status: 200, corpo: { url, expira: new Date(ctx.agora() + VALIDADE_URL * 1000).toISOString(), validadeSegundos: VALIDADE_URL } };
  }
  return { status: 400, corpo: { erro: 'Pedido inválido.' } };
}
