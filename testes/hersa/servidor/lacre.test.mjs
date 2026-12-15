// node --test testes/hersa/servidor/
// Testa a lógica da Edge Function hersa-lacre com um banco simulado que segue as mesmas regras do gatilho SQL
// (versão seguinte, anterior = ponta da cadeia, cadeia recalculada). As regras no banco real são testadas em sql/.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../../../supabase/hersa/funcoes/hersa-lacre/nucleo.js';
import { conferir } from './verificar-lacre.mjs';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const USU_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USU_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function bancoFalso() {
  const linhas = [];
  const membros = { [A]: [USU_A], [B]: [USU_B] };
  const pode = (e, u) => (membros[e] || []).includes(u);
  const ponta = (e) => {
    const da = linhas.filter((l) => l.espaco === e);
    const l = da.find((x) => !da.some((m) => m.anterior === x.cadeia));
    return l ? l.cadeia : null;
  };
  const prox = (e, t, r) => 1 + Math.max(0, ...linhas.filter((l) => l.espaco === e && l.tipo === t && l.ref === r).map((l) => l.versao));
  return {
    linhas,
    estado: async ({ espaco, usuario, tipo, ref, hash }) => {
      if (!pode(espaco, usuario)) return { erro: 'sem_permissao' };
      const ex = linhas.filter((l) => l.espaco === espaco && l.tipo === tipo && l.ref === ref && l.hash === hash).pop();
      if (ex) return { ok: true, existente: { id: ex.id, versao: ex.versao, hash: ex.hash, anterior: ex.anterior, cadeia: ex.cadeia, assinatura: ex.assinatura, chave_id: ex.chave_id, recebido: ex.recebido } };
      return { ok: true, versao: prox(espaco, tipo, ref), anterior: ponta(espaco) };
    },
    gravar: async (l) => {
      if (!pode(l.espaco, l.usuario)) return { erro: 'sem_permissao' };
      if ((l.anterior || null) !== ponta(l.espaco) || l.versao !== prox(l.espaco, l.tipo, l.ref)) return { conflito: true };
      if ((await N.cadeiaDe(l.anterior, l.hash, l.recebido)) !== l.cadeia) return { erro: 'hersa: cadeia não confere' };
      if (l.versao > 1 && !(l.motivo && l.motivo.trim().length >= 3)) return { erro: 'check' };
      const id = linhas.length + 1;
      linhas.push({ id, ...l });
      return { ok: true, id };
    },
  };
}

async function contexto(usuario = USU_A, arquivos = {}) {
  const g = await N.gerarChave(new Date('2026-12-14T12:00:00Z'));
  const chave = await N.importarChave(g);
  const db = bancoFalso();
  let t = Date.parse('2026-12-14T21:42:00.123Z');
  return { g, db, ctx: { usuario, agora: () => (t += 1000), chave, db, arquivo: async (c) => arquivos[c] || null } };
}

const retrato = { v: 3, proprios: { id: 'ap1', dia: '2026-12-14', areaHa: 12.5, voos: [{ id: 'v1', pontos: 3, trajeto: null }], clima: [] }, nomes: { talhao: 'Talhão 3' } };
const pedido = async (extra = {}) => ({ espaco: A, tipo: 'aplicacao', ref: 'ap1', retrato, hashAparelho: await N.sha256(N.canon(retrato)), anexos: [], lacradoAparelho: '2026-12-14T21:40:00Z', ...extra });

