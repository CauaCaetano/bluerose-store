// Anshar · dados: conexão (conta real ou demonstração), cópia em memória e gravação. Quem protege cada linha é o banco.
import { esc, toast, maisDias, hoje, novoId } from './util.js';

export const S = { api: null, demo: false, espaco: null, ctx: {}, cfg: {}, unidade: null, D: {}, desde: null, resumo: {}, plano: null, recados: [] };
export const PLANOS = {
  individual: { nome: 'Individual', mensal: 29, anual: 290, pessoas: 1 }, inicio: { nome: 'Início', mensal: 59, anual: 590, pessoas: 10 }, essencial: { nome: 'Essencial', mensal: 149, anual: 1490, pessoas: 30 }, equipe: { nome: 'Equipe', mensal: 349, anual: 3490, pessoas: 50 }, operacao: { nome: 'Operação', mensal: 699, anual: 6990, pessoas: 0 } };
// o que não está aqui vem em todos os planos (58-planos.sql)
const REC = { comissao: 1, compras: 1, extrato: 1, so_meus: 1, unidades: 2, liberacao: 2, cargos: 2, historico: 2, meta: 2 };
export const NIVEL = { individual: 0, inicio: 0, essencial: 0, equipe: 1, operacao: 2 };
export const tem = (rec) => NIVEL[S.ctx.plano] >= (REC[rec] ?? 0);
export const planoDe = (rec) => (REC[rec] === 2 ? 'operacao' : 'equipe');
export const CARGOS = { dono: 'Administrador', admin: 'Administrador', gerente: 'Gerente', equipe: 'Equipe', tecnico: 'Técnico' };
// áreas do portal: [nome, ícone, o que tem dentro]
export const AREAS = { vendas: ['Vendas', 'venda', 'Pedidos, orçamentos, venda rápida e clientes'], servicos: ['Serviços', 'agenda', 'Agenda e serviços da equipe'], estoque: ['Estoque', 'itens', 'Produtos, entradas, contagem e compras'], financeiro: ['Financeiro', 'contas', 'Contas, caixa e resultado do mês'], admin: ['Administração', 'clientes', 'Contas de acesso, permissões, unidades, plano e histórico'] };
// só esconde botões; o banco confere de novo
export const pode = (r) => { const c = S.ctx.cargo, a = (k) => (S.ctx.areas || []).includes(k), t = c === 'tecnico';
  return r === 'dono' ? c === 'dono' : r === 'admin' ? ['dono', 'admin'].includes(c) : r === 'gestao' ? ['dono', 'admin', 'gerente'].includes(c) : r === 'mover' ? t || a('vendas') || a('servicos') : t ? false : r === 'vender' ? a('vendas') : r === 'receber' ? a('vendas') || a('financeiro') : a(r); };
export const minhasAreas = () => [...Object.keys(AREAS).filter((k) => k !== 'admin' && (S.ctx.areas || []).includes(k)), ...(pode('admin') ? ['admin'] : [])];
export const unidades = () => S.D.unidades.filter((u) => u.ativa);
export const ETAPAS = { orcamento: 'Orçamento', fila: 'Na fila', fazendo: 'Fazendo', pronto: 'Pronto', concluido: 'Entregue', cancelado: 'Cancelado' };
export const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', debito: 'Débito', credito: 'Crédito', boleto: 'Boleto', transferencia: 'Transferência', outro: 'Outro' };
export const COLS = { itens: 'id,espaco,tipo,nome,codigo,unidade,categoria,fornecedor,local,preco,minimo,controla,ativo,criado', pedido_itens: 'id,espaco,pedido_id,item_id,ordem,descricao,qtd,preco', caixas: 'id,espaco,unidade_id,aberto_em,aberto_por,fundo,fechado_em,fechado_por,obs', perfis: 'espaco,usuario,foto,funcao,telefone', fotos: 'id,espaco,pedido_id,mini,legenda,criado_por,criado', lotes: 'id,espaco,item_id,unidade_id,lote,validade,entrou,saldo,fornecedor,origem,criado_por,criado' };
// aplicador da dedetização (27-dedetizacao3.sql): o banco esconde dele a tabela de pedidos; ele lê as vistas iguais, sem valores
export const vista = (t) => (S.semValor && { pedidos: 'pedidos_campo', pedido_itens: 'pedido_itens_campo' }[t]) || t;
export const TABELA = ['custos', 'caixas_gestao', 'contas_pedido', 'comissoes', 'encerrados', 'resumo_clientes', 'giro']; // funções que devolvem linhas

