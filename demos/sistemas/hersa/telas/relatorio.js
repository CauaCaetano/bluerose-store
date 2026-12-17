// Hersa · Relatório da aplicação (#aplicacao/<id>): mapa, clima, produto, responsáveis, aceite e registro lacrado.
import * as N from '../nucleo.js';
import { $, esc, ic, n0, n1, n2, ha, brl, dataBr, hoje, diaMais, topo, abrir, fechar, cab, toast, lerForm, num, wa, salvar, registrar, mapas } from '../nucleo.js';
import { centro, rumo } from '../geo.js';
import { criarMapa, talhaoNoMapa, sensiveisNoMapa, trajetosNoMapa, falhasNoMapa, enquadrar, distanciasSensiveis, perimetroNoMapa, buscarLugar } from '../mapa.js';
import { registrarTela, mostra } from './roteador.js';
import { pdfRelatorio, pdfDossie, linhaMapa, totalProduto, textoTotalProduto } from '../relatorios.js';
import { entregar, podeCompartilhar, carregarJsPDF } from '../pdf.js';
import { reanalise, leiturasDoVoo, textoLeitura } from '../clima.js';
import { publicarRelatorio } from '../reaplicacao.js';
import { db, conta, drones } from './_comum.js';
import { areaDaOrdem } from '../os.js';

