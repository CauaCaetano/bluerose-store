// Hersa · geometria do campo: área (também de multipolígono com buracos), centro, distância, cobertura do voo, fração do trajeto
// dentro do talhão e leitura de KML, GeoJSON, CSV e shapefile (.zip do CAR, com várias glebas e buracos por registro).
// Coordenadas sempre como [lat, lon] em graus (WGS84/SIRGAS 2000, que no campo dão o mesmo resultado).

const R = 6371008.8; // raio médio da Terra em metros
const rad = (g) => g * Math.PI / 180;

// projeção local em metros em volta de um ponto de referência (equiretangular: erro desprezível no tamanho de uma fazenda)
export function projetor(ref) {
  const k = Math.cos(rad(ref[0]));
  return {
    m: (p) => [rad(p[1] - ref[1]) * R * k, rad(p[0] - ref[0]) * R],
    g: (x) => [ref[0] + (x[1] / R) * 180 / Math.PI, ref[1] + (x[0] / (R * k)) * 180 / Math.PI],
  };
}

export function centro(pol) {
  if (!pol || !pol.length) return null;
  let a = 0, b = 0; pol.forEach((p) => { a += p[0]; b += p[1]; });
  return [a / pol.length, b / pol.length];
}

// área em hectares (fórmula do laço sobre a projeção local)
export function areaHa(pol) {
  if (!pol || pol.length < 3) return 0;
  const pr = projetor(centro(pol)), q = pol.map(pr.m);
  let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(s) / 2 / 10000;
}

// ---- multipolígono (talhão com várias glebas e buracos). Formato do modelo: { tipo: 'MultiPolygon', coords: [ [contorno, buraco...], ... ] },
// cada anel em [lat, lon], aberto (sem repetir o primeiro ponto). geomDe(t) aceita talhão novo (t.geom) ou antigo (só t.pol).
export function geomDe(x) {
  if (!x) return null;
  if (x.tipo === 'MultiPolygon' && Array.isArray(x.coords)) return x;
  if (x.geom && Array.isArray(x.geom.coords) && x.geom.coords.length) return x.geom;
  const pol = Array.isArray(x) ? x : x.pol;
  return Array.isArray(pol) && pol.length >= 3 ? { tipo: 'MultiPolygon', coords: [[pol]] } : null;
}
// área em hectares: soma dos contornos menos os buracos, todos na mesma projeção local
export function areaGeomHa(g) {
  g = geomDe(g); if (!g) return 0;
  const todos = g.coords.flat().flat(); if (!todos.length) return 0;
  const pr = projetor(centro(todos));
  const anel = (r) => { const q = r.map(pr.m); let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
  let m2 = 0;
  g.coords.forEach((poli) => { (poli || []).forEach((r, i) => { if (r && r.length >= 3) m2 += i === 0 ? anel(r) : -anel(r); }); });
  return Math.max(0, m2) / 10000;
}
// o ponto está dentro de alguma gleba e fora dos buracos dela?
export function dentroGeom(p, g) {
  g = geomDe(g); if (!g) return false;
  const pr = projetor(centro(g.coords[0][0])), x = pr.m(p);
  return g.coords.some((poli) => poli && poli[0] && dentroXY(x, poli[0].map(pr.m)) && !poli.slice(1).some((h) => h && h.length >= 3 && dentroXY(x, h.map(pr.m))));
}
// fração (0 a 1) do comprimento do trajeto que fica dentro do talhão. Cada trecho é cortado em pedaços de até `passo` metros
// e conta o meio de cada pedaço. Trajeto de um ponto só: conta o ponto.
export function fracaoDentro(linha, g, passo) {
  g = geomDe(g); if (!g || !Array.isArray(linha) || !linha.length) return 0;
  const pr = projetor(centro(g.coords[0][0])), polis = g.coords.map((poli) => (poli || []).filter((r) => r && r.length >= 3).map((r) => r.map(pr.m)));
  const den = (x) => polis.some((poli) => poli.length && dentroXY(x, poli[0]) && !poli.slice(1).some((h) => dentroXY(x, h)));
  const q = linha.map(pr.m); passo = passo || 5;
  if (q.length === 1) return den(q[0]) ? 1 : 0;
  let tot = 0, in_ = 0;
  for (let i = 1; i < q.length; i++) {
    const a = q[i - 1], b = q[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L) continue;
    const n = Math.min(200, Math.max(1, Math.ceil(L / passo))), l = L / n;
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; tot += l; if (den([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])) in_ += l; }
  }
  return tot ? in_ / tot : (den(q[0]) ? 1 : 0);
}
// trajeto mais leve para o mapa (Douglas-Peucker em metros). Mantém o primeiro e o último ponto.
export function simplificar(linha, tolM) {
  if (!Array.isArray(linha) || linha.length < 3) return (linha || []).slice();
  const pr = projetor(linha[0]), q = linha.map(pr.m), manter = new Uint8Array(q.length); manter[0] = manter[q.length - 1] = 1;
  const pilha = [[0, q.length - 1]];
  while (pilha.length) {
    const [i, j] = pilha.pop(); let dm = 0, k = -1;
    for (let x = i + 1; x < j; x++) { const d = distSegXY(q[x], q[i], q[j]); if (d > dm) { dm = d; k = x; } }
    if (k > 0 && dm > tolM) { manter[k] = 1; pilha.push([i, k], [k, j]); }
  }
  return linha.filter((_, i) => manter[i]);
}

