// Hersa · Receitas (#receitas): receituário agronômico com vários produtos, catálogo do Agrofit e produtos.
//         Calda (#calda e #calda/<receita ou aplicação>): calculadora por tanque e dupla checagem antes de misturar.
// A dose vem sempre da receita/bula digitada pelo agrônomo: o catálogo do MAPA não tem dose.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, dataBr, hoje, topo, abrir, fechar, cab, toast, lerForm, num, numIn, uid, salvar, registrar, quem } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db, opt } from './_comum.js';
import { painelRegras } from './_regras.js';
import { calcularCalda, itensDaReceita, conferirMistura, ordemSugerida, fmtN, fmtQtd, UNIDADES } from '../calda.js';

const CSS = 'css/receitas.css';
const diasAte = (d) => N.diasAte(d);

// ---------------------------------------------------------------- receitas
function estadoReceita(r) {
  const rt = N.pessoa(r.agronomoId);
  if (!rt) return chip('sem responsável técnico', 'verm');
  if (r.validade) { const n = diasAte(r.validade); if (n < 0) return chip(`vencida em ${dataBr(r.validade)}`, 'verm'); if (n <= 7) return chip(`vence em ${n} dia${n === 1 ? '' : 's'}`, 'ambar'); return chip(`válida até ${dataBr(r.validade)}`, 'claro'); }
  return chip('sem validade', 'cinza');
}
const linhaItem = (x) => { const p = N.produto(x.produtoId); return `<li><b>${esc(p ? p.nome : 'produto apagado')}</b>${p && p.abelhas ? ` <span title="tóxico para abelhas">${ic('abelha', 'laranja')}</span>` : ''} <span>${x.dose == null ? '<em class="rc-falta">sem dose</em>' : `${esc(fmtN(x.dose))} ${esc(x.unidade || 'L/ha')}`}</span></li>`; };

function cartaoReceita(r) {
  const talhoes = (r.talhaoIds || []).map((id) => N.talhao(id)).filter(Boolean).map((t) => N.nomeTalhao(t)).join(', ');
  const taxa = r.taxaLha != null ? r.taxaLha : r.calda;
  return `<article class="rc-cartao">
    <header><b>Receita nº ${esc(r.numero)}</b>${estadoReceita(r)}</header>
    <p class="rc-meta">${esc((N.cliente(r.clienteId) || {}).nome || 'sem contratante')} · emitida ${dataBr(r.emitida)} · ${esc((N.pessoa(r.agronomoId) || {}).nome || 'sem RT')}</p>
    <p class="rc-meta">${esc(r.cultura || '')}${r.estadio ? ` · ${esc(r.estadio)}` : ''}${r.alvo ? ` · alvo: ${esc(r.alvo)}` : ''}${taxa ? ` · calda ${esc(fmtN(taxa))} L/ha` : ''}</p>
    ${talhoes ? `<p class="rc-meta">Talhões: ${esc(talhoes)}</p>` : ''}
    <ol class="rc-itens">${itensDaReceita(r).map(linhaItem).join('') || '<li class="rc-falta">sem produto</li>'}</ol>
    <div class="rc-acoes"><a class="bt bt-p" href="#calda/${esc(r.id)}">${ic('gota')} Calda por tanque</a><button type="button" class="bt bt-p" data-editar="${esc(r.id)}">${ic('lapis')} Editar</button></div>
  </article>`;
}

