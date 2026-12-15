// Hersa · Relatório MAPA do mês (#mapa): conferência campo a campo, planilha CSV e impressão.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, ha, dataBr, topo } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db, mesMapa } from './_comum.js';

function telaMapa() {
  const d = db(), mm = mesMapa(), sel = sessionStorage.getItem('faixa-mes') || mm.chave;
  const meses = [...new Set(d.aplicacoes.filter((a) => a.status === 'concluida').map((a) => a.dia.slice(0, 7)).concat([mm.chave]))].sort().reverse();
  const aps = d.aplicacoes.filter((a) => a.status === 'concluida' && a.dia.slice(0, 7) === sel).sort((a, b) => a.dia.localeCompare(b.dia));
  const areaT = aps.reduce((s, a) => s + N.areaAp(a), 0), falta = aps.filter((a) => N.camposMapa(a).faltam.length);
  const [ano, mes] = sel.split('-');
  return `${topo('Relatório MAPA', `· Portaria 298: registro de cada aplicação e o relatório do mês até o dia 15`, `<button type="button" class="bt" data-csv>${ic('baixar')} Planilha (CSV)</button><button type="button" class="bt" data-imp>Imprimir</button>`)}
  <div class="filtros">${meses.map((k) => `<button type="button" class="filtro ${k === sel ? 'ativo' : ''}" data-mes="${esc(k)}">${esc(k.split('-').reverse().join('/'))}</button>`).join('')}</div>
  <section class="kpis kpis4"><div class="kpi"><div><small>Aplicações</small><b>${aps.length}</b></div></div><div class="kpi"><div><small>Área tratada</small><b>${ha(areaT)}</b></div></div><div class="kpi"><div><small>Prontas</small><b class="verde-t">${aps.length - falta.length}</b></div></div><div class="kpi"><div><small>Com dado faltando</small><b class="${falta.length ? 'laranja' : ''}">${falta.length}</b><span>entrega até ${dataBr(new Date(Date.UTC(+ano, +mes, 15)).toISOString().slice(0, 10))}</span></div></div></section>
  <section class="bloco"><div class="tabela-rola"><table class="tabela tabela-mapa"><thead><tr><th>Data</th><th>Contratante</th><th>Propriedade</th><th>Cultura</th><th class="num">Área (ha)</th><th>Produto e dose</th><th class="num">Calda</th><th>Clima</th><th>Receita</th><th>Piloto · drone</th><th></th></tr></thead><tbody>
  ${aps.map((a) => { const c = Object.fromEntries(N.camposMapa(a).campos), f = N.camposMapa(a).faltam; return `<tr class="${f.length ? 'falta' : ''}"><td>${esc(c['Data e horário'])}</td><td>${esc(c.Contratante)}</td><td>${esc(c['Propriedade e município'])}</td><td>${esc(c.Cultura)}</td><td class="num">${esc(c['Área tratada (ha)'])}</td><td>${esc(c['Produto e dose'])}</td><td class="num">${esc(c['Volume de calda'])}</td><td><small>${esc(c['Clima (vento, temp., umidade)'])}</small></td><td>${esc(c['Receituário agronômico'])}</td><td>${esc(c['Piloto e drone'])}</td><td>${f.length ? `<a class="bt bt-p bt-laranja" href="#aplicacao/${esc(a.id)}">Falta ${esc(f[0].toLowerCase())}</a>` : chip('ok', 'verde')}</td></tr>`; }).join('') || '<tr><td colspan="11" class="vazio-p">Nenhuma aplicação concluída nesse mês. O relatório é obrigatório mesmo sem voo: entregue informando zero.</td></tr>'}
  </tbody></table></div></section>
  <p class="dica">Confira os campos com a portaria vigente e com o seu responsável técnico: o MAPA está revendo as regras de aplicação por drone.</p>`;
}
const depoisMapa = () => {
  $$('[data-mes]').forEach((b) => b.addEventListener('click', () => { sessionStorage.setItem('faixa-mes', b.dataset.mes); mostra(); }));
  $('[data-imp]').addEventListener('click', () => window.print());
  $('[data-csv]').addEventListener('click', () => {
    const sel = sessionStorage.getItem('faixa-mes') || mesMapa().chave, aps = db().aplicacoes.filter((a) => a.status === 'concluida' && a.dia.slice(0, 7) === sel);
    const cab0 = N.camposMapa(aps[0] || { voos: [] }).campos.slice(0, 11).map((x) => x[0]);
    const linhas = [cab0].concat(aps.map((a) => { const c = Object.fromEntries(N.camposMapa(a).campos); return cab0.map((k) => c[k] || ''); }));
    N.baixar(`MAPA-${sel}.csv`, '﻿' + linhas.map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n'), 'text/csv;charset=utf-8');
  });
};

registrarTela('mapa', telaMapa, { depois: depoisMapa });
