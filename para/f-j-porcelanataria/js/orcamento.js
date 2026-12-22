import { loja, servidor, el, guarda, reais, proposta, soFone, foneOk } from './comum.js';
import { PRECOS } from './exemplo.js';
const f = document.getElementById('pedido'), passos = [...f.querySelectorAll('.passo')], etapas = [...f.querySelectorAll('[data-etapa]')];
const enviar = document.getElementById('enviar'), retorno = document.getElementById('retorno');
let agora = 1, mandado = '', precos = null, deExemplo = false;

const num = v => { const n = parseFloat(String(v).replace(/\s|m/gi, '').replace(',', '.')); return n > 0 && n <= 20 ? n : 0; };
const br = n => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const v = n => (f.elements[n]?.value ?? '').trim();
const LADOS = { 'Bancada em L': ['a', 'b', 'p'], 'Bancada em U': ['a', 'b', 'c', 'p'] };
const lados = () => LADOS[v('peca')] || ['a', 'p'];

function medida() {
  if (f.elements.semmedida.checked) return { texto: 'A medir no local', area: 0, falta: false };
  const l = lados(), n = Object.fromEntries(l.map(k => [k, num(v(k))]));
  if (l.some(k => !n[k])) return { texto: '', area: 0, falta: true, n };
  const area = n.a * n.p + ['b', 'c'].reduce((s, k) => s + (n[k] ? Math.max(0, n[k] - n.p) * n.p : 0), 0);
  const nomes = { a: 'A', b: 'B', c: 'C', p: 'prof.' };
  return { texto: l.length === 2 ? `${br(n.a)} m x ${br(n.p)} m` : l.map(k => `${nomes[k]} ${br(n[k])} m`).join(', '), area, falta: false, n };
}
function desenha() {
  const l = lados(), padrao = { a: 2.5, b: 1.6, c: 1.6, p: .6 }, n = Object.fromEntries(l.map(k => [k, num(v(k)) || padrao[k]]));
  f.querySelectorAll('[data-m]').forEach(x => { x.hidden = !l.includes(x.dataset.m); });
  const alt = Math.max(n.p, n.b || 0, n.c || 0), e = Math.min(250 / n.a, 160 / alt), W = n.a * e, P = Math.min(n.p * e, W), x = (360 - W) / 2, y = 48;
  const B = n.b ? Math.max(n.b * e, P) : P, C = n.c ? Math.max(n.c * e, P) : P;
  const d = `M${x} ${y}h${W}v${n.c ? C : P}` + (n.c ? `h${-P}v${P - C}h${-(W - 2 * P)}` : `h${-(W - (n.b ? P : 0))}`) + (n.b ? `v${B - P}h${-P}` : '') + 'z';
  const t = (k, tx, ty, anc = 'middle') => `<text x="${tx}" y="${ty}" text-anchor="${anc}">${k === 'p' ? '' : l.length > 2 ? k.toUpperCase() + ' ' : ''}${num(v(k)) ? br(n[k]) + ' m' : '?'}</text>`;
  const cota = (x1, y1, x2, y2) => `<path class="cota" d="M${x1} ${y1}L${x2} ${y2}"/>`;
  document.getElementById('desenho').innerHTML = `<path class="pedra" d="${d}"/>${cota(x, y - 12, x + W, y - 12)}${t('a', 180, y - 20)}`
    + (n.b ? cota(x - 12, y, x - 12, y + B) + t('b', Math.max(x - 12, 40), y + B + 20) : cota(x - 12, y, x - 12, y + P) + t('p', Math.max(x - 12, 34), y + P + 20))
    + (n.c ? cota(x + W + 12, y, x + W + 12, y + C) + t('c', Math.min(x + W + 12, 320), y + C + 20) : '')
    + (n.b ? t('p', x + W / 2, y + P / 2 + 5).replace('<text', '<text class="dentro"') : '');
  const m = medida(); document.getElementById('area').textContent = m.area ? `Cerca de ${br(m.area)} m² de pedra, sem contar bordas e recortes.` : '';
}
const telefone = () => soFone(v('telefone'));
const EXTRAS = { cuba: 'recorte de cuba', cooktop: 'recorte de cooktop', instalacao: 'instalação' }, tem = k => f.elements[k].checked;
/** Faixa de preço: pedra com perda da chapa, borda na frente, recortes e instalação. */
function estimativa() {
  const m = medida(), m2 = precos?.[v('pedra')]; if (!m.area || !(m2 > 0)) return null;
  const metros = m.n.a + (m.n.b || 0) + (m.n.c || 0), base = m.area * m2 + metros * (precos.borda || 0) + Object.keys(EXTRAS).reduce((t, k) => t + (tem(k) ? precos[k] || 0 : 0), 0), r = x => Math.round(x / 1000) * 1000;
  return [r(base), r(base * 1.2)];
}
function falta(p) {
  if (p === 1 && !v('ambiente')) return ['Escolha um ambiente.', f.elements.ambiente[0]];
  if (p === 2 && !v('peca')) return ['Escolha um formato.', f.elements.peca[0]];
  if (p === 3 && medida().falta) return ['Preencha as medidas em metros, como 2,50, ou marque que ainda não tem.', f.elements[lados().find(k => !num(v(k)))]];
  if (p === 4 && !v('pedra')) return ['Escolha uma pedra ou peça ajuda.', f.elements.pedra[0]];
  if (p === 5) { if (v('nome').length < 2) return ['Escreva seu nome.', f.elements.nome]; if (!foneOk(v('telefone'))) return ['Confira o WhatsApp: DDD e número.', f.elements.telefone]; if (v('cidade').length < 2) return ['Escreva a cidade.', f.elements.cidade]; }
  return null;
}
function pedido() { const m = medida(); return { ambiente: v('ambiente'), peca: v('peca'), medidas: m.texto + (m.area ? ` (cerca de ${br(m.area)} m²)` : ''), pedra: v('pedra'), nome: v('nome'), telefone: telefone(), cidade: v('cidade'), recado: [Object.keys(EXTRAS).filter(tem).map(k => EXTRAS[k]).join(', '), estimativa() && !deExemplo ? `estimativa do site: ${estimativa().map(reais).join(' a ')}` : '', v('recado')].filter(Boolean).join('. ') }; }
function resumo() {
  desenha(); const p = pedido();
  document.getElementById('resumo').replaceChildren(...[['Ambiente', p.ambiente], ['Peça', p.peca], ['Medidas', p.medidas], ['Pedra', p.pedra], ['Nome', p.nome], ['WhatsApp', v('telefone')], ['Cidade', p.cidade]].map(([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, b || '-'))));
  const e = estimativa(), q = document.getElementById('estimativa');
  q.hidden = !e; if (e) q.replaceChildren(el('span', {}, deExemplo ? 'Estimativa com preço de exemplo' : 'Estimativa'), el('b', {}, `${reais(e[0]).replace(',00', '')} a ${reais(e[1]).replace(',00', '')}`), el('small', {}, 'Referência inicial. O preço final sai depois da medição no local.'));
  const linhas = [`Olá! Quero um orçamento da ${loja.nome}.`, '', `Ambiente: ${p.ambiente}`, `Peça: ${p.peca}`, `Medidas: ${p.medidas}`, `Pedra: ${p.pedra}`, `Cidade: ${p.cidade}`, `Nome: ${p.nome}`, p.recado && `Detalhes: ${p.recado}`].filter(x => x !== '' && x != null && x !== false);
  enviar.href = `https://wa.me/${loja.zap}?text=${encodeURIComponent(linhas.join('\n'))}`;
  etapas.forEach((e, i) => { e.classList.toggle('feita', i + 1 !== agora && !falta(i + 1)); });
}
function vai(n, foco = true) {
  agora = n; f.dataset.agora = n; passos.forEach((p, i) => { p.hidden = i + 1 !== n; });
  etapas.forEach((e, i) => i + 1 === n ? e.setAttribute('aria-current', 'step') : e.removeAttribute('aria-current'));
  resumo(); if (foco) { passos[n - 1].querySelector('legend').focus({ preventScroll: true }); const t = f.getBoundingClientRect().top; if (t < 0) scrollBy(0, t - 16); }
}
function acusa(p, [texto, campo]) { if (agora !== p) vai(p); passos[p - 1].querySelector('.erro').textContent = texto; campo?.focus(); }
const primeiraFalta = ate => { for (let p = 1; p <= ate; p++) { const x = falta(p); if (x) return [p, x]; } return null; };

