/* Caixa dos guias: guarda a viagem neste aparelho e abre a calculadora do piso já com a conta feita. Nada vai no endereço. */
(function () {
  var f = document.getElementById('form-leva'); if (!f) return;
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); var i = f.querySelector('#lv-km'), m = f.querySelector('.lv-msg'), km = i.value.replace(/[^\d,.]/g, ''); if (/\.\d{3}$/.test(km)) km = km.replace(/\./g, ''); km = Number(km.replace(',', '.'));
    if (!(km > 0)) { m.textContent = 'Escreva a distância da viagem, em km.'; i.setAttribute('aria-invalid', 'true'); i.focus(); return; }
    try { sessionStorage.setItem('piso-veio', JSON.stringify({ carga: 'carga_geral', tabela: 'A', eixos: f.querySelector('#lv-eixos').value, km: km, oferta: f.querySelector('#lv-oferta').value })); } catch (e) {}
    if (window.brPasso) window.brPasso('calculou');
    location.href = f.getAttribute('action');
  });
})();
