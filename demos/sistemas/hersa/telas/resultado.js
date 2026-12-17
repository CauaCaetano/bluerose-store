// Hersa · Resultado (#resultado e #resultado/<período>): quanto ganhei ou perdi por OS, drone, piloto, cliente e mês,
// com cada linha de custo aberta, e os custos da empresa que alimentam a conta (F10). Período: AAAA-MM, 12m ou tudo.
import { $, $$, esc, ic, chip, n1, brl, hoje, diaMais, topo, toast, lerForm, num, numIn, salvar, registrar } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db } from './_comum.js';
import { resultadoOS, resultadoPor, periodoDe, CAMPOS_CUSTO, CAMPOS_DRONE } from '../custos.js';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (k) => { const [a, m] = String(k).split('-'); return m ? `${MESES[+m - 1]} de ${a}` : k; };
const mesAnt = (k) => { const [a, m] = k.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };

function periodoDaRota(id) {
  const h = hoje(), mes = h.slice(0, 7);
  if (id === 'tudo') return { chave: 'tudo', per: null, rotulo: 'desde o começo' };
  if (id === '12m') return { chave: '12m', per: { ini: diaMais(h, -364), fim: h }, rotulo: 'nos últimos 12 meses' };
  const k = /^\d{4}-\d{2}$/.test(id || '') ? id : mes;
  return { chave: k, per: periodoDe(k), rotulo: `em ${nomeMes(k)}` };
}

// "Ganhou R$ 1.200,00" / "Perdeu R$ 213,60", sempre com o sinal escrito em palavra e na cor
// Com custo faltando, a conta não vira "ganhou": sai como parcial, em cor neutra (nada de lucro que não existe).
const ganhou = (v, inc) => (inc ? `Parcial: ${v < 0 ? '−' : ''}${brl(Math.abs(v))}` : v < 0 ? `Perdeu ${brl(-v)}` : `Ganhou ${brl(v)}`);
const cls = (v, inc) => (inc ? 'rs-parc' : v < 0 ? 'rs-neg' : 'rs-pos');
const porHa = (v) => (v == null ? '' : `${v < 0 ? '−' : ''}${brl(Math.abs(v))}/ha`);
// resultado por hectare: o que sobra (ou falta) depois do custo; não confundir com o custo por hectare
const sobraHa = (v, inc) => (v == null ? '' : `${inc ? 'por ha' : v < 0 ? 'falta' : 'sobra'} ${v < 0 ? '−' : ''}${brl(Math.abs(v))}/ha`);
const incompleto = (x) => (x.incompleto ? chip('incompleto', 'ambar') : '');

function detalheOS(r) {
  const linhas = r.linhas.map((l) => `<tr class="${l.falta ? 'rs-falta' : ''}"><td><b>${esc(l.rotulo)}</b><small>${esc(l.falta ? `falta informar: ${l.falta}` : l.conta)}</small></td><td class="num">${l.valor == null ? '—' : brl(l.valor)}</td></tr>`).join('');
  return `<div class="tabela-rola"><table class="tabela rs-linhas"><tbody>
    <tr class="rs-receita"><td><b>Valor do serviço</b><small>${n1(r.areaHa)} ha${r.areaHa ? ` · ${brl(r.receita / r.areaHa)}/ha` : ''}</small></td><td class="num"><b>${brl(r.receita)}</b></td></tr>
    ${linhas}</tbody>
    <tfoot><tr><td><b>Custo</b>${r.custoHa != null ? `<small>${brl(r.custoHa)}/ha</small>` : ''}</td><td class="num"><b>${brl(r.custo)}</b></td></tr>
    <tr><td><b>${r.resultado < 0 ? 'Prejuízo' : 'Lucro'}</b>${r.incompleto ? '<small>parcial: faltam custos</small>' : ''}</td><td class="num"><b class="${cls(r.resultado, r.incompleto)}">${r.resultado < 0 ? '−' : ''}${brl(Math.abs(r.resultado))}</b></td></tr></tfoot></table></div>
    <p class="rs-preco">${r.precoEmpate != null ? `Para não perder: <b>${brl(r.precoEmpate)}/ha</b>.` : 'Preço para não perder: falta informar imposto e taxa de cartão.'} ${r.precoMinimo != null ? `Com a sua margem: <b>${brl(r.precoMinimo)}/ha</b>.` : r.precoEmpate != null ? 'Informe a margem que você quer para ver o preço mínimo.' : ''}</p>`;
}

