// Hersa · tela Hoje (#hoje): números do dia, aplicações de hoje, MAPA do mês, regularização, a receber e amanhã.
import * as N from '../nucleo.js';
import { esc, ic, chip, n0, n1, ha, brl, dataBr, hoje, diaMais, topo } from '../nucleo.js';
import { registrarTela } from './roteador.js';
import { db, stAp, drones, mesMapa } from './_comum.js';
import * as F from '../frota.js';
import { lembretesMapa, linhaMapa } from '../relatorios.js';
import { janelaParaAgenda } from '../clima.js';
import { resumo as resumoFin } from '../financeiro.js';

function linhaPrograma(a) {
  const t = N.talhao(a.talhaoId), c = N.contrato(a.contratoId), ar = N.areaAp(a), at = N.areaTalhao(t);
  let sit = stAp(a);
  if (a.status === 'concluida') sit = `${chip(`Concluída ${a.fim || ''}`, 'verde')}${a.aceite ? `<small class="mini-ok">conferida pelo produtor ${esc((a.aceite.em || '').slice(11, 16))}</small>` : ''}`;
  if (a.status === 'andamento') sit = `${chip(`Em aplicação ${n0(at ? Math.min(100, ar / at * 100) : 0)}% (${n1(ar)} ha)`, 'laranja')}${a.semSinalMin ? `<small class="mini-alerta">${ic('sinal')} sem sinal há ${esc(a.semSinalMin)} min</small>` : ''}`;
  const acao = a.status === 'concluida' ? `<a class="bt-icone" href="#aplicacao/${esc(a.id)}" title="Relatório">${ic('receita')}</a>`
    : a.status === 'andamento' ? `<a class="bt bt-verde bt-p" href="#piloto/${esc(a.id)}">${ic('lupa')} Acompanhar</a>` : `<a class="bt bt-p" href="#piloto/${esc(a.id)}">Abrir</a>`;
  return `<tr><td class="nw"><b>${esc(c ? c.numero : "—")}</b></td><td><b>${esc(N.nomeTalhao(t))}</b></td><td>${esc((t && t.cultura) || '')}</td><td class="num"><b>${n1(at)}</b></td><td>${esc(drones(a) || '—')}</td><td>${sit}</td><td class="num">${a.status === 'concluida' ? brl(N.valorAp(a)) : `${brl(at * N.precoAp(a))}<small>(previsto)</small>`}</td><td>${acao}</td></tr>`;
}

