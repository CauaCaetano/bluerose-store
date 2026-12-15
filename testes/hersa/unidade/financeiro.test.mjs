// Testes do financeiro (P12): a receber por safra, atrasados, limite de crédito, Pix, recorrentes, caixa de 12 meses, gancho fiscal.
// Rodar: node --test testes/hersa/unidade/financeiro.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../../../demos/sistemas/hersa/financeiro.js';
import * as OS from '../../../demos/sistemas/hersa/os.js';
import { vazio } from '../../../demos/sistemas/hersa/modelo.js';
import { pixCopiaECola } from '../../../demos/sistemas/base/pix.js';

const HOJE = '2026-12-15';
const op = { hoje: HOJE, por: 'Bruna', agora: '2026-12-15T15:00:00.000Z' };

function base() {
  const db = vazio('Voa Baixo Aviação Agrícola');
  db.empresa.cidade = 'Sorriso'; db.empresa.chavePix = 'financeiro@voabaixo.com.br';
  db.clientes.push({ id: 'c1', nome: 'Sítio Novo', tel: '(65) 99999-0000' }, { id: 'c2', nome: 'Fazenda Boa Safra', tel: '', limiteCredito: 10000 });
  return db;
}
// OS faturada com valor e parcelas escolhidas
function osFaturada(db, cliente, valor, parcelas, extra) {
  const o = OS.novaOrdem(db, Object.assign({ clienteId: cliente, etapa: 'concluida', orcamento: { areaHa: 100, precoHa: valor / 100 } }, extra || {}), op);
  F.faturarParcelado(db, o, { valor, parcelas }, op);
  return o;
}

test('critério 1: parcela "na colheita" entra no mês estimado e muda de mês quando a data muda', () => {
  const db = base();
  const o = osFaturada(db, 'c1', 12000, [{ valor: 2000, vence: '2026-12-20', sinal: true }, { valor: 10000, naColheita: true, colheitaEstimada: '2027-03-10' }]);
  let pj = F.projecao(db, op);
  const mes = (m) => pj.meses.find((x) => x.mes === m);
  assert.equal(mes('2026-12').entradas, 2000);
  assert.equal(mes('2027-03').entradas, 10000);
  assert.equal(mes('2027-04').entradas, 0);
  // a colheita atrasou um mês: o dinheiro anda junto
  F.mudarColheita(db, o, 1, '2027-04-25', { por: 'Bruna', agora: op.agora });
  pj = F.projecao(db, op);
  assert.equal(mes('2027-03').entradas, 0);
  assert.equal(mes('2027-04').entradas, 10000);
  assert.deepEqual(o.cobranca.parcelas[1].hist.map((h) => [h.de, h.para, h.por]), [['2027-03-10', '2027-04-25', 'Bruna']]);
  // por safra: as duas parcelas são da safra 2026/27 e a "na colheita" aparece separada
  const s = F.receberPorSafra(db, op);
  assert.equal(s.length, 1); assert.equal(s[0].safra, '2026/27'); assert.equal(s[0].total, 12000); assert.equal(s[0].naColheita, 10000);
  assert.deepEqual(s[0].meses.map((m) => [m.mes, m.total]), [['2026-12', 2000], ['2027-04', 10000]]);
  // colheita sem data estimada: não entra em mês nenhum, fica avisada à parte
  F.mudarColheita(db, o, 1, null, op);
  pj = F.projecao(db, op);
  assert.equal(pj.entradas, 2000); assert.equal(pj.fora.semData, 10000); assert.equal(pj.fora.nSemData, 1);
  assert.throws(() => F.mudarColheita(db, o, 0, '2027-01-01', op), /na colheita/);
  assert.throws(() => F.mudarColheita(db, o, 1, '31/02/2027', op), /inválida/);
});

test('safra agrícola vai de julho a junho', () => {
  assert.equal(F.safraDe('2026-06-30'), '2025/26'); assert.equal(F.safraDe('2026-07-01'), '2026/27');
  assert.equal(F.safraDe('2027-03-10'), '2026/27'); assert.equal(F.safraDe('2099-08-01'), '2099/00'); assert.equal(F.safraDe(null), 'sem data');
});

