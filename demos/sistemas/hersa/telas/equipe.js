// Hersa · Equipe (#equipe e #equipe/<AAAA-MM>): pessoas, papéis, CAAR/ART, regras de comissão de cada um e a
// comissão do mês para pagar (F15, F30). A conta da comissão mora em custos.js.
import { $, $$, esc, ic, chip, n1, brl, dataBr, hoje, topo, abrir, fechar, cab, confirmar, lerForm, num, numIn, uid, salvar, registrar, toast, baixar, docDe } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db, conta } from './_comum.js';
import { comissao, periodoDe, TIPOS_COMISSAO } from '../custos.js';
import { gravarDoc } from '../frota.js';

const PAPEIS = [['piloto', 'Piloto'], ['auxiliar', 'Auxiliar de calda'], ['rt', 'Agrônomo (RT)'], ['escritorio', 'Escritório']];
const FUNCAO = { piloto: 'piloto', auxiliar: 'auxiliar', rt: 'agronomo', escritorio: 'escritorio' }; // campo antigo, que as outras telas leem
const papelDe = (p) => p.papel || { piloto: 'piloto', agronomo: 'rt', escritorio: 'escritorio', auxiliar: 'auxiliar' }[p.funcao] || '';
const rotPapel = (p) => (PAPEIS.find((x) => x[0] === papelDe(p)) || [, 'Sem papel'])[1];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (k) => { const [a, m] = k.split('-'); return `${MESES[+m - 1]} de ${a}`; };
const mesAnt = (k) => { const [a, m] = k.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };
const regras = (p) => ((p.comissao && Array.isArray(p.comissao.regras)) ? p.comissao.regras : []);

function textoRegra(r) {
  const v = r.valor == null || r.valor === '' ? '?' : r.valor;
  if (r.tipo === 'ha') return `${brl(+v || 0)} por ha voado`;
  if (r.tipo === 'os') return `${brl(+v || 0)} por OS`;
  if (r.tipo === 'pct_valor') return `${numIn(v)}% do valor`;
  if (r.tipo === 'pct_recebido') return `${numIn(v)}% do recebido`;
  if (r.tipo === 'diaria_min') return `diária mínima ${brl(+v || 0)}`;
  return 'sem comissão';
}
function venc(v) {
  if (!v) return '';
  const n = Math.round((Date.parse(v + 'T12:00:00Z') - Date.parse(hoje() + 'T12:00:00Z')) / 864e5);
  return n < 0 ? chip(`venceu ${dataBr(v)}`, 'verm') : n <= 60 ? chip(`vence ${dataBr(v)}`, 'ambar') : chip(`até ${dataBr(v)}`, 'verde');
}

function cartaoPessoa(p) {
  const caar = docDe(p, 'caar'), art = docDe(p, 'art'), rs = regras(p), ehPiloto = papelDe(p) === 'piloto';
  return `<li class="eq-pessoa">
    <div class="eq-pessoa-cab"><b>${esc(p.nome)}</b>${chip(rotPapel(p), papelDe(p) === 'piloto' ? 'azul' : 'cinza')}</div>
    <div class="eq-docs">${caar.numero ? `<span>${esc(caar.numero)} ${venc(caar.vence)}</span>` : ehPiloto ? `<span>${chip('sem CAAR', 'verm')}</span>` : ''}${art.numero ? `<span>ART ${esc(art.numero)} ${venc(art.vence)}</span>` : ''}${p.tel ? `<span>${esc(p.tel)}</span>` : ''}${p.obs ? `<small>${esc(p.obs)}</small>` : ''}</div>
    <div class="eq-regras">${ic('dinheiro')}<span>${rs.length ? esc(rs.map(textoRegra).join(' + ')) : ehPiloto ? '<b class="eq-falta">Comissão: falta informar a regra</b>' : 'Sem regra de comissão'}</span></div>
    <div class="eq-acoes"><button type="button" class="bt bt-p" data-regras="${esc(p.id)}">${ic('dinheiro')} Comissão</button><button type="button" class="bt bt-p" data-edita="${esc(p.id)}">${ic('lapis')} Editar</button></div>
  </li>`;
}

