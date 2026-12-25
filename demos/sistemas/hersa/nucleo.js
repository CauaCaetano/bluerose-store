// Hersa · núcleo: dados, gravação, contas da aplicação (área, calda, dose, cobertura), lacre e utilidades de tela.
import { demonstracao, vazio } from './dados.js';
import { cobertura, areaHa, areaGeomHa, centro, deltaT, comprimentoM, hashGeom, simplificar } from './geo.js';
import { doseLiquidaHa } from './calda.js';
import { canon, sha256 } from './canon.js';
import * as T from './tempo.js';
import { migrar, validarCopia, compararCopia, fusoEmpresa, fusoDaFazenda, fusoDaAplicacao, docDe, tamanho, LIMITES_PADRAO, LOG_MAX, TAMANHO_ALERTA } from './modelo.js';
import * as L from './lacre.js';
import { leiturasDoVoo } from './clima.js';
export const comprimentoLinha = comprimentoM;
export { validarCopia, compararCopia, docDe };

export const CHAVE = 'hersa-v1';
export const $ = (s, el) => (el || document).querySelector(s);
export const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
export const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const diaMais = T.diaMais;

// ---------------------------------------------------------------- dados
export let db;
const novo = new URLSearchParams(location.search).has('novo');
let corrompido = false;
try { db = novo && !window.veltriaConta ? null : JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) {
  // texto cortado (bateria acabou no meio da gravação): guarda uma cópia antes que o próximo salvar grave por cima
  db = null; corrompido = true;
  try { localStorage.setItem(CHAVE + '-corrompido-' + Date.now(), localStorage.getItem(CHAVE) || ''); } catch (e2) { /* sem espaço: segue */ }
}
if (corrompido) setTimeout(() => { try { toast('Os dados deste aparelho vieram danificados. Guardei uma cópia deles e abri o sistema de novo. Fale com o suporte antes de apagar o navegador.', true); } catch (e) { /* tela ainda não montou */ } }, 1500);
if (window.veltriaConta) window.veltriaComecaVazio = true;
if (!db || !Array.isArray(db.talhoes)) db = window.veltriaConta ? vazio(window.veltriaConta.empresa) : demonstracao();
// ?novo=1 vale uma vez: grava o exemplo novo e tira o parâmetro do endereço (recarregar depois não zera de novo)
if (novo) {
  if (!window.veltriaConta) { try { localStorage.setItem(CHAVE, JSON.stringify(db)); } catch (e) { /* o aviso de espaço aparece no próximo salvar */ } }
  try { const u = new URL(location.href); u.searchParams.delete('novo'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) { /* navegador antigo */ }
}
// leva os dados de qualquer versão anterior ao modelo atual (idempotente: rodar de novo não muda nada)
db = migrarSeguro(db);
function migrarSeguro(x) { try { return migrar(x); } catch (e) { console.error(e); return x; } }
let gravando = 0, avisouTamanho = false, avisouEspaco = false, aliviando = false, falhouSalvarEm = 0;
// o navegador guarda uns 5 milhões de caracteres por endereço (cerca de 10 MB); tudo do Hersa vai num item só
const LIMITE_LOCAL = 5000000;
export function salvar() {
  clearTimeout(gravando);
  try {
    const txt = JSON.stringify(db);
    localStorage.setItem(CHAVE, txt);
    if (txt.length > TAMANHO_ALERTA && !avisouTamanho) { avisouTamanho = true; console.warn(`Hersa: documento da empresa com ${Math.round(tamanho(db) / 1024)} KB (limite do servidor: 1 MB).`); }
    if (txt.length > LIMITE_LOCAL * 0.7) {
      if (!avisouEspaco) { avisouEspaco = true; setTimeout(() => { try { toast(`A memória deste aparelho está em ${Math.round(txt.length / LIMITE_LOCAL * 100)}%. Exporte uma cópia em Configurações e apague o que não usa mais.`, true); } catch (e) { /* tela ainda não montou */ } }, 800); }
      aliviarTrajetos();
    } else if (txt.length < LIMITE_LOCAL * 0.6) avisouEspaco = false;
    return true;
  } catch (e) {
    const cheio = e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
    console.error(e);
    falhouSalvarEm = Date.now(); // o "salvo" da tela, logo depois, não pode cobrir este aviso
    toast(cheio ? 'Não consegui salvar neste aparelho: memória cheia. O que você fez agora pode se perder. Exporte uma cópia em Configurações e libere espaço.' : 'Não consegui guardar neste aparelho. Exporte uma cópia em Configurações.', true);
    if (cheio) aliviarTrajetos();
    return false;
  }
}
// Com o documento grande, o trajeto de voo já guardado no armazém sai do estado e fica só uma versão leve (até 300 pontos).
// Só mexe em aplicação já lacrada e em voo que o armazém guarda inteiro (v.trajeto.hash): confere que o hash do desenho de
// agora é o do armazém, então o lacre continua batendo (voo sem linha usa o hash e a contagem de pontos do armazém).
async function aliviarTrajetos() {
  if (aliviando) return; aliviando = true;
  try {
    let n = 0;
    for (const a of db.aplicacoes || []) {
      if (!a.lacre) continue; // sem lacre a área ainda sai da linha: não reduzir
      for (const v of a.voos || []) {
        const t = v.trajeto, l = v.linha;
        if (v.linhaSimplificada || !t || typeof t !== 'object' || !t.hash || t.pontos !== (l || []).length || !Array.isArray(l) || l.length <= 300) continue;
        if ((await sha256(canon(l))) !== t.hash || v.linha !== l) continue;
        let tol = 2, s = simplificar(l, tol);
        while (s.length > 300 && tol < 5000) { tol *= 2; s = simplificar(l, tol); }
        if (s.length > 300) continue;
        v.linha = s; v.linhaSimplificada = true; v.pontosArquivo = t.pontos; n++;
      }
    }
    if (n) { try { localStorage.setItem(CHAVE, JSON.stringify(db)); } catch (e) { /* segue com o que tinha */ } }
  } catch (e) { console.warn('Hersa: não consegui aliviar os trajetos.', e); }
  aliviando = false;
}
window.veltriaDados = () => db;
// troca todos os dados (restaurar cópia, conta em branco): sempre passa pelo migrador (MC-20)
export function trocarDados(novoDb) { db = migrar(novoDb); salvar(); }

export const uid = (p) => (p || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const quem = () => (window.veltriaConta && window.veltriaConta.nome) || (window.veltriaConta ? 'conta' : 'demonstração');
export function registrar(acao) { db.log.unshift({ em: new Date().toISOString(), quem: quem(), acao }); db.log = db.log.slice(0, LOG_MAX); }

// ---------------------------------------------------------------- formatos
const nf = (c) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
export const n0 = (v) => nf(0).format(v || 0), n1 = (v) => nf(1).format(v || 0), n2 = (v) => nf(2).format(v || 0);
export const ha = (v) => `${n1(v)} ha`;
export const brl = (v) => `R$ ${n2(v)}`;
export const dataBr = (d) => (d ? esc(String(d).slice(0, 10).split('-').reverse().join('/')) : '');
export const dataCurta = (d) => (d ? esc(String(d).slice(5, 10).split('-').reverse().join('/')) : '');
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const diaSemana = (d) => SEMANA[new Date(d + 'T12:00:00Z').getUTCDay()];
// fuso: o da aplicação/fazenda quando houver; senão o da empresa
export const fuso = () => fusoEmpresa(db);
export const fusoFazenda = (f) => fusoDaFazenda(db, f);
export const fusoAp = (a) => fusoDaAplicacao(db, a);
export const hoje = (fz) => T.hoje(fz || fuso());
// as 27 UFs: a mesma lista em todo select de UF
export const UFS = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');
export const optUf = (sel) => `<option value="">UF</option>${UFS.map((u) => `<option${u === sel ? ' selected' : ''}>${u}</option>`).join('')}`;
export const agoraHM = (fz) => T.agoraHM(fz || fuso());
// 'AAAA-MM-DDTHH:MM' no horário do lugar (aceite, avisos); a hora exata vai em agoraUTC()
export const agoraLocal = (fz) => T.agoraLocal(fz || fuso());
export const agoraUTC = () => new Date().toISOString();
export const rotuloFuso = (fz) => T.rotuloFuso(fz || fuso());
export function quando(d) {
  const h = hoje(); if (d === h) return 'hoje'; if (d === diaMais(h, 1)) return 'amanhã'; if (d === diaMais(h, -1)) return 'ontem';
  return `${diaSemana(d)}, ${dataCurta(d)}`;
}
export const diasAte = (d, fz) => T.diasEntre(hoje(fz), d);
const lim = (k) => { const l = db.cfg && db.cfg.limites; return l && l[k] != null && isFinite(+l[k]) ? +l[k] : LIMITES_PADRAO[k]; };
export const limite = lim;

// ---------------------------------------------------------------- buscas
const acha = (lista, id) => (db[lista] || []).find((x) => x.id === id);
export const cliente = (id) => acha('clientes', id), fazenda = (id) => acha('fazendas', id), talhao = (id) => acha('talhoes', id);
export const contrato = (id) => acha('contratos', id), receita = (id) => acha('receitas', id), produto = (id) => acha('produtos', id);
export const drone = (id) => acha('drones', id), pessoa = (id) => acha('pessoas', id), aplicacao = (id) => acha('aplicacoes', id);
// área do talhão: a medida no campo vale mais; depois o desenho (multipolígono, com buracos); por fim o polígono antigo
export const areaTalhao = (t) => (t ? (t.areaMedida || (t.geom && areaGeomHa(t.geom)) || areaHa(t.pol)) : 0);
export const nomeTalhao = (t) => { if (!t) return '—'; const f = fazenda(t.fazendaId); return `${f ? f.nome.replace(/^Fazenda (?!d[aeo]s? )/, '') : ''} · ${t.nome}`; };

// ---------------------------------------------------------------- contas da aplicação
const cobCache = new Map();
export function coberturaAp(a) {
  const t = talhao(a.talhaoId); if (!t) return null;
  const voos = (a.voos || []).filter((v) => v.linha && v.linha.length > 1); if (!voos.length) return null;
  const larg = (v) => v.largura || db.cfg.largura;
  // desenho completo do talhão (todas as glebas, menos os buracos); talhão antigo só tem t.pol
  const forma = t.geom && Array.isArray(t.geom.coords) && t.geom.coords.length ? t.geom : t.pol;
  if (!forma || !forma.length && !(forma.coords || []).length) return null;
  const k = a.id + ':' + voos.map((v) => v.id + ':' + v.linha.length + ':' + larg(v) + ':' + v.linha[0] + ':' + v.linha[v.linha.length - 1]).join(',') + ':' + hashGeom(forma);
  if (cobCache.size > 300) cobCache.clear();
  if (!cobCache.has(k)) cobCache.set(k, cobertura(forma, voos.map((v) => ({ linha: v.linha, largura: larg(v) }))));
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
// preço por ha: o do contrato; sem contrato, o do orçamento da OS (o que o produtor aprovou); por último o padrão da empresa
export const precoAp = (a) => {
  const c = contrato(a.contratoId); if (c) return c.precoHa;
  const o = a.ordemId && (db.ordens || []).find((x) => x && x.id === a.ordemId), p = o && o.orcamento ? +o.orcamento.precoHa : 0;
  return p > 0 ? p : db.cfg.precoHa;
};
export const valorAp = (a) => (a.cobranca && a.cobranca.valor) || Math.round(areaAp(a) * precoAp(a) * 100) / 100;
// dose real (L/ha de calda e de produto) contra a receita; diferença em %
export function conferenciaDose(a) {
  const r = receita(a.receitaId), ar = areaAp(a), cal = caldaAp(a);
  if (!r || !ar) return null;
  const caldaHa = cal / ar, difCalda = r.calda ? (caldaHa / r.calda - 1) * 100 : 0;
  // produto estimado pela receita (o piloto não anotou o total): não serve para conferir a dose
  const estimado = !!a.produtoEstimado;
  // dose esperada = soma dos produtos líquidos da receita (L/ha); kg/ha não entra na conta de litros
  const dl = doseLiquidaHa(r), doseEsp = dl.temItens && !dl.semDose && dl.total > 0 ? dl.total : null;
  const prodHa = a.produtoL && !estimado ? a.produtoL / ar : null, difProd = prodHa != null && doseEsp ? (prodHa / doseEsp - 1) * 100 : null;
  const tol = lim('toleranciaDose');
  const ok = Math.abs(difCalda) <= tol && (difProd == null || Math.abs(difProd) <= tol);
  return { caldaHa, difCalda, prodHa, difProd, ok, r, estimado, doseEsp };
}
export const horaMin = (h) => { const [a, b] = String(h || '0:0').split(':').map(Number); return a * 60 + b; };
export const minHora = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
export function resumoClima(a) {
  const s = leiturasDoVoo(a.clima); if (!s.length) return null;
  const mm = (k) => [Math.min(...s.map((x) => x[k])), Math.max(...s.map((x) => x[k]))];
  return { vento: mm('vento'), rajada: Math.max(...s.map((x) => x.rajada || x.vento)), temp: mm('temp'), ur: mm('ur'), dt: mm('dt'), dir: (s.find((x) => x.dir != null && x.dir !== '' && isFinite(+x.dir)) || { dir: null }).dir }; // leitura sem direção ("não sei") não vira Norte
}
// regra do clima: devolve { pode, motivos[] }
export function regraClima(c) {
  const f = db.cfg, m = [];
  if (c.vento > f.ventoMax) m.push(`vento de ${n1(c.vento)} km/h (limite ${f.ventoMax})`);
  if (c.rajada && c.rajada > f.ventoMax + lim('rajadaExtra')) m.push(`rajada de ${n1(c.rajada)} km/h`);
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
  db.pessoas.filter((p) => p.funcao === 'piloto').forEach((p) => { const c = docDe(p, 'caar'); itens.push({ nome: `CAAR · ${p.nome}`, numero: c.numero, vence: c.vence, obs: p.obs }); });
  itens.forEach((i) => { const n = i.vence ? diasAte(i.vence) : null; i.dias = n; i.estado = !i.numero ? 'falta' : n == null ? 'ok' : n < 0 ? 'vencido' : n <= lim('avisoCaarDias') ? 'vence' : 'ok'; });
  const ruins = itens.filter((i) => i.estado === 'vencido' || i.estado === 'falta');
  return { itens, ok: !ruins.length && itens.length > 0, vencendo: itens.filter((i) => i.estado === 'vence'), ruins };
}

// ---------------------------------------------------------------- lacre (lacre.js; aqui só o embrulho com o db da tela)
export const retrato = (a) => L.retrato(a, db);
export const codigoCurto = L.codigoCurto;
export const migrarLacre = (a) => L.migrarLacre(a);
export const estadoLacre = (a) => L.estadoServidor(a);
const espaco = () => (window.veltriaConta && window.veltriaConta.espaco) || null;
// Lacra no aparelho e põe na fila do servidor. Se falhar, a aplicação não fica 'concluida' sem lacre (MC-4):
// quem marcou 'concluida' antes de chamar (tela antiga) tem a marcação desfeita, e o erro aparece explicado.
export async function lacrar(a, motivo) {
  try {
    return await L.lacrar(a, db, { por: quem(), motivo, espaco: espaco(), areaHa: a.areaHa == null ? areaCalculada(a) : undefined });
  } catch (e) {
    if (!a.lacre && a.status === 'concluida' && !a.lacrar) a.status = 'andamento';
    toast(e && e.name === 'SemCripto' ? e.message : 'Não consegui lacrar agora. O talhão continua aberto; tente encerrar de novo.', true);
    throw e;
  }
}
// encerrar o talhão: fim, pausas abertas, produto estimado, lacre e só então 'concluida'
export async function encerrar(a) {
  // agendada para outro dia e voada hoje: o registro vale pelo dia em que foi aplicada de verdade
  const hj = hoje(fusoAp(a));
  if (a.dia && a.dia > hj && !a.lacre) { if (!a.diaAgendado) a.diaAgendado = a.dia; a.dia = hj; }
  try {
    return await L.encerrar(a, db, { fim: agoraHM(fusoAp(a)), por: quem(), espaco: espaco(), areaHa: areaCalculada });
  } catch (e) {
    toast(e && e.name === 'SemCripto' ? e.message : 'Não consegui lacrar agora. O talhão continua aberto; tente encerrar de novo.', true);
    throw e;
  }
}
export const conferirLacre = (a) => L.conferir(a, db);
// lacres que ficaram só no aparelho voltam para a fila (chamar depois que window.hersaFila existir)
export const reenviarLacres = () => L.reenviarPendentes(db, espaco());

// todos os produtos da receita (a receita antiga de um produto só vira um item)
export const itensRec = (r) => (!r ? [] : Array.isArray(r.itens) && r.itens.length ? r.itens : r.produtoId ? [{ produtoId: r.produtoId, dose: r.dose, unidade: 'L/ha' }] : []);
// ---------------------------------------------------------------- MAPA (Portaria 298, registro de cada aplicação)
// os campos que o sistema confere antes do relatório do mês
export function camposMapa(a) {
  const t = talhao(a.talhaoId), f = t && fazenda(t.fazendaId), c = contrato(a.contratoId), cl = c && cliente(c.clienteId), r = receita(a.receitaId), p = r && produto(r.produtoId);
  const v = (a.voos || [])[0] || {}, rc = resumoClima(a);
  const campos = [
    ['Contratante', cl && cl.nome], ['Propriedade e município', f && `${f.nome} · ${f.municipio}-${f.uf}`],
    ['Coordenadas', t && centro(t.pol) ? centro(t.pol).map((x) => x.toFixed(5)).join(', ') : ''], ['Cultura', (r && r.cultura) || (t && t.cultura)],
    ['Área tratada (ha)', areaAp(a) ? n1(areaAp(a)) : ''], ['Data e horário', a.dia && a.ini ? `${dataBr(a.dia)} ${a.ini}–${a.fim || ''}` : ''],
    ['Produto e dose', itensRec(r).map((i) => `${(produto(i.produtoId) || {}).nome || 'produto sem nome'} · ${n2(i.dose)} ${i.unidade || 'L/ha'}`).join('; ') || (p && r ? `${p.nome} · ${n2(r.dose)} L/ha` : '')], ['Volume de calda', caldaAp(a) ? `${n0(caldaAp(a))} L` : ''],
    ['Clima (vento, temp., umidade)', rc ? `${n1(rc.vento[0])}–${n1(rc.vento[1])} km/h · ${n0(rc.temp[0])}–${n0(rc.temp[1])} °C · ${rc.ur[0]}–${rc.ur[1]}%` : ''],
    ['Receituário agronômico', r ? `nº ${r.numero}` : ''], ['Piloto e drone', v.pilotoId && v.droneId ? `${(pessoa(v.pilotoId) || {}).nome} · ${(drone(v.droneId) || {}).nome}` : ''],
  ];
  (a.faltando || []).forEach((x) => campos.push([x.charAt(0).toUpperCase() + x.slice(1), '']));
  return { campos, faltam: campos.filter((x) => !x[1]).map((x) => x[0]) };
}

// ---------------------------------------------------------------- tela: avisos, janelas e confirmação
export function toast(msg, erro) {
  if (!erro && Date.now() - falhouSalvarEm < 4000) return; // a gravação acabou de falhar: não mostra "salvo" por cima do erro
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
export function recarregar() { try { const x = JSON.parse(localStorage.getItem(CHAVE) || 'null'); if (x && Array.isArray(x.talhoes)) db = migrarSeguro(x); } catch (e) { /* fica o que está na memória */ } }

// ---------------------------------------------------------------- casca da tela
export const mapas = [];
// o que precisa parar quando a tela muda (ex.: o GPS de andar a borda)
const aoSairLista = [];
export function aoSair(f) { aoSairLista.push(f); }
export function limparMapas() {
  while (aoSairLista.length) { try { aoSairLista.pop()(); } catch (e) { /* segue */ } }
  while (mapas.length) { try { const m = mapas.pop(); m.stop(); m.off(); m.remove(); } catch (e) { /* já removido */ } } }
export function topo(tit, sub, extra) {
  return `<header class="topo"><div class="topo-tit"><h1>${tit}</h1>${sub ? `<span class="topo-sub">${String(sub).replace(/^\s*·\s*/, '')}</span>` : ''}</div>
  <div class="topo-dir">${extra || ''}<span class="relogio">${ic('relogio')}<b>agora ${agoraHM()}</b></span><button type="button" class="bt-aa" data-letra aria-label="Tamanho da letra" title="Tamanho da letra">Aa</button></div></header>`;
}
export function aplicarLetra() { document.documentElement.style.setProperty('--letra', String(db.cfg.letra || 1)); }
export function trocarLetra() { const op = [1, 1.15, 1.3]; db.cfg.letra = op[(op.indexOf(db.cfg.letra || 1) + 1) % op.length]; aplicarLetra(); salvar(); toast(db.cfg.letra === 1 ? 'Letra normal.' : db.cfg.letra < 1.2 ? 'Letra grande.' : 'Letra bem grande.'); }
