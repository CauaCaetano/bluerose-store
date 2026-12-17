// Hersa · custos (F10) e comissão (F15): custo real por hectare, resultado por OS/drone/piloto/cliente/mês, preço mínimo
// e comissão de piloto por regra. Sem DOM e sem nucleo.js: roda no navegador e no Node (testes).
//
// De onde vêm os dados: cada função aceita o documento da empresa (db) como último argumento. Sem ele, usa o que
// usarDados(db) guardou ou, no app, window.veltriaDados() (o db vivo do nucleo).
//
// Regra de ouro: custo que a empresa não informou NUNCA vira número de exemplo. A linha sai com valor null e
// "falta informar ...", e o resultado fica marcado incompleto (a conta mostra o que já se sabe, mas avisa).
//
// API
//   resultadoOS(os, db?, periodo?)  os = ordem | aplicação | id; com período, só as aplicações dele. Devolve { areaHa, receita, custo, resultado, custoHa,
//                                   resultadoHa, custoFixoHa, precoEmpate, precoMinimo, incompleto, faltam[], linhas[] }.
//                                   Cada linha: { chave, grupo, rotulo, conta, valor|null, falta|null, droneId?, pilotoId? }.
//   custoHa(os, db?)                R$/ha (número; parcial se incompleto) ou null sem área.
//   precoMinimo(custoHa, imposto%, margem%, cartao%) ou precoMinimo({ custoHa, imposto, margem, taxaCartao })
//                                   = custo/ha ÷ (1 − imposto − cartão − margem). null se faltar algo ou se a soma ≥ 100%.
//   resultadoPor(dim, periodo, db?) dim: 'os' | 'drone' | 'piloto' | 'cliente' | 'mes'. Lista somada por chave.
//   comissao(piloto, periodo, db?)  { pessoaId, nome, itens[], total, semRegra, incompleto } para pagar no período.
//   periodoDe(x)                    'AAAA-MM' | 'AAAA' | '12m' | { ini, fim } -> { ini, fim, rotulo } (datas AAAA-MM-DD).
//   ligarFrota(fn)                  troca a fonte de custo de manutenção (padrão: custosAtivo de frota.js, se existir).
//
// Regras de comissão (pessoa.comissao.regras[]): { tipo, valor }
//   'ha'           R$ por hectare voado pelo piloto
//   'os'           R$ por OS em que o piloto voou
//   'pct_valor'    % do valor da aplicação, na parte do piloto
//   'pct_recebido' % só do que o produtor já pagou (parcela paga), na parte do piloto
//   'diaria_min'   diária mínima: no dia em que voou, se a soma de 'ha', 'os' e 'pct_valor' ficar abaixo, paga a diária
//   'nenhuma'      sem comissão (salário fixo; o custo da equipe entra na diária)
// Dois pilotos na mesma aplicação dividem pela área de cada voo (voo.areaHa; sem isso, a cobertura do trajeto).
import { cobertura, hashGeom } from './geo.js';
import { diaMais } from './tempo.js';

// ---------------------------------------------------------------- fonte dos dados
let fonte = null;
export function usarDados(db) { fonte = db || null; }
const dbDe = (d) => d || fonte || (typeof globalThis.veltriaDados === 'function' ? globalThis.veltriaDados() : null) || {};

// manutenção vem do P8 (frota.js: custosAtivo(id, periodo)). Import opcional: sem o arquivo, soma db.manutencoes.
let custosAtivoExt = null;
export function ligarFrota(fn) { custosAtivoExt = typeof fn === 'function' ? fn : null; }
const ARQ_FROTA = './frota.js';
export const frotaPronta = import(new URL(ARQ_FROTA, import.meta.url).href)
  .then((m) => { if (!custosAtivoExt && m && typeof m.custosAtivo === 'function') custosAtivoExt = m.custosAtivo; return !!custosAtivoExt; })
  .catch(() => false);

// ---------------------------------------------------------------- utilidades
const lista = (x) => (Array.isArray(x) ? x : []);
const ehObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const informado = (v) => v !== null && v !== undefined && v !== '' && isFinite(+v);
const nv = (v) => (informado(v) ? +v : null);
const r2 = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;
const soma = (l, f) => l.reduce((s, x) => s + (f ? f(x) : x), 0);
const nf = (c) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const R = (v) => `R$ ${nf(2).format(v || 0)}`;
const N1 = (v) => nf(1).format(v || 0), N2 = (v) => nf(2).format(v || 0);
const hm = (h) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(h || '')); return m ? +m[1] * 60 + +m[2] : null; };
const acha = (db, col, id) => lista(db[col]).find((x) => x && x.id === id) || null;
const custosCfg = (db) => (db.cfg && ehObj(db.cfg.custos) ? db.cfg.custos : {});
const nomeDrone = (db, id) => (acha(db, 'drones', id) || {}).nome || 'drone sem cadastro';
const nomePessoa = (db, id) => (acha(db, 'pessoas', id) || {}).nome || 'piloto sem cadastro';

export function periodoDe(x) {
  if (ehObj(x) && x.ini && x.fim) return { ini: x.ini, fim: x.fim, rotulo: x.rotulo || `${x.ini} a ${x.fim}` };
  const s = String(x || '');
  if (/^\d{4}-\d{2}$/.test(s)) {
    const [a, m] = s.split('-').map(Number), ult = new Date(Date.UTC(a, m, 0)).getUTCDate();
    return { ini: `${s}-01`, fim: `${s}-${String(ult).padStart(2, '0')}`, rotulo: s };
  }
  if (/^\d{4}$/.test(s)) return { ini: `${s}-01-01`, fim: `${s}-12-31`, rotulo: s };
  return null; // sem período = tudo
}
const noPeriodo = (dia, p) => !p || (!!dia && dia >= p.ini && dia <= p.fim);

