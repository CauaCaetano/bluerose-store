// Hersa · mapa de satélite (Leaflet) e exportação da borda para o drone (KML e shapefile).
// As contas de área sensível (distância, faixa, vento) ficam em sensiveis.js; aqui só o desenho.
import { areaHa, centro, projetor } from './geo.js';
import { TIPOS, faixaDe, distancias } from './sensiveis.js';

// no Node (testes do shapefile) não há Leaflet: só as funções de desenho precisam dele
const L = typeof window !== 'undefined' ? window.L : undefined;
// o Leaflet monta o rótulo (tooltip) como HTML: nomes vindos de arquivos importados precisam ser escapados
const escH = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// trocar de tela rápido remove o mapa com um redesenho ainda na fila; sem contexto não há o que desenhar
if (L && L.Canvas && !L.Canvas.prototype._hersaSeguro) {
  const P = L.Canvas.prototype, limpa = P._clear, desenha = P._draw, refaz = P._redraw;
  P._clear = function () { if (this._ctx) limpa.call(this); };
  P._draw = function () { if (this._ctx) desenha.call(this); };
  P._redraw = function () { if (this._ctx && this._map) refaz.call(this); };
  P._hersaSeguro = true;
}
const COR = { talhao: '#F07A1B', borda: '#FFFFFF', perimetro: '#FFE9A8', alerta: '#FF3B30', ...Object.fromEntries(Object.entries(TIPOS).map(([k, v]) => [k, v.cor])) };
// compatibilidade: [rótulo, faixa]. A faixa não tem número de fábrica: quem define é a empresa (cfg.faixas).
export const TIPOS_SENSIVEIS = Object.fromEntries(Object.entries(TIPOS).map(([k, v]) => [k, [v.rotulo, null]]));

export function criarMapa(el, o) {
  o = o || {};
  const m = L.map(el, { zoomControl: true, attributionControl: true, scrollWheelZoom: o.rolar !== false, tap: true, preferCanvas: true });
  // imagem de satélite da Esri (World Imagery) com nomes por cima; sem internet o mapa fica cinza e as áreas continuam aparecendo
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagem: Esri, Maxar, Earthstar Geographics' }).addTo(m);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, opacity: 0.85 }).addTo(m);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(m);
  m.setView(o.centro || [-15.8, -47.9], o.zoom || 4);
  setTimeout(() => { if (m._loaded && el.isConnected) m.invalidateSize({ animate: false }); }, 60);
  return m;
}

export function talhaoNoMapa(m, t, o) {
  o = o || {};
  // talhão só com a área digitada (sem desenho): nada para pôr no mapa
  if (!t || !Array.isArray(t.pol) || t.pol.length < 3) return null;
  const g = L.polygon(t.pol, { color: o.cor || COR.borda, weight: o.peso || 2.5, dashArray: o.tracejado ? '6 5' : null, fillColor: o.preenche || COR.talhao, fillOpacity: o.opacidade == null ? 0.28 : o.opacidade }).addTo(m);
  if (o.rotulo !== false) g.bindTooltip(`${escH(t.nome)} · ${(Math.round(areaHa(t.pol) * 10) / 10).toLocaleString('pt-BR')} ha`, { permanent: !!o.fixo, direction: 'center', className: 'mapa-rotulo' });
  if (o.clique) g.on('click', () => o.clique(t));
  return g;
}
export function perimetroNoMapa(m, pol) { return pol && pol.length > 2 ? L.polygon(pol, { color: COR.perimetro, weight: 2, dashArray: '8 6', fill: false }).addTo(m) : null; }

