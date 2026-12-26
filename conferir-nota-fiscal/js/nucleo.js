/*
 * Conferidor de nota fiscal de marketplace (Blue Rose): só conta, sem tela. Roda no navegador; nada é enviado.
 * Regras lidas em 25/12/2026:
 *  Mercado Livre: o total da NF-e é comparado com o que o comprador pagou (total_paid_amount), a partir de 01/01/2027.
 *  Shopee (artigo 28969, de 03/12/2026): vProd cheio; cupom da loja abate inteiro; outros cupons, Pix e incentivos abatem até a comissão; frete e acréscimo somam.
 *  IBS e CBS (NT 2025.002 v1.62, de 24/12/2026): até 28/02/2027 aparecem na nota e ficam fora do valor a pagar; de 01/03/2027 em diante somam (vNFTot, ou vNF + IBS + CBS fora do Simples).
 */
(function (root) {
  'use strict';
  function cent(n) { return Math.round((Number(n) || 0) * 100 + (n < 0 ? -1e-7 : 1e-7)) / 100; }
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var s = String(v == null ? '' : v).replace(/R\$/gi, '').replace(/[\s\u00a0]/g, ''), c = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (c >= 0 && p >= 0) s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (c >= 0) s = s.replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    var n = Number(s); return s !== '' && isFinite(n) ? n : 0;
  }
  // comissão da Shopee por unidade: percentual + taxa fixa da faixa de preço (tabela desde 01/10/2026)
  function comissaoShopee(preco, qtd) {
    if (!(preco > 0)) return 0;
    var u = preco >= 200 ? preco * 0.14 + 26 : preco >= 100 ? preco * 0.14 + 20 : preco >= 80 ? preco * 0.14 + 16 : preco * 0.2 + Math.min(4.5, preco / 2);
    return cent(u * (qtd || 1));
  }
  function notaML(d) {
    var r = { vProd: cent(d.produtos), vDesc: cent(d.descontos), vFrete: cent(d.frete), vOutro: cent(d.acrescimo), excedente: 0 };
    r.vNF = cent(r.vProd - r.vDesc + r.vFrete + r.vOutro); return r;
  }
  function notaShopee(d) {
    var demais = cent((d.cupons || 0) + (d.pix || 0) + (d.incentivos || 0)), teto = cent(d.comissao), usa = Math.min(demais, teto);
    var r = { vProd: cent(d.produtos), vDesc: cent((d.cupomLoja || 0) + usa), vFrete: cent(d.frete), vOutro: cent(d.acrescimo), excedente: cent(demais - usa) };
    r.vNF = cent(r.vProd - r.vDesc + r.vFrete + r.vOutro); return r;
  }
  function comparar(nota, certo) {
    var dif = cent(nota - certo);
    return { dif: dif, estado: dif === 0 ? 'igual' : dif < 0 ? 'menor' : 'maior', falta: dif < 0 ? -dif : 0 };
  }
  // lê uma NF-e (modelo 55). doc = Document já aberto pelo DOMParser
  function lerNota(doc) {
    var t = function (n, base) { var e = (base || doc).getElementsByTagNameNS('*', n)[0]; return e ? e.textContent.trim() : ''; };
    var inf = doc.getElementsByTagNameNS('*', 'infNFe')[0], tot = doc.getElementsByTagNameNS('*', 'ICMSTot')[0];
    if (!inf || !tot) return null;
    var rtc = doc.getElementsByTagNameNS('*', 'IBSCBSTot')[0];
    var pedidos = [].map.call(doc.getElementsByTagNameNS('*', 'xPed'), function (e) { return e.textContent.trim(); });
    return { chave: chave44(inf.getAttribute('Id')), numero: t('nNF'), serie: t('serie'), data: (t('dhEmi') || t('dEmi')).slice(0, 10), modelo: t('mod'), finalidade: t('finNFe') || '1', ref: t('refNFe'),
      vProd: num(t('vProd', tot)), vDesc: num(t('vDesc', tot)), vFrete: num(t('vFrete', tot)), vOutro: num(t('vOutro', tot)), vNF: num(t('vNF', tot)), crt: t('CRT'), vNFTot: num(t('vNFTot')), imposto: rtc ? cent(num(t('vIBS', rtc)) + num(t('vCBS', rtc))) : 0,
      texto: pedidos.concat([t('infCpl'), t('infAdFisco'), t('xTexto')]).join(' ') };
  }
  // quanto o comprador paga por esta nota, contando IBS e CBS só quando eles já são cobrados
  function totalNota(n) {
    if (String(n.data) < '2027-03-01') return { valor: cent(n.vNF), comImposto: false, cedo: n.vNFTot > 0 && cent(n.vNFTot - n.vNF) > 0 };
    var v = n.vNFTot > 0 ? n.vNFTot : n.crt === '3' ? n.vNF + (n.imposto || 0) : n.vNF;
    return { valor: cent(v), comImposto: cent(v - n.vNF) > 0, cedo: false };
  }
  // duas colunas coladas do Excel: número da nota (ou do pedido) e valor pago
  function lerColadas(txt) {
    var out = [];
    String(txt || '').split(/\r?\n/).forEach(function (l) {
      if (!l.trim()) return;
      var p = l.split(/\t|;/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (p.length < 2) { var m = /^(\S+)\s+(?:R\$\s*)?(-?[\d.,]+)$/.exec(l.trim()); if (!m) return; p = [m[1], m[2]]; }
      var v = num(p[p.length - 1]), id = p[0].replace(/^#/, ''); if (v > 0 && /\d/.test(id)) out.push({ id: id, valor: cent(v) });
    });
    return out;
  }
  // relatório "Conciliação, por vendas" do Mercado Livre: valor bruto = item - descontos + envio e parcelamento pagos pelo comprador.
  // Cada linha é um evento; cancelamento entra negativo com o mesmo número da operação. Uma nota pode cobrir várias operações (carrinho).
  function titulo(s) { return String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  // chave da nota: 44 posições. O CNPJ de quem emite vai dentro dela e, desde julho de 2026, pode ter letra
  function chave44(s) {
    s = String(s == null ? '' : s); var so = s.replace(/\D/g, ''); if (so.length === 44) return so;
    return (/\d{44}/.exec(s.replace(/(\d)[ .](?=\d{4})/g, '$1')) || /\d{6}[0-9A-Z]{12}\d{26}/.exec(s.toUpperCase().replace(/([0-9A-Z])[ .](?=[0-9A-Z]{4}(?![0-9A-Z]))/g, '$1')) || [''])[0];
  }
  function detalheNota(s) {
    s = String(s == null ? '' : s); var ch = chave44(s), semCh = s.replace(/\d[\d ]{42,}\d/g, ' ').replace(/\d{6}[0-9A-Z]{12}\d{26}/g, ' ');
    var v = /valor(?:\s+total)?(?:\s+d[ae]\s+[\wçãéê-]+)*\s*[:=]?\s*(?:R\$|BRL)?\s*(\d[\d.,]*)/i.exec(semCh) || /R\$\s*(\d[\d.,]*)/.exec(semCh);
    var d = /(\d{4})-(\d{2})-(\d{2})/.exec(semCh), b = /(\d{2})\/(\d{2})\/(\d{4})/.exec(semCh);
    return { chave: ch, valor: v ? num(v[1].replace(/[.,]+$/, '')) : 0, data: d ? d[0] : b ? b[3] + '-' + b[2] + '-' + b[1] : '' };
  }
  function lerConciliacao(planilhas) {
    var rows, cab = -1, k;
    for (var p = 0; p < planilhas.length && cab < 0; p++) for (var i = 0; i < Math.min(planilhas[p].length, 40); i++) {
      k = planilhas[p][i].map(titulo); if (k.indexOf('numero da operacao') >= 0 && k.indexOf('valor bruto') >= 0) { rows = planilhas[p]; cab = i; break; }
    }
    if (cab < 0) return null;
    var col = function (re) { for (var c = 0; c < k.length; c++) if (re.test(k[c])) return c; return -1; };
    var cOp = k.indexOf('numero da operacao'), cBruto = k.indexOf('valor bruto'), cNum = col(/^(numero|n o|n) da (nf e|nfe|nota fiscal)$/), cDet = col(/detalhes? da (nota fiscal|nf e|nfe)/),
      cVal = col(/valor( total)? da (nota fiscal|nf e|nfe)/), cCh = col(/chave( de acesso)?/), cData = col(/^data da venda$/);
    if (cNum < 0 && cDet < 0 && cCh < 0) return { semNota: true, notas: [], linhas: [], vendas: 0, vendasSemNota: 0 };
    var PARTES = [['frete', col(/^envio pago pelo comprador$/)], ['juros', col(/^taxa de parcelamento paga pelo comprador$/)], ['campanha', col(/^desconto do mercado livre/)], ['desconto', col(/^desconto do vendedor/)]];
    var ops = {}, ordem = [];
    rows.slice(cab + 1).forEach(function (r) {
      var id = String(r[cOp] == null ? '' : r[cOp]).trim(); if (!/\d{6,}/.test(id)) return;
      var o = ops[id]; if (!o) { o = ops[id] = { id: id, pago: 0, soma: 0, numero: '', chave: '', valor: 0, data: '', partes: {} }; ordem.push(o); }
      var v = num(r[cBruto]); o.soma = cent(o.soma + v); if (v > 0) { o.pago = cent(o.pago + v); PARTES.forEach(function (p) { if (p[1] >= 0) o.partes[p[0]] = cent((o.partes[p[0]] || 0) + Math.abs(num(r[p[1]]))); }); }
      var d = cDet >= 0 ? detalheNota(r[cDet]) : { chave: '', valor: 0, data: '' }, ch = cCh >= 0 ? chave44(r[cCh]) : '';
      var n = cNum >= 0 ? String(r[cNum] == null ? '' : r[cNum]).trim() : '';
      if (/\d/.test(n)) o.numero = o.numero || n.replace(/\D/g, ''); if (ch.length === 44 || d.chave) o.chave = o.chave || (ch.length === 44 ? ch : d.chave);
      o.valor = o.valor || (cVal >= 0 ? num(r[cVal]) : 0) || d.valor; o.data = o.data || d.data || (cData >= 0 ? dia(r[cData]) : '');
    });
    var mapa = {}, notas = [], linhas = [], vendas = 0, sem = 0;
    ordem.forEach(function (o) {
      if (!(o.pago > 0) || o.soma <= 0) return; vendas++;
      if (!o.numero && o.chave) o.numero = String(Number(o.chave.slice(25, 34)));
      var id = o.chave || o.numero; if (!id) { sem++; linhas.push({ id: o.id, valor: o.pago }); return; }
      var g = mapa[id]; if (!g) { g = mapa[id] = { pago: 0, nota: { chave: o.chave, numero: o.numero, serie: o.chave ? String(Number(o.chave.slice(22, 25))) : '', data: o.data, finalidade: '1', ref: '', texto: '', vNF: 0, vNFTot: 0, imposto: 0, crt: '', relatorio: true, partes: {} } }; notas.push(g); }
      g.pago = cent(g.pago + o.pago); g.nota.vNF = g.nota.vNF || o.valor; g.nota.texto += ' ' + o.id; Object.keys(o.partes).forEach(function (p) { g.nota.partes[p] = cent((g.nota.partes[p] || 0) + o.partes[p]); });
    });
    notas.forEach(function (g) { linhas.push({ id: g.nota.chave || g.nota.numero, valor: g.pago }); });
    return { semNota: false, notas: notas.map(function (g) { return g.nota; }).filter(function (n) { return n.vNF > 0; }), linhas: linhas, vendas: vendas, vendasSemNota: sem };
  }
  // que parte da venda explica a diferença? frete e juros faltando deixam a nota menor; desconto não abatido deixa maior
  function causa(partes, dif) {
    if (!partes || !dif) return [];
    var L = [['frete', -1], ['juros', -1], ['campanha', 1], ['desconto', 1]].filter(function (p) { return partes[p[0]] > 0; }), melhor = [];
    for (var m = 1; m < 1 << L.length; m++) {
      var s = 0, q = []; L.forEach(function (p, i) { if (m >> i & 1) { s += p[1] * partes[p[0]]; q.push(p[0]); } });
      if (Math.abs(cent(s - dif)) <= 0.01 && (!melhor.length || q.length < melhor.length)) melhor = q;
    }
    return melhor;
  }
  function dia(v) {
    if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5).toISOString().slice(0, 10) : '';
    var b = /(\d{2})\/(\d{2})\/(\d{4})/.exec(v), d = /\d{4}-\d{2}-\d{2}/.exec(v); return d ? d[0] : b ? b[3] + '-' + b[2] + '-' + b[1] : '';
  }
  function soDig(s) { return String(s).replace(/\D/g, '').replace(/^0+/, ''); }
  // junta nota e valor pago; complementar soma na nota original. digitado = { chave: valor }
  function conferir(notas, linhas, digitado) {
    var porChave = {}, orig = [], soltas = [];
    notas.forEach(function (n) { if (n.finalidade === '2') soltas.push(n); else if (!porChave[n.chave || n.numero]) { porChave[n.chave || n.numero] = n; n.complemento = 0; orig.push(n); } });
    soltas.forEach(function (c) { var o = porChave[c.ref]; if (o) { o.complemento = cent(o.complemento + totalNota(c).valor); c.ligada = true; } });
    var porDig = {}, comLetra = [];
    linhas.forEach(function (l) { var d = soDig(l.id); if (d && !porDig[d]) porDig[d] = l; if (/[a-z]/i.test(l.id) && l.id.length >= 8) comLetra.push([l.id.toUpperCase(), l]); });
    var res = orig.map(function (n) {
      var v = digitado && digitado[n.chave || n.numero], achou = v > 0 ? { valor: v } : null;
      if (!achou) achou = porDig[soDig(n.chave)] || null;
      if (!achou) n.texto.replace(/\D/g, ' ').split(/\s+/).some(function (x) { var d = x.replace(/^0+/, ''); achou = d.length >= 8 && porDig[d] || null; return achou; });
      if (!achou && soDig(n.numero).length < 8) achou = porDig[soDig(n.numero)] || null;
      if (!achou && comLetra.length) { var T = n.texto.toUpperCase(); achou = (comLetra.filter(function (x) { return T.indexOf(x[0]) >= 0; })[0] || [])[1] || null; }
      var q = totalNota(n), total = cent(q.valor + n.complemento), r = { nota: n, total: total, comImposto: q.comImposto, cedo: q.cedo, pago: achou ? achou.valor : null };
      return Object.assign(r, achou ? comparar(total, achou.valor) : { dif: null, estado: 'sem', falta: 0 });
    });
    return { itens: res, complementaresSemOriginal: soltas.filter(function (c) { return !c.ligada; }) };
  }
  var API = { num: num, cent: cent, comissaoShopee: comissaoShopee, notaML: notaML, notaShopee: notaShopee, comparar: comparar, lerNota: lerNota, totalNota: totalNota, lerColadas: lerColadas, lerConciliacao: lerConciliacao, causa: causa, detalheNota: detalheNota, conferir: conferir };
  root.NotaMarketplace = API; if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
