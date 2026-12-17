// Hersa · tela Em campo (#campo): quem está com qual drone, em que talhão, quanto já fez e quanto falta,
// o clima do lugar e onde fica no mapa. Atualiza sozinha a cada minuto enquanto está aberta (e ao voltar para ela).
//
// Clima: a última medição do anemômetro da aplicação vale mais; sem medição, a previsão da hora para o centro do
// talhão (na demonstração, o exemplo marcado como exemplo). Sem sinal: a última previsão guardada ou
// "sem previsão (sem sinal)". Nunca número inventado.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, n0, n1, n2, ha, dataBr, topo, mapas, aoSair, wa } from '../nucleo.js';
import { centro, rumo, deltaT } from '../geo.js';
import { criarMapa, talhaoNoMapa, trajetosNoMapa, enquadrar } from '../mapa.js';
import { previsao, previsaoDemo, horaNoInstante, limitesDe, SEM_PREVISAO } from '../clima.js';
import { localParaUTC } from '../tempo.js';
import { registrarTela } from './roteador.js';
import { db, conta, pl } from './_comum.js';

const PARADA_MIN = 45; // sem voo novo há mais que isso: alerta discreto
const A_CADA = 60e3;
const emCampo = (a) => a.status === 'andamento' || a.status === 'pausada';
const ordemDe = (a) => (a.ordemId && (db().ordens || []).find((o) => o && o.id === a.ordemId)) || null;
const primeiro = (nome) => String(nome || '').trim().split(/\s+/)[0] || '';
const agoraMin = (a) => N.horaMin(N.agoraHM(N.fusoAp(a)));
// minutos do dia -> "HH:MM" (passou da meia-noite: "amanhã HH:MM")
const hora = (m) => { const d = Math.round(m); return d >= 1440 ? `amanhã ${N.minHora(d % 1440)}` : N.minHora(Math.max(0, d)); };
const kmh = (v) => `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(+v)} km/h`;
const duracao = (m) => { const x = Math.max(0, Math.round(m)); return x < 60 ? `${x} min` : `${Math.floor(x / 60)} h${x % 60 ? ` ${String(x % 60).padStart(2, '0')}` : ''}`; };

