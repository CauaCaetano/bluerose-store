// Peças usadas por várias telas: impressos, etiquetas com código de barras, valor por extenso, feriados, assinatura e o menu "Mais opções".
import { esc, $, ico, brl, dataBR, hoje, maisDias, janela, r2 } from './util.js';
import { S, por } from './dados.js';
import { notaTexto } from './geral6-regras.js'; // 35-geral6: número da nota da prefeitura no recibo

// ---------------------------------------------------------------- impressos
export const enderecoUn = (u = S.unidade) => { const x = por('unidades', u) || {}; return { endereco: x.endereco || S.cfg.endereco, telefone: x.telefone || S.cfg.telefone }; };
export const papel = (h) => { $('#impresso').innerHTML = h; window.print(); };
export const topoP = (rotulo, sub) => { const e = enderecoUn(); return `<header><div>${S.cfg.logo ? `<img class="logo-emp" src="${esc(S.cfg.logo)}" alt="">` : ''}<h1>${esc(S.cfg.nome)}</h1><p>${esc([S.cfg.documento, e.endereco, e.telefone, S.cfg.site].filter(Boolean).join(', '))}</p></div><p class="num">${esc(rotulo)}<b>${esc(sub ?? dataBR(hoje()))}</b></p></header>`; };
// cols: [nome, à direita?]. As células já chegam prontas em HTML (com esc)
export const tabelaP = (cols, linhas) => `<table><thead><tr>${cols.map(([n, d]) => `<th class="${d ? 'd' : ''}">${n}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c, i) => `<td class="${cols[i][1] ? 'd' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
export const folhaP = (rotulo, sub, miolo) => papel(`<article class="folha">${topoP(rotulo, sub)}${miolo}</article>`);

const U = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'], DZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'], CT = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
const ate999 = (n) => { if (n === 100) return 'cem'; const c = Math.floor(n / 100), r = n % 100; return [CT[c], r < 20 ? U[r] : [DZ[Math.floor(r / 10)], U[r % 10]].filter(Boolean).join(' e ')].filter(Boolean).join(' e '); };
export function extenso(v) {
  const t = Math.round(Number(v) * 100), i = Math.floor(t / 100), c = t % 100, mi = Math.floor(i / 1e6), m = Math.floor(i / 1000) % 1000, u = i % 1000, p = [];
  if (mi) p.push(`${ate999(mi)} ${mi === 1 ? 'milhão' : 'milhões'}`); if (m) p.push(m === 1 ? 'mil' : `${ate999(m)} mil`); if (u) p.push(ate999(u));
  const fim = p.length > 1 && (u === 0 || u <= 100 || u % 100 === 0) ? `${p.slice(0, -1).join(', ')} e ${p.at(-1)}` : p.join(' ');
  return [i ? `${fim}${mi && !m && !u ? ' de' : ''} ${i === 1 ? 'real' : 'reais'}` : '', c ? `${ate999(c)} ${c === 1 ? 'centavo' : 'centavos'}` : ''].filter(Boolean).join(' e ') || 'zero real';
}
// recibo assinado: quem recebeu declara, com o valor por extenso
export const reciboPag = ({ de, valor, ref, quando, forma, sai, nota }) => `<article class="folha recibo-a">${topoP('Recibo', brl(valor))}<p class="corpo-r">${sai ? `Pagamos a <b>${esc(de)}</b>` : `Recebemos de <b>${esc(de)}</b>`} a quantia de <b>${brl(valor)}</b> (${extenso(valor)}), referente a ${esc(ref)}${forma ? `, em ${esc(forma.toLowerCase())}` : ''}.</p><p>${dataBR(quando || hoje())}</p>${nota !== undefined ? `<p class="nota-pref">${esc(notaTexto(nota))}</p>` : ''}<div class="assina"><span>${esc(sai ? de : S.cfg.nome)}</span></div></article>`;

// ---------------------------------------------------------------- etiqueta com código de barras (Code 128)
export const C128 = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
export function barras(txt) {
  const s = String(txt); if (!/^[\x20-\x7e]{1,24}$/.test(s)) return ''; const cs = [104, ...[...s].map((c) => c.charCodeAt(0) - 32)]; cs.push(cs.reduce((a, c, i) => a + c * (i || 1), 0) % 103, 106);
  let x = 10, r = ''; for (const c of cs) [...C128[c]].forEach((w, i) => { if (i % 2 === 0) r += `<rect x="${x}" width="${w}" height="40"/>`; x += Number(w); });
  return `<svg class="cb" viewBox="0 0 ${x + 10} 40" preserveAspectRatio="none" aria-hidden="true">${r}</svg>`;
}
export const etiquetas = (l) => papel(`<div class="etiquetas">${l.flatMap(({ i, n }) => Array(n).fill(`<div><b>${esc(i.nome)}</b>${i.codigo ? `${barras(i.codigo)}<small>${esc(i.codigo)}</small>` : ''}<strong>${brl(i.preco)}</strong></div>`)).join('')}</div>`);

// ---------------------------------------------------------------- feriados nacionais
const FIXOS = { '01-01': 'Ano Novo', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho', '09-07': 'Independência', '10-12': 'Nossa Senhora Aparecida', '11-02': 'Finados', '11-15': 'Proclamação da República', '11-20': 'Consciência Negra', '12-25': 'Natal' }, moveis = {};
function pascoa(a) { const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25), h = Math.floor((c - g + 1) / 3), i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4, m = (32 + 2 * f + 2 * k - i - l) % 7, n = Math.floor((b + 11 * i + 22 * m) / 451), t = i + m - 7 * n + 114; return `${a}-${String(Math.floor(t / 31)).padStart(2, '0')}-${String((t % 31) + 1).padStart(2, '0')}`; }
export function feriado(d) { const a = Number(d.slice(0, 4)); moveis[a] ||= (() => { const p = pascoa(a); return { [maisDias(p, -47)]: 'Carnaval', [maisDias(p, -2)]: 'Sexta-feira Santa', [maisDias(p, 60)]: 'Corpus Christi' }; })(); return FIXOS[d.slice(5)] || moveis[a][d] || ''; }
export const ausente = (quem, d) => (S.D.ausencias || []).find((x) => x.usuario === quem && x.de <= d && x.ate >= d);

// ---------------------------------------------------------------- assinatura na tela
export function assinar(titulo, envia) {
  janela({ titulo, botao: 'Guardar assinatura', corpo: '<label>Nome de quem assina<input name="nome" required minlength="2" maxlength="80"></label><div class="campo"><span class="rot">Assine com o dedo ou com o mouse</span><canvas class="assina-c" width="900" height="340" aria-label="Área da assinatura"></canvas></div><button type="button" class="link" data-limpa>Limpar e assinar de novo</button>',
    aoAbrir(d) { const c = $('canvas', d), x = c.getContext('2d'); let on = false; const zera = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#0c1a38'; c.dataset.riscou = ''; }; zera();
      const p = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height]; };
      c.onpointerdown = (e) => { on = true; try { c.setPointerCapture(e.pointerId); } catch { /* sem captura */ } x.beginPath(); x.moveTo(...p(e)); }; c.onpointermove = (e) => { if (!on) return; x.lineTo(...p(e)); x.stroke(); c.dataset.riscou = '1'; }; c.onpointerup = c.onpointercancel = () => { on = false; }; $('[data-limpa]', d).onclick = zera; },
    async envia(d, f) { const c = $('canvas', f); if (!c.dataset.riscou) throw new Error('Falta a assinatura.'); const m = document.createElement('canvas'); m.width = 240; m.height = 91; m.getContext('2d').drawImage(c, 0, 0, 240, 91); await envia(d.nome.trim(), c.toDataURL('image/png').length < 390000 ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.7), m.toDataURL('image/jpeg', 0.6)); } });
}

// ---------------------------------------------------------------- botão que abre as funções menos usadas: [ação, nome, ícone, atributos]
export const mais = (l, nome = 'Mais opções') => { const x = l.filter(Boolean); return x.length ? `<details class="mais-m"><summary class="bt">${nome}</summary><div>${x.map(([a, n, i, at = '']) => `<button type="button" data-a="${a}" ${at}>${ico(i || 'seta')}${n}</button>`).join('')}</div></details>` : ''; };

// ---------------------------------------------------------------- multa e juros do atraso, como está em Mensagens e cobrança
export const diasAtraso = (l) => (l.pago_em || l.vencimento >= hoje() ? 0 : Math.round((new Date(hoje() + 'T12:00:00') - new Date(l.vencimento + 'T12:00:00')) / 864e5));
export const atualizado = (l) => { const v = Number(l.valor), n = l.tipo === 'entrada' ? diasAtraso(l) : 0; return n ? r2(v + (v * Number(S.cfg.multa || 0)) / 100 + ((v * Number(S.cfg.juros || 0)) / 100 / 30) * n) : v; };
export const linkMapa = (e) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e)}`;
export const rota = (l) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(l.at(-1))}${l.length > 1 ? `&waypoints=${l.slice(0, -1).map(encodeURIComponent).join('%7C')}` : ''}`;
