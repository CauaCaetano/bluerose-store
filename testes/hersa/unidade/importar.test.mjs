// Testes da importação de voos (P7) e do shapefile multipolígono (MC-19).
// Rodar: node --test testes/hersa/unidade/importar.test.mjs
// ATENÇÃO: os arquivos de testes/hersa/arquivos/voos/ são SINTÉTICOS (LEIAME.md). Estes testes conferem o contrato
// (estrutura documentada), não a compatibilidade com arquivo real da DJI/XAG, que ainda falta validar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as I from '../../../demos/sistemas/hersa/importar-voos.js';
import { lerZip, areaGeomHa, fracaoDentro, arquivosZip } from '../../../demos/sistemas/hersa/geo.js';
import { vazio } from '../../../demos/sistemas/hersa/modelo.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const VOOS = path.join(AQUI, '../arquivos/voos');
const arq = (n) => fs.readFileSync(path.join(VOOS, n));
const XLSX = 'sintetico-dji-smartfarm-flight-record.xlsx', KML = 'sintetico-dji-agras-talhao-trajeto.kml', CSV = 'sintetico-trajeto-piloto.csv';

// talhão sintético do KML (≈ 10 ha, em MT) e um segundo talhão longe, em GO
const T1 = [[-12.54, -55.72], [-12.54, -55.7163189], [-12.5377542, -55.7163189], [-12.5377542, -55.72]];
const T2 = [[-17.0, -47.0], [-17.0, -46.99], [-16.99, -46.99], [-16.99, -47.0]];
// metade oeste do T1: o trajeto fica só uns 50% dentro
const T1_METADE = [[-12.54, -55.72], [-12.54, -55.71816], [-12.5377542, -55.71816], [-12.5377542, -55.72]];

function banco(extra) {
  const db = vazio('Teste');
  db.fazendas = [{ id: 'f1', nome: 'Faz MT', uf: 'MT', municipio: 'Sorriso' }, { id: 'f2', nome: 'Faz GO', uf: 'GO', municipio: 'Catalão' }];
  db.talhoes = [{ id: 't1', fazendaId: 'f1', nome: 'T1', pol: T1 }, { id: 't2', fazendaId: 'f2', nome: 'T2', pol: T2 }, { id: 't3', fazendaId: 'f1', nome: 'T1 oeste', pol: T1_METADE }];
  db.drones = [{ id: 'dr1', nome: 'AGRAS-TESTE-01', serie: '' }];
  db.baterias = [{ id: 'b1', serie: 'SINT-BAT-0001', droneId: 'dr1' }];
  db.pessoas = [{ id: 'p1', nome: 'Piloto Teste', funcao: 'piloto' }];
  db.aplicacoes = [
    { id: 'a1', ordemId: 'os1', talhaoId: 't1', dia: '2026-11-20', ini: '08:00', fim: '10:00', status: 'agendada', voos: [], drones: ['dr1'], correcoes: [] },
    { id: 'a2', ordemId: 'os2', talhaoId: 't2', dia: '2026-11-20', ini: '08:00', fim: '10:00', status: 'agendada', voos: [], correcoes: [] },
  ];
  Object.assign(db, extra || {});
  return db;
}
async function lerCsvConfirmado(db) {
  const r = await I.lerArquivoVoos(arq(CSV), CSV, db);
  const m = I.salvarMapa(db, { marca: 'Genérico', modelo: 'CSV de pontos', cabecalho: r.tabela.cabecalho, colunas: r.mapa.colunas, duracao: 'mm:ss', horarioArquivo: 'local' }, { quem: 'teste' });
  return { r, m };
}

