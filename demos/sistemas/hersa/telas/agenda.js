// Hersa · Agenda (#agenda): previsão hora a hora por fazenda (rotulada "previsão"), fila pela janela do tempo,
// alerta de área sensível na direção do vento, sugestão de remarcar com aviso ao cliente, agendar, reagendar e avisar
// os vizinhos. A decisão de aplicar é do RT/piloto: a tela orienta e explica.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, ha, n0, dataBr, dataCurta, quando, hoje, diaMais, topo, abrir, fechar, cab, toast, lerForm, wa, uid, salvar, registrar } from '../nucleo.js';
import { registrarTela, ir, mostra } from './roteador.js';
import { db, conta, stAp, opcoesReceita, receitaSugerida } from './_comum.js';
import { centro, distM, rumo } from '../geo.js';
import { localParaUTC, rotuloFuso } from '../tempo.js';
import { previsao, previsaoExemplo, lembrar, calcularJanelas, avaliarHora, horaNoInstante, janelaNoInstante, sugestaoRemarcar, ordenarFila, limitesDe, SEM_PREVISAO } from '../clima.js';
import { riscos, usarBanco } from '../sensiveis.js';
import { podeEscalar, escalarDrone } from '../frota.js';
import { publicarAvisoVizinho, rotuloAviso } from '../reaplicacao.js';
import { agrotoxicoSemReceita } from '../regras.js';
import { itensDaReceita, fmtN } from '../calda.js';

usarBanco(() => N.db);

// vizinho avisado: o aviso foi gerado ou enviado (mesma regra do relatório); "link aberto" é só informação a mais
export const avisadosAp = (a, viz) => { const ids = new Set(((a && a.avisos) || []).filter(Boolean).map((x) => x.vizinhoId)); return (viz || []).filter((v) => ids.has(v.id)).length; };
const ATIVAS = ['agendada', 'andamento', 'pausada'];
const proximas = () => { const h = hoje(); return db().aplicacoes.filter((a) => a.dia >= diaMais(h, -1) && ATIVAS.includes(a.status)).sort((a, b) => (a.dia + a.ini).localeCompare(b.dia + b.ini)); };
const fazDaAp = (a) => { const t = N.talhao(a.talhaoId); return t && N.fazenda(t.fazendaId); };
const marcadoUTC = (a) => a.iniUTC || (a.dia ? localParaUTC(a.dia, a.ini || '06:00', N.fusoAp(a)) : null);
const hm = (iso, fuso) => new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).format(new Date(iso));

function telaAgenda() {
  const prox = proximas().filter((a) => a.dia >= hoje() || a.status !== 'agendada');
  const dias = [...new Set(prox.map((a) => a.dia))];
  const fazs = [...new Map(prox.map(fazDaAp).filter(Boolean).map((f) => [f.id, f])).values()];
  const L = limitesDe(db().cfg);
  return `${topo('Agenda', '· próximas aplicações', `<button type="button" class="bt bt-laranja" data-nova-ap>${ic('mais1')} Agendar aplicação</button>`)}
  ${fazs.length ? `<section class="bloco ag-clima"><header class="bloco-cab">${ic('vento')}<h2>Tempo nas fazendas</h2><small>janela da empresa: ${L.janelaIni}h às ${L.janelaFim}h · vento ${n0(L.ventoMin)}–${n0(L.ventoMax)} km/h · Delta T ${n0(L.deltaMin)}–${n0(L.deltaMax)} °C</small></header>
    ${fazs.map((f) => `<article class="agc" data-prev-faz="${esc(f.id)}"><header><b>${esc(f.nome)}</b><small>${esc(rotuloFuso(N.fusoFazenda(f)))}</small></header><p class="agc-origem" data-origem>buscando a previsão…</p><ol class="agc-horas" data-horas></ol></article>`).join('')}
    <p class="dica">Cada hora em verde está dentro dos limites da empresa. É previsão do modelo para o ponto: no campo, quem decide é o RT ou o piloto com o anemômetro.</p></section>
  <section class="bloco"><header class="bloco-cab">${ic('agenda')}<h2>Fila pela janela do tempo</h2><small>primeiro quem tem janela boa, depois o prazo e a distância da base</small></header><ol class="ag-fila" id="ag-fila"><li class="vazio-p">Montando a fila…</li></ol></section>` : ''}
  ${dias.length ? dias.map((dia) => `<section class="bloco"><header class="bloco-cab">${ic('agenda')}<h2>${esc(quando(dia))}</h2><small>${dataBr(dia)}</small></header>
    <div class="ag-lista">${prox.filter((a) => a.dia === dia).map(cartaoAgenda).join('')}</div></section>`).join('')
    : '<section class="bloco"><p class="vazio-p">Nenhuma aplicação marcada. Use “Agendar aplicação”.</p></section>'}`;
}

