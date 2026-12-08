/*
 * Calculadora do piso minimo de frete (ANTT). Conta no navegador, sem enviar nada do calculo.
 * Coeficientes em dados/coeficientes.json (Portaria SUROC 22/2026). Piso = distancia x CCD + CC.
 * Retorno vazio obrigatorio = 0,92 x distancia de retorno x CCD (Res. ANTT 5.867/2020, art. 5, par. 6).
 * O unico envio de rede e o cadastro opcional de e-mail (tabela frete_antt_leads, so INSERT, chave publica).
 */
(function () {
  'use strict';
  var BASE = 'https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/';
  var CHAVE = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5'; // chave publica (anon); a service_role nunca vai ao front
  var D = null, ultimoTexto = '';
  var $ = function (id) { return document.getElementById(id); };
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  var n4 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  var n2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var kmf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

  function lerNum(s) {
    s = String(s == null ? '' : s).trim().replace(/\s/g, '');
    if (!s) return NaN;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  }
  function arred(v) { return Math.round(v * 100 + 1e-7) / 100; }
  function el(tag, txt, cls) { var e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; }
  function linha(tbody, rot, formula, valor, cls) {
    var tr = el('tr', null, cls);
    tr.appendChild(el('th', rot)); tr.lastChild.scope = 'row';
    tr.appendChild(el('td', formula));
    tr.appendChild(el('td', valor, 'pf-n'));
    tbody.appendChild(tr);
  }
  function msg(t) { $('aviso-form').textContent = t || ''; }

  // eixo 8 nao existe na tabela: regra da ANTT usa a quantidade imediatamente inferior.
  function eixoTabela(e) { return e === 8 ? 7 : e; }

  function calcular() {
    if (!D) return;
    var carga = $('carga').value, tab = $('tabela').value, eixos = Number($('eixos').value);
    var km = lerNum($('km').value);
    var rv = $('rv').checked, kmRet = $('km-ret').value.trim() === '' ? km : lerNum($('km-ret').value);
    $('res').hidden = true; $('copiar').disabled = true; msg('');
    if (!(km > 0) || km > 20000) { msg('Digite a distância em km (de 1 a 20.000).'); return; }
    if (rv && !(kmRet > 0 && kmRet <= 20000)) { msg('Digite a distância de retorno em km.'); return; }
    var chave = String(eixoTabela(eixos));
    var c = D.tabelas[tab].coeficientes[carga];
    if (!c || c.ccd[chave] == null) {
      msg('A tabela ' + tab + ' não traz coeficiente para essa carga com ' + eixos + ' eixos (a ANTT deixa a célula vazia: configuração de eixos que não existe no mercado). Escolha outra combinação ou outra tabela.');
      return;
    }
    var ccd = c.ccd[chave], cc = c.cc[chave];
    var desloc = arred(km * ccd), ida = arred(desloc + cc);
    var nomeCarga = D.cargas.filter(function (x) { return x.id === carga; })[0].nome;
    var tb = $('tab-res'); tb.textContent = '';
    var cab = el('thead'); var trc = el('tr');
    ['Etapa', 'Conta', 'Valor'].forEach(function (t) { trc.appendChild(el('th', t)); }); cab.appendChild(trc); tb.appendChild(cab);
    var corpo = el('tbody');
    linha(corpo, 'Deslocamento', kmf.format(km) + ' km × R$ ' + n4.format(ccd) + ' (CCD)', brl.format(desloc));
    linha(corpo, 'Carga e descarga', 'CC da tabela ' + tab + ', ' + eixos + ' eixos', brl.format(cc));
    linha(corpo, 'Piso de ida', 'deslocamento + CC', brl.format(ida), rv ? '' : 'pf-total');
    var total = ida, texto = [
      'Piso mínimo de frete ANTT (Portaria SUROC 22/2026, vigente desde 30/09/2026)',
      nomeCarga + ', ' + eixos + ' eixos, tabela ' + tab + ', ' + kmf.format(km) + ' km',
      'Deslocamento: ' + kmf.format(km) + ' x ' + n4.format(ccd) + ' = ' + brl.format(desloc),
      'Carga e descarga (CC): ' + brl.format(cc),
      'Piso de ida: ' + brl.format(ida)
    ];
    if (rv) {
      var vol = arred(0.92 * kmRet * ccd);
      total = arred(ida + vol);
      linha(corpo, 'Retorno vazio obrigatório', '0,92 × ' + kmf.format(kmRet) + ' km × R$ ' + n4.format(ccd), brl.format(vol));
      linha(corpo, 'Piso total', 'ida + retorno vazio', brl.format(total), 'pf-total');
      texto.push('Retorno vazio: 0,92 x ' + kmf.format(kmRet) + ' x ' + n4.format(ccd) + ' = ' + brl.format(vol));
      texto.push('Piso total: ' + brl.format(total));
    }
    texto.push('Sem pedágio, que deve ser somado. Calculadora Blue Rose, confira em calculadorafrete.antt.gov.br');
    tb.appendChild(corpo);
    ultimoTexto = texto.join('\n');
    $('nota-eixo').hidden = eixos !== 8;
    $('res').hidden = false; $('copiar').disabled = false;
    $('copiar-st').textContent = '';
  }

  function copiar() {
    var st = $('copiar-st');
    function ok() { st.textContent = 'Copiado.'; }
    function falha() { st.textContent = 'Não consegui copiar. Selecione a tabela e copie com Ctrl+C.'; }
    if (!ultimoTexto) return;
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ultimoTexto).then(ok, falha);
    else {
      var ta = el('textarea'); ta.value = ultimoTexto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? ok() : falha(); } catch (e) { falha(); }
      document.body.removeChild(ta);
    }
  }

  function enviarLead(ev) {
    ev.preventDefault();
    var f = ev.target, st = $('lead-st'), email = f.email.value.trim();
    st.className = 'pf-lead-st';
    if (f.site.value) { st.className = 'pf-lead-st ok'; st.textContent = 'Pronto.'; return; } // campo-isca preenchido por robo
    if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email) || email.length < 6 || email.length > 120) { st.className = 'pf-lead-st erro'; st.textContent = 'Confira o e-mail.'; return; }
    var corpo = { email: email, interesse: f.interesse.value || null, origem: 'frete-antt' };
    var b = f.querySelector('button'); b.disabled = true; st.textContent = 'Enviando…';
    fetch(BASE + 'frete_antt_leads', {
      method: 'POST',
      headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(corpo)
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      st.className = 'pf-lead-st ok'; st.textContent = 'Anotado. Avisamos neste e-mail quando o histórico, o PDF e o cálculo em lote saírem.'; f.reset();
    }).catch(function () { st.className = 'pf-lead-st erro'; st.textContent = 'Não consegui registrar agora. Tente de novo em instantes.'; })
      .then(function () { b.disabled = false; });
  }

  function iniciar() {
    var sc = $('carga'), st = $('tabela'), se = $('eixos');
    D.cargas.forEach(function (c) { var o = el('option', c.nome); o.value = c.id; sc.appendChild(o); });
    Object.keys(D.tabelas).forEach(function (k) { var o = el('option', 'Tabela ' + k + ': ' + D.tabelas[k].nome); o.value = k; st.appendChild(o); });
    [2, 3, 4, 5, 6, 7, 8, 9].forEach(function (e) { var o = el('option', e === 8 ? '8 (usa a faixa de 7)' : String(e)); o.value = String(e); se.appendChild(o); });
    sc.value = 'carga_geral'; st.value = 'A'; se.value = '5';
    $('data-vig').textContent = '30 de setembro de 2026';
    $('rv').addEventListener('change', function () { $('bloco-ret').hidden = !$('rv').checked; });
    $('form-calc').addEventListener('submit', function (e) { e.preventDefault(); calcular(); });
    $('copiar').addEventListener('click', copiar);
    $('form-lead').addEventListener('submit', enviarLead);
  }

  fetch('dados/coeficientes.json?v=1', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (j) { D = j; iniciar(); })
    .catch(function () { msg('Não consegui carregar a tabela de coeficientes. Recarregue a página.'); });
})();
