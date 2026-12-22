import { loja, el, reais } from './comum.js'; import { catalogo, cartao, vazio } from './catalogo.js';
const c = await catalogo(), sem = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
for (const a of document.querySelectorAll('[data-vitrine]')) { const l = a.dataset.vitrine === 'noiva' ? c.produtos.filter(p => p.noiva) : c.produtos; if (a.id !== 'grade') a.replaceChildren(...(l.length ? l.slice(0, 8).map(cartao) : [vazio(c)])); }
const g = document.getElementById('grade');
if (g) {
  const f = document.getElementById('filtros'), ate = document.getElementById('ate'), ord = document.getElementById('ordem'), u = new URLSearchParams(location.search), max = Math.ceil(Math.max(...c.produtos.map(p => p.preco_centavos), 1000) / 1000) * 10; let q = (u.get('q') || '').trim().slice(0, 40);
  ate.min = 0; ate.max = max; ate.step = 10; ate.value = max; for (const x of f.elements) if (x.name === 'c' && x.value === u.get('c')) x.checked = true; document.querySelector('.busca input').value = q;
  const mostra = () => {
    const cs = [...f.elements].filter(x => x.name === 'c' && x.checked).map(x => x.value), noiva = f.elements.noiva?.checked, lim = ate.value * 100; document.getElementById('ate-v').textContent = reais(lim).replace(',00', '');
    const l = c.produtos.filter(p => (!cs.length || cs.includes(p.categoria)) && (!noiva || p.noiva) && p.preco_centavos <= lim && (!q || sem(`${p.nome} ${p.categoria} ${p.descricao} ${p.cores.map(x => x.nome)}`).includes(sem(q)))); if (ord.value) l.sort((a, b) => (a.preco_centavos - b.preco_centavos) * (ord.value === 'menor' ? 1 : -1));
    document.getElementById('quantas').textContent = `${l.length} ${l.length === 1 ? 'peça' : 'peças'}${q ? ` para "${q}"` : ''}`; g.replaceChildren(...(l.length ? l.map(cartao) : [c.produtos.length ? el('p', { class: 'vazio' }, 'Nenhuma peça com esse filtro. Tente outro preço ou categoria.') : vazio(c)]));
  };
  f.addEventListener('input', mostra); f.addEventListener('submit', e => e.preventDefault()); f.addEventListener('reset', () => { q = ''; document.querySelector('.busca input').value = ''; history.replaceState(null, '', location.pathname); setTimeout(() => { ate.value = max; mostra(); }); }); ord.addEventListener('change', mostra); mostra();
}
document.getElementById('noiva-f')?.addEventListener('submit', e => { e.preventDefault(); const v = e.target.elements, dt = v.data.value.split('-').reverse().join('/'); open(`https://wa.me/${loja.zap}?text=${encodeURIComponent(`Olá! Quero marcar uma visita para ver peças de casamento. Quem vai usar: ${v.quem.value}.${dt ? ` Data do casamento: ${dt}.` : ''}`)}`, '_blank', 'noopener'); });