const depoisAgenda = () => {
  $('[data-nova-ap]') && $('[data-nova-ap]').addEventListener('click', () => novaAplicacao());
  $$('[data-reagendar]').forEach((b) => b.addEventListener('click', () => reagendar(N.aplicacao(b.dataset.reagendar))));
  $$('[data-avisar]').forEach((b) => b.addEventListener('click', () => avisarVizinhos(N.aplicacao(b.dataset.avisar))));
  carregarClima();
};

// ---------------------------------------------------------------- previsão por fazenda (assíncrono)
function lugarDe(f) {
  const t = db().talhoes.find((x) => x.fazendaId === f.id && x.pol && x.pol.length > 2), c = t ? centro(t.pol) : f.perimetro && f.perimetro.length > 2 ? centro(f.perimetro) : null;
  return c ? { chave: f.id, lat: c[0], lon: c[1], fuso: N.fusoFazenda(f) } : null;
}
async function previsaoDe(f) {
  const l = lugarDe(f); if (!l) return { semPrevisao: true, texto: 'sem previsão (talhão sem contorno no mapa)', horas: [] };
  return conta() ? previsao(l) : lembrar(previsaoExemplo(l)); // demonstração: exemplo marcado, sem ir à internet
}
async function carregarClima() {
  const aps = proximas(), fazs = [...new Map(aps.map(fazDaAp).filter(Boolean).map((f) => [f.id, f])).values()], porFaz = new Map();
  await Promise.all(fazs.map(async (f) => { try { porFaz.set(f.id, await previsaoDe(f)); } catch (e) { porFaz.set(f.id, { semPrevisao: true, texto: SEM_PREVISAO, horas: [] }); } }));
  if (!$('#tela') || document.body.dataset.tela !== 'agenda') return; // saiu da tela enquanto buscava
  const cfg = db().cfg, agora = new Date().toISOString(), fila = [];
  fazs.forEach((f) => { const el = $(`[data-prev-faz="${CSS.escape(f.id)}"]`); if (el) blocoFazenda(el, f, porFaz.get(f.id), cfg, agora); });
  aps.forEach((a) => {
    const f = fazDaAp(a), p = f && porFaz.get(f.id), info = infoAp(a, p, cfg, agora);
    const el = $(`[data-janela="${CSS.escape(a.id)}"]`); if (el) el.innerHTML = info.html;
    const r = $(`[data-riscos="${CSS.escape(a.id)}"]`); if (r) r.innerHTML = info.riscosHtml;
    if (a.status === 'agendada') fila.push(Object.assign({ a, f }, info.fila));
  });
  $$('[data-remarcar]').forEach((b) => b.addEventListener('click', () => reagendar(N.aplicacao(b.dataset.remarcar), { dia: b.dataset.dia, ini: b.dataset.ini, motivo: 'fora da janela boa (previsão)' })));
  const ol = $('#ag-fila');
  if (ol) ol.innerHTML = ordenarFila(fila).map((x) => `<li class="${x.dentro ? 'ok' : x.janelaUTC ? 'fora' : 'sem'}"><a href="#piloto/${esc(x.a.id)}"><b>${esc(N.nomeTalhao(N.talhao(x.a.talhaoId)))}</b>
      <span>${x.janela ? `janela ${esc(quando(x.janela.dia))} ${esc(x.janela.ini)}–${esc(x.janela.fim)}` : esc(x.semTxt)} · marcada ${esc(quando(x.a.dia))} ${esc(x.a.ini || '')}${x.distKm != null ? ` · ${n0(x.distKm)} km da base` : ''}</span></a>
      ${x.dentro ? chip('na janela', 'verde') : x.janelaUTC ? chip('fora da janela', 'laranja') : chip('sem previsão', 'cinza')}</li>`).join('') || '<li class="vazio-p">Nenhuma aplicação agendada.</li>';
}

