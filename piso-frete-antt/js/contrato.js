/* Modelo de contrato de frete com autônomo: pontos das Leis 11.442/2007, 13.703/2018 e 10.209/2001. O texto é montado no aparelho e não é enviado. */
(function (root) {
  'use strict';
  function v(s, alt) { s = String(s || '').trim(); return s || alt || '__________'; }
  function texto(d) {
    var dias = parseInt(d.prazo, 10);
    return ['CONTRATO DE FRETE', '',
      'Contratante: ' + v(d.contratante) + ', CPF ou CNPJ ' + v(d.docC) + '.',
      'Transportador: ' + v(d.transportador) + ', CPF ou CNPJ ' + v(d.docT) + ', RNTRC ' + v(d.rntrc) + ', placa ' + v(d.placa) + '.', '',
      '1. Carga: ' + v(d.carga) + ', com valor declarado de R$ ' + v(d.valorCarga) + '.',
      '2. Viagem: de ' + v(d.origem) + ' para ' + v(d.destino) + '. Carregamento em ' + v(d.coleta) + ' e entrega até ' + v(d.entrega) + '.',
      '3. Frete: R$ ' + v(d.frete) + ', respeitado o piso mínimo da ANTT quando ele se aplicar.',
      '4. Pagamento: em até ' + (dias > 0 ? dias : '__') + ' dias úteis depois da entrega, em conta escolhida pelo transportador.',
      '5. Pedágio: pago à parte e adiantado por quem contrata, sem desconto no frete.',
      '6. Espera: passando de 5 horas da chegada para carregar ou descarregar, o transportador recebe o valor por tonelada e hora previsto no art. 11 da Lei 11.442/2007.',
      '7. CIOT: emitido por quem a lei obriga, antes da saída, sem custo para o transportador autônomo.',
      '8. Seguros: contratados conforme o art. 13 da Lei 11.442/2007, sem desconto no frete do autônomo.',
      '9. Este contrato é comercial e não cria vínculo de emprego.', '',
      'Data: ____/____/______', '', '______________________________', 'Contratante', '', '______________________________', 'Transportador'].join('\n');
  }
  function prazoRuim(s) { return parseInt(s, 10) > 30; }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { texto: texto, prazoRuim: prazoRuim }; return; }
  var f = document.getElementById('form-contrato'), ta = document.getElementById('txt-contrato'), w = document.getElementById('zap-contrato'), c = document.getElementById('copia-contrato'), st = document.getElementById('st-contrato'), im = document.getElementById('imp-contrato'); if (!f || !ta) return;
  var mexeu = false;
  function liga() { w.href = 'https://wa.me/?text=' + encodeURIComponent(ta.value); }
  function monta() { var d = {}; Array.prototype.forEach.call(f.elements, function (e) { if (e.name) d[e.name] = e.value; }); if (!mexeu) ta.value = texto(d); st.textContent = prazoRuim(d.prazo) ? 'A lei não deixa passar de 30 dias úteis para pagar o frete.' : ''; liga(); }
  f.addEventListener('input', monta); f.addEventListener('submit', function (e) { e.preventDefault(); });
  ta.addEventListener('input', function () { mexeu = true; liga(); });
  c.addEventListener('click', function () { var ok = function () { st.textContent = 'Contrato copiado.'; }, nao = function () { ta.focus(); ta.select(); st.textContent = 'Texto selecionado. Copie pelo menu do aparelho.'; }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(ok, nao); else nao(); });
  im.addEventListener('click', function () { var a = document.createElement('pre'); a.id = 'folha-contrato'; a.textContent = ta.value; document.body.appendChild(a); document.documentElement.classList.add('so-folha'); window.print(); document.documentElement.classList.remove('so-folha'); a.remove(); });
  monta();
})(typeof window !== 'undefined' ? window : this);
