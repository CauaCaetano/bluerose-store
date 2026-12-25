/* MEI caminhoneiro em 2027: 12% do salário mínimo (Decreto 13.219/2026) mais ICMS e ISS; limite do art. 18-F da LC 123. Nada sai do aparelho. */
(function (root) {
  'use strict';
  var INSS = 209.16, LIMITE = 251600, TIPO = { fora: 1, cidade: 5, especial: 6 };
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); var n = Number(s); return s && isFinite(n) ? n : NaN; }
  function cent(n) { return Math.round(n * 100) / 100; }
  function conferir(mes, tipo) {
    var ano = cent(mes * 12), b = cent(INSS + TIPO[tipo]);
    return { ano: ano, boleto: b, marco: cent(b + 1), folga: cent(LIMITE - ano), caso: ano <= LIMITE ? 'cabe' : ano <= LIMITE * 1.2 ? 'ate20' : 'fora' };
  }
  var API = { num: num, conferir: conferir };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  var f = document.getElementById('form-mei'), r = document.getElementById('res-mei'); if (!f || !r) return;
  function R(n) { return 'R$\u00a0' + n.toLocaleString('pt-BR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; var c = f.elements.mes; c.removeAttribute('aria-invalid');
    var v = num(c.value); if (!(v > 0)) { p('Escreva quanto você recebe de frete por mês, em reais. Exemplo: 18.000'); c.setAttribute('aria-invalid', 'true'); c.focus(); return; }
    var d = conferir(v, f.elements.tipo.value);
    p(d.caso === 'cabe' ? 'Cabe no MEI caminhoneiro' : d.caso === 'ate20' ? 'Passa do limite' : 'Não cabe no MEI caminhoneiro', 'h2');
    p('Nesse ritmo você fecha o ano com ' + R(d.ano) + '. O limite é ' + R(LIMITE) + '.' + (d.folga >= 0 ? ' Sobram ' + R(d.folga) + '.' : ' Passa ' + R(-d.folga) + '.'));
    if (d.caso === 'cabe') p('O boleto fica em ' + R(d.boleto) + ' por mês em janeiro e fevereiro de 2027, e em ' + R(d.marco) + ' quando entrar o R$\u00a01 dos impostos novos, previsto para março.');
    else if (d.caso === 'ate20') p('Passando até 20%, você sai do MEI em janeiro do ano seguinte e paga imposto sobre o que passou. Fale com um contador antes de chegar lá.');
    else p('Passando mais de 20%, a saída do MEI vale desde janeiro do mesmo ano, com imposto sobre tudo. O caminho é a microempresa. Procure um contador.');
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
