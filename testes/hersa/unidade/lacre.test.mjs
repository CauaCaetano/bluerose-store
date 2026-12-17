// node --test testes/hersa/unidade/
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canon, sha256, hashDe } from '../../../demos/sistemas/hersa/canon.js';
import * as L from '../../../demos/sistemas/hersa/lacre.js';
import { migrar } from '../../../demos/sistemas/hersa/modelo.js';
import { exemplo, exemploV1 } from '../../../demos/sistemas/hersa/dados.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
afterEach(() => { delete globalThis.window; });

// ---- lacre v2 feito com o código antigo do nucleo.js (cópia fiel, independente do lacre.js)
const h = (t) => createHash('sha256').update(t, 'utf8').digest('hex');
function canonAntigo(v) {
  if (Array.isArray(v)) return '[' + v.map(canonAntigo).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonAntigo(v[k])).join(',') + '}';
  return v === undefined ? 'null' : JSON.stringify(v);
}
const nul = (x) => (x === undefined || x === '' ? null : x);
function lacreV2Antigo(a, db) {
  const acha = (l, id) => db[l].find((x) => x.id === id);
  const voos = (a.voos || []).map((v) => { const l = v.linha || []; return { id: nul(v.id), droneId: nul(v.droneId), pilotoId: nul(v.pilotoId), ini: nul(v.ini), fim: nul(v.fim), minutos: nul(v.minutos), caldaL: nul(v.caldaL), largura: nul(v.largura), areaHa: nul(v.areaHa), pontos: l.length, trajeto: l.length ? h(canonAntigo(l)) : null }; });
  const proprios = { id: a.id, contratoId: nul(a.contratoId), talhaoId: nul(a.talhaoId), receitaId: nul(a.receitaId), dia: nul(a.dia), ini: nul(a.ini), fim: nul(a.fim), areaHa: nul(a.areaHa), produtoL: nul(a.produtoL), produtoEstimado: !!a.produtoEstimado, voos, clima: a.clima || [], pausas: a.pausas || [] };
  const t = acha('talhoes', a.talhaoId) || {}, r = acha('receitas', a.receitaId) || {}, c = acha('contratos', a.contratoId) || {};
  const retrato = { v: 2, proprios, nomes: { contrato: c.numero || '', talhao: t.nome || '', poligono: (t.pol || []).length ? h(canonAntigo(t.pol)) : null,
    receita: { numero: r.numero || '', produto: (acha('produtos', r.produtoId) || {}).nome || '', dose: nul(r.dose), calda: nul(r.calda), alvo: r.alvo || '' },
    voos: (a.voos || []).map((v) => ({ drone: (acha('drones', v.droneId) || {}).nome || '', piloto: (acha('pessoas', v.pilotoId) || {}).nome || '' })) } };
  return { v: 2, hash: h(canonAntigo(retrato)), em: '2026-12-01T12:00:00.000Z', por: 'demonstração', retrato };
}
// demonstração antiga com as concluídas lacradas pelo app antigo
function demoAntigaLacrada() {
  const db = exemploV1();
  db.aplicacoes.filter((a) => a.lacrar).forEach((a) => { if (a.areaHa == null) a.areaHa = 100; a.lacre = lacreV2Antigo(a, db); delete a.lacrar; });
  return db;
}

