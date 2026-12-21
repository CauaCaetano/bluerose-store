// Anshar · técnico com sinal fraco. Com internet, guarda neste aparelho a agenda e as OS do técnico (hoje, ontem e os próximos 2 dias).
// Sem internet, a agenda e a OS continuam abrindo, e marcar a lista, deixar recado, tirar foto e mudar a etapa entram numa fila aqui.
// A fila sobe sozinha quando a internet volta, na ordem em que foi feita. Cada alteração leva um código (ref): se o celular mandar
// duas vezes, entra uma só. Quem decide é o banco (ans_campo_enviar chama as mesmas funções de sempre); o que ele recusar aparece na faixa.
import { esc, plural, horaBR, novoId, janela, hoje, maisDias, diaDe } from './util.js';
import { S, por, novidades, abrirEmpresa, EXTRAS, ETAPAS } from './dados.js';

// ---------------------------------------------------------------- guardado no aparelho (IndexedDB; sem ele, só na memória)
const MEM = new Map(); let banco = null;
const abre = () => (banco ||= new Promise((ok) => { try { if (typeof indexedDB === 'undefined') return ok(null); const r = indexedDB.open('anshar-campo', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } }));
export async function ler(k) { const d = await abre(); if (!d) return structuredClone(MEM.get(k)); return new Promise((ok) => { try { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(undefined); } catch { ok(undefined); } }); }
export async function gravar(k, v) { const d = await abre(); if (!d) { MEM.set(k, structuredClone(v)); return; } await new Promise((ok) => { try { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = ok; t.onabort = ok; } catch { ok(); } }); }

const C = { fila: [], conf: [], dia: null, enviando: false, guardando: false };
const kF = () => 'fila:' + S.espaco, kC = () => 'conf:' + S.espaco, kD = () => 'dia:' + S.espaco;
export const fora = () => (typeof navigator !== 'undefined' && navigator.onLine === false);
export const pendentes = () => C.fila.filter((x) => x.eu === S.ctx?.eu);
export const recusadas = () => C.conf.filter((x) => x.eu === S.ctx?.eu);
export const guardado = () => C.dia;
const avisa = (mudou = false) => { if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('anshar-campo', { detail: { mudou } })); };
export async function carregarCampo() { const [f, c, d] = await Promise.all([ler(kF()), ler(kC()), ler(kD())]); C.fila = f || []; C.conf = c || []; C.dia = d || null; }

// ---------------------------------------------------------------- o que o técnico fez, aplicado na hora na cópia em memória
const COLS_PI = 'id,espaco,pedido_id,item_id,ordem,descricao,qtd,preco,un,fator,qtd_un,preco_un'; // igual ao novo-grade.js
const ROT = { marcar: (p) => `${p.ok ? 'marcou' : 'desmarcou'} “${p.t || 'item da lista'}”`, foto: () => 'foto', nota: () => 'recado', mover: (p) => `passar para “${ETAPAS[p.para] || p.para}”` };
export const rotulo = (op) => `Pedido ${por('pedidos', op.p.pedido)?.numero ?? ''}: ${ROT[op.tipo](op.p)}`.replace('Pedido : ', '');
export function aplica(op) {
  const p = por('pedidos', op.p.pedido); if (!p) return;
  if (op.tipo === 'marcar') { const l = structuredClone(p.lista || []); let n = op.p.t ? l.findIndex((x) => x.t === op.p.t) : -1; if (n < 0) n = op.p.n; if (l[n]) { l[n].ok = !!op.p.ok; p.lista = l; } }
  else if (op.tipo === 'mover') { p.etapa = op.p.para; p.etapa_desde = op.quando; if (op.p.para === 'concluido') p.concluido_em = op.quando; }
}
// pedido do banco -> parâmetros da alteração guardada
export function opDe(tipo, a) {
  const p = por('pedidos', a.p_pedido);
  if (tipo === 'marcar') return { pedido: a.p_pedido, n: a.p_n, ok: !!a.p_ok, t: p?.lista?.[a.p_n]?.t || null };
  if (tipo === 'foto') return { pedido: a.p_pedido, foto: a.p_foto, mini: a.p_mini, legenda: a.p_legenda || null };
  return { pedido: a.p_pedido, para: a.p_etapa, de: p?.etapa || null };
}
const OPS = { marcar: 'marcar', anexar: 'foto', mover_pedido: 'mover' };
let cru = null; // a conexão sem a fila (para subir o que está guardado)