function blocoComissao(k) {
  const d = db(), pilotos = d.pessoas.filter((p) => papelDe(p) === 'piloto' || regras(p).length);
  const cs = pilotos.map((p) => comissao(p, k, d)).filter(Boolean);
  const total = cs.reduce((s, c) => s + c.total, 0);
  const mes = hoje().slice(0, 7);
  return `<section class="bloco" id="eq-comissao"><header class="bloco-cab">${ic('dinheiro')}<h2>Comissão para pagar</h2>${cs.some((c) => c.itens.length) ? `<button type="button" class="bt bt-p" data-csv>${ic('baixar')} Planilha</button>` : ''}</header>
    <nav class="filtros" aria-label="Mês da comissão">${[[mes, 'Este mês'], [mesAnt(mes), 'Mês passado'], [mesAnt(mesAnt(mes)), nomeMes(mesAnt(mesAnt(mes)))]].map(([m, r]) => `<a class="filtro ${m === k ? 'ativo' : ''}" href="#equipe/${m}">${esc(r)}</a>`).join('')}</nav>
    <p class="eq-total">Em ${esc(nomeMes(k))}: <b>${brl(total)}</b> para ${cs.filter((c) => c.total > 0).length} ${cs.filter((c) => c.total > 0).length === 1 ? 'pessoa' : 'pessoas'}</p>
    ${cs.length ? cs.map((c) => `<details class="eq-com"><summary><span><b>${esc(c.nome)}</b><small>${c.semRegra ? 'falta informar a regra' : esc(c.regras.map(textoRegra).join(' + '))}</small></span><span class="eq-com-val"><b>${c.semRegra ? '—' : brl(c.total)}</b>${c.incompleto ? chip('incompleto', 'ambar') : ''}</span></summary>
      ${c.itens.length ? `<div class="tabela-rola"><table class="tabela"><thead><tr><th>Dia</th><th>OS</th><th>Regra</th><th class="num">Valor</th></tr></thead><tbody>${c.itens.map((x) => `<tr><td>${dataBr(x.dia)}</td><td>${esc(x.os || '—')}${x.areaHa ? `<small>${n1(x.areaHa)} ha</small>` : ''}</td><td>${esc(x.rotulo)}<small>${esc(x.conta)}</small></td><td class="num">${x.valor == null ? 'falta informar' : brl(x.valor)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio-p">Nada no mês.</p>'}
      </details>`).join('') : '<p class="vazio-p">Cadastre um piloto para ver a comissão.</p>'}
    <p class="eq-ajuda">"% do recebido" só conta parcela que o produtor já pagou, no mês em que pagou. Dois pilotos na mesma aplicação dividem pela área de cada voo.</p>
  </section>`;
}

function telaEquipe(id) {
  const d = db(), k = /^\d{4}-\d{2}$/.test(id || '') ? id : hoje().slice(0, 7);
  return `${topo('Equipe', `· ${d.pessoas.length} ${d.pessoas.length === 1 ? 'pessoa' : 'pessoas'}`, '')}
  <section class="bloco"><header class="bloco-cab">${ic('equipe')}<h2>Pessoas</h2><button type="button" class="bt bt-p" data-novo>${ic('mais1')} Pessoa</button>${conta() && window.veltriaAbrir ? `<button type="button" class="bt bt-p" data-convidar>${ic('zap')} Convidar para a conta</button>` : ''}</header>
    ${d.pessoas.length ? `<ul class="eq-lista">${d.pessoas.map(cartaoPessoa).join('')}</ul>` : '<p class="vazio-p">Ninguém ainda. Cadastre os pilotos, o agrônomo e quem cuida do escritório.</p>'}
  </section>
  ${blocoComissao(k)}`;
}

// ---------------------------------------------------------------- janelas
function formPessoa(p) {
  const x = p || {}, caar = docDe(x, 'caar'), art = docDe(x, 'art'), pap = p ? papelDe(p) : 'piloto';
  abrir(`${cab(p ? `Editar: ${x.nome}` : 'Nova pessoa')}<form class="form" id="f-pes">
    <label>Nome<input name="nome" required value="${esc(x.nome || '')}"></label>
    <label>Papel<select name="papel">${PAPEIS.map(([v, r]) => `<option value="${v}" ${v === pap ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    <label>CAAR (piloto) ou CREA (agrônomo)<input name="caar" value="${esc(caar.numero)}"></label>
    <label>Validade do CAAR<input name="caarVence" type="date" value="${esc(caar.vence)}"></label>
    <label>ART do responsável técnico<input name="art" value="${esc(art.numero)}"></label>
    <label>Validade da ART<input name="artVence" type="date" value="${esc(art.vence)}"></label>
    <label>WhatsApp<input name="tel" inputmode="tel" value="${esc(x.tel || '')}"></label>
    <label>Observação<input name="obs" value="${esc(x.obs || '')}"></label>
    <div class="j-acoes">${p ? `<button type="button" class="bt bt-verm" id="tira-pes">${ic('lixo')} Tirar</button>` : ''}<button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    $('#f-pes', j).addEventListener('submit', (e) => {
      e.preventDefault();
      const o = lerForm(e.target), alvo = p || { id: uid('p'), comissao: { regras: [] } };
      alvo.nome = o.nome; alvo.papel = o.papel; alvo.funcao = FUNCAO[o.papel] || o.papel; alvo.tel = o.tel; alvo.obs = o.obs;
      // CAAR e ART sempre no formato {numero, vence} (quem lê usa docDe, que entende também o formato antigo)
      gravarDoc(alvo, 'caar', { numero: o.caar, vence: o.caarVence });
      if (o.art || o.artVence) gravarDoc(alvo, 'art', { numero: o.art, vence: o.artVence }); else { alvo.art = null; delete alvo.artVence; }
      if (!p) db().pessoas.push(alvo);
      registrar(`${p ? 'editou' : 'cadastrou'} ${alvo.nome}`); salvar(); fechar(); mostra();
    });
    const t = $('#tira-pes', j);
    if (t) t.addEventListener('click', () => confirmar('Tirar da equipe?', 'O histórico das aplicações continua com o nome.', 'Tirar', () => { const d = db(); d.pessoas = d.pessoas.filter((y) => y.id !== p.id); registrar(`tirou ${p.nome} da equipe`); salvar(); mostra(); }));
  });
}

function formRegras(p) {
  let lista = regras(p).map((r) => ({ tipo: r.tipo, valor: r.valor }));
  const un = (t) => ({ ha: 'R$ por ha', os: 'R$ por OS', pct_valor: '%', pct_recebido: '%', diaria_min: 'R$ por dia' }[t] || '');
  const linhas = () => lista.map((r, i) => `<li class="eq-regra"><label>Regra<select data-i="${i}" data-campo="tipo">${Object.entries(TIPOS_COMISSAO).map(([v, rot]) => `<option value="${v}" ${v === r.tipo ? 'selected' : ''}>${esc(rot)}</option>`).join('')}</select></label>
    ${r.tipo === 'nenhuma' ? '<span class="eq-regra-sem">não paga comissão</span>' : `<label>${esc(un(r.tipo))}<input data-i="${i}" data-campo="valor" inputmode="decimal" value="${esc(numIn(r.valor))}" placeholder="falta informar"></label>`}
    <button type="button" class="bt-icone" data-tira="${i}" aria-label="Tirar esta regra">${ic('lixo')}</button></li>`).join('') || '<li class="vazio-p">Nenhuma regra. Sem regra, o resultado das OS deste piloto fica incompleto.</li>';
  abrir(`${cab(`Comissão: ${p.nome}`, 'As regras somam. Ex.: R$ 8 por ha + diária mínima de R$ 200.')}<form class="form" id="f-reg">
    <ul class="eq-regras-lista" id="reg-lista">${linhas()}</ul>
    <button type="button" class="bt" id="reg-mais">${ic('mais1')} Regra</button>
    <p class="eq-ajuda">"% do recebido" só conta o que o produtor já pagou. "Diária mínima" completa o dia quando a produção fica abaixo.</p>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    const ul = $('#reg-lista', j);
    const ler = () => $$('[data-campo]', ul).forEach((el) => { const r = lista[+el.dataset.i]; if (r) r[el.dataset.campo] = el.dataset.campo === 'valor' ? (el.value.trim() === '' ? null : num(el.value)) : el.value; });
    const redesenha = () => { ul.innerHTML = linhas(); };
    ul.addEventListener('change', (e) => { if (e.target.dataset.campo === 'tipo') { ler(); redesenha(); } });
    ul.addEventListener('click', (e) => { const b = e.target.closest('[data-tira]'); if (!b) return; ler(); lista.splice(+b.dataset.tira, 1); redesenha(); });
    $('#reg-mais', j).addEventListener('click', () => { ler(); lista.push({ tipo: 'ha', valor: null }); redesenha(); const ins = $$('input', ul); if (ins.length) ins[ins.length - 1].focus(); });
    $('#f-reg', j).addEventListener('submit', (e) => {
      e.preventDefault(); ler();
      p.comissao = Object.assign({}, p.comissao, { regras: lista.map((r) => (r.tipo === 'nenhuma' ? { tipo: 'nenhuma' } : { tipo: r.tipo, valor: r.valor })) });
      registrar(`mudou a comissão de ${p.nome}`); salvar(); fechar(); toast('Regras guardadas.'); mostra();
    });
  });
}

// planilha da comissão: ';' e BOM para abrir certo no Excel em português
function csvComissao(k) {
  const d = db(), cel = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`, dinheiro = (v) => (v == null ? '' : String(v.toFixed(2)).replace('.', ','));
  const linhas = [['Pessoa', 'Dia', 'OS', 'Área (ha)', 'Regra', 'Conta', 'Valor (R$)']];
  d.pessoas.map((p) => comissao(p, k, d)).filter((c) => c && c.itens.length).forEach((c) => {
    c.itens.forEach((x) => linhas.push([c.nome, x.dia ? x.dia.split('-').reverse().join('/') : '', x.os || '', x.areaHa ? String(x.areaHa).replace('.', ',') : '', x.rotulo, x.conta, dinheiro(x.valor)]));
    linhas.push([c.nome, '', '', '', 'TOTAL', c.incompleto ? 'incompleto: falta informar valor de regra' : '', dinheiro(c.total)]);
  });
  baixar(`comissao-${k}.csv`, '﻿' + linhas.map((l) => l.map(cel).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}

function depoisEquipe(id) {
  const k = /^\d{4}-\d{2}$/.test(id || '') ? id : hoje().slice(0, 7), d = db();
  const novo = $('[data-novo]'); if (novo) novo.addEventListener('click', () => formPessoa());
  $$('[data-edita]').forEach((b) => b.addEventListener('click', () => formPessoa(d.pessoas.find((x) => x.id === b.dataset.edita))));
  $$('[data-regras]').forEach((b) => b.addEventListener('click', () => formRegras(d.pessoas.find((x) => x.id === b.dataset.regras))));
  const csv = $('[data-csv]'); if (csv) csv.addEventListener('click', () => csvComissao(k));
  const cv = $('[data-convidar]'); if (cv) cv.addEventListener('click', () => window.veltriaAbrir.convidar());
  if (!periodoDe(k)) toast('Mês inválido.', true);
}

registrarTela('equipe', telaEquipe, { depois: depoisEquipe, css: 'css/equipe.css', menu: { rotulo: 'Equipe', icone: 'equipe', depoisDe: 'frota' } });
