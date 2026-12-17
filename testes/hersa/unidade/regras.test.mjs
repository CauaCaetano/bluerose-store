// node --test testes/hersa/unidade/regras.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avaliar, liberar, REGRAS, htmlItens, ventoNaDirecao, MOTIVO_MIN } from '../../../demos/sistemas/hersa/regras.js';
import { migrar, vazio } from '../../../demos/sistemas/hersa/modelo.js';
import { propriosV3 } from '../../../demos/sistemas/hersa/lacre.js';
import { projetor } from '../../../demos/sistemas/hersa/geo.js';

const HOJE = '2026-12-15';
const REF = [-17.99, -47.79];
const pr = projetor(REF);
const m = (x, y) => pr.g([x, y]); // metros a leste (x) e ao norte (y) do centro do talhão
const TALHAO = [m(-200, -200), m(200, -200), m(200, 200), m(-200, 200)];

// empresa em ordem: nenhuma trava, nenhum aviso
function base() {
  const db = vazio('Teste Drones');
  db.empresa.regMapa = 'GO-1';
  db.docs = [{ id: 'd1', tipo: 'Registro no MAPA (prestador de serviço)', numero: 'GO-1', vence: '2027-12-01' }];
  db.cfg.faixas = { casa: 250, escola: 500, apiario: 500, agua: 30, mata: 30, organico: 100, outro: 100 };
  db.pessoas = [
    { id: 'p1', nome: 'Rafael', funcao: 'piloto', caar: 'CAAR 1', vence: '2027-10-01' },
    { id: 'rt', nome: 'Eng. Agr. Ana', funcao: 'agronomo', caar: 'CREA 1' },
  ];
  db.drones = [{ id: 'dr1', nome: 'T50-01', sisant: { numero: 'PR-1', vence: '2027-10-01' }, reta: { numero: 'RETA-1', vence: '2027-10-01' }, tanque: 40, status: 'disponivel' }];
  db.produtos = [{ id: 'pr1', nome: 'Fungi 200', abelhas: false }, { id: 'pr2', nome: 'Inseti SC', abelhas: true }];
  db.fazendas = [{ id: 'f1', nome: 'Fazenda Teste', uf: 'GO', municipio: 'Catalão', sensiveis: [], vizinhos: [] }];
  db.talhoes = [{ id: 't1', fazendaId: 'f1', nome: 'T01', cultura: 'Soja', pol: TALHAO }, { id: 't2', fazendaId: 'f1', nome: 'T02', cultura: 'Milho', pol: TALHAO }];
  db.receitas = [{ id: 'r1', numero: '0001', agronomoId: 'rt', talhaoIds: ['t1'], cultura: 'Soja', validade: '2026-12-30', taxaLha: 10,
    itens: [{ produtoId: 'pr1', dose: 0.5, unidade: 'L/ha', ordem: 1 }] }];
  const a = { id: 'a1', talhaoId: 't1', receitaId: 'r1', dia: HOJE, ini: '06:00', status: 'agendada', equipe: ['p1'], drones: ['dr1'], voos: [], clima: [], pausas: [], liberacoes: [] };
  db.aplicacoes = [a];
  return { db: migrar(db), a: null };
}
const CLIMA_BOM = { vento: 7, rajada: 9, dir: 90, temp: 25, ur: 70, origem: 'previsao' };
function cenario(mexe) {
  const { db } = base(); const a = db.aplicacoes[0];
  const ctx = { db, aplicacao: a, hoje: HOJE, clima: { ...CLIMA_BOM }, extras: {} };
  if (mexe) mexe(db, a, ctx);
  return avaliar(ctx);
}
const ids = (r) => r.itens.map((i) => i.regra);

test('empresa em ordem e clima bom: pode ir a campo, sem item', () => {
  const r = cenario();
  assert.deepEqual(r.itens, []);
  assert.equal(r.pode, true);
});

