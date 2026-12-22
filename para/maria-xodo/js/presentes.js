import { el } from './comum.js'; import { catalogo, cartao, vazio, sacola, salva } from './catalogo.js';
const t = document.getElementById('bilhete'), v = document.getElementById('ver-bilhete'), c = await catalogo(), g = document.getElementById('grade');
const escreve = () => { v.textContent = t.value || 'Seu bilhete aparece aqui.'; document.getElementById('faltam').textContent = 140 - t.value.length; }; t.value = sacola.bilhete; escreve();
t.addEventListener('input', () => { sacola.bilhete = t.value; sacola.presente = !!t.value.trim(); salva(); escreve(); });
const mostra = b => { for (const x of b.parentNode.children) x.setAttribute('aria-pressed', x === b); const l = c.produtos.filter(p => (!+b.dataset.ate || p.preco_centavos <= +b.dataset.ate) && p.preco_centavos > (+b.dataset.de || 0)); g.replaceChildren(...(l.length ? l.map(cartao) : [c.produtos.length ? el('p', { class: 'vazio' }, 'Nenhuma peça nessa faixa agora.') : vazio(c)])); };
for (const b of document.querySelectorAll('.faixas button')) b.addEventListener('click', () => mostra(b)); mostra(document.querySelector('.faixas button'));
