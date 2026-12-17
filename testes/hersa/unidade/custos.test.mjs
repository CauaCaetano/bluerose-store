// node --test testes/hersa/unidade/custos.test.mjs
// P6: custo real por hectare, resultado por OS, preço mínimo e comissão de piloto por regra.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resultadoOS, custoHa, precoMinimo, resultadoPor, comissao, periodoDe, ligarFrota, frotaPronta } from '../../../demos/sistemas/hersa/custos.js';
import { vazio } from '../../../demos/sistemas/hersa/modelo.js';
import { exemplo } from '../../../demos/sistemas/hersa/dados.js';

await frotaPronta; // o import opcional de frota.js já terminou (com ou sem o arquivo)

// OS do exemplo DC-A1 (40 km de ida = 80 km rodados): 30 ha a R$ 60/ha, custo informado que dá R$ 67,12/ha (os números das linhas são do teste)
function casoA1() {
  const db = vazio('Teste');
  Object.assign(db.cfg.custos, { imposto: 0, taxaCartao: 0, margemAlvo: 20, veiculoRsKm: 1.2, geradorLh: 4, combustivelRsL: 6, diaria: 250, seguroAno: 12000, areaSafraHa: 4000 });
  db.drones.push({ id: 'dr1', nome: 'T50-01', modelo: 'DJI Agras T50', valorCompra: 230000, valorResidual: 30000, vidaUtil: { ha: 20000 }, custoCiclo: 13 });
  db.pessoas.push({ id: 'p1', nome: 'Rafael', papel: 'piloto', comissao: { regras: [{ tipo: 'ha', valor: 8 }] } });
  db.manutencoes.push({ id: 'm1', ativoId: 'dr1', data: '2026-11-20', custo: 90, tipo: 'troca de bico' });
  db.ordens.push({ id: 'os1', num: 'OS-001', clienteId: null, etapa: 'concluida', orcamento: { areaHa: 30, precoHa: 60, km: 40 }, aplicacaoIds: ['a1'] });
  db.aplicacoes.push({ id: 'a1', ordemId: 'os1', talhaoId: null, dia: '2026-12-10', ini: '07:00', fim: '12:00', status: 'concluida',
    voos: [{ id: 'v1', droneId: 'dr1', pilotoId: 'p1', areaHa: 30, minutos: 180, ciclosUsados: 45 }] });
  db.despesas.push({ id: 'd1', ordemId: 'os1', data: '2026-12-10', categoria: 'Alimentação e hospedagem', valor: 242.6 });
  return db;
}

test('(1) R$ 67,12/ha de custo, 30 ha a R$ 60/ha: resultado −R$ 213,60 com cada linha de custo', () => {
  ligarFrota(null);
  const db = casoA1(), r = resultadoOS('os1', db);
  assert.equal(r.areaHa, 30);
  assert.equal(r.receita, 1800);
  assert.equal(r.custo, 2013.6);
  assert.equal(r.custoHa, 67.12);
  assert.equal(r.resultado, -213.6);
  assert.equal(r.resultado, -(30 * 7.12));
  assert.equal(r.incompleto, false);
  const v = Object.fromEntries(r.linhas.map((l) => [l.chave, l.valor]));
  assert.deepEqual(v, { 'dep:dr1': 300, 'bat:dr1': 585, 'man:dr1': 90, ger: 120, vei: 96, dia: 250, 'com:p1': 240, seg: 90, imp: 0, car: 0, 'des:d1': 242.6 });
  // cada linha diz de onde veio o número
  r.linhas.forEach((l) => { assert.ok(l.rotulo, 'linha com rótulo'); assert.ok(l.conta, `linha ${l.chave} com a conta`); });
  assert.match(r.linhas.find((l) => l.chave === 'dep:dr1').conta, /230\.000,00.*30\.000,00.*20\.000 ha/);
  assert.equal(custoHa('os1', db), 67.12);
  // preço de empate e preço mínimo com a margem de 20%: 67,12 ÷ 0,8
  assert.equal(r.precoEmpate, 67.12);
  assert.equal(r.precoMinimo, 83.9);
  // a mesma conta pela aplicação
  assert.equal(resultadoOS('a1', db).resultado, -213.6);
});

