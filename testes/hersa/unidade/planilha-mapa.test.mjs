// node --test testes/hersa/unidade/planilha-mapa.test.mjs · planilha oficial do MAPA preenchida dentro do arquivo original
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../../../demos/sistemas/hersa/planilha-mapa.js';
import { exemplo } from '../../../demos/sistemas/hersa/dados.js';

const ARQ = new URL('../../../demos/sistemas/hersa/dados/planilha-mapa-2026.xlsx', import.meta.url);
const buf = () => { const b = fs.readFileSync(ARQ); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const pl0 = await M.abrirPlanilha(buf()), L = pl0.listas;

// banco pequeno e controlado: mistura de tanque com produto real da lista, dois drones e um fertilizante
export function banco() {
  const db = exemplo();
  db.aplicacoes = []; db.mapaMeses = {};
  db.produtos = [{ id: 'p1', nome: 'Vesuve', tipo: 'acaricida' }, { id: 'p2', nome: 'Óleo & Cia <teste>', tipo: 'adjuvante' }, { id: 'p3', nome: 'Foliar X', tipo: 'fertilizante foliar' }, { id: 'p4', nome: 'Marca Que Não Existe', tipo: 'fungicida' }];
  db.receitas = [{ id: 'r1', numero: '1', cultura: 'Soja', itens: [{ produtoId: 'p1', dose: 0.25, unidade: 'L/ha' }, { produtoId: 'p2', dose: 500, unidade: 'mL/ha' }] }, { id: 'r2', numero: '2', cultura: 'Cana', itens: [{ produtoId: 'p4', dose: 1.5, unidade: 'kg/ha' }] }];
  const v = (id, droneId, minutos, caldaL) => ({ id, droneId, minutos, caldaL, areaHa: 0 });
  const ap = (id, dia, o) => ({ id, dia, ini: '08:00', fim: '10:00', status: 'concluida', talhaoId: 't7', areaHa: 30, lacre: { hash: 'x' }, ...o });
  db.aplicacoes.push(ap('n1', '2026-11-03', { receitaId: 'r1', voos: [v('a', 'dr1', 70, 300)] }), ap('n2', '2026-11-05', { receitaId: 'r2', voos: [v('b', 'dr1', 60, 200), v('c', 'dr2', 30, 100)] }), ap('n3', '2026-12-02', { produtoId: 'p3', dose: 2, voos: [v('d', 'dr1', 30, 300)] }));
  return db;
}

test('lê as listas do próprio arquivo do MAPA', () => {
  assert.equal(Object.keys(L.municipios).length, 27); assert.ok(L.municipios.GO.includes('Catalão') || L.municipios.GO.some((m) => /catal/i.test(m)));
  assert.equal(L.culturas.length, 31); assert.equal(L.servicos.length, 8); assert.equal(L.unidades.length, 7); assert.ok(L.produtos.length > 4000);
});
test('hora sem dois-pontos, dose e cultura no formato da lista', () => {
  assert.deepEqual([70, 30, 120, 0.4].map(M.horaMapa), [110, 30, 200, 1]);
  assert.deepEqual(M.doseMapa(L, 500, 'mL/ha'), { n: 500, un: 'ml/ha' }); assert.deepEqual(M.doseMapa(L, 2, 't/ha'), { n: 2000, un: 'kg/ha' }); assert.equal(M.doseMapa(L, 1, 'sc/ha'), null);
  assert.equal(M.culturaMapa(L, 'Cana'), 'CANA-DE-AÇÚCAR'); assert.equal(M.culturaMapa(L, 'Soja OGM'), 'SOJA'); assert.equal(M.culturaMapa(L, 'Abacate'), '');
});
test('mistura de tanque: uma linha por produto, hora e área só na primeira', () => {
  const db = banco(), r = M.linhasDaAplicacao(db, db.aplicacoes[0], L);
  assert.equal(r.linhas.length, 2); const [a, b] = r.linhas;
  assert.equal(a.E, 110); assert.equal(a.J, 30); assert.equal(a.K, 'Envidor; Vesuve;'); assert.equal(a.H, 'Acaricida'); assert.equal(a.P, 10); assert.equal(a.Q, 0.25);
  assert.equal(b.E, null); assert.equal(b.J, null); assert.equal(b.G, 'APLICAÇÃO ADJUVANTE'); assert.equal(b.M, 'Óleo & Cia <teste>'); assert.deepEqual(r.avisos, []);
});
test('dois drones: linhas separadas, soma da área bate e avisa; produto fora da lista não é inventado', () => {
  const db = banco(), r = M.linhasDaAplicacao(db, db.aplicacoes[1], L);
  assert.deepEqual(r.linhas.map((l) => [l.D, l.E, l.J]), [['PR-123456789', 100, 20], ['PR-123456790', 30, 10]]);
  assert.equal(r.linhas[0].K, null); assert.ok(r.avisos.some((x) => x.produtoId === 'p4'));
  db.produtos[3].nomeMapa = { classe: 'Fungicida', nome: 'ADOBE 450 FS' };
  assert.equal(M.linhasDaAplicacao(db, db.aplicacoes[1], L).linhas[0].K, 'ADOBE 450 FS');
});
test('grava só os meses pedidos, guarda o resto e aceita a planilha do ano de volta', async () => {
  const db = banco(); assert.deepEqual(M.mesesDoAno(db, '2026-12'), ['2026-11', '2026-12']);
  const r = await M.preencher(db, { pl: await M.abrirPlanilha(buf()), meses: ['2026-11'] });
  assert.equal(r.meses[0].linhas, 4);
  const v1 = await r.blob.arrayBuffer(), p1 = await M.abrirPlanilha(v1);
  assert.equal(await M.linhasPreenchidas(p1, '2026-11'), 4); assert.equal(await M.linhasPreenchidas(p1, '2026-12'), 0);
  const antes = M.abrirZip(buf()), depois = M.abrirZip(v1), mudou = depois.filter((e, i) => e.crc !== antes[i].crc).map((e) => e.nome);
  assert.equal(antes.length, depois.length); assert.equal(mudou.length, 3, mudou.join()); // NOV, JAN (cabeçalho) e workbook
  // segunda vez, em cima da mesma planilha: dezembro entra e novembro continua
  const r2 = await M.preencher(db, { pl: p1, meses: ['2026-12'] }), p2 = await M.abrirPlanilha(await r2.blob.arrayBuffer());
  assert.equal(await M.linhasPreenchidas(p2, '2026-11'), 4); assert.equal(await M.linhasPreenchidas(p2, '2026-12'), 1);
  // refazer o mês com menos voos não deixa linha antiga para trás
  db.aplicacoes.shift(); const r3 = await M.preencher(db, { pl: p2, meses: ['2026-11'] });
  assert.equal(r3.meses[0].trocadas, 4); assert.equal(await M.linhasPreenchidas(await M.abrirPlanilha(await r3.blob.arrayBuffer()), '2026-11'), 2);
  if (process.env.SAIDA) fs.writeFileSync(process.env.SAIDA, Buffer.from(await r2.blob.arrayBuffer()));
});
test('mês sem voo e arquivo errado', async () => {
  const db = banco(), r = await M.preencher(db, { pl: await M.abrirPlanilha(buf()), meses: ['2026-10'] });
  assert.equal(r.meses[0].semAtividade, true); assert.equal(r.meses[0].linhas, 0);
  await assert.rejects(M.abrirPlanilha(new ArrayBuffer(50)), /não abriu/);
  await assert.rejects(M.baixarOficial('2027'), /2027/);
});
