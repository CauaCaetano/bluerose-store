/* Frete abaixo do piso: diferença, teto da indenização (Lei 13.703/2018, art. 5º, § 4º) e multa da ANTT (Resolução 5.867/2020, art. 9º, I). Nada sai do aparelho. */
(function (root) {
  'use strict';
  function r2(n) { return Math.round((n + 1e-9) * 100) / 100; }
  function numero(s) { s = String(s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/\.\d{3}(\.|$)/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function conta(piso, pago) {
    var dif = r2(piso - pago); if (!(dif > 0)) return { ok: true, sobra: r2(pago - piso) };
    return { ok: false, dif: dif, teto: r2(piso * 2), multa: r2(Math.min(10500, Math.max(550, dif * 2))) };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { conta: conta, numero: numero }; return; }
  var f = document.getElementById('form-abaixo'), r = document.getElementById('res-abaixo'); if (!f || !r) return;
  function brl(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function el(tag, txt, cls) { var e = document.createElement(tag); if (txt) e.textContent = txt; if (cls) e.className = cls; return e; }
  function linha(t, a, b) { var tr = el('tr'), th = el('th', a); th.scope = 'row'; tr.appendChild(th); tr.appendChild(el('td', b, 'pf-n')); t.appendChild(tr); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.hidden = false; r.textContent = '';
    var a = f.elements.piso, b = f.elements.pago, piso = numero(a.value), pago = numero(b.value), ruim = !(piso > 0) ? a : !(pago >= 0) ? b : null;
    a.removeAttribute('aria-invalid'); b.removeAttribute('aria-invalid');
    if (ruim) { ruim.setAttribute('aria-invalid', 'true'); r.appendChild(el('p', ruim === a ? 'Escreva o piso da viagem. Se não sabe, use a calculadora do piso.' : 'Escreva quanto pagaram pelo frete.')); ruim.focus(); return; }
    var c = conta(piso, pago), t, tb, txt, p, w;
    if (c.ok) { r.appendChild(el('h2', 'O frete está dentro do piso')); r.appendChild(el('p', c.sobra ? 'Você recebeu ' + brl(c.sobra) + ' acima do mínimo.' : 'O valor é igual ao mínimo.')); return; }
    r.appendChild(el('h2', 'Faltaram ' + brl(c.dif)));
    t = el('table'); tb = el('tbody'); linha(tb, 'Diferença até o piso', brl(c.dif)); linha(tb, 'Indenização que a lei permite pedir', 'até ' + brl(c.teto)); linha(tb, 'Multa da ANTT para quem contratou', brl(c.multa)); t.appendChild(tb); r.appendChild(t);
    r.appendChild(el('p', 'A indenização é sua e quem define o valor é a Justiça, se não houver acordo. A multa vai para a ANTT.'));
    txt = 'Olá. O piso mínimo da ANTT para a viagem que fiz é ' + brl(piso) + ' e o frete pago foi ' + brl(pago) + '. Falta ' + brl(c.dif) + '. O piso é obrigatório pela Lei 13.703/2018, art. 5º, § 4º. Consegue acertar a diferença?';
    var l = el('label', 'Mensagem para quem contratou'), ta = el('textarea'); ta.rows = 6; ta.value = txt; ta.id = 'msg-abaixo'; l.htmlFor = ta.id; l.className = 'pf-rot'; r.appendChild(l); r.appendChild(ta);
    p = el('p', '', 'pf-copiar-bloco'); w = el('a', 'Mandar no WhatsApp', 'btn btn-primary'); w.target = '_blank'; w.rel = 'noopener';
    function liga() { w.href = 'https://wa.me/?text=' + encodeURIComponent(ta.value); } liga(); ta.addEventListener('input', liga); p.appendChild(w); r.appendChild(p);
    r.scrollIntoView({ block: 'nearest' });
  });
  // a calculadora do piso manda os dois valores depois do #, que não vai para o servidor
  var h = /^#piso=(\d+\.\d\d)&pago=(\d+\.\d\d)$/.exec(location.hash);
  if (h) { f.elements.piso.value = h[1].replace('.', ','); f.elements.pago.value = h[2].replace('.', ','); f.requestSubmit(); }
})(typeof window !== 'undefined' ? window : this);
