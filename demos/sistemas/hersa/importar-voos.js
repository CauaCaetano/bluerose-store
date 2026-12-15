// Hersa · importação de voos (F13): lê o arquivo do drone (planilha do DJI SmartFarm, KML/KMZ do Agras, CSV, GeoJSON,
// .zip), mostra a prévia, casa cada voo com a OS/talhão e grava sem ninguém redigitar.
//
// Sem DOM: roda no navegador e no Node (testes). A tela (telas/importar.js) cuida de botão, mapa e fila.
//
// O que é confirmado e o que é suposição (testes/hersa/arquivos/voos/LEIAME.md):
//   - DJI SmartFarm: aba "flight record" com Flight time, Flight duration(min:sec), Task Type, Pliot Name (sic),
//     Aircraft name, Battery SN. Nomes tirados de código aberto; NENHUM arquivo real foi conferido ainda.
//   - DJI Agras KML: Pilot_Name, Aircraft_Name, Route_Spacing, Task_Flight_Speed, Task_Area, Spray_amount. Unidade de
//     Task_Area e Spray_amount não confirmada (tratadas como ha e L). Aceita <Data><value> e <SimpleData>.
//   - Qualquer outra planilha/CSV: mapeador de colunas. O usuário confirma uma vez e fica salvo por marca/modelo
//     (db.cfg.importacao.mapas), reconhecido de novo pelo cabeçalho.
//
// Fluxo: lerArquivoVoos() → (aplicarMapa() se o usuário mexer nas colunas) → casar() para cada voo → gravar().
// Depois: editarVoo() registra cada mudança (voo.edicoes e, se a aplicação já foi lacrada, a.correcoes).
import { arquivosZip, lerZip, fracaoDentro, geomDe, simplificar, areaGeomHa } from './geo.js';
import { localParaUTC, utcParaLocal, fusoValido } from './tempo.js';
import { fusoDaAplicacao } from './modelo.js';

export const LIMITE_PONTOS_ESTADO = 2000;   // acima disso o estado guarda o trajeto simplificado; o completo vai para a fila
export const INTERVALO_NOVO_VOO_MIN = 5;    // CSV de pontos: parada maior que isso começa outro voo
export const FRACAO_MINIMA = 0.8;           // ≥ 80% do trajeto dentro do talhão = lugar confere
export const FOLGA_HORARIO_H = 3;           // voo até 3 h antes do início ou depois do fim marcado ainda "bate"
export const EXT_ACEITAS = ['kml', 'kmz', 'csv', 'xlsx', 'zip', 'json']; // o que o Storage aceita com o tipo certo

// ---------------------------------------------------------------- campos do voo e nomes de coluna conhecidos
export const CAMPOS = [
  ['inicio', 'Data e hora do início'], ['data', 'Data (se vier separada)'], ['hora', 'Hora do início (se vier separada)'], ['fim', 'Hora do fim'],
  ['duracao', 'Duração do voo'], ['drone', 'Drone (nome)'], ['serie', 'Número de série do drone'], ['piloto', 'Piloto'], ['bateria', 'Bateria'],
  ['areaHa', 'Área (ha)'], ['caldaL', 'Calda (L)'], ['largura', 'Largura da faixa (m)'], ['velocidade', 'Velocidade'], ['altura', 'Altura de voo (m)'],
  ['lat', 'Latitude (arquivo de pontos)'], ['lon', 'Longitude (arquivo de pontos)'], ['bico', 'Bico ligado (arquivo de pontos)'], ['tarefa', 'Tipo de tarefa'],
];
const SINONIMOS = {
  inicio: ['flight time', 'data hora', 'data e hora', 'datetime', 'date time', 'inicio', 'start time', 'takeoff time', 'hora de decolagem', 'tempo iso', 'timestamp', 'tempo', 'time'],
  data: ['data', 'date', 'dia'],
  hora: ['hora inicio', 'hora', 'start'],
  fim: ['fim', 'hora fim', 'end time', 'landing time', 'pouso'],
  duracao: ['flight duration min sec', 'flight duration', 'duracao', 'duration', 'tempo de voo', 'minutos'],
  drone: ['aircraft name', 'aircraft', 'drone', 'aeronave', 'device name', 'nome do drone'],
  serie: ['aircraft sn', 'drone sn', 'serial number', 'numero de serie', 'serie', 'sn'],
  piloto: ['pliot name', 'pilot name', 'pilot', 'piloto', 'operator', 'operador'],
  bateria: ['battery sn', 'bateria', 'battery'],
  areaHa: ['task area', 'area ha', 'area aplicada', 'sprayed area', 'work area', 'area'],
  caldaL: ['spray amount', 'spray volume', 'calda l', 'calda', 'volume', 'liquid'],
  largura: ['route spacing', 'line spacing', 'spacing', 'largura', 'faixa', 'swath'],
  velocidade: ['task flight speed', 'velocidade', 'speed'],
  altura: ['flight height', 'altura', 'height', 'altitude'],
  lat: ['latitude', 'lat'],
  lon: ['longitude', 'lon', 'lng', 'long'],
  bico: ['bico ligado', 'bico', 'spray on', 'spraying', 'nozzle'],
  tarefa: ['task type', 'tarefa', 'tipo', 'mode'],
};

// ---------------------------------------------------------------- perfis por fabricante
export const PERFIS = [
  { id: 'dji-smartfarm', marca: 'DJI', modelo: 'SmartFarm · Task History (.xlsx)', formato: 'tabela', aba: /^flight\s*record$/i,
    exige: ['flight time', 'aircraft name'],
    colunas: { inicio: ['Flight time'], duracao: ['Flight duration(min:sec)', 'Flight duration'], tarefa: ['Task Type'], piloto: ['Pliot Name', 'Pilot Name'], drone: ['Aircraft name'], bateria: ['Battery SN'], serie: ['Aircraft SN'], areaHa: ['Task area', 'Area'], caldaL: ['Spray amount'] },
    duracao: 'mm:ss', fonte: 'Colunas tiradas de código aberto. Ainda sem arquivo real conferido.' },
  { id: 'dji-agras-kml', marca: 'DJI', modelo: 'Agras · KML do voo', formato: 'kml',
    atributos: { piloto: ['Pilot_Name'], drone: ['Aircraft_Name'], largura: ['Route_Spacing'], velocidade: ['Task_Flight_Speed'], areaHa: ['Task_Area'], caldaL: ['Spray_amount'], serie: ['Aircraft_SN', 'Serial_Number'] },
    fonte: 'Atributos tirados de código aberto. Unidade de área e calda ainda não conferida com arquivo real.' },
  { id: 'trajeto', marca: '', modelo: 'Trajeto (linha) sem dados do drone', formato: 'linha', fonte: 'Só o desenho do voo: drone, piloto e calda você completa na prévia.' },
];
export const perfil = (id) => PERFIS.find((p) => p.id === id) || null;

// ---------------------------------------------------------------- ajudas
const semAcento = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '');
export const normalizar = (s) => semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const p2 = (n) => String(n).padStart(2, '0');
const vazio = (v) => v == null || String(v).trim() === '';
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function sha256(bytes) { return hex(await globalThis.crypto.subtle.digest('SHA-256', bytes)); }
const paraBytes = async (x) => (x instanceof Uint8Array ? x : x instanceof ArrayBuffer ? new Uint8Array(x) : typeof x === 'string' ? new TextEncoder().encode(x) : new Uint8Array(await x.arrayBuffer()));
const desfazXml = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); }

