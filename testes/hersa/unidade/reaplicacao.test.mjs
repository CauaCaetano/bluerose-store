// Testes do P13: respostas do portal (aceite, contestação → OS filha), prazo com a hora do servidor, link do relatório,
// aviso a vizinhos, validação dos formulários do portal e conferência do lacre (hash + cadeia + Ed25519).
// Rodar: node --test testes/hersa/unidade/reaplicacao.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import * as R from '../../../demos/sistemas/hersa/reaplicacao.js';
import * as OS from '../../../demos/sistemas/hersa/os.js';
import { vazio } from '../../../demos/sistemas/hersa/modelo.js';
import { lacrar } from '../../../demos/sistemas/hersa/lacre.js';
import { canon } from '../../../demos/sistemas/hersa/canon.js';
import * as P from '../../../c/hersa.js';

const TOKEN = 'tokenDoRelatorio_0123456789abcd';
const PUBLICADO = '2026-12-14T22:00:00.000Z'; // 18:00 em Cuiabá
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

// OS concluída em Sorriso/MT, com um talhão encerrado e lacrado (retrato v3), link publicado às 18:00 de Cuiabá
async function cenario() {
  const db = vazio('Voa Baixo');
  db.empresa.tel = '(65) 99999-0000'; db.empresa.marcaCor = '#1E4A2C';
  const { ordem: o } = OS.primeiraOS(db, { empresa: 'Voa Baixo', cliente: 'Sítio Novo', tel: '(65) 98888-0000', municipio: 'Sorriso', uf: 'MT', areaHa: 120, dia: '2026-12-14', precoHa: 95 }, { por: 'Bruna', agora: '2026-12-10T12:00:00.000Z' });
  const t = db.talhoes[0]; t.pol = [[-12.5, -55.7], [-12.5, -55.69], [-12.51, -55.69], [-12.51, -55.7]];
  const a = db.aplicacoes[0];
  Object.assign(a, { status: 'concluida', ini: '07:00', fim: '09:30', iniUTC: '2026-12-14T11:00:00.000Z', fimUTC: '2026-12-14T13:30:00.000Z', areaHa: 118.4,
    voos: [{ id: 'v1', ini: '07:00', fim: '07:20', minutos: 20, caldaL: 40, areaHa: 4, linha: [[-12.501, -55.699], [-12.509, -55.699], [-12.509, -55.698]] }],
    clima: [{ h: '07:00', emUTC: '2026-12-14T11:00:00.000Z', origem: 'medicao', aparelho: 'Kestrel 3000', vento: 6, dir: 90, temp: 24, ur: 70, dt: 3.1, chuva: false },
      { h: '08:00', emUTC: '2026-12-14T12:00:00.000Z', origem: 'previsao', vento: 8, dir: 100, temp: 26, ur: 64, dt: 4, chuva: false }] });
  await lacrar(a, db, { por: 'Rafael', agora: '2026-12-14T13:31:00.000Z' });
  OS.pendenciasCampo(db, o).forEach((p) => OS.liberar(db, o, p.regra, 'RT liberou por telefone', { por: 'Dr. Luiz', agora: '2026-12-13T12:00:00.000Z' }));
  if (o.etapa === 'agendada') OS.mudarEtapa(db, o, 'campo', { por: 'Rafael', agora: '2026-12-14T11:00:00.000Z' });
  OS.mudarEtapa(db, o, 'concluida', { por: 'Rafael', agora: '2026-12-14T13:31:00.000Z' });
  const filaFalsa = { publicados: [], async publicarLink(x) { this.publicados.push(x); return { token: x.token || TOKEN, url: `https://exemplo.test/c/#${x.token || TOKEN}` }; }, revogados: [], async revogarLink(tk) { this.revogados.push(tk); } };
  await R.publicarRelatorio(db, o, filaFalsa, { agora: PUBLICADO });
  return { db, o, a, fila: filaFalsa };
}
const resp = (id, acao, criado, dados, token = TOKEN) => ({ id, token, acao, criado, dados });

