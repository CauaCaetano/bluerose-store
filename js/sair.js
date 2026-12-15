/* Descadastro da lista de apresentação da Hersa. Lê ?t=<token> e chama a RPC pública (chave publicável). */
(function () {
  var t = document.getElementById('titulo'), m = document.getElementById('msg');
  function fim(a, b) { t.textContent = a; m.textContent = b; }
  var tok = new URLSearchParams(location.search).get('t') || '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tok)) {
    return fim('Link incompleto', 'Esse link de saída não está completo. Responda ao e-mail que recebeu pedindo para sair e retiramos você da lista.');
  }
  var K = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5';
  fetch('https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/rpc/hersa_prospeccao_sair', {
    method: 'POST', credentials: 'omit',
    headers: { apikey: K, Authorization: 'Bearer ' + K, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: tok })
  }).then(function (r) { return r.ok ? r.json() : Promise.reject(); }).then(function (ok) {
    if (ok === true) fim('Pronto', 'Pronto, você não vai receber mais e-mails nossos.');
    else fim('Link não reconhecido', 'Não encontramos esse link. Responda ao e-mail que recebeu pedindo para sair e retiramos você da lista.');
  }).catch(function () {
    fim('Não deu certo agora', 'Não conseguimos concluir agora. Tente de novo em alguns minutos ou responda ao e-mail pedindo para sair.');
  });
})();