function telaReceitas() {
  const d = db();
  return `${topo('Receitas', '· receituário agronômico e produtos', `<a class="bt" href="#calda">${ic('gota')} Calda</a><button type="button" class="bt bt-laranja" data-nova-rec>${ic('mais1')} Receita</button>`)}
  <p class="dica faixa-dica">${ic('lacre')} Sem receita a ordem de serviço fica travada. Receita vencida ou sem agrônomo trava até alguém liberar com justificativa.</p>
  <section class="rc-grade">${d.receitas.slice().reverse().map(cartaoReceita).join('') || '<p class="vazio-p">Nenhuma receita.</p>'}</section>
  <section class="bloco"><header class="bloco-cab">${ic('gota')}<h2>Produtos</h2><button type="button" class="bt bt-p" data-agrofit>${ic('lupa')} Buscar no Agrofit</button><button type="button" class="bt bt-p" data-novo-prod>${ic('mais1')} Produto</button></header>
    <div class="tabela-rola"><table class="tabela"><thead><tr><th>Produto</th><th>Ingrediente ativo</th><th>Formulação</th><th>Classe</th><th>Registro MAPA</th><th>Abelhas</th></tr></thead><tbody>${d.produtos.map((p) => `<tr><td><b>${esc(p.nome)}</b></td><td>${esc(p.ingrediente)}</td><td>${esc(p.formulacao || '')}</td><td>${esc(p.classe || p.tipo || '')}</td><td>${esc(p.agrofitRegistro || p.registro || '')}</td><td>${p.abelhas ? chip('tóxico para abelhas', 'ambar') : '—'}</td></tr>`).join('') || '<tr><td colspan="6" class="vazio-p">Nenhum produto.</td></tr>'}</tbody></table></div>
    <p class="dica">Catálogo: Agrofit, dados abertos do MAPA (CC-BY). O catálogo não traz dose: a dose vem da receita ou da bula.</p></section>`;
}