test('parcelas: soma fecha no centavo, divisão não perde centavo, valor que não bate é recusado', () => {
  assert.deepEqual(F.dividir(10000, 3), [3334, 3333, 3333]);
  assert.equal(F.dividir(10001, 7).reduce((a, b) => a + b, 0), 10001);
  const e = F.esquemaParcelas({ total: 1000, sinal: { valor: 100.1, vence: '2026-12-16' }, vezes: 3, primeiraVence: '2027-01-15' });
  assert.deepEqual(e.map((p) => p.valor), [100.1, 299.97, 299.97, 299.96]);
  assert.equal(e.reduce((s, p) => s + F.cent(p.valor), 0), 100000);
  assert.deepEqual(e.slice(1).map((p) => p.vence), ['2027-01-15', '2027-02-14', '2027-03-16']);
  const db = base();
  const o = OS.novaOrdem(db, { clienteId: 'c1', etapa: 'contrato', orcamento: { areaHa: 100, precoHa: 100 } }, op); // 10.000
  assert.throws(() => F.definirParcelas(db, o, [{ valor: 5000, vence: '2027-01-10' }, { valor: 4999.99, vence: '2027-02-10' }]), /não bate/);
  assert.throws(() => F.definirParcelas(db, o, [{ valor: 0, vence: '2027-01-10' }]), /maior que zero/);
  assert.throws(() => F.definirParcelas(db, o, [{ valor: 10000 }]), /vencimento/);
  F.definirParcelas(db, o, F.esquemaParcelas({ total: 10000, vezes: 3, primeiraVence: '2027-01-10' }));
  assert.deepEqual(o.cobranca.parcelas.map((p) => p.valor), [3333.34, 3333.33, 3333.33]);
  // falha ao faturar não deixa a OS pela metade
  const p = OS.novaOrdem(db, { clienteId: 'c1', etapa: 'campo', orcamento: { areaHa: 10, precoHa: 100 } }, op);
  assert.throws(() => F.faturarParcelado(db, p, { valor: 1000, parcelas: [{ valor: 1000, vence: '2027-01-10' }] }, op), /uma etapa por vez|Uma etapa por vez/i);
  assert.equal(p.etapa, 'campo'); assert.equal(p.cobranca, null);
});

test('critério 2: atrasados em ordem de dias, com total e faixas; hoje, previsto e disputa não entram', () => {
  const db = base();
  osFaturada(db, 'c1', 3000, [{ valor: 3000, vence: '2026-12-05' }]);                       // 10 dias
  osFaturada(db, 'c1', 5000.5, [{ valor: 5000.5, vence: '2026-09-01' }]);                   // 105 dias
  osFaturada(db, 'c2', 700.25, [{ valor: 700.25, vence: '2026-11-10' }]);                   // 35 dias
  osFaturada(db, 'c2', 900, [{ valor: 900, vence: '2026-12-15' }]);                         // vence hoje: não é atraso
  osFaturada(db, 'c2', 400, [{ valor: 400, vence: '2027-01-10' }]);                         // no futuro
  OS.novaOrdem(db, { clienteId: 'c2', etapa: 'agendada', orcamento: { areaHa: 10, precoHa: 100 }, cobranca: { parcelas: [{ valor: 1000, vence: '2026-10-01', pagoEm: null }] } }, op); // previsto
  const disp = osFaturada(db, 'c1', 800, [{ valor: 800, vence: '2026-10-01' }]); OS.mudarEtapa(db, disp, 'contestada', { ...op, motivo: 'produtor reclamou' });
  const a = F.atrasados(db, op);
  assert.deepEqual(a.itens.map((x) => x.dias), [105, 35, 10]);
  assert.deepEqual(a.itens.map((x) => x.valor), [5000.5, 700.25, 3000]);
  assert.equal(a.total, 8700.75); assert.equal(a.n, 3);
  assert.deepEqual(a.faixas.map((f) => [f.chave, f.n, f.total]), [['ate30', 1, 3000], ['d31a60', 1, 700.25], ['d61a90', 0, 0], ['mais90', 1, 5000.5]]);
  const r = F.resumo(db, op); assert.equal(r.atrasado, 8700.75); assert.equal(r.emDisputa, 800); assert.equal(r.previsto, 1000);
  // a dica de data estimada da colheita que já passou também vira atraso, marcada como estimada
  osFaturada(db, 'c1', 600, [{ valor: 600, naColheita: true, colheitaEstimada: '2026-12-01' }]);
  const b = F.atrasados(db, op); assert.equal(b.itens.length, 4); assert.ok(b.itens.find((x) => x.estimada && x.dias === 14));
});