function telaHoje() {
  const d = db(), h = hoje(), aps = d.aplicacoes.filter((a) => a.dia === h && a.status !== 'cancelada');
  if (!d.talhoes.length && !d.contratos.length) return boasVindas();
  const prog = aps.reduce((s, a) => s + N.areaTalhao(N.talhao(a.talhaoId)), 0), feito = aps.reduce((s, a) => s + N.areaAp(a), 0);
  const emCampo = new Set(aps.filter((a) => a.status === 'andamento' || a.status === 'pausada').flatMap((a) => (a.voos || []).map((v) => v.droneId).concat(a.drones || [])));
  const pessoas = new Set(aps.filter((a) => a.status !== 'concluida').flatMap((a) => (a.voos || []).map((v) => v.pilotoId).concat(a.equipe || [])));
  const semSinal = aps.filter((a) => a.semSinalMin && a.status === 'andamento').length;
  const concl = aps.filter((a) => a.status === 'concluida').reduce((s, a) => s + N.valorAp(a), 0), prev = aps.filter((a) => a.status !== 'concluida').reduce((s, a) => s + N.areaTalhao(N.talhao(a.talhaoId)) * N.precoAp(a), 0);
  const mm = mesMapa(), doMes = d.aplicacoes.filter((a) => a.status === 'concluida' && a.dia.slice(0, 7) === mm.chave), comFalta = doMes.map((a) => [a, linhaMapa(d, a).pendencias.map((p) => p.titulo)]).filter((x) => x[1].length);
  const reg = N.regularidade();
  // OS já faturada (cobrança na OS, com parcelas): o valor entra no "Total a receber", não como aplicação a cobrar
  const osFaturada = (a) => !!(a.ordemId && ((d.ordens || []).find((o) => o && o.id === a.ordemId) || {}).cobranca);
  const aberto = d.aplicacoes.filter((a) => a.status === 'concluida' && !(a.cobranca && a.cobranca.pago) && !osFaturada(a));
  const amanha = d.aplicacoes.filter((a) => a.dia === diaMais(h, 1) && a.status === 'agendada');
  return `${topo('Hoje', `· ${N.diaSemana(h)}, ${dataBr(h)}`, '')}
  <section class="kpis">
    <div class="kpi">${ic('talhao', 'kpi-ic')}<div><b>${ha(prog)}</b><span>programados hoje</span></div></div>
    <div class="kpi">${ic('drone', 'kpi-ic laranja')}<div><b class="laranja">${ha(feito)}</b><span>aplicados (${n0(prog ? feito / prog * 100 : 0)}%)</span></div></div>
    <a class="kpi kpi-link" href="#campo"><div>${ic('equipe', 'kpi-ic')}</div><div><small>Frota em campo:</small><b class="medio">${emCampo.size} de ${d.drones.length} ${d.drones.length === 1 ? 'drone' : 'drones'} · ${pessoas.size} ${pessoas.size === 1 ? 'pessoa' : 'pessoas'}</b>${semSinal ? `<span class="laranja">${ic('sinal')} ${semSinal} sem sinal</span>` : '<span class="verde-t">todos com sinal</span>'}</div><span class="seta">›</span></a>
  </section>
  <section class="bloco">
    <header class="bloco-cab">${ic('drone')}<h2>Aplicações de hoje</h2><a class="bt bt-p" href="#agenda">${ic('mais1')} Agendar</a></header>
    ${aps.length ? `<div class="tabela-rola"><table class="tabela"><thead><tr><th>Contrato</th><th>Fazenda / Talhão</th><th>Cultura</th><th class="num">Área (ha)</th><th>Drones</th><th>Situação</th><th class="num">Valor</th><th>Ação</th></tr></thead><tbody>${aps.map(linhaPrograma).join('')}</tbody>
    <tfoot><tr><td colspan="3"><b>Total de hoje</b></td><td class="num"><b>${n1(prog)} ha</b></td><td colspan="4" class="num">concluído <b>${brl(concl)}</b> · previsto <b>${brl(prev)}</b></td></tr></tfoot></table></div>`
    : `<p class="vazio-p">Nenhuma aplicação marcada para hoje. ${amanha.length ? `Amanhã tem ${amanha.length}.` : ''} <a href="#agenda">Abrir a agenda</a></p>`}
  </section>
  <section class="cartoes3">
    <article class="cartao">
      <header>${ic('receita')}<div><h3>Relatório MAPA de ${mm.nome}</h3><small>Vence ${dataBr(mm.vence)}</small></div></header>
      ${lembretesMapa(d, hoje()).map((l) => `<p class="${l.nivel === 'atrasado' || l.nivel === 'hoje' ? 'aviso-r' : 'aviso-a'}">${ic('alerta')} <span>${esc(l.texto)}</span></p>`).join('')}
      <p class="grande">${ic('ok', 'verde-t')} <b>${doMes.length - comFalta.length}</b> ${doMes.length - comFalta.length === 1 ? 'aplicação pronta' : 'aplicações prontas'}${comFalta.length ? ` · <span class="laranja">${ic('alerta')} <b>${comFalta.length}</b> com dado faltando</span>` : ''}</p>
      ${comFalta.slice(0, 3).map(([a, f]) => `<a class="pendencia" href="#aplicacao/${esc(a.id)}">${esc(N.nomeTalhao(N.talhao(a.talhaoId)))}: falta ${esc(f[0].toLowerCase())} <b>Abrir ›</b></a>`).join('')}
      <a class="bt bt-verde bt-largo" href="#mapa">${comFalta.length ? 'Corrigir' : 'Ver o relatório'}</a>
    </article>
    <article class="cartao">
      <header>${ic('escudo')}<div><h3>Regularização</h3></div></header>
      ${reg.ok && !reg.vencendo.length ? `<p class="tudo-dia">${ic('ok')} <span><b>Tudo em dia</b><small>${esc(reg.itens.map((i) => i.nome.split(' ')[0]).filter((v, i, x) => x.indexOf(v) === i).slice(0, 5).join(', '))} válidos</small></span></p>` : ''}
      ${reg.ruins.map((i) => `<p class="aviso-r">${ic('alerta')} <b>${esc(i.nome)}</b> ${i.estado === 'falta' ? 'sem número' : `venceu em ${dataBr(i.vence)}`}</p>`).join('')}
      ${reg.vencendo.map((i) => `<p class="aviso-a">${ic('alerta')} <span><b>${esc(i.nome)}</b> vence em ${dataBr(i.vence)}${i.obs ? ` — ${esc(i.obs)}` : ''}.</span></p>`).join('')}
      ${!reg.itens.length ? '<p class="vazio-p">Cadastre os registros (MAPA, SIPEAGRO, seguro, CAAR dos pilotos) para o selo aparecer no relatório do produtor.</p>' : ''}
      <a class="bt bt-claro bt-largo" href="#documentos">Ver documentos</a>
    </article>
    <div class="col">
      <article class="cartao">
        <header>${ic('dinheiro')}<div><h3>A receber</h3></div></header>
        ${aberto.slice(0, 2).map((a) => `<p class="receber ${a.cobranca ? 'liberado' : 'previsto'}"><b>${brl(N.valorAp(a))}</b><small>${esc(N.nomeTalhao(N.talhao(a.talhaoId)))} · ${a.cobranca ? `${esc(a.cobranca.nf || 'sem nota')} · vence ${dataBr(a.cobranca.vence)}` : 'cobra após o aceite do produtor'}</small></p>`).join('') || (resumoFin(d, { por: N.quem(), valorAp: (a) => N.valorAp(a) }).aReceber ? '' : '<p class="vazio-p">Nada em aberto.</p>')}
        ${(() => { const r = resumoFin(d, { por: N.quem(), valorAp: (a) => N.valorAp(a) }); return r.aReceber || r.previsto ? `<p class="total-aberto">Total a receber: <b>${brl(r.aReceber)}</b>${r.previsto ? ` + ${brl(r.previsto)} ainda não faturado` : ''} <a href="#financeiro">ver</a></p>` : ''; })()}
      </article>
      ${F.painelAmanhaHtml(F.amanha(d, undefined, { janelaDe: janelaParaAgenda(d) }))}
    </div>
  </section>`;
}
function boasVindas() {
  return `${topo('Bem-vindo ao Hersa', '')}
  <section class="boas">
    <a class="bt bt-laranja boas-ja" href="#comecar">${ic('mais1')} Criar a primeira OS agora</a>
    <p class="dica">Cliente, fazenda, área e data numa tela só. O resto (receita, piloto, drone) você completa depois.</p>
    <h2>Ou monte tudo em três passos</h2>
    <ol class="passos">
      <li><b>Cadastre uma fazenda e os talhões.</b> Arraste o .zip do CAR, o KML do Google Earth ou a borda que o drone já mediu. Também dá para desenhar no mapa ou andar a borda com o celular.<a class="bt bt-laranja" href="#fazendas">${ic('talhao')} Fazendas e talhões</a></li>
      <li><b>Coloque os seus registros e a equipe.</b> MAPA, SIPEAGRO, seguro e o CAAR de cada piloto. Eles formam o selo que o produtor vê no relatório.<a class="bt" href="#frota">${ic('escudo')} Frota</a></li>
      <li><b>Faça o contrato e agende a aplicação.</b> Com a receita agronômica anexada, o piloto vê tudo no celular e o relatório sai sozinho no fim.<a class="bt" href="#contratos">${ic('contrato')} Contratos</a></li>
    </ol>
    <p class="dica">Já usa outro sistema ou planilha? Em <a href="#config">Configurações › Trazer dados</a> você importa a lista de clientes.</p>
  </section>`;
}

registrarTela('hoje', telaHoje, { css: 'css/frota.css' }); // frota.css: painel de amanhã
