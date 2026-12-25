// Tabela que não cabe na tela vira uma lista de fichas: cada linha é uma ficha, com o nome da coluna ao lado do valor.
const tela = document.getElementById('tela');
function rotula(t) {
  const cab = [...t.querySelectorAll('thead th')].map((x) => x.textContent.trim());
  for (const l of t.querySelectorAll('tbody tr, tfoot tr')) { let c = 0; for (const x of l.children) { if (x.colSpan === 1 && cab[c]) x.dataset.r = cab[c]; else delete x.dataset.r; x.toggleAttribute('data-vazio', /^[—–-]?$/.test(x.textContent.trim()) && !x.querySelector('a, button, svg, img, input')); c += x.colSpan; } }
}
function confere() {
  for (const t of tela.querySelectorAll('.tabela-rola > table.tabela')) {
    if (!t.tHead) continue; const caixa = t.parentElement; if (!caixa.clientWidth) continue;
    t.classList.remove('fichas'); if (window.innerWidth <= 820 && caixa.scrollWidth > caixa.clientWidth + 2) { rotula(t); t.classList.add('fichas'); }
  }
}
let espera = 0; const marca = () => { cancelAnimationFrame(espera); espera = requestAnimationFrame(confere); };
new MutationObserver(marca).observe(tela, { childList: true, subtree: true }); window.addEventListener('resize', marca); tela.addEventListener('toggle', marca, true); marca();
