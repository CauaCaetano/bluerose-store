// Anshar · dedetização, parte 5 (banco/34-dedetizacao5.sql). Pedido dos juízes (dono de dedetizadora, aplicadores, casas e restaurantes):
// assinatura de quem recebeu o serviço no celular (sem internet também) e no certificado; pontos de isca e armadilha por setor com a situação de cada um
// em toques; recebido na porta pelo aplicador (sem ver o preço) que o dono confere; aplicação parcial; estoque mínimo; histórico por endereço e
// relatório consolidado de cliente com várias unidades. Tudo o que o celular faz sem internet fica guardado aqui e sobe sozinho, antes de pedir o certificado.
import { esc, $, ico, brl, dataBR, dataCurta, horaBR, hoje, maisDias, plural, janela, toast, zap, num, novoId, confirma, qtdBR, diaDe, paraCampo } from './util.js';
import { S, por, pode, carregar, nomePessoa } from './ponte.js';
import { assinar, folhaP, papel } from './extra.js';
import { desenhar, ir } from './app.js';
import { ler as lerLocal, gravar as gravarLocal, fora } from './campo.js';
import { SITUACOES, TIPOS_PONTO, pontosSetorHTML, linkCertificado, AMBIENTES } from './certificado-folha.js';

const css = () => { if (!document.querySelector('link[href="dedetizacao.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="dedetizacao.css">'); };
const grava = () => S.ctx.grava;
const vertudo = () => S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const cadastra = () => grava() && vertudo();
const recebe = () => grava() && pode('receber');
const DD = () => S.perfilD?.dedet || {};
const FORMAS5 = [['dinheiro', 'Dinheiro'], ['pix', 'Pix'], ['debito', 'Cartão de débito'], ['credito', 'Cartão de crédito']];
const forma5 = (k) => (FORMAS5.find(([x]) => x === k) || [k, k])[1];
const SIT = Object.fromEntries(SITUACOES); const TOQUE = ['consumida', 'intacta', 'danificada', 'trocada'];
const ehRede = (e) => e?.rede || fora() || /failed to fetch|network|internet/i.test(e?.message || '');
const n3 = (v) => qtdBR(Math.round(Number(v) * 1000) / 1000);

// ---------------------------------------------------------------- fila deste aparelho (assinatura, pontos, recebido, parcial): sobe na ordem
const K5 = () => `dedet5-fila:${S.espaco}`, KV = (id) => `dedet5-v:${S.espaco}:${id}`;
let F5 = null, ligada = false;
const fila5 = async () => (F5 ??= (await lerLocal(K5())) || []);
export const pendentes5 = (id) => (F5 || []).filter((x) => x.pedido === id && x.eu === S.ctx?.eu);
async function manda(fn, args, pedido) {
  const q = (await fila5()).filter((x) => x.eu === S.ctx.eu);
  if (!fora() && !q.length) { try { const r = await S.api.rpc(fn, args); return { ok: true, r }; } catch (e) { if (!ehRede(e)) throw e; } }
  F5 = F5.concat({ ref: novoId(), fn, args, pedido, quando: new Date().toISOString(), eu: S.ctx.eu }); await gravarLocal(K5(), F5); liga();
  if (!fora()) enviarFila5().catch(() => {});
  return { ok: false };
}
export async function enviarFila5() {
  const q = await fila5(); if (!q.length || fora()) return 0; let n = 0; const mexidos = new Set();
  for (const x of [...q]) {
    if (x.eu !== S.ctx?.eu) continue; // de outra pessoa neste aparelho: espera ela entrar de novo
    try { await S.api.rpc(x.fn, x.args); n++; mexidos.add(x.pedido); } catch (e) { if (ehRede(e)) break; toast(`Uma anotação da aplicação não foi aceita: ${e.message}`, 'erro'); }
    F5 = F5.filter((y) => y.ref !== x.ref); await gravarLocal(K5(), F5);
  }
  for (const id of mexidos) { VIS.delete(id); }
  if (n) desenhar(true);
  return n;
}
function liga() {
  if (ligada || typeof window === 'undefined') return; ligada = true;
  window.addEventListener('online', () => setTimeout(() => enviarFila5().catch(() => {}), 900));
  setInterval(() => { if (F5?.length) enviarFila5().catch(() => {}); }, 30000);
}

// ---------------------------------------------------------------- o que esta parte sabe de cada aplicação (guardado no aparelho)
const VIS = new Map();
export function lerVisita(id, depois = () => desenhar(true)) {
  if (VIS.has(id)) return VIS.get(id); VIS.set(id, undefined); fila5().catch(() => {}); liga();
  S.api.rpc('dedet_visita', { p_pedido: id }).then((r) => { gravarLocal(KV(id), r).catch(() => {}); return r; })
    .catch(async (e) => { const g = await lerLocal(KV(id)); if (g) return g; if (!ehRede(e) && !/não encontrada/i.test(e.message)) toast(e.message, 'erro'); return null; })
    .then((r) => { VIS.set(id, r || { pontos: [], recebidos: [] }); depois(); });
  return undefined;
}
// o que está guardado neste celular entra por cima do que veio do banco
function vis(id) {
  const b = VIS.get(id); if (!b) return b; const v = { ...b, execucao: { ...(b.execucao || {}) }, pontos: (b.pontos || []).map((x) => ({ ...x })), recebidos: [...(b.recebidos || [])] };
  for (const op of pendentes5(id)) {
    const a = op.args.p || {};
    if (op.fn === 'dedet_assinar') { if (a.tirar) Object.assign(v.execucao, { assinatura: null, assinou: null, assinou_em: null }); else Object.assign(v.execucao, { assinatura: a.imagem, assinou: a.nome, assinou_cargo: a.cargo, assinou_em: a.quando, espera: true }); }
    else if (op.fn === 'dedet_pontos_marcar') for (const m of a.marcas || []) { const p = v.pontos.find((x) => x.id === m.ponto_id); if (p) { p.situacao = m.situacao || null; p.espera = true; } }
    else if (op.fn === 'dedet_receber_porta') v.recebidos.push({ ref: a.ref, valor: num(a.valor), forma: a.forma, obs: a.obs, recebido_em: a.quando, situacao: 'conferir', espera: true });
    else if (op.fn === 'dedet_receber_desfaz') v.recebidos = v.recebidos.filter((r) => r.id !== op.args.p_id);
    else if (op.fn === 'dedet_parcial') Object.assign(v.execucao, { pendentes: (a.pendentes || []).map((x) => (typeof x === 'string' ? { nome: x } : x)), resto_quando: a.quando || null, espera: true });
  }
  return v;
}
const refaz = (id) => { const el = document.querySelector(`[data-d5="${CSS.escape(id)}"]`); if (el) el.innerHTML = miolo(id, por('pedidos', id), el.dataset.d5m === 'campo'); window.dispatchEvent(new CustomEvent('d5-refez', { detail: id })); };

// ---------------------------------------------------------------- tela Aplicação rápida (celular) e folha do pedido
// campo: a tela do aplicador (toques). Fora dela: resumo e o que o escritório faz (conferir, agendar a volta, relatório)
export function bloco5(P, { campo = false } = {}) {
  if (!P?.id) return ''; css(); const v = VIS.get(P.id); if (v === undefined) lerVisita(P.id);
  return `<div class="d5" data-d5="${esc(P.id)}" data-d5m="${campo ? 'campo' : 'folha'}">${miolo(P.id, P, campo)}</div>`;
}
function miolo(id, P, campo) {
  const v = vis(id); if (!v) return '<p class="nada">Abrindo assinatura, pontos e recebimentos…</p>';
  const ed = grava() && pode('mover') && P && P.etapa !== 'cancelado';
  return [blocoPontos(id, v, campo && ed), blocoParcial(id, P, v, campo && ed), blocoAssina(id, v, ed, campo), blocoReceb(id, P, v, campo && ed)].join('');
}

// pontos de isca e armadilha: um toque por ponto; "todos intactos" por setor
function blocoPontos(id, v, ed) {
  const l = v.pontos || []; if (!l.length) return ed && vertudo() ? '<p class="dica d5-sem">Este cliente não tem pontos de isca cadastrados. <a href="#/dedet-pontos">Cadastrar os pontos</a></p>' : '';
  const setores = [...new Set(l.map((x) => x.setor))], feitos = l.filter((x) => x.situacao).length;
  const cont = (k) => l.filter((x) => x.situacao === k).length;
  const resumo = `<p class="d5-res">${plural(feitos, 'ponto vistoriado', 'pontos vistoriados')} de ${l.length}${feitos ? `: ${SITUACOES.filter(([k]) => cont(k)).map(([k, t]) => `${cont(k)} ${t.toLowerCase()}`).join(', ')}` : ''}.${l.some((x) => x.espera) ? ' <span class="tarde">Esperando internet.</span>' : ''}</p>`;
  if (!ed) return `<section class="d5-bl"><h3 class="dd-sub">Pontos de isca e armadilha</h3>${resumo}${feitos ? `<button type="button" class="link" data-a="d5Rel" data-id="${esc(id)}">${ico('imprimir')}Relatório de pontos desta visita</button>` : ''}</section>`;
  return `<fieldset class="d5-pontos"><legend>Pontos de isca e armadilha</legend>${resumo}
    ${setores.map((s) => { const ps = l.filter((x) => x.setor === s), ok = ps.filter((x) => x.situacao).length; return `<details class="d5-setor" ${ok < ps.length ? 'open' : ''}><summary><b>${esc(s)}</b><span>${ok} de ${ps.length}</span></summary>
      <button type="button" class="bt bt-mini" data-a="d5Setor" data-id="${esc(id)}" data-setor="${esc(s)}">${ico('ok')}Todos os que faltam: intactos</button>
      <ul class="d5-pl">${ps.map((p) => `<li class="d5-pt${p.situacao ? ' feito' : ''}"><span class="d5-cod"><b>${esc(p.codigo)}</b><small>${esc(TIPOS_PONTO[p.tipo] || p.tipo)}${p.obs ? ` · ${esc(p.obs)}` : ''}</small></span>
        <span class="d5-sit" role="group" aria-label="Situação do ponto ${esc(p.codigo)}">${TOQUE.map((k) => `<button type="button" class="d5-tq d5-${k}" data-a="d5Pt" data-id="${esc(id)}" data-pt="${esc(p.id)}" data-s="${k}" aria-pressed="${p.situacao === k}">${SIT[k]}</button>`).join('')}</span></li>`).join('')}</ul></details>`; }).join('')}
    ${feitos ? `<button type="button" class="link" data-a="d5Rel" data-id="${esc(id)}">${ico('imprimir')}Relatório de pontos desta visita</button>` : ''}</fieldset>`;
}

// aplicação parcial: o que ficou para outra visita
function blocoParcial(id, P, v, ed) {
  const pe = v.execucao?.pendentes || [], resto = v.resto, de = v.resto_de;
  const aviso = pe.length ? `<p class="dd-aviso d5-parc" role="status"><b>Aplicação parcial.</b> Ficaram para outra visita: ${esc(pe.map((x) => x.nome).join(', '))}. O certificado cobre só o que foi feito.${resto ? ` Volta marcada: <a href="#/pedido/${esc(resto.id)}">aplicação nº ${esc(resto.numero)}</a>${resto.agendado ? `, ${dataBR(resto.agendado)} às ${horaBR(resto.agendado)}` : ''}.` : v.execucao?.resto_quando ? ` Sugestão de volta: ${dataBR(v.execucao.resto_quando)} às ${horaBR(v.execucao.resto_quando)}.` : ''}${v.execucao?.espera ? ' <span class="tarde">Esperando internet.</span>' : ''}</p>` : '';
  const deTxt = de ? `<p class="dica">Continuação da <a href="#/pedido/${esc(de.id)}">aplicação nº ${esc(de.numero)}</a>.</p>` : '';
  const agenda = pe.length && !resto && grava() && pode('vender') ? `<button type="button" class="bt bt-pri" data-a="d5Resto" data-id="${esc(id)}">${ico('agenda')}Agendar a volta</button>` : '';
  if (!ed) return pe.length || de ? `<section class="d5-bl">${aviso}${deTxt}${agenda}</section>` : '';
  if (pe.length) return `<section class="d5-bl">${aviso}${deTxt}<div class="pilha">${agenda}${resto ? '' : `<button type="button" class="link" data-a="d5ParcDesfaz" data-id="${esc(id)}">Desfazer: foi tudo feito</button>`}</div></section>`;
  return `${deTxt}<details class="d5-parcial"><summary>Ficou algum ambiente para outra visita?</summary><p class="dica">Marque o que não deu para fazer hoje. Ele sai do certificado desta aplicação e vai para a volta.</p><div class="d5-amb" data-d5amb></div>
    <div class="dois"><label>Volta (sugestão)<input type="date" data-d5dia value="${maisDias(hoje(), 1)}" min="${hoje()}"></label><label>Hora<input type="time" data-d5hora value="08:00"></label></div>
    <label>Por que ficou<input data-d5obs maxlength="300" placeholder="Ex.: cozinha em uso, cliente pediu outro dia"></label>
    <button type="button" class="bt" data-a="d5Parc" data-id="${esc(id)}">Marcar o que ficou</button>${grava() && pode('vender') ? '' : '<p class="dica">O escritório confirma a volta na agenda.</p>'}</details>`;
}
// os ambientes da aplicação (do formulário aberto) viram botões "fica para depois" quando a caixa abre
function ambientesAbertos(box) { const f = box.closest('#tela')?.querySelector('form[data-f=ddq]'); return f ? [...f.querySelectorAll('.dd-amb.on')].map((e) => ({ nome: e.dataset.amb, metodo: e.querySelector('[data-met]')?.value || null })) : []; }
if (typeof document !== 'undefined') document.addEventListener('toggle', (e) => {
  const d = e.target; if (!d.matches?.('.d5-parcial') || !d.open) return; const box = d.querySelector('[data-d5amb]'), l = ambientesAbertos(d);
  box.innerHTML = l.length ? l.map((a) => `<button type="button" class="dd-tg" data-d5fica="${esc(a.nome)}" data-met="${esc(a.metodo || '')}" aria-pressed="false">${esc(a.nome)}</button>`).join('') : '<p class="dica">Marque primeiro os ambientes da aplicação, lá em cima.</p>';
}, true);
if (typeof document !== 'undefined') document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-d5fica]'); if (b) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); });

