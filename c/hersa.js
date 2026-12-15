// =============================================================
// Hersa · portal do produtor, sem conta (c/#<token>)
// -------------------------------------------------------------
// Três páginas, escolhidas pelo tipo do link (c/portal.js só despacha para cá):
//   hersarelatorio  relatório da aplicação: resumo, mapa, clima com a origem de cada número, produto, conferência do
//                   lacre, aceite e contestação com prazo.
//   hersapedido     formulário de pedido do produtor (vira OS "pedido" no app da empresa).
//   hersavizinho    aviso de aplicação para o vizinho, com "recebi o aviso".
//
// Segurança (quem lê este arquivo deve conferir estas quatro regras):
//   1. Nenhum dado de fora entra como HTML. A tela é montada com createElement + textContent (função el). Não há
//      innerHTML neste arquivo. esc() existe para quem precisar montar texto HTML a partir daqui (ninguém hoje).
//   2. Tudo que vem do link (nexo_links.dados, escrito pela empresa), do servidor e do produtor passa por t() (texto
//      simples, cortado) ou por validação de formato (cor, logo, número, coordenada, data, endereço) antes de ir para a tela.
//   3. O link sozinho não é prova: os números do relatório saem do RETRATO lacrado, e o retrato é conferido contra o
//      registro do servidor (hash SHA-256 + cadeia + assinatura Ed25519 com a chave pública publicada no site).
//   4. A hora que vale no aceite e na contestação é a do servidor (coluna `criado`). O relógio deste aparelho só serve
//      para esconder o botão depois do prazo; quem decide se valeu é o app da empresa, com a hora do servidor.
// =============================================================
import { canon, sha256, temCripto } from '../demos/sistemas/hersa/canon.js';
import * as T from '../demos/sistemas/hersa/tempo.js';

// ---------------------------------------------------------------- texto e formato
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
/** Texto simples de fora: sem caractere de controle, espaços juntos, cortado em n. Objeto e lista viram vazio. */
export const t = (v, n = 160) => (v == null || typeof v === 'object' ? '' : String(v).replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n));
const tLongo = (v, n) => (v == null || typeof v === 'object' ? '' : String(v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ').replace(/[ ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n));
const lista = (x) => (Array.isArray(x) ? x : []);
const ehObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (v) => (v == null || v === '' || typeof v === 'object' || !isFinite(+v) ? null : +v);
const HEX64 = /^[0-9a-f]{64}$/;
const DIA = /^\d{4}-\d{2}-\d{2}$/, HM = /^\d{2}:\d{2}$/;
const nf = (d) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const n0 = (v) => (num(v) == null ? '—' : nf(0).format(+v)), n1 = (v) => (num(v) == null ? '—' : nf(1).format(+v)), n2 = (v) => (num(v) == null ? '—' : nf(2).format(+v));
const dataBr = (d) => (DIA.test(String(d || '')) ? String(d).split('-').reverse().join('/') : '');
const hm = (v) => (HM.test(String(v || '')) ? String(v) : '');
const instante = (v) => (typeof v === 'string' && v.length <= 40 && isFinite(Date.parse(v)) ? Date.parse(v) : null);
const fusoDe = (f) => (T.fusoValido(f) ? f : T.FUSO_PADRAO);
/** "14/12/2026 às 18:42 (horário de Cuiabá)" a partir de um instante ISO. */
export function quando(iso, fuso) {
  const ms = instante(iso); if (ms == null) return '';
  const f = fusoDe(fuso), l = T.utcParaLocal(new Date(ms).toISOString(), f);
  return `${dataBr(l.dia)} às ${l.hm} (${T.rotuloFuso(f)})`;
}
const rumo = (g) => ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(((g % 360) + 360) % 360 / 45) % 8];
// rótulo da origem do clima (mesmos textos de clima.js): previsão e reanálise nunca aparecem como medição
const ORIGENS = { medicao: 'medição em campo', previsao: 'previsão do modelo', reanalise: 'reanálise do modelo' };
const origemDe = (c) => (c && (c.origem === 'medicao' || c.origem === 'reanalise') ? c.origem : 'previsao');
export const codigoCurto = (h) => (HEX64.test(String(h || '')) ? `${h.slice(0, 4)}-${h.slice(4, 8)}-${h.slice(-4)}`.toUpperCase() : '');
const corValida = (c) => (/^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? String(c) : '');
const logoValido = (l) => (typeof l === 'string' && l.length <= 80000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(l) ? l : '');
const digitos = (v) => String(v == null || typeof v === 'object' ? '' : v).replace(/\D/g, '');
const telBR = (v) => { const d = digitos(v).replace(/^55(?=\d{10,11}$)/, ''); return d.length === 10 || d.length === 11 ? d : ''; };

export const LIMITES = { nome: 120, tel: 20, municipio: 80, cultura: 60, alvo: 160, obs: 500, texto: 1000, bytes: 18000 };
export const MOTIVOS = [
  ['chuva', 'Choveu logo depois da aplicação'],
  ['cobertura', 'Ficou faixa sem aplicar (falha de cobertura)'],
  ['praga', 'A praga continua viva'],
  ['vizinho', 'Reclamação de vizinho'],
  ['outro', 'Outro motivo'],
];
const UFS = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');
const bytes = (x) => new TextEncoder().encode(JSON.stringify(x)).byteLength;

// ---------------------------------------------------------------- validação do que o produtor escreve
/**
 * Formulário de pedido. campos: { nome, tel, municipio, uf, cultura, area, alvo, data, obs, ponto, site (isca) }.
 * Devolve { ok, isca, erros: {campo: texto}, dados } (dados no formato que os.js/limparPedido lê).
 */
export function validarPedido(campos, hojeISO) {
  const c = ehObj(campos) ? campos : {}, erros = {};
  if (String(c.site ?? '').trim() !== '') return { ok: false, isca: true, erros: {}, dados: null };
  const cru = (k) => String(c[k] == null || typeof c[k] === 'object' ? '' : c[k]).trim();
  const lim = (k, n, rotulo) => { if (cru(k).length > n) erros[k] = `${rotulo} com ${cru(k).length} letras. O limite é ${n}.`; };
  lim('nome', LIMITES.nome, 'Nome'); lim('municipio', LIMITES.municipio, 'Município'); lim('cultura', LIMITES.cultura, 'Cultura'); lim('alvo', LIMITES.alvo, 'Produto ou alvo'); lim('obs', LIMITES.obs, 'Observação');
  if (!erros.nome && t(c.nome, LIMITES.nome).length < 3) erros.nome = 'Escreva o seu nome.';
  const tel = telBR(c.tel);
  if (!tel) erros.tel = 'Escreva o telefone com DDD.';
  if (!erros.municipio && t(c.municipio, LIMITES.municipio).length < 2) erros.municipio = 'Escreva o município da lavoura.';
  const uf = t(c.uf, 2).toUpperCase();
  if (!UFS.includes(uf)) erros.uf = 'Escolha o estado.';
  let area = null;
  if (cru('area')) {
    let a = cru('area').replace(/\s|ha$/gi, ''); if (a.includes(',')) a = a.replace(/\./g, '').replace(',', '.');
    area = /^\d+(\.\d+)?$/.test(a) && +a > 0 && +a < 1e6 ? +a : null;
    if (area == null) erros.area = 'Área em hectares, só o número. Ex.: 85';
  }
  const data = cru('data');
  if (data && (!DIA.test(data) || !isFinite(Date.parse(`${data}T12:00:00Z`)))) erros.data = 'Data inválida.';
  else if (data && hojeISO && data < hojeISO) erros.data = 'Escolha uma data de hoje em diante.';
  const p = ehObj(c.ponto) ? c.ponto : null, lat = p ? num(p.lat) : null, lon = p ? num(p.lon) : null;
  const ponto = lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat: +lat.toFixed(6), lon: +lon.toFixed(6) } : null;
  const dados = { nome: t(c.nome, LIMITES.nome), tel, municipio: t(c.municipio, LIMITES.municipio), uf, cultura: t(c.cultura, LIMITES.cultura), area, alvo: t(c.alvo, LIMITES.alvo), data: DIA.test(data) ? data : '', obs: tLongo(c.obs, LIMITES.obs), ponto };
  if (!Object.keys(erros).length && bytes(dados) > LIMITES.bytes) erros.obs = 'Pedido grande demais. Diminua o texto.';
  return { ok: !Object.keys(erros).length, isca: false, erros, dados };
}
/** Aceite ('aceite') ou contestação ('contestacao'). campos: { nome, doc, motivo, horas, texto, site (isca) }. */
export function validarResposta(tipo, campos) {
  const c = ehObj(campos) ? campos : {}, erros = {};
  if (String(c.site ?? '').trim() !== '') return { ok: false, isca: true, erros: {}, dados: null };
  const cru = (k) => String(c[k] == null || typeof c[k] === 'object' ? '' : c[k]).trim();
  if (cru('nome').length > LIMITES.nome) erros.nome = `Nome com ${cru('nome').length} letras. O limite é ${LIMITES.nome}.`;
  else if (t(c.nome, LIMITES.nome).length < 5) erros.nome = 'Escreva o seu nome completo.';
  const doc = digitos(c.doc);
  if (cru('doc') && doc.length !== 11 && doc.length !== 14) erros.doc = 'CPF tem 11 números e CNPJ tem 14. Pode deixar em branco.';
  if (cru('texto').length > LIMITES.texto) erros.texto = `Texto com ${cru('texto').length} letras. O limite é ${LIMITES.texto}.`;
  const dados = { nome: t(c.nome, LIMITES.nome), doc, texto: tLongo(c.texto, LIMITES.texto) };
  if (tipo === 'contestacao') {
    const motivo = MOTIVOS.some(([k]) => k === c.motivo) ? c.motivo : '';
    if (!motivo) erros.motivo = 'Escolha o motivo.';
    if (!erros.texto && dados.texto.length < 10) erros.texto = 'Conte o que aconteceu, com data e lugar do talhão.';
    let horas = null;
    if (motivo === 'chuva' && cru('horas')) { const h = +cru('horas').replace(',', '.'); if (isFinite(h) && h >= 0 && h <= 240) horas = Math.round(h * 10) / 10; else erros.horas = 'Quantas horas depois choveu? Só o número.'; }
    Object.assign(dados, { motivo, horas });
  }
  return { ok: !Object.keys(erros).length, isca: false, erros, dados };
}