function blocoOS(lista) {
  if (!lista.length) return '<p class="vazio-p">Nenhuma aplicação concluída neste período.</p>';
  return lista.map(({ o, r }) => `<details class="rs-os" data-os="${esc(o.id)}"><summary>
    <span class="rs-os-nome"><b>${esc(o.num || o.id)}</b><small>${o.cliente ? `${esc(o.cliente)} · ` : ''}${n1(r.areaHa)} ha</small></span>
    <span class="rs-os-val"><b class="${cls(r.resultado, r.incompleto)}">${ganhou(r.resultado, r.incompleto)}</b><small>${sobraHa(r.resultadoHa, r.incompleto)} ${incompleto(r)}</small></span></summary>
    ${detalheOS(r)}</details>`).join('');
}

function blocoDim(tit, icone, lista, vazio) {
  return `<section class="bloco rs-dim"><header class="bloco-cab">${ic(icone)}<h2>${tit}</h2></header>
    ${lista.length ? `<ul class="rs-lista">${lista.map((x) => `<li><span class="rs-lista-nome"><b>${esc(x.nome)}</b><small>${n1(x.areaHa)} ha · valor ${brl(x.receita)} · custo ${brl(x.custo)}</small></span>
      <span class="rs-lista-val"><b class="${cls(x.resultado, x.incompleto)}">${ganhou(x.resultado, x.incompleto)}</b><small>${sobraHa(x.resultadoHa, x.incompleto)} ${incompleto(x)}</small></span></li>`).join('')}</ul>` : `<p class="vazio-p">${vazio}</p>`}</section>`;
}

function formCustos() {
  const d = db(), c = d.cfg.custos || {};
  const campo = (nome, rot, un, v) => `<label><span>${esc(rot)} <span class="rs-un">(${esc(un)})</span></span><input name="${esc(nome)}" inputmode="decimal" value="${esc(numIn(v))}" placeholder="falta informar"></label>`;
  const valDrone = (x, k) => (k === 'vidaUtilHa' ? x.vidaUtil && x.vidaUtil.ha : x[k]);
  return `<section class="bloco" id="rs-custos"><header class="bloco-cab">${ic('cfg')}<h2>Custos da empresa</h2></header>
    ${d.cfg.exemplo && d.cfg.exemplo.custos ? '<p class="aviso-a">Valores de exemplo da demonstração, não são custos reais. Troque pelos seus e salve.</p>' : ''}
    <p class="rs-ajuda">Campo vazio fica como "falta informar" e a conta sai incompleta. Ponha 0 no que você não tem.</p>
    <form class="form rs-form" id="f-custos">
      <div class="rs-grade">${CAMPOS_CUSTO.map(([k, rot, un]) => campo(k, rot, un, c[k])).join('')}</div>
      ${d.drones.map((x) => `<details class="rs-drone"><summary>${ic('drone')} ${esc(x.nome)} <small>${esc(x.modelo || '')} · ${CAMPOS_DRONE.filter(([k]) => valDrone(x, k) == null || valDrone(x, k) === '').length ? 'falta informar' : 'custos informados'}</small></summary>
        <div class="rs-grade">${CAMPOS_DRONE.map(([k, rot, un]) => campo(`d.${x.id}.${k}`, rot, un, valDrone(x, k))).join('')}</div></details>`).join('')}
      <p class="rs-ajuda">A manutenção entra pelo que for lançado na frota (rateada pelos hectares do drone em 12 meses). Despesas de uma OS (hospedagem, pedágio) entram na própria OS.</p>
      <div class="j-acoes"><button class="bt bt-laranja">Salvar custos</button></div>
    </form></section>`;
}

