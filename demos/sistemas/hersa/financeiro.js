// Hersa · financeiro (P12): contas a receber por safra, atrasados, limite de crédito, Pix copia e cola, despesas
// recorrentes, caixa de 12 meses e gancho fiscal. Sem DOM: roda no navegador e no Node (testes).
//
// DINHEIRO: toda conta aqui é em CENTAVOS inteiros (cent/reais); só na saída vira reais com duas casas.
// Os dados ficam onde já estavam: ordem.cobranca.parcelas[] (os.js), cliente.limiteCredito, db.despesas (recorrentes
// têm o campo `recorrente`), empresa.chavePix, db.integracoes.emissor (gancho fiscal, desligado por padrão).
//
// Parcela: { valor, vence, naColheita?, colheitaEstimada?, sinal?, pagoEm, forma, hist? }. "Na colheita" não tem
// vencimento fixo: vale a data estimada da colheita (muda a data, muda o mês no caixa e o prazo do atraso).
import { fusoEmpresa } from './modelo.js';
import * as T from './tempo.js';
import * as OS from './os.js';
import * as C from './custos.js';
import { pixCopiaECola } from '../base/pix.js';

const lista = (x) => (Array.isArray(x) ? x : []);
const ehObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const txt = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

// ---------------------------------------------------------------- dinheiro e datas
export const cent = (v) => (v == null || v === '' || !isFinite(+v) ? null : Math.round(+v * 100 + (+v < 0 ? -1e-7 : 1e-7)));
export const reais = (c) => Math.round(c) / 100;
const nf2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const brl = (v) => `R$ ${nf2.format(v || 0)}`;
export const dataBr = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
export function dataValida(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return false;
  const x = new Date(d + 'T12:00:00Z');
  return !isNaN(x) && x.toISOString().slice(0, 10) === d;
}
const mesDe = (d) => String(d).slice(0, 7);
export function somaMes(mes, n) { const [a, m] = mes.split('-').map(Number), t = a * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; }
const diasDoMes = (mes) => { const [a, m] = mes.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).getUTCDate(); };
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const rotuloMes = (mes) => `${MESES[+mes.slice(5, 7) - 1]}/${mes.slice(2, 4)}`;
export const hojeDe = (db, op) => (op && op.hoje) || T.hoje(fusoEmpresa(db), op && op.agora);
// ano agrícola de julho a junho: 15/12/2026 é safra 2026/27; 10/03/2027 também
export function safraDe(data) {
  if (!dataValida(data)) return 'sem data';
  const a = +data.slice(0, 4), m = +data.slice(5, 7), ini = m >= 7 ? a : a - 1;
  return `${ini}/${String((ini + 1) % 100).padStart(2, '0')}`;
}
// divide em n partes sem perder centavo: os centavos que sobram vão uma a uma para as primeiras parcelas
export function dividir(totalCent, n) {
  const base = Math.floor(totalCent / n), resto = totalCent - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < resto ? 1 : 0));
}
const acha = (db, col, id) => lista(db[col]).find((x) => x && x.id === id);
const nomeCliente = (db, id) => { const c = acha(db, 'clientes', id); return c ? c.nome || '' : ''; };

// ---------------------------------------------------------------- parcelas da OS
export const parcelasDe = (o) => lista(o && o.cobranca && o.cobranca.parcelas);
/** { data, estimada, semData }: a data que vale para a parcela (vencimento, ou a colheita estimada). */
export function dataPrevista(p) {
  if (!p) return { data: null, estimada: false, semData: true };
  if (p.naColheita) { const d = dataValida(p.colheitaEstimada) ? p.colheitaEstimada : null; return { data: d, estimada: true, semData: !d }; }
  const d = dataValida(p.vence) ? p.vence : null; return { data: d, estimada: false, semData: !d };
}
const ETAPAS_COBRANCA = OS.ETAPAS.slice(OS.ETAPAS.indexOf('contrato'), OS.ETAPAS.indexOf('faturada') + 1);
const DISPUTA = ['contestada', 'reaplicacao'];

function checarParcela(p, n) {
  const v = cent(p.valor);
  if (v == null || v <= 0) throw new Error(`Parcela ${n}: informe um valor maior que zero.`);
  if (p.naColheita) {
    if (p.colheitaEstimada && !dataValida(p.colheitaEstimada)) throw new Error(`Parcela ${n}: data estimada da colheita inválida.`);
  } else if (!dataValida(p.vence)) throw new Error(`Parcela ${n}: informe o vencimento (ou marque "na colheita").`);
  return v;
}
/**
 * Troca as parcelas em aberto da OS. As já pagas ficam. Quando o valor da OS é conhecido (ou vem em opcoes.total),
 * a soma de tudo (pago + novas) tem de bater com ele, centavo por centavo.
 */
