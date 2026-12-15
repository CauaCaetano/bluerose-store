// Hersa · tempo: fuso de cada lugar (IANA), "hoje" e "agora" no horário da fazenda, conversão UTC <-> hora local.
// Sem DOM: roda no navegador, no Node (testes) e no Deno. O Brasil não tem um fuso só: MT, MS, RO, RR e AM ficam
// uma hora atrás de Brasília, AC e o oeste do AM duas, Fernando de Noronha uma à frente.

export const FUSO_PADRAO = 'America/Sao_Paulo';

// fuso por UF (o mais comum no estado). Exceções por município logo abaixo.
export const FUSO_UF = {
  AC: 'America/Rio_Branco', AL: 'America/Maceio', AM: 'America/Manaus', AP: 'America/Belem', BA: 'America/Bahia',
  CE: 'America/Fortaleza', DF: 'America/Sao_Paulo', ES: 'America/Sao_Paulo', GO: 'America/Sao_Paulo', MA: 'America/Fortaleza',
  MG: 'America/Sao_Paulo', MS: 'America/Campo_Grande', MT: 'America/Cuiaba', PA: 'America/Belem', PB: 'America/Fortaleza',
  PE: 'America/Recife', PI: 'America/Fortaleza', PR: 'America/Sao_Paulo', RJ: 'America/Sao_Paulo', RN: 'America/Fortaleza',
  RO: 'America/Porto_Velho', RR: 'America/Boa_Vista', RS: 'America/Sao_Paulo', SC: 'America/Sao_Paulo', SE: 'America/Maceio',
  SP: 'America/Sao_Paulo', TO: 'America/Araguaina',
};

// Municípios do AM a oeste da linha Tabatinga–Porto Acre (Lei 12.876/2013), com a sede em UTC-5.
// Lista conferida para estes; outro município da região que não esteja aqui pode ter o fuso trocado à mão na fazenda.
const AM_OESTE = ['atalaia do norte', 'benjamin constant', 'eirunepe', 'envira', 'guajara', 'ipixuna', 'tabatinga'];

const NOMES = {
  'America/Sao_Paulo': 'Brasília', 'America/Cuiaba': 'Cuiabá', 'America/Campo_Grande': 'Campo Grande', 'America/Porto_Velho': 'Porto Velho',
  'America/Rio_Branco': 'Rio Branco', 'America/Eirunepe': 'Eirunepé', 'America/Manaus': 'Manaus', 'America/Boa_Vista': 'Boa Vista',
  'America/Noronha': 'Fernando de Noronha', 'America/Belem': 'Belém', 'America/Santarem': 'Santarém', 'America/Fortaleza': 'Fortaleza',
  'America/Recife': 'Recife', 'America/Maceio': 'Maceió', 'America/Bahia': 'Salvador', 'America/Araguaina': 'Araguaína',
};

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const validos = new Map();
export function fusoValido(f) {
  if (!f || typeof f !== 'string') return false;
  if (validos.has(f)) return validos.get(f);
  let ok = true; try { new Intl.DateTimeFormat('en-US', { timeZone: f }); } catch (e) { ok = false; }
  validos.set(f, ok); return ok;
}
const ok = (f) => (fusoValido(f) ? f : FUSO_PADRAO);

// fuso de um lugar: {uf, municipio} (ou {uf, cidade}). Devolve null se não der para saber (sem UF).
export function fusoDe(lugar) {
  if (!lugar) return null;
  const uf = String(lugar.uf || '').trim().toUpperCase(), mun = semAcento(lugar.municipio || lugar.cidade);
  if (mun === 'fernando de noronha' || mun === 'noronha') return 'America/Noronha';
  if (uf === 'AM' && AM_OESTE.includes(mun)) return 'America/Eirunepe';
  return FUSO_UF[uf] || null;
}

export function rotuloFuso(fuso) { const n = NOMES[ok(fuso)]; return n ? `horário de ${n}` : `fuso ${ok(fuso)}`; }

