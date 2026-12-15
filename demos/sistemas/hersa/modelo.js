// Hersa · modelo de dados da empresa (documento _estado), versão 2.
// vazio(): conta em branco. migrar(db): leva qualquer versão anterior à atual; rodar duas vezes dá o mesmo resultado
// (não usa relógio nem sorteio: ids e datas saem dos próprios dados, então dois aparelhos migram igual e a fusão por id
// não duplica nada). validarCopia(x): confere uma cópia antes de restaurar. Sem DOM: roda no Node para os testes.
import { FUSO_PADRAO, fusoDe, fusoValido, localParaUTC } from './tempo.js';

export const VERSAO_MODELO = 2;

// etapas da ordem de serviço, na ordem do fluxo, e os desvios
export const ETAPAS = ['pedido', 'orcamento', 'contrato', 'agendada', 'campo', 'concluida', 'faturada', 'recebida'];
export const DESVIOS = ['recusada', 'cancelada', 'contestada', 'reaplicacao'];

// listas do documento (todas arrays) e mapas (objetos)
export const COLECOES = ['docs', 'clientes', 'fazendas', 'talhoes', 'drones', 'baterias', 'manutencoes', 'pessoas', 'produtos', 'receitas',
  'contratos', 'ordens', 'aplicacoes', 'orcamentos', 'despesas', 'insumos', 'log'];
const ROTULOS = { docs: 'registros da empresa', clientes: 'clientes', fazendas: 'fazendas', talhoes: 'talhões', drones: 'drones', baterias: 'baterias',
  manutencoes: 'manutenções', pessoas: 'pessoas', produtos: 'produtos', receitas: 'receitas', contratos: 'contratos', ordens: 'ordens de serviço',
  aplicacoes: 'aplicações', orcamentos: 'orçamentos', despesas: 'despesas', insumos: 'movimentos de insumo', log: 'linhas do histórico' };
export const LOG_MAX = 200;
export const TAMANHO_ALERTA = 600 * 1024; // bytes do documento; o servidor recusa acima de 1 MB

// regras que antes estavam fixas no código (MC-25). Os custos e as faixas começam vazios: quem preenche é a empresa.
export const LIMITES_PADRAO = { toleranciaDose: 10, avisoCaarDias: 60, precisaoGps: 25, janelaIni: 5, janelaFim: 19, rajadaExtra: 4 };
export const CUSTOS_VAZIOS = { imposto: null, taxaCartao: null, margemAlvo: null, veiculoRsKm: null, geradorLh: null, combustivelRsL: null, diaria: null, seguroAno: null, areaSafraHa: null };
export const FAIXAS_VAZIAS = { casa: null, escola: null, apiario: null, agua: null, mata: null, organico: null, outro: null };

export function cfgPadrao() {
  return { ventoMax: 12, ventoMin: 3, deltaMin: 2, deltaMax: 8, tempMax: 32, umidMin: 50, largura: 7, precoHa: 90, kmPreco: 3.5, letra: 1, pagamentoDias: 15,
    contestacaoH: 48, chuvaReaplicacaoH: null, limites: { ...LIMITES_PADRAO }, custos: { ...CUSTOS_VAZIOS }, faixas: { ...FAIXAS_VAZIAS }, alertas: { dias: [60, 30, 7] } };
}

export function vazio(nome) {
  const db = { v: VERSAO_MODELO, comecouVazia: true,
    empresa: { nome: nome || 'Minha empresa de aplicação', cnpj: '', cidade: '', uf: '', tel: '', email: '', regMapa: '', sipeagro: '', marcaCor: '', fuso: FUSO_PADRAO, logoMini: '', chavePix: '', base: null },
    cfg: cfgPadrao(), seq: { ct: 1, rec: 1, ap: 1, orc: 1, os: 1 }, mapaMeses: {} };
  COLECOES.forEach((k) => { db[k] = []; });
  return db;
}