test('link do relatório: só o retrato lacrado, prazo pelo cfg.contestacaoH, validade de 180 dias e referência para o servidor', async () => {
  const { db, o, a, fila } = await cenario();
  const l = fila.publicados[0];
  assert.equal(l.tipo, 'hersarelatorio'); assert.equal(l.ref, a.id);
  assert.deepEqual(l.dados.aplicacoes, [a.id]);
  assert.deepEqual(l.dados.itens[0].retrato, a.lacre.retrato, 'vai o retrato que foi lacrado, sem recalcular');
  assert.equal(l.dados.prazo, '2026-12-16T22:00:00.000Z', '48 h depois de publicado');
  assert.equal(l.expira, '2027-06-12T22:00:00.000Z');
  assert.equal(o.portal.token, TOKEN); assert.equal(o.portal.prazo, l.dados.prazo);
  assert.equal(l.dados._empresa.nome, 'Voa Baixo'); assert.equal(l.dados._empresa.cor, '#1E4A2C');
  assert.ok(new TextEncoder().encode(JSON.stringify(l.dados)).byteLength < R.TETO_LINK);
  // o desenho publicado é o do lacre: o portal consegue conferir talhão e trajeto
  assert.deepEqual(await P.conferirMapa(l.dados.itens[0].mapa, a.lacre.retrato), { talhao: true, voos: true });
  // publicar de novo não empurra o prazo
  await R.publicarRelatorio(db, o, fila, { agora: '2026-12-20T00:00:00.000Z' });
  assert.equal(fila.publicados[1].dados.prazo, l.dados.prazo); assert.equal(fila.publicados[1].token, TOKEN);
  // marca da empresa: cor e logo fora do formato não passam
  db.empresa.marcaCor = 'red;background:url(x)'; db.empresa.logoMini = 'javascript:alert(1)';
  const e = R.empresaDoLink(db); assert.equal(e.cor, ''); assert.equal(e.logo, '');
});

test('link revogado: publicar comum recusa; republicar explícito pede a reativação à fila', async () => {
  const { db, o, fila } = await cenario();
  await R.revogarRelatorio(db, o, fila);
  assert.equal(o.portal.revogado, true);
  await assert.rejects(R.publicarRelatorio(db, o, fila, { agora: PUBLICADO }), /revogado/);
  assert.equal(fila.publicados.length, 1);
  await R.publicarRelatorio(db, o, fila, { agora: PUBLICADO, republicar: true });
  assert.equal(fila.publicados[1].reativar, true); assert.equal(fila.publicados[1].token, TOKEN);
  assert.equal(o.portal.revogado, false);
  await R.publicarRelatorio(db, o, fila, { agora: PUBLICADO });
  assert.equal(fila.publicados[2].reativar, undefined, 'link já ativo não pede reativação');
});

test('critério 3: aceite grava com a hora do servidor, no fuso da fazenda; vale o primeiro; resposta repetida não muda nada', async () => {
  const { db, o } = await cenario();
  const r = R.aplicarAceite(db, resp(501, 'aceite', '2026-12-15T13:12:40.000Z', { nome: '  João   da Silva ', doc: '123.456.789-09', hash: 'x', versao: 1 }));
  assert.equal(r.aplicado, true);
  assert.equal(o.portal.aceite.em, '2026-12-15T13:12:40.000Z');
  assert.equal(o.portal.aceite.local, '2026-12-15T09:12', 'hora de Cuiabá');
  assert.equal(o.portal.aceite.fuso, 'America/Cuiaba');
  assert.equal(o.portal.aceite.nome, 'João da Silva'); assert.equal(o.portal.aceite.doc, '12345678909'); assert.equal(o.portal.aceite.hash, '');
  assert.equal(o.portal.aceite.noPrazo, true);
  assert.equal(R.aplicarAceite(db, resp(501, 'aceite', '2026-12-15T13:12:40.000Z', { nome: 'João da Silva' })).motivo, 'repetida');
  assert.equal(R.aplicarAceite(db, resp(502, 'aceite', '2026-12-15T14:00:00.000Z', { nome: 'Outro Nome' })).motivo, 'ja-aceita');
  assert.equal(o.portal.aceite.nome, 'João da Silva');
  assert.throws(() => R.aplicarAceite(db, { id: 503, token: TOKEN, acao: 'aceite', dados: { nome: 'Sem Hora' } }), /hora do servidor/);
  // contestação depois do aceite fica registrada, sem OS filha
  const c = R.aplicarContestacao(db, resp(504, 'contestacao', '2026-12-15T15:00:00.000Z', { nome: 'João da Silva', motivo: 'praga', texto: 'A lagarta continua viva.' }));
  assert.equal(c.criada, false); assert.equal(c.aposAceite, true); assert.equal(o.etapa, 'concluida');
});