// ---------------------------------------------------------------- aplicação: área, partes por voo, receita
// a cobertura do trajeto é a conta cara: guarda pelo desenho do talhão e pelos voos (mudou algo, a chave muda)
const cobCache = new Map();
// desenho completo do talhão (todas as glebas, menos os buracos); talhão antigo só tem t.pol
const formaDe = (t) => (t.geom && Array.isArray(t.geom.coords) && t.geom.coords.length ? t.geom : t.pol);
const temForma = (t) => !!t && (t.geom && Array.isArray(t.geom.coords) && t.geom.coords.length ? true : lista(t.pol).length >= 3);
function cob(t, voos, larg) {
  const forma = formaDe(t);
  const k = `${t.id}:${hashGeom(forma)}|` + voos.map((v) => `${v.id}:${v.linha.length}:${v.linha[0]}:${v.linha[v.linha.length - 1]}:${v.largura || larg}`).join(',');
  if (!cobCache.has(k)) {
    if (cobCache.size > 500) cobCache.clear();
    let x = 0; try { x = cobertura(forma, voos.map((v) => ({ linha: v.linha, largura: v.largura || larg }))).coberto || 0; } catch (e) { x = 0; }
    cobCache.set(k, x);
  }
  return cobCache.get(k);
}
const concluida = (a) => a && a.status === 'concluida';
function areaAplicacao(db, a) {
  if (a.lacre && informado(a.areaHa)) return +a.areaHa;
  const voos = lista(a.voos), comLinha = voos.filter((v) => lista(v.linha).length > 1);
  const manual = soma(voos.filter((v) => !(lista(v.linha).length > 1)), (v) => +v.areaHa || 0);
  let cobT = 0;
  const t = acha(db, 'talhoes', a.talhaoId);
  if (comLinha.length && temForma(t)) {
    cobT = cob(t, comLinha, (db.cfg && db.cfg.largura) || 7);
  }
  const total = cobT + manual;
  if (!total && informado(a.areaHa)) return +a.areaHa;
  return Math.round(total * 10) / 10;
}
function areaVoo(db, a, v) {
  if (informado(v.areaHa)) return +v.areaHa;
  const t = acha(db, 'talhoes', a.talhaoId);
  if (lista(v.linha).length > 1 && temForma(t)) {
    return cob(t, [v], (db.cfg && db.cfg.largura) || 7);
  }
  return 0;
}
// partes da aplicação por voo: { droneId, pilotoId, share, areaHa, minutos, ciclos }. share pela área de cada voo
// (sem área, pelos minutos; sem nada, partes iguais). A soma das partes = área da aplicação.
function partesDe(db, a, area) {
  const voos = lista(a.voos);
  if (!voos.length) {
    const eq = lista(a.equipe), dr = lista(a.drones);
    return eq.length || dr.length ? [{ droneId: dr[0] || null, pilotoId: eq[0] || null, share: 1, areaHa: area, minutos: 0, ciclos: null, vooId: null }] : [];
  }
  const areas = voos.map((v) => areaVoo(db, a, v)), sa = soma(areas);
  const mins = voos.map((v) => +v.minutos || 0), sm = soma(mins);
  return voos.map((v, i) => {
    const share = sa > 0 ? areas[i] / sa : sm > 0 ? mins[i] / sm : 1 / voos.length;
    return { vooId: v.id, droneId: v.droneId || null, pilotoId: v.pilotoId || null, share, areaHa: area * share, minutos: mins[i], ciclos: nv(v.ciclosUsados) };
  });
}
const ordemDe = (db, a) => (a.ordemId && acha(db, 'ordens', a.ordemId)) || null;
function precoHaDe(db, a) {
  const c = acha(db, 'contratos', a.contratoId), o = ordemDe(db, a);
  if (c && informado(c.precoHa)) return +c.precoHa;
  if (o && o.orcamento && informado(o.orcamento.precoHa)) return +o.orcamento.precoHa;
  return nv(db.cfg && db.cfg.precoHa);
}
function receitaDe(db, a, area) {
  if (a.cobranca && +a.cobranca.valor > 0) return +a.cobranca.valor;
  // OS com mais de uma aplicação: o valor da OS se divide pela área de cada uma
  const o = ordemDe(db, a);
  let share = 1;
  if (o) {
    const irmas = lista(db.aplicacoes).filter((x) => x && x.ordemId === o.id && x.status === 'concluida' && x.id !== a.id);
    const tot = soma(irmas, (x) => areaAplicacao(db, x)) + area;
    if (irmas.length && tot > 0) share = area / tot;
    // faturada: vale o que foi faturado (soma das parcelas), não a conta de área × preço
    const ps = lista(o.cobranca && o.cobranca.parcelas);
    if ((o.etapa === 'faturada' || o.etapa === 'recebida') && ps.length && ps.every((q) => q && +q.valor > 0)) return r2(soma(ps, (q) => +q.valor) * share);
  }
  const p = precoHaDe(db, a);
  if (p == null) return 0;
  // ainda não faturada: área × preço + deslocamento (ida e volta) do orçamento
  const orc = (o && o.orcamento) || {}, desloc = Math.max(0, +orc.km || 0) * 2 * Math.max(0, +orc.kmPreco || 0);
  return r2(area * p + desloc * share);
}
function clienteDe(db, a, o) {
  if (o && o.clienteId) return o.clienteId;
  const c = acha(db, 'contratos', a && a.contratoId); if (c && c.clienteId) return c.clienteId;
  const t = a && acha(db, 'talhoes', a.talhaoId), f = t && acha(db, 'fazendas', t.fazendaId);
  return (f && f.clienteId) || null;
}

