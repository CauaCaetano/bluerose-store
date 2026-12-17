// Hersa · Aplicações (#aplicacoes): lista de cada talhão aplicado, com filtro por situação.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, n0, ha, dataBr, topo } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db, stAp } from './_comum.js';
import { novaAplicacao } from './agenda.js';

function telaAplicacoes() {
  const d = db(), filtro = sessionStorage.getItem('faixa-filtro-ap') || 'todas';
  const lista = d.aplicacoes.filter((a) => filtro === 'todas' || a.status === filtro).sort((a, b) => (b.dia + b.ini).localeCompare(a.dia + a.ini));
  const conta = (s) => d.aplicacoes.filter((a) => s === 'todas' || a.status === s).length;
  return `${topo('Aplicações', '· registro de cada talhão aplicado', `<button type="button" class="bt bt-laranja" data-nova-ap>${ic('mais1')} Agendar</button>`)}
  <div class="filtros">${[['todas', 'Todas'], ['andamento', 'Em aplicação'], ['agendada', 'Agendadas'], ['concluida', 'Concluídas']].map(([k, t]) => `<button type="button" class="filtro ${filtro === k ? 'ativo' : ''}" data-filtro="${k}">${t} <b>${conta(k)}</b></button>`).join('')}</div>
  <section class="bloco"><div class="tabela-rola"><table class="tabela"><thead><tr><th>Dia</th><th>Fazenda / Talhão</th><th>Contrato</th><th class="num">Área aplicada</th><th class="num">Calda</th><th>Dose</th><th>Registro</th><th>Produtor</th><th></th></tr></thead><tbody>
  ${lista.map((a) => { const t = N.talhao(a.talhaoId), c = N.contrato(a.contratoId), cd = N.conferenciaDose(a), os = a.ordemId && (d.ordens || []).find((x) => x && x.id === a.ordemId); return `<tr><td>${dataBr(a.dia)} <small>${esc(a.ini)}</small></td><td><b>${esc(N.nomeTalhao(t))}</b> ${stAp(a)}</td><td>${esc(c ? c.numero : os && os.num ? os.num : '')}</td><td class="num">${N.areaAp(a) ? ha(N.areaAp(a)) : '—'}</td><td class="num">${N.caldaAp(a) ? `${n0(N.caldaAp(a))} L` : '—'}</td>
    <td>${cd ? chip(cd.ok ? (cd.estimado ? 'calda certa · produto estimado' : 'dose certa') : `dose ${cd.difCalda > 0 ? '+' : ''}${n0(cd.difCalda)}%`, cd.ok ? 'verde' : 'ambar') : '—'}</td><td>${a.lacre ? chip('lacrado', 'escuro') : a.status === 'concluida' ? (a.lacrar ? chip('lacrando…', 'cinza') : chip('sem lacre', 'ambar')) : '—'}</td><td>${a.aceite ? chip('aceito', 'verde') : a.status === 'concluida' ? chip('aguardando', 'ambar') : '—'}</td>
    <td><a class="bt bt-p" href="#${a.status === 'concluida' ? 'aplicacao' : 'piloto'}/${esc(a.id)}">Abrir</a></td></tr>`; }).join('') || '<tr><td colspan="9" class="vazio-p">Nenhuma aplicação aqui.</td></tr>'}
  </tbody></table></div></section>`;
}
const depoisAplicacoes = () => {
  $$('[data-filtro]').forEach((b) => b.addEventListener('click', () => { sessionStorage.setItem('faixa-filtro-ap', b.dataset.filtro); mostra(); }));
  $('[data-nova-ap]') && $('[data-nova-ap]').addEventListener('click', () => novaAplicacao());
};

registrarTela('aplicacoes', telaAplicacoes, { depois: depoisAplicacoes });
