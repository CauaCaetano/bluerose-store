// Edge Function hersa-lacre (verify_jwt = true). Lógica em nucleo.js; aqui só HTTP, Supabase e chave.
// Chave privada Ed25519: segredo do servidor em nexo_config_servidor ('hersa_lacre_chave', cifrada como os demais),
// gerada no primeiro uso e nunca sobrescrita. Pública: demos/sistemas/hersa/lacre-chave.json.
//
// POST { acao: 'chave', nonce? }  -> { chave_id, alg: 'Ed25519', publica, prova: { mensagem, assinatura } }
// POST { espaco, tipo, ref, retrato, hashAparelho, anexos, lacradoAparelho?, motivo? } -> ver nucleo.js
import { createClient } from 'npm:@supabase/supabase-js@2';
import * as N from './nucleo.js';

const ORIGENS = ['https://bluerose-store.com', 'https://www.bluerose-store.com'];
const cors = (req: Request) => {
  const o = req.headers.get('origin') || '';
  return {
    'Access-Control-Allow-Origin': ORIGENS.includes(o) ? o : ORIGENS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
};
const json = (req: Request, status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let chaveCache: { chave_id: string; publica: string; privada: CryptoKey } | null = null;
async function lerChaveGuardada() {
  const { data, error } = await admin.rpc('nexo_config_ler', { p_chaves: ['hersa_lacre_chave'] });
  if (error) throw new Error('config');
  const v = (data || []).find((x: { chave: string }) => x.chave === 'hersa_lacre_chave');
  return v && v.valor ? JSON.parse(v.valor) : null;
}
async function chave() {
  if (chaveCache) return chaveCache;
  let g = await lerChaveGuardada();
  if (!g) {
    const nova = await N.gerarChave();
    const { error } = await admin.rpc('hersa_lacre_chave_gravar', { p_valor: JSON.stringify(nova) });
    if (error) throw new Error('chave');
    g = await lerChaveGuardada(); // se outra instância gravou antes, vale a dela
  }
  chaveCache = await N.importarChave(g);
  return chaveCache;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { erro: 'metodo', mensagem: 'Use POST.' });
  try {
    const texto = await req.text();
    if (new TextEncoder().encode(texto).length > N.LIMITE_CORPO) return json(req, 413, { erro: 'grande_demais', mensagem: 'Pedido acima de 200 KB.' });
    let corpo: any;
    try { corpo = JSON.parse(texto); } catch { return json(req, 400, { erro: 'json_invalido', mensagem: 'JSON inválido.' }); }

    if (corpo && corpo.acao === 'chave') {
      const k = await chave();
      const nonce = typeof corpo.nonce === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(corpo.nonce) ? corpo.nonce : crypto.randomUUID();
      const mensagem = N.mensagemProva(nonce, new Date().toISOString());
      return json(req, 200, { chave_id: k.chave_id, alg: 'Ed25519', publica: k.publica, prova: { mensagem, assinatura: await N.assinar(k.privada, mensagem) } });
    }

    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: u } = jwt ? await admin.auth.getUser(jwt) : { data: null };
    const usuario = u && u.user ? u.user.id : null;
    if (!usuario) return json(req, 401, { erro: 'sem_login', mensagem: 'Entre na conta para lacrar.' });

    const k = await chave();
    const r = await N.lacrar(corpo, {
      usuario,
      agora: () => Date.now(),
      chave: k,
      arquivo: async (caminho: string) => {
        const { data, error } = await admin.storage.from('nexo-anexos').download(caminho);
        if (error || !data) return null;
        if (data.size > N.LIMITE_ANEXO) return new Uint8Array(N.LIMITE_ANEXO + 1);
        return new Uint8Array(await data.arrayBuffer());
      },
      db: {
        estado: async (a: any) => {
          const { data, error } = await admin.rpc('hersa_lacre_estado', { p_espaco: a.espaco, p_usuario: a.usuario, p_tipo: a.tipo, p_ref: a.ref, p_hash: a.hash ?? null });
          return error ? { erro: 'banco' } : data;
        },
        gravar: async (l: any) => {
          const { data, error } = await admin.rpc('hersa_lacre_gravar', {
            p_espaco: l.espaco, p_usuario: l.usuario, p_tipo: l.tipo, p_ref: l.ref, p_versao: l.versao, p_hash: l.hash,
            p_retrato: l.retrato, p_anexos: l.anexos, p_anterior: l.anterior, p_cadeia: l.cadeia, p_assinatura: l.assinatura,
            p_chave_id: l.chave_id, p_lacrado_aparelho: l.lacradoAparelho, p_recebido: l.recebido, p_motivo: l.motivo,
          });
          return error ? { erro: 'banco' } : data;
        },
      },
    });
    return json(req, r.status, r.corpo);
  } catch (_e) {
    return json(req, 500, { erro: 'interno', mensagem: 'Falha interna ao lacrar. O lacre continua guardado no aparelho.' });
  }
});