export function definirParcelas(db, o, novas, opcoes) {
  const op = opcoes || {};
  if (!o) throw new Error('OS não encontrada.');
  if (!ETAPAS_COBRANCA.includes(o.etapa)) throw new Error('Parcelas só se definem de "Contrato" até "Faturada".');
  const ls = lista(novas);
  if (!ls.length) throw new Error('Informe ao menos uma parcela.');
  if (ls.length > 36) throw new Error('No máximo 36 parcelas.');
  const pagas = parcelasDe(o).filter((p) => p && p.pagoEm);
  const novasOk = ls.map((p, i) => {
    const v = checarParcela(p, i + 1), r = { valor: reais(v), vence: null, pagoEm: null, forma: '' };
    if (p.naColheita) { r.naColheita = true; r.colheitaEstimada = p.colheitaEstimada || null; } else r.vence = p.vence;
    if (p.sinal) r.sinal = true;
    return r;
  });
  const total = op.total != null ? cent(op.total) : cent(OS.valorDaOrdem(db, o));
  if (total != null) {
    const soma = [...pagas, ...novasOk].reduce((s, p) => s + cent(p.valor), 0);
    if (soma !== total) throw new Error(`A soma das parcelas (${brl(reais(soma))}) não bate com o valor da OS (${brl(reais(total))}).`);
  }
  const antes = o.cobranca;
  o.cobranca = Object.assign({ limite: null }, ehObj(antes) ? antes : {}, { parcelas: [...pagas, ...novasOk] });
  return o;
}
/**
 * Monta a lista de parcelas a partir de um esquema simples. total em reais.
 *   sinal: { valor, vence }                          entrada na assinatura
 *   naColheita: true + colheitaEstimada              o resto numa parcela só, na colheita
 *   vezes + primeiraVence + intervaloDias (30)       o resto dividido em parcelas fixas
 */
export function esquemaParcelas(e) {
  const x = e || {}, total = cent(x.total);
  if (total == null || total <= 0) throw new Error('Informe o valor total.');
  const saida = []; let resto = total;
  if (x.sinal && cent(x.sinal.valor) > 0) {
    const s = cent(x.sinal.valor);
    if (s >= total) throw new Error('O sinal tem de ser menor que o total.');
    saida.push({ valor: reais(s), vence: x.sinal.vence, sinal: true }); resto -= s;
  }
  if (x.naColheita) saida.push({ valor: reais(resto), naColheita: true, colheitaEstimada: x.colheitaEstimada || null });
  else {
    const n = Math.max(1, Math.min(36, Math.floor(+x.vezes || 1))), passo = +x.intervaloDias || 30;
    if (!dataValida(x.primeiraVence)) throw new Error('Informe o vencimento da primeira parcela.');
    dividir(resto, n).forEach((c, i) => saida.push({ valor: reais(c), vence: T.diaMais(x.primeiraVence, i * passo) }));
  }
  return saida;
}
/** Define as parcelas e fatura; se o faturamento recusar, volta como estava. */
export function faturarParcelado(db, o, d, opcoes) {
  const antes = o.cobranca === undefined ? undefined : JSON.parse(JSON.stringify(o.cobranca));
  const etapaAntes = o.etapa, nEt = lista(o.etapas).length;
  try {
    if (lista(d && d.parcelas).length) definirParcelas(db, o, d.parcelas, { total: d.valor });
    OS.faturar(db, o, { valor: d && d.valor, numero: d && d.numero }, opcoes);
  } catch (e) { o.cobranca = antes === undefined ? null : antes; o.etapa = etapaAntes; o.etapas = lista(o.etapas).slice(0, nEt); throw e; }
  return o;
}
/** Muda a data estimada da colheita de uma parcela "na colheita" em aberto. Guarda quem mudou e de/para. */
export function mudarColheita(db, o, i, nova, opcoes) {
  const op = opcoes || {}, p = parcelasDe(o)[i];
  if (!p) throw new Error('Parcela não encontrada.');
  if (!p.naColheita) throw new Error('Só parcela "na colheita" tem data estimada.');
  if (p.pagoEm) throw new Error('Parcela já recebida.');
  if (nova != null && nova !== '' && !dataValida(nova)) throw new Error('Data inválida.');
  const para = nova || null;
  if ((p.colheitaEstimada || null) === para) return p;
  p.hist = lista(p.hist).concat({ em: op.agora ? new Date(op.agora).toISOString() : new Date().toISOString(), por: txt(op.por, 60), de: p.colheitaEstimada || null, para });
  p.colheitaEstimada = para;
  return p;
}
/** Muda a colheita de várias parcelas de uma vez: itens = [{ordemId, i}] (ex.: toda a safra de soja do cliente). */
export function mudarColheitaLote(db, itens, nova, opcoes) {
  lista(itens).forEach((it) => { const o = OS.ordem(db, it.ordemId); if (o) mudarColheita(db, o, it.i, nova, opcoes); });
}
export const FORMAS = ['Pix', 'Transferência', 'Dinheiro', 'Boleto', 'Cartão', 'Cheque', 'Outra'];
/**
 * Baixa manual de uma parcela, com data e forma. valorPago menor que o valor: a parcela fica paga pelo que veio e o
 * resto continua em aberto com o mesmo vencimento. Quando a última parcela é baixada, a OS vai para "Recebida".
 */
export function baixar(db, o, i, d, opcoes) {
  const x = d || {}, ps = parcelasDe(o), p = ps[i], hoje = hojeDe(db, opcoes);
  if (!p) throw new Error('Parcela não encontrada.');
  if (p.pagoEm) throw new Error('Esta parcela já foi baixada.');
  const dia = x.dia || hoje;
  if (!dataValida(dia)) throw new Error('Data do recebimento inválida.');
  if (dia > hoje) throw new Error('A data do recebimento não pode ser no futuro.');
  const forma = txt(x.forma, 30);
  if (!forma) throw new Error('Diga a forma: Pix, dinheiro, transferência…');
  const total = cent(p.valor), pago = x.valorPago == null || x.valorPago === '' ? total : cent(x.valorPago);
  if (total == null) throw new Error('Defina o valor da parcela antes de baixar.');
  if (pago == null || pago <= 0) throw new Error('Valor recebido inválido.');
  if (pago > total) throw new Error(`O valor recebido (${brl(reais(pago))}) é maior que a parcela (${brl(reais(total))}).`);
  if (pago < total) {
    const resto = Object.assign({}, p, { valor: reais(total - pago), pagoEm: null, forma: '' }); delete resto.hist;
    ps.splice(i + 1, 0, resto); p.valor = reais(pago);
  }
  p.pagoEm = dia; p.forma = forma;
  if (o.etapa === 'faturada' && ps.every((q) => q.pagoEm)) OS.receber(db, o, { dia, forma }, opcoes);
  return p;
}

