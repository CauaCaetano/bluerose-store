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
    return { chave: String(inf.getAttribute('Id') || '').replace(/\D/g, ''), numero: t('nNF'), serie: t('serie'), data: (t('dhEmi') || t('dEmi')).slice(0, 10), modelo: t('mod'), finalidade: t('finNFe') || '1', ref: t('refNFe'),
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
  function soDig(s) { return String(s).replace(/\D/g, '').replace(/^0+/, ''); }
  // junta nota e valor pago; complementar soma na nota original. digitado = { chave: valor }
  function conferir(notas, linhas, digitado) {
    var porChave = {}, orig = [], soltas = [];
    notas.forEach(function (n) { if (n.finalidade === '2') soltas.push(n); else if (!porChave[n.chave || n.numero]) { porChave[n.chave || n.numero] = n; n.complemento = 0; orig.push(n); } });
    soltas.forEach(function (c) { var o = porChave[c.ref]; if (o) { o.complemento = cent(o.complemento + totalNota(c).valor); c.ligada = true; } });
    var res = orig.map(function (n) {
      var v = digitado && digitado[n.chave || n.numero], achou = v > 0 ? { valor: v } : null;
      if (!achou) achou = linhas.filter(function (l) {
        var d = soDig(l.id); if (!d) return false;
        return d === soDig(n.chave) || (d.length >= 8 ? n.texto.replace(/\D/g, ' ').split(/\s+/).indexOf(d) >= 0 : d === soDig(n.numero)) || (/[a-z]/i.test(l.id) && l.id.length >= 8 && n.texto.toUpperCase().indexOf(l.id.toUpperCase()) >= 0);
      })[0] || null;
      var q = totalNota(n), total = cent(q.valor + n.complemento), r = { nota: n, total: total, comImposto: q.comImposto, cedo: q.cedo, pago: achou ? achou.valor : null };
      return Object.assign(r, achou ? comparar(total, achou.valor) : { dif: null, estado: 'sem', falta: 0 });
    });
    return { itens: res, complementaresSemOriginal: soltas.filter(function (c) { return !c.ligada; }) };
  }
  var API = { num: num, cent: cent, comissaoShopee: comissaoShopee, notaML: notaML, notaShopee: notaShopee, comparar: comparar, lerNota: lerNota, totalNota: totalNota, lerColadas: lerColadas, conferir: conferir };
  root.NotaMarketplace = API; if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
