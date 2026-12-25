/* Contas dos guias do vendedor: folga na reputação do Mercado Livre, sobra com cupom, margem e limite de CPF na Shopee.
   Limites e taxas com fonte e data em cada guia. Nada do que a pessoa digita sai do aparelho. */
(function (root) {
  'use strict';
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); var n = Number(s); return s && isFinite(n) ? n : NaN; }
  function cent(n) { return Math.round((n + 1e-9) * 100) / 100; }
  var LIM = { 60: { rec: [2, 1], can: [1.5, 0.5], env: [10, 6] }, 365: { rec: [2, 1], can: [2.5, 0.5], env: [13, 6] } };
  function folga(vendas, teve, limite) { var cabe = Math.floor(vendas * limite / 100 + 1e-9); return { cabe: cabe, resta: cabe - teve, pct: vendas ? teve / vendas * 100 : 0 }; }
  function reputacao(vendas, dias, teve) {
    var o = {}, verde = true, lider = true;
    ['rec', 'can', 'env'].forEach(function (k) { var l = LIM[dias][k]; o[k] = folga(vendas, teve[k], l[0]); o[k].limite = l[0]; if (o[k].resta < 0) verde = false; if (folga(vendas, teve[k], l[1]).resta < 0) lider = false; });
    o.verde = verde; o.lider = lider; return o;
  }
  /* tabela da Shopee por faixa de preço; o adicional de CPF com mais de 450 pedidos fica de fora */
  /* abaixo de R$ 9 a taxa por item é metade do preço */
  function taxa(p) { return p < 80 ? cent(p * 0.2 + Math.min(4.5, p / 2)) : cent(p * 0.14 + (p < 100 ? 16 : p < 200 ? 20 : 26)); }
  function cupom(preco, custo, pct) {
    var c = cent(preco * pct / 100), sem = cent(preco - taxa(preco) - custo), com = cent(sem - c);
    return { cupom: c, taxa: taxa(preco), sem: sem, com: com, vezes: sem > 0 && com > 0 ? Math.ceil(10 * sem / com - 1e-9) : null };
  }
  var FAIXAS = [[0, 9, 0.7, 0], [9, 80, 0.2, 4.5], [80, 100, 0.14, 16], [100, 200, 0.14, 20], [200, Infinity, 0.14, 26]];
  function precoPara(custo, imposto, meta) {
    for (var i = 0; i < FAIXAS.length; i++) {
      var q = FAIXAS[i], d = 1 - q[2] - (imposto + meta) / 100; if (d <= 1e-9) continue;
      var v = Math.max(q[0], Math.ceil((custo + q[3]) / d * 100 - 1e-6) / 100);
      if (v > 0 && v < q[1]) return v;
    }
    return null;
  }
  function margem(preco, custo, imposto) {
    var t = taxa(preco), i = cent(preco * imposto / 100), s = cent(preco - t - i - custo);
    return { taxa: t, imposto: i, sobra: s, pct: s / preco * 100 };
  }
  var TETO = 81000, PEDIDOS = 450;
  function limite(vendido, mes, pedidos) {
    var falta = cent(TETO - vendido);
    return { falta: falta, media: cent(TETO / 12), passaNoRitmo: mes * 12 >= TETO, pedidos: PEDIDOS - pedidos };
  }
  /* adicional do CPF: regressivo abaixo de R$ 12, como nos exemplos oficiais (item de R$ 10: taxa por item de 6,50) */
  function extraCpf(p) { return p >= 12 ? 3 : p >= 10 ? cent(2 + (p - 10) / 2) : cent(Math.min(2, p / 4)); }
  function taxas(p, cpf) { var t = taxa(p), e = cpf ? extraCpf(p) : 0, c = cent(p * (p < 80 ? 0.2 : 0.14)); return { comissao: c, item: cent(t - c + e), total: cent(t + e), pct: (t + e) / p * 100 }; }
  function tarifaML(p, min, max, frete) { var a = cent(p * min / 100), b = cent(p * max / 100); return { min: a, max: b, totMin: cent(a + frete), totMax: cent(b + frete), sobraMin: cent(p - b - frete), sobraMax: cent(p - a - frete) }; }
  var PAUSA = {
    estoque: ['Reponha o estoque', 'O anúncio volta sozinho, a não ser que você mesmo tenha pausado. Se usa sistema integrado, veja se ele não mandou estoque zero.'],
    preco: ['Confira o preço e reative', 'Mudança grande de preço faz o anúncio parar. Veja se não foi erro de digitação antes de reativar.'],
    foto: ['Troque a foto de capa', 'Use uma foto nítida, com fundo limpo, sem texto nem logotipo. Envie o arquivo em vez do link.'],
    contato: ['Tire telefone, site e rede social', 'Procure no título, na descrição e dentro das fotos. Salve e só depois reative.'],
    categoria: ['Mude para a categoria certa', 'Escolha a categoria do produto e salve. Confira a comissão, porque ela pode mudar.'],
    repetido: ['Junte tudo em um anúncio só', 'Deixe um anúncio com variações de cor e tamanho e encerre os repetidos.'],
    parado: ['Reative se ainda vende', 'Anúncio sem venda nem visita é pausado. Se o produto saiu de linha, exclua.'],
    marca: ['Responda à denúncia no prazo', 'Envie a nota fiscal de compra ou a autorização de revenda. Sem resposta no prazo, o anúncio é removido.'],
    naosei: ['Abra o anúncio e leia o aviso', 'O motivo e a correção estão no aviso e no seu e-mail. Corrija só o que foi apontado.']
  };
  function cancelado(quem, coletado, cobrado) {
    return { conta: quem !== 'comprador', pacote: coletado ? 'foi' : 'tirar', cobrar: cobrado > 0 };
  }
  function compara(p, custo, imp, comML, frete, cpf) {
    var i = cent(p * imp / 100), c = cent(p * comML / 100), t = taxas(p, cpf).total;
    return { ml: cent(p - custo - i - c - frete), shopee: cent(p - custo - i - t), taxaML: cent(c + frete), taxaShopee: t };
  }
  var FAIXA_PONTO = [[15, 1500, 28, 'Os anúncios somem e a conta é congelada'], [12, 1000, 28, 'A loja aparece 30% menos'], [9, 500, 21, 'A loja aparece 20% menos'], [6, 250, 14, 'A loja aparece 10% menos'], [3, 100, 14, 'A loja aparece 5% menos']];
  function pontos(n, vendas, lancado) {
    var q = null, i; for (i = 0; i < FAIXA_PONTO.length && !q; i++) if (n >= FAIXA_PONTO[i][0]) q = FAIXA_PONTO[i];
    function mais(d) { var z = new Date(lancado.getTime()); z.setDate(z.getDate() + d); return z; }
    var m = lancado.getMonth(), zera = new Date(lancado.getFullYear(), m - m % 3 + 3, 1);
    return { faixa: q, multa: q && !(vendas < 2500) ? q[1] : 0, dias: q ? q[2] : 0, comeca: mais(7), desconto: mais(21), recurso: mais(14), zera: zera };
  }
  function envio(frete, embalar, armazem, entregador, km, entregas) {
    var o = [['Full', cent(frete + armazem)], ['Coleta ou agência', cent(frete + embalar)], ['Flex', cent((entregador + km) / entregas + embalar)]];
    return { l: o, melhor: o.slice().sort(function (a, b) { return a[1] - b[1]; })[0], minFlex: frete > 0 ? Math.ceil((entregador + km) / frete - 1e-9) : null };
  }
  function ads(p, gastos, gasto, vendas) {
    var s = cent(p - gastos), m = p ? s / p * 100 : 0, por = vendas > 0 ? cent(gasto / vendas) : null;
    return { sobra: s, acosMax: Math.floor(m * 10 + 1e-6) / 10, porVenda: por, acos: por === null ? null : Math.round(por / p * 1000) / 10, fica: por === null ? cent(-gasto) : cent(s - por), total: cent(vendas * s - gasto) };
  }
  function tiktok(p, frete, criador, custo) {
    var a = p < 50, c = cent(p * (a ? 0.10 : 0.06)), i = a ? 4 : 6, fr = frete ? Math.min(50, cent(p * 0.06)) : 0, cr = cent(p * criador / 100), t = cent(c + i + fr + cr);
    return { comissao: c, item: i, frete: fr, criador: cr, total: t, sobra: cent(p - t - custo) };
  }
  function precoml(custo, kg, imp, com, margem, frete) {
    var k = 1 - (imp + com + margem) / 100, q, n, i, fr; if (k <= 0) return null; q = custo / k;
    for (i = 0; i < 40; i++) { fr = frete(q, kg); n = cent((custo + fr) / k); if (n === q) break; q = n; }
    function sobra(v) { return cent(v - custo - frete(v, kg) - cent(v * imp / 100) - cent(v * com / 100)); }
    return { preco: q, frete: frete(q, kg), comissao: cent(q * com / 100), imposto: cent(q * imp / 100), sobra: sobra(q), s7899: sobra(78.99) };
  }
  // custo por unidade, por mês: [até quantos meses, valor]. Fonte e data no guia do estoque parado
  var PARADO = { geral: { pequeno: [[4, 0], [6, 1], [12, 12], [999, 28]], medio: [[4, 0], [6, 2], [12, 15.9], [999, 35]], grande: [[4, 0], [6, 6], [12, 40], [999, 92]], extra: [[4, 0], [6, 8], [12, 52], [999, 145]] },
    mercado: { pequeno: [[2, 0], [4, 2], [6, 4.4], [12, 9.2], [999, 14.2]], medio: [[2, 0], [4, 3.4], [6, 8.1], [12, 15.5], [999, 24.1]], grande: [[2, 0], [4, 10.4], [6, 24.2], [12, 55.5], [999, 65.3]], extra: [[2, 0], [4, 11.9], [6, 27], [12, 71.6], [999, 83.5]] } };
  function parado(tipo, tam, meses, un) {
    var t = PARADO[tipo][tam], i = 0; while (meses >= t[i][0] && i < t.length - 1) i++;
    var px = t[i + 1] || null; return { un: t[i][1], mes: cent(t[i][1] * un), em: px ? t[i][0] - meses : null, proxUn: px ? px[1] : null, proxMes: px ? cent(px[1] * un) : null };
  }
  // em quantos meses a cobrança, que sobe com o tempo, leva o lucro da unidade
  function some(tipo, tam, meses, lucro) { var s = 0, n = 0; while (s < lucro && n < 240) { s += parado(tipo, tam, meses + n, 1).un; n++; } return n; }
  function contesta(preco, c, l, a, kg, cobrado, F, rep) {
    var v = Math.round(F.volumetrico(c, l, a) * 1000) / 1000, u = Math.max(v, kg), certo = F.custo(preco, u, rep);
    return { vol: v, usa: u, certo: certo, dif: cent(cobrado - certo) };
  }
  function reembolso(preco, com, parte, custo, volta) {
    var tira = cent(preco * parte / 100), tarifa = cent(preco * com / 100 * parte / 100);
    return { tira: tira, tarifa: tarifa, parcial: cent(tira - tarifa), devolve: cent((volta === 'boa' ? 0 : custo)) };
  }
  function kit(a, b, k, com, custo, frete) {
    function sobra(p, fr) { return p - p * com / 100 - fr; }
    var fa = frete(a.p, a.kg), fb = frete(b.p, b.kg), fk = frete(k.p, k.kg), sep = cent(sobra(a.p, fa) + sobra(b.p, fb) - custo), jun = cent(sobra(k.p, fk) - custo), o = { sep: sep, junto: jun, freteSep: cent(fa + fb), freteKit: fk, dif: cent(jun - sep) };
    if (k.p >= 79 && k.p < 95) { var t = cent(sobra(78.99, frete(78.99, k.kg)) - custo); if (t > jun) o.abaixo = t; }
    return o;
  }
  /* baixar o preço para ganhar o destaque do catálogo: quantas vendas a mais empatam e até onde dá para descer sem perder */
  function catalogo(de, para, custo, com, kg, vendas, frete) {
    function s(p) { return cent(p - p * com / 100 - frete(p, kg) - custo); }
    var a = s(de), b = s(para), c = Math.round(de * 100); while (c > 1 && s((c - 1) / 100) >= 0) c--;
    return { antes: a, depois: b, mes: cent(a * vendas), precisa: a > 0 && b > 0 ? Math.ceil(vendas * a / b - 1e-9) : null, piso: a >= 0 ? c / 100 : null };
  }
  /* CIDE-Digital (Lei 15.588/2026): 5% sobre a comissão; repasse inteiro é hipótese, ninguém publicou tabela */
  function cide(mes, com, preco) { var c = com / 100, a = cent(mes * c * 0.05); return { comissao: cent(mes * c), mes: a, venda: cent(preco * c * 0.05), subir: Math.ceil(preco * c * 0.05 / (1 - c * 1.05) * 100 - 1e-6) / 100, nova: Math.round(com * 105) / 100 }; }
  function comissao(preco, un, cobrada, tipo, certa) {
    var t = cent(preco * un), p = cobrada / t * 100, lo = certa || (tipo === 'classico' ? 10 : 15), hi = certa || (tipo === 'classico' ? 14 : 19), max = cent(t * hi / 100), min = cent(t * lo / 100);
    return { total: t, pct: p, max: max, min: min, amais: cent(cobrada - max), ok: cobrada <= max + 0.02 && cobrada >= min - 0.02, menos: cobrada < min - 0.02 };
  }
  function sobra(v) {
    var c = cent(v.preco * v.comissao / 100), i = cent(v.preco * v.imposto / 100), a = cent(v.preco * v.anuncio / 100), s = cent(v.preco - v.custo - c - v.envio - i - v.embalagem), livre = 1 - (v.comissao + v.imposto) / 100;
    return { comissao: c, imposto: i, anuncio: a, antes: s, depois: cent(s - a), pctAntes: s / v.preco * 100, pct: cent(s - a) / v.preco * 100, piso: livre > 0 ? Math.ceil((v.custo + v.envio + v.embalagem) / livre * 100 - 1e-6) / 100 : 0 };
  }
  /* o que mexer primeiro: v = { canal, preco, custo, imposto, anuncio, comissao, envio } */
  function mexer(v) {
    var sh = v.canal === 'shopee';
    function s(q, c, ads, un) { return cent(q - (sh ? taxa(q) : cent(q * v.comissao / 100) + v.envio) - cent(q * v.imposto / 100) - c * (un || 1) - (ads ? cent(q * v.anuncio / 100) : 0)); }
    var hoje = s(v.preco, v.custo, true), o = { hoje: hoje, l: [] }, up = cent(v.preco * 1.05), k = cent(v.preco * 2 * 0.94);
    if (v.anuncio > 0) o.l.push({ k: 'anuncio', v: s(v.preco, v.custo, false) });
    o.l.push({ k: 'custo', v: s(v.preco, v.custo * 0.95, true) });
    o.l.push({ k: 'preco', p: up, v: s(up, v.custo, true) });
    if (sh) { if (v.preco * 2 >= 79.9 && k > 79.9 && s(79.9, v.custo, true, 2) > s(k, v.custo, true, 2)) k = 79.9; var kv = s(k, v.custo, true, 2); o.l.push({ k: 'kit', p: k, v: cent(kv / 2), kit: kv }); }
    o.l.sort(function (a, b) { return b.v - a.v; });
    var d = 1 - ((sh ? 0 : v.comissao) + v.imposto + v.anuncio + 10) / 100;
    o.alvo = sh ? precoPara(v.custo, v.imposto + v.anuncio, 10) : d > 0 ? Math.ceil((v.custo + v.envio) / d * 100 - 1e-6) / 100 : null;
    return o;
  }
  var API = { mexer: mexer, comissao: comissao, sobra: sobra, catalogo: catalogo, cide: cide, kit: kit, contesta: contesta, reembolso: reembolso, some: some, precoml: precoml, parado: parado, ads: ads, tiktok: tiktok, compara: compara, pontos: pontos, envio: envio, extraCpf: extraCpf, taxas: taxas, tarifaML: tarifaML, PAUSA: PAUSA, cancelado: cancelado, num: num, reputacao: reputacao, taxa: taxa, cupom: cupom, margem: margem, precoPara: precoPara, limite: limite };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }

  var f = document.getElementById('conta-guia'); if (!f) return;
  var r = document.getElementById('conta-resposta'), E = f.elements, tipo = f.getAttribute('data-tipo');
  function R(n) { return (n < 0 ? '-' : '') + 'R$\u00a0' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function P(n) { return n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'; }
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); }
  function erro(c, t) { p(t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  function auditor(t) {
    p(t); var a = document.createElement('a'); a.className = 'btn btn-primary'; a.href = '/auditor-margem/'; a.textContent = 'Conferir a minha planilha'; r.appendChild(a);
  }
  function reput() {
    var v = num(E.vendas.value), t = {}, ruim;
    if (!(v >= 1) || v % 1) return erro(E.vendas, 'Escreva quantas vendas o painel mostra no período. Exemplo: 200');
    ['rec', 'can', 'env'].forEach(function (k) { t[k] = E[k].value.trim() ? num(E[k].value) : 0; if (!ruim && (!(t[k] >= 0) || t[k] % 1 || t[k] > v)) ruim = E[k]; });
    if (ruim) return erro(ruim, 'Escreva um número inteiro, até o total de vendas.');
    var o = reputacao(v, Number(E.dias.value), t), N = { rec: ['Reclamações', 'reclamação', 'reclamações'], can: ['Canceladas por você', 'cancelamento', 'cancelamentos'], env: ['Envios incorretos', 'envio incorreto', 'envios incorretos'] };
    p(o.verde ? (o.lider ? 'Dentro do verde e dos limites de MercadoLíder' : 'Dentro do verde') : 'Fora do verde', 'h3');
    ['rec', 'can', 'env'].forEach(function (k) {
      var x = o[k], q = Math.abs(x.resta), nome = N[k][q === 1 ? 1 : 2];
      p(N[k][0] + ': ' + P(x.pct) + ', limite de ' + P(x.limite) + '. ' + (x.resta > 0 ? (q === 1 ? 'Ainda cabe 1 ' : 'Ainda cabem ' + q + ' ') + nome + '.' : x.resta === 0 ? 'Está no limite: a próxima já passa.' : (q === 1 ? 'Passou 1 ' : 'Passaram ' + q + ' ') + nome + '.'));
    });
    if (v <= 10) p('Com até 10 vendas concluídas o Mercado Livre ainda não mede a sua cor.');
    if (o.lider) p('MercadoLíder também exige volume de vendas e faturamento, que esta conta não olha.');
  }
  function cup() {
    var a = num(E.preco.value), c = num(E.custo.value), q = num(E.pct.value);
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço do produto. Exemplo: 60,00');
    if (!(c >= 0)) return erro(E.custo, 'Escreva quanto o produto custa para você, com embalagem.');
    if (!(q > 0 && q < 100)) return erro(E.pct, 'Escreva o desconto do cupom, em %. Exemplo: 10');
    var x = cupom(a, c, q);
    p(x.com > 0 ? 'Sobram ' + R(x.com) + ' por venda com o cupom' : x.com === 0 ? 'Com o cupom, não sobra nada' : 'Com o cupom, você perde ' + R(-x.com) + ' por venda', 'h3');
    p('Sem cupom ' + (x.sem < 0 ? 'você já perde ' + R(-x.sem) : 'sobram ' + R(x.sem)) + '. A taxa da Shopee é de ' + R(x.taxa) + ' e o cupom tira mais ' + R(x.cupom) + '.');
    if (x.vezes) p('Para ganhar o mesmo dinheiro de 10 vendas sem cupom, você precisa de ' + x.vezes + ' vendas com cupom.');
    p('Conta antes do imposto, com a taxa sobre o preço cheio. O adicional de vendedor CPF com mais de 450 pedidos em 90 dias não está incluído.');
    auditor('Quer ver a sobra real de cada venda do mês? O Auditor lê a planilha da Shopee e mostra pedido por pedido.');
  }
  function marg() {
    var a = num(E.preco.value), c = num(E.custo.value), i = E.imposto.value.trim() ? num(E.imposto.value) : 0, m = E.meta.value.trim() ? num(E.meta.value) : 20;
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço do anúncio. Exemplo: 79,99');
    if (!(c >= 0)) return erro(E.custo, 'Escreva quanto o produto custa para você, com embalagem.');
    if (!(i >= 0 && i < 50)) return erro(E.imposto, 'Escreva o imposto em %, de 0 a 49. Exemplo: 4');
    if (!(m >= 0 && m < 80)) return erro(E.meta, 'Escreva a margem que você quer, em %. Exemplo: 20');
    var x = margem(a, c, i), v = precoPara(c, i, m);
    p(x.sobra > 0 ? 'Sobram ' + R(x.sobra) + ' por venda, ou ' + P(x.pct) + ' do preço' : x.sobra === 0 ? 'Não sobra nada nesta venda' : 'Você perde ' + R(-x.sobra) + ' por venda', 'h3');
    p('A Shopee fica com ' + R(x.taxa) + (x.imposto ? ' e o imposto leva ' + R(x.imposto) : '') + '.');
    if (a >= 80 && a < 87.78 && margem(79.99, c, i).sobra > x.sobra) p('A R$\u00a079,99 sobrariam ' + R(margem(79.99, c, i).sobra) + ', mais do que neste preço.');
    p(v ? 'Para sobrar ' + P(m) + ', anuncie a partir de ' + R(v) + '.' : 'Com esse imposto e essa margem, nenhum preço fecha a conta. Diminua a margem.');
    p('O adicional de R$\u00a03 do vendedor CPF com mais de 450 pedidos em 90 dias e o gasto com anúncio não estão incluídos.');
    auditor('Quer ver a sobra real de cada venda do mês? O Auditor lê a planilha da Shopee e mostra pedido por pedido.');
  }
  function lim() {
    var a = num(E.vendido.value), m = num(E.mes.value), q = E.pedidos.value.trim() ? num(E.pedidos.value) : NaN;
    if (!(a >= 0)) return erro(E.vendido, 'Escreva quanto vendeu na Shopee nos últimos 12 meses. Exemplo: 45.000');
    if (!(m >= 0)) return erro(E.mes, 'Escreva quanto vende por mês hoje. Exemplo: 6.000');
    if (E.pedidos.value.trim() && (!(q >= 0) || q % 1)) return erro(E.pedidos, 'Escreva um número inteiro de pedidos. Exemplo: 300');
    var x = limite(a, m, q);
    p(x.falta > 0 ? 'Faltam ' + R(x.falta) + ' para o limite da Shopee' : 'Você já chegou ao limite da Shopee', 'h3');
    if (x.falta <= 0) p('Com R$\u00a081 mil em 12 meses, a conta precisa mudar para CNPJ. Quem não muda tem a loja congelada até regularizar.');
    else p(x.passaNoRitmo ? 'Vendendo ' + R(m) + ' por mês, a soma de 12 meses passa de R$\u00a081 mil. Prepare o CNPJ antes do aviso da Shopee.' : 'Vendendo ' + R(m) + ' por mês, 12 meses somam ' + R(m * 12) + ' e não chegam a R$\u00a081 mil. O limite dá uma média de ' + R(x.media) + ' por mês.');
    if (q >= 0) p(x.pedidos >= 0 ? (x.pedidos === 0 ? 'Você está nos 450 pedidos: o próximo já' : 'Nos últimos 90 dias ainda ' + (x.pedidos === 1 ? 'cabe 1 pedido' : 'cabem ' + x.pedidos + ' pedidos') + '. Acima de 450, a Shopee') + ' cobra R$\u00a03 a mais por item.' : 'Com mais de 450 pedidos em 90 dias, a Shopee cobra R$\u00a03 a mais por item, mesmo se as vendas caírem depois.');
    p('A soma vale para a Shopee. O Mercado Livre não publica um limite para CPF.');
    p('Quer saber se já precisa de CNPJ para a nota fiscal de 2027?');
    var l = document.createElement('a'); l.className = 'btn btn-primary'; l.href = '/conferir-nota-fiscal/'; l.textContent = 'Fazer o teste'; r.appendChild(l);
  }
  function texto(t) {
    p('Texto pronto para enviar', 'h3');
    var a = document.createElement('textarea'), b = document.createElement('button'); a.value = t; a.rows = 7; a.setAttribute('aria-label', 'Texto pronto para enviar'); r.appendChild(a); a.style.height = (a.scrollHeight + 4) + 'px';
    b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copiar o texto'; r.appendChild(b);
    b.addEventListener('click', function () {
      function ok() { b.textContent = 'Copiado'; }
      function mao() { a.focus(); a.select(); b.textContent = 'Selecionado: agora copie'; }
      if (navigator.clipboard) navigator.clipboard.writeText(a.value).then(ok, mao); else mao();
    });
  }
  function opc(c) { return c.value.trim() ? num(c.value) : 0; }
  function tax() {
    var a = num(E.preco.value), q = opc(E.cobrado);
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço do item. Exemplo: 59,90');
    if (!(q >= 0)) return erro(E.cobrado, 'Escreva quanto a Shopee descontou, ou deixe vazio.');
    var x = taxas(a, E.conta.value === 'cpf'), d = cent(q - x.total);
    p('A Shopee fica com ' + R(x.total) + ', ou ' + P(x.pct) + ' do preço', 'h3');
    p('São ' + R(x.comissao) + ' de comissão e ' + R(x.item) + ' de taxa por item. Sobram ' + R(cent(a - x.total)) + ' antes do produto, da embalagem e do imposto.');
    if (a >= 80 && a < 87.78) p('A R$\u00a079,99 sobrariam ' + R(cent(79.99 - taxas(79.99, E.conta.value === 'cpf').total)) + '. Baixe um pouco o preço.');
    if (!q) return auditor('Quer saber se descontaram certo em todas as vendas? O Auditor lê a planilha e mostra pedido por pedido.');
    if (Math.abs(d) < 0.02) return auditor('O desconto bate com a tabela. Quer conferir as outras vendas do mês? O Auditor lê a planilha inteira.');
    if (d < 0) return auditor('Descontaram menos do que a tabela. Veja se o preço usado foi o do item, sem frete. O Auditor confere a planilha inteira.');
    var cp = cent(taxas(a, true).total - taxas(a, false).total);
    if (E.conta.value !== 'cpf' && Math.abs(d - cp) < 0.02) return auditor('Os ' + R(d) + ' a mais são o adicional de vendedor CPF que já passou de 450 pedidos em 90 dias. Ele só sai com a mudança para CNPJ.');
    p('Descontaram ' + R(d) + ' a mais do que a tabela.');
    texto('Olá. No pedido [número], um item de ' + R(a) + ', o desconto foi de ' + R(q) + '. Pela política de comissão, seriam ' + R(x.total) + ': ' + R(x.comissao) + ' de comissão e ' + R(x.item) + ' de taxa por item. Peço a revisão e a devolução de ' + R(d) + '.');
    auditor('Pode ter acontecido em outras vendas. O Auditor confere a planilha do mês inteiro.');
  }
  function tml() {
    var a = num(E.preco.value), k = num(E.peso.value), F = root.FRETE_ML, c = E.categoria.value.split('/')[E.tipo.value === 'premium' ? 1 : 0].split('-');
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço do produto. Exemplo: 59,90');
    if (!(k > 0 && k <= 1000)) return erro(E.peso, 'Escreva o peso do pacote fechado, em kg. Exemplo: 0,5');
    if (!F) return p('Não consegui carregar a tabela de frete. Recarregue a página.');
    var fr = F.custo(a, k, E.rep.value), x = tarifaML(a, Number(c[0]), Number(c[1]), fr), um = x.min === x.max;
    p('Saem ' + (um ? R(x.totMin) : 'de ' + R(x.totMin) + ' a ' + R(x.totMax)) + ' desta venda', 'h3');
    p('Comissão: ' + (um ? R(x.min) : R(x.min) + ' a ' + R(x.max)) + ' (' + (um ? c[0] : c[0] + '% a ' + c[1]) + '%). Envio: ' + R(fr) + ', pela faixa ' + F.rotulo(F.linha(k)) + '.');
    p('Sobram ' + (um ? R(x.sobraMin) : 'de ' + R(x.sobraMin) + ' a ' + R(x.sobraMax)) + ' antes do produto, da embalagem e do imposto.');
    if (!um) p('O percentual exato da sua categoria aparece na hora de publicar.');
    p('Envio pelo Full, pela coleta ou pelas agências. Caixa grande e leve pode pagar pelo tamanho.');
    auditor('Quer saber se a tarifa cobrada foi essa em todas as vendas? O Auditor lê a planilha e mostra venda por venda.');
  }
  function pausado() {
    var s = E.situacao.value, m = PAUSA[E.motivo.value], v = opc(E.vendas), l = opc(E.sobra);
    if (!(v >= 0)) return erro(E.vendas, 'Escreva quantas vendas ele fazia por semana, ou deixe vazio.');
    if (!(l >= 0)) return erro(E.sobra, 'Escreva quanto sobra em cada venda, ou deixe vazio.');
    if (s === 'inativo') { p('Este não volta: publique outro', 'h3'); p('Inativo quer dizer cancelado. Antes de publicar de novo, resolva o motivo: ' + m[1]); }
    else { p(m[0], 'h3'); p(m[1]); p(s === 'revisar' ? 'Salve a correção e volte no dia seguinte para ver se ele segue ativo.' : 'Depois use Reativar no menu de três pontos do anúncio.'); }
    if (v > 0 && l > 0) p('Parado, ele deixa de render cerca de ' + R(cent(v * l)) + ' por semana.');
    if (E.motivo.value === 'marca') texto('Olá. Respondo à denúncia do anúncio [número]. O produto é original e foi comprado de [fornecedor], conforme a nota fiscal [número], de [data], em anexo. Peço a análise do documento e a reativação do anúncio.');
    else if (s !== 'inativo') texto('Olá. O anúncio [número] parou em [data]. Já fiz a correção pedida no aviso: [o que você mudou]. Ele continua parado. Peço a revisão e, se faltar algo, que me digam exatamente qual ponto corrigir.');
  }
  function canc() {
    var q = opc(E.cobrado), w = E.quem.value, col = E.coletado.value === 's', x = cancelado(w, col, q);
    if (!(q >= 0)) return erro(E.cobrado, 'Escreva quanto a Shopee descontou, ou deixe vazio.');
    p(x.cobrar ? 'Peça ' + R(q) + ' de volta' : 'Pedido cancelado não paga tarifa', 'h3');
    p(x.conta ? 'Este cancelamento entra na Taxa de Não Envio da loja.' : 'Cancelamento feito pelo comprador não está na lista da Taxa de Não Envio.');
    p(!col ? 'Tire o pacote da pilha antes da coleta. Se ele for levado mesmo cancelado, não há retorno pela logística da Shopee.' : w === 'comprador' ? 'O pacote já saiu: quando o comprador recusa na porta, o produto volta para você.' : 'Pacote enviado depois do cancelamento é prejuízo seu, inclusive a perda do produto. Fale com a Shopee hoje.');
    if (x.cobrar) texto('Olá. O pedido [número] foi cancelado em [data] e mesmo assim descontaram ' + R(q) + ' da minha carteira. A cláusula 18.3 dos Termos de Serviço cobra a tarifa só de pedidos concluídos. Peço a devolução do valor. Segue o print com o status Cancelado.');
    auditor('Descontaram em outros cancelados do mês? O Auditor lê a planilha e mostra pedido por pedido.');
  }
  function quando(d) { return d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }); }
  function com() {
    var a = num(E.preco.value), c = num(E.custo.value), k = num(E.peso.value), i = opc(E.imposto), m = num(E.comissao.value), F = root.FRETE_ML;
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço do produto. Exemplo: 59,90');
    if (!(c >= 0)) return erro(E.custo, 'Escreva quanto o produto custa para você, com embalagem.');
    if (!(k > 0 && k <= 1000)) return erro(E.peso, 'Escreva o peso do pacote fechado, em kg. Exemplo: 0,3');
    if (!(i >= 0 && i < 50)) return erro(E.imposto, 'Escreva o imposto em %, de 0 a 49, ou deixe vazio.');
    if (!(m >= 10 && m <= 19)) return erro(E.comissao, 'Escreva a comissão do Mercado Livre, de 10 a 19. Ela aparece na hora de publicar.');
    if (!F) return p('Não consegui carregar a tabela de frete. Recarregue a página.');
    var x = compara(a, c, i, m, F.custo(a, k, 'verde'), E.conta.value === 'cpf'), d = cent(x.ml - x.shopee);
    p(x.ml < 0 && x.shopee < 0 ? 'Nos dois você perde dinheiro' : Math.abs(d) < 0.5 ? 'Dá empate entre os dois' : 'Sobra mais ' + (d > 0 ? 'no Mercado Livre: ' : 'na Shopee: ') + R(Math.abs(d)) + ' por venda', 'h3');
    p('Mercado Livre: ' + (x.ml < 0 ? 'prejuízo de ' + R(-x.ml) : 'sobram ' + R(x.ml)) + '. Ele tira ' + R(x.taxaML) + ', com o envio.');
    p('Shopee: ' + (x.shopee < 0 ? 'prejuízo de ' + R(-x.shopee) : 'sobram ' + R(x.shopee)) + '. Ela tira ' + R(x.taxaShopee) + '.');
    p('Conta com reputação verde no Mercado Livre, sem anúncio pago nem devolução.');
    auditor('Já vende nos dois? O Auditor lê as planilhas e mostra a sobra de cada venda.');
  }
  function pon() {
    var n = num(E.pontos.value), v = num(E.vendas.value), s = E.data.value.split('-'), d = E.data.value ? new Date(+s[0], s[1] - 1, +s[2]) : null;
    if (!(n >= 0) || n % 1 || n > 200) return erro(E.pontos, 'Escreva quantos pontos a loja tem no trimestre. Exemplo: 4');
    if (!(v >= 0)) return erro(E.vendas, 'Escreva quanto a loja vendeu no mês passado. Exemplo: 6.000');
    if (!d || isNaN(d)) return erro(E.data, 'Escolha o dia em que o último ponto foi lançado.');
    var x = pontos(n, v, d), T = {}; ['comeca', 'desconto', 'recurso', 'zera'].forEach(function (k) { T[k] = quando(x[k]); });
    if (!x.faixa) { p(n ? 'Ainda não há cobrança' : 'Sua loja não tem pontos', 'h3'); if (n) p('Com ' + (3 - n === 1 ? 'mais 1 ponto' : 'mais ' + (3 - n) + ' pontos') + ' a loja entra na primeira faixa, de R$\u00a0100.'); }
    else {
      p(x.multa ? 'A Shopee desconta ' + R(x.multa) : 'A loja não paga, mas perde visibilidade', 'h3');
      if (!x.multa) p('Quem vendeu menos de R$\u00a02.500 no mês fechado antes de a penalização começar fica sem a cobrança.');
      p(x.faixa[3] + ' por ' + x.dias + ' dias, a partir de ' + T.comeca + '.');
      if (x.multa) p('O valor deve sair da carteira perto de ' + T.desconto + '.');
    }
    if (n) p('Você pode recorrer até ' + T.recurso + '. Até ' + T.comeca + ' é melhor: aprovado antes, a loja não sente nada.');
    if (n) { p('Os pontos zeram em ' + x.zera.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + '.'); texto('Olá. Peço a revisão do ponto lançado em ' + d.toLocaleDateString('pt-BR') + '. Motivo do recurso: [o que aconteceu]. Pedidos afetados: [números]. Seguem em anexo [comprovante de postagem, rastreio ou aviso de instabilidade]. Peço a retirada do ponto e da cobrança.'); }
  }
  function env() {
    var a = num(E.preco.value), k = num(E.peso.value), em = opc(E.embalar), ar = opc(E.armazem), en = opc(E.entregador), q = num(E.entregas.value), F = root.FRETE_ML;
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço do produto. Exemplo: 89,90');
    if (!(k > 0 && k <= 1000)) return erro(E.peso, 'Escreva o peso do pacote fechado, em kg. Exemplo: 0,8');
    if (!(em >= 0)) return erro(E.embalar, 'Escreva quanto gasta para embalar um pedido. Exemplo: 2,00');
    if (!(ar >= 0)) return erro(E.armazem, 'Escreva o custo do Full por unidade, ou deixe vazio.');
    if (!(en >= 0)) return erro(E.entregador, 'Escreva quanto gasta por dia com entregador e combustível.');
    if (!(q >= 1) || q % 1) return erro(E.entregas, 'Escreva quantas entregas do Flex você faz por dia. Exemplo: 10');
    if (!F) return p('Não consegui carregar a tabela de frete. Recarregue a página.');
    var fr = F.custo(a, k, 'verde'), x = envio(fr, em, ar, en, 0, q);
    p('Sai mais barato: ' + x.melhor[0], 'h3');
    x.l.forEach(function (o) { p(o[0] + ': ' + R(o[1]) + ' por pedido.'); });
    if (en > 0 && x.minFlex > 1) p('Com menos de ' + x.minFlex + ' entregas por dia, o Flex fica mais caro que a Coleta.');
    if (a < 79) p('Abaixo de R$\u00a079, o Flex paga também um custo fixo por unidade, que aparece no detalhe da venda e não está nesta conta.');
    if (!ar) p('Falta somar a armazenagem do Full. Ela fica na página de custos do Full, dentro da sua conta.');
    p('Conta com reputação verde. Full e Coleta usam a mesma tabela de envio.');
    auditor('Quer saber se o envio foi cobrado certo? O Auditor lê a planilha e mostra venda por venda.');
  }
  function pml() {
    var c = num(E.custo.value), k = num(E.peso.value), i = opc(E.imposto), m = num(E.comissao.value), g = num(E.margem.value), F = root.FRETE_ML;
    if (!(c > 0)) return erro(E.custo, 'Escreva quanto o produto custa, com embalagem. Exemplo: 32,00');
    if (!(k > 0 && k <= 1000)) return erro(E.peso, 'Escreva o peso do pacote fechado, em kg. Exemplo: 0,8');
    if (!(i >= 0 && i < 50)) return erro(E.imposto, 'Escreva o imposto em %, de 0 a 49, ou deixe vazio.');
    if (!(m >= 10 && m <= 19)) return erro(E.comissao, 'Escreva a comissão, de 10 a 19. Ela aparece na hora de publicar.');
    if (!(g >= 0 && g <= 60)) return erro(E.margem, 'Escreva a margem que você quer, de 0 a 60. Exemplo: 15');
    if (!F) return p('Não consegui carregar a tabela de frete. Recarregue a página.');
    var x = precoml(c, k, i, m, g, function (v, w) { return F.custo(v, w, 'verde'); });
    if (!x) return erro(E.margem, 'Com essa comissão, esse imposto e essa margem não existe preço que feche. Diminua a margem.');
    p('Anuncie por ' + R(x.preco), 'h3');
    p('Saem ' + R(x.comissao) + ' de comissão, ' + R(x.frete) + ' de envio' + (x.imposto ? ' e ' + R(x.imposto) + ' de imposto' : '') + '. Sobram ' + R(x.sobra) + '.');
    if (x.preco >= 79 && x.s7899 >= x.sobra) p('A R$\u00a078,99 sobram ' + R(x.s7899) + ', mais do que nesse preço, porque o envio é menor abaixo de R$\u00a079. Anuncie por R$\u00a078,99.');
    else if (x.preco >= 79 && x.preco < 90) p('A R$\u00a078,99 sobrariam ' + R(x.s7899) + '. Se o concorrente estiver abaixo de R$\u00a079, compare.');
    p('Conta com reputação verde, sem anúncio pago nem devolução.');
    auditor('Já vendeu? O Auditor lê a planilha e mostra se a sobra foi essa mesmo.');
  }
  function par() {
    var u = num(E.unidades.value), m = num(E.meses.value), l = opc(E.lucro);
    if (!(u >= 1) || u % 1) return erro(E.unidades, 'Escreva quantas unidades estão paradas. Exemplo: 20');
    if (!(m >= 0 && m <= 120)) return erro(E.meses, 'Escreva há quantos meses estão lá. Exemplo: 5');
    if (!(l >= 0)) return erro(E.lucro, 'Escreva quanto cada uma deixa de lucro, ou deixe vazio.');
    var x = parado(E.tipo.value, E.tamanho.value, m, u);
    p(x.mes ? 'Você paga ' + R(x.mes) + ' por mês' : 'Ainda não há cobrança por estoque antigo', 'h3');
    if (x.mes) p('São ' + R(x.un) + ' por unidade, por mês.');
    if (x.em !== null) p((x.em <= 1 ? 'Em até 1 mês' : 'Daqui a ' + String(Math.ceil(x.em)) + ' meses') + ' passa para ' + R(x.proxMes) + ' por mês, ou ' + R(x.proxUn) + ' por unidade.');
    if (l > 0) { var n = some(E.tipo.value, E.tamanho.value, m, l); p(x.un >= l ? 'A cobrança de um mês já leva o lucro de ' + R(l) + ' da unidade. Retire ou venda com desconto agora.' : 'Se nada vender, a cobrança leva o lucro de ' + R(l) + ' da unidade em ' + n + (n === 1 ? ' mês' : ' meses') + ', já contando os aumentos.'); }
    p('O armazenamento diário é cobrado à parte.');
    auditor('Quer ver o que já saiu da sua fatura? O Auditor lê a planilha e mostra venda por venda.');
  }
  function kgs(n) { return n.toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + ' kg'; }
  function con() {
    var F = root.FRETE_ML, a = num(E.preco.value), c = num(E.comprimento.value), l = num(E.largura.value), h = num(E.altura.value), k = num(E.peso.value), g = num(E.cobrado.value), rep = opc2(E.reputacao), n = E.pedido.value.trim();
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço da venda. Exemplo: 89,90');
    if (!(g > 0)) return erro(E.cobrado, 'Escreva o envio que descontaram. Exemplo: 19,75');
    if (!(c > 0)) return erro(E.comprimento, 'Escreva o comprimento da caixa em cm. Exemplo: 20');
    if (!(l > 0)) return erro(E.largura, 'Escreva a largura da caixa em cm. Exemplo: 15');
    if (!(h > 0)) return erro(E.altura, 'Escreva a altura da caixa em cm. Exemplo: 8');
    if (!(k > 0 && k <= 1000)) return erro(E.peso, 'Escreva o peso na balança, em kg. Exemplo: 0,25');
    if (!F) return p('Não consegui carregar a tabela de frete. Recarregue a página.');
    var x = contesta(a, c, l, h, k, g, F, rep);
    p(x.dif >= 0.05 ? 'Cobraram ' + R(x.dif) + ' a mais' : x.dif <= -0.05 ? 'Cobraram menos do que a tabela' : 'A cobrança está certa', 'h3');
    p('A caixa dá ' + kgs(x.vol) + ' pelo tamanho e ' + kgs(k) + ' na balança. Vale o maior: ' + kgs(x.usa) + '. O envio certo é ' + R(x.certo) + '.');
    if (x.dif >= 0.05) texto((n ? 'Pedido ' + n + ': cobraram' : 'Cobraram') + ' ' + R(g) + ' de envio. A embalagem mede ' + [c, l, h].map(function (z) { return String(z).replace('.', ','); }).join(' x ') + ' cm e pesa ' + kgs(k) + ' (volumétrico ' + kgs(x.vol) + '). Pela tabela da minha reputação, o custo é ' + R(x.certo) + '. Peço nova medição do pacote, a correção do cadastro do anúncio e o estorno de ' + R(x.dif) + '. Seguem as fotos da caixa com régua e na balança.');
    else p('Não vale abrir atendimento por esta venda.');
    auditor('Tem mais vendas assim? O Auditor lê a planilha do mês e acha todas.');
  }
  function opc2(c) { return c.value; }
  function rec() {
    var a = num(E.preco.value), m = num(E.comissao.value), pt = num(E.parte.value), k = num(E.custo.value), v = E.volta.value;
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço da venda. Exemplo: 89,90');
    if (!(m >= 10 && m <= 19)) return erro(E.comissao, 'Escreva a comissão, de 10 a 19.');
    if (!(pt > 0 && pt <= 100)) return erro(E.parte, 'Escreva quanto pensa em devolver, de 1 a 100%. Exemplo: 20');
    if (!(k >= 0)) return erro(E.custo, 'Escreva quanto o produto custou para você. Exemplo: 40,00');
    var x = reembolso(a, m, pt, k, v), sem = v === 'boa', d = new Date(); d.setDate(d.getDate() + 2);
    p('Devolver ' + pct(pt) + ' custa ' + R(x.parcial), 'h3');
    p('O comprador recebe ' + R(x.tira) + ' e ' + R(x.tarifa) + ' da tarifa voltam para você. Ele fica com o produto.');
    if (sem) p('Se o produto voltar em condição de venda, você perde a venda e o tempo, mas revende. A oferta só compensa se o defeito for pequeno.');
    else p(x.parcial < x.devolve ? 'Se o produto volta estragado, você perde os ' + R(x.devolve) + ' que pagou nele. A oferta sai ' + R(cent(x.devolve - x.parcial)) + ' mais barata.' : 'O produto custou ' + R(x.devolve) + ' para você. Com essa oferta sai mais caro que perder o produto: ofereça menos.');
    p('Responda em até 48 horas. Se a reclamação chegou agora, o limite é ' + d.toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '.');
    texto('Olá! Vi a sua reclamação e quero resolver hoje. Posso devolver ' + R(x.tira) + ' e você fica com o produto. Se preferir, me diga o que aconteceu e mande uma foto, que eu vejo outra solução. O que fica melhor para você?');
  }
  function pct(n) { return n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'; }
  function anu() {
    var a = num(E.preco.value), c = num(E.gastos.value), g = opc(E.gasto), v = opc(E.vendas);
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço de venda. Exemplo: 100,00');
    if (!(c >= 0)) return erro(E.gastos, 'Some produto, embalagem, comissão, envio e imposto. Exemplo: 82,00');
    if (!(g >= 0)) return erro(E.gasto, 'Escreva quanto gastou no anúncio, ou deixe vazio.');
    if (!(v >= 0) || v % 1) return erro(E.vendas, 'Escreva quantas vendas vieram do anúncio, ou deixe vazio.');
    var x = ads(a, c, g, v);
    if (x.sobra <= 0) { p('Não anuncie este produto ainda', 'h3'); p('Sem anúncio nenhum ele já ' + (x.sobra < 0 ? 'perde ' + R(-x.sobra) + ' por venda' : 'fica no zero a zero') + '. Suba o preço ou baixe o custo antes.'); }
    else {
      p('Gaste até ' + R(x.sobra) + ' de anúncio por venda', 'h3'); p('Isso é um ACOS de ' + pct(x.acosMax) + '. Ponha no painel um número menor que esse para sobrar alguma coisa.');
      if (g > 0 && !v) p('Você gastou ' + R(g) + ' e nenhuma venda veio do anúncio. Com esse dinheiro era preciso vender ' + Math.ceil(g / x.sobra - 1e-9) + ' para empatar.');
      else if (g > 0) p('O seu ACOS está em ' + pct(x.acos) + '. Cada venda custou ' + R(x.porVenda) + ' de anúncio e ' + (x.fica < 0 ? 'deu prejuízo de ' + R(-x.fica) : 'deixou ' + R(x.fica)) + '. No total, o anúncio ' + (x.total < 0 ? 'tirou ' + R(-x.total) : 'deixou ' + R(x.total)) + '.');
    }
    auditor('Não sabe quanto pagou de comissão e envio? O Auditor lê a planilha e mostra venda por venda.');
  }
  function tik() {
    var a = num(E.preco.value), k = opc(E.custo), cr = opc(E.criador);
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço do produto. Exemplo: 49,90');
    if (!(k >= 0)) return erro(E.custo, 'Escreva quanto o produto custa, ou deixe vazio.');
    if (!(cr >= 0 && cr <= 80)) return erro(E.criador, 'Escreva a comissão do criador, de 0 a 80, ou deixe vazio.');
    var x = tiktok(a, E.frete.value === 'sim', cr, k), s = taxas(a, false).total;
    p('O TikTok Shop fica com ' + R(cent(x.total - x.criador)), 'h3');
    p('São ' + R(x.comissao) + ' de comissão, ' + R(x.item) + ' por item' + (x.frete ? ' e ' + R(x.frete) + ' do programa de frete' : '') + '.' + (x.criador ? ' O criador leva mais ' + R(x.criador) + '.' : ''));
    if (k) p(x.sobra < 0 ? 'Com o custo do produto, você perde ' + R(-x.sobra) + ' por venda.' : 'Tirando o produto, sobram ' + R(x.sobra) + ' por venda, antes do imposto.');
    p('Na Shopee, a taxa do mesmo preço seria ' + R(s) + '.');
    var l = document.createElement('a'), q = document.createElement('p'); l.className = 'btn btn-primary'; l.href = '/calculadora-taxas-marketplace/'; l.textContent = 'Calcular por quanto anunciar'; q.appendChild(l); r.appendChild(q);
  }
  function kits() {
    var v = {}, C = [['pa', 'Escreva o preço do primeiro produto. Exemplo: 39,90'], ['ka', 'Escreva o peso do primeiro, em kg. Exemplo: 0,4'], ['pb', 'Escreva o preço do segundo produto. Exemplo: 39,90'], ['kb', 'Escreva o peso do segundo, em kg. Exemplo: 0,4'], ['pk', 'Escreva o preço do kit. Exemplo: 74,90'], ['kk', 'Escreva o peso do kit embalado, em kg. Exemplo: 0,8'], ['comissao', 'Escreva a comissão do anúncio, em %. Exemplo: 14']], i;
    for (i = 0; i < C.length; i++) { v[C[i][0]] = num(E[C[i][0]].value); if (!(v[C[i][0]] > 0)) return erro(E[C[i][0]], C[i][1]); }
    if (v.comissao > 40) return erro(E.comissao, C[6][1]);
    var c = E.custo.value.trim() ? num(E.custo.value) : 0; if (!(c >= 0)) return erro(E.custo, 'Escreva só o valor. Exemplo: 30,00');
    var x = kit({ p: v.pa, kg: v.ka }, { p: v.pb, kg: v.kb }, { p: v.pk, kg: v.kk }, v.comissao, c, function (p, w) { return root.FRETE_ML.custo(p, w, 'verde'); });
    p(Math.abs(x.dif) < 0.01 ? 'Dá no mesmo' : x.dif > 0 ? 'O kit deixa ' + R(x.dif) + ' a mais' : 'O kit deixa ' + R(-x.dif) + ' a menos', 'h3');
    p('Vendidos separados, ' + (c ? 'sobram ' : 'você recebe ') + R(x.sep) + '. No kit, ' + R(x.junto) + '.' + (c ? '' : ' Falta tirar o custo dos produtos.'));
    p('O envio sai de ' + R(x.freteSep) + ' em dois pacotes para ' + R(x.freteKit) + ' em um.');
    if (x.dif < 0) p((x.freteKit > x.freteSep ? 'O envio ficou mais caro porque o preço do kit passou de faixa.' : 'O desconto do kit é maior que a economia do envio.') + ' Para empatar, suba o preço em cerca de ' + R(cent(-x.dif / (1 - v.comissao / 100))) + ' e calcule de novo.');
    if (x.abaixo !== undefined) p('A R$ 78,99, este kit deixaria ' + R(x.abaixo) + ', porque o envio é mais barato abaixo de R$ 79.');
    auditor('Já vende kit? O Auditor lê a planilha e mostra quanto sobrou em cada venda.');
  }
  function cata() {
    var v = {}, C = [['de', 'Escreva o preço de hoje. Exemplo: 89,90'], ['para', 'Escreva o preço que ganha o destaque. Exemplo: 82,90'], ['kg', 'Escreva o peso do pacote, em kg. Exemplo: 0,5'], ['custo', 'Escreva quanto o produto custa para você. Exemplo: 40,00'], ['comissao', 'Escreva a comissão do anúncio, em %. Exemplo: 14'], ['vendas', 'Escreva quantas unidades vende por mês. Exemplo: 30']], i;
    for (i = 0; i < C.length; i++) { v[C[i][0]] = num(E[C[i][0]].value); if (!(v[C[i][0]] > 0)) return erro(E[C[i][0]], C[i][1]); }
    if (v.comissao > 40) return erro(E.comissao, C[4][1]); if (v.para >= v.de) return erro(E.para, 'O preço do destaque precisa ser menor que o seu preço de hoje.');
    var x = catalogo(v.de, v.para, v.custo, v.comissao, v.kg, v.vendas, function (p, w) { return root.FRETE_ML.custo(p, w, 'verde'); });
    if (x.antes <= 0) { p('Hoje você já perde ' + R(-x.antes) + ' por venda', 'h3'); p('Baixar o preço só aumenta a perda. Veja antes por quanto anunciar.'); }
    else if (x.depois <= 0) { p('Não entre: você perderia ' + R(-x.depois) + ' por venda', 'h3'); p('A ' + R(v.de) + ' sobram ' + R(x.antes) + '. A ' + R(v.para) + ', vender mais só aumenta o prejuízo.'); p('O menor preço sem perder dinheiro é ' + R(x.piso) + '.'); }
    else if (x.depois >= x.antes) { p('Pode baixar: sobra mais por venda', 'h3'); p('A ' + R(v.de) + ' sobram ' + R(x.antes) + '. A ' + R(v.para) + ', sobram ' + R(x.depois) + ', porque o envio fica mais barato nessa faixa de preço.'); p('Se o concorrente baixar de novo, o seu limite é ' + R(x.piso) + '.'); }
    else {
      p('Você precisa vender ' + x.precisa + ' em vez de ' + v.vendas, 'h3');
      p('Hoje sobram ' + R(x.antes) + ' por venda. No preço do destaque, ' + R(x.depois) + '. Precisa de ' + (x.precisa - v.vendas) + (x.precisa - v.vendas === 1 ? ' venda' : ' vendas') + ' a mais por mês só para ficar com os mesmos ' + R(x.mes) + '.');
      p('Se o concorrente baixar de novo, o seu limite é ' + R(x.piso) + '. Abaixo disso você paga para vender.');
    }
    var l = document.createElement('a'), q = document.createElement('p'); l.className = 'btn btn-primary'; l.href = '/calculadora-taxas-marketplace/'; l.textContent = 'Calcular por quanto anunciar'; q.appendChild(l); r.appendChild(q);
  }
  function imp() {
    var m = num(E.mes.value), c = num(E.comissao.value), q = num(E.preco.value);
    if (!(m > 0)) return erro(E.mes, 'Escreva quanto vende por mês. Exemplo: 10.000,00'); if (!(c > 0 && c <= 40)) return erro(E.comissao, 'Escreva a comissão, em %. Exemplo: 14'); if (!(q > 0)) return erro(E.preco, 'Escreva o preço do produto que mais vende. Exemplo: 89,90');
    var x = cide(m, c, q);
    p('Até ' + R(x.mes) + ' a mais por mês', 'h3');
    p('Hoje você paga ' + R(x.comissao) + ' de comissão. Com o repasse inteiro, ela iria de ' + String(c).replace('.', ',') + '% para ' + String(x.nova).replace('.', ',') + '%.');
    p('No produto de ' + R(q) + ', são ' + R(x.venda) + ' por venda. Para sobrar o mesmo, o preço teria de ir para ' + R(cent(q + x.subir)) + '.');
    p('É uma simulação. Nenhuma plataforma publicou a tabela nova.');
    auditor('Guarde a planilha de março. O Auditor lê e mostra, venda por venda, a comissão que cobraram.');
  }
  function comi() {
    var a = num(E.preco.value), u = opc(E.unidades) || 1, c = num(E.cobrada.value), k = opc(E.certa), t = E.tipo.value, nome = t === 'classico' ? 'Clássico' : 'Premium';
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço de uma unidade. Exemplo: 89,90');
    if (!(u >= 1 && u <= 1000)) return erro(E.unidades, 'Escreva quantas unidades foram na venda, ou deixe vazio.');
    if (!(c > 0)) return erro(E.cobrada, 'Escreva a tarifa de venda cobrada, sem o envio. Exemplo: 12,59');
    if (k && !(k >= 5 && k <= 25)) return erro(E.certa, 'Escreva o percentual que aparece no anúncio. Exemplo: 14. Ou deixe vazio.');
    var x = comissao(a, u, c, t, k), venda = u > 1 ? u + ' unidades, ' + R(x.total) : R(x.total);
    if (x.ok) {
      p('A comissão está certa', 'h3');
      p(R(c) + ' em ' + venda + ' dá ' + pct(x.pct) + '. ' + (k ? 'É o percentual do seu anúncio.' : 'Cabe no ' + nome + ', que vai de ' + (t === 'classico' ? '10% a 14%' : '15% a 19%') + '. Para ter certeza, ponha o percentual que aparece na edição do anúncio.'));
    } else if (x.menos) {
      p('Cobraram menos que o esperado', 'h3');
      p('Deu ' + pct(x.pct) + '. Pode ser uma redução por tempo limitado ou um anúncio que mudou de tipo. Refaça a conta de margem com o percentual normal, porque ele pode voltar.');
    } else {
      p('Cobraram ' + R(x.amais) + ' acima do esperado', 'h3');
      p(R(c) + ' em ' + venda + ' dá ' + pct(x.pct) + '. O ' + (k ? 'percentual do anúncio é ' + pct(k) : nome + ' vai até ' + (t === 'classico' ? '14%' : '19%')) + ', ou ' + R(x.max) + '.');
      if (!k && t === 'classico' && x.pct <= 19.1) p('Esse percentual é de Premium. Veja no histórico do anúncio se o tipo mudou antes de reclamar.');
      if (a < 79) p('No Flex e no envio próprio, item abaixo de R$ 79 paga também um valor fixo por unidade. Se foi o caso desta venda, a diferença pode ser ele.');
      texto('Olá. Na venda [número], de [data], o produto custou ' + R(x.total) + ' e a tarifa de venda cobrada foi ' + R(c) + ', ou ' + pct(x.pct) + '. ' + (k ? 'O percentual do anúncio é ' + pct(k) : 'O anúncio era ' + nome + ', com comissão de até ' + (t === 'classico' ? '14%' : '19%')) + '. Peço que me informem o que compõe a cobrança e devolvam a diferença de ' + R(x.amais) + ', se não houver outro custo.');
    }
    auditor('Uma venda é fácil. O Auditor faz essa conta em todas as vendas da planilha.');
  }
  function sob() {
    var v = {}, C = [['preco', 'Escreva o preço de venda. Exemplo: 89,90'], ['custo', 'Escreva quanto o produto custa para você. Exemplo: 32,00'], ['comissao', 'Escreva a comissão, em %. Exemplo: 14'], ['envio', 'Escreva quanto paga de envio. Se não paga, ponha 0.']], i;
    for (i = 0; i < 4; i++) { v[C[i][0]] = E[C[i][0]].value.trim() ? num(E[C[i][0]].value) : NaN; if (!(i === 3 ? v.envio >= 0 : v[C[i][0]] > 0)) return erro(E[C[i][0]], C[i][1]); }
    if (v.comissao > 40) return erro(E.comissao, C[2][1]);
    v.imposto = opc(E.imposto); v.embalagem = opc(E.embalagem); v.anuncio = opc(E.anuncio);
    if (!(v.imposto >= 0 && v.imposto < 50)) return erro(E.imposto, 'Escreva o imposto em %, de 0 a 49, ou deixe vazio.');
    if (!(v.embalagem >= 0)) return erro(E.embalagem, 'Escreva quanto custa a embalagem, ou deixe vazio.');
    if (!(v.anuncio >= 0 && v.anuncio < 100)) return erro(E.anuncio, 'Escreva quanto do preço vai em anúncio, em %, ou deixe vazio.');
    var x = sobra(v);
    p(x.depois > 0 ? 'Sobram ' + R(x.depois) + ', ou ' + pct(x.pct) + ' do preço' : x.depois < 0 ? 'Você perde ' + R(-x.depois) + ' em cada venda' : 'Não sobra nada nesta venda', 'h3');
    p('Saem ' + R(v.custo) + ' do produto, ' + R(x.comissao) + ' de comissão, ' + R(v.envio) + ' de envio, ' + R(x.imposto) + ' de imposto, ' + R(v.embalagem) + ' de embalagem e ' + R(x.anuncio) + ' de anúncio.');
    if (x.antes > 0) p('O anúncio pode gastar até ' + pct(x.pctAntes) + ' do preço. Passou disso, a venda dá prejuízo.');
    p('Sem anúncio, o menor preço que não dá prejuízo fica perto de ' + R(x.piso) + '.' + (v.envio > 0 ? ' O envio muda com o preço: confira de novo antes de trocar.' : ''));
    auditor('Essa é a conta de um produto. O Auditor lê a planilha e mostra a sobra de cada anúncio do mês.');
  }
  function mex() {
    var v = { canal: E.canal.value }, C = [['preco', 'Escreva o preço de venda. Exemplo: 39,90'], ['custo', 'Escreva quanto custam o produto e a embalagem. Exemplo: 24,00']], i;
    for (i = 0; i < 2; i++) { v[C[i][0]] = E[C[i][0]].value.trim() ? num(E[C[i][0]].value) : NaN; if (!(v[C[i][0]] > 0)) return erro(E[C[i][0]], C[i][1]); }
    if (v.canal === 'ml') {
      v.comissao = E.comissao.value.trim() ? num(E.comissao.value) : NaN; if (!(v.comissao > 0 && v.comissao <= 40)) return erro(E.comissao, 'Escreva a comissão, em %. Exemplo: 14');
      v.envio = E.envio.value.trim() ? num(E.envio.value) : NaN; if (!(v.envio >= 0)) return erro(E.envio, 'Escreva quanto paga de envio. Se não paga, ponha 0.');
    }
    v.imposto = opc(E.imposto); v.anuncio = opc(E.anuncio);
    if (!(v.imposto >= 0 && v.imposto < 50)) return erro(E.imposto, 'Escreva o imposto em %, de 0 a 49, ou deixe vazio.');
    if (!(v.anuncio >= 0 && v.anuncio < 100)) return erro(E.anuncio, 'Escreva quanto do preço vai em anúncio, em %, ou deixe vazio.');
    var x = mexer(v), a = x.l[0], N = { anuncio: 'Desligar o anúncio', custo: 'Pagar 5% a menos no produto', preco: 'Subir o preço 5%', kit: 'Vender um kit com 2' }, ol = document.createElement('ol');
    p(x.hoje > 0 ? 'Hoje sobram ' + R(x.hoje) + ' por venda' : x.hoje < 0 ? 'Hoje você perde ' + R(-x.hoje) + ' em cada venda' : 'Hoje não sobra nada na venda', 'h3');
    p(a.v > x.hoje ? 'Comece por aqui: ' + N[a.k].charAt(0).toLowerCase() + N[a.k].slice(1) + (a.p ? ', por ' + R(a.p) : '') + '. ' + (a.v > 0 ? 'Passariam a sobrar ' + R(a.v) + (a.k === 'kit' ? ' por peça.' : '.') : 'Ainda assim a venda fecha em ' + R(a.v) + '.') : 'Nenhuma destas mudanças melhora a conta sozinha.');
    p('Cada mudança, uma de cada vez:');
    x.l.forEach(function (o) { var li = document.createElement('li'); li.textContent = N[o.k] + (o.p ? ', por ' + R(o.p) : '') + ': ' + (o.v >= 0 ? 'sobram ' : 'fecha em ') + R(o.v) + (o.k === 'kit' ? ' por peça, ou ' + R(o.kit) + ' no kit' : ''); ol.appendChild(li); });
    r.appendChild(ol);
    if (x.l.every(function (o) { return o.v <= 0; })) p('Nenhuma delas sozinha tira a venda do prejuízo. Junte duas ou pense em tirar o anúncio do ar.');
    p(x.hoje >= v.preco * 0.1 ? 'Este produto já deixa ' + pct(x.hoje / v.preco * 100) + ' do preço. Se mesmo assim falta dinheiro no mês, olhe os outros produtos e as devoluções.' : x.alvo ? 'Para sobrar 10% do preço ' + (v.anuncio > 0 ? 'com o anúncio ligado' : 'sem mexer em mais nada') + ', venda por ' + R(x.alvo) + '.' + (v.canal === 'ml' ? ' O envio muda com o preço: confira o novo valor antes de trocar.' : '') : 'Com esses percentuais, não existe preço que deixe 10% de sobra.');
    auditor('Isto é um produto só. O Auditor lê a planilha do mês e mostra quais anúncios dão prejuízo.');
  }
  if (tipo === 'mexer') { var troca = function () { var m = E.canal.value !== 'ml'; E.comissao.parentNode.hidden = m; E.envio.parentNode.hidden = m; }; E.canal.addEventListener('change', troca); troca(); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false;
    [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    ({ mexer: mex, comissao: comi, sobra: sob, reputacao: reput, cupom: cup, margem: marg, limite: lim, taxas: tax, tarifas: tml, pausado: pausado, cancelado: canc, compara: com, pontos: pon, envio: env, ads: anu, tiktok: tik, precoml: pml, parado: par, contesta: con, reclama: rec, kit: kits, catalogo: cata, cide: imp })[tipo]();
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