// ------------------------------------------------------------------ (1) cada arquivo é lido e o número de voos bate
test('(1) planilha do SmartFarm: aba "flight record", 3 voos, colunas pelo perfil DJI', async () => {
  const r = await I.lerArquivoVoos(arq(XLSX), XLSX, banco());
  assert.equal(r.tipo, 'xlsx'); assert.equal(r.reconhecido, true); assert.equal(r.precisaMapa, false);
  assert.equal(r.perfil.id, 'dji-smartfarm'); assert.equal(r.tabela.aba, 'flight record');
  assert.equal(r.voos.length, 3);
  assert.equal(r.voos[0].ini.utc, '2026-11-20T12:30:12.000Z'); // "2026-11-20 08:30:12-04:00"
  assert.equal(r.voos[0].duracaoMin, 7.68);                      // "07:41" = 7 min 41 s
  assert.equal(r.voos[2].duracaoMin, 0.8);                       // voo curto de 48 s
  assert.equal(r.voos[0].piloto, 'Piloto Teste');                // coluna "Pliot Name" (grafia da DJI)
  assert.equal(r.voos[0].drone, 'AGRAS-TESTE-01');
  assert.deepEqual(r.voos[1].baterias, ['SINT-BAT-0002']);
});
test('(1) KML do Agras: 1 voo com trajeto e atributos DJI; o polígono do talhão não vira voo', async () => {
  const r = await I.lerArquivoVoos(arq(KML), KML, banco());
  assert.equal(r.tipo, 'kml'); assert.equal(r.perfil.id, 'dji-agras-kml'); assert.equal(r.voos.length, 1);
  const v = r.voos[0];
  assert.equal(v.linha.length, 82); assert.equal(v.drone, 'AGRAS-TESTE-01'); assert.equal(v.piloto, 'Piloto Teste');
  assert.equal(v.largura, 6); assert.equal(v.velocidade, 7); assert.equal(v.areaHa, 10); assert.equal(v.caldaL, 100);
  assert.equal(r.areas.length, 1);
});
test('(1) CSV de pontos: pede as colunas uma vez; depois de salvas, entra direto. 1 voo, só com bico ligado', async () => {
  const db = banco();
  const r0 = await I.lerArquivoVoos(arq(CSV), CSV, db);
  assert.equal(r0.precisaMapa, true); assert.equal(r0.mapa.colunas.lat, 'lat'); assert.equal(r0.mapa.colunas.inicio, 'tempo_iso');
  await lerCsvConfirmado(db);
  const r = await I.lerArquivoVoos(arq(CSV), CSV, db);
  assert.equal(r.precisaMapa, false); assert.equal(r.perfil.marca, 'Genérico');
  assert.equal(r.voos.length, 1); assert.equal(r.modo, 'pontos');
  const linhas = fs.readFileSync(path.join(VOOS, CSV), 'utf8').trim().split(/\r?\n/).slice(1);
  const ligados = linhas.filter((l) => l.split(',')[5] === 'on').length;
  assert.equal(r.voos[0].linha.length, ligados);
  assert.equal(r.voos[0].ini.utc, '2026-11-20T12:30:00.000Z');
  assert.ok(Math.abs(r.voos[0].duracaoMin - 27.27) < 0.01);
});
test('(1) arquivo que não reconheço: aviso e exemplo pronto para guardarBruto (zip, tipo aceito pelo Storage)', async () => {
  const lixo = new Uint8Array([0, 1, 2, 3, 250, 251, 7, 8, 0, 0, 1]);
  const r = await I.lerArquivoVoos(lixo, 'log.dat', banco());
  assert.equal(r.reconhecido, false); assert.ok(r.avisos.length);
  const ex = await I.prepararExemplo(lixo, 'log.dat');
  assert.equal(ex.ext, 'zip'); assert.ok(I.EXT_ACEITAS.includes(ex.ext));
  const dentro = await arquivosZip(ex.bytes.slice().buffer);
  assert.deepEqual(new Uint8Array(dentro['log.dat']), lixo);
  const ex2 = await I.prepararExemplo(arq(KML), KML); assert.equal(ex2.ext, 'kml');
  const csvEstranho = await I.lerArquivoVoos('a;b;c\n1;2;3\n4;5;6\n', 'x.csv', banco());
  assert.equal(csvEstranho.reconhecido, false); assert.ok(csvEstranho.tabela, 'tabela fica para o mapeador');
});

