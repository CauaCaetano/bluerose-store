(function () {
  'use strict';
  var BASE = 'https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/';
  var CHAVE = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5'; // chave publica (anon); a service_role nunca vai ao front
  var UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
  var $ = function (id) { return document.getElementById(id); };
  var dados = [];
  var UF_FIXA = (document.body.getAttribute('data-uf') || '').toUpperCase();
  var SIT_FIXA = document.body.getAttribute('data-sit') || ''; // página só de falência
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

  var LIMITE = 25, CIDADE = ''; // cidade escolhida na tabela: vale o nome exato (Pinhais não traz São José dos Pinhais)
  // no celular a tabela inteira virava uma rolagem sem fim: abre com 25 linhas
  function maisLinhas(total) {
    var b = $('mais-linhas');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.id = 'mais-linhas'; b.className = 'btn btn-primary mais-linhas';
      b.addEventListener('click', function () { LIMITE += LIMITE < 200 ? 175 : 500; desenhar(); });
      var cx = $('corpo').closest('.tabela-box'); cx.parentNode.insertBefore(b, cx.nextSibling);
    }
    b.hidden = total <= LIMITE; b.textContent = 'Mostrar mais ' + Math.min(total - LIMITE, LIMITE < 200 ? 175 : 500).toLocaleString('pt-BR');
  }
  // a lista filtrada em planilha, com tudo o que passou no filtro e não só o que está na tela
  var atual = [];
  function planilha() {
    function c(v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; } // nome vem de fora: não pode virar fórmula
    var t = '\ufeff' + [['Data', 'UF', 'Situação', 'Empresa', 'Cidade', 'CNPJ', 'Processo']].concat(atual.map(function (r) { return [fmtData(r.data), r.uf, window.RADAR_FILTRO.rotulo(r), r.empresa, r.cidade, fmtCnpj(r.cnpj), r.processo]; })).map(function (l) { return l.map(c).join(';'); }).join('\r\n') + '\r\n';
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv;charset=utf-8' })); a.download = 'recuperacao-judicial-e-falencia.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function botaoPlanilha(n) {
    var b = $('baixar-lista');
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.id = 'baixar-lista'; b.className = 'btn btn-ghost baixar-lista'; b.addEventListener('click', planilha); $('status').parentNode.insertBefore(b, $('status').nextSibling); }
    b.hidden = !n; b.textContent = 'Baixar em planilha';
  }
  // caixa curta para pôr o CNPJ de um cliente e ir ao teste; fica no meio da lista e nas páginas que pedem com data-vigia
  function vigia(titulo, texto) {
    var f = document.createElement('form'); f.className = 'vigia'; f.noValidate = true;
    var h = document.createElement('p'); h.className = 'vigia-t'; h.textContent = titulo;
    var p = document.createElement('p'); p.textContent = texto;
    var l = document.createElement('label'); l.textContent = 'CNPJ do cliente';
    var i = document.createElement('input'); i.type = 'text'; i.name = 'cnpj'; i.maxLength = 18; i.autocomplete = 'off'; i.placeholder = '00.000.000/0000-00'; l.appendChild(i);
    var b = document.createElement('button'); b.type = 'submit'; b.className = 'btn btn-primary'; b.textContent = 'Quero o aviso';
    var m = document.createElement('p'); m.className = 'status'; m.setAttribute('role', 'status');
    var li = document.createElement('div'); li.className = 'vigia-l'; li.appendChild(l); li.appendChild(b);
    [h, p, li, m].forEach(function (e) { f.appendChild(e); });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      var v = i.value.trim(), d = v.replace(/\D/g, ''), g = $('form-lead');
      if (v && !validaCnpj(d)) { m.className = 'status erro'; m.textContent = /[a-z]/i.test(v) ? 'Aqui vai o CNPJ, só números. O nome da empresa você procura na busca da lista.' : 'Confira o CNPJ: os números não batem.'; i.focus(); return; }
      m.textContent = '';
      if (d) { var ja = g.cnpjs.value.split(/\n+/).filter(Boolean); if (ja.indexOf(fmtCnpj(d)) < 0) ja.push(fmtCnpj(d)); g.cnpjs.value = ja.join('\n'); }
      if (window.brPasso) window.brPasso('quer-aviso');
      $('teste').scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      g.email.focus({ preventScroll: true });
    });
    return f;
  }
  var caixa = null;
  function poeCaixa(corpo, n, buscou) {
    if (!$('form-lead')) return;
    var foco = caixa && caixa.contains(document.activeElement); if (foco) return;
    var tr = document.createElement('tr'), c = document.createElement('td'); tr.className = 'linha-vigia'; c.colSpan = 6;
    caixa = !n && buscou ? vigia('Não está na lista. Quer saber se entrar?', 'Deixe o CNPJ e receba um e-mail se a empresa aparecer em recuperação ou falência. 14 dias grátis, sem cartão.')
      : vigia('Vende a prazo para outra empresa?', 'Deixe o CNPJ dela e receba um e-mail se entrar em recuperação ou falência. 14 dias grátis, sem cartão.');
    c.appendChild(caixa); tr.appendChild(c); corpo.insertBefore(tr, corpo.children[6] || null);
  }
  function desenhar() {
    var uf = $('f-uf').value, tipo = $('f-tipo').value;
    var q = norm($('f-q').value), qd = $('f-q').value.replace(/\D/g, '');
    var lista = dados.filter(function (r) {
      if (uf && r.uf !== uf) return false;
      // quem só foi citado aparece apenas para quem procura pelo nome, CNPJ ou processo
      if (!r.situacao_nome && !(q || qd)) return false;
      if (tipo && (r.situacao_nome || r.processo_de) !== tipo) return false;
      if (CIDADE) return !!r.situacao_nome && r.cidade === CIDADE;
      if (q || qd) {
        var bruto = $('f-q').value.trim().toLowerCase();
        if (r.busca == null) r.busca = norm(r.empresa + ' ' + (r.cidade || '')); // uma vez por empresa: são milhares
        var porNome = q && r.busca.indexOf(q) >= 0;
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
      var emp = td(String(r.empresa || '').toLocaleUpperCase('pt-BR'));
      if (r.cidade) { var ci = document.createElement('small'); ci.className = 'cid'; ci.textContent = r.cidade; emp.appendChild(ci); }
      tr.appendChild(emp);
      tr.appendChild(td(fmtCnpj(r.cnpj) || 'veja no processo', 'nw'));
      tr.appendChild(td(r.processo || 'cadastro da Receita', 'nw'));
      corpo.appendChild(tr);
    });
    poeCaixa(corpo, lista.length, !!(q || qd));
    atual = lista; botaoPlanilha(lista.length); maisLinhas(lista.length);
    var s = $('status');
    s.className = 'status';
    var nRj = lista.filter(function (r) { return r.situacao_nome === 'recuperacao'; }).length, nFal = lista.filter(function (r) { return r.situacao_nome === 'falencia'; }).length;
    var periodo = nRj && nFal ? ' ' + nRj.toLocaleString('pt-BR') + ' em recuperação judicial e ' + nFal.toLocaleString('pt-BR') + ' em falência.' : '';
    s.textContent = lista.length ? lista.length.toLocaleString('pt-BR') + (lista.length === 1 ? ' empresa encontrada.' : ' empresas encontradas.') + periodo : (SETOR ? 'Nenhuma empresa deste setor com esse filtro.' : UF_FIXA ? 'Nenhuma empresa de ' + UF_FIXA + ' com esse filtro.' : 'Nenhuma empresa com esse filtro.');
  }

  // total carregado e data da última publicação, calculados dos dados que vieram
  function resumo(todos) {
    var el = $('radar-resumo'); if (!el) return;
    todos = todos.filter(function (r) { return r.situacao_nome; });
    var rj = todos.filter(function (r) { return r.situacao_nome === 'recuperacao'; }).length;
    var datas = todos.map(function (r) { return r.data; }).filter(Boolean).sort();
    el.textContent = todos.length
      ? todos.length.toLocaleString('pt-BR') + ' empresas na lista: ' + rj.toLocaleString('pt-BR') + ' em recuperação judicial e ' + (todos.length - rj).toLocaleString('pt-BR') + ' em falência. A mais recente é de ' + fmtData(datas[datas.length - 1]) + '.'
      : 'Nenhuma publicação carregada agora.';
  }

  function carregar() {
    var aoVivo = fetch(BASE + 'rpc/radar_rj_publico', { method: 'POST', headers: hdr(), body: JSON.stringify(UF_FIXA ? { p_uf: UF_FIXA, p_limite: 500 } : { p_limite: 500 }) })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    // a consulta do país traz só as 500 mais recentes; o arquivo soma as confirmadas de cada estado
    var arquivo = UF_FIXA ? Promise.resolve([]) : fetch('/radar-recuperacao-judicial/confirmadas.json').then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
    // o cadastro da Receita: o do estado, ou o do país inteiro. Sem as publicações ao vivo a lista ainda abre
    var receita = fetch('/radar-recuperacao-judicial/receita' + (UF_FIXA ? '/' + UF_FIXA.toLowerCase() : '') + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    Promise.all([aoVivo.catch(function () { return []; }), arquivo, receita])
      .then(function (p) {
        dados = window.RADAR_FILTRO.junta(window.RADAR_FILTRO.limpar(p[0].concat(p[1])), window.RADAR_FILTRO.daReceita(p[2]));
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
    var linhas = f.cnpjs.value.split(/[\n,;]+/);
    for (var k = 0; k < linhas.length; k++) {
      var lt = linhas[k].toUpperCase().replace(/[^0-9A-Z]/g, '');
      if (/[A-Z]/.test(lt) && /^[0-9A-Z]{12}\d{2}$/.test(lt)) { m.className = 'status erro'; m.textContent = 'O CNPJ ' + linhas[k].trim() + ' tem letra: é o modelo novo, de empresa aberta depois de julho de 2026. O Radar ainda acompanha só CNPJ de números. Tire essa linha e comece com os outros.'; return; }
    }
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
        m.className = 'status ok'; if (window.brPasso) window.brPasso('pediu-teste');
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
    if (SIT_FIXA) $('f-tipo').value = SIT_FIXA;
    ['f-uf', 'f-tipo'].forEach(function (id) { $(id).addEventListener('change', desenhar); });
    $('f-q').addEventListener('input', function () { CIDADE = ''; desenhar(); });
    document.querySelectorAll('[data-cidade]').forEach(function (b) { b.addEventListener('click', function () { $('f-tipo').value = SIT_FIXA; $('f-q').value = CIDADE = b.getAttribute('data-cidade'); LIMITE = 25; desenhar(); $('f-q').scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }); });
    $('form-lead').addEventListener('submit', enviar);
    document.querySelectorAll('[data-vigia]').forEach(function (e) { e.appendChild(vigia('Algum destes compra de você a prazo?', 'Deixe o CNPJ do cliente e receba um e-mail a cada novidade do processo dele. 14 dias grátis, sem cartão.')); });
    // veio da consulta por CNPJ: a carteira conferida já entra no formulário
    try { var cc = sessionStorage.getItem('radar-cnpjs'); if (cc) { $('form-lead').cnpjs.value = cc; sessionStorage.removeItem('radar-cnpjs'); } } catch (e) {}
    carregar();
  }
  init();
})();
