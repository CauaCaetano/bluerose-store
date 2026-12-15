// Hersa · áreas sensíveis (F19): casas, escolas, apiários, água, mata/APP, lavoura orgânica e outros.
// Distância até o talhão e até o trajeto real do drone, faixa de segurança DEFINIDA PELA EMPRESA (o app não afirma
// número legal) e alerta quando o vento (previsão ou medição) sopra do talhão para a área dentro da faixa.
// Camadas do .zip do CAR (SICAR) viram áreas sensíveis pelo nome da camada.
// Sem DOM: roda no navegador e no Node. As telas chamam usarBanco(() => db) uma vez para riscos(talhao, vento) achar
// as áreas da fazenda e as faixas da empresa sozinho; nos testes passe { sensiveis, cfg }.
import { projetor, centro, rumo } from './geo.js';

export const TIPOS = {
  casa: { rotulo: 'Casa ou sede', cor: '#E04F3C' },
  escola: { rotulo: 'Escola ou povoado', cor: '#E04F3C' },
  apiario: { rotulo: 'Apiário', cor: '#E0A21B' },
  agua: { rotulo: 'Rio, córrego ou nascente', cor: '#3D8BD9' },
  mata: { rotulo: 'Mata, APP ou reserva', cor: '#2E7D32' },
  organico: { rotulo: 'Lavoura orgânica ou sensível', cor: '#7CB342' },
  outro: { rotulo: 'Outro ponto', cor: '#B0B0B0' },
};
export const AVISO_NORMA = 'A faixa de cada tipo é definida pela sua empresa. Confira a norma do seu estado, a bula e a receita.';
export const SETOR_VENTO = 45; // graus para cada lado da direção para onde o vento sopra
export const rotuloTipo = (t) => (TIPOS[t] || TIPOS.outro).rotulo;

let fonte = () => null;
export function usarBanco(fn) { fonte = typeof fn === 'function' ? fn : () => null; }

const positivo = (v) => v != null && v !== '' && isFinite(+v) && +v > 0;
// faixa em metros: a do próprio ponto (se a empresa ajustou) ou a do tipo em cfg.faixas; null = a empresa ainda não definiu
export function faixaDe(s, cfg) {
  if (s && positivo(s.faixa)) return +s.faixa;
  const f = cfg && cfg.faixas && s && cfg.faixas[s.tipo];
  return positivo(f) ? +f : null;
}

// ---------------------------------------------------------------- geometria (plano local em metros)
export function poligonosDoTalhao(t) {
  if (!t) return [];
  if (t.geom && Array.isArray(t.geom.coords)) { const r = t.geom.coords.map((p) => p && p[0]).filter((x) => Array.isArray(x) && x.length >= 3); if (r.length) return r; }
  return Array.isArray(t.pol) && t.pol.length >= 3 ? [t.pol] : [];
}
export function formaDe(s) {
  if (!s) return null;
  if (Array.isArray(s.ponto) && s.ponto.length >= 2) return { pts: [s.ponto], fechado: false };
  if (Array.isArray(s.pol) && s.pol.length >= 3) return { pts: s.pol, fechado: true };
  if (Array.isArray(s.linha) && s.linha.length >= 2) return { pts: s.linha, fechado: false };
  return null;
}
const segsDe = (q, fechado) => { const s = []; for (let i = 1; i < q.length; i++) s.push([q[i - 1], q[i]]); if (fechado && q.length > 2) s.push([q[q.length - 1], q[0]]); return s; };
function pertoNoSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0; t = Math.max(0, Math.min(1, t));
  const c = [a[0] + t * dx, a[1] + t * dy]; return { c, d: Math.hypot(p[0] - c[0], p[1] - c[1]) };
}
function dentroXY(p, q) {
  let d = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) d = !d; }
  return d;
}
function cruza(a, b, c, d) {
  const o = (p, q, r) => { const v = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return Math.abs(v) < 1e-9 ? 0 : v > 0 ? 1 : -1; };
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
// menor distância entre duas formas projetadas e o par de pontos mais perto (de A para B)
function maisPerto(A, B) {
  const sa = segsDe(A.q, A.fechado), sb = segsDe(B.q, B.fechado);
  if (B.fechado) for (const p of A.q) if (dentroXY(p, B.q)) return { d: 0, de: p, para: p };
  if (A.fechado) for (const p of B.q) if (dentroXY(p, A.q)) return { d: 0, de: p, para: p };
  for (const s of sa) for (const r of sb) if (cruza(s[0], s[1], r[0], r[1])) return { d: 0, de: s[0], para: s[0] };
  let m = { d: Infinity, de: null, para: null };
  const testa = (p, segs, pDeA) => {
    if (!segs.length) return;
    for (const s of segs) { const x = pertoNoSeg(p, s[0], s[1]); if (x.d < m.d) m = pDeA ? { d: x.d, de: p, para: x.c } : { d: x.d, de: x.c, para: p }; }
  };
  for (const p of A.q) { if (sb.length) testa(p, sb, true); else for (const r of B.q) { const d = Math.hypot(p[0] - r[0], p[1] - r[1]); if (d < m.d) m = { d, de: p, para: r }; } }
  for (const p of B.q) testa(p, sa, false);
  return m;
}
const rumoXY = (de, para) => (Math.atan2(para[0] - de[0], para[1] - de[1]) * 180 / Math.PI + 360) % 360; // 0 = norte, 90 = leste
const difAng = (a, b) => { const d = Math.abs(((a - b) % 360) + 360) % 360; return d > 180 ? 360 - d : d; };

// distância (m) da área sensível até o talhão e o rumo do talhão para a área (graus, 0 = norte); null sem geometria
export function distancia(s, talhao) {
  const f = formaDe(s), pols = poligonosDoTalhao(talhao); if (!f || !pols.length) return null;
  const pr = projetor(centro(pols[0])), B = { q: f.pts.map(pr.m), fechado: f.fechado };
  let best = null;
  pols.forEach((pol) => { const m = maisPerto({ q: pol.map(pr.m), fechado: true }, B); if (!best || m.d < best.d) best = m; });
  return { d: best.d, rumo: best.d > 0 ? Math.round(rumoXY(best.de, best.para)) : null };
}
// distância (m) da área sensível até o trajeto real (lista de linhas [[lat, lon], ...]); null sem trajeto
export function distanciaTrajeto(s, linhas) {
  const f = formaDe(s), ls = (linhas || []).filter((l) => Array.isArray(l) && l.length >= 2); if (!f || !ls.length) return null;
  const pr = projetor(f.pts[0]), B = { q: f.pts.map(pr.m), fechado: f.fechado };
  let min = Infinity; ls.forEach((l) => { min = Math.min(min, maisPerto({ q: l.map(pr.m), fechado: false }, B).d); });
  return min;
}

const nf = (v) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: v < 1000 ? 0 : 1 }).format(v < 1000 ? v : v / 1000);
export const textoDistancia = (d) => (d == null || !isFinite(d) ? '—' : d < 1 ? 'encostado' : d < 1000 ? `${nf(Math.round(d))} m` : `${nf(d)} km`);

