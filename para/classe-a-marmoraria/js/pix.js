import qrcode from './qrcode.js';
const limpo = (s, n) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, ' ').replace(/ +/g, ' ').trim().toUpperCase().slice(0, n);
const campo = (id, v) => id + String(v.length).padStart(2, '0') + v;
function crc(s) { let c = 0xffff; for (const x of s) { c ^= x.charCodeAt(0) << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1; } return (c & 0xffff).toString(16).toUpperCase().padStart(4, '0'); }
/** Código Pix copia e cola (padrão do Banco Central), com o valor certo. */
export function pixCodigo({ chave, nome, cidade }, centavos, txid) {
  const s = campo('00', '01') + campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', chave)) + campo('52', '0000') + campo('53', '986') + campo('54', (centavos / 100).toFixed(2))
    + campo('58', 'BR') + campo('59', limpo(nome, 25) || 'LOJA') + campo('60', limpo(cidade, 15) || 'BRASIL') + campo('62', campo('05', limpo(txid, 25).replace(/ /g, '') || '***')) + '6304';
  return s + crc(s);
}
export function qr(texto) {
  const q = qrcode(0, 'M'); q.addData(texto); q.make(); const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`;
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', `0 0 ${n + 6} ${n + 6}`); s.setAttribute('class', 'qr'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'QR code do Pix');
  s.innerHTML = `<path fill="#fff" d="M0 0h${n + 6}v${n + 6}H0z"/><path d="${d}"/>`; return s;
}
