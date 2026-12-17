// Hersa · clima do talhão. Três origens, cada uma com rótulo próprio em tela, PDF e MAPA (F3):
//   medicao   o piloto digitou o que o anemômetro/estação mostrou no campo (com o aparelho)
//   previsao  modelo de previsão da Open-Meteo para o ponto (grátis, sem chave)
//   reanalise modelo histórico da Open-Meteo (dossiê); também não é medição
// Sem sinal e sem previsão guardada: nada de número inventado, aparece "sem previsão (sem sinal)".
// Janelas boas pelos limites da empresa (cfg + cfg.limites.janelaIni/janelaFim) e sempre no fuso da fazenda (tempo.js).
// Sem DOM: roda no navegador e no Node (testes). A decisão de aplicar é do RT/piloto; aqui só orienta.
import { deltaT, rumo } from './geo.js';
import { utcParaLocal } from './tempo.js';
import { LIMITES_PADRAO } from './modelo.js';

export const ORIGENS = { medicao: 'medição em campo', previsao: 'previsão do modelo', reanalise: 'reanálise do modelo' };
export const SEM_PREVISAO = 'sem previsão (sem sinal)';
export const FONTES = {
  previsao: 'Open-Meteo · previsão do modelo para o ponto do talhão',
  reanalise: 'Open-Meteo · reanálise histórica (modelo ERA5)',
  exemplo: 'exemplo da demonstração (não é previsão real)',
};
const URL_PREV = 'https://api.open-meteo.com/v1/forecast';
const URL_REAN = 'https://archive-api.open-meteo.com/v1/archive';
const HORARIAS = 'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation_probability,precipitation';
const ATUAIS = 'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation';
const VALIDADE_MEMORIA = 10 * 60e3; // baixa de novo depois de 10 min
const VALIDADE_GUARDADA = 48 * 3600e3; // sem sinal, usa a última previsão de até 48 h atrás
const CHUVA_PROB_MAX = 30; // % de chance de chuva na hora acima da qual a hora não é boa

// ---------------------------------------------------------------- rótulos
// leituras que valem para o relatório: das medidas antes do primeiro voo só fica a última (a que liberou a decolagem);
// as anteriores (ex.: vento alto que segurou o voo) não foram vento de voo
export function leiturasDoVoo(ls) {
  const s = Array.isArray(ls) ? ls : [];
  const antes = s.filter((c) => c && c.antesDoVoo), ult = antes[antes.length - 1];
  return s.filter((c) => !(c && c.antesDoVoo) || c === ult);
}
export function origemDe(c) { const o = typeof c === 'string' ? c : c && c.origem; return o === 'medicao' || o === 'reanalise' ? o : 'previsao'; }
export function rotuloOrigem(c) {
  const o = origemDe(c);
  if (o === 'medicao') return `${ORIGENS.medicao}${c && c.aparelho ? ` (${c.aparelho})` : ''}`;
  return ORIGENS[o];
}
const nf = (d) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmt = (v, d) => (v == null || !isFinite(+v) ? '—' : nf(d).format(+v));
// uma linha de texto para relatório, PDF ou CSV: o rótulo da origem vai sempre junto do número
export function textoLeitura(c) {
  if (!c || c.vento == null) return SEM_PREVISAO;
  const partes = [`vento ${fmt(c.vento, 0)} km/h${c.dir != null ? ` de ${rumo(c.dir)}` : ''}`];
  if (c.rajada != null) partes.push(`rajada ${fmt(c.rajada, 0)} km/h`);
  if (c.temp != null) partes.push(`${fmt(c.temp, 0)} °C`);
  if (c.ur != null) partes.push(`umidade ${fmt(c.ur, 0)}%`);
  if (c.dt != null) partes.push(`Delta T ${fmt(c.dt, 1)} °C`);
  return `${partes.join(' · ')} (${rotuloOrigem(c)}${c.h ? `, ${c.h}` : ''})`;
}

