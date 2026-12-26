// Anshar · núcleo da nota fiscal: monta o JSON do emissor a partir da venda, fala com o emissor (camada de provedor) e decide o que gravar.
// O MESMO arquivo roda em dois lugares: na função anshar-fiscal (Deno, Supabase) e na demonstração (navegador, cópia em app/js/fiscal-nucleo.js).
// Mantenha as duas cópias iguais (o teste testes/novo-fiscal.test.mjs confere). Sem import: só JavaScript puro, fetch e btoa.
// Regra da casa: a empresa liga a conta de emissor DELA; o token chega aqui só dentro da função (service_role) e nunca volta para o navegador.
// Só Simples Nacional nesta etapa. O Anshar não calcula imposto: manda o NCM, o CFOP e o CSOSN que o contador passou, e o emissor confere com a SEFAZ.
// ICMS-ST (12d): revenda com o ST já retido (CSOSN 500) leva o CEST e, quando a SEFAZ pede, o ST retido anteriormente (valores por unidade da nota de compra × quantidade).
// NFS-e (nota de serviço): a rota sai do modo da empresa e fica gravada na nota. Padrão nacional = /v2/nfsen do Focus (montarNfse); sistema próprio da prefeitura = /v2/nfse (montarNfseMunicipal).
// Código do serviço, item da lista, código tributário do município, alíquota do ISS e retenção vêm do cadastro (o contador informa).

export const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const so = (t) => String(t ?? '').replace(/\D/g, '');
const soDoc = (t) => { const l = String(t ?? '').toUpperCase().replace(/[^0-9A-Z]/g, ''); return /[A-Z]/.test(l) && /^[0-9A-Z]{12}\d{2}$/.test(l) ? l : so(t); }; // CNPJ com letra (desde 31/07/2026) fica inteiro; o resto, só números
// forma de pagamento do Anshar -> código da SEFAZ (tPag). Sem forma = venda a prazo (crédito loja)
export const FORMA_SEFAZ = { dinheiro: '01', credito: '03', debito: '04', boleto: '15', pix: '17', transferencia: '18', outro: '99', prazo: '05' };
export const HOMOLOG_TXT = { nfce: 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL', nfe: 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL' };

// data e hora de Brasília com o fuso, como a SEFAZ pede (o Brasil não tem horário de verão desde 2019)
export const dataSP = (d = new Date()) => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 19) + '-03:00';

// desconto do pedido dividido entre as linhas pelo valor de cada uma (a última fica com o centavo que sobrar)
export function ratear(itens, desconto) {
  const brutos = itens.map((i) => r2(Number(i.qtd) * Number(i.preco))), tot = r2(brutos.reduce((a, b) => a + b, 0)), d = Math.min(r2(desconto || 0), tot); let usado = 0;
  return brutos.map((b, n) => { const x = n === brutos.length - 1 ? r2(d - usado) : tot > 0 ? r2((d * b) / tot) : 0; usado = r2(usado + x); return { bruto: b, desconto: x }; });
}

// pagamentos da venda ajustados ao valor da nota (a venda pode ter serviço, que não entra na NFC-e/NF-e)
export function pagamentos(pags, valor) {
  const l = (pags || []).filter((p) => Number(p.valor) > 0).map((p) => ({ forma: p.pago && p.forma ? FORMA_SEFAZ[p.forma] || '99' : '05', valor: Number(p.valor) }));
  if (!l.length) return [{ forma_pagamento: '05', valor_pagamento: r2(valor) }];
  const tot = l.reduce((a, p) => a + p.valor, 0), m = new Map(); let usado = 0;
  l.forEach((p, n) => { const x = n === l.length - 1 ? r2(valor - usado) : r2((p.valor * valor) / tot); usado = r2(usado + x); m.set(p.forma, r2((m.get(p.forma) || 0) + x)); });
  return [...m].filter(([, v]) => v > 0).map(([forma_pagamento, valor_pagamento]) => ({ forma_pagamento, valor_pagamento }));
}

