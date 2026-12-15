// Hersa · Financeiro (#financeiro): a receber, atrasado e recebidos.
import * as N from '../nucleo.js';
import { $$, esc, ic, chip, ha, brl, dataBr, hoje, diaMais, topo, toast, wa, salvar, registrar } from '../nucleo.js';
import { registrarTela, mostra } from './roteador.js';
import { db } from './_comum.js';

function telaFinanceiro() {
  const d = db(), con = d.aplicacoes.filter((a) => a.status === 'concluida');
  const aberto = con.filter((a) => !(a.cobranca && a.cobranca.pago)).sort((a, b) => ((a.cobranca || {}).vence || '9').localeCompare((b.cobranca || {}).vence || '9'));
  const pagos = con.filter((a) => a.cobranca && a.cobranca.pago).sort((a, b) => (b.cobranca.pagoEm || '').localeCompare(a.cobranca.pagoEm || ''));
  const soma = (l) => l.reduce((s, a) => s + N.valorAp(a), 0), atras = aberto.filter((a) => a.cobranca && a.cobranca.vence < hoje());
  const linha = (a, pago) => { const c = N.contrato(a.contratoId), cl = c && N.cliente(c.clienteId); return `<tr><td>${dataBr(a.dia)}</td><td><b>${esc(cl ? cl.nome : '')}</b><small>${esc(N.nomeTalhao(N.talhao(a.talhaoId)))} · ${esc(c ? c.numero : '')}</small></td><td class="num">${ha(N.areaAp(a))}</td><td class="num"><b>${brl(N.valorAp(a))}</b></td><td>${a.cobranca ? esc(a.cobranca.nf || 'sem nota') : chip('aguardando aceite', 'ambar')}</td><td>${pago ? `pago ${dataBr(a.cobranca.pagoEm)}` : a.cobranca ? (a.cobranca.vence < hoje() ? chip(`venceu ${dataBr(a.cobranca.vence)}`, 'verm') : `vence ${dataBr(a.cobranca.vence)}`) : '—'}</td><td>${pago ? '' : a.cobranca ? `<button type="button" class="bt bt-p bt-verde" data-pago="${esc(a.id)}">Recebido</button> <a class="bt bt-p" target="_blank" rel="noopener" href="${wa(cl && cl.tel, `Olá, ${cl ? cl.contato || cl.nome : ''}. Lembrete: ${brl(N.valorAp(a))} da aplicação no ${N.nomeTalhao(N.talhao(a.talhaoId))} (${dataBr(a.dia)}), vencimento ${dataBr(a.cobranca.vence)}. ${d.empresa.nome}`)}">${ic('zap')} Lembrar</a>` : `<a class="bt bt-p" href="#aplicacao/${esc(a.id)}">Pedir aceite</a>`}</td></tr>`; };
  return `${topo('Financeiro', '· cobrança por hectare aplicado', '')}
  <section class="kpis kpis4"><div class="kpi"><div><small>A receber</small><b>${brl(soma(aberto))}</b><span>${aberto.length} aplicações</span></div></div><div class="kpi"><div><small>Atrasado</small><b class="${atras.length ? 'verm' : ''}">${brl(soma(atras))}</b></div></div><div class="kpi"><div><small>Recebido (30 dias)</small><b class="verde-t">${brl(soma(pagos.filter((a) => (a.cobranca.pagoEm || '') >= diaMais(hoje(), -30))))}</b></div></div><div class="kpi"><div><small>Hectares cobrados</small><b>${ha(con.reduce((s, a) => s + N.areaAp(a), 0))}</b></div></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('dinheiro')}<h2>A receber</h2></header><div class="tabela-rola"><table class="tabela"><thead><tr><th>Aplicação</th><th>Contratante</th><th class="num">Área</th><th class="num">Valor</th><th>Nota</th><th>Vencimento</th><th></th></tr></thead><tbody>${aberto.map((a) => linha(a)).join('') || '<tr><td colspan="7" class="vazio-p">Nada em aberto.</td></tr>'}</tbody></table></div></section>
  <section class="bloco"><header class="bloco-cab">${ic('ok')}<h2>Recebidos</h2></header><div class="tabela-rola"><table class="tabela"><thead><tr><th>Aplicação</th><th>Contratante</th><th class="num">Área</th><th class="num">Valor</th><th>Nota</th><th>Pagamento</th><th></th></tr></thead><tbody>${pagos.slice(0, 30).map((a) => linha(a, true)).join('') || '<tr><td colspan="7" class="vazio-p">Nenhum ainda.</td></tr>'}</tbody></table></div></section>`;
}
const depoisFinanceiro = () => $$('[data-pago]').forEach((b) => b.addEventListener('click', () => { const a = N.aplicacao(b.dataset.pago); a.cobranca.pago = true; a.cobranca.pagoEm = hoje(); registrar(`recebeu ${brl(N.valorAp(a))}`); salvar(); toast('Recebimento registrado.'); mostra(); }));

registrarTela('financeiro', telaFinanceiro, { depois: depoisFinanceiro });