// o = { cfg, alertas: Set de ids em alerta (contorno vermelho) }. A faixa só aparece quando a empresa definiu.
export function sensiveisNoMapa(m, lista, comFaixa, o) {
  o = o || {};
  const g = L.layerGroup().addTo(m), alertas = o.alertas || new Set();
  (lista || []).forEach((s) => {
    const cor = COR[s.tipo] || COR.outro, faixa = faixaDe(s, o.cfg), alerta = alertas.has(s.id), borda = alerta ? COR.alerta : cor;
    const rot = `${escH(s.nome)}${faixa ? ` · faixa ${faixa} m` : ''}${alerta ? ' · vento a favor' : ''}`;
    if (s.pol) L.polygon(s.pol, { color: borda, weight: alerta ? 3 : 1.5, fillColor: cor, fillOpacity: 0.25 }).bindTooltip(rot).addTo(g);
    if (s.linha) L.polyline(s.linha, { color: borda, weight: alerta ? 6 : 4, opacity: 0.9 }).bindTooltip(rot).addTo(g);
    if (s.ponto) {
      L.circleMarker(s.ponto, { radius: alerta ? 9 : 7, color: alerta ? COR.alerta : '#fff', weight: alerta ? 3 : 2, fillColor: cor, fillOpacity: 1 }).bindTooltip(rot).addTo(g);
      if (comFaixa && faixa) L.circle(s.ponto, { radius: faixa, color: borda, weight: alerta ? 2 : 1, dashArray: '4 4', fillOpacity: alerta ? 0.12 : 0.06 }).addTo(g);
    }
  });
  return g;
}
// seta do vento sobre o talhão: dir = de onde vem (graus); a seta aponta para onde a calda deriva
export function ventoNoMapa(m, pol, dir, rotulo) {
  if (!pol || pol.length < 3 || dir == null || !isFinite(+dir)) return null;
  const c = centro(pol), pr = projetor(c), para = ((+dir + 180) % 360) * Math.PI / 180, comp = 260;
  const v = [Math.sin(para), Math.cos(para)], ponta = [v[0] * comp, v[1] * comp], tras = [-v[0] * comp * 0.6, -v[1] * comp * 0.6];
  const asa = (ang) => { const a = para + Math.PI + ang; return [ponta[0] + Math.sin(a) * 70, ponta[1] + Math.cos(a) * 70]; };
  const g = L.layerGroup().addTo(m);
  L.polyline([pr.g(tras), pr.g(ponta)], { color: '#FFFFFF', weight: 5, opacity: 0.95 }).addTo(g);
  L.polyline([pr.g(asa(0.45)), pr.g(ponta), pr.g(asa(-0.45))], { color: '#FFFFFF', weight: 5, opacity: 0.95 }).addTo(g);
  if (rotulo) L.marker(pr.g(tras), { opacity: 0, interactive: false }).bindTooltip(escH(rotulo), { permanent: true, direction: 'top', className: 'mapa-rotulo' }).addTo(g);
  return g;
}

export function trajetosNoMapa(m, voos, cores) {
  const g = L.layerGroup().addTo(m);
  (voos || []).forEach((v, i) => { if (v.linha && v.linha.length > 1) L.polyline(v.linha, { color: (cores || ['#FFB066', '#FFD9A8', '#FF8A3D'])[i % 3], weight: 1.4, opacity: 0.95 }).addTo(g); });
  return g;
}
export function falhasNoMapa(m, falhas, lado) {
  const g = L.layerGroup().addTo(m), r = (lado || 8) / 2;
  (falhas || []).slice(0, 3000).forEach((p) => L.circle(p, { radius: r * 1.2, stroke: false, fillColor: '#E53935', fillOpacity: 0.55 }).addTo(g));
  return g;
}
export function enquadrar(m, pols, folga) {
  const pts = []; (pols || []).filter(Boolean).forEach((p) => { for (let i = 0; i < p.length; i++) pts.push(p[i]); });
  if (pts.length) m.fitBounds(L.latLngBounds(pts), { padding: [folga || 24, folga || 24], animate: false });
}

