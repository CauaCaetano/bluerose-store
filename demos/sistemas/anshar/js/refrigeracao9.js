// Anshar · refrigeração parte 9 (50-refrigeracao9.sql):
// - Na OS: anotar o problema do aparelho (vira pendência) e, se quiser, marcar as esperas do atendimento.
// - Telas: problemas nos aparelhos (#/rf-pendencias) e pacote do PMOC por cliente (#/rf-pacote).
// - Ficha e leitura de etiqueta: onde o aparelho fica e busca por cliente e ambiente.
// Contas sem tela em refrigeracao9-regras.js. Quem confere tudo é o banco.
import { esc, ico, hoje, dataBR, horaBR, plural, janela, toast, zap, encolhe, confirma, novoId } from './util.js';
import { S, por, pode, carregar } from './ponte.js';
import { papel } from './extra.js';
import { desenhar, ir } from './app.js';
import { ramo } from './perfil.js';
import { DO_RAMO, MANTER } from './perfil-regras.js';
import { pmocHTML, relatorioHTML, bloqueioPmoc, periodoRel, PERIODOS_REL } from './refrigeracao-regras.js';
import { nomeDoc, SIT_DOC } from './refrigeracao7-regras.js';
import { GRAVIDADES, SITUACOES_P, emAberto, gravidade, haDias, pendHTML, textoPacote, minTxt, acharAparelhos } from './refrigeracao9-regras.js';

