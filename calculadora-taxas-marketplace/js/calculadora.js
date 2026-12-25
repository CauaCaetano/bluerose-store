(function () {
  'use strict';
  var T = null;
  var $ = function (id) { return document.getElementById(id); };
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  var pct1 = function (v) { return (v * 100).toFixed(1).replace('.', ',') + '%'; };
  var ultimoTexto = '';

  function num(id) {
    var s = ($(id).value || '').toString().trim();
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    var v = parseFloat(s);
    return isFinite(v) ? v : NaN;
  }
  function num0(id) { var v = num(id); return isNaN(v) ? 0 : v; }

  /* Monta as faixas de preco de cada variante. Cada faixa: de, ate, pct (comissao+extras, fracao), fixo, metade, freteOn. */
  function variantes(p) {
    var alto = p.fixoAlto;
    var out = [];
    var ml = T.ml;
    [['Mercado Livre Clássico', p.mlClassico], ['Mercado Livre Premium', p.mlPremium]].forEach(function (v) {
      out.push({
        nome: v[0], canal: 'ml',
        faixas: ml.faixas_custo_fixo.map(function (f) {
          return { de: f.de, ate: f.ate === null ? Infinity : f.ate, pct: v[1] / 100,
                   fixo: alto ? f.fixo_max : f.fixo_min, metade: !!f.limite_metade_do_preco,
                   freteOn: f.de >= ml.frete_vendedor_a_partir_de };
        })
      });
    });
    var sp = T.shopee;
    [['Shopee CNPJ (ou CPF até 450 pedidos em 90 dias)', 0, 0],
     ['Shopee CNPJ com Frete Grátis', 0, 1],
     ['Shopee CPF acima de 450 pedidos em 90 dias', sp.cpf_acima_450_pedidos_90_dias_extra_por_item, 0],
     ['Shopee CPF acima de 450 pedidos com Frete Grátis', sp.cpf_acima_450_pedidos_90_dias_extra_por_item, 1]
    ].forEach(function (v) {
      out.push({
        nome: v[0], canal: 'shopee',
        faixas: sp.faixas.map(function (f) {
          return { de: f.de, ate: f.ate === null ? Infinity : f.ate,
                   pct: (f.comissao_pct + (v[2] ? p.freteGratis : 0)) / 100,
                   fixo: f.taxa_fixa, metade: !!f.limite_metade_do_preco, extra: v[1], freteOn: true };
        })
      });
    });
    return out;
  }

  function faixaDe(v, preco) {
    for (var i = 0; i < v.faixas.length; i++) {
      if (preco >= v.faixas[i].de - 1e-9 && preco <= v.faixas[i].ate + 1e-9) return v.faixas[i];
    }
    return v.faixas[v.faixas.length - 1];
  }

  /* Lucro de uma venda a um preco dado. Tudo em reais. */
  function conta(v, preco, p) {
    var f = faixaDe(v, preco);
    var comissao = preco * f.pct;
    var fixo = f.metade ? Math.min(f.fixo, preco / 2) : f.fixo;
    fixo += f.extra || 0;
    var frete = f.freteOn ? p.frete : 0;
    var imposto = preco * p.imposto / 100;
    var ads = preco * p.ads / 100;
    var lucro = preco - p.custo - frete - imposto - ads - comissao - fixo;
    return { preco: preco, comissao: comissao, fixo: fixo, frete: frete, imposto: imposto, ads: ads,
             lucro: lucro, margem: preco > 0 ? lucro / preco : 0, taxas: comissao + fixo };
  }

  /* Menor preco (em centavos) que entrega a margem desejada. */
  function precoAlvo(v, p) {
    var m = p.margem / 100, t = p.imposto / 100, a = p.ads / 100;
    var cands = [];
    v.faixas.forEach(function (f) {
      var base = p.custo + (f.freteOn ? p.frete : 0) + (f.extra || 0);
      var d1 = 1 - t - a - f.pct - m;
      if (d1 > 0) cands.push((base + f.fixo) / d1);
      if (f.metade) { var d2 = d1 - 0.5; if (d2 > 0) cands.push(base / d2); }
      cands.push(f.de);
    });
    var melhor = null;
    cands.forEach(function (c) {
      var x = Math.ceil(c * 100 - 1e-7) / 100;
      var f = faixaDe(v, x);
      if (x < f.de - 1e-9 || x > f.ate + 1e-9) return;
      var r = conta(v, x, p);
      if (r.margem < m - 1e-9) return;
      if (melhor === null || x < melhor.preco) melhor = r;
    });
    return melhor;
  }

  function lerParametros() {
    return {
      custo: num('custo'), frete: num0('frete'), imposto: num0('imposto'), ads: num0('ads'),
      margem: num('margem'), precoAtual: num('preco-atual'),
      mlClassico: num('com-classico'), mlPremium: num('com-premium'),
      fixoAlto: $('fixo-alto').value === 'alto', freteGratis: num0('fg-pct')
    };
  }

  function td(txt, cls) { var e = document.createElement('td'); e.textContent = txt; if (cls) e.className = cls; return e; }
  function th(txt) { var e = document.createElement('th'); e.scope = 'col'; e.textContent = txt; return e; }

  function tabela(el, cab, linhas) {
    el.textContent = '';
    var thead = document.createElement('thead'), tr = document.createElement('tr');
    cab.forEach(function (c) { tr.appendChild(th(c)); });
    thead.appendChild(tr); el.appendChild(thead);
    var tb = document.createElement('tbody');
    linhas.forEach(function (l) {
      var r = document.createElement('tr');
      l.forEach(function (c, i) {
        var cel = td(c.t, c.cls || '');
        if (i === 0) { var h = document.createElement('th'); h.scope = 'row'; h.textContent = c.t; r.appendChild(h); }
        else r.appendChild(cel);
      });
      tb.appendChild(r);
    });
    el.appendChild(tb);
  }

  function calcular() {
    if (!T) return;
    var p = lerParametros();
    var aviso = $('aviso-form');
    var temPreco = !isNaN(p.precoAtual) && p.precoAtual > 0;
    var temAlvo = !isNaN(p.custo) && p.custo > 0 && !isNaN(p.margem);
    $('res-preco').hidden = !temAlvo;
    $('res-lucro').hidden = !(temPreco && !isNaN(p.custo));
    $('copiar').disabled = true;
    aviso.textContent = '';
    if (!temAlvo && !(temPreco && !isNaN(p.custo))) {
      aviso.textContent = 'Preencha o custo do produto e a margem desejada para ver o preço de venda. Se quiser ver o lucro do preço que você já pratica, preencha também o preço atual.';
      return;
    }
    var vs = variantes(p);
    var txt = ['Calculadora de taxas Mercado Livre e Shopee 2026 (Blue Rose), tarifas de ' + T.atualizado_texto + ', valores estimados',
               'Custo ' + brl.format(p.custo || 0) + ' | frete ' + brl.format(p.frete) + ' | imposto ' + p.imposto + '% | ADS ' + p.ads + '% | margem desejada ' + (isNaN(p.margem) ? '-' : p.margem + '%'), ''];
    if (temAlvo) {
      var linhas = [];
      txt.push('PREÇO DE VENDA PARA A MARGEM DESEJADA');
      vs.forEach(function (v) {
        var r = precoAlvo(v, p);
        if (r === null) {
          linhas.push([{ t: v.nome }, { t: 'Sem preço possível', cls: 'cx-neg' }, { t: '-' }, { t: '-' }, { t: '-' }]);
          txt.push(v.nome + ': sem preço possível (taxas + imposto + ADS + margem passam de 100%)');
        } else {
          linhas.push([{ t: v.nome }, { t: brl.format(r.preco), cls: 'cx-forte' }, { t: brl.format(r.taxas) }, { t: brl.format(r.lucro) }, { t: pct1(r.margem) }]);
          txt.push(v.nome + ': vender a ' + brl.format(r.preco) + ' | taxas ' + brl.format(r.taxas) + ' | lucro ' + brl.format(r.lucro) + ' (' + pct1(r.margem) + ')');
        }
      });
      tabela($('tab-preco'), ['Canal', 'Preço de venda', 'Comissão + taxa fixa', 'Lucro por venda', 'Margem'], linhas);
      txt.push('');
    }
    if (temPreco && !isNaN(p.custo)) {
      var l2 = [];
      txt.push('LUCRO NO PREÇO ATUAL DE ' + brl.format(p.precoAtual));
      vs.forEach(function (v) {
        var r = conta(v, p.precoAtual, p);
        l2.push([{ t: v.nome }, { t: brl.format(r.taxas) }, { t: brl.format(r.lucro), cls: r.lucro < 0 ? 'cx-neg cx-forte' : 'cx-forte' }, { t: pct1(r.margem), cls: r.lucro < 0 ? 'cx-neg' : '' }]);
        txt.push(v.nome + ': taxas ' + brl.format(r.taxas) + ' | lucro ' + brl.format(r.lucro) + ' (' + pct1(r.margem) + ')');
      });
      tabela($('tab-lucro'), ['Canal', 'Comissão + taxa fixa', 'Lucro por venda', 'Margem'], l2);
      $('tit-lucro').textContent = 'Lucro real no preço de ' + brl.format(p.precoAtual);
      txt.push('');
    }
    // sem frete digitado, o preco do Mercado Livre a partir de R$ 79 sai baixo demais
    var ml79 = p.frete === 0 && vs.some(function (v) {
      if (v.canal !== 'ml') return false;
      var r = temAlvo ? precoAlvo(v, p) : null;
      return (r && r.preco >= T.ml.frete_vendedor_a_partir_de) || (temPreco && p.precoAtual >= T.ml.frete_vendedor_a_partir_de);
    });
    if (ml79) {
      aviso.textContent = 'Falta o frete. No Mercado Livre, a partir de R$ 79 o envio sai do seu bolso e a conta está com frete R$ 0. Veja no seu anúncio quanto ele custa e digite acima.';
      txt.push('Atenção: conta feita com frete R$ 0. No Mercado Livre, a partir de R$ 79 o frete é do vendedor.');
    }
    txt.push('Confira os valores no painel do seu marketplace antes de fechar o preço. Calculadora: https://bluerose-store.com/calculadora-taxas-marketplace/');
    ultimoTexto = txt.join('\n');
    $('copiar').disabled = false;
  }

  function copiar() {
    var st = $('copiar-st');
    function ok() { st.textContent = 'Resultado copiado.'; }
    function falha() {
      var ta = document.createElement('textarea'); ta.value = ultimoTexto; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? ok() : (st.textContent = 'Não foi possível copiar. Selecione a tabela e copie com Ctrl+C.'); }
      catch (e) { st.textContent = 'Não foi possível copiar. Selecione a tabela e copie com Ctrl+C.'; }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ultimoTexto).then(ok, falha);
    else falha();
  }

  function preencherCategorias() {
    var sel = $('categoria');
    T.ml.categorias.forEach(function (c, i) {
      var o = document.createElement('option'); o.value = i; o.textContent = c.nome; sel.appendChild(o);
    });
    sel.addEventListener('change', aplicarCategoria);
    aplicarCategoria();
  }
  function aplicarCategoria() {
    var c = T.ml.categorias[parseInt($('categoria').value, 10) || 0];
    $('com-classico').value = String(c.classico_max).replace('.', ',');
    $('com-premium').value = String(c.premium_max).replace('.', ',');
    var faixa = c.classico_min !== c.classico_max ? 'Faixa publicada: Clássico ' + c.classico_min + '% a ' + c.classico_max + '%, Premium ' + c.premium_min + '% a ' + c.premium_max + '%. A calculadora usa o valor mais alto, para não faltar margem.' : '';
    $('cat-nota').textContent = faixa;
    calcular();
  }

  function iniciar() {
    $('copiar').addEventListener('click', copiar);
    document.getElementById('form-calc').addEventListener('submit', function (e) { e.preventDefault(); calcular(); });
    document.getElementById('form-calc').addEventListener('input', calcular);
    document.getElementById('form-calc').addEventListener('change', calcular);
    fetch('dados/tarifas.json?v=1', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        T = j;
        $('data-atualizacao').textContent = T.atualizado_texto;
        $('fg-pct').value = String(T.shopee.frete_gratis_adicional_pct).replace('.', ',');
        preencherCategorias();
        var fonte = $('lista-fontes');
        T.fontes.forEach(function (f) {
          var li = document.createElement('li'), a = document.createElement('a');
          a.href = f.url; a.target = '_blank'; a.rel = 'noopener nofollow'; a.textContent = f.nome;
          li.appendChild(a); fonte.appendChild(li);
        });
        calcular();
      })
      .catch(function () {
        $('aviso-form').textContent = 'Não foi possível carregar a tabela de tarifas. Recarregue a página.';
      });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