const UNID = Object.keys(UNIDADES);
const linhaForm = (x, i) => `<div class="rc-linha" data-linha>
  <label>Produto<select name="produtoId">${opt(db().produtos, x.produtoId)}</select></label>
  <label>Dose<input name="dose" inputmode="decimal" required value="${esc(numIn(x.dose))}"></label>
  <label>Unidade<select name="unidade">${UNID.map((u) => `<option ${u === (x.unidade || 'L/ha') ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
  <label>Ordem<input name="ordem" inputmode="numeric" value="${esc(x.ordem || i + 1)}"></label>
  <button type="button" class="j-x rc-tira" data-tira aria-label="Tirar produto">×</button></div>`;

function formReceita(r) {
  const d = db();
  if (!d.produtos.length) { toast('Cadastre o produto primeiro (ou busque no Agrofit).', true); return; }
  if (!d.pessoas.some((p) => p.funcao === 'agronomo' || p.papel === 'rt')) { toast('Cadastre o agrônomo responsável em Equipe.', true); return; }
  const x = r || { numero: String(d.seq.rec).padStart(4, '0'), emitida: hoje(), taxaLha: 10, gota: 'média 200 µm', reentradaH: 24, carenciaD: 30, itens: [{ produtoId: d.produtos[0].id, dose: '', unidade: 'L/ha', ordem: 1 }], talhaoIds: [] };
  const itens = itensDaReceita(x).length ? itensDaReceita(x) : [{ produtoId: d.produtos[0].id, dose: '', unidade: 'L/ha', ordem: 1 }];
  const fazendasDe = (cid) => d.fazendas.filter((f) => !cid || f.clienteId === cid).map((f) => f.id);
  const talhoes = (cid) => d.talhoes.filter((t) => fazendasDe(cid).includes(t.fazendaId));
  abrir(`${cab(r ? `Receita nº ${r.numero}` : 'Receita agronômica', 'Dose e calda como o agrônomo escreveu.')}<form class="form" id="f-rc">
    <div class="duas"><label>Número<input name="numero" required value="${esc(x.numero)}"></label><label>Emitida em<input type="date" name="emitida" value="${esc(x.emitida || '')}"></label></div>
    <div class="duas"><label>Válida até<input type="date" name="validade" value="${esc(x.validade || '')}"></label><label>Calda (L/ha)<input name="taxaLha" inputmode="decimal" required value="${esc(numIn(x.taxaLha != null ? x.taxaLha : x.calda))}"></label></div>
    <label>Agrônomo (RT)<select name="agronomoId">${opt(d.pessoas.filter((p) => p.funcao === 'agronomo' || p.papel === 'rt'), x.agronomoId)}</select></label>
    <label>Contratante<select name="clienteId">${opt(d.clientes, x.clienteId)}</select></label>
    <fieldset class="rc-talhoes"><legend>Talhões da receita</legend><div data-talhoes></div></fieldset>
    <fieldset class="rc-prods"><legend>Produtos (ordem de entrada no tanque)</legend><div data-linhas>${itens.map(linhaForm).join('')}</div>
      <button type="button" class="bt bt-p" data-rc-mais>${ic('mais1')} Outro produto</button></fieldset>
    <label>Alvo<input name="alvo" required value="${esc(x.alvo || '')}" placeholder="ex.: ferrugem-asiática"></label><div class="duas"><label>Cultura<input name="cultura" required value="${esc(x.cultura || '')}"></label><label>Estádio<input name="estadio" value="${esc(x.estadio || '')}" placeholder="ex.: R1, V8"></label></div>
    <div class="duas"><label>Gota<input name="gota" value="${esc(x.gota || '')}"></label><label>Reentrada (h)<input name="reentradaH" inputmode="numeric" value="${esc(numIn(x.reentradaH))}"></label></div><label>Carência (dias)<input name="carenciaD" inputmode="numeric" value="${esc(numIn(x.carenciaD))}"></label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    const f = $('#f-rc', j), caixa = $('[data-linhas]', j), tbox = $('[data-talhoes]', j);
    const marcaTalhoes = () => { const sel = new Set(x.talhaoIds || []); tbox.innerHTML = talhoes(f.clienteId.value).map((t) => `<label class="ck"><input type="checkbox" name="t_${esc(t.id)}" ${sel.has(t.id) ? 'checked' : ''}> ${esc(N.nomeTalhao(t))}</label>`).join('') || '<p class="dica">Esse contratante não tem talhão cadastrado.</p>'; };
    marcaTalhoes(); f.clienteId.addEventListener('change', () => { x.talhaoIds = []; marcaTalhoes(); });
    const ligaTira = () => $$('[data-tira]', caixa).forEach((b) => { b.onclick = () => { if ($$('[data-linha]', caixa).length > 1) b.closest('[data-linha]').remove(); }; });
    ligaTira();
    $('[data-rc-mais]', j).addEventListener('click', () => { caixa.insertAdjacentHTML('beforeend', linhaForm({ produtoId: '', dose: '', unidade: 'L/ha' }, $$('[data-linha]', caixa).length)); ligaTira(); });
    f.addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(f);
      const novos = $$('[data-linha]', caixa).map((l, i) => ({ produtoId: $('[name="produtoId"]', l).value, dose: num($('[name="dose"]', l).value) || null, unidade: $('[name="unidade"]', l).value, ordem: num($('[name="ordem"]', l).value) || i + 1 }));
      if (novos.some((it) => !it.dose)) { toast('Informe a dose de cada produto (da receita ou da bula).', true); return; }
      if (new Set(novos.map((it) => it.produtoId)).size !== novos.length) { toast('O mesmo produto apareceu duas vezes.', true); return; }
      const talhaoIds = talhoes(o.clienteId).filter((t) => o['t_' + t.id]).map((t) => t.id);
      const campos = { numero: o.numero, emitida: o.emitida, validade: o.validade || null, agronomoId: o.agronomoId, clienteId: o.clienteId, talhaoIds, alvo: o.alvo, cultura: o.cultura, estadio: o.estadio,
        gota: o.gota, reentradaH: num(o.reentradaH), carenciaD: num(o.carenciaD), taxaLha: num(o.taxaLha), itens: novos.sort((a, b) => a.ordem - b.ordem),
        // as telas antigas leem um produto só: o primeiro item e a calda
        produtoId: novos[0].produtoId, dose: novos[0].unidade === 'L/ha' ? novos[0].dose : null, calda: num(o.taxaLha) };
      if (r) { Object.assign(r, campos); registrar(`editou a receita ${o.numero}`); }
      else { d.seq.rec = Math.max(d.seq.rec, +o.numero + 1 || d.seq.rec + 1); d.receitas.push(Object.assign({ id: uid('r'), modalidade: 'aplicação aérea por drone', anexoId: null }, campos)); registrar(`cadastrou a receita ${o.numero}`); }
      salvar(); fechar(); mostra();
    });
  });
}