// ---------------------------------------------------------------- a receber, atrasados, safra
/**
 * Tudo o que está em aberto. Cada item: { ordemId, apId, num, clienteId, cliente, i, valor, data, estimada, semData,
 * naColheita, sinal, situacao: 'devido'|'previsto'|'disputa', safra, dias (atraso), atrasado, etapa }.
 * 'devido' = OS faturada ou sinal; 'previsto' = parcela combinada de OS que ainda não foi faturada; 'disputa' = OS contestada.
 * opcoes: { hoje, valorAp(ap) (para aplicações antigas sem valor gravado) }.
 */
export function abertos(db, opcoes) {
  const op = opcoes || {}, hoje = hojeDe(db, op), out = [], comParcela = new Set();
  const montar = (base, p, i, situacao, safra) => {
    const dp = dataPrevista(p), v = cent(p.valor), dias = dp.data && dp.data < hoje ? T.diasEntre(dp.data, hoje) : 0;
    return Object.assign(base, { i, valor: v == null ? null : reais(v), data: dp.data, estimada: dp.estimada, semData: dp.semData, naColheita: !!p.naColheita,
      sinal: !!p.sinal, situacao, safra: p.safra || safra || safraDe(dp.data), dias, atrasado: dias > 0 && situacao === 'devido' });
  };
  lista(db.ordens).filter(ehObj).forEach((o) => {
    const ps = parcelasDe(o); if (!ps.length) return;
    comParcela.add(o.id);
    const dentro = ETAPAS_COBRANCA.includes(o.etapa) || o.etapa === 'recebida' || DISPUTA.includes(o.etapa);
    if (!dentro) return; // pedido, orçamento, recusada, cancelada: nada a receber
    ps.forEach((p, i) => {
      if (!p || p.pagoEm) return;
      const situacao = DISPUTA.includes(o.etapa) ? 'disputa' : (o.etapa === 'faturada' || o.etapa === 'recebida' || p.sinal ? 'devido' : 'previsto');
      out.push(montar({ ordemId: o.id, apId: null, num: o.num || '', clienteId: o.clienteId || null, cliente: nomeCliente(db, o.clienteId), etapa: o.etapa }, p, i, situacao, o.safra));
    });
  });
  lista(db.aplicacoes).forEach((a) => { // aplicações do jeito antigo: cobrança direto na aplicação
    const c = a && a.cobranca; if (!c || c.pago || a.status !== 'concluida' || (a.ordemId && (comParcela.has(a.ordemId) || acha(db, 'ordens', a.ordemId)))) return; // com OS, quem cobra é a OS ("Prontas para faturar")
    const ct = acha(db, 'contratos', a.contratoId), cl = (ct && ct.clienteId) || null;
    const valor = +c.valor > 0 ? +c.valor : (typeof op.valorAp === 'function' ? op.valorAp(a) : null);
    out.push(montar({ ordemId: a.ordemId || null, apId: a.id, num: a.num || (ct && ct.numero) || 'aplicação', clienteId: cl, cliente: nomeCliente(db, cl), etapa: 'aplicacao' },
      { valor, vence: c.vence }, 0, 'devido', null));
  });
  return out;
}
const somaItens = (l) => reais(l.reduce((s, x) => s + (cent(x.valor) || 0), 0));
const FAIXAS = [['ate30', 'até 30 dias', 30], ['d31a60', '31 a 60 dias', 60], ['d61a90', '61 a 90 dias', 90], ['mais90', 'mais de 90 dias', Infinity]];
/** Atrasados em ordem de dias (o mais antigo primeiro), com total e faixas. Disputa e previsto não entram. */
export function atrasados(db, opcoes) {
  const itens = abertos(db, opcoes).filter((x) => x.atrasado && x.valor != null)
    .sort((a, b) => b.dias - a.dias || b.valor - a.valor || String(a.num).localeCompare(String(b.num)));
  const faixas = FAIXAS.map(([chave, rotulo, max], k) => { const min = k ? FAIXAS[k - 1][2] : 0; const l = itens.filter((x) => x.dias > min && x.dias <= max); return { chave, rotulo, n: l.length, total: somaItens(l) }; });
  return { itens, total: somaItens(itens), n: itens.length, faixas };
}
/** A receber agrupado por safra e mês de vencimento/colheita. */
export function receberPorSafra(db, opcoes) {
  const itens = abertos(db, opcoes).filter((x) => x.situacao !== 'disputa'), mapa = new Map();
  itens.forEach((x) => {
    let s = mapa.get(x.safra); if (!s) { s = { safra: x.safra, itens: [], meses: {} }; mapa.set(x.safra, s); }
    s.itens.push(x); const m = x.data ? mesDe(x.data) : 'sem data'; (s.meses[m] = s.meses[m] || []).push(x);
  });
  return [...mapa.values()].map((s) => ({ safra: s.safra, total: somaItens(s.itens), n: s.itens.length, naColheita: somaItens(s.itens.filter((x) => x.naColheita)),
    atrasado: somaItens(s.itens.filter((x) => x.atrasado)), itens: s.itens.sort((a, b) => String(a.data || '9').localeCompare(String(b.data || '9'))),
    meses: Object.keys(s.meses).sort().map((m) => ({ mes: m, total: somaItens(s.meses[m]), n: s.meses[m].length })) }))
    .sort((a, b) => (a.safra === 'sem data') - (b.safra === 'sem data') || a.safra.localeCompare(b.safra));
}
/** Parcelas já recebidas, mais novas primeiro. opcoes.dias limita aos últimos N dias. */
export function recebidos(db, opcoes) {
  const op = opcoes || {}, hoje = hojeDe(db, op), desde = op.dias != null ? T.diaMais(hoje, -op.dias) : '', out = [];
  lista(db.ordens).filter(ehObj).forEach((o) => parcelasDe(o).forEach((p, i) => {
    if (p && p.pagoEm && String(p.pagoEm).slice(0, 10) >= desde) out.push({ ordemId: o.id, num: o.num || '', clienteId: o.clienteId, cliente: nomeCliente(db, o.clienteId), i, valor: +p.valor || 0, pagoEm: String(p.pagoEm).slice(0, 10), forma: p.forma || '' });
  }));
  lista(db.aplicacoes).forEach((a) => {
    const c = a && a.cobranca; if (!c || !c.pago || (a.ordemId && parcelasDe(OS.ordem(db, a.ordemId)).length)) return;
    const v = +c.valor > 0 ? +c.valor : (typeof op.valorAp === 'function' ? op.valorAp(a) : 0), pagoEm = String(c.pagoEm || a.dia || '').slice(0, 10);
    if (pagoEm >= desde) { const ct = acha(db, 'contratos', a.contratoId); out.push({ ordemId: a.ordemId || null, num: (ct && ct.numero) || 'aplicação', clienteId: ct && ct.clienteId, cliente: nomeCliente(db, ct && ct.clienteId), i: 0, valor: v || 0, pagoEm, forma: c.forma || '' }); }
  });
  return out.sort((a, b) => b.pagoEm.localeCompare(a.pagoEm));
}
/** Números do topo da tela. */
export function resumo(db, opcoes) {
  const ab = abertos(db, opcoes), at = atrasados(db, opcoes);
  const rec = recebidos(db, Object.assign({}, opcoes, { dias: 30 }));
  return { aReceber: somaItens(ab.filter((x) => x.situacao !== 'disputa' && x.situacao !== 'previsto')), previsto: somaItens(ab.filter((x) => x.situacao === 'previsto')),
    emDisputa: somaItens(ab.filter((x) => x.situacao === 'disputa')), atrasado: at.total, nAtrasados: at.n, recebido30: reais(rec.reduce((s, x) => s + (cent(x.valor) || 0), 0)),
    semValor: ab.filter((x) => x.valor == null).length, semData: ab.filter((x) => x.semData).length };
}
/** Resultado (receita, custo, sobra) da OS pelo custos.js, ou null se faltar dado. */
export function resultadoDaOS(db, o) {
  try { const r = C.resultadoOS(o, db); return r ? { receita: r.receita, custo: r.custo, resultado: r.resultado != null ? r.resultado : null, semAplicacao: !!r.semAplicacao } : null; } catch (e) { return null; }
}