export function amigavel(e) {
  const m = String(e?.message || e || '');
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Sem internet agora. Confira a conexão e tente de novo.';
  if (/^PLANO: /.test(m)) return 'Esta função não está no seu plano. Veja os planos em Ajustes.';
  if (/^CAIXA: /.test(m)) return 'O caixa está fechado. Abra o caixa para mexer com dinheiro.';
  if (/row-level security|permission denied/i.test(m)) return 'Não deu para gravar. Confira o seu cargo e se a mensalidade está em dia.';
  if (/violates check constraint|invalid input syntax|out of range/i.test(m)) return 'Algum campo está com valor inválido ou grande demais.';
  if (e?.code === '23505') return 'Já existe um cadastro igual a esse.';
  if (e?.code && e.code !== 'P0001') { console.error(e); return 'Não deu para concluir. Tente de novo.'; }
  return m || 'Não deu para concluir. Tente de novo.';
}
const ehRede = (e) => /failed to fetch|networkerror|load failed/i.test(String(e?.message || e));

// conta real (Supabase)
export function apiConta(sb, espaco) {
  const ok = (r) => { if (r.error) { const e = new Error(amigavel(r.error)); e.rede = ehRede(r.error); throw e; } return r.data; };
  return {
    async listar(t, f = {}) {
      const monta = () => { let q = sb.from('ans_' + vista(t)).select(f.cols || COLS[t] || '*').eq('espaco', espaco); for (const [k, v] of Object.entries(f.eq || {})) q = q.eq(k, v); if (f.vivo) q = q.or(f.vivo.supa); if (f.entre) q = q.gte(f.entre[0], f.entre[1]).lt(f.entre[0], f.entre[2]); for (const [c, d] of f.ordem || []) q = q.order(c, { ascending: d !== 'desc' });
        return ['saldos', 'config', 'perfis'].includes(t) ? q : q.order('id'); };
      if (f.limite) return ok(await monta().limit(f.limite)); const out = ok(await monta().range(0, 999)); if (out.length < 1000) return out;
      for (let a = 1000; ; a += 4000) { const ps = (await Promise.all([0, 1, 2, 3].map((i) => monta().range(a + i * 1000, a + i * 1000 + 999)))).map(ok); ps.forEach((x) => out.push(...x)); if (ps[3].length < 1000) return out; } }, // lista grande: quatro páginas por vez
    async inserir(t, l) { return ok(await sb.from('ans_' + t).insert((Array.isArray(l) ? l : [l]).map((x) => ({ ...x, espaco }))).select(COLS[t] || '*')); },
    async alterar(t, id, p) { const r = ok(await sb.from('ans_' + t).update(p).eq(t === 'config' ? 'espaco' : 'id', id).select(COLS[t] || '*')); if (!r.length) throw new Error('Não deu para gravar. Confira o seu cargo e se a mensalidade está em dia.'); return r[0]; },
    async apagar(t, id) { ok(await sb.from('ans_' + t).delete().eq('id', id)); },
    async rpc(nome, args) { return ok(await sb.rpc('ans_' + nome, args)); },
  };
}

const VIVOS = ['orcamento', 'fila', 'fazendo', 'pronto'];
const filtros = () => { const d = maisDias(hoje(), -35), t = maisDias(hoje(), -60); return {
  clientes: { ordem: [['nome']] }, itens: { ordem: [['nome']] }, unidades: { ordem: [['criado']] }, saldos: {},
  pedidos: { ordem: [['criado', 'desc']], vivo: { supa: `criado.gte.${d},concluido_em.gte.${d},etapa.in.(${VIVOS})`, sql: `(criado >= '${d}' or concluido_em >= '${d}' or etapa in ('${VIVOS.join("','")}'))` } },
  lancamentos: { ordem: [['vencimento']], vivo: { supa: `pago_em.is.null,pago_em.gte.${t}`, sql: `(pago_em is null or pago_em >= '${t}')` } },
  tarefas: { ordem: [['prazo']], vivo: { supa: `feita_em.is.null,feita_em.gte.${t}`, sql: `(feita_em is null or feita_em >= '${t}')` } },
  fixos: { ordem: [['dia']] }, caixas: { ordem: [['aberto_em', 'desc']], limite: 40 } }; };
// a demonstração e a conta real passam por aqui: a tela sabe quando algo está demorando (a águia no canto) e o que roda por trás fica quieto
let abertas = 0, ouvinte = () => {};
export const aoEsperar = (f) => { ouvinte = f; };
export async function espera(p) { ouvinte(++abertas); try { return await p; } finally { ouvinte(--abertas); } }
// quem quiser ver tudo o que chega do banco (perfil.js: os textos do cliente não trocam de palavra)
let chegou = null;
export const aoReceber = (f) => { chegou = f; };
const passa = (f) => async (...a) => { const r = await f(...a); try { chegou?.(r); } catch { /* quem ouve não derruba a leitura */ } return r; };
export const comEspera = (api0) => { const api = Object.fromEntries(Object.entries(api0).map(([k, f]) => [k, typeof f === 'function' ? passa(f) : f])); return { ...Object.fromEntries(Object.entries(api).map(([k, f]) => [k, (...a) => espera(f(...a))])), quieto: api }; };