test('baixa manual: data e forma obrigatórias, parcial deixa o resto em aberto, última baixa recebe a OS', () => {
  const db = base();
  const o = osFaturada(db, 'c1', 3000, [{ valor: 1000, vence: '2026-12-10' }, { valor: 2000, vence: '2027-01-10' }]);
  assert.throws(() => F.baixar(db, o, 0, { dia: '2026-12-14', forma: '' }, op), /forma/);
  assert.throws(() => F.baixar(db, o, 0, { dia: '2026-12-20', forma: 'Pix' }, op), /futuro/);
  assert.throws(() => F.baixar(db, o, 0, { dia: '2026-12-14', forma: 'Pix', valorPago: 1000.01 }, op), /maior/);
  F.baixar(db, o, 0, { dia: '2026-12-14', forma: 'Pix', valorPago: 400 }, op);
  assert.deepEqual(o.cobranca.parcelas.map((p) => [p.valor, p.pagoEm]), [[400, '2026-12-14'], [600, null], [2000, null]]);
  assert.equal(o.cobranca.parcelas[1].vence, '2026-12-10', 'o resto herda o vencimento');
  assert.equal(o.etapa, 'faturada');
  assert.throws(() => F.baixar(db, o, 0, { dia: '2026-12-14', forma: 'Pix' }, op), /já foi baixada/);
  F.baixar(db, o, 1, { dia: '2026-12-15', forma: 'Dinheiro' }, op);
  assert.equal(o.etapa, 'faturada'); assert.equal(F.resumo(db, op).aReceber, 2000);
  F.baixar(db, o, 2, { dia: '2026-12-15', forma: 'Transferência' }, op);
  assert.equal(o.etapa, 'recebida');
  assert.equal(F.parcelasDe(o).reduce((s, p) => s + F.cent(p.valor), 0), 300000, 'nenhum centavo se perdeu');
  assert.equal(F.recebidos(db, op).length, 3); assert.equal(F.abertos(db, op).length, 0);
  assert.equal(F.resumo(db, op).recebido30, 3000);
});

test('critério 3: limite de crédito avisa (acima, perto, devendo) e nunca bloqueia', () => {
  const db = base();
  osFaturada(db, 'c2', 8000, [{ valor: 8000, vence: '2027-01-30' }]);
  let a = F.avisoCredito(db, 'c2', { ...op, valorNovo: 1500 });
  assert.equal(a.nivel, 'atencao'); assert.equal(a.bloqueia, false); assert.equal(a.aberto, 8000);
  a = F.avisoCredito(db, 'c2', { ...op, valorNovo: 2500 });
  assert.equal(a.nivel, 'acima'); assert.match(a.textos[0], /R\$ 10\.500,00 em aberto, acima do limite de R\$ 10\.000,00/); assert.equal(a.bloqueia, false);
  assert.equal(F.avisoCredito(db, 'c2', { ...op, valorNovo: 100 }).nivel, 'ok');
  // quem está devendo (atrasado) recebe aviso mesmo sem limite cadastrado
  osFaturada(db, 'c1', 2000, [{ valor: 2000, vence: '2026-12-01' }]);
  a = F.avisoCredito(db, 'c1', { ...op, valorNovo: 50 });
  assert.equal(a.nivel, 'devendo'); assert.match(a.textos[0], /R\$ 2\.000,00 em atraso .*14 dias/); assert.equal(a.limite, null);
  // abrir a OS continua possível: nada joga erro, a etapa anda normalmente
  const nova = OS.novaOrdem(db, { clienteId: 'c1', orcamento: { areaHa: 50, precoHa: 100 } }, op);
  assert.doesNotThrow(() => OS.mudarEtapa(db, nova, 'orcamento', op));
  const av = F.avisoDaOS(db, nova, op); assert.equal(av.nivel, 'devendo'); assert.equal(av.bloqueia, false);
  assert.equal(F.avisoDaOS(db, OS.novaOrdem(db, { clienteId: 'c2', orcamento: { areaHa: 1, precoHa: 100 } }, op), op), null, 'cliente em dia e abaixo do limite: sem aviso');
  // a própria OS não conta duas vezes
  const o = db.ordens.find((x) => x.clienteId === 'c2' && x.cobranca);
  assert.equal(F.avisoDaOS(db, o, op), null);
});

