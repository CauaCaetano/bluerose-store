/* Carta de cobrança de estadia. Usa a mesma conta do tempo de espera; nada sai do aparelho. */
(function () {
  'use strict';
  var T = window.TempoEspera, form = document.getElementById('form-carta'); if (!T || !form) return;
  var $ = function (i) { return document.getElementById(i); }, txt = '';
  function data(d) { return d.split('-').reverse().join('/'); }
  function v(n, vazio) { return form.elements[n].value.trim() || (vazio ? '[' + vazio + ']' : ''); }
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var r = T.calcular({ dataChegada: v('dc'), horaChegada: v('hc'), dataLiberacao: v('dl'), horaLiberacao: v('hl'), toneladas: v('t') });
    var m = $('msg-carta'); m.textContent = ''; $('res-carta').hidden = true; txt = '';
    if (r.erro) { m.textContent = r.erro; return; }
    if (!r.excedenteMin) { m.textContent = 'O caminhão ficou ' + T.hm(r.totalMin) + ' no local. Dentro das 5 horas não há estadia a cobrar.'; return; }
    var cheia = v('fr') === 'cheia' && r.valorHoraIniciada, valor = cheia ? r.valorHoraIniciada : r.valor, dias = parseInt(v('prazo'), 10);
    var h = new Date(), hoje = [h.getDate(), h.getMonth() + 1, h.getFullYear()].map(function (n) { return (n < 10 ? '0' : '') + n; }).join('/');
    if (!(dias > 0)) dias = 5;
    txt = ['COBRANÇA DE ESTADIA', hoje, '', 'À empresa ' + v('para', 'nome da empresa') + ',', '',
      'Cobro o tempo em que o caminhão ficou parado além do prazo de carga e descarga.', '',
      'Transportador: ' + v('quem', 'seu nome'), 'Placa: ' + v('placa', 'placa'), 'Local: ' + v('local', 'local da carga ou descarga')].concat(v('doc') ? ['Documento: ' + v('doc')] : [], ['',
      'Chegada: ' + data(v('dc')) + ' às ' + v('hc'), 'Liberação: ' + data(v('dl')) + ' às ' + v('hl'), 'Tempo no local: ' + T.hm(r.totalMin), 'Prazo da lei: 5h', 'Tempo a cobrar: ' + T.hm(r.excedenteMin) + (cheia ? ' (contadas ' + Math.ceil(r.excedenteMin / 60) + ' horas, hora iniciada como cheia)' : ''), '',
      'Conta: ' + (cheia ? Math.ceil(r.excedenteMin / 60) + ' h' : T.hm(r.excedenteMin)) + ' × ' + String(r.toneladas).replace('.', ',') + ' t × ' + T.brl(r.valorTonHora) + ' = ' + T.brl(valor), '',
      'VALOR DEVIDO: ' + T.brl(valor), '',
      'O valor é devido pelo art. 11, § 5º, da Lei 11.442/2007. A base é a capacidade total do veículo (§ 7º), e R$ 2,50 por tonelada/hora é o valor informado pela ANTT na Nota Técnica SUROC nº 4102/2026.', '',
      'Peço o pagamento em até ' + dias + (dias === 1 ? ' dia' : ' dias') + ' a partir do recebimento desta carta. Tenho guardados os registros da chegada e da liberação.', '',
      'Assinatura: ______________________________', v('quem', 'seu nome')]).join('\n');
    $('folha').textContent = txt; $('ct-zap').href = 'https://wa.me/?text=' + encodeURIComponent(txt); $('ct-st').textContent = '';
    $('res-carta').hidden = false; $('res-carta').scrollIntoView();
  });
  $('ct-copiar').addEventListener('click', function () {
    var st = $('ct-st'); if (!navigator.clipboard) { st.textContent = 'Selecione a carta e copie.'; return; }
    navigator.clipboard.writeText(txt).then(function () { st.textContent = 'Carta copiada.'; }, function () { st.textContent = 'Não consegui copiar. Selecione a carta e copie.'; });
  });
  $('ct-imprimir').addEventListener('click', function () { window.print(); });
})();