// ---------------------------------------------------------------- limite de crédito (só avisa, nunca bloqueia)
export function limiteDe(db, clienteId) { const c = acha(db, 'clientes', clienteId), v = c && cent(c.limiteCredito); return v != null && v > 0 ? reais(v) : null; }
export function situacaoCliente(db, clienteId, opcoes) {
  const op = opcoes || {}, its = abertos(db, op).filter((x) => x.clienteId === clienteId && x.ordemId !== op.excluir && x.valor != null);
  const at = its.filter((x) => x.atrasado);
  return { clienteId, aberto: somaItens(its), atrasado: somaItens(at), nAtrasados: at.length, maiorAtraso: at.reduce((m, x) => Math.max(m, x.dias), 0), limite: limiteDe(db, clienteId) };
}
/**
 * Aviso para quem vai abrir uma OS: { nivel: 'ok'|'atencao'|'acima'|'devendo', bloqueia: false, textos[] }.
 * valorNovo = valor da OS que está sendo aberta (entra na conta do limite). Nunca impede nada: quem decide é o dono.
 */
export function avisoCredito(db, clienteId, opcoes) {
  const op = opcoes || {}, s = situacaoCliente(db, clienteId, op), novo = cent(op.valorNovo) || 0;
  const textos = []; let nivel = 'ok';
  const nome = nomeCliente(db, clienteId) || 'O cliente';
  if (s.atrasado > 0) { nivel = 'devendo'; textos.push(`${nome} está com ${brl(s.atrasado)} em atraso (${s.nAtrasados} ${s.nAtrasados === 1 ? 'parcela' : 'parcelas'}; a mais antiga há ${s.maiorAtraso} ${s.maiorAtraso === 1 ? 'dia' : 'dias'}).`); }
  if (s.limite != null) {
    const comNova = cent(s.aberto) + novo;
    if (comNova > cent(s.limite)) { if (nivel === 'ok') nivel = 'acima'; textos.push(`Com esta OS, ${nome} fica com ${brl(reais(comNova))} em aberto, acima do limite de ${brl(s.limite)}.`); }
    else if (comNova >= cent(s.limite) * 0.9) { if (nivel === 'ok') nivel = 'atencao'; textos.push(`${nome} chega a ${brl(reais(comNova))} em aberto, perto do limite de ${brl(s.limite)}.`); }
  }
  if (textos.length) textos.push('Dá para abrir a OS mesmo assim. Vale combinar o pagamento antes.');
  return Object.assign({ nivel, bloqueia: false, textos, novo: reais(novo) }, s);
}
/** Aviso de uma OS (usa o valor combinado e deixa a própria OS fora das contas em aberto). Null se não há o que avisar. */
export function avisoDaOS(db, o, opcoes) {
  if (!o || !o.clienteId) return null;
  const emAberto = parcelasDe(o).filter((p) => p && !p.pagoEm).reduce((s, p) => s + (cent(p.valor) || 0), 0);
  const a = avisoCredito(db, o.clienteId, Object.assign({}, opcoes, { excluir: o.id, valorNovo: emAberto ? reais(emAberto) : (OS.valorDaOrdem(db, o) || 0) }));
  return a.nivel === 'ok' ? null : a;
}

