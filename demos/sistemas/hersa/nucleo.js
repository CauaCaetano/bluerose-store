// Hersa · núcleo: dados, gravação, contas da aplicação (área, calda, dose, cobertura), lacre e utilidades de tela.
import { exemplo, vazio, VERSAO, hoje, diaMais } from './dados.js';
import { cobertura, areaHa, centro, deltaT, comprimentoM } from './geo.js';
export const comprimentoLinha = comprimentoM;

export const CHAVE = 'hersa-v1';
export const $ = (s, el) => (el || document).querySelector(s);
export const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
export const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { hoje, diaMais };

// ---------------------------------------------------------------- dados
export let db;
const novo = new URLSearchParams(location.search).has('novo');
try { db = novo && !window.veltriaConta ? null : JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { db = null; }
if (window.veltriaConta) window.veltriaComecaVazio = true;
if (!db || !Array.isArray(db.talhoes)) db = window.veltriaConta ? vazio(window.veltriaConta.empresa) : exemplo();
// ?novo=1 vale uma vez: grava o exemplo novo e tira o parâmetro do endereço (recarregar depois não zera de novo)
if (novo) {
  if (!window.veltriaConta) { try { localStorage.setItem(CHAVE, JSON.stringify(db)); } catch (e) { /* o aviso de espaço aparece no próximo salvar */ } }
  try { const u = new URL(location.href); u.searchParams.delete('novo'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) { /* navegador antigo */ }
}
// campos que versões novas trouxeram
(function completar() {
  const b = vazio(); Object.keys(b).forEach((k) => { if (db[k] == null) db[k] = b[k]; });
  Object.keys(b.cfg).forEach((k) => { if (db.cfg[k] == null) db.cfg[k] = b.cfg[k]; });
  db.v = VERSAO;
})();
let gravando = 0;
export function salvar() {
  clearTimeout(gravando);
  try { localStorage.setItem(CHAVE, JSON.stringify(db)); return true; } catch (e) {
    const cheio = e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
    console.error(e);
    toast(cheio ? 'O aparelho ficou sem espaço para guardar. Exporte uma cópia em Configurações.' : 'Não consegui guardar neste aparelho. Exporte uma cópia em Configurações.', true);
    return false;
  }
}
window.veltriaDados = () => db;
export function trocarDados(novoDb) { db = novoDb; salvar(); }

export const uid = (p) => (p || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const quem = () => (window.veltriaConta && window.veltriaConta.nome) || (window.veltriaConta ? 'conta' : 'demonstração');
export function registrar(acao) { db.log.unshift({ em: new Date().toISOString(), quem: quem(), acao }); db.log = db.log.slice(0, 400); }

// ---------------------------------------------------------------- formatos
const nf = (c) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
export const n0 = (v) => nf(0).format(v || 0), n1 = (v) => nf(1).format(v || 0), n2 = (v) => nf(2).format(v || 0);
export const ha = (v) => `${n1(v)} ha`;
export const brl = (v) => `R$ ${n2(v)}`;
export const dataBr = (d) => (d ? esc(String(d).slice(0, 10).split('-').reverse().join('/')) : '');
export const dataCurta = (d) => (d ? esc(String(d).slice(5, 10).split('-').reverse().join('/')) : '');
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const diaSemana = (d) => SEMANA[new Date(d + 'T12:00:00Z').getUTCDay()];
export const agoraHM = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(11, 16);
export function quando(d) {
  const h = hoje(); if (d === h) return 'hoje'; if (d === diaMais(h, 1)) return 'amanhã'; if (d === diaMais(h, -1)) return 'ontem';
  return `${diaSemana(d)}, ${dataCurta(d)}`;
}
export const diasAte = (d) => Math.round((Date.parse(d + 'T12:00:00Z') - Date.parse(hoje() + 'T12:00:00Z')) / 864e5);

// ---------------------------------------------------------------- buscas
const acha = (lista, id) => (db[lista] || []).find((x) => x.id === id);
export const cliente = (id) => acha('clientes', id), fazenda = (id) => acha('fazendas', id), talhao = (id) => acha('talhoes', id);
export const contrato = (id) => acha('contratos', id), receita = (id) => acha('receitas', id), produto = (id) => acha('produtos', id);
export const drone = (id) => acha('drones', id), pessoa = (id) => acha('pessoas', id), aplicacao = (id) => acha('aplicacoes', id);
export const areaTalhao = (t) => (t ? (t.areaMedida || areaHa(t.pol)) : 0);
export const nomeTalhao = (t) => { if (!t) return '—'; const f = fazenda(t.fazendaId); return `${f ? f.nome.replace(/^Fazenda /, '') : ''} · ${t.nome}`; };

// ---------------------------------------------------------------- contas da aplicação
const cobCache = new Map();
export function coberturaAp(a) {
  const t = talhao(a.talhaoId); if (!t) return null;
  const voos = (a.voos || []).filter((v) => v.linha && v.linha.length > 1); if (!voos.length) return null;
  const larg = (v) => v.largura || db.cfg.largura;
  const k = a.id + ':' + voos.map((v) => v.id + ':' + v.linha.length + ':' + larg(v)).join(',') + ':' + t.pol.length + ':' + t.pol[0];
  if (!cobCache.has(k)) cobCache.set(k, cobertura(t.pol, voos.map((v) => ({ linha: v.linha, largura: larg(v) }))));
  return cobCache.get(k);
}
// área aplicada: pela cobertura do trajeto nos voos que têm trajeto, mais a área que o piloto anotou nos voos sem trajeto.
// Depois do lacre vale a área guardada no encerramento (mexer no desenho do talhão não muda a área de uma aplicação lacrada).
export function areaAp(a) {
  if (a.lacre && a.areaHa != null && isFinite(+a.areaHa)) return +a.areaHa;
  return areaCalculada(a);
}
function areaCalculada(a) {
  const c = coberturaAp(a);
  const manual = (a.voos || []).filter((v) => !(v.linha && v.linha.length > 1)).reduce((s, v) => s + (+v.areaHa || 0), 0);
  return Math.round(((c ? c.coberto : 0) + manual) * 10) / 10;
}
export const caldaAp = (a) => (a.voos || []).reduce((s, v) => s + (+v.caldaL || 0), 0);
export const minutosAp = (a) => (a.voos || []).reduce((s, v) => s + (+v.minutos || 0), 0);
export const precoAp = (a) => { const c = contrato(a.contratoId); return c ? c.precoHa : db.cfg.precoHa; };
export const valorAp = (a) => (a.cobranca && a.cobranca.valor) || Math.round(areaAp(a) * precoAp(a) * 100) / 100;
// dose real (L/ha de calda e de produto) contra a receita; diferença em %
export function conferenciaDose(a) {
  const r = receita(a.receitaId), ar = areaAp(a), cal = caldaAp(a);
  if (!r || !ar) return null;
  const caldaHa = cal / ar, difCalda = (caldaHa / r.calda - 1) * 100;
  // produto estimado pela receita (o piloto não anotou o total): não serve para conferir a dose
  const estimado = !!a.produtoEstimado;
  const prodHa = a.produtoL && !estimado ? a.produtoL / ar : null, difProd = prodHa != null && r.dose ? (prodHa / r.dose - 1) * 100 : null;
  const ok = Math.abs(difCalda) <= 10 && (difProd == null || Math.abs(difProd) <= 10);
  return { caldaHa, difCalda, prodHa, difProd, ok, r, estimado };
}
export const horaMin = (h) => { const [a, b] = String(h || '0:0').split(':').map(Number); return a * 60 + b; };
export const minHora = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
export function resumoClima(a) {
  const s = a.clima || []; if (!s.length) return null;
  const mm = (k) => [Math.min(...s.map((x) => x[k])), Math.max(...s.map((x) => x[k]))];
  return { vento: mm('vento'), rajada: Math.max(...s.map((x) => x.rajada || x.vento)), temp: mm('temp'), ur: mm('ur'), dt: mm('dt'), dir: s[0].dir };
}
// regra do clima: devolve { pode, motivos[] }
export function regraClima(c) {
  const f = db.cfg, m = [];
  if (c.vento > f.ventoMax) m.push(`vento de ${n1(c.vento)} km/h (limite ${f.ventoMax})`);
  if (c.rajada && c.rajada > f.ventoMax + 4) m.push(`rajada de ${n1(c.rajada)} km/h`);
  if (c.vento < f.ventoMin) m.push(`vento abaixo de ${f.ventoMin} km/h (risco de inversão térmica)`);
  const dt = c.dt != null ? c.dt : deltaT(c.temp, c.ur);
  if (dt > f.deltaMax) m.push(`Delta T ${n1(dt)} °C (acima de ${f.deltaMax})`);
  if (dt < f.deltaMin) m.push(`Delta T ${n1(dt)} °C (abaixo de ${f.deltaMin})`);
  if (c.temp > f.tempMax) m.push(`temperatura de ${n1(c.temp)} °C (limite ${f.tempMax})`);
  if (c.ur < f.umidMin) m.push(`umidade de ${n0(c.ur)}% (mínimo ${f.umidMin}%)`);
  if (c.chuva) m.push('chuva agora');
  return { pode: !m.length, motivos: m, dt };
}

// contrato: área cumprida, recebido e a receber
export function contaContrato(c) {
  const aps = db.aplicacoes.filter((a) => a.contratoId === c.id && a.status === 'concluida');
  const feito = aps.reduce((s, a) => s + areaAp(a), 0);
  const recebido = aps.filter((a) => a.cobranca && a.cobranca.pago).reduce((s, a) => s + valorAp(a), 0) + (c.recebimentos || []).reduce((s, r) => s + r.valor, 0);
  const aReceber = aps.filter((a) => !(a.cobranca && a.cobranca.pago)).reduce((s, a) => s + valorAp(a), 0);
  return { feito, pct: c.areaHa ? feito / c.areaHa * 100 : 0, valor: c.areaHa * c.precoHa, recebido, aReceber, aps };
}
export const STATUS_CT = {
  proposta: ['Proposta', 'cinza'], aguardando: ['Aguardando assinatura', 'ambar'], assinado: ['Assinado, a cumprir', 'azul'],
  andamento: ['Em andamento', 'laranja'], concluido: ['Concluído, a receber', 'verde'], encerrado: ['Encerrado', 'escuro'],
};
export const STATUS_AP = { agendada: ['Agendada', 'azul'], andamento: ['Em aplicação', 'laranja'], pausada: ['Pausada', 'ambar'], concluida: ['Concluída', 'verde'], cancelada: ['Cancelada', 'cinza'] };

// ---------------------------------------------------------------- regularidade (o selo)
export function regularidade() {
  const itens = [];
  db.docs.forEach((d) => itens.push({ nome: d.tipo, numero: d.numero, vence: d.vence }));
  db.pessoas.filter((p) => p.funcao === 'piloto').forEach((p) => itens.push({ nome: `CAAR · ${p.nome}`, numero: p.caar, vence: p.vence, obs: p.obs }));
  itens.forEach((i) => { const n = i.vence ? diasAte(i.vence) : null; i.dias = n; i.estado = !i.numero ? 'falta' : n == null ? 'ok' : n < 0 ? 'vencido' : n <= 60 ? 'vence' : 'ok'; });
  const ruins = itens.filter((i) => i.estado === 'vencido' || i.estado === 'falta');
  return { itens, ok: !ruins.length && itens.length > 0, vencendo: itens.filter((i) => i.estado === 'vence'), ruins };
}

// ---------------------------------------------------------------- lacre (registro que não se edita sem deixar rastro)
// O lacre guarda um retrato compacto feito na hora do encerramento: os dados da própria aplicação (com o trajeto
// reduzido a uma impressão digital) e os nomes daquele momento, só para consulta. A conferência compara apenas os dados
// da própria aplicação: renomear um drone, um piloto ou um talhão depois não acusa alteração.
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return v === undefined ? 'null' : JSON.stringify(v);
}
async function sha256(txt) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const nul = (x) => (x === undefined || x === '' ? null : x);
// os campos da própria aplicação (área, voos, produto, clima, horários e ids)
async function proprios(a) {
  const voos = [];
  for (const v of a.voos || []) {
    const l = v.linha || [];
    voos.push({ id: nul(v.id), droneId: nul(v.droneId), pilotoId: nul(v.pilotoId), ini: nul(v.ini), fim: nul(v.fim), minutos: nul(v.minutos), caldaL: nul(v.caldaL), largura: nul(v.largura), areaHa: nul(v.areaHa),
      pontos: l.length, trajeto: l.length ? await sha256(canon(l)) : null });
  }
  return { id: a.id, contratoId: nul(a.contratoId), talhaoId: nul(a.talhaoId), receitaId: nul(a.receitaId), dia: nul(a.dia), ini: nul(a.ini), fim: nul(a.fim),
    areaHa: nul(a.areaHa), produtoL: nul(a.produtoL), produtoEstimado: !!a.produtoEstimado, voos, clima: a.clima || [], pausas: a.pausas || [] };
}
export async function retrato(a) {
  const t = talhao(a.talhaoId) || {}, r = receita(a.receitaId) || {}, c = contrato(a.contratoId) || {};
  return {
    v: 2, proprios: await proprios(a),
    // nomes como estavam no encerramento (consulta; não entram na conferência)
    nomes: { contrato: c.numero || '', talhao: t.nome || '', poligono: (t.pol || []).length ? await sha256(canon(t.pol)) : null,
      receita: { numero: r.numero || '', produto: (produto(r.produtoId) || {}).nome || '', dose: nul(r.dose), calda: nul(r.calda), alvo: r.alvo || '' },
      voos: (a.voos || []).map((v) => ({ drone: (drone(v.droneId) || {}).nome || '', piloto: (pessoa(v.pilotoId) || {}).nome || '' })) },
  };
}
export async function lacrar(a) {
  if (a.areaHa == null) a.areaHa = areaCalculada(a); // a área fica guardada no registro lacrado
  const r = await retrato(a);
  a.lacre = { v: 2, hash: await sha256(canon(r)), em: new Date().toISOString(), por: quem(), retrato: r };
  if (typeof window.hersaLacreNuvem === 'function') { try { a.lacre.servidor = await window.hersaLacreNuvem(a); } catch (e) { /* fica só no aparelho até a próxima tentativa */ } }
  return a.lacre;
}
// lacre das versões antigas (guardava o trajeto inteiro e conferia os nomes): passa para o retrato compacto,
// usando os valores guardados no lacre antigo (não os atuais), para não apagar uma alteração feita depois
export async function migrarLacre(a) {
  const L = a.lacre; if (!L || L.v === 2 || !L.retrato) return false;
  const o = L.retrato, intacto = (await sha256(canon(o))) === L.hash;
  const voosVivos = a.voos || [];
  const voos = [];
  for (let i = 0; i < (o.voos || []).length; i++) {
    const v = o.voos[i], vivo = voosVivos[i] || {}, l = v.trajeto || [];
    voos.push({ id: nul(vivo.id), droneId: nul(vivo.droneId), pilotoId: nul(vivo.pilotoId), ini: nul(v.ini), fim: nul(v.fim), minutos: nul(vivo.minutos), caldaL: nul(v.caldaL), largura: nul(v.largura), areaHa: nul(v.areaHa),
      pontos: l.length, trajeto: l.length ? await sha256(canon(l)) : null });
  }
  if (a.areaHa == null && o.areaAplicada != null) a.areaHa = o.areaAplicada;
  const r = { v: 2, migrado: true, proprios: { id: a.id, contratoId: nul(a.contratoId), talhaoId: nul(a.talhaoId), receitaId: nul(a.receitaId), dia: nul(o.dia), ini: nul(o.ini), fim: nul(o.fim),
    areaHa: nul(o.areaAplicada), produtoL: nul(o.produtoL), produtoEstimado: !!a.produtoEstimado, voos, clima: o.clima || [], pausas: o.pausas || [] },
    nomes: { contrato: o.contrato || '', talhao: o.talhao || '', poligono: (o.poligono || []).length ? await sha256(canon(o.poligono)) : null, receita: o.receita || {}, voos: (o.voos || []).map((v) => ({ drone: v.drone || '', piloto: v.piloto || '' })) } };
  a.lacre = { v: 2, hash: await sha256(canon(r)), hashAntigo: L.hash, antigoIntacto: intacto, em: L.em, por: L.por, retrato: r, servidor: L.servidor };
  if (!a.lacre.servidor) delete a.lacre.servidor;
  return true;
}
// confere se os dados da aplicação ainda são os que foram lacrados
export async function conferirLacre(a) {
  if (!a.lacre) return null;
  const L = a.lacre, r = L.retrato || {};
  const retratoIntacto = (await sha256(canon(r))) === L.hash && L.antigoIntacto !== false;
  const igual = retratoIntacto && !!r.proprios && canon(await proprios(a)) === canon(r.proprios);
  return { igual, retratoIntacto, correcoes: (a.correcoes || []).length };
}
export const codigoCurto = (h) => (h ? h.slice(0, 4).toUpperCase() + '-' + h.slice(4, 8).toUpperCase() + '-' + h.slice(-4).toUpperCase() : '');

// ---------------------------------------------------------------- MAPA (Portaria 298, registro de cada aplicação)
// os campos que o sistema confere antes do relatório do mês
export function camposMapa(a) {
  const t = talhao(a.talhaoId), f = t && fazenda(t.fazendaId), c = contrato(a.contratoId), cl = c && cliente(c.clienteId), r = receita(a.receitaId), p = r && produto(r.produtoId);
  const v = (a.voos || [])[0] || {}, rc = resumoClima(a);
  const campos = [
    ['Contratante', cl && cl.nome], ['Propriedade e município', f && `${f.nome} · ${f.municipio}-${f.uf}`],
    ['Coordenadas', t && centro(t.pol) ? centro(t.pol).map((x) => x.toFixed(5)).join(', ') : ''], ['Cultura', (r && r.cultura) || (t && t.cultura)],
    ['Área tratada (ha)', areaAp(a) ? n1(areaAp(a)) : ''], ['Data e horário', a.dia && a.ini ? `${dataBr(a.dia)} ${a.ini}–${a.fim || ''}` : ''],
    ['Produto e dose', p && r ? `${p.nome} · ${n2(r.dose)} L/ha` : ''], ['Volume de calda', caldaAp(a) ? `${n0(caldaAp(a))} L` : ''],
    ['Clima (vento, temp., umidade)', rc ? `${n1(rc.vento[0])}–${n1(rc.vento[1])} km/h · ${n0(rc.temp[0])}–${n0(rc.temp[1])} °C · ${rc.ur[0]}–${rc.ur[1]}%` : ''],
    ['Receituário agronômico', r ? `nº ${r.numero}` : ''], ['Piloto e drone', v.pilotoId && v.droneId ? `${(pessoa(v.pilotoId) || {}).nome} · ${(drone(v.droneId) || {}).nome}` : ''],
  ];
  (a.faltando || []).forEach((x) => campos.push([x.charAt(0).toUpperCase() + x.slice(1), '']));
  return { campos, faltam: campos.filter((x) => !x[1]).map((x) => x[0]) };
}

// ---------------------------------------------------------------- tela: avisos, janelas e confirmação
export function toast(msg, erro) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.className = erro ? 'erro mostra' : 'mostra'; clearTimeout(t._x); t._x = setTimeout(() => { t.className = ''; }, 3800);
}
// janela (modal): Esc fecha, o foco entra nela, o Tab fica dentro e, ao fechar, o foco volta para onde estava
let focoAntes = null;
const FOCAVEIS = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
export function abrir(html, aoAbrir) {
  const c = $('#camada');
  if (c.hidden) focoAntes = document.activeElement;
  c.innerHTML = `<div class="janela" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`; c.hidden = false;
  const j = $('.janela', c), tit = $('h2', j); if (tit) { tit.id = 'janela-tit'; j.setAttribute('aria-labelledby', 'janela-tit'); }
  const foco = $('input:not([type="hidden"]):not([disabled]),select,textarea', j) || $('button:not([disabled])', j) || j;
  setTimeout(() => { if (j.isConnected) foco.focus(); }, 30);
  $$('[data-fechar]', c).forEach((b) => b.addEventListener('click', fechar));
  if (aoAbrir) aoAbrir(j);
  return j;
}
export function fechar() {
  const c = $('#camada'); if (!c) return;
  const estavaAberta = !c.hidden; c.hidden = true; c.innerHTML = '';
  if (estavaAberta && focoAntes && focoAntes.isConnected && typeof focoAntes.focus === 'function') { try { focoAntes.focus({ preventScroll: true }); } catch (e) { /* elemento sumiu */ } }
  focoAntes = null;
}
document.addEventListener('keydown', (e) => {
  const c = $('#camada'); if (!c || c.hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); fechar(); return; }
  if (e.key !== 'Tab') return;
  const j = $('.janela', c); if (!j) return;
  const fs = $$(FOCAVEIS, j).filter((x) => x.offsetParent !== null || x === document.activeElement);
  if (!fs.length) { e.preventDefault(); j.focus(); return; }
  const pri = fs[0], ult = fs[fs.length - 1];
  if (!j.contains(document.activeElement)) { e.preventDefault(); pri.focus(); }
  else if (e.shiftKey && (document.activeElement === pri || document.activeElement === j)) { e.preventDefault(); ult.focus(); }
  else if (!e.shiftKey && document.activeElement === ult) { e.preventDefault(); pri.focus(); }
});
export const cab = (tit, sub) => `<header class="j-cab"><div><h2>${esc(tit)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div><button type="button" class="j-x" data-fechar aria-label="Fechar">×</button></header>`;
export function confirmar(tit, txt, botao, fazer) {
  abrir(`${cab(tit)}<p class="j-txt">${esc(txt)}</p><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button type="button" class="bt bt-laranja" id="j-ok">${esc(botao)}</button></div>`,
    (j) => $('#j-ok', j).addEventListener('click', () => { fechar(); fazer(); }));
}
export const lerForm = (f) => { const o = {}; new FormData(f).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; }); return o; };
// "7,5" e "7.5" viram 7,5; "1.234,5" e "1.234" (milhar) viram 1234,5 e 1234
export const num = (v) => {
  let t = String(v == null ? '' : v).trim().replace(/\s/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^[-+]?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const x = Number(t); return isFinite(x) ? x : 0;
};
export const numIn = (v) => (v == null || v === '' ? '' : String(v).replace('.', ','));
export const wa = (tel, txt) => `https://wa.me/${('55' + String(tel || '').replace(/\D/g, '')).replace(/^5555/, '55')}?text=${encodeURIComponent(txt)}`;
export const chip = (txt, cor) => `<span class="chip chip-${cor}">${esc(txt)}</span>`;
export function baixar(nome, conteudo, tipo) {
  const b = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo || 'text/plain;charset=utf-8' });
  const u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}
