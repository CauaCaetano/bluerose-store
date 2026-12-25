/* MEI na virada de 2026 para 2027. Regra: LC 238/2026, Resolução CGSN 198/2026 e nota do Simples Nacional de 18/12/2026. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); var n = Number(s); return s && isFinite(n) ? n : NaN; }
  function cent(n) { return Math.round(n * 100) / 100; }
  /* mes: 0 = aberto antes de 2026; 1 a 12 = mês de abertura em 2026 */
  function conferir(valor, mes) {
    var m = mes ? 13 - mes : 12, lim = m === 12 ? 81000 : cent(6750 * m), lim20 = cent(lim * 1.2), novo = m === 12 ? 110000 : cent(9166.67 * m);
    var caso = valor <= lim ? 'dentro' : valor <= lim20 ? 'ate20' : valor <= novo ? 'pedir' : 'fora';
    return { caso: caso, meses: m, lim: lim, lim20: lim20, novo: novo, passou: Math.max(0, cent(valor - lim)) };
  }
  var API = { num: num, conferir: conferir };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  var f = document.getElementById('mei-teste'); if (!f) return;
  var r = document.getElementById('mei-resposta'), E = f.elements;
  function R(n) { return 'R$\u00a0' + n.toLocaleString('pt-BR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; E.valor.removeAttribute('aria-invalid');
    var v = num(E.valor.value);
    if (!(v >= 0)) { p('Escreva quanto vendeu em 2026, em reais. Exemplo: 85.000'); E.valor.setAttribute('aria-invalid', 'true'); E.valor.focus(); return; }
    var c = conferir(v, Number(E.mes.value)), prop = c.meses < 12 ? ' Como você abriu em 2026, o limite é proporcional a ' + (c.meses === 1 ? '1 mês' : c.meses + ' meses') + '.' : '';
    if (c.caso === 'dentro') {
      p('Você segue no MEI', 'h3'); p('O seu limite de 2026 era ' + R(c.lim) + ' e você vendeu ' + R(v) + '.' + prop + ' Em 2027 o limite sobe para R$\u00a0110\u00a0mil, sem precisar pedir nada.');
    } else if (c.caso === 'ate20') {
      p('Você continua no MEI, sem pedir', 'h3'); p('Passou ' + R(c.passou) + ' do limite de ' + R(c.lim) + ', dentro da folga de 20%.' + prop + ' A Receita mantém ou devolve você ao MEI em 1º de janeiro de 2027.');
      p('O que passou ainda paga imposto. O boleto sai na declaração anual do MEI, no começo de 2027.');
    } else if (c.caso === 'pedir') {
      p('Peça a volta ao MEI entre 4 e 29 de janeiro', 'h3'); p('Você passou de ' + R(c.lim20) + ', que é o limite com a folga de 20%, mas ficou até ' + R(c.novo) + '.' + prop + ' A volta não é automática: o pedido é feito no Portal do Simples Nacional, na opção pelo SIMEI.');
      p('O ano de 2026 precisa ser acertado como microempresa. Procure um contador antes de fazer o pedido.');
    } else {
      p('Em 2027 você não cabe no MEI', 'h3'); p('As vendas passaram de ' + R(c.novo) + '.' + prop + ' O caminho é a microempresa, em geral no Simples Nacional, com nota em toda venda. Procure um contador ainda em janeiro.');
    }
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