test('critério 4: contestação no prazo abre a OS filha de reaplicação ligada à original, uma única vez', async () => {
  const { db, o } = await cenario();
  const antes = db.ordens.length;
  const r = R.aplicarContestacao(db, resp(601, 'contestacao', '2026-12-15T18:00:00.000Z', { nome: 'João da Silva', motivo: 'chuva', horas: '2,5', texto: 'Choveu forte logo depois.\n<img src=x onerror=alert(1)>' }));
  assert.equal(r.criada, true);
  const f = r.filha;
  assert.equal(f.id, 'os-rea-601'); assert.equal(f.origem, 'reaplicacao'); assert.equal(f.paiId, o.id);
  assert.equal(f.etapa, 'pedido'); assert.equal(f.clienteId, o.clienteId); assert.deepEqual(f.talhaoIds, o.talhaoIds);
  assert.equal(f.reaplicacao.motivo, 'chuva'); assert.equal(f.reaplicacao.horas, 2.5); assert.equal(f.reaplicacao.cobravel, null);
  assert.equal(f.etapas[0].por, R.POR_PORTAL); assert.equal(f.etapas[0].em, '2026-12-15T18:00:00.000Z', 'hora do servidor, não do aparelho');
  assert.equal(o.etapa, 'contestada'); assert.equal(o.contestacao.filhaId, f.id); assert.deepEqual(o.filhaIds, [f.id]);
  assert.equal(o.contestacao.local, '2026-12-15T14:00'); assert.equal(o.contestacao.noPrazo, true);
  assert.equal(typeof o.contestacao.texto, 'string', 'o texto do produtor fica como texto; a tela passa por esc()');
  assert.equal(db.ordens.length, antes + 1);
  // a mesma resposta de novo (outro aparelho, novo sincronismo) não cria outra filha
  const de_novo = R.aplicarContestacao(db, resp(601, 'contestacao', '2026-12-15T18:00:00.000Z', { nome: 'João da Silva', motivo: 'chuva', texto: 'Choveu forte logo depois.' }));
  assert.equal(de_novo.criada, false); assert.equal(db.ordens.length, antes + 1);
  // segunda contestação da mesma OS vira complemento
  const outra = R.aplicarContestacao(db, resp(602, 'contestacao', '2026-12-15T19:00:00.000Z', { nome: 'João da Silva', motivo: 'cobertura', texto: 'E ficou faixa sem aplicar.' }));
  assert.equal(outra.criada, false); assert.equal(o.contestacao.extras.length, 1); assert.equal(db.ordens.length, antes + 1);
  // aceite depois da contestação não vale
  assert.equal(R.aplicarAceite(db, resp(603, 'aceite', '2026-12-15T20:00:00.000Z', { nome: 'João da Silva' })).motivo, 'ja-contestada');
  // o link republicado conta ao produtor o que ficou registrado
  const l = R.dadosRelatorio(db, o, {});
  assert.deepEqual(l.dados.resposta, { tipo: 'contestacao', em: '2026-12-15T18:00:00.000Z', nome: 'João da Silva', motivo: 'chuva', noPrazo: true, reaplicacao: f.num });
});

