// node --test testes/hersa/unidade/relatorios.test.mjs · relatório e dossiê em PDF, relatório MAPA do mês, fechamento com lacre
// 'mapa_mes' (aceito pela Edge Function hersa-lacre) e exportação completa com ida e volta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import * as P from '../../../demos/sistemas/hersa/pdf.js';
import * as R from '../../../demos/sistemas/hersa/relatorios.js';
import { exemplo } from '../../../demos/sistemas/hersa/dados.js';
import { lacrar } from '../../../demos/sistemas/hersa/lacre.js';
import { canon } from '../../../demos/sistemas/hersa/canon.js';
import * as S from '../../../supabase/hersa/funcoes/hersa-lacre/nucleo.js';

const require = createRequire(import.meta.url);
P.usarJsPDF(require(fileURLToPath(new URL('../../../demos/sistemas/hersa/vendor/jspdf.umd.min.js', import.meta.url))));
const texto = (r) => P.textoDoPdf(r.bytes, zlib.inflateSync);
const tem = (t, s) => t.includes(P.limpo(s));

async function banco() {
  const db = exemplo();
  for (const a of db.aplicacoes.filter((x) => x.lacrar)) { await lacrar(a, db, { por: 'teste', areaHa: R.areaDe(db, a) }); delete a.lacrar; }
  return db;
}
const LINK = { url: 'https://bluerose-store.com/c/#AbCdEfGhIjKlMnOpQrStUv', demo: false };

test('relatório da aplicação: marca, mapa, origem do clima, QR com o link e sem chamar previsão de medição', async () => {
  const db = await banco(), a = db.aplicacoes.find((x) => x.id === 'a1');
  const r = await R.pdfRelatorio(db, a, { link: LINK }), t = texto(r);
  assert.ok(r.blob.type === 'application/pdf' && r.paginas >= 2);
  for (const s of [db.empresa.nome, 'Relatório da aplicação', 'Mapa da aplicação', 'Trajeto', 'previsão do modelo', 'Código do registro', 'Sem medição em campo registrada']) assert.ok(tem(t, s), `faltou "${s}"`);
  assert.doesNotMatch(t, /medido|medi\x87\x8bo do modelo/i);
  assert.ok(Buffer.from(r.bytes).toString('latin1').includes(`/URI (${LINK.url})`), 'QR/link abre o portal');
  assert.ok(!tem(t, 'segue em anexo'));
});

test('dossiê: três origens do clima, cada uma rotulada, distâncias até o trajeto e aviso de que não é laudo', async () => {
  const db = await banco(), a = db.aplicacoes.find((x) => x.id === 'a1');
  a.clima.push({ ...a.clima[0], origem: 'medicao', aparelho: 'Kestrel 3000', vento: 7, h: '14:10' });
  const reanalise = { baixadaEm: '2026-12-15T20:00:00Z', horas: [{ h: '15:00', vento: 9, rajada: 12, dir: 50, temp: 29, ur: 61, dt: 5.6 }] };
  const t = texto(await R.pdfDossie(db, a, { link: LINK, reanalise }));
  for (const s of ['Medição em campo', 'Previsão do modelo', 'Reanálise do modelo', 'Até o trajeto', 'não substitui laudo', 'link de aviso gerado em', 'Como conferir']) assert.ok(tem(t, s), `faltou "${s}"`);
  const g = R.climaPorOrigem(a, reanalise);
  assert.equal(g.medicao.length, 1); assert.ok(g.previsao.length > 5); assert.equal(g.reanalise.length, 1);
  // sem reanálise baixada: o bloco diz que não há, sem inventar
  const t2 = texto(await R.pdfDossie(db, a, {}));
  assert.ok(tem(t2, 'Reanálise do modelo: não baixada'));
});

test('mês sem voo: planilha, CSV e PDF dizem NENHUMA ATIVIDADE REALIZADA', async () => {
  const db = await banco(), mes = '2026-02';
  const v = R.validarMes(db, mes);
  assert.equal(v.semAtividade, true); assert.equal(v.ok, true);
  assert.match(R.csvMapa(db, mes), /NENHUMA ATIVIDADE REALIZADA/);
  assert.equal(R.tabelasMapa(db, mes).abas[0].linhas[1][0], R.NENHUMA);
  assert.ok(tem(texto(await R.pdfMapaMes(db, mes)), 'NENHUMA ATIVIDADE REALIZADA'));
  assert.ok((await R.planilhaMapa(db, mes).arrayBuffer()).byteLength > 500);
});

