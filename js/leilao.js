(function () {
  var f = document.getElementById('pedido-form');
  if (!f) return;
  var num = document.getElementById('imovel');
  var cid = document.getElementById('cidade');
  var erro = document.getElementById('pedido-erro');
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var n = (num.value || '').replace(/\D/g, '');
    var c = (cid.value || '').trim().replace(/\s+/g, ' ');
    if (n.length < 6) {
      erro.textContent = 'O número do imóvel tem só dígitos e fica no anúncio da Caixa. Confira e tente de novo.';
      num.setAttribute('aria-invalid', 'true');
      num.focus();
      return;
    }
    if (!c) {
      erro.textContent = 'Escreva a cidade do imóvel.';
      cid.focus();
      return;
    }
    erro.textContent = '';
    num.removeAttribute('aria-invalid');
    var msg = 'Quero o relatório do imóvel nº ' + n + ' (' + c + ')';
    window.location.href = 'https://wa.me/5516991500746?text=' + encodeURIComponent(msg);
  });
})();