function blocoFazenda(el, f, p, cfg, agora) {
  const origem = $('[data-origem]', el), lista = $('[data-horas]', el), fz = N.fusoFazenda(f);
  if (!p || p.semPrevisao) { origem.innerHTML = `<b class="sem-prev">${esc((p && p.texto) || SEM_PREVISAO)}</b>`; lista.innerHTML = ''; return; }
  origem.innerHTML = p.exemplo ? `${chip('exemplo', 'ambar')} previsão de exemplo da demonstração, não é previsão real`
    : `${chip('previsão', 'azul')} ${esc(p.fonte)} · ${p.antiga ? `<b class="laranja">sem sinal: última previsão, baixada ${esc(hm(p.baixadaEm, fz))}</b>` : `baixada ${esc(hm(p.baixadaEm, fz))}`}`;
  const L = limitesDe(cfg), t0 = Date.parse(agora) - 3600e3;
  const horas = p.horas.filter((x) => Date.parse(x.emUTC) >= t0 && avaliarHora(x, cfg).noHorario).slice(0, 2 * (L.janelaFim - L.janelaIni));
  let diaAnt = '';
  lista.innerHTML = horas.map((x) => {
    const av = avaliarHora(x, cfg), novoDia = x.dia !== diaAnt; diaAnt = x.dia;
    return `${novoDia ? `<li class="agc-dia">${esc(quando(x.dia))}</li>` : ''}<li class="agc-h ${av.boa ? 'boa' : 'ruim'}" title="${esc(av.boa ? 'dentro dos limites' : av.motivos.join(' · '))}"><b>${esc(x.h.slice(0, 2))}h</b><span>${n0(x.vento)}<small> km/h</small></span><small>${x.dir != null ? esc(rumo(x.dir)) : ''}${x.chuvaProb >= 30 ? ` · ${n0(x.chuvaProb)}% chuva` : ''}</small></li>`;
  }).join('') || `<li class="vazio-p">A previsão não cobre o horário da empresa nas próximas horas.</li>`;
}

function infoAp(a, p, cfg, agora) {
  const t = N.talhao(a.talhaoId), f = t && N.fazenda(t.fazendaId), fz = N.fusoAp(a), mUTC = marcadoUTC(a);
  const base = db().empresa && db().empresa.base, c = t && centro(t.pol);
  const distKm = base && base.lat != null && c ? distM([+base.lat, +base.lon], c) / 1000 : null;
  const prazo = a.prazo || ((db().ordens || []).find((o) => (o.aplicacaoIds || []).includes(a.id)) || {}).prazo || a.dia;
  const fila = { distKm, prazo, janelaUTC: null, janela: null, dentro: false, semTxt: SEM_PREVISAO };
  if (!p || p.semPrevisao || !p.horas.length) return { html: `<span class="sem-prev">${ic('alerta')} ${esc((p && p.texto) || SEM_PREVISAO)}</span>`, riscosHtml: riscosHtml(t, null, null), fila };
  const coberto = p.horas.some((x) => x.dia === a.dia);
  if (!coberto) { fila.semTxt = 'previsão ainda não chega a esse dia'; return { html: `<span class="sem-prev">${ic('agenda')} A previsão ainda não chega a ${esc(dataCurta(a.dia))}.</span>`, riscosHtml: riscosHtml(t, null, null), fila }; }
  const js = calcularJanelas(p.horas, cfg), doDia = js.filter((w) => w.dia === a.dia), naJanela = mUTC && janelaNoInstante(js, mUTC);
  const rot = p.exemplo ? 'previsão de exemplo' : p.antiga ? 'última previsão guardada' : 'previsão';
  let html = doDia.length ? `<span class="janela-boa">${ic('ok')} Janela boa (${rot}): ${doDia.map((w) => `${esc(w.ini)}–${esc(w.fim)}`).join(' e ')}</span>`
    : `<span class="laranja">${ic('alerta')} Sem janela boa nesse dia (${rot})</span>`;
  const prox = naJanela || doDia[0] || js.find((w) => w.dia >= a.dia) || null;
  Object.assign(fila, { janelaUTC: prox ? prox.iniUTC : null, janela: prox, dentro: !!naJanela });
  if (a.status === 'agendada' && !naJanela && mUTC) {
    const s = sugestaoRemarcar(mUTC, p.horas, js, cfg, agora, a.dia);
    if (s && !s.semPrevisao) html += `<span class="ag-fora">Na hora marcada (${esc(a.ini || '')}): ${esc(s.motivos.slice(0, 2).join(' · '))}.</span>`
      + (s.janela ? ` <button type="button" class="bt bt-p bt-laranja" data-remarcar="${esc(a.id)}" data-dia="${esc(s.janela.dia)}" data-ini="${esc(s.janela.ini)}">Remarcar para ${esc(quando(s.janela.dia))} ${esc(s.janela.ini)}</button>` : '');
  }
  const hora = (mUTC && horaNoInstante(p.horas, mUTC)) || (prox && horaNoInstante(p.horas, prox.iniUTC));
  return { html, riscosHtml: riscosHtml(t, hora ? hora.dir : null, hora ? hora.h : null), fila };
}