// assinatura de quem recebeu o serviço
function blocoAssina(id, v, ed, campo) {
  const x = v.execucao || {};
  if (x.assinatura) return `<section class="d5-bl d5-assina"><h3 class="dd-sub">Assinatura de quem recebeu o serviço</h3><figure><img src="${esc(x.assinatura)}" alt="Assinatura de ${esc(x.assinou || '')}"><figcaption><b>${esc(x.assinou || '')}</b>${x.assinou_cargo ? ` (${esc(x.assinou_cargo)})` : ''}${x.assinou_em ? `, ${dataBR(x.assinou_em)} às ${horaBR(x.assinou_em)}` : ''}${x.espera ? ' · <span class="tarde">esperando internet</span>' : ''}</figcaption></figure>${ed && campo ? `<button type="button" class="link" data-a="d5Assina" data-id="${esc(id)}">Assinar de novo</button>` : ''}<p class="dica">Vai no certificado, ao lado do aplicador.</p></section>`;
  if (!ed) return '';
  return `<section class="d5-bl d5-assina"><h3 class="dd-sub">Assinatura de quem recebeu o serviço</h3><p class="dica">O cliente, o gerente ou o síndico assina com o dedo aqui no celular. Funciona sem internet. Sai no certificado.</p><button type="button" class="bt${campo ? ' bt-cheio' : ''}" data-a="d5Assina" data-id="${esc(id)}">${ico('ok')}Colher a assinatura</button></section>`;
}