// lista ordenada (mais perto primeiro) de { s, d, rumo, faixa, perto } — usada no mapa, relatório e piloto
export function distancias(talhao, lista, cfg) {
  const c = cfg === undefined ? ((fonte() || {}).cfg || null) : cfg;
  return (lista || []).map((s) => { const g = distancia(s, talhao); if (!g) return null; const faixa = faixaDe(s, c); return { s, d: g.d, rumo: g.rumo, faixa, perto: faixa != null && g.d <= faixa }; })
    .filter(Boolean).sort((a, b) => a.d - b.d);
}

// riscos do talhão com o vento: ventoDirecao em graus DE ONDE o vento vem (padrão meteorológico; 270 = vem do oeste e
// sopra para o leste). nivel: 'alerta' (dentro da faixa e a favor do vento), 'atencao' (dentro da faixa, vento para
// outro lado ou sem vento), 'sem-faixa' (empresa não definiu a faixa), 'ok'. o = { sensiveis, cfg, db, trajetos,
// setor, origemVento: 'previsao' | 'medicao' }.
export function riscos(talhao, ventoDirecao, o) {
  o = o || {};
  const banco = o.db || fonte(), cfg = o.cfg !== undefined ? o.cfg : (banco && banco.cfg) || null;
  let lista = o.sensiveis;
  if (!lista) { const f = banco && (banco.fazendas || []).find((x) => talhao && x.id === talhao.fazendaId); lista = (f && f.sensiveis) || []; }
  const setor = o.setor == null ? SETOR_VENTO : +o.setor;
  const temVento = ventoDirecao != null && ventoDirecao !== '' && isFinite(+ventoDirecao);
  const para = temVento ? (((+ventoDirecao + 180) % 360) + 360) % 360 : null;
  const rotVento = o.origemVento === 'medicao' ? 'medição em campo' : 'previsão';
  return lista.map((s) => {
    const g = distancia(s, talhao); if (!g) return null;
    const faixa = faixaDe(s, cfg), dentro = faixa != null && g.d <= faixa;
    const aFavor = temVento ? (g.d === 0 || difAng(g.rumo, para) <= setor) : null;
    const dTraj = o.trajetos ? distanciaTrajeto(s, o.trajetos) : null;
    const nivel = faixa == null ? 'sem-faixa' : dentro && aFavor ? 'alerta' : dentro ? 'atencao' : 'ok';
    const onde = `${s.nome || rotuloTipo(s.tipo)} a ${textoDistancia(g.d)}${g.rumo != null ? ` (a ${rumo(g.rumo)} do talhão)` : ''}`;
    let motivo;
    if (nivel === 'sem-faixa') motivo = `${onde}: faixa de ${rotuloTipo(s.tipo).toLowerCase()} não definida pela empresa`;
    else if (nivel === 'alerta') motivo = `${onde}, dentro da faixa de ${textoDistancia(faixa)} e o vento sopra para lá (vento de ${rumo(+ventoDirecao)}, ${rotVento})`;
    else if (nivel === 'atencao') motivo = temVento ? `${onde}, dentro da faixa de ${textoDistancia(faixa)}; vento de ${rumo(+ventoDirecao)} sopra para outro lado (${rotVento})` : `${onde}, dentro da faixa de ${textoDistancia(faixa)}; sem previsão de vento`;
    else motivo = `${onde}, fora da faixa de ${textoDistancia(faixa)}`;
    return { s, id: s.id, tipo: s.tipo, nome: s.nome, d: g.d, rumo: g.rumo, faixa, dentro, aFavor, dTrajeto: dTraj, nivel, motivo };
  }).filter(Boolean).sort((a, b) => ORDEM[a.nivel] - ORDEM[b.nivel] || a.d - b.d);
}
const ORDEM = { alerta: 0, atencao: 1, 'sem-faixa': 2, ok: 3 };

