/* Vale-pedágio não antecipado: indenização de 2 vezes o frete (Lei 10.209/2001, art. 8º) e prazo de 12 meses da viagem (parágrafo único). Nada sai do aparelho. */
(function (root) {
  'use strict';
  function numero(s) { s = String(s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/\.\d{3}(\.|$)/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function dia(s) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3])) : null; }
  function limite(d) { var f = new Date(Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate())); if (f.getUTCMonth() !== d.getUTCMonth()) f = new Date(Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth() + 1, 0)); return f; }
  function conta(frete, viagem, hoje, varios) {
    var d = dia(viagem), h = dia(hoje), f = limite(d), dias = Math.round((f - h) / 864e5);
    return { futura: d > h, varios: !!varios, indeniza: Math.round(frete * 200) / 100, limite: f.toISOString().slice(0, 10), dias: dias, venceu: dias < 0 };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { conta: conta, numero: numero }; return; }
  var f = document.getElementById('form-pedagio'), r = document.getElementById('res-pedagio'); if (!f || !r) return;
  function brl(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function br(s) { return s.split('-').reverse().join('/'); }
  function el(tag, txt, cls) { var e = document.createElement(tag); if (txt) e.textContent = txt; if (cls) e.className = cls; return e; }
  function linha(t, a, b) { var tr = el('tr'), th = el('th', a); th.scope = 'row'; tr.appendChild(th); tr.appendChild(el('td', b, 'pf-n')); t.appendChild(tr); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.hidden = false; r.textContent = '';
    var a = f.elements.frete, b = f.elements.pedagio, v = f.elements.viagem, frete = numero(a.value), ped = numero(b.value), n = new Date();
    var hoje = n.getFullYear() + '-' + ('0' + (n.getMonth() + 1)).slice(-2) + '-' + ('0' + n.getDate()).slice(-2);
    var ruim = !(frete > 0) ? a : !(ped > 0) ? b : !dia(v.value) ? v : null, c, t, tb, l, ta, p, w;
    [a, b, v].forEach(function (x) { x.removeAttribute('aria-invalid'); });
    if (!ruim) { c = conta(frete, v.value, hoje, f.elements.carga.value === 'varios'); if (c.futura) ruim = v; }
    if (ruim) { ruim.setAttribute('aria-invalid', 'true'); r.appendChild(el('p', ruim === a ? 'Escreva o valor do frete.' : ruim === b ? 'Escreva quanto você pagou de pedágio.' : 'Escolha o dia em que a viagem foi feita.')); ruim.focus(); return; }
    if (c.varios) { r.appendChild(el('h2', 'Aqui o pedágio vem na cobrança do frete')); r.appendChild(el('p', 'Com carga de vários contratantes, a ANTT não obriga a adiantar o vale-pedágio. O valor é rateado por despacho, aparece no conhecimento de transporte e cada contratante paga a sua parte com o frete. Confira se os ' + brl(ped) + ' estão destacados.')); return; }
    if (c.venceu) { r.appendChild(el('h2', 'O prazo da indenização acabou em ' + br(c.limite))); r.appendChild(el('p', 'A lei dá 12 meses, contados da viagem. Fale com um advogado para saber se ainda há outro caminho.')); return; }
    r.appendChild(el('h2', 'A lei prevê ' + brl(c.indeniza) + ' de indenização'));
    t = el('table'); tb = el('tbody'); linha(tb, 'Pedágio que saiu do seu bolso', brl(ped)); linha(tb, 'Indenização, 2 vezes o frete', brl(c.indeniza)); linha(tb, 'Prazo para cobrar', br(c.limite)); t.appendChild(tb); r.appendChild(t);
    r.appendChild(el('p', c.dias < 60 ? 'Faltam ' + c.dias + (c.dias === 1 ? ' dia' : ' dias') + ' para o prazo acabar. Procure um advogado já.' : 'Sem acordo, quem decide é a Justiça. Um advogado ou o seu sindicato faz a cobrança.'));
    l = el('label', 'Mensagem para quem contratou', 'pf-rot'); ta = el('textarea'); ta.rows = 9; ta.id = 'msg-pedagio'; l.htmlFor = ta.id;
    ta.value = 'Olá. Na viagem de ' + br(v.value) + ' eu paguei ' + brl(ped) + ' de pedágio do meu bolso. Pela Lei 10.209/2001, o vale-pedágio é de quem contrata e tem de ser adiantado até o embarque, separado do frete. Consegue me devolver esse valor em até 5 dias? Tenho os comprovantes.';
    r.appendChild(l); r.appendChild(ta);
    p = el('p', '', 'pf-copiar-bloco'); w = el('a', 'Mandar no WhatsApp', 'btn btn-primary'); w.target = '_blank'; w.rel = 'noopener';
    function liga() { w.href = 'https://wa.me/?text=' + encodeURIComponent(ta.value); } liga(); ta.addEventListener('input', liga); p.appendChild(w); r.appendChild(p);
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : this);
