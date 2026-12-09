/* Calculadora do tempo de espera na carga/descarga. Regras (Lei 11.442/2007, art. 11, e ANTT):
 * prazo de 5 horas contadas da chegada (§ 5º); valor R$ 2,50 por tonelada/hora ou fração (ANTT, NT SUROC 4102/2026);
 * base = capacidade total do veículo (§ 7º). Como contar a fração não está detalhado: mostramos o valor proporcional exato. */
(function (raiz) {
  'use strict';
  var PRAZO_MIN = 300;
  var VALOR_TON_HORA = 2.5;

  function minutos(data, hora) {
    var d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data || ''), h = /^(\d{2}):(\d{2})$/.exec(hora || '');
    if (!d || !h) return NaN;
    return Date.UTC(+d[1], +d[2] - 1, +d[3], +h[1], +h[2]) / 60000;
  }
  function arred(v) { return Math.round(v * 100) / 100; }

  function calcular(e) {
    var ini = minutos(e.dataChegada, e.horaChegada), fim = minutos(e.dataLiberacao, e.horaLiberacao);
    var t = typeof e.toneladas === 'number' ? e.toneladas : parseFloat(String(e.toneladas || '').replace(',', '.'));
    if (isNaN(ini) || isNaN(fim)) return { erro: 'Preencha data e hora da chegada e da liberação.' };
    if (!(t > 0)) return { erro: 'Informe as toneladas (maior que zero).' };
    if (t > 100) return { erro: 'Confira as toneladas: o máximo aceito aqui é 100.' };
    if (fim < ini) return { erro: 'A liberação não pode ser antes da chegada.' };
    var total = fim - ini, exc = Math.max(0, total - PRAZO_MIN);
    var r = { totalMin: total, excedenteMin: exc, toneladas: t, valorTonHora: VALOR_TON_HORA, avisos: [] };
    r.valor = arred(exc / 60 * t * VALOR_TON_HORA);
    r.virouDia = Math.floor(ini / 1440) !== Math.floor(fim / 1440);
    if (exc === 0) { r.valor = 0; return r; }
    if (exc % 60 !== 0) {
      r.valorHoraIniciada = arred(Math.ceil(exc / 60) * t * VALOR_TON_HORA);
      r.avisos.push('A regra diz "tonelada/hora ou fração", mas não detalha como contar a fração. O valor acima é proporcional exato aos minutos. Se o contrato contar hora iniciada como hora cheia, o valor seria ' + brl(r.valorHoraIniciada) + '. Combine o critério por escrito.');
    }
    if (total > 24 * 60) r.avisos.push('A espera passou de 24 horas. Confira as datas e guarde as provas da chegada e da liberação.');
    return r;
  }
  function brl(v) { return 'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function hm(min) { var h = Math.floor(min / 60), m = min % 60; return h + 'h' + (m < 10 ? '0' : '') + m + 'min'; }
  function dbr(d) { var p = d.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function tonBr(t) { return String(t).replace('.', ','); }

  function resumo(e, r) {
    var l = [
      'Tempo de espera na carga/descarga',
      'Chegada: ' + dbr(e.dataChegada) + ' ' + e.horaChegada,
      'Liberação: ' + dbr(e.dataLiberacao) + ' ' + e.horaLiberacao,
      'Tempo total: ' + hm(r.totalMin),
      'Prazo sem cobrança: 5h (Lei 11.442/2007, art. 11, § 5º)',
      'Horas excedentes: ' + hm(r.excedenteMin),
      'Capacidade do veículo: ' + tonBr(r.toneladas) + ' t (art. 11, § 7º)',
      'Valor: ' + brl(r.valorTonHora) + ' por tonelada/hora (ANTT, Nota Técnica SUROC nº 4102/2026)',
      'Valor devido: ' + brl(r.valor) + (r.valorHoraIniciada ? ' (proporcional exato; contando hora iniciada como cheia: ' + brl(r.valorHoraIniciada) + ')' : '')
    ];
    l.push('Cálculo informativo. Confira o contrato e a regra vigente da ANTT.');
    return l.join('\n');
  }

  var api = { calcular: calcular, resumo: resumo, brl: brl, hm: hm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.TempoEspera = api;

  if (typeof document === 'undefined') return;
  var form = document.getElementById('form-espera');
  if (!form) return;
  var out = document.getElementById('res-espera'), msg = document.getElementById('msg-espera');
  var btn = document.getElementById('copiar-espera'), st = document.getElementById('copiar-st');
  var ultimo = null;
  function td(t) { var c = document.createElement('td'); c.textContent = t; return c; }
  function linha(a, b, c) { var tr = document.createElement('tr'), th = document.createElement('th'); th.scope = 'row'; th.textContent = a; tr.appendChild(th); tr.appendChild(td(b)); tr.appendChild(td(c)); return tr; }
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = form.elements;
    var e = { dataChegada: f.dc.value, horaChegada: f.hc.value, dataLiberacao: f.dl.value, horaLiberacao: f.hl.value, toneladas: f.t.value };
    var r = calcular(e);
    st.textContent = ''; msg.textContent = '';
    out.textContent = '';
    if (r.erro) { msg.textContent = r.erro; btn.hidden = true; ultimo = null; return; }
    ultimo = { e: e, r: r };
    var tb = document.createElement('tbody');
    tb.appendChild(linha('Tempo total no local', hm(r.totalMin) + (r.virouDia ? ' (passou da meia-noite)' : ''), 'Chegada até liberação'));
    tb.appendChild(linha('Horas além das 5 horas', hm(r.excedenteMin), 'Lei 11.442/2007, art. 11, § 5º (Planalto)'));
    tb.appendChild(linha('Valor por tonelada/hora', brl(r.valorTonHora), 'ANTT, Nota Técnica SUROC nº 4102/2026'));
    tb.appendChild(linha('Base de cálculo', tonBr(r.toneladas) + ' t', 'Art. 11, § 7º: capacidade total do veículo'));
    var tot = linha('Valor devido', brl(r.valor), 'Horas excedentes x toneladas x valor'); tot.className = 'pf-total'; tb.appendChild(tot);
    var tab = document.createElement('table'); tab.appendChild(tb);
    var cap = document.createElement('caption'); cap.textContent = r.excedenteMin ? 'Resultado' : 'Sem tempo de espera a cobrar: dentro das 5 horas'; tab.insertBefore(cap, tb);
    out.appendChild(tab);
    r.avisos.forEach(function (a) { var p = document.createElement('p'); p.className = 'pf-aviso'; p.textContent = a; out.appendChild(p); });
    btn.hidden = false;
  });
  btn.addEventListener('click', function () {
    if (!ultimo) return;
    var txt = resumo(ultimo.e, ultimo.r);
    function ok() { st.textContent = 'Cálculo copiado.'; }
    function falha() { st.textContent = 'Não consegui copiar. Selecione o resultado e copie.'; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, falha);
    else falha();
  });
})(typeof window !== 'undefined' ? window : globalThis);
