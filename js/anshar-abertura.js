/* Abertura do Anshar: três telas reais do sistema. A tela aparece inteira e depois chega perto do ponto que importa.
 * Troca sozinha até a pessoa tocar numa aba. Com movimento reduzido no aparelho, não troca nem anda sozinha. */
(function () {
  'use strict';
  var ab = document.getElementById('ab'); if (!ab) return;
  var cenas = ab.querySelectorAll('.ab-cena'), abas = ab.querySelectorAll('.ab-abas button'), leg = ab.querySelector('.ab-leg'), i = 0, relogio, zoom, solto = true, visto = true;
  var quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function mostra(n) {
    i = n; clearTimeout(zoom);
    cenas.forEach(function (c, k) { c.loading = 'eager'; c.classList.toggle('vista', k === n); if (k === n) c.classList.remove('perto'); });
    abas.forEach(function (b, k) { b.setAttribute('aria-pressed', String(k === n)); });
    leg.textContent = abas[n].dataset.leg;
    if (quieto) cenas[n].classList.add('perto'); else zoom = setTimeout(function () { cenas[n].classList.add('perto'); }, 900);
  }
  function anda() { clearTimeout(relogio); if (solto && visto && !quieto) relogio = setTimeout(function () { mostra((i + 1) % cenas.length); anda(); }, 5200); }
  abas.forEach(function (b, k) { b.addEventListener('click', function () { solto = false; clearTimeout(relogio); mostra(k); }); });
  if (window.IntersectionObserver) new IntersectionObserver(function (e) { visto = e[0].isIntersecting; anda(); }).observe(ab);
  // no celular, o botão do assistente espera a pessoa passar dos ramos para não cobrir nenhum deles
  var fim = document.querySelector('.ab-acao'); if (fim && window.IntersectionObserver) { document.documentElement.classList.add('ab-no-topo'); new IntersectionObserver(function (e) { document.documentElement.classList.toggle('ab-no-topo', e[0].isIntersecting || e[0].boundingClientRect.top > 0); }).observe(fim); }
  mostra(0); anda();
})();