const NAVEGA = typeof document !== 'undefined';
if (NAVEGA && !document.querySelector('link[href$="refrigeracao9.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="refrigeracao9.css">');
Object.assign(DO_RAMO, { 'rf-pendencias': 'refrigeracao', 'rf-pacote': 'refrigeracao' });
if (MANTER.refrigeracao) for (const r of ['rf-pendencias', 'rf-pacote']) if (!MANTER.refrigeracao.includes(r)) MANTER.refrigeracao.push(r);

const eRefri = () => ramo() === 'refrigeracao';
const rpc = (n, a) => S.api.rpc(n, a);
const quieto = (n, a) => (S.api.quieto || S.api).rpc(n, a);
const vertudo = () => S.ctx.cargo !== 'tecnico' && !S.ctx.so_meus && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const cab = (t, sub, dir = '') => `<header class="cab"><div><h1>${t}</h1><p>${sub}</p></div><div class="cab-dir">${dir}</div></header>`;
const opcoes = (l, v, vazio) => `${vazio ? `<option value="">${esc(vazio)}</option>` : ''}${l.map(([k, n]) => `<option value="${esc(k)}" ${String(k) === String(v ?? '') ? 'selected' : ''}>${esc(n)}</option>`).join('')}`;

// dados que chegam depois do desenho
const G = new Map();
function ler(k, f) {
  const chave = `${S.espaco}|${k}`, x = G.get(chave);
  if (x && (x.d === undefined || Date.now() - x.t < 15000)) return x;
  const n = x || { d: undefined, erro: '' }; n.t = Date.now(); G.set(chave, n);
  f().then((d) => { const mudou = JSON.stringify(d) !== JSON.stringify(n.d); n.d = d; n.erro = ''; if (mudou) desenhar(true); }).catch((e) => { if (n.d === undefined) { n.d = null; n.erro = e.message; desenhar(true); } });
  return n;
}
const relê = (p) => { for (const k of [...G.keys()]) if (k.split('|')[1].startsWith(p)) G.delete(k); desenhar(true); };

// ================================================================ fila sem internet: problema anotado e toques de tempo
const kF = () => 'anshar-rf9-fila:' + S.espaco;
const filaLer = () => { try { return JSON.parse(localStorage.getItem(kF()) || '[]'); } catch { return []; } };
const filaGrava = (l) => { try { localStorage.setItem(kF(), JSON.stringify(l)); return true; } catch { return false; } };
async function mandar(fn, args) { // devolve true quando ficou guardado para subir depois
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { const e = new Error('Sem internet'); e.rede = true; throw e; }
    await rpc(fn, args); return false;
  } catch (e) {
    if (!e.rede) throw e;
    if (!filaGrava([...filaLer(), { id: novoId(), eu: S.ctx.eu, fn, args }])) throw new Error('Sem internet e sem espaço para guardar. Tente sem a foto.');
    return true;
  }
}
export async function subirRf9() {
  if (!S.api || !S.espaco || !S.ctx?.eu || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0;
  let n = 0;
  for (const op of filaLer().filter((x) => x.eu === S.ctx.eu)) {
    try { await rpc(op.fn, op.args); n++; } catch (e) { if (e.rede) break; toast(`Um registro guardado sem internet não entrou: ${e.message}`, 'erro'); }
    filaGrava(filaLer().filter((x) => x.id !== op.id));
  }
  if (n) { G.clear(); desenhar(true); }
  return n;
}
if (typeof window !== 'undefined') window.addEventListener('online', () => { subirRf9().catch(() => {}); });

// "Estou a caminho": começa a contar o deslocamento (só o do responsável; o banco confere). Nunca atrapalha o WhatsApp
export function marcaCaminho(p) {
  if (!eRefri() || p?.responsavel !== S.ctx.eu) return;
  mandar('rf_tempo_marcar', { p_pedido: p.id, p_tipo: 'caminho', p_em: new Date().toISOString(), p_ref: novoId() }).then(() => relê('tempo:')).catch(() => {});
}

// ================================================================ na OS: problema no aparelho e tempo do atendimento
const doCliente = (cid) => (S.D.equipamentos || []).filter((e) => e.cliente_id === cid && !e.desativado);
const ESPERAS = { caminho: 'A caminho', espera_cliente: 'Esperando o cliente', espera_material: 'Esperando material' };
const etqSit = (x) => `<span class="etq ${x.situacao === 'resolvida' ? 'e-concluido' : x.situacao === 'aberta' ? 'serv-atr' : 'serv-vence'}">${SITUACOES_P[x.situacao]}</span>`;

export function blocoRf9(P) {
  if (!eRefri() || !P?.id || !P.cliente_id || ['orcamento', 'cancelado'].includes(P.etapa)) return '';
  if (filaLer().length) subirRf9().catch(() => {});
  const l = [], aps = doCliente(P.cliente_id);
  if (aps.length) {
    const d = ler(`pend:c:${P.cliente_id}`, () => quieto('rf_pendencias', { p_espaco: S.espaco, p_cliente: P.cliente_id })).d, ab = (d?.lista || []).filter(emAberto);
    const fila = filaLer().filter((x) => x.fn === 'rf_pend_salvar' && x.args.p_pedido === P.id).length;
    const anota = S.ctx.grava && pode('mover') && P.etapa !== 'concluido';
    if (anota || ab.length) l.push(`<section class="bloco"><h2>Problemas nos aparelhos${ab.length ? ` <span>${ab.length}</span>` : ''}</h2>${ab.length ? `<ul class="curta">${ab.slice(0, 5).map((x) => `<li><span><b>${esc(x.aparelho)}</b><small>${esc(x.descricao)} · ${SITUACOES_P[x.situacao]}, ${haDias(x)}</small></span></li>`).join('')}</ul><p><a href="#/rf-pendencias">Ver a lista</a></p>` : ''}${fila ? `<p class="dica">${plural(fila, 'problema esperando', 'problemas esperando')} internet.</p>` : ''}${anota ? '<button class="bt bt-cheio" data-a="rf9Anota">Anotar um problema</button>' : ''}</section>`);
  }
  const t = ler(`tempo:${P.id}`, () => quieto('rf_tempo_pedido', { p_pedido: P.id })).d;
  if (t && (t.marca || t.deslocamento || t.espera_cliente || t.espera_material)) {
    const ab = t.aberto, total = [t.deslocamento ? `deslocamento ${minTxt(t.deslocamento)}` : '', t.espera_cliente ? `espera do cliente ${minTxt(t.espera_cliente)}` : '', t.espera_material ? `espera de material ${minTxt(t.espera_material)}` : '', t.execucao ? `execução ${minTxt(t.execucao)}` : ''].filter(Boolean);
    l.push(`<details class="bloco" ${ab && ab.tipo !== 'caminho' ? 'open' : ''}><summary><b>Tempo deste atendimento</b> <small>opcional</small></summary>${ab ? `<p>${ESPERAS[ab.tipo]} desde ${horaBR(ab.ini)}.</p>` : ''}${total.length ? `<p class="dica">${total.join(' · ')}</p>` : ''}${t.marca ? `<div class="rf9-bts">${ab && ab.tipo !== 'caminho' ? '<button class="bt bt-pri" data-a="rf9Tempo" data-t="volta">Voltei a trabalhar</button>' : '<button class="bt bt-mini" data-a="rf9Tempo" data-t="espera_cliente">Esperando o cliente</button><button class="bt bt-mini" data-a="rf9Tempo" data-t="espera_material">Esperando material</button>'}</div>` : ''}</details>`);
  }
  return l.join('');
}

export function anotarProblema(P) {
  const aps = doCliente(P.cliente_id);
  const atual = aps.find((a) => a.nome.toLowerCase() === String(P.objeto || '').toLowerCase()) || (aps.length === 1 ? aps[0] : null);
  const ref = novoId();
  janela({ titulo: 'Anotar um problema no aparelho', botao: 'Anotar o problema', corpo: `<label>Aparelho<select name="aparelho" required>${opcoes(aps.map((a) => [a.id, a.nome]), atual?.id, 'Escolha')}</select></label>
    <label>O que é<textarea name="descricao" rows="3" required maxlength="500" placeholder="Ex.: capacitor estufado, o compressor não parte"></textarea></label>
    <label>Gravidade<select name="gravidade">${opcoes(GRAVIDADES, 'media')}</select></label>
    <label class="bt poe-foto">${ico('foto')}Tirar foto (se quiser)<input type="file" accept="image/*" capture="environment" data-rf9foto class="so-leitor"></label><p class="dica" data-rf9nome aria-live="polite">O escritório recebe na lista de problemas e faz o orçamento.</p>`,
  aoAbrir(d) { d.querySelector('[data-rf9foto]').addEventListener('change', (e) => { if (e.target.files.length) d.querySelector('[data-rf9nome]').textContent = 'Foto escolhida.'; }); },
  async envia(d, f) {
    const x = f.querySelector('[data-rf9foto]')?.files[0];
    const p = { ref, aparelho: d.aparelho, descricao: d.descricao, gravidade: d.gravidade, quando: new Date().toISOString(), ...(x ? { foto: await encolhe(x, 1280, 390000), mini: await encolhe(x, 180, 15500, true) } : {}) };
    const guardou = await mandar('rf_pend_salvar', { p_pedido: P.id, p });
    toast(guardou ? 'Guardado sem internet: sobe quando a internet voltar' : 'Problema anotado'); relê('pend:');
  } });
}
export const acoesRf9 = (P) => ({
  rf9Anota: () => anotarProblema(P()),
  async rf9Tempo(b) {
    const guardou = await mandar('rf_tempo_marcar', { p_pedido: P().id, p_tipo: b.dataset.t, p_em: new Date().toISOString(), p_ref: novoId() });
    toast(guardou ? 'Guardado sem internet' : b.dataset.t === 'volta' ? 'Espera encerrada' : 'Espera marcada. Toque em "Voltei a trabalhar" quando acabar'); relê('tempo:');
  },
});

// ================================================================ tempos na tela de produtividade (operacao8)
export function temposRf9(ini, fim) {
  if (!eRefri()) return '';
  const l = ler(`res:${ini}:${fim}`, () => quieto('rf_tempos_resumo', { p_espaco: S.espaco, p_ini: ini, p_fim: fim })).d;
  if (!l?.length) return '';
  return `<section class="bloco-p"><h2>Tempo na rua, separado</h2><div class="rola"><table class="tab"><thead><tr><th>Pessoa</th><th class="d">Deslocamento</th><th class="d">Esperando o cliente</th><th class="d">Esperando material</th><th class="d">Execução</th></tr></thead><tbody>${l.map((p) => `<tr><td>${esc(p.nome || '')}</td><td class="d">${minTxt(p.deslocamento)}</td><td class="d">${minTxt(p.espera_cliente)}</td><td class="d">${minTxt(p.espera_material)}</td><td class="d">${minTxt(p.execucao)}</td></tr>`).join('')}</tbody></table></div><p class="dica">Conta só o que foi marcado no celular. Execução e esperas fazem parte das horas trabalhadas; o deslocamento é à parte.</p></section>`;
}

// ================================================================ problemas em aberto (#/rf-pendencias)
let filtro = 'abertas';
const lerTodas = () => ler('pend:todas', () => rpc('rf_pendencias', { p_espaco: S.espaco }));
const telaPend = {
  entra() { relêSemDesenhar('pend:'); },
  render() {
    const x = lerTodas(), d = x.d, t = cab('Problemas nos aparelhos', 'O que os técnicos encontraram, há quantos dias está parado e o orçamento de cada um.');
    if (!d) return t + (x.erro ? `<p class="erro">${esc(x.erro)}</p>` : '<p class="nada">Buscando…</p>');
    const ab = d.lista.filter(emAberto).sort((a, b) => b.dias - a.dias), fim = d.lista.filter((y) => !emAberto(y)), l = filtro === 'abertas' ? ab : fim;
    const bts = (y) => {
      const b = [];
      if (y.tem_foto) b.push(`<button class="link" data-a="rf9Foto" data-id="${esc(y.id)}">Ver a foto</button>`);
      if (y.orcamento_id) b.push(`<a class="link" href="#/pedido/${esc(y.orcamento_id)}">Orçamento ${esc(y.orcamento_numero)}</a>`);
      if (y.situacao === 'aberta' && d.orca) b.push(`<button class="bt bt-mini bt-pri" data-a="rf9Orca" data-id="${esc(y.id)}">Fazer orçamento</button>`);
      if (emAberto(y) && d.resolve) b.push(`<button class="bt bt-mini" data-a="rf9Fecha" data-c="resolvida" data-id="${esc(y.id)}">Já foi resolvido</button>`);
      if (emAberto(y) && d.orca) b.push(`<button class="link" data-a="rf9Fecha" data-c="recusada" data-id="${esc(y.id)}">Cliente recusou</button>`);
      if (!emAberto(y) && d.orca) b.push(`<button class="link" data-a="rf9Fecha" data-c="reaberta" data-id="${esc(y.id)}">Reabrir</button>`);
      return b.join('');
    };
    return `${t}<div class="troca" role="group" aria-label="Quais mostrar">${[['abertas', `Em aberto ${ab.length}`], ['fim', `Encerrados ${fim.length}`]].map(([k, n]) => `<button type="button" data-a="rf9Filtro" data-f="${k}" aria-pressed="${filtro === k}">${n}</button>`).join('')}</div>
    ${l.length ? `<ul class="rf9-lista">${l.map((y) => `<li><div class="rf9-bts">${etqSit(y)}<span class="${y.gravidade === 'alta' ? 'rf9-urg' : 'dica'}">${gravidade(y.gravidade)}</span><span class="dica">${haDias(y)}</span></div><b><a href="#/cliente/${esc(y.cliente_id)}">${esc(y.cliente)}</a> · ${esc(y.aparelho)}</b><span>${esc(y.descricao)}</span><small>${esc([y.onde, `anotado por ${y.por || 'alguém'} em ${dataBR(y.em)}`, y.numero && `pedido ${y.numero}`, y.obs].filter(Boolean).join(' · '))}</small><div class="rf9-bts">${bts(y)}</div></li>`).join('')}</ul>` : `<p class="vazio">${filtro === 'abertas' ? 'Nenhum problema em aberto. O técnico anota pela OS da visita, em "Anotar um problema".' : 'Nada encerrado ainda.'}</p>`}`;
  },
  acoes: {
    rf9Filtro(b) { filtro = b.dataset.f; desenhar(true); },
    async rf9Foto(b) { const f = await rpc('rf_pend_foto', { p_id: b.dataset.id }); janela({ titulo: 'Foto do problema', largo: true, botao: '', corpo: `<img class="rf9-foto" src="${esc(f)}" alt="Foto do problema">` }); },
    async rf9Orca(b) { const r = await rpc('rf_pend_orcar', { p_id: b.dataset.id }); await carregar('pedidos'); relêSemDesenhar('pend:'); toast(`Orçamento ${r.numero} aberto. Ponha os itens e o preço`); ir('#/pedido/' + r.pedido); },
    async rf9Fecha(b) {
      const como = b.dataset.c;
      if (como === 'recusada' && !(await confirma('O cliente recusou?', 'O problema sai da lista de abertos e continua no histórico.', 'Marcar como recusado'))) return;
      await rpc('rf_pend_fechar', { p_id: b.dataset.id, p_como: como }); toast(como === 'resolvida' ? 'Marcado como resolvido' : como === 'recusada' ? 'Marcado como recusado' : 'Reaberto'); relê('pend:');
    },
  },
};
function relêSemDesenhar(p) { for (const k of [...G.keys()]) if (k.split('|')[1].startsWith(p)) G.delete(k); }

// ================================================================ pacote do PMOC por cliente (#/rf-pacote)
const PC = { cliente: '', per: 'passado', de: '', ate: '', html: '', montando: false, erro: '' };
const clientesPacote = () => { const com = new Set([...(S.D.contratos || []).map((k) => k.cliente_id), ...(S.D.equipamentos || []).map((e) => e.cliente_id)]); return (S.D.clientes || []).filter((c) => com.has(c.id)).sort((a, b) => a.nome.localeCompare(b.nome)); };
const contratosDe = (cid, de, ate) => { const l = (S.D.contratos || []).filter((k) => k.cliente_id === cid && k.inicio <= ate && (!k.fim || k.fim >= de) && (k.situacao !== 'cancelado')); const pm = l.filter((k) => /pmoc/i.test(k.titulo || '') || k.equipamentos?.length); return pm.length ? pm : l; };

export async function montarPacote(cid, de, ate) {
  const c = por('clientes', cid), contratos = contratosDe(cid, de, ate);
  const [docs, pend] = await Promise.all([rpc('rf_docs', { p_espaco: S.espaco, p_cliente: cid }), rpc('rf_pendencias', { p_espaco: S.espaco, p_cliente: cid })]);
  const partes = [];
  for (const k of contratos) {
    const [plano, rel, assin, rt, pk] = await Promise.all([rpc('pmoc_completo', { p_contrato: k.id }), rpc('rf_relatorio', { p_contrato: k.id, p_de: de, p_ate: ate }),
      rpc('rf_assinaturas', { p_contrato: k.id, p_de: de, p_ate: ate }).catch(() => []), rpc('rf_rt', { p_contrato: k.id }).catch(() => null), rpc('rf_pendencias', { p_espaco: S.espaco, p_contrato: k.id })]);
    partes.push(pmocHTML(plano, { previa: !!bloqueioPmoc(plano) }), relatorioHTML({ ...rel, assinaturas: assin, rt, pend: pk.lista }, { gerado: hoje() }));
  }
  const e = S.cfg, abertas = pend.lista.filter(emAberto).length;
  const tabDocs = docs.lista.length ? `<table class="pm-tab"><thead><tr><th>Documento</th><th>Número</th><th>Vence em</th><th>Situação</th></tr></thead><tbody>${docs.lista.map((x) => `<tr><td>${esc(x.titulo)}<br><small>${esc(nomeDoc(x.tipo))}</small></td><td>${esc(x.numero || '')}</td><td>${x.vence ? dataBR(x.vence) : ''}</td><td>${esc(SIT_DOC[x.situacao] || '')}</td></tr>`).join('')}</tbody></table>` : '<p>Nenhum documento cadastrado para este cliente.</p>';
  const capa = `<article class="pmoc-folha"><header class="pm-topo"><div>${e.logo ? `<img class="logo-emp" src="${esc(e.logo)}" alt="">` : ''}<h1>${esc(e.nome || '')}</h1><p>${esc([e.documento, e.endereco, e.telefone].filter(Boolean).join(', '))}</p></div><p class="num">Pacote do PMOC<b>${dataBR(de)} a ${dataBR(ate)}</b></p></header>
    <h2 class="pm-tit">${esc(c?.nome || '')}</h2><p class="pm-lei">${esc([c?.documento, c?.endereco].filter(Boolean).join('. '))}</p>
    <section><h3>O que vai neste documento</h3><p>${contratos.length ? contratos.map((k) => `Contrato ${esc(k.numero)}, ${esc(k.titulo)}: plano com responsável técnico e ART, e as visitas do período aparelho por aparelho.`).join('<br>') : 'Este cliente não tem contrato no período: vão os documentos e os problemas anotados.'}<br>${plural(abertas, 'problema em aberto', 'problemas em aberto')} nos aparelhos.</p></section>
    <section><h3>Documentos e vencimentos</h3>${tabDocs}</section>${contratos.length ? '' : pendHTML(pend.lista, de, ate)}</article>`;
  return `<div class="rf9-pac">${capa}${partes.join('')}</div>`;
}
const zeraPacote = () => { PC.html = ''; PC.erro = ''; };
const telaPac = {
  entra() { zeraPacote(); if (!PC.de) Object.assign(PC, periodoRel(PC.per, hoje())); },
  render() {
    const t = cab('Pacote do PMOC', 'Plano, ART, visitas, aparelhos, problemas e documentos de um cliente num documento só.', '<a class="bt" href="#/pmoc">PMOC</a>');
    if (!vertudo()) return `${t}<p class="vazio">Esta tela é do escritório.</p>`;
    const l = clientesPacote(), c = por('clientes', PC.cliente);
    if (!l.length) return `${t}<p class="vazio">Nenhum cliente com aparelho ou contrato. Cadastre o contrato em Contratos.</p>`;
    return `${t}<section class="bloco-p"><form data-f="rf9Monta"><label>Cliente<select name="cliente" required data-rf9cli>${opcoes(l.map((x) => [x.id, x.nome]), PC.cliente, 'Escolha')}</select></label>
      <div class="rf-chips" role="group" aria-label="Período">${PERIODOS_REL.map(([k, n]) => `<button type="button" class="rf-chip" data-a="rf9Per" data-v="${k}" aria-pressed="${PC.per === k}">${n}</button>`).join('')}</div>
      <div class="dois"><label>De<input type="date" name="de" value="${esc(PC.de)}" required></label><label>Até<input type="date" name="ate" value="${esc(PC.ate)}" required></label></div>
      <button class="bt bt-pri" ${PC.montando ? 'disabled' : ''}>${PC.montando ? 'Montando…' : 'Montar o pacote'}</button></form>${PC.erro ? `<p class="erro" role="alert">${esc(PC.erro)}</p>` : ''}</section>
    ${PC.html ? `<section class="bloco-p"><div class="rf9-bts"><button class="bt bt-pri" data-a="rf9Papel">${ico('imprimir')}Imprimir ou salvar em PDF</button>${c?.telefone ? `<button class="bt" data-a="rf9Zap">${ico('zap')}Abrir o WhatsApp</button>` : ''}</div>${c?.telefone ? '<p class="dica">No WhatsApp: salve o PDF primeiro e anexe na conversa que vai abrir.</p>' : ''}<div class="rf-previa" data-sem-termos>${PC.html}</div></section>` : ''}`;
  },
  depois(t) { const s = t?.querySelector?.('[data-rf9cli]'); if (s) s.onchange = () => { PC.cliente = s.value; zeraPacote(); desenhar(true); }; },
  envia: { async rf9Monta(f) {
    if (!f.cliente) throw new Error('Escolha o cliente.');
    if (!f.de || !f.ate || f.ate < f.de) throw new Error('Confira o período.');
    if (f.de !== PC.de || f.ate !== PC.ate) PC.per = '';
    Object.assign(PC, { cliente: f.cliente, de: f.de, ate: f.ate, montando: true, html: '', erro: '' }); desenhar(true);
    try { PC.html = await montarPacote(f.cliente, f.de, f.ate); } catch (e) { PC.erro = e.message; }
    PC.montando = false; desenhar(true);
  } },
  acoes: {
    rf9Per(b) { PC.per = b.dataset.v; Object.assign(PC, periodoRel(PC.per, hoje())); zeraPacote(); desenhar(true); },
    rf9Papel: () => papel(PC.html),
    rf9Zap() { const c = por('clientes', PC.cliente); zap(c.telefone, textoPacote({ cliente: c.nome, empresa: S.cfg.nome, de: PC.de, ate: PC.ate })); },
  },
};

// ================================================================ onde o aparelho fica e busca sem etiqueta (usados em refrigeracao6.js)
export function editarOnde(a, depois) {
  const x = a.extra || {};
  janela({ titulo: `Onde fica: ${a.nome}`, botao: 'Salvar', corpo: `<div class="dois"><label>Andar<input name="andar" maxlength="30" value="${esc(x.andar || '')}" placeholder="Ex.: 2º andar"></label><label>Ambiente ou cômodo<input name="ambiente" maxlength="60" value="${esc(x.local || '')}" placeholder="Ex.: Sala de reunião"></label></div>`,
    async envia(d) { await rpc('rf_onde_salvar', { p_equipamento: a.id, p_andar: d.andar, p_ambiente: d.ambiente }); await carregar('equipamentos').catch(() => {}); toast('Salvo'); await depois?.(); } });
}
const BU = { cliente: '', texto: '' };
const achados = () => {
  // o técnico procura só nos clientes que estão na agenda dele
  const meus = vertudo() ? null : new Set((S.D.pedidos || []).filter((p) => p.responsavel === S.ctx.eu && ['fila', 'fazendo', 'pronto'].includes(p.etapa)).map((p) => p.cliente_id));
  return acharAparelhos((S.D.equipamentos || []).filter((e) => !meus || meus.has(e.cliente_id)), BU.cliente, BU.texto);
};
const listaAchados = () => {
  const l = achados();
  return l.length ? `<ul class="curta">${l.slice(0, 40).map((e) => `<li><a href="#/rf-aparelhos/${esc(e.id)}"><b>${esc(e.nome)}</b><small>${esc([!BU.cliente && por('clientes', e.cliente_id)?.nome, e.extra?.andar, e.extra?.local, e.extra?.etiqueta].filter(Boolean).join(' · '))}</small></a></li>`).join('')}</ul>` : `<p class="nada">${BU.cliente || BU.texto ? 'Nenhum aparelho encontrado.' : 'Escolha o cliente ou escreva o ambiente.'}</p>`;
};
export function buscaAparelho() {
  if (!eRefri()) return '';
  const com = new Set((S.D.equipamentos || []).map((e) => e.cliente_id)), l = (S.D.clientes || []).filter((c) => com.has(c.id)).sort((a, b) => a.nome.localeCompare(b.nome));
  return `<section class="bloco-p rf9-busca"><h2>Sem etiqueta? Procure pelo lugar</h2><div class="dois"><label>Cliente<select data-rf9b="cliente">${opcoes(l.map((c) => [c.id, c.nome]), BU.cliente, 'Todos')}</select></label><label>Andar, ambiente ou cômodo<input data-rf9b="texto" maxlength="60" value="${esc(BU.texto)}" placeholder="Ex.: sala de espera"></label></div><div data-rf9res>${listaAchados()}</div><p class="dica">Na ficha do aparelho dá para imprimir a etiqueta de novo.</p></section>`;
}
export function ligaBusca(t) {
  t?.querySelectorAll?.('[data-rf9b]').forEach((el) => { el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => { BU[el.dataset.rf9b] = el.value; const r = t.querySelector('[data-rf9res]'); if (r) r.innerHTML = listaAchados(); }); });
}