// ---------------------------------------------------------------- camadas do .zip do CAR (SICAR)
// O .zip da consulta pública traz um shapefile por camada: AREA_IMOVEL, APP, HIDROGRAFIA, NASCENTE_OLHO_DAGUA,
// RESERVA_LEGAL, VEGETACAO_NATIVA, USO_RESTRITO, AREA_CONSOLIDADA, SERVIDAO_ADMINISTRATIVA...
const tokens = (nome) => `_${String(nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_`;
const REGRAS_CAR = [
  [/_AREA_IMOVEL_|_IMOVEL_|_PERIMETRO_/, { papel: 'perimetro' }],
  [/NASCENTE|OLHO_?D_?AGUA/, { papel: 'sensivel', tipo: 'agua', camadaCar: 'nascente' }],
  [/HIDROGRAFIA|_RIOS?_|CURSO_?D_?AGUA|_LAGOS?_|LAGOA|REPRESA|RESERVATORIO|MASSA_?D_?AGUA|VEREDA|BANHADO/, { papel: 'sensivel', tipo: 'agua', camadaCar: 'hidrografia' }],
  [/RESERVA_LEGAL|_ARL_|_RL_/, { papel: 'sensivel', tipo: 'mata', camadaCar: 'RL' }],
  [/_APPS?_|PRESERVACAO_PERMANENTE/, { papel: 'sensivel', tipo: 'mata', camadaCar: 'APP' }],
  [/VEGETACAO_NATIVA|REMANESCENTE|USO_RESTRITO|MANGUE|TOPO_DE_MORRO|BORDA_DE_CHAPADA/, { papel: 'sensivel', tipo: 'mata', camadaCar: 'vegetacao' }],
];
// { papel: 'perimetro' } | { papel: 'sensivel', tipo, camadaCar } | null (não é sensível: pode ser talhão)
export function classificarCamada(nome) {
  const t = tokens(nome); if (t === '__') return null;
  for (const [re, c] of REGRAS_CAR) if (re.test(t)) return { ...c };
  return null;
}
const NOME_CAMADA = { nascente: 'Nascente', hidrografia: 'Rio ou córrego (CAR)', RL: 'Reserva legal (CAR)', APP: 'APP (CAR)', vegetacao: 'Vegetação nativa (CAR)' };
// área importada { nome, pol, camada } -> área sensível pronta para a fazenda (sem id; a faixa vem da empresa)
export function sensivelDoCar(area, classe) {
  const c = classe || classificarCamada(area && area.camada); if (!c || c.papel !== 'sensivel') return null;
  // no CAR o "nome" costuma ser o número do imóvel (UF-0000000-...): aí vale o nome da camada
  const nome = area.nome && !/^(área|area)\s*\d+$/i.test(area.nome) && !/^[A-Z]{2}-\d{7}-/i.test(area.nome) ? area.nome : NOME_CAMADA[c.camadaCar];
  const s = { tipo: c.tipo, nome, camadaCar: c.camadaCar, fonte: 'CAR' };
  if (area.ponto) s.ponto = area.ponto; else if (area.linha) s.linha = area.linha; else s.pol = area.pol;
  return s;
}
// tudo que veio do arquivo do CAR: contorno, áreas sensíveis e o resto (candidatos a talhão)
export function separarCar(areas) {
  const r = { perimetro: null, sensiveis: [], outras: [] };
  (areas || []).forEach((a) => {
    const c = classificarCamada(a.camada);
    if (c && c.papel === 'perimetro') { if (!r.perimetro) r.perimetro = a.pol; else r.outras.push(a); }
    else if (c && c.papel === 'sensivel') r.sensiveis.push(sensivelDoCar(a, c));
    else r.outras.push(a);
  });
  return r;
}