// ícones (traço simples)
const P = {
  hoje: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>', agenda: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M8 15l2 2 4-4"/>',
  drone: '<circle cx="5" cy="6" r="2.4"/><circle cx="19" cy="6" r="2.4"/><path d="M7 7l3 3h4l3-3"/><rect x="9" y="10" width="6" height="4" rx="1"/><path d="M10 14l-2 4M14 14l2 4M12 14v5"/>',
  contrato: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h6M9 16h4"/><path d="M14 19l5-5 1.5 1.5-5 5H14z"/>',
  talhao: '<path d="M3 17c4-2 7-2 9 0s5 2 9 0"/><path d="M3 12c4-2 7-2 9 0s5 2 9 0"/><path d="M3 7c4-2 7-2 9 0s5 2 9 0"/>',
  equipe: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.4"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M15 14.5c3 0 6 2 6 5.5"/>',
  receita: '<path d="M7 3h10v18H7z"/><path d="M10 8h4M10 12h4M10 16h2"/>', mapa: '<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  dinheiro: '<path d="M4 19V11M10 19V7M16 19v-5M22 19H2"/>', orc: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  piloto: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>', cfg: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  mais: '<path d="M4 7h16M4 12h16M4 17h16"/>', ok: '<path d="M5 12l5 5 9-10"/>', alerta: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>', relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  vento: '<path d="M3 8h11a3 3 0 1 0-3-3"/><path d="M3 12h16a3 3 0 1 1-3 3"/><path d="M3 16h8"/>', gota: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>', termo: '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z"/>',
  baixar: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', zap: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9c0 3 3 6 6 6l1-1.5-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2z"/>',
  mais1: '<path d="M12 5v14M5 12h14"/>', lixo: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', lapis: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', escudo: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  sinal: '<path d="M5 12.5a10 10 0 0 1 14 0M8 15.5a6 6 0 0 1 8 0"/><circle cx="12" cy="19" r="1.2"/><path d="M3 3l18 18"/>', pausa: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  bateria: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M21 10v4"/><path d="M6 10v4M9 10v4M12 10v4"/>', lupa: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  abelha: '<ellipse cx="12" cy="13" rx="4" ry="5.5"/><path d="M8.5 11h7M8.2 14h7.6M12 7.5V5M9 4l1.5 1.5M15 4l-1.5 1.5"/><path d="M8 10C5 8 3 9 4 11s3 1 4 0M16 10c3-2 5-1 4 1s-3 1-4 0"/>',
  casa: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>', agua: '<path d="M2 9c3-2 5-2 7 0s5 2 7 0 4-2 6 0"/><path d="M2 15c3-2 5-2 7 0s5 2 7 0 4-2 6 0"/>', arvore: '<path d="M12 21v-5"/><path d="M12 3l6 8h-3l4 5H5l4-5H6z"/>',
  lacre: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.5"/>', camada: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
};
export const ic = (n, cls) => `<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${P[n] || ''}</svg>`;