// ---------------------------------------------------------------- ajudas
const ehObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const lista = (x) => (Array.isArray(x) ? x : []);
const falta = (o, k, v) => { if (o[k] === undefined) o[k] = v; };
const p3 = (n) => String(n).padStart(3, '0');
// horário gravado pelo app antigo ('AAAA-MM-DDTHH:MM' em -03:00 fixo) -> ISO UTC
const antigoUTC = (em) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(em || '')) ? new Date(Date.parse(em + ':00-03:00')).toISOString() : null);

export function fusoEmpresa(db) { const f = db && db.empresa && db.empresa.fuso; return fusoValido(f) ? f : FUSO_PADRAO; }
export function fusoDaFazenda(db, f) { return (f && fusoValido(f.fuso) && f.fuso) || fusoDe(f) || fusoEmpresa(db); }
export function fusoDaAplicacao(db, a) {
  if (a && fusoValido(a.fuso)) return a.fuso;
  const t = a && lista(db.talhoes).find((x) => x.id === a.talhaoId), f = t && lista(db.fazendas).find((x) => x.id === t.fazendaId);
  return fusoDaFazenda(db, f);
}

// documento com número e validade, aceitando o formato antigo (texto solto + 'vence') e o novo ({numero, vence})
// tipos: drone 'sisant' | 'reta' | 'casco'; pessoa 'caar' | 'art'
export function docDe(x, tipo) {
  if (!x) return { numero: '', vence: '' };
  const v = x[tipo];
  if (ehObj(v)) return { numero: v.numero || '', vence: v.vence || '' };
  if (tipo === 'caar') return { numero: v || '', vence: x.vence || '' };
  return { numero: v || '', vence: x[tipo + 'Vence'] || '' };
}

// ---------------------------------------------------------------- etapa da OS deduzida dos dados antigos
function etapaDeAplicacoes(aps) {
  if (!aps.length) return null;
  if (aps.some((a) => a.status === 'andamento' || a.status === 'pausada')) return 'campo';
  const vivas = aps.filter((a) => a.status !== 'cancelada');
  if (!vivas.length) return 'cancelada';
  if (vivas.some((a) => a.status === 'agendada')) return 'agendada';
  if (vivas.every((a) => a.cobranca && a.cobranca.pago)) return 'recebida';
  if (vivas.every((a) => a.cobranca && a.cobranca.nf)) return 'faturada';
  return 'concluida';
}
function etapaDoContrato(c, aps) {
  if (c.status === 'proposta' || c.status === 'aguardando') return 'orcamento';
  if (c.status === 'encerrado') return 'recebida';
  const e = etapaDeAplicacoes(aps);
  if (c.status === 'assinado') return e === 'campo' || e === 'agendada' ? e : 'contrato';
  return e || 'contrato';
}
function novaOrdem(db, base) {
  const n = db.seq.os; db.seq.os = n + 1;
  return Object.assign({ id: '', num: `OS-${p3(n)}`, clienteId: null, fazendaId: null, talhaoIds: [], cultura: '', servico: 'aplicação com drone', etapa: 'pedido', etapas: [],
    origem: 'interno', paiId: null, pedido: null, orcamento: null, contratoId: null, aplicacaoIds: [], liberacoes: [], cobranca: null, fiscal: null, portal: null,
    contestacao: null, migrado: true }, base);
}

