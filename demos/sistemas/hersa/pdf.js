// Hersa · motor de PDF: página A4 com a marca da empresa (logo, cor, nome e registros no cabeçalho), texto de verdade
// (pesquisável e copiável: fonte padrão do PDF, sem imagem de texto), tabelas que quebram página, mapa VETORIAL
// (talhão, trajeto e áreas sensíveis desenhados a partir das coordenadas, sem imagem de satélite) e QR desenhado em
// quadradinhos (não é imagem). Tudo é gerado no aparelho, sem rede: a biblioteca fica em vendor/.
//
// Biblioteca: jsPDF 4.2.1 (licença MIT, texto em vendor/jspdf-LICENCA-MIT.txt), arquivo vendor/jspdf.umd.min.js sem
// mudança (sha256 e6551fcdc32f09d6853b2c5126d18d01d9447e0da618a41a11ebeee0f6c20d54, igual ao pacote do npm).
// No navegador ela entra por <script> na primeira vez que um PDF é pedido (a CSP aceita script do próprio site).
// No Node (testes) passe a biblioteca com usarJsPDF(require('.../jspdf.umd.min.js')).
//
// Este arquivo não sabe nada de aplicação, OS ou MAPA: só desenha. Quem monta os documentos é relatorios.js.
import qrcode from '../base/qr.js';

let lib = null;
let carregando = null;
const URL_LIB = new URL('./vendor/jspdf.umd.min.js', import.meta.url).href;

export function usarJsPDF(x) { lib = x && (x.jsPDF || (x.default && x.default.jsPDF) || x); return lib; }
export async function carregarJsPDF() {
  if (lib) return lib;
  const g = globalThis.jspdf;
  if (g && g.jsPDF) return (lib = g.jsPDF);
  if (typeof document === 'undefined') throw new Error('jsPDF não carregado (no Node, chame usarJsPDF).');
  carregando = carregando || new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = URL_LIB; s.async = true;
    s.onload = () => (globalThis.jspdf && globalThis.jspdf.jsPDF ? ok(globalThis.jspdf.jsPDF) : falha(new Error('A biblioteca de PDF não abriu.')));
    s.onerror = () => { carregando = null; falha(new Error('Não achei a biblioteca de PDF neste aparelho. Abra o app uma vez com sinal para ele guardar os arquivos.')); };
    document.head.append(s);
  });
  lib = await carregando;
  return lib;
}

// ---------------------------------------------------------------- texto
// A fonte padrão do PDF (Helvetica) usa a tabela WinAnsi: acentos do português entram; o resto vira equivalente simples.
const TROCA = { '–': '-', '—': '-', '‒': '-', '−': '-', '‘': "'", '’': "'", '‚': ',', '“': '"', '”': '"', '„': '"', '…': '...', '•': '-', '→': '->', '←': '<-',
  '↔': '<->', '≥': '>=', '≤': '<=', '≈': '~', '≠': '<>', 'Δ': 'Delta ', 'µ': 'µ', ' ': ' ', ' ': ' ', ' ': ' ', '​': '', '™': '(TM)', '€': 'EUR', '✓': 'ok', '✔': 'ok', '✗': 'x', '⚠': '!' };
export function limpo(v) {
  const s = String(v == null ? '' : v).normalize('NFC');
  let o = '';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (TROCA[ch] !== undefined) o += TROCA[ch];
    else if (c === 9) o += ' ';
    else if (c === 10) o += '\n';
    else if (c < 32 || (c >= 127 && c < 160)) continue;
    else if (c <= 255) o += ch;
    else o += ch.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\xff]/g, '') || '?';
  }
  return o.replace(/Delta {2,}/g, 'Delta ');
}

