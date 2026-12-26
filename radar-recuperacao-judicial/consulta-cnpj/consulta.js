/* Consulta de CNPJs em recuperação judicial ou falência. A lista vem inteira para o aparelho e a conferência é feita aqui: os CNPJs colados não são enviados. */
(function (root) {
  'use strict';
  // CNPJ novo pode ter letra nas 12 primeiras posições; o valor de cada caractere é o código dele menos 48
  function valido(c) {
    if (!/^[A-Z0-9]{12}\d{2}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
    function dv(n) { for (var s = 0, p = n - 7, i = 0; i < n; i++) { s += (c.charCodeAt(i) - 48) * p; p = p === 2 ? 9 : p - 1; } s %= 11; return s < 2 ? 0 : 11 - s; }
    return dv(12) === +c[12] && dv(13) === +c[13];
  }
  // Acha os CNPJs em qualquer texto: com pontos, sem pontos, colado de planilha, com zeros da esquerda perdidos
  function le(texto) {
    var bons = [], ruins = [], visto = {}, t = String(texto || '').toUpperCase();
    function poe(c, cru) { if (valido(c)) { if (!visto[c]) { visto[c] = 1; bons.push(c); } } else if (!visto['x' + cru]) { visto['x' + cru] = 1; ruins.push(cru); } }
    t = t.replace(/[A-Z0-9]{2}\.[A-Z0-9]{3}\.[A-Z0-9]{3}\/[A-Z0-9]{4}-\d{2}/g, function (m) { poe(m.replace(/[^A-Z0-9]/g, ''), m); return ' '; });
    (t.match(/[A-Z0-9]+/g) || []).forEach(function (p) {
      if (/^[A-Z0-9]{12}\d{2}$/.test(p) && /\d/.test(p.slice(0, 12))) poe(p, p);
      else if (/^\d{12,13}$/.test(p)) { var z = ('00' + p).slice(-14); if (valido(z)) poe(z, p); else ruins.push(p); }
    });
    return { bons: bons, ruins: ruins };
  }
  function indice(receita, djen) {
    var ix = {};
    (receita.e || []).forEach(function (r) { ix[r[0].slice(0, 8)] = { empresa: r[1], sit: r[2], data: r[3], uf: r[4], cidade: r[5], processo: '' }; });
    (djen || []).forEach(function (r) {
      var k = String(r.cnpj || '').slice(0, 8); if (k.length !== 8) return;
      var a = ix[k], s = r.situacao_nome === 'falencia' ? 1 : 0;
      if (!a) ix[k] = { empresa: r.empresa, sit: s, data: r.data, uf: r.uf, cidade: '', processo: r.processo || '' };
      else if (!a.processo) a.processo = r.processo || '';
    });
    return ix;
  }
  function confere(cnpjs, ix) { return cnpjs.map(function (c) { return { cnpj: c, achou: ix[c.slice(0, 8)] || null }; }); }
  function mascara(c) { return c.slice(0, 2) + '.' + c.slice(2, 5) + '.' + c.slice(5, 8) + '/' + c.slice(8, 12) + '-' + c.slice(12); }
  function data(d) { return String(d || '').split('-').reverse().join('/'); }
  var SIT = ['Em recuperação judicial', 'Em falência'];
  function csv(linhas, posicao) {
    // apóstrofo na frente de =, +, - e @: o nome vem de fora e a planilha não pode tratar como fórmula
    function c(v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }
    return '\ufeff' + [['CNPJ', 'Situação', 'Empresa', 'Desde', 'Cidade', 'UF', 'Processo']].concat(linhas.map(function (l) {
      var a = l.achou; return a ? [mascara(l.cnpj), SIT[a.sit], a.empresa, data(a.data), a.cidade, a.uf, a.processo] : [mascara(l.cnpj), 'Não consta (Receita de ' + data(posicao) + ')', '', '', '', '', ''];
    })).map(function (l) { return l.map(c).join(';'); }).join('\r\n') + '\r\n';
  }
  var api = { valido: valido, le: le, indice: indice, confere: confere, csv: csv, mascara: mascara };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  var $ = function (id) { return document.getElementById(id); }, f = $('cc-form'), campo = $('cc-texto'), res = $('cc-res'), msg = $('cc-msg'), base, ultimo;
  function el(tag, t, cl) { var e = document.createElement(tag); if (t != null) e.textContent = t; if (cl) e.className = cl; return e; }
  function n(x, um, varios) { return x.toLocaleString('pt-BR') + ' ' + (x === 1 ? um : varios); }
  function carrega() {
    if (!base) base = Promise.all(['receita.json', 'confirmadas.json'].map(function (a) { return fetch('/radar-recuperacao-judicial/' + a).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }))
      .then(function (p) { return { ix: indice(p[0], root.RADAR_FILTRO.confirmadas(p[1])), posicao: p[0].posicao }; });
    base.catch(function () { base = null; }); return base;
  }
  function plano(q) { return q <= 10 ? '' : q <= 50 ? 'Para acompanhar ' + q + ' CNPJs, o plano Carteira custa R$ 97 por mês.' : q <= 300 ? 'Para acompanhar ' + q + ' CNPJs, o plano Pro custa R$ 297 por mês.' : q <= 2000 ? 'Para acompanhar ' + q + ' CNPJs, o plano Escritório custa R$ 697 por mês.' : 'O maior plano acompanha 2.000 CNPJs. Acima disso, escreva por e-mail.'; }
  function mostra(lido, b) {
    var l = confere(lido.bons, b.ix), ruim = l.filter(function (x) { return x.achou; }), ok = l.length - ruim.length;
    ultimo = { linhas: ruim.concat(l.filter(function (x) { return !x.achou; })), posicao: b.posicao };
    res.textContent = '';
    res.appendChild(el('h2', ruim.length && l.length === 1 ? 'Esta empresa está ' + (ruim[0].achou.sit ? 'em falência' : 'em recuperação judicial') : ruim.length ? n(ruim.length, 'CNPJ com problema', 'CNPJs com problema') + ' em ' + n(l.length, 'conferido', 'conferidos') : l.length === 1 ? 'Este CNPJ não consta na lista' : 'Nenhum dos ' + l.length.toLocaleString('pt-BR') + ' CNPJs consta na lista'));
    if (ruim.length) {
      var cx = el('div', null, 'tabela-box'), tb = el('table', null, 'cc-tab'), th = el('thead'), tr = el('tr'), co = el('tbody');
      ['Empresa', 'Situação', 'Desde', 'Processo'].forEach(function (t) { var h = el('th', t); h.scope = 'col'; tr.appendChild(h); });
      th.appendChild(tr); tb.appendChild(th);
      ruim.slice(0, 300).forEach(function (x) {
        var a = x.achou, r = el('tr'), e = el('td'); e.appendChild(el('b', a.empresa)); e.appendChild(el('span', mascara(x.cnpj) + (a.cidade ? ', ' + a.cidade : '') + ' ' + a.uf, 'cc-sub'));
        var s = el('td'); s.appendChild(el('span', SIT[a.sit], 'tag' + (a.sit ? ' fal' : '')));
        r.appendChild(e); r.appendChild(s); r.appendChild(el('td', data(a.data), 'nw')); r.appendChild(el('td', a.processo || 'veja no tribunal do estado')); co.appendChild(r);
      });
      tb.appendChild(co); cx.appendChild(tb); res.appendChild(cx);
      if (ruim.length > 300) res.appendChild(el('p', 'A tela mostra 300. O arquivo traz todos.', 'nota'));
    }
    if (ok) res.appendChild(el('p', (ruim.length ? n(ok, 'outro não consta', 'outros não constam') + '. ' : '') + 'Quer dizer que a empresa não estava marcada em recuperação ou falência no cadastro da Receita de ' + data(b.posicao) + ' nem apareceu nas publicações recentes dos tribunais. Um pedido feito nestes dias pode ainda não estar aqui.'));
    if (lido.ruins.length) res.appendChild(el('p', n(lido.ruins.length, 'número ficou de fora porque não é um CNPJ válido: ', 'números ficaram de fora porque não são CNPJ válido: ') + lido.ruins.slice(0, 5).join(', ') + (lido.ruins.length > 5 ? ' e outros' : '') + '.', 'status erro'));
    var ac = el('div', null, 'calc-acoes');
    if (l.length > 1 || ruim.length) { var bx = el('button', 'Baixar o resultado em planilha', 'btn btn-ghost'); bx.type = 'button'; bx.addEventListener('click', baixa); ac.appendChild(bx); }
    var av = el('a', l.length === 1 ? (ruim.length ? 'Avise quando sair novidade' : 'Avise se ela entrar') : 'Avise se algum entrar em recuperação', 'btn btn-primary'); av.href = '/radar-recuperacao-judicial/#teste';
    av.addEventListener('click', function () { try { sessionStorage.setItem('radar-cnpjs', ultimo.linhas.filter(function (x) { return l.length === 1 || !x.achou; }).slice(0, 10).map(function (x) { return mascara(x.cnpj); }).join('\n')); } catch (e) {} });
    ac.appendChild(av); res.appendChild(ac);
    res.appendChild(el('p', 'O aviso por e-mail é grátis por 14 dias, com até 10 CNPJs, sem cartão. ' + plano(l.length), 'nota'));
    if (ruim.length) { var p = el('p', l.length === 1 ? 'Ela te deve? ' : 'Tem dinheiro a receber de uma delas? '), a2 = el('a', 'Veja o prazo para habilitar o crédito'); a2.href = '/radar-recuperacao-judicial/calculadora-prazos/'; p.appendChild(a2); p.appendChild(document.createTextNode('.')); res.appendChild(p); }
    res.hidden = false; res.focus({ preventScroll: true }); res.scrollIntoView({ block: 'start', behavior: root.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function baixa() {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv(ultimo.linhas, ultimo.posicao)], { type: 'text/csv;charset=utf-8' }));
    a.download = 'cnpjs-recuperacao-judicial.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function diz(t, cl) { msg.className = 'status' + (cl ? ' ' + cl : ''); msg.textContent = t; }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); var lido = le(campo.value);
    if (!lido.bons.length) { res.hidden = true; diz(lido.ruins.length ? 'Nenhum CNPJ válido. Confira os números: o CNPJ tem 14 caracteres.' : 'Cole pelo menos um CNPJ, com ou sem pontos.', 'erro'); return campo.focus(); }
    diz('Conferindo…');
    carrega().then(function (b) { diz(''); mostra(lido, b); }).catch(function () { diz('Não consegui abrir a lista. Confira a internet e toque de novo.', 'erro'); });
  });
  $('cc-arq').addEventListener('change', function () {
    var a = this.files[0], eu = this; if (!a) return;
    if (/\.(xlsx?|ods|pdf)$/i.test(a.name)) { diz('Este tipo de arquivo não abre aqui. Copie a coluna dos CNPJs na planilha e cole no campo.', 'erro'); eu.value = ''; return; }
    if (a.size > 5e6) { diz('Arquivo grande demais. Deixe só a coluna dos CNPJs.', 'erro'); eu.value = ''; return; }
    a.text().then(function (t) { var l = le(t); campo.value = l.bons.map(mascara).concat(l.ruins).join('\n'); eu.value = ''; diz(n(l.bons.length, 'CNPJ encontrado', 'CNPJs encontrados') + ' no arquivo.', l.bons.length ? 'ok' : 'erro'); });
  });
  // veio de um guia com o CNPJ já digitado: responde sozinho
  try { var veio = sessionStorage.getItem('radar-consulta'); if (veio) { sessionStorage.removeItem('radar-consulta'); campo.value = veio; f.requestSubmit(); } } catch (e) {}
  campo.addEventListener('focus', function () { carrega().catch(function () {}); }, { once: true });
})(typeof window !== 'undefined' ? window : globalThis);
