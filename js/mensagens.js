/* Preenche os modelos de mensagem com nome, dia, hora e serviço. Tudo no aparelho: nada é enviado para nós. */
(function (raiz) {
  'use strict';
  var DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  function dia(iso) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); if (!p) return '';
    return DIAS[new Date(+p[1], +p[2] - 1, +p[3]).getDay()] + ', ' + p[3] + '/' + p[2];
  }
  function hora(v) {
    var p = /^(\d{2}):(\d{2})/.exec(v || ''); if (!p) return '';
    return +p[1] + 'h' + (p[2] === '00' ? '' : p[2]);
  }
  /* o que ficou vazio continua entre chaves, para a pessoa ver que falta */
  function preencher(modelo, d) {
    return modelo.replace(/\{([^}]+)\}/g, function (tudo, k) { return d[k] ? d[k] : tudo; });
  }
  var API = { dia: dia, hora: hora, preencher: preencher };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }

  document.addEventListener('DOMContentLoaded', function () {
    var f = document.getElementById('preencher'); if (!f) return;
    var itens = [].map.call(document.querySelectorAll('.msg pre'), function (pre) {
      var a = document.createElement('a');
      a.className = 'btn btn-primary'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Enviar no WhatsApp';
      pre.parentNode.appendChild(a);
      return { pre: pre, a: a, modelo: pre.textContent };
    });
    function atualizar() {
      var d = { nome: f.nome.value.trim(), dia: dia(f.dia.value), hora: hora(f.hora.value), 'serviço': f.servico.value.trim() };
      itens.forEach(function (i) {
        var t = preencher(i.modelo, d); i.pre.textContent = t;
        i.a.href = 'https://wa.me/?text=' + encodeURIComponent(t);
      });
    }
    f.addEventListener('input', atualizar); f.addEventListener('submit', function (e) { e.preventDefault(); });
    f.hidden = false; atualizar();
  });
})(this);