// ---------------------------------------------------------------- índices (uma passada por conta)
function indice(db) {
  const aps = lista(db.aplicacoes).filter((a) => ehObj(a));
  const feitas = aps.filter(concluida);
  const info = new Map();
  feitas.forEach((a) => { const area = areaAplicacao(db, a); info.set(a.id, { a, area, partes: partesDe(db, a, area), receita: receitaDe(db, a, area) }); });
  const porDia = new Map();
  feitas.forEach((a) => { if (!porDia.has(a.dia)) porDia.set(a.dia, []); porDia.get(a.dia).push(a); });
  return { aps, feitas, info, porDia, ix: (a) => info.get(a.id) || (() => { const area = areaAplicacao(db, a); return { a, area, partes: partesDe(db, a, area), receita: receitaDe(db, a, area) }; })() };
}

// ---------------------------------------------------------------- manutenção (P8) com reserva local
function normCusto(r) {
  if (r == null) return null;
  if (typeof r === 'number') return isFinite(r) ? { total: r, n: null } : null;
  if (Array.isArray(r)) return { total: soma(r, (x) => +(x && (x.custo != null ? x.custo : x.valor)) || 0), n: r.length };
  if (ehObj(r)) {
    // frota.js (P8) devolve { manutencao, depreciacao, total }: aqui só a manutenção (a depreciação tem linha própria)
    if (informado(r.manutencao)) return { total: +r.manutencao, n: null };
    const itens = lista(r.itens || r.manutencoes);
    const t = informado(r.total) ? +r.total : informado(r.custo) ? +r.custo : soma(itens, (x) => +(x && (x.custo != null ? x.custo : x.valor)) || 0);
    return { total: t, n: itens.length || null };
  }
  return null;
}
function manutencaoDoAtivo(db, id, periodo) {
  const fn = custosAtivoExt || (globalThis.hersaFrota && typeof globalThis.hersaFrota.custosAtivo === 'function' ? globalThis.hersaFrota.custosAtivo : null);
  if (fn) { try { const r = normCusto(fn(id, periodo, db)); if (r) return r; } catch (e) { /* cai na conta local */ } }
  const ms = lista(db.manutencoes).filter((m) => m && m.ativoId === id && noPeriodo(m.data, periodo));
  return { total: soma(ms, (m) => +m.custo || 0), n: ms.length };
}

// ---------------------------------------------------------------- comissão de uma pessoa numa aplicação
const TIPOS = { ha: 'R$/ha voado', os: 'R$ por OS', pct_valor: '% do valor', pct_recebido: '% do recebido', diaria_min: 'diária mínima', nenhuma: 'sem comissão' };
export const TIPOS_COMISSAO = TIPOS;
const regrasDe = (p) => lista(p && p.comissao && p.comissao.regras).filter((r) => r && TIPOS[r.tipo]);

// pagamentos recebidos: parcelas pagas da OS (ordem.cobranca.parcelas) e cobranças pagas da aplicação
function pagamentos(db, I) {
  const out = [];
  const ordensComParcela = new Set();
  lista(db.ordens).forEach((o) => {
    const ps = lista(o && o.cobranca && o.cobranca.parcelas);
    if (!ps.length) return;
    ordensComParcela.add(o.id);
    ps.forEach((p, i) => { if (p && p.pagoEm && +p.valor > 0) out.push({ ordemId: o.id, apId: null, valor: +p.valor, pagoEm: String(p.pagoEm).slice(0, 10), rot: `parcela ${i + 1}` }); });
  });
  I.feitas.forEach((a) => {
    if (a.ordemId && ordensComParcela.has(a.ordemId)) return;
    const c = a.cobranca; if (!c || !c.pago) return;
    out.push({ ordemId: a.ordemId || null, apId: a.id, valor: I.ix(a).receita, pagoEm: String(c.pagoEm || a.dia || '').slice(0, 10), rot: 'pagamento' });
  });
  return out;
}
const areaPessoa = (pi, pid) => soma(pi.partes.filter((x) => x.pilotoId === pid), (x) => x.areaHa);
const sharePessoa = (pi, pid) => soma(pi.partes.filter((x) => x.pilotoId === pid), (x) => x.share);