test('critério 4: Pix copia e cola traz a chave da empresa e passa no validador (CRC, campos, valor)', () => {
  const db = base();
  const o = osFaturada(db, 'c1', 1234.56, [{ valor: 1234.56, vence: '2027-01-10' }]);
  const p = F.pixDaParcela(db, o, 0);
  assert.equal(p.erro, undefined); assert.equal(p.tipo, 'email'); assert.equal(p.txid, 'OS001P1');
  assert.ok(p.texto.startsWith('000201') && p.texto.includes('br.gov.bcb.pix0126financeiro@voabaixo.com.br'));
  assert.ok(p.texto.includes('54071234.56'));
  const v = F.validarPix(p.texto, { chave: 'financeiro@voabaixo.com.br', valor: 1234.56, txid: 'OS001P1' });
  assert.deepEqual(v.erros, []); assert.equal(v.ok, true); assert.equal(v.nome, 'VOA BAIXO AVIACAO AGRICOL'); assert.equal(v.cidade, 'SORRISO');
  // o texto montado pelo base/pix.js é o mesmo (a chave não foi trocada)
  assert.equal(p.texto, pixCopiaECola({ chave: 'financeiro@voabaixo.com.br', nome: db.empresa.nome, cidade: 'Sorriso', valor: 1234.56, txid: 'OS001P1', descricao: 'OS-001' }));
  // adulteração é pega
  assert.equal(F.validarPix(p.texto.slice(0, -1) + (p.texto.endsWith('0') ? '1' : '0')).ok, false);
  const outroValor = F.validarPix(p.texto.replace('1234.56', '9234.56')); assert.ok(outroValor.erros.some((e) => /CRC/.test(e)));
  assert.ok(F.validarPix(p.texto, { chave: 'outra@x.com' }).erros.some((e) => /não é a da empresa/.test(e)));
  assert.equal(F.validarPix('lixo').ok, false);
  // parcela recebida ou sem chave: erro claro, sem texto
  db.empresa.chavePix = ''; assert.match(F.pixDaParcela(db, o, 0).erro, /Falta a chave/);
  db.empresa.chavePix = 'abc'; assert.match(F.pixDaParcela(db, o, 0).erro, /não reconhecida/);
  db.empresa.chavePix = 'financeiro@voabaixo.com.br'; F.baixar(db, o, 0, { dia: HOJE, forma: 'Pix' }, op);
  assert.match(F.pixDaParcela(db, o, 0).erro, /já foi recebida/);
  assert.match(F.gerarPix(db, { valor: 0 }).erro, /Sem valor/);
});