export function distM(a, b) {
  const d1 = rad(b[0] - a[0]), d2 = rad(b[1] - a[1]);
  const h = Math.sin(d1 / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(d2 / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function dentroXY(p, q) {
  let d = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const a = q[i], b = q[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) d = !d;
  }
  return d;
}
export function dentro(p, pol) { const pr = projetor(centro(pol)); return dentroXY(pr.m(p), pol.map(pr.m)); }

function distSegXY(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

// os segmentos ab e cd se cruzam (ou se tocam)?
function lado(a, b, c) { const v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); return Math.abs(v) < 1e-9 ? 0 : v > 0 ? 1 : -1; }
function noSeg(a, b, c) { return Math.min(a[0], b[0]) - 1e-9 <= c[0] && c[0] <= Math.max(a[0], b[0]) + 1e-9 && Math.min(a[1], b[1]) - 1e-9 <= c[1] && c[1] <= Math.max(a[1], b[1]) + 1e-9; }
function cruzaXY(a, b, c, d) {
  const o1 = lado(a, b, c), o2 = lado(a, b, d), o3 = lado(c, d, a), o4 = lado(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && noSeg(a, b, c)) || (o2 === 0 && noSeg(a, b, d)) || (o3 === 0 && noSeg(c, d, a)) || (o4 === 0 && noSeg(c, d, b));
}
// menor distância em metros de um ponto, de uma linha (rio) ou de um polígono (fechado = true) até o talhão.
// Se a linha ou o polígono cruza o talhão, ou se um está dentro do outro, a distância é zero.
export function distanciaAte(alvo, pol, fechado) {
  if (!alvo || !pol || pol.length < 3) return Infinity;
  const ref = centro(pol), pr = projetor(ref), q = pol.map(pr.m);
  const multi = Array.isArray(alvo[0]), pts = (multi ? alvo : [alvo]).map(pr.m);
  if (pts.some((p) => dentroXY(p, q))) return 0;
  const ladosT = q.map((p, i) => [p, q[(i + 1) % q.length]]);
  const segs = [];
  if (multi) { for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1], pts[i]]); if (fechado && pts.length > 2) segs.push([pts[pts.length - 1], pts[0]]); }
  for (const s of segs) for (const l of ladosT) if (cruzaXY(s[0], s[1], l[0], l[1])) return 0;
  if (fechado && pts.length > 2 && dentroXY(q[0], pts)) return 0; // o talhão está dentro da área sensível
  let min = Infinity;
  for (const p of pts) for (const l of ladosT) min = Math.min(min, distSegXY(p, l[0], l[1]));
  for (const p of q) for (const s of segs) min = Math.min(min, distSegXY(p, s[0], s[1]));
  return min;
}

// comprimento do trajeto em metros
export function comprimentoM(linha) { let s = 0; for (let i = 1; i < (linha || []).length; i++) s += distM(linha[i - 1], linha[i]); return s; }