function riscosHtml(t, dir, h) {
  if (!t) return '';
  const rs = riscos(t, dir, { origemVento: 'previsao' });
  const alertas = rs.filter((r) => r.nivel === 'alerta'), atencao = rs.filter((r) => r.nivel === 'atencao'), semFaixa = rs.filter((r) => r.nivel === 'sem-faixa');
  return `${alertas.map((r) => `<span class="aviso-r ag-risco">${ic('alerta')} ${esc(r.motivo)}${h ? ` às ${esc(h)}` : ''}. Confira o vento no campo antes de voar.</span>`).join('')}
    ${atencao.slice(0, 2).map((r) => `<span class="ag-risco-a">${ic('vento')} ${esc(r.motivo)}</span>`).join('')}
    ${semFaixa.length ? `<a class="ag-risco-s" href="#fazenda/${esc(t.fazendaId)}">${semFaixa.length === 1 ? "1 área sensível" : `${semFaixa.length} áreas sensíveis`} sem faixa definida pela empresa: definir</a>` : ''}`;
}

// todos os produtos da receita, cada um com dose e unidade
const prodsDe = (r) => itensDaReceita(r).map((x) => { const pr = N.produto(x.produtoId); return pr ? `${pr.nome}${x.dose != null && x.dose !== '' ? ` ${fmtN(x.dose)} ${x.unidade || 'L/ha'}` : ''}` : ''; }).filter(Boolean).join(' + ') || '—';
function cartaoAgenda(a) {
  const t = N.talhao(a.talhaoId), c = N.contrato(a.contratoId), r = N.receita(a.receitaId), f = t && N.fazenda(t.fazendaId), p = r ? N.produto(r.produtoId) : N.produto(a.produtoId);
  const viz = (f && f.vizinhos) || [], avisados = avisadosAp(a, viz), os = a.ordemId && (db().ordens || []).find((x) => x && x.id === a.ordemId);
  const lib = (a.liberacoes || []).filter((l) => l.regra === 'drone-manutencao');
  return `<article class="ag-item">
    <div class="ag-hora">${esc(a.ini || '—')}</div>
    <div class="ag-corpo"><b>${esc(N.nomeTalhao(t))}</b> ${stAp(a)}<span>${esc(t ? t.cultura : '')} · ${ha(N.areaTalhao(t))} · ${esc(c ? c.numero : os && os.num ? os.num : 'sem contrato')} · ${r ? `receita nº ${esc(r.numero)} (${esc(prodsDe(r))})` : p && !agrotoxicoSemReceita(db(), a).agro ? `sem receita (${esc(p.nome)}: não exige)` : '<b class="verm">sem receita: OS travada</b>'}</span>
    <span class="ag-janela" data-janela="${esc(a.id)}">…</span>
    <span class="ag-riscos" data-riscos="${esc(a.id)}"></span>
    ${(r ? itensDaReceita(r).some((x) => (N.produto(x.produtoId) || {}).abelhas) : p && p.abelhas) && viz.some((v) => v.tipo === 'apiario') ? `<span class="aviso-a">${ic('abelha')} Produto tóxico para abelhas e apiário vizinho: aplicar no fim da tarde e avisar o apicultor.</span>` : ''}
    <small>Equipe: ${esc((a.equipe || []).map((x) => (N.pessoa(x) || {}).nome).join(', ') || '—')} · Drones: ${esc((a.drones || []).map((x) => (N.drone(x) || {}).nome).join(', ') || '—')}</small>
    ${lib.length ? `<small class="laranja">Drone liberado com justificativa: ${esc(lib.map((l) => `${(N.drone(l.droneId) || {}).nome || ''} (${l.motivo})`).join('; '))}</small>` : ''}</div>
    <div class="ag-acoes"><a class="bt bt-p" href="#piloto/${esc(a.id)}">Abrir</a><button type="button" class="bt bt-p" data-reagendar="${esc(a.id)}">Reagendar</button>
    ${viz.length ? `<button type="button" class="bt bt-p ${avisados >= viz.length ? 'bt-ok' : ''}" data-avisar="${esc(a.id)}">${ic('zap')} ${avisados >= viz.length ? 'Vizinhos avisados' : `Avisar vizinhos (${viz.length})`}</button>` : ''}</div>
  </article>`;
}