export const rotas = { 'rf-pendencias': ['Problemas nos aparelhos', 'urgente', telaPend], 'rf-pacote': ['Pacote do PMOC', 'pedidos', telaPac] };
export const menu = [['rf-pendencias', 'Problemas nos aparelhos', 'urgente']];
export const financeiro = { rotas: {}, menu: [] }, estoque = { rotas: {}, menu: [] }, admin = { rotas: {}, menu: [] };

// ---------------------------------------------------------------- dados de exemplo (?ramo=refrigeracao)
export async function demo(api, { ESPACO, db }) {
  if (new URLSearchParams(location.search).get('ramo') !== 'refrigeracao') return;
  const sql = (q, a = []) => db.query(q, a);
  const vs = (await sql("select id, cliente_id, responsavel, contrato_id, chegou_em, concluido_em, agendado from ans_pedidos where espaco = $1 and contrato_id is not null and etapa = 'concluido' and responsavel is not null order by concluido_em desc limit 2", [ESPACO])).rows;
  const v = vs[0]; if (!v) return;
  const aps = (await sql('select id from ans_equipamentos where cliente_id = $1 and desativado is null order by nome limit 3', [v.cliente_id])).rows;
  const casos = [['Capacitor do ventilador estufado. O aparelho demora a partir.', 'alta', 9], ['Dreno entupindo de novo: pinga dentro da sala.', 'media', 16], ['Controle remoto com a tampa quebrada.', 'baixa', 30]];
  const ids = [];
  for (const [i, [descricao, grav, dias]] of casos.entries()) {
    if (!aps[i]) break;
    ids.push((await sql('insert into ans_rf_pendencias (espaco, cliente_id, equipamento_id, pedido_id, descricao, gravidade, por, em) values ($1,$2,$3,$4,$5,$6,$7, now() - $8 * interval \'1 day\') returning id', [ESPACO, v.cliente_id, aps[i].id, v.id, descricao, grav, v.responsavel, dias])).rows[0].id);
  }
  if (ids[1]) await api.rpc('rf_pend_orcar', { p_id: ids[1] }).catch((e) => console.warn('orçamento do exemplo não entrou:', e.message));
  if (ids[2]) await api.rpc('rf_pend_fechar', { p_id: ids[2], p_como: 'resolvida', p_obs: 'Trocada na visita seguinte' }).catch(() => {});
  // tempos marcados nas visitas feitas: saída para o cliente e uma espera
  for (const [i, p] of vs.entries()) {
    await sql("update ans_pedidos set chegou_em = coalesce(chegou_em, agendado), saiu_em = coalesce(saiu_em, agendado + interval '2 hours') where id = $1", [p.id]);
    await sql(`insert into ans_rf_tempos (espaco, pedido_id, usuario, tipo, ini, fim) select espaco, id, responsavel, 'caminho', chegou_em - $2 * interval '1 minute', chegou_em from ans_pedidos where id = $1`, [p.id, i ? 40 : 25]);
    await sql(`insert into ans_rf_tempos (espaco, pedido_id, usuario, tipo, ini, fim) select espaco, id, responsavel, $2, chegou_em + interval '5 minutes', chegou_em + interval '23 minutes' from ans_pedidos where id = $1`, [p.id, i ? 'espera_material' : 'espera_cliente']);
  }
}