function grafico(a) {
  const s = leiturasDoVoo(a.clima); if (!s.length) return '<p class="vazio-p">Sem leitura de clima registrada.</p>';
  // uma leitura só não faz linha no gráfico: mostra a leitura escrita
  if (s.length < 2) return `<p class="vazio-p">Leitura: ${esc(textoLeitura(s[0]))}. Com só uma leitura não dá para desenhar o gráfico.</p>`;
  const W = 760, Hh = 184, x0 = 46, x1 = W - 54, y0 = 30, y1 = Hh - 30, ini = N.horaMin(s[0].h), fim = N.horaMin(s[s.length - 1].h) || ini + 1;
  const vMax = Math.max(16, Math.ceil(Math.max(...s.map((x) => x.vento)) + 2)), dMax = 10;
  const X = (h) => x0 + (N.horaMin(h) - ini) / (fim - ini) * (x1 - x0), Yv = (v) => y1 - v / vMax * (y1 - y0), Yd = (v) => y1 - v / dMax * (y1 - y0);
  const lim = db().cfg.ventoMax, cont = (lista, Y, k) => lista.map((p, i) => `${i ? 'L' : 'M'}${X(p.h).toFixed(1)},${Y(p[k]).toFixed(1)}`).join(' ');
  const marcas = []; for (let m = Math.ceil(ini / 30) * 30; m <= fim; m += 30) marcas.push(m);
  return `<svg class="grafico" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Vento e Delta T durante a aplicação">
    <rect x="${x0}" y="${Yv(lim)}" width="${x1 - x0}" height="${y1 - Yv(lim)}" fill="#E8F1D6"/>
    ${(a.pausas || []).map((p) => `<rect x="${X(p.ini)}" y="${y0}" width="${Math.max(2, X(p.fim) - X(p.ini))}" height="${y1 - y0}" fill="#FBD9B4" opacity=".85"/>`).join('')}
    <line x1="${x0}" x2="${x1}" y1="${Yv(lim)}" y2="${Yv(lim)}" stroke="#1E4A2C" stroke-dasharray="6 4"/><text x="${x0 + 6}" y="${Yv(lim) - 5}" class="g-txt">${esc(lim)} km/h (limite de voo)</text>
    ${[0, 4, 8, 12, 16].filter((v) => v <= vMax).map((v) => `<text x="${x0 - 8}" y="${Yv(v) + 4}" class="g-eixo" text-anchor="end">${v}</text>`).join('')}
    ${[0, 2, 4, 6, 8, 10].map((v) => `<text x="${x1 + 8}" y="${Yd(v) + 4}" class="g-eixo laranja-f">${v}</text>`).join('')}
    ${marcas.map((m) => `<text x="${x0 + (m - ini) / (fim - ini) * (x1 - x0)}" y="${Hh - 10}" class="g-eixo" text-anchor="middle">${N.minHora(m)}</text>`).join('')}
    <path d="${cont(s, Yd, 'dt')}" fill="none" stroke="#F07A1B" stroke-width="2.2"/><path d="${cont(s, Yv, 'vento')}" fill="none" stroke="#1E4A2C" stroke-width="2.6"/>
    <text x="8" y="13" class="g-eixo">km/h</text><text x="${W - 44}" y="13" class="g-eixo laranja-f">ΔT °C</text>
  </svg><p class="legenda"><i class="lg-verde"></i>Vento (km/h) <i class="lg-laranja"></i>Delta T (°C) <i class="lg-faixa"></i>Faixa segura (vento ≤ ${esc(lim)} km/h) ${(a.pausas || []).length ? `<i class="lg-pausa"></i>Pausa (${esc(a.pausas.map((p) => `${p.ini}–${p.fim}`).join(', '))})` : ''}</p>`;
}
// o registro do servidor traz a hora em que chegou lá (lacre novo); nos antigos era só um texto
const guardadoEm = (s) => { const r = s && s.recebido; if (!r) return typeof s === 'string' ? s : ''; const d = new Date(r); return isNaN(d) ? String(r) : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); };
// faixa "mín–máx"; com uma leitura só (ou valores iguais) mostra um número
const fx = (par, f) => (f(par[0]) === f(par[1]) ? f(par[0]) : `${f(par[0])}–${f(par[1])}`);
function telaRelatorio(id) {
  const a = N.aplicacao(id); if (!a) return '<div class="vazio"><h2>Aplicação não encontrada</h2><a class="bt" href="#aplicacoes">Voltar</a></div>';
  const d = db(), t = N.talhao(a.talhaoId), f = t && N.fazenda(t.fazendaId), c = N.contrato(a.contratoId), cl = c && N.cliente(c.clienteId), r = N.receita(a.receitaId), p = r && N.produto(r.produtoId), ag = r && N.pessoa(r.agronomoId);
  const ar = N.areaAp(a), at = N.areaTalhao(t), oa = a.ordemId && ordemDe(a), ac = oa ? areaDaOrdem(d, oa) : at, difA = ac && ar ? (ar - ac) / ac : 0, cob = N.coberturaAp(a), rc = N.resumoClima(a), cd = N.conferenciaDose(a), reg = N.regularidade(), ds = distanciasSensiveis(t, f ? f.sensiveis : []);
  const minutos = N.minutosAp(a), parado = (a.pausas || []).reduce((s, x) => s + N.horaMin(x.fim) - N.horaMin(x.ini), 0);
  const voosPor = {}; (a.voos || []).forEach((v) => { const k = v.droneId; voosPor[k] = voosPor[k] || { min: 0, area: 0, calda: 0, piloto: v.pilotoId }; voosPor[k].min += +v.minutos || 0; voosPor[k].calda += +v.caldaL || 0; voosPor[k].area += v.areaHa || 0; });
  // área por drone, quando há trajeto: proporcional ao comprimento das passadas
  if (cob) { const tot = (a.voos || []).reduce((s, v) => s + (v.linha || []).length, 0) || 1; Object.values(voosPor).forEach((x) => { x.area = 0; }); (a.voos || []).forEach((v) => { voosPor[v.droneId].area += ar * (v.linha || []).length / tot; }); }
  const lacrada = !!a.lacre;
  return `<div class="rel">
  ${topo('Relatório da aplicação', `· ${esc(f ? f.nome : '')} · ${dataBr(a.dia)}`, `<a class="bt bt-p" href="#aplicacoes">‹ Aplicações</a>`)}
  <section class="rel-cab">
    <div class="rel-faz">${ic('talhao', 'rel-ic')}<div><h2>${esc(f ? f.nome : '')}</h2><span>${esc([t ? `Talhão ${t.nome}` : '', (t && t.cultura) || (r && r.cultura) || '', f ? `${f.municipio}-${f.uf}` : ''].filter(Boolean).join(' · '))}</span></div></div>
    <div class="rel-area"><b>${ha(ar)}</b><span>aplicados (${n0(at ? Math.min(100, ar / at * 100) : 0)}% do talhão)</span></div>
  </section>
  ${a.status !== 'concluida' ? `<p class="aviso-a">${ic('alerta')} Aplicação ${a.status === 'agendada' ? 'ainda não começou' : 'em andamento'}. O relatório fica completo e é lacrado quando o piloto encerra o talhão. <a href="#piloto/${esc(a.id)}">Abrir no modo piloto</a></p>` : ''}
  <section class="rel-mapa">
    <div class="mapa" id="mapa-rel" aria-label="Mapa do talhão com o trajeto dos drones"></div>
    <aside class="rel-lado">
      ${rc ? `<p class="caixa">${ic('ok', 'verde-t')} <span>Vento predominante <b>${rc.dir == null ? '' : `de ${rumo(rc.dir)} – `}${n0((rc.vento[0] + rc.vento[1]) / 2)} km/h</b></span></p>` : ''}
      <div class="caixa"><b>Áreas sensíveis</b> (distância até o talhão)${ds.length ? ds.map((x) => `<p class="sens ${x.perto ? 'perto' : ''}">${ic(x.s.tipo === 'agua' ? 'agua' : x.s.tipo === 'mata' ? 'arvore' : x.s.tipo === 'apiario' ? 'abelha' : 'casa')} ${esc(x.s.nome)}: <b>${x.d < 1000 ? `${n0(x.d)} m` : `${n1(x.d / 1000)} km`}</b>${x.perto ? ` <small>(faixa ${n0(x.faixa)} m)</small>` : ''}</p>`).join('') : '<p class="vazio-p">Nenhuma cadastrada na fazenda.</p>'}</div>
      ${cob ? `<div class="caixa cob ${cob.pct >= 99.5 ? 'cob-ok' : 'cob-falha'}">${ic(cob.pct >= 99.5 ? 'ok' : 'alerta')}<span><b>${cob.pct >= 99.5 ? '100% coberto' : `${n1(cob.falta)} ha sem passada`}</b><small>pelas passadas do trajeto: ${n1(cob.pct)}% do talhão coberto${(a.voos || []).some((v) => !(v.linha && v.linha.length > 1)) ? '. Voos anotados à mão não têm trajeto e não entram nesta conta' : ''}</small></span></div>` : ''}
    </aside>
  </section>
  <p class="rel-trajeto">${ic('receita')} Trajeto do log ${(a.voos || []).length ? `dos drones ${esc(drones(a))}` : '—'} · Centro do talhão ${t && centro(t.pol) ? centro(t.pol).map((x) => x.toFixed(5)).join(', ') : '—'} ${(a.voos || []).some((v) => v.linha && v.linha.length) ? '· <button type="button" class="link" data-kml-trajeto>trajeto em KML</button>' : ''}</p>
  <section class="bloco"><header class="bloco-cab verde">${ic('dinheiro')}<h2>Linha do tempo da aplicação</h2><span class="cab-info">${ic('relogio')} ${esc(a.ini)} → ${esc(a.fim || '…')} · ${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')} voando${parado ? ` · ${parado} min parado por vento` : ''}</span></header>${grafico(a)}</section>
  ${rc ? `<section class="rel-clima"><div class="rc-tit">${ic('vento')} Resumo do clima</div><p>Vento <b>${fx(rc.vento, n0)} km/h</b>${rc.dir == null ? '' : ` de ${rumo(rc.dir)}`} em voo · rajada máx. <b>${n0(rc.rajada)} km/h</b>${(a.pausas || []).length ? ' (aplicação pausada)' : ''} · Umidade <b>${fx(rc.ur, n0)}%</b> · Temp. <b>${fx(rc.temp, n0)} °C</b> · Delta T <b>${fx(rc.dt, n1)} °C</b> (faixa ${esc(d.cfg.deltaMin)}–${esc(d.cfg.deltaMax)} °C)</p></section>` : ''}
  <section class="rel-duas">
    <article class="bloco"><header class="bloco-cab verde">${ic('drone')}<h2>Drones e área aplicada</h2></header>
      ${Object.keys(voosPor).map((k) => `<p class="linha-dr"><b>${esc((N.drone(k) || {}).nome)}</b> · <b>${ha(voosPor[k].area)}</b> · ${voosPor[k].min} min de voo · ${n0(voosPor[k].calda)} L de calda <small>${esc((N.pessoa(voosPor[k].piloto) || {}).nome || '')}</small></p>`).join('') || '<p class="vazio-p">Nenhum voo registrado.</p>'}
      <p class="total-ap">Total aplicado <b>${ha(ar)}</b> · <b>${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')}</b> de voo</p>
      <div class="tres-areas"><div><small>Área contratada${oa ? ` (${esc(oa.num || 'OS')})` : ''}</small><b>${ha(ac)}</b></div><div><small>Área voada (log)</small><b>${ha(ar)}</b></div><div><small>Calda gasta</small><b>${n0(N.caldaAp(a))} L</b></div></div>
      ${oa && a.status === 'concluida' && Math.abs(difA) > 0.05 ? `<p class="aviso-a">${ic('alerta')} <span>Foram aplicados <b>${ha(ar)}</b>, mas a ${esc(oa.num || 'OS')} foi orçada com <b>${ha(ac)}</b> (${difA > 0 ? '+' : ''}${n0(difA * 100)}%). ${difA > 0 ? 'A área a mais não está no valor combinado: ajuste ao faturar a OS.' : 'Confira se o talhão ficou incompleto.'}</span></p>` : ''}
    </article>
    <article class="bloco"><header class="bloco-cab verde">${ic('gota')}<h2>Produto aplicado</h2></header>
      ${r ? `<div class="prod"><div>${N.itensRec(r).map((i) => { const pi = N.produto(i.produtoId) || {}; return `<b>${esc(pi.nome || '')}</b> <span>(${esc(pi.ingrediente || '')})</span><div class="prod-doses"><div><small>Dose</small><b>${n2(i.dose)} ${esc(i.unidade || 'L/ha')}</b></div></div>`; }).join('')}<div class="prod-doses"><div><small>Calda</small><b>${n0(r.calda)} L/ha</b></div></div></div>
      <div class="prod-tot"><small>Total de produto</small><b>${(() => { const tp = totalProduto(a, N.itensRec(r), ar); return tp.length ? `${textoTotalProduto(tp)}${a.produtoEstimado || tp.some((t) => t.un !== 'L') ? ' <small>(estimado)</small>' : ''}` : '—'; })()}</b><small>Total de calda</small><b>${n0(N.caldaAp(a))} L</b></div></div>
      ${cd ? `<p class="${cd.ok ? 'conf-ok' : 'conf-alerta'}">${ic(cd.ok ? 'ok' : 'alerta')} Dose real: <b>${n1(cd.caldaHa)} L/ha</b> de calda${cd.prodHa != null ? ` e <b>${n2(cd.prodHa)} L/ha</b> de produto` : ''} — ${cd.ok ? (cd.estimado ? 'calda dentro da receita (±10%)' : 'dentro da receita (±10%)') : `fora da receita (${cd.difCalda > 0 ? '+' : ''}${n0(cd.difCalda)}% na calda)`}</p>${cd.estimado ? `<p class="aviso-a">${ic('alerta')} Total de produto <b>estimado</b> pela receita (área × dose): o piloto não anotou o total gasto, então a dose de produto não foi conferida. Use “Corrigir um dado” com o valor medido.</p>` : ''}` : ''}` : (() => { const pa = N.produto(a.produtoId); return pa ? `<div class="prod"><div><b>${esc(pa.nome)}</b>${pa.ingrediente ? ` <span>(${esc(pa.ingrediente)})</span>` : ''}<div class="prod-doses"><div><small>Tipo</small><b>${esc(pa.tipo || pa.classe || '—')}</b></div></div></div>
      <div class="prod-tot"><small>Total de calda</small><b>${n0(N.caldaAp(a))} L</b></div></div><p class="aviso-a">${ic('alerta')} Sem receita agronômica: produto que não é agrotóxico, dose conforme a bula.</p>` : '<p class="aviso-r">Sem receita agronômica vinculada.</p>'; })()}
    </article>
  </section>
  <section class="rel-duas">
    <article class="bloco"><header class="bloco-cab verde">${ic('equipe')}<h2>Responsáveis</h2></header><dl class="dl">
      <dt>Responsável técnico</dt><dd>${esc(ag ? ag.nome : '—')}</dd><dt>Registro profissional</dt><dd>${esc(ag ? (N.docDe(ag, 'caar').numero || N.docDe(ag, 'art').numero || '—') : '—')}</dd>
      <dt>Empresa aplicadora</dt><dd>${esc(d.empresa.nome)}${d.empresa.cnpj ? ` · CNPJ ${esc(d.empresa.cnpj)}` : ''}</dd><dt>Registro MAPA</dt><dd>${esc(d.empresa.regMapa || '—')}</dd>
      <dt>Pilotos</dt><dd>${[...new Set((a.voos || []).map((v) => v.pilotoId))].map((pid) => { const pp = N.pessoa(pid) || {}; return `${esc(pp.nome)} (${esc((a.voos.find((v) => v.pilotoId === pid) && (N.drone(a.voos.find((v) => v.pilotoId === pid).droneId) || {}).nome) || '')}, ${esc(N.docDe(pp, 'caar').numero || 'sem CAAR')})`; }).join('<br>') || '—'}</dd>
      ${d.docs.filter((x) => /seguro/i.test(x.tipo)).map((x) => `<dt>Seguro</dt><dd>${esc(x.numero)}</dd>`).join('')}</dl>
      <p class="selo ${reg.ok ? 'selo-ok' : 'selo-falta'}">${ic('escudo')} ${reg.ok ? '<b>Empresa regular</b>: registros e CAAR dos pilotos dentro da validade' : `<b>Atenção</b>: ${esc(reg.ruins.map((x) => x.nome).join(', ') || 'documentos não cadastrados')}`}</p></article>
    <article class="bloco"><header class="bloco-cab verde">${ic('receita')}<h2>Receituário agronômico</h2></header>${r ? `<dl class="dl">
      <dt>Receita</dt><dd>nº ${esc(r.numero)} · emitida ${dataBr(r.emitida)}</dd><dt>Emitente</dt><dd>${esc(ag ? ag.nome : '')}</dd><dt>Alvo</dt><dd>${esc(r.alvo)}</dd><dt>Cultura / estádio</dt><dd>${esc(r.cultura)} · ${esc(r.estadio)}</dd>
      <dt>Modalidade</dt><dd>${esc(r.modalidade || 'aplicação aérea por drone')}</dd><dt>Gota / faixa</dt><dd>${esc(r.gota)} · faixa ${n0(((a.voos || [])[0] || {}).largura || d.cfg.largura)} m</dd>
      <dt>Reentrada / carência</dt><dd>${esc(r.reentradaH)} h · ${esc(r.carenciaD)} dias</dd><dt>Embalagens</dt><dd>tríplice lavagem · devolução</dd></dl>` : '<p class="vazio-p">—</p>'}</article>
  </section>
  ${c ? `<section class="rel-contrato">${ic('contrato')}<p><b>Contratante ${esc(cl ? cl.nome : '')}</b> · ${esc(c.numero)} · ${ha(ar)} × ${brl(c.precoHa)} = <b>${brl(N.valorAp(a))}</b><br><small>${a.cobranca ? `${esc(a.cobranca.nf || 'nota a emitir')} · vence ${dataBr(a.cobranca.vence)} · ${a.cobranca.pago ? 'pago' : 'aguardando pagamento'}` : 'cobrança sai depois do aceite'}</small></p></section>` : ''}
  <section class="rel-aceite">${a.aceite ? `<span class="aceito">${ic('ok')} ACEITO</span><p><b>${esc(a.aceite.nome)}</b><br>${dataBr(a.aceite.em)} às ${esc((a.aceite.em || '').slice(11, 16))} · ${esc(a.aceite.via || '')}${a.lacre ? `<br>código do documento <b class="verde-t">${N.codigoCurto(a.lacre.hash)}</b>` : ''}</p>`
    : a.status === 'concluida' ? `<span class="aguarda">${ic('relogio')} AGUARDANDO O ACEITE</span><p>O produtor confere o relatório e aceita pelo link. Contestação: até ${esc(d.cfg.contestacaoH)} h, com laudo.</p><button type="button" class="bt bt-verde" data-pedir-aceite>${ic('zap')} Pedir o aceite</button>${conta() ? '' : '<button type="button" class="bt" data-aceitar>Simular o aceite</button>'}` : '<p>O aceite do produtor aparece aqui depois que o talhão for encerrado.</p>'}
    <small class="contesta">Contestação: até ${esc(d.cfg.contestacaoH)} h, com laudo.</small></section>
  <details class="rel-det"><summary>Detalhes técnicos (registro lacrado, avisos aos vizinhos, correções, conferência MAPA)</summary>
    <div class="det-grade">
      <div><h3>${ic('lacre')} Registro lacrado</h3>${lacrada ? `<p>Lacrado em ${dataBr(a.lacre.em)} às ${new Date(a.lacre.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} por ${esc(a.lacre.por)}.<br>Impressão digital (SHA-256):<code>${esc(a.lacre.hash)}</code></p><p id="conf-lacre">Conferindo…</p>${a.lacre.servidor ? `<p class="mini-ok">Também guardado no servidor em ${esc(guardadoEm(a.lacre.servidor))}.</p>` : '<p id="lacre-fila" class="aviso-a" role="status">Conferindo se já subiu para o servidor…</p>'}` : a.status === 'concluida' ? `<p class="aviso-a">${ic('alerta')} <b>Sem lacre.</b> A aplicação está encerrada, mas o registro lacrado não está neste aparelho: os dados não podem ser conferidos.</p>` : '<p>Ainda não lacrado: o lacre é feito quando o piloto encerra o talhão.</p>'}</div>
      <div><h3>${ic('zap')} Avisos aos vizinhos</h3>${(a.avisos || []).length ? `<ul>${a.avisos.map((x) => { const v = ((f && f.vizinhos) || []).find((y) => y.id === x.vizinhoId) || {}; return `<li>${esc(v.nome || 'vizinho')} · ${dataBr(x.em)} ${esc(x.em.slice(11, 16))} · ${esc(x.via)}</li>`; }).join('')}</ul>` : '<p>Nenhum aviso registrado.</p>'}</div>
      <div><h3>${ic('lapis')} Correções depois do lacre</h3>${(a.correcoes || []).length ? `<ul>${a.correcoes.map((x) => `<li>${dataBr(x.em)} · ${esc(x.quem)}: ${esc(x.campo)} de “${esc(x.de)}” para “${esc(x.para)}” — ${esc(x.motivo)}</li>`).join('')}</ul>` : '<p>Nenhuma. Qualquer correção fica listada aqui, com quem fez e o motivo.</p>'}${lacrada ? '<button type="button" class="bt bt-p" data-corrigir>Corrigir um dado (com motivo)</button>' : ''}</div>
      <div><h3>${ic('receita')} Conferência MAPA</h3>${(() => { const m = linhaMapa(d, a), f = m.pendencias.map((x) => x.titulo), r = m.avisos.map((x) => x.titulo), pode = m.pendencias.concat(m.avisos).some((x) => x.complementa);
        return `${f.length ? `<p class="aviso-a"><b>Falta, e a Portaria exige:</b> ${esc(f.join(', '))}</p>` : '<p class="mini-ok">Tudo que a Portaria 298 exige está preenchido.</p>'}${r.length ? `<p class="dica"><b>Recomendado, não bloqueia o mês:</b> ${esc(r.join(', '))}</p>` : ''}${pode ? '<button type="button" class="bt bt-p" data-completar>Completar</button>' : ''}`; })()}</div>
    </div>
  </details>
  <section class="rel-saida" aria-label="Documentos">
    <div class="rel-botoes">${podeCompartilhar('relatorio.pdf') ? `<button type="button" class="bt bt-verde bt-g" data-pdf-compartilhar>${ic('zap')} Compartilhar PDF</button>` : ''}<button type="button" class="bt bt-laranja bt-g" data-pdf>${ic('baixar')} Baixar PDF</button>
    <button type="button" class="bt bt-g" data-dossie>${ic('escudo')} Dossiê de deriva (PDF)</button><button type="button" class="bt bt-g" data-portal>${ic('lacre')} ${portalDe(a) ? 'Link do portal' : 'Criar link do portal'}</button><button type="button" class="bt bt-g" data-zap>${ic('zap')} Mandar o link no WhatsApp</button></div>
    <p class="rel-saida-txt" id="rel-saida" role="status">${portalDe(a) ? `Link do portal: <a href="${esc(portalDe(a).url)}" target="_blank" rel="noopener">${esc(portalDe(a).url)}</a>${portalDe(a).revogado === true ? ' <small>(revogado: o produtor não consegue mais abrir)</small>' : ''}${portalDe(a).demo || !espaco() ? ' <small>(exemplo da demonstração: não abre)</small>' : ''}<span id="rel-qr" class="rel-qr" aria-label="QR do link do portal"></span>` : 'O PDF é gerado neste aparelho, mesmo sem sinal. No celular, “Compartilhar” manda o arquivo para o WhatsApp.'}</p>
  </section>
  </div>`;
}
const depoisRelatorio = (id) => {
  const a = N.aplicacao(id); if (!a) return;
  const t = N.talhao(a.talhaoId), f = t && N.fazenda(t.fazendaId), el = $('#mapa-rel');
  if (el && t) {
    const m = criarMapa(el, { rolar: false }); mapas.push(m);
    if (f) { perimetroNoMapa(m, f.perimetro); sensiveisNoMapa(m, f.sensiveis, false); }
    talhaoNoMapa(m, t, { opacidade: 0.18, rotulo: false });
    trajetosNoMapa(m, a.voos);
    const cob = N.coberturaAp(a); if (cob && cob.pct < 99.5 && a.status === 'concluida') falhasNoMapa(m, cob.falhas, cob.lado);
    if (t.pol && t.pol.length >= 3) enquadrar(m, [t.pol], 18);
    else if (f && f.perimetro && f.perimetro.length >= 3) enquadrar(m, [f.perimetro], 18);
    else {
      // talhão sem desenho: abre no município da fazenda; sem lugar, esconde o mapa e diz o que fazer
      const semMapa = () => { const el4 = $('#mapa-rel'); if (el4) { try { m.remove(); } catch (e) { /* já removido */ } el4.classList.add('mapa-vazio'); el4.innerHTML = '<p class="dica">Talhão sem desenho: desenhe em Fazendas e talhões.</p>'; } };
      const ponha = (lat, lon) => { if ($('#mapa-rel')) { try { m.setView([lat, lon], 12, { animate: false }); } catch (e) { /* mapa já saiu da tela */ } } };
      if (f && Array.isArray(f.centroMapa) && f.centroMapa.length === 2) ponha(f.centroMapa[0], f.centroMapa[1]);
      else if (f && f.municipio) buscarLugar(`${f.municipio}, ${f.uf}, Brasil`).then((r) => { if (r) { f.centroMapa = [r.lat, r.lon]; salvar(); ponha(r.lat, r.lon); } else semMapa(); }).catch(semMapa);
      else semMapa();
    }
  }
  if (a.lacre && $('#conf-lacre')) N.conferirLacre(a).then((r) => {
    const el2 = $('#conf-lacre'); if (!el2 || !r) return;
    el2.innerHTML = r.igual ? `<span class="mini-ok">${ic('ok')} Conferido agora: os dados batem com o lacre.</span>`
      : !r.retratoIntacto ? `<span class="aviso-r">${ic('alerta')} O próprio lacre foi mexido: o registro não confere.</span>`
      : `<span class="aviso-a">${ic('alerta')} Dados diferentes do lacre${r.mudou && r.mudou.length ? ` (mudou depois: ${r.mudou.join(' e ')})` : ''}${r.correcoes ? ` (${r.correcoes} correção registrada abaixo)` : ' e sem correção registrada'}.</span>`;
  }).catch(() => { const el2 = $('#conf-lacre'); if (el2) el2.textContent = 'Não deu para conferir o lacre neste navegador.'; });
  // por que o lacre ainda não está no servidor: o motivo real (lacre grande, trajeto grande, recusa), não só "aguardando"
  const motivos = async () => { const f = window.hersaFila; try { return f && f.motivosAplicacao ? await f.motivosAplicacao(a.id, (a.voos || []).map((v) => v.id)) : []; } catch (e) { return []; } };
  if (a.lacre && !a.lacre.servidor && $('#lacre-fila')) motivos().then((m) => {
    const el3 = $('#lacre-fila'); if (!el3) return;
    if (m.length) { el3.className = 'aviso-r'; el3.innerHTML = `${ic('alerta')} <span><b>Não subiu para o servidor.</b> ${m.map((x) => esc(x)).join(' ')}</span>`; }
    else if (!conta()) { el3.className = 'dica'; el3.textContent = 'Demonstração: o lacre fica só neste aparelho.'; }
    else { el3.className = 'aviso-a'; el3.textContent = 'Lacrado no aparelho, aguardando o servidor (sobe sozinho quando houver sinal).'; }
  });
  const c = N.contrato(a.contratoId), cl = c && N.cliente(c.clienteId);
  const resumo = () => `Relatório da aplicação · ${db().empresa.nome}\n${f ? f.nome : ''} · talhão ${t ? t.nome : ''} · ${dataBr(a.dia)} ${a.ini}–${a.fim}\nÁrea aplicada: ${ha(N.areaAp(a))} · calda ${n0(N.caldaAp(a))} L\nProduto: ${(N.produto((N.receita(a.receitaId) || {}).produtoId) || {}).nome || '—'} · receita nº ${(N.receita(a.receitaId) || {}).numero || '—'}\n${(a.pausas || []).length ? `Pausas por clima: ${a.pausas.map((p) => `${p.ini}–${p.fim}`).join(', ')}\n` : ''}${a.lacre ? `Código do documento: ${N.codigoCurto(a.lacre.hash)}\n` : ''}${a.portal && a.portal.url ? `Relatório completo e conferência do lacre: ${a.portal.url}` : ''}`;
  carregarJsPDF().catch(() => {}); // deixa a biblioteca de PDF pronta enquanto há rede (sem sinal, o sw.js já a guardou)
  const gerar = (qual, compartilhar) => async (e) => {
    const b = e.currentTarget; if (b.disabled) return; b.disabled = true; const txt = b.innerHTML; b.textContent = 'Gerando…';
    try {
      const link = await garantirLink(a);
      const trajetos = await trajetosDe(a);
      const o = { link, trajetos, motivosFila: a.lacre && !a.lacre.servidor ? await motivos() : [] };
      if (qual === 'dossie') Object.assign(o, await reanaliseDe(a));
      const r = await (qual === 'dossie' ? pdfDossie : pdfRelatorio)(db(), a, o);
      if (qual === 'relatorio') guardarNoPortal(a, r).catch((x) => console.warn('Hersa: PDF não foi para o portal agora.', x));
      const como = await entregar(r.blob, r.nome, { compartilhar, titulo: r.nome, texto: resumo() });
      toast(como === 'compartilhado' ? 'PDF enviado.' : como === 'baixado' ? `PDF baixado: ${r.nome}` : 'Envio cancelado.');
    } catch (x) { console.error(x); toast(x && x.message ? x.message : 'Não consegui gerar o PDF.', true); }
    finally { b.disabled = false; b.innerHTML = txt; }
  };
  const qr = $('#rel-qr'), pl = portalDe(a);
  if (qr && pl && pl.revogado !== true) import('../../base/qr.js').then((m) => { if (qr.isConnected && typeof m.qrSVG === 'function') qr.innerHTML = m.qrSVG(pl.url, 140, '#1E4A2C'); }).catch(() => { qr.hidden = true; });
  $('[data-pdf]') && $('[data-pdf]').addEventListener('click', gerar('relatorio', false));
  $('[data-pdf-compartilhar]') && $('[data-pdf-compartilhar]').addEventListener('click', gerar('relatorio', true));
  $('[data-dossie]') && $('[data-dossie]').addEventListener('click', gerar('dossie', podeCompartilhar('dossie.pdf')));
  $('[data-portal]') && $('[data-portal]').addEventListener('click', async () => {
    let l; try { l = await garantirLink(a); } catch (x) { toast(x && x.message ? x.message : 'Não deu para criar o link do portal.', true); return; }
    if (!l) { toast('O link do portal precisa da fila de envio, que não ligou neste aparelho.', true); return; }
    if (l.revogado) { toast('Este link foi revogado. Para reativar, republique o relatório da OS de propósito.', true); return; }
    try { if (navigator.clipboard) await navigator.clipboard.writeText(l.url); } catch (x) { /* sem permissão: o link fica na tela */ }
    mostra(); toast(l.demo ? 'Link de exemplo criado (na demonstração ele não abre).' : 'Link copiado. Ele sobe para o servidor quando houver sinal.');
  });
  $('[data-zap]') && $('[data-zap]').addEventListener('click', async () => { await garantirLink(a); window.open(wa(cl && cl.tel, resumo()), '_blank', 'noopener'); });
  $('[data-pedir-aceite]') && $('[data-pedir-aceite]').addEventListener('click', () => window.open(wa(cl && cl.tel, `${resumo()}\n\nPara aceitar, responda ACEITO. Contestação em até ${db().cfg.contestacaoH} h, com laudo.`), '_blank', 'noopener'));
  $('[data-aceitar]') && $('[data-aceitar]').addEventListener('click', () => registrarAceite(a));
  $('[data-kml-trajeto]') && $('[data-kml-trajeto]').addEventListener('click', () => {
    const pm = (a.voos || []).filter((v) => v.linha && v.linha.length).map((v) => `<Placemark><name>${esc((N.drone(v.droneId) || {}).nome)}</name><LineString><coordinates>${v.linha.map((p) => `${p[1]},${p[0]},0`).join(' ')}</coordinates></LineString></Placemark>`).join('');
    N.baixar(`trajeto-${t.nome}-${a.dia}.kml`, `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${pm}</Document></kml>`, 'application/vnd.google-earth.kml+xml');
  });
  $('[data-corrigir]') && $('[data-corrigir]').addEventListener('click', () => corrigir(a));
  $('[data-completar]') && $('[data-completar]').addEventListener('click', () => completarMapa(a));
};
// link do portal do produtor (nexo_links tipo 'hersarelatorio'), um por OS: formato e publicação em reaplicacao.js (publicarRelatorio);
// o endereço fica em ordem.portal.url. Na demonstração (sem espaço) é só um exemplo que não sobe.
const espaco = () => (window.veltriaConta && window.veltriaConta.espaco) || null;
const ordemDe = (a) => (db().ordens || []).find((o) => o && o.id === a.ordemId) || null;
const portalDe = (a) => { const o = ordemDe(a); return (o && o.portal && o.portal.url ? o.portal : null) || (a.portal && a.portal.url ? a.portal : null); };
async function garantirLink(a) {
  const o = ordemDe(a), ja = portalDe(a);
  if (ja && ja.revogado === true) return { url: ja.url, demo: !espaco(), revogado: true }; // revogado só volta por ação explícita de republicar
  if (ja) return { url: ja.url, demo: !espaco() };
  const fila = window.hersaFila; if (!o || !fila || !fila.publicarLink) return null;
  const p = await publicarRelatorio(db(), o, fila);
  if (!espaco()) p.demo = true;
  registrar(`criou o link do portal da ${o.num || 'OS'}`); salvar();
  return { url: p.url, demo: !espaco() };
}
// PDF vai para o Storage (anexo) e o link passa a citar o arquivo: o portal entrega por URL assinada (hersa-portal)
async function guardarNoPortal(a, r) {
  const fila = window.hersaFila, o = ordemDe(a); if (!espaco() || !fila || !fila.guardarAnexo || !o || !o.portal || !o.portal.token || o.portal.revogado === true) return;
  const g = await fila.guardarAnexo({ id: `rel-${a.id}`, nome: r.nome, blob: r.blob, mime: 'application/pdf' });
  o.portal.pdf = { caminho: g.caminho, sha256: g.sha256 }; salvar();
  await publicarRelatorio(db(), o, fila, { arquivos: [{ caminho: `${espaco()}/${g.caminho}`, nome: r.nome }] }); salvar();
}
// trajetos que já saíram do documento (armazém do aparelho ou Storage)
async function trajetosDe(a) {
  const fila = window.hersaFila, out = {};
  if (!fila || !fila.buscarTrajeto) return out;
  for (const v of a.voos || []) {
    if ((v.linha || []).length > 1 && !v.linhaSimplificada) continue;
    try { const l = await fila.buscarTrajeto(v.id, v.trajeto && v.trajeto.caminho); if (l && l.length > 1) out[v.id] = l; } catch (e) { /* sem sinal: fica o que está no documento */ }
  }
  return out;
}
// reanálise para o dossiê: baixa uma vez (com sinal) e guarda na aplicação; fora do lacre
async function reanaliseDe(a) {
  if (a.reanalise && (a.reanalise.horas || []).length) return {};
  if (!navigator.onLine) return { reanaliseErro: 'Reanálise do modelo: não baixada (aparelho sem sinal). Gere o dossiê de novo com sinal.' };
  const t = N.talhao(a.talhaoId), pol = t && t.pol;
  if (!pol || !pol.length) return { reanaliseErro: 'Reanálise do modelo: talhão sem coordenadas.' };
  const lat = pol.reduce((s, p) => s + p[0], 0) / pol.length, lon = pol.reduce((s, p) => s + p[1], 0) / pol.length;
  const r = await Promise.race([reanalise({ lat, lon, fuso: N.fusoAp(a) }, a.dia), new Promise((ok) => setTimeout(() => ok({ semPrevisao: true }), 8000))]).catch(() => ({ semPrevisao: true }));
  if (r.semPrevisao || !(r.horas || []).length) return { reanaliseErro: 'Reanálise do modelo: não disponível agora (a Open-Meteo publica com alguns dias de atraso ou o servidor não respondeu).' };
  a.reanalise = { baixadaEm: new Date().toISOString(), fonte: r.fonte, horas: r.horas.map((h) => ({ h: h.h, emUTC: h.emUTC, vento: h.vento, rajada: h.rajada, dir: h.dir, temp: h.temp, ur: h.ur, dt: h.dt })) };
  salvar();
  return {};
}
function registrarAceite(a) {
  const c = N.contrato(a.contratoId), cl = c && N.cliente(c.clienteId);
  abrir(`${cab('Registrar o aceite do produtor')}<form class="form" id="f-ac"><label>Quem aceitou<input name="nome" required value="${esc(cl ? cl.contato || cl.nome : '')}"></label>
    <label>Como<select name="via"><option>respondeu ACEITO no WhatsApp</option><option>assinou o relatório impresso</option><option>aceitou pelo link</option></select></label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-verde">Registrar</button></div></form>`, (j) => $('#f-ac', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target);
    a.aceite = { nome: o.nome, via: o.via, em: N.agoraLocal(N.fusoAp(a)), emUTC: N.agoraUTC() };
    if (!a.cobranca) a.cobranca = { valor: 0, nf: '', vence: diaMais(hoje(), (c && c.clausulas && c.clausulas.pagamentoDias) || db().cfg.pagamentoDias), pago: false };
    registrar(`registrou o aceite de ${N.nomeTalhao(N.talhao(a.talhaoId))}`); salvar(); fechar(); toast('Aceite registrado. A cobrança foi liberada.'); mostra();
  }));
}
function corrigir(a) {
  const campos = (a.voos || []).map((v, i) => [`calda_${i}`, `Calda do ${(N.drone(v.droneId) || {}).nome} (L)`, v.caldaL]).concat([['produtoL', a.produtoEstimado ? 'Total de produto (L, hoje estimado)' : 'Total de produto (L)', a.produtoL || '']]);
  abrir(`${cab('Corrigir um dado', 'O registro original continua lacrado. A correção fica listada no relatório, com o motivo.')}<form class="form" id="f-co">
    <label>Dado<select name="campo">${campos.map((x) => `<option value="${x[0]}">${esc(x[1])} · hoje ${esc(x[2])}</option>`).join('')}</select></label>
    <label>Valor certo<input name="valor" inputmode="decimal" required></label><label>Motivo<input name="motivo" required placeholder="ex.: conferido no medidor do tanque"></label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Corrigir</button></div></form>`, (j) => $('#f-co', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target), x = campos.find((c) => c[0] === o.campo), novo = num(o.valor);
    if (o.campo.startsWith('calda_')) a.voos[+o.campo.slice(6)].caldaL = novo; else { a.produtoL = novo; a.produtoEstimado = false; }
    (a.correcoes = a.correcoes || []).push({ em: new Date().toISOString(), quem: N.quem(), campo: x[1], de: String(x[2]), para: String(novo), motivo: o.motivo });
    registrar(`corrigiu ${x[1]} em ${N.nomeTalhao(N.talhao(a.talhaoId))}`); salvar(); fechar(); toast('Correção registrada.'); mostra();
  }));
}
function completarMapa(a) {
  // grava pela chave do campo (a mesma que o relatório do MAPA lê), igual à tela Relatório MAPA
  const lm = linhaMapa(db(), a), ps = lm.pendencias.filter((p) => p.complementa), rec = lm.avisos.filter((p) => p.complementa);
  if (!ps.length && !rec.length) { toast('O que falta aqui não se completa digitando: veja os avisos no relatório do MAPA.', true); return; }
  const dica = { climaMedicao: 'ex.: vento 8 km/h de NE, 27 °C, umidade 62%, anemômetro Kestrel 3000', altura: 'ex.: 3', ponta: 'ex.: atomizador rotativo, gota média', aeronave: 'ex.: PR-123456789 (DJI Agras T50)' };
  abrir(`${cab('Completar o registro', 'O que você digitar aqui sai no relatório marcado como “informado depois”, com data e quem preencheu. O lacre da aplicação não muda.')}
    <form class="form" id="f-cm">${ps.map((p) => `<label>${esc(p.titulo)} <small>(exigido pela Portaria)</small><input name="${esc(p.chave)}" required placeholder="${esc(dica[p.chave] || '')}"><small>${esc(p.motivo)}</small></label>`).join('')}
    ${rec.map((p) => `<label>${esc(p.titulo)} <small>(recomendado, pode deixar em branco)</small><input name="${esc(p.chave)}" placeholder="${esc(dica[p.chave] || '')}"><small>${esc(p.motivo)}</small></label>`).join('')}
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-verde">Salvar</button></div></form>`, (j) => $('#f-cm', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target), em = new Date().toISOString(), por = N.quem();
    a.complementos = a.complementos || {};
    ps.concat(rec).forEach((p) => { if (o[p.chave]) a.complementos[p.chave] = { valor: o[p.chave], em, por }; });
    registrar(`completou o registro MAPA de ${N.nomeTalhao(N.talhao(a.talhaoId))}`); salvar(); fechar(); toast('Registro completado.'); mostra();
  }));
}

registrarTela('aplicacao', telaRelatorio, { depois: depoisRelatorio, nav: 'aplicacoes', css: 'css/relatorio.css' });