// cobertura: quanto do talhão recebeu passada, numa grade de células (lado em metros)
// trajetos: [{ linha: [[lat,lon]...], largura: m }]. Devolve ha cobertos, ha sem passada, % e as células sem passada (para o mapa)
// `pol` pode ser um contorno simples [[lat,lon]...] ou uma geometria com várias glebas e buracos: { tipo:'MultiPolygon', coords } ou
// só o array coords ([[contorno, buraco...], ...]). Com geometria multi, só conta o que está nas glebas e fora dos buracos.
function formaMulti(x) {
  if (!x) return null;
  if (!Array.isArray(x)) return x.tipo === 'MultiPolygon' && Array.isArray(x.coords) && x.coords.length ? x.coords : null;
  if (!x.length || !Array.isArray(x[0]) || !Array.isArray(x[0][0])) return null; // contorno simples
  return typeof x[0][0][0] === 'number' ? [x] : x; // lista de anéis = uma gleba com buracos; senão já é coords
}
// hash simples (FNV-1a) de todos os vértices, para chave de cache: muda se qualquer ponto muda
export function hashGeom(x) {
  let h = 2166136261 >>> 0, n = 0;
  const volta = (v) => {
    if (Array.isArray(v)) { v.forEach(volta); h = Math.imul(h ^ 91, 16777619) >>> 0; return; }
    if (v && typeof v === 'object') { volta(v.coords || v.pol || null); return; }
    const s = String(v); n++;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    h = Math.imul(h ^ 44, 16777619) >>> 0;
  };
  volta(x);
  return h.toString(36) + '.' + n;
}
export function cobertura(pol, trajetos, lado) {
  const multi = formaMulti(pol);
  const aneis = multi ? multi.map((p) => (p || []).filter((r) => r && r.length >= 3)).filter((p) => p.length) : (pol && pol.length >= 3 ? [[pol]] : []);
  if (!aneis.length) return { total: 0, coberto: 0, falta: 0, pct: 0, falhas: [] };
  const ref = centro(aneis.flat(2)), pr = projetor(ref), qs = aneis.map((p) => p.map((r) => r.map(pr.m)));
  const dentroForma = (x) => qs.some((p) => dentroXY(x, p[0]) && !p.slice(1).some((h) => dentroXY(x, h)));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  qs.forEach((p) => p[0].forEach((pt) => { x0 = Math.min(x0, pt[0]); y0 = Math.min(y0, pt[1]); x1 = Math.max(x1, pt[0]); y1 = Math.max(y1, pt[1]); }));
  const area = (x1 - x0) * (y1 - y0);
  lado = lado || Math.max(4, Math.sqrt(area / 90000)); // até ~90 mil células
  const nx = Math.ceil((x1 - x0) / lado), ny = Math.ceil((y1 - y0) / lado);
  const dentroC = new Uint8Array(nx * ny), feito = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (dentroForma([x0 + (i + .5) * lado, y0 + (j + .5) * lado])) dentroC[j * nx + i] = 1;
  (trajetos || []).forEach((t) => {
    const l = (t.linha || []).map(pr.m), meia = (t.largura || 7) / 2;
    for (let s = 1; s < l.length; s++) {
      const a = l[s - 1], b = l[s];
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - meia - x0) / lado)), i1 = Math.min(nx - 1, Math.floor((Math.max(a[0], b[0]) + meia - x0) / lado));
      const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - meia - y0) / lado)), j1 = Math.min(ny - 1, Math.floor((Math.max(a[1], b[1]) + meia - y0) / lado));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * nx + i; if (!dentroC[k] || feito[k]) continue;
        if (distSegXY([x0 + (i + .5) * lado, y0 + (j + .5) * lado], a, b) <= meia) feito[k] = 1;
      }
    }
  });
  let n = 0, c = 0; const falhas = [];
  for (let k = 0; k < dentroC.length; k++) if (dentroC[k]) { n++; if (feito[k]) c++; else if (falhas.length < 4000) { const i = k % nx, j = (k - i) / nx; falhas.push(pr.g([x0 + (i + .5) * lado, y0 + (j + .5) * lado])); } }
  const cel = lado * lado / 10000, total = multi ? areaGeomHa({ tipo: 'MultiPolygon', coords: multi }) : areaHa(pol), pct = n ? c / n : 0;
  return { total, coberto: total * pct, falta: total * (1 - pct), pct: pct * 100, falhas, lado, cel };
}

