/*
 * Calculadora do piso minimo de frete (ANTT). Conta no navegador, sem enviar nada do calculo.
 * Coeficientes em dados/coeficientes.json (Portaria SUROC 22/2026). Piso = distancia x CCD + CC.
 * Retorno vazio obrigatorio = 0,92 x distancia de retorno x CCD (Res. ANTT 5.867/2020, art. 5, par. 6).
 * O unico envio de rede e o cadastro opcional de e-mail (js/alerta.js).
 */
(function () {
  'use strict';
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
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 2.800 = dois mil e oitocentos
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
    $('res').hidden = true; $('copiar').disabled = true; $('bloco-copiar').hidden = true; msg('');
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
    var linhas = [['Deslocamento', kmf.format(km) + ' km × R$ ' + n4.format(ccd) + ' (CCD)', brl.format(desloc)],
      ['Carga e descarga', 'CC da tabela ' + tab + ', ' + eixos + ' eixos', brl.format(cc)],
      ['Piso de ida', 'deslocamento + CC', brl.format(ida)]];
    linha(corpo, linhas[0][0], linhas[0][1], linhas[0][2]);
    linha(corpo, linhas[1][0], linhas[1][1], linhas[1][2]);
    linha(corpo, linhas[2][0], linhas[2][1], linhas[2][2], rv ? '' : 'pf-total');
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
      linhas.push(['Retorno vazio obrigatório', '0,92 × ' + kmf.format(kmRet) + ' km × R$ ' + n4.format(ccd), brl.format(vol)], ['Piso total', 'ida + retorno vazio', brl.format(total)]);
      texto.push('Retorno vazio: 0,92 x ' + kmf.format(kmRet) + ' x ' + n4.format(ccd) + ' = ' + brl.format(vol));
      texto.push('Piso total: ' + brl.format(total));
    }
    comparar(total, texto);
    texto.push('Sem pedágio, que deve ser somado. Calculadora Blue Rose, confira em calculadorafrete.antt.gov.br');
    tb.appendChild(corpo);
    ultimoTexto = texto.join('\n');
    // usado pelo Piso Pro (historico e PDF): so os numeros e as linhas da conta
    window.PISO_ULTIMO = { carga: carga, nomeCarga: nomeCarga, tabela: tab, eixos: eixos, km: km, rv: rv, kmRet: rv ? kmRet : null, total: total, linhas: linhas, texto: ultimoTexto };
    $('nota-eixo').hidden = eixos !== 8;
    $('res').hidden = false; $('copiar').disabled = false; $('bloco-copiar').hidden = false;
    $('zap-res').href = 'https://wa.me/?text=' + encodeURIComponent(ultimoTexto);
    $('copiar-st').textContent = '';
    if ($('res').getBoundingClientRect().top > window.innerHeight * 0.55) $('res').scrollIntoView();
  }

  // oferta x piso (Lei 13.703/2018, art. 5, par. 4, na redacao da Lei 15.485/2026: ate 2 vezes o piso)
  function comparar(total, texto) {
    var p = $('oferta-res'); if (!p) return;
    var v = $('oferta').value.trim(), of = lerNum(v.replace(/R\$/i, ''));
    p.hidden = v === ''; p.className = 'pf-oferta'; p.textContent = '';
    if (v === '') return;
    if (!(of > 0)) { p.appendChild(el('strong', 'Confira o valor oferecido.')); return; }
    var falta = arred(total - of);
    if (falta > 0) {
      p.classList.add('pf-abaixo');
      p.appendChild(el('strong', 'Abaixo do piso: faltam ' + brl.format(falta) + '.'));
      p.appendChild(el('span', 'Ofereceram ' + brl.format(of) + ' e o piso é ' + brl.format(total) + ', sem pedágio. Quem contrata abaixo do piso pode ter de indenizar o transportador em até 2 vezes o piso da viagem, além da multa.'));
      var lk = el('a', 'Já fez essa viagem? Veja como cobrar'); lk.href = 'guias/multa-pagar-abaixo-piso-frete-antt#piso=' + total.toFixed(2) + '&pago=' + of.toFixed(2); p.appendChild(lk);
      texto.push('Oferta: ' + brl.format(of) + '. Faltam ' + brl.format(falta) + ' para o piso (Lei 13.703/2018, art. 5º, § 4º).');
    } else {
      p.classList.add('pf-acima');
      p.appendChild(el('strong', falta === 0 ? 'A oferta é igual ao piso.' : 'A oferta passa do piso em ' + brl.format(-falta) + '.'));
      p.appendChild(el('span', 'Confira se o pedágio está por fora. Se ele estiver dentro da oferta, tire o pedágio e calcule de novo.'));
      texto.push('Oferta: ' + brl.format(of) + ', igual ou acima do piso.');
    }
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

  function iniciar() {
    var sc = $('carga'), st = $('tabela'), se = $('eixos');
    D.cargas.forEach(function (c) { var o = el('option', c.nome); o.value = c.id; sc.appendChild(o); });
    Object.keys(D.tabelas).forEach(function (k) { var o = el('option', { A: 'De quem transporta', B: 'De quem contrata', C: 'De quem transporta, em alto desempenho', D: 'De quem contrata, em alto desempenho' }[k] + ' (Tabela ' + k + ')'); o.value = k; st.appendChild(o); });
    [2, 3, 4, 5, 6, 7, 8, 9].forEach(function (e) { var o = el('option', e === 8 ? '8 (usa a faixa de 7)' : String(e)); o.value = String(e); se.appendChild(o); });
    sc.value = 'carga_geral'; st.value = 'A'; se.value = '5';
    $('data-vig').textContent = '30 de setembro de 2026';
    $('rv').addEventListener('change', function () { $('bloco-ret').hidden = !$('rv').checked; });
    $('form-calc').addEventListener('submit', function (e) { e.preventDefault(); calcular(); });
    $('copiar').addEventListener('click', copiar);
  }

  // o Piso Pro reabre um cálculo do histórico pelos mesmos campos do formulário
  window.PISO_PREENCHER = function (d) {
    if (!D || !d) return;
    $('carga').value = d.carga; $('tabela').value = d.tabela; $('eixos').value = String(d.eixos);
    $('km').value = String(d.km).replace('.', ',');
    $('rv').checked = !!d.rv; $('bloco-ret').hidden = !d.rv; $('km-ret').value = d.rv && d.kmRet ? String(d.kmRet).replace('.', ',') : '';
    calcular();
  };

  // veio de um guia com a viagem já escrita: preenche e responde
  function veio() {
    var v = null; try { v = JSON.parse(sessionStorage.getItem('piso-veio') || 'null'); sessionStorage.removeItem('piso-veio'); } catch (e) { v = null; }
    if (!v || !(v.km > 0)) return;
    $('oferta').value = String(v.oferta || ''); window.PISO_PREENCHER(v); ($('res').hidden ? $('form-calc') : $('res')).scrollIntoView();
  }

  fetch('dados/coeficientes.json?v=1', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (j) { D = j; iniciar(); veio(); })
    .catch(function () { msg('Não consegui carregar a tabela de coeficientes. Recarregue a página.'); });
})();