// recebido na porta: o aplicador anota sem ver o preço; o escritório confere
function blocoReceb(id, P, v, ed) {
  const l = v.recebidos || [], tot = l.reduce((s, r) => s + Number(r.valor || 0), 0), conf = recebe();
  const lista = l.length ? `<ul class="curta d5-rl">${l.map((r) => `<li><span><b>${brl(r.valor)}</b> · ${esc(forma5(r.forma))}<small>${r.recebido_em ? `${dataCurta(r.recebido_em)} ${horaBR(r.recebido_em)}` : ''}${r.por ? ` · ${esc(r.por)}` : ''}${r.obs ? ` · ${esc(r.obs)}` : ''}</small></span><span class="d5-rs">${r.espera ? '<small class="tarde">esperando internet</small>' : r.situacao === 'conferido' ? '<small class="ok">conferido</small>' : r.situacao === 'nao_bateu' ? `<small class="tarde">não bateu${r.conferido_obs ? `: ${esc(r.conferido_obs)}` : ''}</small>` : '<small>a conferir</small>'}${conf && r.id && r.situacao === 'conferir' ? `<button type="button" class="bt bt-mini bt-pri" data-a="d5Confere" data-r="${esc(r.id)}" data-id="${esc(id)}">Bateu</button><button type="button" class="link" data-a="d5NaoBateu" data-r="${esc(r.id)}" data-id="${esc(id)}">Não bateu</button>` : ''}${ed && r.id && r.situacao !== 'conferido' && !r.espera ? `<button type="button" class="link perigo" data-a="d5Desfaz" data-r="${esc(r.id)}" data-id="${esc(id)}">Desfazer</button>` : ''}</span></li>`).join('')}</ul>${l.length > 1 ? `<p class="dica">Total anotado: <b>${brl(tot)}</b></p>` : ''}` : '';
  const falta = conf && v.falta != null ? `<p class="dica">${Number(v.falta) > 0 ? `Falta receber neste pedido: <b>${brl(v.falta)}</b>.` : 'O pedido já está pago.'}</p>` : '';
  if (!ed) return l.length ? `<section class="d5-bl"><h3 class="dd-sub">Recebido na porta</h3>${lista}${falta}</section>` : '';
  return `<fieldset class="d5-receb"><legend>Recebi do cliente</legend><p class="dica">Anote o que o cliente pagou aqui. O escritório confere e lança no caixa no seu nome.</p>
    <div class="d5-formas" role="group" aria-label="Como o cliente pagou">${FORMAS5.map(([k, t], i) => `<button type="button" class="dd-tg" data-d5forma="${k}" aria-pressed="${i === 1}">${t}</button>`).join('')}</div>
    <div class="dois"><label>Valor recebido (R$)<input data-d5valor inputmode="decimal" maxlength="12" placeholder="0,00"></label><label>Anotação<input data-d5nota maxlength="200" placeholder="Ex.: troco de R$ 10"></label></div>
    <button type="button" class="bt" data-a="d5Recebi" data-id="${esc(id)}">${ico('caixa')}Anotar recebimento</button>${lista}${falta}</fieldset>`;
}
if (typeof document !== 'undefined') document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-d5forma]'); if (!b) return; b.parentElement.querySelectorAll('[data-d5forma]').forEach((x) => x.setAttribute('aria-pressed', x === b)); });

// assinatura menor (cabe no certificado): 450 x 170, PNG
function reduz(src) { return new Promise((ok) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = 450; c.height = 170; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 450, 170); x.drawImage(i, 0, 0, 450, 170); let u = c.toDataURL('image/png'); if (u.length > 58000) u = c.toDataURL('image/jpeg', 0.75); ok(u); }; i.onerror = () => ok(src); i.src = src; }); }

// relatório de pontos de uma visita (folha para imprimir ou PDF)
export function relatorioPontosHTML({ empresa, cliente, numero, data, aplicador, lista = [] }) {
  const setores = [...new Set(lista.map((x) => x.setor))], cont = (l, k) => l.filter((x) => x.situacao === k).length, n = lista.length;
  const resumo = { total: n, setores: setores.map((s) => { const l = lista.filter((x) => x.setor === s); return { setor: s, total: l.length, ...Object.fromEntries(SITUACOES.map(([k]) => [k, cont(l, k)])) }; }), ...Object.fromEntries(SITUACOES.map(([k]) => [k, cont(lista, k)])) };
  return `<h2 class="d5-rt">Relatório de pontos de isca e armadilha</h2><p>${esc(cliente || '')} · aplicação nº ${esc(numero ?? '')} · ${dataBR(data)}${aplicador ? ` · aplicador: ${esc(aplicador)}` : ''}${empresa ? ` · ${esc(empresa)}` : ''}</p>
    ${pontosSetorHTML(resumo)}
    <table class="cert-prod"><thead><tr><th>Setor</th><th>Ponto</th><th>Tipo</th><th>Situação</th><th>Anotação</th></tr></thead><tbody>${lista.map((x) => `<tr><td data-r="Setor">${esc(x.setor)}</td><td data-r="Ponto">${esc(x.codigo)}</td><td data-r="Tipo">${esc(TIPOS_PONTO[x.tipo] || x.tipo)}</td><td data-r="Situação">${x.situacao ? esc(SIT[x.situacao]) : '<i>não vistoriado</i>'}</td><td data-r="Anotação">${esc(x.obs || '')}</td></tr>`).join('')}</tbody></table>
    <p class="dica">${cont(lista, 'consumida') ? `Iscas consumidas em ${plural(cont(lista, 'consumida'), 'ponto', 'pontos')}: sinal de atividade de roedores nesses setores.` : 'Nenhuma isca consumida nesta visita.'}</p>`;
}
async function imprimirPontos(id) {
  const P = por('pedidos', id), v = vis(id) || {}, l = (v.pontos || []).map((p) => ({ ...p, obs: p.nota || '' }));
  if (!l.some((x) => x.situacao)) throw new Error('Marque a situação dos pontos primeiro.');
  folhaP('Relatório de pontos', dataBR(P?.concluido_em || P?.agendado || hoje()), `<div class="d5-folha">${relatorioPontosHTML({ cliente: por('clientes', P?.cliente_id)?.nome, numero: P?.numero, data: P?.concluido_em || P?.agendado || hoje(), aplicador: P?.responsavel ? nomePessoa(P.responsavel) : '', lista: l })}</div>`);
}