// ---------------------------------------------------------------- limites da empresa
const numero = (x, p) => (x != null && x !== '' && isFinite(+x) ? +x : p);
export function limitesDe(cfg) {
  const c = cfg || {}, l = c.limites || {};
  return {
    ventoMin: numero(c.ventoMin, 3), ventoMax: numero(c.ventoMax, 12), deltaMin: numero(c.deltaMin, 2), deltaMax: numero(c.deltaMax, 8),
    tempMax: numero(c.tempMax, 32), umidMin: numero(c.umidMin, 50),
    rajadaExtra: numero(l.rajadaExtra, LIMITES_PADRAO.rajadaExtra), janelaIni: numero(l.janelaIni, LIMITES_PADRAO.janelaIni), janelaFim: numero(l.janelaFim, LIMITES_PADRAO.janelaFim),
  };
}
// a hora serve para aplicar? devolve os motivos quando não serve
export function avaliarHora(x, cfg) {
  const L = limitesDe(cfg), m = [];
  const hh = +String(x.h || '0').slice(0, 2);
  const noHorario = hh >= L.janelaIni && hh < L.janelaFim;
  if (x.vento == null) return { boa: false, noHorario, motivos: [SEM_PREVISAO] };
  if (x.vento > L.ventoMax) m.push(`vento de ${fmt(x.vento, 0)} km/h (limite ${fmt(L.ventoMax, 0)})`);
  if (x.vento < L.ventoMin) m.push(`vento abaixo de ${fmt(L.ventoMin, 0)} km/h (risco de inversão térmica)`);
  if (x.rajada != null && x.rajada > L.ventoMax + L.rajadaExtra) m.push(`rajada de ${fmt(x.rajada, 0)} km/h`);
  if (x.dt != null && x.dt > L.deltaMax) m.push(`Delta T ${fmt(x.dt, 1)} °C (acima de ${fmt(L.deltaMax, 0)})`);
  if (x.dt != null && x.dt < L.deltaMin) m.push(`Delta T ${fmt(x.dt, 1)} °C (abaixo de ${fmt(L.deltaMin, 0)})`);
  if (x.temp != null && x.temp > L.tempMax) m.push(`${fmt(x.temp, 0)} °C (limite ${fmt(L.tempMax, 0)})`);
  if (x.ur != null && x.ur < L.umidMin) m.push(`umidade de ${fmt(x.ur, 0)}% (mínimo ${fmt(L.umidMin, 0)}%)`);
  if (x.chuvaProb != null && x.chuvaProb >= CHUVA_PROB_MAX) m.push(`${fmt(x.chuvaProb, 0)}% de chance de chuva`);
  if (!noHorario) m.push(`fora do horário da empresa (${String(L.janelaIni).padStart(2, '0')}h às ${String(L.janelaFim).padStart(2, '0')}h)`);
  return { boa: !m.length, noHorario, motivos: m };
}

// média de direções (360° e 0° são vizinhos)
function direcaoMedia(lista) {
  let s = 0, c = 0, n = 0;
  lista.forEach((g) => { if (g == null || !isFinite(+g)) return; s += Math.sin(+g * Math.PI / 180); c += Math.cos(+g * Math.PI / 180); n++; });
  if (!n) return null;
  return Math.round((Math.atan2(s, c) * 180 / Math.PI + 360) % 360);
}