// ------------------------------------------------------------------ (2) casamento com OS/talhão
test('(2) voo com ≥ 80% dentro do talhão e horário da fazenda: OS certa, confiança alta', async () => {
  const db = banco(); const { r } = await lerCsvConfirmado(db);
  const v = (await I.lerArquivoVoos(arq(CSV), CSV, db)).voos[0];
  assert.ok(fracaoDentro(v.linha, T1) >= 0.8);
  const c = I.casar(v, db);
  assert.equal(c[0].aplicacaoId, 'a1'); assert.equal(c[0].ordemId, 'os1'); assert.equal(c[0].confianca, 'alta'); assert.equal(c[0].horario, 'bate');
  assert.equal(c[0].hm, '08:30'); // 12:30 UTC = 08:30 em Cuiabá (fuso da fazenda em MT)
  assert.equal(I.escolhaAutomatica(c).aplicacaoId, 'a1');
  assert.ok(!c.some((x) => x.aplicacaoId === 'a2'), 'a aplicação de GO, longe, não é candidata');
  assert.ok(r);
});
test('(2) menos de 80% dentro do talhão não é escolhido sozinho', async () => {
  const db = banco(); await lerCsvConfirmado(db);
  db.aplicacoes = [{ id: 'a3', talhaoId: 't3', dia: '2026-11-20', ini: '08:00', fim: '10:00', status: 'agendada', voos: [] }];
  const v = (await I.lerArquivoVoos(arq(CSV), CSV, db)).voos[0];
  const f = fracaoDentro(v.linha, T1_METADE); assert.ok(f > 0.3 && f < 0.8, `fração ${f}`);
  const c = I.casar(v, db);
  assert.notEqual(c[0] && c[0].confianca, 'alta');
  assert.equal(I.escolhaAutomatica(c), null);
});
test('(2) horário no fuso da fazenda: 03:30 UTC é 23:30 do dia anterior em Cuiabá', async () => {
  const db = banco();
  db.aplicacoes = [{ id: 'n1', talhaoId: 't1', dia: '2026-11-20', ini: '22:00', fim: '23:59', status: 'agendada', voos: [] }];
  const txt = 'Data hora,Latitude,Longitude\n' + [0, 1, 2, 3].map((k) => `2026-11-21T03:3${k}:00Z,-12.539,${-55.7195 + k * 0.001}`).join('\n') + '\n';
  const r = await I.lerArquivoVoos(txt, 'noite.csv', db);
  const c = I.casar(r.voos[0], db);
  assert.equal(c[0].aplicacaoId, 'n1'); assert.equal(c[0].dia, '2026-11-20'); assert.equal(c[0].hm, '23:30'); assert.equal(c[0].confianca, 'alta');
  // a mesma OS numa fazenda de GO (horário de Brasília): já seria dia 21, não bate
  db.talhoes[0].fazendaId = 'f2';
  const c2 = I.casar(r.voos[0], db);
  assert.ok(!c2.length || c2[0].confianca !== 'alta');
});
test('(2) horário sem fuso no arquivo vale o fuso da fazenda', () => {
  const db = banco();
  const v = { idx: 0, ini: I.lerInstante('20/11/2026 08:30'), linha: [[-12.539, -55.719], [-12.539, -55.717]], baterias: [] };
  assert.equal(v.ini.local, '2026-11-20T08:30:00');
  const c = I.casar(v, db);
  assert.equal(c[0].aplicacaoId, 'a1'); assert.equal(c[0].hm, '08:30'); assert.equal(c[0].confianca, 'alta');
});
test('(2) planilha sem trajeto: casa pelo horário e pelo drone escalado (confiança média, confirmar)', async () => {
  const db = banco();
  const r = await I.lerArquivoVoos(arq(XLSX), XLSX, db);
  const c = I.casar(r.voos[0], db);
  assert.equal(c[0].aplicacaoId, 'a1'); assert.equal(c[0].confianca, 'media'); assert.equal(c[0].drone, true);
});