// ações (folha do pedido e Aplicação rápida): b.dataset.id é o pedido
export const acoes5 = {
  async d5Pt(b) { const id = b.dataset.id, s = b.getAttribute('aria-pressed') === 'true' ? null : b.dataset.s; await manda('dedet_pontos_marcar', { p_pedido: id, p: { marcas: [{ ponto_id: b.dataset.pt, situacao: s }] } }, id).then((r) => { if (r.ok) { const p = VIS.get(id)?.pontos?.find((x) => x.id === b.dataset.pt); if (p) p.situacao = s; } }); refaz(id); },
  async d5Setor(b) {
    const id = b.dataset.id, v = vis(id), l = (v?.pontos || []).filter((x) => x.setor === b.dataset.setor && !x.situacao); if (!l.length) return toast('Todos os pontos deste setor já estão marcados.');
    const r = await manda('dedet_pontos_marcar', { p_pedido: id, p: { marcas: l.map((x) => ({ ponto_id: x.id, situacao: 'intacta' })) } }, id);
    if (r.ok) for (const x of l) { const p = VIS.get(id)?.pontos?.find((y) => y.id === x.id); if (p) p.situacao = 'intacta'; } refaz(id); toast(`${plural(l.length, 'ponto marcado', 'pontos marcados')} como intacto`);
  },
  d5Rel: (b) => imprimirPontos(b.dataset.id),
  d5Assina(b) {
    const id = b.dataset.id;
    assinar('Assinatura de quem recebeu o serviço', async (nome, foto) => {
      const img = await reduz(foto), quando = new Date().toISOString();
      const r = await manda('dedet_assinar', { p_pedido: id, p: { nome, imagem: img, quando } }, id);
      if (r.ok) { const v = VIS.get(id); if (v) v.execucao = { ...(v.execucao || {}), ...r.r }; }
      refaz(id); toast(r.ok ? 'Assinatura guardada. Vai no certificado.' : 'Sem internet: assinatura guardada neste celular. Sobe sozinha antes do certificado.');
    });
  },
  async d5Recebi(b) {
    const box = b.closest('.d5-receb'), id = b.dataset.id, forma = box.querySelector('[data-d5forma][aria-pressed=true]')?.dataset.d5forma, vi = box.querySelector('[data-d5valor]'), valor = num(vi.value);
    if (!forma) throw new Error('Escolha como o cliente pagou.'); if (!(valor > 0)) { vi.focus(); throw new Error('Escreva o valor que o cliente pagou.'); }
    if (!(await confirma('Anotar o recebimento?', `${brl(valor)} em ${forma5(forma).toLowerCase()}. O escritório confere e lança no caixa no seu nome.`, 'Anotar', false))) return;
    const p = { ref: novoId(), valor: String(valor), forma, obs: box.querySelector('[data-d5nota]').value.trim(), quando: new Date().toISOString() };
    const r = await manda('dedet_receber_porta', { p_pedido: id, p }, id); if (r.ok) VIS.get(id)?.recebidos?.push({ ...r.r, por: S.ctx.equipe?.find((g) => g.id === S.ctx.eu)?.nome });
    refaz(id); toast(r.ok ? 'Recebimento anotado para o escritório conferir' : 'Sem internet: recebimento guardado neste celular');
  },
  async d5Desfaz(b) { if (!(await confirma('Desfazer este recebimento?', 'Ele sai da lista do escritório.', 'Desfazer'))) return; const id = b.dataset.id; await S.api.rpc('dedet_receber_desfaz', { p_id: b.dataset.r }); VIS.delete(id); lerVisita(id, () => refaz(id)); toast('Recebimento desfeito'); },
  async d5Confere(b) { const id = b.dataset.id; await conferir(b.dataset.r, true); VIS.delete(id); lerVisita(id, () => refaz(id)); },
  d5NaoBateu(b) { const id = b.dataset.id; naoBateu(b.dataset.r, () => { VIS.delete(id); lerVisita(id, () => refaz(id)); }); },
  async d5Parc(b) {
    const d = b.closest('.d5-parcial'), id = b.dataset.id, l = [...d.querySelectorAll('[data-d5fica][aria-pressed=true]')].map((x) => ({ nome: x.dataset.d5fica, metodo: x.dataset.met || null }));
    if (!l.length) throw new Error('Toque nos ambientes que ficaram para depois.');
    const todos = ambientesAbertos(d); if (todos.length && l.length >= todos.length) throw new Error('Deixe pelo menos um ambiente como feito. Se nada foi feito, peça ao escritório para remarcar.');
    const dia = d.querySelector('[data-d5dia]').value, hora = d.querySelector('[data-d5hora]').value || '08:00', quando = dia ? new Date(`${dia}T${hora}:00`).toISOString() : null;
    // o formulário aberto perde os ambientes que ficaram (para o "Salvar" não devolver)
    const f = d.closest('#tela')?.querySelector('form[data-f=ddq]'); for (const a of l) { const el = f?.querySelector(`.dd-amb[data-amb="${CSS.escape(a.nome)}"]`); if (el?.classList.contains('on')) el.querySelector('[data-dd=amb]')?.click(); }
    const r = await manda('dedet_parcial', { p_pedido: id, p: { pendentes: l, quando, obs: d.querySelector('[data-d5obs]').value.trim() } }, id);
    VIS.delete(id); if (r.ok) lerVisita(id, () => refaz(id)); else { VIS.set(id, (await lerLocal(KV(id))) || { pontos: [], recebidos: [] }); refaz(id); }
    toast(r.ok ? (r.r?.resto_pedido ? 'Marcado. A volta já está na agenda.' : 'Marcado. O escritório agenda a volta.') : 'Sem internet: guardado neste celular.');
  },
  async d5ParcDesfaz(b) { const id = b.dataset.id; await manda('dedet_parcial', { p_pedido: id, p: { pendentes: [] } }, id); VIS.delete(id); lerVisita(id, () => desenhar(true)); toast('Desfeito: os ambientes voltaram para esta aplicação'); },
  d5Resto(b) { agendarResto(b.dataset.id); },
};
// pedido: o aplicador terminou com ambiente pendente; quem marca a agenda escolhe dia, hora e aplicador
function agendarResto(id) {
  const P = por('pedidos', id), v = vis(id) || {}, pe = v.execucao?.pendentes || [], q = v.execucao?.resto_quando;
  janela({ titulo: 'Agendar a volta', botao: 'Marcar na agenda', corpo: `<p>Ambientes que ficaram: <b>${esc(pe.map((x) => x.nome).join(', '))}</b>. A volta entra sem valor, com as mesmas pragas e produtos.</p>
    <div class="dois"><label>Dia<input type="date" name="dia" required value="${q ? diaDe(q) : maisDias(hoje(), 1)}"></label><label>Hora<input type="time" name="hora" value="${q ? horaBR(q) : '08:00'}"></label></div>
    <label>Aplicador<select name="resp"><option value="">O mesmo (${esc(P?.responsavel ? nomePessoa(P.responsavel) : 'sem aplicador')})</option>${S.ctx.equipe.filter((g) => g.cargo === 'tecnico' || (g.areas || []).includes('servicos')).map((g) => `<option value="${g.id}">${esc(g.nome)}</option>`).join('')}</select></label>`,
  async envia(d) { const n = await S.api.rpc('dedet_resto', { p_pedido: id, p_quando: new Date(`${d.dia}T${d.hora || '08:00'}:00`).toISOString(), p_responsavel: d.resp || null }); VIS.delete(id); await carregar('pedidos').catch(() => {}); desenhar(true); toast(`Volta marcada para ${dataBR(d.dia)}`); void n; } });
}
async function conferir(rid, ok) { await S.api.rpc('dedet_conferir', { p_id: rid, p_ok: ok }); await carregar('pedidos').catch(() => {}); toast('Conferido: o valor entrou no caixa no nome do aplicador'); }
function naoBateu(rid, depois) { janela({ titulo: 'O recebimento não bateu', botao: 'Anotar', corpo: '<label>O que não bateu<input name="obs" required minlength="3" maxlength="200" placeholder="Ex.: entregou R$ 150, anotou R$ 180"></label><p class="dica">Fica anotado para conversar com o aplicador. Nada entra no caixa.</p>', async envia(d) { await S.api.rpc('dedet_conferir', { p_id: rid, p_ok: false, p_obs: d.obs }); depois(); toast('Anotado'); } }); }

// antes de pedir o certificado: sobe a assinatura, os pontos e o parcial guardados aqui
export async function antesDoCertificado(id) { if (pendentes5(id).length && !fora()) await enviarFila5().catch(() => {}); }
// o formulário não manda de volta os ambientes que ficaram para depois
export const tiraPendentes = (id, x) => { const pe = new Set((vis(id)?.execucao?.pendentes || []).map((a) => a.nome)); return pe.size && Array.isArray(x?.ambientes) ? { ...x, ambientes: x.ambientes.filter((a) => !pe.has(a.nome)) } : x; };
// o certificado (no app) lê o extra da versão; prévia: o de agora
export async function extraCert(token, pedido) {
  try { if (token) return (await S.api.rpc('dedet_cert_extra', { p_token: token })) || {}; } catch { /* banco sem a parte 5 */ }
  if (pedido) { const v = vis(pedido) || (await S.api.rpc('dedet_visita', { p_pedido: pedido }).catch(() => null)); return v?.extra || {}; }
  return {};
}