// ---------------------------------------------------------------- agendar (com a escala de drone do P8)
function opcaoDrone(x) {
  const pe = podeEscalar(db(), x.id);
  if (pe.ok) return `<label class="ck"><input type="checkbox" name="dr_${esc(x.id)}"> ${esc(x.nome)} <small>${esc(x.modelo || '')}${pe.aviso ? ` · ${esc(pe.aviso)}` : ''}</small></label>`;
  if (!pe.liberavel) return `<label class="ck ag-dr-bloq"><input type="checkbox" disabled> ${esc(x.nome)} <small>${esc(pe.motivo)}</small></label>`;
  return `<div class="ag-dr-lib"><label class="ck"><input type="checkbox" name="dr_${esc(x.id)}" data-lib="${esc(x.id)}"> ${esc(x.nome)} ${chip('em manutenção', 'ambar')}</label>
    <label hidden data-lib-campo="${esc(x.id)}">Justificativa para liberar (quem libera é o RT ou o piloto)<textarea name="lib_${esc(x.id)}" rows="2" minlength="10" placeholder="ex.: hélice trocada e testada hoje, revisão completa marcada para sexta"></textarea></label></div>`;
}
export function novaAplicacao(pre) {
  const d = db(), cts = d.contratos.filter((c) => ['assinado', 'andamento'].includes(c.status));
  if (!cts.length) {
    // sem contrato assinado não há o que agendar: em vez de um aviso que some, mostra os dois caminhos
    abrir(`${cab('Agendar aplicação', 'A aplicação nasce de um contrato assinado.')}<p class="j-txt">${d.contratos.length ? 'Nenhum contrato está assinado ainda. Marque o contrato como assinado e volte aqui.' : 'Ainda não há contrato. O jeito mais rápido é criar a primeira OS: cliente, fazenda, área e data numa tela só.'}</p>
      <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button>${d.contratos.length ? '' : '<a class="bt" href="#contratos">Contratos</a>'}<a class="bt bt-laranja" href="${d.contratos.length ? '#contratos' : '#comecar'}">${d.contratos.length ? 'Abrir contratos' : 'Criar a primeira OS'}</a></div>`);
    return;
  }
  pre = pre || {};
  abrir(`${cab('Agendar aplicação', 'Sem receita agronômica a ordem de serviço fica travada.')}
  <form class="form" id="f-ap">
    <label>Contrato<select name="contratoId" required>${cts.map((c) => `<option value="${esc(c.id)}" ${pre.contratoId === c.id ? 'selected' : ''}>${esc(c.numero)} · ${esc((N.cliente(c.clienteId) || {}).nome)}</option>`).join('')}</select></label>
    <label>Talhão<select name="talhaoId" required></select></label>
    <label>Receita agronômica<select name="receitaId"></select></label>
    <label id="ap-prod-l" hidden>Produto (sem receita)<select name="produtoId"><option value="">— escolher —</option>${d.produtos.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}${x.tipo ? ` · ${esc(x.tipo)}` : ''}</option>`).join('')}</select></label>
    <p class="aviso-a" id="sem-rec" hidden>${ic('alerta')} Esse talhão não tem receita. Para agrotóxico (fungicida, inseticida, herbicida) cadastre em <a href="#receitas">Receitas</a> antes de liberar o voo. Fertilizante, inoculante, corretivo e semeadura não precisam de receita: escolha o produto.</p>
    <div class="duas"><label>Dia<input type="date" name="dia" required value="${diaMais(hoje(), 1)}"></label><label>Hora <small>(da fazenda)</small><input type="time" name="ini" value="06:00"></label></div>
    <p class="dica" id="ap-janela"></p>
    <fieldset><legend>Pilotos</legend>${d.pessoas.filter((p) => p.funcao === 'piloto').map((p) => `<label class="ck"><input type="checkbox" name="eq_${esc(p.id)}"> ${esc(p.nome)}</label>`).join('') || '<small>Cadastre os pilotos em Equipe.</small>'}</fieldset>
    <fieldset><legend>Drones</legend>${d.drones.map(opcaoDrone).join('') || '<small>Cadastre os drones em Frota.</small>'}</fieldset>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Agendar</button></div>
  </form>`, (j) => {
    const f = $('#f-ap', j);
    const enche = () => {
      const c = N.contrato(f.contratoId.value), ts = (c.talhaoIds || []).map(N.talhao).filter(Boolean);
      f.talhaoId.innerHTML = ts.map((t) => `<option value="${esc(t.id)}" ${pre.talhaoId === t.id ? 'selected' : ''}>${esc(t.nome)} · ${ha(N.areaTalhao(t))}</option>`).join('');
      encheRec(); dicaJanela();
    };
    const semRec = () => { const sem = !f.receitaId.value; $('#ap-prod-l', j).hidden = !sem; };
    const encheRec = () => {
      const c = N.contrato(f.contratoId.value), rs = d.receitas.filter((r) => r.clienteId === c.clienteId && (!r.talhaoIds || !r.talhaoIds.length || r.talhaoIds.includes(f.talhaoId.value)));
      const cultT = (N.talhao(f.talhaoId.value) || {}).cultura;
      const sug = receitaSugerida(rs, { clienteId: c.clienteId, talhaoId: f.talhaoId.value, cultura: cultT });
      f.receitaId.innerHTML = opcoesReceita(rs, cultT, pre.receitaId || sug, (r) => `nº ${r.numero} · ${prodsDe(r)} · ${dataBr(r.emitida)}`) + '<option value="">— sem receita (só fertilizante, inoculante, corretivo, semeadura) —</option>';
      $('#sem-rec', j).hidden = !!rs.length; semRec();
    };
    // janela boa do dia escolhido (previsão da fazenda), para quem agenda decidir a hora
    const dicaJanela = async () => {
      const el = $('#ap-janela', j), t = N.talhao(f.talhaoId.value), fz = t && N.fazenda(t.fazendaId); if (!el) return;
      if (!fz) { el.textContent = ''; return; }
      let p; try { p = await previsaoDe(fz); } catch (e) { p = null; }
      if (!el.isConnected) return;
      if (!p || p.semPrevisao) { el.textContent = (p && p.texto) || SEM_PREVISAO; return; }
      const js = calcularJanelas(p.horas, d.cfg).filter((w) => w.dia === f.dia.value);
      el.innerHTML = !p.horas.some((x) => x.dia === f.dia.value) ? 'A previsão ainda não chega a esse dia.'
        : js.length ? `${ic('ok')} Janela boa (${p.exemplo ? 'previsão de exemplo' : 'previsão'}): ${js.map((w) => `${esc(w.ini)}–${esc(w.fim)}`).join(' e ')}` : `${ic('alerta')} Sem janela boa nesse dia (${p.exemplo ? 'previsão de exemplo' : 'previsão'}).`;
    };
    // mensagem própria (em vez da do navegador) quando a justificativa é curta
    const msgLib = (ta) => ta.setCustomValidity(ta.required && ta.value.trim().length < 10 ? 'Escreva pelo menos 10 letras: por que é seguro usar este drone?' : '');
    $$('[data-lib]', j).forEach((cx) => cx.addEventListener('change', () => { const campo = $(`[data-lib-campo="${CSS.escape(cx.dataset.lib)}"]`, j); campo.hidden = !cx.checked; const ta = $('textarea', campo); ta.required = cx.checked; msgLib(ta); }));
    $$('[data-lib-campo] textarea', j).forEach((ta) => ta.addEventListener('input', () => msgLib(ta)));
    f.receitaId.addEventListener('change', semRec); f.contratoId.addEventListener('change', enche); f.talhaoId.addEventListener('change', () => { encheRec(); dicaJanela(); }); f.dia.addEventListener('change', dicaJanela); enche();
    f.addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(f);
      const a = { id: uid('a'), contratoId: o.contratoId, talhaoId: o.talhaoId, receitaId: o.receitaId || '', produtoId: o.receitaId ? '' : (o.produtoId || ''), dia: o.dia, ini: o.ini, fim: '', status: 'agendada', voos: [], clima: [], pausas: [], avisos: [], correcoes: [], liberacoes: [],
        equipe: Object.keys(o).filter((k) => k.startsWith('eq_')).map((k) => k.slice(3)), drones: [] };
      a.fuso = N.fusoAp(a); a.iniUTC = localParaUTC(a.dia, a.ini || '00:00', a.fuso); a.fimUTC = null;
      for (const id of Object.keys(o).filter((k) => k.startsWith('dr_')).map((k) => k.slice(3))) {
        const r = escalarDrone(d, a, id, { liberacao: { motivo: o['lib_' + id] || '', por: N.quem() } });
        if (!r.ok) { toast(r.erro, true); return; }
      }
      d.aplicacoes.push(a); const c = N.contrato(o.contratoId); if (c.status === 'assinado') c.status = 'andamento';
      if (a.liberacoes.length) registrar(`liberou drone em manutenção para ${N.nomeTalhao(N.talhao(a.talhaoId))}: ${a.liberacoes.map((l) => l.motivo).join('; ')}`);
      registrar(`agendou ${N.nomeTalhao(N.talhao(a.talhaoId))} para ${dataBr(a.dia)}`); salvar(); fechar(); toast(a.receitaId ? 'Aplicação agendada.' : agrotoxicoSemReceita(d, a).agro ? 'Agendada, mas travada até ter a receita.' : 'Agendada sem receita: o produto não exige.'); ir('agenda');
    });
  });
}

// ---------------------------------------------------------------- reagendar (com aviso ao cliente pelo WhatsApp)
const MOTIVOS = ['fora da janela boa (previsão)', 'previsão de chuva', 'vento acima do limite', 'pedido do produtor', 'drone em manutenção', 'outro'];
function reagendar(a, pre) {
  if (!a) return; pre = pre || {};
  const motivo = pre.motivo || MOTIVOS[1];
  abrir(`${cab('Reagendar', N.nomeTalhao(N.talhao(a.talhaoId)))}<form class="form" id="f-re"><div class="duas"><label>Novo dia<input type="date" name="dia" required value="${esc(pre.dia || a.dia)}"></label><label>Hora <small>(da fazenda)</small><input type="time" name="ini" value="${esc(pre.ini || a.ini)}"></label></div>
    ${pre.dia ? '<p class="dica">Sugestão pela próxima janela boa da previsão. Quem decide é você, com o RT ou o piloto.</p>' : ''}
    <label>Motivo<select name="motivo">${MOTIVOS.map((m) => `<option ${m === motivo ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
    <label class="ck"><input type="checkbox" name="avisar" checked> Avisar o produtor pelo WhatsApp</label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Reagendar</button></div></form>`, (j) => {
    $('#f-re', j).addEventListener('submit', (e) => {
      e.preventDefault(); const o = lerForm(e.target), antes = a.dia, antesH = a.ini;
      a.dia = o.dia; a.ini = o.ini; a.iniUTC = localParaUTC(a.dia, a.ini || '00:00', N.fusoAp(a));
      (a.reagendamentos = a.reagendamentos || []).push({ de: antes, deHora: antesH, para: o.dia, paraHora: o.ini, motivo: o.motivo, em: N.agoraLocal(N.fusoAp(a)), emUTC: N.agoraUTC() });
      registrar(`reagendou ${N.nomeTalhao(N.talhao(a.talhaoId))} (${o.motivo})`); salvar(); fechar();
      const c = N.contrato(a.contratoId), cl = c && N.cliente(c.clienteId);
      if (o.avisar && cl && cl.tel) window.open(wa(cl.tel, `Olá, ${cl.contato || cl.nome}. A aplicação no ${N.nomeTalhao(N.talhao(a.talhaoId))} passou de ${dataBr(antes)} para ${dataBr(o.dia)} às ${o.ini} (motivo: ${o.motivo}). ${db().empresa.nome}`), '_blank', 'noopener');
      toast('Reagendada.'); mostra();
    });
  });
}

