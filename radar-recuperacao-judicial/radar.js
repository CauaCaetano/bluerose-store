(function () {
  'use strict';
  var BASE = 'https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/';
  var CHAVE = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5'; // chave publica (anon); a service_role nunca vai ao front
  var UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
  var $ = function (id) { return document.getElementById(id); };
  var dados = [];
  var UF_FIXA = (document.body.getAttribute('data-uf') || '').toUpperCase();
  var SETOR = document.body.getAttribute('data-setor') || '';

  function hdr() { return { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' }; }
  function fmtData(d) { var p = String(d || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
  function fmtCnpj(c) {
    c = String(c || '').replace(/\D/g, '');
    return c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : '';
  }
  // nome normalizado para a busca: minúsculas, sem acento, sem LTDA/ME/EIRELI/S.A.
  function norm(t) {
    return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\b(ltda|eireli|epp|me|s\.?\s?a\.?|sa)\b/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function td(txt, cls) { var e = document.createElement('td'); e.textContent = txt; if (cls) e.className = cls; return e; }

  var LIMITE = 25;
  // no celular a tabela inteira virava uma rolagem sem fim: abre com 25 linhas
  function maisLinhas(total) {
    var b = $('mais-linhas');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.id = 'mais-linhas'; b.className = 'btn btn-primary mais-linhas';
      b.addEventListener('click', function () { LIMITE = 500; desenhar(); });
      var cx = $('corpo').closest('.tabela-box'); cx.parentNode.insertBefore(b, cx.nextSibling);
    }
    b.hidden = total <= LIMITE; b.textContent = 'Mostrar as ' + total + ' empresas';
  }
  function desenhar() {
    var uf = $('f-uf').value, tipo = $('f-tipo').value;
    var q = norm($('f-q').value), qd = $('f-q').value.replace(/\D/g, '');
    var lista = dados.filter(function (r) {
      if (uf && r.uf !== uf) return false;
      // quem só foi citado aparece apenas para quem procura pelo nome, CNPJ ou processo
      if (!r.situacao_nome && !(q || qd)) return false;
      if (tipo && (r.situacao_nome || r.processo_de) !== tipo) return false;
      if (q || qd) {
        var bruto = $('f-q').value.trim().toLowerCase();
        var porNome = q && norm(r.empresa).indexOf(q) >= 0;
        var porProc = bruto && String(r.processo || '').toLowerCase().indexOf(bruto) >= 0;
        var porCnpj = qd.length >= 4 && String(r.cnpj || '').indexOf(qd) >= 0;
        if (!porNome && !porProc && !porCnpj) return false;
      }
      return true;
    });
    var corpo = $('corpo');
    corpo.textContent = '';
    lista.slice(0, LIMITE).forEach(function (r) {
      var tr = document.createElement('tr');
      tr.appendChild(td(fmtData(r.data), 'nw'));
      tr.appendChild(td(r.uf || '', 'nw'));
      var te = document.createElement('td'), tag = document.createElement('span');
      tag.className = 'tag' + (!r.situacao_nome ? ' cit' : r.situacao_nome === 'falencia' ? ' fal' : '');
      tag.textContent = window.RADAR_FILTRO.rotulo(r);
      te.appendChild(tag);
      if (r.novo) { var nv = document.createElement('span'); nv.className = 'tag novo'; nv.textContent = 'novo'; te.appendChild(nv); }
      tr.appendChild(te);
      tr.appendChild(td(String(r.empresa || '').toLocaleUpperCase('pt-BR')));
      tr.appendChild(td(fmtCnpj(r.cnpj) || 'veja no processo', 'nw'));
      tr.appendChild(td(r.processo || '', 'nw'));
      corpo.appendChild(tr);
    });
    maisLinhas(lista.length);
    var s = $('status');
    s.className = 'status';
    var datas = dados.map(function (r) { return r.data; }).filter(Boolean).sort();
    var periodo = datas.length ? ' Publicadas de ' + fmtData(datas[0]) + ' a ' + fmtData(datas[datas.length - 1]) + '.' : '';
    s.textContent = lista.length ? lista.length + (lista.length === 1 ? ' empresa encontrada.' : ' empresas encontradas.') + periodo : (SETOR ? 'Nenhuma publicação deste setor com esse filtro entre as últimas publicações.' : UF_FIXA ? 'Nenhuma publicação de ' + UF_FIXA + ' com esse filtro entre as últimas publicações.' : 'Nenhuma publicação com esse filtro entre as últimas publicações.');
  }

  // total carregado e data da última publicação, calculados dos dados que vieram
  function resumo(todos) {
    var el = $('radar-resumo'); if (!el) return;
    todos = todos.filter(function (r) { return r.situacao_nome; });
    var datas = todos.map(function (r) { return r.data; }).filter(Boolean).sort();
    var semCnpj = todos.filter(function (r) { return String(r.cnpj || '').replace(/\D/g, '').length !== 14; }).length;
    el.textContent = todos.length
      ? todos.length.toLocaleString('pt-BR') + ' empresas com a situação confirmada no nome' + (datas.length ? ', a mais recente de ' + fmtData(datas[datas.length - 1]) : '') + '. ' + semCnpj.toLocaleString('pt-BR') + ' delas saíram sem CNPJ na publicação.'
      : 'Nenhuma publicação carregada agora.';
  }

  function carregar() {
    var aoVivo = fetch(BASE + 'rpc/radar_rj_publico', { method: 'POST', headers: hdr(), body: JSON.stringify(UF_FIXA ? { p_uf: UF_FIXA, p_limite: 500 } : { p_limite: 500 }) })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    // a consulta do país traz só as 500 mais recentes; o arquivo soma as confirmadas de cada estado
    var arquivo = UF_FIXA ? Promise.resolve([]) : fetch('/radar-recuperacao-judicial/confirmadas.json').then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
    Promise.all([aoVivo, arquivo])
      .then(function (p) {
        dados = window.RADAR_FILTRO.limpar(p[0].concat(p[1]));
        if (p[1].length) dados.sort(function (a, b) { return String(b.data).localeCompare(String(a.data)); });
        resumo(dados);
        if (SETOR && window.RADAR_SETOR) dados = dados.filter(function (r) { return window.RADAR_SETOR.classify(r).indexOf(SETOR) >= 0; });
        desenhar(); })
      .catch(function () { var s = $('status'); s.className = 'status erro'; s.textContent = 'Não consegui atualizar a lista agora. Tente de novo em alguns minutos.'; });
  }

  function validaCnpj(c) {
    if (!/^\d{14}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
    function dv(n) {
      var pesos = n === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2], s = 0, i;
      for (i = 0; i < n; i++) s += +c[i] * pesos[i];
      var r = s % 11; return r < 2 ? 0 : 11 - r;
    }
    return dv(12) === +c[12] && dv(13) === +c[13];
  }

  function enviar(ev) {
    ev.preventDefault();
    var f = ev.target, m = $('form-msg');
    m.className = 'status';
    var email = f.email.value.trim();
    if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) { m.className = 'status erro'; m.textContent = 'Confira o e-mail.'; return; }
    var cnpjs = [];
    var bruto = f.cnpjs.value.split(/[\n,;]+/).map(function (x) { return x.replace(/\D/g, ''); }).filter(Boolean);
    for (var i = 0; i < bruto.length; i++) {
      if (!validaCnpj(bruto[i])) { m.className = 'status erro'; m.textContent = 'CNPJ inválido na linha ' + (i + 1) + '.'; return; }
      if (cnpjs.indexOf(bruto[i]) < 0) cnpjs.push(bruto[i]);
    }
    if (cnpjs.length > 10) { m.className = 'status erro'; m.textContent = 'No teste grátis são até 10 CNPJs.'; return; }
    var corpo = {
      email: email,
      nome: f.nome.value.trim() || null,
      empresa: f.empresa.value.trim() || null,
      uf_interesse: f.uf_interesse.value || null,
      cnpjs: cnpjs,
      origem: 'radar-site'
    };
    var h = hdr(); h.Prefer = 'return=minimal';
    var b = f.querySelector('button'); b.disabled = true; m.textContent = 'Enviando…';
    fetch(BASE + 'radar_rj_leads', { method: 'POST', headers: h, body: JSON.stringify(corpo) })
      .then(function (r) {
        if (!r.ok) throw new Error(r.status);
        m.className = 'status ok';
        m.textContent = 'Pronto. Enviamos um link para o seu e-mail: confirme para começar os 14 dias de alertas.';
        f.reset();
      })
      .catch(function () { m.className = 'status erro'; m.textContent = 'Não consegui registrar agora. Tente de novo em instantes.'; })
      .then(function () { b.disabled = false; });
  }

  function init() {
    UFS.forEach(function (u) {
      ['f-uf'].forEach(function (id) { var o = document.createElement('option'); o.value = u; o.textContent = u; $(id).appendChild(o); });
      var o2 = document.createElement('option'); o2.value = u; o2.textContent = u; document.querySelector('#form-lead select').appendChild(o2);
    });
    if (UF_FIXA) { $('f-uf').value = UF_FIXA; $('f-uf').disabled = true; document.querySelector('#form-lead select').value = UF_FIXA; }
    ['f-uf', 'f-tipo'].forEach(function (id) { $(id).addEventListener('change', desenhar); });
    $('f-q').addEventListener('input', desenhar);
    $('form-lead').addEventListener('submit', enviar);
    carregar();
  }
  init();
})();