test('prazo: quem decide é a hora do servidor; fora do prazo registra e não abre filha; a empresa pode abrir depois', async () => {
  const { db, o } = await cenario();
  assert.equal(R.prazoContestacao(db, o).ate, '2026-12-16T22:00:00.000Z');
  assert.equal(R.prazoContestacao(db, o).local, '2026-12-16T18:00');
  assert.equal(R.dentroDoPrazo(db, o, '2026-12-16T22:00:00.000Z'), true);
  assert.equal(R.dentroDoPrazo(db, o, '2026-12-16T22:00:01.000Z'), false);
  const antes = db.ordens.length;
  const r = R.aplicarContestacao(db, resp(701, 'contestacao', '2026-12-17T10:00:00.000Z', { nome: 'João da Silva', motivo: 'praga', texto: 'Praga viva no talhão.' }));
  assert.equal(r.criada, false); assert.equal(r.foraDoPrazo, true); assert.equal(o.etapa, 'concluida'); assert.equal(db.ordens.length, antes);
  assert.equal(o.contestacao.noPrazo, false);
  const m = R.abrirReaplicacao(db, o, { motivo: 'praga' }, { por: 'Bruna', agora: '2026-12-18T12:00:00.000Z' });
  assert.equal(m.filha.paiId, o.id); assert.equal(m.filha.origem, 'reaplicacao'); assert.equal(o.etapa, 'contestada'); assert.equal(o.contestacao.filhaId, m.filha.id);
  assert.throws(() => R.abrirReaplicacao(db, o, { motivo: 'praga' }, { por: 'Bruna' }), /já tem uma reaplicação/);
});

test('registro interno de reaplicação e resposta de link desconhecido', async () => {
  const { db, o } = await cenario();
  assert.throws(() => R.abrirReaplicacao(db, o, { motivo: 'qualquer' }, { por: 'Bruna' }), /Escolha o motivo/);
  assert.throws(() => R.abrirReaplicacao(db, o, { motivo: 'outro', texto: 'x' }, { por: 'Bruna' }), /Descreva o motivo/);
  const r = R.abrirReaplicacao(db, o, { motivo: 'vizinho', texto: 'Vizinho reclamou de deriva na cerca.' }, { por: 'Bruna', agora: '2026-12-15T12:00:00.000Z' });
  assert.equal(r.filha.paiId, o.id); assert.equal(o.contestacao.origem, 'interno'); assert.equal(o.etapa, 'contestada');
  // token que não é de nenhuma OS: a referência escrita pelo produtor não vale para achar a OS de outro cliente
  const novo = '2026-12-15T12:00:00.000Z';
  assert.throws(() => R.aplicarContestacao(db, resp(801, 'contestacao', novo, { ref: db.aplicacoes[0].id, motivo: 'chuva', texto: 'tentativa' }, 'outroTokenQualquer_0123456789'), { agora: Date.parse(novo) + 3600e3 }), /ainda não chegou/);
  const velho = R.aplicarContestacao(db, resp(801, 'contestacao', novo, { motivo: 'chuva', texto: 'tentativa' }, 'outroTokenQualquer_0123456789'), { agora: Date.parse(novo) + 5 * 864e5 });
  assert.equal(velho.ordem, null); assert.equal(velho.criada, false);
});