// ---------------------------------------------------------------- dados de cada aplicação
function doDia() {
  const h = N.hoje();
  const aps = db().aplicacoes.filter((a) => a && a.status !== 'cancelada' && (a.dia === h || emCampo(a)));
  // quem precisa de atenção primeiro: parada sem voo novo, pausada, começando, voando
  const peso = (a) => ({ parada: 0, pausada: 1, comecando: 2, voando: 3 }[estadoDe(a).tipo] ?? 4);
  return {
    h, aps,
    ativas: aps.filter(emCampo).sort((x, y) => peso(x) - peso(y) || String(x.ini || '').localeCompare(String(y.ini || ''))),
    agendadas: aps.filter((a) => a.status === 'agendada' && a.dia === h).sort((x, y) => String(x.ini || '').localeCompare(String(y.ini || ''))),
    feitas: aps.filter((a) => a.status === 'concluida' && a.dia === h && !(a.fim && N.horaMin(a.fim) > agoraMin(a))).sort((x, y) => String(y.fim || '').localeCompare(String(x.fim || ''))),
  };
}
// quem está com qual drone: pares dos voos (o mais recente primeiro) e, à parte, quem só está escalado
function equipeDe(a) {
  const pares = [], visto = new Set();
  (a.voos || []).slice().reverse().forEach((v) => {
    const k = `${v.pilotoId || ''}|${v.droneId || ''}`; if (visto.has(k)) return; visto.add(k);
    pares.push({ p: N.pessoa(v.pilotoId) || null, d: N.drone(v.droneId) || null });
  });
  const comPar = new Set(pares.map((x) => x.p && x.p.id)), droneComPar = new Set(pares.map((x) => x.d && x.d.id));
  const pEsc = (a.equipe || []).filter((id) => !comPar.has(id)).map(N.pessoa).filter(Boolean);
  const dEsc = (a.drones || []).filter((id) => !droneComPar.has(id)).map(N.drone).filter(Boolean);
  const n = Math.max(pEsc.length, dEsc.length);
  for (let i = 0; i < n; i++) pares.push({ p: pEsc[i] || null, d: dEsc[i] || null, escalado: true });
  const pessoas = [...new Map(pares.filter((x) => x.p).map((x) => [x.p.id, x.p])).values()];
  const drones = [...new Map(pares.filter((x) => x.d).map((x) => [x.d.id, x.d])).values()];
  return { pares, pessoas, drones };
}
// minutos do dia do primeiro voo e da última atividade (fim do voo ou, voo aberto, início + minutos)
function tempos(a) {
  const vs = (a.voos || []).filter((v) => v && v.ini);
  if (!vs.length) return null;
  const ini = Math.min(...vs.map((v) => N.horaMin(v.ini)));
  const fim = Math.max(...vs.map((v) => (v.fim ? N.horaMin(v.fim) : N.horaMin(v.ini) + (+v.minutos || 0))));
  const ultimoIni = vs.reduce((m, v) => Math.max(m, N.horaMin(v.ini)), 0);
  return { ini, fim, ultimoIni };
}
function estadoDe(a) {
  if (a.status === 'pausada') {
    const p = (a.pausas || []).filter((x) => x && !x.fim).slice(-1)[0] || (a.pausas || []).slice(-1)[0] || {};
    const desde = p.ini ? agoraMin(a) - N.horaMin(p.ini) : null;
    return { tipo: 'pausada', desde: p.ini || '', ha: desde != null && desde >= 0 ? desde : null, motivo: p.motivo || '' };
  }
  if (a.status === 'andamento') {
    const t = tempos(a); if (!t) return { tipo: 'comecando' };
    const parado = agoraMin(a) - t.fim;
    return parado > PARADA_MIN ? { tipo: 'parada', min: parado } : { tipo: 'voando' };
  }
  if (a.status === 'agendada') return { tipo: 'agendada' };
  return { tipo: 'concluida' };
}
function progressoDe(a) {
  const t = N.talhao(a.talhaoId), total = N.areaTalhao(t), feito = N.areaAp(a), falta = Math.max(0, total - feito);
  const pct = total ? Math.min(100, feito / total * 100) : 0, minutos = N.minutosAp(a), tm = tempos(a);
  // ritmo dos voos já feitos: hectares por hora de voo (sem minutos anotados, o tempo entre o 1º voo e a última atividade)
  const horas = minutos > 0 ? minutos / 60 : tm && tm.fim > tm.ini ? (tm.fim - tm.ini) / 60 : 0;
  const ritmo = feito > 0 && horas > 0 ? feito / horas : 0;
  return { t, total, feito, falta, pct, ritmo, tm, calda: N.caldaAp(a), voos: (a.voos || []).length, termina: ritmo && falta > 0 ? agoraMin(a) + falta / ritmo * 60 : null };
}
function trabalhoDe(a) {
  const t = N.talhao(a.talhaoId), f = t && N.fazenda(t.fazendaId), c = N.contrato(a.contratoId), o = ordemDe(a);
  const cl = N.cliente((c && c.clienteId) || (o && o.clienteId) || (f && f.clienteId)), r = N.receita(a.receitaId);
  const produtos = N.itensRec(r).map((i) => `${(N.produto(i.produtoId) || {}).nome || 'produto sem nome'}${i.dose != null && i.dose !== '' ? ` ${n2(i.dose)} ${i.unidade || 'L/ha'}` : ''}`);
  const caldaHa = r ? (r.taxaLha != null ? r.taxaLha : r.calda) : null;
  return { t, f, cl, r, o, produtos, caldaHa, cultura: (r && r.cultura) || (t && t.cultura) || '' };
}

