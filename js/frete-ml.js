/* Custo dos Envios do Mercado Livre: produto novo, por Full, coleta ou agência. Tabela da Ajuda do Mercado Livre,
 * vigente desde 24/08/2026, conferida em dezembro de 2026. Serve à ferramenta de frete, à calculadora e ao Auditor. */
(function (raiz) {
  'use strict';
  var PRECOS = [18.99, 48.99, 78.99, 99.99, 119.99, 149.99, 199.99, Infinity];
  var PESOS = [0.3, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 125, 150, Infinity];
  /* centavos, reputação verde. Linha = faixa de peso; coluna = faixa de preço. */
  var VERDE = [
    [565, 685, 815, 1295, 1495, 1695, 1905, 2165], [595, 695, 825, 1385, 1615, 1815, 2045, 2325], [605, 715, 845, 1445, 1685, 1905, 2135, 2445],
    [615, 735, 865, 1475, 1715, 1945, 2175, 2545], [625, 745, 875, 1505, 1765, 1985, 2225, 2555], [635, 865, 915, 1645, 1915, 2165, 2435, 2705],
    [645, 875, 975, 1785, 2075, 2335, 2635, 2925], [655, 885, 1025, 1975, 2285, 2605, 2925, 3245], [665, 895, 1035, 2595, 2915, 3335, 3645, 4085],
    [675, 905, 1045, 2755, 3165, 3675, 4085, 4525], [685, 925, 1055, 2945, 3435, 3925, 4415, 4935], [695, 935, 1065, 3025, 3525, 4035, 4535, 5075],
    [705, 945, 1085, 3825, 4505, 5195, 5875, 6585], [705, 965, 1105, 4165, 4855, 5545, 6235, 6935], [715, 1005, 1145, 4255, 4975, 5685, 6385, 7095],
    [725, 1025, 1165, 4555, 5295, 6055, 6815, 7565], [735, 1045, 1185, 4895, 5655, 6405, 7135, 7935], [745, 1065, 1205, 5515, 6435, 7355, 8275, 9195],
    [765, 1105, 1225, 6455, 7575, 8545, 9625, 10685], [775, 1125, 1245, 6645, 7605, 8625, 9715, 10785], [785, 1145, 1265, 6835, 7965, 8975, 10005, 10795],
    [795, 1165, 1285, 7095, 8185, 9285, 10345, 11165], [805, 1185, 1305, 7555, 8725, 9905, 11025, 11905], [815, 1205, 1325, 8095, 9375, 10595, 11805, 12745],
    [825, 1225, 1345, 8465, 9795, 11075, 12335, 13315], [835, 1245, 1365, 9405, 10835, 12295, 13695, 14785], [845, 1265, 1385, 10745, 12485, 14045, 15645, 16885],
    [855, 1285, 1405, 12015, 13895, 15695, 17485, 18885], [865, 1285, 1425, 12745, 14705, 16655, 18555, 20035], [875, 1285, 1445, 16705, 19335, 21845, 24345, 26285]
  ];
  /* a tabela cheia é a vermelha; a verde tem 50% de desconto a partir de R$ 79 e 30% abaixo, a amarela 40% e 20% */
  var REP = { verde: [1, 1, 1, 1], amarela: [8, 7, 6, 5], vermelha: [10, 7, 2, 1] };
  function coluna(preco) { for (var i = 0; i < PRECOS.length; i++) if (preco < PRECOS[i] + 0.005) return i; }
  function linha(kg) { for (var i = 0; i < PESOS.length; i++) if (kg <= PESOS[i] + 1e-9) return i; }
  function celula(l, c, rep) {
    var r = REP[rep] || REP.verde, a = c < 3 ? r[0] : r[2], b = c < 3 ? r[1] : r[3];
    return Math.floor((VERDE[l][c] * a * 2 + b) / (2 * b)) / 100;
  }
  function volumetrico(c, l, a) { return c > 0 && l > 0 && a > 0 ? c * l * a / 6000 : 0; }
  function comTeto(v, preco) { return preco < 19 ? Math.min(v, Math.round(preco * 50) / 100) : v; }
  function custo(preco, kg, rep) { return comTeto(celula(linha(kg), coluna(preco), rep), preco); }
  /* De que faixas de peso pode ter saído este valor? Devolve índices; vazio quando nenhum valor da tabela bate. */
  function pesosDe(preco, valor, rep) {
    var c = coluna(preco), r = [];
    PESOS.forEach(function (_, l) { if (Math.abs(comTeto(celula(l, c, rep), preco) - valor) < 0.015) r.push(l); });
    return r;
  }
  function kg(n) { return String(n).replace('.', ','); }
  function rotulo(l) { return l === 0 ? 'até 0,3 kg' : l === PESOS.length - 1 ? 'mais de 150 kg' : 'de ' + kg(PESOS[l - 1]) + ' a ' + kg(PESOS[l]) + ' kg'; }
  function rotuloFaixas(ls) {
    if (ls.length < 2) return ls.length ? rotulo(ls[0]) : '';
    var a = ls[0], b = ls[ls.length - 1];
    return a === 0 ? 'até ' + kg(PESOS[b]) + ' kg' : b === PESOS.length - 1 ? 'mais de ' + kg(PESOS[a - 1]) + ' kg' : 'de ' + kg(PESOS[a - 1]) + ' a ' + kg(PESOS[b]) + ' kg';
  }
  /* Existe preço menor, no fim de uma faixa anterior, que deixa mais dinheiro depois de comissão e envio? */
  function precoMelhor(preco, peso, rep, comissao) {
    var c = coluna(preco), liq = function (p) { return p * (1 - comissao) - custo(p, peso, rep); }, atual = liq(preco), m = null;
    for (var i = 0; i < c; i++) { var g = liq(PRECOS[i]) - atual; if (g > 0.005 && (!m || g > m.ganho)) m = { preco: PRECOS[i], ganho: Math.round(g * 100) / 100 }; }
    return m;
  }
  var API = { PRECOS: PRECOS, PESOS: PESOS, coluna: coluna, linha: linha, celula: celula, volumetrico: volumetrico, custo: custo, pesosDe: pesosDe, rotulo: rotulo, rotuloFaixas: rotuloFaixas, precoMelhor: precoMelhor };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.FRETE_ML = API;
})(typeof window !== 'undefined' ? window : this);