// a equipe salvou na nuvem: relê os dados do aparelho (conta-nuvem já juntou) sem recarregar a página
export function recarregar() { try { const x = JSON.parse(localStorage.getItem(CHAVE) || 'null'); if (x && Array.isArray(x.talhoes)) db = x; } catch (e) { /* fica o que está na memória */ } }

// ---------------------------------------------------------------- casca da tela
export const mapas = [];
// o que precisa parar quando a tela muda (ex.: o GPS de andar a borda)
const aoSairLista = [];
export function aoSair(f) { aoSairLista.push(f); }
export function limparMapas() {
  while (aoSairLista.length) { try { aoSairLista.pop()(); } catch (e) { /* segue */ } }
  while (mapas.length) { try { const m = mapas.pop(); m.stop(); m.off(); m.remove(); } catch (e) { /* já removido */ } } }
export function topo(tit, sub, extra) {
  return `<header class="topo"><div class="topo-tit"><h1>${tit}</h1>${sub ? `<span class="topo-sub">${sub}</span>` : ''}</div>
  <div class="topo-dir">${extra || ''}<span class="relogio">${ic('relogio')}<b>agora ${agoraHM()}</b></span><button type="button" class="bt-aa" data-letra aria-label="Tamanho da letra" title="Tamanho da letra">Aa</button></div></header>`;
}
export function aplicarLetra() { document.documentElement.style.setProperty('--letra', String(db.cfg.letra || 1)); }
export function trocarLetra() { const op = [1, 1.15, 1.3]; db.cfg.letra = op[(op.indexOf(db.cfg.letra || 1) + 1) % op.length]; aplicarLetra(); salvar(); toast(db.cfg.letra === 1 ? 'Letra normal.' : db.cfg.letra < 1.2 ? 'Letra grande.' : 'Letra bem grande.'); }