// ---------------------------------------------------------------- Pix copia e cola (chave DA empresa)
const cpfOk = (s) => {
  if (!/^\d{11}$/.test(s) || /^(\d)\1{10}$/.test(s)) return false;
  const dv = (n) => { let t = 0; for (let i = 0; i < n; i++) t += +s[i] * (n + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +s[9] && dv(10) === +s[10];
};
const cnpjOk = (s) => { // vale para o CNPJ numérico e para o alfanumérico (a partir de julho/2026)
  if (!/^[0-9A-Z]{12}\d{2}$/.test(s) || /^(.)\1{13}$/.test(s)) return false;
  const v = [...s].map((c) => c.charCodeAt(0) - 48);
  const dv = (n) => { const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const t = pesos.reduce((a, p, i) => a + p * v[i], 0) % 11; return t < 2 ? 0 : 11 - t; };
  return dv(12) === v[12] && dv(13) === v[13];
};
/**
 * Descobre o tipo da chave e como ela tem de aparecer no código. { tipo, chave } ou { erro }.
 * 11 números sem pontuação: vale CPF se os dígitos conferem; senão, celular com DDD. Para celular, escreva com
 * +55 ou com parênteses se houver dúvida.
 */
export function tipoChave(entrada) {
  const k = String(entrada == null ? '' : entrada).trim();
  if (!k) return { erro: 'Falta a chave Pix da empresa.' };
  if (/@/.test(k)) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k) ? { tipo: 'email', chave: k.toLowerCase() } : { erro: 'E-mail da chave Pix inválido.' };
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return { tipo: 'aleatoria', chave: k.toLowerCase() };
  const alnum = k.replace(/[.\-/\s]/g, '').toUpperCase(), digitos = k.replace(/\D/g, '');
  if (/^\+/.test(k)) return digitos.length >= 11 && digitos.length <= 14 ? { tipo: 'telefone', chave: `+${digitos}` } : { erro: 'Telefone da chave Pix inválido.' };
  if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(k)) return cpfOk(digitos) ? { tipo: 'cpf', chave: digitos } : { erro: 'CPF da chave Pix não confere.' };
  if (/^[0-9A-Za-z]{2}\.[0-9A-Za-z]{3}\.[0-9A-Za-z]{3}\/[0-9A-Za-z]{4}-\d{2}$/.test(k) || (/^[0-9A-Za-z]{14}$/.test(k) && !/^\d{11}$/.test(k))) return cnpjOk(alnum) ? { tipo: 'cnpj', chave: alnum } : { erro: 'CNPJ da chave Pix não confere.' };
  if (/^\d{11}$/.test(k)) { if (cpfOk(k)) return { tipo: 'cpf', chave: k }; if (/^\d{2}9\d{8}$/.test(k)) return { tipo: 'telefone', chave: `+55${k}` }; return { erro: 'Chave Pix não reconhecida (CPF não confere).' }; }
  if (/^\(?\d{2}\)?[\s-]?9?\d{4}-?\d{4}$/.test(k) && (digitos.length === 10 || digitos.length === 11)) return { tipo: 'telefone', chave: `+55${digitos}` };
  return { erro: 'Chave Pix não reconhecida. Use CPF, CNPJ, e-mail, celular com +55 ou a chave aleatória.' };
}
// leitura do formato EMV (id de 2 dígitos, tamanho de 2 dígitos, valor)
function tlv(s) {
  const out = []; let i = 0;
  while (i < s.length) {
    const id = s.slice(i, i + 2), ln = s.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(ln)) return null;
    const v = s.slice(i + 4, i + 4 + +ln); if (v.length !== +ln) return null;
    out.push([id, v]); i += 4 + +ln;
  }
  return out;
}
const campo = (id, v) => `${id}${String(v.length).padStart(2, '0')}${v}`;
function crc16(s) { let c = 0xffff; for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i) << 8; for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; } return c.toString(16).toUpperCase().padStart(4, '0'); }
/**
 * Confere um Pix copia e cola pelas regras do BR Code do Banco Central (o base/pix.js só monta, não confere).
 * esperado (opcional): { chave, valor, txid }. Devolve { ok, erros[], chave, valor, nome, cidade, txid }.
 */
