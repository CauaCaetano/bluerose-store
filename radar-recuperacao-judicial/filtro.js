/*
 * Limpeza da lista pública do Radar RJ. A publicação do DJEN traz todas as partes do processo, sem dizer quem é a devedora:
 * o nome lido pode ser do banco credor, do administrador judicial ou do advogado, e o CNPJ pode ser de outra parte.
 * Aqui: sai quem é credor ou auxiliar da Justiça; só é "confirmada" a empresa cujo próprio nome diz isso;
 * as demais aparecem como "citada no processo"; o CNPJ só aparece quando a razão social dele bate com o nome.
 */
(function (root) {
  'use strict';
  function norm(s) { return String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  // trabalha para o processo: nunca é a empresa em crise, mesmo com "recuperação judicial" no nome
  var AUXILIAR = /\b(ADMINISTRAC\w* (DE FALENCIAS?|JUDICIA\w*)|ADMINISTRADOR\w* JUDICIA\w*|LIDERES EM RECUPERACAO|RECUPERACOES (JUDICIAIS|DE EMPRESAS)|SERVICOS JUDICIAIS|PERICIAS?|ADVOGAD\w*|ADVOCACIA|LEILOES|LEILOEIR\w*|MEDIACAO|ARBITRAGEM|AJ|EXPERTISE|AUDITORES|CONSULTORES)\b/;
  // credores e órgãos públicos comuns nesses processos
  var CREDOR = /\b(BANCO|BRADESCO|SANTANDER|ITAU|UNIBANCO|CAIXA ECONOMICA|SICREDI|SICOOB|CRESOL|COOPERATIVA DE (CREDITO|ECONOMIA)|CREDITOS? FINANCEIROS?|SECURITIZADORA|PATRIMONIO SEPARADO|FUNDO|FUNDOS|FIDC|SEGUROS|SEGURADORA|CONSORCIOS?|FACTORING|FOMENTO|FINANCEIRA|FINANCIAMENTOS?|CREDITO|INVESTIMENTOS?|CONSULTORIA|SOLUCOES EMPRESARIAIS|ASSESSORIA EMPRESARIAL|AGENCIA|PREFEITURA|MUNICIPIO|MINISTERIO|PROCURADORIA|FAZENDA (NACIONAL|PUBLICA|DO ESTADO)|ESTADO D[EOA]|UNIAO FEDERAL|INSTITUTO NACIONAL|TELEFONICA|CLARO|TIM|CEMIG|ENEL|COPEL|CPFL|EQUATORIAL|ENERGISA|NEOENERGIA|SANEAMENTO|JBS|PETROBRAS|VIBRA|RAIZEN|IPIRANGA|AMBEV)\b/;
  // o próprio nome diz a situação
  function situacao(n) {
    if (/\bDECRETAD[AO]? A? ?FALENCIA/.test(n)) return 'falencia';
    if (/(^MASSA FALIDA\b|\bMASSA FALIDA$|\bFALID[OA]$|\bEM FALENCIA$)/.test(n)) return 'falencia';
    if (/\bEM RECUPERACAO( JUDICIAL?| JUDICI| JUD)?$/.test(n)) return 'recuperacao';
    return '';
  }
  function nucleo(s) { return norm(s).replace(/\b(MASSA FALIDA|EM RECUPERACAO( JUDICIAL)?|FALID[OA]|LTDA|EIRELI|EPP|ME|S A|SA|DE|DA|DO|E)\b/g, ' ').replace(/\s+/g, ' ').trim(); }
  function mesma(a, b) { a = nucleo(a); b = nucleo(b); return !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 8 && (a.indexOf(b) === 0 || b.indexOf(a) === 0))); }
  // só pessoa jurídica: sem marca de empresa no nome e sem CNPJ confirmado, pode ser produtor rural ou empresário pessoa física
  var PJ = /\b(LTDA|S A|SA|EIRELI|EPP|ME|MEI|SLU|SPE|CIA|COMPANHIA|COOPERATIVA|ASSOCIACAO|FUNDACAO|MASSA FALIDA|INDUSTRIAS?|COMERCIO|TRANSPORTES|DECORACOES|GRUPO)\b/;
  // 'REPRESENTADO(A) POR FULANO' e anotações entre colchetes não fazem parte do nome da empresa
  function semAnexo(s) { return String(s || '').replace(/\s*[-,]?\s*REPRESENTAD[OA](\(A\))?\s+POR\b.*$/i, '').replace(/\s*\[[^\]]*\]?\s*$/, '').trim(); }
  function limpar(lista) {
    var visto = {}, out = [];
    (Array.isArray(lista) ? lista : []).forEach(function (r) {
      var limpo = semAnexo(r.empresa), n = norm(limpo), rz = norm(r.razao_social), nome = limpo, cnpj = '', s = AUXILIAR.test(n) ? '' : situacao(n);
      var sr = AUXILIAR.test(rz) ? '' : situacao(rz);
      if (mesma(n, rz)) cnpj = r.cnpj; // CNPJ e nome são da mesma empresa
      // o cadastro do CNPJ citado diz que ele está em recuperação ou falência: é ele que interessa
      if (sr && !cnpj && !s) { nome = r.razao_social; cnpj = r.cnpj; s = sr; }
      else if (sr && cnpj && !s) s = sr;
      if (!s && (!n || AUXILIAR.test(n) || CREDOR.test(n))) return;
      if (!cnpj && !PJ.test(norm(nome))) return;
      var k = nucleo(nome) + '|' + String(r.processo || ''); if (visto[k]) return; visto[k] = 1;
      out.push(Object.assign({}, r, { empresa: nome, cnpj: cnpj || null, situacao_nome: s, processo_de: /^falencia|convolada/.test(String(r.tipo_evento)) ? 'falencia' : 'recuperacao' }));
    });
    return out;
  }
  var ROTULO = { falencia: 'Em falência', recuperacao: 'Em recuperação judicial' };
  function rotulo(r) { return r.situacao_nome ? ROTULO[r.situacao_nome] : r.processo_de === 'falencia' ? 'Citada em processo de falência' : 'Citada em recuperação judicial'; }
  // cadastro da Receita (receita.json): [cnpj, razao, 0 recuperacao | 1 falencia, data, uf, cidade, setor] vira linha da lista
  function daReceita(j) {
    return ((j && j.e) || []).map(function (r) { return { cnpj: r[0], empresa: r[1], situacao_nome: r[2] ? 'falencia' : 'recuperacao', processo_de: r[2] ? 'falencia' : 'recuperacao', data: r[3], uf: r[4], cidade: r[5], setor: r[6], processo: '' }; });
  }
  // junta as publicações com o cadastro: a mesma empresa (raiz do CNPJ) sai uma vez, com o processo da publicação e a cidade e o setor do cadastro
  function junta(pub, rec) {
    var ix = {}, usada = {};
    rec.forEach(function (r) { ix[r.cnpj.slice(0, 8)] = r; });
    pub.forEach(function (p) {
      var k = String(p.cnpj || '').slice(0, 8), r = k.length === 8 && ix[k]; if (!r) return;
      p.cidade = r.uf === p.uf || !r.cidade ? r.cidade : r.cidade + ' (' + r.uf + ')'; /* processo num estado e sede em outro */ p.setor = r.setor; if (p.situacao_nome) usada[k] = 1;
    });
    return pub.concat(rec.filter(function (r) { return !usada[r.cnpj.slice(0, 8)]; })).sort(function (a, b) { return String(b.data).localeCompare(String(a.data)); });
  }
  function confirmadas(lista) { return limpar(lista).filter(function (r) { return r.situacao_nome; }); }
  var api = { limpar: limpar, confirmadas: confirmadas, daReceita: daReceita, junta: junta, rotulo: rotulo, norm: norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RADAR_FILTRO = api;
})(typeof window !== 'undefined' ? window : this);