// ---------------------------------------------------------------- prazo de contestação
/** { ate (ms) | null, vencido, horas }. dados.prazo (ISO) vem da empresa; sem ele, publicadoEm + contestacaoH. */
export function prazoDe(dados, agoraMs) {
  const d = ehObj(dados) ? dados : {}, h = Math.round(+d.contestacaoH), horas = isFinite(h) && h >= 1 && h <= 720 ? h : 48;
  let ate = instante(d.prazo);
  if (ate == null) { const b = instante(d.publicadoEm); ate = b == null ? null : b + horas * 3600e3; }
  return { ate, horas, vencido: ate != null && (agoraMs == null ? Date.now() : agoraMs) > ate };
}

// ---------------------------------------------------------------- conferência do lacre (sem DOM)
const b64u = (s) => { const x = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(x + '='.repeat((4 - (x.length % 4)) % 4)); return Uint8Array.from(bin, (ch) => ch.charCodeAt(0)); };
/** Mensagem que o servidor assina (lacre-chave.json explica): canon({v:3, espaco, tipo, ref, versao, hash, anexos, anterior, recebido, cadeia, chave_id}). */
export async function mensagemV3(l) {
  return canon({ v: 3, espaco: l.espaco, tipo: l.tipo, ref: l.ref, versao: l.versao, hash: l.hash, anexos: await sha256(canon(l.anexos || [])),
    anterior: l.anterior ?? null, recebido: l.recebido, cadeia: l.cadeia, chave_id: l.chave_id });
}
/**
 * Confere UM registro devolvido pelo servidor: { hash, cadeia, chaveConhecida, assinatura }.
 * assinatura: true (confere), false (não confere ou chave desconhecida), null (este navegador não sabe Ed25519 ou a chave não baixou).
 */
export async function conferirRegistro(l, chaves) {
  const r = { hash: false, cadeia: false, chaveConhecida: false, assinatura: false };
  if (!ehObj(l) || !HEX64.test(String(l.hash || '')) || typeof l.recebido !== 'string' || typeof l.assinatura !== 'string') return r;
  r.hash = ehObj(l.retrato) && (await sha256(canon(l.retrato))) === l.hash;
  r.cadeia = (await sha256(String(l.anterior || '') + l.hash + l.recebido)) === l.cadeia;
  if (!chaves) { r.assinatura = null; return r; }
  const c = lista(chaves.chaves).find((k) => ehObj(k) && k.chave_id === l.chave_id && k.alg === 'Ed25519' && typeof k.publica === 'string');
  r.chaveConhecida = !!c;
  if (!c) return r;
  let pub, sig;
  try { pub = b64u(c.publica); sig = b64u(l.assinatura); } catch (e) { return r; }
  if (pub.length !== 32 || sig.length !== 64) return r;
  let chave;
  try { chave = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']); } catch (e) { r.assinatura = null; return r; } // navegador antigo
  try { r.assinatura = await crypto.subtle.verify({ name: 'Ed25519' }, chave, sig, new TextEncoder().encode(await mensagemV3(l))); } catch (e) { r.assinatura = false; }
  return r;
}
/**
 * Confere o que a empresa publicou (item = { ref, retrato }) contra os registros do servidor (lacres).
 * estado: 'confere' | 'diferente' | 'sem-registro' | 'invalido' (o registro do servidor não passa na própria conferência).
 * Devolve { estado, hashPublicado, registro (o mais novo do servidor), versaoPublicada, conferencia }.
 */
export async function conferirItem(item, lacres, chaves) {
  const it = ehObj(item) ? item : {}, ref = typeof it.ref === 'string' ? it.ref : '';
  const hashPublicado = ehObj(it.retrato) ? await sha256(canon(it.retrato)) : null;
  const tipo = ehObj(it.retrato) && typeof it.retrato.tipo === 'string' ? it.retrato.tipo : 'aplicacao';
  const regs = lista(lacres).filter((l) => ehObj(l) && ref && l.ref === ref && l.tipo === tipo && Number.isInteger(l.versao)).sort((a, b) => a.versao - b.versao);
  if (!regs.length) return { estado: 'sem-registro', hashPublicado, registro: null, versaoPublicada: null, conferencia: null };
  const registro = regs[regs.length - 1], conferencia = await conferirRegistro(registro, chaves);
  const igual = hashPublicado && regs.find((l) => l.hash === hashPublicado);
  const base = { hashPublicado, registro, versaoPublicada: igual ? igual.versao : null, conferencia };
  if (!conferencia.hash || !conferencia.cadeia || conferencia.assinatura === false) return { estado: 'invalido', ...base };
  // o retrato publicado tem de ser deste registro: mesmo conteúdo (hash) e mesma referência
  const mesmo = hashPublicado === registro.hash && ehObj(it.retrato) && it.retrato.ref === ref;
  return { estado: mesmo ? 'confere' : 'diferente', ...base };
}
/** O desenho publicado é o que entrou no lacre? { talhao: true|false|null, voos: true|false|null } (null = não veio). */
export async function conferirMapa(mapa, retrato) {
  const m = ehObj(mapa) ? mapa : {}, r = ehObj(retrato) ? retrato : {}, out = { talhao: null, voos: null };
  const hp = r.nomes && r.nomes.poligono;
  if (m.talhao && HEX64.test(String(hp || ''))) out.talhao = (await sha256(canon(m.talhao))) === hp;
  const vs = lista(r.proprios && r.proprios.voos), ls = lista(m.voos);
  if (ls.some((l) => lista(l).length)) {
    out.voos = !m.simplificado && ls.length === vs.length;
    for (let i = 0; out.voos && i < ls.length; i++) { const h = vs[i] && vs[i].trajeto; out.voos = lista(ls[i]).length ? (await sha256(canon(ls[i]))) === h : !h; }
  }
  return out;
}

// ---------------------------------------------------------------- DOM (sem innerHTML)
const SVGNS = 'http://www.w3.org/2000/svg';
function monta(e, attrs, filhos) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.setAttribute('class', v);
    else if (k === 'text') e.textContent = String(v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const f of filhos.flat(3)) { if (f == null || f === false || f === '') continue; e.append(f.nodeType ? f : document.createTextNode(String(f))); }
  return e;
}
const el = (tag, attrs, ...filhos) => monta(document.createElement(tag), attrs, filhos);
const sv = (tag, attrs, ...filhos) => monta(document.createElementNS(SVGNS, tag), attrs, filhos);
const TRACOS = {
  ok: 'M5 12.5l4.2 4.2L19 7', alerta: 'M12 8v5m0 3.2v.3', x: 'M7 7l10 10M17 7L7 17', relogio: 'M12 7.5V12l3 2',
  escudo: 'M12 3l7 3v5.5c0 4.3-2.9 7.6-7 9.5-4.1-1.9-7-5.2-7-9.5V6l7-3z', arquivo: 'M7 3h7l4 4v14H7zM14 3v4h4', seta: 'M9 6l6 6-6 6',
};
const icone = (n, classe) => sv('svg', { viewBox: '0 0 24 24', class: `hp-ic ${classe || ''}`, 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
  (n === 'ok' || n === 'alerta' || n === 'x' || n === 'relogio') && sv('circle', { cx: 12, cy: 12, r: 9.2 }), sv('path', { d: TRACOS[n] || '' }));
const par = (rotulo, valor, extra) => el('div', { class: 'hp-par' }, el('dt', { text: rotulo }), el('dd', null, valor, extra ? el('small', { text: extra }) : null));

// ---------------------------------------------------------------- marca da empresa
function empresaDe(dados) {
  const e = ehObj(dados && dados._empresa) ? dados._empresa : {};
  return { nome: t(e.nome, 120) || 'Empresa de aplicação', telefone: telBR(e.telefone || e.tel), telTexto: t(e.telefone || e.tel, 30), cidade: t(e.cidade, 80), uf: t(e.uf, 2).toUpperCase(), regMapa: t(e.regMapa, 40), cor: corValida(e.cor), logo: logoValido(e.logo) };
}
function aplicarMarca(emp) {
  const cor = emp.cor || '#1E4A2C', r = parseInt(cor.slice(1, 3), 16), g = parseInt(cor.slice(3, 5), 16), b = parseInt(cor.slice(5, 7), 16);
  const lin = (x) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const raiz = document.documentElement.style;
  raiz.setProperty('--marca', cor);
  raiz.setProperty('--marca-tx', lum > 0.4 ? '#1F2A22' : '#FFFFFF');
  // cor da empresa clara demais não serve para texto e contorno sobre o papel: nesses lugares entra o verde da casa
  raiz.setProperty('--marca-forte', lum > 0.25 ? '#1E4A2C' : cor);
  document.documentElement.dataset.produto = 'hersa';
}
function topo(emp) {
  const onde = [emp.cidade && emp.uf ? `${emp.cidade}/${emp.uf}` : emp.cidade || emp.uf, emp.regMapa ? `Registro no MAPA ${emp.regMapa}` : ''].filter(Boolean).join(' · ');
  return el('header', { class: 'hp-topo' },
    emp.logo ? el('img', { class: 'hp-logo', src: emp.logo, alt: '' }) : el('span', { class: 'hp-monograma', 'aria-hidden': 'true', text: (emp.nome.match(/[A-Za-zÀ-ú0-9]/) || ['H'])[0].toUpperCase() }),
    el('div', { class: 'hp-topo-tx' }, el('strong', { text: emp.nome }), onde ? el('span', { text: onde }) : null));
}
function rodape(emp) {
  const wa = emp.telefone ? `https://wa.me/55${emp.telefone}` : '';
  return el('footer', { class: 'hp-rodape' },
    el('p', null, el('strong', { text: emp.nome }), emp.telTexto && emp.telefone ? [' · ', el('a', { href: `tel:+55${emp.telefone}`, text: emp.telTexto })] : null),
    wa ? el('p', null, el('a', { class: 'hp-bt hp-bt-linha', href: wa, target: '_blank', rel: 'noopener noreferrer', text: 'Falar com a empresa no WhatsApp' })) : null,
    el('p', { class: 'hp-assina', text: 'Página gerada pelo Hersa, sistema de gestão de aplicação com drone.' }));
}
const faixaDemo = (ctx) => (ctx.demo ? el('p', { class: 'hp-faixa', text: 'Demonstração: nada aqui foi registrado no servidor e a sua resposta só aparece na aba do sistema aberta neste navegador.' }) : null);

let folha = null;
function carregarFolha() {
  if (folha) return folha;
  folha = new Promise((ok) => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./hersa.css', import.meta.url).href;
    l.addEventListener('load', ok); l.addEventListener('error', ok); setTimeout(ok, 2500);
    document.head.append(l);
  });
  return folha;
}
const memoria = {
  ler(k) { try { const x = JSON.parse(localStorage.getItem(k) || 'null'); return ehObj(x) ? x : null; } catch (e) { return null; } },
  gravar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* modo privado: segue sem lembrar */ } },
};
const chaveMemo = (token, que) => `hersa-portal:${que}:${String(token || 'demo').slice(0, 12)}`;