test('(1b) manutenção vem de custosAtivo(id, periodo) do P8 quando existe', () => {
  const db = casoA1(); db.manutencoes = [];
  const chamadas = [];
  ligarFrota((id, per) => { chamadas.push([id, per]); return { total: 90, itens: [{ custo: 90 }] }; });
  try {
    const r = resultadoOS('os1', db);
    assert.equal(r.resultado, -213.6);
    assert.deepEqual(chamadas[0], ['dr1', { ini: '2025-12-11', fim: '2026-12-10', de: '2025-12-11', ate: '2026-12-10' }]);
  } finally { ligarFrota(null); }
  // formato do frota.js: só a manutenção entra (a depreciação já tem linha própria e não pode contar duas vezes)
  ligarFrota(() => ({ manutencao: 90, depreciacao: 5000, total: 5090 })); try { assert.equal(resultadoOS('os1', db).resultado, -213.6); } finally { ligarFrota(null); }
  // número solto também serve
  ligarFrota(() => 90); try { assert.equal(resultadoOS('os1', db).resultado, -213.6); } finally { ligarFrota(null); }
  // erro no P8 cai na conta local (sem manutenção lançada = 0, não "falta")
  ligarFrota(() => { throw new Error('x'); }); try { const r = resultadoOS('os1', db); assert.equal(r.linhas.find((l) => l.chave === 'man:dr1').valor, 0); assert.equal(r.incompleto, false); } finally { ligarFrota(null); }
});

test('(2) custo vazio = "falta informar" e resultado incompleto', () => {
  const db = casoA1();
  db.cfg.custos.diaria = null; db.cfg.custos.veiculoRsKm = '';
  delete db.drones[0].valorResidual;
  const r = resultadoOS('os1', db);
  assert.equal(r.incompleto, true);
  const dia = r.linhas.find((l) => l.chave === 'dia'), dep = r.linhas.find((l) => l.chave === 'dep:dr1'), vei = r.linhas.find((l) => l.chave === 'vei');
  assert.equal(dia.valor, null); assert.match(dia.falta, /diária/);
  assert.equal(dep.valor, null); assert.match(dep.falta, /revenda/);
  assert.equal(vei.valor, null); assert.match(vei.falta, /R\$\/km/);
  assert.ok(r.faltam.length >= 3);
  // nenhum número de exemplo no lugar do que falta: a soma é só do que foi informado
  assert.equal(r.custo, 2013.6 - 250 - 300 - 96);
  // conta em branco: tudo falta, nada inventado
  const b = vazio('X');
  b.drones.push({ id: 'd', nome: 'D1' }); b.pessoas.push({ id: 'p', nome: 'P' });
  b.aplicacoes.push({ id: 'a', status: 'concluida', dia: '2026-12-01', voos: [{ id: 'v', droneId: 'd', pilotoId: 'p', areaHa: 10 }] });
  const rb = resultadoOS('a', b);
  assert.equal(rb.incompleto, true);
  assert.ok(rb.linhas.filter((l) => l.chave !== 'man:d').every((l) => l.valor === null && l.falta), 'só a manutenção (nenhuma lançada) tem valor');
  assert.equal(rb.precoMinimo, null);
});

test('preço mínimo = custo/ha ÷ (1 − imposto − margem)', () => {
  assert.equal(precoMinimo(67.12, 0, 0), 67.12);
  assert.equal(precoMinimo(60, 10, 15), 80);
  assert.equal(precoMinimo({ custoHa: 60, imposto: 10, margem: 15 }), 80);
  assert.equal(precoMinimo(60, 6, 14, 5), 80);
  assert.equal(precoMinimo(60, 50, 50), null, 'imposto + margem de 100% não tem preço');
  assert.equal(precoMinimo(60, null, 10), null, 'imposto não informado');
  assert.equal(precoMinimo(null, 10, 10), null);
  // imposto % entra no custo da OS mas não no custo/ha usado no preço mínimo (senão contaria duas vezes)
  const db = casoA1(); db.cfg.custos.imposto = 10;
  const r = resultadoOS('os1', db);
  assert.equal(r.linhas.find((l) => l.chave === 'imp').valor, 180);
  assert.equal(r.custoFixoHa, 67.12);
  assert.equal(r.precoEmpate, 74.58);
  assert.equal(r.precoMinimo, 95.89); // 67,12 ÷ (1 − 10% − 20%)
});