// horas boas em sequência (mesmo dia local, hora seguida) viram uma janela
export function calcularJanelas(horas, cfg) {
  const js = []; let atual = null, antes = null;
  (horas || []).forEach((x) => {
    const av = avaliarHora(x, cfg);
    if (!av.boa) { atual = null; antes = null; return; }
    const seguida = atual && antes && atual.dia === x.dia && Date.parse(x.emUTC) - Date.parse(antes.emUTC) === 3600e3;
    if (!seguida) { atual = { dia: x.dia, ini: x.h, iniUTC: x.emUTC, horas: [], origem: origemDe(x), fuso: x.fuso || null }; js.push(atual); }
    atual.horas.push(x); antes = x;
  });
  return js.map((w) => {
    const ult = w.horas[w.horas.length - 1], fimUTC = new Date(Date.parse(ult.emUTC) + 3600e3).toISOString();
    const fimLocal = w.fuso ? utcParaLocal(fimUTC, w.fuso).hm : `${String(+ult.h.slice(0, 2) + 1).padStart(2, '0')}:00`;
    return { dia: w.dia, ini: w.ini, fim: fimLocal === '00:00' ? '24:00' : fimLocal, iniUTC: w.iniUTC, fimUTC, nHoras: w.horas.length,
      ventoMax: Math.max(...w.horas.map((x) => x.vento)), dir: direcaoMedia(w.horas.map((x) => x.dir)), origem: w.origem, fuso: w.fuso };
  });
}
// janela que contém o instante (ISO UTC) ou null
export const janelaNoInstante = (js, iso) => { const t = Date.parse(iso); return (js || []).find((w) => Date.parse(w.iniUTC) <= t && t < Date.parse(w.fimUTC)) || null; };
// primeira janela que ainda não acabou a partir do instante
export const proximaJanela = (js, iso) => { const t = Date.parse(iso); return (js || []).find((w) => Date.parse(w.fimUTC) > t) || null; };
// hora da previsão que cobre o instante
export const horaNoInstante = (horas, iso) => { const t = Date.parse(iso); return (horas || []).find((x) => { const a = Date.parse(x.emUTC); return a <= t && t < a + 3600e3; }) || null; };

// ---------------------------------------------------------------- Open-Meteo -> formato da Hersa
const isoDe = (t) => (typeof t === 'number' ? new Date(t * 1000).toISOString() : new Date(/Z$|[+-]\d\d:?\d\d$/.test(String(t)) ? t : `${t}Z`).toISOString());
const val = (arr, i) => { const v = arr && arr[i]; return v == null || !isFinite(+v) ? null : +v; };
function linha(emUTC, fuso, o, origem) {
  const loc = utcParaLocal(emUTC, fuso);
  const dt = o.temp != null && o.ur != null ? deltaT(o.temp, o.ur) : null;
  return { emUTC, dia: loc.dia, h: loc.hm, fuso, origem, vento: o.vento, rajada: o.rajada, dir: o.dir, temp: o.temp, ur: o.ur, dt, chuvaProb: o.chuvaProb, chuvaMm: o.chuvaMm };
}
// j: resposta da Open-Meteo pedida com timezone=GMT (horas em UTC); as horas viram dia/hora no fuso da fazenda
export function normalizar(j, fuso, o) {
  o = o || {}; const origem = o.origem || 'previsao', h = (j && j.hourly) || {}, t = h.time || [];
  const horas = [];
  for (let i = 0; i < t.length; i++) {
    const x = linha(isoDe(t[i]), fuso, { vento: val(h.wind_speed_10m, i), rajada: val(h.wind_gusts_10m, i), dir: val(h.wind_direction_10m, i), temp: val(h.temperature_2m, i),
      ur: val(h.relative_humidity_2m, i), chuvaProb: val(h.precipitation_probability, i), chuvaMm: val(h.precipitation, i) }, origem);
    if (x.vento != null) horas.push(x);
  }
  const c = j && j.current;
  const atual = c && c.time != null && c.wind_speed_10m != null ? linha(isoDe(c.time), fuso, { vento: +c.wind_speed_10m, rajada: val([c.wind_gusts_10m], 0), dir: val([c.wind_direction_10m], 0),
    temp: val([c.temperature_2m], 0), ur: val([c.relative_humidity_2m], 0), chuvaProb: null, chuvaMm: val([c.precipitation], 0) }, origem) : null;
  return { origem, fonte: o.fonte || FONTES[origem] || FONTES.previsao, fuso, baixadaEm: o.baixadaEm || null, horas, atual, exemplo: !!o.exemplo };
}