// ---------------------------------------------------------------- conversões
const fmts = new Map();
function fmt(fuso) {
  let f = fmts.get(fuso);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); fmts.set(fuso, f); }
  return f;
}
function msDe(instante) {
  if (instante == null) return Date.now();
  if (instante instanceof Date) return instante.getTime();
  if (typeof instante === 'string') { const x = Date.parse(instante); if (!isFinite(x)) throw new Error(`Data inválida: ${instante}`); return x; }
  return +instante;
}
const p2 = (n) => String(n).padStart(2, '0');

// pedaços da data/hora local de um instante (padrão: agora) no fuso pedido
export function partes(instante, fuso) {
  const ms = msDe(instante), o = {};
  for (const p of fmt(ok(fuso)).formatToParts(ms)) o[p.type] = p.value;
  return { ano: +o.year, mes: +o.month, dia: +o.day, h: +o.hour % 24, m: +o.minute, s: +o.second, ms };
}
// diferença do fuso para UTC, em minutos (Cuiabá = -240)
export function deslocamento(fuso, instante) {
  const p = partes(instante, fuso);
  return (Date.UTC(p.ano, p.mes - 1, p.dia, p.h, p.m, p.s) - Math.floor(p.ms / 1000) * 1000) / 60000;
}
export function rotuloUTC(fuso, instante) {
  const m = deslocamento(fuso, instante), s = m < 0 ? '−' : '+', a = Math.abs(m);
  return `UTC${s}${Math.floor(a / 60)}${a % 60 ? ':' + p2(a % 60) : ''}`;
}

export function hoje(fuso, instante) { const p = partes(instante, fuso); return `${p.ano}-${p2(p.mes)}-${p2(p.dia)}`; }
export function agoraHM(fuso, instante) { const p = partes(instante, fuso); return `${p2(p.h)}:${p2(p.m)}`; }
// 'AAAA-MM-DDTHH:MM' no horário do lugar (formato que o app já usa em aceite, avisos e log)
export function agoraLocal(fuso, instante) { return `${hoje(fuso, instante)}T${agoraHM(fuso, instante)}`; }
export function agora(fuso, instante) {
  const ms = msDe(instante), f = ok(fuso);
  return { utc: new Date(ms).toISOString(), dia: hoje(f, ms), hm: agoraHM(f, ms), local: agoraLocal(f, ms), fuso: f };
}

// dia 'AAAA-MM-DD' + hora 'HH:MM' no fuso -> ISO UTC. Hora que não existiu (pulo do horário de verão antigo) anda
// para a frente o tamanho do pulo; hora que existiu duas vezes fica com a primeira.
export function localParaUTC(dia, hm, fuso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dia || ''))) return null;
  const [h, m] = String(hm || '00:00').split(':').map((x) => +x || 0), f = ok(fuso);
  const [a, me, d] = dia.split('-').map(Number), chute = Date.UTC(a, me - 1, d, h, m);
  const o1 = deslocamento(f, chute);
  let t = chute - o1 * 60000;
  const o2 = deslocamento(f, t);
  if (o2 !== o1) { const t2 = chute - o2 * 60000; if (deslocamento(f, t2) === o2) t = t2; }
  return new Date(t).toISOString();
}
// ISO UTC -> { dia, hm, local } no fuso
export function utcParaLocal(iso, fuso) {
  if (!iso) return null;
  const ms = msDe(iso), f = ok(fuso);
  return { dia: hoje(f, ms), hm: agoraHM(f, ms), local: agoraLocal(f, ms) };
}

// conta de calendário (sem fuso): meio-dia UTC não vira o dia em nenhum fuso do Brasil
export const diaMais = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const diasEntre = (de, ate) => Math.round((Date.parse(ate + 'T12:00:00Z') - Date.parse(de + 'T12:00:00Z')) / 864e5);