test('chuva: medição e reanálise separadas e rotuladas; a regra da empresa só sugere', async () => {
  const { db, o } = await cenario();
  const ch = R.chuvaRegistrada(db, o, { reanalise: [{ emUTC: '2026-12-14T15:00:00.000Z', chuva: 0 }, { emUTC: '2026-12-14T16:00:00.000Z', chuva: 4.2 }, { emUTC: '2026-12-16T16:00:00.000Z', chuva: 9 }] });
  assert.equal(ch.fimUTC, '2026-12-14T13:30:00.000Z'); assert.equal(ch.chuvaMedida, false); assert.equal(ch.mmReanalise, 4.2); assert.equal(ch.horasAteChuva, 2.5);
  assert.match(ch.textos[0], /medição em campo/); assert.match(ch.textos[1], /reanálise do modelo, não é medição/);
  assert.ok(!ch.textos.join(' ').includes('medido'));
  assert.equal(R.sugestaoCobranca(db, o, { motivo: 'chuva', horas: 2 }).cobravel, null, 'sem regra da empresa, não sugere');
  db.cfg.chuvaReaplicacaoH = 3;
  assert.equal(R.sugestaoCobranca(db, o, { motivo: 'chuva', horas: 2 }).cobravel, false);
  assert.equal(R.sugestaoCobranca(db, o, { motivo: 'chuva', horas: 6 }).cobravel, true);
  assert.equal(R.sugestaoCobranca(db, o, { motivo: 'chuva', horas: 6 }, ch).cobravel, false, 'com reanálise, vale a hora da reanálise (2,5 h)');
  assert.equal(R.sugestaoCobranca(db, o, { motivo: 'praga' }).cobravel, null);
  const { filha } = R.abrirReaplicacao(db, o, { motivo: 'chuva', horas: 2 }, { por: 'Bruna', agora: '2026-12-15T12:00:00.000Z' });
  assert.equal(filha.reaplicacao.sugestao.cobravel, false);
  R.decidirCobranca(db, filha, false, { por: 'Bruna', agora: '2026-12-15T12:10:00.000Z', motivo: 'cláusula 7' });
  assert.equal(filha.reaplicacao.cobravel, false); assert.equal(filha.reaplicacao.decisao.por, 'Bruna');
});

test('F29 aviso a vizinho: gera link sem a referência da aplicação e registra aberto/recebido com a hora do servidor', async () => {
  const { db, a, fila } = await cenario();
  const viz = { id: 'vz1', nome: 'Seu Antônio', tel: '(65) 97777-0000' };
  const av = await R.publicarAvisoVizinho(db, a, viz, fila, { agora: '2026-12-13T12:00:00.000Z', token: 'tokenDoVizinho_0123456789abcdef' });
  const l = fila.publicados.at(-1);
  assert.equal(l.tipo, 'hersavizinho');
  assert.notEqual(l.ref, a.id); assert.ok(!JSON.stringify(l.dados).includes('retrato'), 'o vizinho não recebe o relatório do produtor');
  assert.equal(l.dados.aplicacoes, undefined);
  assert.equal(av.estado, 'gerado'); assert.match(R.rotuloAviso(av, 'America/Cuiaba'), /link gerado, ainda não aberto/);
  assert.match(R.rotuloAviso({ vizinhoId: 'x', via: 'WhatsApp' }), /sem confirmação de leitura/);
  R.aplicarRespostaVizinho(db, resp(901, 'abriu', '2026-12-13T14:00:00.000Z', {}, av.token));
  assert.match(R.rotuloAviso(a.avisos.at(-1), 'America/Cuiaba'), /link aberto em 13\/12\/2026 às 10:00, sem confirmação/);
  const r = R.aplicarRespostaVizinho(db, resp(902, 'recebi', '2026-12-13T15:30:00.000Z', { nome: 'Antônio <b>' }, av.token));
  assert.equal(r.aplicado, true); assert.equal(a.avisos.at(-1).recebidoEm, '2026-12-13T15:30:00.000Z'); assert.equal(a.avisos.at(-1).recebidoPor, 'Antônio <b>');
  assert.equal(R.aplicarRespostaVizinho(db, resp(903, 'recebi', '2026-12-13T16:00:00.000Z', {}, 'tokenQueNaoExiste_0123456789')).aplicado, false);
});