export function urlPrevisao(lat, lon) {
  return `${URL_PREV}?${new URLSearchParams({ latitude: (+lat).toFixed(4), longitude: (+lon).toFixed(4), timezone: 'GMT', timeformat: 'unixtime', wind_speed_unit: 'kmh',
    forecast_days: '3', past_hours: '2', current: ATUAIS, hourly: HORARIAS })}`;
}
export function urlReanalise(lat, lon, diaIni, diaFim) {
  return `${URL_REAN}?${new URLSearchParams({ latitude: (+lat).toFixed(4), longitude: (+lon).toFixed(4), timezone: 'GMT', timeformat: 'unixtime', wind_speed_unit: 'kmh',
    start_date: diaIni, end_date: diaFim > new Date().toISOString().slice(0, 10) ? new Date().toISOString().slice(0, 10) : diaFim, hourly: 'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation' })}`;
}

// ---------------------------------------------------------------- busca com memória e cópia no aparelho
const memoria = new Map();
const chaveDe = (lugar) => String(lugar.chave || `${(+lugar.lat).toFixed(2)},${(+lugar.lon).toFixed(2)}`);
const armazemDe = (o) => (o && 'armazem' in o ? o.armazem : (typeof window !== 'undefined' && window.hersaArmazem) || null);
export function limparMemoria() { memoria.clear(); }
// guarda na memória uma previsão já montada (ex.: a de exemplo da demonstração) para as funções síncronas abaixo
export function lembrar(p) { if (p && p.chave && p.horas && p.horas.length) memoria.set(String(p.chave), p); return p; }
// janelas boas de um dia pela previsão que já está na memória (síncrono). null = sem previsão para esse dia (não acusa nada)
export function janelasDoDia(chave, dia, cfg) {
  const p = memoria.get(String(chave)); if (!p || !p.horas || !p.horas.some((x) => x.dia === dia)) return null;
  return calcularJanelas(p.horas.filter((x) => x.dia === dia), cfg);
}
// para frota.amanha(db, data, { janelaDe: janelaParaAgenda(db) }): a chave da previsão é o id da fazenda do talhão
export const janelaParaAgenda = (db) => (a) => {
  const t = ((db && db.talhoes) || []).find((x) => a && x.id === a.talhaoId);
  return t ? janelasDoDia(t.fazendaId, a.dia, db.cfg) : null;
};

// lugar: { chave (id da fazenda), lat, lon, fuso }. Devolve a previsão; sem sinal, a última guardada (antiga: true)
// ou { semPrevisao: true, texto: 'sem previsão (sem sinal)' }. Nunca devolve número padrão.
export async function previsao(lugar, o) {
  o = o || {};
  const agora = o.agora ? o.agora() : Date.now(), k = chaveDe(lugar), m = memoria.get(k), arm = armazemDe(o);
  if (m && !m.antiga && m.fuso === lugar.fuso && agora - Date.parse(m.baixadaEm) < VALIDADE_MEMORIA) return m;
  const buscar = o.fetch || (typeof fetch === 'function' ? fetch : null);
  try {
    if (!buscar || lugar.lat == null || lugar.lon == null) throw new Error('sem como buscar');
    const r = await buscar(urlPrevisao(lugar.lat, lugar.lon));
    if (!r || !r.ok) throw new Error('previsão indisponível');
    const p = normalizar(await r.json(), lugar.fuso, { origem: 'previsao', baixadaEm: new Date(agora).toISOString() });
    if (!p.horas.length) throw new Error('previsão vazia');
    p.chave = k; memoria.set(k, p);
    if (arm && arm.guardar) { try { await arm.guardar('previsao', { fazendaId: k, ...p }); } catch (e) { /* sem espaço: fica só na memória */ } }
    return p;
  } catch (e) {
    let velha = m || null;
    if (!velha && arm && arm.ler) { try { velha = await arm.ler('previsao', k); } catch (x) { velha = null; } }
    if (velha && velha.horas && velha.horas.length && agora - Date.parse(velha.baixadaEm) < VALIDADE_GUARDADA) {
      const fuso = lugar.fuso || velha.fuso, horas = velha.horas.filter((x) => Date.parse(x.emUTC) + 3600e3 > agora).map((x) => ({ ...x, ...(fuso !== x.fuso ? linha(x.emUTC, fuso, x, origemDe(x)) : {}) }));
      if (horas.length) return { ...velha, fuso, horas, atual: null, antiga: true, semSinal: true, chave: k };
    }
    return { semPrevisao: true, texto: SEM_PREVISAO, chave: k, fuso: lugar.fuso, horas: [], atual: null, origem: 'previsao' };
  }
}

