/* Quanto cobrar pela espera, a partir das horas paradas. Prazo de 5 h e capacidade do veículo: Lei 11.442/2007, art. 11, §§ 5º e 7º.
   R$ 2,50 por tonelada/hora: ANTT, Nota Técnica SUROC 4102/2026. A regra não diz como contar a fração: aqui é proporcional aos minutos. */
(function (root) {
  'use strict';
  var VALOR = 2.5, PRAZO = 300;
  function cent(n) { return Math.round((n + 1e-9) * 100) / 100; }
  function minutos(s) {
    s = String(s == null ? '' : s).trim().toLowerCase(); var m = /^(\d{1,3})\s*(?:h|:|horas?|hrs?)\s*(?:e\s*)?(\d{1,2})?\s*(?:m|min|minutos)?$/.exec(s);
    if (m) return +(m[2] || 0) > 59 ? NaN : +m[1] * 60 + +(m[2] || 0);
    return /^\d{1,3}([.,]\d{1,2})?$/.test(s) ? Math.round(parseFloat(s.replace(',', '.')) * 60) : NaN;
  }
  function conta(min, ton) { var e = Math.max(0, min - PRAZO); return { extra: e, valor: cent(e / 60 * ton * VALOR), cheia: e % 60 ? cent(Math.ceil(e / 60) * ton * VALOR) : null }; }
  function hm(m) { var h = Math.floor(m / 60), r = m % 60; return (h ? h + ' h' : '') + (h && r ? ' ' : '') + (r || !h ? r + ' min' : ''); }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { minutos: minutos, conta: conta, hm: hm }; return; }
  var f = document.getElementById('espera-form'), r = document.getElementById('espera-res'); if (!f || !r) return; var E = f.elements;
  function brl(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); return e; }
  function erro(c, t) { p(t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; [E.horas, E.ton].forEach(function (c) { c.removeAttribute('aria-invalid'); });
    var m = minutos(E.horas.value), t = parseFloat(E.ton.value.replace(',', '.'));
    if (!(m > 0 && m <= 43200)) return erro(E.horas, 'Escreva quanto tempo ficou parado. Exemplo: 8 ou 8:30');
    if (!(t > 0 && t <= 100)) return erro(E.ton, 'Escreva a capacidade do caminhão em toneladas, até 100. Exemplo: 30');
    var x = conta(m, t);
    if (!x.extra) { p('Ainda não há valor a cobrar', 'h2'); return p('São 5 horas de prazo, e você ficou ' + hm(m) + '. ' + (m < PRAZO ? 'Faltam ' + hm(PRAZO - m) + ' para começar a contar.' : 'A partir daqui, cada hora vale ' + brl(cent(t * VALOR)) + '.')); }
    p('Você tem ' + brl(x.valor) + ' para receber', 'h2');
    p('Foram ' + hm(x.extra) + ' além das 5 horas. Cada hora vale ' + brl(cent(t * VALOR)) + ' num caminhão de ' + String(t).replace('.', ',') + ' toneladas.');
    if (x.cheia) p('Se o contrato conta hora iniciada como hora cheia, são ' + brl(x.cheia) + '.');
    p('Mensagem para mandar', 'h3');
    var ta = document.createElement('textarea'), b = document.createElement('button'), a = document.createElement('a'); ta.readOnly = true; ta.setAttribute('aria-label', 'Mensagem para mandar');
    ta.value = 'Bom dia. O caminhão ficou ' + hm(m) + ' parado na carga/descarga, ' + hm(x.extra) + ' além do prazo de 5 horas da Lei 11.442/2007, art. 11, § 5º. São ' + String(t).replace('.', ',') + ' toneladas de capacidade a R$ 2,50 por tonelada/hora (ANTT, Nota Técnica SUROC 4102/2026): ' + brl(x.valor) + '. Tenho o registro da chegada e da saída. Como fazemos o acerto?';
    r.appendChild(ta); ta.style.height = ta.scrollHeight + 4 + 'px';
    b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copiar a mensagem';
    b.addEventListener('click', function () { function ok() { b.textContent = 'Copiado'; } function sel() { ta.focus(); ta.select(); b.textContent = 'Selecionado: agora copie'; } if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(ok, sel); else sel(); });
    a.className = 'btn btn-ghost'; a.href = '/piso-frete-antt/carta-cobranca-estadia/'; a.textContent = 'Fazer a carta com as datas';
    r.appendChild(b); r.appendChild(document.createTextNode(' ')); r.appendChild(a);
  });
})(typeof window !== 'undefined' ? window : globalThis);
