/*
 * Últimos 5 cálculos do plano grátis, guardados só neste navegador (localStorage). Sem login e sem envio de nada.
 * Lê window.PISO_ULTIMO (preenchido por piso.js a cada cálculo) e reabre pelo window.PISO_PREENCHER.
 * Não mexe no piso.js nem no piso-pro.js. O histórico na conta (Piso Pro) continua separado.
 */
(function () {
  'use strict';
  var CHAVE = 'br-piso-ultimos', MAX = 5;
  var $ = function (id) { return document.getElementById(id); };
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  var kmf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  var ultimoVisto = null;

  function ler() {
    try { var a = JSON.parse(localStorage.getItem(CHAVE) || '[]'); return Array.isArray(a) ? a.filter(valido).slice(0, MAX) : []; } catch (e) { return []; }
  }
  function gravar(a) { try { localStorage.setItem(CHAVE, JSON.stringify(a.slice(0, MAX))); return true; } catch (e) { return false; } }
  function valido(x) {
    return x && typeof x.carga === 'string' && typeof x.tabela === 'string' && isFinite(x.eixos) && isFinite(x.km) && x.km > 0 && isFinite(x.total);
  }
  function mesmo(a, b) { return a.carga === b.carga && a.tabela === b.tabela && a.eixos === b.eixos && a.km === b.km && !!a.rv === !!b.rv && (a.kmRet || null) === (b.kmRet || null); }
  function el(tag, txt, cls) { var e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; }

  function desenhar() {
    var box = $('ult-local'), ul = $('ult-lista'); if (!box || !ul) return;
    var a = ler(); ul.textContent = '';
    box.hidden = !a.length;
    a.forEach(function (d) {
      var li = el('li', null, 'pf-h-item'), t = el('div', null, 'pf-h-txt');
      t.appendChild(el('strong', brl.format(d.total)));
      t.appendChild(el('span', (d.nomeCarga || d.carga) + ', ' + d.eixos + ' eixos, tabela ' + d.tabela + ', ' + kmf.format(d.km) + ' km' + (d.rv ? ', com retorno vazio' : '')));
      li.appendChild(t);
      var b = el('button', 'Abrir', 'btn pf-h-bt'); b.type = 'button';
      b.addEventListener('click', function () { if (window.PISO_PREENCHER) window.PISO_PREENCHER(d); var f = $('form-calc'); if (f) f.scrollIntoView(); });
      li.appendChild(b); ul.appendChild(li);
    });
  }

  function guardar() {
    var u = window.PISO_ULTIMO, res = $('res');
    if (!u || !res || res.hidden || u === ultimoVisto || !valido(u)) return;
    ultimoVisto = u;
    var item = { carga: u.carga, nomeCarga: String(u.nomeCarga || '').slice(0, 60), tabela: u.tabela, eixos: u.eixos, km: u.km, rv: !!u.rv, kmRet: u.rv ? u.kmRet : null, total: u.total, t: Date.now() };
    var a = ler().filter(function (x) { return !mesmo(x, item); });
    a.unshift(item); gravar(a); desenhar();
  }

  function iniciar() {
    var f = $('form-calc'); if (!f) return;
    f.addEventListener('submit', function () { setTimeout(guardar, 0); }); // espera o piso.js terminar o cálculo
    var l = $('ult-limpar');
    if (l) l.addEventListener('click', function () { try { localStorage.removeItem(CHAVE); } catch (e) { /* ok */ } desenhar(); });
    desenhar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