// ---------------------------------------------------------------- Agrofit sob demanda (dados/agrofit-*.json)
const AGRO = { indice: null, letras: new Map(), culturas: new Map() };
const urlDados = (arq) => new URL(`../dados/${arq}`, import.meta.url).href;
async function pega(arq) { const r = await fetch(urlDados(arq)); if (!r.ok) throw new Error('sem catálogo'); return r.json(); }
async function indiceAgrofit() { if (!AGRO.indice) AGRO.indice = await pega('agrofit-indice.json'); return AGRO.indice; }
async function letra(l) { if (!AGRO.letras.has(l)) AGRO.letras.set(l, (await pega(`agrofit-p-${l}.json`)).produtos); return AGRO.letras.get(l); }
async function cultura(c) { if (!AGRO.culturas.has(c.arq)) AGRO.culturas.set(c.arq, await pega(c.arq)); return AGRO.culturas.get(c.arq); }
const semAc = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function buscarAgrofit(termo, nomeCultura, noIngrediente) {
  const ind = await indiceAgrofit(), t = semAc(termo).trim();
  const l0 = /[a-z]/.test(t.charAt(0)) ? t.charAt(0) : '0';
  const letras = noIngrediente ? ind.letras.map((x) => x.letra) : [l0].filter((l) => ind.letras.some((x) => x.letra === l));
  const listas = await Promise.all(letras.map(letra));
  const cul = nomeCultura ? ind.culturas.find((c) => c.nome === nomeCultura) : null, dc = cul ? await cultura(cul) : null;
  const achados = [];
  listas.flat().forEach((p) => {
    if (dc && !dc.produtos[p[0]]) return;
    if (!semAc(p[1]).includes(t) && !(noIngrediente && semAc(p[3]).includes(t))) return;
    achados.push({ registro: p[0], marca: p[1], formulacao: p[2], ingrediente: p[3], classe: p[4], pragas: dc ? dc.produtos[p[0]].map((k) => dc.pragas[k]) : [] });
  });
  return achados.slice(0, 40);
}

async function abrirAgrofit() {
  let ind;
  try { ind = await indiceAgrofit(); } catch (e) { toast('Catálogo do Agrofit indisponível agora (sem sinal?). Cadastre o produto à mão.', true); return; }
  abrir(`${cab('Buscar no Agrofit', `MAPA, dados abertos · ${N.n0(ind.totais.produtos)} produtos com registro ativo`)}<form class="form" id="f-ag">
    <label>Nome comercial ou ingrediente<input name="t" required minlength="3" autocomplete="off" placeholder="ex.: tebuconazol"></label>
    <label>Cultura (opcional)<select name="c"><option value="">todas</option>${ind.culturas.map((c) => `<option>${esc(c.nome)}</option>`).join('')}</select></label>
    <label class="ck"><input type="checkbox" name="i" checked> Procurar também no ingrediente ativo (carrega o catálogo inteiro, ~800 KB)</label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">${ic('lupa')} Buscar</button></div></form>
    <div class="rc-agro" data-res aria-live="polite"></div>
    <p class="dica">O catálogo não tem dose. Depois de trazer o produto, informe a dose na receita (da receita do agrônomo ou da bula).</p>`, (j) => {
    const f = $('#f-ag', j), res = $('[data-res]', j);
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); const o = lerForm(f);
      if (String(o.t).length < 3) return;
      res.innerHTML = '<p class="dica">Procurando…</p>';
      let lista;
      try { lista = await buscarAgrofit(o.t, o.c, !!o.i); } catch (err) { res.innerHTML = '<p class="dica">Não consegui abrir o catálogo agora.</p>'; return; }
      res.innerHTML = lista.length ? `<ul class="rc-agro-lista">${lista.map((p, k) => `<li><div><b>${esc(p.marca)}</b><small>${esc(p.ingrediente)}</small><small>${esc(p.formulacao)} · ${esc(p.classe)} · registro ${esc(p.registro)}</small>${p.pragas.length ? `<small>Pragas em ${esc(o.c)}: ${esc(p.pragas.slice(0, 6).join(' · '))}${p.pragas.length > 6 ? ' …' : ''}</small>` : ''}</div><button type="button" class="bt bt-p" data-usa="${k}">Trazer</button></li>`).join('')}</ul>`
        : '<p class="dica">Nada encontrado com esse nome.</p>';
      $$('[data-usa]', res).forEach((b) => b.addEventListener('click', () => {
        const p = lista[+b.dataset.usa], d = db();
        if (d.produtos.some((x) => String(x.agrofitRegistro || '').trim() === p.registro)) { toast('Esse produto já está cadastrado.', true); return; }
        d.produtos.push({ id: uid('pr'), nome: p.marca, ingrediente: p.ingrediente, tipo: p.classe.toLowerCase(), classe: p.classe, formulacao: p.formulacao, registro: `MAPA nº ${p.registro}`, agrofitRegistro: p.registro,
          abelhas: false, fornecidoPor: null, precoUnit: null, ordemSugerida: ordemSugerida(p.formulacao) });
        registrar(`trouxe ${p.marca} do Agrofit`); salvar(); toast(`${p.marca} cadastrado. Marque se é tóxico para abelhas conforme a bula.`); fechar(); mostra();
      }));
    });
  });
}

