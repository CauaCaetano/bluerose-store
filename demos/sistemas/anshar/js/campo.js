// Anshar · técnico com sinal fraco. Com internet, guarda neste aparelho a agenda e as OS do técnico (hoje, ontem e os próximos 2 dias).
// Sem internet, a agenda e a OS continuam abrindo, e marcar a lista, deixar recado, tirar foto e mudar a etapa entram numa fila aqui.
// A fila sobe sozinha quando a internet volta, na ordem em que foi feita. Cada alteração leva um código (ref): se o celular mandar
// duas vezes, entra uma só. Quem decide é o banco (ans_campo_enviar chama as mesmas funções de sempre); o que ele recusar aparece na faixa.
// Refrigeração (24-refrigeracao2.sql): marcar rotina do PMOC e "não consegui concluir" vão pela mesma fila, por ans_campo_rf.
// Cada OS e cada item mostram se já foi enviado ou se espera a internet; fechar o app com coisa esperando pede confirmação.
// Refrigeração parte 3: se o escritório mudou a OS enquanto o técnico estava sem internet, a OS mostra o que mudou (o que ele fez fica valendo).
import { esc, plural, horaBR, novoId, janela, hoje, maisDias, diaDe, dataBR } from './util.js';
import { S, por, novidades, abrirEmpresa, EXTRAS, ETAPAS } from './dados.js';

// ---------------------------------------------------------------- guardado no aparelho (IndexedDB; sem ele, só na memória)
const MEM = new Map(); let banco = null;
const abre = () => (banco ||= new Promise((ok) => { try { if (typeof indexedDB === 'undefined') return ok(null); const r = indexedDB.open('anshar-campo', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } }));
export async function ler(k) { const d = await abre(); if (!d) return structuredClone(MEM.get(k)); return new Promise((ok) => { try { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(undefined); } catch { ok(undefined); } }); }
export async function gravar(k, v) { const d = await abre(); if (!d) { MEM.set(k, structuredClone(v)); return; } await new Promise((ok) => { try { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = ok; t.onabort = ok; } catch { ok(); } }); }

const C = { fila: [], conf: [], dia: null, enviando: false, guardando: false, mud: [], aconf: [] };
const kF = () => 'fila:' + S.espaco, kC = () => 'conf:' + S.espaco, kD = () => 'dia:' + S.espaco, kM = () => 'mud:' + S.espaco;
export const fora = () => (typeof navigator !== 'undefined' && navigator.onLine === false);
export const pendentes = () => C.fila.filter((x) => x.eu === S.ctx?.eu);
export const recusadas = () => C.conf.filter((x) => x.eu === S.ctx?.eu);
export const guardado = () => C.dia;
const avisa = (mudou = false) => { if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('anshar-campo', { detail: { mudou } })); };
export async function carregarCampo() { const [f, c, d, m] = await Promise.all([ler(kF()), ler(kC()), ler(kD()), ler(kM())]); C.fila = f || []; C.conf = c || []; C.dia = d || null; C.mud = m?.mud || []; C.aconf = m?.aconf || []; }

// ---------------------------------------------------------------- o que o técnico fez, aplicado na hora na cópia em memória
const COLS_PI = 'id,espaco,pedido_id,item_id,ordem,descricao,qtd,preco,un,fator,qtd_un,preco_un'; // igual ao novo-grade.js
const SIT = { feito: 'feito', nao_aplica: 'não se aplica', pendente: 'pendente' };
const ROT = { marcar: (p) => `${p.ok ? 'marcou' : 'desmarcou'} “${p.t || 'item da lista'}”`, foto: () => 'foto', nota: () => 'recado', mover: (p) => `passar para “${ETAPAS[p.para] || p.para}”`,
  rotina: (p) => `rotina “${String(p.rotina || '').slice(0, 40)}” ${SIT[p.situacao] || ''}`, falhou: () => 'não consegui concluir', rotinas: (p) => `tudo feito: ${(p.marcas || []).length} rotinas` }; // rotinas: refrigeração parte 4