// ---------------------------------------------------------------- clima do lugar (assíncrono, com memória)
const climaHtml = new Map();
function ultimaMedicao(a) {
  return (a.clima || []).filter((c) => c && c.origem === 'medicao' && c.vento != null).sort((x, y) => String(x.emUTC || x.h || '').localeCompare(String(y.emUTC || y.h || ''))).slice(-1)[0] || null;
}
function grade(c) {
  const L = limitesDe(db().cfg), dt = c.dt != null ? c.dt : c.temp != null && c.ur != null ? deltaT(c.temp, c.ur) : null;
  const tem = (v) => v != null && isFinite(+v);
  const cx = (rot, val, lim, ok, extra) => `<div class="cp-cx ${ok === null ? '' : ok ? 'ok' : 'ruim'}"><small>${rot}</small><b>${val}</b><span>${ok === false ? 'fora · ' : ''}${lim}</span>${extra || ''}</div>`;
  const cel = [
    cx('Vento', tem(c.vento) ? kmh(c.vento) : '—', `${n0(L.ventoMin)} a ${n0(L.ventoMax)}`, tem(c.vento) ? c.vento >= L.ventoMin && c.vento <= L.ventoMax : null, tem(c.dir) ? `<em>de ${esc(rumo(+c.dir))}</em>` : ''),
    cx('Rajada', tem(c.rajada) ? kmh(c.rajada) : '—', `até ${n0(L.ventoMax + L.rajadaExtra)}`, tem(c.rajada) ? c.rajada <= L.ventoMax + L.rajadaExtra : null),
    cx('Temp.', tem(c.temp) ? `${n0(c.temp)} °C` : '—', `até ${n0(L.tempMax)} °C`, tem(c.temp) ? c.temp <= L.tempMax : null),
    cx('Umidade', tem(c.ur) ? `${n0(c.ur)}%` : '—', `mín. ${n0(L.umidMin)}%`, tem(c.ur) ? c.ur >= L.umidMin : null),
    cx('Delta T', tem(dt) ? `${n1(dt)} °C` : '—', `${n0(L.deltaMin)} a ${n0(L.deltaMax)}`, tem(dt) ? dt >= L.deltaMin && dt <= L.deltaMax : null),
  ];
  const completo = tem(c.vento) && tem(c.temp) && tem(c.ur);
  const rg = completo ? N.regraClima({ vento: +c.vento, rajada: tem(c.rajada) ? +c.rajada : null, temp: +c.temp, ur: +c.ur, dt, chuva: !!c.chuva || (c.chuvaMm || 0) > 0 }) : null;
  return { html: `<div class="cp-cl-grade">${cel.join('')}</div>`, rg };
}
// linha da medição do anemômetro do piloto (fica junto da previsão real do ponto)
function linhaMedicao(a, med) {
  const idade = med.h ? agoraMin(a) - N.horaMin(med.h) : null, g = grade(med), dt = med.dt != null ? med.dt : null;
  const partes = [med.vento != null ? `vento ${kmh(med.vento)}` : '', med.rajada != null ? `rajada ${kmh(med.rajada)}` : '', med.temp != null ? `${n0(med.temp)} °C` : '', med.ur != null ? `${n0(med.ur)}%` : '', dt != null ? `Delta T ${n1(dt)}` : ''].filter(Boolean);
  const fora = g.rg && !g.rg.pode;
  return `<p class="cp-med ${fora ? 'ruim' : ''}"><span class="cp-selo cp-selo-medido">Medido em campo</span> <span>anemômetro do piloto às ${esc(med.h || '—')}${idade != null && idade > 30 ? ` (há ${duracao(idade)})` : ''}: <b>${esc(partes.join(' · '))}</b>${fora ? ` · <b>fora do limite: ${esc(g.rg.motivos.join(' · '))}</b>` : g.rg ? ' · dentro dos limites' : ''}</span></p>`;
}
async function climaDe(a) {
  const t = N.talhao(a.talhaoId), med = a.status !== 'agendada' ? ultimaMedicao(a) : null;
  const linhaMed = med ? linhaMedicao(a, med) : '';
  const c = t && t.pol && t.pol.length > 2 ? centro(t.pol) : null;
  if (!c) return `${linhaMed}<p class="cp-cl-fonte">Sem previsão: o talhão não tem contorno no mapa.</p>`;
  const fuso = N.fusoAp(a), lugar = { chave: t.id, lat: c[0], lon: c[1], fuso };
  let p;
  try { p = conta() ? await previsao(lugar) : await previsaoDemo(lugar); } catch (e) { p = { semPrevisao: true }; }
  if (!p || p.semPrevisao || !(p.horas || []).length) return `${linhaMed}<p class="cp-cl-fonte cp-sem">${esc(SEM_PREVISAO)}</p>`;
  // agendada para mais tarde: a previsão da hora marcada; senão a de agora
  const marcada = a.status === 'agendada' && a.dia && a.ini ? localParaUTC(a.dia, a.ini, fuso) : null;
  const alvo = marcada && Date.parse(marcada) > Date.now() ? marcada : new Date().toISOString();
  const recente = p.atual && p.atual.emUTC && Math.abs(Date.parse(p.atual.emUTC) - Date.parse(alvo)) < 3600e3;
  const x = (alvo === marcada ? null : !p.antiga && recente && p.atual) || horaNoInstante(p.horas, alvo);
  if (!x) return `${linhaMed}<p class="cp-cl-fonte cp-sem">${esc(SEM_PREVISAO)}</p>`;
  const g = grade(x), coord = `${c[0].toFixed(3).replace('.', ',')}, ${c[1].toFixed(3).replace('.', ',')}`;
  const rot = p.exemplo ? 'exemplo da demonstração (sem sinal para buscar o clima real)' : p.antiga ? 'última previsão guardada (sem sinal agora)' : `Open-Meteo no ponto do talhão (${coord})`;
  const quando = alvo === marcada ? `para as ${esc(a.ini)}` : p.atual && x === p.atual ? `agora${x.h ? ` (${esc(x.h)})` : ''}` : `da hora ${esc(x.h || '')}`;
  return `<p class="cp-cl-fonte"><span class="cp-selo">Previsão</span> ${quando} · ${esc(rot)}</p>${g.html}${linhaRegra(g.rg, true)}${linhaMed}`;
}
function linhaRegra(rg, prev) {
  if (!rg) return '';
  return rg.pode ? `<p class="cp-cl-ok">${ic('ok')} Dentro dos limites da empresa${prev ? ' (pela previsão)' : ''}</p>`
    : `<p class="cp-cl-ruim">${ic('alerta')} <span>Fora do limite${prev ? ' (pela previsão)' : ''}: ${esc(rg.motivos.join(' · '))}</span></p>`;
}
async function carregarClima(lista) {
  await Promise.all(lista.map(async (a) => {
    let h; try { h = await climaDe(a); } catch (e) { console.warn('Hersa: clima do campo', e); h = `<p class="cp-cl-fonte cp-sem">${esc(SEM_PREVISAO)}</p>`; }
    climaHtml.set(a.id, h);
    if (document.body.dataset.tela !== 'campo') return;
    const el = $(`[data-clima="${CSS.escape(a.id)}"]`);
    if (el && el.dataset.feito !== h) { el.innerHTML = h; el.dataset.feito = h; }
  }));
}
function encherClima(raiz) {
  $$('[data-clima]', raiz).forEach((el) => { const h = climaHtml.get(el.dataset.clima); if (h) { el.innerHTML = h; el.dataset.feito = h; } });
}

