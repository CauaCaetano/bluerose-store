// Anshar · dedetização, parte 7 (banco/42-dedetizacao7.sql): calda e dose do rótulo, praga por ambiente e evolução, iscas por ponto e quantas levar,
// tempo e restrições do local, comprovante do Pix, contrato com N aplicações e valor por filial, documento vencido explicado.
import { esc, ico, brl, dataBR, dataCurta, hoje, janela, toast, encolhe, plural } from './util.js';
import { S, por, pode } from './ponte.js';
import { desenhar } from './app.js';
import { ler as lerLocal, gravar as gravarLocal } from './campo.js';
import { AMBIENTES, PRAGAS } from './certificado-folha.js';
import { lerVisita } from './dedetizacao5.js';
import { NIVEIS, CEUS, VENTOS, calda, documentos, evolucao } from './dedetizacao7-regras.js';
import { ramo } from './perfil.js';

const doc = typeof document !== 'undefined';
const css = () => { if (doc && !document.querySelector('link[href="dedetizacao.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="dedetizacao.css">'); };
const escritorio = () => S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const cadastra = () => S.ctx.grava && escritorio();
const br = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const virg = (v) => (v == null || v === '' ? '' : String(v).replace('.', ','));
const ok = (x) => x && !x.erro;

const M = new Map();
function pega(k, busca, depois, local = false) {
  if (M.has(k)) return M.get(k); M.set(k, undefined);
  const chave = `dedet7:${S.espaco}:${S.ctx?.eu}:${k}`;
  busca().then((r) => { if (local) gravarLocal(chave, r).catch(() => {}); return r; })
    .catch(async (e) => { if (local) { const g = await lerLocal(chave).catch(() => null); if (g) return g; } return { erro: e.message }; })
    .then((r) => { M.set(k, r); (depois || atualiza)(); });
  return undefined;
}
const esquece = (...ks) => ks.forEach((k) => { for (const x of [...M.keys()]) if (x === k || x.startsWith(k + ':')) M.delete(x); });
export const limpa7 = () => M.clear();
const vis7 = (id) => pega('vis:' + id, () => S.api.rpc('dedet7_visita', { p_pedido: id }), () => { atualiza(); preenche7(id); }, true);
const doses7 = () => pega('doses', () => S.api.rpc('dedet7_doses', { p_espaco: S.espaco }), () => { atualiza(); pintaCalda(); }, true);

const SEC = {};
const secao = (nome, arg = '') => `<div data-d7sec="${nome}|${esc(arg)}">${SEC[nome](arg)}</div>`;
function atualiza() {
  if (!doc) return;
  document.querySelectorAll('[data-d7sec]').forEach((el) => { const [n, a] = el.dataset.d7sec.split('|'); if (SEC[n]) el.innerHTML = SEC[n](a); });
  if (/^#\/dedet-contratos/.test(location.hash)) desenhar(true);
}

// ---------------------------------------------------------------- 7. documento vencido
export function venc7() {
  css(); const l = documentos(S.cfg || {}, hoje()); if (!l.length) return '';
  return l.map((d) => `<section class="d7-venc" role="alert"><p><b>${esc(d.titulo)}</b></p><p>${esc(d.quando)}</p><p><b>O que fica parado:</b> ${esc(d.bloqueia)}</p><p><b>O que fazer:</b> ${esc(escritorio() ? d.fazer : 'Avise o escritório para renovar e atualizar a data.')}</p></section>`).join('');
}
export const hoje7 = () => (ramo() === 'dedetizacao' && (S.ctx.cargo === 'tecnico' || (S.ctx.areas || []).length <= 1) ? venc7() : '');

// ---------------------------------------------------------------- 5. restrições do local (aparecem antes de começar)
const MARCAS = [['crianca', 'Criança'], ['animal', 'Animal'], ['aquario', 'Aquário'], ['alergia', 'Alergia']];
SEC.restr = (id) => {
  const v = vis7(id), P = por('pedidos', id); if (!ok(v)) return '';
  const r = v.restricoes || [], bt = cadastra() && P?.cliente_id ? `<button type="button" class="link" data-d7="restr" data-id="${esc(id)}">${r.length ? 'Mudar as restrições' : 'Anotar restrições do local'}</button>` : '';
  if (!r.length) return bt;
  return `<div class="d7-restr" role="alert"><p><b>Antes de começar, atenção neste local</b></p>${r.map((x) => `<p class="d7-marcas">${MARCAS.filter(([k]) => x[k]).map(([, t]) => `<span>${t}</span>`).join('')}</p>${x.horario ? `<p>Horário: ${esc(x.horario)}</p>` : ''}${x.obs ? `<p>${esc(x.obs)}</p>` : ''}`).join('')}</div>${bt}`;
};
export const restr7 = (P) => { if (!P?.id) return ''; css(); return secao('restr', P.id); };
function editaRestr(id) {
  const P = por('pedidos', id), l = P.local_id || null, r = (M.get('vis:' + id)?.restricoes || []).find((x) => (x.local_id || null) === l) || {};
  janela({ titulo: 'Restrições do local', botao: 'Salvar', corpo: `<fieldset class="d7-caixas"><legend>Tem no local</legend>${MARCAS.map(([k, t]) => `<label class="caixinha"><input type="checkbox" name="${k}" ${r[k] ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
    <label>Horário permitido ou proibido<input name="horario" maxlength="120" value="${esc(r.horario || '')}" placeholder="Ex.: só depois das 15h"></label><label>Outros cuidados<textarea name="obs" rows="3" maxlength="400" placeholder="Ex.: cachorro fica preso nos fundos">${esc(r.obs || '')}</textarea></label>`,
  async envia(d) { await S.api.rpc('dedet7_restricao', { p_espaco: S.espaco, p: { ...Object.fromEntries(MARCAS.map(([k]) => [k, !!d[k]])), horario: d.horario, obs: d.obs, cliente_id: P.cliente_id, local_id: l } }); esquece('vis'); atualiza(); toast('Restrições salvas'); } });
}

// ---------------------------------------------------------------- 1. calda: litros digitados, produto gasto calculado
export function calda7(produto) { return `<div class="d7-calda" data-c7="${esc(produto.id)}" data-un="${esc(produto.un_uso || 'un')}">${miCalda(produto.id, produto.un_uso || 'un')}</div>`; }
function miCalda(pid, un) {
  const l = doses7(); if (!ok(l)) return ''; const d = l[pid]; if (!d) return '';
  return `<label>Litros de calda<input data-c7l inputmode="decimal" maxlength="7" placeholder="Ex.: 5"></label><p class="dica">Dose: ${esc(br(d.dose))} ${esc(un)} por litro${d.maxima != null ? ` · máximo do rótulo ${esc(br(d.maxima))} ${esc(un)} por litro` : ''}</p><p data-c7r aria-live="polite"></p>`;
}
function conta(box, preencher) {
  const c = box.querySelector('[data-c7]'), i = c?.querySelector('[data-c7l]'); if (!i) return;
  const u = box.querySelector('[data-p=uso]'), r = c.querySelector('[data-c7r]'), d = M.get('doses')?.[c.dataset.c7];
  if (preencher) { const x = calda(i.value, d); if (x && u) { u.value = virg(x.gasto); u.dispatchEvent(new Event('input', { bubbles: true })); return; } }
  const x = calda(i.value, d, u?.value);
  r.className = x?.passou ? 'd7-passou' : 'ok';
  r.textContent = !x ? '' : x.passou ? `Atenção: passou da dose do rótulo. Para ${i.value} L, o máximo é ${br(x.teto)} ${c.dataset.un}.` : `Produto gasto: ${br(x.gasto)} ${c.dataset.un}`;
}
function pintaCalda() {
  if (!doc) return;
  document.querySelectorAll('[data-c7]').forEach((c) => {
    if (!c.firstChild) c.innerHTML = miCalda(c.dataset.c7, c.dataset.un);
    const i = c.querySelector('[data-c7l]'), f = c.closest('form')?.querySelector('[data-c7f]'); if (!i || !f) return;
    const l = f.dataset.calda ? JSON.parse(f.dataset.calda) : M.get('vis:' + f.dataset.c7f)?.calda, x = l?.find((y) => y.produto_id === c.dataset.c7); // primeiro o rascunho, depois o gravado
    if (x && !i.value && !i.dataset.mexeu) { i.value = virg(x.litros); conta(c.closest('.dd-prod'), false); }
  });
}

// ---------------------------------------------------------------- 2, 3 e 5. o que vai dentro do formulário da aplicação
const opcoes = (l, sel) => [...new Set([...l, ...(sel ? [sel] : [])])].map((x) => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
const linhaFoco = (f = {}) => `<div class="d7-foco"><select data-fa aria-label="Ambiente"><option value="">Ambiente</option>${opcoes(AMBIENTES.map((a) => a.nome || a), f.ambiente)}</select><select data-fp aria-label="Praga"><option value="">Praga</option>${opcoes(PRAGAS, f.praga)}</select><select data-fn aria-label="Nível">${NIVEIS.map((t, i) => `<option value="${i}" ${i === (f.nivel ?? 1) ? 'selected' : ''}>${t}</option>`).join('')}</select><button type="button" class="link perigo" data-d7="focoTira">Tirar</button></div>`;
export function campos7(a = {}) {
  css(); const id = a.pedido_id || a.x7?.id || '', v = id ? vis7(id) : null, x = a.x7 || {}, tem = ok(v);
  doses7(); if (doc) setTimeout(pintaCalda);
  const focos = x.focos ?? (tem ? v.focos : []), t = x.tempo ?? (tem ? v.tempo : null) ?? {}, pts = tem ? v.iscas?.pontos || [] : [], mi = new Map((x.iscas || []).map((i) => [i.ponto_id, i.qtd]));
  return `<div class="d7-form" data-c7f="${esc(id)}" ${tem || a.x7?.focos ? 'data-carregado' : ''}${x.calda ? ` data-calda="${esc(JSON.stringify(x.calda))}"` : ''}>
    <fieldset><legend>Praga por ambiente</legend><div data-focos>${focos.map(linhaFoco).join('')}</div><button type="button" class="bt" data-d7="focoMais">${ico('mais')}Ambiente e praga</button></fieldset>
    ${pts.length ? `<details class="d7-iscas" ${pts.some((p) => p.qtd != null) ? 'open' : ''}><summary>Iscas repostas por ponto (levar ${br(v.iscas.levar)})</summary>${pts.map((p) => `<label><span>${esc(p.codigo)} · ${esc(p.setor)}<small>${p.media != null ? `média ${br(p.media)}` : 'sem histórico'}</small></span><input data-isca="${esc(p.id)}" type="number" min="0" max="50" inputmode="numeric" value="${esc(mi.has(p.id) ? mi.get(p.id) : p.qtd ?? '')}"></label>`).join('')}</details>` : ''}
    <fieldset class="d7-tempo"><legend>Tempo na aplicação</legend><label>Céu<select data-tc><option value="">Não anotado</option>${CEUS.map(([k, r]) => `<option value="${k}" ${k === t.ceu ? 'selected' : ''}>${r}</option>`).join('')}</select></label><label>Vento<select data-tv><option value="">Não anotado</option>${VENTOS.map(([k, r]) => `<option value="${k}" ${k === t.vento ? 'selected' : ''}>${r}</option>`).join('')}</select></label><label>Temperatura (°C)<input data-tt inputmode="decimal" maxlength="4" value="${esc(virg(t.temperatura))}"></label><label>Observação do tempo<input data-to maxlength="200" value="${esc(t.obs || '')}"></label></fieldset></div>`;
}
export function ler7(box) {
  const f = box.querySelector('[data-c7f]'); if (!f) return undefined;
  const carregado = 'carregado' in f.dataset, v = (s) => f.querySelector(s)?.value?.trim() ?? '', r = { id: f.dataset.c7f };
  const focos = [...f.querySelectorAll('.d7-foco')].map((l) => ({ ambiente: l.querySelector('[data-fa]').value, praga: l.querySelector('[data-fp]').value, nivel: Number(l.querySelector('[data-fn]').value) })).filter((x) => x.ambiente && x.praga);
  if (carregado || focos.length) r.focos = focos; // sem ter lido o que estava gravado, lista vazia não apaga nada
  const tempo = { ceu: v('[data-tc]'), vento: v('[data-tv]'), temperatura: v('[data-tt]'), obs: v('[data-to]') };
  if (carregado || Object.values(tempo).some(Boolean)) r.tempo = tempo;
  const iscas = [...f.querySelectorAll('[data-isca]')].map((i) => ({ ponto_id: i.dataset.isca, qtd: i.value.trim() })); if (iscas.length) r.iscas = iscas;
  const cs = [...box.querySelectorAll('[data-c7]')], cal = cs.map((c) => ({ produto_id: c.dataset.c7, litros: c.querySelector('[data-c7l]')?.value.trim() || '' })).filter((x) => x.litros);
  if (cal.length || (carregado && cs.some((c) => c.querySelector('[data-c7l]')))) r.calda = cal;
  return r;
}
function preenche7(id) {
  const f = doc && document.querySelector(`[data-c7f="${CSS.escape(id)}"]`); if (!f) return;
  if (!f.dataset.mexeu && !('carregado' in f.dataset)) f.outerHTML = campos7({ pedido_id: id }); else setTimeout(pintaCalda);
}
export const salva7 = (id, x7) => { if (!x7) return null; const { id: _, ...p } = x7;
  return S.api.rpc('dedet7_aplic', { p_pedido: id, p }).then((r) => { esquece('vis'); for (const a of r?.avisos || []) toast(a, 'erro'); return r; }); };

// ---------------------------------------------------------------- na folha da aplicação e no celular: evolução, tempo, calda, iscas e comprovante
SEC.vis = (id) => {
  const v = vis7(id); if (!ok(v)) return ''; const out = [], e = evolucao(v.evolucao), t = v.tempo;
  if (e.linhas.length) out.push(`<h3 class="dd-sub">Praga por ambiente, visita a visita</h3><ul class="d7-evo">${e.linhas.map((l) => `<li><b>${esc(l.ambiente)}</b> · ${esc(l.praga)}<span>${l.niveis.map((n, i) => `<span class="d7-n d7-n${n}"><small>${e.visitas[i].pedido === id ? 'Esta' : esc(dataBR(e.visitas[i].quando).slice(0, 5))}</small>${n == null ? '—' : NIVEIS[n]}</span>`).join('')}</span></li>`).join('')}</ul>`);
  if (v.iscas?.pontos?.length) out.push(`<p class="d7-levar"><b>Iscas para levar na próxima visita: ${br(v.iscas.levar)}</b><small>Média do que foi gasto em cada ponto nas últimas 3 visitas${v.iscas.sem_historico ? `. ${plural(v.iscas.sem_historico, 'ponto sem histórico ficou de fora', 'pontos sem histórico ficaram de fora')}` : ''}.</small></p>`);
  if (v.calda?.length) out.push(`<h3 class="dd-sub">Calda</h3><ul class="curta">${v.calda.map((c) => `<li><span>${esc(c.produto)}<small>${br(c.litros)} L · ${br(c.dose)} ${esc(c.un || 'un')} por litro</small></span><b>${br(c.gasto)} ${esc(c.un || 'un')}</b></li>`).join('')}</ul>`);
  if (t && (t.ceu || t.vento || t.temperatura != null || t.obs)) out.push(`<p class="dica">Tempo na aplicação: ${esc([(CEUS.find(([k]) => k === t.ceu) || [])[1], t.vento && `vento ${t.vento}`, t.temperatura != null && `${br(t.temperatura)} °C`, t.obs].filter(Boolean).join(' · '))}</p>`);
  const pix = (v.recebidos || []).filter((r) => r.forma === 'pix' && (r.situacao === 'conferir' || r.foto));
  if (pix.length) out.push(`<h3 class="dd-sub">Comprovante do Pix</h3><ul class="curta d7-comp">${pix.map((r) => `<li><span><b>${brl(r.valor)}</b><small>${r.situacao === 'conferir' ? (r.foto ? 'com comprovante, esperando a gestão' : 'sem comprovante') : r.situacao === 'conferido' ? 'confirmado' : 'recusado'}</small></span><span>${r.foto ? `<button type="button" class="link" data-d7="verComp" data-id="${esc(r.id)}">Ver</button> ` : ''}${r.situacao === 'conferir' && S.ctx.grava ? `<label class="bt">${ico('foto')}${r.foto ? 'Trocar' : 'Anexar foto'}<input type="file" accept="image/*" class="so-leitor" data-d7f="${esc(r.id)}"></label>` : ''}</span></li>`).join('')}</ul>`);
  return out.join('');
};
export const bloco7 = (P, { campo = false } = {}) => { if (!P?.id) return ''; css(); return (campo ? '' : venc7() + restr7(P)) + secao('vis', P.id); };
async function verComp(id) {
  const src = await S.api.rpc('dedet7_comprovante_ver', { p_recebido: id }); if (!src) throw new Error('Sem comprovante.');
  janela({ titulo: 'Comprovante do Pix', largo: true, botao: '', corpo: `<img class="d7-img" src="${esc(src)}" alt="Foto do comprovante do Pix">` });
}

// ---------------------------------------------------------------- 1. dose por litro (tela Produtos e modelos)
SEC.doses = () => {
  const d = doses7(); if (!ok(d)) return '';
  const l = (S.perfilD?.dedet?.produtos || []).filter((p) => p.ativo);
  return `<section class="bloco"><h2>Dose por litro de calda</h2><p class="dica">Copie do rótulo de cada produto. Na aplicação, o sistema calcula o gasto e avisa se passar do máximo.</p>${l.length ? `<ul class="curta">${l.map((p) => `<li><span><b>${esc(p.nome)}</b><small>${d[p.id] ? `${br(d[p.id].dose)} ${esc(p.un_uso || 'un')} por litro${d[p.id].maxima != null ? ` · máximo ${br(d[p.id].maxima)}` : ' · sem máximo'}` : 'sem dose cadastrada'}</small></span>${cadastra() ? `<button type="button" class="link" data-d7="dose" data-id="${esc(p.id)}">${d[p.id] ? 'Mudar' : 'Cadastrar'}</button>` : ''}</li>`).join('')}</ul>` : '<p class="vazio">Cadastre os produtos primeiro.</p>'}</section>`;
};
function editaDose(id) {
  const p = (S.perfilD?.dedet?.produtos || []).find((x) => x.id === id), d = M.get('doses')?.[id] || {}, un = p?.un_uso || 'un';
  janela({ titulo: `Dose · ${p?.nome || ''}`, botao: 'Salvar', corpo: `<label>Dose usada por litro de calda (${esc(un)})<input name="dose" inputmode="decimal" maxlength="10" value="${esc(virg(d.dose))}"></label><label>Dose máxima do rótulo por litro (${esc(un)})<input name="maxima" inputmode="decimal" maxlength="10" value="${esc(virg(d.maxima))}"></label><p class="dica">Dose em branco tira o cadastro.</p>`,
    async envia(f) { await S.api.rpc('dedet7_dose', { p_produto: id, p: { dose: f.dose, maxima: f.maxima } }); esquece('doses'); atualiza(); toast('Dose salva'); } });
}

// ---------------------------------------------------------------- 6. a gestão confirma ou recusa (tela Recebido na porta)
SEC.comps = () => {
  if (!pode('receber')) return '';
  const l = pega('comps', () => S.api.rpc('dedet7_comprovantes', { p_espaco: S.espaco })); if (!ok(l) || !l.length) return '';
  return `<section class="bloco d7-comp"><h2>Pix com comprovante para confirmar (${l.length})</h2><ul class="curta">${l.map((r) => `<li><span><b>${brl(r.valor)}</b> · ${esc(r.cliente || '')}<small>nº ${esc(r.numero)} · ${esc(r.por || '')} · ${dataCurta(r.quando)}${r.meu ? ' · foi você que recebeu: outra pessoa confirma' : ''}</small></span><span><button type="button" class="link" data-d7="verComp" data-id="${esc(r.id)}">Ver foto</button>${r.meu || !S.ctx.grava ? '' : ` <button type="button" class="bt bt-pri" data-d7="confirma" data-id="${esc(r.id)}">Confirmar</button> <button type="button" class="bt" data-d7="recusa" data-id="${esc(r.id)}">Recusar</button>`}</span></li>`).join('')}</ul></section>`;
};
async function responde(id, sim, motivo) { await S.api.rpc('dedet_conferir', { p_id: id, p_ok: sim, p_obs: motivo || null }); esquece('comps', 'vis'); atualiza(); toast(sim ? 'Recebimento confirmado' : 'Recebimento recusado'); }

// ---------------------------------------------------------------- 4. contratos: N aplicações e valor por filial, cobrado da matriz
const contratos7 = () => pega('contratos', () => S.api.rpc('dedet7_contratos', { p_espaco: S.espaco }));
function editaContrato(k) {
  const preco = (id) => virg(k.unidades.find((u) => u.local_id === id)?.preco);
  janela({ titulo: `Contrato ${k.numero} · ${k.cliente}`, largo: true, botao: 'Salvar', corpo: `<label>Quantas aplicações o contrato tem<input name="aplicacoes" type="number" min="1" max="120" required value="${esc(k.aplicacoes || 12)}"></label>
    ${k.locais.length ? `<fieldset><legend>Valor por mês de cada filial (R$)</legend>${k.locais.map((l) => `<label>${esc(l.nome)}<input data-filial="${esc(l.id)}" inputmode="decimal" maxlength="12" value="${esc(preco(l.id))}"></label>`).join('')}<p class="dica">A soma vira a mensalidade do contrato, cobrada no nome de ${esc(k.cliente)} (matriz).</p></fieldset>` : '<p class="dica">Este cliente não tem filiais cadastradas. Cadastre em Locais dos clientes para pôr o valor de cada uma.</p>'}`,
  async envia(d, f) { await S.api.rpc('dedet7_contrato', { p_contrato: k.id, p: { aplicacoes: d.aplicacoes, unidades: [...f.querySelectorAll('[data-filial]')].map((i) => ({ local_id: i.dataset.filial, preco: i.value.trim() })) } }); esquece('contratos'); atualiza(); toast('Contrato salvo'); } });
}
const contratosT = {
  entra() { css(); esquece('contratos'); },
  render() {
    const cab = '<header class="cab"><div><h1>Aplicações por contrato</h1><p>Quantas aplicações cada contrato tem, quantas já foram feitas e o valor de cada filial. A cobrança sai no nome da matriz.</p></div></header>';
    const l = contratos7(); if (l === undefined) return `${cab}<p class="nada">Buscando…</p>`; if (!ok(l)) return `${cab}<p class="vazio">${esc(l.erro)}</p>`;
    if (!l.length) return `${cab}<p class="vazio">Nenhum contrato ativo. <a href="#/contratos">Criar um contrato</a></p>`;
    return cab + l.map((k) => `<section class="bloco d7-ct"><h2>${esc(k.cliente)} <span>contrato ${esc(k.numero)}</span></h2><p>${esc(k.titulo)}</p>
      <p><b>${k.aplicacoes ? `${k.feitas} de ${k.aplicacoes} aplicações feitas` : `${k.feitas} feitas; falta dizer quantas o contrato tem`}</b></p>
      ${k.unidades.length ? `<ul class="curta">${k.unidades.map((u) => `<li><span>${esc(u.nome)}</span><b>${brl(u.preco)}</b></li>`).join('')}</ul>` : ''}
      <p>Cobrança na matriz: <b>${brl(k.valor)}</b> por mês${k.dia ? `, dia ${Number(k.dia)}` : ''}</p>
      ${k.unidades.length && Math.abs(k.unidades.reduce((s, u) => s + Number(u.preco), 0) - Number(k.valor)) > 0.005 ? '<p class="tarde">A mensalidade mudou depois (reajuste ou edição) e não bate com a soma das filiais. Abra e salve para acertar.</p>' : ''}
      ${S.ctx.grava && pode('vender') ? `<button type="button" class="bt" data-d7="ct" data-id="${esc(k.id)}">Mudar</button>` : ''}</section>`).join('');
  },
};
export const rotas7 = { 'dedet-contratos': ['Aplicações por contrato', 'repete', contratosT] };
export const menu7 = [['dedet-contratos', 'Aplicações por contrato', 'repete']];
export function embrulha7(rotas) {
  const poe = (id, f, antes) => { const t = rotas[id]?.[2]; if (!t || t.d7) return; const r = t.render.bind(t); t.d7 = 1; t.render = (...a) => { const x = r(...a); let y = ''; try { y = f(); } catch (e) { console.error(e); } return antes ? x.replace('</header>', '</header>' + y) : x + y; }; };
  poe('dedet-recebidos', () => { css(); esquece('comps'); return secao('comps'); }, true);
  poe('dedet-produtos', () => { css(); return secao('doses'); });
}

if (doc) {
  const AC = {
    restr: (b) => editaRestr(b.dataset.id), verComp: (b) => verComp(b.dataset.id), dose: (b) => editaDose(b.dataset.id),
    ct: (b) => { const k = (M.get('contratos') || []).find((x) => x.id === b.dataset.id); if (k) editaContrato(k); },
    confirma: (b) => responde(b.dataset.id, true),
    recusa: (b) => janela({ titulo: 'Recusar o recebimento', botao: 'Recusar', corpo: '<label>O que não bateu<input name="m" required minlength="3" maxlength="200" placeholder="Ex.: o Pix não caiu na conta"></label>', envia: (d) => responde(b.dataset.id, false, d.m) }),
    focoMais: (b) => { const f = b.closest('[data-c7f]'); f.querySelector('[data-focos]').insertAdjacentHTML('beforeend', linhaFoco()); f.dataset.mexeu = '1'; },
    focoTira: (b) => { const f = b.closest('[data-c7f]'); f.dataset.mexeu = '1'; b.closest('.d7-foco').remove(); f.dispatchEvent(new Event('input', { bubbles: true })); },
  };
  document.addEventListener('click', async (e) => { const b = e.target.closest?.('[data-d7]'); if (!b || !AC[b.dataset.d7]) return; e.preventDefault(); try { await AC[b.dataset.d7](b); } catch (x) { toast(x.message, 'erro'); } });
  document.addEventListener('input', (e) => {
    const t = e.target, f = t.closest?.('[data-c7f]'); if (f) f.dataset.mexeu = '1';
    const p = t.closest?.('.dd-prod'); if (!p) return;
    if (t.matches('[data-c7l]')) { t.dataset.mexeu = '1'; conta(p, true); } else if (t.matches('[data-p=uso]')) conta(p, false);
  });
  document.addEventListener('change', async (e) => {
    const i = e.target.closest?.('[data-d7f]'), a = i?.files?.[0]; if (!a) return;
    try { await S.api.rpc('dedet7_comprovante', { p_recebido: i.dataset.d7f, p_foto: await encolhe(a, 1200, 390000) }); esquece('vis', 'comps'); atualiza(); toast('Comprovante anexado'); } catch (x) { toast(x.message, 'erro'); }
  });
  // a parte 5 anotou ou desfez um recebimento: a lista do comprovante busca de novo
  window.addEventListener('d5-refez', (e) => { const v = M.get('vis:' + e.detail); if (ok(v) && (lerVisita(e.detail)?.recebidos || []).filter((r) => !r.espera && r.situacao !== 'desfeito').length !== (v.recebidos || []).length) { esquece('vis:' + e.detail); atualiza(); } });
}

// ---------------------------------------------------------------- demonstração: dose, pragas em 3 visitas, iscas, tempo, restrições, contrato por filial e comprovante
function comprovanteDemo() {
  if (!doc) return null; const c = document.createElement('canvas'); c.width = 360; c.height = 480; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 360, 480); x.fillStyle = '#12213d'; x.font = 'bold 22px sans-serif'; x.fillText('Comprovante de Pix', 24, 48); x.font = '16px sans-serif';
  ['Exemplo da demonstração', 'Para: Escudo Verde', 'Valor: R$ 180,00', 'Pagamento concluído'].forEach((t, i) => x.fillText(t, 24, 96 + i * 34));
  return c.toDataURL('image/png');
}
export async function demo7(api, { ESPACO, db, vivos }) {
  const sql = (q, a = []) => db.query(q, a);
  const prods = (await sql('select id, nome from ans_dedet_produtos where espaco = $1', [ESPACO])).rows;
  for (const [n, d, m] of [['Piretroide CE', 10, 16], ['Cupinicida SC', 8, 10]]) { const p = prods.find((x) => x.nome === n); if (p) await api.rpc('dedet7_dose', { p_produto: p.id, p: { dose: String(d), maxima: String(m) } }); }
  // cliente da primeira aplicação de hoje que tem pontos: restrições, pragas em 3 visitas, iscas e tempo
  const ids = (vivos || []).map((v) => v.id);
  const [ap] = (await sql('select o.id, o.cliente_id, o.local_id, o.unidade_id from ans_pedidos o where o.id = any($1::uuid[]) and exists (select 1 from ans_dedet_pontos k where k.cliente_id = o.cliente_id) order by o.agendado limit 1', [ids])).rows;
  if (ap) {
    await api.rpc('dedet7_restricao', { p_espaco: ESPACO, p: { cliente_id: ap.cliente_id, local_id: ap.local_id, crianca: true, animal: true, horario: 'Cozinha só depois das 15h', obs: 'Gato fica na área de serviço: pedir para prender.' } });
    const ant = (await sql("select id from ans_pedidos where espaco = $1 and cliente_id = $2 and local_id is not distinct from $3 and etapa = 'concluido' order by concluido_em desc limit 2", [ESPACO, ap.cliente_id, ap.local_id])).rows;
    const pts = (await sql("select id from ans_dedet_pontos where cliente_id = $1 and tipo = 'isca' order by setor, codigo", [ap.cliente_id])).rows;
    const linhas = (a, b, c) => [{ ambiente: 'Cozinha', praga: 'Baratas', nivel: a }, { ambiente: 'Depósito', praga: 'Ratos e camundongos', nivel: b }, { ambiente: 'Área externa', praga: 'Formigas', nivel: c }];
    const niveis = [linhas(3, 2, 1), linhas(2, 2, 0)];
    for (const [i, o] of [...ant].reverse().entries()) await api.rpc('dedet7_aplic', { p_pedido: o.id, p: { focos: niveis[i], iscas: pts.map((p, j) => ({ ponto_id: p.id, qtd: String((i + j) % 3) })), tempo: { ceu: 'nublado', vento: 'calmo', temperatura: '24' } } }).catch(() => {});
    await api.rpc('dedet7_aplic', { p_pedido: ap.id, p: { focos: linhas(1, 1, 0) } }).catch(() => {});
    // contrato da matriz com duas filiais (a próxima visita fica longe: não mexe na agenda de hoje)
    const [cli] = (await sql('select c.id from ans_clientes c where c.espaco = $1 and c.id = $2', [ESPACO, ap.cliente_id])).rows;
    const filiais = [];
    for (const n of ['Filial Centro', 'Filial Shopping']) filiais.push((await sql('insert into ans_locais (espaco, cliente_id, nome) values ($1,$2,$3) returning id', [ESPACO, cli.id, n])).rows[0].id);
    const [ct] = (await sql("insert into ans_contratos (espaco, unidade_id, numero, cliente_id, titulo, cada_meses, inicio, proxima, hora, valor, dia_cobranca) select $1, $2, coalesce(max(numero),0) + 1, $3, 'Controle de pragas das filiais', 1, current_date - 60, current_date + 40, '07:00', 0, 10 from ans_contratos where espaco = $1 returning id", [ESPACO, ap.unidade_id, cli.id])).rows;
    await api.rpc('dedet7_contrato', { p_contrato: ct.id, p: { aplicacoes: '12', unidades: [{ local_id: filiais[0], preco: '250' }, { local_id: filiais[1], preco: '180' }] } });
  }
  // Pix recebido na porta com comprovante, esperando a gestão (anotado pelo aplicador)
  const foto = comprovanteDemo();
  const [v] = (await sql('select id, responsavel, (total - pago)::float f from ans_pedidos p where id = any($1::uuid[]) and total > pago and responsavel is not null and not exists (select 1 from ans_dedet_recebidos r where r.pedido_id = p.id) order by agendado limit 1', [ids])).rows;
  if (v && foto) {
    const r = await api.rpc('dedet_receber_porta', { p_pedido: v.id, p: { valor: String(Math.min(180, v.f)), forma: 'pix' } });
    await sql('update ans_dedet_recebidos set recebido_por = $2 where id = $1', [r.id, v.responsavel]);
    await api.rpc('dedet7_comprovante', { p_recebido: r.id, p_foto: foto });
  }
}