const RF = new Set(['rotina', 'falhou', 'rotinas']); const fn = (tipo) => (RF.has(tipo) ? 'campo_rf' : 'campo_enviar');
const VIS = new Map(), HIS = new Map(); // o que já veio do banco nesta sessão (rotinas da visita e histórico do aparelho)
const enviados = new Set(); let ultimoEnvio = null;
export const rotulo = (op) => `Pedido ${por('pedidos', op.p.pedido)?.numero ?? ''}: ${ROT[op.tipo](op.p)}`.replace('Pedido : ', '');
export function aplica(op) {
  const p = por('pedidos', op.p.pedido); if (!p) return;
  if (op.tipo === 'marcar') { const l = structuredClone(p.lista || []); let n = op.p.t ? l.findIndex((x) => x.t === op.p.t) : -1; if (n < 0) n = op.p.n; if (l[n]) { l[n].ok = !!op.p.ok; p.lista = l; } }
  else if (op.tipo === 'mover') { p.etapa = op.p.para; p.etapa_desde = op.quando; if (op.p.para === 'concluido') p.concluido_em = op.quando; }
  else if (op.tipo === 'falhou' && op.p.nova_data) p.agendado = op.p.nova_data; // "não consegui concluir" com a volta marcada
}
// as rotinas da visita como o técnico deixou, com o que ainda espera a internet
export function comPendentes(v) {
  if (!v?.pedido) return v; const r = structuredClone(v); r.marcas ||= [];
  for (const op of pendentes().filter((x) => (x.tipo === 'rotina' || x.tipo === 'rotinas') && x.p.pedido === v.pedido).flatMap((x) => (x.tipo === 'rotinas' ? (x.p.marcas || []).filter((y) => !r.marcas.some((m) => (m.aparelho || null) === (y.aparelho || null) && m.rotina === y.rotina && ['feito', 'nao_aplica'].includes(m.situacao))).map((y) => ({ ...x, p: { ...y, situacao: 'feito' } })) : [x]))) { r.marcas = r.marcas.filter((m) => !((m.aparelho || null) === (op.p.aparelho || null) && m.rotina === op.p.rotina)); r.marcas.push({ aparelho: op.p.aparelho || null, rotina: op.p.rotina, situacao: op.p.situacao, motivo: op.p.motivo || null, por: 'você', em: op.quando, espera: true }); }
  return r;
}
const visitaLocal = (id) => { const v = C.dia?.os?.[id]?.visita || VIS.get(id); if (!v) throw semRede(); return comPendentes(v); };
const histLocal = (id) => { const h = C.dia?.hist?.[id] || HIS.get(id); if (!h) throw semRede(); return h; };
// pedido do banco -> parâmetros da alteração guardada
export function opDe(tipo, a) {
  const p = por('pedidos', a.p_pedido);
  if (RF.has(tipo)) return { ...(a.p || {}), pedido: a.p_pedido, quando: new Date().toISOString() };
  if (tipo === 'marcar') return { pedido: a.p_pedido, n: a.p_n, ok: !!a.p_ok, t: p?.lista?.[a.p_n]?.t || null };
  if (tipo === 'foto') return { pedido: a.p_pedido, foto: a.p_foto, mini: a.p_mini, legenda: a.p_legenda || null };
  return { pedido: a.p_pedido, para: a.p_etapa, de: p?.etapa || null };
}
const OPS = { marcar: 'marcar', anexar: 'foto', mover_pedido: 'mover', pmoc_marcar: 'rotina', nao_concluiu: 'falhou', pmoc_marcar_varios: 'rotinas' };
let cru = null; // a conexão sem a fila (para subir o que está guardado)