// ---------------------------------------------------------------- migração
export function migrar(entrada) {
  if (!ehObj(entrada)) throw new Error('Dados da empresa em formato desconhecido.');
  const db = JSON.parse(JSON.stringify(entrada)); // cópia: nunca mexe no objeto recebido
  const b = vazio();
  // listas e mapas que faltam
  COLECOES.forEach((k) => { if (!Array.isArray(db[k])) db[k] = []; });
  if (!ehObj(db.mapaMeses)) db.mapaMeses = {};
  if (!ehObj(db.seq)) db.seq = {};
  Object.keys(b.seq).forEach((k) => falta(db.seq, k, b.seq[k]));

  // empresa
  if (!ehObj(db.empresa)) db.empresa = {};
  Object.keys(b.empresa).forEach((k) => { if (k !== 'fuso') falta(db.empresa, k, b.empresa[k]); });
  if (!fusoValido(db.empresa.fuso)) db.empresa.fuso = fusoDe(db.empresa) || FUSO_PADRAO;

  // cfg: chaves novas e grupos novos, sem trocar o que a empresa já mudou
  if (!ehObj(db.cfg)) db.cfg = {};
  Object.keys(b.cfg).forEach((k) => {
    if (ehObj(b.cfg[k])) { if (!ehObj(db.cfg[k])) db.cfg[k] = {}; Object.keys(b.cfg[k]).forEach((j) => falta(db.cfg[k], j, b.cfg[k][j])); }
    else falta(db.cfg, k, b.cfg[k]);
  });
  if (!Array.isArray(db.cfg.alertas.dias)) db.cfg.alertas.dias = [60, 30, 7];

  // fazendas: fuso pelo município
  db.fazendas.forEach((f) => {
    if (!ehObj(f)) return;
    if (!fusoValido(f.fuso)) f.fuso = fusoDe(f) || db.empresa.fuso;
    falta(f, 'codIbge', '');
    f.sensiveis = lista(f.sensiveis); f.vizinhos = lista(f.vizinhos);
    f.sensiveis.forEach((s) => { if (ehObj(s)) { falta(s, 'camadaCar', null); falta(s, 'fonte', ''); } });
  });
  // talhões: o polígono simples vira multipolígono (mesma ordem [lat, lon] do pol). O pol antigo fica.
  db.talhoes.forEach((t) => {
    if (!ehObj(t) || t.geom) return;
    t.geom = Array.isArray(t.pol) && t.pol.length >= 3 ? { tipo: 'MultiPolygon', coords: [[t.pol]] } : null;
  });
  db.drones.forEach((d) => {
    if (!ehObj(d)) return;
    ['serie'].forEach((k) => falta(d, k, ''));
    ['reta', 'casco', 'valorCompra', 'valorResidual', 'vidaUtil', 'custoCiclo', 'haPorCiclo'].forEach((k) => falta(d, k, null));
    falta(d, 'status', 'disponivel'); falta(d, 'planos', []);
  });
  const PAPEL = { piloto: 'piloto', agronomo: 'rt', rt: 'rt', escritorio: 'escritorio', auxiliar: 'auxiliar' };
  db.pessoas.forEach((p) => {
    if (!ehObj(p)) return;
    falta(p, 'papel', PAPEL[p.funcao] || ''); falta(p, 'comissao', { regras: [] }); falta(p, 'art', null);
  });
  db.produtos.forEach((p) => {
    if (!ehObj(p)) return;
    ['agrofitRegistro', 'formulacao', 'classe'].forEach((k) => falta(p, k, '')); falta(p, 'fornecidoPor', null); falta(p, 'precoUnit', null);
  });
  // receita de um produto vira itens[0]; produtoId/dose/calda continuam para as telas antigas
  db.receitas.forEach((r) => {
    if (!ehObj(r)) return;
    if (!Array.isArray(r.itens)) r.itens = r.produtoId ? [{ produtoId: r.produtoId, dose: r.dose == null ? null : r.dose, unidade: 'L/ha', ordem: 1 }] : [];
    falta(r, 'taxaLha', r.calda == null ? null : r.calda); falta(r, 'validade', null); falta(r, 'anexoId', null);
  });

  // aplicações: fuso, horários em UTC, origem do clima, horários antigos de aviso e aceite
  db.aplicacoes.forEach((a) => {
    if (!ehObj(a)) return;
    if (!fusoValido(a.fuso)) a.fuso = fusoDaAplicacao(db, a);
    if (a.iniUTC === undefined) a.iniUTC = a.dia && a.ini ? localParaUTC(a.dia, a.ini, a.fuso) : null;
    if (a.fimUTC === undefined) a.fimUTC = a.dia && a.fim ? localParaUTC(a.dia, a.fim, a.fuso) : null;
    a.voos = lista(a.voos); a.clima = lista(a.clima); a.pausas = lista(a.pausas); a.avisos = lista(a.avisos); a.correcoes = lista(a.correcoes);
    falta(a, 'liberacoes', []);
    a.clima.forEach((c) => {
      if (!ehObj(c)) return;
      // o app antigo só gravava o modelo da Open-Meteo: é previsão, nunca medição
      falta(c, 'origem', 'previsao');
      if (c.emUTC === undefined) c.emUTC = a.dia && c.h ? localParaUTC(a.dia, c.h, a.fuso) : null;
    });
    a.avisos.forEach((x) => { if (ehObj(x) && x.emUTC === undefined) x.emUTC = antigoUTC(x.em); });
    if (ehObj(a.aceite) && a.aceite.emUTC === undefined) a.aceite.emUTC = antigoUTC(a.aceite.em);
  });

  // ordens de serviço a partir de contratos, aplicações soltas e orçamentos (uma vez só: ids fixos)
  const porId = new Map(db.ordens.filter(ehObj).map((o) => [o.id, o]));
  const ordemDoContrato = new Map(db.ordens.filter((o) => ehObj(o) && o.contratoId).map((o) => [o.contratoId, o]));
  db.contratos.forEach((c) => {
    if (!ehObj(c) || ordemDoContrato.has(c.id) || porId.has('os-' + c.id)) return;
    const aps = db.aplicacoes.filter((a) => ehObj(a) && a.contratoId === c.id);
    const etapa = etapaDoContrato(c, aps), em = (c.assinado && c.assinado.em) || c.criado || null;
    const o = novaOrdem(db, { id: 'os-' + c.id, clienteId: c.clienteId || null, fazendaId: c.fazendaId || null, talhaoIds: lista(c.talhaoIds).slice(), cultura: c.cultura || '',
      etapa, etapas: [{ etapa, em, por: 'migração' }], contratoId: c.id, aplicacaoIds: [],
      orcamento: { areaHa: c.areaHa == null ? null : c.areaHa, precoHa: c.precoHa == null ? null : c.precoHa, km: null, kmPreco: null, custoHa: null, precoMinimo: null, validade: c.limite || null } });
    db.ordens.push(o); porId.set(o.id, o); ordemDoContrato.set(c.id, o);
  });
  db.aplicacoes.forEach((a) => {
    if (!ehObj(a) || (a.ordemId && porId.has(a.ordemId))) return;
    let o = a.contratoId && ordemDoContrato.get(a.contratoId);
    if (!o) {
      o = porId.get('os-ap-' + a.id);
      if (!o) {
        const t = db.talhoes.find((x) => ehObj(x) && x.id === a.talhaoId), etapa = etapaDeAplicacoes([a]) || 'agendada';
        o = novaOrdem(db, { id: 'os-ap-' + a.id, fazendaId: (t && t.fazendaId) || null, talhaoIds: a.talhaoId ? [a.talhaoId] : [], cultura: (t && t.cultura) || '',
          etapa, etapas: [{ etapa, em: a.dia || null, por: 'migração' }] });
        db.ordens.push(o); porId.set(o.id, o);
      }
    }
    if (!o.aplicacaoIds.includes(a.id)) o.aplicacaoIds.push(a.id);
    a.ordemId = o.id;
  });
  db.orcamentos.forEach((x) => {
    if (!ehObj(x) || porId.has('os-orc-' + x.id) || db.ordens.some((o) => ehObj(o) && o.orcamentoId === x.id)) return;
    const etapa = x.status === 'recusado' ? 'recusada' : x.status === 'aceito' ? 'contrato' : 'orcamento';
    const o = novaOrdem(db, { id: 'os-orc-' + x.id, orcamentoId: x.id, contato: { nome: x.cliente || '', tel: x.tel || '' }, etapa, etapas: [{ etapa, em: x.criado || null, por: 'migração' }],
      orcamento: { areaHa: x.areaHa == null ? null : x.areaHa, precoHa: x.precoHa == null ? null : x.precoHa, km: x.km == null ? null : x.km, kmPreco: x.kmPreco == null ? null : x.kmPreco, custoHa: null, precoMinimo: null, validade: null } });
    db.ordens.push(o); porId.set(o.id, o);
  });

  db.log = db.log.slice(0, LOG_MAX);
  db.v = VERSAO_MODELO;
  return db;
}