// dois pilotos voando a mesma aplicação
function casoDois() {
  const db = casoA1();
  db.pessoas.push({ id: 'p2', nome: 'Lucas', papel: 'piloto', comissao: { regras: [{ tipo: 'pct_valor', valor: 10 }] } });
  db.pessoas[0].comissao.regras = [{ tipo: 'pct_valor', valor: 10 }];
  db.drones.push({ id: 'dr2', nome: 'T50-02', valorCompra: 230000, valorResidual: 30000, vidaUtil: { ha: 20000 }, custoCiclo: 13 });
  db.aplicacoes[0].voos = [
    { id: 'v1', droneId: 'dr1', pilotoId: 'p1', areaHa: 20, minutos: 120, ciclosUsados: 30 },
    { id: 'v2', droneId: 'dr2', pilotoId: 'p2', areaHa: 10, minutos: 60, ciclosUsados: 15 },
  ];
  return db;
}

test('(4) dois pilotos na mesma OS dividem pela área de cada voo', () => {
  const db = casoDois();
  const r = resultadoOS('os1', db);
  assert.equal(r.linhas.find((l) => l.chave === 'com:p1').valor, 120); // 10% de 1.800 × 20/30
  assert.equal(r.linhas.find((l) => l.chave === 'com:p2').valor, 60); // 10% de 1.800 × 10/30
  const c1 = comissao('p1', '2026-12', db), c2 = comissao(db.pessoas[1], '2026-12', db);
  assert.equal(c1.total, 120); assert.equal(c2.total, 60);
  assert.equal(c1.itens[0].areaHa, 20); assert.equal(c2.itens[0].areaHa, 10);
  // R$/ha também divide pela área de cada um
  db.pessoas[0].comissao.regras = [{ tipo: 'ha', valor: 8 }]; db.pessoas[1].comissao.regras = [{ tipo: 'ha', valor: 8 }];
  assert.equal(comissao('p1', null, db).total, 160); assert.equal(comissao('p2', null, db).total, 80);
  // resultado por piloto e por drone: a receita e o custo se dividem, e a soma fecha com a OS
  const pp = resultadoPor('piloto', '2026-12', db), pd = resultadoPor('drone', '2026-12', db), tot = resultadoOS('os1', db);
  assert.equal(pp.length, 2); assert.equal(pd.length, 2);
  assert.equal(pp.find((x) => x.chave === 'p1').receita, 1200); assert.equal(pp.find((x) => x.chave === 'p2').areaHa, 10);
  const somaRes = (l) => Math.round(l.reduce((s, x) => s + x.resultado, 0) * 100) / 100;
  assert.equal(somaRes(pp), tot.resultado); assert.equal(somaRes(pd), tot.resultado);
});

test('(4b) sem área anotada no voo, divide pela cobertura do trajeto', () => {
  const db = casoDois();
  // talhão quadrado de ~1 km e duas passadas de mesma largura, uma com o dobro do comprimento (área do trajeto 2:1)
  db.talhoes.push({ id: 't1', fazendaId: null, nome: 'T1', pol: [[-12.5, -55.7], [-12.5, -55.69], [-12.51, -55.69], [-12.51, -55.7]] });
  const a = db.aplicacoes[0]; a.talhaoId = 't1';
  a.voos[0] = { id: 'v1', droneId: 'dr1', pilotoId: 'p1', linha: [[-12.502, -55.6990], [-12.502, -55.6910]], largura: 10, ciclosUsados: 30 };
  a.voos[1] = { id: 'v2', droneId: 'dr2', pilotoId: 'p2', linha: [[-12.507, -55.6990], [-12.507, -55.6950]], largura: 10, ciclosUsados: 15 };
  const r = resultadoOS('os1', db), c1 = r.linhas.find((l) => l.chave === 'com:p1').valor, c2 = r.linhas.find((l) => l.chave === 'com:p2').valor;
  assert.ok(r.areaHa > 0);
  assert.ok(Math.abs(c1 / c2 - 2) < 0.1, `comissão na proporção da área do trajeto (${c1} / ${c2})`);
});