test('critério 4 no sincronismo: ligarPortal recebe a resposta da fila, cria a filha, grava e republica; se não gravar, desfaz', async () => {
  const { db, o, fila } = await cenario();
  const ouv = {}; let salvou = 0, ok = true; const log = [];
  Object.assign(fila, { ao: (tipo, f) => { ouv[tipo] = f; } });
  assert.equal(R.ligarPortal({ db: () => db, salvar: () => { salvou++; return ok; }, registrar: (x) => log.push(x), toast: () => {}, fila }), true);
  assert.deepEqual(Object.keys(ouv).sort(), ['aceite', 'contestacao', 'resposta']);
  ok = false; const antes = db.ordens.length;
  assert.throws(() => ouv.contestacao(resp(1001, 'contestacao', '2026-12-15T18:00:00.000Z', { nome: 'João da Silva', motivo: 'cobertura', texto: 'Faixa sem aplicar.' })), /Não deu para guardar/);
  assert.equal(db.ordens.length, antes, 'desfez'); assert.equal(db.ordens.find((x) => x.id === o.id).etapa, 'concluida');
  ok = true;
  ouv.contestacao(resp(1001, 'contestacao', '2026-12-15T18:00:00.000Z', { nome: 'João da Silva', motivo: 'cobertura', texto: 'Faixa sem aplicar.' }));
  const pai = db.ordens.find((x) => x.id === o.id), filha = db.ordens.find((x) => x.id === 'os-rea-1001');
  assert.ok(filha); assert.equal(filha.paiId, pai.id); assert.equal(pai.etapa, 'contestada');
  assert.match(log.at(-1), /abriu a reaplicação/);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fila.publicados.at(-1).dados.resposta.tipo, 'contestacao', 'link republicado com a resposta');
  ouv.resposta(resp(1002, 'abriu', '2026-12-15T17:00:00.000Z', {}));
  assert.equal(db.ordens.find((x) => x.id === o.id).portal.abertoEm, '2026-12-15T17:00:00.000Z');
  assert.throws(() => ouv.resposta(resp(1003, 'pedido', '2026-12-15T17:00:00.000Z', {})), /pedidos ainda não ligou/);
  assert.deepEqual(ouv.resposta(resp(1004, 'coisa_nova', '2026-12-15T17:00:00.000Z', {})), { mudou: false });
});

// ---------------------------------------------------------------- portal (c/hersa.js): funções sem DOM
test('critério 6: o pedido recusa campo isca preenchido e texto acima do limite; o que passa sai limpo', () => {
  const bom = { nome: 'Maria Souza', tel: '(65) 99999-0000', municipio: 'Sorriso', uf: 'mt', cultura: 'Soja', area: '1.250,5', alvo: 'Ferrugem', data: '2026-12-20', obs: 'Porteira azul', site: '' };
  const v = P.validarPedido(bom, '2026-12-15');
  assert.equal(v.ok, true);
  assert.deepEqual(v.dados, { nome: 'Maria Souza', tel: '65999990000', municipio: 'Sorriso', uf: 'MT', cultura: 'Soja', area: 1250.5, alvo: 'Ferrugem', data: '2026-12-20', obs: 'Porteira azul', ponto: null });
  const robo = P.validarPedido({ ...bom, site: 'http://spam.example' }, '2026-12-15');
  assert.equal(robo.ok, false); assert.equal(robo.isca, true); assert.equal(robo.dados, null);
  const longo = P.validarPedido({ ...bom, obs: 'a'.repeat(P.LIMITES.obs + 1) }, '2026-12-15');
  assert.equal(longo.ok, false); assert.match(longo.erros.obs, /501 letras\. O limite é 500/);
  assert.equal(P.validarPedido({ ...bom, nome: 'n'.repeat(121) }).ok, false);
  const ruim = P.validarPedido({ nome: 'A', tel: '123', municipio: '', uf: 'XX', area: 'muito', data: '2026-12-01' }, '2026-12-15');
  assert.deepEqual(Object.keys(ruim.erros).sort(), ['area', 'data', 'municipio', 'nome', 'tel', 'uf']);
  const p = P.validarPedido({ ...bom, ponto: { lat: -12.123456789, lon: -55.5 }, nome: 'Maria\u0000 \u202eSouza', alvo: { x: 1 } }, '2026-12-15');
  assert.deepEqual(p.dados.ponto, { lat: -12.123457, lon: -55.5 }); assert.equal(p.dados.nome, 'Maria Souza'); assert.equal(p.dados.alvo, '');
  assert.equal(P.validarPedido({ ...bom, ponto: { lat: 200, lon: 0 } }).dados.ponto, null);
});