// ---------------------------------------------------------------- cópia de segurança
// Confere a estrutura antes de restaurar. Devolve { ok, erros[], avisos[], db (já migrado, se ok), resumo {colecao: n} }.
export function validarCopia(x) {
  const erros = [], avisos = [];
  if (typeof x === 'string') { try { x = JSON.parse(x); } catch (e) { return { ok: false, erros: ['O arquivo não é um JSON válido.'], avisos, db: null, resumo: {} }; } }
  if (!ehObj(x)) return { ok: false, erros: ['O arquivo não é uma cópia do Hersa.'], avisos, db: null, resumo: {} };
  if (!Array.isArray(x.talhoes) && !Array.isArray(x.aplicacoes)) erros.push('O arquivo não é uma cópia do Hersa (não tem talhões nem aplicações).');
  if (typeof x.v === 'number' && x.v > VERSAO_MODELO) erros.push(`Cópia feita numa versão mais nova do Hersa (modelo ${x.v}). Atualize o app antes de restaurar.`);
  if (x.empresa != null && !ehObj(x.empresa)) erros.push('Os dados da empresa estão num formato errado.');
  if (x.cfg != null && !ehObj(x.cfg)) avisos.push('As regras de clima estavam num formato errado e voltam ao padrão.');
  COLECOES.forEach((k) => {
    if (x[k] == null) return;
    if (!Array.isArray(x[k])) { erros.push(`"${ROTULOS[k]}" deveria ser uma lista.`); return; }
    if (k === 'log') return;
    const ruins = x[k].filter((i) => !ehObj(i) || i.id == null || i.id === '').length;
    if (ruins) erros.push(`${ruins} item(ns) em ${ROTULOS[k]} sem identificação.`);
    const ids = x[k].filter(ehObj).map((i) => i.id), rep = ids.length - new Set(ids).size;
    if (rep) avisos.push(`${rep} item(ns) repetido(s) em ${ROTULOS[k]}.`);
  });
  if (!erros.length && Array.isArray(x.aplicacoes) && Array.isArray(x.talhoes)) {
    const ts = new Set(x.talhoes.filter(ehObj).map((t) => t.id));
    const orfas = x.aplicacoes.filter((a) => ehObj(a) && a.talhaoId && !ts.has(a.talhaoId)).length;
    if (orfas) avisos.push(`${orfas} aplicação(ões) apontam para talhão que não está na cópia.`);
  }
  const faltam = COLECOES.filter((k) => k !== 'log' && x[k] == null && ['aplicacoes', 'docs', 'orcamentos', 'contratos', 'clientes'].includes(k));
  if (faltam.length) avisos.push(`A cópia não tem ${faltam.map((k) => ROTULOS[k]).join(', ')}: essas listas começam vazias.`);
  if (erros.length) return { ok: false, erros, avisos, db: null, resumo: {} };
  let db;
  try { db = migrar(x); } catch (e) { return { ok: false, erros: ['Não deu para ler a cópia: ' + e.message], avisos, db: null, resumo: {} }; }
  const resumo = {}; COLECOES.forEach((k) => { if (k !== 'log') resumo[k] = db[k].length; });
  return { ok: true, erros, avisos, db, resumo };
}
// o que muda ao trocar os dados atuais pelos da cópia: [{ colecao, rotulo, antes, depois }] só do que muda
export function compararCopia(atual, nova) {
  const out = [];
  COLECOES.forEach((k) => {
    if (k === 'log') return;
    const a = lista(atual && atual[k]).length, b = lista(nova && nova[k]).length;
    if (a !== b) out.push({ colecao: k, rotulo: ROTULOS[k], antes: a, depois: b });
  });
  const na = atual && atual.empresa && atual.empresa.nome, nb = nova && nova.empresa && nova.empresa.nome;
  if (na !== nb) out.unshift({ colecao: 'empresa', rotulo: 'empresa', antes: na || '', depois: nb || '' });
  return out;
}

export const tamanho = (db) => new TextEncoder().encode(JSON.stringify(db)).length;
