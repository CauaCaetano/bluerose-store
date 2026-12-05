/* Marca do parceiro (white-label mínimo). Só age com ?parceiro=CODIGO (ou código já guardado neste aparelho).
   Sem código: não faz nada (nem busca o arquivo). ?parceiro= vazio ou "off" apaga o código guardado.
   Dados: parceiros/marcas.json. Troca nome/logo/cores/WhatsApp de suporte no login, no cabeçalho e na aba. */
(function () {
  'use strict';
  var CH = 'br-parceiro', cod = null;
  try {
    var q = new URLSearchParams(location.search);
    if (q.has('parceiro')) {
      var v = (q.get('parceiro') || '').toLowerCase();
      if (!v || v === 'off') localStorage.removeItem(CH); else if (/^[a-z0-9-]{1,40}$/.test(v)) cod = v;
    }
    if (!cod) cod = localStorage.getItem(CH);
  } catch (e) { /* sem localStorage: só vale o da URL */ }
  if (!cod || !/^[a-z0-9-]{1,40}$/.test(cod)) return;

  var me = document.currentScript, base = new URL('../parceiros/', me ? me.src : location.href);
  fetch(new URL('marcas.json', base), { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (todas) {
    var p = todas && Object.prototype.hasOwnProperty.call(todas, cod) ? todas[cod] : null;
    if (!p || !p.nome) { try { if (localStorage.getItem(CH) === cod) localStorage.removeItem(CH); } catch (e) { /* ok */ } return; }
    try { localStorage.setItem(CH, cod); } catch (e) { /* ok */ }
    aplicar(p, base);
  }).catch(function () { /* falhou: fica a marca padrão */ });

  function aplicar(p, base) {
    var cor = function (c) { return /^#[0-9a-f]{3,8}$/i.test(c || '') ? c : null; };
    var c1 = cor(p.cor_primaria), c2 = cor(p.cor_secundaria), nome = String(p.nome).slice(0, 60);
    var logo = null;
    try { var u = new URL(p.logo || '', base); if (p.logo && u.origin === location.origin && u.pathname.indexOf('/parceiros/logos/') >= 0) logo = u.href; } catch (e) { /* ok */ }
    var wa = String(p.whatsapp_suporte || '').replace(/\D/g, '');
    var porta = false;

    var css = document.createElement('style');
    css.textContent = ':root{' + (c1 ? '--parceiro-primaria:' + c1 + ';' : '') + (c2 ? '--parceiro-secundaria:' + c2 + ';' : '') + '}' +
      (c1 ? '.p-bt:not(.p-bt-2){background:var(--parceiro-primaria)!important}.p-bt-2{color:var(--parceiro-primaria)!important;border-color:var(--parceiro-primaria)!important}.p-links a,.p-sub a{color:var(--parceiro-primaria)}' : '') +
      '.p-topo img[data-parceiro]{background:#fff}';
    document.head.appendChild(css);
    if (c1) { var tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.setAttribute('content', c1); }
    if (logo) { var ic = document.querySelector('link[rel~="icon"]'); if (ic) ic.setAttribute('href', logo); }

    var pend = false, obs;
    function passar() {
      pend = false; if (obs) obs.disconnect();
      var por = document.getElementById('porta'); porta = !!por;
      // título da aba
      var t = document.title;
      if (t.indexOf('Blue Rose') >= 0) t = t.split('Blue Rose').join(nome);
      if (porta && t.indexOf(nome) !== 0) t = t.replace(/^[^·]+/, nome + ' ');
      if (t !== document.title) document.title = t;
      // cabeçalho da porta: nome do parceiro em cima, produto embaixo; logo do parceiro
      var topo = document.querySelector('.p-topo');
      if (topo) {
        var b = topo.querySelector('b'), s = topo.querySelector('small');
        if (b && b.textContent !== nome) { if (s) s.textContent = b.textContent; b.textContent = nome; }
        var im = topo.querySelector('img'); if (im && logo && im.getAttribute('src') !== logo) { im.setAttribute('src', logo); im.setAttribute('data-parceiro', '1'); }
      }
      // logo do cabeçalho do app
      if (logo && !porta) document.querySelectorAll('.marca img').forEach(function (im) { if (im.getAttribute('src') !== logo) { im.setAttribute('src', logo); im.setAttribute('alt', nome); im.hidden = false; var sv = im.parentNode.querySelector('svg.topo-p'); if (sv) sv.style.display = 'none'; } });
      // textos "Blue Rose"
      var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: function (n) { var pt = n.parentNode && n.parentNode.nodeName; return pt === 'SCRIPT' || pt === 'STYLE' || pt === 'TEXTAREA' ? NodeFilter.FILTER_REJECT : (n.nodeValue.indexOf('Blue Rose') >= 0 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP); } });
      var ns = [], n; while ((n = w.nextNode())) ns.push(n);
      ns.forEach(function (x) { x.nodeValue = x.nodeValue.split('Blue Rose').join(nome); });
      document.querySelectorAll('img[alt="Blue Rose"]').forEach(function (im) { im.setAttribute('alt', nome); });
      // suporte por WhatsApp
      if (wa) document.querySelectorAll('a[href*="wa.me/"]').forEach(function (a) { var h = a.getAttribute('href'), nv = h.replace(/wa\.me\/\d+/, 'wa.me/' + wa); if (nv !== h) a.setAttribute('href', nv); });
      if (wa && window.BR_WA) window.BR_WA = wa;
      ligar();
    }
    function agendar() { if (!pend) { pend = true; requestAnimationFrame(passar); } }
    function ligar() { if (!obs) obs = new MutationObserver(agendar); obs.observe(document.body, { childList: true, subtree: true, characterData: true }); }
    if (document.body) passar(); else document.addEventListener('DOMContentLoaded', passar);
  }
})();
