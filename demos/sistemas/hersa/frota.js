// Hersa · frota: drones e baterias como ativos, planos de manutenção, custo por ativo, vencimentos de documentos
// (60/30/7 dias no fuso da empresa), escala de drone e o painel "o que me impede de voar amanhã".
// Sem DOM: roda no navegador e no Node (testes). Nenhuma função aqui usa o relógio sem receber `instante` (padrão: agora).
//
// API (todas recebem o db da empresa; custosAtivo aceita db omitido, ver definirDb):
//   vencimentos(db, instante)            lista de documentos com dias, estado, faixa de alerta e como resolver
//   alertasVencimento(db, instante)      só os que pedem ação (vencido, falta número, faixa 60/30/7), mais urgentes primeiro
//   faixaAlerta(dias, faixas)            60 | 30 | 7 | 0 (vencido/hoje) | null
//   usoDrone(db, droneId, periodo)       { horas, ha, ciclos, voos }
//   situacaoBaterias(db, droneId)        baterias do drone com estado ok | perto | acima | sem-limite
//   planosDrone(db, droneId, instante)   situação de cada plano de manutenção (ok | perto | vencido | sem-registro)
//   garantias(db, instante)              peças com garantia, a vencer ou vencida
//   custosAtivo(id, periodo, db?)        manutenção + depreciação por hora e por ha (usado pelo P6)
//   podeEscalar(db, droneId)             { ok, bloqueio, motivo, comoResolver }
//   escalarDrone(db, ap, droneId, opc)   põe o drone na aplicação; drone em manutenção exige liberação com justificativa
//   amanha(db, data, opc)                impedimentos priorizados (máx. 3 em destaque), cada um com motivo e como resolver
//   registrarManutencao(db, dados)       grava manutenção e atualiza status/baterias
//   gravarDoc(item, tipo, {numero, vence})  grava documento no formato objeto
import { hoje as hojeDe, diasEntre, diaMais } from './tempo.js';
import { fusoEmpresa, docDe } from './modelo.js';
import { agrotoxicoSemReceita } from './regras.js';

export const FAIXAS_PADRAO = [60, 30, 7];
export const STATUS_DRONE = { disponivel: 'Disponível', manutencao: 'Em manutenção', reserva: 'Reserva', baixado: 'Baixado' };
export const TIPOS_PLANO = { horas: 'horas de voo', ha: 'hectares', ciclos: 'ciclos de bateria', dias: 'dias' };
export const TIPOS_MANUTENCAO = ['revisão', 'troca de peça', 'reparo', 'calibração', 'limpeza de bicos', 'troca de hélice', 'outro'];
const LIMITE_JUSTIFICATIVA = 10;

const lista = (x) => (Array.isArray(x) ? x : []);
const num = (v) => (v == null || v === '' || !isFinite(+v) ? null : +v);
const arred = (v, c) => { const f = 10 ** (c == null ? 2 : c); return Math.round(v * f) / f; };

// ---------------------------------------------------------------- db padrão (para quem chama sem passar o db)
let fonteDb = null;
export function definirDb(fonte) { fonteDb = typeof fonte === 'function' ? fonte : () => fonte; }
const dbDe = (db) => { const x = db || (fonteDb && fonteDb()); if (!x) throw new Error('Frota: informe o db (ou chame definirDb).'); return x; };

// "hoje" da empresa (fuso da empresa), com instante opcional para teste
export const hojeEmpresa = (db, instante) => hojeDe(fusoEmpresa(db), instante);
export const amanhaEmpresa = (db, instante) => diaMais(hojeEmpresa(db, instante), 1);

// ---------------------------------------------------------------- documentos no formato objeto
export function gravarDoc(item, tipo, doc) {
  const numero = String((doc && doc.numero) || '').trim(), vence = String((doc && doc.vence) || '').trim();
  item[tipo] = { numero, vence };
  delete item[tipo + 'Vence'];
  if (tipo === 'caar') item.vence = vence; // telas antigas ainda leem pessoa.vence
  return item[tipo];
}

// ---------------------------------------------------------------- vencimentos (F21)
export function faixasAlerta(db) {
  const d = db && db.cfg && db.cfg.alertas && db.cfg.alertas.dias;
  const f = lista(d).map(Number).filter((n) => n > 0);
  return (f.length ? f : FAIXAS_PADRAO).slice().sort((a, b) => b - a);
}
// menor faixa que ainda cobre os dias que faltam: 45 dias -> 60; 20 -> 30; 5 -> 7. Vencido ou vence hoje -> 0.
export function faixaAlerta(dias, faixas) {
  if (dias == null) return null;
  if (dias <= 0) return 0;
  const f = (faixas || FAIXAS_PADRAO).slice().sort((a, b) => a - b).find((x) => dias <= x);
  return f == null ? null : f;
}

