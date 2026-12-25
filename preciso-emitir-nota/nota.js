/* Preciso emitir nota em 2027? Quem vende + quem compra + o que vende. Regras: Res. CGSN 140/2018 (arts. 106 a 106-C, redação das Res. 190, 195 e 196/2026), Ato Conjunto RFB/CGIBS 4/2026 (redação do 27/2026), Decreto 13.140/2026. Nada sai do aparelho. */
(function (root) {
  'use strict';
  var MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function resposta(emp, cli, tipo) {
    var srv = tipo === 'servico', pf = cli === 'pf', x = { sim: true, frase: '', faca: [], texto: false };
    var onde = srv ? 'Use o Emissor Nacional, no site do governo. É de graça e entra com a conta gov.br.' : 'Use a Nota Fiscal Fácil, o aplicativo gratuito dos Estados, ou o emissor que você já tem.';
    if (emp === 'cpf') {
      x.sim = false; x.titulo = 'Não precisa, se vender menos de R$ 55 mil no ano';
      x.frase = 'Quem trabalha por conta própria, sem CNPJ e abaixo de R$ 55 mil em 2027 está dispensado de abrir empresa e de emitir nota.';
      x.faca = ['Anote o que recebe por mês, para saber se está perto do limite.', pf ? 'Passou do limite? O caminho mais simples costuma ser abrir o MEI.' : 'O seu cliente é empresa e pede nota? Aí o caminho mais simples costuma ser abrir o MEI.'];
      return x;
    }
    if (emp === 'mei' && pf) {
      x.sim = false; x.texto = true; x.titulo = 'Não precisa de uma nota para cada cliente';
      x.frase = 'A partir de 1º de janeiro o MEI tem de registrar também o que vende para pessoa física. Você escolhe um destes jeitos:';
      x.faca = ['Fazer uma nota só, no fim do mês, com a soma de todos os clientes pessoa física. Não precisa pôr o nome de cada um.', 'Usar a declaração anual do MEI como documento dessas vendas.', 'Fazer a nota na hora para o cliente que pedir.'];
      if (!srv) x.faca.push('Vai despachar a mercadoria? Faça a nota dela antes. Transportadora e marketplace costumam pedir.');
      x.faca.push('Deixe os campos de IBS e CBS sem preencher. O MEI está dispensado.');
      return x;
    }
    if (emp === 'mei') {
      x.titulo = 'Sim, uma nota ' + (srv ? 'em cada serviço' : 'em cada venda');
      x.frase = 'Para cliente com CNPJ, a nota do MEI já é obrigatória hoje e continua em 2027.';
      x.faca = [onde, 'Deixe os campos de IBS e CBS sem preencher. O MEI está dispensado.', 'A nota única do mês não serve aqui. Ela vale só para pessoa física.'];
      return x;
    }
    x.titulo = 'Sim, em ' + (srv ? 'todo serviço' : 'toda venda') + (pf ? ', inclusive para pessoa física' : '');
    if (emp === 'simples') {
      x.frase = 'Em janeiro e fevereiro a sua nota continua igual. A partir de 1º de março de 2027 ela passa a ter dois impostos novos, o IBS e a CBS.';
      x.faca = [srv ? 'Desde novembro de 2026 a nota de serviço do Simples sai pelo Emissor Nacional, no site do governo.' : 'Pergunte ao seu emissor se ele estará pronto em 1º de março.', 'Peça ao contador os percentuais da sua faixa em fevereiro.', 'Até 28 de fevereiro, nota sem IBS e CBS está certa.'];
    } else {
      x.frase = emp === 'hibrido' ? 'A partir de 1º de janeiro a sua nota precisa ter 10,4% de CBS e 0,1% de IBS, ainda como teste. A cobrança começa em 1º de março de 2027.' : 'A sua nota já precisa ter IBS e CBS. Em janeiro as alíquotas passam a ser 10,4% de CBS e 0,1% de IBS, ainda como teste. A cobrança começa em 1º de março de 2027.';
      x.faca = ['Confira se o emissor já troca as alíquotas em 1º de janeiro.', 'Peça ao contador para conferir a primeira nota do ano.'];
      if (emp === 'hibrido') x.faca.unshift('A empresa do Simples que escolheu pagar IBS e CBS por fora do DAS segue a regra das empresas maiores.');
      if (srv) x.faca.push('Aluguel, condomínio e licença de programa têm data própria: 1º de março de 2027.');
    }
    return x;
  }
  function texto(tipo, d) { return (tipo === 'servico' ? 'Serviços prestados' : 'Vendas') + ' a consumidores finais pessoa física, sem CNPJ, em ' + MES[d.getMonth()] + ' de ' + d.getFullYear() + '. Documento consolidado do mês, conforme o art. 106-C, parágrafo único, da Resolução CGSN 140/2018.'; }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { resposta: resposta, texto: texto }; return; }
  var f = document.getElementById('nota-form'), r = document.getElementById('nota-res'); if (!f || !r) return; var E = f.elements;
  function el(tag, t, p) { var e = document.createElement(tag); if (t) e.textContent = t; (p || r).appendChild(e); return e; }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false;
    var x = resposta(E.emp.value, E.cli.value, E.tipo.value); el('h2', x.titulo); el('p', x.frase);
    var u = el('ul'); x.faca.forEach(function (t) { el('li', t, u); });
    if (x.texto) {
      var h = new Date(), d = h < new Date(2027, 0, 1) ? new Date(2027, 0, 1) : h, ta = document.createElement('textarea'), b = document.createElement('button'), q = document.createElement('p');
      el('h3', 'Texto para a nota única do mês'); ta.readOnly = true; ta.setAttribute('aria-label', 'Texto para a nota única do mês'); ta.value = texto(E.tipo.value, d); r.appendChild(ta); ta.style.height = ta.scrollHeight + 4 + 'px';
      b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copiar o texto';
      b.addEventListener('click', function () { function ok() { b.textContent = 'Copiado'; } function sel() { ta.focus(); ta.select(); b.textContent = 'Selecionado: agora copie'; } if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(ok, sel); else sel(); });
      q.appendChild(b); r.appendChild(q);
    }
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