const depoisReceitas = () => {
  const d = db();
  $('[data-novo-prod]').addEventListener('click', () => abrir(`${cab('Produto')}<form class="form" id="f-pr"><label>Nome comercial<input name="nome" required></label><label>Ingrediente ativo<input name="ingrediente" required></label><div class="duas"><label>Tipo<select name="tipo"><option>herbicida</option><option>fungicida</option><option>inseticida</option><option>acaricida</option><option>biológico</option><option>adjuvante</option><option>fertilizante foliar</option></select></label><label>Registro MAPA<input name="registro"></label></div><label>Formulação<input name="formulacao" placeholder="ex.: SC - Suspensão Concentrada"></label><label class="ck"><input type="checkbox" name="abelhas"> Tóxico para abelhas (aparece o alerta do apiário)</label><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`,
    (j) => $('#f-pr', j).addEventListener('submit', (e) => { e.preventDefault(); const o = lerForm(e.target); d.produtos.push({ id: uid('pr'), nome: o.nome, ingrediente: o.ingrediente, tipo: o.tipo, classe: o.tipo, registro: o.registro, agrofitRegistro: /^[\d.\s]+$/.test(String(o.registro || '').trim()) ? String(o.registro).replace(/\D/g, '') : '', /* só número do Agrofit; registro de fertilizante (GO-000123-0.000001) fica como foi digitado */ formulacao: o.formulacao, abelhas: !!o.abelhas }); salvar(); fechar(); mostra(); })));
  $('[data-agrofit]').addEventListener('click', abrirAgrofit);
  $('[data-nova-rec]').addEventListener('click', () => formReceita(null));
  $$('[data-editar]').forEach((b) => b.addEventListener('click', () => formReceita(N.receita(b.dataset.editar))));
};

registrarTela('receitas', telaReceitas, { depois: depoisReceitas, css: CSS });

// ---------------------------------------------------------------- calda por tanque (modo piloto)
// #calda/<id>: id de receita ou de aplicação. Com aplicação, área, receita e tanque vêm dela e as travas aparecem.
function contexto(id) {
  const a = id && N.aplicacao(id), r = a ? N.receita(a.receitaId) : id && N.receita(id);
  const t = a && N.talhao(a.talhaoId), dr = a && N.drone([].concat(a.drones || [], (a.voos || []).map((v) => v.droneId))[0]);
  return { a, r, t, dr };
}
const estadoCalda = { chave: '', area: '', tanque: '', droneId: '', receitaId: '' };

function telaCalda(id) {
  const d = db(), { a, r, t, dr } = contexto(id);
  if (estadoCalda.chave !== (id || '')) Object.assign(estadoCalda, { chave: id || '', area: t ? numIn(Math.round(N.areaTalhao(t) * 100) / 100) : '', droneId: dr ? dr.id : (d.drones[0] || {}).id || '', tanque: '', receitaId: r ? r.id : (d.receitas[d.receitas.length - 1] || {}).id || '' });
  const drone = N.drone(estadoCalda.droneId);
  const tanque = estadoCalda.tanque || (drone && drone.tanque ? numIn(drone.tanque) : '');
  return `<div class="mp-tela rc-calda">
    <header class="mp-topo"><a class="mp-voltar" href="${a ? '#piloto/' + esc(a.id) : '#receitas'}" aria-label="Voltar">‹</a><div><b>Calda por tanque</b><small>${a && t ? esc(N.nomeTalhao(t)) : 'cargas, produto e água'}</small></div></header>
    ${a ? '<section class="mp-cartao"><h2 class="mp-titulo">Antes de ir a campo</h2><div data-rg-painel></div></section>' : ''}
    <form class="mp-cartao rc-entrada" id="f-calda">
      <label class="mp-campo">Receita<select name="receitaId">${d.receitas.slice().reverse().map((x) => `<option value="${esc(x.id)}" ${x.id === estadoCalda.receitaId ? 'selected' : ''}>nº ${esc(x.numero)} · ${esc(x.cultura || '')} · ${esc(itensDaReceita(x).map((i) => (N.produto(i.produtoId) || {}).nome).filter(Boolean).join(' + '))}</option>`).join('') || '<option value="">sem receita</option>'}</select></label>
      <div class="mp-grade2"><label class="mp-campo">Área (ha)<input name="area" inputmode="decimal" value="${esc(estadoCalda.area)}"></label>
      <label class="mp-campo">Tanque (L)<input name="tanque" inputmode="decimal" value="${esc(tanque)}"></label></div>
      <label class="mp-campo">Drone<select name="droneId"><option value="">outro</option>${opt(d.drones, estadoCalda.droneId, (x) => `${x.nome}${x.tanque ? ` · ${x.tanque} L` : ''}`)}</select></label>
    </form>
    <div data-saida></div></div>`;
}