// ---------------------------------------------------------------- 5 e 8. estoque mínimo e saldo dos lotes (na unidade de uso)
export const saldoProduto = (p, dia = hoje()) => (DD().lotes || []).filter((l) => l.produto_id === p.id && l.ativo && (!l.validade || l.validade >= dia) && l.saldo != null).reduce((s, l) => s + Math.max(0, Number(l.saldo)), 0);
export const temSaldoLote = (p) => (DD().lotes || []).some((l) => l.produto_id === p.id && l.saldo != null);
export const abaixoMinimo = () => (DD().produtos || []).filter((p) => p.ativo && Number(p.minimo) > 0 && temSaldoLote(p) && saldoProduto(p) <= Number(p.minimo));
// "980 ml (0,98 L)": a unidade de uso e, quando o produto baixa do estoque, a unidade da compra
export function qtdUso(q, p) {
  const it = p?.item_id && por('itens', p.item_id), f = Number(p?.fator) || 1;
  return `${n3(q)} ${p?.un_uso || ''}${it && f !== 1 ? ` (${n3(Number(q) / f)} ${it.unidade})` : ''}`.trim();
}
export function minimoTd(p, ed) {
  const tem = temSaldoLote(p), s = saldoProduto(p), m = Number(p.minimo) || 0, falta = m > 0 && tem && s <= m;
  return `<small class="${falta ? 'tarde' : ''}">${tem ? `nos lotes: ${esc(qtdUso(s, p))}` : 'sem quantidade nos lotes'}${m ? ` · mínimo ${esc(qtdUso(m, p))}` : ''}</small>${falta ? '<span class="etq d5-comprar">Comprar</span>' : ''}${ed ? `<button class="link" data-a="cMin" data-id="${esc(p.id)}">${m ? 'Mudar o mínimo' : 'Pôr estoque mínimo'}</button>` : ''}`;
}
export function editarMinimo(p, depois) {
  janela({ titulo: `Estoque mínimo: ${p.nome}`, botao: 'Salvar o mínimo', corpo: `<p>Hoje há ${esc(qtdUso(saldoProduto(p), p))} nos lotes em uso.</p><label>Avisar para comprar quando chegar a (${esc(p.un_uso)})<input name="m" inputmode="decimal" required autofocus value="${p.minimo != null ? esc(String(Number(p.minimo)).replace('.', ',')) : ''}" placeholder="Ex.: 500"></label><p class="dica">Abaixo disso o produto aparece em “Comprar” no início e nesta tela. 0 tira o aviso.</p>`,
    async envia(d) { const m = num(d.m); if (!(m >= 0)) throw new Error('Confira o mínimo.'); await S.api.rpc('dedet_minimo', { p_produto: p.id, p_minimo: m }); await depois(); toast(m ? `${p.nome}: mínimo ${qtdUso(m, p)}` : 'Aviso de mínimo tirado'); } });
}
export function avisoComprar() {
  const l = abaixoMinimo(); if (!l.length) return '';
  return `<section class="bloco-p dd-alertas" aria-label="Produtos para comprar"><h2>Comprar: abaixo do mínimo (${l.length})</h2><ul>${l.slice(0, 6).map((p) => `<li class="venceu"><a href="#/dedet-produtos"><b>${esc(p.nome)}</b><span>restam ${esc(qtdUso(saldoProduto(p), p))}, mínimo ${esc(qtdUso(p.minimo, p))}</span></a></li>`).join('')}</ul></section>`;
}

