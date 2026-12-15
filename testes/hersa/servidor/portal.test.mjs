// Lógica da Edge Function hersa-portal com RPC simulada que segue as regras de hersa_002_portal.sql.
// As regras reais (token revogado, vencido, arquivo de outra OS) são testadas no banco em sql/portal.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import { atender, hashIp, VALIDADE_URL } from '../../../supabase/hersa/funcoes/hersa-portal/nucleo.js';

const E = '11111111-1111-4111-8111-111111111111';
const OUTRA = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345';
const REVOGADO = 'revogadoREVOGADOrevogado01234567';

function rpcFalsa() {
  const links = {
    [TOKEN]: { ativo: true, espaco: E, refs: ['ap1'], arquivos: [`${E}/hersa/anexos/rel-ap1.pdf`] },
    [REVOGADO]: { ativo: false, espaco: E, refs: ['ap1'], arquivos: [`${E}/hersa/anexos/rel-ap1.pdf`] },
  };
  const lacres = [{ ref: 'ap1', versao: 1, hash: 'a'.repeat(64), anexos: [{ caminho: `${E}/hersa/trajetos/v1.json.gz` }] }];
  const chamadas = [];
  return {
    chamadas,
    rpc: async (nome, a) => {
      chamadas.push([nome, a]);
      const l = links[a.p_token];
      if (!l || !l.ativo) return { erro: 'Este link não está mais disponível.', status: 404 };
      if (nome === 'hersa_portal_lacre') return { ok: true, lacres: lacres.filter((x) => l.refs.includes(x.ref)) };
      const permitidos = [...l.arquivos, ...lacres.filter((x) => l.refs.includes(x.ref)).flatMap((x) => x.anexos.map((y) => y.caminho))];
      return permitidos.includes(a.p_caminho) ? { ok: true, caminho: a.p_caminho } : { erro: 'Arquivo não encontrado neste link.', status: 404 };
    },
  };
}
const ctx = (r) => ({ ip: '200.1.2.3', agora: () => Date.parse('2026-12-14T12:00:00Z'), rpc: r.rpc, urlAssinada: async (c, s) => `https://x.supabase.co/storage/v1/object/sign/nexo-anexos/${c}?token=t&s=${s}` });

test('critério 7: URL assinada só para arquivo da OS do token', async () => {
  const r = rpcFalsa();
  const ok = await atender({ token: TOKEN, arquivo: `${E}/hersa/anexos/rel-ap1.pdf` }, ctx(r));
  assert.equal(ok.status, 200);
  assert.match(ok.corpo.url, /rel-ap1\.pdf/);
  assert.equal(ok.corpo.validadeSegundos, VALIDADE_URL);
  assert.equal(ok.corpo.expira, '2026-12-14T12:10:00.000Z');
  const trajeto = await atender({ token: TOKEN, arquivo: `${E}/hersa/trajetos/v1.json.gz` }, ctx(r));
  assert.equal(trajeto.status, 200, 'anexo citado no lacre da OS também abre');
  for (const outro of [`${E}/hersa/anexos/rel-ap2.pdf`, `${OUTRA}/hersa/anexos/rel-ap1.pdf`, `${E}/hersa/../x`]) {
    const n = await atender({ token: TOKEN, arquivo: outro }, ctx(r));
    assert.equal(n.status, 404, outro);
    assert.equal(n.corpo.url, undefined);
  }
});

test('critério 7: token revogado = erro, sem URL', async () => {
  const r = rpcFalsa();
  const a = await atender({ token: REVOGADO, arquivo: `${E}/hersa/anexos/rel-ap1.pdf` }, ctx(r));
  assert.equal(a.status, 404);
  assert.equal(a.corpo.erro, 'Este link não está mais disponível.');
  const b = await atender({ token: REVOGADO, acao: 'lacre' }, ctx(r));
  assert.equal(b.status, 404);
});

test('lacres do link e validação de entrada', async () => {
  const r = rpcFalsa();
  const l = await atender({ token: TOKEN, acao: 'lacre' }, ctx(r));
  assert.equal(l.status, 200);
  assert.equal(l.corpo.lacres.length, 1);
  assert.equal((await atender({ token: 'curto', acao: 'lacre' }, ctx(r))).status, 400);
  assert.equal((await atender({ token: TOKEN }, ctx(r))).status, 400);
  assert.equal((await atender(null, ctx(r))).status, 400);
  // o IP vai para o banco só como hash
  const ip = r.chamadas[0][1].p_ip;
  assert.equal(ip, await hashIp('200.1.2.3'));
  assert.ok(!String(ip).includes('200.1'));
});

test('arquivo autorizado mas ainda não enviado ao Storage', async () => {
  const r = rpcFalsa();
  const a = await atender({ token: TOKEN, arquivo: `${E}/hersa/anexos/rel-ap1.pdf` }, { ...ctx(r), urlAssinada: async () => null });
  assert.equal(a.status, 404);
});