test('canon.js: mesmo resultado do canon antigo e hash conhecido', async () => {
  const x = { b: [1, 'á', null, undefined, { z: 1, a: -0 }], a: { y: undefined, x: NaN }, c: 'aspas "e" \\  ' };
  assert.equal(canon(x), canonAntigo(x));
  assert.equal(canon(x), '{"a":{"x":null},"b":[1,"á",null,null,{"a":0,"z":1}],"c":"aspas \\"e\\" \\\\  "}');
  assert.equal(await sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(await hashDe(x), h(canon(x)));
  assert.equal(canon(JSON.parse(JSON.stringify(x))), canon(x), 'ida e volta por JSON não muda o canon');
});

test('lacres v2 antigos continuam conferindo "igual" depois da migração do modelo', async () => {
  const db = migrar(demoAntigaLacrada());
  const lacradas = db.aplicacoes.filter((a) => a.lacre);
  assert.ok(lacradas.length >= 9);
  for (const a of lacradas) {
    assert.equal(a.lacre.v, 2);
    assert.ok(a.clima.every((c) => c.origem === 'previsao'), 'a migração acrescentou origem ao clima');
    const r = await L.conferir(a, db);
    assert.equal(r.igual, true, a.id); assert.equal(r.retratoIntacto, true, a.id); assert.equal(r.servidor, 'aparelho');
  }
  assert.equal(await L.migrarLacre(lacradas[0]), false, 'v2 não é migrado de novo');
});

test('lacre v2 acusa dado mudado e lacre mexido', async () => {
  const db = migrar(demoAntigaLacrada()), a = db.aplicacoes.find((x) => x.lacre);
  a.voos[0].caldaL += 50;
  assert.equal((await L.conferir(a, db)).igual, false);
  a.voos[0].caldaL -= 50; a.clima[0].vento = 99;
  assert.equal((await L.conferir(a, db)).igual, false);
  a.clima[0].vento = db.aplicacoes.find((x) => x.id === a.id).lacre.retrato.proprios.clima[0].vento;
  a.lacre.retrato.proprios.produtoL = 1;
  const r = await L.conferir(a, db);
  assert.equal(r.retratoIntacto, false); assert.equal(r.igual, false);
});

test('lacre v1 (trajeto inteiro) passa para v2 e confere', async () => {
  const db = migrar(exemploV1()), a = db.aplicacoes.find((x) => x.id === 'a1');
  a.areaHa = 148.6;
  const o = { dia: a.dia, ini: a.ini, fim: a.fim, areaAplicada: 148.6, produtoL: a.produtoL, clima: clone(a.clima).map(({ origem, emUTC, ...c }) => c), pausas: a.pausas, contrato: 'CT', talhao: 'T07', poligono: [[1, 2]], receita: {},
    voos: a.voos.map((v) => ({ ini: v.ini, fim: v.fim, caldaL: v.caldaL, largura: v.largura, areaHa: v.areaHa, trajeto: v.linha, drone: 'x', piloto: 'y' })) };
  a.lacre = { hash: h(canonAntigo(o)), em: '2026-01-01T00:00:00Z', por: 'z', retrato: o };
  assert.equal(await L.migrarLacre(a), true);
  assert.equal(a.lacre.antigoIntacto, true);
  assert.equal((await L.conferir(a, db)).igual, true);
});

test('lacre v3: lacra, confere, sobrevive a JSON e acusa mudança', async () => {
  const db = exemplo(), a = db.aplicacoes.find((x) => x.id === 'a1');
  const lac = await L.lacrar(a, db, { por: 'Rafael', agora: '2026-12-14T19:30:00Z' });
  assert.equal(lac.v, 3); assert.equal(lac.versao, 1); assert.equal(lac.local, true); assert.equal(lac.servidor, null);
  assert.match(lac.hash, /^[0-9a-f]{64}$/);
  assert.equal(lac.hash, h(canon(lac.retrato)), 'hash = sha256(canon(retrato)), como o servidor recalcula');
  assert.equal(lac.retrato.proprios.fuso, 'America/Sao_Paulo');
  assert.equal(lac.retrato.proprios.ordemId, 'os-ct14');
  assert.equal(lac.retrato.proprios.voos[0].trajeto, h(canon(a.voos[0].linha)));
  assert.equal(lac.retrato.proprios.clima[0].origem, 'previsao');
  assert.ok(JSON.stringify(lac.retrato).length < 200000, 'retrato cabe no limite do servidor');
  let r = await L.conferir(a, db); assert.equal(r.igual, true); assert.equal(r.servidor, 'aguardando');
  const db2 = JSON.parse(JSON.stringify(db)), a2 = db2.aplicacoes.find((x) => x.id === 'a1');
  assert.equal((await L.conferir(a2, db2)).igual, true, 'depois de gravar e ler');
  assert.equal((await L.conferir(a2, migrar(db2))).igual, true, 'depois de migrar de novo');
  // renomear o drone não acusa (nomes são só consulta)
  db.drones[0].nome = 'Outro nome';
  assert.equal((await L.conferir(a, db)).igual, true);
  // trajeto mudado acusa
  a.voos[0].linha = a.voos[0].linha.slice(1);
  r = await L.conferir(a, db); assert.equal(r.igual, false); assert.equal(r.retratoIntacto, true);
});

test('lacre v3: trajeto que saiu do documento confere pelo hash guardado', async () => {
  const db = exemplo(), a = db.aplicacoes.find((x) => x.id === 'a1');
  await L.lacrar(a, db, {});
  a.voos.forEach((v) => { v.trajeto = { hash: h(canon(v.linha)), pontos: v.linha.length, armazenado: true }; delete v.linha; });
  assert.equal((await L.conferir(a, db)).igual, true);
});

test('lacre v3: correção é nova versão e exige motivo', async () => {
  const db = exemplo(), a = db.aplicacoes.find((x) => x.id === 'a1');
  await L.lacrar(a, db, {});
  await assert.rejects(L.lacrar(a, db, {}), /correção/);
  a.produtoL = 80;
  const v2 = await L.lacrar(a, db, { motivo: 'total de produto conferido no galão' });
  assert.equal(v2.versao, 2); assert.equal(v2.motivo, 'total de produto conferido no galão');
  assert.equal(a.lacresAnteriores.length, 1); assert.equal(a.lacresAnteriores[0].versao, 1);
});

test('fila do servidor: contrato window.hersaFila.enfileirar e resposta do servidor', async () => {
  const itens = [];
  globalThis.window = { hersaFila: { enfileirar: (x) => itens.push(x) }, veltriaConta: { espaco: '00000000-0000-0000-0000-000000000001' } };
  const db = exemplo(), a = db.aplicacoes.find((x) => x.id === 'a1');
  const lac = await L.lacrar(a, db, { agora: '2026-12-14T19:30:00Z' });
  assert.equal(itens.length, 1);
  const it = itens[0];
  assert.equal(it.tipo, 'lacre'); assert.equal(it.id, 'lacre:a1:1');
  assert.deepEqual(Object.keys(it.dados).sort(), ['anexos', 'espaco', 'hashAparelho', 'lacradoAparelho', 'motivo', 'ref', 'retrato', 'tipo', 'trajetos', 'versao']);
  assert.equal(it.dados.espaco, '00000000-0000-0000-0000-000000000001');
  assert.equal(it.dados.tipo, 'aplicacao'); assert.equal(it.dados.ref, 'a1'); assert.equal(it.dados.hashAparelho, lac.hash);
  assert.equal(it.dados.lacradoAparelho, '2026-12-14T19:30:00.000Z');
  assert.equal(h(canon(JSON.parse(JSON.stringify(it.dados.retrato)))), it.dados.hashAparelho, 'o servidor chega no mesmo hash');
  assert.equal(it.dados.trajetos.length, 2);
  assert.equal(lac.naFila, true);
  assert.equal(L.reenviarPendentes(db), 0, 'já está na fila');
  assert.throws(() => L.registrarServidor(a, { hash: 'f'.repeat(64) }), /outro conteúdo/);
  L.registrarServidor(a, { id: 7, versao: 1, recebido: '2026-12-14T21:00:00Z', cadeia: 'c'.repeat(64), assinatura: 'sig', chave_id: 'k1', hash: lac.hash });
  assert.equal(L.estadoServidor(a), 'servidor'); assert.equal(a.lacre.local, false);
  assert.equal((await L.conferir(a, db)).igual, true, 'gravar a resposta do servidor não muda a conferência');
});

test('sem a fila (P4 ainda não carregou): lacre fica no aparelho e sobe depois', async () => {
  const db = exemplo(), a = db.aplicacoes.find((x) => x.id === 'a1');
  await L.lacrar(a, db, {});
  assert.equal(a.lacre.naFila, false);
  const itens = []; globalThis.window = { veltriaConta: {}, hersaFila: { enfileirar: (x) => itens.push(x) } };
  assert.equal(L.reenviarPendentes(db), 1); assert.equal(itens.length, 1);
  // fila com erro não derruba o lacre
  const db2 = exemplo(), b = db2.aplicacoes.find((x) => x.id === 'a1');
  globalThis.window = { veltriaConta: {}, hersaFila: { enfileirar: () => { throw new Error('IndexedDB cheio'); } } };
  await L.lacrar(b, db2, {}); assert.equal(b.lacre.v, 3); assert.equal(b.lacre.naFila, false);
});

test('encerrar: só vira concluída com o lacre feito', async () => {
  const db = exemplo(), a = db.aplicacoes.find((x) => x.id === 'a2'); // em andamento
  await L.encerrar(a, db, { fim: '17:05', areaHa: () => 60.2 });
  assert.equal(a.status, 'concluida'); assert.equal(a.lacre.v, 3); assert.equal(a.fim, '17:05');
  assert.equal(a.fimUTC, a.dia + 'T20:05:00.000Z'); assert.equal(a.areaHa, 60.2); assert.equal(a.produtoEstimado, true);
});

test('falha no lacre não deixa a OS concluída (MC-4)', async () => {
  const db = exemplo(), a = db.aplicacoes.find((x) => x.id === 'a2'), antes = clone(a);
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
  try {
    await assert.rejects(L.encerrar(a, db, { fim: '17:05', areaHa: () => 60.2 }), (e) => e.name === 'SemCripto' && /https/.test(e.message));
  } finally { Object.defineProperty(globalThis, 'crypto', desc); }
  assert.equal(a.status, 'andamento');
  assert.deepEqual(a, antes, 'tudo volta como estava');
  // falha no meio (retrato quebrado) também desfaz
  const b = db.aplicacoes.find((x) => x.id === 'a3'), antesB = clone(b);
  b.voos = [{ id: 'q', get linha() { throw new Error('trajeto ilegível'); } }];
  const voosB = b.voos;
  await assert.rejects(L.encerrar(b, db, { fim: '08:00' }), /ilegível/);
  assert.equal(b.status, 'agendada'); assert.equal(b.lacre, undefined); assert.equal(b.fim, antesB.fim); assert.equal(b.voos, voosB);
});

// ---- integração da Onda 2: conferência da calda no retrato e trajeto simplificado
test('lacre v3: a conferência da calda entra no retrato e mudar acusa', async () => {
  const db = exemplo(), a = db.aplicacoes.find((x) => x.id === 'a1');
  a.conferencias = [{ em: '2026-12-14T11:00:00.000Z', por: 'Rafael', receitaId: a.receitaId, carga: 'cheia', ok: true, linhas: [{ produtoId: 'pr1', esperado: 10, lido: 10, ok: true }] }];
  const lac = await L.lacrar(a, db, {});
  assert.equal(lac.retrato.proprios.conferencias.length, 1);
  assert.equal(lac.retrato.proprios.conferencias[0].linhas[0].lido, 10);
  assert.equal((await L.conferir(a, db)).igual, true);
  a.conferencias[0].linhas[0].lido = 8;
  assert.equal((await L.conferir(a, db)).igual, false);
});

test('lacre v3 gravado antes da conferência da calda continua conferindo', async () => {
  const db = exemplo(), a = db.aplicacoes.find((x) => x.id === 'a1');
  await L.lacrar(a, db, {});
  // simula o lacre antigo: retrato sem a chave conferencias, hash refeito
  delete a.lacre.retrato.proprios.conferencias;
  a.lacre.hash = await sha256(canon(a.lacre.retrato));
  assert.equal((await L.conferir(a, db)).igual, true);
});

test('lacre v3: voo simplificado (> 2.000 pontos) usa o hash do trajeto inteiro guardado', async () => {
  const db = exemplo(), a = db.aplicacoes.find((x) => x.id === 'a1');
  const v = a.voos[0], inteiro = 'f'.repeat(64);
  v.linhaSimplificada = true; v.pontosArquivo = 5000; v.trajeto = { hash: inteiro, pontos: 5000 };
  const lac = await L.lacrar(a, db, {});
  assert.equal(lac.retrato.proprios.voos[0].trajeto, inteiro);
  assert.equal(lac.retrato.proprios.voos[0].pontos, 5000);
  assert.equal((await L.conferir(a, db)).igual, true);
  // lacre antigo, feito com o hash do desenho simplificado, continua conferindo
  const db2 = exemplo(), b = db2.aplicacoes.find((x) => x.id === 'a1');
  await L.lacrar(b, db2, {});
  b.voos[0].linhaSimplificada = true; b.voos[0].trajeto = { hash: inteiro, pontos: 5000 };
  assert.equal((await L.conferir(b, db2)).igual, true);
});
