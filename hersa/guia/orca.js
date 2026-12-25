/* Orçamento de um serviço de pulverização: dia de trabalho + estrada + margem. Nada do que a pessoa digita sai do aparelho. */
(function (root) {
  'use strict';
  function r2(n) { return Math.round((n + 1e-9) * 100) / 100; }
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function orca(ha, haDia, custoDia, km, custoKm, margem) {
    var dias = Math.ceil(ha / haDia - 1e-9), equipe = r2(dias * custoDia), estrada = r2(km * 2 * dias * custoKm), custo = r2(equipe + estrada), preco = r2(custo / (1 - margem / 100));
    return { dias: dias, equipe: equipe, estrada: estrada, custo: custo, preco: preco, porHa: r2(preco / ha), minHa: r2(custo / ha) };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { orca: orca, num: num }; return; }
  var f = document.getElementById('orca-form'), r = document.getElementById('orca-res'); if (!f || !r) return;
  var E = f.elements;
  function R(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function el(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); return e; }
  var C = [['ha', 'Escreva a área em hectares. Exemplo: 40', 1], ['haDia', 'Escreva quantos hectares você faz num dia de campo. Exemplo: 30', 1], ['custoDia', 'Escreva quanto custa um dia seu de trabalho, com equipe, gerador, drone e bateria. Exemplo: 1.500', 1], ['km', 'Escreva a distância até a fazenda, em km. Se é perto, ponha 0.', 0], ['custoKm', 'Escreva quanto custa cada km do seu carro. Exemplo: 1,50', 0], ['margem', 'Escreva a margem em %, de 0 a 80. Exemplo: 30', 0]];
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; var v = {}, i, c;
    for (i = 0; i < C.length; i++) E[C[i][0]].removeAttribute('aria-invalid');
    for (i = 0; i < C.length; i++) { c = C[i]; v[c[0]] = num(E[c[0]].value); if (!(v[c[0]] >= 0) || (c[2] && !v[c[0]]) || (c[0] === 'margem' && v.margem > 80)) { el(c[1]); E[c[0]].setAttribute('aria-invalid', 'true'); return E[c[0]].focus(); } }
    var x = orca(v.ha, v.haDia, v.custoDia, v.km, v.custoKm, v.margem);
    el('Cobre ' + R(x.porHa) + ' por hectare', 'h2');
    el('O serviço sai por ' + R(x.preco) + '. O seu custo é ' + R(x.custo) + ': ' + (x.dias === 1 ? '1 dia' : x.dias + ' dias') + ' de trabalho (' + R(x.equipe) + ')' + (x.estrada ? ' e a estrada, ida e volta (' + R(x.estrada) + ')' : '') + '.');
    el('Abaixo de ' + R(x.minHa) + ' por hectare você paga para trabalhar.');
    if (x.porHa > 180) el('Está acima da faixa de R$ 85 a R$ 180 mais publicada. Junte áreas vizinhas no mesmo dia para dividir a estrada e a diária.');
    else if (x.porHa < 85) el('Está abaixo de R$ 85, o menor preço publicado na tabela desta página. Confira se o custo do dia inclui bateria, manutenção e parcela do drone.');
    var a = el('Fazer o orçamento no Hersa', 'a'); a.className = 'btn btn-primary'; a.href = '/hersa';
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