async function mandar(a, tipo, p) {
  const op = { ref: novoId(), tipo, p, eu: S.ctx.eu, quando: new Date().toISOString() };
  if (!pendentes().length && !fora()) {
    try { await a.rpc('campo_enviar', { p_espaco: S.espaco, p_ref: op.ref, p_tipo: tipo, p }); return null; } catch (e) { if (!e.rede) throw e; }
  }
  if (tipo === 'nota') op.p = { ...p, texto: `${String(p.texto).slice(0, 1950)} (anotado sem internet às ${horaBR(op.quando)})` };
  op.rotulo = rotulo(op); C.fila.push(op); aplica(op); await gravar(kF(), C.fila); avisa();
  if (!fora()) setTimeout(() => enviarCampo().catch(() => {}), 1500);
  return null;
}
// o que está esperando aparece na OS como se já tivesse ido (com o aviso de que espera a internet)
const notasPend = (id) => pendentes().filter((x) => x.tipo === 'nota' && x.p.pedido === id).reverse().map((x) => ({ id: 'local-' + x.ref, pedido_id: id, tipo: 'nota', texto: x.p.texto, criado_por: x.eu, criado: x.quando }));
const fotosPend = (id) => pendentes().filter((x) => x.tipo === 'foto' && x.p.pedido === id).map((x) => ({ id: 'local-' + x.ref, pedido_id: id, mini: x.p.mini, legenda: `${x.p.legenda || 'Foto'} (esperando internet)`, criado_por: x.eu, criado: x.quando }));
const daOS = (id) => C.dia?.os?.[id] || {};
const LOCAL = {
  pedidos: (f) => (f.eq?.id ? S.D.pedidos.filter((p) => p.id === f.eq.id) : f.eq?.contrato_id ? S.D.pedidos.filter((p) => p.contrato_id === f.eq.contrato_id) : [...S.D.pedidos]),
  pedido_itens: (f) => daOS(f.eq?.pedido_id).itens || [],
  notas: (f) => (f.eq?.pedido_id ? [...notasPend(f.eq.pedido_id), ...(daOS(f.eq.pedido_id).notas || [])] : []),
  fotos: (f) => {
    if (f.eq?.id) { const x = pendentes().find((y) => 'local-' + y.ref === f.eq.id); if (x) return [{ id: f.eq.id, foto: x.p.foto }]; const g = Object.values(C.dia?.os || {}).flatMap((o) => o.fotos || []).find((y) => y.id === f.eq.id); return g ? [{ id: g.id, foto: g.mini }] : []; }
    return f.eq?.pedido_id ? [...(daOS(f.eq.pedido_id).fotos || []), ...fotosPend(f.eq.pedido_id)] : [];
  },
  locais: () => [], lancamentos: () => [], tarefas: () => [], perfis: () => S.D.perfis || [],
};
const SUBST = {
  novidades: () => ({ agora: S.visto, apagados: [] }), extras: () => Object.fromEntries(EXTRAS.map((k) => [k, S.D[k] || []])),
  contas_pedido: () => [], custos: () => [], contexto: () => S.ctx, perfil_ler: () => C.dia?.perfil ?? S.perfil ?? null,
};
const semRede = () => { const e = new Error('Sem internet agora. Confira a conexão e tente de novo.'); e.rede = true; return e; };
// com internet, o que a OS leu do banco também fica guardado (vale para os pedidos do dia do técnico)
function lembra(t, f, r) {
  const id = f.eq?.pedido_id, o = id && C.dia?.os?.[id]; if (!o || !['pedido_itens', 'notas', 'fotos'].includes(t)) return;
  o[{ pedido_itens: 'itens', notas: 'notas', fotos: 'fotos' }[t]] = t === 'fotos' ? r.map(({ foto, ...x }) => x) : r; clearTimeout(C.tg); C.tg = setTimeout(() => gravar(kD(), C.dia), 800);
}
// a conexão de sempre, com a fila no meio. Funciona igual com internet; sem ela, guarda e responde com o que tem aqui
export function comCampo(api) {
  cru = api.quieto || api;
  const embrulha = (a) => ({ ...a,
    async rpc(nome, args = {}) {
      const tipo = OPS[nome]; if (tipo && !args.p_motivo) return mandar(a, tipo, opDe(tipo, args));
      try { if (fora() && SUBST[nome]) throw semRede(); return await a.rpc(nome, args); } catch (e) { if (e.rede && SUBST[nome]) return SUBST[nome](args); throw e; }
    },
    async listar(t, f = {}) {
      if (String(f.eq?.id || '').startsWith('local-')) return LOCAL[t]?.(f) || [];
      try { if (fora() && LOCAL[t]) throw semRede(); const r = await a.listar(t, f); lembra(t, f, r); return t === 'notas' && f.eq?.pedido_id ? [...notasPend(f.eq.pedido_id), ...r] : t === 'fotos' && f.eq?.pedido_id ? [...r, ...fotosPend(f.eq.pedido_id)] : r; }
      catch (e) { if (e.rede && LOCAL[t]) return LOCAL[t](f); throw e; }
    },
    async inserir(t, l) {
      if (t !== 'notas' || Array.isArray(l) || !l?.pedido_id) return a.inserir(t, l);
      await mandar(a, 'nota', { pedido: l.pedido_id, texto: l.texto }); return [{ ...l, tipo: 'nota', criado_por: S.ctx.eu, criado: new Date().toISOString() }];
    },
    async apagar(t, id) { if (!String(id).startsWith('local-')) return a.apagar(t, id); C.fila = C.fila.filter((x) => 'local-' + x.ref !== id); await gravar(kF(), C.fila); avisa(); },
  });
  return { ...embrulha(api), quieto: embrulha(api.quieto || api) };
}