test('(3) comissão "% do recebido" só conta parcela paga', () => {
  const db = casoA1();
  db.pessoas[0].comissao.regras = [{ tipo: 'pct_recebido', valor: 10 }];
  db.ordens[0].cobranca = { parcelas: [{ valor: 900, vence: '2026-12-20', pagoEm: '2026-12-18', forma: 'pix' }, { valor: 900, vence: '2027-01-20', pagoEm: null }] };
  let c = comissao('p1', '2026-12', db);
  assert.equal(c.total, 90, 'só a parcela paga');
  assert.equal(c.itens.length, 1); assert.equal(c.itens[0].regra, 'pct_recebido');
  assert.equal(comissao('p1', '2027-01', db).total, 0, 'segunda parcela ainda não paga');
  db.ordens[0].cobranca.parcelas[1].pagoEm = '2027-01-22';
  assert.equal(comissao('p1', '2027-01', db).total, 90, 'paga em janeiro, entra em janeiro');
  assert.equal(comissao('p1', '2026-12', db).total, 90, 'dezembro não muda');
  assert.equal(comissao('p1', null, db).total, 180);
  // dois pilotos: a parcela paga se divide pela área de cada um
  const d2 = casoDois();
  d2.pessoas.forEach((p) => { p.comissao.regras = [{ tipo: 'pct_recebido', valor: 10 }]; });
  d2.ordens[0].cobranca = { parcelas: [{ valor: 900, pagoEm: '2026-12-18' }, { valor: 900 }] };
  assert.equal(comissao('p1', null, d2).total, 60); assert.equal(comissao('p2', null, d2).total, 30);
  // cobrança na aplicação (modelo antigo): pago = conta, não pago = não conta
  const d3 = casoA1(); d3.pessoas[0].comissao.regras = [{ tipo: 'pct_recebido', valor: 5 }];
  d3.aplicacoes[0].cobranca = { valor: 1800, pago: false };
  assert.equal(comissao('p1', null, d3).total, 0);
  d3.aplicacoes[0].cobranca = { valor: 1800, pago: true, pagoEm: '2026-12-15' };
  assert.equal(comissao('p1', '2026-12', d3).total, 90);
});

test('diária mínima completa o dia; "nenhuma" não cobra comissão; R$ por OS', () => {
  const db = casoA1();
  db.pessoas[0].comissao.regras = [{ tipo: 'ha', valor: 5 }, { tipo: 'diaria_min', valor: 200 }];
  let c = comissao('p1', null, db);
  assert.equal(c.total, 200); // 30 ha × 5 = 150, sobe para 200
  assert.equal(resultadoOS('os1', db).linhas.find((l) => l.chave === 'com:p1').valor, 200);
  db.pessoas[0].comissao.regras = [{ tipo: 'ha', valor: 10 }, { tipo: 'diaria_min', valor: 200 }];
  assert.equal(comissao('p1', null, db).total, 300); // já passou da diária
  db.pessoas[0].comissao.regras = [{ tipo: 'os', valor: 150 }];
  assert.equal(comissao('p1', null, db).total, 150);
  db.pessoas[0].comissao.regras = [{ tipo: 'nenhuma' }];
  const r = resultadoOS('os1', db);
  assert.equal(r.linhas.find((l) => l.chave === 'com:p1').valor, 0);
  assert.equal(comissao('p1', null, db).total, 0);
  db.pessoas[0].comissao.regras = [];
  assert.equal(comissao('p1', null, db).semRegra, true);
  assert.match(resultadoOS('os1', db).linhas.find((l) => l.chave === 'com:p1').falta, /regra de comissão/);
});