export function validarPix(texto, esperado) {
  const erros = [], r = { ok: false, erros, chave: '', valor: null, nome: '', cidade: '', txid: '' }, s = String(texto || '');
  const t = s.length > 8 ? tlv(s) : null;
  if (!t) { erros.push('Texto fora do formato do Pix.'); return r; }
  if (s.length > 512) erros.push('Texto longo demais.');
  const g = (id, de) => { const x = (de || t).find((c) => c[0] === id); return x ? x[1] : null; };
  if (t[0][0] !== '00' || t[0][1] !== '01') erros.push('Falta o início "000201".');
  if (!/6304[0-9A-F]{4}$/.test(s) || t[t.length - 1][0] !== '63') erros.push('Falta o código de conferência (CRC) no fim.');
  else if (crc16(s.slice(0, -4)) !== s.slice(-4)) erros.push('O código de conferência (CRC) não bate: o texto foi alterado.');
  const conta = tlv(g('26') || ''); if (!conta) erros.push('Falta a conta do Pix (campo 26).');
  else {
    if (String(g('00', conta) || '').toLowerCase() !== 'br.gov.bcb.pix') erros.push('A conta não é do Pix (br.gov.bcb.pix).');
    r.chave = g('01', conta) || ''; if (!r.chave) erros.push('Falta a chave Pix dentro do código.');
  }
  if (g('52') == null) erros.push('Falta a categoria (52).');
  if (g('53') !== '986') erros.push('A moeda tem de ser real (986).');
  const v = g('54'); if (v != null) { if (!/^\d{1,10}\.\d{2}$/.test(v) || !(+v > 0)) erros.push('Valor fora do formato (0.00).'); else r.valor = +v; }
  if (g('58') !== 'BR') erros.push('O país tem de ser BR.');
  r.nome = g('59') || ''; if (!r.nome || r.nome.length > 25) erros.push('Nome do recebedor vazio ou maior que 25 letras.');
  r.cidade = g('60') || ''; if (!r.cidade || r.cidade.length > 15) erros.push('Cidade vazia ou maior que 15 letras.');
  const ad = tlv(g('62') || ''); r.txid = (ad && g('05', ad)) || ''; if (!/^(\*\*\*|[A-Za-z0-9]{1,25})$/.test(r.txid)) erros.push('Identificador (txid) inválido.');
  if (esperado) {
    if (esperado.chave != null && r.chave !== esperado.chave) erros.push(`A chave do código (${r.chave}) não é a da empresa (${esperado.chave}).`);
    if (esperado.valor != null && r.valor !== reais(cent(esperado.valor))) erros.push(`O valor do código (${r.valor}) não é o da parcela (${esperado.valor}).`);
    if (esperado.txid != null && r.txid !== esperado.txid) erros.push('O identificador do código não é o esperado.');
  }
  r.ok = !erros.length; return r;
}
// troca a chave dentro de um código já montado e refaz o CRC
function trocarChave(texto, chave) {
  const t = tlv(texto.slice(0, -8)); if (!t) return texto;
  const corpo = t.map(([id, v]) => {
    if (id !== '26') return campo(id, v);
    const sub = tlv(v).map(([i2, v2]) => campo(i2, i2 === '01' ? chave : v2)).join('');
    return campo('26', sub);
  }).join('') + '6304';
  return corpo + crc16(corpo);
}
/**
 * Pix copia e cola de um valor, com a chave da empresa (empresa.chavePix). Usa base/pix.js para montar e confere o
 * resultado pelo validarPix; se o base/pix.js trocar a chave (acontece com CPF que começa com DD9… e CNPJ com letras),
 * a chave certa é recolocada e o CRC refeito. Devolve { texto, chave, tipo, valor, txid } ou { erro }.
 */
