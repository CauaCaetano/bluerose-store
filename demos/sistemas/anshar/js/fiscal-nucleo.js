// Anshar · núcleo da nota fiscal: monta o JSON do emissor a partir da venda, fala com o emissor (camada de provedor) e decide o que gravar.
// O MESMO arquivo roda em dois lugares: na função anshar-fiscal (Deno, Supabase) e na demonstração (navegador, cópia em app/js/fiscal-nucleo.js).
// Mantenha as duas cópias iguais (o teste testes/novo-fiscal.test.mjs confere). Sem import: só JavaScript puro, fetch e btoa.
// Regra da casa: a empresa liga a conta de emissor DELA; o token chega aqui só dentro da função (service_role) e nunca volta para o navegador.
// Só Simples Nacional nesta etapa. O Anshar não calcula imposto: manda o NCM, o CFOP e o CSOSN que o contador passou, e o emissor confere com a SEFAZ.

export const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const so = (t) => String(t ?? '').replace(/\D/g, '');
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
export function montarFocus(d, agora = new Date()) {
  const tipo = d.nota.tipo, homolog = d.nota.ambiente === 'homologacao', e = d.emitente, ped = d.pedido, todos = d.itens || [];
  if (!['nfce', 'nfe'].includes(tipo)) throw new Error('Tipo de nota inválido.');
  if (e.regime !== 'simples') throw new Error('Nesta etapa o Anshar emite nota só para empresa do Simples Nacional.');
  const rat = ratear(todos, ped.desconto), avisos = [], items = [];
  todos.forEach((i, n) => {
    if (i.servico) { avisos.push(`"${i.descricao}" é serviço e fica fora desta nota.`); return; }
    if (!i.ncm || !i.cfop || !i.csosn) throw new Error(`Faltam os dados fiscais de "${i.descricao}".`);
    const q = Number(i.qtd), un = String(i.unidade || 'UN').toUpperCase(), gt = so(i.gtin) || 'SEM GTIN', vu = Number(i.preco);
    const x = { numero_item: items.length + 1, codigo_produto: String(i.codigo || i.item_id || n + 1).slice(0, 60), descricao: String(i.descricao).slice(0, 120), codigo_ncm: i.ncm, cfop: i.cfop,
      unidade_comercial: un, quantidade_comercial: q, valor_unitario_comercial: vu, valor_bruto: rat[n].bruto, unidade_tributavel: un, quantidade_tributavel: q, valor_unitario_tributavel: vu,
      codigo_barras_comercial: gt, codigo_barras_tributavel: gt, icms_origem: Number(i.origem || 0), icms_situacao_tributaria: i.csosn };
    if (rat[n].desconto > 0) x.valor_desconto = rat[n].desconto;
    if (i.cest) x.cest = i.cest;
    if (tipo === 'nfe') { x.pis_situacao_tributaria = e.pis_cofins || '49'; x.cofins_situacao_tributaria = e.pis_cofins || '49'; }
    items.push(x);
  });
  if (!items.length) throw new Error('Esta venda só tem serviço. A nota de serviço (NFS-e) ainda não sai pelo Anshar.');
  const valor = r2(items.reduce((a, x) => a + x.valor_bruto - (x.valor_desconto || 0), 0));
  if (!(valor > 0)) throw new Error('A nota precisa ter valor maior que zero.');
  if (homolog) items[0].descricao = tipo === 'nfce' ? HOMOLOG_TXT.nfce : items[0].descricao; // a SEFAZ exige este texto no 1º item da NFC-e de teste
  const dest = d.destinatario || {}, doc = so(dest.documento);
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

// ============================================================ camada de provedor: cada emissor sabe emitir, consultar, cancelar e entregar o arquivo do mês.
// Todos devolvem o mesmo formato: { situacao: pendente|autorizada|rejeitada|cancelada, numero, serie, chave, protocolo, motivo, xml_url, danfe_url, xml_cancelamento_url } ou { erro }.
// http(url, { method, headers, body }) -> { status, json }. Trocar de emissor = escrever outro objeto aqui com as mesmas quatro funções.
export const httpPadrao = async (url, o) => { const r = await fetch(url, o); let json = null; try { json = await r.json(); } catch { json = null; } return { status: r.status, json }; };

const FOCUS = { producao: 'https://api.focusnfe.com.br', homologacao: 'https://homologacao.focusnfe.com.br' };
const focusAuth = (token) => ({ Authorization: 'Basic ' + btoa(`${token}:`), 'Content-Type': 'application/json' });
const SIT_FOCUS = { autorizado: 'autorizada', cancelado: 'cancelada', erro_autorizacao: 'rejeitada', denegado: 'rejeitada', processando_autorizacao: 'pendente' };
const motivoFocus = (j) => { const e = (j?.erros || []).map((x) => x.mensagem).filter(Boolean); const s = j?.mensagem_sefaz ? `${j.status_sefaz ? j.status_sefaz + ': ' : ''}${j.mensagem_sefaz}` : ''; return [s, j?.mensagem, ...e].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · ').slice(0, 2000); };
function normFocus(st, j, amb) {
  const host = FOCUS[amb], url = (c) => (c ? (/^https:\/\//.test(c) ? c : host + (c.startsWith('/') ? c : '/' + c)) : null);
  if (st === 401 || st === 403) return { situacao: 'rejeitada', motivo: 'O emissor não aceitou o token (permissão negada). Confira o token em Administração, Nota fiscal.' };
  if (st === 404) return { situacao: 'rejeitada', motivo: 'A nota não chegou ao emissor. Pode emitir de novo.' };
  if (st >= 400 && !j?.status) return { situacao: 'rejeitada', motivo: motivoFocus(j) || `O emissor recusou (código ${st}).` };
  const situacao = SIT_FOCUS[j?.status] || (st >= 400 ? 'rejeitada' : 'pendente');
  return { situacao, numero: j?.numero ? Number(j.numero) : null, serie: j?.serie ? Number(j.serie) : null, chave: so(j?.chave_nfe) || null, protocolo: j?.protocolo || j?.numero_protocolo || null,
    motivo: situacao === 'autorizada' ? null : motivoFocus(j) || (situacao === 'pendente' ? 'O emissor recebeu e está esperando a SEFAZ. Toque em "Atualizar situação" daqui a pouco.' : ''),
    xml_url: url(j?.caminho_xml_nota_fiscal), danfe_url: url(j?.caminho_danfe), xml_cancelamento_url: url(j?.caminho_xml_cancelamento) };
}

export const PROVEDORES = {
  // Focus NFe (doc.focusnfe.com.br): HTTP Basic com o token da empresa como usuário. NFC-e responde na hora; NF-e costuma responder "processando" e depois consulta.
  focus: {
    nome: 'Focus NFe',
    async emitir({ ambiente, token, tipo, ref, corpo }, http = httpPadrao) { const r = await http(`${FOCUS[ambiente]}/v2/${tipo}?ref=${encodeURIComponent(ref)}`, { method: 'POST', headers: focusAuth(token), body: JSON.stringify(corpo) }); return normFocus(r.status, r.json, ambiente); },
    async consultar({ ambiente, token, tipo, ref }, http = httpPadrao) { const r = await http(`${FOCUS[ambiente]}/v2/${tipo}/${encodeURIComponent(ref)}`, { method: 'GET', headers: focusAuth(token) }); return normFocus(r.status, r.json, ambiente); },
    async cancelar({ ambiente, token, tipo, ref, justificativa }, http = httpPadrao) {
      const r = await http(`${FOCUS[ambiente]}/v2/${tipo}/${encodeURIComponent(ref)}`, { method: 'DELETE', headers: focusAuth(token), body: JSON.stringify({ justificativa }) }), j = r.json || {};
      if (j.status === 'cancelado') return normFocus(r.status, j, ambiente);
      return { erro: `O emissor não cancelou: ${motivoFocus(j) || `código ${r.status}`}. NFC-e só cancela até 30 minutos depois; NF-e até 24 horas.` };
    },
    // arquivo do mês: o emissor junta todos os XMLs do mês num ZIP (fica pronto a partir do dia 2 do mês seguinte)
    async arquivo({ ambiente, token, cnpj, mes }, http = httpPadrao) {
      const r = await http(`${FOCUS[ambiente]}/v2/backups/${so(cnpj)}.json`, { method: 'GET', headers: focusAuth(token) });
      if (r.status >= 400) return { erro: `O emissor não entregou o arquivo: ${motivoFocus(r.json) || `código ${r.status}`}.` };
      const l = Array.isArray(r.json) ? r.json : r.json?.backups || [], x = l.find((b) => String(b.mes) === mes.replace('-', ''));
      return x ? { zip_xml: x.xmls || null, zip_danfe: x.danfes || null } : { aviso: 'O emissor ainda não fechou o arquivo deste mês. Ele fica pronto a partir do dia 2 do mês seguinte.' };
    },
  },
  // emissor de mentira, sem rede: demonstração e testes. Nunca é usado na função publicada.
  falso: {
    nome: 'Simulação (sem rede)', notas: new Map(), seq: 100,
    async emitir({ tipo, ref, corpo }) {
      const ncm = corpo.items.find((i) => /^0{4}/.test(i.codigo_ncm)); if (ncm) return this.guarda(ref, { situacao: 'rejeitada', motivo: '778: Informado NCM inexistente (simulação)' });
      const uf = { RO: 11, AC: 12, AM: 13, RR: 14, PA: 15, AP: 16, TO: 17, MA: 21, PI: 22, CE: 23, RN: 24, PB: 25, PE: 26, AL: 27, SE: 28, BA: 29, MG: 31, ES: 32, RJ: 33, SP: 35, PR: 41, SC: 42, RS: 43, MS: 50, MT: 51, GO: 52, DF: 53 };
      const numero = ++this.seq, serie = 1, aamm = corpo.data_emissao.slice(2, 4) + corpo.data_emissao.slice(5, 7), mod = tipo === 'nfce' ? '65' : '55';
      const base = `${uf.SP}${aamm}${corpo.cnpj_emitente}${mod}${String(serie).padStart(3, '0')}${String(numero).padStart(9, '0')}1${ref.replace(/\D/g, '').padEnd(8, '7').slice(0, 8)}`;
      return this.guarda(ref, { situacao: 'autorizada', numero, serie, chave: base + String(base.split('').reduce((a, c) => a + Number(c), 0) % 10), protocolo: `1${Date.now()}`.slice(0, 15), motivo: null });
    },
    guarda(ref, r) { this.notas.set(ref, r); return r; },
    async consultar({ ref }) { return this.notas.get(ref) || { situacao: 'rejeitada', motivo: 'A nota não chegou ao emissor. Pode emitir de novo.' }; },
    async cancelar({ ref }) { const n = this.notas.get(ref); if (!n || n.situacao !== 'autorizada') return { erro: 'O emissor não cancelou: a nota não está autorizada.' }; return this.guarda(ref, { ...n, situacao: 'cancelada' }); },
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
    const d = await deps.usuario('nota_preparar', { p_pedido: p.pedido_id, p_tipo: p.tipo, p_dest: p.destinatario || {} }), n = d.nota;
    let m; try { m = montarFocus(d, deps.agora?.() || new Date()); } catch (e) { return grava(n.id, { situacao: 'rejeitada', motivo: e.message }); }
    let r; try { r = await prov(n.provedor).emitir({ ambiente: n.ambiente, token: await token(n.espaco, n.ambiente), tipo: n.tipo, ref: n.ref, corpo: m.corpo }, deps.http); }
    catch (e) { r = /token/.test(e.message) ? { situacao: 'rejeitada', motivo: e.message } : { situacao: 'pendente', motivo: 'Sem resposta do emissor agora. Toque em "Atualizar situação" daqui a pouco.' }; }
    return { ...(await grava(n.id, { ...r, valor: m.valor, enviado: m.corpo })), avisos: m.avisos };
  }
  if (p?.acao === 'consultar') {
    const a = await deps.usuario('nota_acesso', { p_nota: p.nota_id, p_acao: 'consultar' });
    const r = await prov(a.provedor).consultar({ ambiente: a.ambiente, token: await token(a.espaco, a.ambiente), tipo: a.tipo, ref: a.ref }, deps.http);
    return grava(a.id, a.situacao === 'cancelada' ? { situacao: 'cancelada' } : r);
  }
  if (p?.acao === 'cancelar') {
    const a = await deps.usuario('nota_acesso', { p_nota: p.nota_id, p_acao: 'cancelar', p_motivo: p.motivo });
    const r = await prov(a.provedor).cancelar({ ambiente: a.ambiente, token: await token(a.espaco, a.ambiente), tipo: a.tipo, ref: a.ref, justificativa: a.motivo }, deps.http);
    if (r.erro) throw new Error(r.erro);
    return grava(a.id, { ...r, situacao: 'cancelada', cancel_motivo: a.motivo });
  }
  if (p?.acao === 'arquivo') {
    const m = await deps.usuario('fiscal_mes', { p_espaco: p.espaco, p_mes: p.mes }), est = await deps.usuario('fiscal_estado', { p_espaco: p.espaco });
    if (!m.cnpj || !est.ligado) return { ...m, aviso: 'Ligue o emissor da empresa para baixar o arquivo dele.' };
    const z = await prov(est.provedor).arquivo({ ambiente: est.ambiente, token: await token(p.espaco, est.ambiente), cnpj: m.cnpj, mes: p.mes }, deps.http);
    return { ...m, ...z };
  }
  throw new Error('Ação inválida.');
}