// um cenário por regra: todas as regras do catálogo são disparadas e explicadas (critério 1)
const CASOS = {
  'sem-receita': (db, a) => { a.receitaId = ''; },
  'receita-sem-produto': (db) => { db.receitas[0].itens = [{ produtoId: 'pr1', dose: null }]; },
  'receita-sem-rt': (db) => { db.receitas[0].agronomoId = ''; },
  'receita-vencida': (db) => { db.receitas[0].validade = '2026-12-14'; },
  'receita-outro-talhao': (db, a) => { a.talhaoId = 't2'; },
  'receita-outra-cultura': (db) => { db.talhoes[0].cultura = 'Milho'; },
  'caar-vencido': (db) => { db.pessoas[0].vence = '2026-12-01'; },
  'caar-vencendo': (db) => { db.pessoas[0].vence = '2027-01-10'; },
  'registro-mapa-vencido': (db) => { db.docs[0].vence = '2026-11-30'; },
  'registro-mapa-falta': (db) => { db.docs = []; db.empresa.regMapa = ''; },
  'reta-vencido': (db) => { db.drones[0].reta.vence = '2026-12-10'; },
  'reta-vencendo': (db) => { db.drones[0].reta.vence = '2027-01-05'; },
  'sisant-falta': (db) => { db.drones[0].sisant = { numero: '', vence: '' }; },
  'drone-manutencao': (db) => { db.drones[0].status = 'manutencao'; db.manutencoes = [{ id: 'm1', droneId: 'dr1', motivo: 'troca do bico' }]; },
  'drone-baixado': (db) => { db.drones[0].status = 'baixado'; },
  'sem-clima': (db, a, ctx) => { ctx.clima = null; },
  'vento-alto': (db, a, ctx) => { ctx.clima.vento = 15; ctx.clima.rajada = 15; },
  'rajada-alta': (db, a, ctx) => { ctx.clima.rajada = 20; },
  'vento-baixo': (db, a, ctx) => { ctx.clima.vento = 1.5; ctx.clima.rajada = 2; },
  'delta-t-alto': (db, a, ctx) => { ctx.clima.temp = 31; ctx.clima.ur = 30; },
  'delta-t-baixo': (db, a, ctx) => { ctx.clima.temp = 18; ctx.clima.ur = 98; },
  'temperatura-alta': (db, a, ctx) => { ctx.clima.temp = 33; ctx.clima.ur = 80; },
  'umidade-baixa': (db, a, ctx) => { ctx.clima.ur = 45; ctx.clima.temp = 18; },
  'chuva': (db, a, ctx) => { ctx.clima.chuva = true; },
  'dose-fora': (db, a, ctx) => { ctx.dose = { difCalda: -18, difProd: 3 }; },
  'faixa-sem-limite': (db) => { db.cfg.faixas = { casa: null, escola: null, apiario: null, agua: null, mata: null, organico: null, outro: null }; db.fazendas[0].sensiveis = [{ id: 's1', tipo: 'casa', nome: 'Sede', ponto: m(300, 0) }]; },
  'sensivel-na-faixa': (db) => { db.fazendas[0].sensiveis = [{ id: 's1', tipo: 'casa', nome: 'Sede', ponto: m(350, 0) }]; },
  'apiario-produto-toxico': (db, a, ctx) => { db.receitas[0].itens = [{ produtoId: 'pr2', dose: 0.2 }]; db.fazendas[0].sensiveis = [{ id: 's4', tipo: 'apiario', nome: 'Apiário', ponto: m(500, 0) }]; ctx.clima.dir = 270; },
};

test('critério 1: cada regra tem texto, motivo, como resolver e rota, e o teste cobre todas', () => {
  assert.deepEqual(Object.keys(CASOS).sort(), Object.keys(REGRAS).sort(), 'todo item do catálogo tem um cenário');
  for (const [regra, mexe] of Object.entries(CASOS)) {
    const r = cenario(mexe);
    const it = r.itens.find((i) => i.regra === regra);
    assert.ok(it, `${regra} não disparou (saiu: ${ids(r).join(', ')})`);
    assert.equal(it.nivel, REGRAS[regra].nivel);
    for (const k of ['texto', 'porque', 'comoResolver']) assert.ok(typeof it[k] === 'string' && it[k].length > 8 && !/undefined|NaN/.test(it[k]), `${regra}.${k}: ${it[k]}`);
    assert.equal(typeof it.rota, 'string');
    if (it.rota) assert.match(it.rota, /^[a-z][a-z0-9-]*(\/[a-z0-9-]+)?$/);
    if (it.nivel === 'bloqueia') assert.equal(r.pode, false, `${regra} deveria travar`);
  }
});

test('travas pedidas: OS sem receita, receita vencida/sem RT, documento vencido, drone em manutenção, vento e Delta T', () => {
  for (const regra of ['sem-receita', 'receita-vencida', 'receita-sem-rt', 'caar-vencido', 'registro-mapa-vencido', 'drone-manutencao', 'vento-alto', 'delta-t-alto', 'delta-t-baixo']) {
    assert.equal(REGRAS[regra].nivel, 'bloqueia', regra);
  }
  // CAAR no formato novo { numero, vence } também (docDe)
  const r = cenario((db) => { db.pessoas[0].caar = { numero: 'CAAR 1', vence: '2026-12-01' }; });
  assert.ok(ids(r).includes('caar-vencido'));
  // piloto sem CAAR nenhum
  assert.match(cenario((db) => { db.pessoas[0].caar = ''; }).itens[0].texto, /sem CAAR/);
});

