// Edge Function hersa-portal (verify_jwt = false): portal do produtor sem conta. Lógica em nucleo.js.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { atender } from './nucleo.js';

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
  new Response(JSON.stringify(corpo), { status, headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { erro: 'Use POST.' });
  try {
    const texto = await req.text();
    if (texto.length > 4000) return json(req, 413, { erro: 'Pedido grande demais.' });
    let corpo: any;
    try { corpo = JSON.parse(texto); } catch { return json(req, 400, { erro: 'Pedido inválido.' }); }
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || '';
    const r = await atender(corpo, {
      ip,
      agora: () => Date.now(),
      rpc: async (nome: string, args: Record<string, unknown>) => {
        const { data, error } = await admin.rpc(nome, args);
        return error ? { erro: 'Falha no servidor.', status: 500 } : data;
      },
      urlAssinada: async (caminho: string, segundos: number) => {
        const { data, error } = await admin.storage.from('nexo-anexos').createSignedUrl(caminho, segundos);
        return error || !data ? null : data.signedUrl;
      },
    });
    return json(req, r.status, r.corpo);
  } catch (_e) {
    return json(req, 500, { erro: 'Falha no servidor.' });
  }
});