// d = o que ans_nota_preparar devolve. Devolve { corpo (JSON do emissor), valor (total da nota), avisos }
// IBS e CBS no Simples (NT 2026.005, item 2.3: CRT 1 sem regime regular): por item, a atividade e as duas alíquotas efetivas que o contador informou.
// Obrigatório na NF-e e na NFC-e desde 01/03/2027. Antes disso os campos vão só na nota de teste, para a empresa conferir com calma.
export const IBS_CBS_DESDE = '2027-03-01';
export function impostosNovos(e, base) {
  const p = (v) => Math.round(Number(v) * 1e4) / 1e4, v = (a) => r2(base * Number(a) / 100);
  return { codigo_atividade_simples_nacional: e.sn_atividade || '01', ibs_cbs_situacao_tributaria: '000', ibs_cbs_classificacao_tributaria: '000001',
    ibs_aliquota_simples_nacional: p(e.sn_ibs), ibs_valor_simples_nacional: v(e.sn_ibs), cbs_aliquota_simples_nacional: p(e.sn_cbs), cbs_valor_simples_nacional: v(e.sn_cbs) };
}
export function montarFocus(d, agora = new Date()) {
  const tipo = d.nota.tipo, homolog = d.nota.ambiente === 'homologacao', e = d.emitente, ped = d.pedido, todos = d.itens || [];
  if (!['nfce', 'nfe'].includes(tipo)) throw new Error('Tipo de nota inválido.');
  if (e.regime !== 'simples') throw new Error('Nesta etapa o Anshar emite nota só para empresa do Simples Nacional.');
  const rat = ratear(todos, ped.desconto), avisos = [], items = [];
  const exigeSt = e.st_exigir === 'sempre' || (tipo === 'nfe' && d.destinatario?.indicador_ie === 1); // NF-e para contribuinte = revenda (rejeição 938 da SEFAZ)
  todos.forEach((i, n) => {
    if (i.servico) { avisos.push(`"${i.descricao}" é serviço e fica fora desta nota.`); return; }
    if (!i.ncm || !i.cfop || !i.csosn) throw new Error(`Faltam os dados fiscais de "${i.descricao}".`);
    if (['201', '202', '203'].includes(String(i.csosn))) throw new Error(`"${i.descricao}" está com CSOSN ${i.csosn} (a loja retendo o ST), que pede cálculo de MVA e base do ST. O Anshar não faz esse cálculo: confirme com o contador e emita essa nota no site do seu emissor.`);
    const q = Number(i.qtd), un = String(i.unidade || 'UN').toUpperCase(), gt = so(i.gtin) || 'SEM GTIN', vu = Number(i.preco);
    const x = { numero_item: items.length + 1, codigo_produto: String(i.codigo || i.item_id || n + 1).slice(0, 60), descricao: String(i.descricao).slice(0, 120), codigo_ncm: i.ncm, cfop: i.cfop,
      unidade_comercial: un, quantidade_comercial: q, valor_unitario_comercial: vu, valor_bruto: rat[n].bruto, unidade_tributavel: un, quantidade_tributavel: q, valor_unitario_tributavel: vu,
      codigo_barras_comercial: gt, codigo_barras_tributavel: gt, icms_origem: Number(i.origem || 0), icms_situacao_tributaria: i.csosn };
    if (rat[n].desconto > 0) x.valor_desconto = rat[n].desconto;
    if (i.cest) x.cest = i.cest;
    if (String(i.csosn) === '500') Object.assign(x, stRetido(i, q, exigeSt, avisos));
    if (tipo === 'nfe') { x.pis_situacao_tributaria = e.pis_cofins || '49'; x.cofins_situacao_tributaria = e.pis_cofins || '49'; }
    items.push(x);
  });
  const temSn = e.sn_ibs != null && e.sn_cbs != null, valeSn = dataSP(agora).slice(0, 10) >= IBS_CBS_DESDE;
  if (temSn && (valeSn || homolog)) items.forEach((x) => Object.assign(x, impostosNovos(e, x.valor_bruto - (x.valor_desconto || 0))));
  else if (valeSn && items.length) avisos.push('Faltam as alíquotas de IBS e CBS da empresa, obrigatórias desde 01/03/2027. Peça ao contador e preencha em Nota fiscal: emissor.');
  if (!items.length) throw new Error('Esta venda só tem serviço. Use "Emitir nota de serviço" (NFS-e).');
  const valor = r2(items.reduce((a, x) => a + x.valor_bruto - (x.valor_desconto || 0), 0));
  if (!(valor > 0)) throw new Error('A nota precisa ter valor maior que zero.');
  if (homolog) items[0].descricao = tipo === 'nfce' ? HOMOLOG_TXT.nfce : items[0].descricao; // a SEFAZ exige este texto no 1º item da NFC-e de teste
  const dest = d.destinatario || {}, doc = soDoc(dest.documento);
  const corpo = { cnpj_emitente: e.cnpj, data_emissao: dataSP(agora), natureza_operacao: e.natureza || 'Venda de mercadoria', modalidade_frete: '9', local_destino: '1', items, formas_pagamento: pagamentos(d.pagamentos, valor),
    informacoes_adicionais_contribuinte: `Venda ${ped.numero}. Documento emitido por empresa optante pelo Simples Nacional.` };
  if (tipo === 'nfce') {
    corpo.presenca_comprador = ped.tipo === 'entrega' ? '4' : '1';
    if (doc) { corpo[doc.length === 14 ? 'cnpj_destinatario' : 'cpf_destinatario'] = doc; if (dest.nome) corpo.nome_destinatario = String(dest.nome).slice(0, 60); }
  } else {
    if (!doc) throw new Error('A NF-e precisa do CPF ou CNPJ do cliente.');
    Object.assign(corpo, { tipo_documento: '1', finalidade_emissao: '1', presenca_comprador: ped.tipo === 'balcao' ? '1' : '9', consumidor_final: dest.indicador_ie === 1 ? '0' : '1',
      nome_destinatario: homolog ? HOMOLOG_TXT.nfe : String(dest.nome || '').slice(0, 60), [doc.length === 14 ? 'cnpj_destinatario' : 'cpf_destinatario']: doc,
      indicador_inscricao_estadual_destinatario: String(dest.indicador_ie || 9), logradouro_destinatario: dest.logradouro, numero_destinatario: dest.numero || 'S/N', bairro_destinatario: dest.bairro,
      municipio_destinatario: dest.municipio, uf_destinatario: dest.uf, cep_destinatario: so(dest.cep), pais_destinatario: 'Brasil' });
    if (dest.indicador_ie === 1 && dest.ie) corpo.inscricao_estadual_destinatario = dest.ie;
    if (dest.complemento) corpo.complemento_destinatario = dest.complemento;
    if (dest.email) corpo.email_destinatario = dest.email;
  }
  return { corpo, valor, avisos };
}

