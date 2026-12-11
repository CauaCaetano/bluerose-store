// Quíron · ferramentas comuns: escape de texto, dinheiro, datas, ícones, janelas, avisos, CSV e zip.
// Regra do projeto: todo texto vindo do usuário passa por esc() antes de entrar em HTML.
export const esc = (s) => String(s ?? '').replace(/[&<>"'`]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' })[m]);
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const brl = (v) => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const brlCurto = (v) => 'R$ ' + Math.round(Number(v || 0)).toLocaleString('pt-BR');
export const num = (v) => { const n = Number(String(v ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
export const numIn = (v) => { const s = String(v ?? '').trim(); if (!s) return 0; const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return Number.isFinite(n) ? n : 0; };
export const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // data local AAAA-MM-DD
export const hojeISO = () => iso(new Date());
export const addDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const dia0 = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const dataBR = (s) => { if (!s) return ''; const d = new Date(String(s).length <= 10 ? s + 'T12:00:00' : s); return isNaN(d) ? '' : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
export const horaBR = (s) => { const d = new Date(s); return isNaN(d) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const dataHoraBR = (s) => `${dataBR(s)} ${horaBR(s)}`;
export const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const mesAbrev = (d) => ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'][d.getMonth()];
export const idade = (nasc) => {
  if (!nasc) return '';
  const n = new Date(nasc + 'T12:00:00'), h = new Date(); let m = (h.getFullYear() - n.getFullYear()) * 12 + h.getMonth() - n.getMonth(); if (h.getDate() < n.getDate()) m--;
  if (m < 1) return 'recém-nascido'; if (m < 24) return `${m} ${m === 1 ? 'mês' : 'meses'}`; const a = Math.floor(m / 12); return `${a} ${a === 1 ? 'ano' : 'anos'}`;
};
export const soDigitos = (s) => String(s || '').replace(/\D/g, '');
export const foneBR = (s) => { const d = soDigitos(s); if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; return s || ''; };
export const normal = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const PORTE = { pequeno: 'Pequeno', medio: 'Médio', grande: 'Grande', gigante: 'Gigante' };
export const PELAGEM = { curta: 'Curta', media: 'Média', longa: 'Longa', encaracolada: 'Encaracolada' };
export const ESPECIE = { cao: 'Cão', gato: 'Gato', outro: 'Outro' };
export const duracaoTxt = (min) => { min = Math.round(min || 0); const h = Math.floor(min / 60), m = min % 60; return h ? `${h}h${m ? pad(m) : ''}` : `${m} min`; };

// ---------------------------------------------------------------- ícones (traços simples, herdam a cor)
const P = {
  casa: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>', agenda: '<rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M8 2v4M16 2v4M3 10h18"/>',
  pata: '<circle cx="5.5" cy="11" r="2"/><circle cx="9.5" cy="6" r="2"/><circle cx="14.5" cy="6" r="2"/><circle cx="18.5" cy="11" r="2"/><path d="M12 12c-3 0-6 3.2-6 5.6C6 20 8 20.5 12 19.3c4 1.2 6 .7 6-1.7C18 15.200 15 12 12 12z"/>',
  pessoas: '<circle cx="9" cy="8" r="3.5"/><path d="M2.500 20c0-3.600 2.900-6 6.500-6s6.500 2.400 6.500 6"/><path d="M16 4.500a3.500 3.500 0 010 7M18 14.500c2.200.700 3.500 2.600 3.500 5.500"/>',
  tesoura: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.500 8l11 11M8.500 16L20 5"/>', carrinho: '<circle cx="9" cy="20" r="1.500"/><circle cx="18" cy="20" r="1.500"/><path d="M2 3h3l2.600 12.500a1 1 0 001 .800h9.300a1 1 0 001-.800L21 8H6"/>',
  moedas: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.700 3.600 3 8 3s8-1.300 8-3V6M4 12v6c0 1.700 3.600 3 8 3s8-1.300 8-3v-6"/>', grafico: '<path d="M5 21V10M12 21V3M19 21v-8"/>',
  engrenagem: '<circle cx="12" cy="12" r="3.200"/><path d="M19.400 15a1.700 1.700 0 00.300 1.800l.1.100a2 2 0 11-2.800 2.800l-.1-.1a1.700 1.700 0 00-1.800-.3 1.700 1.700 0 00-1 1.500V21a2 2 0 11-4 0v-.1a1.700 1.700 0 00-1.100-1.500 1.700 1.700 0 00-1.800.3l-.1.100a2 2 0 11-2.800-2.800l.1-.1a1.700 1.700 0 00.3-1.800 1.700 1.700 0 00-1.500-1H3a2 2 0 110-4h.1a1.700 1.700 0 001.500-1.100 1.700 1.700 0 00-.3-1.800l-.1-.1a2 2 0 112.800-2.800l.1.100a1.700 1.700 0 001.800.3H9a1.700 1.700 0 001-1.500V3a2 2 0 114 0v.1a1.700 1.700 0 001 1.500 1.700 1.700 0 001.800-.3l.1-.1a2 2 0 112.800 2.800l-.1.100a1.700 1.700 0 00-.3 1.800V9a1.700 1.700 0 001.500 1H21a2 2 0 110 4h-.1a1.700 1.700 0 00-1.500 1z"/>',
  esteto: '<path d="M6 3v6a4 4 0 008 0V3M6 3H4.500M14 3h1.500"/><path d="M10 13v2a5 5 0 0010 0v-1"/><circle cx="20" cy="12" r="2"/>', busca: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.500-3.500"/>',
  sino: '<path d="M6 8a6 6 0 0112 0c0 7 3 8 3 8H3s3-1 3-8zM10 20a2 2 0 004 0"/>', mais: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', seta: '<path d="M5 12h14M13 6l6 6-6 6"/>', setaE: '<path d="M19 12H5M11 6l-6 6 6 6"/>', chevD: '<path d="M6 9l6 6 6-6"/>', chevE: '<path d="M15 6l-6 6 6 6"/>', chevR: '<path d="M9 6l6 6-6 6"/>',
  zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', link: '<path d="M10 14a4.500 4.500 0 006.400 0l3-3a4.500 4.500 0 00-6.400-6.400l-1 1"/><path d="M14 10a4.500 4.500 0 00-6.400 0l-3 3a4.500 4.500 0 006.400 6.400l1-1"/>',
  relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', alerta: '<path d="M12 3L2 20h20z"/><path d="M12 10v5M12 18v.1"/>', caixa: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  lapis: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.500 6.500l4 4"/>', lixo: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', seringa: '<path d="M18 2l4 4M20 4l-3 3M15 5l4 4-9 9H6v-4zM3 21l3-3M10 10l2 2"/>',
  receita: '<path d="M6 3v8M6 3h4a3 3 0 010 6H6M9 9l7 10M16 12l5 6M21 12l-5 6"/>', arquivo: '<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h8"/>', baixar: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  subir: '<path d="M12 17V5M7 10l5-5 5 5M4 20h16"/>', zap2: '<path d="M7 2h10v20L12 18 7 22z"/>', whats: '<path d="M3 21l1.700-5A9 9 0 118 19.300z"/><path d="M9 9c0 3 3 6 6 6l1.500-1.500-2-1-1 .8c-1-.4-2-1.400-2.400-2.400l.8-1-1-2z"/>',
  enviar: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>', cartao: '<rect x="2" y="5" width="20" height="14" rx="2.500"/><path d="M2 10h20"/>', loja: '<path d="M3 9l1.500-5h15L21 9M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0M5 12v8h14v-8"/>',
  fone: '<path d="M4 14v-2a8 8 0 0116 0v2M4 14a2 2 0 002 2h1v-5H6a2 2 0 00-2 2zM20 14a2 2 0 01-2 2h-1v-5h1a2 2 0 012 2zM17 18c0 1.700-2 3-5 3"/>', copiar: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 00-2-2H5a2 2 0 00-2 2v9a2 2 0 002 2h3"/>',
  cloud: '<path d="M7 18a4.500 4.500 0 01-.5-9A6 6 0 0118 10a4 4 0 010 8z"/>', coracao: '<path d="M12 21s-8-5.500-8-11a4.500 4.500 0 018-2.800A4.500 4.500 0 0120 10c0 5.500-8 11-8 11z"/>', troca: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>', mais3: '<circle cx="12" cy="5" r="1.300"/><circle cx="12" cy="12" r="1.300"/><circle cx="12" cy="19" r="1.300"/>',
  i: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500v.1"/>', balanca: '<path d="M12 3v18M5 21h14M5 7h14M5 7l-3 7a3 3 0 006 0zM19 7l-3 7a3 3 0 006 0z"/>', tag: '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.500" cy="7.500" r="1.200"/>',
  cadeado: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', sair: '<path d="M15 4h4a1 1 0 011 1v14a1 1 0 01-1 1h-4M10 8l-4 4 4 4M6 12h11"/>', imprimir: '<path d="M7 9V3h10v6M6 18H4a1 1 0 01-1-1v-6a2 2 0 012-2h14a2 2 0 012 2v6a1 1 0 01-1 1h-2"/><rect x="7" y="14" width="10" height="7"/>',
};
export const ico = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || P.i}</svg>`;

Object.assign(P, {
  cachorro: '<path d="M7.500 6.500C5.500 5 3.500 6.500 3.500 10c0 2 1 3.500 2.500 3.500"/><path d="M16.500 6.500c2-1.500 4 0 4 3.500 0 2-1 3.500-2.500 3.500"/><path d="M7.500 6.500C9 5.500 15 5.500 16.500 6.500l1.500 7c0 4-3 6.500-6 6.500s-6-2.500-6-6.500z"/><circle cx="9.600" cy="11" r=".7" fill="currentColor"/><circle cx="14.400" cy="11" r=".7" fill="currentColor"/><path d="M10.500 14.800h3l-1.500 1.700z" fill="currentColor"/><path d="M12 16.500v1.200M10.400 18c1 .8 2.200.8 3.200 0"/>',
  gato: '<path d="M5 4l.5 7c0 5.500 3 9 6.500 9s6.500-3.500 6.500-9L19 4l-4 3.500c-1.500-.5-4.500-.5-6 0z"/><circle cx="9.600" cy="12" r=".7" fill="currentColor"/><circle cx="14.400" cy="12" r=".7" fill="currentColor"/><path d="M11 14.600h2l-1 1.200z" fill="currentColor"/><path d="M2.800 12.500h3.500M3 15.500l3.200-1M17.700 12.500h3.500M17.800 14.500l3.200 1"/>',
  camera: '<path d="M3 8a2 2 0 012-2h2l1.500-2h7L17 6h2a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><circle cx="12" cy="13" r="3.500"/>',
  clipe: '<path d="M21 11.500l-8.500 8.500a5 5 0 01-7-7L14 4.500a3.500 3.500 0 015 5L10.500 18a2 2 0 01-3-3L15 7.500"/>',
  frasco: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 001.800 3h10.400a2 2 0 001.800-3l-5-9V3"/><path d="M7.500 15h9"/>',
  cama: '<path d="M3 18V6M3 14h18v4M21 14v-2a3 3 0 00-3-3h-7v5"/><circle cx="7" cy="11" r="1.800"/>',
  termo: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  estetoscopio: '<path d="M6 3v6a4 4 0 008 0V3M10 13v2a5 5 0 0010 0v-1"/><circle cx="20" cy="12" r="2"/>',
  relogio2: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  fila: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  ajuda: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 114 2c-1 .8-1.500 1.200-1.500 2.500M12 17.500v.1"/>',
  fichaT: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  gaveta: '<path d="M4 9l2-5h12l2 5M3 9h18v10a1 1 0 01-1 1H4a1 1 0 01-1-1zM9 14h6"/>',
  cadeadoA: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 017.500-2"/>',
  cadeadoF: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  suporte: '<path d="M4 14v-2a8 8 0 0116 0v2"/><rect x="3" y="13" width="4" height="6" rx="1.500"/><rect x="17" y="13" width="4" height="6" rx="1.500"/><path d="M19 19c0 1.500-2 2.500-5 2.500"/>',
  nuvemSobe: '<path d="M7 18a4.500 4.500 0 01-.5-9A6 6 0 0118 10a4 4 0 010 8"/><path d="M12 11v8M9 14l3-3 3 3"/>',
  nuvemDesce: '<path d="M7 17a4.500 4.500 0 01-.5-9A6 6 0 0118 9a4 4 0 010 8"/><path d="M12 11v8M9 16l3 3 3-3"/>',
});
// foto pequena (webp) feita no próprio navegador: recorta quadrado, reduz e confere o tipo antes de guardar. Só jpg, png ou webp, até 10 MB de entrada, e no máximo ~22 mil caracteres de saída.
export async function reduzirImagem(file, lado = 160) {
  if (!file) throw new Error('Escolha uma imagem.');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Use uma foto em JPG, PNG ou WebP.');
  if (file.size > 10 * 1024 * 1024) throw new Error('A foto passa de 10 MB. Escolha uma menor.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Não consegui abrir essa imagem.')); i.src = url; });
    const lm = Math.min(img.naturalWidth, img.naturalHeight); const sx = (img.naturalWidth - lm) / 2, sy = (img.naturalHeight - lm) / 2;
    for (const [l, q] of [[lado, .8], [lado, .6], [Math.round(lado * .75), .6], [Math.round(lado * .6), .5], [96, .45]]) {
      const c = document.createElement('canvas'); c.width = c.height = l; c.getContext('2d').drawImage(img, sx, sy, lm, lm, 0, 0, l, l);
      let d = c.toDataURL('image/webp', q);
      if (!d.startsWith('data:image/webp')) { const x = c.getContext('2d'); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, l, l); d = c.toDataURL('image/jpeg', q); } // iPhone e iPad não geram webp
      if (d.length <= 22000) return d;
    }
    throw new Error('Não consegui deixar a foto pequena o bastante. Tente outra.');
  } finally { URL.revokeObjectURL(url); }
}

export const FUNCAO_PROF = { veterinario: 'Clínica Veterinária', banhista: 'Banho e Tosa', tosador: 'Banho e Tosa', vendedor: 'Vendas (Loja)', atendente: 'Atendimento' };
// escala "redonda" para o eixo: 4 degraus
export function escalaEixo(max, n = 4) { if (!(max > 0)) return { topo: n, passo: 1 }; const bruto = max / n; const p = Math.pow(10, Math.floor(Math.log10(bruto))); const f = bruto / p; const passo = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; return { passo, topo: passo * n }; }
// gráfico de barras em SVG com eixo e valores. dados: [{ rot, sub, v, dest }]
export function graficoBarras(dados, { w = 540, h = 200, cor = '#8fd3bf', corDest = '#0a7a64', fmt = (v) => 'R$ ' + Math.round(v).toLocaleString('pt-BR'), nome = 'Gráfico de barras' } = {}) {
  const max = Math.max(...dados.map((d) => d.v), 0); const { topo, passo } = escalaEixo(max); const ml = 62, mt = 22, mb = 34, mr = 6; const iw = w - ml - mr, ih = h - mt - mb; const bw = Math.min(40, iw / dados.length * .6);
  let g = ''; for (let i = 0; i <= 4; i++) { const y = mt + ih - ih * i / 4; g += `<line x1="${ml}" x2="${w - mr}" y1="${y}" y2="${y}" stroke="#e5ebee"/><text x="${ml - 8}" y="${y + 4}" text-anchor="end" font-size="14" fill="#4a5a68">${esc(fmt(passo * i))}</text>`; }
  dados.forEach((d, i) => { const cx = ml + iw * (i + .5) / dados.length; const bh = Math.max(d.v > 0 ? 2 : 0, ih * d.v / topo); g += `<rect x="${cx - bw / 2}" y="${mt + ih - bh}" width="${bw}" height="${bh}" rx="4" fill="${d.dest ? corDest : cor}"/>${d.v > 0 ? `<text x="${cx}" y="${mt + ih - bh - 5}" text-anchor="middle" font-size="14" font-weight="700" fill="#102846">${esc(fmt(d.v))}</text>` : ''}<text x="${cx}" y="${h - 18}" text-anchor="middle" font-size="14" font-weight="600" fill="#33434f">${esc(d.rot)}</text><text x="${cx}" y="${h - 4}" text-anchor="middle" font-size="14" fill="#6a7885">${esc(d.sub || '')}</text>`; });
  return `<svg class="graf" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(nome)}">${g}</svg>`;
}

// linha com área, eixo e valores. pontos: [{ x: 'AAAA-MM-DD' | rótulo, y: número, rot }]
export function graficoLinha(pontos, { w = 360, h = 190, unidade = ' kg', nome = 'Gráfico de linha', cor = '#0a7a64' } = {}) {
  if (pontos.length < 2) return '<p class="vazio">Registre ao menos 2 pesos para ver a curva.</p>';
  const ys = pontos.map((p) => p.y); let min = Math.floor(Math.min(...ys) - 1), max = Math.ceil(Math.max(...ys) + 1); if (max - min < 4) max = min + 4; const ml = 44, mt = 14, mb = 40, mr = 14, iw = w - ml - mr, ih = h - mt - mb;
  const X = (i) => ml + (pontos.length === 1 ? iw / 2 : iw * i / (pontos.length - 1)), Y = (v) => mt + ih - ih * (v - min) / (max - min); let g = '';
  for (let i = 0; i <= 4; i++) { const v = min + (max - min) * i / 4; g += `<line x1="${ml}" x2="${w - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e5ebee"/><text x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="14" fill="#4a5a68">${Math.round(v)}${unidade}</text>`; }
  const pts = pontos.map((p, i) => `${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`);
  g += `<polygon points="${X(0)},${mt + ih} ${pts.join(' ')} ${X(pontos.length - 1)},${mt + ih}" fill="${cor}" opacity=".14"/><polyline points="${pts.join(' ')}" fill="none" stroke="${cor}" stroke-width="2.5"/>`;
  pontos.forEach((p, i) => { g += `<circle cx="${X(i)}" cy="${Y(p.y)}" r="4.5" fill="${cor}"/><text x="${X(i)}" y="${h - 22}" text-anchor="${i === 0 ? 'start' : i === pontos.length - 1 ? 'end' : 'middle'}" font-size="14" fill="#33434f">${esc(p.rot)}</text><text x="${X(i)}" y="${h - 8}" text-anchor="${i === 0 ? 'start' : i === pontos.length - 1 ? 'end' : 'middle'}" font-size="14" font-weight="700" fill="#102846">${esc(String(p.y).replace('.', ','))}${unidade}</text>`; });
  return `<svg class="graf" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(nome)}">${g}</svg>`;
}
// ---------------------------------------------------------------- avisos e janelas
export function toast(msg, tipo = '') {
  let box = $('#toasts'); if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const t = document.createElement('div'); t.className = 'toast ' + tipo; t.textContent = msg; box.appendChild(t);
  setTimeout(() => { t.classList.add('sai'); setTimeout(() => t.remove(), 300); }, tipo === 'erro' ? 6000 : 3200);
}
let pilha = [];
// janela com formulário. campos: HTML já escapado pelo chamador. onSalvar recebe o <form>; devolva false para manter aberta.
export function janela({ titulo, corpo, salvar = 'Salvar', largura = 560, onSalvar, extra = '', semRodape = false }) {
  const d = document.createElement('div'); d.className = 'jan-fundo'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', titulo);
  d.innerHTML = `<form class="jan" style="max-width:${largura}px" novalidate><header><h2>${esc(titulo)}</h2><button type="button" class="jan-x" data-fechar aria-label="Fechar">${ico('x')}</button></header><div class="jan-corpo">${corpo}</div>${semRodape ? '' : `<footer>${extra}<button type="button" class="bt bt-sec" data-fechar>Cancelar</button><button class="bt bt-pri" data-salvar>${esc(salvar)}</button></footer>`}</form>`;
  document.body.appendChild(d); pilha.push(d); document.body.classList.add('com-janela');
  const fechar = () => { d.remove(); pilha = pilha.filter((x) => x !== d); if (!pilha.length) document.body.classList.remove('com-janela'); };
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-fechar]')) fechar(); });
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape') fechar(); });
  const f = d.querySelector('form');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); if (!onSalvar) return; if (!f.reportValidity()) return;
    const b = f.querySelector('[data-salvar]'); if (b) b.disabled = true;
    try { const r = await onSalvar(f, fechar); if (r !== false) fechar(); } catch (x) { toast(x.message || 'Não foi possível salvar.', 'erro'); }
    if (b) b.disabled = false;
  });
  setTimeout(() => (f.querySelector('input:not([type=hidden]), select, textarea') || f).focus?.(), 30);
  d.fechar = fechar; return d;
}
export function confirma(msg, rotulo = 'Confirmar', perigo = false) {
  return new Promise((ok) => {
    const d = document.createElement('div'); d.className = 'jan-fundo'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true');
    d.innerHTML = `<div class="jan" style="max-width:420px"><div class="jan-corpo"><p>${esc(msg)}</p></div><footer><button class="bt bt-sec" data-n>Cancelar</button><button class="bt ${perigo ? 'bt-per' : 'bt-pri'}" data-s>${esc(rotulo)}</button></footer></div>`;
    document.body.appendChild(d); const f = (v) => { d.remove(); ok(v); };
    d.querySelector('[data-n]').onclick = () => f(false); d.querySelector('[data-s]').onclick = () => f(true); d.addEventListener('keydown', (e) => { if (e.key === 'Escape') f(false); }); d.querySelector('[data-s]').focus();
  });
}
// campos de formulário
export const campo = (rot, nome, val = '', o = {}) => `<label class="cp ${o.cls || ''}"><span>${esc(rot)}</span><input name="${nome}" type="${o.tipo || 'text'}" value="${esc(val)}" ${o.req ? 'required' : ''} ${o.max ? `maxlength="${o.max}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.extra || ''}>${o.dica ? `<small>${esc(o.dica)}</small>` : ''}</label>`;
export const area = (rot, nome, val = '', o = {}) => `<label class="cp ${o.cls || ''}"><span>${esc(rot)}</span><textarea name="${nome}" rows="${o.linhas || 3}" ${o.max ? `maxlength="${o.max}"` : ''} ${o.req ? 'required' : ''}>${esc(val)}</textarea></label>`;
export const seleciona = (rot, nome, opcoes, val = '', o = {}) => `<label class="cp ${o.cls || ''}"><span>${esc(rot)}</span><select name="${nome}" ${o.req ? 'required' : ''}>${o.vazio !== undefined ? `<option value="">${esc(o.vazio)}</option>` : ''}${opcoes.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;

// ---------------------------------------------------------------- CSV / planilha / zip
// texto que começa com = + - @ ou tab vira fórmula no Excel: a célula ganha ' na frente (números negativos ficam como estão)
const celulaCsv = (v) => { if (v == null) return ''; if (typeof v === 'object') v = JSON.stringify(v); v = String(v); if (/^[=+\-@\t\r]/.test(v) && !/^[+-]?\d+([.,]\d+)?$/.test(v)) v = "'" + v; return /[";\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
// separador ";" e BOM UTF-8: abre direto no Excel em português, com acento certo
export const paraCsv = (cabecalho, linhas) => '﻿' + [cabecalho, ...linhas].map((l) => l.map(celulaCsv).join(';')).join('\r\n') + '\r\n';
export function baixar(nome, blobOuTexto, tipo = 'text/csv;charset=utf-8') {
  const b = blobOuTexto instanceof Blob ? blobOuTexto : new Blob([blobOuTexto], { type: tipo });
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nome; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zipar(arquivos) { // [[nome, texto]] → Blob .zip (sem compressão)
  const enc = new TextEncoder(), partes = [], central = []; let pos = 0;
  const u16 = (v) => [v & 255, (v >> 8) & 255], u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  for (const [nome, texto] of arquivos) {
    const n = enc.encode(nome), d = enc.encode(texto), crc = crc32(d);
    const h = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(d.length), ...u32(d.length), ...u16(n.length), 0, 0]);
    partes.push(h, n, d);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(d.length), ...u32(d.length), ...u16(n.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(pos)]), n);
    pos += h.length + n.length + d.length;
  }
  const tam = central.reduce((s, x) => s + x.length, 0);
  const fim = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(arquivos.length), ...u16(arquivos.length), ...u32(tam), ...u32(pos), 0, 0]);
  return new Blob([...partes, ...central, fim], { type: 'application/zip' });
}
// lê CSV simples (aceita ; , e tab; aspas)
export function lerCsv(texto) {
  texto = String(texto).replace(/^﻿/, ''); const primeira = texto.split(/\r?\n/, 1)[0]; const sep = [';', ',', '\t'].map((s) => [s, primeira.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const linhas = []; let l = [], c = '', q = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (q) { if (ch === '"') { if (texto[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { l.push(c); c = ''; } else if (ch === '\n') { l.push(c); linhas.push(l); l = []; c = ''; } else if (ch !== '\r') c += ch;
  }
  if (c || l.length) { l.push(c); linhas.push(l); }
  return linhas.filter((x) => x.some((v) => String(v).trim()));
}
// mensagem para o WhatsApp (link wa.me com texto pronto; o Quíron não envia nada sozinho)
export const linkWhats = (fone, texto) => { let d = soDigitos(fone); if (d.length === 10 || d.length === 11) d = '55' + d; return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`; };
export const copiar = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return ok; } };