const TIPOS_DOC = {
  mapa: { rotulo: 'Registro no MAPA', onde: 'Frota > Documentos', resolver: 'Renove o registro no MAPA e anote a nova validade.' },
  sisant: { rotulo: 'SISANT', resolver: 'Renove o cadastro do drone no SISANT/ANAC e anote a nova validade.' },
  reta: { rotulo: 'RETA', resolver: 'Renove o RETA do drone e anote a nova validade.' },
  casco: { rotulo: 'Seguro casco', resolver: 'Renove a apólice do casco e anote o número e a validade.' },
  caar: { rotulo: 'CAAR', resolver: 'Peça a renovação do CAAR do piloto e anote a nova validade.' },
  art: { rotulo: 'ART', resolver: 'O responsável técnico emite a nova ART; anote o número e a validade.' },
  sarpas: { rotulo: 'SARPAS', resolver: 'Peça novo protocolo no SARPAS.' },
  receita: { rotulo: 'Receita agronômica', resolver: 'Peça ao agrônomo a receita nova ou a renovação.' },
  seguro: { rotulo: 'Seguro', resolver: 'Renove a apólice e anote o número e a validade.' },
  outro: { rotulo: 'Registro', resolver: 'Renove o registro e anote a nova validade.' },
};
const tipoDocEmpresa = (t) => {
  const s = String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return /mapa|sipeagro/.test(s) ? 'mapa' : /seguro/.test(s) ? 'seguro' : /art\b/.test(s) ? 'art' : 'outro';
};

function item(base, dias, faixas, instante) {
  const i = Object.assign({ numero: '', vence: '' }, base);
  i.dias = i.vence ? dias : null;
  i.estado = !i.numero ? 'falta' : !i.vence ? 'ok' : i.dias < 0 ? 'vencido' : i.dias === 0 ? 'vence-hoje' : faixaAlerta(i.dias, faixas) != null ? 'vence' : 'ok';
  i.faixa = i.vence && i.numero ? faixaAlerta(i.dias, faixas) : null;
  // 1 impede (vencido/falta), 3 vence nas faixas 30/7, 4 informação (faixa 60)
  // vale até o dia da validade, inclusive: vencido (impede) só a partir do dia seguinte; vence hoje é atenção
  i.nivel = i.estado === 'falta' || i.estado === 'vencido' ? (i.tipo === 'casco' ? 3 : 1) : i.estado === 'vence-hoje' ? 3 : i.estado === 'vence' && i.faixa <= 30 ? 3 : i.estado === 'vence' ? 4 : null;
  return i;
}

// Todos os documentos controlados. `ate` = dia de referência (padrão: hoje da empresa); serve também para "amanhã".
export function vencimentos(db, instante, ate) {
  const faixas = faixasAlerta(db), ref = ate || hojeEmpresa(db, instante), out = [];
  const dd = (v) => (v ? diasEntre(ref, v) : null);
  const add = (base) => out.push(item(base, dd(base.vence), faixas));
  const docs = lista(db.docs);
  docs.forEach((x) => { const t = tipoDocEmpresa(x.tipo); add({ id: 'doc:' + x.id, dono: 'empresa', donoId: null, tipo: t, rotulo: x.tipo || TIPOS_DOC[t].rotulo, donoNome: 'Empresa', numero: x.numero, vence: x.vence, resolver: TIPOS_DOC[t].resolver, rota: 'documentos' }); });
  if (!docs.some((x) => tipoDocEmpresa(x.tipo) === 'mapa')) {
    const e = db.empresa || {};
    add({ id: 'doc:mapa', dono: 'empresa', donoId: null, tipo: 'mapa', rotulo: TIPOS_DOC.mapa.rotulo, donoNome: 'Empresa', numero: e.regMapa || '', vence: '', resolver: 'Cadastre o registro da empresa no MAPA (Frota > Documentos).', rota: 'documentos' });
  }
  lista(db.drones).filter((d) => d.status !== 'baixado').forEach((d) => {
    ['sisant', 'reta', 'casco'].forEach((t) => {
      const x = docDe(d, t);
      add({ id: `${t}:${d.id}`, dono: 'drone', donoId: d.id, tipo: t, rotulo: TIPOS_DOC[t].rotulo, donoNome: d.nome, numero: x.numero, vence: x.vence, resolver: TIPOS_DOC[t].resolver, rota: 'documentos' });
    });
  });
  lista(db.pessoas).forEach((p) => {
    const papel = p.papel || p.funcao;
    if (papel === 'piloto') { const x = docDe(p, 'caar'); add({ id: `caar:${p.id}`, dono: 'piloto', donoId: p.id, tipo: 'caar', rotulo: TIPOS_DOC.caar.rotulo, donoNome: p.nome, numero: x.numero, vence: x.vence, resolver: TIPOS_DOC.caar.resolver, rota: 'documentos' }); }
    if (papel === 'rt' || papel === 'agronomo') { const x = docDe(p, 'art'); add({ id: `art:${p.id}`, dono: 'rt', donoId: p.id, tipo: 'art', rotulo: TIPOS_DOC.art.rotulo, donoNome: p.nome, numero: x.numero, vence: x.vence, resolver: TIPOS_DOC.art.resolver, rota: 'documentos' }); }
  });
  lista(db.receitas).filter((r) => r.validade).forEach((r) => add({ id: 'receita:' + r.id, dono: 'receita', donoId: r.id, tipo: 'receita', rotulo: TIPOS_DOC.receita.rotulo, donoNome: r.nome || [r.numero ? `nº ${r.numero}` : '', r.cultura].filter(Boolean).join(' · ') || r.id, numero: r.numero || r.id, vence: r.validade, resolver: TIPOS_DOC.receita.resolver, rota: 'receitas' }));
  lista(db.aplicacoes).filter((a) => a.sarpas && ATIVAS.includes(a.status)).forEach((a) => add({ id: 'sarpas:' + a.id, dono: 'operacao', donoId: a.id, tipo: 'sarpas', rotulo: 'SARPAS', donoNome: nomeAp(db, a), numero: a.sarpas.numero || a.sarpas.protocolo || '', vence: a.sarpas.vence || '', resolver: 'Peça novo protocolo no SARPAS para esta operação e anote o número e a validade.', rota: 'aplicacao/' + a.id }));
  return out;
}

