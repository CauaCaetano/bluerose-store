// Hersa · Modo piloto (#piloto e #piloto/<id>): no celular, no campo. Clima, antes de voar, voos, pausa e encerramento com lacre.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, n0, n1, n2, ha, hoje, topo, abrir, fechar, cab, confirmar, toast, lerForm, num, numIn, uid, salvar, registrar, mapas } from '../nucleo.js';
import { centro, deltaT, rumo } from '../geo.js';
import { criarMapa, talhaoNoMapa, trajetosNoMapa, enquadrar, distanciasSensiveis } from '../mapa.js';
import { climaAgora, leituraClima, SEM_PREVISAO } from '../clima.js';
import { registrarTela, ir, mostra } from './roteador.js';
import { db, conta, avisadosDe } from './_comum.js';
import { painelRegras } from './_regras.js';
import { avisarVizinhos } from './agenda.js';

function telaPiloto(id) {
  const d = db(), h = hoje();
  let a = id && N.aplicacao(id);
  if (!a) a = d.aplicacoes.find((x) => x.dia === h && (x.status === 'andamento' || x.status === 'pausada')) || d.aplicacoes.filter((x) => x.dia >= h && x.status === 'agendada').sort((x, y) => (x.dia + x.ini).localeCompare(y.dia + y.ini))[0];
  if (!a) return `${topo('Modo piloto', '')}<section class="bloco"><p class="vazio-p">Nenhuma aplicação de hoje para voar. <a href="#agenda">Abrir a agenda</a></p></section>`;
  const t = N.talhao(a.talhaoId), f = t && N.fazenda(t.fazendaId), r = N.receita(a.receitaId), p = r && N.produto(r.produtoId), at = N.areaTalhao(t), ar = N.areaAp(a), cal = N.caldaAp(a);
  const reg = N.regularidade(), pil = (a.equipe || []).concat((a.voos || []).map((v) => v.pilotoId)).map(N.pessoa).filter(Boolean);
  const viz = (f && f.vizinhos) || [], nAvisados = avisadosDe(a, viz), avisosOk = !viz.length || nAvisados >= viz.length;
  // ir a campo: quem decide é o motor de regras (painel abaixo). Até ele responder, aplicação que ainda não começou fica travada.
  const trava = a.status === 'agendada';
  const drs = [...new Set((a.drones || []).concat((a.voos || []).map((v) => v.droneId)))].map(N.drone).filter(Boolean);
  const outras = d.aplicacoes.filter((x) => x.dia === h && x.id !== a.id && x.status !== 'concluida');
  return `<div class="piloto mp">
  <header class="pl-topo"><a href="#hoje" class="pl-voltar" aria-label="Voltar">‹</a><div><b>${esc(N.nomeTalhao(t))}</b><small>${esc(t.cultura)} · ${esc(p ? p.nome : 'sem produto')}${r ? ` · ${n2(r.dose)} L/ha · calda ${n0(r.calda)} L/ha · receita ${esc(r.numero)}` : ''}</small></div><button type="button" class="bt-aa" data-letra aria-label="Tamanho da letra">Aa</button></header>
  ${navigator.onLine ? '' : `<p class="aviso-a">${ic('sinal')} Sem internet: o que você registrar fica guardado no aparelho e sobe quando o sinal voltar.</p>`}
  <section class="pl-regras" id="pl-regras" aria-live="polite"><p class="pl-sem">Conferindo o que trava a aplicação…</p></section>
  <section class="pl-prog"><div class="mapa mapa-pl" id="mapa-pl"></div><div><small>Progresso da aplicação</small><b class="pl-pct">${n0(at ? Math.min(100, ar / at * 100) : 0)}%</b><span><b>${n1(ar)}</b> de ${ha(at)}</span><small>calda ${n0(cal)} L</small><div class="barra"><i data-larg="${Math.min(100, at ? ar / at * 100 : 0)}"></i></div></div></section>
  <section class="pl-clima" id="pl-clima"><div class="pl-cl-tit">${ic('vento')} <b>CLIMA</b> <small id="pl-fonte">carregando…</small></div><div class="pl-cl-grade" id="pl-cl-grade"></div>${a.status === 'concluida' ? '' : `<button type="button" class="bt bt-claro bt-g pl-medir" data-medir>${ic('vento')} Anotar medição do anemômetro</button>`}<p class="pl-faixa">${ic('arvore')} ${f && f.sensiveis && f.sensiveis.length ? esc(distanciasSensiveis(t, f.sensiveis).slice(0, 2).map((x) => `${x.s.nome} a ${x.d < 1000 ? n0(x.d) + ' m' : n1(x.d / 1000) + ' km'}`).join(' · ')) : 'Sem áreas sensíveis cadastradas'}</p></section>
  <div class="pl-sinal" id="pl-sinal">…</div>
  <section class="pl-check"><h3>Antes de voar</h3>
    <p class="${r ? 'ok' : 'nao'}">${ic(r ? 'ok' : 'alerta')} Receita agronômica ${r ? `nº ${esc(r.numero)}` : 'faltando'}</p>
    <p class="${reg.ok ? 'ok' : 'nao'}">${ic(reg.ok ? 'ok' : 'alerta')} Registros e CAAR ${reg.ok ? 'em dia' : 'com pendência'}</p>
    ${viz.length ? `<p class="${avisosOk ? 'ok' : 'nao'}">${ic(avisosOk ? 'ok' : 'alerta')} Vizinhos avisados (${nAvisados} de ${viz.length}) ${avisosOk ? '' : '<button type="button" class="link" data-avisar-pl>avisar agora</button>'}</p>` : ''}
    ${p && p.abelhas ? `<p class="nao">${ic('abelha')} Produto tóxico para abelhas: confira os apiários vizinhos e prefira o fim da tarde.</p>` : ''}
  </section>
  ${a.status === 'concluida' ? (a.lacre ? `<p class="mini-ok pl-ok">${ic('ok')} Talhão encerrado às ${esc(a.fim)} e lacrado. <a href="#aplicacao/${esc(a.id)}">Ver o relatório</a></p>` : `<p class="aviso-a pl-ok">${ic('alerta')} Talhão encerrado às ${esc(a.fim)}, mas sem lacre neste aparelho. <a href="#aplicacao/${esc(a.id)}">Ver o relatório</a></p>`) : `
  <section class="pl-drones">${(drs.length ? drs : d.drones.slice(0, 1)).map((x) => { const vs = (a.voos || []).filter((v) => v.droneId === x.id), cl = vs.reduce((s, v) => s + (+v.caldaL || 0), 0); return `<article class="pl-dr"><header><b>${esc(x.nome)}</b> <span>${esc((N.pessoa((vs[0] || {}).pilotoId || (a.equipe || [])[0]) || {}).nome || '')}</span>${vs.length ? chip('voando', 'verde') : chip('pronto para decolar', 'claro')}</header>
    <p>${ic('bateria')} ${esc(x.baterias)} baterias · tanque ${esc(x.tanque)} L · ${vs.length} voo(s) · ${n0(cl)} L de calda</p>
    <div class="pl-bts"><button type="button" class="bt bt-verde bt-g" data-voo="${esc(x.id)}" data-campo ${trava ? 'disabled' : ''}>${ic('mais1')} Registrar voo</button><button type="button" class="bt bt-laranja bt-g" data-arquivo data-campo ${trava ? 'disabled' : ''}>${ic('baixar')} Trajeto do drone</button></div></article>`; }).join('')}</section>
  <div class="pl-fim"><button type="button" class="bt bt-laranja bt-g" data-pausa>${ic('pausa')} ${a.status === 'pausada' ? 'Retomar' : 'Pausar por clima'}</button><button type="button" class="bt bt-claro bt-g" data-encerrar ${!(a.voos || []).length ? 'disabled' : ''}>${ic('lacre')} Encerrar talhão</button></div>`}
  ${outras.length ? `<p class="pl-outras">Outras frentes hoje: ${outras.map((x) => `<a href="#piloto/${esc(x.id)}">${esc(N.nomeTalhao(N.talhao(x.talhaoId)))}</a>`).join(' · ')}</p>` : ''}
  </div>`;
}
const depoisPiloto = (id) => {
  const d = db(); let a = id && N.aplicacao(id);
  if (!a) { const h = hoje(); a = d.aplicacoes.find((x) => x.dia === h && (x.status === 'andamento' || x.status === 'pausada')) || d.aplicacoes.filter((x) => x.dia >= h && x.status === 'agendada').sort((x, y) => (x.dia + x.ini).localeCompare(y.dia + y.ini))[0]; }
  if (!a) return;
  // no campo o aparelho não pode apagar o que ainda não subiu: pede armazenamento persistente (uma vez)
  if (window.hersaFila) window.hersaFila.pedirPersistencia();
  const t = N.talhao(a.talhaoId), el = $('#mapa-pl');
  if (el && t) { const m = criarMapa(el, { rolar: false }); mapas.push(m); talhaoNoMapa(m, t, { opacidade: 0.15, rotulo: false }); trajetosNoMapa(m, a.voos); enquadrar(m, [t.pol], 8); }
  climaPiloto(a).then((cl) => regrasPiloto(a, cl)).catch((e) => { console.warn('Hersa: travas do campo não carregaram.', e); });
  $('[data-medir]') && $('[data-medir]').addEventListener('click', () => medirClima(a));
  $('[data-avisar-pl]') && $('[data-avisar-pl]').addEventListener('click', () => avisarVizinhos(a));
  $$('[data-voo]').forEach((b) => b.addEventListener('click', () => registrarVoo(a, b.dataset.voo)));
  // o arquivo do drone (SmartFarm, KML, KMZ, CSV) entra pela tela de importação, já com esta aplicação escolhida
  $$('[data-arquivo]').forEach((b) => b.addEventListener('click', () => ir('importar/' + a.id)));
  $('[data-pausa]') && $('[data-pausa]').addEventListener('click', () => {
    const agora = N.agoraHM(N.fusoAp(a));
    if (a.status === 'pausada') { const p = (a.pausas || []).find((x) => !x.fim); if (p) p.fim = agora; a.status = 'andamento'; registrar(`retomou ${N.nomeTalhao(t)}`); salvar(); toast('Retomada.'); mostra(); return; }
    abrir(`${cab('Pausar por clima')}<form class="form" id="f-pa"><label>Motivo<select name="m"><option>vento acima do limite</option><option>rajada</option><option>Delta T fora da faixa</option><option>chuva</option><option>outro</option></select></label><div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Pausar</button></div></form>`,
      (j) => $('#f-pa', j).addEventListener('submit', (ev) => { ev.preventDefault(); (a.pausas = a.pausas || []).push({ ini: agora, fim: '', motivo: lerForm(ev.target).m }); a.status = 'pausada'; registrar(`pausou ${N.nomeTalhao(t)} por clima`); salvar(); fechar(); toast('Pausa registrada com a hora.'); mostra(); }));
  });
  $('[data-encerrar]') && $('[data-encerrar]').addEventListener('click', () => confirmar('Encerrar o talhão?', 'O registro é lacrado agora: depois disso, qualquer correção fica listada no relatório com o motivo.', 'Encerrar e lacrar', async () => {
    // N.encerrar põe o fim, fecha as pausas, estima o produto e lacra; só depois marca como concluída.
    // Se o lacre falhar, o talhão continua aberto e o aviso (de N.encerrar) diz o que fazer.
    try { await N.encerrar(a); } catch (e) { console.warn('Hersa: o talhão não foi encerrado.', e); mostra(); return; }
    registrar(`encerrou e lacrou ${N.nomeTalhao(t)}`); salvar(); toast('Talhão encerrado e lacrado.'); ir('aplicacao/' + a.id);
  }));
};
async function climaPiloto(a) {
  const t = N.talhao(a.talhaoId), c = t && centro(t.pol), grade = $('#pl-cl-grade'), sinal = $('#pl-sinal'), fonte = $('#pl-fonte');
  let cl, nova = false;
  // medição do anemômetro de até 30 minutos vale mais que a previsão
  const med = medicaoRecente(a);
  if (med) { cl = Object.assign({}, med, { dt: med.dt != null ? med.dt : deltaT(med.temp, med.ur) }); fonte.textContent = `medição em campo às ${med.h || '—'}${med.aparelho ? ` (${med.aparelho})` : ''}`; }
  else
  if (conta() && c && c.length) { try { cl = await climaAgora(c[0], c[1], N.fusoAp(a)); nova = !cl.antiga; fonte.textContent = `previsão do modelo para o ponto do talhão · ${cl.h}${cl.antiga ? ' (última previsão guardada)' : ''}`; } catch (e) { cl = null; } }
  // sem sinal: nunca número inventado (P10). Na demonstração o exemplo vem marcado como exemplo.
  if (!cl) {
    const ult = (a.clima || []).slice(-1)[0] || (conta() ? null : { vento: 9, rajada: 11, dir: 45, temp: 27, ur: 61 });
    if (!ult) { fonte.textContent = SEM_PREVISAO; grade.innerHTML = `<p class="pl-sem">${esc(SEM_PREVISAO)}: meça com o anemômetro antes de voar.</p>`; sinal.className = 'pl-sinal'; sinal.textContent = ''; return null; }
    cl = Object.assign({}, ult, { dt: deltaT(ult.temp, ult.ur) }); fonte.textContent = conta() ? `sem conexão: último registro das ${ult.h || '—'} (${ult.origem === 'medicao' ? 'medição em campo' : 'previsão'})` : 'exemplo da demonstração';
  }
  const f = db().cfg, cx = (rot, val, sub, ok) => `<div class="pl-cx ${ok ? '' : 'ruim'}"><small>${rot}</small><b>${val}</b><span>${sub}</span></div>`;
  grade.innerHTML = cx('Vento', `${n0(cl.vento)} km/h`, `de ${rumo(cl.dir || 0)} · faixa ${esc(f.ventoMin)}–${esc(f.ventoMax)}`, cl.vento <= f.ventoMax && cl.vento >= f.ventoMin) + cx('Umidade', `${n0(cl.ur)}%`, `mín. ${esc(f.umidMin)}%`, cl.ur >= f.umidMin)
    + cx('Temp.', `${n0(cl.temp)} °C`, `máx. ${esc(f.tempMax)} °C`, cl.temp <= f.tempMax) + cx('Delta T', `${n1(cl.dt)} °C`, `ideal ${esc(f.deltaMin)}–${esc(f.deltaMax)} °C`, cl.dt >= f.deltaMin && cl.dt <= f.deltaMax);
  const rg = N.regraClima(cl);
  sinal.className = 'pl-sinal ' + (rg.pode ? 'pode' : 'nao');
  sinal.innerHTML = rg.pode ? `${ic('ok')} PODE VOAR` : `${ic('pausa')} NÃO VOE AGORA <small>${esc(rg.motivos.join(' · '))}</small>`;
  // guarda a leitura na série da aplicação (no máximo uma a cada 5 minutos)
  // só grava previsão recém-baixada (nunca regrava o último registro como se fosse novo); origem 'previsao' e emUTC (modelo v2)
  if (nova && a.status === 'andamento' && conta()) { const ult = (a.clima || []).slice(-1)[0]; if (!ult || N.horaMin(N.agoraHM(N.fusoAp(a))) - N.horaMin(ult.h) >= 5) { (a.clima = a.clima || []).push(leituraClima(cl, { h: N.agoraHM(N.fusoAp(a)), origem: 'previsao' })); salvar(); } }
  return cl;
}
// última medição do anemômetro desta aplicação, se tiver até 30 minutos
function medicaoRecente(a) {
  const m = (a.clima || []).filter((x) => x && x.origem === 'medicao' && x.emUTC).slice(-1)[0];
  return m && Date.now() - Date.parse(m.emUTC) <= 30 * 60e3 ? m : null;
}
// travas e avisos antes de ir a campo (regras.js). Só começa a aplicação com r.pode === true.
async function regrasPiloto(a, cl) {
  const el = $('#pl-regras'); if (!el) return;
  const cd = (a.voos || []).length ? N.conferenciaDose(a) : null;
  const r = await painelRegras(el, { aplicacao: a, clima: cl || null, dose: cd ? { difProd: cd.difProd, difCalda: cd.difCalda } : undefined }, { aoMudar: mostra, liberar: true });
  if (!r) return;
  const pode = r.pode === true || a.status !== 'agendada';
  $$('[data-campo]').forEach((b) => { b.disabled = !pode; });
  if (!pode && a.status === 'agendada') el.insertAdjacentHTML('afterbegin', `<p class="trava">${ic('lacre')} Resolva ou libere com justificativa o que trava antes de começar.</p>`);
}
// medição do anemômetro (ou estação) no talhão: entra na série como medição, nunca como previsão
function medirClima(a) {
  const fuso = N.fusoAp(a);
  abrir(`${cab('Medição em campo', 'O que o anemômetro mostra agora, no talhão.')}<form class="form" id="f-med">
    <div class="duas"><label>Vento (km/h)<input name="vento" inputmode="decimal" required></label><label>Rajada (km/h)<input name="rajada" inputmode="decimal"></label></div>
    <div class="duas"><label>Temperatura (°C)<input name="temp" inputmode="decimal" required></label><label>Umidade (%)<input name="ur" inputmode="decimal" required></label></div>
    <label>Direção do vento<select name="dir"><option value="">não sei</option>${['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'].map((x, i) => `<option value="${i * 45}">${x}</option>`).join('')}</select></label>
    <label>Aparelho<input name="aparelho" placeholder="ex.: anemômetro Kestrel 3000"></label>
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-verde">Salvar medição</button></div></form>`, (j) => $('#f-med', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target);
    const c = { vento: num(o.vento), rajada: num(o.rajada), temp: num(o.temp), ur: num(o.ur), dir: o.dir === '' ? null : +o.dir };
    if ([c.vento, c.temp, c.ur].some((x) => x == null)) { toast('Preencha vento, temperatura e umidade.', true); return; }
    (a.clima = a.clima || []).push(leituraClima(c, { origem: 'medicao', aparelho: (o.aparelho || '').trim() || 'anemômetro do piloto', h: N.agoraHM(fuso) }));
    registrar(`anotou medição de clima em ${N.nomeTalhao(N.talhao(a.talhaoId))}`); salvar(); fechar(); toast('Medição guardada.'); mostra();
  }));
}
function registrarVoo(a, droneId, pre) {
  pre = pre || {}; const d = db(), r = N.receita(a.receitaId), t = N.talhao(a.talhaoId);
  const pils = d.pessoas.filter((p) => p.funcao === 'piloto');
  const areaLinha = pre.linha ? Math.round(N.comprimentoLinha(pre.linha) * (d.cfg.largura) / 10000 * 10) / 10 : '';
  abrir(`${cab('Registrar voo', `${(N.drone(droneId) || {}).nome || ''} · ${N.nomeTalhao(t)}`)}<form class="form" id="f-voo">
    ${pre.linha ? `<p class="mini-ok">${ic('ok')} Trajeto lido de ${esc(pre.arquivo)}: ${pre.linha.length} pontos (~${n1(areaLinha)} ha de passada).</p>` : '<p class="dica">Tem o arquivo do voo (KML do SmartFarm ou do controle)? Use “Trajeto do drone”: a área sai sozinha e a cobertura aparece no mapa.</p>'}
    <label>Piloto<select name="piloto">${pils.map((p) => `<option value="${esc(p.id)}" ${(a.equipe || [])[0] === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
    <div class="duas"><label>Início<input type="time" name="ini" value="${esc(a.voos && a.voos.length ? N.agoraHM(N.fusoAp(a)) : a.ini || N.agoraHM(N.fusoAp(a)))}"></label><label>Fim<input type="time" name="fim" value="${N.agoraHM(N.fusoAp(a))}"></label></div>
    <div class="duas"><label>Calda usada (L)<input name="calda" inputmode="decimal" required placeholder="ex.: 380"></label><label>Área (ha) ${pre.linha ? '<small>(pelo trajeto)</small>' : ''}<input name="area" inputmode="decimal" ${pre.linha ? 'disabled' : 'required'} value="${numIn(areaLinha)}"></label></div>
    <div class="duas"><label>Largura da faixa (m)<input name="largura" inputmode="decimal" value="${numIn(d.cfg.largura)}"></label><label>Altura de voo (m)<input name="altura" inputmode="decimal" value="3,5"></label></div>
    ${r ? `<p class="dica">Pela receita: ${n0(r.calda)} L/ha de calda.</p>` : ''}
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-verde">Salvar voo</button></div></form>`, (j) => $('#f-voo', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target);
    const v = { id: uid('v'), droneId, pilotoId: o.piloto, ini: o.ini, fim: o.fim, minutos: Math.max(1, N.horaMin(o.fim) - N.horaMin(o.ini)), caldaL: num(o.calda), largura: num(o.largura) || d.cfg.largura, altura: num(o.altura), linha: pre.linha || [], areaHa: pre.linha ? null : num(o.area), origem: pre.linha ? 'arquivo' : 'manual', arquivo: pre.arquivo || '' };
    (a.voos = a.voos || []).push(v); if (a.status === 'agendada') { a.status = 'andamento'; if (!a.ini) a.ini = o.ini; }
    const r2 = N.receita(a.receitaId); const cd = N.conferenciaDose(a);
    registrar(`registrou voo do ${(N.drone(droneId) || {}).nome} em ${N.nomeTalhao(t)}`); salvar(); fechar();
    toast(cd && !cd.ok && r2 ? `Atenção: ${n1(cd.caldaHa)} L/ha de calda contra ${n0(r2.calda)} L/ha da receita.` : 'Voo registrado.', cd && !cd.ok); mostra();
  }));
}

registrarTela('piloto', telaPiloto, { depois: depoisPiloto, modo: 'piloto', css: 'css/receitas.css' }); // receitas.css: travas (rg-*)