const SINC = ['clientes', 'itens', 'saldos', 'pedidos', 'lancamentos', 'tarefas', 'caixas'];
const chaveDe = { saldos: (x) => x.item_id + x.unidade_id }, idDe = (t) => chaveDe[t] || ((x) => x.id);
const ord = { clientes: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'), itens: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'), pedidos: (a, b) => (a.criado < b.criado ? 1 : -1), lancamentos: (a, b) => (a.vencimento < b.vencimento ? -1 : 1), tarefas: (a, b) => (a.prazo < b.prazo ? -1 : 1), caixas: (a, b) => (a.aberto_em < b.aberto_em ? 1 : -1) };
export function junta(t, novas) { if (!novas?.length) return false; const k = idDe(t), m = new Map(S.D[t].map((x) => [k(x), x])); novas.forEach((x) => m.set(k(x), x)); S.D[t] = [...m.values()]; if (ord[t]) S.D[t].sort(ord[t]); return true; }
// listas pequenas (equipamentos, fornecedores, compras, modelos, ausências, mural): vêm juntas, numa viagem só
export const EXTRAS = ['equipamentos', 'fornecedores', 'compras', 'modelos', 'ausencias', 'mural', 'banco'];
const retrato = () => JSON.stringify(EXTRAS.map((k) => S.D[k] || []));
export async function lerExtras(api = S.api) { const x = await api.rpc('extras', { p_espaco: S.espaco }), a = retrato(); EXTRAS.forEach((k) => { S.D[k] = x?.[k] || []; }); return retrato() !== a; }
let puxando = null;
// pergunta ao banco só o que mudou desde a última vez. Devolve se algo mudou.
export function novidades(quieto) {
  if (puxando) return puxando.then(() => novidades(quieto)); const api = quieto ? S.api.quieto : S.api;
  puxando = (async () => {
    const n = await api.rpc('novidades', { p_espaco: S.espaco, p_desde: S.desde }); let mudou = false; for (const t of SINC) if (junta(t, n[t]) && n[t].some((x) => x.atualizado == null || x.atualizado > S.visto)) mudou = true;
    const some = {}; (n.apagados || []).forEach(([t, id]) => { (some[t] ||= new Set()).add(id); }); for (const t in some) { const l = S.D[t]?.filter((x) => !some[t].has(x.id)); if (l && l.length !== S.D[t].length) { S.D[t] = l; mudou = true; } }
    if (S.ctx.cargo === 'tecnico' || S.ctx.so_meus) { const l = await api.listar('pedidos', filtros().pedidos); if (l.length !== S.D.pedidos.length) mudou = true; S.D.pedidos = l; } // o que saiu do nome dele some
    S.visto = n.agora; S.desde = new Date(new Date(n.agora) - 10000).toISOString(); return mudou;
  })().finally(() => { puxando = null; }); return puxando;
}
export async function carregar(...ts) {
  if (ts.some((t) => t === 'extras' || EXTRAS.includes(t))) { await lerExtras(); ts = ts.filter((t) => t !== 'extras' && !EXTRAS.includes(t)); if (!ts.length) return; }
  const f = filtros(), tudo = !ts.length; if (tudo) ts = Object.keys(f); if (ts.some((t) => SINC.includes(t)) && !tudo) { await novidades(); ts = ts.filter((t) => !SINC.includes(t)); }
  await Promise.all(ts.map(async (t) => { S.D[t] = t === 'perfis' ? await S.api.listar(t) : ['fixos', 'lancamentos'].includes(t) && !pode('financeiro') ? [] : await S.api.listar(t, f[t]); }));
  if (!S.unidade || !S.D.unidades.some((u) => u.id === S.unidade && u.ativa)) { let g = null; try { g = localStorage.getItem('anshar-unidade:' + S.espaco); } catch { /* sem armazenamento */ } S.unidade = (S.D.unidades.find((u) => u.id === g && u.ativa) || S.D.unidades.find((u) => u.ativa) || {}).id; }
}
export async function abrirEmpresa() {
  const a = await S.api.rpc('abrir', { p_espaco: S.espaco }); S.ctx = a.ctx; S.cfg = a.cfg || {}; S.semValor = S.ctx.cargo === 'tecnico' && (await S.api.rpc('dd_sem_valor', { p_espaco: S.espaco }).catch(() => false)) === true; S.visto = a.agora; S.desde = new Date(new Date(a.agora) - 10000).toISOString(); S.plano = null; S.recados = []; await Promise.all([carregar(), carregar('perfis'), lerExtras()]);
}
// pedido antigo, que não está na memória: busca e guarda
export async function acharPedido(id) { if (!por('pedidos', id) && /^[0-9a-f-]{36}$/.test(id)) junta('pedidos', await S.api.listar('pedidos', { eq: { id } })); return por('pedidos', id); }
export const encerrados = (f = {}) => S.api.rpc('encerrados', { p_espaco: S.espaco, p_unidade: S.unidade, p_texto: f.texto || null, p_de: f.de || null, p_ate: f.ate || null, p_quem: f.quem || null, p_pular: f.pular || 0 });
export const lerResumo = async (api = S.api) => { S.resumo = Object.fromEntries((await api.rpc('resumo_clientes', { p_espaco: S.espaco })).map((x) => [x.id, x])); };
export const lerPlano = async () => { if (pode('admin') && !S.plano) S.plano = await S.api.quieto.rpc('meu_plano', { p_espaco: S.espaco }) || {}; return S.plano; };
// últimos recados e acontecimentos dos pedidos que a pessoa enxerga
export const lerRecados = async () => { S.recados = await S.api.quieto.listar('notas', { ordem: [['criado', 'desc']], limite: 40 }); };
export const lerContexto = async (api = S.api) => { S.ctx = await api.rpc('contexto', { p_espaco: S.espaco }); };
export const salvarConfig = async (p) => { S.cfg = await S.api.alterar('config', S.espaco, p); };