// ---------------------------------------------------------------- pedaços da tela
// motivo da pausa em poucas palavras, pelo que o piloto escreveu
function motivoCurto(m) {
  const s = String(m || '').toLowerCase();
  return /invers/.test(s) ? 'por inversão térmica' : /reabastec/.test(s) ? 'para reabastecer' : /rajada/.test(s) ? 'por rajada' : /vento/.test(s) ? 'por vento' : /chuva/.test(s) ? 'por chuva' : /delta|umidade|temperatura|calor/.test(s) ? 'por clima' : /bateria/.test(s) ? 'por bateria' : /calda|produto|tanque/.test(s) ? 'por calda' : '';
}
function resumo(dia) {
  const drs = new Set(), voando = new Set();
  const paradas = [], pausadas = [];
  let faltam = 0, fimOp = null;
  dia.ativas.forEach((a) => {
    const e = equipeDe(a), st = estadoDe(a), pg = progressoDe(a);
    e.drones.forEach((d) => { drs.add(d.id); if (st.tipo === 'voando' || st.tipo === 'comecando') voando.add(d.id); });
    if (st.tipo === 'pausada') pausadas.push(st); if (st.tipo === 'parada') paradas.push(st);
    faltam += pg.falta;
    if (pg.termina != null) fimOp = fimOp == null ? pg.termina : Math.max(fimOp, pg.termina);
  });
  dia.agendadas.forEach((a) => { faltam += N.areaTalhao(N.talhao(a.talhaoId)); });
  const nDr = db().drones.length, maisParada = paradas.reduce((m, s) => Math.max(m, s.min), 0);
  const motivos = [...new Set(pausadas.map((s) => motivoCurto(s.motivo)).filter(Boolean))];
  const it = (cls, icone, txt) => `<div class="cp-fx ${cls}">${ic(icone)}<span>${txt}</span></div>`;
  return [
    it('cp-fx-voa', 'drone', `<b>${voando.size}</b> ${voando.size === 1 ? 'voando' : 'voando'}<small>${drs.size} de ${nDr} ${nDr === 1 ? 'drone' : 'drones'} em campo</small>`),
    paradas.length ? it('cp-fx-par', 'relogio', `<b>${pl(paradas.length, 'parada', 'paradas')}</b> há ${duracao(maisParada)}<small>sem voo novo</small>`) : '',
    pausadas.length ? it('cp-fx-pau', 'pausa', `<b>${pl(pausadas.length, 'pausada', 'pausadas')}</b>${motivos.length === 1 ? ` ${esc(motivos[0])}` : ''}<small>esperando para retomar</small>`) : '',
    !paradas.length && !pausadas.length && dia.ativas.length ? it('cp-fx-ok', 'ok', '<b>Nenhuma parada</b><small>todas as equipes voando</small>') : '',
    it('cp-fx-ha', 'talhao', `Faltam <b>${ha(faltam)}</b> hoje<small>em campo e marcadas</small>`),
    it('cp-fx-fim', 'agenda', fimOp != null ? `Término <b>${hora(fimOp)}</b><small>da última equipe, no ritmo de agora</small>` : `Término <b>—</b><small>sem ritmo para estimar</small>`),
  ].join('');
}
// "Avisar piloto": WhatsApp do primeiro da equipe com telefone, com a mensagem pronta pelo que está acontecendo
function avisar(a, e, st) {
  const p = e.pessoas.find((x) => x.tel); if (!p) return '';
  const t = N.nomeTalhao(N.talhao(a.talhaoId)), nome = primeiro(p.nome);
  const txt = st.tipo === 'parada' ? `Olá, ${nome}. Não entrou voo novo no ${t} há ${duracao(st.min)}. Está tudo certo aí?`
    : st.tipo === 'pausada' ? `Olá, ${nome}. Vi a pausa no ${t}${st.motivo ? `: ${st.motivo}` : ''}. Me avisa quando der para retomar.`
      : st.tipo === 'agendada' ? `Olá, ${nome}. Confirmando o ${t} hoje às ${a.ini || '—'}.`
        : `Olá, ${nome}. Como está a aplicação no ${t}?`;
  return `<a class="bt bt-p cp-zap" target="_blank" rel="noopener" href="${esc(wa(p.tel, txt))}">${ic('zap')} Avisar ${esc(nome)}</a>`;
}
// links de apoio, pequenos, no rodapé do cartão
function links(a, opc) {
  const t = N.talhao(a.talhaoId), o = ordemDe(a), temMapa = t && t.pol && t.pol.length > 2;
  return `<div class="cp-links">
    ${temMapa ? `<button type="button" class="cp-ln" data-ver-mapa="${esc(a.id)}">${ic('mapa')} Ver no mapa</button>` : ''}
    <a class="cp-ln" href="#piloto/${esc(a.id)}">${ic('piloto')} Modo piloto</a>
    ${opc && opc.relatorio === false ? '' : `<a class="cp-ln" href="#aplicacao/${esc(a.id)}">${ic('receita')} Relatório</a>`}
    ${o ? `<a class="cp-ln" href="#os/${esc(o.id)}">${ic('orc')} ${esc(o.num || 'OS')}</a>` : ''}</div>`;
}
const quemTitulo = (e) => e.pares.length ? e.pares.map((x) => `${x.p ? esc(x.p.nome) : 'sem piloto'} <span>·</span> ${x.d ? esc(x.d.nome) : 'sem drone'}`).join(' <span>/</span> ') : 'Sem piloto e sem drone';
function faixaEstado(a, st) {
  if (st.tipo === 'parada') return `<span class="cp-est cp-est-parada">${ic('alerta')} Parado sem voo novo</span><span class="cp-est-mais">há ${duracao(st.min)}</span>`;
  if (st.tipo === 'pausada') return `<span class="cp-est cp-est-pausada">${ic('pausa')} Pausado${motivoCurto(st.motivo) ? ` ${motivoCurto(st.motivo)}` : ''}</span><span class="cp-est-mais">desde ${esc(st.desde || '—')}${st.ha != null ? ` (${duracao(st.ha)})` : ''}</span>`;
  if (st.tipo === 'comecando') return `<span class="cp-est cp-est-voando">${ic('drone')} Começando</span><span class="cp-est-mais">sem voo registrado ainda</span>`;
  if (st.tipo === 'voando') return `<span class="cp-est cp-est-voando">${ic('drone')} Voando</span><span class="cp-est-mais">em aplicação</span>`;
  if (st.tipo === 'agendada') return `<span class="cp-est cp-est-agendada">${ic('agenda')} Marcada ${esc(a.ini || '')}</span>`;
  return `<span class="cp-est">${ic('ok')} Concluída ${esc(a.fim || '')}</span>`;
}
// tanques que faltam: área que falta × calda da receita ÷ tanque do drone (só com os três números; nunca chute)
function tanquesDe(e, pg, w) {
  const tq = e.drones.map((d) => +d.tanque).filter((x) => x > 0)[0];
  if (!w.caldaHa || pg.falta <= 0) return null;
  const litros = pg.falta * +w.caldaHa;
  return { litros, tanques: tq ? Math.ceil(litros / tq) : null, tq };
}
function cartao(a) {
  const e = equipeDe(a), st = estadoDe(a), pg = progressoDe(a), w = trabalhoDe(a), tk = tanquesDe(e, pg, w);
  const termina = !pg.voos ? '<b>—</b><small>sem voo ainda</small>' : pg.falta <= 0 ? '<b>coberto</b><small>falta encerrar</small>' : pg.termina != null
    ? `<b>${hora(pg.termina)}</b><small>${st.tipo === 'pausada' ? 'se retomar agora' : `ritmo ${n1(pg.ritmo)} ha/h`}</small>` : '<b>—</b><small>sem ritmo para estimar</small>';
  const onde = [w.f && w.f.nome, pg.t && pg.t.nome ? `talhão ${pg.t.nome}` : '', w.f && w.f.municipio ? `${w.f.municipio}${w.f.uf ? `-${w.f.uf}` : ''}` : ''].filter(Boolean);
  const oque = [w.cultura, w.produtos.length ? w.produtos.join(' + ') : w.r ? '' : 'sem receita', w.caldaHa ? `calda ${n0(w.caldaHa)} L/ha` : '', w.o && w.o.num ? w.o.num : ''].filter(Boolean);
  const sinal = a.semSinalMin ? `<p class="cp-sinal">${ic('sinal')} Celular do piloto sem sinal há ${esc(a.semSinalMin)} min: o que ele registrar sobe quando voltar.</p>` : '';
  const motivo = st.tipo === 'pausada' && st.motivo ? `<p class="cp-motivo">${ic('alerta')} ${esc(st.motivo)}</p>` : '';
  return `<article class="cp-card cp-${st.tipo}" data-card="${esc(a.id)}">
    <div class="cp-topo">${faixaEstado(a, st)}${avisar(a, e, st)}</div>
    <h3 class="cp-quem">${quemTitulo(e)}</h3>
    <p class="cp-onde">${ic('mapa')} ${esc(onde.join(' · '))}</p>
    <p class="cp-oque">${esc(oque.join(' · '))}${w.r && w.r.alvo ? ` · alvo: ${esc(w.r.alvo)}` : ''}</p>
    ${motivo}
    <div class="cp-nums">
      <div class="cp-prog"><div class="cp-prog-n"><b>${n0(pg.pct)}%</b><span><b>${n1(pg.feito)}</b> de ${ha(pg.total)}<br>faltam <b>${ha(pg.falta)}</b></span></div><div class="barra" role="img" aria-label="${n0(pg.pct)}% feito"><i data-larg="${pg.pct.toFixed(1)}"></i></div></div>
      <div class="cp-num">${ic('gota')}<div><small>Tanques que faltam</small>${tk && tk.tanques != null ? `<b>${pl(tk.tanques, 'tanque', 'tanques')}</b><small>${n0(tk.litros)} L de calda · tanque de ${n0(tk.tq)} L</small>` : tk ? `<b>${n0(tk.litros)} L</b><small>de calda (drone sem tanque cadastrado)</small>` : `<b>—</b><small>${pg.falta <= 0 ? 'área coberta' : 'receita sem calda por hectare'}</small>`}</div></div>
      <div class="cp-num">${ic('relogio')}<div><small>Término estimado</small>${termina}</div></div>
    </div>
    ${sinal}
    <div class="cp-clima" data-clima="${esc(a.id)}"><p class="cp-cl-fonte">Buscando o clima do lugar…</p></div>
    <p class="cp-rodape"><span>${pl(pg.voos, 'voo', 'voos')} · ${n0(pg.calda)} L de calda gasta${pg.tm ? ` · 1º voo ${N.minHora(pg.tm.ini)}` : ''}</span></p>
    ${links(a)}
  </article>`;
}
function cartaoMarcado(a) {
  const e = equipeDe(a), w = trabalhoDe(a), t = N.talhao(a.talhaoId), st = estadoDe(a);
  return `<article class="cp-card cp-agendada" data-card="${esc(a.id)}">
    <div class="cp-topo">${faixaEstado(a, st)}${avisar(a, e, st)}</div>
    <h3 class="cp-quem">${quemTitulo(e)}</h3>
    <p class="cp-onde">${ic('mapa')} ${esc([w.f && w.f.nome, t && t.nome ? `talhão ${t.nome}` : '', ha(N.areaTalhao(t))].filter(Boolean).join(' · '))}</p>
    <p class="cp-oque">${esc([w.cultura, w.produtos.length ? w.produtos.join(' + ') : w.r ? '' : 'sem receita', w.o && w.o.num].filter(Boolean).join(' · '))}</p>
    <div class="cp-clima" data-clima="${esc(a.id)}"><p class="cp-cl-fonte">Buscando o clima do lugar…</p></div>
    ${links(a, { relatorio: false })}
  </article>`;
}
function linhaFeita(a) {
  const e = equipeDe(a), t = N.talhao(a.talhaoId);
  return `<li><div><b>${esc(N.nomeTalhao(t))}</b><span>${esc(e.pessoas.map((p) => p.nome).join(' e ') || 'sem piloto')} · ${esc(e.drones.map((d) => d.nome).join(' e ') || 'sem drone')}</span></div>
    <span class="cp-f-num">${ha(N.areaAp(a))}</span><span class="cp-f-h">${esc(a.ini || '—')}–${esc(a.fim || '—')}</span><a class="bt bt-p" href="#aplicacao/${esc(a.id)}">${ic('receita')} Relatório</a></li>`;
}
function listas(dia) {
  const vazio = !dia.ativas.length && !dia.agendadas.length;
  return `${vazio ? `<section class="bloco"><p class="vazio-p">Ninguém em campo agora e nada marcado para o resto de hoje. <a href="#agenda">Abrir a agenda</a></p></section>` : ''}
    ${dia.ativas.length ? `<section class="cp-sec" aria-labelledby="cp-t1"><h2 id="cp-t1">${ic('drone')} Equipes em campo <small>${pl(dia.ativas.length, 'equipe', 'equipes')} · quem precisa de atenção vem primeiro</small></h2>${dia.ativas.map(cartao).join('')}</section>` : ''}
    ${dia.agendadas.length ? `<section class="cp-sec" aria-labelledby="cp-t2"><h2 id="cp-t2">${ic('agenda')} Próximas de hoje <small>${pl(dia.agendadas.length, 'aplicação', 'aplicações')}</small></h2>${dia.agendadas.map(cartaoMarcado).join('')}</section>` : ''}
    ${dia.feitas.length ? `<section class="cp-sec" aria-labelledby="cp-t3"><h2 id="cp-t3">${ic('ok')} Terminadas hoje <small>${pl(dia.feitas.length, 'aplicação', 'aplicações')}</small></h2><ul class="cp-feitas">${dia.feitas.map(linhaFeita).join('')}</ul></section>` : ''}`;
}
const comMapa = (a) => { const t = N.talhao(a.talhaoId); return !!(t && t.pol && t.pol.length > 2); };