// número no formato do Brasil ou não: "7,5" "7.5" "1.234,5" "10 ha" → número; vazio/inválido → null
export function numero(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let t = String(v == null ? '' : v).trim().replace(/\s/g, '');
  if (!t) return null;
  const m = t.match(/^[-+]?[\d.,]+/); if (!m) return null; t = m[0];
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (t.includes(',')) t = t.replace(',', '.');
  else if (/^[-+]?\d{1,3}(\.\d{3}){2,}$/.test(t)) t = t.replace(/\./g, '');
  const x = Number(t); return isFinite(x) ? x : null;
}

// ---------------------------------------------------------------- data e hora
// Devolve { utc, local } — utc quando o texto traz fuso (Z ou -04:00), local 'AAAA-MM-DDTHH:MM:SS' quando não traz
// (aí vale o fuso da fazenda, decidido na hora de casar). Número do Excel = data local. null se não entendeu.
export function lerInstante(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' || /^\d+(\.\d+)?$/.test(String(v).trim())) {
    const n = +v;
    if (n > 1e12) return { utc: new Date(n).toISOString(), local: null };          // milissegundos desde 1970
    if (n > 1e9) return { utc: new Date(n * 1000).toISOString(), local: null };    // segundos desde 1970
    if (n > 20000 && n < 80000) return { utc: null, local: serialExcel(n) };        // data do Excel (1954 a 2119)
    return null;
  }
  const s = String(v).trim().replace(/\s+/g, ' ');
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:[.,]\d+)?)?)?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?$/i);
  if (!m) {
    const b = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?$/i);
    if (b) m = [b[0], b[3], b[2], b[1], b[4], b[5], b[6], b[7]]; // DD/MM/AAAA (Brasil)
  }
  if (!m) return null;
  const [, a, me, d, h, mi, se, z] = m;
  if (+me < 1 || +me > 12 || +d < 1 || +d > 31 || (h != null && +h > 23)) return null;
  const local = `${a}-${p2(me)}-${p2(d)}T${p2(h || 0)}:${p2(mi || 0)}:${p2(se || 0)}`;
  if (!z) return { utc: null, local, soData: h == null };
  const off = /^(Z|UTC|GMT)$/i.test(z) ? '+00:00' : z.replace(/^([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = Date.parse(local + off);
  return isFinite(ms) ? { utc: new Date(ms).toISOString(), local: null } : null;
}
function serialExcel(n) {
  const ms = Math.round((n - 25569) * 864e5); const x = new Date(ms);
  return `${x.getUTCFullYear()}-${p2(x.getUTCMonth() + 1)}-${p2(x.getUTCDate())}T${p2(x.getUTCHours())}:${p2(x.getUTCMinutes())}:${p2(x.getUTCSeconds())}`;
}
// duração em minutos. formato: 'mm:ss' (padrão para "12:34"), 'hh:mm', 'min', 's'
export function lerDuracao(v, formato) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && v > 0 && v < 1 && formato !== 'min' && formato !== 's') return v * 1440; // fração de dia do Excel
  const s = String(v).trim();
  const p = s.split(':').map((x) => +x);
  if (p.length === 3 && p.every(isFinite)) return p[0] * 60 + p[1] + p[2] / 60;
  if (p.length === 2 && p.every(isFinite)) return formato === 'hh:mm' ? p[0] * 60 + p[1] : p[0] + p[1] / 60;
  const mm = s.match(/(\d+)\s*min/i), ss = s.match(/(\d+)\s*s(?:eg|ec)?\b/i), hh = s.match(/(\d+)\s*h/i);
  if (mm || ss || hh) return (hh ? +hh[1] * 60 : 0) + (mm ? +mm[1] : 0) + (ss ? +ss[1] / 60 : 0);
  const n = numero(s); if (n == null) return null;
  return formato === 's' ? n / 60 : n;
}
// horário do voo no fuso dado: { utc, dia, hm, hms } (local sem fuso = horário do lugar)
export function instanteEm(x, fuso, horarioArquivo) {
  if (!x) return null;
  if (x.utc) { const l = utcParaLocal(x.utc, fuso); return { utc: x.utc, dia: l.dia, hm: l.hm }; }
  if (!x.local) return null;
  const dia = x.local.slice(0, 10), hm = x.local.slice(11, 16), seg = +x.local.slice(17, 19) || 0;
  if (horarioArquivo === 'utc') { const ms = Date.parse(x.local + 'Z'); return instanteEm({ utc: new Date(ms).toISOString() }, fuso); }
  const u = localParaUTC(dia, hm, fuso);
  return { utc: u && new Date(Date.parse(u) + seg * 1000).toISOString(), dia, hm };
}