function desenhaCalda(id) {
  const f = $('#f-calda'), saida = $('[data-saida]'); if (!f || !saida) return;
  const { a } = contexto(id);
  const r = N.receita(f.receitaId.value);
  if (!r) { saida.innerHTML = '<p class="mp-aviso mp-aviso-trava">Sem receita: cadastre em Receitas.</p>'; return; }
  const c = calcularCalda({ areaHa: num(f.area.value), taxaLha: r.taxaLha != null ? r.taxaLha : r.calda, tanqueL: num(f.tanque.value), itens: itensDaReceita(r), produtos: db().produtos });
  if (!c.ok) { saida.innerHTML = `<ul class="mp-lista">${c.erros.map((e) => `<li class="nao">${ic('alerta')}${esc(e)}</li>`).join('')}</ul>`; return; }
  const cheia = c.cargas[0], ultima = c.ultimaL > 0 ? c.cargas[c.cargas.length - 1] : null;
  const tabelaCarga = (cg, tit) => `<section class="mp-cartao rc-carga"><h2 class="mp-titulo">${tit}</h2>
    <p class="rc-sub">${esc(fmtN(cg.caldaL))} L de calda · ${esc(fmtN(cg.ha, 2))} ha</p>
    <ol class="rc-mistura"><li><span>Água (comece com metade)</span><b>${esc(fmtN(cg.aguaL))} L</b></li>${cg.produtos.map((p) => `<li><span>${esc(p.nome)}</span><b>${esc(fmtQtd(p.qtd, p.base))}</b></li>`).join('')}</ol></section>`;
  saida.innerHTML = `<section class="mp-cartao rc-resumo">
      <div class="mp-grade2"><div><span class="mp-rotulo">Cargas</span><span class="mp-num">${c.nCargas}</span></div><div><span class="mp-rotulo">Calda total</span><span class="mp-num">${esc(fmtN(c.caldaL))} L</span></div></div>
      <p class="rc-sub">${c.cargasCheias ? `${c.cargasCheias} carga${c.cargasCheias === 1 ? '' : 's'} cheia${c.cargasCheias === 1 ? '' : 's'} de ${esc(fmtN(c.tanqueL))} L` : ''}${c.cargasCheias && ultima ? ' + ' : ''}${ultima ? `1 de ${esc(fmtN(c.ultimaL))} L` : ''} · taxa ${esc(fmtN(c.taxaLha))} L/ha</p>
    </section>
    ${c.avisos.map((x) => `<p class="mp-aviso mp-aviso-atencao">${ic('alerta')}${esc(x)}</p>`).join('')}
    ${c.cargasCheias ? tabelaCarga(cheia, `Cada carga cheia (${c.cargasCheias}×)`) : ''}
    ${ultima ? tabelaCarga(ultima, 'Última carga') : ''}
    <section class="mp-cartao"><h2 class="mp-titulo">Total para o serviço</h2><ul class="rc-mistura">${c.itens.map((x) => `<li><span>${esc(x.nome)} · ${esc(fmtN(x.dose))} ${esc(x.unidade)}</span><b>${esc(fmtQtd(x.total, x.base))}</b></li>`).join('')}<li><span>Água</span><b>${esc(fmtN(c.aguaTotalL))} L</b></li></ul></section>
    <section class="mp-cartao rc-confere"><h2 class="mp-titulo">Conferência antes de misturar</h2>
      <p class="rc-sub">O auxiliar lê cada embalagem e mede. Quem conferiu fica registrado.</p>
      <label class="mp-campo">Carga<select name="carga" data-carga>${c.cargasCheias ? '<option value="0">carga cheia</option>' : ''}${ultima ? `<option value="${c.cargas.length - 1}">última carga</option>` : ''}</select></label>
      <div data-conf></div>
      <label class="mp-campo">Quem conferiu<input data-quem value="${esc(quem() === 'demonstração' ? '' : quem())}" placeholder="nome do auxiliar"></label>
      <div class="mp-acoes"><button type="button" class="mp-bt mp-bt-verde" data-conferir>${ic('ok')} Conferi a mistura</button></div>
      <div data-res-conf aria-live="polite"></div></section>`;
  const sel = $('[data-carga]', saida), box = $('[data-conf]', saida);
  const desenhaConf = () => { const cg = c.cargas[+sel.value]; box.innerHTML = cg.produtos.map((p, k) => `<label class="mp-campo">${esc(p.nome)} · receita: ${esc(fmtQtd(p.qtd, p.base))}<input data-lido="${k}" inputmode="decimal" placeholder="medido (${p.base === 'kg' ? 'kg' : 'L'})"></label>`).join(''); };
  desenhaConf(); sel.addEventListener('change', desenhaConf);
  $('[data-conferir]', saida).addEventListener('click', () => {
    const cg = c.cargas[+sel.value], por = $('[data-quem]', saida).value.trim();
    const lidos = cg.produtos.map((p, k) => { const v = $(`[data-lido="${k}"]`, box).value; return { produtoId: p.produtoId, qtd: v === '' ? null : num(v) }; });
    const res = conferirMistura(cg, lidos, { produtos: db().produtos });
    $('[data-res-conf]', saida).innerHTML = `<ul class="mp-lista">${res.linhas.map((l) => `<li class="${l.ok ? 'ok' : 'nao'}">${ic(l.ok ? 'ok' : 'alerta')}${esc(l.nome)}${l.ok ? ' conferido' : `: ${esc(l.motivo)}`}</li>`).join('')}</ul>
      ${res.ok ? '<p class="mp-aviso mp-aviso-certo">Mistura conferida com a receita.</p>' : '<p class="mp-aviso mp-aviso-trava">Não misture: corrija o que está marcado.</p>'}`;
    if (!por) { toast('Escreva quem conferiu.', true); return; }
    if (a) {
      if (!Array.isArray(a.conferencias)) a.conferencias = [];
      a.conferencias.push({ em: N.agoraUTC(), por, receitaId: r.id, carga: cg.parcial ? 'ultima' : 'cheia', ok: res.ok, linhas: res.linhas.map((l) => ({ produtoId: l.produtoId, esperado: l.esperado, lido: l.lido, ok: l.ok })) });
      registrar(`${por} conferiu a calda (${res.ok ? 'certa' : 'com diferença'})`); salvar();
    }
  });
}

function depoisCalda(id) {
  const f = $('#f-calda'); if (!f) return;
  const { a } = contexto(id);
  if (a) { const cd = (a.voos || []).length ? N.conferenciaDose(a) : null; painelRegras($('[data-rg-painel]'), { aplicacao: a, dose: cd || undefined }, { aoMudar: mostra }); }
  f.addEventListener('input', (e) => {
    if (e.target.name === 'area') estadoCalda.area = e.target.value;
    if (e.target.name === 'tanque') estadoCalda.tanque = e.target.value;
    desenhaCalda(id);
  });
  f.addEventListener('change', (e) => {
    if (e.target.name === 'droneId') { estadoCalda.droneId = e.target.value; const dr = N.drone(e.target.value); if (dr && dr.tanque) { estadoCalda.tanque = numIn(dr.tanque); f.tanque.value = estadoCalda.tanque; } }
    if (e.target.name === 'receitaId') estadoCalda.receitaId = e.target.value;
    desenhaCalda(id);
  });
  desenhaCalda(id);
}

registrarTela('calda', telaCalda, { depois: depoisCalda, modo: 'piloto', nav: 'receitas', css: CSS });