// parte de produção (ha, os, pct_valor) de uma pessoa numa aplicação. base 'recebido' usa só o que foi pago (relatório);
// base 'valor' (resultado da OS) conta o % do recebido sobre o valor inteiro, que é o que a empresa vai pagar.
function producao(db, I, p, a, incluiPctValor) {
  const pi = I.ix(a), area = areaPessoa(pi, p.id), sh = sharePessoa(pi, p.id), out = [];
  if (!(sh > 0)) return out;
  regrasDe(p).forEach((r) => {
    const v = nv(r.valor);
    if (r.tipo === 'ha') out.push({ regra: 'ha', valor: v == null ? null : r2(v * area), conta: `${N1(area)} ha × ${R(v)}` });
    else if (r.tipo === 'os') {
      const doMesmo = a.ordemId ? I.feitas.filter((x) => x.ordemId === a.ordemId && sharePessoa(I.ix(x), p.id) > 0).length : 1;
      out.push({ regra: 'os', valor: v == null ? null : r2(v / Math.max(1, doMesmo)), conta: doMesmo > 1 ? `${R(v)} por OS ÷ ${doMesmo} aplicações` : `${R(v)} por OS` });
    } else if (r.tipo === 'pct_valor' || (r.tipo === 'pct_recebido' && incluiPctValor)) {
      const base = pi.receita * sh;
      out.push({ regra: r.tipo, valor: v == null ? null : r2(base * v / 100), conta: `${N2(v)}% de ${R(base)}${sh < 1 ? ` (parte do piloto: ${N1(sh * 100)}% da área)` : ''}${r.tipo === 'pct_recebido' ? ', paga conforme o produtor paga' : ''}` });
    }
  });
  return out;
}
// diária mínima do dia: complemento para chegar à diária, repartido pelas aplicações do dia pela área do piloto
function complementoDiaria(db, I, p, dia) {
  const r = regrasDe(p).find((x) => x.tipo === 'diaria_min'); if (!r) return null;
  const v = nv(r.valor); if (v == null) return { falta: true, porAp: new Map() };
  const doDia = (I.porDia.get(dia) || []).filter((a) => sharePessoa(I.ix(a), p.id) > 0);
  if (!doDia.length) return null;
  const prod = soma(doDia, (a) => soma(producao(db, I, p, a, false), (x) => x.valor || 0));
  const falta = Math.max(0, v - prod), aTot = soma(doDia, (a) => areaPessoa(I.ix(a), p.id));
  const porAp = new Map(doDia.map((a) => [a.id, falta ? r2(falta * (aTot ? areaPessoa(I.ix(a), p.id) / aTot : 1 / doDia.length)) : 0]));
  return { falta: false, porAp, prod, minimo: v };
}