// índices: acham na hora, mesmo com milhares de cadastros. Valem enquanto a lista for a mesma.
const IX = new WeakMap(); const indice = (l, k) => { let m = IX.get(l); if (!m || m.n !== l.length) { m = new Map(l.map((x) => [k(x), x])); m.n = l.length; IX.set(l, m); } return m; };
export const por = (t, id) => (id && S.D[t] ? indice(S.D[t], (x) => x.id).get(id) : undefined);
export const pessoa = (id) => (S.ctx.equipe || []).find((x) => x.id === id);
export const nomePessoa = (id) => pessoa(id)?.nome || 'Sem responsável';
export const saldo = (item, unidade = S.unidade) => Number(indice(S.D.saldos, chaveDe.saldos).get(item + unidade)?.qtd || 0);
const perfil = (id) => (id ? (S.D.perfis || []).find((x) => x.usuario === id) : null);
export const funcaoDe = (id) => perfil(id)?.funcao || CARGOS[pessoa(id)?.cargo] || '';
// foto da pessoa; sem foto, as iniciais
export const avatar = (id, cls = '') => { const f = perfil(id)?.foto, n = (pessoa(id)?.nome || '').trim().split(/\s+/); return `<span class="av ${cls}" aria-hidden="true">${f ? `<img src="${esc(f)}" alt="">` : id && n[0] ? esc((n[0][0] + (n.length > 1 ? n.at(-1)[0] : '')).toUpperCase()) : '?'}</span>`; };
export const caixaAberto = (u = S.unidade) => S.D.caixas.find((c) => !c.fechado_em && c.unidade_id === u);
export const falta = (p) => Math.max(0, Number(p.total) - Number(p.pago));
export const linkOrcamento = (p) => new URL(`orcamento.html?o=${p.token}`, location.href).href;

// venda rápida sem internet: fica guardada neste aparelho e sobe sozinha. O "ref" impede venda em dobro.
const chave = () => 'anshar-fila:' + S.espaco;
export const fila = () => { try { return JSON.parse(localStorage.getItem(chave()) || '[]'); } catch { return []; } };
const grava = (f) => localStorage.setItem(chave(), JSON.stringify(f));
export async function vender(pedido, pagamentos) {
  const a = { p_espaco: S.espaco, p: { ...pedido, ref: novoId(), unidade_id: S.unidade }, p_pagamentos: pagamentos };
  try { return { id: await S.api.rpc('vender', a) }; } catch (e) { if (!e.rede) throw e; grava([...fila(), { a, quando: new Date().toISOString() }]); return { guardada: true }; }
}
let subindo = false;
export async function subirFila() {
  if (subindo || !fila().length || navigator.onLine === false) return 0; subindo = true; let n = 0;
  try { for (const v of fila()) { if (v.motivo) continue; try { await S.api.rpc('g8_vender_fila', v.a); grava(fila().filter((x) => x.a.p.ref !== v.a.p.ref)); n++; } catch (e) { if (e.rede) break; grava(fila().map((x) => (x.a.p.ref === v.a.p.ref ? { ...x, motivo: e.message } : x))); } } } finally { subindo = false; }
  return n;
}
export const tentarFila = () => { grava(fila().map(({ motivo, ...x }) => x)); return subirFila(); };
export const tirarFila = (ref) => grava(fila().filter((x) => x.a.p.ref !== ref));
export const falha = (e) => toast(amigavel(e), 'erro');