// ---------------------------------------------------------------- subir a fila
export async function enviarCampo() {
  if (C.enviando || fora() || !cru || !pendentes().length) return 0; C.enviando = true; let n = 0, r = 0;
  try {
    for (const op of pendentes()) {
      try { await cru.rpc('campo_enviar', { p_espaco: S.espaco, p_ref: op.ref, p_tipo: op.tipo, p: op.p }); n++; }
      catch (e) { if (e.rede) break; const { foto, ...p } = op.p; C.conf.push({ ...op, p, motivo: e.message, em: new Date().toISOString() }); r++; }
      C.fila = C.fila.filter((x) => x.ref !== op.ref); await gravar(kF(), C.fila);
    }
  } finally { C.enviando = false; if (r) { C.conf = C.conf.slice(-30); await gravar(kC(), C.conf); } }
  if (n || r) { try { if (S.semSinal) { await abrirEmpresa(); S.semSinal = false; } else await novidades(true); } catch { /* a próxima volta acerta */ } avisa(true); guardarDia().catch(() => {}); }
  else avisa();
  return n;
}
export async function esquecerRecusadas() { C.conf = C.conf.filter((x) => x.eu !== S.ctx.eu); await gravar(kC(), C.conf); avisa(); }

// ---------------------------------------------------------------- a cópia do dia do técnico
export const meusDoDia = (l, eu, h = hoje()) => { const de = maisDias(h, -1), ate = maisDias(h, 2); return l.filter((p) => p.responsavel === eu && ['fila', 'fazendo', 'pronto'].includes(p.etapa) && (p.agendado ? diaDe(p.agendado) >= de && diaDe(p.agendado) <= ate : p.etapa === 'fazendo')).sort((a, b) => String(a.agendado).localeCompare(String(b.agendado))).slice(0, 25); };
// o app.js olha este sinal para abrir sem internet mesmo com a sessão vencida
const marca = (sim) => { try { if (sim) localStorage.setItem('anshar-campo:' + S.espaco, '1'); else localStorage.removeItem('anshar-campo:' + S.espaco); } catch { /* sem armazenamento */ } };
export async function guardarDia() {
  if (C.guardando || !cru || !S.ctx?.eu || !S.D?.pedidos || S.semSinal || fora()) return false;
  const meus = meusDoDia(S.D.pedidos, S.ctx.eu);
  if (!meus.length && S.ctx.cargo !== 'tecnico') { if (C.dia) { C.dia = null; await gravar(kD(), null); marca(false); } return false; }
  C.guardando = true;
  try {
    const os = {};
    for (const p of meus) {
      try { const [itens, notas, fotos] = await Promise.all([cru.listar('pedido_itens', { eq: { pedido_id: p.id }, ordem: [['ordem']], cols: COLS_PI }), cru.listar('notas', { eq: { pedido_id: p.id }, ordem: [['criado', 'desc']], limite: 60 }), cru.listar('fotos', { eq: { pedido_id: p.id }, ordem: [['criado']] })]); os[p.id] = { itens, notas, fotos }; }
      catch (e) { if (C.dia?.os?.[p.id]) os[p.id] = C.dia.os[p.id]; if (e.rede) break; }
    }
    const cs = new Set(meus.map((p) => p.cliente_id).filter(Boolean));
    C.dia = { v: 1, quando: new Date().toISOString(), eu: S.ctx.eu, ctx: S.ctx, cfg: S.cfg, perfil: S.perfil ?? null, unidade: S.unidade, unidades: S.D.unidades, pedidos: meus, clientes: S.D.clientes.filter((c) => cs.has(c.id)), equipamentos: (S.D.equipamentos || []).filter((e) => cs.has(e.cliente_id)), os };
    await gravar(kD(), C.dia); marca(true); return true;
  } finally { C.guardando = false; }
}
// abrir o app sem internet: com a cópia do dia, a agenda e as OS abrem; o resto espera a conexão
export function abrirGuardado() {
  const d = C.dia; if (!d?.ctx || (S.ctx?.eu && d.eu !== S.ctx.eu)) return false;
  S.ctx = structuredClone(d.ctx); S.cfg = d.cfg || {}; S.visto = d.quando; S.desde = d.quando; S.plano = null; S.recados = []; S.resumo = {};
  S.D = { clientes: d.clientes || [], itens: [], saldos: [], unidades: d.unidades || [], pedidos: structuredClone(d.pedidos || []), lancamentos: [], tarefas: [], fixos: [], caixas: [], perfis: [], ...Object.fromEntries(EXTRAS.map((k) => [k, []])), equipamentos: d.equipamentos || [] };
  S.unidade = d.unidade; S.semSinal = true; pendentes().forEach(aplica); return true;
}