function telaCampo() {
  const dia = doDia(), h = dia.h, noMapa = dia.ativas.concat(dia.agendadas).filter(comMapa);
  return `${topo('Em campo', `· ${N.diaSemana(h)}, ${dataBr(h)} · atualiza sozinha a cada minuto`, '')}
  <p class="aviso-a cp-offline" data-cp-offline ${navigator.onLine ? 'hidden' : ''}>${ic('sinal')} <span>Sem internet: mostrando o que está guardado neste aparelho.</span></p>
  <section class="cp-faixa" id="cp-resumo" aria-label="Resumo da operação agora">${resumo(dia)}</section>
  <div class="cp-grade">
    <div class="cp-listas" id="cp-listas">${listas(dia)}</div>
    ${noMapa.length ? `<section class="bloco cp-mapa-bloco"><header class="bloco-cab">${ic('mapa')}<h2>Onde cada equipe está</h2><button type="button" class="bt bt-p cp-expandir" data-cp-expandir aria-pressed="false">Mapa grande</button></header>
      <div class="mapa cp-mapa" id="cp-mapa" role="region" aria-label="Mapa de satélite com os talhões em campo hoje"></div>
      <p class="cp-legenda"><span class="cp-lg cp-lg-and"></span>voando <span class="cp-lg cp-lg-par"></span>parada <span class="cp-lg cp-lg-pau"></span>pausada <span class="cp-lg cp-lg-age"></span>ainda não começou <span class="cp-lg cp-lg-voo"></span>área já coberta</p></section>` : ''}
  </div>`;
}

