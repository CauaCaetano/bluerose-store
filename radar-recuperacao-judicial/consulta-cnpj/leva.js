// caixa dos guias: guarda o CNPJ digitado neste aparelho e abre a consulta já com a resposta. O número não vai no endereço
(function () {
  var f = document.getElementById('cc-leva'); if (!f) return;
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); var i = f.querySelector('input'), m = f.querySelector('.status'), v = i.value.trim();
    if (v.replace(/[^0-9A-Za-z]/g, '').length !== 14) { m.className = 'status erro'; m.textContent = v ? 'O CNPJ tem 14 caracteres. Confira e tente de novo.' : 'Digite o CNPJ do cliente.'; i.focus(); return; }
    try { sessionStorage.setItem('radar-consulta', v); } catch (e) {}
    if (window.brPasso) window.brPasso('consultou');
    location.href = f.getAttribute('action');
  });
})();