export function alertasVencimento(db, instante) {
  return vencimentos(db, instante).filter((i) => i.nivel != null).sort((a, b) => a.nivel - b.nivel || (a.dias == null ? -1 : a.dias) - (b.dias == null ? -1 : b.dias));
}

// ---------------------------------------------------------------- uso do drone (horas, ha, ciclos)
const noPeriodo = (dia, p) => !p || ((!p.de || dia >= p.de) && (!p.ate || dia <= p.ate));
export function normalizarPeriodo(p) {
  if (!p) return null;
  if (typeof p === 'string') { const m = /^(\d{4})-(\d{2})$/.exec(p); if (m) { const ult = new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate(); return { de: `${p}-01`, ate: `${p}-${String(ult).padStart(2, '0')}` }; } return { de: p, ate: p }; }
  return { de: p.de || null, ate: p.ate || null };
}
const bateriasDoDrone = (db, d) => lista(db.baterias).filter((b) => b.droneId === d.id || (!b.droneId && b.droneModelo && b.droneModelo === d.modelo));

export function usoDrone(db, droneId, periodo) {
  const per = normalizarPeriodo(periodo), r = { horas: 0, ha: 0, ciclos: 0, voos: 0 };
  lista(db.aplicacoes).forEach((a) => {
    if (a.status === 'cancelada' || !noPeriodo(a.dia || '', per)) return;
    lista(a.voos).forEach((v) => {
      if (v.droneId !== droneId) return;
      r.voos += 1; r.horas += (+v.minutos || 0) / 60; r.ha += +v.areaHa || 0; r.ciclos += +v.ciclosUsados || 0;
    });
  });
  r.horas = arred(r.horas, 2); r.ha = arred(r.ha, 1);
  return r;
}
// ciclos acumulados do drone: soma das baterias dele; sem baterias cadastradas vale o contador do drone
export function ciclosDrone(db, d) {
  const bs = bateriasDoDrone(db, d).filter((b) => b.droneId === d.id);
  return bs.length ? bs.reduce((s, b) => s + (+b.ciclos || 0), 0) : (+d.ciclos || 0);
}

// ---------------------------------------------------------------- baterias
export function limiteBateria(db, b) {
  const l = num(b.ciclosLimite); if (l != null) return l;
  const g = num(db.cfg && db.cfg.limites && db.cfg.limites.ciclosBateria); return g;
}
export function estadoBateria(db, b) {
  const lim = limiteBateria(db, b), c = +b.ciclos || 0;
  if (b.status === 'baixada' || b.status === 'baixado') return 'baixada';
  if (lim == null) return 'sem-limite';
  return c >= lim ? 'acima' : c >= lim * 0.9 ? 'perto' : 'ok';
}
export function situacaoBaterias(db, droneId) {
  const d = lista(db.drones).find((x) => x.id === droneId); if (!d) return [];
  return bateriasDoDrone(db, d).map((b) => ({ id: b.id, serie: b.serie || b.id, ciclos: +b.ciclos || 0, limite: limiteBateria(db, b), estado: estadoBateria(db, b), droneId: b.droneId || null }));
}