const temTel = (v) => String((v && v.tel) || '').replace(/\D/g, '').length >= 8;
// aviso aos vizinhos: WhatsApp um por um, guardando quando foi enviado (prova do aviso)
export function avisarVizinhos(a) {
  const t = N.talhao(a.talhaoId), f = t && N.fazenda(t.fazendaId), r = N.receita(a.receitaId), p = r && N.produto(r.produtoId), viz = (f && f.vizinhos) || [];
  const txt = (v) => `Olá, ${v.nome.split(' (')[0]}. Aqui é da ${db().empresa.nome}. Aviso de aplicação com drone na ${f.nome} (talhão ${t.nome}, ${t.cultura}) em ${dataBr(a.dia)} a partir das ${a.ini}. Produto: ${p ? `${p.nome} (${p.tipo})` : 'conforme receita agronômica'}. Respeitamos a faixa de segurança e paramos se o vento passar de ${db().cfg.ventoMax} km/h.${p && p.abelhas && v.tipo === 'apiario' ? ' O produto é tóxico para abelhas: se puder, mantenha as caixas fechadas no horário.' : ''} Qualquer dúvida, responda esta mensagem.`;
  abrir(`${cab('Avisar os vizinhos', 'Cada envio fica guardado com data e hora: é a prova do aviso.')}
    <ul class="lista-viz">${viz.map((v) => { const ja = (a.avisos || []).find((x) => x.vizinhoId === v.id); return `<li><div><b>${esc(v.nome)}</b><small>${esc(v.tel || 'sem telefone')} ${v.obs ? `· ${esc(v.obs)}` : ''}</small></div>${ja ? (ja.estado ? chip(rotuloAviso(ja, N.fusoAp(a)), ja.estado === 'gerado' ? 'ambar' : 'verde') : chip(`avisado ${dataCurta(ja.em)} ${String(ja.em || '').slice(11, 16)}`, 'verde')) : ''}${temTel(v) ? `<a class="bt bt-p bt-verde" target="_blank" rel="noopener" href="${esc(wa(v.tel, txt(v)))}" data-viz="${esc(v.id)}">${ic('zap')} ${ja ? 'Reenviar' : 'Enviar'}</a>` : '<button type="button" class="bt bt-p" disabled title="Cadastre o WhatsApp do vizinho na fazenda">Sem telefone</button>'}</li>`; }).join('')}</ul>
    ${viz.some((v) => !temTel(v)) ? '<p class="dica">Vizinho sem telefone não dá para avisar por aqui: cadastre o WhatsApp dele em Fazendas e talhões.</p>' : ''}
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Fechar</button></div>`, (j) => {
    $$('[data-viz]', j).forEach((b) => b.addEventListener('click', async (ev) => {
      const v = viz.find((x) => x.id === b.dataset.viz); if (!v || !temTel(v)) return; // sem telefone não há aviso para guardar
      const fila = window.hersaFila;
      if (fila && typeof fila.publicarLink === 'function') { // com a fila ligada: o vizinho recebe o link e só conta como avisado quando abrir ou confirmar
        ev.preventDefault();
        try {
          const av = await publicarAvisoVizinho(db(), a, v, fila);
          registrar(`gerou o link de aviso para ${v.nome} (${N.nomeTalhao(t)})`); salvar();
          window.open(wa(v.tel, `${txt(v)}\n${av.url}`), '_blank', 'noopener'); setTimeout(() => avisarVizinhos(a), 300); return;
        } catch (err) { console.warn('Hersa: sem link de aviso, segue só com o WhatsApp.', err); window.open(wa(v.tel, txt(v)), '_blank', 'noopener'); }
      }
      (a.avisos = a.avisos || []).push({ vizinhoId: b.dataset.viz, em: N.agoraLocal(N.fusoAp(a)), emUTC: N.agoraUTC(), via: 'WhatsApp' });
      registrar(`avisou vizinho da aplicação ${N.nomeTalhao(t)}`); salvar(); setTimeout(() => avisarVizinhos(a), 300);
    }));
  });
}

registrarTela('agenda', telaAgenda, { depois: depoisAgenda, css: 'css/agenda.css' });
