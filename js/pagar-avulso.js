(function () {
  var URL_FN = 'https://yihnfzwtkqdfnwziutqa.supabase.co/functions/v1/pagar-avulso';
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-pagar-avulso]');
    if (!b || b.disabled) return;
    ev.preventDefault();
    var texto = b.textContent;
    var msg = b.parentNode.querySelector('.pagar-msg');
    b.disabled = true; b.textContent = 'Abrindo o pagamento…';
    if (msg) msg.textContent = '';
    fetch(URL_FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ produto: b.getAttribute('data-pagar-avulso') }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.url) throw 0; return j.url; }); })
      .then(function (u) { window.location.href = u; })
      .catch(function () {
        b.disabled = false; b.textContent = texto;
        if (msg) msg.textContent = 'Não consegui abrir o pagamento agora. Tente de novo em instantes ou faça o pedido pelo formulário abaixo.';
      });
  });
})();