// desenhar uma área clicando nos cantos; devolve o polígono em aoFim(pol)
export function modoDesenho(m, aoMudar) {
  const pts = [], linha = L.polyline([], { color: '#F07A1B', weight: 3 }).addTo(m), marcas = L.layerGroup().addTo(m);
  let poly = null;
  const redesenha = () => {
    linha.setLatLngs(pts); marcas.clearLayers();
    pts.forEach((p, i) => L.circleMarker(p, { radius: i ? 5 : 7, color: '#fff', weight: 2, fillColor: '#F07A1B', fillOpacity: 1 }).addTo(marcas));
    if (poly) { m.removeLayer(poly); poly = null; }
    if (pts.length >= 3) poly = L.polygon(pts, { color: '#fff', weight: 2, fillColor: '#F07A1B', fillOpacity: 0.25 }).addTo(m);
    aoMudar(pts.slice());
  };
  const clique = (e) => { pts.push([+e.latlng.lat.toFixed(7), +e.latlng.lng.toFixed(7)]); redesenha(); };
  m.on('click', clique); m.getContainer().classList.add('desenhando');
  return {
    desfazer: () => { pts.pop(); redesenha(); },
    limpar: () => { pts.length = 0; redesenha(); },
    usar: (lista) => { pts.length = 0; lista.forEach((p) => pts.push(p)); redesenha(); },
    parar: () => { m.off('click', clique); m.getContainer().classList.remove('desenhando'); [linha, marcas, poly].forEach((x) => x && m.removeLayer(x)); },
    pontos: () => pts.slice(),
  };
}

// { s, d, faixa, perto, rumo } do mais perto ao mais longe (contas em sensiveis.js; faixa da empresa)
export function distanciasSensiveis(t, lista, cfg) { return distancias(t, lista, cfg); }