// ------------------------------------------------------------------ (3) mesmo arquivo duas vezes
test('(3) mesmo arquivo duas vezes: aviso de repetido e nada duplicado', async () => {
  const db = banco();
  const ctx = (r) => ({ quem: 'teste', agora: '2026-11-21T10:00:00Z', arquivo: { hash: r.arquivoHash, nome: XLSX, perfil: r.perfil, tipo: r.tipo } });
  const r1 = await I.lerArquivoVoos(arq(XLSX), XLSX, db);
  assert.equal(I.arquivoRepetido(db, r1.arquivoHash), null);
  I.marcarRepetidos(db, r1);
  const g1 = I.gravar(db, r1.voos.map((v) => ({ lido: v, aplicacaoId: 'a1' })), ctx(r1));
  assert.equal(g1.gravados.length, 3);
  assert.equal(db.aplicacoes[0].voos.length, 3);
  const r2 = await I.lerArquivoVoos(arq(XLSX), XLSX, db);
  assert.ok(I.arquivoRepetido(db, r2.arquivoHash), 'avisa que o arquivo já foi importado');
  assert.equal(I.marcarRepetidos(db, r2), 3);
  const g2 = I.gravar(db, r2.voos.map((v) => ({ lido: v, aplicacaoId: 'a1' })), ctx(r2));
  assert.equal(g2.gravados.length, 0); assert.equal(g2.pulados.length, 3);
  assert.equal(db.aplicacoes[0].voos.length, 3, 'nenhum voo duplicado');
  assert.equal(I.cfgImportacao(db).arquivos.filter((x) => x.hash === r1.arquivoHash).length, 1);
});
test('(3) o mesmo voo em outro arquivo (outra exportação) também não duplica', async () => {
  const db = banco(); await lerCsvConfirmado(db);
  const r = await I.lerArquivoVoos(arq(CSV), CSV, db);
  I.gravar(db, [{ lido: r.voos[0], aplicacaoId: 'a1' }], { quem: 't', arquivo: { hash: r.arquivoHash, nome: CSV } });
  const outro = fs.readFileSync(path.join(VOOS, CSV), 'utf8') + '\n';
  const r2 = await I.lerArquivoVoos(outro, 'copia.csv', db);
  assert.notEqual(r2.arquivoHash, r.arquivoHash);
  assert.equal(I.marcarRepetidos(db, r2), 1);
});
test('gravar: voo no formato do app, fuso da fazenda, baterias casadas pela série (P8) e status em andamento', async () => {
  const db = banco();
  const r = await I.lerArquivoVoos(arq(XLSX), XLSX, db);
  let n = 0;
  I.gravar(db, [{ lido: r.voos[0], aplicacaoId: 'a1', confianca: 'media' }], { quem: 't', novoId: () => 'vx' + n++, arquivo: { hash: r.arquivoHash, nome: XLSX, perfil: r.perfil } });
  const a = db.aplicacoes[0], v = a.voos[0];
  assert.equal(v.id, 'vx0'); assert.equal(v.ini, '08:30'); assert.equal(v.fim, '08:38'); assert.equal(v.minutos, 8);
  assert.equal(v.droneId, 'dr1'); assert.equal(v.pilotoId, 'p1'); assert.deepEqual(v.bateriaIds, ['b1']); assert.equal(v.ciclosUsados, 1);
  assert.equal(v.origem, 'importado'); assert.equal(v.arquivoHash, r.arquivoHash);
  assert.equal(a.status, 'andamento'); assert.ok(db.log[0].acao.includes('importou 1 voo'));
});
test('gravar: trajeto grande fica simplificado no estado e o completo volta para a fila', () => {
  const db = banco(), linha = [];
  for (let i = 0; i < 6000; i++) linha.push([-12.539 + (Math.floor(i / 600) * 0.0002), -55.7199 + (i % 600) * 0.000006]);
  const g = I.gravar(db, [{ lido: { idx: 0, ini: null, linha, baterias: [], drone: '', piloto: '' }, aplicacaoId: 'a1' }], { quem: 't', arquivo: { hash: 'h', nome: 'g.kml' } });
  const v = db.aplicacoes[0].voos[0];
  assert.ok(v.linha.length <= I.LIMITE_PONTOS_ESTADO); assert.equal(v.linhaSimplificada, true); assert.equal(v.pontosArquivo, 6000);
  assert.equal(g.gravados[0].linhaCompleta.length, 6000);
});

