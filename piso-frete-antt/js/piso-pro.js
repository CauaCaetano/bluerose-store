/*
 * Piso Pro (R$ 29/mês, 7 dias grátis). Mesmo padrão do Auditor de Margem: login + RPC piso_pro_acesso (só enxerga o
 * próprio usuário) + checkout do Mercado Pago pelo nexo-pagamentos. Nenhum segredo no front-end.
 * Recursos: distância por CEP (BrasilAPI + OSRM público), histórico salvo na conta (RLS por usuário) e PDF para o contrato.
 * O cálculo do piso continua no navegador (js/piso.js). Só vai para a conta o que a pessoa manda salvar.
 */
(function () {
  'use strict';
  var APP = 'piso-pro', PRODUTO = 'a-sis-piso-pro', PRECO = 29;
  var $ = function (id) { return document.getElementById(id); };
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  var acesso = { ativo: false }, rota = null, ocupado = false;

  function el(tag, txt, cls) { var e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; }
  function msg(id, t, erro) { var m = $(id); if (!m) return; m.textContent = t || ''; m.classList.toggle('erro', !!erro); }
  function pagoMsg(t, erro) { msg('pro-msg', t, erro); }

  // ------------------------------------------------------------------ assinatura
  function consultarAcesso() {
    return window.BR_CONTA.sb().then(function (c) { return c.rpc('piso_pro_acesso'); }).then(function (r) {
      if (r.error) throw r.error;
      acesso = r.data && r.data.ativo === true ? { ativo: true, status: r.data.status, ate: r.data.ate } : { ativo: false };
      return acesso;
    });
  }
  function liberar() {
    var b = $('pro-bloq'), a = $('pro-aberto'), ok = $('pro-ativo');
    if (b) b.hidden = true;
    if (a) a.hidden = false;
    if (ok) ok.hidden = false;
    var bt = $('pro-assinar'); if (bt) bt.hidden = true;
    pagoMsg('');
    if (a) carregarHistorico();
  }
  function assinar() {
    if (ocupado) return;
    if (!window.BR_CONTA) { pagoMsg('Não consegui carregar a sua conta agora. Recarregue a página e tente de novo.', true); return; }
    ocupado = true; $('pro-assinar').disabled = true; pagoMsg('Abrindo a sua conta…');
    window.BR_CONTA.exigirLogin('Para usar o Piso Pro, entre ou crie a sua conta. O seu cálculo não é enviado.')
      .then(function () { pagoMsg('Conferindo a sua assinatura…'); return consultarAcesso(); })
      .then(function (a) {
        if (a.ativo) { liberar(); return; }
        pagoMsg('Sem assinatura ativa nesta conta. Escolha: 7 dias grátis ou assinar agora.');
        return window.BR_CONTA.teste(APP, 'Piso Pro', PRECO, false, PRODUTO);
      })
      .catch(function (e) { pagoMsg((e && e.message) || 'Não consegui conferir a assinatura agora. Tente de novo em instantes.', true); })
      .then(function () { ocupado = false; var b = $('pro-assinar'); if (b) b.disabled = false; });
  }

  // ------------------------------------------------------------------ distância por CEP
  function pegarJson(url, ms) {
    var ctl = window.AbortController ? new AbortController() : null, t = ctl && setTimeout(function () { ctl.abort(); }, ms || 10000);
    return fetch(url, ctl ? { signal: ctl.signal, credentials: 'omit' } : { credentials: 'omit' }).then(function (r) {
      clearTimeout(t);
      if (!r.ok) { var e = new Error('http ' + r.status); e.status = r.status; throw e; }
      return r.json();
    }, function (e) { clearTimeout(t); throw e; });
  }
  function soCep(v) { var d = String(v || '').replace(/\D/g, ''); return d.length === 8 ? d : null; }
  function coordOk(lat, lon) { return isFinite(lat) && isFinite(lon) && lat > -34 && lat < 6 && lon > -74 && lon < -34; }
  function cidadeCoord(cidade, uf) {
    if (!cidade) return Promise.resolve(null);
    var u = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&city=' + encodeURIComponent(cidade) + '&state=' + encodeURIComponent(uf || '');
    return pegarJson(u, 10000).then(function (a) {
      var p = a && a[0], lat = p && parseFloat(p.lat), lon = p && parseFloat(p.lon);
      return p && coordOk(lat, lon) ? { lat: lat, lon: lon } : null;
    }).catch(function () { return null; });
  }
  function coordCep(cep) {
    return pegarJson('https://brasilapi.com.br/api/cep/v2/' + cep, 10000).then(function (j) {
      var c = j && j.location && j.location.coordinates, lat = parseFloat(c && c.latitude), lon = parseFloat(c && c.longitude);
      var nome = (j.city || 'CEP ' + cep) + (j.state ? '/' + j.state : '');
      if (coordOk(lat, lon)) return { lat: lat, lon: lon, nome: nome, cep: cep, aprox: false };
      return cidadeCoord(j.city, j.state).then(function (p) {
        if (!p) throw new Error('Não achei a posição do CEP ' + cep + '. Tente outro CEP da mesma cidade ou digite o km.');
        return { lat: p.lat, lon: p.lon, nome: nome, cep: cep, aprox: true };
      });
    }, function (e) {
      throw new Error(e && e.status === 404 ? 'CEP ' + cep + ' não encontrado. Confira os números.' : 'Não consegui consultar o CEP ' + cep + ' agora. Tente de novo ou digite o km.');
    });
  }
  function reta(a, b) {
    var R = 6371, rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function kmRodoviario(a, b) {
    var u = 'https://router.project-osrm.org/route/v1/driving/' + a.lon + ',' + a.lat + ';' + b.lon + ',' + b.lat + '?overview=false';
    return pegarJson(u, 12000).then(function (j) {
      var m = j && j.code === 'Ok' && j.routes && j.routes[0] && j.routes[0].distance;
      if (!(m > 0)) throw new Error('sem rota');
      return { km: Math.round(m / 1000), estimado: false };
    }).catch(function () {
      var r = reta(a, b);
      return { km: Math.round(r * 1.25), estimado: true, reta: Math.round(r) };
    });
  }
  function buscarKm(ev) {
    ev.preventDefault();
    var o = soCep($('cep-o').value), d = soCep($('cep-d').value);
    if (!o || !d) { msg('cep-st', 'Digite os dois CEPs com 8 números.', true); return; }
    var bt = $('cep-ir'); bt.disabled = true; msg('cep-st', 'Buscando a rota…');
    Promise.all([coordCep(o), coordCep(d)]).then(function (p) {
      return kmRodoviario(p[0], p[1]).then(function (r) { return { o: p[0], d: p[1], r: r }; });
    }).then(function (x) {
      var km = Math.max(1, x.r.km), nomes = x.o.nome + ' → ' + x.d.nome;
      rota = { km: km, cepO: x.o.cep, cepD: x.d.cep, origem: x.o.nome, destino: x.d.nome, metodo: x.r.estimado ? 'estimativa' : 'rota' };
      $('km').value = String(km);
      var t = nomes + ': ' + km + ' km. ';
      if (x.r.estimado) t += 'É estimativa: o serviço de rotas não respondeu, então usei a linha reta (' + x.r.reta + ' km) vezes 1,25. Confira antes de fechar o frete.';
      else t += 'Distância pela estrada (rota do OSRM com mapa do OpenStreetMap), já no campo Distância.';
      if (x.o.aprox || x.d.aprox) t += ' O ponto de um CEP é o centro da cidade, então o km pode variar um pouco.';
      msg('cep-st', t); $('cep-st').classList.toggle('aviso', !!x.r.estimado);
      var f = $('form-calc'); if (f) f.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    }).catch(function (e) { msg('cep-st', (e && e.message) || 'Não consegui calcular a distância agora. Digite o km.', true); })
      .then(function () { bt.disabled = false; });
  }

  // ------------------------------------------------------------------ PDF (impressão do navegador)
  function dataBr(iso) { var d = iso ? new Date(iso) : new Date(); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
  function imprimir(d, rotulo, criado) {
    var velho = $('pf-print'); if (velho) velho.remove();
    var w = el('div'); w.id = 'pf-print';
    w.appendChild(el('h1', 'Piso mínimo de frete ANTT'));
    w.appendChild(el('p', 'Portaria SUROC 22/2026, em vigor desde 30/09/2026. Resolução ANTT 5.867/2020.', 'pf-p-sub'));
    if (rotulo) w.appendChild(el('p', 'Referência: ' + rotulo, 'pf-p-ref'));
    var ul = el('ul', null, 'pf-p-dados');
    [['Carga', d.nomeCarga], ['Tabela', d.tabela], ['Eixos carregados', String(d.eixos)], ['Distância', String(d.km).replace('.', ',') + ' km'],
      ['Retorno vazio', d.rv ? 'sim, ' + String(d.kmRet).replace('.', ',') + ' km' : 'não']].forEach(function (p) {
      var li = el('li'); li.appendChild(el('b', p[0] + ': ')); li.appendChild(document.createTextNode(p[1])); ul.appendChild(li);
    });
    if (d.origem && d.destino) {
      var li = el('li'); li.appendChild(el('b', 'Trecho: '));
      li.appendChild(document.createTextNode(d.origem + ' (CEP ' + d.cepO + ') a ' + d.destino + ' (CEP ' + d.cepD + ')' + (d.metodo === 'estimativa' ? ', distância estimada' : ', distância pela estrada')));
      ul.appendChild(li);
    }
    w.appendChild(ul);
    var tb = el('table'), th = el('thead'), tr = el('tr');
    ['Etapa', 'Conta', 'Valor'].forEach(function (t) { tr.appendChild(el('th', t)); }); th.appendChild(tr); tb.appendChild(th);
    var corpo = el('tbody');
    (d.linhas || []).forEach(function (l, i, a) {
      var r = el('tr', null, i === a.length - 1 ? 'pf-p-total' : ''); r.appendChild(el('td', l[0])); r.appendChild(el('td', l[1])); r.appendChild(el('td', l[2], 'pf-p-n')); corpo.appendChild(r);
    });
    tb.appendChild(corpo); w.appendChild(tb);
    w.appendChild(el('p', 'O piso não inclui pedágio, que deve ser somado e pago na forma da Lei 10.209/2001. O valor do contrato, do CT-e, do MDF-e e do CIOT precisa bater com este cálculo ou ficar acima dele.', 'pf-p-nota'));
    w.appendChild(el('p', 'Calculado em ' + dataBr(criado) + ' pela calculadora da Blue Rose (bluerose-store.com/piso-frete-antt). Confira o valor final na calculadora oficial da ANTT (calculadorafrete.antt.gov.br).', 'pf-p-nota'));
    document.body.appendChild(w);
    document.body.classList.add('pf-imprimindo');
    var fim = function () { document.body.classList.remove('pf-imprimindo'); var x = $('pf-print'); if (x) x.remove(); window.removeEventListener('afterprint', fim); };
    window.addEventListener('afterprint', fim);
    window.print();
  }
  function rotuloAtual() { var r = $('hist-rotulo'); return r ? r.value.trim().slice(0, 120) : ''; }
  function dadosAtuais() {
    var u = window.PISO_ULTIMO; if (!u) return null;
    var d = { carga: u.carga, nomeCarga: u.nomeCarga, tabela: u.tabela, eixos: u.eixos, km: u.km, rv: u.rv, kmRet: u.kmRet, total: u.total, linhas: u.linhas,
      portaria: 'SUROC 22/2026', calculadoEm: new Date().toISOString() };
    if (rota && rota.km === u.km) { d.cepO = rota.cepO; d.cepD = rota.cepD; d.origem = rota.origem; d.destino = rota.destino; d.metodo = rota.metodo; }
    return d;
  }
  function pdfAtual() {
    var d = dadosAtuais(); if (!d) { msg('hist-st', 'Faça o cálculo primeiro (botão Calcular o piso).', true); return; }
    msg('hist-st', ''); imprimir(d, rotuloAtual(), null);
  }

  // ------------------------------------------------------------------ histórico na conta
  function salvar() {
    var d = dadosAtuais(); if (!d) { msg('hist-st', 'Faça o cálculo primeiro (botão Calcular o piso).', true); return; }
    var bt = $('hist-salvar'); bt.disabled = true; msg('hist-st', 'Salvando…');
    window.BR_CONTA.sb().then(function (c) { return c.from('piso_pro_calculos').insert({ rotulo: rotuloAtual() || null, dados: d }); })
      .then(function (r) { if (r.error) throw r.error; msg('hist-st', 'Cálculo salvo no histórico da sua conta.'); return carregarHistorico(); })
      .catch(function () { msg('hist-st', 'Não consegui salvar agora. Confira se a assinatura está ativa e tente de novo.', true); })
      .then(function () { bt.disabled = false; });
  }
  function carregarHistorico() {
    var ul = $('hist-lista'); if (!ul) return Promise.resolve();
    return window.BR_CONTA.sb().then(function (c) { return c.from('piso_pro_calculos').select('id,criado,rotulo,dados').order('criado', { ascending: false }).limit(30); })
      .then(function (r) {
        if (r.error) throw r.error;
        ul.textContent = '';
        if (!r.data.length) { ul.appendChild(el('li', 'Nenhum cálculo salvo ainda.', 'pf-h-vazio')); return; }
        r.data.forEach(function (x) {
          var d = x.dados || {}, li = el('li', null, 'pf-h-item'), t = el('div', null, 'pf-h-txt');
          t.appendChild(el('b', (x.rotulo ? x.rotulo + ' · ' : '') + brl.format(d.total || 0)));
          t.appendChild(el('span', dataBr(x.criado) + ' · ' + (d.nomeCarga || '') + ', ' + d.eixos + ' eixos, tabela ' + d.tabela + ', ' + String(d.km).replace('.', ',') + ' km' + (d.origem ? ' · ' + d.origem + ' → ' + d.destino : '')));
          li.appendChild(t);
          var acoes = el('div', null, 'pf-h-acoes');
          [['Abrir', function () { if (window.PISO_PREENCHER) window.PISO_PREENCHER(d); var f = $('form-calc'); if (f) f.scrollIntoView(); }],
            ['PDF', function () { imprimir(d, x.rotulo, x.criado); }],
            ['Apagar', function () {
              window.BR_CONTA.sb().then(function (c) { return c.from('piso_pro_calculos').delete().eq('id', x.id); })
                .then(function (z) { if (z.error) throw z.error; return carregarHistorico(); })
                .catch(function () { msg('hist-st', 'Não consegui apagar agora. Tente de novo.', true); });
            }]].forEach(function (a) { var b = el('button', a[0], 'btn pf-h-bt'); b.type = 'button'; b.addEventListener('click', a[1]); acoes.appendChild(b); });
          li.appendChild(acoes); ul.appendChild(li);
        });
      }).catch(function () { ul.textContent = ''; ul.appendChild(el('li', 'Não consegui carregar o histórico agora. Recarregue a página.', 'pf-h-vazio')); });
  }

  // ------------------------------------------------------------------ início
  function iniciar() {
    var bt = $('pro-assinar'); if (bt) bt.addEventListener('click', assinar);
    var f = $('form-cep'); if (f) f.addEventListener('submit', buscarKm);
    var s = $('hist-salvar'); if (s) s.addEventListener('click', salvar);
    var p = $('hist-pdf'); if (p) p.addEventListener('click', pdfAtual);
    if (!window.BR_CONTA) return;
    // quem já entrou neste navegador tem a assinatura conferida sozinha; falha de rede nunca libera
    if (window.BR_CONTA.sessao()) consultarAcesso().then(function (a) { if (a.ativo) liberar(); }).catch(function () { /* fica no gratuito */ });
    // voltou do e-mail de confirmação ou do Google com o teste pedido nesta página
    var pend = null; try { pend = JSON.parse(localStorage.getItem('br-teste-pendente') || 'null'); } catch (x) { pend = null; }
    if (pend && pend.app === APP && Date.now() - pend.t < 864e5 && window.BR_CONTA.sessao()) setTimeout(assinar, 600);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