test('aceite e contestação no portal: validação, isca e limite de texto', () => {
  assert.equal(P.validarResposta('aceite', { nome: 'João da Silva', doc: '', texto: '' }).ok, true);
  assert.equal(P.validarResposta('aceite', { nome: 'João', doc: '123' }).ok, false);
  assert.equal(P.validarResposta('aceite', { nome: 'João da Silva', site: 'x' }).isca, true);
  const c = P.validarResposta('contestacao', { nome: 'João da Silva', motivo: 'chuva', horas: '2,5', texto: 'Choveu forte duas horas depois.' });
  assert.equal(c.ok, true); assert.equal(c.dados.horas, 2.5); assert.equal(c.dados.motivo, 'chuva');
  assert.deepEqual(Object.keys(P.validarResposta('contestacao', { nome: 'João da Silva', motivo: 'inventado', texto: 'curto' }).erros).sort(), ['motivo', 'texto']);
  assert.match(P.validarResposta('contestacao', { nome: 'João da Silva', motivo: 'praga', texto: 'x'.repeat(1001) }).erros.texto, /1001 letras/);
  assert.equal(P.esc('<img src=x onerror="a">&\''), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
  assert.equal(P.t({ toString: () => '<b>' }), '', 'objeto não vira texto');
});

test('prazo no portal: publicado + horas, ou o prazo que a empresa publicou', () => {
  const d = { publicadoEm: PUBLICADO, contestacaoH: 48 };
  assert.equal(P.prazoDe(d, Date.parse('2026-12-16T21:59:00Z')).vencido, false);
  assert.equal(P.prazoDe(d, Date.parse('2026-12-16T22:01:00Z')).vencido, true);
  assert.equal(P.prazoDe({ ...d, prazo: '2026-12-15T00:00:00Z' }, Date.parse('2026-12-15T00:00:01Z')).vencido, true);
  assert.equal(P.prazoDe({ publicadoEm: PUBLICADO, contestacaoH: 'x' }, 0).horas, 48);
  assert.equal(P.quando('2026-12-14T22:42:00.000Z', 'America/Cuiaba'), '14/12/2026 às 18:42 (horário de Cuiabá)');
});

// registro do servidor feito aqui com uma chave de teste, do mesmo jeito que a função hersa-lacre faz
function servidor() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const chaves = { atual: 'teste-1', chaves: [{ chave_id: 'teste-1', alg: 'Ed25519', publica: publicKey.export({ format: 'jwk' }).x }] };
  const registrar = (retrato, extra = {}) => {
    const l = { id: 1, espaco: '11111111-2222-3333-4444-555555555555', tipo: 'aplicacao', ref: retrato.ref, versao: 1, hash: sha(canon(retrato)), retrato, anexos: [], anterior: null, recebido: '2026-12-14T22:42:00.123Z', chave_id: 'teste-1', lacrado_aparelho: '2026-12-14T13:31:00.000Z', motivo: null, ...extra };
    l.cadeia = sha((l.anterior || '') + l.hash + l.recebido);
    l.assinatura = sign(null, Buffer.from(canon({ v: 3, espaco: l.espaco, tipo: l.tipo, ref: l.ref, versao: l.versao, hash: l.hash, anexos: sha(canon(l.anexos)), anterior: l.anterior, recebido: l.recebido, cadeia: l.cadeia, chave_id: l.chave_id }), 'utf8'), privateKey).toString('base64url');
    return l;
  };
  return { chaves, registrar };
}

