// Hersa · tela Em campo (#campo): quem está com qual drone, em que talhão, quanto já fez e quanto falta,
// o clima do lugar e onde fica no mapa. Atualiza sozinha a cada minuto enquanto está aberta (e ao voltar para ela).
//
// Clima: a última medição do anemômetro da aplicação vale mais; sem medição, a previsão da hora para o centro do
// talhão (na demonstração, o exemplo marcado como exemplo). Sem sinal: a última previsão guardada ou
// "sem previsão (sem sinal)". Nunca número inventado.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, n0, n1, n2, ha, dataBr, topo, mapas, aoSair, wa } from '../nucleo.js';
import { centro, rumo, deltaT } from '../geo.js';
import { criarMapa, talhaoNoMapa, trajetosNoMapa, enquadrar } from '../mapa.js';
import { previsao, previsaoExemplo, lembrar, horaNoInstante, limitesDe, SEM_PREVISAO } from '../clima.js';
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
  const peso = (a) => (a.status === 'andamento' ? 0 : 1);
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
async function climaDe(a) {
  const t = N.talhao(a.talhaoId), med = ultimaMedicao(a);
  if (med && a.status !== 'agendada') {
    const idade = med.h ? agoraMin(a) - N.horaMin(med.h) : null, g = grade(med);
    const quando = `às ${esc(med.h || '—')}${idade != null && idade > 30 ? ` (há ${duracao(idade)})` : ''}`;
    return `<p class="cp-cl-fonte"><span class="cp-selo cp-selo-medido">Medido em campo</span> ${quando}${med.aparelho ? ` · ${esc(med.aparelho)}` : ''}</p>${g.html}${linhaRegra(g.rg, false)}`;
  }
  const c = t && t.pol && t.pol.length > 2 ? centro(t.pol) : null;
  if (!c) return `<p class="cp-cl-fonte">Sem previsão: o talhão não tem contorno no mapa.</p>`;
  const fuso = N.fusoAp(a), lugar = { chave: t.fazendaId, lat: c[0], lon: c[1], fuso };
  let p;
  try { p = conta() ? await previsao(lugar) : lembrar(previsaoExemplo(lugar)); } catch (e) { p = { semPrevisao: true }; }
  if (!p || p.semPrevisao || !(p.horas || []).length) return `<p class="cp-cl-fonte cp-sem">${esc(SEM_PREVISAO)}</p>`;
  // agendada para mais tarde: a previsão da hora marcada; senão a da hora de agora
  const marcada = a.status === 'agendada' && a.dia && a.ini ? localParaUTC(a.dia, a.ini, fuso) : null;
  const alvo = marcada && Date.parse(marcada) > Date.now() ? marcada : new Date().toISOString();
  const x = (alvo === marcada ? null : !p.antiga && p.atual) || horaNoInstante(p.horas, alvo);
  if (!x) return `<p class="cp-cl-fonte cp-sem">${esc(SEM_PREVISAO)}</p>`;
  const g = grade(x);
  const rot = p.exemplo ? 'exemplo da demonstração, não é previsão real' : p.antiga ? `última previsão guardada (sem sinal agora)` : 'Open-Meteo, para o ponto do talhão';
  return `<p class="cp-cl-fonte"><span class="cp-selo">Previsão</span> ${alvo === marcada ? `para as ${esc(a.ini)}` : `da hora ${esc(x.h || '')}`} · ${esc(rot)}</p>${g.html}${linhaRegra(g.rg, true)}`;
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
function resumo(dia) {
  const drs = new Set(), voando = new Set(), pil = new Set();
  let pausadas = 0, paradas = 0;
  dia.ativas.forEach((a) => {
    const e = equipeDe(a), st = estadoDe(a);
    e.drones.forEach((d) => { drs.add(d.id); if (st.tipo === 'voando') voando.add(d.id); });
    e.pessoas.forEach((p) => pil.add(p.id));
    if (st.tipo === 'pausada') pausadas++; if (st.tipo === 'parada') paradas++;
  });
  const total = dia.aps.reduce((s, a) => s + N.areaTalhao(N.talhao(a.talhaoId)), 0), feito = dia.aps.reduce((s, a) => s + N.areaAp(a), 0);
  const nDr = db().drones.length;
  return `<div class="kpi">${ic('drone', 'kpi-ic laranja')}<div><b>${drs.size} de ${nDr}</b><span>${nDr === 1 ? 'drone' : 'drones'} em campo · ${voando.size} voando agora</span></div></div>
    <div class="kpi">${ic('equipe', 'kpi-ic')}<div><b>${pil.size}</b><span>${pil.size === 1 ? 'piloto em campo' : 'pilotos em campo'}</span></div></div>
    <div class="kpi">${ic('talhao', 'kpi-ic')}<div><b class="medio">${n1(feito)} de ${ha(total)}</b><span>feitos hoje (${n0(total ? feito / total * 100 : 0)}%)</span></div></div>
    <div class="kpi">${ic('pausa', 'kpi-ic')}<div><b class="${pausadas ? 'laranja' : ''}">${pausadas}</b><span>${pausadas === 1 ? 'pausada' : 'pausadas'}${paradas ? ` · <em class="cp-k-alerta">${pl(paradas, 'parada', 'paradas')} sem voo novo</em>` : ''}</span></div></div>`;
}
function chipEstado(a, st) {
  if (st.tipo === 'voando') return chip('Voando', 'laranja');
  if (st.tipo === 'comecando') return chip('Começando', 'laranja');
  if (st.tipo === 'parada') return chip(`Parada há ${duracao(st.min)}`, 'verm');
  if (st.tipo === 'pausada') return chip('Pausada', 'ambar');
  if (st.tipo === 'agendada') return chip(`Marcada ${a.ini || ''}`.trim(), 'azul');
  return chip(`Concluída ${a.fim || ''}`.trim(), 'verde');
}
function linhaEquipe(a, e) {
  if (!e.pares.length) return `<p class="cp-sem-eq">${ic('alerta')} Sem piloto e sem drone escalados</p>`;
  return `<ul class="cp-eq">${e.pares.map((x) => `<li>${ic('equipe')}<span><b>${x.p ? esc(x.p.nome) : 'sem piloto'}</b> com <b>${x.d ? esc(x.d.nome) : 'sem drone'}</b>${x.d && x.d.modelo ? ` <small>${esc(x.d.modelo)}</small>` : ''}${x.escalado && a.status !== 'agendada' ? ' <small>(escalado, ainda sem voo)</small>' : ''}</span></li>`).join('')}</ul>`;
}
function linhaTrabalho(w) {
  const onde = [w.cl && w.f && w.cl.nome === w.f.nome ? '' : w.cl && w.cl.nome, w.f && w.f.nome, w.f && w.f.municipio ? `${w.f.municipio}${w.f.uf ? `-${w.f.uf}` : ''}` : ''].filter(Boolean);
  const oque = [w.cultura, w.produtos.length ? w.produtos.join(' + ') : w.r ? '' : 'sem receita', w.caldaHa ? `calda ${n0(w.caldaHa)} L/ha` : '', w.o && w.o.num ? w.o.num : '', w.r && w.r.numero ? `receita nº ${w.r.numero}` : ''].filter(Boolean);
  return `<p class="cp-trab"><span>${esc(onde.join(' · '))}</span><span>${esc(oque.join(' · '))}</span>${w.r && w.r.alvo ? `<span>alvo: ${esc(w.r.alvo)}</span>` : ''}</p>`;
}
function botoes(a, e, opc) {
  const t = N.talhao(a.talhaoId), o = ordemDe(a), temMapa = t && t.pol && t.pol.length > 2;
  const zap = e.pessoas.filter((p) => p.tel).map((p) => `<a class="bt bt-p cp-zap" target="_blank" rel="noopener" href="${esc(wa(p.tel, `Olá, ${primeiro(p.nome)}. Como está a aplicação no ${N.nomeTalhao(t)}?`))}">${ic('zap')} WhatsApp ${esc(primeiro(p.nome))}</a>`).join('');
  return `<div class="cp-bts">
    ${temMapa ? `<button type="button" class="bt bt-p" data-ver-mapa="${esc(a.id)}">${ic('mapa')} Ver no mapa</button>` : ''}
    <a class="bt bt-p ${opc && opc.principal ? 'bt-verde' : ''}" href="#piloto/${esc(a.id)}">${ic('piloto')} Abrir no modo piloto</a>
    ${opc && opc.relatorio === false ? '' : `<a class="bt bt-p" href="#aplicacao/${esc(a.id)}">${ic('receita')} Relatório</a>`}
    ${o ? `<a class="bt bt-p" href="#os/${esc(o.id)}">${ic('orc')} ${esc(o.num || 'OS')}</a>` : ''}
    ${zap}</div>`;
}
function cartao(a) {
  const e = equipeDe(a), st = estadoDe(a), pg = progressoDe(a), w = trabalhoDe(a);
  const tm = pg.tm, termina = !pg.voos ? 'sem voo ainda' : pg.falta <= 0 ? 'área toda coberta: falta encerrar' : pg.termina != null
    ? `${st.tipo === 'pausada' ? 'se retomar agora, ' : ''}por volta de <b>${hora(pg.termina)}</b> <small>(ritmo ${n1(pg.ritmo)} ha/h)</small>` : 'sem ritmo para estimar';
  const alerta = st.tipo === 'pausada'
    ? `<p class="cp-aviso cp-aviso-pausa">${ic('pausa')}<span><b>Pausada desde ${esc(st.desde || '—')}${st.ha != null ? ` (há ${duracao(st.ha)})` : ''}</b>${st.motivo ? `<br>${esc(st.motivo)}` : ''}</span></p>`
    : st.tipo === 'parada' ? `<p class="cp-aviso cp-aviso-parada">${ic('relogio')}<span>Nenhum voo novo há ${duracao(st.min)}. Vale ligar para a equipe.</span></p>` : '';
  const sinal = a.semSinalMin ? `<p class="cp-sinal">${ic('sinal')} Celular do piloto sem sinal há ${esc(a.semSinalMin)} min: o que ele registrar sobe quando voltar.</p>` : '';
  return `<article class="cp-card cp-${st.tipo}" data-card="${esc(a.id)}">
    <header class="cp-cab"><div><h3>${esc(N.nomeTalhao(pg.t))}</h3><small>${esc(w.cultura || '')}${w.cultura ? ' · ' : ''}${ha(pg.total)}</small></div>${chipEstado(a, st)}</header>
    ${linhaEquipe(a, e)}
    ${linhaTrabalho(w)}
    <div class="cp-prog"><div class="cp-prog-n"><b>${n0(pg.pct)}%</b><span><b>${n1(pg.feito)}</b> de ${ha(pg.total)} · falta <b>${ha(pg.falta)}</b></span></div><div class="barra" role="img" aria-label="${n0(pg.pct)}% feito"><i data-larg="${pg.pct.toFixed(1)}"></i></div></div>
    <dl class="cp-fatos">
      <div><dt>Calda gasta</dt><dd>${n0(pg.calda)} L</dd></div>
      <div><dt>Voos</dt><dd>${pg.voos}</dd></div>
      <div><dt>1º voo / último</dt><dd>${tm ? (tm.ini === tm.ultimoIni ? N.minHora(tm.ini) : `${N.minHora(tm.ini)} / ${N.minHora(tm.ultimoIni)}`) : '—'}</dd></div>
      <div class="cp-fim"><dt>Término estimado</dt><dd>${termina}</dd></div>
    </dl>
    ${alerta}${sinal}
    <div class="cp-clima" data-clima="${esc(a.id)}"><p class="cp-cl-fonte">Buscando o clima do lugar…</p></div>
    ${botoes(a, e, { principal: true })}
  </article>`;
}
function cartaoMarcado(a) {
  const e = equipeDe(a), w = trabalhoDe(a), t = N.talhao(a.talhaoId), st = estadoDe(a);
  return `<article class="cp-card cp-agendada" data-card="${esc(a.id)}">
    <header class="cp-cab"><div><h3>${esc(N.nomeTalhao(t))}</h3><small>${esc(w.cultura || '')}${w.cultura ? ' · ' : ''}${ha(N.areaTalhao(t))}</small></div>${chipEstado(a, st)}</header>
    ${linhaEquipe(a, e)}
    ${linhaTrabalho(w)}
    <div class="cp-clima" data-clima="${esc(a.id)}"><p class="cp-cl-fonte">Buscando o clima do lugar…</p></div>
    ${botoes(a, e, { relatorio: false })}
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
    ${dia.ativas.length ? `<section class="cp-sec" aria-labelledby="cp-t1"><h2 id="cp-t1">${ic('drone')} Trabalhando agora <small>${pl(dia.ativas.length, 'equipe', 'equipes')}</small></h2>${dia.ativas.map(cartao).join('')}</section>` : ''}
    ${dia.agendadas.length ? `<section class="cp-sec" aria-labelledby="cp-t2"><h2 id="cp-t2">${ic('agenda')} Ainda não começou <small>${pl(dia.agendadas.length, 'aplicação', 'aplicações')}</small></h2>${dia.agendadas.map(cartaoMarcado).join('')}</section>` : ''}
    ${dia.feitas.length ? `<section class="cp-sec" aria-labelledby="cp-t3"><h2 id="cp-t3">${ic('ok')} Terminadas hoje <small>${pl(dia.feitas.length, 'aplicação', 'aplicações')}</small></h2><ul class="cp-feitas">${dia.feitas.map(linhaFeita).join('')}</ul></section>` : ''}`;
}
const comMapa = (a) => { const t = N.talhao(a.talhaoId); return !!(t && t.pol && t.pol.length > 2); };

function telaCampo() {
  const dia = doDia(), h = dia.h, noMapa = dia.ativas.concat(dia.agendadas).filter(comMapa);
  return `${topo('Em campo', `· ${N.diaSemana(h)}, ${dataBr(h)} · atualiza sozinha a cada minuto`, '')}
  <p class="aviso-a cp-offline" data-cp-offline ${navigator.onLine ? 'hidden' : ''}>${ic('sinal')} <span>Sem internet: mostrando o que está guardado neste aparelho.</span></p>
  <section class="kpis kpis4 cp-kpis" id="cp-resumo">${resumo(dia)}</section>
  <div class="cp-grade">
    <div class="cp-listas" id="cp-listas">${listas(dia)}</div>
    ${noMapa.length ? `<section class="bloco cp-mapa-bloco"><header class="bloco-cab">${ic('mapa')}<h2>Onde cada equipe está</h2></header>
      <div class="mapa cp-mapa" id="cp-mapa" role="region" aria-label="Mapa de satélite com os talhões em campo hoje"></div>
      <p class="cp-legenda"><span class="cp-lg cp-lg-and"></span>trabalhando <span class="cp-lg cp-lg-pau"></span>pausada <span class="cp-lg cp-lg-age"></span>ainda não começou <span class="cp-lg cp-lg-voo"></span>área já coberta</p></section>` : ''}
  </div>`;
}

// ---------------------------------------------------------------- mapa (fica de pé entre as atualizações)
let mapa = null, camada = null, assinatura = '', porAp = new Map();
const COR = { andamento: '#F07A1B', pausada: '#FFC23D', agendada: '#9CC9F5' };
function desenharMapa(dia, primeiraVez) {
  const L = window.L, el = $('#cp-mapa'); if (!el || !L) return;
  const lista = dia.ativas.concat(dia.agendadas).filter(comMapa);
  const sig = lista.map((a) => `${a.id}:${a.status}:${(a.voos || []).map((v) => `${v.droneId}${v.pilotoId}${(v.linha || []).length}`).join(',')}:${(a.equipe || []).join(',')}`).join('|');
  if (!mapa) { mapa = criarMapa(el, { rolar: false }); mapas.push(mapa); camada = L.layerGroup().addTo(mapa); }
  if (sig === assinatura && !primeiraVez) return;
  assinatura = sig; camada.clearLayers(); porAp = new Map();
  const naFaz = new Map(), LADOS = ['top', 'bottom', 'right', 'left'];
  lista.forEach((a) => {
    const t = N.talhao(a.talhaoId), k = naFaz.get(t.fazendaId) || 0, lado = LADOS[k % 4], cor = COR[a.status] || '#FFFFFF', e = equipeDe(a);
    const g = talhaoNoMapa(mapa, t, { cor: a.status === 'agendada' ? COR.agendada : '#FFFFFF', preenche: cor, opacidade: a.status === 'agendada' ? 0.08 : 0.2, tracejado: a.status === 'agendada', rotulo: false, peso: 2.5 });
    if (g) { camada.addLayer(g); g.on('click', () => focar(a.id, false)); }
    const tr = trajetosNoMapa(mapa, a.voos, ['#FFB066', '#FFD9A8', '#FF8A3D']); camada.addLayer(tr);
    // onde o drone está: fim do último trajeto; sem trajeto, o meio do talhão
    const ult = (a.voos || []).filter((v) => v.linha && v.linha.length > 1).slice(-1)[0], ponto = ult ? ult.linha[ult.linha.length - 1] : centro(t.pol);
    const quem = e.pares.map((x) => [x.p && primeiro(x.p.nome), x.d && x.d.nome].filter(Boolean).join(' · ')).filter(Boolean).join(' / ') || 'sem equipe';
    const rot = `${esc(quem)}<br><small>${esc(t.nome)} · ${a.status === 'agendada' ? `às ${esc(a.ini || '—')}` : `${n0(Math.min(100, N.areaAp(a) / (N.areaTalhao(t) || 1) * 100))}%`}</small>`;
    const m = L.circleMarker(ponto, { radius: 8, color: '#FFFFFF', weight: 3, fillColor: a.status === 'agendada' ? '#2D6A9F' : a.status === 'pausada' ? '#B7791F' : '#C2570A', fillOpacity: 1 })
      .bindTooltip(rot, { permanent: a.status !== 'agendada', direction: lado, offset: { top: [0, -8], bottom: [0, 8], right: [8, 0], left: [-8, 0] }[lado], className: 'mapa-rotulo cp-rot' });
    if (a.status !== 'agendada') naFaz.set(t.fazendaId, k + 1);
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