test('texto do clima diz a origem: previsão nunca aparece como medição', () => {
  const r = cenario((db, a, ctx) => { ctx.clima.vento = 15; });
  const t = r.itens.find((i) => i.regra === 'vento-alto').texto;
  assert.match(t, /previsão/);
  assert.doesNotMatch(JSON.stringify(r.itens), /medid/i);
  const r2 = cenario((db, a, ctx) => { ctx.clima.vento = 15; ctx.clima.origem = 'aparelho'; });
  assert.match(r2.itens[0].texto, /anemômetro/);
});

test('drone em manutenção pelo frota.js (P8) quando ele existe', () => {
  const r = cenario((db, a, ctx) => { ctx.extras = { frota: { emManutencao: (d) => (d.id === 'dr1' ? { motivo: 'motor 3' } : null) } }; });
  const it = r.itens.find((i) => i.regra === 'drone-manutencao');
  assert.ok(it); assert.match(it.porque, /motor 3/);
});

test('área sensível: vento de 270° (vindo do oeste) com apiário a leste na faixa alerta; a oeste não', () => {
  const leste = cenario((db, a, ctx) => { db.fazendas[0].sensiveis = [{ id: 's4', tipo: 'apiario', nome: 'Apiário', ponto: m(500, 0) }]; ctx.clima.dir = 270; });
  const it = leste.itens.find((i) => i.regra === 'sensivel-na-faixa');
  assert.ok(it, ids(leste).join());
  assert.match(it.texto, /vento soprando para L/);
  assert.ok(ventoNaDirecao(270, TALHAO, m(500, 0)));
  assert.ok(!ventoNaDirecao(270, TALHAO, m(-500, 0)));
  const oeste = cenario((db, a, ctx) => { db.fazendas[0].sensiveis = [{ id: 's4', tipo: 'apiario', nome: 'Apiário', ponto: m(-500, 0) }]; ctx.clima.dir = 270; });
  const it2 = oeste.itens.find((i) => i.regra === 'sensivel-na-faixa');
  assert.ok(it2, 'dentro da faixa continua avisando');
  assert.doesNotMatch(it2.texto, /vento/);
  assert.ok(!ids(oeste).includes('apiario-produto-toxico'));
  // fora da faixa (800 m > 500 m): nada
  assert.ok(!ids(cenario((db) => { db.fazendas[0].sensiveis = [{ id: 's4', tipo: 'apiario', nome: 'Apiário', ponto: m(1000, 0) }]; })).some((x) => /sensivel|apiario/.test(x)));
});

test('critério 2: liberação exige justificativa e entra no retrato do lacre', async () => {
  const { db } = base(); const a = db.aplicacoes[0];
  const ctx = { db, aplicacao: a, hoje: HOJE, clima: { ...CLIMA_BOM, vento: 14 }, extras: {} };
  let r = avaliar(ctx);
  assert.equal(r.pode, false);
  const trava = r.travas[0];
  assert.equal(trava.regra, 'vento-alto');
  assert.throws(() => liberar(a, trava, { motivo: '', por: 'Rafael (piloto)' }), /justificativa/);
  assert.throws(() => liberar(a, trava, { motivo: 'ok'.padEnd(MOTIVO_MIN - 1, '.'), por: 'Rafael' }), /justificativa/);
  assert.throws(() => liberar(a, trava, { motivo: 'Anemômetro no talhão marca 9 km/h', por: '' }), /quem/);
  const l = liberar(a, trava, { motivo: 'Anemômetro no talhão marca 9 km/h', por: 'Rafael (piloto)', em: '2026-12-15T09:10:00.000Z' });
  assert.equal(l.regra, 'vento-alto');
  r = avaliar(ctx);
  assert.equal(r.pode, true);
  assert.equal(r.itens[0].liberado.por, 'Rafael (piloto)');
  assert.match(htmlItens(r.itens), /Liberado por Rafael/);
  const p = await propriosV3(a, db);
  assert.deepEqual(p.liberacoes, [{ regra: 'vento-alto', motivo: 'Anemômetro no talhão marca 9 km/h', por: 'Rafael (piloto)', em: '2026-12-15T09:10:00.000Z' }]);
});