test('critério 2: retrato adulterado no link dá "diferente"; igual dá "confere"; sem registro dá "sem-registro"', async () => {
  const { a } = await cenario(), { chaves, registrar } = servidor();
  const retrato = a.lacre.retrato, reg = registrar(retrato);
  const ok = await P.conferirItem({ ref: a.id, retrato }, [reg], chaves);
  assert.equal(ok.estado, 'confere'); assert.deepEqual(ok.conferencia, { hash: true, cadeia: true, chaveConhecida: true, assinatura: true });
  assert.equal(ok.hashPublicado, a.lacre.hash, 'o hash do portal é o mesmo do lacre do app');
  // a empresa muda a área no que publicou
  const mexido = JSON.parse(JSON.stringify(retrato)); mexido.proprios.areaHa = 150;
  const dif = await P.conferirItem({ ref: a.id, retrato: mexido }, [reg], chaves);
  assert.equal(dif.estado, 'diferente'); assert.equal(dif.registro.versao, 1); assert.equal(dif.versaoPublicada, null);
  assert.equal((await P.conferirItem({ ref: a.id, retrato }, [], chaves)).estado, 'sem-registro');
  assert.equal((await P.conferirItem({ ref: a.id, retrato }, [registrar({ ...retrato, ref: 'outra' })], chaves)).estado, 'sem-registro', 'registro de outra aplicação não serve');
  // correção registrada (versão 2): o link antigo passa a mostrar "veja a versão 2"
  const v2 = registrar(mexido, { versao: 2, anterior: reg.cadeia, motivo: 'área medida de novo' });
  const antigo = await P.conferirItem({ ref: a.id, retrato }, [v2, reg], chaves);
  assert.equal(antigo.estado, 'diferente'); assert.equal(antigo.registro.versao, 2); assert.equal(antigo.versaoPublicada, 1);
});

test('assinatura Ed25519: registro forjado, chave desconhecida e cadeia quebrada não passam', async () => {
  const { a } = await cenario(), { chaves, registrar } = servidor(), retrato = a.lacre.retrato, reg = registrar(retrato);
  // alguém troca o retrato E o hash na resposta (sem a chave privada, não consegue assinar)
  const mexido = JSON.parse(JSON.stringify(retrato)); mexido.proprios.areaHa = 150;
  const forjado = { ...reg, retrato: mexido, hash: sha(canon(mexido)) }; forjado.cadeia = sha(forjado.hash + forjado.recebido);
  const f = await P.conferirItem({ ref: a.id, retrato: mexido }, [forjado], chaves);
  assert.equal(f.estado, 'invalido'); assert.equal(f.conferencia.assinatura, false);
  assert.equal((await P.conferirItem({ ref: a.id, retrato }, [{ ...reg, recebido: '2026-12-10T00:00:00.000Z' }], chaves)).estado, 'invalido', 'hora de recebimento trocada');
  assert.equal((await P.conferirItem({ ref: a.id, retrato }, [{ ...reg, espaco: '99999999-2222-3333-4444-555555555555' }], chaves)).estado, 'invalido', 'registro de outra empresa');
  assert.equal((await P.conferirItem({ ref: a.id, retrato }, [reg], servidor().chaves)).estado, 'invalido', 'assinado por outra chave');
  assert.equal((await P.conferirItem({ ref: a.id, retrato }, [reg], { chaves: [] })).estado, 'invalido', 'chave desconhecida');
  const semChave = await P.conferirItem({ ref: a.id, retrato }, [reg], null);
  assert.equal(semChave.estado, 'confere'); assert.equal(semChave.conferencia.assinatura, null, 'sem a chave pública: confere o código e avisa que a assinatura não foi conferida');
  assert.equal((await P.conferirRegistro({ ...reg, assinatura: '!!!' }, chaves)).assinatura, false);
  // a chave publicada de verdade tem o formato que o portal espera
  const { readFileSync } = await import('node:fs');
  const real = JSON.parse(readFileSync(new URL('../../../demos/sistemas/hersa/lacre-chave.json', import.meta.url), 'utf8'));
  assert.ok(real.chaves.every((k) => k.alg === 'Ed25519' && Buffer.from(k.publica, 'base64url').length === 32));
});