// ---------------------------------------------------------------- linhas de custo de UMA aplicação
function linhasAp(db, I, a) {
  const c = custosCfg(db), pi = I.ix(a), area = pi.area, L = [];
  const add = (l) => L.push(Object.assign({ falta: null, valor: null, conta: '' }, l));
  const faltam = (itens) => itens.filter(Boolean).join(', ');

  // por drone: depreciação, bateria, manutenção
  const drones = [...new Set(pi.partes.map((x) => x.droneId).filter(Boolean))];
  drones.forEach((did) => {
    const d = acha(db, 'drones', did) || {}, nome = nomeDrone(db, did);
    const ps = pi.partes.filter((x) => x.droneId === did), aD = soma(ps, (x) => x.areaHa), hD = soma(ps, (x) => x.minutos) / 60;
    // depreciação
    const vc = nv(d.valorCompra), vr = nv(d.valorResidual), vu = ehObj(d.vidaUtil) ? d.vidaUtil : null;
    const vuHa = vu && nv(vu.ha), vuH = vu && nv(vu.horas);
    const fDep = faltam([vc == null && `valor de compra do ${nome}`, vr == null && `valor de revenda (residual) do ${nome}`, !(vuHa > 0 || vuH > 0) && `vida útil do ${nome} (em ha ou horas)`]);
    if (fDep) add({ chave: `dep:${did}`, grupo: 'drone', droneId: did, rotulo: `Depreciação · ${nome}`, falta: fDep });
    else if (vuHa > 0) { const k = (vc - vr) / vuHa; add({ chave: `dep:${did}`, grupo: 'drone', droneId: did, rotulo: `Depreciação · ${nome}`, valor: r2(k * aD), conta: `(${R(vc)} − ${R(vr)}) ÷ ${nf(0).format(vuHa)} ha = ${R(k)}/ha × ${N1(aD)} ha` }); }
    else { const k = (vc - vr) / vuH; add({ chave: `dep:${did}`, grupo: 'drone', droneId: did, rotulo: `Depreciação · ${nome}`, valor: r2(k * hD), conta: `(${R(vc)} − ${R(vr)}) ÷ ${nf(0).format(vuH)} h = ${R(k)}/h × ${N1(hD)} h` }); }
    // bateria: custo por ciclo × ciclos usados
    let cc = nv(d.custoCiclo), ccOrigem = 'custo por ciclo informado';
    if (cc == null) {
      const bs = lista(db.baterias).filter((b) => b && (b.droneId === did || (b.droneModelo && b.droneModelo === d.modelo)) && +b.preco > 0 && +b.ciclosLimite > 0);
      if (bs.length) { cc = soma(bs, (b) => b.preco / b.ciclosLimite) / bs.length; ccOrigem = `preço ÷ limite de ciclos de ${bs.length} bateria(s)`; }
    }
    const temCiclos = ps.every((x) => x.ciclos != null), hpc = nv(d.haPorCiclo);
    const ciclos = temCiclos ? soma(ps, (x) => x.ciclos) : hpc > 0 ? aD / hpc : null;
    const fBat = faltam([cc == null && `custo por ciclo de bateria do ${nome}`, ciclos == null && `ciclos de bateria do voo (ou ha por ciclo do ${nome})`]);
    if (fBat) add({ chave: `bat:${did}`, grupo: 'drone', droneId: did, rotulo: `Bateria · ${nome}`, falta: fBat });
    else add({ chave: `bat:${did}`, grupo: 'drone', droneId: did, rotulo: `Bateria · ${nome}`, valor: r2(cc * ciclos), conta: `${N1(ciclos)} ciclos × ${R(cc)} (${temCiclos ? 'ciclos dos voos' : `${N1(hpc)} ha por ciclo`}; ${ccOrigem})` });
    // manutenção lançada nos 12 meses até o dia, rateada pelos ha que o drone voou nesses 12 meses
    const per = { ini: diaMais(a.dia, -364), fim: a.dia }; per.de = per.ini; per.ate = per.fim; // de/ate: formato do frota.js
    const m = manutencaoDoAtivo(db, did, per);
    const aAno = soma(I.feitas.filter((x) => noPeriodo(x.dia, per)), (x) => soma(I.ix(x).partes.filter((y) => y.droneId === did), (y) => y.areaHa));
    if (!m.total) add({ chave: `man:${did}`, grupo: 'drone', droneId: did, rotulo: `Manutenção · ${nome}`, valor: 0, conta: 'nenhuma manutenção lançada nos 12 meses' });
    else { const k = aAno > 0 ? m.total / aAno : 0; add({ chave: `man:${did}`, grupo: 'drone', droneId: did, rotulo: `Manutenção · ${nome}`, valor: r2(k * aD), conta: `${R(m.total)} em 12 meses ÷ ${N1(aAno)} ha voados = ${R(k)}/ha × ${N1(aD)} ha` }); }
  });
  if (!drones.length) add({ chave: 'dep:?', grupo: 'drone', rotulo: 'Drone', falta: 'qual drone voou (voo sem drone)' });

  // operação: gerador e veículo
  const iniM = hm(a.ini), fimM = hm(a.fim);
  const horas = iniM != null && fimM != null && fimM > iniM ? (fimM - iniM) / 60 : soma(lista(a.voos), (v) => +v.minutos || 0) / 60;
  const gl = nv(c.geradorLh), cl = nv(c.combustivelRsL);
  if (gl == null || cl == null) add({ chave: 'ger', grupo: 'operacao', rotulo: 'Gerador', falta: faltam([gl == null && 'consumo do gerador (L/h)', cl == null && 'preço do combustível (R$/L)']) });
  else add({ chave: 'ger', grupo: 'operacao', rotulo: 'Gerador', valor: r2(gl * horas * cl), conta: `${N1(horas)} h × ${N1(gl)} L/h × ${R(cl)}/L` });
  const o = ordemDe(db, a), rk = nv(c.veiculoRsKm);
  let km = nv(a.km), kmConta = '';
  if (km != null) kmConta = `${N1(km)} km`;
  else if (o && o.orcamento && informado(o.orcamento.km)) {
    const mesmoDia = I.feitas.filter((x) => x.ordemId === o.id && x.dia === a.dia), at = soma(mesmoDia, (x) => I.ix(x).area);
    const parte = at > 0 ? area / at : 1 / Math.max(1, mesmoDia.length);
    km = +o.orcamento.km * 2 * parte; kmConta = parte < 1 ? `${N1(+o.orcamento.km)} km de ida × 2 (ida e volta) × ${N1(parte * 100)}% do dia` : `${N1(+o.orcamento.km)} km de ida × 2 (ida e volta)`;
  }
  if (km == null || rk == null) add({ chave: 'vei', grupo: 'operacao', rotulo: 'Veículo', falta: faltam([km == null && `km rodados (ida e volta) da ${o ? o.num || 'OS' : 'aplicação'}`, rk == null && 'custo do veículo (R$/km)']) });
  else add({ chave: 'vei', grupo: 'operacao', rotulo: 'Veículo', valor: r2(km * rk), conta: `${kmConta} × ${R(rk)}/km` });

  // equipe: diária do dia (repartida entre as aplicações do dia pela área) e comissão de cada piloto
  const di = nv(c.diaria);
  if (di == null) add({ chave: 'dia', grupo: 'equipe', rotulo: 'Diária da equipe', falta: 'diária da equipe (R$ por dia de campo)' });
  else {
    const dd = I.porDia.get(a.dia) || [], doDia = dd.includes(a) ? dd : dd.concat(a), at = soma(doDia, (x) => I.ix(x).area), parte = at > 0 ? area / at : 1 / Math.max(1, doDia.length);
    add({ chave: 'dia', grupo: 'equipe', rotulo: 'Diária da equipe', valor: r2(di * parte), conta: parte < 1 ? `${R(di)} × ${N1(parte * 100)}% (${doDia.length} aplicações no dia)` : `${R(di)} × 1 dia` });
  }
  const pilotos = [...new Set(pi.partes.map((x) => x.pilotoId).filter(Boolean))];
  pilotos.forEach((pid) => {
    const p = acha(db, 'pessoas', pid), nome = nomePessoa(db, pid), rs = regrasDe(p);
    const base = { chave: `com:${pid}`, grupo: 'equipe', pilotoId: pid, rotulo: `Comissão · ${nome}` };
    if (!p || !rs.length) { add(Object.assign(base, { falta: `regra de comissão de ${nome} (ou "sem comissão")` })); return; }
    if (rs.every((r) => r.tipo === 'nenhuma')) { add(Object.assign(base, { valor: 0, conta: 'sem comissão' })); return; }
    const partes = producao(db, I, p, a, true), comp = complementoDiaria(db, I, p, a.dia);
    const semValor = partes.some((x) => x.valor == null) || (comp && comp.falta);
    if (semValor) { add(Object.assign(base, { falta: `valor da regra de comissão de ${nome}` })); return; }
    const extra = comp ? comp.porAp.get(a.id) || 0 : 0;
    const contas = partes.map((x) => x.conta).concat(extra ? [`complemento da diária mínima ${R(extra)}`] : []);
    add(Object.assign(base, { valor: r2(soma(partes, (x) => x.valor) + extra), conta: contas.join(' + ') || 'nenhuma regra se aplica' }));
  });

  // empresa: seguro rateado pela área esperada da safra
  const sa = nv(c.seguroAno), as = nv(c.areaSafraHa);
  if (sa == null || !(as > 0)) add({ chave: 'seg', grupo: 'empresa', rotulo: 'Seguro', falta: faltam([sa == null && 'seguro (R$ por ano)', !(as > 0) && 'área esperada da safra (ha)']) });
  else add({ chave: 'seg', grupo: 'empresa', rotulo: 'Seguro', valor: r2(sa / as * area), conta: `${R(sa)} ÷ ${nf(0).format(as)} ha = ${R(sa / as)}/ha × ${N1(area)} ha` });

  // insumo fornecido pela empresa (o do produtor não entra)
  const rc = acha(db, 'receitas', a.receitaId);
  const itens = rc ? (lista(rc.itens).length ? lista(rc.itens) : rc.produtoId ? [{ produtoId: rc.produtoId, dose: rc.dose }] : []) : [];
  itens.forEach((it) => {
    const pr = acha(db, 'produtos', it.produtoId); if (!pr || pr.fornecidoPor !== 'empresa') return;
    const qtd = itens.length === 1 && informado(a.produtoL) && !a.produtoEstimado ? +a.produtoL : nv(it.dose) != null ? +it.dose * area : null;
    const pu = nv(pr.precoUnit), ch = `ins:${pr.id}`;
    if (qtd == null || pu == null) add({ chave: ch, grupo: 'operacao', rotulo: `Produto · ${pr.nome}`, falta: faltam([pu == null && `preço do produto ${pr.nome}`, qtd == null && `quantidade usada de ${pr.nome}`]) });
    else add({ chave: ch, grupo: 'operacao', rotulo: `Produto · ${pr.nome}`, valor: r2(qtd * pu), conta: `${N2(qtd)} × ${R(pu)}` });
  });

  // % sobre o valor: imposto e taxa de cartão
  const im = nv(c.imposto), tc = nv(c.taxaCartao);
  if (im == null) add({ chave: 'imp', grupo: 'empresa', rotulo: 'Imposto', falta: 'imposto (% sobre o valor)', pct: true });
  else add({ chave: 'imp', grupo: 'empresa', rotulo: 'Imposto', valor: r2(pi.receita * im / 100), conta: `${N2(im)}% de ${R(pi.receita)}`, pct: true });
  if (tc == null) add({ chave: 'car', grupo: 'empresa', rotulo: 'Taxa de cartão/maquininha', falta: 'taxa de cartão (% sobre o valor; 0 se não usa)', pct: true });
  else add({ chave: 'car', grupo: 'empresa', rotulo: 'Taxa de cartão/maquininha', valor: r2(pi.receita * tc / 100), conta: `${N2(tc)}% de ${R(pi.receita)}`, pct: true });
  return L;
}

