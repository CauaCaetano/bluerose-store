(function (root) {
  'use strict';
  var DIA = 86400000;
  var SEM = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

  function parse(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCMonth() !== +m[2] - 1) return null;
    return d;
  }
  // Art. 189, par. 1, I: dias corridos. Exclui o dia do começo e inclui o do vencimento (CPC, art. 224, aplicado pelo art. 189, caput).
  function somar(d, n) { return new Date(d.getTime() + n * DIA); }
  function fmt(d) {
    var p = function (x) { return (x < 10 ? '0' : '') + x; };
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }
  function dow(d) { return d.getUTCDay(); }
  function proxUtil(d) {
    var x = d;
    while (dow(x) === 0 || dow(x) === 6) x = somar(x, 1);
    return x;
  }
  function item(id, nome, artigo, fim, extra) {
    var o = { id: id, nome: nome, artigo: artigo, fim: fim, data: fmt(fim), semana: SEM[dow(fim)], avisos: [] };
    if (dow(fim) === 0 || dow(fim) === 6) {
      o.avisos.push('Cai em ' + o.semana + '. Em regra o prazo processual vai para o próximo dia útil (' + fmt(proxUtil(fim)) + '), mas confirme no processo e veja feriados e suspensões do tribunal.');
    } else {
      o.avisos.push('Feriado local ou suspensão de prazos no tribunal pode mudar esta data. Confirme no processo.');
    }
    if (extra) o.extra = extra;
    return o;
  }

  // entrada: { decisao, publicacaoDecisao, edital, relacao, aviso } em AAAA-MM-DD
  function calcular(e) {
    var dec = parse(e.decisao), pubDec = parse(e.publicacaoDecisao), edital = parse(e.edital),
        rel = parse(e.relacao), aviso = parse(e.aviso);
    var out = { itens: [], notas: [], erros: [] };
    if (!dec && !pubDec && !edital) { out.erros.push('Informe pelo menos uma data: a da decisão que deferiu o processamento ou a do edital do art. 52, §1º.'); return out; }

    if (edital) {
      out.itens.push(item('habilitacao', 'Habilitação ou divergência de crédito, ao administrador judicial', 'Art. 7º, §1º (15 dias do edital do art. 52, §1º)', somar(edital, 15),
        'Perdido o prazo, a habilitação entra como retardatária (art. 10), e o credor não vota na assembleia, salvo crédito trabalhista (art. 10, §1º).'));
    }

    var limiteRel = edital ? somar(edital, 15 + 45) : null; // art. 7º, §2º: 45 dias do fim do prazo do §1º
    if (edital) {
      out.itens.push(item('relacao', 'Limite para o administrador publicar a relação de credores', 'Art. 7º, §2º (45 dias do fim da habilitação)', limiteRel,
        'Referência de quando a relação deve sair. Na prática o prazo pode ser prorrogado pelo juiz. Informe a data real da publicação abaixo.'));
    }

    if (rel) {
      out.itens.push(item('impugnacao', 'Impugnação da relação de credores, ao juiz', 'Art. 8º (10 dias da publicação da relação do art. 7º, §2º)', somar(rel, 10)));
    } else if (limiteRel) {
      var it = item('impugnacao', 'Impugnação da relação de credores (previsão)', 'Art. 8º (10 dias da publicação da relação)', somar(limiteRel, 10),
        'Previsão no pior caso: relação publicada no último dia do art. 7º, §2º. Preencha a data real da publicação para o cálculo exato.');
      it.previsao = true; out.itens.push(it);
    }

    if (rel || aviso) {
      var base = rel, origem = 'da publicação da relação de credores do art. 7º, §2º', extra = null;
      if (rel && aviso && aviso.getTime() > rel.getTime()) {
        base = aviso; origem = 'da publicação do aviso do plano (art. 53, parágrafo único), porque saiu depois da relação';
      } else if (!rel && aviso) {
        base = aviso; origem = 'da publicação do aviso do plano (art. 53, parágrafo único)';
        extra = 'Sem a data da relação de credores, o cálculo usa só o aviso. Se a relação sair depois do aviso, o prazo conta dela.';
      } else if (rel && !aviso) {
        extra = 'Sem a data do aviso do plano. Se o aviso do art. 53, parágrafo único, ainda não tinha sido publicado quando a relação saiu, o prazo conta do aviso.';
      }
      var o55 = item('objecao', 'Objeção ao plano de recuperação, ao juiz', 'Art. 55 (30 dias ' + origem + ')', somar(base, 30), extra);
      out.itens.push(o55);
    } else if (limiteRel) {
      var p = item('objecao', 'Objeção ao plano (previsão)', 'Art. 55 (30 dias da publicação da relação ou do aviso)', somar(limiteRel, 30),
        'Previsão no pior caso: relação publicada no último dia do art. 7º, §2º, e aviso do plano já publicado. Preencha as datas reais para o cálculo exato.');
      p.previsao = true; out.itens.push(p);
    }

    var inicioPlano = pubDec || dec;
    if (inicioPlano) {
      var pl = item('plano', 'Prazo da empresa para apresentar o plano de recuperação', 'Art. 53 (60 dias da publicação da decisão que deferiu o processamento, improrrogáveis)', somar(inicioPlano, 60),
        pubDec ? null : 'Sem a data de publicação, usei a data da decisão. A lei conta da publicação, que costuma sair depois. Informe a data de publicação para o cálculo exato.');
      out.itens.push(pl);
    }
    if (dec) {
      out.itens.push(item('suspensao', 'Fim da suspensão das ações e execuções (stay period)', 'Art. 6º, §4º (180 dias do deferimento do processamento)', somar(dec, 180),
        'Pode ser prorrogada uma única vez, por igual período, em caráter excepcional, por decisão do juiz e desde que a empresa não tenha contribuído para o atraso. Se for, o fim seria ' + fmt(somar(dec, 360)) + '. Passado o prazo sem prorrogação, o credor volta a poder cobrar sem nova decisão (art. 6º, §4º).'));
      out.itens.push(item('assembleia', 'Limite para a data da assembleia-geral, se houver objeção', 'Art. 56, §1º (150 dias do deferimento do processamento)', somar(dec, 150)));
    }
    out.notas = [
      'Contagem em dias corridos, sem pular sábado, domingo ou feriado (art. 189, §1º, I). O dia da publicação não entra e o último dia entra (CPC, aplicado pelo art. 189, caput).',
      'Digite a data de publicação no diário, não a de disponibilização. Pelo CPC a publicação no Diário Eletrônico vale a partir do primeiro dia útil seguinte à disponibilização.',
      'Fim de prazo em sábado, domingo ou feriado costuma ir para o dia útil seguinte. A calculadora mostra a data corrida e avisa; feriados e suspensões do tribunal ela não conhece.'
    ];
    return out;
  }

  function texto(out) {
    var l = ['Prazos da recuperação judicial (Lei 11.101/2005), contados em dias corridos', ''];
    out.itens.forEach(function (i) {
      l.push(i.nome + ': ' + i.data + ' (' + i.semana + '), ' + i.artigo + (i.previsao ? ' [previsão]' : ''));
    });
    l.push('', 'Informativo, não é orientação jurídica. Confira o edital e os autos. Calculadora: https://bluerose-store.com/radar-recuperacao-judicial/calculadora-prazos/');
    return l.join('\n');
  }

  var api = { calcular: calcular, texto: texto, parse: parse, fmt: fmt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CalcRJ = api;

  if (typeof document === 'undefined') return;
  document.addEventListener('DOMContentLoaded', function () {
    var f = document.getElementById('calc-form'), res = document.getElementById('resultado'),
        corpo = document.getElementById('res-corpo'), notas = document.getElementById('res-notas'),
        msg = document.getElementById('res-msg'), cp = document.getElementById('copiar'), st = document.getElementById('copiar-st');
    if (!f) return;
    var ultimo = null;
    function el(t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; }
    function rodar(ev) {
      if (ev) ev.preventDefault();
      var v = {}; ['decisao', 'publicacaoDecisao', 'edital', 'relacao', 'aviso'].forEach(function (k) { v[k] = f.elements[k].value; });
      var out = calcular(v);
      corpo.textContent = ''; notas.textContent = ''; st.textContent = '';
      if (out.erros.length) { msg.textContent = out.erros[0]; msg.className = 'status erro'; res.hidden = true; ultimo = null; return; }
      msg.textContent = ''; msg.className = 'status';
      out.itens.forEach(function (i) {
        var tr = el('tr'), td1 = el('td'), td2 = el('td', 'nw'), td3 = el('td');
        td1.appendChild(el('b', null, i.nome));
        if (i.previsao) td1.appendChild(el('span', 'tag', 'previsão'));
        td1.appendChild(el('div', 'nota', i.artigo));
        if (i.extra) td1.appendChild(el('div', 'nota', i.extra));
        td2.appendChild(el('b', null, i.data)); td2.appendChild(el('div', 'nota', i.semana));
        i.avisos.forEach(function (a) { td3.appendChild(el('div', 'nota', a)); });
        tr.appendChild(td1); tr.appendChild(td2); tr.appendChild(td3); corpo.appendChild(tr);
      });
      out.notas.forEach(function (n) { notas.appendChild(el('li', null, n)); });
      res.hidden = false; ultimo = out;
    }
    f.addEventListener('submit', rodar);
    f.addEventListener('reset', function () { setTimeout(function () { res.hidden = true; msg.textContent = ''; ultimo = null; }, 0); });
    cp.addEventListener('click', function () {
      if (!ultimo) { rodar(); if (!ultimo) return; }
      var t = texto(ultimo);
      function ok() { st.textContent = 'Prazos copiados.'; }
      function velho() {
        var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); ok(); } catch (e) { st.textContent = 'Não consegui copiar. Selecione a tabela e copie.'; }
        document.body.removeChild(ta);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, velho); else velho();
    });
  });
})(typeof window !== 'undefined' ? window : this);