export function gerarPix(db, { valor, txid, descricao } = {}) {
  const e = (db && db.empresa) || {}, k = tipoChave(e.chavePix);
  if (k.erro) return { erro: k.erro };
  const v = cent(valor); if (v == null || v <= 0) return { erro: 'Sem valor para cobrar.' };
  if (v > 999999999999) return { erro: 'Valor alto demais para o Pix.' };
  const tx = String(txid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  let texto = pixCopiaECola({ chave: k.chave, nome: e.nome || 'Recebedor', cidade: e.cidade || 'BRASIL', valor: reais(v), txid: tx, descricao: descricao || '' });
  if (!texto) return { erro: 'Não foi possível montar o Pix.' };
  const lido = validarPix(texto);
  if (lido.chave !== k.chave) texto = trocarChave(texto, k.chave);
  const conf = validarPix(texto, { chave: k.chave, valor: reais(v), txid: tx });
  if (!conf.ok) return { erro: `Pix com problema: ${conf.erros[0]}` };
  return { texto, chave: k.chave, tipo: k.tipo, valor: reais(v), txid: tx };
}
/** Pix de uma parcela em aberto da OS. */
export function pixDaParcela(db, o, i) {
  const p = parcelasDe(o)[i];
  if (!p) return { erro: 'Parcela não encontrada.' };
  if (p.pagoEm) return { erro: 'Esta parcela já foi recebida.' };
  return gerarPix(db, { valor: p.valor, txid: `${o.num || 'OS'}P${i + 1}`, descricao: o.num || '' });
}
/** Texto de cobrança para WhatsApp/e-mail, com o Pix dentro (a empresa manda; o sistema não cobra sozinho). */
export function mensagemCobranca(db, o, i) {
  const p = parcelasDe(o)[i]; if (!p) return '';
  const k = OS.contatoDe(db, o), pix = pixDaParcela(db, o, i), d = dataPrevista(p).data, emp = (db.empresa && db.empresa.nome) || '';
  return [`Olá, ${k.nome || 'tudo bem'}. Lembrete da ${o.num}: ${brl(+p.valor)}${d ? `, ${p.naColheita ? 'previsto para a colheita (' : 'vencimento '}${dataBr(d)}${p.naColheita ? ')' : ''}` : ''}.`,
    pix.texto ? `Pix copia e cola:\n${pix.texto}` : '', emp].filter(Boolean).join('\n');
}

// ---------------------------------------------------------------- despesas recorrentes
export const PERIODOS = { 1: 'todo mês', 2: 'a cada 2 meses', 3: 'a cada 3 meses', 6: 'a cada 6 meses', 12: 'todo ano' };
const idNovo = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
/** Cria a despesa recorrente (aluguel, seguro, internet, parcela do drone…). vezes: quantas vezes no total (parcela do drone). */
export function novaRecorrente(db, d) {
  const x = d || {}, v = cent(x.valor), cada = Math.floor(+x.cadaMeses || 1);
  if (!txt(x.descricao, 80)) throw new Error('Dê um nome para a despesa.');
  if (v == null || v <= 0) throw new Error('Informe o valor.');
  if (!PERIODOS[cada]) throw new Error('Repetição inválida: use 1, 2, 3, 6 ou 12 meses.');
  if (!dataValida(x.inicio)) throw new Error('Informe a data da primeira vez.');
  if (x.fim && (!dataValida(x.fim) || x.fim < x.inicio)) throw new Error('A data final tem de ser depois da primeira.');
  const vezes = x.vezes == null || x.vezes === '' ? null : Math.floor(+x.vezes); if (vezes != null && (vezes < 1 || vezes > 600)) throw new Error('Número de vezes inválido.');
  const dia = Math.max(1, Math.min(31, Math.floor(+x.dia || +x.inicio.slice(8, 10))));
  if (!Array.isArray(db.despesas)) db.despesas = [];
  const r = { id: idNovo('dsp'), descricao: txt(x.descricao, 80), categoria: txt(x.categoria, 40) || 'fixa', valor: reais(v), data: x.inicio,
    recorrente: { cadaMeses: cada, dia, inicio: x.inicio, fim: x.fim || null, vezes, pagas: [] } };
  db.despesas.push(r); return r;
}
export const ehRecorrente = (d) => !!(d && ehObj(d.recorrente) && PERIODOS[d.recorrente.cadaMeses]);
/** Datas em que a despesa cai dentro de [de, ate] (meses 'AAAA-MM'), já descontadas as pagas. */
export function ocorrencias(d, de, ate) {
  if (!ehRecorrente(d) || cent(d.valor) == null) return [];
  const r = d.recorrente, ini = mesDe(r.inicio), out = [];
  for (let k = 0; k < 1200; k++) {
    if (r.vezes != null && k >= r.vezes) break;
    const mes = somaMes(ini, k * r.cadaMeses); if (mes > ate) break;
    const data = `${mes}-${String(Math.min(r.dia || +r.inicio.slice(8, 10), diasDoMes(mes))).padStart(2, '0')}`;
    if (data < r.inicio) continue;
    if (r.fim && data > r.fim) break;
    if (mes >= de && !lista(r.pagas).includes(mes)) out.push({ mes, data });
  }
  return out;
}
/** Marca a ocorrência do mês como já paga (sai da projeção). */
export function pagarOcorrencia(db, id, mes) {
  const d = acha(db, 'despesas', id); if (!ehRecorrente(d)) throw new Error('Despesa recorrente não encontrada.');
  if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error('Mês inválido.');
  if (!lista(d.recorrente.pagas).includes(mes)) d.recorrente.pagas = lista(d.recorrente.pagas).concat(mes);
  return d;
}
export function encerrarRecorrente(db, id, fim) {
  const d = acha(db, 'despesas', id); if (!ehRecorrente(d)) throw new Error('Despesa recorrente não encontrada.');
  if (!dataValida(fim)) throw new Error('Data inválida.'); d.recorrente.fim = fim; return d;
}
export const recorrentes = (db) => lista(db.despesas).filter(ehRecorrente);

// ---------------------------------------------------------------- caixa de 12 meses
export const ENTRESSAFRA_PADRAO = [6, 7, 8, 9];
/**
 * Projeção de caixa dos próximos 12 meses (a partir do mês de hoje).
 * Entra: parcelas em aberto (devido e previsto) pelo mês da data prevista; "na colheita" cai no mês da estimativa.
 * Sai: despesas recorrentes, despesas avulsas com data de hoje em diante e o seguro anual do cadastro de custos
 * (1/12 por mês, se ainda não houver despesa de seguro).
 * Fora da conta, mostrados à parte: atrasados (data já passou), parcelas sem data, além de 12 meses e OS em disputa.
 * opcoes: { hoje, saldoInicial (senão empresa.caixaInicial), contarAtrasados (põe os atrasados no 1º mês), meses (12) }.
 */
export function projecao(db, opcoes) {
  const op = opcoes || {}, hoje = hojeDe(db, op), n = op.meses || 12, ini = mesDe(hoje), fim = somaMes(ini, n - 1);
  const ent = (db.empresa && db.empresa.entressafra) || db.cfg && db.cfg.entressafra, ES = Array.isArray(ent) && ent.length ? ent : ENTRESSAFRA_PADRAO;
  const meses = Array.from({ length: n }, (_, k) => { const mes = somaMes(ini, k); return { mes, rotulo: rotuloMes(mes), entradas: 0, saidas: 0, liquido: 0, saldo: 0, entressafra: ES.includes(+mes.slice(5, 7)), deficit: false, itensEntrada: [], itensSaida: [], _e: 0, _s: 0 }; });
  const por = Object.fromEntries(meses.map((m) => [m.mes, m]));
  const fora = { atrasados: [], semData: [], alem: [], semValor: [] };
  abertos(db, op).filter((x) => x.situacao !== 'disputa').forEach((x) => {
    if (x.valor == null) { fora.semValor.push(x); return; }
    if (x.semData) { fora.semData.push(x); return; }
    const m = mesDe(x.data);
    if (x.data < hoje) { if (op.contarAtrasados) { por[ini]._e += cent(x.valor); por[ini].itensEntrada.push(x); } else fora.atrasados.push(x); return; }
    if (m > fim) { fora.alem.push(x); return; }
    por[m]._e += cent(x.valor); por[m].itensEntrada.push(x);
  });
  const saida = (mes, valorC, rotulo, data, origem) => { por[mes]._s += valorC; por[mes].itensSaida.push({ rotulo, valor: reais(valorC), data, origem }); };
  const rec = recorrentes(db);
  rec.forEach((d) => ocorrencias(d, ini, fim).forEach((o) => saida(o.mes, cent(d.valor), d.descricao || d.categoria || 'despesa', o.data, 'recorrente')));
  lista(db.despesas).filter((d) => d && !ehRecorrente(d) && !d.ordemId && !d.aplicacaoId && !d.paga && dataValida(String(d.data || '').slice(0, 10)) && cent(d.valor) > 0).forEach((d) => {
    const data = String(d.data).slice(0, 10); if (data < hoje || mesDe(data) > fim) return;
    saida(mesDe(data), cent(d.valor), d.descricao || d.categoria || 'despesa', data, 'avulsa');
  });
  const seguro = cent(db.cfg && db.cfg.custos && db.cfg.custos.seguroAno);
  if (seguro > 0 && !rec.some((d) => /seguro/i.test(`${d.categoria} ${d.descricao}`))) dividir(seguro, 12).forEach((c, k) => { if (meses[k]) saida(meses[k].mes, c, 'Seguro (do cadastro de custos)', null, 'custos'); });
  const informado = op.saldoInicial != null ? cent(op.saldoInicial) != null : cent(db.empresa && db.empresa.caixaInicial) != null;
  let saldo = cent(op.saldoInicial != null ? op.saldoInicial : (db.empresa && db.empresa.caixaInicial)) || 0, minimo = null;
  meses.forEach((m) => {
    m.entradas = reais(m._e); m.saidas = reais(m._s); m.liquido = reais(m._e - m._s); saldo += m._e - m._s; m.saldo = reais(saldo); m.deficit = m._e < m._s;
    m.itensSaida.sort((a, b) => String(a.data || '').localeCompare(String(b.data || ''))); delete m._e; delete m._s;
    if (!minimo || m.saldo < minimo.valor) minimo = { mes: m.mes, rotulo: m.rotulo, valor: m.saldo };
  });
  const tot = (l) => somaItens(l);
  return { inicio: ini, fim, meses, saldoInicial: reais(cent(op.saldoInicial != null ? op.saldoInicial : (db.empresa && db.empresa.caixaInicial)) || 0), saldoInicialInformado: informado,
    saldoMinimo: minimo, entradas: reais(meses.reduce((s, m) => s + cent(m.entradas), 0)), saidas: reais(meses.reduce((s, m) => s + cent(m.saidas), 0)),
    saldoFinal: meses.length ? meses[meses.length - 1].saldo : 0, negativo: meses.filter((m) => m.saldo < 0).map((m) => m.mes),
    fora: { atrasados: tot(fora.atrasados), nAtrasados: fora.atrasados.length, semData: tot(fora.semData), nSemData: fora.semData.length, alem: tot(fora.alem), nAlem: fora.alem.length, nSemValor: fora.semValor.length,
      disputa: tot(abertos(db, op).filter((x) => x.situacao === 'disputa')) } };
}

// ---------------------------------------------------------------- gancho fiscal (desligado por padrão)
let emissor = null;
/** O conector do emissor DA empresa se registra aqui: fn(os, db) -> Promise<{ numero, link?, provedor? }>. */
export function registrarEmissor(fn) { emissor = typeof fn === 'function' ? fn : null; }
/** Ligado só quando a empresa ligou a integração do emissor dela (db.integracoes.emissor.ligado === true). */
export function emissorLigado(db) { const e = db && db.integracoes && db.integracoes.emissor; return !!(e && e.ligado === true); }
/** O que a tela pode mostrar na OS faturada. Sem integração: só o campo do número digitado. */
export function acoesFiscais(db, o) {
  const fat = !!o && (o.etapa === 'faturada' || o.etapa === 'recebida');
  return { digitar: fat, emitir: fat && emissorLigado(db) && !(o.fiscal && o.fiscal.numero), conectado: !!emissor };
}
export function digitarNota(db, o, numero) {
  if (!o || !(o.etapa === 'faturada' || o.etapa === 'recebida')) throw new Error('O número da nota se registra depois de faturar a OS.');
  const n = txt(numero, 40); if (!n) throw new Error('Digite o número da nota.');
  o.fiscal = Object.assign({ numero: '', link: '', provedor: '' }, ehObj(o.fiscal) ? o.fiscal : {}, { numero: n }); return o.fiscal;
}
/** Pede a nota ao emissor da empresa. Só funciona com a integração ligada e o conector registrado; o sistema não emite nota. */
export async function emitirNota(db, o) {
  if (!emissorLigado(db)) throw new Error('A integração com o emissor de nota não está ligada.');
  if (!emissor) throw new Error('A integração está ligada, mas o conector do emissor ainda não foi instalado.');
  if (!o || o.etapa !== 'faturada') throw new Error('Emita a nota com a OS faturada.');
  const r = await emissor(o, db);
  if (!r || !txt(r.numero, 40)) throw new Error('O emissor não devolveu o número da nota.');
  o.fiscal = Object.assign({ numero: '', link: '', provedor: '' }, ehObj(o.fiscal) ? o.fiscal : {}, { numero: txt(r.numero, 40), link: txt(r.link, 300), provedor: txt(r.provedor || db.integracoes.emissor.provedor, 60) });
  return o.fiscal;
}
export function ligarEmissor(db, ligado, provedor) {
  if (!ehObj(db.integracoes)) db.integracoes = {};
  db.integracoes.emissor = { ligado: !!ligado, provedor: txt(provedor || (db.integracoes.emissor && db.integracoes.emissor.provedor), 60) };
  return db.integracoes.emissor;
}