// reanálise (dossiê): horas do dia local da aplicação, rotuladas "reanálise do modelo"
export async function reanalise(lugar, dia, o) {
  o = o || {};
  const buscar = o.fetch || (typeof fetch === 'function' ? fetch : null);
  const um = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  try {
    const r = await buscar(urlReanalise(lugar.lat, lugar.lon, um(dia, -1), um(dia, 1)));
    if (!r || !r.ok) throw new Error('reanálise indisponível');
    const p = normalizar(await r.json(), lugar.fuso, { origem: 'reanalise', baixadaEm: new Date().toISOString() });
    p.horas = p.horas.filter((x) => x.dia === dia);
    return p;
  } catch (e) { return { semPrevisao: true, texto: 'sem reanálise (sem sinal)', horas: [], origem: 'reanalise' }; }
}

// previsão de exemplo para a demonstração (sem conta): marcada como exemplo e sem ir à internet
export function previsaoExemplo(lugar, agoraMs) {
  const base = Math.floor((agoraMs == null ? Date.now() : agoraMs) / 3600e3) * 3600e3, horas = [];
  for (let i = -1; i < 60; i++) {
    const emUTC = new Date(base + i * 3600e3).toISOString(), loc = utcParaLocal(emUTC, lugar.fuso), hh = +loc.hm.slice(0, 2), dia3 = i > 40;
    const sol = Math.max(0, Math.sin((hh - 6) / 12 * Math.PI)); // 0 de noite, 1 ao meio-dia
    const vento = Math.round((3.5 + 9.5 * Math.pow(sol, 1.4) + (hh >= 16 && hh <= 18 ? 3 : 0)) * 10) / 10;
    const temp = Math.round((19 + 12 * sol) * 10) / 10, ur = Math.round(88 - 40 * sol);
    horas.push(linha(emUTC, lugar.fuso, { vento, rajada: Math.round(vento * 1.35 * 10) / 10, dir: (250 + hh * 3) % 360, temp, ur, chuvaProb: dia3 && hh >= 13 ? 70 : 10, chuvaMm: 0 }, 'previsao'));
  }
  return { origem: 'previsao', fonte: FONTES.exemplo, fuso: lugar.fuso, baixadaEm: new Date(base).toISOString(), horas, atual: horas[1], exemplo: true, chave: chaveDe(lugar) };
}

// demonstração: o clima real do ponto do talhão (Open-Meteo, sem conta, de graça); sem sinal e sem nada guardado, o exemplo marcado
export async function previsaoDemo(lugar, o) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return lembrar(previsaoExemplo(lugar)); // sem sinal: nem tenta (não deixa erro de rede)
  let p; try { p = await previsao(lugar, o); } catch (e) { p = null; }
  return p && !p.semPrevisao && (p.horas || []).length ? p : lembrar(previsaoExemplo(lugar));
}