function telaResultado(id) {
  const d = db(), P = periodoDaRota(id), mes = hoje().slice(0, 7);
  const porOS = resultadoPor('os', P.per, d);
  const ordens = porOS.map((x) => {
    const o = d.ordens.find((y) => y.id === x.chave), r = resultadoOS(o || x.chave, d, P.per);
    const cl = r && d.clientes.find((c) => c.id === r.clienteId);
    return { o: { id: x.chave, num: x.nome, cliente: cl ? cl.nome : '' }, r };
  }).filter((x) => x.r);
  const tot = porOS.reduce((s, x) => ({ area: s.area + x.areaHa, receita: s.receita + x.receita, custo: s.custo + x.custo, inc: s.inc || x.incompleto, f: s.f.concat(x.faltam), n: s.n + x.n }), { area: 0, receita: 0, custo: 0, inc: false, f: [], n: 0 });
  const res = Math.round((tot.receita - tot.custo) * 100) / 100, faltam = [...new Set(tot.f)];
  const filtros = [[mes, 'Este mês'], [mesAnt(mes), 'Mês passado'], ['12m', '12 meses'], ['tudo', 'Tudo']];
  return `${topo('Resultado', '· quanto ganhei ou perdi', '')}
  <nav class="filtros rs-periodo" aria-label="Período">${filtros.map(([k, r]) => `<a class="filtro ${P.chave === k ? 'ativo' : ''}" href="#resultado/${k}">${r}</a>`).join('')}</nav>
  <section class="bloco rs-total">
    <p class="rs-total-cab">${esc(P.rotulo.charAt(0).toUpperCase() + P.rotulo.slice(1))} · ${tot.n} ${tot.n === 1 ? 'aplicação' : 'aplicações'} · ${n1(tot.area)} ha</p>
    ${tot.n ? `<p class="rs-total-val ${cls(res, tot.inc)}">${ganhou(res, tot.inc)}</p>${tot.inc ? '<p class="rs-total-sub"><b>Só com os custos já informados: o resultado real é menor.</b></p>' : ''}
    <p class="rs-total-sub">Valor dos serviços ${brl(tot.receita)} · custo ${brl(tot.custo)}${tot.area ? ` · ${sobraHa(res / tot.area, tot.inc)}` : ''}</p>` : '<p class="rs-total-sub">Nenhuma aplicação concluída neste período.</p>'}
    ${tot.inc ? `<p class="rs-aviso">${ic('alerta')} <span><b>Conta incompleta.</b> Falta informar: ${esc(faltam.slice(0, 4).join('; '))}${faltam.length > 4 ? ` e mais ${faltam.length - 4}` : ''}. <button type="button" class="rs-link" data-ir-custos>Informar custos</button></span></p>` : ''}
  </section>
  <section class="bloco"><header class="bloco-cab">${ic('orc')}<h2>Por OS</h2><span class="rs-dica">toque para ver cada custo</span></header>${blocoOS(ordens)}</section>
  ${blocoDim('Por drone', 'drone', resultadoPor('drone', P.per, d), 'Nenhum voo no período.')}
  ${blocoDim('Por piloto', 'equipe', resultadoPor('piloto', P.per, d), 'Nenhum voo no período.')}
  ${blocoDim('Por cliente', 'contrato', resultadoPor('cliente', P.per, d), 'Nenhum cliente atendido no período.')}
  ${blocoDim('Por mês', 'agenda', resultadoPor('mes', P.per, d).map((x) => Object.assign({}, x, { nome: nomeMes(x.chave) })), 'Nenhum mês com aplicação.')}
  ${formCustos()}`;
}

function depoisResultado() {
  const b = $('[data-ir-custos]'); if (b) b.addEventListener('click', () => { const s = $('#rs-custos'); if (s) { s.scrollIntoView({ behavior: 'smooth', block: 'start' }); const i = $('input', s); if (i) setTimeout(() => i.focus({ preventScroll: true }), 300); } });
  const f = $('#f-custos');
  if (f) f.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = db(), o = lerForm(f), val = (v) => (v === '' || v == null ? null : num(v));
    d.cfg.custos = d.cfg.custos || {};
    CAMPOS_CUSTO.forEach(([k]) => { d.cfg.custos[k] = val(o[k]); });
    d.drones.forEach((x) => CAMPOS_DRONE.forEach(([k]) => {
      const v = val(o[`d.${x.id}.${k}`]);
      if (k === 'vidaUtilHa') { const vu = Object.assign({}, x.vidaUtil || {}); if (v == null) delete vu.ha; else vu.ha = v; x.vidaUtil = Object.keys(vu).length ? vu : null; }
      else x[k] = v;
    }));
    if (d.cfg.exemplo) d.cfg.exemplo.custos = false; // a empresa conferiu: deixa de ser exemplo
    registrar('atualizou os custos da empresa'); salvar(); toast('Custos guardados. A conta foi refeita.'); mostra();
  });
  // a OS aberta fica à vista (no celular a lista é longa)
  $$('.rs-os').forEach((det) => det.addEventListener('toggle', () => { if (det.open) det.scrollIntoView({ block: 'nearest' }); }));
}

registrarTela('resultado', telaResultado, { depois: depoisResultado, css: 'css/resultado.css', menu: { rotulo: 'Resultado', icone: 'dinheiro', depoisDe: 'financeiro' } });
