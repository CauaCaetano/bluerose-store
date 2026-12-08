/*
 * Botões "Assinar" do Radar RJ. Mesmo padrão do Auditor de Margem: exige login (BR_CONTA), confere no banco se a conta já
 * tem plano (RPC radar_rj_acesso, que só enxerga o próprio usuário) e, sem plano, abre a janela de assinatura da loja
 * (cartão ou Pix, pelo Mercado Pago, via nexo-pagamentos). Sem teste grátis do Mercado Pago: o teste de 14 dias é o formulário.
 * Nenhum segredo no front-end.
 */
(function () {
  'use strict';
  var APP = 'radar-rj', ocupado = false;
  var $ = function (id) { return document.getElementById(id); };
  var NOMES = { 'a-sis-radar-rj-carteira': 'Carteira', 'a-sis-radar-rj-profissional': 'Pro', 'a-sis-radar-rj-escritorio': 'Escritório' };
  function msg(t, erro) { var m = $('assinar-msg'); if (!m) return; m.textContent = t; m.className = 'status' + (erro ? ' erro' : ''); }
  function acesso() {
    return window.BR_CONTA.sb().then(function (c) { return c.rpc('radar_rj_acesso'); }).then(function (r) {
      if (r.error) throw r.error;
      return r.data || { ativo: false };
    });
  }
  function assinar(b) {
    if (ocupado) return;
    if (!window.BR_CONTA) { msg('Não consegui carregar a sua conta agora. Recarregue a página e tente de novo.', true); return; }
    var produto = b.getAttribute('data-radar-assinar'), nome = b.getAttribute('data-nome') || 'Radar RJ', mensal = Number(b.getAttribute('data-mensal')) || 0;
    ocupado = true; b.disabled = true; msg('Abrindo a sua conta…');
    window.BR_CONTA.exigirLogin('Para assinar o ' + nome + ', entre ou crie a sua conta.')
      .then(function () { msg('Conferindo a sua assinatura…'); return acesso(); })
      .then(function (a) {
        if (a.ativo) {
          msg('Esta conta já tem o plano ' + (NOMES[a.produto] || 'do Radar RJ') + ' ativo. Para trocar de plano ou cancelar, entre em bluerose-store.com/conta.');
          return;
        }
        msg('');
        return window.BR_CONTA.teste(APP, nome, mensal, true, produto);
      })
      .catch(function (e) { msg((e && e.message) || 'Não consegui conferir a assinatura agora. Tente de novo em instantes.', true); })
      .then(function () { ocupado = false; b.disabled = false; });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-radar-assinar]');
    if (b) { e.preventDefault(); assinar(b); }
  });
})();