// trajeto de exemplo (ida e volta em faixas paralelas) para a demonstração; pular = [ini, fim] em fração das faixas
export function faixasDemo(pol, largura, angulo, pular) {
  const ref = centro(pol), pr = projetor(ref), q = pol.map(pr.m), cs = Math.cos(rad(angulo || 0)), sn = Math.sin(rad(angulo || 0));
  const gira = (p) => [p[0] * cs - p[1] * sn, p[0] * sn + p[1] * cs], volta = (p) => [p[0] * cs + p[1] * sn, -p[0] * sn + p[1] * cs];
  const g = q.map(gira); let y0 = Infinity, y1 = -Infinity; g.forEach((p) => { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
  const linha = []; let n = 0, ida = true; const total = Math.floor((y1 - y0) / largura);
  for (let y = y0 + largura / 2; y < y1; y += largura, n++) {
    const xs = [];
    for (let i = 0; i < g.length; i++) { const a = g[i], b = g[(i + 1) % g.length]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
    if (xs.length < 2) continue; xs.sort((a, b) => a - b);
    const f = n / total; if (pular && f >= pular[0] && f <= pular[1]) continue;
    const p1 = volta([xs[0] + 1, y]), p2 = volta([xs[xs.length - 1] - 1, y]);
    (ida ? [p1, p2] : [p2, p1]).forEach((p) => linha.push(pr.g(p).map((v) => +v.toFixed(7)))); ida = !ida;
  }
  return linha;
}

// ---------------------------------------------------------------- leitura de arquivos
const MSG_UTM = 'Esse arquivo está em coordenadas UTM. O arquivo do CAR e o do Google Earth vêm em graus; se veio do topógrafo, peça em "coordenadas geográficas (SIRGAS 2000)".';
const MSG_ZIP_RUIM = 'Esse arquivo está incompleto ou corrompido. Baixe o .zip de novo e tente outra vez.';
const emGraus = (l) => l.every((c) => isFinite(c[0]) && isFinite(c[1]) && Math.abs(c[0]) <= 90 && Math.abs(c[1]) <= 180);
const nomeDe = (o, i) => String((o && (o.nome || o.name || o.NOME || o.Name || o.TALHAO || o.talhao || o.cod_imovel || o.COD_IMOVEL)) || `Área ${i + 1}`).trim();

function coordsKml(txt) {
  return String(txt || '').trim().replace(/\s*,\s*/g, ',').split(/\s+/).map((t) => t.split(',').map(Number)).filter((c) => c.length >= 2 && isFinite(c[0]) && isFinite(c[1])).map((c) => [c[1], c[0]]);
}
function abre(pol) { if (pol.length > 2) { const a = pol[0], b = pol[pol.length - 1]; if (a[0] === b[0] && a[1] === b[1]) pol = pol.slice(0, -1); } return pol; }

export function lerKml(texto) {
  const doc = new DOMParser().parseFromString(texto, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Esse arquivo KML não abriu. Exporte de novo pelo Google Earth ou pelo app do drone.');
  const areas = [], linhas = [];
  [...doc.getElementsByTagName('Placemark')].forEach((pm, i) => {
    const nome = (pm.getElementsByTagName('name')[0] || {}).textContent || `Área ${i + 1}`;
    [...pm.getElementsByTagName('Polygon')].forEach((pg) => {
      const ob = pg.getElementsByTagName('outerBoundaryIs')[0] || pg;
      const c = ob.getElementsByTagName('coordinates')[0];
      const pol = abre(coordsKml(c && c.textContent));
      const buracos = [...pg.getElementsByTagName('innerBoundaryIs')].map((ib) => { const ci = ib.getElementsByTagName('coordinates')[0]; return abre(coordsKml(ci && ci.textContent)); }).filter((r) => r.length >= 3);
      if (pol.length >= 3) areas.push(comGeom({ nome: nome.trim(), pol }, [[pol, ...buracos]]));
    });
    [...pm.getElementsByTagName('LineString')].forEach((ls) => { const c = ls.getElementsByTagName('coordinates')[0]; const l = coordsKml(c && c.textContent); if (l.length >= 2) linhas.push({ nome: nome.trim(), linha: l }); });
    // trajeto gravado (gx:Track): cada <gx:coord> é "lon lat alt"
    const tr = pm.getElementsByTagName('gx:coord');
    if (tr.length >= 2) linhas.push({ nome: nome.trim(), linha: [...tr].map((x) => x.textContent.trim().split(/\s+/).map(Number)).filter((c) => isFinite(c[0]) && isFinite(c[1])).map((c) => [c[1], c[0]]) });
  });
  return { areas, linhas };
}

export function lerGeojson(texto) {
  const j = JSON.parse(texto), areas = [], linhas = [];
  const feats = j.type === 'FeatureCollection' ? j.features : j.type === 'Feature' ? [j] : [{ type: 'Feature', geometry: j, properties: {} }];
  feats.forEach((f, i) => {
    const g = f.geometry || {}, nome = nomeDe(f.properties, i);
    const pols = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    pols.forEach((p, k) => {
      const aneis = (p || []).map((r) => abre((r || []).map((c) => [+c[1], +c[0]]))), pol = aneis[0] || [];
      if (pol.length >= 3) areas.push(comGeom({ nome: pols.length > 1 ? `${nome} (${k + 1})` : nome, pol }, [aneis.filter((r) => r.length >= 3)]));
    });
    if (g.type === 'LineString') linhas.push({ nome, linha: (g.coordinates || []).map((c) => [+c[1], +c[0]]) });
    if (g.type === 'MultiLineString') (g.coordinates || []).forEach((l) => linhas.push({ nome, linha: l.map((c) => [+c[1], +c[0]]) }));
  });
  if (areas.some((a) => !emGraus(a.geom.coords.flat(2))) || linhas.some((l) => !emGraus(l.linha))) throw new Error(MSG_UTM);
  return { areas, linhas };
}
// área lida de arquivo: pol = maior contorno (o que as telas e o mapa usam), geom = tudo (glebas e buracos), areaHa = área certa
function comGeom(a, coords) {
  a.geom = { tipo: 'MultiPolygon', coords };
  a.areaHa = areaGeomHa(a.geom);
  return a;
}

// CSV de trajeto: precisa de colunas de latitude e longitude (nomes como lat/latitude e lon/lng/longitude)
export function lerCsv(texto) {
  const ls = String(texto).split(/\r?\n/).filter((l) => l.trim()); if (ls.length < 3) throw new Error('O arquivo tem poucas linhas.');
  const sep = (ls[0].match(/;/g) || []).length > (ls[0].match(/,/g) || []).length ? ';' : ',';
  const cab = ls[0].split(sep).map((c) => c.trim().toLowerCase().replace(/["']/g, ''));
  const iLat = cab.findIndex((c) => /^(lat|latitude)/.test(c)), iLon = cab.findIndex((c) => /^(lon|lng|long|longitude)/.test(c));
  if (iLat < 0 || iLon < 0) throw new Error('Não achei as colunas de latitude e longitude no CSV.');
  const num = (v) => Number(String(v || '').replace(/["']/g, '').replace(sep === ';' ? ',' : /$^/, '.'));
  const linha = ls.slice(1).map((l) => l.split(sep)).map((c) => [num(c[iLat]), num(c[iLon])]).filter((c) => isFinite(c[0]) && isFinite(c[1]) && Math.abs(c[0]) <= 90 && Math.abs(c[1]) <= 180);
  if (linha.length < 2) throw new Error('As coordenadas do CSV não são válidas.');
  return { areas: [], linhas: [{ nome: 'Trajeto', linha }] };
}

// ---- .zip com shapefile (o CAR baixado na consulta pública vem assim)
const EXT_GEO = /\.(shp|dbf|prj|zip|kml|geojson|json)$/;
// abre um .zip e devolve { caminho: ArrayBuffer } dos arquivos cujo nome bate com `aceitar` (regex no nome em minúsculas).
// Usado também pelo importador de voos (KMZ e planilha .xlsx, que é um zip).
export async function arquivosZip(buf, aceitar) {
  try { return await unzip(buf, aceitar || /./); } catch (e) { if (e instanceof RangeError || e instanceof TypeError) throw new Error(MSG_ZIP_RUIM); throw e; }
}
async function unzip(buf, aceitar) {
  aceitar = aceitar || EXT_GEO;
  const v = new DataView(buf), u8 = new Uint8Array(buf), arq = {};
  let fim = -1; for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw new Error('Esse .zip não abriu.');
  const n = v.getUint16(fim + 10, true); let p = v.getUint32(fim + 16, true);
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const metodo = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true), ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const nome = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + ln)); p += 46 + ln + le + lc;
    const ini = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), dados = u8.subarray(ini, ini + tam);
    const base = nome.split('/').pop().toLowerCase();
    if (/(^|\/)__MACOSX\//i.test(nome) || base.startsWith('._')) continue; // lixo que o Mac põe no .zip
    if (!aceitar.test(base) && !aceitar.test(nome.toLowerCase())) continue;
    if (off + 30 > buf.byteLength || ini + tam > buf.byteLength) throw new Error(MSG_ZIP_RUIM);
    if (metodo === 0) arq[nome] = dados.slice().buffer;
    else if (metodo === 8) arq[nome] = await new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  }
  return arq;
}
function lerShp(buf) {
  if (!buf || buf.byteLength < 100) throw new Error(MSG_ZIP_RUIM);
  const v = new DataView(buf), pols = []; let p = 100;
  while (p + 12 <= buf.byteLength) {
    const tam = v.getInt32(p + 4) * 2, r = p + 8;
    if (tam < 4 || r + tam > buf.byteLength) throw new Error(MSG_ZIP_RUIM);
    const tipo = v.getInt32(r, true);
    if (tipo === 5 || tipo === 15 || tipo === 25) {
      if (tam < 44) throw new Error(MSG_ZIP_RUIM);
      const np = v.getInt32(r + 36, true), npt = v.getInt32(r + 40, true), partes = [];
      if (np < 0 || npt < 0 || 44 + np * 4 + npt * 16 > tam) throw new Error(MSG_ZIP_RUIM);
      for (let i = 0; i < np; i++) partes.push(v.getInt32(r + 44 + i * 4, true));
      const pts = []; const b = r + 44 + np * 4;
      for (let i = 0; i < npt; i++) pts.push([v.getFloat64(b + i * 16 + 8, true), v.getFloat64(b + i * 16, true)]);
      const aneis = partes.map((ini, i) => abre(pts.slice(ini, i + 1 < partes.length ? partes[i + 1] : npt))).filter((x) => x.length >= 3);
      pols.push(aneis.length ? agruparAneis(aneis) : null);
    } else pols.push(null);
    p = r + tam;
  }
  return pols;
}
// MC-19: um registro do shapefile pode ter várias glebas e buracos. A ordem dos pontos (horário = contorno) nem sempre
// vem certa, então decide pelo encaixe: anel dentro de um número par de anéis é contorno; dentro de ímpar é buraco do
// menor contorno que o contém. Devolve { pol: maior contorno, coords: [[contorno, buracos...], ...] }.
function agruparAneis(aneis) {
  const dentroAnel = (p, r) => dentroXY([p[1], p[0]], r.map((c) => [c[1], c[0]]));
  const area = aneis.map((r) => areaHa(r));
  const prof = aneis.map((r, i) => aneis.filter((o, j) => j !== i && area[j] >= area[i] && dentroAnel(r[0], o)).length);
  const polis = [], idx = new Map();
  aneis.forEach((r, i) => { if (prof[i] % 2 === 0) { idx.set(i, polis.length); polis.push([r]); } });
  aneis.forEach((r, i) => {
    if (prof[i] % 2 === 0) return;
    const donos = aneis.map((o, j) => j).filter((j) => idx.has(j) && j !== i && area[j] >= area[i] && dentroAnel(r[0], aneis[j])).sort((x, y) => area[x] - area[y]);
    if (donos.length) polis[idx.get(donos[0])].push(r); else polis.push([r]);
  });
  let maior = polis[0][0]; polis.forEach((p) => { if (areaHa(p[0]) > areaHa(maior)) maior = p[0]; });
  return { pol: maior, coords: polis };
}
function lerDbf(buf) {
  const v = new DataView(buf), n = v.getUint32(4, true), hl = v.getUint16(8, true), rl = v.getUint16(10, true), campos = [];
  // tenta UTF-8 (arquivo novo); se tiver byte que não é UTF-8 válido, é latin1 (arquivo antigo)
  const b = new Uint8Array(buf);
  let dec = new TextDecoder('latin1');
  try { new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(Math.min(hl, b.length))); dec = new TextDecoder('utf-8'); } catch (e) { /* fica latin1 */ }
  for (let p = 32; p < hl - 1 && v.getUint8(p) !== 0x0d; p += 32) campos.push({ nome: dec.decode(new Uint8Array(buf, p, 11)).replace(/\0.*$/, '').trim(), tam: v.getUint8(p + 16) });
  const regs = [];
  for (let i = 0; i < n; i++) { let o = hl + i * rl + 1; const r = {}; campos.forEach((c) => { r[c.nome] = dec.decode(new Uint8Array(buf, o, c.tam)).trim(); o += c.tam; }); regs.push(r); }
  return regs;
}
export async function lerZip(buf) {
  try { return await lerZip0(buf); } catch (e) { if (e instanceof RangeError || e instanceof TypeError) throw new Error(MSG_ZIP_RUIM); throw e; }
}
async function lerZip0(buf) {
  if (!buf || buf.byteLength < 22) throw new Error('Esse .zip não abriu.');
  const arq = await unzip(buf), nomes = Object.keys(arq), areas = [], linhas = [];
  for (const k of nomes.filter((x) => /\.kml$/i.test(x))) { const r = lerKml(new TextDecoder().decode(arq[k])); areas.push(...r.areas); linhas.push(...r.linhas); }
  for (const k of nomes.filter((x) => /\.(geo)?json$/i.test(x))) { const r = lerGeojson(new TextDecoder().decode(arq[k])); areas.push(...r.areas); linhas.push(...r.linhas); }
  for (const k of nomes.filter((x) => /\.zip$/i.test(x))) { const r = await lerZip(arq[k]); areas.push(...r.areas); linhas.push(...r.linhas); }
  for (const k of nomes.filter((x) => /\.shp$/i.test(x))) {
    const base = k.slice(0, -4), prj = nomes.find((x) => x.toLowerCase() === (base + '.prj').toLowerCase());
    const prjTxt = prj ? new TextDecoder().decode(arq[prj]) : '';
    if (/PROJCS/i.test(prjTxt)) throw new Error(MSG_UTM);
    const dbf = nomes.find((x) => x.toLowerCase() === (base + '.dbf').toLowerCase()), regs = dbf ? lerDbf(arq[dbf]) : [];
    const camada = base.split('/').pop();
    lerShp(arq[k]).forEach((g, i) => {
      if (!g || !g.pol || g.pol.length < 3) return;
      const ok = g.coords.flat(2).every((c) => Math.abs(c[0]) <= 90 && Math.abs(c[1]) <= 180); if (!ok) return;
      areas.push(comGeom({ nome: nomeDe(regs[i], i), pol: g.pol, camada, atributos: regs[i] || {} }, g.coords));
    });
  }
  if (!areas.length && !linhas.length) throw new Error('Não achei nenhuma área nesse .zip. Ele precisa ter um .shp (com .dbf) ou um .kml.');
  return { areas, linhas };
}

export async function lerArquivo(f) {
  const nome = (f.name || '').toLowerCase();
  if (nome.endsWith('.zip') || nome.endsWith('.kmz')) {
    const r = await lerZip(await f.arrayBuffer());
    if (nome.endsWith('.kmz') && !r.areas.length && !r.linhas.length) throw new Error('O KMZ não tinha áreas.');
    return r;
  }
  const txt = await f.text();
  if (nome.endsWith('.kml') || /<kml[\s>]/i.test(txt.slice(0, 400))) return lerKml(txt);
  if (nome.endsWith('.geojson') || nome.endsWith('.json')) return lerGeojson(txt);
  if (nome.endsWith('.csv') || nome.endsWith('.txt')) return lerCsv(txt);
  if (nome.endsWith('.shp')) throw new Error('Mande o .zip inteiro (o .shp sozinho vem sem o nome das áreas). Na consulta do CAR ele já vem em .zip.');
  throw new Error('Formato não reconhecido. Use KML, KMZ, .zip do CAR (shapefile), GeoJSON ou CSV com latitude e longitude.');
}

// ---------------------------------------------------------------- clima de aplicação
// Delta T = temperatura do ar menos a de bulbo úmido (fórmula de Stull, 2011). Faixa boa para pulverizar: 2 a 8 °C.
export function deltaT(t, ur) {
  const tw = t * Math.atan(0.151977 * Math.sqrt(ur + 8.313659)) + Math.atan(t + ur) - Math.atan(ur - 1.676331) + 0.00391838 * Math.pow(ur, 1.5) * Math.atan(0.023101 * ur) - 4.686035;
  return Math.round((t - tw) * 10) / 10;
}
export const rumo = (g) => ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(((g % 360) + 360) % 360 / 45) % 8];
