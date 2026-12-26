// Anshar · núcleo do boleto com Pix: fala com o provedor de cobrança DA EMPRESA (camada de provedor trocável) e decide o que gravar.
// O MESMO arquivo roda em dois lugares: na função anshar-boleto (Deno, Supabase) e na demonstração (navegador, cópia em app/js/boleto-nucleo.js).
// Mantenha as duas cópias iguais (o teste testes/novo-boleto.test.mjs confere). Sem import: só JavaScript puro e fetch.
// Regra da casa: a empresa abre a conta DELA no provedor; a chave da API chega aqui só dentro da função (service_role) e nunca volta para o navegador.
// Aviso de pagamento (webhook): confere o token do aviso E pergunta de novo ao provedor. O corpo do aviso nunca é aceito sozinho.

const so = (t) => String(t ?? '').replace(/\D/g, '');
const soDoc = (t) => { const l = String(t ?? '').toUpperCase().replace(/[^0-9A-Z]/g, ''); return /[A-Z]/.test(l) && /^[0-9A-Z]{12}\d{2}$/.test(l) ? l : so(t); }; // CNPJ com letra (desde 31/07/2026) fica inteiro; o resto, só números
// comparação que leva o mesmo tempo acerte ou erre (não deixa adivinhar o token letra por letra)
export function iguais(a, b) {
  a = String(a ?? ''); b = String(b ?? ''); if (!a || !b) return false;
  let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i % a.length) || 0) ^ (b.charCodeAt(i % b.length) || 0);
  return d === 0;
}
// token do aviso: 48 letras aleatórias (o Asaas pede de 32 a 255, sem espaço e sem sequência simples)
export function novoToken() { const a = new Uint8Array(36); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
const diaSP = (d) => (d ? `${String(d).slice(0, 10)}T12:00:00-03:00` : null);
const dia = (d) => (/^\d{4}-\d{2}-\d{2}/.test(String(d ?? '')) ? String(d).slice(0, 10) : null);
// dia útil seguinte (sem sábado e domingo): só para a simulação prever o crédito
const util1 = (d) => { const x = new Date(`${d}T12:00:00Z`); do x.setUTCDate(x.getUTCDate() + 1); while ([0, 6].includes(x.getUTCDay())); return x.toISOString().slice(0, 10); };

// ============================================================ camada de provedor. Todos devolvem o mesmo formato:
// { situacao: emitido|vencido|pago|cancelado|pendente|falhou, externo, linha_digitavel, codigo_barras, nosso_numero, pix_copia, pdf_url, fatura_url, valor_pago, pago_em, forma_paga, motivo } ou { erro }.
// http(url, { method, headers, body }) -> { status, json }. Trocar de provedor = escrever outro objeto aqui com as mesmas funções.
export const httpPadrao = async (url, o) => { const r = await fetch(url, o); let json = null; try { json = await r.json(); } catch { json = null; } return { status: r.status, json }; };

const ASAAS = { sandbox: 'https://api-sandbox.asaas.com/v3', producao: 'https://api.asaas.com/v3' };
const asaasCab = (token) => ({ access_token: token, 'Content-Type': 'application/json', 'User-Agent': 'Anshar' });
const motivoAsaas = (j, st) => ((j?.errors || []).map((e) => e.description).filter(Boolean).join(' · ') || (st ? `código ${st}` : '')).slice(0, 1000);
const SIT_ASAAS = { PENDING: 'emitido', AWAITING_RISK_ANALYSIS: 'emitido', OVERDUE: 'vencido', RECEIVED: 'pago', CONFIRMED: 'pago', RECEIVED_IN_CASH: 'pago', DUNNING_RECEIVED: 'pago',
  REFUNDED: 'pago', REFUND_REQUESTED: 'pago', REFUND_IN_PROGRESS: 'pago', CHARGEBACK_REQUESTED: 'pago', CHARGEBACK_DISPUTE: 'pago', AWAITING_CHARGEBACK_REVERSAL: 'pago', DUNNING_REQUESTED: 'vencido' };
const AVISO_DEVOLVIDO = { REFUNDED: 'O cliente recebeu o dinheiro de volta pelo banco (estorno). Confira e use "Devolver" na conta.', REFUND_REQUESTED: 'Pedido de estorno no banco. Confira.', REFUND_IN_PROGRESS: 'Estorno em andamento no banco. Confira.',
  CHARGEBACK_REQUESTED: 'Contestação do pagamento no banco. Confira.', CHARGEBACK_DISPUTE: 'Contestação do pagamento no banco. Confira.', AWAITING_CHARGEBACK_REVERSAL: 'Contestação do pagamento no banco. Confira.' };
function normAsaas(st, j) {
  if (st === 401 || st === 403) return { erro: 'O Asaas não aceitou a chave da API (permissão negada). Confira a chave em Administração, Boleto e Pix.' };
  if (st === 404) return { situacao: 'cancelado', motivo: 'O boleto não existe mais no Asaas.' };
  if (st >= 400 || !j) return { erro: `O Asaas recusou: ${motivoAsaas(j, st)}.` };
  if (j.deleted) return { situacao: 'cancelado', externo: j.id };
  const situacao = SIT_ASAAS[j.status] || 'emitido', pago = situacao === 'pago';
  return { situacao, externo: j.id, nosso_numero: j.nossoNumero || null, pdf_url: /^https:\/\//.test(j.bankSlipUrl || '') ? j.bankSlipUrl : null, fatura_url: /^https:\/\//.test(j.invoiceUrl || '') ? j.invoiceUrl : null,
    // netValue = líquido depois da tarifa do Asaas; estimatedCreditDate = quando o dinheiro deve ficar livre; creditDate = quando ficou (a conciliação com o extrato usa os três)
    ...(pago ? { valor_pago: Number(j.value), pago_em: diaSP(j.clientPaymentDate || j.paymentDate || j.confirmedDate), forma_paga: j.billingType === 'PIX' ? 'pix' : 'boleto',
      valor_liquido: Number(j.netValue) > 0 ? Number(j.netValue) : null, credito_previsto: dia(j.estimatedCreditDate), credito_em: dia(j.creditDate) } : {}),
    ...(AVISO_DEVOLVIDO[j.status] ? { motivo: AVISO_DEVOLVIDO[j.status] } : {}) };
}

export const PROVEDORES = {
  // Asaas (docs.asaas.com): chave da API no cabeçalho access_token. Boleto registrado com Pix junto (o QR Code vem da própria cobrança).
  asaas: {
    nome: 'Asaas',
    // quem paga: usa o cadastro já criado; se não tiver, procura pelo CPF/CNPJ; se não achar, cria (sem o Asaas mandar e-mail ou SMS por conta própria)
    async cliente({ ambiente, token, cliente }, http = httpPadrao) {
      if (cliente.externo) return cliente.externo;
      const doc = soDoc(cliente.documento), b = ASAAS[ambiente];
      const r = await http(`${b}/customers?cpfCnpj=${doc}&limit=1`, { method: 'GET', headers: asaasCab(token) });
      if (r.status === 401 || r.status === 403) throw new Error(normAsaas(r.status, r.json).erro);
      if (r.status < 400 && r.json?.data?.[0]?.id) return r.json.data[0].id;
      const corpo = { name: String(cliente.nome).slice(0, 100), cpfCnpj: doc, externalReference: cliente.id, notificationDisabled: true };
      if (cliente.email) corpo.email = cliente.email; if (so(cliente.telefone).length >= 10) corpo.mobilePhone = so(cliente.telefone).slice(-11);
      const c = await http(`${b}/customers`, { method: 'POST', headers: asaasCab(token), body: JSON.stringify(corpo) });
      if (c.status >= 400 || !c.json?.id) throw new Error(`O Asaas não cadastrou quem paga: ${motivoAsaas(c.json, c.status)}.`);
      return c.json.id;
    },
    async emitir({ ambiente, token, boleto, cliente_externo, conf }, http = httpPadrao) {
      const b = ASAAS[ambiente], corpo = { customer: cliente_externo, billingType: 'BOLETO', value: Number(boleto.valor), dueDate: boleto.vencimento, description: String(boleto.descricao).slice(0, 500), externalReference: boleto.id,
        fine: { value: Number(conf.multa || 0), type: 'PERCENTAGE' }, interest: { value: Number(conf.juros || 0) }, daysAfterDueDateToRegistrationCancellation: Number(conf.dias_baixa || 30) };
      if (conf.instrucoes) corpo.description = `${corpo.description}. ${conf.instrucoes}`.slice(0, 500);
      const r = await http(`${b}/payments`, { method: 'POST', headers: asaasCab(token), body: JSON.stringify(corpo) });
      if (r.status >= 400 || !r.json?.id) { const n = normAsaas(r.status, r.json); return { situacao: 'falhou', motivo: n.erro || n.motivo || 'O Asaas não registrou o boleto.' }; }
      return { ...normAsaas(r.status, r.json), ...(await this.codigos({ ambiente, token, externo: r.json.id }, http)) };
    },
    // linha digitável e Pix copia-e-cola (o boleto vale com os dois)
    async codigos({ ambiente, token, externo }, http = httpPadrao) {
      const b = ASAAS[ambiente], o = {};
      const l = await http(`${b}/payments/${encodeURIComponent(externo)}/identificationField`, { method: 'GET', headers: asaasCab(token) });
      if (l.status < 400 && l.json) { o.linha_digitavel = so(l.json.identificationField) || null; o.codigo_barras = so(l.json.barCode) || null; if (l.json.nossoNumero) o.nosso_numero = String(l.json.nossoNumero); }
      const x = await http(`${b}/payments/${encodeURIComponent(externo)}/pixQrCode`, { method: 'GET', headers: asaasCab(token) });
      if (x.status < 400 && x.json?.payload) o.pix_copia = String(x.json.payload);
      if (o.linha_digitavel && !/^[0-9]{47,48}$/.test(o.linha_digitavel)) o.linha_digitavel = null;
      if (o.codigo_barras && !/^[0-9]{44}$/.test(o.codigo_barras)) o.codigo_barras = null;
      return o;
    },
    async consultar({ ambiente, token, externo, ref }, http = httpPadrao) {
      const b = ASAAS[ambiente];
      if (!externo) { // o pedido saiu e a resposta se perdeu: procura pela nossa referência
        const r = await http(`${b}/payments?externalReference=${encodeURIComponent(ref)}&limit=1`, { method: 'GET', headers: asaasCab(token) });
        if (r.status >= 400) return normAsaas(r.status, r.json);
        const j = r.json?.data?.[0]; if (!j) return { situacao: 'falhou', motivo: 'O boleto não chegou ao Asaas. Pode gerar de novo.' };
        const n = normAsaas(200, j); return n.situacao === 'emitido' || n.situacao === 'vencido' ? { ...n, ...(await this.codigos({ ambiente, token, externo: j.id }, http)) } : n;
      }
      const r = await http(`${b}/payments/${encodeURIComponent(externo)}`, { method: 'GET', headers: asaasCab(token) });
      return normAsaas(r.status, r.json);
    },
    async cancelar({ ambiente, token, externo }, http = httpPadrao) {
      const r = await http(`${ASAAS[ambiente]}/payments/${encodeURIComponent(externo)}`, { method: 'DELETE', headers: asaasCab(token) });
      if (r.status === 404 || r.json?.deleted) return { situacao: 'cancelado' };
      return { erro: `O Asaas não cancelou: ${motivoAsaas(r.json, r.status)}. Se o boleto já foi pago, ele não cancela.` };
    },
    // registra o endereço do aviso na conta da empresa, com o token que o Asaas manda de volta no cabeçalho asaas-access-token
    async registrarAviso({ ambiente, token, url, aviso_token, email }, http = httpPadrao) {
      const corpo = { name: 'Anshar: baixa automática', url, email: email || undefined, enabled: true, interrupted: false, apiVersion: 3, authToken: aviso_token, sendType: 'SEQUENTIALLY',
        events: ['PAYMENT_CREATED', 'PAYMENT_UPDATED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE', 'PAYMENT_DELETED', 'PAYMENT_RESTORED', 'PAYMENT_REFUNDED', 'PAYMENT_RECEIVED_IN_CASH_UNDONE', 'PAYMENT_BANK_SLIP_CANCELLED'] };
      const r = await http(`${ASAAS[ambiente]}/webhooks`, { method: 'POST', headers: asaasCab(token), body: JSON.stringify(corpo) });
      return r.status >= 400 ? { erro: `O Asaas não ligou o aviso: ${motivoAsaas(r.json, r.status)}.` } : { ok: true };
    },
    validarAviso(cab, segredo) { return iguais(cab['asaas-access-token'], segredo?.aviso_token); },
    lerAviso(corpo) { return corpo && typeof corpo.event === 'string' && corpo.event.startsWith('PAYMENT_') && typeof corpo.payment?.id === 'string' ? { evento: corpo.event, externo: corpo.payment.id.slice(0, 80) } : null; },
  },

  // provedor de mentira, sem rede: demonstração e testes. Nunca é usado na função publicada.
  falso: {
    nome: 'Simulação (sem rede)', bol: new Map(), seq: 1000, avisos: [],
    async cliente({ cliente }) { return cliente.externo || `cus_sim_${soDoc(cliente.documento).slice(-6)}`; },
    async emitir({ boleto }) {
      const externo = `pay_sim_${++this.seq}`, n = String(this.seq).padStart(10, '0'), v = String(Math.round(Number(boleto.valor) * 100)).padStart(10, '0');
      const linha = `46191110${n.slice(0, 2)}${n.slice(2, 7)}${String(boleto.id).replace(/\D/g, '').padEnd(10, '0').slice(0, 10)}${n.slice(7)}1234567${'1'}${'9'}${'0'.repeat(4)}${v}`.slice(0, 47).padEnd(47, '0');
      const r = { situacao: 'emitido', externo, linha_digitavel: linha, nosso_numero: n, pix_copia: `00020101021226820014br.gov.bcb.pix2560simulacao.anshar.invalid/qr/${externo}5204000053039865406${Number(boleto.valor).toFixed(2)}5802BR5925SIMULACAO SEM VALOR6009SAO PAULO62070503***6304ABCD`, valor: Number(boleto.valor), status: 'PENDING' };
      this.bol.set(externo, r); return { ...r };
    },
    async codigos({ externo }) { const b = this.bol.get(externo); return b ? { linha_digitavel: b.linha_digitavel, pix_copia: b.pix_copia } : {}; },
    async consultar({ externo, ref }) { const b = externo ? this.bol.get(externo) : null; void ref; if (!b) return externo ? { situacao: 'cancelado', motivo: 'O boleto não existe mais no provedor.' } : { situacao: 'falhou', motivo: 'O boleto não chegou ao provedor. Pode gerar de novo.' };
      return { situacao: b.situacao, externo, ...(b.situacao === 'pago' ? { valor_pago: b.valor_pago, pago_em: b.pago_em, forma_paga: b.forma_paga, valor_liquido: b.valor_liquido, credito_previsto: b.credito_previsto, credito_em: b.credito_em } : {}) }; },
    async cancelar({ externo }) { const b = this.bol.get(externo); if (b?.situacao === 'pago') return { erro: 'O provedor não cancelou: o boleto já foi pago.' }; if (b) b.situacao = 'cancelado'; return { situacao: 'cancelado' }; },
    async registrarAviso({ url, aviso_token }) { this.avisos.push({ url, aviso_token }); return { ok: true }; },
    validarAviso(cab, segredo) { return iguais(cab['asaas-access-token'], segredo?.aviso_token); },
    lerAviso(corpo) { return PROVEDORES.asaas.lerAviso(corpo); },
    // só da simulação: o cliente "paga" (Pix ou boleto) e o provedor monta o aviso que mandaria. Tarifa de R$ 1,99 como a do Asaas;
    // o dinheiro fica livre no mesmo dia (Pix) ou no dia útil seguinte (boleto)
    tarifa: 1.99,
    pagar(externo, forma = 'pix', valor = null, quando = new Date()) {
      const b = this.bol.get(externo); if (!b || b.situacao !== 'emitido') throw new Error('Este boleto não está em aberto.');
      const vp = Number(valor ?? b.valor), d = new Date(quando.getTime() - 3 * 3600e3).toISOString().slice(0, 10), cred = forma === 'pix' ? d : util1(d);
      Object.assign(b, { situacao: 'pago', valor_pago: vp, pago_em: quando.toISOString(), forma_paga: forma, valor_liquido: Math.round((vp - this.tarifa) * 100) / 100, credito_previsto: cred, credito_em: cred });
      return { id: `evt_sim_${Date.now()}`, event: 'PAYMENT_RECEIVED', payment: { id: externo, status: 'RECEIVED', value: b.valor_pago, netValue: b.valor_liquido, billingType: forma === 'pix' ? 'PIX' : 'BOLETO' } };
    },
  },
};

// ============================================================ o fluxo. deps = { usuario(nome, args), servico(nome, args), provedor(nome), http, urlAviso(espaco) }
// usuario: chama as funções do banco COMO a pessoa logada (o banco confere membro, cargo, unidade e permissão).
// servico: chama com a chave de serviço (lê a chave da API e grava a resposta do provedor). Só existe dentro da função (ou na demonstração, que é local).
export async function executar(p, deps) {
  const prov = (n) => { const x = deps.provedor(n); if (!x) throw new Error('Provedor de boleto não suportado.'); return x; };
  const chave = async (espaco, ambiente) => { const s = await deps.servico('boleto_segredo', { p_espaco: espaco, p_ambiente: ambiente }); if (!s?.token) throw new Error('Falta a chave da API do provedor. Quem cola é o administrador, em Administração, Boleto e Pix.'); return s.token; };
  const grava = (id, r) => deps.servico('boleto_resultado', { p_boleto: id, p: r });
  if (p?.acao === 'emitir') {
    const d = await deps.usuario('boleto_preparar', { p_lanc: p.lancamento_id, p: { parcelas: p.parcelas, vencimento: p.vencimento, documento: p.documento, multa: p.multa, juros: p.juros } });
    const pv = prov(d.provedor), out = [];
    let token, cli;
    try { token = await chave(d.espaco, d.ambiente); cli = await pv.cliente({ ambiente: d.ambiente, token, cliente: d.cliente }, deps.http); }
    catch (e) { for (const b of d.boletos) out.push(await grava(b.id, { situacao: 'falhou', motivo: e.message })); return { carne_id: d.carne_id, boletos: out }; }
    for (const b of d.boletos) {
      let r; try { r = await pv.emitir({ ambiente: d.ambiente, token, boleto: b, cliente_externo: cli, conf: d.conf }, deps.http); }
      catch { r = { situacao: 'pendente', motivo: 'Sem resposta do provedor agora. Toque em "Atualizar situação" daqui a pouco.' }; }
      out.push(await grava(b.id, { ...r, cliente_externo: cli }));
    }
    return { carne_id: d.carne_id, boletos: out };
  }
  if (p?.acao === 'consultar') {
    const a = await deps.usuario('boleto_acesso', { p_boleto: p.boleto_id, p_acao: 'consultar' });
    if (a.situacao === 'falhou' && !a.externo) return grava(a.id, { situacao: 'falhou' });
    const r = await prov(a.provedor).consultar({ ambiente: a.ambiente, token: await chave(a.espaco, a.ambiente), externo: a.externo, ref: a.id }, deps.http);
    if (r.erro) throw new Error(r.erro);
    return grava(a.id, r);
  }
  if (p?.acao === 'cancelar') {
    const a = await deps.usuario('boleto_acesso', { p_boleto: p.boleto_id, p_acao: 'cancelar' }), pv = prov(a.provedor), token = await chave(a.espaco, a.ambiente);
    let ext = a.externo;
    if (!ext) { const r = await pv.consultar({ ambiente: a.ambiente, token, externo: null, ref: a.id }, deps.http); ext = r.externo; if (!ext) return grava(a.id, { situacao: 'cancelado' }); }
    const r = await pv.cancelar({ ambiente: a.ambiente, token, externo: ext }, deps.http);
    if (r.erro) throw new Error(r.erro);
    return grava(a.id, { situacao: 'cancelado', externo: ext });
  }
  if (p?.acao === 'aviso') {
    const a = await deps.usuario('boleto_aviso_pedir', { p_espaco: p.espaco }), aviso_token = novoToken();
    if (!deps.urlAviso) throw new Error('Endereço do aviso indisponível.');
    const r = await prov(a.provedor).registrarAviso({ ambiente: a.ambiente, token: await chave(a.espaco, a.ambiente), url: deps.urlAviso(a.espaco), aviso_token, email: a.email }, deps.http);
    if (r.erro) throw new Error(r.erro);
    await deps.servico('boleto_aviso_guardar', { p_espaco: a.espaco, p_ambiente: a.ambiente, p_token: aviso_token });
    return deps.usuario('boleto_estado', { p_espaco: a.espaco });
  }
  throw new Error('Ação inválida.');
}

// ============================================================ aviso do provedor (webhook). Sem login de pessoa: quem prova é o token do aviso.
// 1) token do aviso tem que bater (senão 401 e nada muda); 2) o boleto tem que ser desta empresa; 3) a situação vem de uma CONSULTA ao provedor, não do corpo.
// Responde 200 também para o que não é do Anshar (o provedor para de reenviar), e 401 só para token errado.
export async function receberAviso({ espaco, cabecalhos, corpo }, deps) {
  const s = await deps.servico('boleto_segredo', { p_espaco: espaco, p_ambiente: null }).catch(() => null);
  const pv = s ? deps.provedor(s.provedor) : null;
  if (!s?.aviso_token || !pv) return { status: 401, motivo: 'aviso não ligado' };
  const cab = Object.fromEntries(Object.entries(cabecalhos || {}).map(([k, v]) => [String(k).toLowerCase(), v]));
  if (!pv.validarAviso(cab, s)) return { status: 401, motivo: 'token do aviso não confere' };
  const ev = pv.lerAviso(corpo); if (!ev) return { status: 200, motivo: 'evento ignorado' };
  const id = await deps.servico('boleto_achar', { p_espaco: espaco, p_externo: ev.externo }); if (!id) return { status: 200, motivo: 'boleto não é do Anshar' };
  if (!s.token) return { status: 500, motivo: 'sem chave para confirmar' }; // o provedor manda de novo depois
  const r = await pv.consultar({ ambiente: s.ambiente, token: s.token, externo: ev.externo, ref: id }, deps.http);
  if (r.erro) return { status: 502, motivo: 'provedor não confirmou' };
  const b = await deps.servico('boleto_resultado', { p_boleto: id, p: r });
  return { status: 200, motivo: 'ok', situacao: b?.situacao };
}