test('validação aponta cada campo que falta em cada aplicação, e o complemento resolve', async () => {
  const db = await banco(), mes = db.aplicacoes.find((x) => x.id === 'h1').dia.slice(0, 7);
  const v = R.validarMes(db, mes);
  assert.ok(!v.ok && v.aplicacoes.length > 1);
  const h5 = R.linhaMapa(db, db.aplicacoes.find((x) => x.id === 'h5'));
  for (const x of v.aplicacoes) for (const p of x.pendencias) { assert.ok(R.COLUNAS_MAPA.some((c) => c.chave === p.chave) || p.chave === 'lacre'); assert.ok(p.motivo.length > 10); }
  assert.ok(h5.pendencias.some((p) => p.chave === 'altura'), 'h5 sem altura de voo');
  assert.ok(h5.avisos.some((p) => p.chave === 'climaMedicao') && !h5.pendencias.some((p) => p.chave === 'climaMedicao'), 'previsão não conta como medição (recomendado, não trava)');
  // sem SISANT no drone: a aeronave vira pendência
  const d0 = db.drones[0]; const sis = JSON.stringify(d0); delete d0.sisant; if (d0.docs) d0.docs = (d0.docs || []).filter((x) => x.tipo !== 'sisant');
  const semSis = R.linhaMapa(db, db.aplicacoes.find((x) => x.id === 'a1'));
  Object.assign(d0, JSON.parse(sis));
  assert.ok(semSis.pendencias.some((p) => p.chave === 'aeronave'));
  // completa tudo o que dá para completar e o mês fica pronto
  for (const x of v.aplicacoes) { const a = x.a; a.complementos = {}; x.pendencias.forEach((p) => { a.complementos[p.chave] = { valor: p.chave === 'altura' ? '3' : 'informado', em: '2026-12-15T12:00:00Z', por: 'teste' }; }); }
  const v2 = R.validarMes(db, mes);
  assert.equal(v2.pendencias, 0, JSON.stringify(v2.aplicacoes.map((x) => x.pendencias)));
  assert.match(R.linhaMapa(db, v.aplicacoes[0].a).valores.altura || R.linhaMapa(db, v.aplicacoes[0].a).valores.climaMedicao, /informado depois/);
});

test('fechar o mês: pede protocolo, lacra, o servidor hersa-lacre aceita (mapa_mes) e o recibo volta', async () => {
  const db = await banco(), mes = '2026-02', fila = { itens: [], enfileirar(x) { this.itens.push(x); } };
  await assert.rejects(R.fecharMes(db, mes, { fila }), /protocolo/);
  const reg = await R.fecharMes(db, mes, { protocoloSei: '21000.000001/2027-01', por: 'Dono', agora: Date.parse('2027-03-05T12:00:00Z'), fila });
  assert.equal(reg.status, 'fechado'); assert.equal(reg.semAtividade, true); assert.equal(fila.itens.length, 1);
  const item = fila.itens[0];
  assert.equal(item.tipo, 'lacre'); assert.equal(item.dados.tipo, 'mapa_mes'); assert.equal(item.dados.ref, mes);
  assert.equal(item.dados.hashAparelho, await S.sha256(S.canon(item.dados.retrato)), 'hash igual nos dois lados');
  // servidor de verdade (lógica da Edge Function) com banco simulado
  const espaco = '11111111-1111-4111-8111-111111111111', usuario = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', linhas = [];
  const chave = await S.importarChave(await S.gerarChave(new Date('2027-01-01T00:00:00Z')));
  const bdb = {
    estado: async ({ tipo, ref, hash }) => { const ex = linhas.find((l) => l.tipo === tipo && l.ref === ref && l.hash === hash); if (ex) return { ok: true, existente: ex }; return { ok: true, versao: 1 + linhas.filter((l) => l.tipo === tipo && l.ref === ref).length, anterior: linhas.length ? linhas[linhas.length - 1].cadeia : null }; },
    gravar: async (l) => { linhas.push({ ...l, id: linhas.length + 1 }); return { ok: true, id: linhas.length }; },
  };
  const resp = await S.lacrar({ espaco, ...item.dados }, { usuario, agora: () => Date.parse('2027-03-05T12:00:05Z'), chave, db: bdb, arquivo: async () => null });
  assert.equal(resp.status, 200, JSON.stringify(resp.corpo));
  assert.equal(linhas[0].tipo, 'mapa_mes');
  assert.ok(R.registrarServidorMes(db, { lacreTipo: 'mapa_mes', ref: mes, hash: item.dados.hashAparelho, servidor: resp.corpo }));
  assert.ok(db.mapaMeses[mes].lacre.servidor.assinatura);
  // corrigir exige motivo e vira versão 2, com o lacre anterior guardado
  await assert.rejects(R.fecharMes(db, mes, { protocoloSei: 'x', fila }), /motivo/);
  const v2 = await R.fecharMes(db, mes, { protocoloSei: '21000.000002/2027-01', motivo: 'protocolo corrigido', fila });
  assert.equal(v2.lacre.versao, 2); assert.equal(v2.anteriores.length, 1); assert.equal(fila.itens[1].dados.versao, 2);
});