// ---------------------------------------------------------------- campos de formulário
let seq = 0;
function campo(rotulo, nome, o = {}) {
  const id = `hp-c${++seq}`, ajuda = o.ajuda ? el('small', { class: 'hp-ajuda', id: `${id}-a`, text: o.ajuda }) : null;
  const comum = { id, name: nome, 'data-campo': nome, 'aria-describedby': `${ajuda ? `${id}-a ` : ''}${id}-e`, autocomplete: o.autocomplete || 'off', required: o.obrigatorio || null };
  let entrada;
  if (o.tipo === 'textarea') entrada = el('textarea', { ...comum, rows: o.linhas || 4, placeholder: o.exemplo || null });
  else if (o.tipo === 'select') entrada = el('select', comum, el('option', { value: '', text: 'Escolha' }), o.opcoes.map((x) => el('option', { value: x, text: x })));
  else entrada = el('input', { ...comum, type: o.tipo || 'text', inputmode: o.teclado || null, placeholder: o.exemplo || null, min: o.min || null });
  const conta = o.limite ? el('small', { class: 'hp-conta', 'aria-live': 'polite', text: `0 de ${o.limite}` }) : null;
  if (conta) entrada.addEventListener('input', () => { const n = entrada.value.trim().length; conta.textContent = `${n} de ${o.limite}`; conta.classList.toggle('passou', n > o.limite); });
  return el('div', { class: `hp-campo${o.classe ? ` ${o.classe}` : ''}` },
    el('label', { for: id }, rotulo, o.obrigatorio ? null : el('span', { class: 'hp-opc', text: ' (opcional)' })),
    entrada, ajuda, conta, el('p', { class: 'hp-erro-campo', id: `${id}-e`, 'data-erro': nome, role: 'alert', hidden: true }));
}
// campo isca: fora da tela, fora da ordem do teclado e do leitor de tela. Pessoa não preenche; robô costuma preencher.
const isca = () => el('div', { class: 'hp-isca', 'aria-hidden': 'true' }, el('label', null, 'Não preencha este campo', el('input', { type: 'text', name: 'site', 'data-campo': 'site', tabindex: '-1', autocomplete: 'off' })));
const lerCampos = (form) => Object.fromEntries([...form.querySelectorAll('[data-campo]')].map((x) => [x.dataset.campo, x.type === 'radio' ? (form.querySelector(`[data-campo="${x.dataset.campo}"]:checked`) || {}).value || '' : x.value]));
function mostrarErros(form, erros) {
  let primeiro = null;
  form.querySelectorAll('[data-erro]').forEach((p) => { const m = erros[p.dataset.erro]; p.hidden = !m; p.textContent = m || ''; const c = form.querySelector(`[data-campo="${p.dataset.erro}"]`); if (c) { c.setAttribute('aria-invalid', m ? 'true' : 'false'); if (m && !primeiro) primeiro = c; } });
  if (primeiro) primeiro.focus();
}
function avisoForm(form, texto) { const p = form.querySelector('[data-aviso]'); if (p) { p.hidden = !texto; p.textContent = texto || ''; } }
const ISCA_TXT = 'Não foi possível enviar por aqui. Ligue ou mande mensagem para a empresa.';

// ---------------------------------------------------------------- mapa vetorial (sem imagem de satélite: nada sai do aparelho)
const pontoOk = (p) => Array.isArray(p) && p.length >= 2 && isFinite(+p[0]) && isFinite(+p[1]) && Math.abs(+p[0]) <= 90 && Math.abs(+p[1]) <= 180;
function aneisDe(g) {
  if (Array.isArray(g)) return [[g.filter(pontoOk)]].filter((p) => p[0].length >= 3);
  if (ehObj(g) && g.tipo === 'MultiPolygon' && Array.isArray(g.coords)) return g.coords.slice(0, 40).map((poli) => lista(poli).slice(0, 20).map((r) => lista(r).filter(pontoOk)).filter((r) => r.length >= 3)).filter((p) => p.length);
  return [];
}
function mapaSvg(mapa) {
  const m = ehObj(mapa) ? mapa : {}, glebas = aneisDe(m.talhao);
  let orcamento = 12000; // teto de pontos desenhados
  const voos = lista(m.voos).slice(0, 60).map((l) => { const v = lista(l).filter(pontoOk).slice(0, Math.max(0, orcamento)); orcamento -= v.length; return v; }).filter((l) => l.length >= 2);
  const todos = glebas.flat(2).concat(voos.flat());
  if (todos.length < 2) return null;
  const lat0 = todos.reduce((s, p) => s + +p[0], 0) / todos.length, lon0 = todos.reduce((s, p) => s + +p[1], 0) / todos.length, k = Math.cos(lat0 * Math.PI / 180), R = 6371008.8, rad = Math.PI / 180;
  const xy = (p) => [(+p[1] - lon0) * rad * R * k, -(+p[0] - lat0) * rad * R];
  const pts = todos.map(xy), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const W = 340, H = 240, M = 18, larg = Math.max(maxX - minX, 1), alt = Math.max(maxY - minY, 1), e = Math.min((W - 2 * M) / larg, (H - 2 * M - 14) / alt);
  const ox = (W - larg * e) / 2, oy = (H - 14 - alt * e) / 2;
  const px = (p) => { const q = xy(p); return `${((q[0] - minX) * e + ox).toFixed(1)},${((q[1] - minY) * e + oy).toFixed(1)}`; };
  const d = glebas.map((poli) => poli.map((r) => `M${r.map(px).join('L')}Z`).join('')).join('');
  const passos = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000], alvo = 80 / e, metros = passos.reduce((a, b) => (Math.abs(b - alvo) < Math.abs(a - alvo) ? b : a), passos[0]);
  return sv('svg', { class: 'hp-mapa', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Desenho do talhão com o trajeto dos voos' },
    sv('rect', { x: 0, y: 0, width: W, height: H, class: 'hp-mapa-fundo' }),
    d ? sv('path', { d, class: 'hp-mapa-talhao', 'fill-rule': 'evenodd' }) : null,
    voos.map((l) => sv('polyline', { points: l.map(px).join(' '), class: 'hp-mapa-voo' })),
    sv('g', { class: 'hp-mapa-escala' }, sv('path', { d: `M${M} ${H - 12}v5h${(metros * e).toFixed(1)}v-5` }), sv('text', { x: M + metros * e + 6, y: H - 7 }, metros >= 1000 ? `${metros / 1000} km` : `${metros} m`)),
    sv('g', { class: 'hp-mapa-norte' }, sv('path', { d: `M${W - 22} 30l6-16 6 16-6-4z` }), sv('text', { x: W - 16, y: 42, 'text-anchor': 'middle' }, 'N')));
}