// despesas lançadas na OS ou na aplicação (db.despesas com ordemId/aplicacaoId)
function despesasDe(db, filtro) {
  return lista(db.despesas).filter((d) => d && filtro(d) && informado(d.valor)).map((d) => ({
    chave: `des:${d.id}`, grupo: 'outros', rotulo: `Despesa · ${d.categoria || d.descricao || 'outros'}`, valor: r2(+d.valor), falta: null,
    conta: [d.descricao && d.descricao !== d.categoria ? d.descricao : '', d.data ? String(d.data).slice(0, 10).split('-').reverse().join('/') : ''].filter(Boolean).join(' · ') || 'lançada na OS',
  }));
}

// junta linhas com a mesma chave (várias aplicações da mesma OS)
function juntar(linhas) {
  const m = new Map();
  linhas.forEach((l) => {
    const x = m.get(l.chave);
    if (!x) { m.set(l.chave, Object.assign({ n: 1 }, l)); return; }
    x.n += 1;
    if (l.falta || x.falta) { x.falta = [x.falta, l.falta].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', '); x.valor = null; }
    else x.valor = r2(x.valor + l.valor);
    x.conta = `soma de ${x.n} aplicações`;
  });
  return [...m.values()];
}
const ORDEM_GRUPO = { drone: 1, operacao: 2, equipe: 3, empresa: 4, outros: 5 };

function fechar(linhas, area, receita, db) {
  const c = custosCfg(db);
  const custo = r2(soma(linhas, (l) => l.valor || 0));
  const fixo = soma(linhas.filter((l) => !l.pct), (l) => l.valor || 0);
  const faltam = [...new Set(linhas.filter((l) => l.falta).flatMap((l) => l.falta.split(', ')))];
  const custoFixoHa = area > 0 ? r2(fixo / area) : null;
  const im = nv(c.imposto), tc = nv(c.taxaCartao), mg = nv(c.margemAlvo);
  return {
    areaHa: Math.round(area * 10) / 10, receita: r2(receita), custo, resultado: r2(receita - custo),
    custoHa: area > 0 ? r2(custo / area) : null, resultadoHa: area > 0 ? r2((receita - custo) / area) : null, custoFixoHa,
    precoEmpate: custoFixoHa == null || im == null || tc == null ? null : precoMinimo(custoFixoHa, im, 0, tc),
    precoMinimo: custoFixoHa == null || im == null || tc == null || mg == null ? null : precoMinimo(custoFixoHa, im, mg, tc),
    incompleto: faltam.length > 0, faltam,
    linhas: linhas.slice().sort((a, b) => (ORDEM_GRUPO[a.grupo] || 9) - (ORDEM_GRUPO[b.grupo] || 9)),
  };
}

