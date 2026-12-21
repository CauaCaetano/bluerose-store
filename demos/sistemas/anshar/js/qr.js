// Anshar · QR Code sem biblioteca de fora (modo byte, correção M, versões 1 a 10: até 213 letras, sobra para um link).
// Segue a norma ISO/IEC 18004. Usado no certificado de dedetização para conferir o documento pelo celular.
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCOS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5]; // correção M por versão

const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
function divisor(g) { const r = new Array(g).fill(0); r[g - 1] = 1; let raiz = 1; for (let i = 0; i < g; i++) { for (let j = 0; j < g; j++) { r[j] = mul(r[j], raiz); if (j + 1 < g) r[j] ^= r[j + 1]; } raiz = mul(raiz, 2); } return r; }
function resto(dados, div) { const r = div.map(() => 0); for (const b of dados) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; }
const brutos = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
const capacidade = (v) => Math.floor(brutos(v) / 8) - ECC[v] * BLOCOS[v];
function alinhamentos(v, lado) { if (v === 1) return []; const n = Math.floor(v / 7) + 2, passo = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6]; for (let p = lado - 7; r.length < n; p -= passo) r.splice(1, 0, p); return r; }
const MASCARA = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];

// devolve a matriz (true = escuro), sem a margem
export function qrMatriz(texto) {
  const bytes = [...new TextEncoder().encode(String(texto))];
  let v = 1; while (v <= 10 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > capacidade(v) * 8) v++;
  if (v > 10) throw new Error('Texto grande demais para o QR.');
  const bits = [], poe = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  poe(4, 4); poe(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => poe(b, 8));
  const cap = capacidade(v) * 8; poe(0, Math.min(4, cap - bits.length)); poe(0, (8 - (bits.length % 8)) % 8);
  for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) poe(p, 8);
  const dados = []; for (let i = 0; i < bits.length; i += 8) dados.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  // blocos com correção de erro, intercalados
  const nb = BLOCOS[v], ne = ECC[v], tot = Math.floor(brutos(v) / 8), curtos = nb - (tot % nb), lc = Math.floor(tot / nb), div = divisor(ne), bl = [];
  for (let i = 0, k = 0; i < nb; i++) { const d = dados.slice(k, k + lc - ne + (i < curtos ? 0 : 1)); k += d.length; const e = resto(d, div); if (i < curtos) d.push(0); bl.push(d.concat(e)); }
  const final = []; for (let i = 0; i < bl[0].length; i++) bl.forEach((b, j) => { if (i !== lc - ne || j >= curtos) final.push(b[i]); });
  // desenho
  const L = v * 4 + 17, m = Array.from({ length: L }, () => new Array(L).fill(false)), f = Array.from({ length: L }, () => new Array(L).fill(false));
  const set = (x, y, d) => { m[y][x] = d; f[y][x] = true; };
  for (let i = 0; i < L; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [L - 4, 3], [3, L - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < L && y >= 0 && y < L) set(x, y, d !== 2 && d !== 4); }
  const al = alinhamentos(v, L), u = al.length - 1;
  al.forEach((ax, i) => al.forEach((ay, j) => { if ((i === 0 && j === 0) || (i === 0 && j === u) || (i === u && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const formato = (mask) => { const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((d << 10) | r) ^ 0x5412, bit = (i) => ((b >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(L - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) set(8, L - 15 + i, bit(i)); set(8, L - 8, true); };
  formato(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const d = ((b >>> i) & 1) !== 0, a = L - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, d); set(c, a, d); } }
  let k = 0; for (let dir = L - 1; dir >= 1; dir -= 2) { if (dir === 6) dir = 5; for (let vt = 0; vt < L; vt++) for (let j = 0; j < 2; j++) { const x = dir - j, sobe = ((dir + 1) & 2) === 0, y = sobe ? L - 1 - vt : vt; if (!f[y][x] && k < final.length * 8) { m[y][x] = ((final[k >>> 3] >>> (7 - (k & 7))) & 1) !== 0; k++; } } }
  // a máscara com menos penalidade (linhas iguais, quadrados 2x2 e equilíbrio entre claro e escuro)
  const aplica = (mk) => { for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) if (!f[y][x] && MASCARA[mk](x, y)) m[y][x] = !m[y][x]; };
  const nota = () => { let p = 0, esc = 0; for (let a = 0; a < L; a++) for (const lin of [(i) => m[a][i], (i) => m[i][a]]) { let run = 1; for (let i = 1; i <= L; i++) { if (i < L && lin(i) === lin(i - 1)) run++; else { if (run >= 5) p += run - 2; run = 1; } } }
    for (let y = 0; y < L - 1; y++) for (let x = 0; x < L - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
    m.forEach((l) => l.forEach((c) => { if (c) esc++; })); return p + Math.floor(Math.abs(esc * 20 - L * L * 10) / (L * L)) * 10; };
  let melhor = 0, menor = Infinity; for (let mk = 0; mk < 8; mk++) { aplica(mk); formato(mk); const n = nota(); if (n < menor) { menor = n; melhor = mk; } aplica(mk); }
  aplica(melhor); formato(melhor);
  return m;
}
// SVG pronto (com margem de 4), preto no branco, para tela e impressão
export function qrSVG(texto, rotulo = 'QR Code para conferir o documento') {
  const m = qrMatriz(texto), n = m.length + 8; let d = '';
  m.forEach((l, y) => l.forEach((c, x) => { if (c) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" role="img" aria-label="${rotulo.replace(/[<>&"]/g, '')}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