// ---------------------------------------------------------------- relatório
const ROT_ESTADO = {
  confere: ['ok', 'Confere com o registro do servidor'],
  diferente: ['x', 'Diferente do registro do servidor'],
  'sem-registro': ['relogio', 'Ainda não registrado no servidor'],
  invalido: ['x', 'O registro do servidor não passou na conferência'],
  indisponivel: ['alerta', 'Não deu para consultar o servidor agora'],
  conferindo: ['relogio', 'Conferindo com o servidor…'],
  demo: ['alerta', 'Demonstração: sem registro no servidor'],
};
function selo(conf, fuso, acoes) {
  const estado = conf.estado, [ic, titulo] = ROT_ESTADO[estado] || ROT_ESTADO.indisponivel, reg = conf.registro, c = conf.conferencia;
  const linhas = [];
  let tit = titulo;
  if (estado === 'confere') {
    linhas.push(`Registrado no servidor em ${quando(reg.recebido, fuso)}, versão ${n0(reg.versao)}.`);
    const ap = instante(reg.lacrado_aparelho), rc = instante(reg.recebido);
    if (ap != null && rc != null && rc - ap > 3600e3) linhas.push(`Encerrado no aparelho da empresa em ${quando(reg.lacrado_aparelho, fuso)}. Subiu para o servidor depois, por falta de sinal.`);
    linhas.push(c.assinatura === true ? `Assinatura digital do servidor conferida neste aparelho (chave ${t(reg.chave_id, 40)}).` : 'O código do relatório confere. Este navegador não conseguiu conferir a assinatura digital; em um navegador atualizado a conferência é completa.');
    if (reg.versao > 1 && reg.motivo) linhas.push(`Esta é uma versão corrigida. Motivo registrado: ${t(reg.motivo, 300)}`);
  } else if (estado === 'diferente') {
    tit = `${titulo} (veja a versão ${n0(reg.versao)})`;
    linhas.push(conf.versaoPublicada ? `O que a empresa publicou neste link é a versão ${n0(conf.versaoPublicada)}. O servidor já tem a versão ${n0(reg.versao)}, registrada em ${quando(reg.recebido, fuso)}.` : `O conteúdo publicado neste link não é igual ao que o servidor registrou em ${quando(reg.recebido, fuso)}.`);
    if (reg.versao > 1 && reg.motivo) linhas.push(`Motivo da correção registrada: ${t(reg.motivo, 300)}`);
    linhas.push('Vale o que está registrado no servidor. Antes de aceitar, veja a versão registrada.');
  } else if (estado === 'sem-registro') linhas.push('O relatório foi lacrado no aparelho da empresa e ainda não subiu para o servidor (pode ser falta de sinal no campo). Volte mais tarde para ver a conferência.');
  else if (estado === 'invalido') linhas.push('O registro devolvido pelo servidor não confere com a assinatura digital ou com o próprio código. Não aceite este relatório e fale com a empresa.');
  else if (estado === 'indisponivel') linhas.push(t(conf.erro, 200) || 'Sem conexão com o servidor. O relatório abaixo é o que a empresa publicou; a conferência fica pendente.');
  else if (estado === 'demo') linhas.push('Na demonstração não existe registro no servidor. Na conta da empresa, este quadro mostra a conferência de verdade.');
  const cod = codigoCurto(conf.vendoServidor && reg ? reg.hash : conf.hashPublicado);
  return el('section', { class: `hp-selo hp-selo-${estado}`, 'data-lacre': estado, 'aria-live': 'polite' },
    el('div', { class: 'hp-selo-cab' }, icone(ic), el('div', null, el('small', { text: 'Lacre do relatório' }), el('h3', { text: tit }))),
    linhas.map((x) => el('p', { text: x })),
    cod ? el('p', { class: 'hp-codigo' }, 'Código do lacre ', el('code', { text: cod })) : null,
    acoes);
}
function detalhesConferencia(conf, retrato) {
  const reg = conf.registro, c = conf.conferencia;
  const sim = (v) => (v === true ? 'confere' : v === null ? 'não conferido neste navegador' : 'não confere');
  return el('details', { class: 'hp-detalhes' },
    el('summary', { text: 'Como esta conferência é feita' }),
    el('p', { text: 'Este aparelho recalcula o código (SHA-256) do relatório publicado, pede o registro ao servidor e confere a assinatura Ed25519 do servidor com a chave pública publicada no site. A empresa não consegue mudar o registro depois de feito.' }),
    el('dl', { class: 'hp-tecnico' },
      par('Código do que foi publicado', el('code', { text: conf.hashPublicado || '—' })),
      reg ? [par('Código no servidor', el('code', { text: t(reg.hash, 64) })), par('Versão no servidor', n0(reg.versao)), par('Recebido pelo servidor (UTC)', t(reg.recebido, 30)),
        par('Código do retrato do servidor', sim(c && c.hash)), par('Cadeia de registros', sim(c && c.cadeia)), par('Assinatura Ed25519', c && !c.chaveConhecida && c.assinatura !== null ? 'chave desconhecida' : sim(c && c.assinatura)), par('Chave', t(reg.chave_id, 40))] : null,
      par('Formato do retrato', `v${n0(retrato && retrato.v)}`)));
}
function climaBloco(clima) {
  const l = lista(clima).filter(ehObj).slice(0, 40);
  if (!l.length) return el('p', { class: 'hp-vazio', text: 'Nenhuma leitura de clima registrada neste relatório.' });
  return el('ul', { class: 'hp-clima' }, l.map((c) => {
    const o = origemDe(c), ap = o === 'medicao' ? t(c.aparelho, 60) : '';
    return el('li', { class: `hp-leitura hp-origem-${o}` },
      el('div', { class: 'hp-leitura-cab' }, el('b', { text: hm(c.h) || '—' }), el('span', { class: 'hp-origem', text: ap ? `${ORIGENS[o]} (${ap})` : ORIGENS[o] })),
      el('dl', { class: 'hp-grade3' },
        par('Vento', num(c.vento) == null ? '—' : `${n0(c.vento)} km/h${num(c.dir) != null ? ` de ${rumo(+c.dir)}` : ''}`),
        par('Rajada', num(c.rajada) == null ? '—' : `${n0(c.rajada)} km/h`),
        par('Temperatura', num(c.temp) == null ? '—' : `${n0(c.temp)} °C`),
        par('Umidade', num(c.ur) == null ? '—' : `${n0(c.ur)}%`),
        par('Delta T', num(c.dt) == null ? '—' : `${n1(c.dt)} °C`),
        par('Chuva', c.chuva === true ? 'sim' : c.chuva === false ? 'não' : '—')),
      o !== 'medicao' ? el('p', { class: 'hp-nota', text: o === 'previsao' ? 'Número do modelo de previsão para o ponto do talhão. Não é leitura de aparelho no campo.' : 'Número do modelo histórico (reanálise). Não é leitura de aparelho no campo.' }) : null);
  }));
}
function itemRelatorio(it, conf, mapaOk, fuso, acoesSelo) {
  const r = conf.vendoServidor && conf.registro ? conf.registro.retrato : it.retrato, p = ehObj(r && r.proprios) ? r.proprios : {}, nm = ehObj(r && r.nomes) ? r.nomes : {}, rec = ehObj(nm.receita) ? nm.receita : {};
  const f = fusoDe(p.fuso || fuso), voos = lista(p.voos).filter(ehObj), nomesVoos = lista(nm.voos);
  const calda = voos.reduce((s, v) => s + (num(v.caldaL) || 0), 0), minutos = voos.reduce((s, v) => s + (num(v.minutos) || 0), 0);
  const pilotos = [...new Set(nomesVoos.map((v) => t(v && v.piloto, 80)).filter(Boolean))], drones = [...new Set(nomesVoos.map((v) => t(v && v.drone, 80)).filter(Boolean))];
  const itens = lista(rec.itens).filter(ehObj).slice(0, 12), svg = mapaSvg(it.mapa);
  const notaMapa = !svg ? null : [mapaOk.talhao === true ? 'Desenho do talhão igual ao que foi lacrado.' : mapaOk.talhao === false ? 'O desenho do talhão publicado não é o que foi lacrado.' : 'Desenho do talhão informado pela empresa.',
    mapaOk.voos === true ? 'Trajeto dos voos igual ao que foi lacrado.' : mapaOk.voos === false ? 'Trajeto simplificado para caber na página (o registro guarda o trajeto inteiro).' : ''].filter(Boolean).join(' ');
  return el('article', { class: 'hp-item', 'data-ref': t(it.ref, 80) },
    el('h2', { class: 'hp-item-tit', text: [t(nm.fazenda, 120), t(nm.talhao, 80)].filter(Boolean).join(' · ') || 'Talhão' }),
    conf.vendoServidor ? el('p', { class: 'hp-faixa hp-faixa-servidor', text: `Você está vendo a versão ${n0(conf.registro.versao)}, como está registrada no servidor.` }) : null,
    selo(conf, f, acoesSelo),
    el('section', { class: 'hp-bloco' }, el('h3', { text: 'Resumo da aplicação' }),
      el('dl', { class: 'hp-grade2' },
        par('Data', dataBr(p.dia) || '—'),
        par('Horário', hm(p.ini) ? `${hm(p.ini)}${hm(p.fim) ? ` às ${hm(p.fim)}` : ''}` : '—', T.rotuloFuso(f)),
        par('Área aplicada', num(p.areaHa) == null ? '—' : `${n1(p.areaHa)} ha`),
        par('Voos', voos.length ? `${n0(voos.length)}${minutos ? ` · ${n0(minutos)} min` : ''}` : '—'),
        par('Cliente', t(nm.cliente, 120) || '—'),
        par('Município', [t(nm.municipio, 80), t(nm.uf, 2)].filter(Boolean).join('/') || '—'))),
    svg ? el('section', { class: 'hp-bloco' }, el('h3', { text: 'Mapa' }), el('figure', { class: 'hp-figura' }, svg,
      el('figcaption', null, el('span', { class: 'hp-leg hp-leg-talhao', text: 'talhão' }), voos.length ? el('span', { class: 'hp-leg hp-leg-voo', text: 'trajeto dos voos' }) : null)), el('p', { class: 'hp-nota', text: notaMapa })) : null,
    el('section', { class: 'hp-bloco' }, el('h3', { text: 'Clima' }),
      el('p', { class: 'hp-sub', text: 'Cada leitura diz de onde veio o número.' }), climaBloco(p.clima)),
    el('section', { class: 'hp-bloco' }, el('h3', { text: 'Produto e calda' }),
      itens.length ? el('ul', { class: 'hp-linhas' }, itens.map((i) => el('li', null, el('span', { text: t(i.produto, 120) || 'Produto sem nome no registro' }), el('b', { text: num(i.dose) == null ? '—' : `${n2(i.dose)} ${t(i.unidade, 12) || 'L/ha'}` })))) : el('p', { class: 'hp-vazio', text: 'Nenhum produto no registro.' }),
      el('dl', { class: 'hp-grade2' },
        par('Receita agronômica', t(rec.numero, 40) || '—'),
        par('Alvo', t(rec.alvo, 120) || '—'),
        par('Taxa de aplicação', num(rec.taxaLha) == null ? '—' : `${n1(rec.taxaLha)} L/ha`),
        par('Calda aplicada', calda ? `${n0(calda)} L` : '—'),
        par('Produto usado', num(p.produtoL) == null ? '—' : `${n1(p.produtoL)} L`, p.produtoEstimado ? 'estimado pela receita, não foi anotado no campo' : ''))),
    pilotos.length || drones.length ? el('section', { class: 'hp-bloco' }, el('h3', { text: 'Equipe e equipamento' }),
      el('dl', { class: 'hp-grade2' }, par(pilotos.length > 1 ? 'Pilotos' : 'Piloto', pilotos.join(', ') || '—'), par(drones.length > 1 ? 'Drones' : 'Drone', drones.join(', ') || '—'))) : null,
    lista(p.pausas).length || lista(p.liberacoes).length ? el('section', { class: 'hp-bloco' }, el('h3', { text: 'Ocorrências registradas' }),
      el('ul', { class: 'hp-ocorrencias' },
        lista(p.pausas).filter(ehObj).slice(0, 20).map((x) => el('li', { text: `Pausa${hm(x.ini) ? ` das ${hm(x.ini)}` : ''}${hm(x.fim) ? ` às ${hm(x.fim)}` : ''}${t(x.motivo, 200) ? `: ${t(x.motivo, 200)}` : ''}` })),
        lista(p.liberacoes).filter(ehObj).slice(0, 20).map((x) => el('li', { text: `Liberação com justificativa${t(x.por, 80) ? ` por ${t(x.por, 80)}` : ''}: ${t(x.motivo, 300) || 'sem texto'}` })))) : null,
    detalhesConferencia(conf, r));
}

