const obras = [...document.querySelectorAll('.obra')], filtros = [...document.querySelectorAll('[data-f]')], conta = document.getElementById('conta');
const lupa = document.getElementById('lupa'); let atual = 0;
const visiveis = () => obras.filter(o => !o.hidden);
function filtra(nome, muda = true) {
  if (!filtros.some(f => f.dataset.f === nome)) nome = 'Todos';
  filtros.forEach(f => f.setAttribute('aria-pressed', f.dataset.f === nome));
  obras.forEach(o => { o.hidden = nome !== 'Todos' && o.dataset.a !== nome; });
  const n = visiveis().length; conta.textContent = n === 1 ? '1 foto' : `${n} fotos`;
  if (muda) history.replaceState(null, '', nome === 'Todos' ? location.pathname : '#' + encodeURIComponent(nome));
}
filtros.forEach(f => f.addEventListener('click', () => filtra(f.dataset.f)));
const daUrl = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } };
addEventListener('hashchange', () => filtra(daUrl(), false)); filtra(daUrl(), false);
function mostra(i) {
  const l = visiveis(); atual = (i + l.length) % l.length; const o = l[atual].dataset, img = lupa.querySelector('img');
  img.src = o.src; img.alt = o.n; img.width = o.w; img.height = o.h;
  lupa.querySelector('h2').textContent = o.n; lupa.querySelector('p').textContent = o.t;
  lupa.querySelectorAll('[data-v]').forEach(b => { b.hidden = l.length < 2; });
}
obras.forEach(o => o.addEventListener('click', () => { mostra(visiveis().indexOf(o)); lupa.showModal(); }));
lupa.addEventListener('click', e => { if (e.target === lupa || e.target.closest('[data-fecha]')) lupa.close(); const v = e.target.closest('[data-v]'); if (v) mostra(atual + +v.dataset.v); });
lupa.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') mostra(atual - 1); if (e.key === 'ArrowRight') mostra(atual + 1); });
