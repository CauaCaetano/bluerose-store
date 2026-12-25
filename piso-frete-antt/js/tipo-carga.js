/* Código do tipo de carga usado no CIOT e no MDF-e (1 a 12). Fonte: DCS PEF v1.1 da ANTT e NT 2025.001 do MDF-e. */
(function (root) {
  'use strict';
  var T = { 1: ['Granel sólido', 'granel-solido'], 2: ['Granel líquido', 'granel-liquido'], 3: ['Frigorificada ou aquecida', 'frigorificada'], 4: ['Conteinerizada', 'conteinerizada'], 5: ['Carga geral', 'carga-geral'], 6: ['Neogranel', 'neogranel'], 7: ['Perigosa, granel sólido', 'perigosa-granel-solido'], 8: ['Perigosa, granel líquido', 'perigosa-granel-liquido'], 9: ['Perigosa, frigorificada ou aquecida', 'perigosa-frigorificada'], 10: ['Perigosa, conteinerizada', 'perigosa-conteinerizada'], 11: ['Perigosa, carga geral', 'perigosa-carga-geral'], 12: ['Granel pressurizada', 'granel-pressurizada'] };
  function codigo(forma, perigosa) { forma = Number(forma); if (!perigosa) return T[forma] ? forma : null; return forma >= 1 && forma <= 5 ? forma + 6 : null; }
  var API = { T: T, codigo: codigo };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  var f = document.getElementById('tc-form'); if (!f) return;
  var r = document.getElementById('tc-res');
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); return e; }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false;
    var c = codigo(f.elements.forma.value, f.elements.perigosa.value === 's');
    if (!c) { p('Não há código próprio para esse caso', 'h2'); p('A lista não tem neogranel perigosa nem pressurizada perigosa. Confirme a classificação com quem emitiu a nota do produto antes de gerar o CIOT.'); }
    else {
      p('Código ' + c + ': ' + T[c][0], 'h2');
      p('No CIOT, use ' + c + '. No MDF-e, use ' + (c < 10 ? '0' + c : c) + '.');
      var a = document.createElement('a'); a.className = 'btn btn-primary'; a.href = '../tabelas/' + T[c][1]; a.textContent = 'Ver a tabela de frete desta carga'; r.appendChild(a);
    }
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