// ------------------------------------------------------------------ (4) voo editável, com a edição registrada
test('(4) editar voo importado: muda e registra quem, quando, antes e depois', async () => {
  const db = banco();
  const r = await I.lerArquivoVoos(arq(XLSX), XLSX, db);
  I.gravar(db, [{ lido: r.voos[0], aplicacaoId: 'a1' }], { quem: 't', arquivo: { hash: r.arquivoHash, nome: XLSX } });
  const v = db.aplicacoes[0].voos[0];
  const e = I.editarVoo(db, 'a1', v.id, { caldaL: '380,5', ini: '08:31' }, { quem: 'Bruna', agora: '2026-11-21T12:00:00Z', motivo: 'calda do caderno' });
  assert.equal(e.mudou, 2); assert.equal(v.caldaL, 380.5); assert.equal(v.ini, '08:31');
  assert.deepEqual(v.edicoes[0], { em: '2026-11-21T12:00:00Z', por: 'Bruna', motivo: 'calda do caderno', campos: { caldaL: [null, 380.5], ini: ['08:30', '08:31'] } });
  assert.ok(db.log[0].acao.startsWith('editou voo'));
  assert.equal(I.editarVoo(db, 'a1', v.id, { caldaL: '380,5' }, { quem: 'x' }).mudou, 0);
  // mover para outra OS
  I.editarVoo(db, 'a1', v.id, { aplicacaoId: 'a2' }, { quem: 'Bruna' });
  assert.equal(db.aplicacoes[0].voos.length, 0); assert.equal(db.aplicacoes[1].voos[0].id, v.id);
});
test('(4) depois do lacre: motivo obrigatório e a mudança entra nas correções do relatório', async () => {
  const db = banco();
  const r = await I.lerArquivoVoos(arq(XLSX), XLSX, db);
  I.gravar(db, [{ lido: r.voos[0], aplicacaoId: 'a1' }], { quem: 't', arquivo: { hash: r.arquivoHash, nome: XLSX } });
  const a = db.aplicacoes[0], v = a.voos[0]; a.lacre = { hash: 'x' };
  assert.throws(() => I.editarVoo(db, 'a1', v.id, { caldaL: 300 }, { quem: 'B' }), /motivo/);
  I.editarVoo(db, 'a1', v.id, { caldaL: 300 }, { quem: 'B', motivo: 'tanque conferido' });
  assert.equal(a.correcoes.length, 1); assert.equal(a.correcoes[0].para, '300'); assert.equal(a.correcoes[0].motivo, 'tanque conferido');
  assert.throws(() => I.editarVoo(db, 'a1', v.id, { areaHa: 99 }, { quem: 'B', motivo: 'x' }), /maior que o talhão/);
});