// ---------------------------------------------------------------- tela Pontos de isca: cadastro por setor e relatório por visita
let PC = { cliente: '', dados: null, lendo: false };
function lerPontos(c) { PC.lendo = true; S.api.rpc('dedet_pontos_cliente', { p_cliente: c }).then((r) => { if (PC.cliente === c) PC.dados = r; }).catch((e) => { PC.dados = { pontos: [], visitas: [], erro: e.message }; }).finally(() => { PC.lendo = false; if (location.hash.startsWith('#/dedet-pontos')) desenhar(true); }); }
const LOCS = new Map();
function lerLocs(c) { if (LOCS.has(c)) return; LOCS.set(c, []); S.api.listar('locais', { eq: { cliente_id: c }, ordem: [['nome']] }).then((l) => { LOCS.set(c, l.filter((x) => x.ativo)); if (location.hash.startsWith('#/dedet-pontos')) desenhar(true); }).catch(() => {}); }
function novosPontos(c, depois) {
  const ls = LOCS.get(c) || [];
  janela({ titulo: 'Pôr pontos de isca ou armadilha', botao: 'Pôr os pontos', corpo: `<p class="dica">Ex.: 4 porta-iscas na área externa, 6 placas adesivas na cozinha. A numeração sai sozinha (PI-01, PI-02...).</p>
    <div class="dois"><label>Setor<input name="setor" required maxlength="40" list="d5-setores" placeholder="Ex.: Cozinha"><datalist id="d5-setores">${AMBIENTES.map((a) => `<option value="${esc(a)}">`).join('')}</datalist></label>
    <label>Tipo<select name="tipo">${Object.entries(TIPOS_PONTO).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></label>
    <label>Quantos<input name="qtd" type="number" min="1" max="60" required value="1" inputmode="numeric"></label><label>Começo do número (opcional)<input name="prefixo" maxlength="8" placeholder="PI, PL, AR"></label></div>
    ${ls.length ? `<label>Local do cliente<select name="local_id"><option value="">Todos os locais</option>${ls.map((l) => `<option value="${l.id}">${esc(l.nome)}</option>`).join('')}</select></label>` : ''}
    <label>Anotação<input name="obs" maxlength="200" placeholder="Ex.: atrás da geladeira"></label>`,
  async envia(d) { const r = await S.api.rpc('dedet_ponto', { p_espaco: S.espaco, p: { cliente_id: c, setor: d.setor, tipo: d.tipo, qtd: Number(d.qtd) || 1, prefixo: d.prefixo, local_id: d.local_id || null, obs: d.obs } }); depois(); toast(`${plural(r.length, 'ponto posto', 'pontos postos')}: ${r.map((x) => x.codigo).join(', ')}`); } });
}
function mudarPonto(p, depois) {
  janela({ titulo: `Ponto ${p.codigo}`, botao: 'Salvar', corpo: `<div class="dois"><label>Número<input name="codigo" required maxlength="20" value="${esc(p.codigo)}"></label><label>Setor<input name="setor" required maxlength="40" value="${esc(p.setor)}" list="d5-setores2"><datalist id="d5-setores2">${AMBIENTES.map((a) => `<option value="${esc(a)}">`).join('')}</datalist></label>
    <label>Tipo<select name="tipo">${Object.entries(TIPOS_PONTO).map(([k, t]) => `<option value="${k}" ${k === p.tipo ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div><label>Anotação<input name="obs" maxlength="200" value="${esc(p.obs || '')}"></label>
    <label class="caixinha"><input type="checkbox" name="fora" ${p.ativo ? '' : 'checked'}><span>Ponto retirado (sai das próximas visitas)</span></label>`,
  async envia(d) { await S.api.rpc('dedet_ponto', { p_espaco: S.espaco, p: { id: p.id, codigo: d.codigo, setor: d.setor, tipo: d.tipo, obs: d.obs, ativo: !d.fora } }); depois(); toast('Ponto salvo'); } });
}
const pontosT = {
  entra({ q }) { css(); const c = q.get('cliente') || ''; if (c !== PC.cliente || !PC.dados) { PC = { cliente: c, dados: null, lendo: false }; if (c) { lerPontos(c); lerLocs(c); } } },
  render() {
    const cab = '<header class="cab"><div><h1>Pontos de isca e armadilha</h1><p>O mapa de pontos de cada cliente por setor (cozinha, estoque, salão...). Na visita, o aplicador marca cada ponto em um toque: consumida, intacta, danificada ou trocada.</p></div></header>';
    const cs = S.D.clientes.filter((c) => c.ativo || c.id === PC.cliente).sort((a, b) => a.nome.localeCompare(b.nome));
    const sel = `<div class="filtros"><label class="d5-cli">Cliente<select data-d5cli><option value="">Escolha o cliente</option>${cs.map((c) => `<option value="${c.id}" ${c.id === PC.cliente ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label></div>`;
    if (!PC.cliente) return `${cab}${sel}<p class="vazio">Escolha o cliente para ver ou cadastrar os pontos. Contrato mensal de restaurante ou empresa: as visitas entram sozinhas na agenda pelo <a href="#/contratos">contrato</a>, e cada visita já abre com estes pontos.</p>`;
    const d = PC.dados; if (!d) return `${cab}${sel}<p class="nada">Buscando os pontos…</p>`;
    if (d.erro) return `${cab}${sel}<p class="vazio">${esc(d.erro)}</p>`;
    const ed = cadastra(), ps = d.pontos || [], setores = [...new Set(ps.map((x) => x.setor))], ls = LOCS.get(PC.cliente) || [];
    return `${cab}${sel}<div class="pilha">${ed ? `<button class="bt bt-pri" data-a="pNovo">${ico('mais')}Pôr pontos</button>` : ''}<a class="link" href="#/contratos">Contrato mensal (visitas na agenda)</a></div>
      ${!ps.length ? '<p class="vazio">Nenhum ponto cadastrado para este cliente.</p>' : setores.map((s) => { const l = ps.filter((x) => x.setor === s); return `<section class="bloco"><h2>${esc(s)} <span>${plural(l.filter((x) => x.ativo).length, 'ponto', 'pontos')}</span></h2><div class="rola"><table class="tab dd-tab"><thead><tr><th>Ponto</th><th>Tipo</th><th>Última visita</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${l.map((p) => `<tr class="${p.ativo ? '' : 'nada'}"><td><b>${esc(p.codigo)}</b>${p.local_id ? `<small>${esc(ls.find((x) => x.id === p.local_id)?.nome || '')}</small>` : ''}${p.ativo ? '' : '<small>retirado</small>'}</td><td>${esc(TIPOS_PONTO[p.tipo] || p.tipo)}${p.obs ? `<small>${esc(p.obs)}</small>` : ''}</td><td>${p.ultima ? `<span class="d5-s d5-${esc(p.ultima.situacao)}">${esc(SIT[p.ultima.situacao] || '')}</span><small>nº ${esc(p.ultima.numero)}, ${dataBR(p.ultima.em)}</small>` : '<small>ainda não vistoriado</small>'}</td><td class="dd-ac">${ed ? `<button class="link" data-a="pMuda" data-id="${esc(p.id)}">Mudar</button>` : ''}</td></tr>`).join('')}</tbody></table></div></section>`; }).join('')}
      <h2 class="pf-tit">Relatório de pontos por visita</h2>${!(d.visitas || []).length ? '<p class="vazio">Nenhuma visita com pontos marcados ainda.</p>' : `<div class="rola"><table class="tab dd-tab"><thead><tr><th>Visita</th><th>Pontos</th>${SITUACOES.slice(0, 4).map(([, t]) => `<th>${t}</th>`).join('')}<th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${d.visitas.map((x) => `<tr><td><a href="#/pedido/${esc(x.pedido_id)}">nº ${esc(x.numero)}</a><small>${dataBR(x.feito_em)}</small></td><td>${Number(x.resumo?.total) || 0}</td>${SITUACOES.slice(0, 4).map(([k]) => `<td class="${k === 'consumida' && Number(x.resumo?.[k]) ? 'tarde' : ''}">${Number(x.resumo?.[k]) || 0}</td>`).join('')}<td class="dd-ac"><button class="link" data-a="pRel" data-id="${esc(x.pedido_id)}" data-n="${esc(x.numero)}" data-d="${esc(x.feito_em || '')}">${ico('imprimir')}Relatório</button></td></tr>`).join('')}</tbody></table></div>`}`;
  },
  muda(t) { if (t.matches('[data-d5cli]')) ir(t.value ? `#/dedet-pontos?cliente=${t.value}` : '#/dedet-pontos'); },
  acoes: {
    pNovo() { novosPontos(PC.cliente, () => lerPontos(PC.cliente)); },
    pMuda(b) { mudarPonto(PC.dados.pontos.find((x) => x.id === b.dataset.id), () => lerPontos(PC.cliente)); },
    async pRel(b) { const v = await S.api.rpc('dedet_visita', { p_pedido: b.dataset.id }); const l = (v.extra?.pontos?.lista || []); folhaP('Relatório de pontos', dataBR(b.dataset.d), `<div class="d5-folha">${relatorioPontosHTML({ cliente: por('clientes', PC.cliente)?.nome, numero: b.dataset.n, data: b.dataset.d, lista: l })}</div>`); },
  },
};

// ---------------------------------------------------------------- tela Recebido na porta: o escritório confere; o aplicador presta contas
let RC = { dados: null, dia: hoje() };
function lerReceb() { S.api.rpc('dedet_recebidos_lista', { p_espaco: S.espaco, p_ini: maisDias(hoje(), -30), p_fim: hoje() }).then((r) => { RC.dados = r; }).catch((e) => { RC.dados = { lista: [], erro: e.message }; }).finally(() => { if (location.hash.startsWith('#/dedet-recebidos')) desenhar(true); }); }
const somaFormas = (l) => FORMAS5.map(([k, t]) => [t, l.filter((r) => r.forma === k).reduce((s, r) => s + Number(r.valor), 0)]).filter(([, v]) => v > 0);
const recebT = {
  entra() { css(); RC.dados = null; lerReceb(); },
  render() {
    const cab = `<header class="cab"><div><h1>Recebido na porta</h1><p>O que os aplicadores receberam dos clientes (dinheiro, Pix, cartão). ${recebe() ? 'Confira: o que bate entra no caixa do pedido no nome do aplicador e aparece no fechamento dele.' : 'Entregue o dinheiro ao escritório: ele confere e lança no caixa no seu nome.'}</p></div></header>`;
    const d = RC.dados; if (!d) return `${cab}<p class="nada">Buscando…</p>`; if (d.erro) return `${cab}<p class="vazio">${esc(d.erro)}</p>`;
    const l = d.lista || [], conf = l.filter((r) => r.situacao === 'conferir'), feitos = l.filter((r) => r.situacao !== 'conferir');
    const linha = (r, botoes) => `<tr><td>${dataCurta(r.recebido_em)} ${horaBR(r.recebido_em)}</td><td><a href="#/pedido/${esc(r.pedido_id)}">nº ${esc(r.numero)}</a><small>${esc(r.cliente || r.titulo)}</small></td><td>${esc(forma5(r.forma))}${r.obs ? `<small>${esc(r.obs)}</small>` : ''}</td><td class="d"><b>${brl(r.valor)}</b>${r.total != null ? `<small>${Number(r.total) - Number(r.pago) > 0 ? `falta no pedido ${brl(Number(r.total) - Number(r.pago))}` : 'pedido já pago'}</small>` : ''}</td><td>${botoes}</td></tr>`;
    const cols = '<thead><tr><th>Quando</th><th>Aplicação</th><th>Forma</th><th class="d">Valor</th><th><span class="so-leitor">Situação</span></th></tr></thead>';
    const sit = (r) => (r.situacao === 'conferido' ? `<small class="ok">conferido${r.conferiu ? ` por ${esc(r.conferiu)}` : ''}</small>` : `<small class="tarde">não bateu${r.conferido_obs ? `: ${esc(r.conferido_obs)}` : ''}</small>`);
    if (!d.todos) {
      const doDia = l.filter((r) => diaDe(r.recebido_em) === hoje());
      return `${cab}<div class="tres-n">${somaFormas(doDia).map(([t, v]) => `<div><b>${brl(v)}</b><span>${esc(t.toLowerCase())} hoje</span></div>`).join('') || '<div><b>R$ 0,00</b><span>recebido hoje</span></div>'}<div><b>${conf.length}</b><span>esperando o escritório conferir</span></div></div>
        ${l.length ? `<div class="rola"><table class="tab dd-tab">${cols}<tbody>${l.map((r) => linha(r, r.situacao === 'conferir' ? '<small>a conferir</small>' : sit(r))).join('')}</tbody></table></div>` : '<p class="vazio">Nada anotado nos últimos 30 dias. Anote na aplicação, em “Recebi do cliente”.</p>'}`;
    }
    const pessoas = [...new Set(conf.map((r) => r.recebido_por))];
    return `${cab}${!conf.length ? '<p class="vazio">Nada para conferir agora.</p>' : pessoas.map((u) => { const lp = conf.filter((r) => r.recebido_por === u); return `<section class="bloco"><h2>${esc(lp[0].por || nomePessoa(u))} <span>${plural(lp.length, 'recebimento', 'recebimentos')} para conferir</span></h2><p class="d5-tot">${somaFormas(lp).map(([t, v]) => `${esc(t)}: <b>${brl(v)}</b>`).join(' · ')}</p>
        <div class="rola"><table class="tab dd-tab">${cols}<tbody>${lp.map((r) => linha(r, recebe() ? `<button class="bt bt-mini bt-pri" data-a="rcOk" data-id="${esc(r.id)}">Bateu: lançar no caixa</button><button class="link" data-a="rcNao" data-id="${esc(r.id)}">Não bateu</button>` : '<small>a conferir</small>')).join('')}</tbody></table></div></section>`; }).join('')}
      <p class="dica">Dinheiro precisa do caixa aberto na unidade do pedido. Depois de conferir, o valor aparece no <a href="#/caixa">fechamento por pessoa</a> do aplicador.</p>
      <h2 class="pf-tit">Conferidos nos últimos 30 dias</h2>${feitos.length ? `<div class="rola"><table class="tab dd-tab">${cols.replace('Aplicação', 'Aplicação e aplicador')}<tbody>${feitos.map((r) => linha({ ...r, cliente: `${r.cliente || r.titulo} · ${r.por || ''}` }, sit(r))).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum ainda.</p>'}`;
  },
  acoes: {
    async rcOk(b) { await conferir(b.dataset.id, true); lerReceb(); },
    rcNao(b) { naoBateu(b.dataset.id, lerReceb); },
  },
};

// ---------------------------------------------------------------- tela Por endereço: histórico de cada imóvel e relatório consolidado do período
let EN = { cliente: '', ini: maisDias(hoje(), -365), fim: hoje(), dados: null, end: '' };
function lerEnd() { const k = JSON.stringify([EN.cliente, EN.ini, EN.fim]); EN.k = k; S.api.rpc('dedet_enderecos', { p_espaco: S.espaco, p_cliente: EN.cliente || null, p_ini: EN.ini, p_fim: EN.fim }).then((r) => { if (EN.k === k) EN.dados = r; }).catch((e) => { EN.dados = { erro: e.message }; }).finally(() => { if (location.hash.startsWith('#/dedet-enderecos')) desenhar(true); }); }
const linkC = (t) => linkCertificado(t, location.href);
function consolidado(d, so) {
  const es = (d.enderecos || []).filter((e) => !so || e.chave === so), certs = es.flatMap((e) => e.aplicacoes.filter((a) => a.cert)).length;
  folhaP('Relatório consolidado', `${dataBR(d.ini)} a ${dataBR(d.fim)}`, `<div class="d5-folha"><h2 class="d5-rt">Certificados de controle de pragas do período</h2><p><b>${esc(d.cliente?.nome || '')}</b>${d.cliente?.documento ? `, ${esc(d.cliente.documento)}` : ''} · ${plural(es.length, 'endereço', 'endereços')} · ${plural(certs, 'certificado', 'certificados')} de ${dataBR(d.ini)} a ${dataBR(d.fim)}.</p>
    ${es.map((e) => `<h3>${esc(e.local ? `${e.local}: ` : '')}${esc(e.endereco)}</h3><table class="cert-prod"><thead><tr><th>Data</th><th>Aplicação</th><th>Pragas</th><th>Certificado</th><th>Garantia até</th></tr></thead><tbody>${e.aplicacoes.map((a) => `<tr><td data-r="Data">${dataBR(a.concluido_em || a.quando)}</td><td data-r="Aplicação">nº ${esc(a.numero)} · ${esc(a.titulo)}${a.pendentes ? `<small>parcial: ficou ${esc(a.pendentes.map((x) => x.nome).join(', '))}</small>` : ''}</td><td data-r="Pragas">${esc((a.pragas || []).join(', '))}</td><td data-r="Certificado">${a.cert ? `código ${esc(a.cert.codigo)} (v${Number(a.cert.versao)})<small class="d5-link">${esc(linkC(a.cert.token))}</small>` : a.etapa === 'concluido' ? 'não emitido' : 'aplicação em aberto'}</td><td data-r="Garantia até">${a.garantia_ate ? dataBR(a.garantia_ate) : ''}</td></tr>`).join('')}</tbody></table>`).join('')}
    <p class="dica">Cada certificado pode ser conferido pelo link ao lado: ele mostra a versão que vale.</p></div>`);
}
const enderecosT = {
  entra({ q }) { css(); const c = q.get('cliente') || ''; if (c !== EN.cliente || !EN.dados) { EN.cliente = c; EN.end = ''; EN.dados = null; lerEnd(); } },
  render() {
    const cab = '<header class="cab"><div><h1>Histórico por endereço</h1><p>Cliente com vários imóveis, lojas ou unidades: as aplicações e os certificados de cada endereço, e o relatório consolidado do período em uma folha com os links.</p></div></header>';
    if (!vertudo()) return `${cab}<p class="vazio">O histórico por endereço é de quem atende os clientes. O histórico do local de cada aplicação aparece na aplicação rápida.</p>`;
    const per = `<div class="filtros d5-per"><label>De<input type="date" data-d5ini value="${EN.ini}"></label><label>Até<input type="date" data-d5fim value="${EN.fim}"></label>${EN.cliente ? '<a class="link" href="#/dedet-enderecos">Outro cliente</a>' : ''}</div>`;
    const d = EN.dados; if (!d) return `${cab}${per}<p class="nada">Buscando…</p>`; if (d.erro) return `${cab}${per}<p class="vazio">${esc(d.erro)}</p>`;
    if (!EN.cliente) return `${cab}${per}${!(d.clientes || []).length ? '<p class="vazio">Nenhuma aplicação no período.</p>' : `<div class="rola"><table class="tab dd-tab"><thead><tr><th>Cliente</th><th>Endereços</th><th>Aplicações</th><th>Certificados</th></tr></thead><tbody>${d.clientes.map((c) => `<tr><td><a href="#/dedet-enderecos?cliente=${esc(c.cliente_id)}"><b>${esc(c.cliente)}</b></a></td><td>${Number(c.enderecos) > 1 ? `<b>${c.enderecos}</b>` : c.enderecos}</td><td>${c.aplicacoes}</td><td>${c.certificados}</td></tr>`).join('')}</tbody></table></div>`}`;
    const es = d.enderecos || [], vis2 = es.filter((e) => !EN.end || e.chave === EN.end);
    return `${cab}${per}<h2 class="pf-tit">${esc(d.cliente?.nome || '')}</h2>
      <div class="filtros"><label>Endereço<select data-d5end><option value="">Todos (${es.length})</option>${es.map((e) => `<option value="${esc(e.chave)}" ${e.chave === EN.end ? 'selected' : ''}>${esc(e.local ? `${e.local}: ${e.endereco}` : e.endereco)}</option>`).join('')}</select></label><button class="bt bt-pri" data-a="eRel">${ico('imprimir')}Relatório consolidado</button>${grava() && pode('vender') && por('clientes', EN.cliente)?.telefone ? `<button class="bt" data-a="eZap">${ico('zap')}Mandar os links</button>` : ''}</div>
      ${!vis2.length ? '<p class="vazio">Nenhuma aplicação deste cliente no período.</p>' : vis2.map((e) => `<section class="bloco"><h2>${esc(e.local ? `${e.local}: ` : '')}${esc(e.endereco)} <span>${plural(e.aplicacoes.length, 'aplicação', 'aplicações')}</span></h2><div class="rola"><table class="tab dd-tab"><thead><tr><th>Data</th><th>Aplicação</th><th>Pragas</th><th>Certificado</th></tr></thead><tbody>${e.aplicacoes.map((a) => `<tr><td>${dataBR(a.concluido_em || a.quando)}</td><td><a href="#/pedido/${esc(a.pedido_id)}">nº ${esc(a.numero)}</a><small>${esc(a.titulo)}</small>${a.pendentes ? `<small class="tarde">parcial: ficou ${esc(a.pendentes.map((x) => x.nome).join(', '))}</small>` : ''}</td><td>${esc((a.pragas || []).join(', ')) || '—'}</td><td>${a.cert ? `<a href="${esc(linkC(a.cert.token))}" target="_blank" rel="noopener">${esc(a.cert.codigo)}</a><small>versão ${Number(a.cert.versao)}${a.garantia_ate ? ` · garantia até ${dataBR(a.garantia_ate)}` : ''}</small>` : `<small>${a.etapa === 'concluido' ? 'não emitido' : 'em aberto'}</small>`}</td></tr>`).join('')}</tbody></table></div></section>`).join('')}`;
  },
  muda(t) {
    if (t.matches('[data-d5ini],[data-d5fim]')) { if (!t.value) return; EN[t.matches('[data-d5ini]') ? 'ini' : 'fim'] = t.value; EN.dados = null; lerEnd(); desenhar(true); }
    else if (t.matches('[data-d5end]')) { EN.end = t.value; desenhar(true); }
  },
  acoes: {
    eRel() { consolidado(EN.dados, EN.end); },
    eZap() { const d = EN.dados, c = por('clientes', EN.cliente), l = (d.enderecos || []).filter((e) => !EN.end || e.chave === EN.end).flatMap((e) => e.aplicacoes.filter((a) => a.cert).map((a) => `${e.local || e.endereco}, ${dataBR(a.concluido_em || a.quando)}: ${linkC(a.cert.token)}`)); if (!l.length) throw new Error('Nenhum certificado emitido no período.'); zap(c.telefone, `Olá, ${String(c.nome).split(' ')[0]}! Aqui é da ${S.cfg.nome}. Seguem os certificados de controle de pragas de ${dataBR(d.ini)} a ${dataBR(d.fim)}:\n${l.join('\n')}`); },
  },
};

// para a parte 6 (dedetizacao6.js) acrescentar nestas telas sem ler o banco de novo
export const recebidosLidos = () => RC.dados; export const lerRecebidos = () => lerReceb(); export const enderecosLidos = () => EN; export const pontosCliente = () => PC.cliente;
export const rotas5 = { 'dedet-pontos': ['Pontos de isca', 'local', pontosT], 'dedet-recebidos': ['Recebido na porta', 'caixa', recebT], 'dedet-enderecos': ['Por endereço', 'clientes', enderecosT] };
export const menu5 = [['dedet-pontos', 'Pontos de isca', 'local'], ['dedet-recebidos', 'Recebido na porta', 'caixa'], ['dedet-enderecos', 'Por endereço', 'clientes']];

// ---------------------------------------------------------------- demonstração: pontos no restaurante da aplicação de hoje, uma assinatura, recebimentos e um mínimo
export async function demo5(api, { ESPACO, db, vivos, sv }) {
  const sql = (q, a = []) => db.query(q, a);
  const ap = vivos?.[0] && (await sql('select cliente_id, responsavel from ans_pedidos where id = $1', [vivos[0].id])).rows[0];
  if (ap?.cliente_id) {
    for (const [setor, tipo, qtd] of [['Cozinha', 'placa', 4], ['Estoque', 'isca', 3], ['Salão', 'luminosa', 1], ['Área externa', 'isca', 4]]) await api.rpc('dedet_ponto', { p_espaco: ESPACO, p: { cliente_id: ap.cliente_id, setor, tipo, qtd } });
    // uma visita anterior do mesmo cliente com os pontos marcados (o relatório por visita já tem o que mostrar)
    const [ant] = (await sql("select id from ans_pedidos where espaco = $1 and cliente_id = $2 and etapa = 'concluido' order by concluido_em desc limit 1", [ESPACO, ap.cliente_id])).rows;
    if (ant) { const ps = (await sql('select id, setor from ans_dedet_pontos where cliente_id = $1 order by setor, codigo', [ap.cliente_id])).rows; await api.rpc('dedet_pontos_marcar', { p_pedido: ant.id, p: { marcas: ps.map((p, i) => ({ ponto_id: p.id, situacao: p.setor === 'Área externa' && i % 2 ? 'consumida' : i === 3 ? 'danificada' : 'intacta' })) } }); }
  }
  // cliente com uma filial: a aplicação mais recente dele foi na filial (Histórico por endereço)
  const [mc] = (await sql("select p.cliente_id, (array_agg(p.id order by p.criado desc))[1] pid from ans_aplicacoes a join ans_pedidos p on p.id = a.pedido_id where a.espaco = $1 and p.cliente_id is not null group by p.cliente_id having count(*) > 1 order by count(*) desc limit 1", [ESPACO])).rows;
  if (mc) { const [lc] = (await sql("insert into ans_locais (espaco, cliente_id, nome, endereco) values ($1, $2, 'Filial Centro', 'Rua Sete de Setembro, 120, Centro') returning id", [ESPACO, mc.cliente_id])).rows; await sql('update ans_pedidos set local_id = $1 where id = $2', [lc.id, mc.pid]); }
  // recebidos na porta: um para conferir e um conferido; assinatura numa concluída
  const ab = (await sql("select id, (total - pago)::float f from ans_pedidos where espaco = $1 and id = any($2::uuid[]) and total > pago and responsavel is not null order by agendado", [ESPACO, (vivos || []).map((v) => v.id)])).rows;
  if (ab[0]) await api.rpc('dedet_receber_porta', { p_pedido: ab[0].id, p: { ref: '20000000-0000-4000-8000-000000000501', valor: String(Math.min(180, ab[0].f)), forma: 'pix', obs: 'Pix na hora, comprovante no WhatsApp' } });
  if (ab[1]) await api.rpc('dedet_receber_porta', { p_pedido: ab[1].id, p: { ref: '20000000-0000-4000-8000-000000000502', valor: String(Math.max(1, Math.floor(ab[1].f / 2))), forma: 'dinheiro', obs: 'Metade agora, metade na próxima' } });
  await sql('update ans_dedet_recebidos r set recebido_por = p.responsavel from ans_pedidos p where p.id = r.pedido_id and p.responsavel is not null and r.espaco = $1', [ESPACO]); // quem anotou é o aplicador da aplicação
  const c0 = sv?.[7]; if (c0) await api.rpc('dedet_assinar', { p_pedido: c0.id, p: { nome: 'Carla Mendes (gerente)', imagem: ASSINA } }).catch(() => {});
  const [pr] = (await sql("select id from ans_dedet_produtos where espaco = $1 and nome = 'Piretroide CE'", [ESPACO])).rows; if (pr) await api.rpc('dedet_minimo', { p_produto: pr.id, p_minimo: 13000 });
}
// assinatura de exemplo (traço simples, PNG pequeno)
const ASSINA = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAAAYCAYAAACbU/80AAAAeUlEQVR4nO2WQQ6AIAwE+f+n9WI8GLCUdLd2YnIDdQYELa21ttbaEu/v9JzzxmP3s3t/6hn3+H6m53G8+T7rvtb9Nh3b2ve1rqpv+TzfXX3vK3/lM2wrnxGfYYQmF6Gb3E4qwk/jXzpH2ZQ1WTVgD10pJ3bUj1DyAAAAAElFTkSuQmCC';
