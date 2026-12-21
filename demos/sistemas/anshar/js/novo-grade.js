// Anshar · conversão de unidade (compra em caixa ou saco, vende em unidade, kg ou caixa) e grade (tamanho × cor).
// As contas e as regras ficam no banco (16-grade.sql): o estoque e o custo ficam sempre na unidade base; a variação da grade é um produto ligado ao pai.
// Aqui ficam as telas (Grade, Caixa, saco e unidade) e as peças que as telas antigas chamam (venda rápida, pedido, chegou mercadoria, produtos).
import { esc, $, $$, ico, brl, num, campoNum, r2, qtdBR, janela, toast, plural, semAcento } from './util.js';
import { S, por, saldo, tem, pode, PLANOS, planoDe } from './ponte.js';
import { feito, desenhar, ir, filtrando } from './app.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="novo-grade.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'novo-grade.css'; document.head.append(l); }

// ---------------------------------------------------------------- o que vem do banco: unidades a mais, grades e variações (uma vez por empresa)
const G = { esp: null, pronto: false, vem: null, un: new Map(), grades: new Map(), vari: new Map(), filhos: new Map() };
export function prepGrade(forca = false) {
  if (!S.api) return Promise.resolve(false);
  if (!forca && G.esp === S.espaco && (G.pronto || G.vem)) return G.vem || Promise.resolve(false);
  G.esp = S.espaco;
  G.vem = Promise.all([S.api.listar('item_unidades', { ordem: [['fator']] }), S.api.listar('grades'), S.api.listar('variacoes')]).then(([u, g, v]) => {
    G.un = new Map(); u.forEach((x) => { const l = G.un.get(x.item_id) || []; l.push({ ...x, fator: Number(x.fator), preco: x.preco == null ? null : Number(x.preco) }); G.un.set(x.item_id, l); });
    G.grades = new Map(g.map((x) => [x.item_id, x])); G.vari = new Map(v.map((x) => [x.item_id, x])); G.filhos = new Map();
    v.forEach((x) => { const l = G.filhos.get(x.pai_id) || []; l.push(x); G.filhos.set(x.pai_id, l); });
    G.pronto = true; G.vem = null; return true;
  }).catch(() => { G.vem = null; return false; });
  return G.vem;
}
// chama na entrada da tela; redesenha uma vez quando chegar
export const prepTela = (rota) => prepGrade().then((novo) => { if (novo && location.hash.replace(/^#\/?/, '').startsWith(rota)) desenhar(true); });

export const ehPai = (id) => G.grades.has(id), ehVar = (id) => G.vari.has(id);
export const unidadesDe = (id, qual = 'venda') => (G.un.get(id) || []).filter((u) => !qual || u[qual]);
const unDe = (id, s) => (G.un.get(id) || []).find((u) => u.sigla === String(s || '').toUpperCase());
const r3 = (x) => Math.round(x * 1000) / 1000;
const filhosDe = (pai) => {
  const g = G.grades.get(pai), l = (G.filhos.get(pai) || []).filter((v) => por('itens', v.item_id));
  return g ? l.sort((a, b) => g.valores1.indexOf(a.v1) - g.valores1.indexOf(b.v1) || (g.valores2 || []).indexOf(a.v2) - (g.valores2 || []).indexOf(b.v2)) : l;
};
export const fatorDe = (l) => (l?.un ? Number(l.fator) || unDe(l.item_id, l.un)?.fator || 1 : 1);
export const qBase = (l) => r3(Number(l.qtd || 0) * fatorDe(l));
// linhas de venda/pedido na unidade base: para conferir estoque
export const emBase = (linhas) => linhas.map((l) => (l.un ? { ...l, qtd: qBase(l) } : l));
// esconde as variações quando não há busca: o pai aparece no lugar (com a grade ao tocar)
export const naLista = (i, texto) => !ehVar(i.id) || !!texto;
// na busca de item: a variação só aparece se o código dela foi lido ou digitado inteiro
export const naBusca = (i, t) => !ehVar(i.id) || (!!i.codigo && semAcento(i.codigo) === semAcento(String(t || '').trim()));

// ---------------------------------------------------------------- linha vendida em outra unidade (venda rápida e pedido)
const nomeUn = (it, u) => `${it.nome} (${u.sigla} ${qtdBR(u.fator)} ${it.unidade})`;
const precoUn = (it, u) => (u.preco != null ? u.preco : r2(Number(it.preco) * u.fator));
export function trocaUn(l, sigla) {
  const it = por('itens', l.item_id); if (!it) return; const u = unDe(it.id, sigla);
  if (!u) { delete l.un; delete l.fator; l.preco = Number(it.preco); l.descricao = it.nome; l.auto = true; l.tab = ''; return; }
  l.un = u.sigla; l.fator = u.fator; l.preco = precoUn(it, u); l.descricao = nomeUn(it, u); l.auto = false; l.tab = '';
}
// seletor de unidade da linha: só aparece se o produto vende em mais de uma
export function unLinha(l, n, ed = true) {
  const it = por('itens', l.item_id), us = it ? unidadesDe(it.id) : [];
  if (!us.length) return l.un ? `<small class="gr-un-t">${esc(l.un)}: ${qtdBR(qBase(l))} ${esc(it?.unidade || '')}</small>` : '';
  if (!ed) return `<small class="gr-un-t">${esc(l.un || it.unidade)}${l.un ? `, ${qtdBR(qBase(l))} ${esc(it.unidade)}` : ''}</small>`;
  return `<label class="gr-un"><span class="so-leitor">Unidade de ${esc(it.nome)}</span><select data-gun="${n}">${[`<option value="">${esc(it.unidade)}</option>`, ...us.map((u) => `<option value="${u.sigla}" ${u.sigla === l.un ? 'selected' : ''}>${esc(u.sigla)} ${qtdBR(u.fator)}</option>`)].join('')}</select></label>${l.un ? `<small class="gr-un-t">sai ${qtdBR(qBase(l))} ${esc(it.unidade)} do estoque</small>` : ''}`;
}
// código de barras da caixa ou do saco lido no balcão: entra na unidade certa
export function unPorCodigo(t) { const c = semAcento(String(t || '').trim()); if (!c) return null; for (const [id, l] of G.un) { const u = l.find((x) => x.codigo && semAcento(x.codigo) === c); if (u && por('itens', id)?.ativo) return { item: por('itens', id), u }; } return null; }
export function vendaCodigo(V, [n, t]) {
  const k = unPorCodigo(t); if (!k) return false;
  const ja = V.itens.find((x) => x.item_id === k.item.id && x.un === k.u.sigla);
  if (ja) ja.qtd += n || 1; else { const l = { item_id: k.item.id, qtd: n || 1 }; trocaUn(l, k.u.sigla); V.itens.push(l); }
  return true;
}
// linha do pedido que veio do banco: mostra na unidade em que foi vendida
export const COLS_PI = 'id,espaco,pedido_id,item_id,ordem,descricao,qtd,preco,un,fator,qtd_un,preco_un';
export const linhaDoBanco = (i) => (i.un ? { item_id: i.item_id, descricao: i.descricao, qtd: Number(i.qtd_un), preco: Number(i.preco_un), un: i.un, fator: Number(i.fator) } : { item_id: i.item_id, descricao: i.descricao, qtd: Number(i.qtd), preco: Number(i.preco) });

// ---------------------------------------------------------------- chegou mercadoria: caixa/saco na compra
// a linha guarda qtd e custo na unidade escolhida; o banco converte para a base
export const unCompra = (id, custoBase) => { const u = unidadesDe(id, 'compra')[0]; return u ? { un: u.sigla, custo: r2((custoBase || 0) * u.fator) } : {}; };
export function trocaUnE(l, sigla) { const f0 = fatorDe({ item_id: l.id, un: l.un }), u = unDe(l.id, sigla), f1 = u ? u.fator : 1; l.custo = r2((Number(l.custo) || 0) * (f1 / f0)); if (u) l.un = u.sigla; else delete l.un; delete l.caixa; }
export function unEntrada(l, n) {
  const it = por('itens', l.id), us = it ? unidadesDe(it.id, '') : []; if (!us.length) return '';
  return `<label class="gr-un"><span class="so-leitor">Chegou em</span><select data-gune="${n}">${[`<option value="">${esc(it.unidade)}</option>`, ...us.map((u) => `<option value="${u.sigla}" ${u.sigla === l.un ? 'selected' : ''}>${esc(u.sigla)} com ${qtdBR(u.fator)} ${esc(it.unidade)}</option>`)].join('')}</select></label>${l.un ? `<small class="gr-un-t">entram ${qtdBR(r3(Number(l.qtd || 0) * fatorDe({ item_id: l.id, un: l.un })))} ${esc(it.unidade)}, a ${brl((Number(l.custo) || 0) / fatorDe({ item_id: l.id, un: l.un }))} cada</small>` : ''}`;
}
// para conferir margem e custo: a linha da entrada na base
export const baseE = (l) => (l.un ? { ...l, qtd: r3(l.qtd * fatorDe({ item_id: l.id, un: l.un })), custo: l.custo / fatorDe({ item_id: l.id, un: l.un }) } : l);
export const fatorE = (l) => fatorDe({ item_id: l.id, un: l.un });
// busca da entrada: pais da grade no lugar das variações; código da caixa também acha
export const buscaE = (lista, t) => { const pais = S.D.itens.filter((i) => i.ativo && ehPai(i.id)), k = unPorCodigo(t); return [...(k ? [{ id: `un:${k.item.id}:${k.u.sigla}`, nome: `${k.item.nome} (${k.u.sigla})`, det: `caixa com ${qtdBR(k.u.fator)}` }] : []), ...[...lista.filter((i) => naBusca(i, t)), ...pais].filter((i) => !t || semAcento(`${i.nome} ${i.codigo || ''}`).includes(semAcento(t))).slice(0, 8).map((i) => ({ id: i.id, nome: i.nome, det: ehPai(i.id) ? 'grade: escolha tamanho e cor' : `tem ${qtdBR(saldo(i.id))}` }))]; };

// ---------------------------------------------------------------- escolher na grade (venda, pedido, entrada)
// chama cb([{ item, qtd }]); devolve true se o item era pai de grade
export function pegaGrade(i, cb, { titulo = 'Escolha tamanho e cor', botao = 'Pôr na venda', unidade = S.unidade, entrada = false } = {}) {
  if (!i || !ehPai(i.id)) return false;
  const g = G.grades.get(i.id), fs = filhosDe(i.id).filter((v) => por('itens', v.item_id)?.ativo), v2s = g.valores2?.length ? g.valores2 : [''];
  if (!fs.length) { toast(`${i.nome} não tem variação ativa. Abra a grade em Estoque.`, 'erro'); return true; }
  const cel = (a, b) => { const v = fs.find((x) => x.v1 === a && x.v2 === b); if (!v) return `<span class="gr-cel gr-nao">${b ? esc(b) : ''}<small>não tem</small></span>`; const it = por('itens', v.item_id), q = saldo(it.id, unidade), pr = Number(it.preco) !== Number(i.preco);
    return `<label class="gr-cel ${q <= 0 && !entrada ? 'gr-zero' : ''}">${b ? `<b>${esc(b)}</b>` : ''}<small>${q <= 0 ? 'sem estoque' : `tem ${qtdBR(q)}`}${pr ? ` · ${brl(it.preco)}` : ''}</small><input type="number" min="0" step="1" inputmode="numeric" name="q_${it.id}" aria-label="${esc(`${g.eixo1} ${a}${b ? `, ${g.eixo2} ${b}` : ''}`)}"></label>`; };
  const corpo = `<p class="dica">${esc(i.nome)}: escreva quantas de cada${entrada ? ' chegaram' : ''}. ${entrada ? '' : 'Toque no número para somar uma.'}</p><div class="gr-pega">${g.valores1.map((a) => `<fieldset class="gr-linha"><legend>${esc(g.eixo1)} ${esc(a)}</legend><div class="gr-cels">${v2s.map((b) => cel(a, b)).join('')}</div></fieldset>`).join('')}</div><p class="gr-soma" data-gs>Nenhuma peça escolhida.</p>`;
  janela({ titulo: `${titulo}: ${i.nome}`, largo: true, botao, corpo,
    aoAbrir(d) { const soma = () => { const t = $$('input[name^=q_]', d).reduce((a, x) => a + Math.max(0, Number(x.value) || 0), 0); $('[data-gs]', d).textContent = t ? `${plural(t, 'peça escolhida', 'peças escolhidas')}.` : 'Nenhuma peça escolhida.'; };
      $$('input[name^=q_]', d).forEach((x) => { x.oninput = soma; }); if (!entrada) $$('.gr-cel small', d).forEach((s) => { s.onclick = () => { const x = $('input', s.closest('.gr-cel')); x.value = (Number(x.value) || 0) + 1; soma(); }; }); $('input[name^=q_]', d)?.focus(); },
    envia(d) { const l = Object.entries(d).filter(([k, v]) => k.startsWith('q_') && Number(v) > 0).map(([k, v]) => ({ item: por('itens', k.slice(2)), qtd: Number(v) })); if (!l.length) throw new Error('Escreva a quantidade de pelo menos um tamanho.'); cb(l); desenhar(true); } });
  return true;
}

// ---------------------------------------------------------------- produtos: linha da lista e botões
export function infoGrade(i) {
  if (ehPai(i.id)) { const g = G.grades.get(i.id), fs = filhosDe(i.id).filter((v) => por('itens', v.item_id)?.ativo), q = fs.reduce((a, v) => a + Math.max(0, saldo(v.item_id)), 0);
    return `<small class="gr-info">Grade ${esc(g.eixo1)}${g.eixo2 ? ` × ${esc(g.eixo2)}` : ''}: ${plural(fs.length, 'variação', 'variações')}${tem('estoque') ? `, ${qtdBR(q)} ${esc(i.unidade)} no estoque` : ''}. <a href="#/grade/${i.id}">Ver a grade</a></small>`; }
  if (ehVar(i.id)) { const v = G.vari.get(i.id); return `<small class="gr-info">Variação de <a href="#/grade/${v.pai_id}">${esc(por('itens', v.pai_id)?.nome || 'grade')}</a></small>`; }
  const us = unidadesDe(i.id, ''); return us.length ? `<small class="gr-info">${us.map((u) => `${esc(u.sigla)} = ${qtdBR(u.fator)} ${esc(i.unidade)}${u.venda ? ` · ${brl(precoUn(i, u))}` : ' · só compra'}`).join('; ')}</small>` : '';
}
export const botaoUn = (i) => (i.tipo === 'produto' && i.ativo && tem('estoque') && pode('estoque') && S.ctx.grava && !ehPai(i.id) && !ehVar(i.id) ? `<button class="link" data-a="grUn" data-id="${i.id}">Caixa e saco</button>` : '');
export const acoesCad = { grUn(b) { editarUnidades(b.dataset.id); } };

// ---------------------------------------------------------------- cadastro das unidades de um produto
export function editarUnidades(id, depois) {
  const it = por('itens', id); if (!it) return; const us = [...unidadesDe(id, ''), {}, {}].slice(0, Math.max(2, unidadesDe(id, '').length + 1));
  const bloco = (u, n) => `<fieldset class="gr-u"><legend>${u.sigla ? `Unidade ${esc(u.sigla)}` : 'Outra unidade'}</legend><div class="gr-u-c"><label>Nome curto<input name="s${n}" maxlength="6" value="${esc(u.sigla || '')}" placeholder="CX, SC, FD, RL"></label><label>Quantos ${esc(it.unidade)} em 1<input name="f${n}" inputmode="decimal" value="${campoNum(u.fator)}" placeholder="Ex.: 12"></label><label>Preço de 1<input name="p${n}" inputmode="decimal" value="${u.preco == null ? '' : campoNum(u.preco)}" placeholder="proporcional"></label><label>Código de barras<input name="c${n}" maxlength="60" value="${esc(u.codigo || '')}"></label></div><label class="caixinha"><input type="checkbox" name="v${n}" ${u.venda !== false ? 'checked' : ''}><span>Vende nesta unidade</span></label><label class="caixinha"><input type="radio" name="compra" value="${n}" ${u.compra ? 'checked' : ''}><span>Compra nesta unidade (vem marcada em Chegou mercadoria)</span></label></fieldset>`;
  janela({ titulo: `Caixa, saco e unidade: ${it.nome}`, largo: true, botao: 'Salvar unidades', corpo: `<p>O estoque e o custo ficam em <b>${esc(it.unidade)}</b> (a unidade do cadastro, ${brl(it.preco)} cada). Ponha aqui a caixa, o saco, o fardo ou o rolo: quantos ${esc(it.unidade)} cabem em cada um e, se quiser, um preço só dele.</p><div data-gu>${us.map(bloco).join('')}</div><button type="button" class="link" data-a2="maisU">Pôr outra unidade</button><label class="caixinha"><input type="radio" name="compra" value="" ${unidadesDe(id, 'compra').length ? '' : 'checked'}><span>Compra em ${esc(it.unidade)} mesmo</span></label><p class="dica">Preço vazio = ${brl(it.preco)} × a quantidade. Para tirar uma unidade, apague o nome dela.</p>`,
    aoAbrir(d) { let n = us.length; $('[data-a2=maisU]', d).onclick = () => { if (n >= 10) return; $('[data-gu]', d).insertAdjacentHTML('beforeend', bloco({}, n++)); }; },
    async envia(d) {
      const l = []; for (let n = 0; n < 10; n++) { if (!(`s${n}` in d) || !d[`s${n}`].trim()) continue; l.push({ sigla: d[`s${n}`].trim().toUpperCase(), fator: num(d[`f${n}`]), preco: d[`p${n}`].trim() ? num(d[`p${n}`]) : null, codigo: d[`c${n}`].trim() || null, venda: !!d[`v${n}`], compra: d.compra === String(n) }); }
      await S.api.rpc('unidades_salvar', { p_espaco: S.espaco, p_item: id, p: l }); await prepGrade(true); CV.zera(); await feito(l.length ? `${it.nome}: ${plural(l.length, 'unidade salva', 'unidades salvas')}` : `${it.nome} vende só em ${it.unidade}`); depois?.();
    } });
}

// ---------------------------------------------------------------- peças das telas
const aqui = (rota) => location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] === rota;
const cab = (t, sub = '', dir = '') => `<header class="cab"><div><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${dir ? `<div class="cab-dir">${dir}</div>` : ''}</header>`;
const trava = (t, txt) => { const p = PLANOS[planoDe('estoque')]; return `${cab(t)}<div class="vazio"><p>${txt}</p><p>Faz parte do plano ${p.nome}, R$ ${p.mensal} por mês. Tudo o que você já cadastrou continua igual.</p>${pode('dono') ? '<a class="bt bt-pri" href="#/ajustes?aba=plano">Ver os planos</a>' : ''}</div>`; };
const espera = (st) => (st.erro ? `<p class="vazio">Não deu para abrir: ${esc(st.erro)} <button class="link" data-a="denovo">Tentar de novo</button></p>` : '<p class="nada carregando">Carregando…</p>');
const grava = () => pode('estoque') && S.ctx.grava;
function fonte(rota, busca) {
  const st = { k: null, d: null, erro: null };
  st.pega = (k) => { if (st.k === k) return st; st.k = k; st.d = null; st.erro = null; busca().then((d) => { if (st.k === k) { st.d = d; if (aqui(rota)) desenhar(true); } }).catch((e) => { if (st.k === k) { st.erro = e.message; if (aqui(rota)) desenhar(true); } }); return st; };
  st.zera = () => { st.k = null; }; return st;
}
const PERIODOS = [[30, '30 dias'], [90, '90 dias'], [365, '1 ano']];

// ---------------------------------------------------------------- tela Grade: lista somada pelo pai, e a grade de um produto
const gf = { texto: '', dias: 30 }, gv = { ver: 'saldo' };
const GL = fonte('grade', () => S.api.rpc('grade_resumo', { p_espaco: S.espaco, p_unidade: S.unidade, p_dias: gf.dias, p_texto: gf.texto || null }));
let GP = null; // grade aberta
const GV = fonte('grade', () => S.api.rpc('grade_ver', { p_espaco: S.espaco, p_pai: GP, p_unidade: S.unidade, p_dias: gf.dias }));
const VER = { saldo: 'Estoque', vendido: 'Vendido', preco: 'Preço', codigo: 'Código' };

function editarGrade(pai) {
  const i = pai ? por('itens', pai) : null, g = pai ? G.grades.get(pai) : null;
  const pre = [['P, M, G, GG', 'P M G GG'], ['PP, P, M, G, GG, XGG', 'PP ao XGG'], ['34, 36, 38, 40, 42, 44, 46, 48', '34 ao 48'], ['Único', 'Tamanho único']];
  janela({ titulo: pai ? `Editar grade: ${i.nome}` : 'Nova grade', largo: true, botao: pai ? 'Salvar grade' : 'Criar a grade', corpo: `<label>Nome do produto<input name="nome" required maxlength="140" value="${esc(i?.nome || '')}" placeholder="Ex.: Camiseta básica" autofocus></label>
    <div class="dois"><label>Código (vira o começo do código de cada variação)<input name="codigo" maxlength="40" value="${esc(i?.codigo || '')}" placeholder="Ex.: CAM"></label><label>Categoria<input name="categoria" maxlength="40" value="${esc(i?.categoria || '')}"></label></div>
    <div class="dois"><label>Preço de venda<input name="preco" inputmode="decimal" required value="${campoNum(i?.preco)}"></label><label>Quanto custa para você<input name="custo" inputmode="decimal" value="" placeholder="${pai ? 'sem mudar' : '0,00'}"></label></div>
    <fieldset class="gr-eixo"><legend>Primeiro eixo</legend><div class="dois"><label>Nome<input name="eixo1" maxlength="20" value="${esc(g?.eixo1 || 'Tamanho')}"></label><label>Valores, separados por vírgula<input name="valores1" required value="${esc((g?.valores1 || []).join(', '))}" placeholder="P, M, G, GG"></label></div><p class="gr-pre">${pre.map(([v, n]) => `<button type="button" class="bt bt-mini" data-pre="${esc(v)}">${esc(n)}</button>`).join('')}</p></fieldset>
    <fieldset class="gr-eixo"><legend>Segundo eixo (opcional)</legend><div class="dois"><label>Nome<input name="eixo2" maxlength="20" value="${esc(g ? g.eixo2 || '' : 'Cor')}" placeholder="Cor"></label><label>Valores, separados por vírgula<input name="valores2" value="${esc((g?.valores2 || []).join(', '))}" placeholder="Branca, Preta, Azul"></label></div><p class="dica">Deixe em branco para uma grade de um eixo só (ex.: calça 38 a 46).</p></fieldset>
    <p class="gr-soma" data-gp></p><p class="dica">Cada combinação vira um produto com código, estoque e preço próprios. O preço do produto vale para todas; o preço diferente de um tamanho você põe depois, em Preços e códigos. Tirar um valor arquiva as variações dele (as vendas continuam no histórico).</p>`,
    aoAbrir(d) { const v = () => { const a = d.querySelector('[name=valores1]').value.split(',').map((x) => x.trim()).filter(Boolean), b = d.querySelector('[name=eixo2]').value.trim() ? d.querySelector('[name=valores2]').value.split(',').map((x) => x.trim()).filter(Boolean) : [], n = a.length * Math.max(1, b.length);
        $('[data-gp]', d).textContent = n ? `Vão ser ${plural(n, 'variação', 'variações')}: ${a.slice(0, 3).flatMap((x) => (b.length ? b.slice(0, 2).map((y) => `${x} ${y}`) : [x])).join(', ')}${n > 6 ? '…' : ''}` : ''; };
      $$('input', d).forEach((x) => { x.addEventListener('input', v); }); $$('[data-pre]', d).forEach((b) => { b.onclick = () => { d.querySelector('[name=valores1]').value = b.dataset.pre; v(); }; }); v(); },
    async envia(d) {
      const sep = (s) => s.split(',').map((x) => x.trim()).filter(Boolean), e2 = d.eixo2.trim();
      const id = await S.api.rpc('grade_salvar', { p_espaco: S.espaco, p: { id: pai || null, nome: d.nome.trim(), codigo: d.codigo.trim() || null, categoria: d.categoria.trim() || null, preco: num(d.preco), custo: d.custo.trim() ? num(d.custo) : null, unidade: i?.unidade || 'un', eixo1: d.eixo1.trim() || 'Tamanho', eixo2: e2 && sep(d.valores2).length ? e2 : null, valores1: sep(d.valores1), valores2: e2 ? sep(d.valores2) : [] } });
      await prepGrade(true); GL.zera(); GV.zera(); await feito(pai ? 'Grade salva' : 'Grade criada', 'itens'); ir('#/grade/' + id);
    } });
}
function precosCodigos(d0) {
  const g = d0.grade, pai = d0.pai, vs = d0.variacoes, nome = (v) => `${v.v1}${v.v2 ? ` ${v.v2}` : ''}`;
  janela({ titulo: `Preços e códigos: ${pai.nome}`, largo: true, botao: 'Salvar tudo', corpo: `<p>Preço em branco = o do produto (${brl(pai.preco)}), e acompanha quando ele mudar. Desmarque a variação que você não vende mais.</p>
    <div class="gr-soma-p"><label>Somar ao preço de<select name="_v1"><option value="">todos</option>${g.valores1.map((a) => `<option>${esc(a)}</option>`).join('')}</select></label><label>Quanto (R$)<input name="_mais" inputmode="decimal" class="medio" placeholder="5,00"></label><button type="button" class="bt bt-mini" data-soma>Aplicar</button></div>
    <div class="rola"><table class="tab"><thead><tr><th>${esc(g.eixo1)}${g.eixo2 ? ` e ${esc(g.eixo2)}` : ''}</th><th>Código</th><th class="d">Preço</th><th>Vende</th></tr></thead><tbody>${vs.map((v) => `<tr data-v1="${esc(v.v1)}"><td>${esc(nome(v))}</td><td data-l="Código"><input name="c_${v.item_id}" maxlength="60" value="${esc(v.codigo || '')}" aria-label="Código de ${esc(nome(v))}"></td><td class="d" data-l="Preço"><input class="medio" name="p_${v.item_id}" inputmode="decimal" value="${v.preco_proprio ? campoNum(v.preco) : ''}" placeholder="${campoNum(pai.preco)}" aria-label="Preço de ${esc(nome(v))}"></td><td data-l="Vende"><input type="checkbox" name="a_${v.item_id}" ${v.ativo ? 'checked' : ''} aria-label="Vende ${esc(nome(v))}"></td></tr>`).join('')}</tbody></table></div>`,
    aoAbrir(d) { $('[data-soma]', d).onclick = () => { const a = $('[name=_v1]', d).value, m = num($('[name=_mais]', d).value); if (!m) return; $$('tbody tr', d).forEach((tr) => { if (a && tr.dataset.v1 !== a) return; const x = $('input[name^=p_]', tr); x.value = campoNum(r2((x.value.trim() ? num(x.value) : Number(pai.preco)) + m)); }); }; },
    async envia(d) { const l = vs.map((v) => ({ item_id: v.item_id, codigo: d[`c_${v.item_id}`].trim() || null, preco: d[`p_${v.item_id}`].trim() ? num(d[`p_${v.item_id}`]) : null, ativo: !!d[`a_${v.item_id}`] }));
      const n = await S.api.rpc('grade_variacoes', { p_espaco: S.espaco, p_pai: pai.id, p: l }); GV.zera(); GL.zera(); await prepGrade(true); await feito(`${plural(n, 'variação salva', 'variações salvas')}`, 'itens'); } });
}
function matriz(d) {
  const g = d.grade, v2s = g.valores2?.length ? g.valores2 : [''], pega = (a, b) => d.variacoes.find((x) => x.v1 === a && x.v2 === b), soma = (l, k) => l.reduce((s, x) => s + (x && x.ativo ? Number(x[k] || 0) : 0), 0), mostra = gv.ver === 'vendido' && !d.ve_venda ? 'saldo' : gv.ver;
  const val = (v) => { if (!v) return '<span class="nada">—</span>'; if (!v.ativo) return '<span class="nada">fora</span>'; if (mostra === 'preco') return `<span class="${v.preco_proprio ? 'gr-proprio' : ''}">${brl(v.preco)}</span>`; if (mostra === 'codigo') return esc(v.codigo || '—');
    const q = Number(v[mostra] || 0); return mostra === 'saldo' ? `<span class="${q <= 0 ? 'deve' : q <= Number(v.minimo) ? 'tarde' : ''}">${qtdBR(q)}</span>` : qtdBR(q); };
  const tot = ['saldo', 'vendido'].includes(mostra);
  return `<div class="gr-mat-w"><table class="tab gr-mat"><thead><tr><th>${esc(g.eixo1)}${g.eixo2 ? ` \\ ${esc(g.eixo2)}` : ''}</th>${v2s.map((b) => `<th class="d">${esc(b || VER[mostra])}</th>`).join('')}${tot && v2s.length > 1 ? '<th class="d">Total</th>' : ''}</tr></thead><tbody>${g.valores1.map((a) => { const l = v2s.map((b) => pega(a, b));
    return `<tr><th scope="row">${esc(a)}</th>${v2s.map((b, k) => `<td class="d" data-l="${esc(b || VER[mostra])}">${val(l[k])}</td>`).join('')}${tot && v2s.length > 1 ? `<td class="d gr-t" data-l="Total"><b>${qtdBR(soma(l, mostra))}</b></td>` : ''}</tr>`; }).join('')}${tot ? `<tr class="gr-tl"><th scope="row">Total</th>${v2s.map((b) => `<td class="d" data-l="${esc(b || 'Total')}"><b>${qtdBR(soma(g.valores1.map((a) => pega(a, b)), mostra))}</b></td>`).join('')}${v2s.length > 1 ? `<td class="d gr-t" data-l="Total geral"><b>${qtdBR(soma(d.variacoes, mostra))}</b></td>` : ''}</tr>` : ''}</tbody></table></div>`;
}
const telaGrade = {
  entra({ a }) { GP = a || null; prepTela('grade'); },
  render({ a }) {
    const t = 'Grade (tamanho e cor)'; if (!tem('estoque')) return trava(t, 'Cadastre a roupa ou o calçado uma vez e o Anshar cria cada tamanho e cor, com código, estoque e preço. Na venda, você escolhe na grade.');
    return a ? this.um(a) : this.lista();
  },
  lista() {
    const st = GL.pega(`${S.unidade}|${gf.dias}|${gf.texto}|${S.D.saldos?.length || 0}`), un = S.D.unidades.length > 1 ? ` em ${esc(por('unidades', S.unidade)?.nome || '')}` : '';
    const topo = `${cab('Grade (tamanho e cor)', `Cada tamanho e cor tem código, estoque e preço. Aqui aparece somado por produto${un}.`, `<a class="bt" href="#/conversao">${ico('chegou')}Caixa, saco e unidade</a>${grava() ? '<button class="bt bt-pri" data-a="grNova">Nova grade</button>' : ''}`)}
      <div class="filtros"><label class="so-leitor" for="grb">Buscar</label><input id="grb" data-gfiltro type="search" placeholder="Nome, código ou categoria" value="${esc(gf.texto)}"><div class="troca" role="group" aria-label="Período">${PERIODOS.map(([d, n]) => `<button class="bt" data-a="grDias" data-d="${d}" aria-pressed="${gf.dias === d}">${n}</button>`).join('')}</div></div>`;
    if (!st.d) return topo + espera(st);
    const l = st.d.slice(0, 100), vv = l.some((x) => x.vendido != null), s = (k) => l.reduce((a, x) => a + Number(x[k] || 0), 0);
    if (!l.length) return `${topo}<div class="vazio"><p>${gf.texto ? 'Nada com essa busca.' : 'Nenhum produto com grade ainda.'}</p>${!gf.texto && grava() ? '<p>Escreva o nome, os tamanhos e as cores: o Anshar cria cada combinação de uma vez.</p><button class="bt bt-pri" data-a="grNova">Criar a primeira grade</button>' : ''}</div>`;
    return `${topo}<div class="tres-n"><div><b>${l.length}</b><span>${l.length === 1 ? 'produto com grade' : 'produtos com grade'}</span></div><div><b>${qtdBR(s('estoque'))}</b><span>peças no estoque</span></div>${vv ? `<div><b>${qtdBR(s('vendido'))}</b><span>vendidas em ${PERIODOS.find((x) => x[0] === gf.dias)[1]}</span></div><div><b>${brl(s('valor'))}</b><span>vendido em dinheiro</span></div>` : ''}</div>
      <div class="rola"><table class="tab"><thead><tr><th>Produto</th><th>Grade</th><th class="d">No estoque</th><th class="d">Sem estoque</th>${vv ? '<th class="d">Vendidas</th><th class="d">Valor</th>' : ''}<th></th></tr></thead><tbody>${l.map((x) => `<tr class="${x.ativo ? '' : 'nada'}"><td><a href="#/grade/${x.id}">${esc(x.nome)}</a>${[x.codigo, x.categoria].some(Boolean) ? `<small>${esc([x.codigo, x.categoria].filter(Boolean).join(', '))}</small>` : ''}</td><td data-l="Grade">${esc(x.eixo1)} ${x.n1}${x.eixo2 ? ` × ${esc(x.eixo2)} ${x.n2}` : ''} = ${plural(Number(x.variacoes), 'variação', 'variações')}</td><td class="d" data-l="No estoque">${qtdBR(x.estoque)}</td><td class="d" data-l="Sem estoque"><span class="${Number(x.zeradas) ? 'deve' : ''}">${qtdBR(x.zeradas)}</span></td>${vv ? `<td class="d" data-l="Vendidas">${qtdBR(x.vendido)}</td><td class="d" data-l="Valor">${brl(x.valor)}</td>` : ''}<td class="ac"><a class="bt bt-mini" href="#/grade/${x.id}">Ver a grade</a></td></tr>`).join('')}</tbody></table></div>${st.d.length > 100 ? '<p class="dica">Mostrando 100. Busque pelo nome para achar os outros.</p>' : ''}`;
  },
  um(a) {
    GP = a; const st = GV.pega(`${a}|${S.unidade}|${gf.dias}|${S.D.saldos?.length || 0}|${S.D.itens.length}`); if (!st.d) return cab('Grade') + espera(st);
    const d = st.d, p = d.pai, at = d.variacoes.filter((v) => v.ativo), q = at.reduce((s, v) => s + Number(v.saldo), 0), ven = at.reduce((s, v) => s + Number(v.vendido || 0), 0), zer = at.filter((v) => Number(v.saldo) <= 0).length;
    const vers = Object.entries(VER).filter(([k]) => k !== 'vendido' || d.ve_venda);
    return `${cab(esc(p.nome), `${[p.codigo, p.categoria].filter(Boolean).map(esc).join(', ')}${p.codigo || p.categoria ? '. ' : ''}${brl(p.preco)} cada${S.D.unidades.length > 1 ? `. Estoque de ${esc(por('unidades', S.unidade)?.nome || '')}` : ''}.`, `<a class="bt" href="#/grade">${ico('voltar')}Todas as grades</a>${grava() ? `<button class="bt" data-a="grPrecos">Preços e códigos</button><button class="bt" data-a="grEdita" data-id="${p.id}">Editar grade</button>` : ''}${pode('estoque') && S.ctx.grava ? `<a class="bt bt-pri" href="#/entrada">${ico('chegou')}Chegou mercadoria</a>` : ''}`)}
      <div class="tres-n"><div><b>${qtdBR(q)}</b><span>peças no estoque</span></div><div><b class="${zer ? 'deve' : ''}">${zer}</b><span>${zer === 1 ? 'variação sem estoque' : 'variações sem estoque'}</span></div>${d.ve_venda ? `<div><b>${qtdBR(ven)}</b><span>vendidas em ${PERIODOS.find((x) => x[0] === gf.dias)?.[1] || `${d.dias} dias`}</span></div>` : ''}<div><b>${at.length}</b><span>de ${d.variacoes.length} variações à venda</span></div></div>
      <div class="filtros"><div class="troca" role="group" aria-label="Mostrar na grade">${vers.map(([k, n]) => `<button class="bt" data-a="grVer" data-v="${k}" aria-pressed="${gv.ver === k}">${k === 'vendido' ? `Vendido em ${PERIODOS.find((x) => x[0] === gf.dias)?.[1] || ''}` : n}</button>`).join('')}</div>${gv.ver === 'vendido' ? `<div class="troca" role="group" aria-label="Período">${PERIODOS.map(([x, n]) => `<button class="bt" data-a="grDias" data-d="${x}" aria-pressed="${gf.dias === x}">${n}</button>`).join('')}</div>` : ''}</div>
      ${matriz(d)}${gv.ver === 'saldo' ? '<p class="dica">Vermelho: sem estoque. Laranja: chegou no mínimo. Para dar entrada, use Chegou mercadoria e escolha o produto: a grade abre para escrever quantas de cada chegaram.</p>' : gv.ver === 'preco' ? '<p class="dica">Em destaque: preço próprio da variação. As outras acompanham o preço do produto.</p>' : ''}`;
  },
  digita(t) { if (t.matches('[data-gfiltro]')) { gf.texto = t.value; filtrando(); } },
  acoes: {
    denovo() { GL.zera(); GV.zera(); desenhar(true); }, grNova() { editarGrade(null); }, grEdita(b) { editarGrade(b.dataset.id); },
    grDias(b) { gf.dias = Number(b.dataset.d); desenhar(true); }, grVer(b) { gv.ver = b.dataset.v; desenhar(true); },
    grPrecos() { const st = GV.pega(GV.k); if (st.d) precosCodigos(st.d); },
  },
};

// ---------------------------------------------------------------- tela Caixa, saco e unidade
const cf = { texto: '' };
const CV = fonte('conversao', () => S.api.rpc('unidades_lista', { p_espaco: S.espaco, p_texto: cf.texto || null }));
const telaConv = {
  entra() { CV.zera(); prepTela('conversao'); },
  render() {
    const t = 'Caixa, saco e unidade'; if (!tem('estoque')) return trava(t, 'Compre em caixa ou saco e venda por unidade, quilo ou metro: o estoque e o custo ficam sempre certos na unidade menor.');
    const st = CV.pega(`${cf.texto}|${S.D.itens.length}`), busca = grava() ? `<div data-busca="prod" data-vazio="1" class="add"><label class="so-leitor" for="cvb">Pôr caixa ou saco num produto</label>${ico('mais')}<input id="cvb" autocomplete="off" placeholder="Pôr caixa ou saco num produto: nome ou código"><ul hidden></ul></div>` : '';
    const topo = `${cab(t, 'O estoque e o custo ficam na unidade do cadastro (un, kg, m). A caixa, o saco e o rolo dizem quantos cabem e podem ter preço próprio.', '<a class="bt" href="#/grade">Grade (tamanho e cor)</a>')}${busca}<div class="filtros"><label class="so-leitor" for="cvf">Filtrar</label><input id="cvf" data-cfiltro type="search" placeholder="Filtrar os produtos abaixo" value="${esc(cf.texto)}"></div>`;
    if (!st.d) return topo + espera(st);
    const l = st.d.slice(0, 100);
    if (!l.length) return `${topo}<div class="vazio"><p>${cf.texto ? 'Nada com esse filtro.' : 'Nenhum produto com caixa ou saco ainda.'}</p><p class="dica">Exemplos: cimento em kg com saco de 50 kg; parafuso por unidade com caixa de 100; fio em metro com rolo de 100 m.</p></div>`;
    return `${topo}<div class="rola"><table class="tab"><thead><tr><th>Produto</th><th>Estoque em</th><th>Outras unidades</th><th></th></tr></thead><tbody>${l.map((x) => `<tr><td>${esc(x.nome)}${x.codigo ? `<small>${esc(x.codigo)}</small>` : ''}</td><td data-l="Estoque em">${esc(x.unidade)}, ${brl(x.preco)}</td><td data-l="Outras unidades"><ul class="gr-chips">${(x.unidades || []).map((u) => `<li><b>${esc(u.sigla)}</b> = ${qtdBR(u.fator)} ${esc(x.unidade)}${u.venda ? ` · ${brl(u.preco ?? r2(Number(x.preco) * Number(u.fator)))}` : ''}${u.compra ? ' · compra' : ''}${u.venda ? '' : ' · só compra'}${u.codigo ? ` · ${esc(u.codigo)}` : ''}</li>`).join('')}</ul></td><td class="ac">${grava() ? `<button class="bt bt-mini" data-a="grUn" data-id="${x.id}">Mudar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>${st.d.length > 100 ? '<p class="dica">Mostrando 100. Filtre para achar os outros.</p>' : ''}`;
  },
  digita(t) { if (t.matches('[data-cfiltro]')) { cf.texto = t.value; filtrando(); } },
  buscas: { prod: (t) => S.D.itens.filter((i) => i.ativo && i.tipo === 'produto' && !ehPai(i.id) && !ehVar(i.id) && (!t || semAcento(`${i.nome} ${i.codigo || ''}`).includes(semAcento(t)))).slice(0, 8).map((i) => ({ id: i.id, nome: i.nome, det: `em ${i.unidade}${unidadesDe(i.id, '').length ? `, ${unidadesDe(i.id, '').map((u) => u.sigla).join(', ')}` : ''}` })) },
  escolhe: { prod(id) { editarUnidades(id); } },
  acoes: { ...acoesCad, denovo() { CV.zera(); desenhar(true); } },
};

export const rotas = { grade: ['Grade (tamanho e cor)', 'itens', telaGrade], conversao: ['Caixa, saco e unidade', 'chegou', telaConv] };
export const menu = [['grade', 'Grade (tamanho e cor)', 'itens', 'estoque'], ['conversao', 'Caixa, saco e unidade', 'chegou', 'estoque']];

// ---------------------------------------------------------------- demonstração: loja de roupas com grade; material de construção com saco/kg e caixa/unidade
export async function demo(api, { ESPACO: esp, plano }) {
  if (plano === 'essencial') return;
  const u = (await api.listar('unidades', { ordem: [['criado']] }))[0].id, entra = (itens, fornecedor) => api.rpc('entrada', { p_espaco: esp, p: { tipo: 'compra', unidade_id: u, fornecedor, itens } });
  // roupas
  const cam = await api.rpc('grade_salvar', { p_espaco: esp, p: { nome: 'Camiseta básica algodão', codigo: 'CAM', categoria: 'Roupas', preco: 49.9, custo: 18.5, eixo1: 'Tamanho', eixo2: 'Cor', valores1: ['P', 'M', 'G', 'GG'], valores2: ['Branca', 'Preta', 'Azul'] } });
  const calca = await api.rpc('grade_salvar', { p_espaco: esp, p: { nome: 'Calça jeans reta', codigo: 'CJR', categoria: 'Roupas', preco: 139.9, custo: 62, eixo1: 'Número', valores1: ['38', '40', '42', '44', '46'] } });
  const vs = await api.listar('variacoes'), id = (pai, a, b = '') => vs.find((v) => v.pai_id === pai && v.v1 === a && v.v2 === b)?.item_id;
  const q = { P: [6, 8, 4], M: [10, 12, 7], G: [5, 9, 0], GG: [2, 0, 3] };
  await entra([...Object.entries(q).flatMap(([a, l]) => l.map((n, k) => ({ item_id: id(cam, a, ['Branca', 'Preta', 'Azul'][k]), qtd: n, custo: a === 'GG' ? 20.5 : 18.5 })).filter((x) => x.qtd > 0)), ...[['38', 4], ['40', 7], ['42', 6], ['44', 1]].map(([a, n]) => ({ item_id: id(calca, a), qtd: n, custo: 62 }))], 'Malharia Bom Fio');
  await api.rpc('grade_variacoes', { p_espaco: esp, p_pai: cam, p: ['Branca', 'Preta', 'Azul'].map((b) => ({ item_id: id(cam, 'GG', b), preco: 54.9, codigo: `CAM-GG-${b.slice(0, 3).toUpperCase()}` })) });
  const vende = (itens) => api.rpc('vender', { p_espaco: esp, p: { titulo: itens[0].descricao, unidade_id: u, itens }, p_pagamentos: [{ valor: r2(itens.reduce((a, x) => a + x.qtd * x.preco, 0)), forma: 'pix' }] });
  await vende([{ item_id: id(cam, 'M', 'Preta'), descricao: 'Camiseta básica algodão M Preta', qtd: 2, preco: 49.9 }, { item_id: id(calca, '40'), descricao: 'Calça jeans reta 40', qtd: 1, preco: 139.9 }]);
  await vende([{ item_id: id(cam, 'G', 'Branca'), descricao: 'Camiseta básica algodão G Branca', qtd: 1, preco: 49.9 }, { item_id: id(cam, 'M', 'Azul'), descricao: 'Camiseta básica algodão M Azul', qtd: 3, preco: 49.9 }]);
  // material de construção
  const novo = async (nome, unidade, preco, codigo, categoria = 'Material de construção') => (await api.inserir('itens', { tipo: 'produto', nome, unidade, preco, codigo, categoria }))[0].id;
  const cim = await novo('Cimento CP-II 32', 'kg', 0.78, 'CIM32'), arg = await novo('Argamassa AC-I', 'kg', 0.65, 'ARG1'), par = await novo('Parafuso sextavado 6 mm', 'un', 0.45, 'PAR6'), fio = await novo('Fio flexível 2,5 mm', 'm', 2.1, 'FIO25');
  await api.rpc('unidades_salvar', { p_espaco: esp, p_item: cim, p: [{ sigla: 'SC', nome: 'Saco 50 kg', fator: 50, preco: 36.9, codigo: '7894900011517', compra: true }] });
  await api.rpc('unidades_salvar', { p_espaco: esp, p_item: arg, p: [{ sigla: 'SC', nome: 'Saco 20 kg', fator: 20, preco: 11.9, compra: true }] });
  await api.rpc('unidades_salvar', { p_espaco: esp, p_item: par, p: [{ sigla: 'CX', nome: 'Caixa com 100', fator: 100, preco: 39.9, codigo: '17890000000016', compra: true }] });
  await api.rpc('unidades_salvar', { p_espaco: esp, p_item: fio, p: [{ sigla: 'RL', nome: 'Rolo 100 m', fator: 100, preco: 189, compra: true }] });
  await entra([{ item_id: cim, un: 'SC', qtd: 40, custo: 29.9 }, { item_id: arg, un: 'SC', qtd: 25, custo: 8.4 }, { item_id: par, un: 'CX', qtd: 6, custo: 27 }, { item_id: fio, un: 'RL', qtd: 3, custo: 142 }], 'Depósito Constrular');
  await vende([{ item_id: cim, descricao: 'Cimento CP-II 32 (SC 50 kg)', un: 'SC', qtd: 3, preco: 36.9 }, { item_id: cim, descricao: 'Cimento CP-II 32', qtd: 10, preco: 0.78 }, { item_id: par, descricao: 'Parafuso sextavado 6 mm (CX 100 un)', un: 'CX', qtd: 1, preco: 39.9 }, { item_id: par, descricao: 'Parafuso sextavado 6 mm', qtd: 12, preco: 0.45 }]);
}
