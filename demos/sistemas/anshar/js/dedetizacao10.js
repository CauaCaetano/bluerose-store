// Anshar · dedetização, parte 10 (banco/55-dedetizacao10.sql): aviso de preparo, responsável técnico por link, plaquinha com QR, croqui do dia,
// acerto do aplicador, comissão no retorno em garantia e aviso de documento vencendo. Sem item de menu: tudo entra em tela que já existe.
import { esc, ico, brl, dataBR, horaBR, hoje, plural, janela, confirma, toast, zap, campoNum } from './util.js';
import { S, por, pode } from './ponte.js';
import { desenhar } from './app.js';
import { papel } from './extra.js';
import { ramo } from './perfil.js';
import { DO_RAMO, MANTER } from './perfil-regras.js';
import { PRAGAS } from './certificado-folha.js';
import { PREPARO, mensagemPreparo, textoDocumento, contaAcerto, frasedeAcerto, plaquinhasHTML, croquiHTML } from './dedetizacao10-regras.js';

const doc = typeof document !== 'undefined';
DO_RAMO['dedet-ponto'] = 'dedetizacao';
if (MANTER.dedetizacao && !MANTER.dedetizacao.includes('dedet-ponto')) MANTER.dedetizacao.push('dedet-ponto');
const css = () => { if (doc && !document.querySelector('link[href="dedetizacao10.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="dedetizacao10.css">'); };
const rpc = (n, a) => S.api.rpc(n, a);
const dd = () => ramo() === 'dedetizacao';
const escritorio = () => S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));

// leituras guardadas: busca uma vez e redesenha
const M = new Map();
function pega(k, busca, depois = () => desenhar(true)) {
  const c = `${S.espaco}:${k}`; if (M.has(c)) return M.get(c);
  M.set(c, undefined); busca().then((r) => { M.set(c, r); depois(); }).catch((e) => { M.set(c, { erro: e.message }); depois(); });
  return undefined;
}
const esquece = (...ks) => { for (const c of [...M.keys()]) if (ks.some((k) => c.startsWith(`${S.espaco}:${k}`))) M.delete(c); };
const ok = (v) => v && !v.erro;
const bt = (acao, rotulo, extra = '', cls = 'bt') => `<button type="button" class="${cls}" data-d10="${acao}" ${extra}>${rotulo}</button>`;

