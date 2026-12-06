// botões "Copiar" das mensagens prontas (guia de confirmação de horário)
(function () {
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-copiar]'); if (!b) return;
    var t = document.getElementById(b.getAttribute('data-copiar')); if (!t) return;
    var txt = t.innerText.trim();
    var ok = function () { var o = b.textContent; b.textContent = 'Copiado!'; setTimeout(function () { b.textContent = o; }, 1600); };
    var velho = function () { var r = document.createRange(); r.selectNodeContents(t); var s = getSelection(); s.removeAllRanges(); s.addRange(r); try { document.execCommand('copy'); } catch (x) {} ok(); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(ok, velho); else velho();
  });
})();