// ---------------------------------------------------------------- API
export function precoMinimo(custo, imposto, margem, taxaCartao) {
  if (ehObj(custo)) ({ custoHa: custo, imposto, margem, taxaCartao } = custo);
  if (!informado(custo) || !informado(imposto) || !informado(margem)) return null;
  const d = 1 - (+imposto + +margem + (+taxaCartao || 0)) / 100;
  return d > 0 ? r2(+custo / d) : null;
}

// resultado de uma aplicação (com a parte dela nas despesas da OS)
function resultadoAp(db, I, a) {
  const pi = I.ix(a), linhas = linhasAp(db, I, a).concat(despesasDe(db, (d) => d.aplicacaoId === a.id));
  const o = ordemDe(db, a);
  if (o) {
    const irmas = I.feitas.filter((x) => x.ordemId === o.id), at = soma(irmas, (x) => I.ix(x).area);
    const parte = at > 0 ? pi.area / at : 1 / Math.max(1, irmas.length);
    despesasDe(db, (d) => d.ordemId === o.id && !d.aplicacaoId).forEach((l) => linhas.push(Object.assign(l, { valor: r2(l.valor * parte), conta: parte < 1 ? `${l.conta} · ${N1(parte * 100)}% da OS` : l.conta })));
  }
  return Object.assign(fechar(linhas, pi.area, pi.receita, db), { aplicacaoId: a.id, ordemId: a.ordemId || null, dia: a.dia, partes: pi.partes });
}

export function resultadoOS(os, dbArg, periodo) {
  const db = dbDe(dbArg), I = indice(db), per = periodo == null ? null : periodoDe(periodo);
  let o = typeof os === 'string' ? acha(db, 'ordens', os) || acha(db, 'aplicacoes', os) : os;
  if (!o) return null;
  if (Array.isArray(o.voos) || o.talhaoId) { // é uma aplicação
    const r = resultadoAp(db, I, o);
    return Object.assign(r, { tipo: 'aplicacao', id: o.id, clienteId: clienteDe(db, o, ordemDe(db, o)) });
  }
  const aps = I.feitas.filter((a) => (a.ordemId === o.id || lista(o.aplicacaoIds).includes(a.id)) && noPeriodo(a.dia, per));
  const rs = aps.map((a) => resultadoAp(db, I, a));
  let linhas = juntar(rs.flatMap((r) => r.linhas));
  if (!aps.length) linhas = despesasDe(db, (d) => d.ordemId === o.id);
  const r = fechar(linhas, soma(rs, (x) => x.areaHa), soma(rs, (x) => x.receita), db);
  return Object.assign(r, { tipo: 'ordem', id: o.id, num: o.num || '', clienteId: clienteDe(db, aps[0], o), aplicacoes: rs, semAplicacao: !aps.length });
}

export function custoHa(os, dbArg) { const r = resultadoOS(os, dbArg); return r ? r.custoHa : null; }

// soma por dimensão: drone e piloto recebem a parte da área de cada voo; linha com dono (depreciação do drone,
// comissão do piloto) vai inteira para o dono; o resto divide pela área.
export function resultadoPor(dim, periodo, dbArg) {
  const db = dbDe(dbArg), I = indice(db), per = periodo == null ? null : periodoDe(periodo);
  const aps = I.feitas.filter((a) => noPeriodo(a.dia, per));
  const tot = new Map();
  const conta = (k, nome, area, receita, custo, inc, faltam, ap) => {
    if (!tot.has(k)) tot.set(k, { chave: k, nome, areaHa: 0, receita: 0, custo: 0, incompleto: false, faltam: new Set(), aps: new Set() });
    const t = tot.get(k); t.areaHa += area; t.receita += receita; t.custo += custo; t.incompleto = t.incompleto || inc; faltam.forEach((f) => t.faltam.add(f)); if (ap) t.aps.add(ap);
  };
  aps.forEach((a) => {
    const r = resultadoAp(db, I, a), o = ordemDe(db, a);
    if (dim === 'drone' || dim === 'piloto') {
      const campo = dim === 'drone' ? 'droneId' : 'pilotoId';
      const grupos = new Map(); r.partes.forEach((p) => { const k = p[campo] || '?'; grupos.set(k, (grupos.get(k) || 0) + p.share); });
      if (!grupos.size) grupos.set('?', 1);
      grupos.forEach((sh, k) => {
        const minhas = r.linhas.filter((l) => l[campo] === k), soltas = r.linhas.filter((l) => !l[campo]);
        const custo = soma(minhas, (l) => l.valor || 0) + soma(soltas, (l) => (l.valor || 0) * sh);
        const fs = minhas.concat(soltas).filter((l) => l.falta).flatMap((l) => l.falta.split(', '));
        const nome = k === '?' ? (dim === 'drone' ? 'sem drone' : 'sem piloto') : dim === 'drone' ? nomeDrone(db, k) : nomePessoa(db, k);
        conta(k, nome, r.areaHa * sh, r.receita * sh, custo, fs.length > 0, fs, a.id);
      });
      return;
    }
    let k, nome;
    if (dim === 'cliente') { k = clienteDe(db, a, o) || '?'; nome = k === '?' ? 'sem cliente' : (acha(db, 'clientes', k) || {}).nome || 'cliente sem cadastro'; }
    else if (dim === 'mes') { k = String(a.dia || '').slice(0, 7) || '?'; nome = k; }
    else { k = o ? o.id : a.id; nome = o ? o.num || o.id : `aplicação ${a.dia || ''}`; }
    conta(k, nome, r.areaHa, r.receita, r.custo, r.incompleto, r.faltam, a.id);
  });
  return [...tot.values()].map((t) => ({
    chave: t.chave, nome: t.nome, areaHa: Math.round(t.areaHa * 10) / 10, receita: r2(t.receita), custo: r2(t.custo), resultado: r2(t.receita - t.custo),
    resultadoHa: t.areaHa > 0 ? r2((t.receita - t.custo) / t.areaHa) : null, custoHa: t.areaHa > 0 ? r2(t.custo / t.areaHa) : null,
    incompleto: t.incompleto, faltam: [...t.faltam], n: t.aps.size,
  })).sort((a, b) => (dim === 'mes' ? b.chave.localeCompare(a.chave) : a.resultado - b.resultado));
}