test('mês com pendência não fecha', async () => {
  const db = await banco(), mes = db.aplicacoes.find((x) => x.id === 'h1').dia.slice(0, 7);
  await assert.rejects(R.fecharMes(db, mes, { protocoloSei: '1', fila: { enfileirar() {} } }), /pendência/);
});

test('lembretes do dia 5, 10 e 15 e prazo', async () => {
  const db = await banco(); delete db.demo; // conta de verdade: na demonstração o vencido vira "exemplo"
  assert.equal(R.prazoMes('2026-11'), '2026-12-15');
  assert.deepEqual(R.lembretesMapa(db, '2026-12-04'), []);
  assert.equal(R.lembretesMapa(db, '2026-12-05')[0].nivel, 'aviso');
  assert.equal(R.lembretesMapa(db, '2026-12-15')[0].nivel, 'hoje');
  assert.equal(R.lembretesMapa(db, '2026-12-20')[0].nivel, 'atrasado');
});

test('exportação completa: zip com cópia, planilhas, mapas e trajetos; volta ao mesmo estado', async () => {
  const db = await banco();
  db.empresa.logoMini = 'data:image/png;base64,iVBORw0KGgo=';
  const trajetos = { 'v-extra': [[-18.1, -47.9], [-18.2, -47.8]] };
  const ex = await R.exportarTudo(db, { trajetos, anexos: [{ caminho: 'hersa/anexos/receita.pdf', bytes: new Uint8Array([37, 80, 68, 70]) }], agora: Date.parse('2026-12-15T15:00:00Z') });
  for (const n of ['LEIAME.txt', 'hersa-copia.json', 'planilhas/aplicacoes.csv', 'planilhas/clima.csv', 'hersa-dados.xlsx', 'mapas/talhoes.kml', 'mapas/talhoes.geojson', 'mapas/trajetos.kml', 'trajetos/v-extra.json', 'anexos/receita.pdf']) assert.ok(ex.arquivos.includes(n), `faltou ${n}`);
  assert.ok(ex.arquivos.some((n) => /talhoes-shp\/.*\.shp$/.test(n)));
  const volta = await R.lerExportacao(await ex.blob.arrayBuffer());
  assert.equal(volta.ok, true, JSON.stringify(volta.erros));
  assert.equal(canon(volta.db), canon(R.migrar(JSON.parse(JSON.stringify(db)))), 'mesmo estado depois de ida e volta');
  assert.deepEqual(volta.trajetos, [{ vooId: 'v-extra', linha: trajetos['v-extra'] }]);
  assert.equal(volta.anexos[0].nome, 'receita.pdf');
  // .json puro também volta
  assert.equal((await R.lerExportacao(JSON.stringify(db))).ok, true);
  assert.equal((await R.lerExportacao(new Uint8Array([1, 2, 3]).buffer)).ok, false);
});