// ------------------------------------------------------------------ (5) SHP com 2 partes e 1 buraco
// shapefile escrito aqui mesmo: 1 registro com 3 anéis (gleba A, buraco dentro de A, gleba B separada)
function shpPoligono(aneis) {
  const pts = aneis.flat(), np = aneis.length, conteudo = 44 + np * 4 + pts.length * 16;
  const b = new ArrayBuffer(100 + 8 + conteudo), v = new DataView(b);
  v.setInt32(0, 9994); v.setInt32(24, b.byteLength / 2); v.setInt32(28, 1000, true); v.setInt32(32, 5, true);
  v.setInt32(100, 1); v.setInt32(104, conteudo / 2);
  const r = 108; v.setInt32(r, 5, true); v.setInt32(r + 36, np, true); v.setInt32(r + 40, pts.length, true);
  let k = 0; aneis.forEach((a, i) => { v.setInt32(r + 44 + i * 4, k, true); k += a.length; });
  const p0 = r + 44 + np * 4; pts.forEach(([lon, lat], i) => { v.setFloat64(p0 + i * 16, lon, true); v.setFloat64(p0 + i * 16 + 8, lat, true); });
  return new Uint8Array(b);
}
function dbfUm(nome) {
  const b = new Uint8Array(32 + 32 + 1 + 1 + 20), v = new DataView(b.buffer);
  b[0] = 3; v.setUint32(4, 1, true); v.setUint16(8, 65, true); v.setUint16(10, 21, true);
  b.set(new TextEncoder().encode('NOME'), 32); b[32 + 11] = 67; b[32 + 16] = 20; b[64] = 0x0d;
  b[65] = 0x20; b.set(new TextEncoder().encode(nome.padEnd(20)), 66);
  return b;
}
function zipVarios(arquivos) { // store, vários arquivos
  const partes = [], centrais = []; let off = 0;
  for (const [nome, dados] of arquivos) {
    const z = I.zipUm(nome, dados), L = 30 + nome.length;
    partes.push(z.subarray(0, L + dados.length));
    const c = z.slice(L + dados.length, L + dados.length + 46 + nome.length); new DataView(c.buffer).setUint32(42, off, true); centrais.push(c);
    off += L + dados.length;
  }
  const tamC = centrais.reduce((s, c) => s + c.length, 0), fim = new Uint8Array(22), v = new DataView(fim.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, arquivos.length, true); v.setUint16(10, arquivos.length, true); v.setUint32(12, tamC, true); v.setUint32(16, off, true);
  const out = new Uint8Array(off + tamC + 22); let p = 0; for (const x of [...partes, ...centrais, fim]) { out.set(x, p); p += x.length; }
  return out;
}
// área de referência de um retângulo lat/lon na esfera: R² · Δλ · (sen φ2 − sen φ1), calculada sem a projeção do geo.js
const R = 6371008.8, rad = (g) => g * Math.PI / 180;
const refHa = (lat1, lat2, lon1, lon2) => R * R * Math.abs(rad(lon2 - lon1)) * Math.abs(Math.sin(rad(lat2)) - Math.sin(rad(lat1))) / 1e4;
const ret = (lat1, lat2, lon1, lon2, horario) => { const r = [[lon1, lat1], [lon1, lat2], [lon2, lat2], [lon2, lat1], [lon1, lat1]]; return horario ? r : r.reverse(); };