f.addEventListener('input', () => { passos[agora - 1].querySelector('.erro').textContent = ''; resumo(); });
f.addEventListener('submit', e => { e.preventDefault(); if (agora < 5) avanca(); else enviar.click(); });
function avanca() { const x = falta(agora); x ? acusa(agora, x) : vai(agora + 1); }
f.addEventListener('click', e => {
  const i = e.target.closest('[data-ir]'), t = e.target.closest('[data-etapa]');
  if (i) +i.dataset.ir > 0 ? avanca() : vai(agora - 1);
  if (t) { const n = +t.dataset.etapa, x = primeiraFalta(n - 1); x ? acusa(...x) : vai(n); }
});
// O link do WhatsApp abre sempre; guardar no painel da loja acontece ao lado, sem travar o cliente.
enviar.addEventListener('click', async e => {
  const x = primeiraFalta(5); if (x) { e.preventDefault(); return acusa(...x); }
  const p = pedido(), marca = JSON.stringify(p); if (marca === mandado) return;
  mandado = marca; retorno.textContent = 'Abrindo o WhatsApp. Falta só apertar enviar lá.';
  const r = await servidor('sites_pedido_criar', { p_loja: loja.loja, p_pedido: p });
  if (!r.ok) mandado = '';
});
try {
  const r = JSON.parse(guarda.ler('rapido') || 'null');
  if (r) { guarda.por('rapido', null);
    const amb = [...f.elements.ambiente].find(x => x.value === (r.ambiente === 'Outro' ? 'Outro ambiente' : r.ambiente)); if (amb) amb.checked = true;
    const [a, p] = String(r.medida || '').split(/x|por/i).map(num); if (a) f.elements.a.value = br(a); if (p) f.elements.p.value = br(p);
    if (r.cidade) f.elements.cidade.value = r.cidade; vai(amb ? 2 : 1, false); }
} catch { /* dado antigo ou estragado: começa do zero */ }
f.dataset.agora = agora; resumo();
const vit = await servidor('sites_vitrine', { p_loja: loja.loja });
if (vit.ok && vit.precos) precos = vit.precos; else if (proposta) { precos = PRECOS; deExemplo = true; }
resumo();
