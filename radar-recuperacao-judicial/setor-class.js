(function (root) {
  'use strict';
  // Quem está no cadastro da Receita já vem com o setor pelo CNAE (receita.json). Para as outras,
  // classificação por palavras no NOME da empresa publicada. O DJEN não traz CNAE
  // do devedor (os campos cnpj/razao_social vêm de outra parte do processo), então
  // só entram setores em que o nome costuma dizer a atividade. Quem não casa fica sem setor.
  var SETORES = {
    agronegocio: /\b(AGRO\w*|AGRIC\w*|AGROPEC\w*|AVICOLA|AVICULTURA|GRANJA|FAZENDA|SEMENTES?|FERTILIZANTES?|GRAOS|CEREAIS|PECUARIA|SUINOCULTURA|LATICINIOS?|COOPERATIVA AGRO\w*)\b/,
    construcao: /\b(CONSTRUT\w*|CONSTRUCOES|CONSTRUCAO|INCORPORADORA|ENGENHARIA|EMPREENDIMENTOS IMOBILIARIOS|TERRAPLENAGEM|PAVIMENTACAO|CIMENTO|CONCRETO|MATERIAIS DE CONSTRUCAO)\b/,
    transporte: /\b(TRANSPORT\w*|TRANSP|LOGISTIC\w*|EXPRESSO|FRETES?|CARGAS?|RODOVIARI\w*|TRANSPORTADORA|ENCOMENDAS|MUDANCAS)\b/,
    varejo: /\b(SUPERMERCAD\w*|MERCADINHO|MERCADO|FARMACIA|DROGARIA|POSTO|AUTO POSTO|LOJAS?|MAGAZINE|VAREJ\w*|ATACAD\w*|DISTRIBUIDORA|DEPOSITO|PAPELARIA|AUTOPECAS|CALCADOS)\b/,
    industria: /\b(INDUSTRIA|INDUSTRIAS|INDUSTRIAL|METALURG\w*|SIDERURG\w*|QUIMICA|PLASTIC\w*|TEXTIL|FABRICA|FRIGORIFICO|CONFECCOES|MARCENARIA|SERRALHERIA|EMBALAGENS)\b/,
    saude: /\b(CLINICA|HOSPITAL|MEDIC\w*|ODONTO\w*|LABORATORIO|SAUDE|DIAGNOSTIC\w*|FISIOTERAPIA|FARMA|MED|LAB|HEMODIALISE|ONCOLOGIA)\b/,
    alimentacao: /\b(LANCHONETE|RESTAURANTE|HOTEL|POUSADA|PADARIA|PIZZARIA|CHURRASCARIA|BAR|CAFETERIA|BUFFET|SORVETERIA|ALIMENTOS|ALIMENTICIOS)\b/
  };
  // Quem aparece como parte do processo, mas não é a empresa em recuperação.
  var FORA = /\b(BANCO|AGENCIA NACIONAL|AGENCIA DE FOMENTO|SECURITIZADORA|ADMINISTRACAO JUDICIAL|ADMINISTRACAO DE FALENCIAS|SERVICOS JUDICIAIS|BRADESCO|SEGURADORA|FIDC|FUNDO DE INVESTIMENTO|EM LIQUIDACAO EXTRAJUDICIAL)\b/;
  function norm(s) {
    return String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function classify(r) {
    if (r && r.setor != null) return r.setor ? [r.setor] : []; // atividade do CNPJ na Receita: vale mais que o nome
    var n = norm(r && r.empresa), out = [];
    if (!n || FORA.test(n)) return out;
    for (var k in SETORES) { if (SETORES[k].test(n)) out.push(k); }
    return out;
  }
  var api = { SETORES: SETORES, classify: classify, norm: norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RADAR_SETOR = api;
})(typeof window !== 'undefined' ? window : this);