// comissão do período para pagar: produção nos dias voados no período + % do recebido nas parcelas pagas no período
export function comissao(piloto, periodo, dbArg) {
  const db = dbDe(dbArg), I = indice(db), per = periodo == null ? null : periodoDe(periodo);
  const p = typeof piloto === 'string' ? acha(db, 'pessoas', piloto) : piloto;
  if (!p) return null;
  const rs = regrasDe(p), itens = [];
  const out = { pessoaId: p.id, nome: p.nome || '', periodo: per, regras: rs, itens, total: 0, semRegra: !rs.length, incompleto: false };
  if (!rs.length || rs.every((r) => r.tipo === 'nenhuma')) return out;
  const minhas = I.feitas.filter((a) => noPeriodo(a.dia, per) && sharePessoa(I.ix(a), p.id) > 0).sort((a, b) => String(a.dia).localeCompare(String(b.dia)));
  const dias = new Set();
  minhas.forEach((a) => {
    const pi = I.ix(a), o = ordemDe(db, a);
    producao(db, I, p, a, false).forEach((x) => itens.push({ dia: a.dia, aplicacaoId: a.id, ordemId: a.ordemId || null, os: o ? o.num || '' : '', areaHa: Math.round(areaPessoa(pi, p.id) * 10) / 10, regra: x.regra, rotulo: TIPOS[x.regra], valor: x.valor, conta: x.conta }));
    dias.add(a.dia);
  });
  dias.forEach((dia) => {
    const c = complementoDiaria(db, I, p, dia); if (!c) return;
    if (c.falta) { itens.push({ dia, regra: 'diaria_min', rotulo: TIPOS.diaria_min, valor: null, conta: 'falta informar o valor da diária mínima' }); return; }
    const v = soma([...c.porAp.values()]);
    if (v > 0) itens.push({ dia, regra: 'diaria_min', rotulo: TIPOS.diaria_min, valor: r2(v), conta: `diária ${R(c.minimo)} − produção do dia ${R(c.prod)}` });
  });
  const rRec = rs.find((r) => r.tipo === 'pct_recebido');
  if (rRec) {
    const pct = nv(rRec.valor);
    pagamentos(db, I).filter((pg) => noPeriodo(pg.pagoEm, per)).forEach((pg) => {
      let sh;
      if (pg.apId) sh = sharePessoa(I.ix(I.info.get(pg.apId).a), p.id);
      else {
        const aps = I.feitas.filter((a) => a.ordemId === pg.ordemId), at = soma(aps, (a) => I.ix(a).area);
        sh = at > 0 ? soma(aps, (a) => areaPessoa(I.ix(a), p.id)) / at : 0;
      }
      if (!(sh > 0)) return;
      const o = pg.ordemId && acha(db, 'ordens', pg.ordemId), base = pg.valor * sh;
      itens.push({ dia: pg.pagoEm, aplicacaoId: pg.apId, ordemId: pg.ordemId, os: o ? o.num || '' : '', regra: 'pct_recebido', rotulo: TIPOS.pct_recebido,
        valor: pct == null ? null : r2(base * pct / 100), conta: `${pct == null ? '?' : N2(pct)}% de ${R(base)} (${pg.rot} paga${sh < 1 ? `, parte do piloto ${N1(sh * 100)}%` : ''})` });
    });
  }
  itens.sort((a, b) => String(a.dia).localeCompare(String(b.dia)));
  out.incompleto = itens.some((x) => x.valor == null);
  out.total = r2(soma(itens, (x) => x.valor || 0));
  return out;
}

// campos de custo da empresa (cfg.custos) com rótulo e unidade, para as telas
export const CAMPOS_CUSTO = [
  ['imposto', 'Imposto sobre o serviço', '%'], ['taxaCartao', 'Taxa de cartão/maquininha', '%'], ['margemAlvo', 'Margem que você quer', '%'],
  ['diaria', 'Diária da equipe (por dia de campo)', 'R$'], ['veiculoRsKm', 'Veículo (combustível + desgaste)', 'R$/km'],
  ['geradorLh', 'Consumo do gerador', 'L/h'], ['combustivelRsL', 'Combustível do gerador', 'R$/L'],
  ['seguroAno', 'Seguro (RETA, casco, RC) por ano', 'R$'], ['areaSafraHa', 'Área que espera fazer na safra', 'ha'],
];
export const CAMPOS_DRONE = [
  ['valorCompra', 'Valor pago no drone', 'R$'], ['valorResidual', 'Valor de revenda no fim da vida', 'R$'], ['vidaUtilHa', 'Vida útil', 'ha'],
  ['custoCiclo', 'Custo por ciclo de bateria', 'R$'], ['haPorCiclo', 'Hectares por ciclo de bateria', 'ha'],
];