// ---------------------------------------------------------------- cores
export function corHex(h, padrao) {
  const m = String(h || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return padrao ? corHex(padrao) : [30, 74, 44];
  const x = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
}
export const clarear = (rgb, t) => rgb.map((c) => Math.round(c + (255 - c) * t));
export const escurecer = (rgb, t) => rgb.map((c) => Math.round(c * (1 - t)));
const luz = (rgb) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]); };
export const contraste = (a, b) => { const x = luz(a), y = luz(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// cor da marca boa para título sobre papel branco: escurece até ter contraste de leitura (4,5:1)
export function corDeTexto(rgb) { let c = rgb, i = 0; while (contraste(c, [255, 255, 255]) < 4.5 && i++ < 20) c = escurecer(c, 0.12); return c; }

export const HERSA = { verde: '#1E4A2C', laranja: '#F07A1B' };
const TINTA = [28, 33, 30], CINZA = [96, 104, 99], LINHA = [208, 214, 208], FUNDO = [244, 246, 242];
const PT = 0.3528; // mm por ponto

// ---------------------------------------------------------------- documento
/**
 * novoDoc(o) -> D (desenhista). o = {
 *   titulo, subtitulo, marca: { nome, linhas: [texto], logo: dataURL png/jpeg, cor: '#hex' },
 *   rodape: { texto, codigo }, comprimir (padrão true), demo (faixa "demonstração"), propriedades: {subject, keywords}
 * }
 * D.secao(t) · D.paragrafo(t, o) · D.campos([[rótulo, valor]], {colunas}) · D.tabela({colunas, linhas}) · D.caixa(t, {tipo})
 * D.mapa({camadas, legenda, altura, nota}) · D.qr(texto, o) · D.espaco(mm) · D.precisa(mm) · D.bytes() · D.blob()
 */
export async function novoDoc(o) {
  o = o || {};
  const J = await carregarJsPDF();
  const doc = new J({ unit: 'mm', format: 'a4', orientation: o.paisagem ? 'landscape' : 'portrait', compress: o.comprimir !== false, putOnlyUsedFonts: true });
  const W = o.paisagem ? 297 : 210, H = o.paisagem ? 210 : 297, M = 14, LARG = W - 2 * M, TOPO_PAG = 26, FUNDO_PAG = H - 16;
  const marca = o.marca || {};
  const cor = corHex(marca.cor, HERSA.verde), corT = corDeTexto(cor);
  let y = M;
  let logo = null;
  if (marca.logo && /^data:image\/(png|jpe?g);base64,/i.test(marca.logo)) {
    try { const p = doc.getImageProperties(marca.logo); logo = { url: marca.logo, w: p.width, h: p.height, tipo: /png/i.test(marca.logo.slice(0, 22)) ? 'PNG' : 'JPEG' }; } catch (e) { logo = null; }
  }
  doc.setProperties({ title: limpo(o.titulo || 'Relatório'), subject: limpo((o.propriedades && o.propriedades.subject) || o.subtitulo || ''), author: limpo(marca.nome || ''),
    creator: 'Hersa (gerado no aparelho)', keywords: limpo((o.propriedades && o.propriedades.keywords) || '') });

  const fonte = (tam, estilo, c) => { doc.setFont('helvetica', estilo || 'normal'); doc.setFontSize(tam); doc.setTextColor(...(c || TINTA)); };
  const alturaLinha = (tam) => tam * PT * 1.32;
  const quebra = (txt, larg) => doc.splitTextToSize(limpo(txt), larg);

  function cabecalho(primeira) {
    doc.setFillColor(...cor); doc.rect(0, 0, W, 3.2, 'F');
    if (o.demo) { doc.setFillColor(255, 243, 205); doc.rect(0, 3.2, W, 5, 'F'); fonte(7.5, 'bold', [110, 72, 0]); doc.text(limpo('DEMONSTRAÇÃO · dados de exemplo, não é registro real'), W / 2, 6.6, { align: 'center' }); }
    const y0 = o.demo ? 12 : 9;
    if (!primeira) {
      fonte(8.5, 'bold', corT); doc.text(limpo(marca.nome || ''), M, y0 + 4);
      fonte(8.5, 'normal', CINZA); doc.text(limpo(o.titulo || ''), W - M, y0 + 4, { align: 'right' });
      doc.setDrawColor(...LINHA); doc.setLineWidth(0.25); doc.line(M, y0 + 7, W - M, y0 + 7);
      y = y0 + 12;
      return;
    }
    let x = M;
    if (logo) {
      const alt = 17, larg = Math.min(42, alt * logo.w / logo.h), a2 = larg * logo.h / logo.w;
      try { doc.addImage(logo.url, logo.tipo, M, y0 + (alt - a2) / 2, larg, a2); x = M + larg + 5; } catch (e) { x = M; }
    }
    fonte(15, 'bold', corT); const nome = quebra(marca.nome || '', 112 - (x - M)); doc.text(nome[0] || '', x, y0 + 6);
    fonte(8, 'normal', CINZA);
    (marca.linhas || []).filter(Boolean).slice(0, 3).forEach((l, i) => doc.text(quebra(l, 112 - (x - M))[0] || '', x, y0 + 10.6 + i * 3.7));
    fonte(13, 'bold', TINTA); const tt = quebra(o.titulo || '', 70); doc.text(tt, W - M, y0 + 6, { align: 'right' });
    fonte(8.5, 'normal', CINZA); if (o.subtitulo) doc.text(quebra(o.subtitulo, 70), W - M, y0 + 6 + tt.length * alturaLinha(13), { align: 'right' });
    const fimCab = y0 + 23;
    doc.setDrawColor(...cor); doc.setLineWidth(0.7); doc.line(M, fimCab, W - M, fimCab);
    y = fimCab + 6;
  }
  function novaPagina() { doc.addPage(); cabecalho(false); }
  function precisa(mm) { if (y + mm > FUNDO_PAG) { novaPagina(); return true; } return false; }
  cabecalho(true);

  const D = {
    doc, cor, corT, M, W, LARG, get y() { return y; }, set y(v) { y = v; }, limpo,
    precisa, novaPagina,
    espaco(mm) { y += mm == null ? 3 : mm; },
    secao(t, sub) {
      precisa(16);
      y += 2;
      fonte(11.5, 'bold', corT); doc.text(limpo(t), M, y);
      if (sub) { fonte(8, 'normal', CINZA); doc.text(limpo(sub), W - M, y, { align: 'right' }); }
      y += 1.8; doc.setDrawColor(...clarear(cor, 0.55)); doc.setLineWidth(0.35); doc.line(M, y, W - M, y);
      y += 4.6;
    },
    paragrafo(t, op) {
      op = op || {};
      const tam = op.tam || 9, larg = op.larg || LARG, x = op.x || M;
      fonte(tam, op.negrito ? 'bold' : op.italico ? 'italic' : 'normal', op.cor || TINTA);
      const linhas = quebra(t, larg), lh = alturaLinha(tam);
      for (const l of linhas) { if (precisa(lh)) fonte(tam, op.negrito ? 'bold' : op.italico ? 'italic' : 'normal', op.cor || TINTA); doc.text(l, x, y + tam * PT * 0.8); y += lh; }
      y += op.depois == null ? 1.5 : op.depois;
    },
    // rótulo pequeno em cima, valor embaixo, em colunas (ficha)
    campos(pares, op) {
      op = op || {};
      const col = op.colunas || 2, gap = 5, lc = (LARG - gap * (col - 1)) / col;
      const itens = (pares || []).filter((p) => p && p[0]);
      for (let i = 0; i < itens.length; i += col) {
        const grupo = itens.slice(i, i + col);
        fonte(9.2, 'normal');
        const alt = Math.max(...grupo.map(([, v]) => quebra(v == null || v === '' ? '—' : v, lc).length)) * alturaLinha(9.2) + 4.6;
        precisa(alt);
        grupo.forEach(([r, v, dest], k) => {
          const x = M + k * (lc + gap);
          fonte(7, 'bold', CINZA); doc.text(limpo(String(r).toUpperCase()), x, y + 2.4);
          fonte(9.2, dest ? 'bold' : 'normal', v == null || v === '' ? CINZA : TINTA);
          doc.text(quebra(v == null || v === '' ? '—' : v, lc), x, y + 6.2);
        });
        y += alt + 1.2;
      }
      y += 0.8;
    },
    // colunas: [{ titulo, larg (mm; a última pega o resto), alinhar: 'right'|'center' }]
    tabela(t) {
      const cols = t.colunas || [], tam = t.tam || 8.2, lh = alturaLinha(tam), pad = 1.6;
      let soma = 0; const larg = cols.map((c, i) => { const w = i === cols.length - 1 ? Math.max(12, LARG - soma) : c.larg || 25; soma += w; return w; });
      // palavra nunca quebra no meio ("exe cução"): se a maior palavra do título ou de uma célula não cabe, a coluna ganha
      // largura tirada das colunas com sobra (palavra comprida demais, como código, continua quebrando)
      {
        const maior = (txt, tamF, estilo) => { fonte(tamF, estilo); return Math.min(46, Math.max(0, ...String(limpo(txt)).split(/\s+/).map((p) => doc.getTextWidth(p)))); };
        const need = cols.map((c, i) => Math.max(maior(c.titulo, 7.3, 'bold'), ...(t.linhas || []).map((l) => { const cel = (l && l.celulas) || l; const v = cel[i]; return v == null || v === '' ? 0 : maior(v, tam, 'normal'); })) + 2 * pad + 0.4);
        let falta = 0; larg.forEach((w, i) => { if (need[i] > w) { falta += need[i] - w; larg[i] = need[i]; } });
        for (let volta = 0; falta > 0.01 && volta < 4; volta++) {
          const sobra = larg.map((w, i) => Math.max(0, w - need[i])), total = sobra.reduce((s, v) => s + v, 0);
          if (total <= 0.01) break;
          const tira = Math.min(falta, total); larg.forEach((w, i) => { larg[i] = w - tira * sobra[i] / total; }); falta -= tira;
        }
      }
      const cab = () => {
        fonte(7.3, 'bold', [255, 255, 255]);
        const linhasCab = cols.map((c, i) => quebra(c.titulo, larg[i] - 2 * pad));
        const alt = Math.max(...linhasCab.map((l) => l.length)) * alturaLinha(7.3) + 2 * pad;
        doc.setFillColor(...escurecer(cor, 0.05)); doc.rect(M, y, LARG, alt, 'F');
        let x = M; cols.forEach((c, i) => { const xa = c.alinhar === 'right' ? x + larg[i] - pad : c.alinhar === 'center' ? x + larg[i] / 2 : x + pad; doc.text(linhasCab[i], xa, y + pad + 7.3 * PT * 0.85, { align: c.alinhar || 'left' }); x += larg[i]; });
        y += alt;
      };
      precisa(16); cab();
      (t.linhas || []).forEach((l, n) => {
        const dest = l && l.destaque, cel = (l && l.celulas) || l;
        fonte(tam, 'normal');
        const partes = cols.map((c, i) => quebra(cel[i] == null || cel[i] === '' ? '—' : cel[i], larg[i] - 2 * pad));
        const alt = Math.max(...partes.map((p) => p.length)) * lh + 2 * pad;
        if (precisa(alt)) cab();
        if (dest) { doc.setFillColor(...(dest === 'alerta' ? [253, 231, 214] : dest === 'ok' ? [228, 241, 226] : FUNDO)); doc.rect(M, y, LARG, alt, 'F'); }
        else if (n % 2) { doc.setFillColor(...FUNDO); doc.rect(M, y, LARG, alt, 'F'); }
        let x = M;
        cols.forEach((c, i) => {
          fonte(tam, (c.negrito || (dest === 'alerta' && i === 0)) ? 'bold' : 'normal', cel[i] == null || cel[i] === '' ? CINZA : TINTA);
          const xa = c.alinhar === 'right' ? x + larg[i] - pad : c.alinhar === 'center' ? x + larg[i] / 2 : x + pad;
          doc.text(partes[i], xa, y + pad + tam * PT * 0.82, { align: c.alinhar || 'left' });
          x += larg[i];
        });
        doc.setDrawColor(...LINHA); doc.setLineWidth(0.15); doc.line(M, y + alt, W - M, y + alt);
        y += alt;
      });
      if (!(t.linhas || []).length) { fonte(8.5, 'italic', CINZA); precisa(7); doc.text(limpo(t.vazio || 'Nada registrado.'), M + pad, y + 4.5); y += 7; }
      y += 3;
    },
    // caixa de destaque. tipo: 'aviso' (laranja), 'ok' (verde), 'info' (cinza), 'grave' (vermelho)
    caixa(texto, op) {
      op = op || {};
      const T = { aviso: [[253, 236, 216], [184, 92, 8]], ok: [[230, 242, 226], [46, 110, 50]], grave: [[252, 226, 224], [170, 32, 24]], info: [FUNDO, CINZA] }[op.tipo || 'info'];
      const tam = op.tam || 8.6, lh = alturaLinha(tam);
      fonte(tam, 'normal');
      const titulo = op.titulo ? quebra(op.titulo, LARG - 10) : [], corpo = texto ? quebra(texto, LARG - 10) : [];
      const alt = (titulo.length + corpo.length) * lh + 6;
      precisa(alt);
      doc.setFillColor(...T[0]); doc.rect(M, y, LARG, alt, 'F'); doc.setFillColor(...T[1]); doc.rect(M, y, 1.4, alt, 'F');
      let yy = y + 3 + tam * PT * 0.82;
      if (titulo.length) { fonte(tam, 'bold', T[1]); doc.text(titulo, M + 5, yy); yy += titulo.length * lh; }
      if (corpo.length) { fonte(tam, 'normal', TINTA); doc.text(corpo, M + 5, yy); }
      y += alt + 3;
    },
    // QR com o texto (endereço). x, y, tam em mm; link: torna a área clicável no leitor de PDF
    qr(texto, op) {
      op = op || {};
      const q = qrcode(0, 'M'); q.addData(unescape(encodeURIComponent(String(texto))), 'Byte'); q.make();
      const n = q.getModuleCount(), tam = op.tam || 30, x0 = op.x == null ? M : op.x, y0 = op.y == null ? y : op.y, borda = 2, m = tam / (n + borda * 2);
      doc.setFillColor(255, 255, 255); doc.rect(x0, y0, tam, tam, 'F');
      doc.setFillColor(0, 0, 0);
      for (let r = 0; r < n; r++) {
        let c = 0;
        while (c < n) {
          if (!q.isDark(r, c)) { c++; continue; }
          let fim = c; while (fim + 1 < n && q.isDark(r, fim + 1)) fim++;
          doc.rect(x0 + (borda + c) * m, y0 + (borda + r) * m, (fim - c + 1) * m + 0.01, m + 0.01, 'F');
          c = fim + 1;
        }
      }
      if (op.link !== false && /^https?:\/\//.test(String(texto))) doc.link(x0, y0, tam, tam, { url: String(texto) });
      if (op.y == null) y += tam + 2;
      return { modulos: n };
    },
    /**
     * Mapa vetorial. camadas (desenhadas na ordem):
     *   { tipo: 'poligono', aneis: [[[lat, lon]...], buraco...], preencher: rgb|null, contorno: rgb, larg, tracejado }
     *   { tipo: 'linha', pts: [[lat, lon]...], cor, larg, tracejado }
     *   { tipo: 'ponto', pt: [lat, lon], cor, rotulo }
     *   { tipo: 'cota', de: [lat, lon], para: [lat, lon], rotulo }   (linha de distância com o texto no meio)
     * enquadrar: pontos que precisam caber (padrão: todos). legenda: [{ cor, texto, forma: 'area'|'linha'|'ponto' }]
     */
    mapa(m) {
      const alt = m.altura || 92, x0 = M, larg = LARG;
      precisa(alt + 16);
      const y0 = y;
      const todos = [];
      const junta = (pts) => (pts || []).forEach((p) => { if (Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])) todos.push(p); });
      (m.enquadrar || []).forEach((p) => junta([p]));
      if (!todos.length) (m.camadas || []).forEach((c) => { if (c.aneis) c.aneis.forEach(junta); if (c.pts) junta(c.pts); if (c.pt) junta([c.pt]); });
      doc.setFillColor(247, 248, 244); doc.setDrawColor(...LINHA); doc.setLineWidth(0.3); doc.rect(x0, y0, larg, alt, 'FD');
      if (!todos.length) { fonte(9, 'italic', CINZA); doc.text(limpo(m.vazio || 'Sem desenho do talhão.'), x0 + larg / 2, y0 + alt / 2, { align: 'center' }); y = y0 + alt + 4; return null; }
      // projeção local em metros (equiretangular, como geo.js)
      const lat0 = todos.reduce((s, p) => s + p[0], 0) / todos.length, lon0 = todos.reduce((s, p) => s + p[1], 0) / todos.length;
      const R = 6371008.8, k = Math.cos(lat0 * Math.PI / 180), mx = (p) => [(p[1] - lon0) * Math.PI / 180 * R * k, (p[0] - lat0) * Math.PI / 180 * R];
      const xy = todos.map(mx);
      let minx = Math.min(...xy.map((p) => p[0])), maxx = Math.max(...xy.map((p) => p[0])), miny = Math.min(...xy.map((p) => p[1])), maxy = Math.max(...xy.map((p) => p[1]));
      if (maxx - minx < 50) { minx -= 25; maxx += 25; } if (maxy - miny < 50) { miny -= 25; maxy += 25; }
      const pad = 7, esc = Math.min((larg - 2 * pad) / (maxx - minx), (alt - 2 * pad) / (maxy - miny)); // mm por metro
      const cx = x0 + larg / 2, cy = y0 + alt / 2, mxm = (minx + maxx) / 2, mym = (miny + maxy) / 2;
      const P = (p) => { const q = mx(p); return [cx + (q[0] - mxm) * esc, cy - (q[1] - mym) * esc]; };
      doc.saveGraphicsState();
      doc.rect(x0, y0, larg, alt, null); doc.clip(); doc.discardPath();
      const caminho = (pts, fechar) => { pts.forEach((p, i) => { const q = P(p); if (i) doc.lineTo(q[0], q[1]); else doc.moveTo(q[0], q[1]); }); if (fechar) doc.close(); };
      for (const c of m.camadas || []) {
        if (c.tipo === 'poligono') {
          const aneis = (c.aneis || []).filter((a) => Array.isArray(a) && a.length >= 3);
          if (!aneis.length) continue;
          doc.setLineWidth(c.larg || 0.5); doc.setDrawColor(...(c.contorno || TINTA)); doc.setLineDashPattern(c.tracejado ? [1.6, 1.1] : [], 0);
          if (c.preencher) doc.setFillColor(...c.preencher);
          aneis.forEach((a) => caminho(a, true));
          if (c.preencher && c.contorno !== null) doc.fillStrokeEvenOdd(); else if (c.preencher) doc.fillEvenOdd(); else doc.stroke();
        } else if (c.tipo === 'linha') {
          if (!c.pts || c.pts.length < 2) continue;
          doc.setLineWidth(c.larg || 0.35); doc.setDrawColor(...(c.cor || TINTA)); doc.setLineDashPattern(c.tracejado ? [1.2, 0.9] : [], 0);
          caminho(c.pts, false); doc.stroke();
        } else if (c.tipo === 'ponto' && c.pt) {
          const q = P(c.pt); doc.setLineDashPattern([], 0);
          doc.setFillColor(...(c.cor || TINTA)); doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.5); doc.circle(q[0], q[1], 1.6, 'FD');
        } else if (c.tipo === 'cota' && c.de && c.para) {
          const a = P(c.de), b = P(c.para); doc.setLineDashPattern([0.8, 0.8], 0); doc.setDrawColor(...(c.cor || [170, 32, 24])); doc.setLineWidth(0.3); doc.line(a[0], a[1], b[0], b[1]);
        }
      }
      doc.setLineDashPattern([], 0);
      // rótulos por cima de tudo
      for (const c of m.camadas || []) {
        let q = null;
        if (c.rotulo && c.tipo === 'ponto' && c.pt) q = P(c.pt);
        else if (c.rotulo && c.tipo === 'cota' && c.de && c.para) { const a = P(c.de), b = P(c.para); q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
        else if (c.rotulo && c.aneis && c.aneis[0] && c.aneis[0].length) { const pts = c.aneis[0].map(P); q = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]; }
        else if (c.rotulo && c.pts && c.pts.length) q = P(c.pts[Math.floor(c.pts.length / 2)]);
        if (!q) continue;
        fonte(6.8, 'bold', TINTA);
        const t = limpo(c.rotulo), w = doc.getTextWidth(t) + 2;
        const xx = Math.min(Math.max(q[0] + 2, x0 + 1), x0 + larg - w - 1), yy = Math.min(Math.max(q[1] - 1, y0 + 4), y0 + alt - 2);
        doc.setFillColor(255, 255, 255); doc.rect(xx - 0.4, yy - 2.6, w, 3.5, 'F'); doc.text(t, xx + 0.6, yy);
      }
      doc.restoreGraphicsState();
      // norte
      const nx = x0 + larg - 8, ny = y0 + 6;
      doc.setFillColor(...TINTA); doc.triangle(nx, ny, nx - 2, ny + 5, nx + 2, ny + 5, 'F'); fonte(7, 'bold', TINTA); doc.text('N', nx, ny + 8.6, { align: 'center' });
      // escala
      const alvo = (larg * 0.22) / esc, passos = [10, 20, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000];
      const metros = passos.reduce((b, p) => (p <= alvo ? p : b), passos[0]), wmm = metros * esc;
      const ex = x0 + 4, ey = y0 + alt - 4;
      doc.setFillColor(255, 255, 255); doc.rect(ex - 1.5, ey - 5, wmm + 18, 7, 'F');
      doc.setDrawColor(...TINTA); doc.setLineWidth(0.5); doc.line(ex, ey, ex + wmm, ey); doc.line(ex, ey - 1.2, ex, ey + 0.6); doc.line(ex + wmm, ey - 1.2, ex + wmm, ey + 0.6);
      fonte(6.8, 'normal', TINTA); doc.text(limpo(metros >= 1000 ? `${String(metros / 1000).replace('.', ',')} km` : `${metros} m`), ex + wmm + 2, ey + 0.6);
      y = y0 + alt + 2.5;
      // legenda
      if (m.legenda && m.legenda.length) {
        let x = M; fonte(7.4, 'normal', TINTA);
        m.legenda.forEach((l) => {
          const t = limpo(l.texto), w = doc.getTextWidth(t) + 9;
          if (x + w > W - M) { x = M; y += 4.4; }
          doc.setLineDashPattern(l.tracejado ? [1, 0.8] : [], 0);
          if (l.forma === 'linha') { doc.setDrawColor(...l.cor); doc.setLineWidth(0.8); doc.line(x, y + 1.4, x + 5, y + 1.4); }
          else if (l.forma === 'ponto') { doc.setFillColor(...l.cor); doc.circle(x + 2.5, y + 1.4, 1.3, 'F'); }
          else { doc.setFillColor(...(l.preencher || l.cor)); doc.setDrawColor(...l.cor); doc.setLineWidth(0.4); doc.rect(x, y, 5, 2.8, 'FD'); }
          doc.setLineDashPattern([], 0);
          fonte(7.4, 'normal', TINTA); doc.text(t, x + 6.5, y + 2.4); x += w + 3;
        });
        y += 5.5;
      }
      if (m.nota) { fonte(7, 'italic', CINZA); doc.text(quebra(m.nota, LARG), M, y + 1.5); y += quebra(m.nota, LARG).length * alturaLinha(7) + 2; }
      return { escala: esc, metros };
    },
    // finaliza: rodapé com página X de Y em todas as páginas
    finalizar() {
      if (D._fim) return;
      const n = doc.getNumberOfPages(), r = o.rodape || {};
      for (let i = 1; i <= n; i++) {
        doc.setPage(i);
        doc.setDrawColor(...LINHA); doc.setLineWidth(0.25); doc.line(M, H - 12, W - M, H - 12);
        fonte(7, 'normal', CINZA);
        doc.text(quebra(r.texto || '', LARG - 50).slice(0, 2), M, H - 8.4);
        if (r.codigo) { fonte(7, 'bold', TINTA); doc.text(limpo(r.codigo), W - M, H - 8.4, { align: 'right' }); }
        fonte(7, 'normal', CINZA); doc.text(limpo(`página ${i} de ${n}`), W - M, H - 5, { align: 'right' });
      }
      D._fim = true;
    },
    paginas: () => doc.getNumberOfPages(),
    bytes() { D.finalizar(); return new Uint8Array(doc.output('arraybuffer')); },
    blob() { D.finalizar(); return new Blob([doc.output('arraybuffer')], { type: 'application/pdf' }); },
  };
  return D;
}