// ---------------------------------------------------------------- planos de manutenção (F16)
// plano: { id, nome, tipo: 'horas'|'ha'|'ciclos'|'dias', cada: número }. A última vez vem da última manutenção com planoId.
export function planosDrone(db, droneId, instante) {
  const d = lista(db.drones).find((x) => x.id === droneId); if (!d) return [];
  const ref = hojeEmpresa(db, instante), uso = usoDrone(db, d.id), ciclosAgora = ciclosDrone(db, d);
  const feitas = lista(db.manutencoes).filter((m) => m.ativoId === d.id).sort((a, b) => String(b.data).localeCompare(String(a.data)));
  return lista(d.planos).map((p) => {
    const ult = feitas.find((m) => m.planoId === p.id), cada = num(p.cada);
    let usado = null, atual = null, base = 0;
    if (ult) {
      if (p.tipo === 'horas') { atual = uso.horas; base = num(ult.horasNoMomento); }
      if (p.tipo === 'ha') { atual = uso.ha; base = num(ult.haNoMomento); }
      if (p.tipo === 'ciclos') { atual = ciclosAgora; base = num(ult.ciclosNoMomento); }
      if (p.tipo === 'dias') usado = diasEntre(ult.data, ref);
      else if (base != null && atual != null) usado = arred(atual - base, 2);
    }
    const estado = !ult ? 'sem-registro' : usado == null || cada == null ? 'ok' : usado >= cada ? 'vencido' : usado >= cada * 0.9 ? 'perto' : 'ok';
    return { planoId: p.id, nome: p.nome, tipo: p.tipo, cada, usado, restante: usado == null || cada == null ? null : arred(cada - usado, 2), estado, ultimaEm: ult ? ult.data : null,
      resolver: `Faça "${p.nome}" no ${d.nome} e registre em Frota > Manutenção.` };
  });
}

export function garantias(db, instante, janelaDias) {
  const ref = hojeEmpresa(db, instante), j = janelaDias == null ? 30 : janelaDias, out = [];
  lista(db.manutencoes).forEach((m) => lista(m.pecas).forEach((p) => {
    if (!p.garantiaAte) return;
    const dias = diasEntre(ref, p.garantiaAte);
    if (dias <= j) out.push({ manutencaoId: m.id, ativoId: m.ativoId, peca: p.nome, ate: p.garantiaAte, dias, estado: dias < 0 ? 'vencida' : 'vence' });
  }));
  return out.sort((a, b) => a.dias - b.dias);
}