// ---------------------------------------------------------------- planilha .xlsx (zip + XML, sem biblioteca)
const DATA_FMT = new Set([14, 15, 16, 17, 22]), HORA_FMT = new Set([18, 19, 20, 21, 45, 46, 47]);
export async function lerXlsx(bytes) {
  const a = await arquivosZip(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), /\.(xml|rels)$/);
  const txt = (k) => (a[k] ? new TextDecoder().decode(a[k]) : '');
  const wb = txt('xl/workbook.xml');
  if (!wb) throw new Error('Essa planilha não abriu (falta o miolo do Excel).');
  const rels = {}; for (const m of txt('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)) { const id = attr(m[0], 'Id'), alvo = attr(m[0], 'Target'); if (id) rels[id] = alvo; }
  const comp = []; for (const m of txt('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)) comp.push(desfazXml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  // estilos: quais células com número são data ou hora
  const st = txt('xl/styles.xml'), fmts = {};
  for (const m of st.matchAll(/<numFmt\b[^>]*>/g)) fmts[+attr(m[0], 'numFmtId')] = desfazXml(attr(m[0], 'formatCode'));
  const xfs = ((st.match(/<cellXfs[\s\S]*?<\/cellXfs>/) || [''])[0].match(/<xf\b[^>]*>/g) || []).map((x) => {
    const id = +attr(x, 'numFmtId') || 0, cod = String(fmts[id] || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').toLowerCase();
    if (DATA_FMT.has(id) || /[dy]/.test(cod)) return 'data';
    if (HORA_FMT.has(id) || /[hs]/.test(cod)) return 'hora';
    return '';
  });
  const abas = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const nome = desfazXml(attr(m[0], 'name')), rid = attr(m[0], 'r:id') || attr(m[0], 'id');
    let alvo = rels[rid] || ''; alvo = alvo.startsWith('/') ? alvo.slice(1) : alvo.startsWith('xl/') ? alvo : 'xl/' + alvo.replace(/^\.\//, '');
    if (a[alvo]) abas.push({ nome, linhas: linhasAba(txt(alvo), comp, xfs) });
  }
  if (!abas.length) throw new Error('A planilha não tem nenhuma aba com dados.');
  return abas;
}
function attr(tag, nome) { const m = tag.match(new RegExp(`\\s${nome.replace(':', '\\:')}="([^"]*)"`)); return m ? m[1] : ''; }
const colIdx = (ref) => { const l = String(ref).replace(/\d+/g, ''); let n = 0; for (const c of l) n = n * 26 + (c.charCodeAt(0) - 64); return n - 1; };
function linhasAba(xml, comp, xfs) {
  const linhas = [];
  for (const r of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
    const lin = []; let auto = 0;
    for (const c of (r[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = ' ' + c[1], ref = attr(at, 'r'), t = attr(at, 't'), s = +attr(at, 's') || 0, corpo = c[2] || '';
      const i = ref ? colIdx(ref) : auto; auto = i + 1;
      const v = (corpo.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      let val = '';
      if (t === 's') val = comp[+v] ?? '';
      else if (t === 'inlineStr') val = desfazXml([...corpo.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(''));
      else if (t === 'str' || t === 'e') val = desfazXml(v || '');
      else if (t === 'b') val = v === '1' ? 'sim' : 'não';
      else if (v != null) {
        const n = +v;
        if (xfs[s] === 'data' && isFinite(n)) val = serialExcel(n).replace('T', ' ');
        else if (xfs[s] === 'hora' && isFinite(n) && n < 1) { const sec = Math.round(n * 86400); val = sec >= 3600 ? `${Math.floor(sec / 3600)}:${p2(Math.floor(sec % 3600 / 60))}:${p2(sec % 60)}` : `${p2(Math.floor(sec / 60))}:${p2(sec % 60)}`; }
        else val = isFinite(n) ? n : v;
      }
      while (lin.length < i) lin.push('');
      lin[i] = typeof val === 'string' ? val.trim() : val;
    }
    linhas.push(lin);
  }
  return linhas;
}

// ---------------------------------------------------------------- CSV
export function lerCsvTabela(texto) {
  const t = String(texto).replace(/^﻿/, ''), prim = t.split(/\r?\n/, 1)[0] || '';
  const conta = (c) => (prim.match(new RegExp(c === '\t' ? '\t' : '\\' + c, 'g')) || []).length;
  const sep = [';', ',', '\t'].sort((x, y) => conta(y) - conta(x))[0];
  const linhas = []; let lin = [], cel = '', aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) { if (c === '"' && t[i + 1] === '"') { cel += '"'; i++; } else if (c === '"') aspas = false; else cel += c; continue; }
    if (c === '"') aspas = true;
    else if (c === sep) { lin.push(cel.trim()); cel = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; lin.push(cel.trim()); if (lin.some((x) => x !== '')) linhas.push(lin); lin = []; cel = ''; }
    else cel += c;
  }
  lin.push(cel.trim()); if (lin.some((x) => x !== '')) linhas.push(lin);
  return linhas;
}

// ---------------------------------------------------------------- KML sem DOM (funciona no Node e no navegador)
export function lerKmlVoos(texto) {
  const voos = [], areas = [], chaves = new Set();
  for (const pm of String(texto).matchAll(/<Placemark\b[\s\S]*?<\/Placemark>/g)) {
    const x = pm[0], nome = desfazXml((x.match(/<name>([\s\S]*?)<\/name>/) || [])[1] || '').trim();
    const dados = {};
    for (const d of x.matchAll(/<Data\b[^>]*name="([^"]+)"[^>]*>[\s\S]*?<value>([\s\S]*?)<\/value>[\s\S]*?<\/Data>/g)) dados[d[1]] = desfazXml(d[2]).trim();
    for (const d of x.matchAll(/<SimpleData\b[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/SimpleData>/g)) dados[d[1]] = desfazXml(d[2]).trim();
    Object.keys(dados).forEach((k) => chaves.add(k));
    const coords = (s) => desfazXml(s).trim().split(/\s+/).map((p) => p.split(',').map(Number)).filter((c) => c.length >= 2 && isFinite(c[0]) && isFinite(c[1])).map((c) => [c[1], c[0]]);
    let linha = [];
    for (const ls of x.matchAll(/<LineString\b[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/g)) linha = linha.concat(coords(ls[1]));
    let tempos = [];
    const tr = [...x.matchAll(/<gx:coord>([\s\S]*?)<\/gx:coord>/g)];
    if (tr.length >= 2) {
      linha = tr.map((c) => c[1].trim().split(/\s+/).map(Number)).filter((c) => isFinite(c[0]) && isFinite(c[1])).map((c) => [c[1], c[0]]);
      tempos = [...x.matchAll(/<when>([\s\S]*?)<\/when>/g)].map((w) => lerInstante(w[1].trim()));
    }
    for (const pg of x.matchAll(/<Polygon\b[\s\S]*?<\/Polygon>/g)) {
      const ob = (pg[0].match(/<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/) || [])[1];
      if (ob) areas.push({ nome, pol: coords(ob) });
    }
    if (linha.length < 2) continue;
    const ini = tempos[0] || lerInstante((x.match(/<begin>([\s\S]*?)<\/begin>/) || [])[1] || (x.match(/<TimeStamp>[\s\S]*?<when>([\s\S]*?)<\/when>/) || [])[1]);
    const fim = tempos.length ? tempos[tempos.length - 1] : lerInstante((x.match(/<end>([\s\S]*?)<\/end>/) || [])[1]);
    voos.push({ nome, dados, linha, ini, fim });
  }
  return { voos, areas, chaves: [...chaves] };
}

// ---------------------------------------------------------------- mapeador de colunas
// Sugere a coluna de cada campo pelo nome. Devolve { campo: 'Nome da coluna' }.
export function sugerirMapa(cabecalho) {
  const cab = (cabecalho || []).map((c) => String(c == null ? '' : c));
  const pares = [];
  Object.keys(SINONIMOS).forEach((campo) => {
    cab.forEach((h, i) => {
      const n = normalizar(h); if (!n) return;
      SINONIMOS[campo].forEach((s, ordem) => {
        let nota = 0;
        if (n === s) nota = 30; else if (n.startsWith(s + ' ')) nota = 20; else if ((' ' + n + ' ').includes(' ' + s + ' ')) nota = 10;
        if (nota) pares.push({ campo, i, nota: nota - ordem * 0.1 });
      });
    });
  });
  pares.sort((a, b) => b.nota - a.nota);
  const mapa = {}, usadas = new Set();
  pares.forEach((p) => { if (mapa[p.campo] || usadas.has(p.i)) return; mapa[p.campo] = cab[p.i]; usadas.add(p.i); });
  return mapa;
}
export const assinatura = (cabecalho) => fnv((cabecalho || []).map(normalizar).filter(Boolean).sort().join('|'));
export function cfgImportacao(db) {
  db.cfg = db.cfg || {};
  const c = db.cfg.importacao = db.cfg.importacao && typeof db.cfg.importacao === 'object' ? db.cfg.importacao : {};
  ['mapas', 'arquivos', 'exemplos'].forEach((k) => { if (!Array.isArray(c[k])) c[k] = []; });
  return c;
}
export function acharMapa(db, cabecalho) { const s = assinatura(cabecalho); return cfgImportacao(db).mapas.find((m) => m.assinatura === s) || null; }
// guarda o mapa confirmado pelo usuário (um por marca/modelo; o mesmo modelo com outro cabeçalho troca o antigo)
export function salvarMapa(db, { marca, modelo, cabecalho, colunas, duracao, horarioArquivo }, ctx) {
  const c = cfgImportacao(db), s = assinatura(cabecalho), chave = normalizar(marca) + '|' + normalizar(modelo);
  if (!normalizar(marca) || !normalizar(modelo)) throw new Error('Diga a marca e o modelo (ex.: XAG, P100) para salvar as colunas.');
  const limpo = {}; Object.keys(colunas || {}).forEach((k) => { if (colunas[k] && SINONIMOS[k]) limpo[k] = colunas[k]; });
  if (!limpo.inicio && !limpo.data) throw new Error('Escolha a coluna da data (ou data e hora) do voo.');
  const m = { id: 'map-' + s, marca: String(marca).trim(), modelo: String(modelo).trim(), assinatura: s, cabecalho: (cabecalho || []).map(String), colunas: limpo,
    duracao: duracao || 'mm:ss', horarioArquivo: horarioArquivo === 'utc' ? 'utc' : 'local', confirmadoEm: (ctx && ctx.agora) || new Date().toISOString(), por: (ctx && ctx.quem) || '' };
  c.mapas = c.mapas.filter((x) => x.assinatura !== s && (normalizar(x.marca) + '|' + normalizar(x.modelo)) !== chave);
  c.mapas.unshift(m);
  return m;
}

// ---------------------------------------------------------------- tabela → voos
const LIGADO = /^(1|on|sim|s|true|ligado|yes|y|spray(ing)?)$/i;
// mapa: { colunas: {campo: 'Coluna'}, duracao, horarioArquivo }. Devolve { voos, modo: 'voos'|'pontos', avisos }
export function aplicarMapa(tabela, mapa) {
  const cab = tabela.cabecalho, col = {}, avisos = [];
  Object.keys(mapa.colunas || {}).forEach((k) => {
    const alvos = [].concat(mapa.colunas[k]).map(normalizar);
    const i = cab.findIndex((h) => alvos.includes(normalizar(h)));
    if (i >= 0) col[k] = i;
  });
  const v = (lin, k) => (col[k] == null ? '' : lin[col[k]]);
  const instante = (lin) => {
    let x = lerInstante(v(lin, 'inicio'));
    if ((!x || x.soData) && col.data != null) {
      const d = lerInstante(v(lin, 'data')), h = String(v(lin, 'hora') || (x && !x.soData ? '' : v(lin, 'inicio')) || '').trim();
      if (d && d.local) { const hm = h.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); x = { utc: null, local: d.local.slice(0, 11) + (hm ? `${p2(hm[1])}:${hm[2]}:${p2(hm[3] || 0)}` : '00:00:00') }; }
    }
    return x && !x.soData ? x : x;
  };
  const linhas = tabela.linhas.filter((l) => l.some((c) => !vazio(c)));
  const pontos = col.lat != null && col.lon != null;
  if (!pontos) {
    const voos = linhas.map((lin, idx) => {
      const ini = instante(lin), dur = lerDuracao(v(lin, 'duracao'), mapa.duracao);
      const fimTxt = v(lin, 'fim'); let fim = null;
      if (!vazio(fimTxt)) { const f = lerInstante(fimTxt); if (f && !f.soData) fim = f; else if (ini && /^\d{1,2}:\d{2}/.test(String(fimTxt).trim())) { const hm = String(fimTxt).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/); fim = ini.utc ? null : { utc: null, local: ini.local.slice(0, 11) + `${p2(hm[1])}:${hm[2]}:${p2(hm[3] || 0)}` }; } }
      return voo({ idx, ini, fim, duracaoMin: dur, drone: v(lin, 'drone'), serie: v(lin, 'serie'), piloto: v(lin, 'piloto'), bateria: v(lin, 'bateria'),
        areaHa: numero(v(lin, 'areaHa')), caldaL: numero(v(lin, 'caldaL')), largura: numero(v(lin, 'largura')), velocidade: numero(v(lin, 'velocidade')), altura: numero(v(lin, 'altura')), tarefa: v(lin, 'tarefa') });
    }).filter((x) => x.ini || x.drone || x.areaHa != null || x.caldaL != null);
    const sem = voos.filter((x) => !x.ini).length;
    if (sem) avisos.push(`${sem} voo(s) sem data e hora que eu entendesse: escolha a OS à mão.`);
    return { voos, modo: 'voos', avisos };
  }
  // arquivo de pontos (um ponto por linha): separa os voos por parada longa ou troca de drone
  const pts = linhas.map((lin) => ({ lin, t: instante(lin), lat: numero(v(lin, 'lat')), lon: numero(v(lin, 'lon')) }))
    .filter((p) => p.lat != null && p.lon != null && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && !(p.lat === 0 && p.lon === 0));
  if (!pts.length) return { voos: [], modo: 'pontos', avisos: ['Nenhuma coordenada válida nas colunas de latitude e longitude.'] };
  const ms = (p) => { if (!p.t) return null; return Date.parse(p.t.utc || p.t.local + 'Z'); };
  const grupos = []; let g = [];
  pts.forEach((p, i) => {
    const ant = pts[i - 1];
    const quebra = ant && ((ms(p) != null && ms(ant) != null && ms(p) - ms(ant) > INTERVALO_NOVO_VOO_MIN * 60e3) || (col.drone != null && String(v(p.lin, 'drone')) !== String(v(ant.lin, 'drone'))));
    if (quebra) { grupos.push(g); g = []; }
    g.push(p);
  });
  grupos.push(g);
  const voos = grupos.filter((x) => x.length >= 2).map((gr, idx) => {
    const lig = col.bico != null ? gr.filter((p) => LIGADO.test(String(v(p.lin, 'bico')).trim())) : gr;
    const usa = lig.length >= 2 ? lig : gr;
    const media = (k) => { const xs = gr.map((p) => numero(v(p.lin, k))).filter((x) => x != null); return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null; };
    const ini = gr[0].t, fim = gr[gr.length - 1].t, a = ms(gr[0]), b = ms(gr[gr.length - 1]);
    return voo({ idx, ini, fim, duracaoMin: a != null && b != null ? (b - a) / 60e3 : null, drone: v(gr[0].lin, 'drone'), serie: v(gr[0].lin, 'serie'), piloto: v(gr[0].lin, 'piloto'),
      bateria: v(gr[0].lin, 'bateria'), caldaL: numero(v(gr[gr.length - 1].lin, 'caldaL')), largura: media('largura'), velocidade: media('velocidade'), altura: media('altura'),
      linha: usa.map((p) => [p.lat, p.lon]), tarefa: v(gr[0].lin, 'tarefa'), bicoFiltrado: col.bico != null && lig.length >= 2 });
  });
  return { voos, modo: 'pontos', avisos };
}
function voo(o) {
  const s = (x) => (vazio(x) ? '' : String(x).trim());
  return { idx: o.idx, ini: o.ini || null, fim: o.fim || null, duracaoMin: o.duracaoMin == null || !isFinite(o.duracaoMin) ? null : Math.round(o.duracaoMin * 100) / 100,
    drone: s(o.drone), serie: s(o.serie), piloto: s(o.piloto), baterias: s(o.bateria) ? s(o.bateria).split(/[;,/]\s*/).filter(Boolean) : [],
    areaHa: o.areaHa ?? null, caldaL: o.caldaL ?? null, largura: o.largura ?? null, velocidade: o.velocidade ?? null, altura: o.altura == null ? null : Math.round(o.altura * 10) / 10,
    tarefa: s(o.tarefa), linha: o.linha || [], nome: s(o.nome), bicoFiltrado: !!o.bicoFiltrado };
}

// ---------------------------------------------------------------- leitura do arquivo
const copia = (b) => Uint8Array.prototype.slice.call(b).buffer; // Buffer do Node: slice() não copia
const extDe = (nome) => (String(nome || '').toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
/**
 * Lê o arquivo do drone. entrada: File/Blob/ArrayBuffer/Uint8Array/texto.
 * Devolve { arquivoHash, nome, ext, tipo, perfil, reconhecido, precisaMapa, tabela, mapa, voos, avisos, areas }.
 *   reconhecido=false → "não reconheci este arquivo": a tela oferece mandar como exemplo (guardarBruto).
 *   precisaMapa=true  → planilha sem perfil nem mapa salvo: o usuário confirma as colunas (salvarMapa) antes de gravar.
 */
export async function lerArquivoVoos(entrada, nome, db) {
  const bytes = await paraBytes(entrada), arquivoHash = await sha256(bytes), ext = extDe(nome || (entrada && entrada.name));
  const r = { arquivoHash, nome: String(nome || (entrada && entrada.name) || 'arquivo'), ext, tamanho: bytes.byteLength, tipo: '', perfil: null, reconhecido: false, precisaMapa: false,
    tabela: null, mapa: null, voos: [], avisos: [], areas: [] };
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  try {
    if (zip) {
      const nomes = Object.keys(await arquivosZip(copia(bytes), /\.(xml|kml|shp|dbf|geojson|json|csv)$/));
      if (nomes.includes('xl/workbook.xml')) { r.tipo = 'xlsx'; const abas = await lerXlsx(bytes); return deTabela(r, escolherAba(abas), db); }
      const kml = nomes.find((k) => /\.kml$/i.test(k));
      if (kml) { r.tipo = 'kmz'; const a = await arquivosZip(copia(bytes), /\.kml$/); return deKml(r, new TextDecoder().decode(a[kml])); }
      r.tipo = 'zip';
      const g = await lerZip(copia(bytes));
      return deLinhas(r, g.linhas.map((l) => ({ nome: l.nome, dados: {}, linha: l.linha })), g.areas);
    }
    const txt = new TextDecoder().decode(bytes).replace(/^﻿/, '');
    if (/<kml[\s>]/i.test(txt.slice(0, 2000)) || ext === 'kml') { r.tipo = 'kml'; return deKml(r, txt); }
    if (/^\s*[{[]/.test(txt) && (ext === 'geojson' || ext === 'json' || /"type"\s*:/.test(txt.slice(0, 500)))) { r.tipo = 'geojson'; return deGeojson(r, txt, db); }
    if (/[\x00-\x08\x0e-\x1f]/.test(txt.slice(0, 1000))) return naoReconhecido(r, 'Arquivo binário de um formato que eu ainda não leio.');
    r.tipo = 'csv';
    const linhas = lerCsvTabela(txt);
    return deTabela(r, { nome: '', linhas }, db);
  } catch (e) {
    return naoReconhecido(r, e && e.message ? e.message : 'Não consegui abrir o arquivo.');
  }
}
function naoReconhecido(r, motivo) { r.reconhecido = false; r.voos = []; r.avisos.push(motivo); return r; }
function escolherAba(abas) {
  const dji = abas.find((a) => /^flight\s*record$/i.test(a.nome.trim()));
  return dji || abas.find((a) => a.linhas.filter((l) => l.some((c) => !vazio(c))).length >= 2) || abas[0];
}
function deTabela(r, aba, db) {
  const linhas = aba.linhas || [];
  const ic = linhas.slice(0, 15).findIndex((l) => l.filter((c) => !vazio(c)).length >= 2);
  if (ic < 0) return naoReconhecido(r, 'Não achei o cabeçalho (a linha com os nomes das colunas).');
  const cabecalho = linhas[ic].map((c) => String(c == null ? '' : c).trim());
  r.tabela = { aba: aba.nome || '', cabecalho, linhas: linhas.slice(ic + 1) };
  const norm = cabecalho.map(normalizar);
  const p = PERFIS.find((x) => x.formato === 'tabela' && x.exige.every((h) => norm.includes(h)));
  const salvo = db && acharMapa(db, cabecalho);
  if (p) { r.perfil = { id: p.id, marca: p.marca, modelo: p.modelo, fonte: p.fonte }; r.mapa = { colunas: p.colunas, duracao: p.duracao, horarioArquivo: 'local', origem: 'perfil' }; }
  else if (salvo) { r.perfil = { id: salvo.id, marca: salvo.marca, modelo: salvo.modelo, fonte: `Colunas confirmadas por ${salvo.por || 'alguém da empresa'}.` }; r.mapa = { colunas: salvo.colunas, duracao: salvo.duracao, horarioArquivo: salvo.horarioArquivo, origem: 'salvo' }; }
  else { r.mapa = { colunas: sugerirMapa(cabecalho), duracao: 'mm:ss', horarioArquivo: 'local', origem: 'sugestao' }; r.precisaMapa = true; }
  const c = r.mapa.colunas;
  const util = (c.inicio || c.data) && (c.lat && c.lon || c.drone || c.areaHa || c.caldaL || c.duracao || c.piloto);
  if (!util && r.mapa.origem === 'sugestao') { r.reconhecido = false; r.avisos.push('Não reconheci as colunas deste arquivo. Escolha você qual coluna é o quê, ou mande o arquivo como exemplo.'); }
  else r.reconhecido = true;
  const a = aplicarMapa(r.tabela, r.mapa);
  r.voos = a.voos; r.modo = a.modo; r.avisos.push(...a.avisos);
  if (r.reconhecido && !r.voos.length) r.avisos.push('Li o arquivo, mas não achei nenhum voo nas linhas.');
  return r;
}
function deKml(r, txt) {
  const k = lerKmlVoos(txt);
  r.areas = k.areas;
  const p = PERFIS[1], dji = Object.values(p.atributos).flat().some((n) => k.chaves.includes(n));
  return deLinhas(r, k.voos, k.areas, dji ? p : null);
}
function deLinhas(r, lidos, areas, p) {
  r.areas = areas || r.areas;
  if (!lidos.length) return naoReconhecido(r, areas && areas.length ? 'Esse arquivo só tem o contorno de área, sem trajeto de voo. Para cadastrar talhão, use Fazendas.' : 'Não achei trajeto de voo neste arquivo.');
  const pf = p || PERFIS[2];
  r.perfil = { id: pf.id, marca: pf.marca, modelo: pf.modelo, fonte: pf.fonte };
  const at = (d, k) => { for (const n of (pf.atributos && pf.atributos[k]) || []) if (!vazio(d[n])) return d[n]; return ''; };
  r.voos = lidos.map((l, idx) => voo({ idx, nome: l.nome, ini: l.ini || null, fim: l.fim || null,
    duracaoMin: l.ini && l.fim && l.ini.utc && l.fim.utc ? (Date.parse(l.fim.utc) - Date.parse(l.ini.utc)) / 60e3 : null,
    drone: at(l.dados || {}, 'drone'), serie: at(l.dados || {}, 'serie'), piloto: at(l.dados || {}, 'piloto'), areaHa: numero(at(l.dados || {}, 'areaHa')), caldaL: numero(at(l.dados || {}, 'caldaL')),
    largura: numero(at(l.dados || {}, 'largura')), velocidade: numero(at(l.dados || {}, 'velocidade')), linha: l.linha }));
  r.reconhecido = true;
  if (r.voos.some((x) => !x.ini)) r.avisos.push('O arquivo não traz a hora do voo: o casamento com a OS é só pelo lugar. Confira a OS na prévia.');
  return r;
}
function deGeojson(r, txt, db) {
  const j = JSON.parse(txt);
  const feats = j.type === 'FeatureCollection' ? j.features || [] : j.type === 'Feature' ? [j] : [{ geometry: j, properties: {} }];
  const lidos = [];
  feats.forEach((f) => {
    const g = f.geometry || {}, pr = f.properties || {};
    const ls = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    const linha = ls.flat().filter((c) => Array.isArray(c) && isFinite(c[0]) && isFinite(c[1])).map((c) => [+c[1], +c[0]]);
    if (linha.length < 2) return;
    const cab = Object.keys(pr), m = (db && acharMapa(db, cab)) || { colunas: sugerirMapa(cab) };
    const pega = (k) => (m.colunas[k] ? pr[m.colunas[k]] : '');
    lidos.push({ nome: String(pr.name || pr.nome || ''), linha, ini: lerInstante(pega('inicio')), fim: lerInstante(pega('fim')),
      dados: { drone: pega('drone'), serie: pega('serie'), piloto: pega('piloto'), areaHa: pega('areaHa'), caldaL: pega('caldaL'), largura: pega('largura') } });
  });
  const pf = { ...PERFIS[2], atributos: { drone: ['drone'], serie: ['serie'], piloto: ['piloto'], areaHa: ['areaHa'], caldaL: ['caldaL'], largura: ['largura'], velocidade: [] } };
  return deLinhas(r, lidos, [], pf);
}

// ---------------------------------------------------------------- repetido
// chave do voo: drone + início. Sem início: arquivo + posição.
export function chaveVoo(lido, arquivoHash) {
  const quem = normalizar(lido.serie || lido.drone);
  const ini = lido.ini && (lido.ini.utc || lido.ini.local);
  return ini ? `${quem}|${ini}` : `${arquivoHash}:${lido.idx}`;
}
export function todosVoos(db) {
  const out = [];
  (db.aplicacoes || []).forEach((a) => (a.voos || []).forEach((v) => out.push({ a, v })));
  return out;
}
// arquivo já importado? Devolve o registro da importação anterior (ou um resumo montado dos voos) ou null.
export function arquivoRepetido(db, arquivoHash) {
  const c = cfgImportacao(db), reg = c.arquivos.find((x) => x.hash === arquivoHash);
  if (reg) return reg;
  const vs = todosVoos(db).filter((x) => x.v.arquivoHash === arquivoHash);
  return vs.length ? { hash: arquivoHash, nome: vs[0].v.arquivo || '', em: (vs[0].v.importe && vs[0].v.importe.em) || '', voos: vs.length } : null;
}
// marca em cada voo lido se ele já existe no banco (mesmo arquivo ou mesmo drone + início)
export function marcarRepetidos(db, lido) {
  const chaves = new Set(todosVoos(db).map((x) => x.v.importe && x.v.importe.chave).filter(Boolean));
  lido.voos.forEach((v) => { v.chave = chaveVoo(v, lido.arquivoHash); v.repetido = chaves.has(v.chave); });
  return lido.voos.filter((v) => v.repetido).length;
}

// ---------------------------------------------------------------- casamento com OS / talhão
const acha = (db, k, id) => (db[k] || []).find((x) => x && x.id === id);
const minDe = (hm) => { const m = String(hm || '').match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
// drone do banco que bate com o nome ou a série do arquivo
export function acharDrone(db, lido) {
  const s = normalizar(lido.serie), n = normalizar(lido.drone);
  if (!s && !n) return null;
  return (db.drones || []).find((d) => (s && (normalizar(d.serie) === s || normalizar(d.sisant) === s)) || (n && (normalizar(d.nome) === n || normalizar(d.serie) === n))) || null;
}
// baterias do banco cujo número de série bate com o "Battery SN" do arquivo (as que não estão cadastradas ficam só no importe)
export function acharBaterias(db, lido) {
  const ss = (lido.baterias || []).map(normalizar).filter(Boolean);
  return ss.map((s) => (db.baterias || []).find((b) => b && (normalizar(b.serie) === s || normalizar(b.id) === s))).filter(Boolean);
}
export function acharPiloto(db, nome) {
  const n = normalizar(nome); if (!n) return null;
  const ps = db.pessoas || [];
  return ps.find((p) => normalizar(p.nome) === n) || ps.find((p) => normalizar(p.nome).startsWith(n + ' ') || n.startsWith(normalizar(p.nome) + ' ')) || null;
}
/**
 * Candidatos de OS/aplicação para um voo lido, do mais provável ao menos.
 * [{ aplicacaoId, ordemId, talhaoId, fuso, dia, hm, fracao, horario: 'bate'|'mesmo-dia'|'outro-dia'|null, drone: bool, confianca: 'alta'|'media'|'baixa', motivo }]
 * Alta = ≥ 80% do trajeto dentro do talhão E horário (no fuso da fazenda) dentro da janela da aplicação.
 */
export function casar(lido, db, opcoes) {
  const o = opcoes || {}, dr = acharDrone(db, lido), out = [];
  for (const a of db.aplicacoes || []) {
    if (!a || a.status === 'cancelada') continue;
    const t = acha(db, 'talhoes', a.talhaoId), g = geomDe(t);
    const fuso = fusoValido(a.fuso) ? a.fuso : fusoDaAplicacao(db, a);
    const q = instanteEm(lido.ini, fuso, o.horarioArquivo);
    let horario = null;
    if (q && a.dia) {
      if (q.dia !== a.dia) horario = 'outro-dia';
      else {
        const ini = minDe(a.ini), fim = minDe(a.fim), m = minDe(q.hm);
        const de = ini == null ? 0 : ini - FOLGA_HORARIO_H * 60, ate = fim != null && fim > (ini || 0) ? fim + FOLGA_HORARIO_H * 60 : ini == null ? 1440 : ini + 14 * 60;
        horario = m >= de && m <= ate ? 'bate' : 'mesmo-dia';
      }
    }
    const fracao = lido.linha && lido.linha.length && g ? fracaoDentro(lido.linha, g) : null;
    const droneBate = !!(dr && ((a.drones || []).includes(dr.id) || (a.voos || []).some((v) => v.droneId === dr.id)));
    let nota = 0;
    nota += horario === 'bate' ? 3 : horario === 'mesmo-dia' ? 1.5 : horario === 'outro-dia' ? -5 : 0;
    nota += fracao == null ? 0 : fracao >= FRACAO_MINIMA ? 4 : fracao >= 0.5 ? 1 : -4;
    nota += droneBate ? 1 : 0;
    if (nota <= 0) continue;
    const lugarOk = fracao != null && fracao >= FRACAO_MINIMA;
    let confianca = 'baixa';
    if (lugarOk && horario === 'bate') confianca = 'alta';
    else if ((lugarOk && (horario == null || horario === 'mesmo-dia')) || (horario === 'bate' && fracao == null && droneBate) || (horario === 'bate' && fracao != null && fracao >= 0.5)) confianca = 'media';
    const pct = fracao == null ? null : Math.round(fracao * 100);
    const partes = [];
    if (pct != null) partes.push(`${pct}% do trajeto dentro do talhão`); else partes.push('arquivo sem trajeto');
    partes.push(horario === 'bate' ? `horário ${q.hm} no dia marcado` : horario === 'mesmo-dia' ? `mesmo dia, mas às ${q.hm}, fora do horário marcado` : horario === 'outro-dia' ? `voo em ${q.dia.split('-').reverse().join('/')}, aplicação em ${a.dia.split('-').reverse().join('/')}` : 'sem horário no arquivo');
    if (droneBate) partes.push('drone escalado nessa aplicação');
    out.push({ aplicacaoId: a.id, ordemId: a.ordemId || null, talhaoId: a.talhaoId || null, fuso, dia: q ? q.dia : null, hm: q ? q.hm : null, fracao, horario, drone: droneBate, confianca, nota, motivo: partes.join(' · ') });
  }
  out.sort((x, y) => y.nota - x.nota);
  return out;
}
// talhões onde o voo caiu (para quando não há aplicação marcada): [{ talhaoId, fracao }]
export function talhoesDoVoo(lido, db) {
  if (!lido.linha || lido.linha.length < 2) return [];
  return (db.talhoes || []).map((t) => ({ talhaoId: t.id, fracao: fracaoDentro(lido.linha, geomDe(t)) })).filter((x) => x.fracao >= 0.5).sort((a, b) => b.fracao - a.fracao);
}
// escolha automática: só quando o primeiro é "alta" e não há outro "alta" empatado
export function escolhaAutomatica(cands) {
  if (!cands.length || cands[0].confianca !== 'alta') return null;
  if (cands[1] && cands[1].confianca === 'alta' && cands[1].nota === cands[0].nota) return null;
  return cands[0];
}

// ---------------------------------------------------------------- gravar
const hmDe = (lido, fuso, ha) => { const q = instanteEm(lido, fuso, ha); return q ? q.hm : ''; };
/**
 * Grava os voos escolhidos na prévia. Puro: mexe só no db recebido.
 * itens: [{ lido, aplicacaoId, confianca?, fracao?, droneId?, pilotoId? }]
 * ctx: { quem, agora (ISO), arquivo: { hash, nome, perfil, tipo }, horarioArquivo, novoId: () => 'v…', bruto?: {caminho, guardado} }
 * Devolve { gravados: [{ aplicacaoId, vooId, linhaCompleta }], pulados: [{ lido, motivo }] }.
 * linhaCompleta: o trajeto inteiro, para a tela mandar a window.hersaFila.guardarTrajeto (o estado pode ficar com o simplificado).
 */
export function gravar(db, itens, ctx) {
  const c = cfgImportacao(db), agora = ctx.agora || new Date().toISOString(), quem = ctx.quem || '';
  const novoId = ctx.novoId || (() => 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  const chaves = new Set(todosVoos(db).map((x) => x.v.importe && x.v.importe.chave).filter(Boolean));
  const gravados = [], pulados = [], aps = new Set();
  for (const it of itens || []) {
    const l = it.lido, a = acha(db, 'aplicacoes', it.aplicacaoId);
    const chave = l.chave || chaveVoo(l, ctx.arquivo.hash);
    if (chaves.has(chave)) { pulados.push({ lido: l, motivo: 'voo já importado antes' }); continue; }
    if (!a) { pulados.push({ lido: l, motivo: 'sem OS escolhida' }); continue; }
    const fuso = fusoValido(a.fuso) ? a.fuso : fusoDaAplicacao(db, a);
    const dr = it.droneId !== undefined ? acha(db, 'drones', it.droneId) : acharDrone(db, l);
    const pi = it.pilotoId !== undefined ? acha(db, 'pessoas', it.pilotoId) : acharPiloto(db, l.piloto);
    const ini = hmDe(l.ini, fuso, ctx.horarioArquivo);
    let fim = hmDe(l.fim, fuso, ctx.horarioArquivo);
    if (!fim && ini && l.duracaoMin != null) { const m = minDe(ini) + Math.round(l.duracaoMin); fim = `${p2(Math.floor(m / 60) % 24)}:${p2(m % 60)}`; }
    const bats = acharBaterias(db, l);
    const completa = l.linha || [];
    let linha = completa, simplificada = false;
    if (linha.length > LIMITE_PONTOS_ESTADO) { let tol = 0.5; while (linha.length > LIMITE_PONTOS_ESTADO && tol < 200) { linha = simplificar(completa, tol); tol *= 2; } simplificada = true; }
    const v = { id: novoId(), droneId: dr ? dr.id : null, pilotoId: pi ? pi.id : null, ini, fim,
      minutos: l.duracaoMin != null ? Math.max(1, Math.round(l.duracaoMin)) : (ini && fim ? Math.max(1, minDe(fim) - minDe(ini)) : null),
      // P8 (frota): baterias casadas pelo número de série; cada bateria do arquivo é um ciclo de carga gasto neste voo
      bateriaIds: [...new Set(bats.map((b) => b.id))], ciclosUsados: (l.baterias || []).length || null,
      caldaL: l.caldaL, largura: l.largura || null, altura: l.altura, linha, areaHa: linha.length > 1 ? null : l.areaHa,
      origem: 'importado', arquivo: ctx.arquivo.nome || '', arquivoHash: ctx.arquivo.hash,
      importe: { chave, idx: l.idx, perfil: (ctx.arquivo.perfil && ctx.arquivo.perfil.id) || '', em: agora, por: quem, confianca: it.confianca || 'manual', fracao: it.fracao == null ? null : Math.round(it.fracao * 1000) / 1000,
        inicioArquivo: l.ini ? (l.ini.utc || l.ini.local) : null, fuso, dados: { drone: l.drone, serie: l.serie, piloto: l.piloto, baterias: l.baterias, areaHa: l.areaHa, tarefa: l.tarefa, velocidade: l.velocidade } },
      edicoes: [] };
    if (simplificada) { v.linhaSimplificada = true; v.pontosArquivo = completa.length; }
    if (ctx.bruto && ctx.bruto.caminho) v.bruto = { caminho: ctx.bruto.caminho, guardado: !!ctx.bruto.guardado };
    (a.voos = a.voos || []).push(v);
    if (a.status === 'agendada') { a.status = 'andamento'; if (!a.ini && ini) a.ini = ini; }
    if (a.lacre) (a.correcoes = a.correcoes || []).push({ em: agora, quem, campo: 'voo importado', de: '—', para: `${(dr && dr.nome) || l.drone || 'drone'} ${ini || ''}`.trim(), motivo: 'voo do arquivo do drone incluído depois do lacre' });
    chaves.add(chave); aps.add(a.id);
    gravados.push({ aplicacaoId: a.id, vooId: v.id, linhaCompleta: completa });
  }
  if (gravados.length || pulados.length) {
    c.arquivos = c.arquivos.filter((x) => x.hash !== ctx.arquivo.hash);
    c.arquivos.unshift({ hash: ctx.arquivo.hash, nome: ctx.arquivo.nome || '', em: agora, por: quem, perfil: (ctx.arquivo.perfil && ctx.arquivo.perfil.modelo) || '', tipo: ctx.arquivo.tipo || '',
      voos: gravados.length, pulados: pulados.length, aplicacoes: [...aps] });
    c.arquivos = c.arquivos.slice(0, 300);
  }
  if (gravados.length) {
    db.log = db.log || [];
    db.log.unshift({ em: agora, quem, acao: `importou ${gravados.length} voo(s) de ${ctx.arquivo.nome || 'arquivo do drone'}` });
    db.log = db.log.slice(0, 200);
  }
  return { gravados, pulados };
}

// ---------------------------------------------------------------- editar depois de importado
export const EDITAVEIS = { droneId: 'drone', pilotoId: 'piloto', ini: 'início', fim: 'fim', minutos: 'minutos de voo', caldaL: 'calda (L)', largura: 'largura da faixa (m)', altura: 'altura (m)', areaHa: 'área (ha)', aplicacaoId: 'OS / aplicação' };
/**
 * Muda campos de um voo e registra a edição (voo.edicoes, db.log e, se a aplicação já foi lacrada, a.correcoes).
 * mudancas: { campo: valor } só dos EDITAVEIS. ctx: { quem, agora, motivo, areaTalhao(t) }. Motivo é obrigatório depois do lacre.
 * Devolve { mudou: n, voo, aplicacaoId }.
 */
export function editarVoo(db, aplicacaoId, vooId, mudancas, ctx) {
  const o = ctx || {}, a = acha(db, 'aplicacoes', aplicacaoId);
  const v = a && (a.voos || []).find((x) => x.id === vooId);
  if (!v) throw new Error('Voo não encontrado.');
  const agora = o.agora || new Date().toISOString(), quem = o.quem || '', motivo = String(o.motivo || '').trim();
  const campos = {};
  Object.keys(mudancas || {}).forEach((k) => {
    if (!(k in EDITAVEIS)) return;
    let nv = mudancas[k];
    if (['minutos', 'caldaL', 'largura', 'altura', 'areaHa'].includes(k)) { nv = nv === '' || nv == null ? null : numero(nv); if (nv != null && nv < 0) throw new Error(`${EDITAVEIS[k]} não pode ser negativo.`); }
    if ((k === 'ini' || k === 'fim') && nv && !/^\d{2}:\d{2}$/.test(nv)) throw new Error(`Hora de ${EDITAVEIS[k]} inválida (use HH:MM).`);
    const antes = k === 'aplicacaoId' ? a.id : v[k] ?? null;
    if (String(antes ?? '') !== String(nv ?? '')) campos[k] = [antes, nv ?? null];
  });
  if (!Object.keys(campos).length) return { mudou: 0, voo: v, aplicacaoId: a.id };
  if (campos.droneId && campos.droneId[1] && !acha(db, 'drones', campos.droneId[1])) throw new Error('Drone não cadastrado.');
  if (campos.pilotoId && campos.pilotoId[1] && !acha(db, 'pessoas', campos.pilotoId[1])) throw new Error('Piloto não cadastrado.');
  const destino = campos.aplicacaoId ? acha(db, 'aplicacoes', campos.aplicacaoId[1]) : a;
  if (!destino) throw new Error('OS / aplicação de destino não encontrada.');
  if (campos.areaHa && campos.areaHa[1] != null) {
    const t = acha(db, 'talhoes', destino.talhaoId), at = t ? (o.areaTalhao ? o.areaTalhao(t) : (t.areaMedida || areaGeomHa(t))) : 0;
    if (at && campos.areaHa[1] > at * 1.2) throw new Error(`Área maior que o talhão (${String(Math.round(at * 10) / 10).replace('.', ',')} ha) mais 20%. Confira o número.`);
  }
  const lacradas = [a, destino].filter((x, i, l) => x.lacre && l.indexOf(x) === i);
  if (lacradas.length && !motivo) throw new Error('A aplicação já foi lacrada: escreva o motivo da correção.');
  Object.keys(campos).forEach((k) => { if (k !== 'aplicacaoId') v[k] = campos[k][1]; });
  if (campos.aplicacaoId) { a.voos = a.voos.filter((x) => x !== v); (destino.voos = destino.voos || []).push(v); if (destino.status === 'agendada') destino.status = 'andamento'; }
  (v.edicoes = v.edicoes || []).push({ em: agora, por: quem, motivo: motivo || null, campos });
  const nomeCampo = (k, x) => (k === 'droneId' ? ((acha(db, 'drones', x) || {}).nome || x || '—') : k === 'pilotoId' ? ((acha(db, 'pessoas', x) || {}).nome || x || '—') : x == null ? '—' : String(x));
  lacradas.forEach((ap) => Object.keys(campos).forEach((k) => (ap.correcoes = ap.correcoes || []).push({ em: agora, quem, campo: `voo ${v.ini || ''} · ${EDITAVEIS[k]}`.replace('  ', ' '), de: nomeCampo(k, campos[k][0]), para: nomeCampo(k, campos[k][1]), motivo })));
  db.log = db.log || [];
  db.log.unshift({ em: agora, quem, acao: `editou voo ${v.ini || ''} (${Object.keys(campos).map((k) => EDITAVEIS[k]).join(', ')})${motivo ? ': ' + motivo : ''}` });
  db.log = db.log.slice(0, 200);
  return { mudou: Object.keys(campos).length, voo: v, aplicacaoId: destino.id };
}

// ---------------------------------------------------------------- arquivo que não reconheci: mandar como exemplo
// O Storage só aceita alguns tipos. O que não for um deles vai dentro de um .zip (sem compressão).
export async function prepararExemplo(entrada, nome) {
  const bytes = await paraBytes(entrada), ext = extDe(nome);
  if (EXT_ACEITAS.includes(ext)) return { bytes, ext, tipo: ext };
  if (ext === 'geojson') return { bytes, ext: 'json', tipo: 'json' };
  return { bytes: zipUm(String(nome || 'arquivo').replace(/[^\w.-]+/g, '_') || 'arquivo', bytes), ext: 'zip', tipo: 'zip' };
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zipUm(nome, dados) {
  const n = new TextEncoder().encode(nome), crc = crc32(dados), L = 30 + n.length, C = 46 + n.length;
  const out = new Uint8Array(L + dados.length + C + 22), v = new DataView(out.buffer);
  v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint32(14, crc, true); v.setUint32(18, dados.length, true); v.setUint32(22, dados.length, true); v.setUint16(26, n.length, true);
  out.set(n, 30); out.set(dados, L);
  const c = L + dados.length;
  v.setUint32(c, 0x02014b50, true); v.setUint16(c + 4, 20, true); v.setUint16(c + 6, 20, true); v.setUint32(c + 16, crc, true); v.setUint32(c + 20, dados.length, true); v.setUint32(c + 24, dados.length, true); v.setUint16(c + 28, n.length, true);
  out.set(n, c + 46);
  const e = c + C; v.setUint32(e, 0x06054b50, true); v.setUint16(e + 8, 1, true); v.setUint16(e + 10, 1, true); v.setUint32(e + 12, C, true); v.setUint32(e + 16, c, true);
  return out;
}
export function registrarExemplo(db, { sha256: h, nome, caminho, guardado }, ctx) {
  const c = cfgImportacao(db);
  if (!c.exemplos.some((x) => x.sha256 === h)) c.exemplos.unshift({ sha256: h, nome: nome || '', caminho: caminho || '', guardado: !!guardado, em: (ctx && ctx.agora) || new Date().toISOString(), por: (ctx && ctx.quem) || '' });
  c.exemplos = c.exemplos.slice(0, 50);
  return c.exemplos[0];
}