// ---------------------------------------------------------------- exportar para o drone e para o Google Earth
const escX = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
export function kml(itens, nome) {
  const pm = itens.map((t) => `<Placemark><name>${escX(t.nome)}</name><Style><LineStyle><color>ff1b7af0</color><width>2</width></LineStyle><PolyStyle><color>441b7af0</color></PolyStyle></Style><Polygon><outerBoundaryIs><LinearRing><coordinates>${t.pol.concat([t.pol[0]]).map((p) => `${p[1]},${p[0]},0`).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${escX(nome || 'Hersa')}</name>${pm}</Document></kml>`;
}
// shapefile (polígonos, WGS84) dentro de um .zip sem compressão: é o formato que o controle do DJI Agras lê pelo cartão SD
// caixa [xmin, ymin, xmax, ymax] em lon/lat, com laço (Math.min(...lista) estoura a pilha em lista grande)
function caixa(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i++) { const p = pts[i]; if (p[1] < x0) x0 = p[1]; if (p[1] > x1) x1 = p[1]; if (p[0] < y0) y0 = p[0]; if (p[0] > y1) y1 = p[0]; }
  return [x0, y0, x1, y1];
}
// no shapefile o contorno externo vai no sentido horário (x = lon, y = lat)
function horario(pol) {
  let s = 0; for (let i = 0; i < pol.length; i++) { const a = pol[i], b = pol[(i + 1) % pol.length]; s += a[1] * b[0] - b[1] * a[0]; }
  return s > 0 ? pol.slice().reverse() : pol; // área positiva = anti-horário
}
export function shapefileZip(itens, base) { return zipArquivos(shapefileArquivos(itens, base)); }
// os quatro arquivos do shapefile [[nome, bytes], ...] (o teste do CAR monta um .zip com várias camadas)
export function shapefileArquivos(itens, base) {
  const pols = itens.map((t) => { const p = horario(t.pol); return p.concat([p[0]]); });
  const recTam = pols.map((p) => 44 + 4 + p.length * 16);
  const shpLen = 100 + recTam.reduce((s, x) => s + 8 + x, 0), shxLen = 100 + pols.length * 8;
  const shp = new DataView(new ArrayBuffer(shpLen)), shx = new DataView(new ArrayBuffer(shxLen));
  const cxs = pols.map(caixa), bb = cxs.length ? [Math.min(...cxs.map((c) => c[0])), Math.min(...cxs.map((c) => c[1])), Math.max(...cxs.map((c) => c[2])), Math.max(...cxs.map((c) => c[3]))] : [0, 0, 0, 0];
  [shp, shx].forEach((v, k) => { v.setInt32(0, 9994); v.setInt32(24, (k ? shxLen : shpLen) / 2); v.setInt32(28, 1000, true); v.setInt32(32, 5, true); bb.forEach((x, i) => v.setFloat64(36 + i * 8, x, true)); });
  let o = 100;
  pols.forEach((p, i) => {
    shx.setInt32(100 + i * 8, o / 2); shx.setInt32(104 + i * 8, recTam[i] / 2);
    shp.setInt32(o, i + 1); shp.setInt32(o + 4, recTam[i] / 2); o += 8;
    const b = cxs[i];
    shp.setInt32(o, 5, true); b.forEach((x, k) => shp.setFloat64(o + 4 + k * 8, x, true)); shp.setInt32(o + 36, 1, true); shp.setInt32(o + 40, p.length, true); shp.setInt32(o + 44, 0, true);
    p.forEach((x, k) => { shp.setFloat64(o + 48 + k * 16, x[1], true); shp.setFloat64(o + 56 + k * 16, x[0], true); }); o += recTam[i];
  });
  // dbf com o nome e a área
  const campos = [['NOME', 'C', 40], ['AREA_HA', 'N', 12]], rl = 1 + campos.reduce((s, c) => s + c[2], 0), hl = 32 + campos.length * 32 + 1;
  const dbf = new Uint8Array(hl + rl * itens.length + 1), dv = new DataView(dbf.buffer), d = new Date();
  dbf[0] = 3; dbf[1] = d.getFullYear() - 1900; dbf[2] = d.getMonth() + 1; dbf[3] = d.getDate(); dv.setUint32(4, itens.length, true); dv.setUint16(8, hl, true); dv.setUint16(10, rl, true);
  campos.forEach((c, i) => { const p = 32 + i * 32; [...c[0]].forEach((ch, k) => { dbf[p + k] = ch.charCodeAt(0); }); dbf[p + 11] = c[1].charCodeAt(0); dbf[p + 16] = c[2]; if (c[1] === 'N') dbf[p + 17] = 2; });
  dbf[hl - 1] = 0x0d;
  const enc = (s, n, dir) => { s = String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, n); s = dir ? s.padStart(n) : s.padEnd(n); return [...s].map((c) => c.charCodeAt(0) & 0xff); };
  itens.forEach((t, i) => { let p = hl + i * rl; dbf[p++] = 0x20; enc(t.nome, 40).forEach((b) => { dbf[p++] = b; }); enc(areaHa(t.pol).toFixed(2), 12, true).forEach((b) => { dbf[p++] = b; }); });
  dbf[dbf.length - 1] = 0x1a;
  const prj = new TextEncoder().encode('GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]');
  return [[base + '.shp', new Uint8Array(shp.buffer)], [base + '.shx', new Uint8Array(shx.buffer)], [base + '.dbf', dbf], [base + '.prj', prj]];
}
function crc32(u8) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < u8.length; n++) { c = (crc ^ u8[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
export function zipArquivos(arqs) {
  const partes = [], central = []; let off = 0;
  arqs.forEach(([nome, dados]) => {
    const nb = new TextEncoder().encode(nome), crc = crc32(dados), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, crc, true); h.setUint32(18, dados.length, true); h.setUint32(22, dados.length, true); h.setUint16(26, nb.length, true);
    partes.push(new Uint8Array(h.buffer), nb, dados);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true); c.setUint32(20, dados.length, true); c.setUint32(24, dados.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nb); off += 30 + nb.length + dados.length;
  });
  const tamC = central.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, arqs.length, true); e.setUint16(10, arqs.length, true); e.setUint32(12, tamC, true); e.setUint32(16, off, true);
  return new Blob([...partes, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
// procura um lugar (cidade, fazenda, endereço) no OpenStreetMap; devolve { lat, lon, nome, caixa } ou null. Sem internet: null, sem barulho.
export async function buscarLugar(q) {
  q = String(q || '').trim(); if (!q || typeof fetch !== 'function') return null;
  try {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null, t = ctl && setTimeout(() => ctl.abort(), 7000);
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=pt-BR&q=${encodeURIComponent(q)}`, ctl ? { signal: ctl.signal } : {});
    if (t) clearTimeout(t); if (!r.ok) return null;
    const j = await r.json(), x = Array.isArray(j) && j[0]; if (!x) return null;
    const lat = +x.lat, lon = +x.lon, bb = Array.isArray(x.boundingbox) ? x.boundingbox.map(Number) : null;
    if (!isFinite(lat) || !isFinite(lon)) return null;
    return { lat, lon, nome: x.display_name || q, caixa: bb && bb.every(isFinite) ? [[bb[0], bb[2]], [bb[1], bb[3]]] : null };
  } catch (e) { return null; }
}
export { centro };