async function chamarPortal(ctx, corpo) {
  if (!ctx.sb || !ctx.token) return { demo: true };
  try {
    const { data, error } = await ctx.sb.functions.invoke('hersa-portal', { body: { token: ctx.token, ...corpo } });
    if (error) {
      let msg = '', status = error.context && error.context.status;
      try { const j = await error.context.json(); msg = j && j.erro; } catch (e) { /* sem corpo */ }
      return { erro: t(msg, 200) || 'Sem conexão com o servidor. Tente de novo em instantes.', status: status || 0 };
    }
    return ehObj(data) ? data : { erro: 'Resposta vazia do servidor.', status: 0 };
  } catch (e) { return { erro: 'Sem conexão com o servidor. Tente de novo em instantes.', status: 0 }; }
}
let chavesProm = null;
function chavesPublicas() {
  if (!chavesProm) chavesProm = fetch(new URL('../demos/sistemas/hersa/lacre-chave.json', import.meta.url), { cache: 'no-cache', credentials: 'omit' })
    .then((r) => (r.ok ? r.json() : null)).then((j) => (ehObj(j) && Array.isArray(j.chaves) ? j : null)).catch(() => null);
  return chavesProm;
}

function telaRelatorio(ctx, api) {
  const raiz = api.raiz, d = ehObj(ctx.dados) ? ctx.dados : {}, emp = empresaDe(d), fuso = fusoDe(d.fuso);
  const itens = lista(d.itens).filter((x) => ehObj(x) && ehObj(x.retrato) && typeof x.ref === 'string').slice(0, 20);
  const st = { confs: itens.map(() => ({ estado: ctx.demo ? 'demo' : 'conferindo', hashPublicado: null, registro: null, conferencia: null })), mapas: itens.map(() => ({ talhao: null, voos: null })), vendo: itens.map(() => false), form: null, enviado: null, arquivos: {} };
  const memoK = chaveMemo(ctx.token, 'resposta');
  st.enviado = memoria.ler(memoK);

  const respostaServidor = () => { const r = ehObj(d.resposta) ? d.resposta : null; return r && (r.tipo === 'aceite' || r.tipo === 'contestacao') && instante(r.em) != null ? r : null; };
  const podeAceitar = () => st.confs.every((c, i) => c.estado === 'confere' || c.estado === 'sem-registro' || c.estado === 'demo' || c.estado === 'indisponivel' || (c.estado === 'diferente' && st.vendo[i]));
  const pendente = () => !respostaServidor() && !st.enviado && !prazoDe(d).vencido;

  function blocoArquivos() {
    const arqs = lista(d.arquivos).map((a) => (typeof a === 'string' ? { caminho: a, nome: '' } : a)).filter((a) => ehObj(a) && typeof a.caminho === 'string' && /^[0-9a-f-]{36}\/hersa\/[A-Za-z0-9._/ -]{1,250}$/.test(a.caminho) && !a.caminho.includes('..')).slice(0, 20);
    if (!arqs.length || ctx.demo) return null;
    return el('section', { class: 'hp-bloco hp-arquivos' }, el('h2', { text: 'Arquivos' }),
      el('p', { class: 'hp-sub', text: 'Relatório em PDF, receita e outros documentos. Cada endereço vale por 10 minutos.' }),
      el('ul', { class: 'hp-linhas' }, arqs.map((a) => {
        const nome = t(a.nome, 80) || t(a.caminho.split('/').pop(), 80), s = st.arquivos[a.caminho] || {};
        const acao = s.url ? el('a', { class: 'hp-bt hp-bt-linha hp-bt-p', href: s.url, target: '_blank', rel: 'noopener noreferrer', text: 'Abrir' })
          : el('button', { type: 'button', class: 'hp-bt hp-bt-linha hp-bt-p', disabled: s.pedindo || null, text: s.pedindo ? 'Buscando…' : 'Buscar', onclick: () => buscarArquivo(a.caminho) });
        return el('li', null, el('span', null, icone('arquivo'), ' ', nome, s.erro ? el('small', { class: 'hp-erro-campo', text: s.erro }) : null), acao);
      })));
  }
  async function buscarArquivo(caminho) {
    st.arquivos[caminho] = { pedindo: true }; desenhar();
    const r = await chamarPortal(ctx, { arquivo: caminho });
    let url = '';
    // só aceita endereço https do próprio servidor da conta (nunca javascript:, data: ou outro site)
    try { const u = new URL(String(r.url || '')), base = new URL(window.NEXO_NUVEM.url); if (u.protocol === 'https:' && u.origin === base.origin) url = u.href; } catch (e) { /* inválido */ }
    st.arquivos[caminho] = url ? { url } : { erro: t(r.erro, 160) || 'Arquivo indisponível agora.' };
    desenhar();
  }

  function blocoResposta() {
    const pz = prazoDe(d), rs = respostaServidor(), ate = pz.ate != null ? quando(new Date(pz.ate).toISOString(), fuso) : '';
    const caixa = (classe, ic, tit, ...ps) => el('section', { class: `hp-bloco hp-resposta ${classe}`, id: 'hp-resposta', 'data-resposta': classe.replace('hp-resp-', '') }, el('div', { class: 'hp-selo-cab' }, icone(ic), el('h2', { text: tit })), ps.map((x) => (x && x.nodeType ? x : x ? el('p', { text: x }) : null)));
    if (rs) {
      const quem = t(rs.nome, 120), q = quando(rs.em, fuso);
      if (rs.tipo === 'aceite') return caixa('hp-resp-aceito', 'ok', 'Relatório aceito', `Aceito${quem ? ` por ${quem}` : ''} em ${q}.`, 'Hora registrada pelo servidor.');
      const mot = (MOTIVOS.find(([k]) => k === rs.motivo) || [])[1];
      return caixa('hp-resp-contestado', 'alerta', 'Relatório contestado', `Contestação${quem ? ` de ${quem}` : ''} registrada em ${q}.`, 'Hora registrada pelo servidor.', mot ? `Motivo: ${mot}.` : '',
        rs.noPrazo === false ? 'A contestação chegou depois do prazo. A empresa vai analisar.' : t(rs.reaplicacao, 20) ? `A empresa abriu a reaplicação ${t(rs.reaplicacao, 20)} para tratar do caso.` : '');
    }
    if (st.enviado) {
      const q = quando(st.enviado.em, fuso);
      return caixa(st.enviado.tipo === 'aceite' ? 'hp-resp-aceito' : 'hp-resp-contestado', st.enviado.tipo === 'aceite' ? 'ok' : 'alerta', st.enviado.tipo === 'aceite' ? 'Aceite enviado' : 'Contestação enviada',
        `Enviado deste aparelho em ${q}.`, 'A hora que vale é a do servidor, registrada na chegada. A empresa recebe no próximo sincronismo do sistema.',
        st.enviado.tipo === 'contestacao' ? 'Dentro do prazo, a contestação abre uma ordem de reaplicação ligada a esta OS.' : '');
    }
    if (pz.vencido) return caixa('hp-resp-vencido', 'relogio', 'Prazo encerrado', `O prazo para aceitar ou contestar por esta página venceu em ${ate}.`, 'Se precisar tratar deste relatório, fale direto com a empresa.');
    const prazoTxt = ate ? `Você pode aceitar ou contestar até ${ate}.` : `Você tem ${n0(pz.horas)} horas para aceitar ou contestar.`;
    if (st.form) return el('section', { class: 'hp-bloco hp-resposta', id: 'hp-resposta', 'data-resposta': 'form' }, formResposta(st.form, prazoTxt));
    const bloqueio = podeAceitar() ? '' : st.confs.some((c) => c.estado === 'conferindo') ? 'Aguarde a conferência com o servidor para aceitar.' : 'Não dá para aceitar um relatório que não confere com o registro do servidor. Veja a versão registrada ou conteste.';
    return el('section', { class: 'hp-bloco hp-resposta', id: 'hp-resposta', 'data-resposta': 'pendente' }, el('h2', { text: 'Sua resposta' }), el('p', { text: prazoTxt }),
      el('p', { class: 'hp-sub', text: 'Não precisa de conta. A data e a hora ficam registradas pelo servidor.' }),
      el('div', { class: 'hp-duas' },
        el('button', { type: 'button', class: 'hp-bt hp-bt-pri', 'data-acao': 'aceitar', disabled: bloqueio ? true : null, text: 'Aceito o relatório', onclick: () => abrirForm('aceite') }),
        el('button', { type: 'button', class: 'hp-bt hp-bt-linha', 'data-acao': 'contestar', text: 'Contestar', onclick: () => abrirForm('contestacao') })),
      bloqueio ? el('p', { class: 'hp-nota', text: bloqueio }) : null);
  }
  function formResposta(tipo, prazoTxt) {
    const aceite = tipo === 'aceite';
    const horas = campo('Quantas horas depois da aplicação choveu?', 'horas', { teclado: 'decimal', exemplo: 'Ex.: 2', classe: 'hp-so-chuva' });
    horas.hidden = true;
    const form = el('form', { class: 'hp-form', novalidate: true, 'data-form': tipo, onsubmit: (e) => { e.preventDefault(); enviarResposta(tipo, form); } },
      el('h2', { text: aceite ? 'Aceitar o relatório' : 'Contestar o relatório' }), el('p', { class: 'hp-sub', text: prazoTxt }),
      campo('Seu nome completo', 'nome', { obrigatorio: true, autocomplete: 'name' }),
      campo('CPF ou CNPJ', 'doc', { teclado: 'numeric' }),
      aceite ? null : el('fieldset', { class: 'hp-campo hp-motivos' }, el('legend', { text: 'O que aconteceu?' }),
        MOTIVOS.map(([k, rot]) => el('label', { class: 'hp-radio' }, el('input', { type: 'radio', name: 'motivo', value: k, 'data-campo': 'motivo', onchange: () => { horas.hidden = form.querySelector('[data-campo="motivo"]:checked')?.value !== 'chuva'; } }), el('span', { text: rot }))),
        el('p', { class: 'hp-erro-campo', 'data-erro': 'motivo', role: 'alert', hidden: true })),
      aceite ? null : horas,
      campo(aceite ? 'Observação' : 'Conte o que aconteceu', 'texto', { tipo: 'textarea', obrigatorio: !aceite, limite: LIMITES.texto, exemplo: aceite ? '' : 'Ex.: no dia 16 apareceu faixa sem aplicar no canto perto da estrada' }),
      isca(),
      el('p', { class: 'hp-nota', text: aceite ? 'Ao aceitar, você confirma que conferiu este relatório. O aceite vale para a versão que está nesta página.' : 'A empresa recebe a contestação e abre uma ordem de reaplicação para analisar. O contrato define se a reaplicação é cobrada.' }),
      el('p', { class: 'hp-erro-campo hp-aviso-form', 'data-aviso': true, role: 'alert', hidden: true }),
      el('div', { class: 'hp-duas' },
        el('button', { type: 'submit', class: `hp-bt ${aceite ? 'hp-bt-pri' : 'hp-bt-alerta'}`, 'data-enviar': true, text: aceite ? 'Confirmar aceite' : 'Enviar contestação' }),
        el('button', { type: 'button', class: 'hp-bt hp-bt-linha', text: 'Voltar', onclick: () => { st.form = null; desenhar(); } })));
    return form;
  }
  function abrirForm(tipo) { st.form = tipo; desenhar(); const s = raiz.querySelector('#hp-resposta'); if (s) { s.scrollIntoView({ block: 'start' }); const c = s.querySelector('input'); if (c) c.focus({ preventScroll: true }); } }
  async function enviarResposta(tipo, form) {
    const v = validarResposta(tipo, lerCampos(form));
    if (v.isca) { avisoForm(form, ISCA_TXT); return; }
    mostrarErros(form, v.erros); avisoForm(form, '');
    if (!v.ok) return;
    if (prazoDe(d).vencido) { st.form = null; desenhar(); return; }
    if (tipo === 'aceite' && !podeAceitar()) { avisoForm(form, 'Este relatório não confere com o registro do servidor. Volte e veja a versão registrada.'); return; }
    const bt = form.querySelector('[data-enviar]'); bt.disabled = true; bt.textContent = 'Enviando…';
    // o que estava na tela: referência, código e versão de cada talhão
    const vistos = itens.map((it, i) => { const c = st.confs[i], srv = st.vendo[i] && c.registro; return { ref: t(it.ref, 80), hash: srv ? c.registro.hash : c.hashPublicado || '', versao: srv ? c.registro.versao : c.versaoPublicada || null }; });
    const corpo = { ...v.dados, ref: vistos[0] ? vistos[0].ref : '', hash: vistos[0] ? vistos[0].hash : '', versao: vistos[0] ? vistos[0].versao : null, itens: vistos.slice(0, 20) };
    const r = await api.responder(tipo, corpo);
    if (!r || r.erro) { bt.disabled = false; bt.textContent = tipo === 'aceite' ? 'Confirmar aceite' : 'Enviar contestação'; avisoForm(form, t(r && r.erro, 200) || 'Sem conexão. Tente de novo.'); return; }
    st.enviado = { tipo, em: new Date().toISOString() }; st.form = null;
    memoria.gravar(memoK, st.enviado);
    desenhar(); const s = raiz.querySelector('#hp-resposta'); if (s) s.scrollIntoView({ block: 'start' });
  }

  function desenhar() {
    const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.acao : null;
    const nm0 = ehObj(itens[0] && itens[0].retrato.nomes) ? itens[0].retrato.nomes : {};
    const osNum = t(d.os && d.os.num, 20);
    const corpo = el('div', { class: 'hp' }, topo(emp), faixaDemo(ctx),
      el('div', { class: 'hp-doc' },
        el('p', { class: 'hp-sobre', text: `Relatório de aplicação${osNum ? ` · ${osNum}` : ''}` }),
        el('h1', { text: itens.length > 1 ? `${t(nm0.fazenda, 120) || 'Aplicação'} · ${n0(itens.length)} talhões` : [t(nm0.fazenda, 120), t(nm0.talhao, 80)].filter(Boolean).join(' · ') || 'Aplicação com drone' }),
        el('p', { class: 'hp-para', text: [t(nm0.cliente, 120) ? `Para ${t(nm0.cliente, 120)}` : '', [t(nm0.municipio, 80), t(nm0.uf, 2)].filter(Boolean).join('/')].filter(Boolean).join(' · ') })),
      itens.length ? itens.map((it, i) => {
        const c = { ...st.confs[i], vendoServidor: st.vendo[i] };
        const acoes = c.estado === 'diferente' && c.registro && ehObj(c.registro.retrato)
          ? el('button', { type: 'button', class: 'hp-bt hp-bt-linha', 'data-acao': `versao-${i}`, text: st.vendo[i] ? 'Voltar ao que a empresa publicou' : `Ver a versão ${n0(c.registro.versao)} registrada no servidor`, onclick: () => { st.vendo[i] = !st.vendo[i]; desenhar(); } })
          : c.estado === 'indisponivel' ? el('button', { type: 'button', class: 'hp-bt hp-bt-linha', 'data-acao': 'tentar', text: 'Tentar de novo', onclick: conferir }) : null;
        return itemRelatorio(it, c, st.mapas[i], fuso, acoes);
      }) : el('section', { class: 'hp-bloco' }, el('p', { class: 'hp-vazio', text: 'Este link não tem relatório para mostrar. Peça um novo link para a empresa.' })),
      blocoArquivos(), itens.length ? blocoResposta() : null, rodape(emp),
      itens.length && pendente() && !st.form ? el('div', { class: 'hp-barra' },
        el('button', { type: 'button', class: 'hp-bt hp-bt-pri', disabled: podeAceitar() ? null : true, text: 'Aceito', onclick: () => abrirForm('aceite') }),
        el('button', { type: 'button', class: 'hp-bt hp-bt-linha', text: 'Contestar', onclick: () => abrirForm('contestacao') })) : null);
    raiz.replaceChildren(corpo);
    raiz.classList.toggle('hp-com-barra', !!corpo.querySelector('.hp-barra'));
    if (foco) { const b = raiz.querySelector(`[data-acao="${CSS.escape(foco)}"]`); if (b) b.focus({ preventScroll: true }); }
  }
  async function conferir() {
    if (ctx.demo || !itens.length) return;
    if (!temCripto()) { st.confs = itens.map(() => ({ estado: 'indisponivel', erro: 'Este navegador não deixa calcular o código do relatório. Abra o link em um navegador atualizado.' })); desenhar(); return; }
    st.confs = st.confs.map((c) => ({ ...c, estado: 'conferindo' })); desenhar();
    const [r, chaves] = await Promise.all([chamarPortal(ctx, { acao: 'lacre' }), chavesPublicas()]);
    if (r.erro && (r.status === 404 || r.status === 410 || r.status === 403)) { erroDoLink(raiz, r.erro, ctx.token); return; } // revogado ou vencido com a página aberta
    for (let i = 0; i < itens.length; i++) {
      try {
        const hp = await sha256(canon(itens[i].retrato));
        st.confs[i] = r.erro ? { estado: 'indisponivel', erro: r.erro, hashPublicado: hp, registro: null, conferencia: null } : await conferirItem(itens[i], r.lacres, chaves);
        const base = st.confs[i].estado === 'diferente' && st.vendo[i] && st.confs[i].registro ? st.confs[i].registro.retrato : itens[i].retrato;
        st.mapas[i] = await conferirMapa(itens[i].mapa, base);
      } catch (e) { st.confs[i] = { estado: 'indisponivel', erro: 'Não deu para conferir este relatório neste aparelho.', hashPublicado: null, registro: null, conferencia: null }; }
    }
    desenhar();
  }

  document.title = `Relatório de aplicação · ${emp.nome}`;
  desenhar();
  if (itens.length) { conferir(); if (!ctx.demo) api.responder('abriu', {}); }
  if (ctx.demo && temCripto()) Promise.all(itens.map(async (it, i) => { st.confs[i].hashPublicado = await sha256(canon(it.retrato)); st.mapas[i] = await conferirMapa(it.mapa, it.retrato); })).then(desenhar).catch(() => {});
}