async function mandar(a, tipo, p) {
  const op = { ref: novoId(), tipo, p, eu: S.ctx.eu, quando: new Date().toISOString() };
  if (!pendentes().length && !fora()) {
    try { await a.rpc(fn(tipo), { p_espaco: S.espaco, p_ref: op.ref, p_tipo: tipo, p }); enviados.add(p.pedido); ultimoEnvio = new Date().toISOString(); return null; } catch (e) { if (!e.rede) throw e; }
  }
  if (tipo === 'nota') op.p = { ...p, texto: `${String(p.texto).slice(0, 1950)} (anotado sem internet às ${horaBR(op.quando)})` };
  if (!C.fila.some((x) => x.p.pedido === p.pedido && x.antes)) op.antes = retrato(por('pedidos', p.pedido)); // a OS como estava antes da 1ª alteração sem internet
  op.rotulo = rotulo(op); C.fila.push(op); aplica(op); await gravar(kF(), C.fila); avisa();
  if (!fora()) setTimeout(() => enviarCampo().catch(() => {}), 1500);
  return null;
}
// o que está esperando aparece na OS como se já tivesse ido (com o aviso de que espera a internet)
const notasPend = (id) => pendentes().filter((x) => (x.tipo === 'nota' || x.tipo === 'falhou') && x.p.pedido === id).reverse().map((x) => ({ id: 'local-' + x.ref, pedido_id: id, tipo: 'nota', texto: x.tipo === 'falhou' ? `Não consegui concluir${x.p.texto ? `: ${x.p.texto}` : ''} (esperando internet)` : x.p.texto, criado_por: x.eu, criado: x.quando }));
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
  pmoc_visita: (a) => visitaLocal(a.p_pedido), aparelho_historico: (a) => histLocal(a.p_equipamento), rf_listas: () => C.dia?.listas || {},
};
// guarda o que veio do banco para abrir sem internet
function lembraRpc(nome, args, r) {
  if (nome === 'pmoc_visita' && r) { VIS.set(args.p_pedido, r); const o = C.dia?.os?.[args.p_pedido]; if (o) { o.visita = r; clearTimeout(C.tg); C.tg = setTimeout(() => gravar(kD(), C.dia), 800); } return comPendentes(r); }
  if (nome === 'aparelho_historico' && r) { HIS.set(args.p_equipamento, r); if (C.dia?.hist) C.dia.hist[args.p_equipamento] = r; }
  return r;
}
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
      try { if (fora() && SUBST[nome]) throw semRede(); return lembraRpc(nome, args, await a.rpc(nome, args)); } catch (e) { if (e.rede && SUBST[nome]) return SUBST[nome](args); throw e; }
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
  if (C.enviando || fora() || !cru || !pendentes().length) return 0; C.enviando = true; let n = 0, r = 0; const grupos = new Map();
  try {
    for (const op of pendentes()) {
      try { await cru.rpc(fn(op.tipo), { p_espaco: S.espaco, p_ref: op.ref, p_tipo: op.tipo, p: op.p }); n++; enviados.add(op.p.pedido); ultimoEnvio = new Date().toISOString(); }
      catch (e) { if (e.rede) break; const { foto, ...p } = op.p; C.conf.push({ ...op, p, motivo: e.message, em: new Date().toISOString() }); r++; }
      const g = grupos.get(op.p.pedido) || { pedido: op.p.pedido, eu: op.eu, antes: null, ops: [] }; g.antes ||= op.antes || null; g.ops.push({ tipo: op.tipo, p: { para: op.p.para, nova_data: op.p.nova_data } }); grupos.set(op.p.pedido, g);
      C.fila = C.fila.filter((x) => x.ref !== op.ref); await gravar(kF(), C.fila);
    }
  } finally { C.enviando = false; if (r) { C.conf = C.conf.slice(-30); await gravar(kC(), C.conf); } }
  // o que mudou no escritório só dá para saber depois de ler o pedido de novo; se ainda sobrou coisa dele na fila, o retrato passa adiante
  for (const g of grupos.values()) { if (!g.antes) continue; const resto = C.fila.find((x) => x.p.pedido === g.pedido); if (resto) { resto.antes ||= g.antes; await gravar(kF(), C.fila); } else C.aconf.push(g); }
  if (grupos.size) await gravar(kM(), { mud: C.mud, aconf: C.aconf });
  if (n || r) { try { if (S.semSinal) { await abrirEmpresa(); S.semSinal = false; } else await novidades(true); await conferirMudancas(); } catch { /* a próxima volta acerta */ } avisa(true); guardarDia().catch(() => {}); }
  else avisa();
  return n;
}
export async function esquecerRecusadas() { C.conf = C.conf.filter((x) => x.eu !== S.ctx.eu); await gravar(kC(), C.conf); avisa(); }