test('(5) SHP com 2 partes e 1 buraco: área certa (contornos menos buraco)', async () => {
  const A = [-12.55, -12.54, -55.73, -55.72], H = [-12.548, -12.546, -55.728, -55.725], B = [-12.53, -12.525, -55.71, -55.705];
  const shp = shpPoligono([ret(...A, true), ret(...H, false), ret(...B, true)]);
  const zip = zipVarios([['gleba.shp', shp], ['gleba.dbf', dbfUm('Talhao Duplo')]]);
  const r = await lerZip(zip.slice().buffer);
  assert.equal(r.areas.length, 1, 'um registro = uma área com duas glebas');
  const a = r.areas[0];
  assert.equal(a.nome, 'Talhao Duplo');
  assert.equal(a.geom.coords.length, 2, 'duas glebas');
  assert.equal(a.geom.coords.filter((p) => p.length === 2).length, 1, 'um buraco, na gleba certa');
  const ref = refHa(A[0], A[1], A[2], A[3]) - refHa(H[0], H[1], H[2], H[3]) + refHa(B[0], B[1], B[2], B[3]);
  assert.ok(Math.abs(a.areaHa - ref) / ref < 0.003, `área ${a.areaHa} ha, referência ${ref} ha`);
  assert.ok(Math.abs(areaGeomHa(a.geom) - a.areaHa) < 1e-9);
  // o buraco conta como fora do talhão
  assert.equal(fracaoDentro([[-12.547, -55.727], [-12.547, -55.726]], a.geom), 0);
  assert.equal(fracaoDentro([[-12.5275, -55.709], [-12.5275, -55.706]], a.geom), 1);
});
test('(5) anéis com sentido trocado (arquivo mal gravado) dão a mesma área', async () => {
  const A = [-12.55, -12.54, -55.73, -55.72], H = [-12.548, -12.546, -55.728, -55.725];
  const shp = shpPoligono([ret(...A, false), ret(...H, true)]);
  const r = await lerZip(zipVarios([['x.shp', shp]]).slice().buffer);
  const ref = refHa(A[0], A[1], A[2], A[3]) - refHa(H[0], H[1], H[2], H[3]);
  assert.ok(Math.abs(r.areas[0].areaHa - ref) / ref < 0.003);
});

// ------------------------------------------------------------------ ajudas
test('números, datas e durações no formato do Brasil', () => {
  assert.equal(I.numero('1.234,5'), 1234.5); assert.equal(I.numero('7,5'), 7.5); assert.equal(I.numero('10 ha'), 10); assert.equal(I.numero(''), null);
  assert.equal(I.lerInstante('2026-11-20 08:30:12-04:00').utc, '2026-11-20T12:30:12.000Z');
  assert.equal(I.lerInstante('20/11/2026 08:30').local, '2026-11-20T08:30:00');
  assert.equal(I.lerInstante(46346.5).local, '2026-11-20T12:00:00'); // número de data do Excel
  assert.equal(I.lerDuracao('07:41', 'mm:ss'), 7 + 41 / 60); assert.equal(I.lerDuracao('1:02', 'hh:mm'), 62); assert.equal(I.lerDuracao('1:02:30'), 62.5);
  assert.equal(I.lerInstante('31/13/2026'), null);
});
test('mapeador: sugestão pelo nome da coluna (português e inglês)', () => {
  const m = I.sugerirMapa(['Data', 'Hora início', 'Drone', 'Nº de série', 'Piloto', 'Área (ha)', 'Calda (L)', 'Largura faixa']);
  assert.equal(m.data, 'Data'); assert.equal(m.hora, 'Hora início'); assert.equal(m.drone, 'Drone'); assert.equal(m.piloto, 'Piloto');
  assert.equal(m.areaHa, 'Área (ha)'); assert.equal(m.caldaL, 'Calda (L)'); assert.equal(m.largura, 'Largura faixa');
  const db = banco();
  assert.throws(() => I.salvarMapa(db, { marca: '', modelo: 'x', cabecalho: ['a'], colunas: { data: 'a' } }), /marca/);
});
test('GeoJSON com buraco: a área desconta o buraco', async () => {
  const { lerGeojson } = await import('../../../demos/sistemas/hersa/geo.js');
  const A = [-12.55, -12.54, -55.73, -55.72], H = [-12.548, -12.546, -55.728, -55.725];
  const g = { type: 'Feature', properties: { nome: 'T' }, geometry: { type: 'Polygon', coordinates: [ret(...A, false), ret(...H, true)] } };
  const r = lerGeojson(JSON.stringify(g));
  const ref = refHa(A[0], A[1], A[2], A[3]) - refHa(H[0], H[1], H[2], H[3]);
  assert.ok(Math.abs(r.areas[0].areaHa - ref) / ref < 0.003);
});
