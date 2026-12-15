// Hersa · Documentos e vencimentos (#documentos): registro MAPA, SISANT, RETA, seguro casco, CAAR, ART, receita e SARPAS.
// Alertas em 60/30/7 dias (a empresa pode mudar em Configurações) contados no fuso da empresa. Lógica em frota.js.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, dataBr, topo, abrir, fechar, cab, confirmar, lerForm, uid, salvar, registrar } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db } from './_comum.js';
import * as F from '../frota.js';

F.definirDb(() => N.db);

const GRUPOS = [
  ['venc', 'Vencidos ou sem número', 'verm', (x) => ['falta', 'vencido'].includes(x.estado)],
  ['7', 'Vencem em até 7 dias', 'ambar', (x) => (x.estado === 'vence' || x.estado === 'vence-hoje') && x.faixa <= 7],
  ['30', 'Vencem em até 30 dias', 'ambar', (x) => x.estado === 'vence' && x.faixa === 30],
  ['60', 'Vencem em até 60 dias', 'azul', (x) => x.estado === 'vence' && x.faixa === 60],
  ['ok', 'Em dia', 'verde', (x) => x.estado === 'ok'],
];
const TIPOS_EMPRESA = [['Registro no MAPA', 'Registro no MAPA'], ['SIPEAGRO', 'SIPEAGRO'], ['Seguro RC', 'Seguro RC'], ['Registro estadual', 'Registro estadual'], ['Outro', 'Outro (escreva o nome)']];

function estado(x) {
  if (!x.numero) return chip('sem número', 'verm');
  if (!x.vence) return chip('sem validade', 'cinza');
  if (x.dias < 0) return chip(`venceu há ${-x.dias} ${x.dias === -1 ? 'dia' : 'dias'}`, 'verm');
  if (x.dias === 0) return chip('vence hoje', 'verm');
  return chip(`faltam ${x.dias} ${x.dias === 1 ? 'dia' : 'dias'}`, x.faixa != null && x.faixa <= 30 ? 'ambar' : x.faixa != null ? 'azul' : 'verde');
}
const donoRotulo = { empresa: 'Empresa', drone: 'Drone', piloto: 'Piloto', rt: 'Agrônomo (RT)', receita: 'Receita', operacao: 'Operação' };

function linha(x) {
  const editavel = x.dono !== 'receita';
  return `<tr class="doc-l"><td><b>${esc(x.rotulo)}</b><small>${esc(donoRotulo[x.dono] || '')}${x.dono === 'empresa' ? '' : ` · ${esc(x.donoNome)}`}</small></td><td>${esc(x.numero || '—')}</td><td>${x.vence ? dataBr(x.vence) : '—'}</td><td>${estado(x)}</td>
    <td>${x.nivel != null && x.nivel <= 3 ? `<small class="doc-como">${esc(x.resolver)}</small>` : ''}</td>
    <td>${editavel ? `<button type="button" class="bt-icone" data-doc="${esc(x.id)}" aria-label="Editar ${esc(x.rotulo)} ${esc(x.donoNome)}">${ic('lapis')}</button>` : `<a class="bt-icone" href="#receitas" aria-label="Abrir receitas">${ic('lapis')}</a>`}</td></tr>`;
}

function telaDocumentos() {
  const d = db(), todos = F.vencimentos(d), faixas = F.faixasAlerta(d), fz = N.fuso();
  const grupos = GRUPOS.map(([k, tit, cor, fn]) => [k, tit, cor, todos.filter(fn).sort((a, b) => (a.dias == null ? -1e9 : a.dias) - (b.dias == null ? -1e9 : b.dias))]);
  return `${topo('Documentos e vencimentos', `· alertas em ${faixas.join(', ')} dias · ${N.rotuloFuso(fz)}`, '')}
  <section class="bloco"><header class="bloco-cab">${ic('escudo')}<h2>Registros da empresa</h2><button type="button" class="bt bt-p" data-novo-doc>${ic('mais1')} Registro</button></header>
    <p class="dica">Registro no MAPA da empresa, SISANT e RETA de cada drone, seguro casco, CAAR de cada piloto, ART do agrônomo, validade da receita e SARPAS por operação. A empresa vê aqui o que vence antes de virar problema.</p></section>
  ${grupos.map(([k, tit, cor, itens]) => (itens.length || k === 'venc' ? `<section class="bloco doc-g doc-g-${k}"><header class="bloco-cab"><h2>${esc(tit)}</h2>${chip(String(itens.length), cor)}</header>
    ${itens.length ? `<div class="tabela-rola"><table class="tabela"><thead><tr><th>Documento</th><th>Número</th><th>Validade</th><th>Situação</th><th>Como resolver</th><th></th></tr></thead><tbody>${itens.map(linha).join('')}</tbody></table></div>` : '<p class="vazio-p">Nada vencido nem faltando.</p>'}</section>` : '')).join('')}
  <section class="bloco"><header class="bloco-cab">${ic('mapa')}<h2>SARPAS por operação</h2></header>
    <p class="dica">O SARPAS vale por operação. Abra a aplicação agendada e anote o protocolo e a validade.</p>
    ${d.aplicacoes.filter((a) => ['agendada', 'andamento', 'pausada'].includes(a.status)).slice(0, 12).map((a) => `<p class="doc-sarpas"><b>${esc(N.nomeTalhao(N.talhao(a.talhaoId)))}</b> <small>${dataBr(a.dia)}</small> ${a.sarpas && a.sarpas.numero ? chip(`protocolo ${esc(a.sarpas.numero)}`, 'verde') : chip('sem protocolo', 'cinza')} <button type="button" class="bt bt-p" data-sarpas="${esc(a.id)}">${a.sarpas ? 'Editar' : 'Anotar'}</button></p>`).join('') || '<p class="vazio-p">Nenhuma aplicação agendada.</p>'}</section>`;
}