// ================================================================ 1 · aviso de preparo
function avisar(visita, textos) {
  if (!visita.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
  janela({ titulo: 'Aviso de preparo', botao: 'Abrir no WhatsApp', corpo: `<label>Mensagem<textarea name="m" rows="7" required maxlength="1500">${esc(mensagemPreparo(visita, textos, S.cfg.nome))}</textarea></label><p class="dica">Você envia pelo WhatsApp. A aplicação fica marcada como avisada.</p>`,
    async envia(d) { zap(visita.telefone, d.m); if (S.ctx.grava) await rpc('dedet10_avisado', { p_pedido: visita.pedido_id }); esquece('prep', 'de:'); desenhar(true); } });
}
function mudarTextos(meus) {
  const chaves = [...new Set(['', ...PRAGAS, ...Object.keys(meus)])], de = (k) => meus[k] ?? PREPARO[k] ?? '';
  janela({ titulo: 'Textos de preparo', botao: 'Salvar texto', corpo: `<label>Praga ou serviço<input name="chave" list="d10-ch" maxlength="80" placeholder="Em branco vale para os outros"><datalist id="d10-ch">${chaves.filter(Boolean).map((k) => `<option value="${esc(k)}">`).join('')}</datalist></label><label>O que o cliente precisa fazer<textarea name="texto" rows="5" maxlength="700">${esc(de(''))}</textarea></label><p class="dica">Apague o texto e salve para voltar ao texto pronto.</p>`,
    aoAbrir: (j) => { const c = j.querySelector('[name=chave]'); c.onchange = () => { j.querySelector('[name=texto]').value = de(c.value.trim()); }; },
    async envia(d) { await rpc('dedet10_texto', { p_espaco: S.espaco, p_chave: d.chave, p_texto: d.texto }); toast('Texto salvo'); esquece('prep', 'de:'); desenhar(true); } });
}
// lista de amanhã, no Hoje
export function hoje10D() {
  if (!dd()) return ''; css();
  const d = pega('prep', () => rpc('dedet10_preparo', { p_espaco: S.espaco })); if (!ok(d) || !d.lista.length) return '';
  const falta = d.lista.filter((x) => !x.avisado_em).length;
  return `<section class="bloco"><h2>Preparo de amanhã <span>${d.lista.length}</span></h2><p class="dica">${falta ? plural(falta, 'cliente ainda sem aviso', 'clientes ainda sem aviso') : 'Todos avisados.'}</p><ul class="d10-lista">${d.lista.map((x) => `<li><span><a href="#/pedido/${esc(x.pedido_id)}">${esc(x.cliente || `Aplicação ${x.numero}`)}</a><small>${horaBR(x.quando)}${x.avisado_em ? ' · avisado' : ''}</small></span>${bt('prep', x.avisado_em ? 'Avisar de novo' : 'Avisar preparo', `data-id="${esc(x.pedido_id)}"`, x.avisado_em ? 'link' : 'bt bt-mini')}</li>`).join('')}</ul>${S.ctx.grava && escritorio() ? bt('textos', 'Mudar os textos', '', 'link') : ''}</section>`;
}
// na folha da aplicação: preparo antes, link do responsável técnico depois
export function bloco10D(P) {
  if (!dd() || !P?.id || ['orcamento', 'cancelado'].includes(P.etapa)) return ''; css();
  if (['fila', 'fazendo'].includes(P.etapa)) {
    const d = pega(`de:${P.id}`, () => rpc('dedet10_preparo_de', { p_pedido: P.id })); if (!ok(d)) return '';
    return `<div class="d10-bloco"><div class="d10-bts">${bt('prepP', `${ico('zap')}Avisar preparo`, `data-id="${esc(P.id)}"`)}${d.visita.avisado_em ? `<small>Avisado em ${dataBR(d.visita.avisado_em)}</small>` : ''}</div></div>`;
  }
  if (!S.cfg.dd_exige_rt) return '';
  const e = pega(`rt:${P.id}`, () => rpc('dedet10_rt_estado', { p_pedido: P.id })); if (!ok(e)) return '';
  const l = e.link, estado = !l ? '' : l.usado_em ? `${l.acao === 'aprovou' ? 'Aprovado' : 'Devolvido'} pelo link por ${l.nome} em ${dataBR(l.usado_em)}.` : l.venceu ? 'O link enviado venceu.' : `Link enviado, vale até ${dataBR(l.expira)}.`;
  return !e.pode && !estado ? '' : `<div class="d10-bloco">${estado ? `<p><small>${esc(estado)}</small></p>` : ''}${e.pode ? `<div class="d10-bts">${bt('rtLink', 'Mandar link ao responsável técnico', `data-id="${esc(P.id)}"`)}</div>` : ''}</div>`;
}

// ================================================================ 2 · link do responsável técnico
async function mandarLink(pedido) {
  const r = await rpc('dedet10_rt_link', { p_pedido: pedido }), url = new URL(`certificado.html#rt=${r.token}`, location.href).href;
  esquece('rt:');
  janela({ titulo: `Link para ${r.rt}`, botao: 'Abrir no WhatsApp', corpo: `<label>Link<input class="d10-link" name="url" readonly value="${esc(url)}"></label><p class="dica">Abre no celular, sem conta. Vale 7 dias e só uma vez. Um link novo cancela este.</p>${bt('copia', 'Copiar link')}`,
    async envia() { zap('', `Olá! Aqui é da ${S.cfg.nome}. Confira a aplicação por este link: ${url}`); } });
  desenhar(true);
}

// ================================================================ 3 · plaquinhas e ponto lido
async function imprimirPontos(cliente, etiqueta) {
  const d = await rpc('dedet_pontos_cliente', { p_cliente: cliente }), pts = d.pontos.filter((p) => p.ativo);
  if (!pts.length) throw new Error('Este cliente não tem pontos ativos.');
  css(); papel(plaquinhasHTML(pts, { cliente: por('clientes', cliente)?.nome || '', empresa: S.cfg.nome, base: location.href, etiqueta }));
}
const SIT = [['intacta', 'Intacta'], ['consumida', 'Consumida'], ['danificada', 'Danificada'], ['trocada', 'Trocada']];
let ponto = '';
const pontoT = {
  entra({ q }) { css(); ponto = q.get('p') || ''; esquece('pt:'); },
  render() {
    const d = pega(`pt:${ponto}`, () => rpc('dedet10_ponto', { p_ponto: ponto }));
    if (!d) return '<p class="nada">Abrindo o ponto…</p>';
    if (d.erro) return `<p class="vazio">${esc(d.erro)}</p>`;
    const a = d.aplicacao, mexe = a && S.ctx.grava && pode('mover');
    return `<header class="cab"><div><h1>Ponto ${esc(d.codigo)}</h1><p>${esc(d.setor)} · ${esc(d.cliente)}${d.obs ? ` · ${esc(d.obs)}` : ''}</p></div></header>
      ${!d.ativo ? '<p class="vazio">Este ponto está fora de uso.</p>' : !a ? '<p class="vazio">Não há aplicação de hoje para este cliente no seu nome. Abra a aplicação e marque o ponto por lá.</p>' : `<p>Aplicação nº ${esc(a.numero)}. ${mexe ? 'Toque na situação do ponto.' : ''}</p>${mexe ? `<div class="d10-toques">${SIT.map(([k, n]) => bt('sit', n, `data-s="${k}" aria-pressed="${a.situacao === k}"`)).join('')}</div>` : ''}<p><a class="bt" href="#/pedido/${esc(a.pedido_id)}">Abrir a aplicação</a></p>`}`;
  },
};

// ================================================================ 4 · croqui do dia
async function verCroqui(pedido) {
  const d = await rpc('dedet10_croqui', { p_pedido: pedido }); css();
  janela({ titulo: `Croqui de ${dataBR(d.dia)}`, largo: true, botao: 'Imprimir', corpo: croquiHTML(d), async envia() { papel(`<article class="folha"><h1>${esc(S.cfg.nome)}</h1><h2>Croqui de ${dataBR(d.dia)}</h2>${croquiHTML(d)}</article>`); } });
}

// ================================================================ 6 · acerto do aplicador (na tela Recebido na porta)
function acertar(dados, pessoa) {
  const p = dados.pessoas.find((x) => x.pessoa === pessoa), din = Number(p?.dinheiro || 0);
  janela({ titulo: p ? `Acerto de ${p.nome}` : 'Acerto do aplicador', botao: 'Fechar acerto', corpo: `${p ? '' : `<label>Pessoa<select name="pessoa" required><option value="">Escolher</option>${dados.equipe.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join('')}</select></label>`}
    <p>Recebeu em dinheiro dos clientes: <b>${brl(din)}</b></p>
    <div class="dois"><label>Troco que levou<input name="troco" inputmode="decimal" maxlength="12"></label><label>Gastou<input name="gasto" inputmode="decimal" maxlength="12"></label></div>
    <label>Com o quê <small>se gastou</small><input name="motivo" maxlength="160"></label><p data-conta aria-live="polite"></p>
    <label>Quanto entregou <small>em branco: o valor certo</small><input name="devolveu" inputmode="decimal" maxlength="12"></label><p class="dica">O troco saiu da gaveta e volta para ela: não lance à parte. O gasto sai do caixa.</p>`,
    aoAbrir: (j) => { const pinta = () => { j.querySelector('[data-conta]').innerHTML = `<b>${frasedeAcerto(contaAcerto(j.querySelector('[name=troco]').value, din, j.querySelector('[name=gasto]').value))}</b>`; }; j.querySelectorAll('input').forEach((i) => i.addEventListener('input', pinta)); pinta(); },
    async envia(d) { const r = await rpc('dedet10_acerto', { p_espaco: S.espaco, p: { ...d, pessoa: pessoa || d.pessoa, dia: dados.dia } }); toast(r.sem_caixa ? 'Acerto fechado. O caixa não estava aberto: o gasto ficou só no financeiro.' : 'Acerto fechado'); esquece('acerto'); desenhar(true); } });
}
function secaoAcerto(d) {
  return `<section class="bloco d10-sec" data-d10s="acerto"><h2>Acerto do dia</h2>${d.pessoas.length ? `<ul class="d10-lista">${d.pessoas.map((p) => `<li><span><b>${esc(p.nome)}</b><small>${brl(p.dinheiro)} em dinheiro</small></span>${S.ctx.grava ? bt('acerto', 'Acertar', `data-id="${esc(p.pessoa)}"`, 'bt bt-mini') : ''}</li>`).join('')}</ul>` : '<p class="dica">Ninguém com dinheiro de cliente para acertar hoje.</p>'}
    ${d.feitos.length ? `<ul class="d10-lista">${d.feitos.map((x) => `<li><span><b>${esc(x.nome)}: ${brl(x.devolvido)} entregue</b><small>troco ${brl(x.troco)}, recebeu ${brl(x.recebido)}, gastou ${brl(x.gasto)}${x.motivo ? ` (${esc(x.motivo)})` : ''}${Number(x.devolvido) !== Number(x.devolver) ? `. Diferença de ${brl(Math.abs(x.devolver - x.devolvido))} ${Number(x.devolvido) < Number(x.devolver) ? 'faltando' : 'sobrando'}` : ''}</small></span>${S.ctx.grava ? bt('acertoNao', 'Desfazer', `data-id="${esc(x.id)}"`, 'link') : ''}</li>`).join('')}</ul>` : ''}
    ${S.ctx.grava ? bt('acerto', 'Acertar outra pessoa (só troco ou gasto)', 'data-id=""', 'link') : ''}</section>`;
}

// ================================================================ 7 · comissão no retorno em garantia (junto de "Quando liberar")
function secaoRegra(r) {
  return `<section class="bloco d10-sec" data-d10s="regra"><h2>Retorno em garantia</h2><label class="caixinha"><input type="checkbox" data-d10r="ligada" ${r.ligada ? 'checked' : ''}><span>Usar regra própria<small>Vale para os retornos sem cobrança concluídos daqui em diante.</small></span></label>
    ${r.ligada ? `<label>Quem voltou ganha (R$) <small>0 não ganha nada</small><input data-d10r="voltou_valor" inputmode="decimal" maxlength="9" value="${campoNum(r.voltou_valor) || '0'}"></label><label class="caixinha"><input type="checkbox" data-d10r="perde" ${r.perde ? 'checked' : ''}><span>Quem fez o primeiro serviço perde a comissão dele</span></label>` : ''}</section>`;
}

// ================================================================ o que entra nas telas que já existem
function decora() {
  if (!S.ctx || !dd()) return;
  const t = document.getElementById('tela'); if (!t) return; const h = location.hash;
  if (h.startsWith('#/dedet-rt')) t.querySelectorAll('[data-d9="rtOk"]:not([data-d10ok])').forEach((b) => { css(); b.dataset.d10ok = '1'; b.parentElement.insertAdjacentHTML('beforeend', bt('rtLink', 'Mandar link', `data-id="${esc(b.dataset.id)}"`)); });
  if (h.startsWith('#/dedet-pontos')) {
    const cli = new URLSearchParams(h.split('?')[1]).get('cliente'), cx = t.querySelector('.pilha');
    if (cli && cx && !cx.querySelector('[data-d10]') && !t.textContent.includes('Nenhum ponto cadastrado para este cliente')) { css(); cx.insertAdjacentHTML('beforeend', bt('placas', 'Imprimir plaquinhas (A4)', `data-id="${esc(cli)}"`) + bt('etiquetas', 'Imprimir etiquetas', `data-id="${esc(cli)}"`)); }
    t.querySelectorAll('[data-a="pRel"]:not([data-d10ok])').forEach((b) => { b.dataset.d10ok = '1'; b.insertAdjacentHTML('afterend', bt('croqui', 'Croqui do dia', `data-id="${esc(b.dataset.id)}"`, 'link')); });
  }
  if (h.startsWith('#/dedet-recebidos') && pode('receber') && t.querySelector('header') && !t.querySelector('[data-d10s="acerto"]')) {
    const d = pega('acerto', () => rpc('dedet10_acertos', { p_espaco: S.espaco }), decora); if (ok(d)) { css(); t.insertAdjacentHTML('beforeend', secaoAcerto(d)); }
  }
  if (h.startsWith('#/dedet-docs')) t.querySelectorAll('[data-d9="docMuda"]:not([data-d10ok])').forEach((b) => {
    const d = pega('docs', () => rpc('rf_docs', { p_espaco: S.espaco }), decora); if (!ok(d)) return;
    b.dataset.d10ok = '1'; const x = d.lista.find((y) => y.id === b.dataset.id);
    if (x && ['vencido', 'vencendo'].includes(x.situacao)) b.insertAdjacentHTML('beforebegin', bt('docZap', 'Avisar cliente', `data-id="${esc(x.id)}"`, 'link'));
  });
  const g = t.querySelector('[data-g9gar]');
  if (g && !t.querySelector('[data-d10s="regra"]')) { const r = pega('regra', () => rpc('dedet10_regra', { p_espaco: S.espaco }), decora); if (ok(r)) { css(); g.closest('section').insertAdjacentHTML('afterend', secaoRegra(r)); } }
}

const AC = {
  async prep(b) { const d = M.get(`${S.espaco}:prep`); avisar(d.lista.find((x) => x.pedido_id === b.dataset.id), d.textos); },
  async prepP(b) { const d = M.get(`${S.espaco}:de:${b.dataset.id}`); avisar(d.visita, d.textos); },
  textos: () => mudarTextos(M.get(`${S.espaco}:prep`)?.textos || {}),
  rtLink: (b) => mandarLink(b.dataset.id),
  async copia(b) { const i = b.closest('form').querySelector('[name=url]'); i.select(); await navigator.clipboard.writeText(i.value); toast('Link copiado'); },
  placas: (b) => imprimirPontos(b.dataset.id, false),
  etiquetas: (b) => imprimirPontos(b.dataset.id, true),
  async sit(b) { const d = M.get(`${S.espaco}:pt:${ponto}`); await rpc('dedet_pontos_marcar', { p_pedido: d.aplicacao.pedido_id, p: { marcas: [{ ponto_id: d.id, situacao: b.dataset.s }] } }); toast(`Ponto ${d.codigo} marcado`); esquece('pt:'); desenhar(true); },
  croqui: (b) => verCroqui(b.dataset.id),
  acerto: (b) => acertar(M.get(`${S.espaco}:acerto`), b.dataset.id),
  async acertoNao(b) { if (!(await confirma('Desfazer o acerto', 'O gasto é estornado. O que os clientes pagaram continua recebido.', 'Desfazer'))) return; await rpc('dedet10_acerto_desfazer', { p_id: b.dataset.id }); esquece('acerto'); desenhar(true); },
  docZap(b) {
    const x = M.get(`${S.espaco}:docs`).lista.find((y) => y.id === b.dataset.id), c = por('clientes', x.cliente_id);
    if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
    zap(c.telefone, textoDocumento({ cliente: c.nome, empresa: S.cfg.nome, titulo: x.titulo, vence: x.vence, hoje: hoje() }));
  },
};
if (doc) {
  document.addEventListener('click', async (e) => {
    const b = e.target.closest?.('[data-d10]'); if (!b || !AC[b.dataset.d10]) return; e.preventDefault(); try { await AC[b.dataset.d10](b); } catch (x) { toast(x.message, 'erro'); }
  });
  document.addEventListener('change', async (e) => {
    const t = e.target; if (!t.matches?.('[data-d10r]')) return;
    const r = { ...M.get(`${S.espaco}:regra`), [t.dataset.d10r]: t.type === 'checkbox' ? t.checked : t.value };
    try { await rpc('dedet10_regra_salvar', { p_espaco: S.espaco, p: { ligada: r.ligada, perde: r.perde, voltou_valor: String(r.voltou_valor).replace('.', ',') } }); toast('Regra salva'); } catch (x) { toast(x.message, 'erro'); }
    esquece('regra'); desenhar(true);
  });
  // outra tela: lê de novo; a mesma tela redesenhada: põe o trecho de volta
  if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { if (S.ctx) esquece('prep', 'de:', 'rt:', 'acerto', 'docs', 'regra'); });
  if (typeof MutationObserver !== 'undefined') {
    let marcado = false; const liga = () => new MutationObserver(() => { if (marcado) return; marcado = true; setTimeout(() => { marcado = false; decora(); }); }).observe(document.body, { childList: true, subtree: true });
    if (document.body) liga(); else document.addEventListener('DOMContentLoaded', liga);
  }
}

export const rotas = { 'dedet-ponto': ['Ponto de isca', 'local', pontoT] }, menu = [];
export const financeiro = { rotas: {}, menu: [] }, estoque = { rotas: {}, menu: [] }, admin = { rotas: {}, menu: [] };

// ================================================================ demonstração (só no ramo dedetização)
export async function demo(api, { ESPACO, db }) {
  if ((await db.query('select ramo from ans_perfil where espaco = $1', [ESPACO])).rows[0]?.ramo !== 'dedetizacao') return;
  try {
    const d = await api.rpc('dedet10_preparo', { p_espaco: ESPACO });
    if (d.lista.length > 1) await api.rpc('dedet10_avisado', { p_pedido: d.lista[0].pedido_id });
  } catch (e) { console.warn('exemplo da dedetização (parte 10):', e.message); }
}