test('sem receita não se libera; aplicação lacrada não recebe liberação', () => {
  const { db } = base(); const a = db.aplicacoes[0]; a.receitaId = '';
  const r = avaliar({ db, aplicacao: a, hoje: HOJE, extras: {} });
  const it = r.travas.find((i) => i.regra === 'sem-receita');
  assert.equal(it.liberavel, false);
  assert.throws(() => liberar(a, it, { motivo: 'o agrônomo mandou por WhatsApp', por: 'Rafael' }), /não pode ser liberada/);
  const b = { liberacoes: [], lacre: { hash: 'x' } };
  assert.throws(() => liberar(b, { id: 'vento-alto', regra: 'vento-alto', liberavel: true }, { motivo: 'justificativa longa', por: 'Ana' }), /lacrada/);
});

test('liberação vale para a trava daquele piloto/drone, não para outro', () => {
  const { db } = base(); const a = db.aplicacoes[0];
  db.pessoas.push({ id: 'p2', nome: 'Lucas', funcao: 'piloto', caar: 'CAAR 2', vence: '2026-11-01' });
  db.pessoas[0].vence = '2026-11-01'; a.equipe = ['p1', 'p2'];
  const ctx = { db, aplicacao: a, hoje: HOJE, extras: {} };
  const r = avaliar(ctx);
  assert.deepEqual(r.travas.map((i) => i.id), ['caar-vencido:p1', 'caar-vencido:p2']);
  liberar(a, r.travas[0], { motivo: 'renovado, papel na mão, falta subir', por: 'Eng. Agr. Ana (RT)' });
  assert.deepEqual(avaliar(ctx).travas.map((i) => i.id), ['caar-vencido:p2']);
});

test('HTML das faixas escapa o que vem do cadastro', () => {
  const r = cenario((db) => { db.drones[0].nome = '<img src=x onerror=alert(1)>'; db.drones[0].status = 'manutencao'; });
  const h = htmlItens(r.itens);
  assert.doesNotMatch(h, /<img/);
  assert.match(h, /&lt;img/);
  assert.match(h, /data-liberar="drone-manutencao:dr1"/);
});

// com os módulos de verdade do P8 (frota.js) e do P10 (sensiveis.js), quando já estão no app
const opcional = async (arq) => { try { return await import(new URL(`../../../demos/sistemas/hersa/${arq}`, import.meta.url).href); } catch (e) { return null; } };

test('com frota.js (P8): manutenção trava e a liberação no formato do P8 vale', async (t) => {
  const frota = await opcional('frota.js');
  if (!frota || typeof frota.podeEscalar !== 'function') { t.skip('frota.js ainda não existe'); return; }
  const { db } = base(); const a = db.aplicacoes[0]; db.drones[0].status = 'manutencao';
  const ctx = { db, aplicacao: a, hoje: HOJE, clima: { ...CLIMA_BOM }, extras: { frota } };
  assert.deepEqual(avaliar(ctx).travas.map((i) => i.id), ['drone-manutencao:dr1']);
  a.liberacoes.push({ regra: 'drone-manutencao', droneId: 'dr1', motivo: 'só troca de hélice, já feita', por: 'Ana', em: '2026-12-15T08:00:00Z' });
  assert.equal(avaliar(ctx).pode, true);
  db.drones[0].status = 'baixado';
  assert.equal(avaliar(ctx).travas[0].regra, 'drone-baixado');
});

test('com sensiveis.js (P10): vento de 270° com apiário a leste alerta; a oeste só atenção', async (t) => {
  const sensiveis = await opcional('sensiveis.js');
  if (!sensiveis || typeof sensiveis.riscos !== 'function') { t.skip('sensiveis.js ainda não existe'); return; }
  const roda = (x) => { const { db } = base(); const a = db.aplicacoes[0]; db.fazendas[0].sensiveis = [{ id: 's4', tipo: 'apiario', nome: 'Apiário', ponto: m(x, 0) }];
    return avaliar({ db, aplicacao: a, hoje: HOJE, clima: { ...CLIMA_BOM, dir: 270 }, extras: { sensiveis } }); };
  const leste = roda(500).itens.find((i) => i.regra === 'sensivel-na-faixa');
  assert.ok(leste && /vento/.test(leste.texto));
  const oeste = roda(-500).itens.find((i) => i.regra === 'sensivel-na-faixa');
  assert.ok(oeste && !/vento/.test(oeste.texto));
  assert.ok(!roda(1000).itens.some((i) => i.regra === 'sensivel-na-faixa'));
});