let seqId = 0;
const novoId = (p) => `${p}${Date.now().toString(36)}${(seqId++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// grava uma manutenção; guarda o uso do drone no momento (para os planos), muda o status e zera ciclos se trocou bateria
export function registrarManutencao(db, dados, instante) {
  const d = lista(db.drones).find((x) => x.id === dados.ativoId), b = lista(db.baterias).find((x) => x.id === dados.ativoId);
  if (!d && !b) throw new Error('Escolha o drone ou a bateria da manutenção.');
  const data = dados.data || hojeEmpresa(db, instante), m = { id: dados.id || novoId('m'), ativoId: dados.ativoId, tipo: dados.tipo || 'revisão', data, custo: num(dados.custo),
    pecas: lista(dados.pecas).filter((p) => p && p.nome).map((p) => ({ nome: p.nome, garantiaAte: p.garantiaAte || '' })), obs: dados.obs || '', planoId: dados.planoId || null };
  if (d) { const u = usoDrone(db, d.id); m.horasNoMomento = u.horas; m.haNoMomento = u.ha; m.ciclosNoMomento = ciclosDrone(db, d); }
  if (dados.horasNoMomento != null && dados.horasNoMomento !== '') m.horasNoMomento = num(dados.horasNoMomento);
  if (!db.manutencoes) db.manutencoes = [];
  db.manutencoes.push(m);
  if (d && dados.status && STATUS_DRONE[dados.status]) d.status = dados.status;
  return m;
}

// ciclos de uma bateria nos voos do período (voo sem ciclosUsados conta 1 ciclo por bateria usada)
function ciclosUsadosBateria(db, bid, per) {
  let c = 0;
  lista(db.aplicacoes).forEach((a) => { if (a.status === 'cancelada' || !noPeriodo(a.dia || '', per)) return; lista(a.voos).forEach((v) => { if (lista(v.bateriaIds).includes(bid)) c += (+v.ciclosUsados || 0) / lista(v.bateriaIds).length || 1; }); });
  return c;
}

// ---------------------------------------------------------------- custo por ativo (P6)
// periodo: { de, ate } (AAAA-MM-DD, inclusive), 'AAAA-MM' ou vazio (tudo). Valor que falta vira null e entra em `falta`.
export function custosAtivo(id, periodo, db) {
  const D = dbDe(db), per = normalizarPeriodo(periodo), falta = [];
  const drone = lista(D.drones).find((x) => x.id === id), bat = lista(D.baterias).find((x) => x.id === id);
  if (!drone && !bat) return { id, manutencao: 0, depreciacao: null, total: null, horas: 0, ha: 0, porHora: null, porHa: null, falta: ['ativo não encontrado'], incompleto: true };
  const manut = lista(D.manutencoes).filter((m) => m.ativoId === id && noPeriodo(String(m.data || ''), per));
  const semCusto = manut.filter((m) => num(m.custo) == null).length;
  if (semCusto) falta.push(`${semCusto} ${semCusto === 1 ? 'manutenção sem custo informado' : 'manutenções sem custo informado'}`);
  const manutencao = arred(manut.reduce((s, m) => s + (num(m.custo) || 0), 0), 2);
  let uso = { horas: 0, ha: 0, ciclos: 0 }, depreciacao = null;
  if (drone) {
    uso = usoDrone(D, id, per);
    const compra = num(drone.valorCompra), resid = num(drone.valorResidual), vida = drone.vidaUtil || {};
    const vHa = num(vida.ha), vH = num(vida.horas);
    if (compra == null) falta.push('valor de compra do drone');
    else if (vHa == null && vH == null) falta.push('vida útil do drone (ha ou horas)');
    else {
      if (resid == null) falta.push('valor residual (considerado R$ 0)');
      const base = compra - (resid || 0);
      depreciacao = arred(vHa != null && vHa > 0 ? base * (uso.ha / vHa) : base * (uso.horas / vH), 2);
    }
    // baterias do drone: preço / limite de ciclos × ciclos usados no período
    let bats = 0, bateriasOk = true;
    bateriasDoDrone(D, drone).forEach((b) => { const lim = limiteBateria(D, b), pr = num(b.preco); if (lim && pr != null) bats += (pr / lim) * ciclosUsadosBateria(D, b.id, per); else bateriasOk = false; });
    if (!bateriasOk) falta.push('preço ou limite de ciclos de alguma bateria');
    if (bats) depreciacao = arred((depreciacao || 0) + bats, 2);
  } else {
    // bateria: desgaste pelo preço e limite de ciclos
    const lim = limiteBateria(D, bat), pr = num(bat.preco);
    const c = ciclosUsadosBateria(D, bat.id, per);
    uso.ciclos = c;
    if (lim && pr != null) depreciacao = arred((pr / lim) * c, 2); else falta.push('preço ou limite de ciclos da bateria');
  }
  const total = depreciacao == null && !manutencao ? null : arred(manutencao + (depreciacao || 0), 2);
  return { id, nome: (drone || bat).nome || (drone || bat).serie || id, manutencao, depreciacao, total, horas: uso.horas, ha: uso.ha, ciclos: uso.ciclos,
    porHora: total != null && uso.horas > 0 ? arred(total / uso.horas, 2) : null, porHa: total != null && uso.ha > 0 ? arred(total / uso.ha, 2) : null, falta, incompleto: falta.length > 0 };
}

// ---------------------------------------------------------------- escala do drone
export function podeEscalar(db, droneId) {
  const d = lista(db.drones).find((x) => x.id === droneId);
  if (!d) return { ok: false, bloqueio: 'inexistente', motivo: 'Drone não encontrado.', comoResolver: 'Escolha um drone da lista.' };
  if (d.status === 'baixado') return { ok: false, bloqueio: 'baixado', liberavel: false, motivo: `${d.nome} está baixado (fora de uso).`, comoResolver: 'Escolha outro drone ou reative este em Frota.' };
  if (d.status === 'manutencao') return { ok: false, bloqueio: 'manutencao', liberavel: true, motivo: `${d.nome} está em manutenção.`, comoResolver: 'Termine a manutenção em Frota ou libere com justificativa.' };
  return { ok: true, bloqueio: null, motivo: '', comoResolver: '', aviso: d.status === 'reserva' ? `${d.nome} está como reserva.` : '' };
}
export function liberacaoDrone(ap, droneId) {
  return lista(ap && ap.liberacoes).find((l) => l.regra === 'drone-manutencao' && l.droneId === droneId) || null;
}
// opc: { liberacao: { motivo, por }, instante }. Sem liberação com justificativa, drone em manutenção não entra.
export function escalarDrone(db, ap, droneId, opc) {
  const o = opc || {}, p = podeEscalar(db, droneId);
  if (!ap) return { ok: false, erro: 'Aplicação não encontrada.' };
  if (!p.ok) {
    if (!p.liberavel) return { ok: false, bloqueio: p.bloqueio, erro: p.motivo, comoResolver: p.comoResolver };
    const motivo = String((o.liberacao && o.liberacao.motivo) || '').trim();
    if (!liberacaoDrone(ap, droneId)) {
      if (motivo.length < LIMITE_JUSTIFICATIVA) return { ok: false, bloqueio: p.bloqueio, erro: `${p.motivo} Para escalar, escreva a justificativa da liberação (pelo menos ${LIMITE_JUSTIFICATIVA} letras).`, comoResolver: p.comoResolver };
      if (!ap.liberacoes) ap.liberacoes = [];
      ap.liberacoes.push({ regra: 'drone-manutencao', droneId, motivo, por: (o.liberacao && o.liberacao.por) || '', em: new Date(o.instante == null ? Date.now() : o.instante).toISOString() });
    }
  }
  if (!ap.drones) ap.drones = [];
  if (!ap.drones.includes(droneId)) ap.drones.push(droneId);
  return { ok: true, liberado: !p.ok };
}

// ---------------------------------------------------------------- "o que me impede de voar amanhã" (F17)
const ATIVAS = ['agendada', 'andamento', 'pausada'];
export function agendaDoDia(db, data) {
  return lista(db.aplicacoes).filter((a) => a.dia === data && ATIVAS.includes(a.status));
}
const nomeAp = (db, a) => {
  const t = lista(db.talhoes).find((x) => x.id === a.talhaoId), f = t && lista(db.fazendas).find((x) => x.id === t.fazendaId);
  return t ? `${f ? String(f.nome).replace(/^Fazenda (?!d[aeo]s? )/, '') + ' · ' : ''}${t.nome}` : (a.id || 'aplicação');
};
const clienteDaAp = (db, a) => {
  const o = lista(db.ordens).find((x) => x.id === a.ordemId || lista(x.aplicacaoIds).includes(a.id)), c = a.contratoId && lista(db.contratos).find((x) => x.id === a.contratoId);
  return (o && o.clienteId) || (c && c.clienteId) || null;
};
const atrasadoDe = (db, clienteId, ref) => {
  if (!clienteId) return [];
  const out = [];
  lista(db.ordens).filter((o) => o.clienteId === clienteId).forEach((o) => lista(o.cobranca && o.cobranca.parcelas).forEach((p) => { if (p.vence && !p.pagoEm && p.vence < ref) out.push({ valor: +p.valor || 0, vence: p.vence }); }));
  lista(db.aplicacoes).forEach((a) => { const c = a.contratoId && lista(db.contratos).find((x) => x.id === a.contratoId); if (c && c.clienteId === clienteId && a.cobranca && !a.cobranca.pago && a.cobranca.vence && a.cobranca.vence < ref) out.push({ valor: +a.cobranca.valor || 0, vence: a.cobranca.vence }); });
  return out;
};

/* amanha(db, data, opc): data padrão = amanhã no fuso da empresa. opc: { instante, janelaDe(ap) } onde janelaDe devolve a lista de
 * janelas boas da previsão do dia (vazia = sem janela; null/undefined = sem previsão, não acusa). Devolve:
 *   { data, itens[], destaque[] (máx. 3), resto[], pendencias (n do resto), ok, agenda: n de aplicações }
 * Item: { id, nivel (1 impede, 2 dinheiro parado, 3 vence em até 30 dias, 4 informação), tipo, titulo, motivo, resolver, rota, aplicacaoId?, droneId? } */
export function amanha(db, data, opc) {
  const o = opc || {}, dia = data || amanhaEmpresa(db, o.instante), ref = hojeEmpresa(db, o.instante), agenda = agendaDoDia(db, dia), itens = [];
  const faixas = faixasAlerta(db), docs = vencimentos(db, o.instante, dia), add = (x) => itens.push(Object.assign({ nivel: 1, rota: 'documentos' }, x));
  const droneIds = [...new Set(agenda.flatMap((a) => lista(a.drones).concat(lista(a.voos).map((v) => v.droneId)).filter(Boolean)))];
  const pilotoIds = [...new Set(agenda.flatMap((a) => lista(a.equipe).concat(lista(a.voos).map((v) => v.pilotoId)).filter(Boolean)))];
  const donoDroneAp = (dId) => agenda.filter((a) => lista(a.drones).includes(dId) || lista(a.voos).some((v) => v.droneId === dId));
  const ctx = (apsDoDrone) => (apsDoDrone.length ? ` Está na agenda de ${nomeAp(db, apsDoDrone[0])}${apsDoDrone.length > 1 ? ` e mais ${apsDoDrone.length - 1}` : ''}.` : '');

  droneIds.forEach((dId) => {
    const d = lista(db.drones).find((x) => x.id === dId); if (!d) return;
    const aps = donoDroneAp(dId);
    // drone indisponível
    if (d.status === 'manutencao' || d.status === 'baixado') {
      const libs = aps.map((a) => liberacaoDrone(a, dId)).filter(Boolean);
      if (d.status === 'manutencao' && libs.length === aps.length) add({ id: `drone-lib:${dId}`, nivel: 4, tipo: 'drone-liberado', titulo: `${d.nome} liberado com justificativa`, motivo: `Em manutenção, mas liberado por ${libs[0].por || 'a equipe'}: ${libs[0].motivo}.`, resolver: 'Confirme com o piloto antes de sair.', droneId: dId });
      else add({ id: `drone:${dId}`, tipo: 'drone-indisponivel', titulo: `${d.nome} ${d.status === 'baixado' ? 'está baixado' : 'está em manutenção'}`, motivo: `Não pode voar amanhã.${ctx(aps)}`, resolver: d.status === 'baixado' ? 'Troque o drone na agenda.' : 'Termine a manutenção e mude o status para Disponível, troque o drone ou libere com justificativa.', droneId: dId, aplicacaoId: aps[0] && aps[0].id });
    }
    // bateria acima do limite
    const ruins = situacaoBaterias(db, dId).filter((b) => b.estado === 'acima');
    if (ruins.length) add({ id: `bateria:${dId}`, tipo: 'bateria-ciclos', titulo: `Bateria acima do limite no ${d.nome}`, motivo: `${ruins.map((b) => `${b.serie}: ${b.ciclos} ciclos (limite ${b.limite})`).join('; ')}.${ctx(aps)}`, resolver: 'Troque a bateria ou dê baixa nela em Frota > Baterias.', droneId: dId, aplicacaoId: aps[0] && aps[0].id });
    // plano de manutenção vencido
    planosDrone(db, dId, o.instante).filter((p) => p.estado === 'vencido').forEach((p) => add({ id: `plano:${dId}:${p.planoId}`, nivel: 3, tipo: 'plano-vencido', titulo: `${p.nome} vencida no ${d.nome}`, motivo: `Passou do prazo: ${p.usado} de ${p.cada} ${TIPOS_PLANO[p.tipo]}.`, resolver: p.resolver, droneId: dId }));
    // documentos do drone na data do voo
    docs.filter((x) => x.dono === 'drone' && x.donoId === dId && x.nivel === 1).forEach((x) => add({ id: `doc:${x.id}`, tipo: 'documento', titulo: `${x.rotulo} do ${d.nome} ${x.estado === 'falta' ? 'sem número' : 'vencido'}`, motivo: x.estado === 'falta' ? 'Documento não cadastrado.' : `${x.dias < 0 ? 'Venceu' : 'Vence'} em ${x.vence.split('-').reverse().join('/')}.`, resolver: x.resolver, droneId: dId }));
  });
  // documentos de pilotos, RT e empresa
  docs.filter((x) => x.nivel === 1 && (x.dono === 'empresa' || x.dono === 'rt' || (x.dono === 'piloto' && pilotoIds.includes(x.donoId)) || (x.dono === 'operacao' && agenda.some((a) => a.id === x.donoId)))).forEach((x) => {
    if (!agenda.length) return;
    add({ id: `doc:${x.id}`, tipo: 'documento', titulo: `${x.rotulo}${x.dono === 'empresa' ? '' : ' de ' + x.donoNome} ${x.estado === 'falta' ? 'sem número' : 'vencido'}`, motivo: x.estado === 'falta' ? 'Documento não cadastrado.' : `${x.dias < 0 ? 'Venceu' : 'Vence'} em ${x.vence.split('-').reverse().join('/')}.`, resolver: x.resolver });
  });
  // documentos que vencem logo depois do voo: informação para renovar já
  docs.filter((x) => x.nivel && x.nivel > 1 && x.dono !== 'receita' && (x.dono !== 'piloto' || pilotoIds.includes(x.donoId)) && (x.dono !== 'drone' || droneIds.includes(x.donoId)) && (x.dono !== 'operacao' || agenda.some((a) => a.id === x.donoId))).forEach((x) => {
    if (!agenda.length || (x.faixa != null && x.faixa > 30)) return;
    add({ id: `doc:${x.id}`, nivel: 3, tipo: 'documento-vence', titulo: `${x.rotulo}${x.dono === 'empresa' ? '' : ' de ' + x.donoNome} ${x.estado === 'falta' ? 'sem número' : x.dias < 0 ? 'vencido' : x.dias === 0 ? 'vence no dia do voo' : `vence ${x.dias === 1 ? '1 dia' : `${x.dias} dias`} depois do voo`}`, motivo: x.estado === 'falta' ? 'Documento não cadastrado.' : `${x.dias < 0 ? 'Venceu' : 'Vence'} em ${x.vence.split('-').reverse().join('/')}.`, resolver: x.resolver });
  });
  agenda.forEach((a) => {
    const nome = nomeAp(db, a);
    const rec = a.receitaId && lista(db.receitas).find((r) => r.id === a.receitaId);
    // só agrotóxico exige receita: fertilizante, inoculante, corretivo e semeadura sem receita ficam como atenção (regras.js avisa, não trava)
    const ag = !a.receitaId || !rec ? agrotoxicoSemReceita(db, a) : null;
    if (ag && ag.agro) add({ id: `receita:${a.id}`, tipo: 'sem-receita', titulo: `${nome} sem receita`, motivo: 'Sem receita agronômica ligada, não dá para aplicar.', resolver: 'Peça a receita ao agrônomo e ligue na aplicação.', rota: 'aplicacao/' + a.id, aplicacaoId: a.id });
    else if (ag) add({ id: `receita:${a.id}`, nivel: 3, tipo: 'sem-receita-aviso', titulo: `${nome} sem receita${ag.produto ? ` (${ag.produto})` : ''}`, motivo: 'Produto que não é agrotóxico: a Portaria não pede receita. Confira a dose na bula ou com o responsável.', resolver: 'Se for agrotóxico, peça a receita ao agrônomo e ligue na aplicação.', rota: 'aplicacao/' + a.id, aplicacaoId: a.id });
    else if (rec.validade && rec.validade < dia) add({ id: `receita-venc:${a.id}`, tipo: 'receita-vencida', titulo: `Receita de ${nome} vencida`, motivo: `Venceu em ${rec.validade.split('-').reverse().join('/')}.`, resolver: 'Peça a receita nova ao agrônomo.', rota: 'aplicacao/' + a.id, aplicacaoId: a.id });
    if (a.separado === false) add({ id: `produto:${a.id}`, tipo: 'produto-nao-separado', titulo: `Produto de ${nome} não separado`, motivo: 'O produto ainda não foi separado para a carga do dia.', resolver: 'Separe e confira o produto com a receita antes de sair.', rota: 'aplicacao/' + a.id, aplicacaoId: a.id });
    if (typeof o.janelaDe === 'function') {
      const j = o.janelaDe(a);
      if (Array.isArray(j) && !j.length) add({ id: `janela:${a.id}`, nivel: 2, tipo: 'sem-janela', titulo: `${nome} sem janela boa`, motivo: 'A previsão não mostra horário dentro dos limites da empresa.', resolver: 'Remarque para outro dia ou espere a previsão atualizar. A decisão de aplicar é do RT/piloto.', rota: 'agenda', aplicacaoId: a.id });
    }
    const cid = clienteDaAp(db, a), atr = atrasadoDe(db, cid, ref);
    if (atr.length) {
      const cl = lista(db.clientes).find((c) => c.id === cid), total = atr.reduce((s, x) => s + x.valor, 0);
      add({ id: `atraso:${a.id}`, nivel: 2, tipo: 'cliente-atraso', titulo: `${cl ? cl.nome : 'Cliente'} com pagamento atrasado`, motivo: `${atr.length} parcela(s) vencida(s)${total ? `, R$ ${total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : ''}.`, resolver: 'Cobre antes de voar ou combine o pagamento com o cliente.', rota: 'financeiro', aplicacaoId: a.id });
    }
  });
  // sem repetir o mesmo documento por aplicação e ordenar: nível, depois pela ordem em que foram achados
  const vistos = new Set(), unicos = itens.filter((x) => (vistos.has(x.id) ? false : vistos.add(x.id)));
  unicos.forEach((x, i) => { x.ordem = i; });
  unicos.sort((a, b) => a.nivel - b.nivel || a.ordem - b.ordem);
  const impedem = unicos.filter((x) => x.nivel < 4);
  return { data: dia, agenda: agenda.length, itens: unicos, destaque: unicos.slice(0, 3), resto: unicos.slice(3), pendencias: Math.max(0, unicos.length - 3), ok: !impedem.length, faixas };
}