// ---------------------------------------------------------------- o escritório mudou a OS enquanto o técnico estava sem internet
const CAMPOS_OS = ['titulo', 'agendado', 'endereco', 'descricao', 'objeto', 'responsavel', 'etapa', 'prazo', 'prioridade'];
const vz = (v) => (v === '' || v === undefined ? null : v);
export const retrato = (p) => (p ? { numero: p.numero ?? null, ...Object.fromEntries(CAMPOS_OS.map((k) => [k, vz(p[k])])), lista: (p.lista || []).map((x) => x.t) } : null);
const mesmaHora = (a, b) => (a && b ? new Date(a).getTime() === new Date(b).getTime() : !a && !b);
// antes: retrato da OS antes da 1ª alteração sem internet; agora: a OS lida do banco; ops: o que o técnico mandou (para não avisar do que foi ele)
export function diferencas(antes, agora, ops = []) {
  if (!antes) return [];
  if (!agora) return ['a OS saiu da sua lista: passou para outra pessoa ou foi apagada'];
  const b = retrato(agora), l = [], mov = ops.filter((o) => o.tipo === 'mover').at(-1), volta = ops.filter((o) => o.tipo === 'falhou' && o.p?.nova_data).at(-1);
  if (b.etapa !== antes.etapa && !(mov && b.etapa === mov.p.para)) l.push(`agora está em “${ETAPAS[b.etapa] || b.etapa}”`);
  if (b.responsavel !== antes.responsavel) l.push(b.responsavel === S.ctx?.eu ? 'a OS passou para você' : 'a OS passou para outra pessoa');
  if (!mesmaHora(b.agendado, antes.agendado) && !(volta && mesmaHora(b.agendado, volta.p.nova_data))) l.push(b.agendado ? `horário mudou para ${dataBR(b.agendado)} às ${horaBR(b.agendado)}` : 'a OS ficou sem horário marcado');
  if (b.endereco !== antes.endereco) l.push(b.endereco ? `endereço mudou para ${b.endereco}` : 'o endereço foi apagado');
  if (b.titulo !== antes.titulo) l.push(`o serviço agora é “${b.titulo || ''}”`);
  if (b.objeto !== antes.objeto) l.push(b.objeto ? `aparelho mudou para ${b.objeto}` : 'o aparelho foi tirado da OS');
  if (b.descricao !== antes.descricao) l.push('a descrição do serviço mudou');
  if (b.prazo !== antes.prazo) l.push(b.prazo ? `prazo mudou para ${dataBR(b.prazo)}` : 'o prazo foi tirado');
  if (!!b.prioridade !== !!antes.prioridade) l.push(b.prioridade ? 'virou prioridade' : 'deixou de ser prioridade');
  const ent = b.lista.filter((t) => !antes.lista.includes(t)), sai = antes.lista.filter((t) => !b.lista.includes(t)), um = (x) => x.slice(0, 3).map((t) => `“${t}”`).join(', ') + (x.length > 3 ? ' e mais' : '');
  if (ent.length) l.push(`entrou na lista de conferência: ${um(ent)}`); if (sai.length) l.push(`saiu da lista de conferência: ${um(sai)}`);
  return l;
}
// depois de ler os pedidos de novo: compara e guarda o aviso de cada OS que mudou
export async function conferirMudancas() {
  if (!C.aconf.length) return 0; let n = 0; const agora = new Date().toISOString();
  for (const g of C.aconf) { const l = diferencas(g.antes, por('pedidos', g.pedido), g.ops); if (!l.length) continue; n++; C.mud = C.mud.filter((x) => !(x.pedido === g.pedido && x.eu === g.eu)); C.mud.push({ pedido: g.pedido, numero: g.antes.numero, eu: g.eu, textos: l, em: agora }); }
  C.aconf = []; C.mud = C.mud.slice(-30); await gravar(kM(), { mud: C.mud, aconf: C.aconf }); if (n) avisa(); return n;
}
export const mudancas = (id) => C.mud.filter((x) => x.eu === S.ctx?.eu && (!id || x.pedido === id));
export async function esquecerMudanca(id) { C.mud = C.mud.filter((x) => !(x.pedido === id && x.eu === S.ctx?.eu)); C.conf = C.conf.filter((x) => !(x.p?.pedido === id && x.eu === S.ctx?.eu)); await Promise.all([gravar(kM(), { mud: C.mud, aconf: C.aconf }), gravar(kC(), C.conf)]); avisa(true); }
// na OS: o que mudou no escritório e o que não entrou (o resto do que o técnico fez já está no sistema)
export function avisoMudou(P) {
  if (!P?.id) return ''; const m = mudancas(P.id).at(-1), rc = recusadas().filter((x) => x.p?.pedido === P.id); if (!m && !rc.length) return '';
  return `<section class="bloco campo-mudou" role="alert"><h2>Mudou no escritório enquanto você estava sem internet${m ? ':' : ''}</h2>${m ? `<ul>${m.textos.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    <p>${rc.length ? `O que você fez sem internet foi guardado, menos ${rc.length === 1 ? 'isto, que o sistema não aceitou' : 'estas, que o sistema não aceitou'}:` : 'O que você fez sem internet foi guardado e já está no sistema.'}</p>${rc.length ? `<ul>${rc.map((x) => `<li>${esc(ROT[x.tipo] ? ROT[x.tipo](x.p) : x.rotulo)}${x.tipo === 'nota' && x.p.texto ? `: ${esc(x.p.texto)}` : ''} <small>(${esc(x.motivo)})</small></li>`).join('')}</ul>` : ''}
    <button type="button" class="bt" data-campo-mudou="${esc(P.id)}">Entendi</button></section>`;
}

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
      try { const [itens, notas, fotos] = await Promise.all([cru.listar('pedido_itens', { eq: { pedido_id: p.id }, ordem: [['ordem']], cols: COLS_PI }), cru.listar('notas', { eq: { pedido_id: p.id }, ordem: [['criado', 'desc']], limite: 60 }), cru.listar('fotos', { eq: { pedido_id: p.id }, ordem: [['criado']] })]); os[p.id] = { itens, notas, fotos };
        if (p.contrato_id) { try { os[p.id].visita = await cru.rpc('pmoc_visita', { p_pedido: p.id }); } catch (e) { if (e.rede) throw e; } } }
      catch (e) { if (C.dia?.os?.[p.id]) os[p.id] = C.dia.os[p.id]; if (e.rede) break; }
    }
    // histórico dos aparelhos das visitas (o do pedido e os do contrato), para abrir a um toque sem internet
    const hist = {}, nomes = new Set(meus.map((p) => String(p.objeto || '').toLowerCase()).filter(Boolean)), daVis = new Set(Object.values(os).flatMap((o) => (o.visita?.aparelhos || []).map((a) => a.id)));
    for (const e of (S.D.equipamentos || []).filter((x) => daVis.has(x.id) || nomes.has(String(x.nome).toLowerCase())).slice(0, 20)) {
      try { hist[e.id] = await cru.rpc('aparelho_historico', { p_equipamento: e.id }); } catch (x) { if (C.dia?.hist?.[e.id]) hist[e.id] = C.dia.hist[e.id]; if (x.rede) break; }
    }
    let listas = C.dia?.listas || {}; try { listas = (await cru.rpc('rf_listas', { p_espaco: S.espaco })) || {}; } catch { /* fica a que tinha */ }
    const cs = new Set(meus.map((p) => p.cliente_id).filter(Boolean));
    C.dia = { v: 1, quando: new Date().toISOString(), eu: S.ctx.eu, ctx: S.ctx, cfg: S.cfg, perfil: S.perfil ?? null, unidade: S.unidade, unidades: S.D.unidades, pedidos: meus, clientes: S.D.clientes.filter((c) => cs.has(c.id)), equipamentos: (S.D.equipamentos || []).filter((e) => cs.has(e.cliente_id)), os, hist, listas };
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
// ---------------------------------------------------------------- enviado ou esperando: por OS e por item
const daqui = (id) => pendentes().filter((x) => x.p.pedido === id);
const verSelo = () => S.ctx?.cargo === 'tecnico' || pendentes().length > 0 || S.semSinal || fora();
// um item da lista de conferência (x = { t, ok }) do pedido P
export function seloItem(P, x) {
  if (!P?.id || !verSelo()) return '';
  if (daqui(P.id).some((o) => o.tipo === 'marcar' && o.p.t === x.t)) return '<small class="campo-selo espera">esperando internet</small>';
  return x.ok && por('pedidos', P.id)?.lista?.find((y) => y.t === x.t)?.ok ? '<small class="campo-selo ok">enviado</small>' : '';
}
// uma rotina do PMOC (m = marcação que veio de comPendentes)
export const seloMarca = (m) => (!m ? '' : m.espera ? '<small class="campo-selo espera">esperando internet</small>' : '<small class="campo-selo ok">enviado</small>');
// o quadro da OS
export function seloOS(P) {
  const mu = avisoMudou(P); if (!P?.id || !verSelo()) return mu;
  const l = daqui(P.id);
  if (l.length) return mu + `<section class="bloco campo-os espera" role="status"><h2>Esperando internet <span>${l.length}</span></h2><p>${plural(l.length, 'alteração desta OS ainda não foi enviada', 'alterações desta OS ainda não foram enviadas')}. Sobem sozinhas quando a internet voltar. Não apague o app nem limpe os dados do navegador.</p><ul class="curta">${l.slice(0, 6).map((o) => `<li><span>${esc(ROT[o.tipo](o.p))}<small>feito às ${horaBR(o.quando)}</small></span></li>`).join('')}</ul></section>`;
  return mu + `<p class="campo-os ok" role="status">Tudo desta OS foi enviado${enviados.has(P.id) && ultimoEnvio ? ` (último envio às ${horaBR(ultimoEnvio)})` : ''}.</p>`;
}
// na agenda: quantas coisas da OS esperam
export function seloAgenda(id) { const n = daqui(id).length; if (mudancas(id).length) return '<small class="campo-selo mudou">mudou no escritório</small>'; return n ? `<small class="campo-selo espera">${plural(n, 'alteração esperando internet', 'alterações esperando internet')}</small>` : enviados.has(id) ? '<small class="campo-selo ok">enviado</small>' : ''; }
// fechar ou recarregar com coisa esperando: o navegador pergunta antes
export function avisoSaida(e) { if (!pendentes().length) return undefined; e.preventDefault(); e.returnValue = 'Tem alteração esperando a internet. Se apagar os dados do navegador, ela se perde.'; return e.returnValue; }

let ligado = false;
export function ligarCampo() {
  if (ligado) return; ligado = true;
  document.addEventListener('click', (e) => { const s = (q) => e.target.closest?.(q); if (s('[data-campo-envia]')) enviarCampo().catch(() => {}); else if (s('[data-campo-ver]')) verRecusadas(); else if (s('[data-campo-ok]')) esquecerRecusadas(); else if (s('[data-campo-mudou]')) esquecerMudanca(s('[data-campo-mudou]').dataset.campoMudou); });
  window.addEventListener('online', () => { enviarCampo().then(() => (S.semSinal ? abrirEmpresa().then(() => { S.semSinal = false; avisa(true); }) : C.aconf.length ? novidades(true) : null)).then(() => conferirMudancas()).catch(() => {}).finally(() => guardarDia().catch(() => {})); });
  window.addEventListener('offline', () => avisa());
  window.addEventListener('beforeunload', avisoSaida);
  setInterval(() => { if (pendentes().length) enviarCampo().catch(() => {}); }, 30000);
  setInterval(() => guardarDia().catch(() => {}), 10 * 60000);
  setTimeout(() => guardarDia().catch(() => {}), 3000);
}