test('resultado por cliente e por mês; período', () => {
  const db = casoA1();
  db.clientes.push({ id: 'c1', nome: 'Sítio Ipê' }); db.ordens[0].clienteId = 'c1';
  db.aplicacoes.push({ id: 'a2', ordemId: 'os1', dia: '2027-01-05', ini: '07:00', fim: '08:00', status: 'concluida', voos: [{ id: 'v9', droneId: 'dr1', pilotoId: 'p1', areaHa: 10, ciclosUsados: 10 }] });
  db.aplicacoes.push({ id: 'a3', ordemId: 'os1', dia: '2027-01-06', status: 'agendada', voos: [] });
  const cl = resultadoPor('cliente', null, db);
  assert.equal(cl.length, 1); assert.equal(cl[0].nome, 'Sítio Ipê'); assert.equal(cl[0].areaHa, 40);
  const ms = resultadoPor('mes', null, db);
  assert.deepEqual(ms.map((x) => x.chave), ['2027-01', '2026-12']);
  assert.equal(resultadoPor('os', '2026-12', db)[0].areaHa, 30);
  assert.deepEqual(periodoDe('2026-02'), { ini: '2026-02-01', fim: '2026-02-28', rotulo: '2026-02' });
  assert.deepEqual(periodoDe('2028-02').fim, '2028-02-29');
  assert.equal(periodoDe(null), null);
  // a despesa da OS se divide entre as aplicações pela área, e a soma das aplicações fecha com a OS
  const r = resultadoOS('os1', db);
  assert.equal(r.areaHa, 40);
  assert.equal(r.linhas.find((l) => l.chave === 'des:d1').valor, 242.6);
  assert.equal(Math.round(r.aplicacoes.reduce((s, x) => s + x.resultado, 0) * 100) / 100, r.resultado);
});

test('bordas: área zero, OS sem aplicação, id que não existe, demonstração inteira', () => {
  const db = casoA1();
  db.aplicacoes[0].voos[0].areaHa = 0; db.aplicacoes[0].voos[0].minutos = 0;
  const r = resultadoOS('os1', db);
  assert.equal(r.areaHa, 0); assert.equal(r.custoHa, null); assert.equal(r.resultadoHa, null);
  assert.ok(Number.isFinite(r.custo));
  db.ordens.push({ id: 'os2', num: 'OS-002', aplicacaoIds: [] });
  db.despesas.push({ id: 'd2', ordemId: 'os2', valor: 50, categoria: 'pedágio' });
  const r2 = resultadoOS('os2', db);
  assert.equal(r2.semAplicacao, true); assert.equal(r2.custo, 50); assert.equal(r2.resultado, -50);
  assert.equal(resultadoOS('nao-existe', db), null);
  assert.equal(comissao('nao-existe', null, db), null);
  // a demonstração (sem custos informados) calcula tudo sem quebrar e marca incompleto
  const d = exemplo();
  for (const dim of ['os', 'drone', 'piloto', 'cliente', 'mes']) {
    const l = resultadoPor(dim, null, d);
    assert.ok(l.length > 0, dim);
    l.forEach((x) => { assert.ok(Number.isFinite(x.resultado), `${dim} ${x.nome}`); assert.equal(x.incompleto, true); });
  }
  d.ordens.forEach((o) => { const x = resultadoOS(o, d); assert.ok(x && Number.isFinite(x.custo)); });
  d.pessoas.forEach((p) => assert.ok(comissao(p, null, d)));
});

test('(1c) com o frota.js de verdade (P8), a conta continua −R$ 213,60', async () => {
  let m = null; try { m = await import('../../../demos/sistemas/hersa/frota.js'); } catch (e) { m = null; }
  if (!m || typeof m.custosAtivo !== 'function') return; // P8 ainda não chegou: nada a conferir
  ligarFrota(m.custosAtivo);
  try {
    const db = casoA1(), r = resultadoOS('os1', db);
    assert.equal(r.linhas.find((l) => l.chave === 'man:dr1').valor, 90);
    assert.equal(r.resultado, -213.6);
  } finally { ligarFrota(null); }
});
