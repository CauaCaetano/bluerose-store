(function () {
  var f = document.getElementById('pedido-form');
  if (!f) return;
  var num = document.getElementById('imovel');
  var cid = document.getElementById('cidade');
  var erro = document.getElementById('pedido-erro');
  // Vindo do Radar (/leilao/radar/...): preenche numero e cidade a partir de ?imovel=&cidade=
  try {
    var q = new URLSearchParams(window.location.search);
    var qn = (q.get('imovel') || '').replace(/\D/g, '').slice(0, 20);
    var qc = (q.get('cidade') || '').replace(/[^\p{L}\p{M}\s'.-]/gu, '').trim().slice(0, 60);
    if (qn && !num.value) num.value = qn;
    if (qc && !cid.value) cid.value = qc;
  } catch (e) {}
  var msgEl = document.getElementById('pedido-msg');
  var zap = document.getElementById('pedido-zap');
  // Confere número e cidade. Devolve a mensagem pronta ou '' (e mostra o erro).
  function conferir() {
    var n = (num.value || '').replace(/\D/g, '');
    var c = (cid.value || '').trim().replace(/\s+/g, ' ');
    if (n.length < 6) {
      erro.textContent = 'O número do imóvel tem só dígitos e fica no anúncio da Caixa. Confira e tente de novo.';
      num.setAttribute('aria-invalid', 'true');
      num.focus();
      return '';
    }
    if (!c) {
      erro.textContent = 'Escreva a cidade do imóvel.';
      cid.focus();
      return '';
    }
    erro.textContent = '';
    num.removeAttribute('aria-invalid');
    return 'Quero o relatório do imóvel nº ' + n + ' (' + c + ')';
  }
  // Este ouvinte roda antes do js/pedido-lead.js: confere o imóvel e põe a mensagem no pedido que vai para o banco.
  f.addEventListener('submit', function (e) {
    var msg = conferir();
    if (!msg) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (msgEl) msgEl.value = msg;
  });
  if (zap) zap.addEventListener('click', function () {
    var msg = conferir();
    if (msg) window.location.href = 'https://wa.me/5516991500746?text=' + encodeURIComponent(msg);
  });
})();
