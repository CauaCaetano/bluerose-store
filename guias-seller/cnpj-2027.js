/* Teste "preciso de CNPJ em 2027?": regras da Receita Federal (guia CNPJ para Pessoas Físicas v1.2, dez/2026), LC 214/2025 art. 26, IV, e LC 238/2026. Nada sai do aparelho. */
(function (root) {
  'use strict';
  var NANO = 55000, MEI = 110000, SIMPLES = 4800000, SHOPEE = 81000;
  function decidir(d) {
    var v = d.ano, avisos = [], t, x;
    if (d.origem === 'usado') return { titulo: 'Venda eventual: este teste não muda nada para você', texto: 'Vender uma coisa sua de vez em quando não é atividade de comércio. Guarde o comprovante da venda. Se virar rotina, refaça o teste como revenda.', avisos: [] };
    if (d.cadastro === 'simples') return { titulo: 'Você já tem CNPJ e continua no Simples', texto: 'Segue pagando no DAS. O que muda em 2027 é a nota fiscal, que ganha os campos de CBS e IBS.', avisos: ['nota'] };
    if (d.cadastro === 'mei') {
      if (v <= MEI) return { titulo: 'Você continua no MEI', texto: 'O teto de 2027 é R$ 110 mil no ano, e a sua previsão cabe. O valor fixo do DAS continua.', avisos: ['nota'] };
      return { titulo: 'Sua previsão passa do teto do MEI', texto: 'O teto de 2027 é R$ 110 mil no ano. Converse com um contador sobre a mudança para microempresa antes de passar do limite.', avisos: ['nota'] };
    }
    if (v < NANO) { t = 'Você pode continuar no CPF como nanoempreendedor'; x = 'Abaixo de R$ 55 mil por ano, a Receita dispensa o CNPJ e a nota, e não há CBS nem IBS. Isso vale se a sua atividade estiver na lista do MEI, que inclui boa parte do comércio.'; }
    else if (v <= MEI) { t = 'O caminho mais simples é abrir o MEI'; x = 'A partir de R$ 55 mil por ano você deixa de caber no nanoempreendedor. O MEI vai até R$ 110 mil em 2027, com valor fixo por mês, se a sua atividade estiver na lista.'; }
    else if (v <= SIMPLES) { t = 'Você precisa de uma empresa, e o MEI não basta'; x = 'Acima de R$ 110 mil por ano não cabe no MEI. O caminho comum é microempresa no Simples Nacional. Fale com um contador antes de janeiro.'; }
    else { t = 'Passa do teto do Simples Nacional'; x = 'Acima de R$ 4,8 milhões por ano, a empresa fica fora do Simples. Fale com um contador.'; }
    avisos.push('ir'); if (v >= SHOPEE) avisos.push('shopee'); else avisos.push('plataforma');
    return { titulo: t, texto: x, avisos: avisos };
  }
  var AVISO = {
    ir: 'Imposto de renda é outra conta: quem compra para revender com frequência é tratado como empresa pelo regulamento do imposto de renda, mesmo sem CNPJ.',
    shopee: 'A Shopee exige CNPJ a partir de R$ 81 mil em 12 meses, somando todas as suas lojas, e congela a conta de quem não muda.',
    plataforma: 'A Shopee pode pedir CNPJ antes, pela frequência das vendas. A regra dela não segue o limite da Receita.',
    nota: 'Confira se o seu emissor já mostra os campos novos da nota.'
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = { decidir: decidir }; return; }
  var f = document.getElementById('teste-cnpj'); if (!f) return;
  var r = document.getElementById('teste-resposta'), campo = f.elements.valor;
  function numero(s) { s = String(s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/\.\d{3}(\.|$)/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function p(txt, tag) { var e = document.createElement(tag || 'p'); e.textContent = txt; return e; }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false;
    var m = numero(campo.value), eventual = f.elements.origem.value === 'usado';
    if (!eventual && !(m >= 0)) { r.appendChild(p('Escreva quanto você vende por mês, só o número. Exemplo: 4.500')); campo.setAttribute('aria-invalid', 'true'); campo.focus(); return; }
    campo.removeAttribute('aria-invalid');
    var d = decidir({ origem: f.elements.origem.value, cadastro: f.elements.cadastro.value, ano: Math.round(m * 12 * 100) / 100 });
    if (!eventual) r.appendChild(p('Previsão de ' + (m * 12).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) + ' em 2027'));
    r.appendChild(p(d.titulo, 'h3')); r.appendChild(p(d.texto));
    if (d.avisos.length) { var u = document.createElement('ul'); d.avisos.forEach(function (a) { u.appendChild(p(AVISO[a], 'li')); }); r.appendChild(u); }
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : this);
