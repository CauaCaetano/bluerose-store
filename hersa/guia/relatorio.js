/* Relatório de uma aplicação com drone para mandar ao produtor, com os dados do art. 10 da Portaria MAPA 298/2021. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function n2(n) { return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 }); }
  function data(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
  function monta(o) {
    var falta = [], l = ['RELATÓRIO DE APLICAÇÃO COM DRONE', ''];
    function linha(nome, v) { if (v) l.push(nome + ': ' + v); else falta.push(nome.toLowerCase()); }
    var ha = num(o.ha), dose = num(o.dose), calda = num(o.calda);
    linha('Produtor', o.produtor); linha('Talhão ou fazenda', o.local); linha('Cultura', o.cultura);
    linha('Área aplicada', ha > 0 ? n2(ha) + ' ha' : ''); linha('Data', data(o.dia));
    linha('Horário', o.inicio && o.fim ? o.inicio + ' às ' + o.fim : ''); l.push('');
    linha('Produto', o.produto); linha('Dose', dose > 0 ? n2(dose) + ' ' + o.un + '/ha' + (ha > 0 ? ' (total de ' + n2(dose * ha) + ' ' + o.un + ')' : '') : '');
    linha('Calda', calda > 0 ? n2(calda) + ' L/ha' + (ha > 0 ? ' (total de ' + n2(calda * ha) + ' L)' : '') : ''); l.push('');
    linha('Temperatura', o.temp ? o.temp + ' °C' : ''); linha('Umidade do ar', o.umid ? o.umid + '%' : ''); linha('Vento', o.vento);
    linha('Altura do voo', o.altura ? o.altura + ' m' : ''); linha('Drone e ponta', o.drone); linha('Piloto', o.piloto);
    if (o.obs) l.push('', 'Observações: ' + o.obs);
    l.push('', 'Mapa da aplicação em anexo.', 'Responda "recebido" para confirmar.');
    return { texto: l.join('\n').replace(/\n{3,}/g, '\n\n'), falta: falta };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { monta: monta }; return; }
  var f = document.getElementById('rel-form'), r = document.getElementById('rel-res'); if (!f || !r) return; var E = f.elements;
  function el(tag, t) { var e = document.createElement(tag); e.textContent = t; r.appendChild(e); return e; }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; E.ha.removeAttribute('aria-invalid');
    if (!(num(E.ha.value) > 0)) { el('p', 'Escreva a área em hectares. Exemplo: 40'); E.ha.setAttribute('aria-invalid', 'true'); return E.ha.focus(); }
    var o = {}; [].forEach.call(E, function (c) { if (c.name) o[c.name] = c.value.trim(); });
    var x = monta(o); el('h2', x.falta.length ? 'Quase pronto' : 'Pronto para mandar');
    if (x.falta.length) el('p', 'Ainda falta: ' + x.falta.join(', ') + '. O que ficou vazio não aparece no texto.');
    var ta = document.createElement('textarea'), b = document.createElement('button'), q = document.createElement('p'), a = document.createElement('a'), w = document.createElement('p');
    ta.value = x.texto; ta.setAttribute('aria-label', 'Relatório da aplicação'); r.appendChild(ta); ta.style.height = ta.scrollHeight + 4 + 'px';
    b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copiar o relatório';
    b.addEventListener('click', function () { function ok() { b.textContent = 'Copiado'; } function sel() { ta.focus(); ta.select(); b.textContent = 'Selecionado: agora copie'; } if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(ok, sel); else sel(); });
    q.appendChild(b); r.appendChild(q); el('p', 'No Hersa você preenche uma vez e guarda o registro de cada voo.'); a.className = 'btn btn-primary'; a.href = '/hersa'; a.textContent = 'Ver o Hersa'; w.appendChild(a); r.appendChild(w);
  });
})(typeof window !== 'undefined' ? window : globalThis);