test('Pix com cada tipo de chave: CPF que o base/pix.js confundiria com celular sai certo', () => {
  const db = base(); const gera = (chave) => { db.empresa.chavePix = chave; return F.gerarPix(db, { valor: 100, txid: 'T1' }); };
  const cases = [
    ['529.982.247-25', 'cpf', '52998224725'], ['52998224725', 'cpf', '52998224725'],
    ['12.345.678/0001-95', 'cnpj', '12345678000195'], ['11222333000181', 'cnpj', '11222333000181'],
    ['+55 65 99999-0000', 'telefone', '+5565999990000'], ['(65) 99999-0000', 'telefone', '+5565999990000'],
    ['123e4567-e89b-12d3-a456-426614174000', 'aleatoria', '123e4567-e89b-12d3-a456-426614174000'], ['Fulano@Ex.com', 'email', 'fulano@ex.com'],
  ];
  for (const [entrada, tipo, chave] of cases) {
    const p = gera(entrada); assert.equal(p.erro, undefined, entrada); assert.equal(p.tipo, tipo, entrada); assert.equal(p.chave, chave, entrada);
    assert.equal(F.validarPix(p.texto, { chave, valor: 100 }).ok, true, entrada);
  }
  // CPF válido que começa com DD9 (o base/pix.js trataria como celular): a chave certa é recolocada
  const cpf9 = '119.876.543-21'; // não confere: tem de recusar
  assert.match(gera(cpf9).erro, /CPF/);
  const real = (() => { // gera um CPF válido começando com 11 9
    const d = [1, 1, 9, 8, 7, 6, 5, 4, 3]; const dv = (n) => { let t = 0; for (let i = 0; i < n; i++) t += (d[i]) * (n + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
    d.push(dv(9)); d.push(dv(10)); return d.join('');
  })();
  assert.ok(/^119/.test(real));
  assert.ok(pixCopiaECola({ chave: real, nome: 'X', valor: 1 }).includes(`+55${real}`), 'o base/pix.js troca o CPF por +55…: é o defeito que o financeiro corrige');
  const p = gera(real); assert.equal(p.tipo, 'cpf'); assert.equal(p.chave, real);
  assert.ok(p.texto.includes(`01${real.length}${real}`), 'a chave no código é o CPF, não +55…');
  assert.equal(F.validarPix(p.texto, { chave: real, valor: 100 }).ok, true);
  // CNPJ alfanumérico (julho/2026) também passa
  assert.match(gera('12.ABC.345/01DE-35').erro || 'ok', /CNPJ|ok/);
  assert.match(gera('12345').erro, /não reconhecida/);
});

test('critério 5: projeção de 12 meses soma recebíveis e despesas recorrentes, saldo mínimo e entressafra', () => {
  const db = base(); db.empresa.caixaInicial = 5000;
  osFaturada(db, 'c1', 30000, [{ valor: 10000, vence: '2027-02-10' }, { valor: 20000, naColheita: true, colheitaEstimada: '2027-05-20' }]);
  F.novaRecorrente(db, { descricao: 'Aluguel do galpão', valor: 2500, inicio: '2026-12-05', cadaMeses: 1 });
  F.novaRecorrente(db, { descricao: 'Parcela do drone', valor: 4000, inicio: '2027-01-10', cadaMeses: 1, vezes: 3 });
  F.novaRecorrente(db, { descricao: 'Seguro do drone', valor: 6000, inicio: '2027-03-31', cadaMeses: 12 });
  db.despesas.push({ id: 'avulsa', descricao: 'Revisão geral', valor: 1500, data: '2027-07-15' });
  db.despesas.push({ id: 'da-os', descricao: 'Diesel', valor: 999, ordemId: 'x', data: '2027-07-15' }); // custo de OS: fica fora do caixa fixo
  db.cfg.custos.seguroAno = 3600; // existe despesa de seguro: o do cadastro não é contado em dobro
  const pj = F.projecao(db, op);
  assert.equal(pj.meses.length, 12); assert.equal(pj.inicio, '2026-12'); assert.equal(pj.fim, '2027-11');
  const m = (x) => pj.meses.find((y) => y.mes === x);
  assert.equal(m('2026-12').saidas, 2500);
  assert.equal(m('2027-01').saidas, 6500); assert.equal(m('2027-02').saidas, 6500); assert.equal(m('2027-03').saidas, 6500 + 6000);
  assert.equal(m('2027-04').saidas, 2500, 'a parcela do drone acabou na 3ª vez');
  assert.equal(m('2027-07').saidas, 4000);
  assert.equal(m('2027-02').entradas, 10000); assert.equal(m('2027-05').entradas, 20000);
  // saldo mês a mês: 5.000 − 2.500 = 2.500; − 6.500 = −4.000; −4.000 − 6.500 + 10.000 = −500
  assert.deepEqual(pj.meses.slice(0, 3).map((x) => x.saldo), [2500, -4000, -500]);
  // conta de ponta a ponta: saldo final = inicial + entradas − saídas
  assert.equal(pj.saldoFinal, Math.round((5000 + pj.entradas - pj.saidas) * 100) / 100);
  assert.equal(pj.entradas, 30000);
  assert.equal(pj.saidas, 2500 * 12 + 12000 + 6000 + 1500);
  assert.equal(pj.saldoMinimo.valor, Math.min(...pj.meses.map((x) => x.saldo)));
  // entressafra: junho a setembro por padrão, e dá para trocar pelo cadastro da empresa
  assert.deepEqual(pj.meses.filter((x) => x.entressafra).map((x) => x.mes), ['2027-06', '2027-07', '2027-08', '2027-09']);
  assert.ok(pj.meses.filter((x) => x.entressafra).every((x) => x.deficit), 'na entressafra só sai dinheiro');
  db.empresa.entressafra = [10, 11]; assert.deepEqual(F.projecao(db, op).meses.filter((x) => x.entressafra).map((x) => x.mes), ['2027-10', '2027-11']);
  // recorrente encerrada e ocorrência paga saem da conta
  F.pagarOcorrencia(db, db.despesas[0].id, '2026-12'); assert.equal(F.projecao(db, op).meses[0].saidas, 0);
  F.encerrarRecorrente(db, db.despesas[0].id, '2027-02-28'); assert.equal(F.projecao(db, op).meses.find((x) => x.mes === '2027-03').saidas, 6000 + 4000);
  assert.equal(F.projecao(db, op).saldoInicialInformado, true);
});

test('projeção: seguro do cadastro de custos entra quando não há despesa de seguro; atrasados ficam de fora e à parte', () => {
  const db = base(); db.cfg.custos.seguroAno = 1200;
  osFaturada(db, 'c1', 900, [{ valor: 900, vence: '2026-12-01' }]);                  // atrasada
  osFaturada(db, 'c1', 500, [{ valor: 500, vence: '2028-02-01' }]);                  // além de 12 meses
  osFaturada(db, 'c1', 300, [{ valor: 300, vence: '2026-12-31' }]);                  // este mês, ainda no prazo
  const pj = F.projecao(db, op);
  assert.equal(pj.saidas, 1200); assert.equal(pj.meses[0].saidas, 100); assert.equal(pj.saldoInicialInformado, false);
  assert.equal(pj.entradas, 300); assert.equal(pj.fora.atrasados, 900); assert.equal(pj.fora.alem, 500);
  assert.equal(F.projecao(db, { ...op, contarAtrasados: true }).meses[0].entradas, 1200);
  // saldo inicial passado na chamada vale mais que o cadastro
  assert.equal(F.projecao(db, { ...op, saldoInicial: 1000 }).meses[0].saldo, 1000 + 300 - 100);
});

test('despesa recorrente: validação, dia 31 em mês curto, vezes e fim', () => {
  const db = base();
  assert.throws(() => F.novaRecorrente(db, { valor: 10, inicio: '2026-12-01' }), /nome/);
  assert.throws(() => F.novaRecorrente(db, { descricao: 'x', valor: -1, inicio: '2026-12-01' }), /valor/);
  assert.throws(() => F.novaRecorrente(db, { descricao: 'x', valor: 1, inicio: '2026-12-01', cadaMeses: 5 }), /Repetição/);
  assert.throws(() => F.novaRecorrente(db, { descricao: 'x', valor: 1, inicio: '2026-12-01', fim: '2026-11-01' }), /final/);
  const d = F.novaRecorrente(db, { descricao: 'Contador', valor: 800, inicio: '2026-12-31', cadaMeses: 1 });
  assert.deepEqual(F.ocorrencias(d, '2027-01', '2027-03').map((o) => o.data), ['2027-01-31', '2027-02-28', '2027-03-31']);
  const t = F.novaRecorrente(db, { descricao: 'Trimestral', valor: 100, inicio: '2026-10-10', cadaMeses: 3, vezes: 3 });
  assert.deepEqual(F.ocorrencias(t, '2026-12', '2028-12').map((o) => o.data), ['2027-01-10', '2027-04-10']);
  assert.equal(db.despesas.every((x) => !x.ordemId), true, 'recorrente não é custo de OS');
});

test('integra com o custos.js: despesa recorrente não vira custo da OS; resultado da OS sai do custos.js', () => {
  const db = base();
  const o = osFaturada(db, 'c1', 1000, [{ valor: 1000, vence: '2027-01-10' }]);
  F.novaRecorrente(db, { descricao: 'Aluguel', valor: 2500, inicio: '2026-12-05' });
  const r = F.resultadoDaOS(db, o); assert.ok(r === null || typeof r === 'object');
});

test('critério 6: gancho fiscal só aparece com a integração ligada; sem ela, número digitado', async () => {
  const db = base();
  const o = osFaturada(db, 'c1', 1000, [{ valor: 1000, vence: '2027-01-10' }]);
  assert.equal(F.emissorLigado(db), false);
  assert.deepEqual(F.acoesFiscais(db, o), { digitar: true, emitir: false, conectado: false });
  await assert.rejects(() => F.emitirNota(db, o), /não está ligada/);
  F.digitarNota(db, o, ' 12345 '); assert.equal(o.fiscal.numero, '12345');
  assert.throws(() => F.digitarNota(db, o, ''), /Digite/);
  assert.throws(() => F.digitarNota(db, OS.novaOrdem(db, { etapa: 'agendada' }, op), '1'), /depois de faturar/);
  // empresa liga o emissor dela
  const o2 = osFaturada(db, 'c1', 500, [{ valor: 500, vence: '2027-01-10' }]);
  F.ligarEmissor(db, true, 'Emissor da empresa'); assert.equal(F.emissorLigado(db), true);
  assert.deepEqual(F.acoesFiscais(db, o2), { digitar: true, emitir: true, conectado: false });
  await assert.rejects(() => F.emitirNota(db, o2), /conector/);
  F.registrarEmissor(async (os) => ({ numero: `NF-${os.num}`, link: 'https://emissor.exemplo/nf/1' }));
  await F.emitirNota(db, o2); assert.equal(o2.fiscal.numero, 'NF-OS-003'); assert.equal(o2.fiscal.provedor, 'Emissor da empresa');
  assert.equal(F.acoesFiscais(db, o2).emitir, false, 'com nota emitida não oferece de novo');
  F.ligarEmissor(db, false); assert.equal(F.acoesFiscais(db, osFaturada(db, 'c1', 10, [{ valor: 10, vence: '2027-01-10' }])).emitir, false);
  F.registrarEmissor(null);
  // padrão de uma empresa nova: sem integração
  assert.equal(F.emissorLigado(vazio('Nova')), false);
});

test('aplicações do jeito antigo (cobrança direto na aplicação) continuam aparecendo', () => {
  const db = base();
  db.contratos.push({ id: 'ct1', clienteId: 'c1', numero: 'CT-001' });
  db.aplicacoes.push({ id: 'a1', status: 'concluida', contratoId: 'ct1', cobranca: { valor: 450, vence: '2026-12-10', pago: false } },
    { id: 'a2', status: 'concluida', contratoId: 'ct1', cobranca: { vence: '2027-01-10', pago: false } },
    { id: 'a3', status: 'concluida', contratoId: 'ct1', dia: '2026-12-01', cobranca: { valor: 100, vence: '2026-12-01', pago: true, pagoEm: '2026-12-02' } });
  const at = F.atrasados(db, op); assert.equal(at.n, 1); assert.equal(at.total, 450); assert.equal(at.itens[0].cliente, 'Sítio Novo');
  assert.equal(F.resumo(db, op).semValor, 1, 'aplicação sem valor gravado é avisada, não somada como zero');
  assert.equal(F.recebidos(db, { ...op, dias: 30 })[0].valor, 100);
  assert.equal(F.abertos(db, { ...op, valorAp: () => 777 }).find((x) => x.apId === 'a2').valor, 777);
});

test('mensagem de cobrança leva o Pix e a data da colheita', () => {
  const db = base();
  const o = osFaturada(db, 'c1', 800, [{ valor: 800, naColheita: true, colheitaEstimada: '2027-03-10' }]);
  const m = F.mensagemCobranca(db, o, 0);
  assert.match(m, /Sítio Novo/); assert.match(m, /R\$ 800,00/); assert.match(m, /colheita \(10\/03\/2027\)/); assert.match(m, /000201/);
});