// ---------------------------------------------------------------- resumo para a tela
export function resumoDrone(db, d, instante) {
  const uso = usoDrone(db, d.id), bats = situacaoBaterias(db, d.id), planos = planosDrone(db, d.id, instante);
  return { uso, ciclos: ciclosDrone(db, d), baterias: bats, planos, custo: custosAtivo(d.id, null, db) };
}

// ---------------------------------------------------------------- HTML do painel "amanhã" (usado na tela Frota e na tela Hoje)
// r = resultado de amanha(). Só texto e marcação; tudo que vem dos dados passa por esc(). Classes em css/frota.css.
const escH = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataBrH = (d) => String(d || '').slice(0, 10).split('-').reverse().join('/');
const NIVEL_ROTULO = { 1: 'Impede de voar', 2: 'Dinheiro parado', 3: 'Atenção', 4: 'Informação' };
export function painelAmanhaHtml(r, opc) {
  const o = opc || {}, mostraTodos = !!o.todos, lista1 = mostraTodos ? r.itens : r.destaque;
  const cab = `<header class="fr-am-cab"><h2>O que me impede de voar amanhã</h2><small>${dataBrH(r.data)} · ${r.agenda} ${r.agenda === 1 ? 'aplicação' : 'aplicações'} na agenda</small></header>`;
  if (!r.agenda) return `<section class="fr-am fr-am-vazio">${cab}<p>Nada agendado para esse dia.</p></section>`;
  if (!r.itens.length) return `<section class="fr-am fr-am-ok">${cab}<p class="fr-am-bom"><b>Nada impede.</b> Drones, baterias, documentos e receitas conferidos para a agenda do dia.</p></section>`;
  const li = (i) => `<li class="fr-am-item fr-n${i.nivel}"><span class="fr-am-nivel">${NIVEL_ROTULO[i.nivel]}</span><b>${escH(i.titulo)}</b><p>${escH(i.motivo)}</p><p class="fr-am-como"><b>Como resolver:</b> ${escH(i.resolver)}</p>${i.rota ? `<a class="bt bt-p" href="#${escH(i.rota)}">Abrir</a>` : ''}</li>`;
  const resto = r.pendencias && !mostraTodos ? `<p class="fr-am-mais"><a href="#frota/amanha">Mais ${r.pendencias} ${r.pendencias === 1 ? 'pendência' : 'pendências'}</a></p>` : '';
  return `<section class="fr-am ${r.ok ? 'fr-am-info' : 'fr-am-bloq'}">${cab}<ul class="fr-am-lista">${lista1.map(li).join('')}</ul>${resto}</section>`;
}