// ============================================================ ICMS-ST no Simples Nacional: revenda de mercadoria com o ST já retido (CSOSN 500)
// Campos do Focus (campos.focusnfe.com.br/nfe/NotaFiscalXML.html, iguais na NFC-e): cest; icms_base_calculo_retido_st (vBCSTRet), icms_aliquota_final (pST),
// icms_valor_substituto (vICMSSubstituto), icms_valor_retido_st (vICMSSTRet); fcp_base_calculo_retido_st, fcp_percentual_retido_st, fcp_valor_retido_st.
// O Anshar não calcula imposto: os valores por unidade vêm da nota de compra (ou do contador); aqui só se multiplica pela quantidade vendida.
const vazio = (v) => v == null || v === '';
export const CEST_OK = (c) => /^\d{7}$/.test(so(c));
export const fmtCest = (c) => { c = so(c); return c.length === 7 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5)}` : c; };
export function stRetido(i, q, exige, avisos = []) {
  const nome = i.descricao || i.nome || 'produto';
  if (!CEST_OK(i.cest)) throw new Error(`Falta o CEST de "${nome}". Produto com substituição tributária (CSOSN 500) só sai na nota com o CEST (Convênio ICMS 142/2018). O contador informa.`);
  const st = ['st_bc', 'st_aliq', 'st_substituto', 'st_valor'], fcp = ['fcp_bc', 'fcp_aliq', 'fcp_valor'], x = {};
  const nSt = st.filter((k) => !vazio(i[k])).length, nFcp = fcp.filter((k) => !vazio(i[k])).length;
  if (nSt && nSt < 4) throw new Error(`O ST retido de "${nome}" está incompleto: base, alíquota, ICMS do substituto e ICMS-ST retido vão juntos (da nota de compra).`);
  if (nFcp && nFcp < 3) throw new Error(`O FCP-ST retido de "${nome}" está incompleto: base, percentual e valor vão juntos.`);
  if (nSt === 4) Object.assign(x, { icms_base_calculo_retido_st: r2(Number(i.st_bc) * q), icms_aliquota_final: Number(i.st_aliq), icms_valor_substituto: r2(Number(i.st_substituto) * q), icms_valor_retido_st: r2(Number(i.st_valor) * q) });
  else if (exige) throw new Error(`Esta nota precisa do ICMS-ST retido anteriormente de "${nome}" (base, alíquota, ICMS do substituto e ICMS-ST retido). Preencha em "Dados fiscais dos produtos" com os valores da nota de compra, ou leia o XML da compra.`);
  else avisos.push(`"${nome}" saiu sem o ST retido anteriormente (a SEFAZ do seu estado pode pedir; confirme com o contador).`);
  if (nFcp === 3) Object.assign(x, { fcp_base_calculo_retido_st: r2(Number(i.fcp_bc) * q), fcp_percentual_retido_st: Number(i.fcp_aliq), fcp_valor_retido_st: r2(Number(i.fcp_valor) * q) });
  return x;
}

// Nota de compra (XML da NF-e do fornecedor): lê sem DOM (roda no navegador, no Deno e no teste). Devolve a chave, o número, o fornecedor e os itens com o ICMS de cada um.
const tag = (t, n) => { const m = new RegExp(`<(?:\\w+:)?${n}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${n}>`).exec(t); return m ? m[1].trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'") : null; };
const numX = (t, n) => { const v = tag(t, n); return v == null || v === '' || isNaN(Number(v)) ? null : Number(v); };
export function lerNotaCompra(xml) {
  const t = String(xml || '');
  if (!/<(?:\w+:)?infNFe[\s>]/.test(t)) throw new Error('Este arquivo não parece o XML de uma NF-e. Peça ao fornecedor o XML da nota (o arquivo que termina em .xml).');
  const id = /<(?:\w+:)?infNFe[^>]*\bId="NFe(\d{6}[0-9A-Z]{12}\d{26})"/.exec(t), emit = tag(t, 'emit') || '', ide = tag(t, 'ide') || '';
  const dets = [...t.matchAll(/<(?:\w+:)?det\b[^>]*\bnItem="(\d+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?det>/g)].map(([, n, d]) => {
    const prod = tag(d, 'prod') || '', icms = tag(d, 'ICMS') || '', gt = so(tag(prod, 'cEAN')), cst = tag(icms, 'CSOSN') || tag(icms, 'CST');
    const o = { n: Number(n), codigo: tag(prod, 'cProd'), gtin: /^(\d{8}|\d{12,14})$/.test(gt) ? gt : null, nome: tag(prod, 'xProd'), ncm: tag(prod, 'NCM'), cest: so(tag(prod, 'CEST')) || null, cfop: tag(prod, 'CFOP'),
      unidade: (tag(prod, 'uCom') || '').toUpperCase(), qtd: numX(prod, 'qCom'), cst, vIPI: numX(tag(d, 'IPI') || '', 'vIPI') };
    for (const k of ['vProd', 'vDesc', 'vFrete', 'vSeg', 'vOutro']) o[k] = numX(prod, k); // custo da compra (trazer-regras.js)
    for (const k of ['vBCSTRet', 'pST', 'vICMSSubstituto', 'vICMSSTRet', 'vBCFCPSTRet', 'pFCPSTRet', 'vFCPSTRet', 'vBCST', 'pICMSST', 'vICMSST', 'vICMS', 'vBCFCPST', 'pFCPST', 'vFCPST']) o[k] = numX(icms, k);
    return o;
  });
  if (!dets.length) throw new Error('Não achei produtos neste XML.');
  return { chave: id ? id[1] : null, numero: tag(ide, 'nNF'), fornecedor: tag(emit, 'xNome'), cnpj: soDoc(tag(emit, 'CNPJ')) || null, data: (/^\d{4}-\d{2}-\d{2}$/.test((tag(ide, 'dhEmi') || '').slice(0, 10)) ? (tag(ide, 'dhEmi') || '').slice(0, 10) : null), itens: dets };
}

// item da nota de compra -> ST retido POR UNIDADE (da unidade de compra). Dois casos:
// a) o fornecedor revendeu com o ST já retido (CST 60 / CSOSN 500): copia vBCSTRet, pST, vICMSSubstituto, vICMSSTRet (e o FCP-ST retido);
// b) o fornecedor foi o substituto e reteve o ST nesta nota (CST 10/30/70, CSOSN 201/202/203): base e valor do ST da nota, pST = alíquota do ST + FCP-ST,
//    ICMS do substituto = ICMS próprio dele (vICMS). Fornecedor do Simples não destaca vICMS: fica em branco para o contador informar.
const r6 = (v) => Math.round((Number(v) + Number.EPSILON) * 1e6) / 1e6;
export function stDaCompra(it) {
  const q = Number(it.qtd), avisos = [], por = (v) => (v == null ? null : r6(v / q)); let st = null, fcp = null, caso = null;
  if (!(q > 0)) return { caso, st, fcp, avisos: ['Quantidade da nota zerada.'] };
  if (it.vBCSTRet != null || it.vICMSSTRet != null) {
    caso = 'retido'; st = { st_bc: por(it.vBCSTRet), st_aliq: it.pST, st_substituto: por(it.vICMSSubstituto), st_valor: por(it.vICMSSTRet) };
    if (it.vBCFCPSTRet != null && it.pFCPSTRet != null && it.vFCPSTRet != null) fcp = { fcp_bc: por(it.vBCFCPSTRet), fcp_aliq: it.pFCPSTRet, fcp_valor: por(it.vFCPSTRet) };
  } else if (it.vBCST != null && it.vICMSST != null) {
    caso = 'substituto'; st = { st_bc: por(it.vBCST), st_aliq: it.pICMSST == null ? null : r6(it.pICMSST + (it.pFCPST || 0)), st_substituto: por(it.vICMS), st_valor: por(it.vICMSST) };
    if (it.vBCFCPST != null && it.pFCPST != null && it.vFCPST != null) fcp = { fcp_bc: por(it.vBCFCPST), fcp_aliq: it.pFCPST, fcp_valor: por(it.vFCPST) };
    avisos.push('O fornecedor reteve o ST nesta nota: confira os valores com o contador.');
  } else return { caso, st, fcp, avisos: ['A nota não traz o ST deste item. Se o produto tem ST, os valores vêm do contador.'] };
  const falta = Object.entries(st).filter(([, v]) => v == null).map(([k]) => ({ st_bc: 'base', st_aliq: 'alíquota', st_substituto: 'ICMS do substituto', st_valor: 'ICMS-ST retido' })[k]);
  if (falta.length) avisos.push(`A nota não traz: ${falta.join(', ')}. Complete com o contador.`);
  return { caso, st, fcp, avisos };
}

// NFS-e Nacional (Focus /v2/nfsen, campos em campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html). d = o que ans_nfse_preparar devolve.
// Uma nota = um código de serviço (cTribNac). Produto do mesmo pedido fica fora (sai na NFC-e/NF-e). O desconto do pedido é dividido como na nota de produto.
// Alíquota: na cidade do padrão nacional o próprio sistema nacional põe a alíquota; o Anshar só manda a do cadastro quando o cliente retém o ISS.
export function montarNfse(d, agora = new Date()) {
  const e = d.emitente || {}, sv = d.servico || {}, ped = d.pedido || {}, todos = d.itens || [], dest = d.destinatario || {}, doc = soDoc(dest.documento);
  if (d.nota?.tipo !== 'nfse') throw new Error('Tipo de nota inválido.');
  if (e.regime !== 'simples') throw new Error('Nesta etapa o Anshar emite nota só para empresa do Simples Nacional.');
  if (!/^\d{7}$/.test(so(e.municipio_ibge))) throw new Error('Falta o código da cidade da empresa no IBGE (Administração, Nota fiscal: emissor).');
  if (!/^\d{6}$/.test(so(sv.codigo))) throw new Error('Falta o código do serviço (tributação nacional). O contador informa.');
  const rat = ratear(todos, ped.desconto), avisos = [];
  let valor = 0;
  todos.forEach((i, n) => { if (i.servico) valor = r2(valor + rat[n].bruto - rat[n].desconto); else avisos.push(`"${i.descricao}" é produto e fica fora da nota de serviço (sai na NFC-e ou NF-e).`); });
  if (!(valor > 0)) throw new Error('A nota de serviço precisa ter valor maior que zero.');
  const comp = /^\d{4}-\d{2}-\d{2}/.test(String(sv.competencia || '')) ? String(sv.competencia).slice(0, 10) : dataSP(agora).slice(0, 10);
  const corpo = { data_emissao: dataSP(agora), data_competencia: comp, codigo_municipio_emissora: Number(so(e.municipio_ibge)), cnpj_prestador: soDoc(e.cnpj),
    codigo_opcao_simples_nacional: e.nfse_simples === '2' ? '2' : '3', regime_especial_tributacao: '0',
    codigo_municipio_prestacao: so(sv.municipio_prestacao || e.municipio_ibge), codigo_tributacao_nacional_iss: so(sv.codigo),
    descricao_servico: String(sv.descricao || 'Prestação de serviço').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').slice(0, 2000), valor_servico: valor,
    tributacao_iss: 1, tipo_retencao_iss: sv.retido ? '2' : '1' };
  if (e.im) corpo.inscricao_municipal_prestador = String(e.im).slice(0, 15);
  if (sv.codigo_municipal) corpo.codigo_tributacao_municipal_iss = String(sv.codigo_municipal).slice(0, 3);
  if (/^\d{9}$/.test(so(sv.nbs))) corpo.codigo_nbs = so(sv.nbs);
  if (sv.retido) {
    if (doc.length !== 14) throw new Error('Só cliente empresa (CNPJ) retém o ISS.');
    if (sv.aliquota == null || sv.aliquota === '') throw new Error('ISS retido pelo cliente precisa da alíquota do cadastro (o contador informa).');
    corpo.percentual_aliquota_relativa_municipio = Number(sv.aliquota);
  }
  if (doc) {
    corpo[doc.length === 14 ? 'cnpj_tomador' : 'cpf_tomador'] = doc;
    if (dest.nome) corpo.razao_social_tomador = String(dest.nome).slice(0, 150);
    if (dest.logradouro) Object.assign(corpo, { logradouro_tomador: String(dest.logradouro).slice(0, 255), numero_tomador: String(dest.numero || 'S/N').slice(0, 60), bairro_tomador: String(dest.bairro || '').slice(0, 60),
      cep_tomador: so(dest.cep), codigo_municipio_tomador: Number(so(dest.municipio_ibge)) });
    if (dest.logradouro && dest.complemento) corpo.complemento_tomador = String(dest.complemento).slice(0, 156);
    if (dest.email) corpo.email_tomador = String(dest.email).slice(0, 80);
    const tel = so(dest.telefone); if (tel.length >= 6 && tel.length <= 20) corpo.telefone_tomador = tel;
  } else avisos.push('Nota sem CPF/CNPJ do cliente: sai sem tomador identificado.');
  return { corpo, valor, avisos };
}

// NFS-e da prefeitura com sistema próprio (Focus /v2/nfse, doc.focusnfe.com.br/reference/emitir_nfse). d = o que ans_nfse_preparar devolve (rota 'nfse').
// Campos: prestador (CNPJ, inscrição municipal, IBGE), tomador (CPF/CNPJ, razão social, endereço), servico (item da lista LC 116, código tributário do município, CNAE, alíquota, ISS retido).
// O que a cidade exige (d.emitente.cidade) vem da consulta ao emissor (GET /v2/municipios/{ibge}). Nada de cálculo de imposto: valor_iss fica de fora (a prefeitura calcula).
export const REGIME_ESPECIAL = { 1: 'Microempresa municipal', 2: 'Estimativa', 3: 'Sociedade de profissionais', 4: 'Cooperativa', 5: 'MEI do Simples Nacional', 6: 'ME ou EPP do Simples Nacional' };
export const NATUREZA_NFSE = { 1: 'Tributação no município', 2: 'Tributação fora do município', 3: 'Isenção', 4: 'Imune', 5: 'Exigibilidade suspensa por decisão judicial', 6: 'Exigibilidade suspensa por processo administrativo' };
export function montarNfseMunicipal(d, agora = new Date()) {
  const e = d.emitente || {}, sv = d.servico || {}, ped = d.pedido || {}, todos = d.itens || [], dest = d.destinatario || {}, doc = soDoc(dest.documento), cid = e.cidade || {};
  const pref = cid.nome ? `A prefeitura de ${cid.nome}` : 'A sua prefeitura';
  if (d.nota?.tipo !== 'nfse') throw new Error('Tipo de nota inválido.');
  if (e.regime !== 'simples') throw new Error('Nesta etapa o Anshar emite nota só para empresa do Simples Nacional.');
  if (!/^\d{7}$/.test(so(e.municipio_ibge))) throw new Error('Falta o código da cidade da empresa no IBGE (Administração, Nota fiscal: emissor).');
  if (!so(e.im)) throw new Error('A NFS-e da prefeitura pede a inscrição municipal da empresa (Administração, Nota fiscal: emissor).');
  const item = String(sv.item_lista || '').trim();
  if (!/^[0-9A-Za-z.-]{1,10}$/.test(item)) throw new Error('Falta o item da lista de serviços (LC 116) do serviço. O contador informa.');
  if (cid.exige_codigo_tributario === true && !sv.codigo_tributario) throw new Error(`${pref} exige o código tributário do município. O contador informa.`);
  if (cid.exige_cnae === true && !/^\d{7}$/.test(so(sv.cnae))) throw new Error(`${pref} exige o CNAE do serviço (7 números). O contador informa.`);
  const rat = ratear(todos, ped.desconto), avisos = [];
  let valor = 0;
  todos.forEach((i, n) => { if (i.servico) valor = r2(valor + rat[n].bruto - rat[n].desconto); else avisos.push(`"${i.descricao}" é produto e fica fora da nota de serviço (sai na NFC-e ou NF-e).`); });
  if (!(valor > 0)) throw new Error('A nota de serviço precisa ter valor maior que zero.');
  const reg = /^[1-6]$/.test(String(e.regime_especial || '')) ? String(e.regime_especial) : e.nfse_simples === '2' ? '5' : '6';
  const servico = { valor_servicos: valor, iss_retido: !!sv.retido, item_lista_servico: item,
    discriminacao: String(sv.descricao || 'Prestação de serviço').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').slice(0, 2000), codigo_municipio: so(sv.municipio_prestacao || e.municipio_ibge) };
  if (sv.codigo_tributario) servico.codigo_tributario_municipio = String(sv.codigo_tributario).slice(0, 20);
  if (/^\d{7}$/.test(so(sv.cnae))) servico.codigo_cnae = so(sv.cnae);
  if (sv.aliquota != null && sv.aliquota !== '') servico.aliquota = Number(sv.aliquota);
  if (sv.retido) {
    if (doc.length !== 14) throw new Error('Só cliente empresa (CNPJ) retém o ISS.');
    if (sv.aliquota == null || sv.aliquota === '') throw new Error('ISS retido pelo cliente precisa da alíquota do cadastro (o contador informa).');
  }
  const corpo = { data_emissao: dataSP(agora), natureza_operacao: /^[1-6]$/.test(String(e.natureza || '')) ? String(e.natureza) : '1', regime_especial_tributacao: reg,
    optante_simples_nacional: true, incentivador_cultural: false,
    prestador: { cnpj: soDoc(e.cnpj), inscricao_municipal: so(e.im), codigo_municipio: so(e.municipio_ibge) }, tomador: {}, servico };
  if (doc) {
    const t = corpo.tomador; t[doc.length === 14 ? 'cnpj' : 'cpf'] = doc;
    if (dest.nome) t.razao_social = String(dest.nome).slice(0, 115);
    if (dest.email) t.email = String(dest.email).slice(0, 80);
    const tel = so(dest.telefone); if (tel.length >= 10 && tel.length <= 11) t.telefone = tel;
    if (dest.logradouro) {
      t.endereco = { logradouro: String(dest.logradouro).slice(0, 125), numero: String(dest.numero || 'S/N').slice(0, 10), bairro: String(dest.bairro || '').slice(0, 60), codigo_municipio: so(dest.municipio_ibge), cep: so(dest.cep) };
      if (dest.complemento) t.endereco.complemento = String(dest.complemento).slice(0, 60);
      if (/^[A-Z]{2}$/.test(String(dest.uf || ''))) t.endereco.uf = dest.uf;
    } else if (cid.exige_endereco === true) throw new Error(`${pref} exige o endereço do cliente na nota de serviço.`);
  } else {
    if (cid.exige_documento === true) throw new Error(`${pref} exige o CPF ou CNPJ do cliente na nota de serviço.`);
    if (dest.nome) corpo.tomador.razao_social = String(dest.nome).slice(0, 115);
    avisos.push('Nota sem CPF/CNPJ do cliente: algumas prefeituras recusam. Se recusar, emita de novo com o documento.');
  }
  return { corpo, valor, avisos };
}

// o que a cidade exige, no formato que o banco guarda (ans_fiscal_cidade_salvar). j = resposta do Focus em GET /v2/municipios/{ibge}
export function cidadeFocus(j) {
  const b = (v) => (typeof v === 'boolean' ? v : null);
  return { codigo: so(j?.codigo_municipio), nome: j?.nome_municipio || null, uf: j?.sigla_uf || null, habilitada: b(j?.nfse_habilitada), status: j?.status_nfse || null, provedor: j?.provedor_nfse || null,
    certificado: b(j?.requer_certificado_nfse), homologacao: b(j?.possui_ambiente_homologacao_nfse), cancelamento: b(j?.possui_cancelamento_nfse),
    exige_endereco: b(j?.endereco_obrigatorio_nfse), exige_documento: b(j?.cpf_cnpj_obrigatorio_nfse), exige_cnae: b(j?.codigo_cnae_obrigatorio_nfse),
    exige_item_lista: b(j?.item_lista_servico_obrigatorio_nfse), exige_codigo_tributario: b(j?.codigo_tributario_municipio_obrigatorio_nfse), previsao: j?.data_previsao_reimplementacao_nfse || null };
}

// ============================================================ camada de provedor: cada emissor sabe emitir, consultar, cancelar e entregar o arquivo do mês.
// Todos devolvem o mesmo formato: { situacao: pendente|autorizada|rejeitada|cancelada, numero, serie, chave, protocolo, motivo, xml_url, danfe_url, xml_cancelamento_url } ou { erro }.
// http(url, { method, headers, body }) -> { status, json }. Trocar de emissor = escrever outro objeto aqui com as mesmas quatro funções.
export const httpPadrao = async (url, o) => { const r = await fetch(url, o); let json = null; try { json = await r.json(); } catch { json = null; } return { status: r.status, json }; };

const FOCUS = { producao: 'https://api.focusnfe.com.br', homologacao: 'https://homologacao.focusnfe.com.br' };
const ROTA = { nfce: 'nfce', nfe: 'nfe', nfse: 'nfsen' }; // NFS-e sem rota gravada = NFS-e Nacional (padrão nacional)
// NFS-e: r = rota gravada na nota ('nfsen' padrão nacional, 'nfse' sistema próprio da prefeitura)
const rota = (t, r) => { if (!ROTA[t]) throw new Error('Tipo de nota inválido.'); return t === 'nfse' && r === 'nfse' ? 'nfse' : ROTA[t]; };
const focusAuth = (token) => ({ Authorization: 'Basic ' + btoa(`${token}:`), 'Content-Type': 'application/json' });
const SIT_FOCUS = { autorizado: 'autorizada', cancelado: 'cancelada', erro_autorizacao: 'rejeitada', denegado: 'rejeitada', negado: 'rejeitada', processando_autorizacao: 'pendente' };
// chave da NFS-e Nacional (50 números): vem no link da consulta pública (chave=...) ou no nome do XML
const chaveNfe = (j) => { const m = /\d{6}[0-9A-Z]{12}\d{26}$/.exec(String(j?.chave_nfe || '').toUpperCase().replace(/[^0-9A-Z]/g, '')); return m ? m[0] : ''; }; // 44 posições: o CNPJ de quem emite vai dentro e pode ter letra
const chaveNfse = (j) => { const m = /chave=(\d{9}[0-9A-Z]{12}\d{29})/.exec(j?.url || '') || /(\d{9}[0-9A-Z]{12}\d{29})/.exec(j?.caminho_xml_nota_fiscal || ''); return m ? m[1] : null; };
const motivoFocus = (j) => { const e = (j?.erros || []).map((x) => x.mensagem).filter(Boolean); const s = j?.mensagem_sefaz ? `${j.status_sefaz ? j.status_sefaz + ': ' : ''}${j.mensagem_sefaz}` : ''; return [s, j?.mensagem, ...e].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · ').slice(0, 2000); };
function normFocus(st, j, amb) {
  const host = FOCUS[amb], url = (c) => (c ? (/^https:\/\//.test(c) ? c : host + (c.startsWith('/') ? c : '/' + c)) : null);
  if (st === 401 || st === 403) return { situacao: 'rejeitada', motivo: 'O emissor não aceitou o token (permissão negada). Confira o token em Administração, Nota fiscal.' };
  if (st === 404) return { situacao: 'rejeitada', motivo: 'A nota não chegou ao emissor. Pode emitir de novo.' };
  if (st >= 400 && !j?.status) return { situacao: 'rejeitada', motivo: motivoFocus(j) || `O emissor recusou (código ${st}).` };
  const situacao = SIT_FOCUS[j?.status] || (st >= 400 ? 'rejeitada' : 'pendente');
  const r = { situacao, numero: j?.numero ? Number(j.numero) : null, serie: j?.serie ? Number(j.serie) : null, chave: chaveNfe(j) || chaveNfse(j), protocolo: j?.protocolo || j?.numero_protocolo || null,
    motivo: situacao === 'autorizada' ? null : motivoFocus(j) || (situacao === 'pendente' ? 'O emissor recebeu e está esperando a SEFAZ (na NFS-e, o sistema nacional ou a prefeitura). Toque em "Atualizar situação" daqui a pouco.' : ''),
    xml_url: url(j?.caminho_xml_nota_fiscal), danfe_url: url(j?.caminho_danfe || j?.url_danfse), xml_cancelamento_url: url(j?.caminho_xml_cancelamento) };
  if (j?.codigo_verificacao) r.codigo_verificacao = String(j.codigo_verificacao).slice(0, 60);
  if (/^https:\/\/[^\s"'<>]+$/.test(j?.url || '')) r.url = j.url; // consulta pública da NFS-e
  // NFC-e em contingência: a SEFAZ não respondeu e o emissor gerou a nota no servidor dele (doc.focusnfe.com.br/docs/nfce-mecanismo-de-contingencia-offline). Ele transmite sozinho depois.
  if (j?.contingencia_offline === true || j?.forma_emissao === 'offline') { r.contingencia = true; r.contingencia_efetivada = j?.contingencia_offline_efetivada === true; }
  return r;
}

export const PROVEDORES = {
  // Focus NFe (doc.focusnfe.com.br): HTTP Basic com o token da empresa como usuário. NFC-e responde na hora; NF-e costuma responder "processando" e depois consulta.
  focus: {
    nome: 'Focus NFe',
    async emitir({ ambiente, token, tipo, rota: ro, ref, corpo }, http = httpPadrao) { const r = await http(`${FOCUS[ambiente]}/v2/${rota(tipo, ro)}?ref=${encodeURIComponent(ref)}`, { method: 'POST', headers: focusAuth(token), body: JSON.stringify(corpo) }); return normFocus(r.status, r.json, ambiente); },
    async consultar({ ambiente, token, tipo, rota: ro, ref }, http = httpPadrao) { const r = await http(`${FOCUS[ambiente]}/v2/${rota(tipo, ro)}/${encodeURIComponent(ref)}`, { method: 'GET', headers: focusAuth(token) }); return normFocus(r.status, r.json, ambiente); },
    async cancelar({ ambiente, token, tipo, rota: ro, ref, justificativa }, http = httpPadrao) {
      const r = await http(`${FOCUS[ambiente]}/v2/${rota(tipo, ro)}/${encodeURIComponent(ref)}`, { method: 'DELETE', headers: focusAuth(token), body: JSON.stringify({ justificativa }) }), j = r.json || {};
      if (j.status === 'cancelado') return normFocus(r.status, j, ambiente);
      return { erro: `O emissor não cancelou: ${motivoFocus(j) || `código ${r.status}`}. ${tipo === 'nfse' ? `A NFS-e tem prazo de cancelamento definido pela prefeitura; depois dele, fale com o contador.${ro === 'nfse' ? ' Algumas prefeituras não aceitam cancelar pelo emissor: aí o cancelamento é no portal da prefeitura.' : ''}` : 'NFC-e só cancela até 30 minutos depois; NF-e até 24 horas.'}` };
    },
    // o que a prefeitura exige para a NFS-e (certificado, homologação, cancelamento, campos obrigatórios). GET /v2/municipios/{ibge}
    async cidade({ ambiente, token, codigo }, http = httpPadrao) {
      const r = await http(`${FOCUS[ambiente]}/v2/municipios/${so(codigo)}`, { method: 'GET', headers: focusAuth(token) });
      if (r.status === 401 || r.status === 403) return { erro: 'O emissor não aceitou o token (permissão negada). Confira o token em Administração, Nota fiscal.' };
      if (r.status === 404) return { erro: 'O emissor não achou esta cidade. Confira o código no IBGE (7 números).' };
      if (r.status >= 400 || !r.json) return { erro: `O emissor não respondeu sobre a cidade: ${motivoFocus(r.json) || `código ${r.status}`}.` };
      return cidadeFocus(r.json);
    },
    // arquivo do mês: o emissor junta todos os XMLs do mês num ZIP (fica pronto a partir do dia 2 do mês seguinte)
    async arquivo({ ambiente, token, cnpj, mes }, http = httpPadrao) {
      const r = await http(`${FOCUS[ambiente]}/v2/backups/${soDoc(cnpj)}.json`, { method: 'GET', headers: focusAuth(token) });
      if (r.status >= 400) return { erro: `O emissor não entregou o arquivo: ${motivoFocus(r.json) || `código ${r.status}`}.` };
      const l = Array.isArray(r.json) ? r.json : r.json?.backups || [], x = l.find((b) => String(b.mes) === mes.replace('-', ''));
      return x ? { zip_xml: x.xmls || null, zip_danfe: x.danfes || null } : { aviso: 'O emissor ainda não fechou o arquivo deste mês. Ele fica pronto a partir do dia 2 do mês seguinte.' };
    },
  },
  // emissor de mentira, sem rede: demonstração e testes. Nunca é usado na função publicada.
  falso: {
    nome: 'Simulação (sem rede)', notas: new Map(), seq: 100,
    async emitir({ tipo, ref, corpo }) {
      if (tipo === 'nfse' && corpo.prestador) { // NFS-e da prefeitura simulada: número, código de verificação; sem chave (o sistema da prefeitura não tem chave de 50)
        if (/^0+[.]?0*$/.test(corpo.servico.item_lista_servico)) return this.guarda(ref, { situacao: 'rejeitada', motivo: 'Item da lista de serviço inexistente na prefeitura (simulação)' });
        return this.guarda(ref, { situacao: 'autorizada', numero: ++this.seq, serie: null, chave: null, codigo_verificacao: ref.slice(0, 8).toUpperCase(), protocolo: null, motivo: null });
      }
      if (tipo === 'nfse') { // NFS-e Nacional simulada: chave de 50 números, código de verificação e link da consulta pública
        if (/^0{4}/.test(corpo.codigo_tributacao_nacional_iss)) return this.guarda(ref, { situacao: 'rejeitada', motivo: 'E0310: Código de tributação nacional inexistente (simulação)' });
        const numero = ++this.seq, chave = `${corpo.codigo_municipio_emissora}2${corpo.cnpj_prestador}${String(numero).padStart(13, '0')}${ref.replace(/\D/g, '').padEnd(15, '3').slice(0, 15)}`.slice(0, 50).padEnd(50, '0');
        return this.guarda(ref, { situacao: 'autorizada', numero, serie: null, chave, codigo_verificacao: ref.slice(0, 8).toUpperCase(), url: `https://www.nfse.gov.br/consultapublica/?tpc=1&chave=${chave}`, protocolo: null, motivo: null });
      }
      const ncm = corpo.items.find((i) => /^0{4}/.test(i.codigo_ncm)); if (ncm) return this.guarda(ref, { situacao: 'rejeitada', motivo: '778: Informado NCM inexistente (simulação)' });
      const uf = { RO: 11, AC: 12, AM: 13, RR: 14, PA: 15, AP: 16, TO: 17, MA: 21, PI: 22, CE: 23, RN: 24, PB: 25, PE: 26, AL: 27, SE: 28, BA: 29, MG: 31, ES: 32, RJ: 33, SP: 35, PR: 41, SC: 42, RS: 43, MS: 50, MT: 51, GO: 52, DF: 53 };
      const numero = ++this.seq, serie = 1, aamm = corpo.data_emissao.slice(2, 4) + corpo.data_emissao.slice(5, 7), mod = tipo === 'nfce' ? '65' : '55';
      const base = `${uf.SP}${aamm}${corpo.cnpj_emitente}${mod}${String(serie).padStart(3, '0')}${String(numero).padStart(9, '0')}1${ref.replace(/\D/g, '').padEnd(8, '7').slice(0, 8)}`;
      return this.guarda(ref, { situacao: 'autorizada', numero, serie, chave: base + String(base.split('').reduce((a, c) => a + c.charCodeAt(0) - 48, 0) % 10), protocolo: `1${Date.now()}`.slice(0, 15), motivo: null });
    },
    guarda(ref, r) { this.notas.set(ref, r); return r; },
    async consultar({ ref }) { return this.notas.get(ref) || { situacao: 'rejeitada', motivo: 'A nota não chegou ao emissor. Pode emitir de novo.' }; },
    async cancelar({ ref }) { const n = this.notas.get(ref); if (!n || n.situacao !== 'autorizada') return { erro: 'O emissor não cancelou: a nota não está autorizada.' }; return this.guarda(ref, { ...n, situacao: 'cancelada' }); },
    // cidade simulada: na demonstração não há consulta ao emissor (o resultado vem marcado como simulação)
    async cidade({ codigo }) { return { codigo: so(codigo), nome: 'Cidade de exemplo', uf: null, habilitada: true, status: 'ativo', provedor: 'Simulação', certificado: true, homologacao: true, cancelamento: true,
      exige_endereco: true, exige_documento: false, exige_cnae: false, exige_item_lista: true, exige_codigo_tributario: true, previsao: null, simulada: true }; },
    async arquivo() { return { aviso: 'Na demonstração não existe arquivo do emissor. Com a conta ligada, o ZIP com os XMLs do mês vem do emissor da empresa.' }; },
  },
};