// ---------------------------------------------------------------- compatível com as telas antigas
// leitura "agora" da previsão (o piloto vê e grava com origem 'previsao'); erro quando não há previsão
export async function climaAgora(lat, lon, fuso, o) {
  const p = await previsao({ lat, lon, fuso: fuso || 'America/Sao_Paulo' }, o);
  if (p.semPrevisao) throw new Error(SEM_PREVISAO);
  const agoraIso = new Date(o && o.agora ? o.agora() : Date.now()).toISOString();
  const c = (!p.antiga && p.atual) || horaNoInstante(p.horas, agoraIso);
  if (!c) throw new Error(SEM_PREVISAO);
  return { ...c, chuva: (c.chuvaMm || 0) > 0, antiga: !!p.antiga, baixadaEm: p.baixadaEm, fonte: p.fonte };
}
export async function janelas(lat, lon, cfg, fuso, o) {
  const p = await previsao({ lat, lon, fuso: fuso || 'America/Sao_Paulo' }, o);
  if (p.semPrevisao) throw new Error(SEM_PREVISAO);
  return { horas: p.horas, janelas: calcularJanelas(p.horas, cfg), previsao: p };
}

// registro que vai para aplicacao.clima[]: sempre com origem e hora em UTC (P1, modelo v2)
export function leituraClima(c, o) {
  o = o || {};
  const origem = o.origem || origemDe(c), r = { h: o.h || c.h || '', emUTC: o.emUTC || new Date().toISOString(), origem,
    vento: c.vento, rajada: c.rajada == null ? null : c.rajada, dir: c.dir == null ? null : c.dir, temp: c.temp, ur: c.ur,
    dt: c.dt != null ? c.dt : (c.temp != null && c.ur != null ? deltaT(c.temp, c.ur) : null), chuva: !!c.chuva,
    fonte: origem === 'medicao' ? (o.aparelho || c.aparelho || 'aparelho do piloto') : (c.fonte || FONTES[origem]) };
  if (origem === 'medicao') r.aparelho = o.aparelho || c.aparelho || '';
  if (origem !== 'medicao' && c.emUTC) r.validaPara = c.emUTC;
  return r;
}

// ---------------------------------------------------------------- fila da agenda
// itens { janelaUTC (início da janela boa ou null), prazo 'AAAA-MM-DD' ou null, distKm ou null }:
// primeiro quem tem janela (mais cedo antes), depois o prazo mais curto, depois o mais perto da base
export function ordenarFila(itens) {
  const inf = (x) => (x == null || x === '' ? Infinity : x);
  return (itens || []).slice().sort((a, b) => {
    const ja = a.janelaUTC ? Date.parse(a.janelaUTC) : Infinity, jb = b.janelaUTC ? Date.parse(b.janelaUTC) : Infinity;
    if (ja !== jb) return ja - jb;
    const pa = a.prazo || '￿', pb = b.prazo || '￿';
    if (pa !== pb) return pa < pb ? -1 : 1;
    return inf(a.distKm) - inf(b.distKm);
  });
}
// a hora marcada cai numa janela boa? se não, sugere a próxima janela do mesmo dia ou depois (a decisão é de quem agenda)
export function sugestaoRemarcar(marcadoUTC, horas, js, cfg, agoraIso, diaMarcado) {
  if (!horas || !horas.length) return { semPrevisao: true, texto: SEM_PREVISAO };
  if (janelaNoInstante(js, marcadoUTC)) return null;
  const h = horaNoInstante(horas, marcadoUTC), motivos = h ? avaliarHora(h, cfg).motivos : ['sem previsão para a hora marcada'];
  const agora = agoraIso || new Date().toISOString(), dia = diaMarcado || (h && h.dia) || '';
  return { motivos, janela: (js || []).find((w) => w.dia >= dia && Date.parse(w.fimUTC) > Date.parse(agora)) || proximaJanela(js, agora) };
}