// ---------------------------------------------------------------- mapa (fica de pé entre as atualizações)
let mapa = null, camada = null, assinatura = '', porAp = new Map();
const COR = { andamento: '#F07A1B', pausada: '#FFC23D', agendada: '#9CC9F5' };
function desenharMapa(dia, primeiraVez) {
  const L = window.L, el = $('#cp-mapa'); if (!el || !L) return;
  const lista = dia.ativas.concat(dia.agendadas).filter(comMapa);
  const sig = lista.map((a) => `${a.id}:${a.status}:${estadoDe(a).tipo}:${(a.voos || []).map((v) => `${v.droneId}${v.pilotoId}${(v.linha || []).length}`).join(',')}:${(a.equipe || []).join(',')}`).join('|');
  if (!mapa) { mapa = criarMapa(el, { rolar: false }); mapas.push(mapa); camada = L.layerGroup().addTo(mapa); }
  if (sig === assinatura && !primeiraVez) return;
  assinatura = sig; camada.clearLayers(); porAp = new Map();
  const pontoDe = (a) => { const t = N.talhao(a.talhaoId), u = (a.voos || []).filter((v) => v.linha && v.linha.length > 1).slice(-1)[0]; return u ? u.linha[u.linha.length - 1] : centro(t.pol); };
  const comRot = lista.filter((a) => a.status !== 'agendada').sort((x, y) => pontoDe(y)[0] - pontoDe(x)[0]);
  const ladoDe = new Map(comRot.map((a, i) => [a.id, comRot.length > 1 && i === 0 ? 'top' : comRot.length > 1 && i === comRot.length - 1 ? 'bottom' : i % 2 ? 'right' : 'left']));
  lista.forEach((a) => {
    const t = N.talhao(a.talhaoId), lado = ladoDe.get(a.id) || 'right', cor = COR[a.status] || '#FFFFFF', e = equipeDe(a);
    const g = talhaoNoMapa(mapa, t, { cor: a.status === 'agendada' ? COR.agendada : '#FFFFFF', preenche: cor, opacidade: a.status === 'agendada' ? 0.08 : 0.2, tracejado: a.status === 'agendada', rotulo: false, peso: 2.5 });
    if (g) { camada.addLayer(g); g.on('click', () => focar(a.id, false)); }
    const tr = trajetosNoMapa(mapa, a.voos, ['#FFB066', '#FFD9A8', '#FF8A3D']); camada.addLayer(tr);
    // onde o drone está: fim do último trajeto; sem trajeto, o meio do talhão
    const ponto = pontoDe(a);
    const quem = e.pares.map((x) => [x.p && primeiro(x.p.nome), x.d && x.d.nome].filter(Boolean).join(' · ')).filter(Boolean).join(' / ') || 'sem equipe';
    const st = estadoDe(a), pct = `${n0(Math.min(100, N.areaAp(a) / (N.areaTalhao(t) || 1) * 100))}%`;
    const situ = st.tipo === 'parada' ? `<em class="cp-rot-par">parada há ${duracao(st.min)}</em>` : st.tipo === 'pausada' ? `<em class="cp-rot-pau">pausada${motivoCurto(st.motivo) ? ` ${esc(motivoCurto(st.motivo))}` : ''}</em>` : '';
    const rot = `${esc(quem)}<br><small>${esc(t.nome)} · ${a.status === 'agendada' ? `às ${esc(a.ini || '—')}` : pct}</small>${situ ? `<br>${situ}` : ''}`;
    const m = L.circleMarker(ponto, { radius: 8, color: '#FFFFFF', weight: 3, fillColor: a.status === 'agendada' ? '#2D6A9F' : a.status === 'pausada' ? '#B7791F' : estadoDe(a).tipo === 'parada' ? '#C0392B' : '#C2570A', fillOpacity: 1 })
      .bindTooltip(rot, { permanent: a.status !== 'agendada', direction: lado, offset: { top: [0, -8], bottom: [0, 8], right: [8, 0], left: [-8, 0] }[lado], className: 'mapa-rotulo cp-rot' });
    m.on('click', () => focar(a.id, false));
    camada.addLayer(m);
    porAp.set(a.id, t.pol);
  });
  if (primeiraVez) enquadrar(mapa, lista.map((a) => N.talhao(a.talhaoId).pol), 30);
}
function focar(id, rolar) {
  const pol = porAp.get(id);
  $$('[data-card]').forEach((c) => c.classList.toggle('cp-sel', c.dataset.card === id));
  if (!pol || !mapa) return;
  enquadrar(mapa, [pol], 40);
  const el = $('#cp-mapa');
  if (rolar && el) { const r = el.getBoundingClientRect(); if (r.bottom < 60 || r.top > innerHeight - 60) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
}

// ---------------------------------------------------------------- atualizar sem piscar
let feito = { resumo: '', listas: '' };
function atualizar() {
  if (document.body.dataset.tela !== 'campo' || document.hidden) return;
  try { N.recarregar(); } catch (e) { /* fica o que está na memória */ }
  const dia = doDia();
  const r = resumo(dia), l = listas(dia), er = $('#cp-resumo'), el = $('#cp-listas');
  if (er && r !== feito.resumo) { er.innerHTML = r; feito.resumo = r; }
  if (el && l !== feito.listas) {
    const sel = ($('.cp-sel') || {}).dataset;
    el.innerHTML = l; feito.listas = l; encherClima(el);
    $$('[data-larg]', el).forEach((x) => { x.style.width = `${Math.max(0, Math.min(100, +x.dataset.larg || 0))}%`; });
    if (sel && sel.card) { const c = $(`[data-card="${CSS.escape(sel.card)}"]`); if (c) c.classList.add('cp-sel'); }
  }
  const rel = $('#tela .relogio b'); if (rel) rel.textContent = `agora ${N.agoraHM()}`;
  const off = $('[data-cp-offline]'); if (off) off.hidden = navigator.onLine;
  desenharMapa(dia, false);
  carregarClima(dia.ativas.concat(dia.agendadas));
}

function depoisCampo() {
  const dia = doDia();
  mapa = null; camada = null; assinatura = '';
  feito = { resumo: resumo(dia), listas: listas(dia) };
  encherClima($('#cp-listas'));
  desenharMapa(dia, true);
  carregarClima(dia.ativas.concat(dia.agendadas));
  const exp = $('[data-cp-expandir]');
  if (exp) exp.addEventListener('click', () => {
    const b = $('.cp-mapa-bloco'), on = !b.classList.contains('cp-cheio');
    b.classList.toggle('cp-cheio', on); document.body.classList.toggle('cp-mapa-aberto', on);
    exp.setAttribute('aria-pressed', String(on)); exp.textContent = on ? 'Fechar mapa' : 'Mapa grande';
    if (mapa) setTimeout(() => { mapa.invalidateSize(); enquadrar(mapa, [...porAp.values()], 30); }, 60);
  });
  aoSair(() => document.body.classList.remove('cp-mapa-aberto'));
  const lst = $('#cp-listas');
  if (lst) lst.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ver-mapa]'); if (b) { focar(b.dataset.verMapa, true); return; }
    if (e.target.closest('a, button')) return;
    const c = e.target.closest('[data-card]'); if (c && porAp.has(c.dataset.card)) focar(c.dataset.card, false);
  });
  const vez = setInterval(atualizar, A_CADA);
  const visivel = () => { if (!document.hidden) atualizar(); };
  document.addEventListener('visibilitychange', visivel);
  addEventListener('focus', atualizar); addEventListener('online', atualizar); addEventListener('offline', atualizar);
  aoSair(() => {
    clearInterval(vez); document.removeEventListener('visibilitychange', visivel);
    removeEventListener('focus', atualizar); removeEventListener('online', atualizar); removeEventListener('offline', atualizar);
    mapa = null; camada = null; assinatura = ''; porAp = new Map();
  });
}

const ICONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/></svg>';
registrarTela('campo', telaCampo, { depois: depoisCampo, css: 'css/campo.css', menu: { rotulo: 'Em campo', icone: ICONE, depoisDe: 'hoje' } });
// outras telas que entram depois desta também pedem "depois de Hoje" (Ordens de serviço): Em campo volta para logo abaixo de Hoje
setTimeout(() => { const h = $('.lateral nav a[data-nav="hoje"]'), c = $('.lateral nav a[data-nav="campo"]'); if (h && c && h.nextElementSibling !== c) h.after(c); }, 0);