// ---------------------------------------------------------------- leitura (testes e conferência)
// Texto que um leitor de PDF acha na busca: junta as strings dos operadores Tj/TJ de todas as páginas (descomprime se
// precisar, com a função `inflar` dada: no Node, zlib.inflateSync). Usado nos testes para provar que o texto é texto.
export function textoDoPdf(bytes, inflar) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const bin = latin1(u8), out = [];
  const re = /<<([\s\S]*?)>>\s*stream\r?\n/g; let m;
  while ((m = re.exec(bin))) {
    const ini = m.index + m[0].length, fim = bin.indexOf('endstream', ini);
    if (fim < 0) break;
    let corpo = u8.subarray(ini, fim);
    if (/FlateDecode/.test(m[1])) { if (!inflar) continue; try { corpo = inflar(corpo); } catch (e) { continue; } }
    else if (/\/Subtype\s*\/Image|DCTDecode/.test(m[1])) continue;
    const s = latin1(corpo);
    for (const t of s.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) out.push(desfazPdf(t[1]));
  }
  return out.join('\n');
}
const latin1 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return s; };
const desfazPdf = (s) => s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (x, c) => ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }[c] || String.fromCharCode(parseInt(c, 8))));
export const paginasDoPdf = (bytes) => (latin1(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).match(/\/Type\s*\/Page\b(?!s)/g) || []).length;

// ---------------------------------------------------------------- entregar o arquivo (navegador)
// Celular (toque) com Web Share de arquivo: abre o menu de compartilhar (o WhatsApp recebe o PDF de fato).
// Computador: baixa o arquivo. Devolve 'compartilhado' | 'baixado' | 'cancelado'.
export function podeCompartilhar(nome, tipo) {
  try {
    if (typeof navigator === 'undefined' || !navigator.canShare || typeof File === 'undefined') return false;
    const toque = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    return toque && navigator.canShare({ files: [new File([new Uint8Array(1)], nome || 'a.pdf', { type: tipo || 'application/pdf' })] });
  } catch (e) { return false; }
}
export function baixarArquivo(blob, nome) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 8000);
}
export async function entregar(blob, nome, o) {
  o = o || {};
  if (o.compartilhar && podeCompartilhar(nome, blob.type)) {
    try { await navigator.share({ files: [new File([blob], nome, { type: blob.type || 'application/pdf' })], title: o.titulo || nome, text: o.texto || '' }); return 'compartilhado'; }
    catch (e) { if (e && e.name === 'AbortError') return 'cancelado'; }
  }
  baixarArquivo(blob, nome);
  return 'baixado';
}