test('lacre válido é gravado, encadeado e assinado', async () => {
  const { g, db, ctx } = await contexto();
  const r1 = await N.lacrar(await pedido(), ctx);
  assert.equal(r1.status, 200, JSON.stringify(r1.corpo));
  assert.equal(r1.corpo.versao, 1);
  assert.equal(r1.corpo.anterior, null);
  assert.match(r1.corpo.recebido, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  const r2 = await N.lacrar(await pedido({ ref: 'ap2' }), ctx);
  assert.equal(r2.corpo.anterior, r1.corpo.cadeia, 'segundo lacre aponta para o primeiro');
  // conferência independente (script Node que não usa o código do servidor)
  for (const l of db.linhas) {
    const c = conferir(l, { chaves: [{ chave_id: g.chave_id, publica: g.publica }] });
    assert.ok(c.ok, JSON.stringify(c));
  }
});

test('critério 3: hash adulterado no envio é recusado', async () => {
  const { db, ctx } = await contexto();
  const p = await pedido();
  p.retrato = { ...retrato, proprios: { ...retrato.proprios, areaHa: 13 } }; // muda o dado, mantém o hash antigo
  const r = await N.lacrar(p, ctx);
  assert.equal(r.status, 422);
  assert.equal(r.corpo.erro, 'hash_diferente');
  assert.equal(db.linhas.length, 0);
});

test('critério 4: versão 2 sem motivo é recusada; com motivo passa', async () => {
  const { db, ctx } = await contexto();
  assert.equal((await N.lacrar(await pedido(), ctx)).status, 200);
  const novo = { ...retrato, proprios: { ...retrato.proprios, areaHa: 11.9 } };
  const v2 = async (extra = {}) => pedido({ retrato: novo, hashAparelho: await N.sha256(N.canon(novo)), ...extra });
  const sem = await N.lacrar(await v2(), ctx);
  assert.equal(sem.status, 422);
  assert.equal(sem.corpo.erro, 'motivo_obrigatorio');
  const brancos = await N.lacrar(await v2({ motivo: '   ' }), ctx);
  assert.equal(brancos.corpo.erro, 'motivo_obrigatorio');
  const com = await N.lacrar(await v2({ motivo: 'Área corrigida pelo arquivo do controle' }), ctx);
  assert.equal(com.status, 200);
  assert.equal(com.corpo.versao, 2);
  assert.equal(db.linhas.length, 2);
});

test('critério 2: usuário de outra empresa não lacra', async () => {
  const { db, ctx } = await contexto(USU_B);
  const r = await N.lacrar(await pedido(), ctx);
  assert.equal(r.status, 403);
  assert.equal(db.linhas.length, 0);
  const semLogin = await N.lacrar(await pedido(), { ...ctx, usuario: null });
  assert.equal(semLogin.status, 401);
});

test('segurança: outra empresa recebe 403 sem nenhum acesso ao Storage, mesmo citando anexos', async () => {
  const { db, ctx } = await contexto(USU_B);
  let acessos = 0;
  ctx.arquivo = async () => { acessos++; return new Uint8Array(1); };
  const p = await pedido({ anexos: [{ caminho: `${A}/hersa/trajetos/v1.json.gz`, sha256: '0'.repeat(64) }, { caminho: `${A}/hersa/anexos/receita.pdf`, sha256: '1'.repeat(64) }] });
  const r = await N.lacrar(p, ctx);
  assert.equal(r.status, 403);
  assert.equal(r.corpo.erro, 'sem_permissao');
  assert.equal(acessos, 0, 'não pode baixar nada do Storage antes de conferir a permissão');
  // caminho fora do prefixo do próprio espaço é recusado antes de tudo
  const fora = await N.lacrar(await pedido({ espaco: B, anexos: [{ caminho: `${A}/hersa/x.pdf`, sha256: '0'.repeat(64) }] }), ctx);
  assert.equal(fora.corpo.erro, 'anexo_invalido');
  assert.equal(acessos, 0);
  assert.equal(db.linhas.length, 0);
});

test('corpo do app (P1/P4) com versao e trajetos é aceito; resposta traz os campos de registrarServidor', async () => {
  const { ctx } = await contexto();
  const r = await N.lacrar(await pedido({ versao: 1, trajetos: [{ vooId: 'v1', hash: 'c'.repeat(64) }] }), ctx);
  assert.equal(r.status, 200);
  for (const k of ['id', 'versao', 'recebido', 'cadeia', 'assinatura', 'chave_id', 'hash']) assert.ok(k in r.corpo, k);
});

test('reenvio idempotente: mesmo (espaco, tipo, ref, hash) devolve o registro existente', async () => {
  const { db, ctx } = await contexto();
  const a = await N.lacrar(await pedido(), ctx);
  const b = await N.lacrar(await pedido(), ctx);
  assert.equal(b.status, 200);
  assert.equal(b.corpo.repetido, true);
  for (const k of ['id', 'versao', 'recebido', 'cadeia', 'assinatura', 'chave_id', 'hash']) assert.equal(b.corpo[k], a.corpo[k], k);
  assert.equal(db.linhas.length, 1);
});

test('critério 5: assinatura adulterada ou chave errada não confere', async () => {
  const { g, db, ctx } = await contexto();
  await N.lacrar(await pedido(), ctx);
  const l = { ...db.linhas[0] };
  const pub = { chaves: [{ chave_id: g.chave_id, publica: g.publica }] };
  assert.ok(conferir(l, pub).ok);
  assert.equal(conferir({ ...l, ref: 'outra' }, pub).assinatura, false, 'mudar a referência invalida a assinatura');
  assert.equal(conferir({ ...l, retrato: { ...l.retrato, x: 1 } }, pub).hash, false);
  const outra = await N.gerarChave();
  assert.equal(conferir(l, { chaves: [{ chave_id: g.chave_id, publica: outra.publica }] }).assinatura, false);
});

test('anexos: precisa existir no servidor e o sha256 bater; caminho só na pasta da empresa', async () => {
  const bytes = new TextEncoder().encode('{"linha":[[1,2],[3,4]]}');
  const cam = `${A}/hersa/trajetos/v1.json.gz`;
  const certo = await N.sha256Bytes(bytes);
  const { ctx } = await contexto(USU_A, { [cam]: bytes });
  assert.equal((await N.lacrar(await pedido({ anexos: [{ caminho: `${A}/hersa/trajetos/x.json.gz`, sha256: certo }] }), ctx)).corpo.erro, 'anexo_ausente');
  assert.equal((await N.lacrar(await pedido({ anexos: [{ caminho: cam, sha256: '0'.repeat(64) }] }), ctx)).corpo.erro, 'anexo_diferente');
  assert.equal((await N.lacrar(await pedido({ anexos: [{ caminho: `${B}/hersa/a.pdf`, sha256: certo }] }), ctx)).corpo.erro, 'anexo_invalido');
  assert.equal((await N.lacrar(await pedido({ anexos: [{ caminho: `${A}/hersa/../${B}/a.pdf`, sha256: certo }] }), ctx)).corpo.erro, 'anexo_invalido');
  const ok = await N.lacrar(await pedido({ anexos: [{ caminho: cam, sha256: certo }] }), ctx);
  assert.equal(ok.status, 200, JSON.stringify(ok.corpo));
});

test('validação do pedido', async () => {
  const { ctx } = await contexto();
  const casos = [
    [{ espaco: 'x' }, 'espaco_invalido'],
    [{ tipo: 'outro' }, 'tipo_invalido'],
    [{ ref: '' }, 'ref_invalida'],
    [{ ref: 'a'.repeat(81) }, 'ref_invalida'],
    [{ retrato: [] }, 'retrato_invalido'],
    [{ hashAparelho: 'ABC' }, 'hash_invalido'],
    [{ lacradoAparelho: 'ontem' }, 'data_invalida'],
    [{ motivo: 'x'.repeat(501) }, 'motivo_invalido'],
  ];
  for (const [extra, erro] of casos) assert.equal((await N.lacrar(await pedido(extra), ctx)).corpo.erro, erro, JSON.stringify(extra));
  const grande = { v: 3, texto: 'x'.repeat(195_000) };
  const r = await N.lacrar(await pedido({ retrato: grande, hashAparelho: await N.sha256(N.canon(grande)) }), ctx);
  assert.equal(r.status, 413);
});

test('corrida: se outro lacre entrou no meio, refaz com a nova ponta', async () => {
  const { db, ctx } = await contexto();
  const gravar = db.gravar;
  let primeira = true;
  ctx.db = { ...db, gravar: async (l) => {
    if (primeira) { primeira = false; await gravar({ ...l, ref: 'intruso', motivo: null, versao: 1 }); return { conflito: true }; }
    return gravar(l);
  } };
  const r = await N.lacrar(await pedido(), ctx);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(db.linhas.length, 2);
  assert.equal(db.linhas[1].anterior, db.linhas[0].cadeia);
});