// ---------------------------------------------------------------- a faixa no alto da tela
export function faixaCampo() {
  const n = pendentes().length, r = recusadas(), sem = fora() || S.semSinal;
  return [n && `<p class="faixa campo-faixa" role="status">${sem ? 'Sem internet: ' : ''}${plural(n, 'alteração esperando', 'alterações esperando')} para enviar.${sem ? ' Sobem sozinhas quando a internet voltar.' : ' <button class="link" data-campo-envia>Enviar agora</button>'}</p>`,
    !n && sem && `<p class="faixa campo-faixa" role="status">Sem internet${C.dia ? `, usando a cópia de ${horaBR(C.dia.quando)}` : ''}. A agenda e as OS do dia continuam abertas: o que você marcar fica guardado aqui e sobe sozinho.</p>`,
    r.length && `<p class="faixa campo-conf" role="alert">O sistema não aceitou ${plural(r.length, 'alteração feita', 'alterações feitas')} sem internet. ${esc(r.at(-1).rotulo)}: ${esc(r.at(-1).motivo)} <button class="link" data-campo-ver>Ver</button> <button class="link" data-campo-ok>Entendi</button></p>`].filter(Boolean).join('');
}
function verRecusadas() {
  janela({ titulo: 'O que o sistema não aceitou', botao: 'Entendi', corpo: `<p>Enquanto você estava sem internet, estes pedidos mudaram no escritório. Vale o que está no sistema.</p><ul class="curta">${recusadas().map((x) => `<li><span><b>${esc(x.rotulo)}</b><small>${esc(x.motivo)}</small><small>Feito às ${horaBR(x.quando)}</small></span></li>`).join('')}</ul>`, envia: () => esquecerRecusadas() });
}
let ligado = false;
export function ligarCampo() {
  if (ligado) return; ligado = true;
  document.addEventListener('click', (e) => { const s = (q) => e.target.closest?.(q); if (s('[data-campo-envia]')) enviarCampo().catch(() => {}); else if (s('[data-campo-ver]')) verRecusadas(); else if (s('[data-campo-ok]')) esquecerRecusadas(); });
  window.addEventListener('online', () => { enviarCampo().then(() => (S.semSinal ? abrirEmpresa().then(() => { S.semSinal = false; avisa(true); }) : null)).catch(() => {}).finally(() => guardarDia().catch(() => {})); });
  window.addEventListener('offline', () => avisa());
  setInterval(() => { if (pendentes().length) enviarCampo().catch(() => {}); }, 30000);
  setInterval(() => guardarDia().catch(() => {}), 10 * 60000);
  setTimeout(() => guardarDia().catch(() => {}), 3000);
}