// ---------------------------------------------------------------- pedido do produtor
function telaPedido(ctx, api) {
  const raiz = api.raiz, d = ehObj(ctx.dados) ? ctx.dados : {};
  // o link de pedido publicado pelo app traz { empresa, tel, cidade, uf }; o formato novo traz _empresa
  const emp = empresaDe(ehObj(d._empresa) ? d : { _empresa: { nome: d.empresa || ctx.empresa, telefone: d.tel, cidade: d.cidade, uf: d.uf, cor: d.cor, logo: d.logo } });
  let ponto = null;
  const hoje = T.hoje(T.fusoDe({ uf: emp.uf }) || T.FUSO_PADRAO);
  const pontoTxt = el('span', { class: 'hp-ponto-txt', text: 'Nenhum ponto marcado.' });
  const btPonto = el('button', { type: 'button', class: 'hp-bt hp-bt-linha hp-bt-p', text: 'Marcar onde estou agora', onclick: marcar });
  function marcar() {
    if (ponto) { ponto = null; pontoTxt.textContent = 'Nenhum ponto marcado.'; btPonto.textContent = 'Marcar onde estou agora'; return; }
    if (!navigator.geolocation) { pontoTxt.textContent = 'Este aparelho não informa a localização. Escreva o lugar na observação.'; return; }
    pontoTxt.textContent = 'Pegando a localização…';
    navigator.geolocation.getCurrentPosition((p) => {
      ponto = { lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6) };
      pontoTxt.textContent = `Ponto marcado: ${nf(5).format(ponto.lat)}, ${nf(5).format(ponto.lon)}.`; btPonto.textContent = 'Tirar o ponto';
    }, () => { pontoTxt.textContent = 'Não deu para pegar a localização. Escreva o lugar na observação.'; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }
  const form = el('form', { class: 'hp-form', novalidate: true, 'data-form': 'pedido', onsubmit: (e) => { e.preventDefault(); enviar(); } },
    campo('Seu nome', 'nome', { obrigatorio: true, autocomplete: 'name' }),
    campo('Telefone com DDD', 'tel', { obrigatorio: true, tipo: 'tel', teclado: 'tel', autocomplete: 'tel', exemplo: '(65) 99999-0000' }),
    el('div', { class: 'hp-lado' }, campo('Município da lavoura', 'municipio', { obrigatorio: true }), campo('Estado', 'uf', { obrigatorio: true, tipo: 'select', opcoes: UFS, classe: 'hp-uf' })),
    el('div', { class: 'hp-lado' }, campo('Cultura', 'cultura', { exemplo: 'Ex.: soja' }), campo('Área (hectares)', 'area', { teclado: 'decimal', exemplo: 'Ex.: 85' })),
    campo('Produto ou alvo', 'alvo', { exemplo: 'Ex.: fungicida para ferrugem' }),
    campo('Data desejada', 'data', { tipo: 'date', min: hoje }),
    el('div', { class: 'hp-campo' }, el('span', { class: 'hp-rotulo' }, 'Ponto da lavoura', el('span', { class: 'hp-opc', text: ' (opcional)' })),
      el('small', { class: 'hp-ajuda', text: 'Se você está na lavoura, marque o ponto para a empresa achar o talhão.' }), el('div', { class: 'hp-ponto' }, btPonto, pontoTxt)),
    campo('Observação', 'obs', { tipo: 'textarea', limite: LIMITES.obs, exemplo: 'Ex.: lavoura perto da BR, entrada pela porteira azul' }),
    isca(),
    el('p', { class: 'hp-erro-campo hp-aviso-form', 'data-aviso': true, role: 'alert', hidden: true }),
    el('button', { type: 'submit', class: 'hp-bt hp-bt-pri hp-bt-cheio', 'data-enviar': true, text: 'Enviar pedido' }),
    el('p', { class: 'hp-nota', text: `Seus dados vão só para ${emp.nome}, para montar o orçamento.` }));
  async function enviar() {
    const v = validarPedido({ ...lerCampos(form), ponto }, hoje);
    if (v.isca) { avisoForm(form, ISCA_TXT); return; }
    mostrarErros(form, v.erros); avisoForm(form, '');
    if (!v.ok) return;
    const bt = form.querySelector('[data-enviar]'); bt.disabled = true; bt.textContent = 'Enviando…';
    const r = await api.responder('pedido', v.dados);
    if (!r || r.erro) { bt.disabled = false; bt.textContent = 'Enviar pedido'; avisoForm(form, t(r && r.erro, 200) || 'Sem conexão. Tente de novo.'); return; }
    raiz.replaceChildren(el('div', { class: 'hp' }, topo(emp), faixaDemo(ctx),
      el('section', { class: 'hp-bloco hp-resposta hp-resp-aceito', 'data-pedido': 'enviado' }, el('div', { class: 'hp-selo-cab' }, icone('ok'), el('h1', { text: 'Pedido enviado' })),
        el('p', { text: `${emp.nome} recebeu o seu pedido e vai entrar em contato pelo telefone informado para passar o orçamento.` })), rodape(emp)));
    scrollTo(0, 0);
  }
  document.title = `Pedir aplicação · ${emp.nome}`;
  raiz.replaceChildren(el('div', { class: 'hp' }, topo(emp), faixaDemo(ctx),
    el('div', { class: 'hp-doc' }, el('p', { class: 'hp-sobre', text: 'Pedido de aplicação com drone' }), el('h1', { text: 'Peça a sua aplicação' }),
      el('p', { class: 'hp-para', text: 'Preencha o que souber. A empresa retorna com o orçamento. Não precisa de conta.' })),
    el('section', { class: 'hp-bloco' }, form), rodape(emp)));
}

// ---------------------------------------------------------------- aviso ao vizinho
function telaVizinho(ctx, api) {
  const raiz = api.raiz, d = ehObj(ctx.dados) ? ctx.dados : {}, emp = empresaDe(d), a = ehObj(d.aviso) ? d.aviso : {}, f = fusoDe(a.fuso);
  const memoK = chaveMemo(ctx.token, 'recebi'); let recebido = memoria.ler(memoK);
  const produtos = lista(a.produtos).map((x) => t(x, 80)).filter(Boolean).slice(0, 8), orient = lista(a.orientacoes).map((x) => t(x, 200)).filter(Boolean).slice(0, 6);
  const janela = hm(a.ini) ? `${hm(a.ini)}${hm(a.fim) ? ` às ${hm(a.fim)}` : ''} (${T.rotuloFuso(f)})` : 'horário a confirmar pela empresa';
  function desenhar() {
    const nome = el('input', { type: 'text', id: 'hp-viz-nome', autocomplete: 'name', maxlength: LIMITES.nome });
    const aviso = el('p', { class: 'hp-erro-campo', role: 'alert', hidden: true });
    const bt = el('button', { type: 'button', class: 'hp-bt hp-bt-pri hp-bt-cheio', 'data-acao': 'recebi', text: 'Recebi o aviso', onclick: async () => {
      bt.disabled = true; bt.textContent = 'Enviando…';
      const r = await api.responder('recebi', { nome: t(nome.value, LIMITES.nome) });
      if (!r || r.erro) { bt.disabled = false; bt.textContent = 'Recebi o aviso'; aviso.hidden = false; aviso.textContent = t(r && r.erro, 200) || 'Sem conexão. Tente de novo.'; return; }
      recebido = { em: new Date().toISOString() }; memoria.gravar(memoK, recebido); desenhar();
    } });
    raiz.replaceChildren(el('div', { class: 'hp' }, topo(emp), faixaDemo(ctx),
      el('div', { class: 'hp-doc' }, el('p', { class: 'hp-sobre', text: 'Aviso de aplicação com drone' }),
        el('h1', { text: dataBr(a.dia) ? `Aplicação prevista para ${dataBr(a.dia)}` : 'Aplicação prevista perto de você' }),
        el('p', { class: 'hp-para', text: t(a.vizinho, 120) ? `Aviso para ${t(a.vizinho, 120)}` : '' })),
      el('section', { class: 'hp-bloco' }, el('h2', { text: 'O que vai acontecer' }),
        el('dl', { class: 'hp-grade2' },
          par('Onde', [t(a.fazenda, 120), [t(a.municipio, 80), t(a.uf, 2)].filter(Boolean).join('/')].filter(Boolean).join(' · ') || '—'),
          par('Quando', dataBr(a.dia) || 'data a confirmar', janela),
          par('Cultura', t(a.cultura, 60) || '—'),
          par(produtos.length > 1 ? 'Produtos' : 'Produto', produtos.join(', ') || 'a empresa informa pelo telefone')),
        el('p', { class: 'hp-nota', text: 'A data e o horário dependem do tempo. Se mudar, a empresa avisa de novo.' })),
      a.abelhas === true ? el('section', { class: 'hp-bloco hp-selo hp-selo-sem-registro' }, el('div', { class: 'hp-selo-cab' }, icone('alerta'), el('h3', { text: 'Produto tóxico para abelhas' })),
        el('p', { text: 'Se você tem colmeias por perto, fale com a empresa antes da aplicação para combinar a proteção das colmeias.' })) : null,
      orient.length ? el('section', { class: 'hp-bloco' }, el('h2', { text: 'Orientações da empresa' }), el('ul', { class: 'hp-ocorrencias' }, orient.map((x) => el('li', { text: x })))) : null,
      recebido ? el('section', { class: 'hp-bloco hp-resposta hp-resp-aceito', 'data-aviso-estado': 'recebido' }, el('div', { class: 'hp-selo-cab' }, icone('ok'), el('h2', { text: 'Confirmação enviada' })),
        el('p', { text: `Enviada deste aparelho em ${quando(recebido.em, f)}. A hora que vale é a do servidor, registrada na chegada.` }))
        : el('section', { class: 'hp-bloco hp-resposta', 'data-aviso-estado': 'pendente' }, el('h2', { text: 'Confirme que recebeu' }),
          el('p', { class: 'hp-sub', text: 'Confirmar só registra que o aviso chegou até você. Não é concordância com a aplicação.' }),
          el('div', { class: 'hp-campo' }, el('label', { for: 'hp-viz-nome' }, 'Seu nome', el('span', { class: 'hp-opc', text: ' (opcional)' })), nome), aviso, bt),
      rodape(emp)));
  }
  document.title = `Aviso de aplicação · ${emp.nome}`;
  desenhar();
  if (!ctx.demo) api.responder('abriu', {});
}

// ---------------------------------------------------------------- link que não abre (revogado, vencido, suspenso)
/** Página clara para link que não vale mais. `mensagem` vem do servidor (texto) e passa por t(). */
export async function erroDoLink(raiz, mensagem, token) {
  await carregarFolha();
  const pista = memoria.ler(chaveMemo(token, 'empresa')) || {}, emp = empresaDe({ _empresa: { nome: pista.nome, telefone: pista.telefone, cor: pista.cor } });
  aplicarMarca(emp);
  const msg = t(mensagem, 200), venceu = /venc/i.test(msg);
  document.title = 'Link indisponível';
  raiz.classList.remove('hp-com-barra');
  raiz.replaceChildren(el('div', { class: 'hp' }, pista.nome ? topo(emp) : null,
    el('section', { class: 'hp-bloco hp-fim', 'data-link': 'indisponivel' }, icone('escudo', 'hp-ic-g'),
      el('h1', { text: venceu ? 'Este link venceu' : 'Este link não está mais disponível' }),
      el('p', { text: venceu ? 'O prazo deste link terminou. O relatório continua guardado com a empresa.' : 'A empresa desativou este link ou ele deixou de valer. Nada do relatório é mostrado por aqui enquanto o link estiver desativado.' }),
      el('p', { text: pista.nome ? `Para receber um link novo, fale com ${emp.nome}.` : 'Para receber um link novo, fale com a empresa que enviou este endereço.' }),
      msg ? el('p', { class: 'hp-nota', text: `Resposta do servidor: ${msg}` }) : null),
    pista.nome ? rodape(emp) : null));
}
/** c/portal.js chama quando o link não abriu: só assume a tela se este aparelho já abriu este link da Hersa antes. */
export function conheceLink(token) { return !!memoria.ler(chaveMemo(token, 'empresa')); }

// ---------------------------------------------------------------- entrada
export const TIPOS = ['hersarelatorio', 'hersapedido', 'hersavizinho'];
/** ctx = { tipo, app, empresa, dados, token?, sb?, demo? }; api = { raiz, responder(acao, dados) }. */
export async function abrir(ctx, api) {
  await carregarFolha();
  const d = ehObj(ctx.dados) ? ctx.dados : {};
  const emp = empresaDe(ehObj(d._empresa) ? d : { _empresa: { nome: d.empresa || ctx.empresa, telefone: d.tel, cidade: d.cidade, uf: d.uf } });
  aplicarMarca(emp);
  const exp = instante(d.expira);
  if (exp != null && exp < Date.now()) return erroDoLink(api.raiz, `Este link venceu em ${dataBr(T.hoje(fusoDe(d.fuso), exp))}.`, ctx.token);
  if (ctx.token) memoria.gravar(chaveMemo(ctx.token, 'empresa'), { nome: emp.nome, telefone: emp.telefone, cor: emp.cor });
  if (ctx.tipo === 'hersarelatorio') return telaRelatorio(ctx, api);
  if (ctx.tipo === 'hersapedido') return telaPedido(ctx, api);
  if (ctx.tipo === 'hersavizinho') return telaVizinho(ctx, api);
  return erroDoLink(api.raiz, 'Este link não é suportado.', ctx.token);
}
