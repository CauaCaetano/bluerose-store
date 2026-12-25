/*
 * Auditor de Margem (Blue Rose): confere planilhas de Mercado Livre e Shopee.
 * Roda 100% no navegador. Nenhum dado do vendedor sai do computador:
 * não há fetch, XMLHttpRequest, beacon nem armazenamento do conteúdo da planilha.
 * O arquivo é lido em memória e descartado ao fechar a aba. O que o assinante manda guardar (reclamações marcadas e custos)
 * fica só no navegador dele: ver acompanhar.js.
 */
(function (root) {
  'use strict';

  var TOL = 0.5; // R$ de tolerância por arredondamento
  // tetoML: o maior percentual das tabelas de 2026 (Premium). extraShopee: programas com taxa a mais em que a loja entrou.
  var PADRAO = { tetoML: 19, extraShopee: 0, margemAlvo: 20 };

  // ---------------------------------------------------------------- utilidades
  function chave(s) {
    return String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function num(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).replace(/R\$/gi, '').replace(/[\s ]/g, '');
    if (!s || s === '-') return null;
    var neg = /^\(.*\)$/.test(s); if (neg) s = s.slice(1, -1);
    var c = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (c >= 0 && p >= 0) s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (c >= 0) s = s.replace(',', '.');
    else if (p >= 0 && /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    var n = Number(s);
    return isFinite(n) ? (neg ? -n : n) : null;
  }
  var MESES = { janeiro: 0, fevereiro: 1, marco: 2, abril: 3, maio: 4, junho: 5, julho: 6, agosto: 7, setembro: 8, outubro: 9, novembro: 10, dezembro: 11 };
  function dat(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v > 20000 && v < 80000 ? Date.UTC(1899, 11, 30) + Math.round(v * 86400000) : null;
    var s = chave(v), m;
    if ((m = /^(\d{1,2}) (\d{1,2}) (\d{4})/.exec(s))) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
    if ((m = /^(\d{4}) (\d{1,2}) (\d{1,2})/.exec(s))) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
    if ((m = /^(\d{1,2}) de ([a-z]+) de (\d{4})/.exec(s)) && MESES[m[2]] != null) return Date.UTC(+m[3], MESES[m[2]], +m[1]);
    return null;
  }
  function brl(x) {
    return (x < 0 ? '− ' : '') + 'R$ ' + Math.abs(x || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function arred(x) { return Math.round(x * 100) / 100; }
  function pct(x) { return (x * 100).toFixed(1).replace('.', ',') + '%'; }

  // ---------------------------------------------------------------- leitura de arquivo
  function decodificar(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); }
    catch (e) { return new TextDecoder('windows-1252').decode(buf); }
  }
  function lerCSV(texto) {
    var linhas = texto.split(/\r\n|\n|\r/), ini = 0;
    while (ini < linhas.length && !linhas[ini].trim()) ini++;
    var amostra = linhas.slice(ini, ini + 12).join('\n');
    var sep = ';', melhor = -1;
    [';', ',', '\t'].forEach(function (c) { var n = amostra.split(c).length; if (n > melhor) { melhor = n; sep = c; } });
    var rows = [], row = [], cel = '', asp = false;
    for (var i = 0; i < texto.length; i++) {
      var ch = texto[i];
      if (asp) {
        if (ch === '"') { if (texto[i + 1] === '"') { cel += '"'; i++; } else asp = false; } else cel += ch;
      } else if (ch === '"') asp = true;
      else if (ch === sep) { row.push(cel); cel = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && texto[i + 1] === '\n') i++;
        row.push(cel); cel = ''; rows.push(row); row = [];
      } else cel += ch;
    }
    if (cel !== '' || row.length) { row.push(cel); rows.push(row); }
    return { planilhas: [rows], separador: sep === '\t' ? 'tab' : sep };
  }

  // XLSX sem biblioteca: zip + DecompressionStream + DOMParser
  async function inflar(bytes) {
    var s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  function zipEntradas(u8) {
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Arquivo .xlsx inválido.');
    var n = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), out = {};
    for (var k = 0; k < n && dv.getUint32(p, true) === 0x02014b50; k++) {
      var nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      out[new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl))] = { met: dv.getUint16(p + 10, true), csz: dv.getUint32(p + 20, true), lho: dv.getUint32(p + 42, true) };
      p += 46 + nl + el + cl;
    }
    return out;
  }
  async function zipLer(u8, e) {
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    var ini = e.lho + 30 + dv.getUint16(e.lho + 26, true) + dv.getUint16(e.lho + 28, true);
    var dados = u8.subarray(ini, ini + e.csz);
    return e.met === 0 ? dados : inflar(dados);
  }
  function colIdx(ref) { var m = /^[A-Z]+/.exec(ref), n = 0; for (var i = 0; i < m[0].length; i++) n = n * 26 + m[0].charCodeAt(i) - 64; return n - 1; }
  async function lerXLSX(buf) {
    var u8 = new Uint8Array(buf), ent = zipEntradas(u8), dec = new TextDecoder(), dp = new DOMParser();
    var xml = async function (nome) { return ent[nome] ? dp.parseFromString(dec.decode(await zipLer(u8, ent[nome])), 'application/xml') : null; };
    var compart = [], ss = await xml('xl/sharedStrings.xml');
    if (ss) [].forEach.call(ss.getElementsByTagName('si'), function (si) {
      compart.push([].map.call(si.getElementsByTagName('t'), function (t) { return t.textContent; }).join(''));
    });
    var nomes = Object.keys(ent).filter(function (n) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(n); })
      .sort(function (a, b) { return parseInt(a.replace(/\D/g, ''), 10) - parseInt(b.replace(/\D/g, ''), 10); });
    var planilhas = [];
    for (var s = 0; s < nomes.length; s++) {
      var doc = await xml(nomes[s]), rows = [];
      [].forEach.call(doc.getElementsByTagName('row'), function (r) {
        var linha = [];
        [].forEach.call(r.getElementsByTagName('c'), function (c) {
          var t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], val = '';
          if (t === 's' && v) val = compart[+v.textContent] || '';
          else if (t === 'inlineStr') val = [].map.call(c.getElementsByTagName('t'), function (x) { return x.textContent; }).join('');
          else if (v) val = t === 'str' || t === 'b' || t === 'e' ? v.textContent : Number(v.textContent);
          var ix = c.getAttribute('r') ? colIdx(c.getAttribute('r')) : linha.length;
          while (linha.length < ix) linha.push('');
          linha[ix] = val;
        });
        rows.push(linha);
      });
      planilhas.push(rows);
    }
    return { planilhas: planilhas, separador: 'xlsx' };
  }
  async function lerArquivo(arquivo) {
    var buf = await arquivo.arrayBuffer(), u8 = new Uint8Array(buf, 0, 4);
    if (u8[0] === 0x50 && u8[1] === 0x4b) return lerXLSX(buf);
    if (u8[0] === 0xd0 && u8[1] === 0xcf) throw new Error('Este é um .xls antigo. Abra no Excel e salve como .xlsx ou .csv.');
    return lerCSV(decodificar(buf));
  }

  // ---------------------------------------------------------------- reconhecimento de colunas
  // Aliases já normalizados por chave(): sem acento, minúsculas, sem "(BRL)", pontuação vira espaço.
  // Fontes dos nomes: ver negocios/marketplace/formatos-planilhas.md (verificado vs. não verificado).
  var CAMPOS = {
    mlVendas: {
      venda: ['n o de venda', 'n de venda', 'no de venda', 'nr de venda', 'numero da venda', 'numero de venda', 'id da venda', 'n o da venda'],
      data: ['data da venda', 'data de venda', 'data do pedido'],
      // CSV público de 2023 tem "Status" + "Estado" (UF do comprador); o .xlsx "Vendas BR" tem "Estado" como status.
      // Por isso "status" vem primeiro; "estado" só vale se for a primeira ocorrência e não houver "status".
      estado: ['status', 'status da venda', 'estado'], descStatus: ['descricao do status'], un: ['unidades', 'quantidade', 'unidades vendidas'],
      receita: ['receita por produtos', 'receita por produto'], recEnvio: ['receita por envio'],
      tarifa: ['tarifa de venda e impostos', 'tarifas de venda e impostos', 'tarifa de venda'],
      tarifaEnvio: ['tarifas de envio', 'tarifa de envio'], medidas: ['custo de envio com base nas medidas e peso declarados'],
      cancel: ['cancelamentos e reembolsos', 'cancelamento e reembolso'], total: ['total', 'total brl'],
      sku: ['sku'], anuncio: ['de anuncio', 'n o de anuncio', 'numero do anuncio', 'n de anuncio', 'id do anuncio', 'item id'],
      titulo: ['titulo do anuncio', 'titulo']
    },
    mlFat: {
      venda: ['numero da venda', 'n o da venda', 'numero de venda', 'n o de venda'], detalhe: ['detalhe'], valor: ['valor da tarifa'], numTarifa: ['numero da tarifa'],
      estornada: ['tarifa estornada'], statusTarifa: ['status da tarifa'], descontado: ['descontado da operacao'],
      data: ['data da tarifa'], preco: ['preco do produto'], qtd: ['quantidade vendida'],
      anuncio: ['numero do anuncio', 'n o do anuncio'], titulo: ['titulo']
    },
    shopee: {
      pedido: ['id do pedido', 'n o do pedido', 'numero do pedido', 'order id', 'pedido'], status: ['status do pedido', 'order status', 'status'],
      data: ['data de criacao do pedido', 'hora de criacao do pedido', 'data do pedido', 'data de criacao', 'hora do pedido', 'order creation date'],
      // Desde dez/2025 a Shopee mostra comissão e serviço já líquidas ("Comissão líquida", "Taxa de serviço líquida"); as "brutas" são ignoradas de propósito.
      comissao: ['taxa de comissao liquida', 'comissao liquida', 'taxa de comissao', 'comissao', 'commission fee'],
      servico: ['taxa de servico liquida', 'taxa de servico', 'service fee'], transacao: ['taxa de transacao', 'transaction fee'],
      receita: ['subtotal do produto', 'product subtotal', 'valor bruto'],
      unit: ['preco acordado', 'preco unitario acordado', 'preco negociado', 'deal price', 'original product price', 'preco original do produto', 'preco original', 'original price'],
      totalPedido: ['total global', 'valor total do pedido', 'valor total', 'total amount'],
      qtd: ['quantidade', 'quantity'], sku: ['numero de referencia sku', 'numero de referencia do sku', 'sku reference no', 'sku'], produto: ['nome do produto', 'product name']
    },
    // my_balance_transaction_report (Finanças, Saldo da Carteira, Exportar). Colunas conferidas num arquivo de outubro de 2026.
    carteira: {
      data: ['data'], tipo: ['tipo de transacao'], desc: ['descricao'], pedido: ['id do pedido'], direcao: ['direcao do dinheiro', 'fluxo do dinheiro'], valor: ['valor', 'quantia'], status: ['status']
    }
  };
  function mapear(cab, tipo) {
    var chaves = cab.map(chave), mapa = {};
    Object.keys(CAMPOS[tipo]).forEach(function (campo) {
      var als = CAMPOS[tipo][campo];
      for (var a = 0; a < als.length && mapa[campo] == null; a++) { var ix = chaves.indexOf(als[a]); if (ix >= 0) mapa[campo] = ix; }
    });
    return mapa;
  }
  // Relatório "Conciliação, por vendas" (Faturamento, Conciliação, Gerar relatório). Nomes: ajuda oficial do Mercado Livre, lida em 25/12/2026.
  function mapaConc(k) {
    var c = function (re) { for (var i = 0; i < k.length; i++) if (re.test(k[i])) return i; return null; };
    return { op: k.indexOf('numero da operacao'), tipo: c(/^tipo de operacao/), data: c(/^data da (venda|operacao)/), item: c(/^valor do item/), descML: c(/^desconto do mercado livre/), descVend: c(/^desconto do vendedor/),
      envComp: c(/^envio pago pelo comprador/), juros: c(/^taxa de parcelamento paga pelo comprador/), bruto: k.indexOf('valor bruto'), tarifas: k.indexOf('valor total de tarifas'), envVend: c(/^envio pago pelo vendedor/), liquido: c(/^valor liquido/),
      un: c(/^(quantidade|unidades)/), sku: c(/\bsku\b/), anuncio: c(/^(numero|n o|codigo|id|de) (do |da )?(anuncio|publicacao)/), titulo: c(/^(titulo|nome do (item|produto|anuncio)|item$|produto$|descricao do (item|produto))/) };
  }
  function reconhecer(rows) {
    for (var i = 0; i < Math.min(rows.length, 40); i++) {
      var cab = rows[i], k = cab.map(chave);
      if (k.indexOf('valor da tarifa') >= 0 && k.indexOf('detalhe') >= 0) return { tipo: 'mlFat', plat: 'ml', cab: i, mapa: mapear(cab, 'mlFat') };
      if (k.indexOf('numero da operacao') >= 0 && k.indexOf('valor bruto') >= 0 && k.indexOf('valor total de tarifas') >= 0) return { tipo: 'mlConc', plat: 'ml', cab: i, mapa: mapaConc(k) };
      var ct = mapear(cab, 'carteira');
      if (ct.tipo != null && ct.direcao != null && ct.valor != null) return { tipo: 'carteira', plat: 'shopee', cab: i, mapa: ct };
      var mv = mapear(cab, 'mlVendas');
      if (mv.venda != null && mv.tarifa != null && mv.receita != null) return { tipo: 'mlVendas', plat: 'ml', cab: i, mapa: mv };
      var sp = mapear(cab, 'shopee');
      if (sp.pedido != null && (sp.comissao != null || sp.servico != null)) return { tipo: 'shopee', plat: 'shopee', cab: i, mapa: sp };
    }
    return null;
  }
  function txt(r, ix) { return ix == null || r[ix] == null ? '' : String(r[ix]).trim(); }
  function nm(r, ix) { return ix == null ? null : num(r[ix]); }

  // ---------------------------------------------------------------- tabelas (as mesmas de /calculadora-taxas-marketplace/dados/tarifas.json)
  var FR = root.FRETE_ML || (typeof require === 'function' ? require('../../js/frete-ml.js') : null);
  // Custo fixo por unidade abaixo de R$ 79. Desde 02/03/2026 só existe no Flex e no envio próprio; fica no teto (o maior valor da faixa) para não acusar à toa.
  function fixoML(unit) { return unit >= 79 ? 0 : unit >= 49 ? 8.75 : unit >= 19 ? 7.45 : Math.min(6.25, unit / 2); }
  // A planilha não diz se a venda pagou custo fixo. Se a tarifa inteira já cabe no teto da comissão, não pagou.
  function pctTarifa(tar, base, fixo, teto) { return tar / base <= teto / 100 + 0.005 ? tar / base : (tar - fixo) / base; }
  // Taxa da Shopee por unidade: percentual + taxa fixa da faixa de preço. Vale para pedido de março de 2026 em diante; antes disso devolve null.
  function taxaShopee(unit, data) {
    if (data != null && data < Date.UTC(2026, 2, 1)) return null;
    if (unit >= 200) return unit * 0.14 + 26;
    if (unit >= 100) return unit * 0.14 + 20;
    if (unit >= 80) return unit * 0.14 + 16;
    var fixa = data != null && data < Date.UTC(2026, 9, 1) ? 4 : 4.5;
    return unit * 0.2 + Math.min(fixa, unit / 2);
  }

  // ---------------------------------------------------------------- regras
  var ROTULOS = {
    cancelada_cobrada: 'Venda cancelada com cobrança sem estorno',
    devolucao_saldo: 'Devolução com saldo negativo para conferir',
    tarifa_alta: 'Tarifa acima do percentual do Mercado Livre',
    tarifa_fora: 'Tarifa maior que a das outras vendas do mesmo anúncio',
    peso_maior: 'Frete cobrado por uma faixa de peso maior',
    frete_fora: 'Frete bem acima do padrão do mesmo anúncio',
    cobranca_duplicada: 'Mesma cobrança lançada mais de uma vez',
    sem_venda: 'Cobrança sem venda associada',
    diferenca_medidas: 'Custo por diferença de medidas ou peso',
    tarifa_devolucao: 'Tarifa de devolução para conferir',
    shopee_cancelado: 'Pedido cancelado com taxas cobradas',
    shopee_taxa_alta: 'Taxa acima da tabela da Shopee',
    shopee_peso: 'Frete a mais por peso ou tamanho, descontado da carteira',
    shopee_ajuste: 'Ajuste descontado da carteira'
  };
  function achado(o) { o.rotulo = ROTULOS[o.regra]; o.valor = arred(o.valor); return o; }

  // compara a tarifa de cada venda com as outras do MESMO anúncio: é assim que aparece um Clássico de 14% cobrado a 19% numa venda só
  function tarifasFora(lista, saida) {
    if (lista.length < 4) return;
    var med = mediana(lista.map(function (t) { return t.p; }));
    lista.forEach(function (t) {
      var dif = (t.p - med) * t.base;
      if (t.alto || t.p - med < 0.015 || dif <= TOL) return;
      saida.achados.push(achado(Object.assign({ regra: 'tarifa_fora', conf: 'conferir', valor: dif,
        detalhe: 'Tarifa de ' + pct(t.p) + ' nesta venda (sem o custo fixo); nas outras vendas do mesmo anúncio o normal é ' + pct(med) + '. Diferença de ' + brl(dif) + '.' }, t.ctx)));
    });
  }
  function mediana(v) { var s = v.slice().sort(function (a, b) { return a - b; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  // Acha na tabela do Mercado Livre a faixa de peso que explica cada frete cobrado. Só venda de 1 unidade, a partir de R$ 19.
  function conferirFretes(porAnuncio, saida) {
    var todos = [], melhor = null;
    Object.keys(porAnuncio).forEach(function (k) { (porAnuncio[k].fretes || []).forEach(function (f) { if (f.un === 1 && f.preco >= 19 && !f.comprador) todos.push(f); }); });
    if (FR) ['verde', 'amarela', 'vermelha'].forEach(function (rep) {
      var n = todos.filter(function (f) { return FR.pesosDe(f.preco, f.v, rep).length; }).length;
      if (n && (!melhor || n > melhor.n)) melhor = { rep: rep, n: n };
    });
    if (melhor && melhor.n < todos.length * 0.5) melhor = null; // planilha antiga ou outro envio: a tabela não serve
    Object.keys(porAnuncio).forEach(function (k) {
      var g = porAnuncio[k], cont = {}, usual = null, l = g.fretes || [], colunas = {};
      l.forEach(function (f) {
        f.faixas = melhor && todos.indexOf(f) >= 0 ? FR.pesosDe(f.preco, f.v, melhor.rep) : [];
        if (f.faixas.length) { var c = cont[f.faixas[0]] = cont[f.faixas[0]] || { n: 0, faixas: f.faixas }; c.n++; if (!usual || c.n > usual.n) usual = c; }
      });
      if (usual) { g.pesoCobrado = FR.rotuloFaixas(usual.faixas); g.reputacaoFrete = melhor.rep; }
      l.forEach(function (f) {
        if (f.faixas.length) {
          var dif = f.v - FR.celula(usual.faixas[0], FR.coluna(f.preco), melhor.rep);
          if (usual.n >= 3 && f.faixas[0] > usual.faixas[usual.faixas.length - 1] && dif > TOL) saida.achados.push(achado(Object.assign({ regra: 'peso_maior', conf: 'conferir', valor: dif,
            detalhe: 'Frete de ' + brl(f.v) + ', valor da faixa ' + FR.rotuloFaixas(f.faixas) + '. Na maioria das vendas do mesmo anúncio a faixa é ' + g.pesoCobrado + ', que neste preço custa ' + brl(f.v - dif) + '.' }, f.ctx)));
          return;
        }
        var c = f.preco > 0 && FR ? FR.coluna(f.preco) : 0; (colunas[c] = colunas[c] || []).push(f);
      });
      // o que não está na tabela se compara com vendas da mesma faixa de preço, porque o frete salta de uma faixa para outra
      Object.keys(colunas).forEach(function (c) {
        if (colunas[c].length < 4) return;
        var med = mediana(colunas[c].map(function (f) { return f.v / f.un; }));
        colunas[c].forEach(function (f) {
          var por = f.v / f.un;
          if (med > 0 && por > med * 1.4 && por - med >= 5) saida.achados.push(achado(Object.assign({ regra: 'frete_fora', conf: 'conferir', valor: (por - med) * f.un,
            detalhe: 'Frete de ' + brl(f.v) + ' nesta venda; nas outras vendas do mesmo anúncio o valor típico é ' + brl(med * f.un) + '. Diferença de ' + brl((por - med) * f.un) + '.' }, f.ctx)));
        });
      });
    });
  }

  function analisarMLVendas(rows, rec, par, saida) {
    var m = rec.mapa, porAnuncio = {};
    rows.forEach(function (r) {
      var venda = txt(r, m.venda); if (!venda) return;
      var sts = chave(txt(r, m.estado) + ' ' + txt(r, m.descStatus));
      var receita = nm(r, m.receita) || 0, recEnv = nm(r, m.recEnvio) || 0, tar = nm(r, m.tarifa) || 0, tarEnv = nm(r, m.tarifaEnvio) || 0, canc = nm(r, m.cancel) || 0;
      var total = nm(r, m.total); if (total == null) total = receita + recEnv + tar + tarEnv + canc + (nm(r, m.medidas) || 0);
      var anuncio = txt(r, m.anuncio), titulo = txt(r, m.titulo), sku = txt(r, m.sku), data = dat(r[m.data]);
      var cancelada = /cancel/.test(sts), devolvida = /devol|reembols/.test(sts);
      var ctx = { plat: 'ml', venda: venda, anuncio: anuncio, titulo: titulo, data: data };
      saida.vendas.push({ plat: 'ml', id: venda, data: data, receita: cancelada ? 0 : receita, cancelada: cancelada });
      if (cancelada && total < -TOL) saida.achados.push(achado(Object.assign({ regra: 'cancelada_cobrada', conf: 'alta', valor: -total,
        detalhe: 'Venda cancelada com saldo de ' + brl(total) + ' (tarifa de venda ' + brl(tar) + ', envio ' + brl(tarEnv) + ', reembolsos ' + brl(canc) + ').' }, ctx)));
      else if (devolvida && !cancelada && total < -TOL) saida.achados.push(achado(Object.assign({ regra: 'devolucao_saldo', conf: 'conferir', valor: Math.min(-total, Math.abs(tar) || -total),
        detalhe: 'Venda com devolução e saldo de ' + brl(total) + '. A tarifa de venda (' + brl(tar) + ') deveria voltar se a culpa não foi sua.' }, ctx)));
      var unid = nm(r, m.un) || 1, fixo = fixoML(receita / unid) * unid, alto = false;
      if (!cancelada && !devolvida && receita > 0 && tar < 0) {
        var esp = receita * par.tetoML / 100 + fixo; alto = -tar - esp > TOL;
        if (alto) saida.achados.push(achado(Object.assign({ regra: 'tarifa_alta', conf: 'conferir', valor: -tar - esp,
          detalhe: 'Tarifa e impostos de ' + brl(-tar) + ' sobre receita de ' + brl(receita) + ' (' + pct(-tar / receita) + '). Com ' + String(par.tetoML).replace('.', ',') + '%' + (fixo ? ' mais o custo fixo' : '') + ', seriam no máximo ' + brl(esp) + '.' }, ctx)));
      }
      if (!cancelada) {
        var k = anuncio || sku || titulo || '(sem anúncio)', g = porAnuncio[k] || (porAnuncio[k] = { chave: k, plat: 'ml', anuncio: anuncio, sku: sku, titulo: titulo, un: 0, receita: 0, tarifas: 0, frete: 0, liquido: 0, vendas: 0, fretes: [], tars: [] });
        var un = nm(r, m.un) || 1;
        g.un += un; g.receita += receita; g.tarifas += -tar; g.frete += -tarEnv - recEnv; g.liquido += total; g.vendas++;
        if (!devolvida && receita > 0 && tar < 0) g.tars.push({ p: pctTarifa(-tar, receita, fixo, par.tetoML), base: receita, ctx: ctx, alto: alto });
        if (tarEnv < 0) g.fretes.push({ v: -tarEnv, ctx: ctx, un: un, preco: receita / un, comprador: recEnv });
      }
    });
    conferirFretes(porAnuncio, saida);
    Object.keys(porAnuncio).forEach(function (k) {
      var g = porAnuncio[k]; saida.grupos.push(g);
      tarifasFora(g.tars, saida); delete g.tars; delete g.fretes;
    });
  }

  // Cada linha é um evento (venda, cancelamento, frete à parte). Junta por operação e entrega para a mesma conferência da planilha de vendas.
  function analisarMLConc(rows, rec, par, saida) {
    var m = rec.mapa, ops = {}, ordem = [], v = function (r, c) { return Math.abs(nm(r, m[c]) || 0); };
    rows.forEach(function (r) {
      var id = txt(r, m.op); if (!/\d{6,}/.test(id)) return;
      var o = ops[id]; if (!o) { o = ops[id] = { id: id, linhas: 0, rec: 0, envC: 0, juros: 0, tar: 0, envV: 0, canc: 0, liq: 0, bruto: 0, un: 0, sts: '', anuncio: '', sku: '', titulo: '', data: null }; ordem.push(o); }
      var t = chave(txt(r, m.tipo)), bruto = nm(r, m.bruto) || 0, volta = bruto < 0 || /cancel|devol|reembols/.test(t), liq = nm(r, m.liquido);
      o.liq += liq == null ? bruto - (nm(r, m.tarifas) || 0) : liq; o.bruto += bruto; o.sts += ' ' + t;
      if (volta) { o.canc += bruto; return; }
      if (bruto > 0) { o.linhas++; o.rec += v(r, 'item') - v(r, 'descML') - v(r, 'descVend'); o.envC += v(r, 'envComp'); o.juros += v(r, 'juros'); o.un += nm(r, m.un) || 1; if (o.data == null) o.data = r[m.data]; }
      o.tar += v(r, 'tarifas'); o.envV += v(r, 'envVend');
      ['anuncio', 'sku', 'titulo'].forEach(function (c) { o[c] = o[c] || txt(r, m[c]); });
    });
    // a taxa de parcelamento que o comprador pagou entra e sai: tira dos dois lados. Sem a coluna do frete do vendedor não dá para separar a tarifa.
    var separa = m.envVend != null, prontas = ordem.filter(function (o) { return o.linhas > 0 && o.rec > 0; }).map(function (o) {
      var tar = separa ? Math.max(0, arred(o.tar - o.envV - o.juros)) : 0;
      return [o.id, o.data, o.bruto <= TOL ? (/devol|reembols/.test(o.sts) && !/cancel/.test(o.sts) ? 'devolucao' : 'cancelada') : /devol|reembols/.test(o.sts) ? 'devolucao parcial' : 'venda', o.un, arred(o.rec), arred(o.envC), -tar, -arred(o.envV), arred(o.canc), arred(o.liq), o.anuncio, o.sku, o.titulo];
    });
    analisarMLVendas(prontas, { mapa: { venda: 0, data: 1, estado: 2, un: 3, receita: 4, recEnvio: 5, tarifa: 6, tarifaEnvio: 7, cancel: 8, total: 9, anuncio: 10, sku: 11, titulo: 12 } }, par, saida);
  }
  // Custos da fatura que não pertencem a uma venda: o relatório de vendas não mostra nenhum deles.
  var FORA = [['afiliad', 'Comissão de afiliados'], ['difal|icms', 'ICMS da venda para outro estado (DIFAL)'], ['minha pagina|mi pagina', 'Minha página'], ['publicidad|product ads|brand ads|\\bads\\b', 'Anúncio pago'],
    ['antig|prolongad', 'Estoque antigo no Full'], ['exced', 'Espaço a mais no Full'], ['inconform|descumpr|penalid', 'Envio ao Full fora do combinado'], ['cole(c)?ta', 'Coleta do Full'], ['retir|descart', 'Retirada ou descarte no Full'], ['armazen|almacen|full', 'Armazenamento no Full']]
    .map(function (f) { return [new RegExp(f[0]), f[1]]; });
  function custoFora(dk, venda) {
    for (var i = 0; i < FORA.length; i++) if (FORA[i][0].test(dk)) return !venda || i < 2 ? FORA[i][1] : '';
    return '';
  }
  function analisarMLFat(rows, rec, par, saida) {
    var m = rec.mapa, linhas = [], estornados = {}, porVenda = {}, porAnuncio = {}, tars = {};
    rows.forEach(function (r) {
      var v = nm(r, m.valor); if (v == null) return;
      var det = txt(r, m.detalhe), dk = chave(det), ref = txt(r, m.estornada);
      var est = /estorn/.test(dk) || (ref !== '' && chave(ref) !== 'nao se aplica');
      var o = { venda: txt(r, m.venda), anuncio: txt(r, m.anuncio), titulo: txt(r, m.titulo), detalhe: det, dk: dk, valor: Math.abs(v), est: est,
        num: txt(r, m.numTarifa), ref: ref, data: dat(r[m.data]), preco: nm(r, m.preco), qtd: nm(r, m.qtd) };
      if (est && o.ref) estornados[o.ref] = true;
      linhas.push(o);
    });
    var cobr = linhas.filter(function (o) { return !o.est && !estornados[o.num]; }), dups = {};
    linhas.forEach(function (o) {
      var t = custoFora(o.dk, o.venda), volta = o.est && !o.ref; if (!t || (o.est && !volta) || estornados[o.num]) return;
      var x = saida.fora[t] || (saida.fora[t] = { n: 0, valor: 0 }); x.valor += volta ? -o.valor : o.valor; if (!volta) x.n++;
    });
    cobr.forEach(function (o) {
      var ctx = { plat: 'ml', venda: o.venda || '(sem venda)', anuncio: o.anuncio, titulo: o.titulo, data: o.data };
      if (o.venda && !porVenda[o.venda]) { porVenda[o.venda] = 1; if (o.preco != null) saida.vendas.push({ id: o.venda, data: o.data, receita: o.preco * (o.qtd || 1), cancelada: false }); }
      if (!o.venda && /envio|frete|tarifa/.test(o.dk) && !custoFora(o.dk, '') && !/publicidade|ads|armazen|full|gest|fatura/.test(o.dk))
        saida.achados.push(achado(Object.assign({ regra: 'sem_venda', conf: 'conferir', valor: o.valor, detalhe: o.detalhe + ' de ' + brl(o.valor) + ' sem número de venda associado.' }, ctx)));
      if (/diferen/.test(o.dk) && /medida|peso/.test(o.dk))
        saida.achados.push(achado(Object.assign({ regra: 'diferenca_medidas', conf: 'conferir', valor: o.valor, detalhe: 'Custo por diferença de medidas ou peso de ' + brl(o.valor) + '. Compare com as medidas reais do produto (foto com régua e balança).' }, ctx)));
      else if (/devolu/.test(o.dk))
        saida.achados.push(achado(Object.assign({ regra: 'tarifa_devolucao', conf: 'conferir', valor: o.valor, detalhe: o.detalhe + ' de ' + brl(o.valor) + '. Contestável quando a devolução não foi culpa sua.' }, ctx)));
      if (/tarifa de venda/.test(o.dk) && o.preco) {
        var base = o.preco * (o.qtd || 1), fixo = fixoML(o.preco) * (o.qtd || 1), esp = base * par.tetoML / 100 + fixo, alto = o.valor - esp > TOL;
        if (alto) saida.achados.push(achado(Object.assign({ regra: 'tarifa_alta', conf: 'conferir', valor: o.valor - esp,
          detalhe: 'Tarifa de venda de ' + brl(o.valor) + ' sobre ' + brl(base) + ' (' + pct(o.valor / base) + '). Com ' + String(par.tetoML).replace('.', ',') + '%' + (fixo ? ' mais o custo fixo' : '') + ', seriam no máximo ' + brl(esp) + '.' }, ctx)));
        (tars[o.anuncio || o.titulo] = tars[o.anuncio || o.titulo] || []).push({ p: pctTarifa(o.valor, base, fixo, par.tetoML), base: base, ctx: ctx, alto: alto });
      }
      if (o.venda && o.num) { var k = [o.venda, o.anuncio, o.dk, o.valor.toFixed(2)].join('|'); (dups[k] = dups[k] || []).push(o); }
      var ak = o.anuncio || o.titulo || '(sem anúncio)', g = porAnuncio[ak] || (porAnuncio[ak] = { chave: ak, plat: 'ml', anuncio: o.anuncio, sku: '', titulo: o.titulo, un: 0, receita: 0, tarifas: 0, frete: 0, liquido: 0, vendas: 0, _v: {}, fretes: [] });
      var ehFrete = /envio|frete/.test(o.dk);
      if (custoFora(o.dk, o.venda)) { saida.foraBruto += o.valor; if (ehFrete) saida.foraFrete += o.valor; }
      g.tarifas += ehFrete ? 0 : o.valor; g.frete += ehFrete ? o.valor : 0;
      if (ehFrete && o.venda && o.preco > 0 && !/devolu|diferen|full|coleta de|armazen/.test(o.dk)) g.fretes.push({ v: o.valor, ctx: ctx, un: o.qtd || 1, preco: o.preco, comprador: 0 });
      if (o.venda && !g._v[o.venda]) { g._v[o.venda] = 1; g.vendas++; g.un += o.qtd || 1; g.receita += (o.preco || 0) * (o.qtd || 1); }
    });
    Object.keys(tars).forEach(function (k) { if (k) tarifasFora(tars[k], saida); });
    Object.keys(dups).forEach(function (k) {
      var l = dups[k]; if (l.length < 2) return;
      var o = l[0], unica = (o.qtd || 1) <= 1;
      saida.achados.push(achado({ plat: 'ml', venda: o.venda, anuncio: o.anuncio, titulo: o.titulo, data: o.data, regra: 'cobranca_duplicada', conf: unica ? 'alta' : 'conferir', valor: o.valor * (l.length - 1),
        detalhe: o.detalhe + ' de ' + brl(o.valor) + ' lançada ' + l.length + ' vezes para a mesma venda e o mesmo anúncio (tarifas ' + l.map(function (x) { return x.num; }).join(', ') + '). Excedente: ' + brl(o.valor * (l.length - 1)) + '.' }));
    });
    conferirFretes(porAnuncio, saida);
    Object.keys(porAnuncio).forEach(function (k) { var g = porAnuncio[k]; g.liquido = g.receita - g.tarifas - g.frete; delete g._v; delete g.fretes; saida.grupos.push(g); });
  }

  function analisarShopee(rows, rec, par, saida) {
    var m = rec.mapa, pedidos = {}, ordem = [];
    rows.forEach(function (r) {
      var id = txt(r, m.pedido); if (!id) return;
      var o = pedidos[id]; if (!o) { o = pedidos[id] = { id: id, status: chave(txt(r, m.status)), data: dat(r[m.data]), taxa: 0, totalPed: 0, itens: [] }; ordem.push(id); }
      var t = Math.abs(nm(r, m.comissao) || 0) + Math.abs(nm(r, m.servico) || 0) + Math.abs(nm(r, m.transacao) || 0);
      if (t > o.taxa) o.taxa = t; // as taxas do pedido se repetem em cada linha de item
      var qi = nm(r, m.qtd) || 1, rec = nm(r, m.receita), un = nm(r, m.unit);
      if (rec == null) rec = un != null ? un * qi : 0; // sem subtotal: preço unitário vezes quantidade
      var tp = nm(r, m.totalPedido); if (tp != null && Math.abs(tp) > o.totalPed) o.totalPed = Math.abs(tp);
      o.itens.push({ sku: txt(r, m.sku), produto: txt(r, m.produto), qtd: qi, receita: rec });
    });
    var porItem = {};
    ordem.forEach(function (id) {
      var o = pedidos[id], rc = o.itens.reduce(function (s, i) { return s + i.receita; }, 0), cancelado = /cancel/.test(o.status);
      if (rc <= 0 && o.totalPed > 0) { rc = o.totalPed; if (o.itens.length === 1) o.itens[0].receita = rc; } // último recurso: total do pedido
      var ctx = { plat: 'shopee', venda: id, anuncio: '', titulo: o.itens[0] ? o.itens[0].produto : '', data: o.data };
      saida.vendas.push({ plat: 'shopee', id: id, data: o.data, receita: cancelado ? 0 : rc, cancelada: cancelado });
      if (cancelado && o.taxa > TOL) saida.achados.push(achado(Object.assign({ regra: 'shopee_cancelado', conf: 'alta', valor: o.taxa,
        detalhe: 'Pedido cancelado com ' + brl(o.taxa) + ' em taxas (comissão, serviço e transação).' }, ctx)));
      else if (!cancelado && rc > 0 && o.taxa > 0) {
        var un = 0, esp = o.itens.reduce(function (t, i) { var x = i.receita > 0 ? taxaShopee(i.receita / i.qtd, o.data) : 0; un += i.qtd; return t == null || x == null ? null : t + x * i.qtd; }, 0);
        if (esp != null) {
          esp += rc * (par.extraShopee || 0) / 100;
          var folga = 3 * un; // vendedor CPF com mais de 450 pedidos em 90 dias paga R$ 3 a mais por item: isso não é erro
          if (o.taxa - esp - folga > TOL) saida.achados.push(achado(Object.assign({ regra: 'shopee_taxa_alta', conf: 'conferir', valor: o.taxa - esp - folga,
            detalhe: 'Taxas de ' + brl(o.taxa) + ' sobre ' + brl(rc) + '. Pela tabela da faixa de preço seriam ' + brl(esp) + ', ou ' + brl(esp + folga) + ' para CPF com mais de 450 pedidos em 90 dias.' }, ctx)));
        }
      }
      if (!cancelado) o.itens.forEach(function (i) {
        var k = i.sku || i.produto || '(sem identificação)', g = porItem[k] || (porItem[k] = { chave: k, plat: 'shopee', anuncio: '', sku: i.sku, titulo: i.produto, un: 0, receita: 0, tarifas: 0, frete: 0, liquido: 0, vendas: 0 });
        var parte = rc > 0 ? i.receita / rc : 1 / o.itens.length;
        g.un += i.qtd; g.receita += i.receita; g.tarifas += o.taxa * parte; g.liquido += i.receita - o.taxa * parte; g.vendas++;
      });
    });
    Object.keys(porItem).forEach(function (k) { saida.grupos.push(porItem[k]); });
  }

  // Carteira da Shopee: junta por pedido os ajustes que saíram, menos os que voltaram pelo mesmo motivo. Imposto, anúncio e empréstimo ficam fora.
  function analisarCarteira(rows, rec, par, saida) {
    var m = rec.mapa, soma = {}, ordem = [];
    rows.forEach(function (r, i) {
      var desc = txt(r, m.desc), d = chave(desc), v = Math.abs(nm(r, m.valor) || 0);
      if (!/^ajuste/.test(chave(txt(r, m.tipo))) || !v || /falh|cancel|recus/.test(chave(txt(r, m.status)))) return;
      if (/anuncio|\bads\b|recarga|difal|icms|imposto|recebive|contrato|emprestimo/.test(d)) return;
      var id = txt(r, m.pedido).replace(/^#|^-$/g, ''), peso = /frete|peso|dimens|medida|cubad|divergencia/.test(d), k = (id || 'linha' + i) + (peso ? '|p' : '|a');
      var o = soma[k]; if (!o) { o = soma[k] = { id: id, peso: peso, desc: desc, data: dat(r[m.data]), total: 0, n: 0 }; ordem.push(k); }
      if (/^(saida|money out)/.test(chave(txt(r, m.direcao)))) { o.total += v; o.n++; } else o.total -= v;
    });
    ordem.forEach(function (k) {
      var o = soma[k]; if (o.total <= TOL) return;
      var dia = o.data == null ? '' : new Date(o.data).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
      saida.achados.push(achado({ regra: o.peso ? 'shopee_peso' : 'shopee_ajuste', conf: 'conferir', valor: o.total, plat: 'shopee', venda: o.id || 'sem número' + (dia ? ', ' + dia : ''), anuncio: '', titulo: '', data: o.data,
        ref: o.id ? '' : 'transação' + (dia ? ' de ' + dia : ' sem número de pedido'),
        detalhe: 'A carteira teve ' + (o.n > 1 ? o.n + ' descontos' : 'desconto') + ' de ' + brl(arred(o.total)) + (dia ? ' em ' + dia : '') + (o.desc ? ', com a descrição "' + o.desc.slice(0, 120) + '"' : '') + '.' }));
    });
  }

  function analisarPlanilhas(planilhas, nome, par, saida) {
    for (var s = 0; s < planilhas.length; s++) {
      var rec = reconhecer(planilhas[s]); if (!rec) continue;
      var linhas = planilhas[s].slice(rec.cab + 1).filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
      ({ mlVendas: analisarMLVendas, mlFat: analisarMLFat, mlConc: analisarMLConc, shopee: analisarShopee, carteira: analisarCarteira })[rec.tipo](linhas, rec, par, saida);
      saida.arquivos.push({ nome: nome, tipo: rec.tipo, linhas: linhas.length });
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- resumo, margem, CPF
  function novoResultado() { return { achados: [], grupos: [], vendas: [], arquivos: [], erros: [], fora: {}, foraBruto: 0, foraFrete: 0 }; }
  function finalizar(res) {
    res.achados.sort(function (a, b) { return (a.conf === b.conf ? 0 : a.conf === 'alta' ? -1 : 1) || b.valor - a.valor; });
    var soma = function (c) { return arred(res.achados.filter(function (a) { return !c || a.conf === c; }).reduce(function (s, a) { return s + a.valor; }, 0)); };
    res.totalAlta = soma('alta'); res.totalConferir = soma('conferir'); res.total = arred(res.totalAlta + res.totalConferir);
    res.porRegra = {};
    res.achados.forEach(function (a) { var x = res.porRegra[a.regra] || (res.porRegra[a.regra] = { rotulo: a.rotulo, n: 0, valor: 0 }); x.n++; x.valor = arred(x.valor + a.valor); });
    var mapa = {};
    res.grupos.forEach(function (g) {
      var x = mapa[g.plat + '|' + g.chave]; if (!x) { mapa[g.plat + '|' + g.chave] = Object.assign({}, g); return; }
      ['un', 'receita', 'tarifas', 'frete', 'liquido', 'vendas'].forEach(function (c) { x[c] += g[c]; });
    });
    res.grupos = Object.keys(mapa).map(function (k) { return mapa[k]; }).sort(function (a, b) { return b.receita - a.receita; });
    res.cpf = termometroCPF(res.vendas);
    res.foraLista = Object.keys(res.fora).map(function (k) { return { nome: k, n: res.fora[k].n, valor: arred(res.fora[k].valor) }; }).filter(function (o) { return o.valor > TOL; }).sort(function (a, b) { return b.valor - a.valor; });
    res.foraTotal = arred(res.foraLista.reduce(function (s, o) { return s + o.valor; }, 0));
    // A conta do mês. Com dois arquivos a mesma venda pode aparecer duas vezes, então só vale para um.
    var tot = function (c) { return res.grupos.reduce(function (s, g) { return s + (g[c] || 0); }, 0); };
    res.mes = null;
    if (res.arquivos.length === 1 && res.arquivos[0].tipo !== 'carteira' && tot('receita') > 0) {
      var q = { vendas: tot('receita'), tarifas: tot('tarifas') - (res.foraBruto - res.foraFrete), frete: tot('frete') - res.foraFrete, fora: res.foraTotal, ficou: tot('liquido') + res.foraBruto - res.foraTotal };
      q.outros = q.vendas - q.tarifas - q.frete - q.fora - q.ficou;
      Object.keys(q).forEach(function (k) { q[k] = arred(q[k]); }); res.mes = q;
    }
    return res;
  }
  // custoUnit = custo do produto informado pelo vendedor (opcional)
  function margem(g, custoUnit) {
    var c = custoUnit > 0 ? custoUnit * g.un : 0;
    return { antes: g.receita > 0 ? g.liquido / g.receita : null, real: custoUnit > 0 && g.receita > 0 ? (g.liquido - c) / g.receita : null, lucro: g.liquido - c };
  }
  function precoNovo(g, custoUnit, alvoPct) {
    if (!(custoUnit > 0) || !(g.un > 0) || !(g.receita > 0)) return null;
    var taxa = g.tarifas / g.receita, freteUn = g.frete / g.un, den = 1 - taxa - alvoPct / 100;
    if (den <= 0.05) return { inviavel: true, taxa: taxa };
    var p = (custoUnit + freteUn) / den, novo = Math.ceil(p) - 0.1;
    if (novo < p) novo += 1;
    return { novo: arred(novo), atual: arred(g.receita / g.un), taxa: taxa, freteUn: freteUn, inviavel: false };
  }
  function termometroCPF(vendas) {
    var v = vendas.filter(function (x) { return x.data != null && !x.cancelada; });
    if (!v.length) return null;
    var fim = Math.max.apply(null, v.map(function (x) { return x.data; })), ini = Math.min.apply(null, v.map(function (x) { return x.data; }));
    var dias = Math.max(1, Math.round((fim - ini) / 86400000) + 1), d90 = fim - 89 * 86400000, ids = {}, ped90 = 0, fat = 0;
    v.forEach(function (x) { fat += x.receita; if (x.data >= d90 && !ids[x.id]) { ids[x.id] = 1; ped90++; } });
    return { pedidos90: ped90, dias: dias, faturado: arred(fat), anual: arred(dias >= 20 ? fat / dias * 365 : fat), cobreAno: dias >= 360, fim: fim, ini: ini, limitePedidos: 450, limiteAno: 81000 };
  }

  // ---------------------------------------------------------------- saídas pagas
  var CORPO = {
    cancelada_cobrada: 'A venda foi cancelada e ficou uma cobrança sem estorno. Peço o estorno do valor de {v}.',
    devolucao_saldo: 'Houve devolução e a tarifa de venda não voltou por inteiro. Se a devolução não foi por culpa minha, peço a revisão e o estorno de {v}.',
    tarifa_alta: 'A tarifa cobrada ficou acima do percentual esperado para a categoria e o tipo de anúncio. Peço a conferência e o estorno da diferença de {v}.',
    tarifa_fora: 'A tarifa desta venda saiu com percentual maior que o das outras vendas do mesmo anúncio. Peço a conferência e o estorno da diferença de {v}.',
    peso_maior: 'O frete desta venda foi cobrado numa faixa de peso maior do que a das outras vendas do mesmo anúncio, com a mesma embalagem. Peço nova medição do pacote e o estorno da diferença de {v}.',
    frete_fora: 'O frete desta venda saiu bem acima do valor das outras vendas do mesmo anúncio, com a mesma embalagem. Peço nova medição e o estorno da diferença de {v}.',
    cobranca_duplicada: 'A mesma cobrança foi lançada mais de uma vez para esta venda. Peço o estorno do valor duplicado, {v}.',
    sem_venda: 'Há uma cobrança sem número de venda associado. Peço que informem a origem ou estornem o valor de {v}.',
    diferenca_medidas: 'Foi cobrado custo por diferença de medidas e peso que não confere com o produto real. Peço nova medição e o estorno de {v}.',
    tarifa_devolucao: 'Foi cobrada tarifa de devolução. Se a devolução não foi por culpa minha, peço a revisão e o estorno de {v}.',
    shopee_cancelado: 'O pedido foi cancelado e as taxas continuaram cobradas. Peço o estorno de {v}.',
    shopee_taxa_alta: 'As taxas deste pedido ficaram acima do esperado pela tabela vigente. Peço a conferência e o estorno da diferença de {v}.',
    shopee_peso: 'O pacote não passa do peso e das medidas cadastrados no anúncio. Peço a revisão da medição e a devolução de {v}. Seguem as fotos na balança e com a fita métrica.',
    shopee_ajuste: 'Peço que informem o motivo deste desconto e, se ele não se aplicar ao pedido, a devolução de {v}.'
  };
  function textoReclamacao(a) {
    var plat = a.plat === 'ml' ? 'Mercado Livre' : 'Shopee', ref = a.ref ? 'na ' + a.ref : (a.plat === 'ml' ? 'na venda ' : 'no pedido ') + '#' + a.venda;
    return 'Olá. Gostaria de abrir uma reclamação sobre uma cobrança ' + (a.plat === 'ml' ? 'do ' : 'da ') + plat + ', ' + ref + (a.anuncio ? ' (anúncio ' + a.anuncio + ')' : '') + '.\n' +
      a.detalhe + '\n' + CORPO[a.regra].replace('{v}', brl(a.valor)) + '\n' +
      'Posso enviar fotos, medidas e comprovantes, se for preciso. Peço o retorno por este chamado.';
  }
  function csvCelula(v) { v = String(v == null ? '' : v); return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function csvVirg(n) { return n == null || n === '' ? '' : Number(n).toFixed(2).replace('.', ','); }
  function csvAchados(achados) {
    var l = [['Plataforma', 'Venda', 'Anúncio', 'Título', 'Regra', 'Confiança', 'Valor (R$)', 'Detalhe'].join(';')];
    achados.forEach(function (a) { l.push([a.plat === 'ml' ? 'Mercado Livre' : 'Shopee', a.venda, a.anuncio, a.titulo, a.rotulo, a.conf === 'alta' ? 'Alta' : 'Conferir', csvVirg(a.valor), a.detalhe].map(csvCelula).join(';')); });
    return '﻿' + l.join('\r\n');
  }
  function csvPrecos(grupos, custos, alvo) {
    var l = [['Plataforma', 'Número do anúncio', 'SKU', 'Título', 'Preço atual (R$)', 'Preço novo (R$)', 'Custo do produto (R$)', 'Margem alvo (%)', 'Observação'].join(';')];
    grupos.forEach(function (g) {
      var c = custos[g.plat + '|' + g.chave], p = precoNovo(g, c, alvo); if (!p) return;
      var obs = p.inviavel ? 'Margem alvo inviável com tarifa de ' + pct(p.taxa)
        : g.plat === 'shopee' && p.novo >= 80 && p.novo <= 85 ? 'Faixa dos R$ 80: confira se compensa ficar em R$ 79,99' : '';
      l.push([g.plat === 'ml' ? 'Mercado Livre' : 'Shopee', g.anuncio, g.sku, g.titulo, p.inviavel ? '' : csvVirg(arred(g.receita / g.un)), p.inviavel ? '' : csvVirg(p.novo), csvVirg(c), alvo, obs].map(csvCelula).join(';'));
    });
    return '﻿' + l.join('\r\n');
  }

  var API = { chave: chave, num: num, dat: dat, brl: brl, pct: pct, lerCSV: lerCSV, lerXLSX: lerXLSX, lerArquivo: lerArquivo, reconhecer: reconhecer,
    novoResultado: novoResultado, analisarPlanilhas: analisarPlanilhas, finalizar: finalizar, margem: margem, precoNovo: precoNovo, taxaShopee: taxaShopee, fixoML: fixoML, textoReclamacao: textoReclamacao,
    csvAchados: csvAchados, csvPrecos: csvPrecos, PADRAO: PADRAO, ROTULOS: ROTULOS };
  root.AuditorMargem = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