// ============================================================ o fluxo. deps = { usuario(nome, args), servico(nome, args), provedor(nome), http }
// usuario: chama as funções do banco COMO a pessoa logada (o banco confere membro, cargo e permissão).
// servico: chama com a chave de serviço (lê o token e grava a resposta do emissor). Só existe dentro da função (ou na demonstração, que é local).
export async function executar(p, deps) {
  const prov = (n) => { const x = deps.provedor(n); if (!x) throw new Error('Emissor não suportado.'); return x; };
  const token = async (espaco, ambiente) => { const s = await deps.servico('fiscal_segredo', { p_espaco: espaco, p_ambiente: ambiente }); if (!s?.token) throw new Error('Falta o token do emissor. Quem cola é o administrador, em Administração, Nota fiscal.'); return s.token; };
  const grava = (id, r) => deps.servico('nota_resultado', { p_nota: id, p: r });
  if (p?.acao === 'emitir') {
    const nfse = p.tipo === 'nfse';
    const d = nfse ? await deps.usuario('nfse_preparar', { p_pedido: p.pedido_id || null, p_lancamento: p.lancamento_id || null, p_dest: p.destinatario || {} })
      : await deps.usuario('nota_preparar', { p_pedido: p.pedido_id, p_tipo: p.tipo, p_dest: p.destinatario || {} }), n = d.nota;
    const montar = !nfse ? montarFocus : n.rota === 'nfse' ? montarNfseMunicipal : montarNfse;
    let m; try { m = montar(d, deps.agora?.() || new Date()); } catch (e) { return grava(n.id, { situacao: 'rejeitada', motivo: e.message }); }
    let r; try { r = await prov(n.provedor).emitir({ ambiente: n.ambiente, token: await token(n.espaco, n.ambiente), tipo: n.tipo, rota: n.rota, ref: n.ref, corpo: m.corpo }, deps.http); }
    catch (e) { r = /token/.test(e.message) ? { situacao: 'rejeitada', motivo: e.message } : { situacao: 'pendente', motivo: 'Sem resposta do emissor agora. Toque em "Atualizar situação" daqui a pouco.' }; }
    return { ...(await grava(n.id, { ...r, valor: m.valor, enviado: m.corpo })), avisos: m.avisos };
  }
  if (p?.acao === 'consultar') {
    const a = await deps.usuario('nota_acesso', { p_nota: p.nota_id, p_acao: 'consultar' });
    const r = await prov(a.provedor).consultar({ ambiente: a.ambiente, token: await token(a.espaco, a.ambiente), tipo: a.tipo, rota: a.rota, ref: a.ref }, deps.http);
    return grava(a.id, a.situacao === 'cancelada' ? { situacao: 'cancelada' } : r);
  }
  if (p?.acao === 'cancelar') {
    const a = await deps.usuario('nota_acesso', { p_nota: p.nota_id, p_acao: 'cancelar', p_motivo: p.motivo });
    const r = await prov(a.provedor).cancelar({ ambiente: a.ambiente, token: await token(a.espaco, a.ambiente), tipo: a.tipo, rota: a.rota, ref: a.ref, justificativa: a.motivo }, deps.http);
    if (r.erro) throw new Error(r.erro);
    return grava(a.id, { ...r, situacao: 'cancelada', cancel_motivo: a.motivo });
  }
  // lote do fim do mês: emite a NFS-e das mensalidades de contrato que ainda não têm nota (no máximo "limite" por chamada; a tela chama de novo até acabar)
  if (p?.acao === 'lote_nfse') {
    const l = await deps.usuario('nfse_mes', { p_espaco: p.espaco, p_mes: p.mes }), pula = new Set(p.pular || []), lim = Math.min(Math.max(Number(p.limite) || 10, 1), 25);
    const fila = l.linhas.filter((x) => !x.nota && !pula.has(x.id)), feitas = [];
    for (const x of fila.slice(0, lim)) {
      try { const n = await executar({ acao: 'emitir', tipo: 'nfse', lancamento_id: x.id }, deps); feitas.push({ id: x.id, situacao: n.situacao, numero: n.numero || null, motivo: n.motivo || null }); }
      catch (e) { feitas.push({ id: x.id, situacao: 'erro', motivo: String(e?.message || e) }); }
    }
    return { feitas, restam: Math.max(fila.length - lim, 0) };
  }
  // o que a prefeitura da empresa exige (só o administrador): consulta o emissor e guarda na configuração
  if (p?.acao === 'cidade') {
    const est = await deps.usuario('fiscal_estado', { p_espaco: p.espaco });
    if (!est.pode?.config) throw new Error('Só o administrador consulta a cidade no emissor.');
    if (!/^\d{7}$/.test(so(est.municipio_ibge))) throw new Error('Salve primeiro o código da cidade da empresa no IBGE.');
    const c = await prov(est.provedor).cidade({ ambiente: est.ambiente, token: await token(p.espaco, est.ambiente), codigo: est.municipio_ibge }, deps.http);
    if (c.erro) throw new Error(c.erro);
    return deps.usuario('fiscal_cidade_salvar', { p_espaco: p.espaco, p: c });
  }
  if (p?.acao === 'arquivo') {
    const m = await deps.usuario('fiscal_mes', { p_espaco: p.espaco, p_mes: p.mes }), est = await deps.usuario('fiscal_estado', { p_espaco: p.espaco });
    if (!m.cnpj || !est.ligado) return { ...m, aviso: 'Ligue o emissor da empresa para baixar o arquivo dele.' };
    const z = await prov(est.provedor).arquivo({ ambiente: est.ambiente, token: await token(p.espaco, est.ambiente), cnpj: m.cnpj, mes: p.mes }, deps.http);
    return { ...m, ...z };
  }
  throw new Error('Ação inválida.');
}