const camposDoc = (x) => `<label>Número<input name="numero" value="${esc(x.numero || '')}" required></label><label>Validade<input type="date" name="vence" value="${esc(x.vence || '')}"></label>`;

function formDoc(id) {
  const d = db(), v = F.vencimentos(d).find((x) => x.id === id);
  if (!v) return;
  abrir(`${cab(`${v.rotulo}${v.dono === 'empresa' ? '' : ` · ${v.donoNome}`}`)}<form class="form" id="f-doc">${camposDoc(v)}<div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    $('#f-doc', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target);
      if (v.dono === 'empresa') {
        const reg = v.id === 'doc:mapa' ? null : d.docs.find((y) => `doc:${y.id}` === v.id);
        if (reg) Object.assign(reg, { numero: o.numero, vence: o.vence });
        else { d.docs.push({ id: uid('r'), tipo: 'Registro no MAPA', numero: o.numero, vence: o.vence }); d.empresa.regMapa = o.numero; }
      } else if (v.dono === 'drone') F.gravarDoc(d.drones.find((y) => y.id === v.donoId), v.tipo, o);
      else if (v.dono === 'piloto' || v.dono === 'rt') F.gravarDoc(d.pessoas.find((y) => y.id === v.donoId), v.tipo, o);
      else if (v.dono === 'operacao') { const a = d.aplicacoes.find((y) => y.id === v.donoId); a.sarpas = { numero: o.numero, vence: o.vence }; }
      registrar(`atualizou ${v.rotulo} ${v.donoNome}`); salvar(); fechar(); mostra();
    });
  });
}

function formRegistro() {
  abrir(`${cab('Novo registro da empresa')}<form class="form" id="f-doc"><label>Tipo<select name="tipo">${TIPOS_EMPRESA.map(([v, r]) => `<option value="${esc(v)}">${esc(r)}</option>`).join('')}</select></label>
    <label>Nome, se escolheu Outro<input name="outro" placeholder="ex.: Licença ambiental"></label>${camposDoc({})}<div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    $('#f-doc', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target), tipo = o.tipo === 'Outro' ? (o.outro || 'Registro') : o.tipo;
      db().docs.push({ id: uid('r'), tipo, numero: o.numero, vence: o.vence });
      if (tipo === 'Registro no MAPA') db().empresa.regMapa = o.numero;
      registrar(`cadastrou registro ${tipo}`); salvar(); fechar(); mostra();
    });
  });
}

function formSarpas(id) {
  const a = N.aplicacao(id); if (!a) return;
  abrir(`${cab('SARPAS', N.nomeTalhao(N.talhao(a.talhaoId)))}<form class="form" id="f-doc"><label>Protocolo<input name="numero" value="${esc((a.sarpas && a.sarpas.numero) || '')}" required></label>
    <label>Validade<input type="date" name="vence" value="${esc((a.sarpas && a.sarpas.vence) || a.dia || '')}"></label><div class="j-acoes">${a.sarpas ? `<button type="button" class="bt bt-verm" id="tira-sp">${ic('lixo')} Tirar</button>` : ''}<button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Salvar</button></div></form>`, (j) => {
    $('#f-doc', j).addEventListener('submit', (e) => { e.preventDefault(); const o = lerForm(e.target); a.sarpas = { numero: o.numero, vence: o.vence }; registrar('anotou o SARPAS da operação'); salvar(); fechar(); mostra(); });
    $('#tira-sp', j) && $('#tira-sp', j).addEventListener('click', () => confirmar('Tirar o protocolo?', 'A operação fica sem SARPAS anotado.', 'Tirar', () => { delete a.sarpas; salvar(); mostra(); }));
  });
}

const depoisDocumentos = () => {
  $$('[data-doc]').forEach((b) => b.addEventListener('click', () => formDoc(b.dataset.doc)));
  $$('[data-sarpas]').forEach((b) => b.addEventListener('click', () => formSarpas(b.dataset.sarpas)));
  $('[data-novo-doc]') && $('[data-novo-doc]').addEventListener('click', formRegistro);
};

registrarTela('documentos', telaDocumentos, { depois: depoisDocumentos, nav: 'frota', css: 'css/frota.css' });
