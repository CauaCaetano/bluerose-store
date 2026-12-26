// Anshar · nota fiscal pelo emissor da PRÓPRIA empresa (21/12/2026). Item nº 1 do plano (simulacao-rodada-2.md): NFC-e e NF-e no Simples Nacional.
// A empresa cria a conta dela no emissor (Focus NFe nesta etapa), sobe o certificado lá e cola o token aqui. O token fica só no servidor.
// Telas: Notas fiscais (lista), Nota fiscal: emissor (Administração), Dados fiscais dos produtos (edição em massa), Arquivo do mês para o contador.
// E fora delas: "Emitir nota" na venda rápida e no pedido. Na demonstração a emissão é simulada (sem rede), sempre em homologação.
// NFS-e (nota de serviço, 12b e 12c): padrão nacional (/v2/nfsen) ou sistema próprio da prefeitura (/v2/nfse); o modo da empresa escolhe a rota. "Emitir nota de serviço" no pedido pronto/entregue e na mensalidade do contrato (Contas a receber),
// tela Dados fiscais dos serviços, tela Notas de serviço do mês (lote das mensalidades dos contratos) e a parte de serviço na tela do emissor.
import { esc, $$, ico, brl, dataBR, horaBR, hoje, plural, janela, confirma, toast, baixarCSV, qtdBR } from './util.js';
import { S, por, pode, fila } from './dados.js';
import { desenhar, feito } from './app.js';
import { executar, PROVEDORES, NATUREZA_NFSE, REGIME_ESPECIAL, lerNotaCompra, stDaCompra, CEST_OK, fmtCest } from './fiscal-nucleo.js';
import { explicaNfse } from './erro-nfse.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="novo-fiscal.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'novo-fiscal.css'; document.head.append(l); }

const CONTADOR_S = 'O código do serviço (tributação nacional, da lista da LC 116), a alíquota do ISS e se o cliente empresa retém o ISS vêm do seu contador. O Anshar não calcula imposto: manda ao emissor o que está aqui.';
const CONTADOR_M = 'O item da lista de serviços (LC 116), o código tributário do município, o CNAE, a alíquota do ISS, a natureza da operação e a retenção vêm do seu contador. O Anshar não calcula imposto: manda ao emissor o que está aqui, e a prefeitura confere.';
const SEM_IM = 'A NFS-e da prefeitura pede a inscrição municipal da empresa. Preencha em "Dados fiscais da empresa" e salve de novo a nota de serviço.';
const sim = (v, s = 'Sim', n = 'Não') => (v === true ? s : v === false ? n : 'O emissor não informa');
const LISTA_GOV = 'https://www.gov.br/nfse/pt-br/municipios/monitoramento-adesoes';
const CONTADOR = 'A regra fiscal de cada produto (NCM, CFOP, CSOSN) vem do seu contador. O Anshar não calcula imposto: manda ao emissor o que está aqui, e o emissor confere com a SEFAZ.';
const TIPO = { nfce: 'NFC-e', nfe: 'NF-e', nfse: 'NFS-e' };
const SIT = { pendente: 'Esperando a SEFAZ', autorizada: 'Autorizada', rejeitada: 'Rejeitada', cancelada: 'Cancelada' };
const SITC = { pendente: 'e-fazendo', autorizada: 'e-pronto', rejeitada: 'e-cancelado', cancelada: '' };
const CSOSN = { 102: '102 sem crédito', 103: '103 isenção', 300: '300 imune', 400: '400 não tributada', 500: '500 ST já cobrado' };
// ICMS-ST (12d): revenda de mercadoria que já veio com o ST retido. A regra (CSOSN, CEST, valores) vem do contador e da nota de compra; o Anshar não calcula.
const ST_TXT = 'Produto com substituição tributária (ST) que você revende já com o ICMS-ST pago pelo fornecedor sai com CSOSN 500 e precisa do CEST (7 números, tabela do Convênio ICMS 142/2018). Quem diz quais produtos têm ST, o CEST de cada um e os valores é o seu contador. O Anshar não calcula imposto: copia os valores por unidade da nota de compra e multiplica pela quantidade vendida.';
const ST_201 = 'CSOSN 201, 202 e 203 são de quem RETÉM o ST para frente (indústria, importador ou quem o contador indicar). Eles pedem cálculo de MVA e da base do ST, que o Anshar não faz: se o contador disser que é o seu caso, emita essas notas no site do seu emissor.';
const ST_CAMPOS = [['st_bc', 'Base do ST retido, por unidade (R$)'], ['st_aliq', 'Alíquota do consumidor final, com FCP (%)'], ['st_substituto', 'ICMS próprio do substituto, por unidade (R$)'], ['st_valor', 'ICMS-ST retido, por unidade (R$)'],
  ['fcp_bc', 'Base do FCP-ST retido, por unidade (R$)'], ['fcp_aliq', 'FCP-ST retido (%)'], ['fcp_valor', 'FCP-ST retido, por unidade (R$)']];
// número digitado: com vírgula = jeito brasileiro (1.234,56); sem vírgula, o ponto é a casa decimal
const decimal = (v) => { const t = String(v ?? '').trim().replace(/\s/g, ''); return t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t; };
const numBR = (v, c = 2) => (v == null || v === '' ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: 6 }));
const ORIGEM = ['0 · Nacional', '1 · Importado direto', '2 · Importado comprado aqui', '3 · Nacional, 40% a 70% importado', '4 · Nacional, processo básico', '5 · Nacional, até 40% importado', '6 · Importado direto, sem similar', '7 · Importado comprado aqui, sem similar', '8 · Nacional, mais de 70% importado'];
const UFS = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');
const so = (t) => String(t ?? '').replace(/\D/g, '');
const soDoc = (t) => { const l = String(t ?? '').toUpperCase().replace(/[^0-9A-Z]/g, ''); return /[A-Z]/.test(l) && /^[0-9A-Z]{12}\d{2}$/.test(l) ? l : so(t); }; // CNPJ com letra (desde 31/07/2026) fica inteiro; o resto, só números
const fmtDoc = (d) => { d = soDoc(d); return d.length === 14 ? d.replace(/^(\w{2})(\w{3})(\w{3})(\w{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d; };
const fmtChave = (c) => (c ? c.replace(/(\d{4})(?=\d)/g, '$1 ') : '');
const mesAgora = () => hoje().slice(0, 7);
const semCargo = (t) => `<header class="cab"><h1>${t}</h1></header><p class="vazio">A sua conta não abre esta tela. Quem libera é o administrador.</p>`;
const veNota = () => pode('vender') || pode('receber') || pode('financeiro') || pode('admin');
export const podeEmitir = () => S.ctx.grava && (pode('vender') || pode('receber') || pode('admin'));
const podeServ = () => pode('admin') || pode('financeiro') || pode('estoque');
const podeMensal = () => pode('financeiro') || pode('admin');
const origem = (n) => (n.pedido_id ? `<a href="#/pedido/${n.pedido_id}">${n.pedido_numero}</a>` : n.contrato_numero ? `Contrato ${n.contrato_numero}` : 'Mensalidade');
const etq = (s) => `<span class="etq ${SITC[s] || ''}">${SIT[s] || esc(s)}</span>`;
// NFC-e em contingência (a SEFAZ caiu e o emissor gerou a nota no servidor dele; ele transmite depois). Prazo de transmissão: em geral 24 horas (a UF pode mudar).
const CONT = 'Emitida em contingência — será transmitida pelo emissor';
const contAberta = (n) => n.contingencia && n.contingencia_efetivada !== true && n.situacao === 'autorizada';
const contPerto = (n) => contAberta(n) && Date.now() - new Date(n.autorizada_em || n.criado).getTime() > 20 * 3600e3;
const contEtq = (n) => (contAberta(n) ? `<span class="etq ${contPerto(n) ? 'e-cancelado' : 'e-fazendo'}" title="${CONT}">${contPerto(n) ? 'Contingência: perto do prazo' : 'Contingência'}</span>` : '');
const contAviso = (n) => (!contAberta(n) ? '' : contPerto(n) ? `<p class="nf-motivo tarde">${CONT}, mas já passou de 20 horas sem a SEFAZ confirmar. O prazo costuma ser de 24 horas: toque em "Atualizar situação" e, se continuar assim, fale com o contador.</p>`
  : `<p class="nf-motivo">${CONT}. A SEFAZ estava fora do ar; o cupom vale e o emissor manda a nota sozinho quando ela voltar.</p>`);

// ============================================================ falar com o emissor: na conta real, pela função anshar-fiscal; na demonstração, aqui mesmo e sem rede
let DB = null; // banco local da demonstração (vem do demo() ou da cópia pronta)
// a cópia pronta já traz as notas de exemplo: o simulador precisa conhecer essas notas para atualizar e cancelar
export async function daCopia(db) {
  DB = db; const P = PROVEDORES.falso;
  for (const n of (await db.query('select ref, situacao, numero, serie, chave, protocolo, motivo, codigo_verificacao, url from ans_fiscal_notas')).rows) { const { ref, ...r } = n; P.notas.set(ref, r); P.seq = Math.max(P.seq, r.numero || 0); }
}
const servicoDemo = async (n, a) => { const k = Object.keys(a); const r = await DB.query(`select to_jsonb(ans_${n}(${k.map((x, i) => `${x} => $${i + 1}`)})) r`, k.map((x) => (a[x] && typeof a[x] === 'object' ? JSON.stringify(a[x]) : a[x]))); return r.rows[0]?.r ?? null; };
export async function fiscal(p) {
  if (S.demo) { if (!DB) throw new Error('A demonstração ainda está abrindo. Tente de novo.'); return executar(p, { usuario: (n, a) => S.api.rpc(n, a), servico: servicoDemo, provedor: () => PROVEDORES.falso }); }
  const { data, error } = await S.sb.functions.invoke('anshar-fiscal', { body: p });
  if (error) { let m = ''; try { m = (await error.context?.json())?.erro; } catch { m = ''; } throw new Error(m || 'Não deu para falar com o emissor agora. Confira a internet e tente de novo.'); }
  return data;
}

// estado fiscal da empresa (sem segredo nenhum)
const FS = { est: null, quando: 0 };
export async function estado(forca) { if (forca || !FS.est || Date.now() - FS.quando > 60000) { FS.est = await S.api.rpc('fiscal_estado', { p_espaco: S.espaco }); FS.quando = Date.now(); } return FS.est; }
const faixaAmb = (e) => (S.demo ? '<p class="nf-amb">Demonstração: a nota é simulada aqui no aparelho, sem internet e sem valor fiscal (como no ambiente de teste do emissor).</p>'
  : e?.ambiente === 'producao' ? '' : '<p class="nf-amb">Ambiente de teste (homologação): as notas vão ao emissor, mas não valem para a SEFAZ.</p>');
const desligado = (e) => `<section class="bloco-p nf-liga"><h2>Ligue o emissor da sua empresa</h2><ol class="nf-passos"><li>Crie a conta da empresa num emissor de nota (começamos pelo Focus NFe; o plano é pago pela empresa, direto a ele).</li><li>No painel do emissor, suba o certificado digital A1 e, para NFC-e, o CSC da SEFAZ.</li><li>Copie o token da conta e cole em Administração, Nota fiscal.</li><li>Emita uma nota de teste (homologação), mostre ao contador e passe para produção.</li></ol><p class="dica">O Anshar não guarda o seu certificado e a Blue Rose não cobra pela nota: a conta do emissor é da empresa.</p>${e?.pode?.config ? '<a class="bt bt-pri" href="#/fiscal-config">Ligar o emissor</a>' : '<p class="dica">Quem liga é o administrador da conta.</p>'}</section>`;

// ============================================================ venda feita sem internet: a venda fica na fila do aparelho (dados.js) e a nota fica PENDENTE.
// Quando a internet volta e a venda sobe, a tela da venda oferece emitir a nota normal (data e hora de agora). Não é contingência nem nota sem internet.
const PK = () => 'anshar-nota-pendente:' + S.espaco;
const pendLer = () => { try { return JSON.parse(localStorage.getItem(PK()) || '[]'); } catch { return []; } };
const pendGrava = (l) => { try { localStorage.setItem(PK(), JSON.stringify(l.slice(-200))); } catch { /* sem espaço: segue sem lembrar */ } };
export function marcaNotaPendente(ref, total) { if (ref) pendGrava([...pendLer().filter((x) => x.ref !== ref), { ref, total, quando: new Date().toISOString() }]); }
export const temNotaPendente = () => pendLer().length > 0;
const PN = { l: null };
async function lerPendentes() {
  const l = pendLer(); if (!l.length) return (PN.l = []);
  const naFila = new Map(fila().map((x) => [x.a.p.ref, x])), fora = [], subiu = [];
  for (const x of l) { if (naFila.has(x.ref)) { fora.push({ ...x, erro: naFila.get(x.ref).motivo || null }); continue; } const r = await S.api.listar('pedidos', { eq: { ref: x.ref }, limite: 1 }).catch(() => null), p = r?.[0];
    if (p) subiu.push({ ...x, id: p.id, numero: p.numero, total: p.total }); else if (r) pendGrava(pendLer().filter((y) => y.ref !== x.ref)); else fora.push(x); } // r null = sem resposta agora: continua pendente
  if (subiu.length) { // já tem nota valendo (emitida em outro aparelho, por exemplo): sai da lista
    const ns = await S.api.rpc('fiscal_notas_de', { p_espaco: S.espaco, p_pedidos: subiu.map((x) => x.id) }).catch(() => []), com = new Set(ns.filter((n) => n.tipo !== 'nfse' && (n.situacao === 'autorizada' || n.situacao === 'pendente')).map((n) => n.pedido_id));
    const feitas = subiu.filter((x) => com.has(x.id)).map((x) => x.ref); if (feitas.length) pendGrava(pendLer().filter((y) => !feitas.includes(y.ref)));
    return (PN.l = [...fora, ...subiu.filter((x) => !com.has(x.id))]);
  }
  return (PN.l = fora);
}
// quadro na tela da venda: chame em depois(el) com o lugar [data-nf-pend]
export async function mostraPendentes(lugar) {
  if (!lugar) return; if (!temNotaPendente() || !podeEmitir()) { lugar.innerHTML = ''; return; } let e = FS.est;
  if (navigator.onLine !== false) { e = await estado().catch(() => FS.est); await lerPendentes().catch(() => {}); }
  if (e && !e.ligado) return; const l = PN.l || pendLer(), naFila = l.filter((x) => !x.id), prontas = l.filter((x) => x.id); if (!l.length) { lugar.innerHTML = ''; return; }
  lugar.innerHTML = `<section class="bloco-p nf-pend"><h2>Nota pendente <span>${plural(l.length, 'venda', 'vendas')}</span></h2>
    ${naFila.length ? `<p>${plural(naFila.length, 'venda feita sem internet está guardada', 'vendas feitas sem internet estão guardadas')} neste aparelho. A nota fiscal fica pendente: quando a internet voltar, a venda sobe e a nota pode ser emitida.</p>${naFila.some((x) => x.erro) ? '<p class="dica tarde">Uma venda não subiu: veja o aviso da fila de vendas.</p>' : ''}` : ''}
    ${prontas.length ? `<p>A internet voltou. ${plural(prontas.length, 'venda ainda está', 'vendas ainda estão')} sem nota fiscal. A nota sai agora, com a data e a hora de agora.</p>
      <ul class="curta">${prontas.map((x) => `<li><span>Venda ${esc(x.numero)}<small>feita às ${horaBR(x.quando)} de ${dataBR(x.quando)}</small></span><b>${brl(x.total)}</b><button type="button" class="bt bt-mini" data-pn="${x.id}">Emitir nota</button><button type="button" class="link" data-pn-tira="${esc(x.ref)}">Sem nota</button></li>`).join('')}</ul>
      ${e?.nfce && prontas.length > 1 ? `<button type="button" class="bt bt-pri" data-pn-todas>Emitir NFC-e das ${prontas.length} vendas</button>` : ''}` : ''}</section>`;
  const tira = (ref) => { pendGrava(pendLer().filter((y) => y.ref !== ref)); PN.l = (PN.l || []).filter((y) => y.ref !== ref); };
  lugar.querySelectorAll('[data-pn]').forEach((b) => { b.onclick = () => notaDaVenda(b.dataset.pn, () => { const x = prontas.find((y) => y.id === b.dataset.pn); if (x) tira(x.ref); mostraPendentes(lugar); }).catch((er) => toast(er.message, 'erro')); });
  lugar.querySelectorAll('[data-pn-tira]').forEach((b) => { b.onclick = () => { tira(b.dataset.pnTira); mostraPendentes(lugar); }; });
  const bt = lugar.querySelector('[data-pn-todas]');
  if (bt) bt.onclick = async () => { bt.disabled = true; let ok = 0; const ruins = [];
    for (const x of prontas) { try { const n = await fiscal({ acao: 'emitir', pedido_id: x.id, tipo: 'nfce', destinatario: {} }); if (n.situacao === 'rejeitada') ruins.push(`Venda ${x.numero}: ${n.motivo || 'rejeitada'}`); else { ok++; tira(x.ref); } } catch (er) { ruins.push(`Venda ${x.numero}: ${er.message}`); } }
    toast(ok ? plural(ok, 'nota emitida', 'notas emitidas') : 'Nenhuma nota saiu', ruins.length ? 'erro' : undefined); if (ruins.length) janela({ titulo: 'Algumas notas não saíram', botao: '', corpo: `<ul>${ruins.map((r) => `<li>${esc(r)}</li>`).join('')}</ul><p class="dica">Abra a venda e toque em "Emitir nota" para tentar de novo.</p>` });
    mostraPendentes(lugar); };
}

// ============================================================ ver uma nota (janela)
async function abrir(url) { if (!url) return; window.open(url, '_blank', 'noopener'); }
function cupomDemo(n) {
  const it = n.enviado?.items || [];
  return `<div class="nf-cupom" id="nf-cupom"><p class="nf-c-t">${esc(S.cfg.nome || '')}<br>CNPJ ${fmtDoc(n.enviado?.cnpj_emitente)}</p><p class="nf-c-h">${TIPO[n.tipo]} nº ${n.numero || '—'} · série ${n.serie || '—'}</p><p class="nf-c-a">${n.contingencia ? 'EMITIDA EM CONTINGÊNCIA · SERÁ TRANSMITIDA PELO EMISSOR<br>' : ''}EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO · SEM VALOR FISCAL${S.demo ? ' · SIMULAÇÃO DA DEMONSTRAÇÃO' : ''}</p>
  <table><tbody>${it.map((x) => `<tr><td>${esc(x.descricao)}<small>${x.quantidade_comercial} ${esc(x.unidade_comercial)} × ${brl(x.valor_unitario_comercial)}</small></td><td class="d">${brl(x.valor_bruto - (x.valor_desconto || 0))}</td></tr>`).join('')}</tbody></table>
  <p class="nf-c-tot">Total <b>${brl(n.valor)}</b></p><p class="nf-c-ch">Chave de acesso<br>${fmtChave(n.chave)}</p><p class="nf-c-p">Protocolo ${esc(n.protocolo || '')} · ${dataBR(n.autorizada_em)} ${horaBR(n.autorizada_em)}</p></div>`;
}
function danfseDemo(n) {
  const e = n.enviado || {};
  return `<div class="nf-cupom"><p class="nf-c-t">${esc(S.cfg.nome || '')}<br>CNPJ ${fmtDoc(e.cnpj_prestador || e.prestador?.cnpj)}${e.prestador ? ` · IM ${esc(e.prestador.inscricao_municipal)}` : ''}</p><p class="nf-c-h">NFS-e nº ${n.numero || '—'} · competência ${dataBR(n.competencia)}</p><p class="nf-c-a">SIMULAÇÃO DA DEMONSTRAÇÃO · SEM VALOR FISCAL</p>
  <p>Tomador: ${esc(n.destinatario?.nome || 'não identificado')}${n.destinatario?.documento ? ` · ${fmtDoc(n.destinatario.documento)}` : ''}</p><p>Serviço ${esc(e.servico ? e.servico.item_lista_servico : e.codigo_tributacao_nacional_iss || '')}: ${esc(e.servico ? e.servico.discriminacao : e.descricao_servico || '')}</p>
  <p class="nf-c-tot">Valor do serviço <b>${brl(n.valor)}</b>${e.tipo_retencao_iss === '2' || e.servico?.iss_retido ? '<br>ISS retido pelo tomador' : ''}</p>${n.chave ? `<p class="nf-c-ch">Chave de acesso<br>${fmtChave(n.chave)}</p>` : '<p class="nf-c-ch">NFS-e da prefeitura (sem chave de acesso)</p>'}<p class="nf-c-p">Código de verificação ${esc(n.codigo_verificacao || '')}</p></div>`;
}
export async function verNota(id, aoMudar) {
  const st = await estado().catch(() => null), n = (await S.api.rpc('fiscal_notas_lista', { p_espaco: S.espaco, f: { id } })).linhas[0]; if (!n) throw new Error('Nota não encontrada.');
  const pc = st?.pode?.cancelar && S.ctx.grava && n.situacao === 'autorizada', d = n.destinatario || {}, sv = n.tipo === 'nfse';
  const j = janela({ titulo: `${TIPO[n.tipo]}${n.numero ? ` nº ${n.numero}` : ''}`, largo: true, botao: '', corpo: `<p>${etq(n.situacao)} ${n.ambiente === 'homologacao' ? '<span class="etq nf-teste">Teste (homologação)</span>' : ''}</p>
    ${n.motivo && n.situacao !== 'autorizada' ? `<p class="nf-motivo ${n.situacao === 'rejeitada' ? 'tarde' : ''}">${esc(n.motivo)}</p>` : ''}${contAviso(n)}
    <dl class="fatos">${[[sv ? (n.pedido_id ? 'Pedido' : 'Mensalidade do') : 'Venda', origem(n)], ['Valor', brl(n.valor)], ['Cliente', esc(d.nome || n.cliente || 'Consumidor')], d.documento && ['CPF/CNPJ', fmtDoc(d.documento)],
      sv && d.iss_retido && ['ISS', 'Retido pelo cliente'], sv && n.competencia && ['Competência', dataBR(n.competencia)], sv && n.codigo_verificacao && ['Código de verificação', esc(n.codigo_verificacao)],
      n.contingencia && ['Contingência', contAberta(n) ? CONT : 'Emitida em contingência e já transmitida à SEFAZ'], n.serie && ['Série', n.serie], n.chave && ['Chave', `<span class="nf-chave">${fmtChave(n.chave)}</span>`], ['Pedida em', `${dataBR(n.criado)} ${horaBR(n.criado)}`], n.autorizada_em && ['Autorizada em', `${dataBR(n.autorizada_em)} ${horaBR(n.autorizada_em)}`],
      n.cancelada_em && ['Cancelada em', `${dataBR(n.cancelada_em)}: ${esc(n.cancel_motivo || '')}`]].filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <div class="pilha nf-bts">${n.situacao === 'autorizada' ? `<button type="button" class="bt" data-nf="imp">${ico('imprimir')}${n.tipo === 'nfce' ? 'Imprimir cupom' : sv ? 'Abrir DANFSE' : 'Abrir DANFE'}</button>` : ''}${sv && n.url && !S.demo ? '<button type="button" class="bt" data-nf="pub">Consulta pública</button>' : ''}${n.xml_url ? '<button type="button" class="bt" data-nf="xml">Baixar XML</button>' : ''}${n.xml_cancelamento_url ? '<button type="button" class="bt" data-nf="xmlc">XML do cancelamento</button>' : ''}
      ${n.situacao === 'pendente' || n.situacao === 'autorizada' ? `<button type="button" class="bt" data-nf="atu">${ico('repete')}Atualizar situação</button>` : ''}${n.situacao === 'rejeitada' && podeEmitir() ? `<button type="button" class="bt bt-pri" data-nf="de-novo">Emitir de novo</button>` : ''}
      ${pc ? '<button type="button" class="bt bt-perigo" data-nf="canc">Cancelar a nota</button>' : ''}</div>
    ${n.situacao === 'rejeitada' ? `<p class="dica">${sv ? (explicaNfse(n.motivo) ? `<b>O que fazer:</b> ${explicaNfse(n.motivo)} ` : /tributa|c[oó]digo|al[ií]quota|ISS/i.test(n.motivo || '') ? 'Corrija o serviço em <a href="#/fiscal-servicos">Dados fiscais dos serviços</a> (pergunte ao contador) e emita de novo. ' : '') : /NCM|CFOP|CSOSN|CEST|fiscal/i.test(n.motivo || '') ? 'Corrija o produto em <a href="#/fiscal-produtos?f=todos">Dados fiscais dos produtos</a> (pergunte ao contador) e emita de novo. ' : ''}${sv ? 'O pedido ou a mensalidade continua igual' : 'A venda continua igual'}; só a nota não saiu.</p>` : ''}` });
  const vai = (k, f) => { const b = j.d.querySelector(`[data-nf="${k}"]`); if (b) b.onclick = async () => { b.disabled = true; try { await f(); } catch (e) { toast(e.message, 'erro'); } finally { b.disabled = false; } }; };
  j.d.querySelectorAll('a').forEach((a) => { a.onclick = () => j.fecha(); });
  vai('imp', async () => {
    if (n.danfe_url) return abrir(n.danfe_url); if (!S.demo) throw new Error('O emissor ainda não mandou o cupom desta nota. Toque em "Atualizar situação".');
    const env = (await DB.query('select enviado from ans_fiscal_notas where id = $1', [n.id])).rows[0]?.enviado, imp = document.getElementById('impresso'); if (!imp) return; imp.innerHTML = (sv ? danfseDemo : cupomDemo)({ ...n, enviado: env }); window.print(); // só a simulação da demonstração
  });
  vai('xml', () => abrir(n.xml_url)); vai('xmlc', () => abrir(n.xml_cancelamento_url)); vai('pub', () => abrir(n.url));
  vai('atu', async () => { const r = await fiscal({ acao: 'consultar', nota_id: n.id }); toast(`Situação: ${SIT[r.situacao]}`); j.fecha(); aoMudar?.(); });
  vai('de-novo', async () => { j.fecha(); await (sv ? emitirNfse({ pedidoId: n.pedido_id, lancamentoId: n.lancamento_id }, aoMudar) : emitirNota(n.pedido_id, aoMudar)); });
  vai('canc', async () => { j.fecha(); cancelarNota(n, aoMudar); });
}
function cancelarNota(n, aoMudar) {
  const sv = n.tipo === 'nfse';
  janela({ titulo: `Cancelar a ${TIPO[n.tipo]} nº ${n.numero}`, botao: 'Cancelar a nota', perigo: true, corpo: `<p>${sv ? `O cancelamento vai para ${n.rota === 'nfse' ? 'a prefeitura' : 'o sistema nacional da NFS-e'} e não tem volta. O pedido ou a mensalidade continua no Anshar.` : 'O cancelamento vai para a SEFAZ e não tem volta. A venda continua no Anshar; se o cliente devolveu, registre a troca ou cancele a venda também.'}</p>
    <label>Motivo (a SEFAZ exige de 15 a 255 letras)<textarea name="m" rows="3" minlength="15" maxlength="255" required placeholder="Ex.: Cliente desistiu da compra no balcão"></textarea></label><p class="dica">${n.tipo === 'nfce' ? 'NFC-e só cancela até 30 minutos depois de autorizada (alguns estados dão mais).' : sv ? 'O prazo para cancelar a NFS-e depende da prefeitura.' : 'NF-e cancela até 24 horas depois de autorizada.'} Depois do prazo, fale com o contador.</p>`,
  async envia(d) { if (d.m.trim().length < 15) throw new Error('Escreva o motivo com pelo menos 15 letras.'); await fiscal({ acao: 'cancelar', nota_id: n.id, motivo: d.m.trim() }); toast('Nota cancelada'); aoMudar?.(); } });
}

// ============================================================ emitir (venda rápida, vendas de hoje e pedido)
const campo = (n, rot, v = '', extra = '') => `<label>${rot}<input name="${n}" value="${esc(v || '')}" ${extra}></label>`;
export async function emitirNota(pedidoId, aoFim) {
  const e = await estado(true);
  if (!e.ligado) return janela({ titulo: 'Emitir nota fiscal', botao: '', corpo: desligado(e) });
  if (!podeEmitir()) throw new Error('O seu cargo não permite emitir nota.');
  const p = por('pedidos', pedidoId) || (await S.api.listar('pedidos', { eq: { id: pedidoId } }))[0]; if (!p) throw new Error('Venda não encontrada.');
  const c = p.cliente_id ? por('clientes', p.cliente_id) : null, cf = c ? (await S.api.listar('clientes_fiscal', { eq: { cliente_id: c.id } }).catch(() => []))[0] || {} : {};
  const doc = soDoc(c?.documento), nfe0 = e.nfe && (doc.length === 14 || !e.nfce);
  const ufOp = (v) => UFS.map((u) => `<option ${u === (v || e.uf) ? 'selected' : ''}>${u}</option>`).join('');
  janela({ titulo: `Nota fiscal da venda ${p.numero}`, botao: 'Emitir nota', largo: true, corpo: `${faixaAmb(e)}<p>${esc(p.titulo)} · <b>${brl(p.total)}</b>${c ? ` · ${esc(c.nome)}` : ''}</p>
    <fieldset class="nf-tipo"><legend>Qual nota</legend>${e.nfce ? `<label><input type="radio" name="tipo" value="nfce" ${nfe0 ? '' : 'checked'}> NFC-e <small>cupom do consumidor, no balcão</small></label>` : ''}${e.nfe ? `<label><input type="radio" name="tipo" value="nfe" ${nfe0 ? 'checked' : ''}> NF-e <small>para empresa, ou com endereço de entrega</small></label>` : ''}</fieldset>
    <div data-t="nfce" ${nfe0 ? 'hidden' : ''}>${campo('doc_c', 'CPF ou CNPJ na nota (se o cliente pedir)', fmtDoc(doc), 'inputmode="numeric" maxlength="18" autocomplete="off"')}</div>
    <div data-t="nfe" ${nfe0 ? '' : 'hidden'}><div class="dois">${campo('doc', 'CPF ou CNPJ do cliente', fmtDoc(doc), 'autocapitalize="characters" maxlength="18" autocomplete="off"')}${campo('nome', 'Nome ou razão social', c?.nome, 'maxlength="60"')}</div>
      <div class="dois">${campo('ie', 'Inscrição estadual (se tiver)', cf.ie, 'maxlength="20" placeholder="Em branco se não tiver"')}${campo('cep', 'CEP', cf.cep, 'inputmode="numeric" maxlength="9"')}</div>
      <div class="dois">${campo('logradouro', 'Rua', cf.logradouro, 'maxlength="60"')}${campo('numero', 'Número', cf.numero, 'maxlength="10"')}</div>
      <div class="dois">${campo('complemento', 'Complemento', cf.complemento, 'maxlength="60"')}${campo('bairro', 'Bairro', cf.bairro, 'maxlength="60"')}</div>
      <div class="dois">${campo('municipio', 'Cidade', cf.municipio, 'maxlength="60"')}<label>Estado<select name="uf">${ufOp(cf.uf)}</select></label></div>
      <p class="dica">O endereço fica guardado no cliente para a próxima nota. Nota para outro estado ainda não sai pelo Anshar.</p></div>
    <p class="dica">${CONTADOR}</p>`,
  aoAbrir(d) { const t = () => { const v = d.querySelector('[name=tipo]:checked')?.value; $$('[data-t]', d).forEach((x) => { x.hidden = x.dataset.t !== v; }); }; $$('[name=tipo]', d).forEach((r) => { r.onchange = t; }); },
  async envia(x) {
    const tipo = x.tipo || (e.nfce ? 'nfce' : 'nfe'), dest = tipo === 'nfce' ? { documento: soDoc(x.doc_c) || null, nome: c?.nome } : { documento: soDoc(x.doc), nome: x.nome, ie: x.ie, cep: so(x.cep), logradouro: x.logradouro, numero: x.numero, complemento: x.complemento, bairro: x.bairro, municipio: x.municipio, uf: x.uf };
    let n = await fiscal({ acao: 'emitir', pedido_id: p.id, tipo, destinatario: dest });
    for (let i = 0; n.situacao === 'pendente' && i < 3 && !S.demo; i++) { await new Promise((r) => setTimeout(r, 4000)); n = await fiscal({ acao: 'consultar', nota_id: n.id }).catch(() => n); } // NF-e costuma responder depois
    mudou(p.id); aoFim?.(); setTimeout(() => resultado(n, aoFim), 0);
  } });
}
function resultado(n, aoFim) {
  const ok = n.situacao === 'autorizada';
  const j = janela({ titulo: ok ? `${TIPO[n.tipo]} nº ${n.numero} autorizada` : n.situacao === 'pendente' ? 'Nota esperando a SEFAZ' : 'A nota não saiu', botao: '', corpo: `${ok ? `<p class="nf-ok">${ico('ok')}Nota autorizada${n.ambiente === 'homologacao' ? ' no ambiente de teste (sem valor fiscal)' : ''}.</p>${contAviso(n)}` : `<p class="nf-motivo ${n.situacao === 'rejeitada' ? 'tarde' : ''}">${esc(n.motivo || '')}</p>`}
    ${(n.avisos || []).map((a) => `<p class="dica">${esc(a)}</p>`).join('')}${n.situacao === 'rejeitada' ? `<p class="dica">${n.tipo === 'nfse' ? `O pedido ou a mensalidade continua igual. ${explicaNfse(n.motivo) || `Corrija o que ${n.rota === 'nfse' ? 'a prefeitura' : 'o sistema nacional da NFS-e'} apontou (o contador ajuda com a regra fiscal) e emita de novo.`}` : 'A venda continua igual. Corrija o que a SEFAZ apontou (o contador ajuda com a regra fiscal) e emita de novo.'}</p>` : ''}
    <div class="pilha"><button type="button" class="bt bt-pri" data-v="ver">Ver a nota</button><button type="button" class="bt" data-fecha>Fechar</button></div>` });
  j.d.querySelector('[data-v=ver]').onclick = () => { j.fecha(); verNota(n.id, aoFim).catch((e) => toast(e.message, 'erro')); };
}
// ============================================================ emitir a NFS-e (pedido de serviço pronto/entregue ou mensalidade de contrato)
const naoLigada = (e) => (e.nfse && e.nfse_padrao === 'municipal' && e.municipio_ibge && !e.im ? `<p class="nf-motivo tarde">${SEM_IM}</p>`
  : `<p>A nota de serviço (NFS-e) ainda não foi ligada nesta empresa.</p><p class="dica">O administrador liga em Administração, Nota fiscal: emissor, com o código da cidade e o código do serviço que o contador passar.</p>`) + (e.pode?.config ? '<a class="bt bt-pri" href="#/fiscal-config">Ligar a nota de serviço</a>' : '');
export async function emitirNfse(alvo, aoFim) {
  const e = await estado(true);
  if (!e.ligado) return janela({ titulo: 'Emitir nota de serviço', botao: '', corpo: desligado(e) });
  if (!e.nfse_ligada) { const j = janela({ titulo: 'Nota de serviço (NFS-e)', botao: '', corpo: naoLigada(e) }); j.d.querySelectorAll('a[href^="#/"]').forEach((a) => { a.onclick = () => j.fecha(); }); return j; }
  if (alvo.pedidoId ? !podeEmitir() : !(S.ctx.grava && e.pode?.mensal)) throw new Error('O seu cargo não permite emitir nota de serviço.');
  let cli, titulo, resumo;
  if (alvo.pedidoId) { const p = por('pedidos', alvo.pedidoId) || (await S.api.listar('pedidos', { eq: { id: alvo.pedidoId } }))[0]; if (!p) throw new Error('Pedido não encontrado.'); cli = p.cliente_id; titulo = `Nota de serviço do pedido ${p.numero}`; resumo = `${esc(p.titulo)} · total do pedido ${brl(p.total)}. Só os serviços entram nesta nota; produto sai na NFC-e ou NF-e.`; }
  else { const l = (S.D?.lancamentos || []).find((x) => x.id === alvo.lancamentoId) || (await S.api.listar('lancamentos', { eq: { id: alvo.lancamentoId } }))[0]; if (!l) throw new Error('Mensalidade não encontrada.'); cli = l.cliente_id; titulo = 'Nota de serviço da mensalidade'; resumo = `${esc(l.descricao)} · <b>${brl(l.valor)}</b>`; }
  const c = cli ? por('clientes', cli) || (await S.api.listar('clientes', { eq: { id: cli } }).catch(() => []))[0] : null, cf = c ? (await S.api.listar('clientes_fiscal', { eq: { cliente_id: c.id } }).catch(() => []))[0] || {} : {};
  const ufOp = (v) => UFS.map((u) => `<option ${u === (v || e.uf) ? 'selected' : ''}>${u}</option>`).join('');
  janela({ titulo, botao: 'Emitir nota de serviço', largo: true, corpo: `${faixaAmb(e)}<p>${resumo}${c ? ` · ${esc(c.nome)}` : ''}</p>
    <div class="dois">${campo('doc', 'CPF ou CNPJ do cliente (tomador)', fmtDoc(c?.documento), 'autocapitalize="characters" maxlength="18" autocomplete="off"')}${campo('nome', 'Nome ou razão social', c?.nome, 'maxlength="150"')}</div>
    <div class="dois">${campo('cep', 'CEP', cf.cep, 'inputmode="numeric" maxlength="9"')}${campo('logradouro', 'Rua', cf.logradouro, 'maxlength="60"')}</div>
    <div class="dois">${campo('numero', 'Número', cf.numero, 'maxlength="10"')}${campo('complemento', 'Complemento', cf.complemento, 'maxlength="60"')}</div>
    <div class="dois">${campo('bairro', 'Bairro', cf.bairro, 'maxlength="60"')}${campo('municipio', 'Cidade', cf.municipio, 'maxlength="60"')}</div>
    <div class="dois">${campo('municipio_ibge', 'Código da cidade no IBGE (7 números)', cf.municipio_ibge, 'inputmode="numeric" maxlength="7"')}<label>Estado<select name="uf">${ufOp(cf.uf)}</select></label></div>
    <label>Retenção do ISS<select name="ret"><option value="">Seguir o cadastro do serviço</option><option value="sim">O cliente retém o ISS</option><option value="nao">O cliente não retém</option></select></label>
    <p class="dica">Cliente empresa (CNPJ): preencha o endereço completo e o código da cidade no IBGE. ${e.nfse_padrao === 'municipal' && (e.nfse_cidade?.exige_documento || e.nfse_cidade?.exige_endereco) ? `A prefeitura${e.nfse_cidade.nome ? ` de ${esc(e.nfse_cidade.nome)}` : ''} exige ${[e.nfse_cidade.exige_documento && 'o CPF ou CNPJ', e.nfse_cidade.exige_endereco && 'o endereço'].filter(Boolean).join(' e ')} do cliente.` : 'Pessoa física pode ficar só com o CPF, ou sem nada.'} O endereço fica guardado no cliente para a próxima nota.</p>
    <p class="dica">${e.nfse_padrao === 'municipal' ? `Esta nota vai pelo sistema da prefeitura. ${CONTADOR_M}` : CONTADOR_S}</p>`,
  async envia(x) {
    const dest = { documento: soDoc(x.doc) || null, nome: x.nome, cep: so(x.cep), logradouro: x.logradouro, numero: x.numero, complemento: x.complemento, bairro: x.bairro, municipio: x.municipio, municipio_ibge: so(x.municipio_ibge), uf: x.uf };
    if (x.ret) dest.iss_retido = x.ret === 'sim';
    let n = await fiscal({ acao: 'emitir', tipo: 'nfse', pedido_id: alvo.pedidoId || null, lancamento_id: alvo.lancamentoId || null, destinatario: dest });
    for (let i = 0; n.situacao === 'pendente' && i < 3 && !S.demo; i++) { await new Promise((r) => setTimeout(r, 4000)); n = await fiscal({ acao: 'consultar', nota_id: n.id }).catch(() => n); } // a NFS-e Nacional responde depois
    if (alvo.pedidoId) mudou(alvo.pedidoId); aoFim?.(); setTimeout(() => resultado(n, aoFim), 0);
  } });
}
// mensalidade do contrato (Contas a receber): se já tem nota de serviço valendo, mostra; se não, emite
export async function notaDaMensalidade(lancId, aoFim) {
  const l = (await S.api.rpc('fiscal_notas_lista', { p_espaco: S.espaco, f: { lancamento: lancId, limite: 10 } })).linhas, viva = l.find((x) => x.situacao === 'autorizada' || x.situacao === 'pendente');
  return viva ? verNota(viva.id, aoFim) : emitirNfse({ lancamentoId: lancId }, aoFim);
}
// da venda: se já tem nota valendo, mostra; se não, emite
export async function notaDaVenda(pedidoId, aoFim) {
  const l = (await S.api.rpc('fiscal_notas_de', { p_espaco: S.espaco, p_pedidos: [pedidoId] })).filter((x) => x.tipo !== 'nfse'), viva = l.find((x) => x.situacao === 'autorizada' || x.situacao === 'pendente');
  return viva ? verNota(viva.id, aoFim) : emitirNota(pedidoId, aoFim);
}
// vendas de hoje (venda rápida): troca o texto dos botões [data-nf-v] pela situação da nota
export async function marcaNotas(raiz, ids) {
  if (!ids.length || !veNota()) return; const l = await S.api.rpc('fiscal_notas_de', { p_espaco: S.espaco, p_pedidos: ids }).catch(() => []), m = {};
  l.filter((x) => x.tipo !== 'nfse').forEach((x) => { if (!m[x.pedido_id] || x.situacao === 'autorizada') m[x.pedido_id] = x; });
  $$('[data-nf-v]', raiz).forEach((b) => { const x = m[b.dataset.nfV]; if (x && x.situacao !== 'cancelada') { b.textContent = x.situacao === 'autorizada' ? `${TIPO[x.tipo]} ${x.numero}` : SIT[x.situacao]; b.classList.add(x.situacao === 'rejeitada' ? 'nf-rej' : 'nf-tem'); } });
}

// ============================================================ bloco no pedido
const NP = {}; // notas por pedido
const mudou = (id) => { delete NP[id]; };
export function blocoNota(P) {
  if (!P?.id || P.etapa === 'orcamento' || !veNota()) return '';
  if (!NP[P.id]) { NP[P.id] = { l: null }; S.api.rpc('fiscal_notas_de', { p_espaco: S.espaco, p_pedidos: [P.id] }).then((l) => { NP[P.id] = { l }; if (location.hash.includes(P.id)) desenhar(true); }).catch(() => { NP[P.id] = { l: [] }; }); }
  const l = NP[P.id].l; if (!l) return '<section class="bloco nf-bloco"><h2>Nota fiscal</h2><p class="nada">Buscando…</p></section>';
  const lp = l.filter((x) => x.tipo !== 'nfse'), ls = l.filter((x) => x.tipo === 'nfse'), its = P.itens || [], tipoDe = (t) => its.some((i) => por('itens', i.item_id)?.tipo === t);
  return `${tipoDe('produto') || lp.length || !its.length ? blocoProduto(P, lp) : ''}${tipoDe('servico') || ls.length ? blocoServico(P, ls) : ''}`;
}
// nota de serviço grátis no emissor nacional do governo (gov.br/nfse): o Anshar deixa cada campo pronto para copiar
const GOV = 'https://www.nfse.gov.br/EmissorNacional';
export function notaGov(P) {
  const c = por('clientes', P.cliente_id), serv = (P.itens || []).filter((i) => por('itens', i.item_id)?.tipo === 'servico' || !i.item_id), so = serv.length === (P.itens || []).length, v = so ? Number(P.total) : serv.reduce((a, i) => a + Number(i.qtd) * Number(i.preco), 0);
  const so14 = (d) => soDoc(d).length === 14;
  const L = [['CPF ou CNPJ do cliente', c?.documento], ['Nome do cliente', c?.nome], ['E-mail do cliente', c?.email], ['Data do serviço', dataBR(P.concluido_em || P.pronto_em || hoje())], ['O que foi feito', serv.map((i) => `${Number(i.qtd) === 1 ? '' : `${qtdBR(i.qtd)} x `}${i.descricao}`).join('; ')], ['Valor do serviço', brl(v).replace(/[^\d.,]/g, '')]];
  janela({ titulo: 'Nota de serviço pelo site do governo', botao: 'Guardar o número', corpo: `<p>Emitir lá é de graça. Entre com a conta gov.br, copie cada campo daqui e emita.</p><p><a class="bt bt-cheio" href="${GOV}" target="_blank" rel="noopener">Abrir o site do governo</a></p>
    <ul class="tz-l">${L.map(([t, x], k) => `<li class="tz-p"><span><small>${t}</small>${x ? esc(x) : '<span class="tarde">Falta no cadastro</span>'}</span>${x ? `<button type="button" class="bt" data-copia="${k}">Copiar</button>` : ''}</li>`).join('')}</ul>${so ? '' : '<p class="dica">Só os serviços entram nesta nota. Produto sai em nota de produto.</p>'}${so14(c?.documento) ? '' : '<p class="dica">É MEI e o cliente é pessoa física? Dá para fazer uma nota só no fim do mês: <a href="#/nota-mes" data-fecha>ver a soma do mês</a>.</p>'}<label>Número da nota que saiu<input name="n" inputmode="numeric" maxlength="20" required></label><p class="dica">O número fica nos recados deste serviço. O código do serviço e o imposto são os que o seu contador passou.</p>`,
    aoAbrir(d) { d.addEventListener('click', async (e) => { const b = e.target.closest('[data-copia]'); if (!b) return; try { await navigator.clipboard.writeText(String(L[b.dataset.copia][1])); b.textContent = 'Copiado'; } catch { b.textContent = 'Copie à mão'; } }); },
    async envia(d) { const n = d.n.trim(); if (!n) throw new Error('Digite o número da nota.'); await S.api.inserir('notas', { pedido_id: P.id, texto: `Nota de serviço nº ${n}, emitida no site do governo.` }); await feito('Número da nota guardado nos recados'); } });
}
function blocoServico(P, l) {
  const viva = l.find((x) => x.situacao === 'autorizada') || l.find((x) => x.situacao === 'pendente'), ult = viva || l[0], pronto = ['pronto', 'concluido'].includes(P.etapa);
  return `<section class="bloco nf-bloco ${P.etapa === 'cancelado' && viva?.situacao === 'autorizada' ? 'urge' : ''}"><h2>Nota de serviço (NFS-e)</h2>
    ${ult ? `<p>NFS-e${ult.numero ? ` nº ${ult.numero}` : ''} ${etq(ult.situacao)}${ult.ambiente === 'homologacao' ? ' <span class="etq nf-teste">Teste</span>' : ''}</p>${ult.situacao === 'rejeitada' && ult.motivo ? `<p class="dica tarde">${esc(ult.motivo)}</p>` : ''}` : `<p class="nada">${pronto || P.etapa === 'cancelado' ? 'Este pedido ainda não tem nota de serviço.' : 'A nota de serviço sai quando o serviço estiver pronto ou entregue.'}</p>`}
    ${P.etapa === 'cancelado' && viva?.situacao === 'autorizada' ? '<p class="tarde">O pedido foi cancelado, mas a nota de serviço continua autorizada. Cancele a nota também.</p>' : ''}
    <div class="pilha">${ult ? `<button class="bt" data-a="nfVer" data-id="${ult.id}">Ver a nota</button>` : ''}${!viva && pronto && podeEmitir() ? `<button class="bt ${ult ? '' : 'bt-pri'}" data-a="nfsEmitir">${ico('pedidos')}${ult ? 'Emitir de novo' : 'Emitir nota de serviço'}</button><button class="bt" data-a="nfsGov">Emitir de graça no site do governo</button>` : ''}</div></section>`;
}
function blocoProduto(P, l) {
  const viva = l.find((x) => x.situacao === 'autorizada') || l.find((x) => x.situacao === 'pendente'), ult = viva || l[0];
  return `<section class="bloco nf-bloco ${P.etapa === 'cancelado' && viva?.situacao === 'autorizada' ? 'urge' : ''}"><h2>Nota fiscal</h2>
    ${ult ? `<p>${TIPO[ult.tipo]}${ult.numero ? ` nº ${ult.numero}` : ''} ${etq(ult.situacao)}${ult.ambiente === 'homologacao' ? ' <span class="etq nf-teste">Teste</span>' : ''}</p>${ult.situacao === 'rejeitada' && ult.motivo ? `<p class="dica tarde">${esc(ult.motivo)}</p>` : ''}` : '<p class="nada">Esta venda ainda não tem nota.</p>'}
    ${P.etapa === 'cancelado' && viva?.situacao === 'autorizada' ? '<p class="tarde">A venda foi cancelada, mas a nota continua autorizada. Cancele a nota também.</p>' : ''}
    <div class="pilha">${ult ? `<button class="bt" data-a="nfVer" data-id="${ult.id}">Ver a nota</button>` : ''}${!viva && P.etapa !== 'cancelado' && podeEmitir() ? `<button class="bt ${ult ? '' : 'bt-pri'}" data-a="nfEmitir">${ico('pedidos')}${ult ? 'Emitir de novo' : 'Emitir nota'}</button>` : ''}</div></section>`;
}
export const acoesNota = (P) => ({
  nfEmitir: () => emitirNota(P().id, () => { mudou(P().id); desenhar(true); }),
  nfsEmitir: () => emitirNfse({ pedidoId: P().id }, () => { mudou(P().id); desenhar(true); }),
  nfsGov: () => notaGov(P()),
  nfVer: (b) => verNota(b.dataset.id, () => { mudou(P().id); desenhar(true); }),
});

// ============================================================ tela: Notas fiscais
const L = { f: { mes: mesAgora(), situacao: '', tipo: '', texto: '' }, r: null, erro: '' };
const lerLista = async (pular = 0) => { try { const r = await S.api.rpc('fiscal_notas_lista', { p_espaco: S.espaco, f: { ...L.f, pular, limite: 50 } }); if (pular) L.r.linhas.push(...r.linhas); else L.r = r; L.erro = ''; } catch (e) { L.erro = e.message; } desenhar(true); };
const notas = {
  entra({ q } = {}) { if (q?.get('situacao')) L.f.situacao = q.get('situacao'); L.r = null; if (veNota()) { estado(true).then(() => desenhar(true)).catch(() => {}); lerLista(); } },
  render() {
    if (!veNota()) return semCargo('Notas fiscais'); const e = FS.est, r = L.r, s = r?.soma;
    return `<header class="cab"><h1>Notas fiscais</h1><div class="cab-dir">${e?.pode?.mensal && e.nfse ? `<a class="bt" href="#/fiscal-servicos-mes">${ico('repete')}Notas de serviço do mês</a>` : ''}${e?.pode?.arquivo ? `<a class="bt" href="#/fiscal-mes">${ico('baixar')}Arquivo do mês</a>` : ''}${e?.pode?.config ? `<a class="bt" href="#/fiscal-config">${ico('ajustes')}Emissor</a>` : ''}</div></header>
    ${faixaAmb(e)}${e && !e.ligado ? desligado(e) : ''}${e?.sem_fiscal && e.pode.produtos ? `<p class="dica nf-falta">${ico('urgente')}<a href="#/fiscal-produtos">${plural(e.sem_fiscal, 'produto está', 'produtos estão')} sem dados fiscais</a>: venda com eles não sai com nota.</p>` : ''}
    ${e?.contingencia_pendente ? `<p class="dica nf-falta">${ico('urgente')}${plural(e.contingencia_pendente, 'NFC-e emitida', 'NFC-e emitidas')} em contingência, esperando o emissor transmitir à SEFAZ${e.contingencia_perto ? `; <b class="tarde">${plural(e.contingencia_perto, 'passou', 'passaram')} de 20 horas</b>: abra a nota e toque em "Atualizar situação"` : ''}.</p>` : ''}
    ${s ? `<div class="tres-n"><div><b>${brl(s.autorizada)}</b><span>em notas autorizadas</span></div><div><b>${s.qtd.autorizada || 0}</b><span>autorizadas</span></div><div><b class="${s.qtd.rejeitada ? 'deve' : ''}">${s.qtd.rejeitada || 0}</b><span>rejeitadas</span></div><div><b>${s.qtd.pendente || 0}</b><span>esperando a SEFAZ</span></div></div>` : ''}
    <div class="filtros"><label class="so-leitor" for="nf-mes">Mês</label><input id="nf-mes" type="month" data-nf-f="mes" value="${L.f.mes}" max="${mesAgora()}"><label class="so-leitor" for="nf-tp">Tipo</label><select id="nf-tp" data-nf-f="tipo"><option value="">Todas as notas</option><option value="nfce" ${L.f.tipo === 'nfce' ? 'selected' : ''}>Só NFC-e</option><option value="nfe" ${L.f.tipo === 'nfe' ? 'selected' : ''}>Só NF-e</option><option value="nfse" ${L.f.tipo === 'nfse' ? 'selected' : ''}>Só NFS-e (serviço)</option></select>
      <label class="so-leitor" for="nf-q">Buscar</label><input id="nf-q" type="search" data-nf-f="texto" placeholder="Número, venda, contrato, cliente ou chave" value="${esc(L.f.texto)}"></div>
    <div class="filtros"><div class="troca nf-sit" role="group" aria-label="Situação">${[['', 'Todas'], ['autorizada', 'Autorizadas'], ['pendente', 'Esperando'], ['rejeitada', 'Rejeitadas'], ['cancelada', 'Canceladas']].map(([k, n]) => `<button data-a="sit" data-v="${k}" aria-pressed="${L.f.situacao === k}">${n}</button>`).join('')}</div></div>
    ${L.erro ? `<p class="vazio tarde">${esc(L.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab nf-tab"><thead><tr><th>Nota</th><th>Origem</th><th>Cliente</th><th class="d">Valor</th><th>Situação</th><th></th></tr></thead><tbody>${r.linhas.map((x) => `<tr><td data-l="Nota">${TIPO[x.tipo]} ${x.numero || '—'}<small>${dataBR(x.criado)} ${horaBR(x.criado)}${x.ambiente === 'homologacao' ? ' · teste' : ''}</small></td><td data-l="Origem">${origem(x)}</td><td data-l="Cliente">${esc(x.destinatario?.nome || x.cliente || 'Consumidor')}</td><td class="d" data-l="Valor">${brl(x.valor)}</td><td data-l="Situação">${etq(x.situacao)}${contEtq(x)}${x.situacao === 'rejeitada' && x.motivo ? `<small class="nf-mot">${esc(x.motivo.slice(0, 90))}</small>` : ''}</td><td class="ac"><button class="link" data-a="ver" data-id="${x.id}">Ver</button></td></tr>`).join('') || `<tr><td colspan="6" class="nada">${L.f.situacao || L.f.tipo || L.f.texto ? 'Nenhuma nota com esse filtro.' : 'Nenhuma nota neste mês. A nota sai pelo botão "Emitir nota" da venda rápida ou do pedido, e a de serviço por "Emitir nota de serviço".'}</td></tr>`}</tbody></table></div>${r.total > r.linhas.length ? `<button class="bt" data-a="mais">Mostrar mais (${r.total - r.linhas.length})</button>` : ''}`}`;
  },
  muda(t) { if (t.dataset.nfF && t.dataset.nfF !== 'texto') { L.f[t.dataset.nfF] = t.value; lerLista(); } },
  digita(t) { if (t.dataset.nfF === 'texto') { L.f.texto = t.value; clearTimeout(L.tm); L.tm = setTimeout(() => lerLista(), 350); } },
  acoes: { sit(b) { L.f.situacao = b.dataset.v; lerLista(); }, mais: () => lerLista(L.r.linhas.length), ver: (b) => verNota(b.dataset.id, () => lerLista()) },
};

// o que a prefeitura exige (lido do emissor) e o que a empresa precisa fazer no painel do Focus
const ST_CID = { ativo: 'Funcionando no emissor', fora_do_ar: 'Fora do ar agora', pausado: 'Pausado no emissor', em_implementacao: 'Em implantação no emissor', em_reimplementacao: 'Em reimplantação no emissor', inativo: 'Desligado no emissor', nao_implementado: 'O emissor ainda não atende' };
function cidadeBloco(e, g) {
  const c = e.nfse_cidade, pode = g && e.ligado && e.municipio_ibge;
  const bt = pode ? `<button type="button" class="bt" data-a="cidade">${ico('busca')}${c ? 'Consultar de novo' : 'Ver o que a prefeitura exige'}</button>` : '';
  if (!c) return `<div class="nf-cidade"><h3>O que a sua prefeitura exige</h3><p class="dica">${e.ligado ? (e.municipio_ibge ? 'O Anshar pergunta ao emissor: se a cidade pede certificado ou login da prefeitura, se tem ambiente de teste, se cancela pelo sistema e quais campos são obrigatórios.' : 'Salve o código da cidade no IBGE e consulte.') : 'Cole o token do emissor (quadro abaixo) para consultar a cidade.'}</p>${bt}</div>`;
  const obr = [['endereço do cliente', c.exige_endereco], ['CPF ou CNPJ do cliente', c.exige_documento], ['item da lista de serviços', c.exige_item_lista], ['código tributário do município', c.exige_codigo_tributario], ['CNAE', c.exige_cnae]].filter(([, v]) => v === true).map(([t]) => t);
  const ok = c.habilitada !== false && (!c.status || c.status === 'ativo');
  return `<div class="nf-cidade"><h3>O que a prefeitura${c.nome ? ` de ${esc(c.nome)}${c.uf ? `/${esc(c.uf)}` : ''}` : ''} exige</h3>
    ${c.simulada ? '<p class="nf-amb">Demonstração: resposta simulada. Com a conta ligada, quem responde é o emissor da empresa.</p>' : ''}
    ${ok ? '' : `<p class="nf-motivo tarde">${c.habilitada === false ? 'O emissor ainda não emite NFS-e nesta cidade. Até lá, a nota de serviço sai no portal da prefeitura.' : `${ST_CID[c.status] || esc(c.status)}.${c.previsao ? ` Previsão de volta: ${dataBR(c.previsao)}.` : ''} Enquanto isso, emita no portal da prefeitura.`}</p>`}
    <dl class="fatos">${[['Situação no emissor', esc(ST_CID[c.status] || c.status || 'O emissor não informa')], c.provedor && ['Sistema da prefeitura', esc(c.provedor)],
      ['Certificado digital A1', c.certificado === true ? 'Exige (suba no painel do Focus)' : c.certificado === false ? 'Não exige: a prefeitura costuma pedir login e senha do portal' : 'O emissor não informa'],
      ['Ambiente de teste', sim(c.homologacao, 'Tem: dá para testar antes', 'Não tem: a 1ª nota já vale (teste com valor baixo e cancele)')], ['Cancelar pelo sistema', sim(c.cancelamento, 'Sim', 'Não: cancela no portal da prefeitura')],
      ['Campos obrigatórios', obr.length ? obr.join(', ') : 'Nenhum além do básico (o emissor confere na hora)'], ['Consultado em', `${dataBR(c.consultado)} ${horaBR(c.consultado)}`]].filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <ul class="nf-passos"><li>Login e senha do portal da prefeitura, quando ela pede: cadastre no painel do Focus (dados da empresa). O Anshar não guarda essa senha.</li><li>Série e número do RPS: o Focus numera sozinho; a série, se a prefeitura usar, fica no painel do Focus.</li><li>Algumas prefeituras pedem para liberar o uso do webservice ou do RPS: isso se pede na própria prefeitura.</li></ul>${bt}</div>`;
}

// ============================================================ tela: Nota fiscal · emissor (Administração)
const C = { erro: '' };
const SN_ATIV = { '01': 'Venda de mercadoria (revenda ou fabricação própria)', '02': 'Outros bens, sem ICMS', '03': 'Venda de fabricação própria, Zona Franca de Manaus', '04': 'Outros bens, Zona Franca de Manaus, sem ICMS', 90: 'Operação sem tributação' };
const config = {
  entra() { if (pode('admin')) estado(true).then(() => desenhar(true)).catch((e) => { C.erro = e.message; desenhar(true); }); },
  render() {
    if (!pode('admin')) return semCargo('Nota fiscal: emissor'); const e = FS.est; if (C.erro) return `<header class="cab"><h1>Nota fiscal: emissor</h1></header><p class="vazio tarde">${esc(C.erro)}</p>`; if (!e) return '<header class="cab"><h1>Nota fiscal: emissor</h1></header><p class="nada">Buscando…</p>';
    const g = S.ctx.grava, dis = g ? '' : 'disabled', mun = false, cn = e.cnpj || (soDoc(S.cfg.documento).length === 14 ? soDoc(S.cfg.documento) : ''), tk = (a) => (e['token_' + a] ? `<b class="nf-sim">${ico('ok')}Colado${e.ambiente === a && e.token_fim ? `, termina em ${esc(e.token_fim)}` : ''}</b>` : '<span class="tarde">Não colado</span>');
    return `<header class="cab"><h1>Nota fiscal: emissor</h1><div class="cab-dir"><a class="bt" href="#/fiscal">Notas fiscais</a></div></header>${faixaAmb(e)}
    <div class="nf-grade"><section class="bloco-p"><h2>Situação <span>${e.ligado ? 'ligado' : 'ainda não ligado'}</span></h2><dl class="fatos">${[['Emissor', 'Focus NFe'], ['Ambiente', e.ambiente === 'producao' ? '<b>Produção (vale de verdade)</b>' : 'Homologação (teste)'], ['Regime', 'Simples Nacional'], ['Token de homologação', tk('homologacao')], ['Token de produção', tk('producao')], ['CSC da NFC-e', e.csc ? `<b class="nf-sim">${ico('ok')}Guardado</b>` : 'Não guardado'], ['Nota de serviço (NFS-e)', e.nfse_ligada ? `<b class="nf-sim">${ico('ok')}Ligada (${e.nfse_padrao === 'municipal' ? 'sistema da prefeitura' : 'padrão nacional'})</b>` : e.nfse && e.nfse_padrao === 'municipal' && e.municipio_ibge && !e.im ? '<span class="tarde">Falta a inscrição municipal</span>' : e.nfse ? '<span class="tarde">Falta o código da cidade</span>' : 'Desligada'], ['Nota de teste autorizada', e.testou ? `<b class="nf-sim">${ico('ok')}Sim</b>` : 'Ainda não'], ['Produtos sem dados fiscais', e.sem_fiscal ? `<a href="#/fiscal-produtos">${e.sem_fiscal}</a>` : 'Nenhum']].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      ${g ? `<div class="pilha">${e.ambiente === 'producao' ? '<button class="bt" data-a="amb" data-v="homologacao">Voltar para teste (homologação)</button>' : `<button class="bt ${e.testou && e.token_producao ? 'bt-pri' : ''}" data-a="amb" data-v="producao">Passar para produção</button>`}</div>` : ''}</section>
      <section class="bloco-p"><h2>Como ligar</h2><ol class="nf-passos"><li>Crie a conta da empresa no <b>Focus NFe</b> (focusnfe.com.br). O plano é pago pela empresa, direto a eles; para NFC-e começa por volta de R$ 63 por mês.</li><li>No painel do Focus, cadastre a empresa, suba o certificado digital A1 e, para NFC-e, o CSC que a SEFAZ do seu estado dá.</li><li>Copie os tokens (teste e produção) e cole aqui embaixo.</li><li>Emita uma nota de teste numa venda, mostre ao contador e só então passe para produção.</li></ol><p class="dica">O certificado fica no emissor, não no Anshar. O token fica guardado só no servidor: depois de colado, ninguém vê de novo, nem o administrador.</p>
      <h3>Se a SEFAZ ou a internet cair</h3><p class="dica">Se a SEFAZ cair, a NFC-e sai em contingência automática pelo emissor, e ele transmite quando ela voltar; o Anshar mostra e avisa se passar perto do prazo. Se a internet da loja cair, a venda fica guardada no aparelho e a nota fica pendente até a internet voltar. Recomendamos um chip 4G de reserva no caixa.</p></section></div>
    <form class="bloco-p nf-form" data-f="cfg"><h2>Dados fiscais da empresa</h2><div class="dois"><label>CNPJ<input name="cnpj" value="${esc(fmtDoc(cn))}" autocapitalize="characters" maxlength="18" required ${dis}></label><label>Razão social<input name="razao" value="${esc(e.razao || S.cfg.nome || '')}" maxlength="120" ${dis}></label></div>
      <div class="dois"><label>Inscrição estadual<input name="ie" value="${esc(e.ie || '')}" maxlength="20" placeholder="Só números, ou ISENTO" ${dis}></label><label>Estado<select name="uf" required ${dis}><option value="">Escolha</option>${UFS.map((u) => `<option ${u === e.uf ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div>
      <div class="dois"><label>Inscrição municipal (se a empresa tem)<input name="im" value="${esc(e.im || '')}" maxlength="20" ${dis}></label><label>Regime<select name="regime" disabled><option>Simples Nacional</option></select></label></div>
      <fieldset class="nf-tipo"><legend>Notas que a empresa emite</legend><label><input type="checkbox" name="nfce" ${e.nfce ? 'checked' : ''} ${dis}> NFC-e (cupom do consumidor)</label><label><input type="checkbox" name="nfe" ${e.nfe ? 'checked' : ''} ${dis}> NF-e (nota de venda com destinatário)</label></fieldset>
      <details class="nf-mais"><summary>Mais opções (o contador confirma)</summary><div class="dois"><label>Natureza da operação<input name="natureza" value="${esc(e.natureza)}" maxlength="60" ${dis}></label><label>CST do PIS e da COFINS na NF-e<input name="pis_cofins" value="${esc(e.pis_cofins)}" inputmode="numeric" maxlength="2" ${dis}></label></div><label>Identificador do CSC (NFC-e)<input name="csc_id" value="${esc(e.csc_id || '')}" inputmode="numeric" maxlength="6" ${dis}></label><p class="dica">No Simples Nacional o CST de PIS e COFINS costuma ser 49. A nota de serviço (NFS-e) se liga no quadro abaixo.</p></details>
      ${g ? '<button class="bt bt-pri">Salvar dados fiscais</button>' : ''}</form>
    ${e.cnpj ? `<form class="bloco-p nf-form" data-f="sn"><h2>Impostos novos: IBS e CBS <span>${e.sn_ibs != null ? 'preenchido' : 'a partir de 01/03/2027'}</span></h2><p>Em 1º de março de 2027, a nota de venda do Simples Nacional passa a levar estas duas alíquotas em cada produto. O contador informa os números.</p>
      <label>Atividade no Simples<select name="atividade" ${dis}>${Object.entries(SN_ATIV).map(([k, t]) => `<option value="${k}" ${k === (e.sn_atividade || '01') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <div class="dois">${[['ibs', 'IBS', '0,01'], ['cbs', 'CBS', '0,85']].map(([k, t, x]) => `<label>Alíquota efetiva do ${k === 'cbs' ? 'imposto CBS' : 'imposto IBS'} (%)<input name="${k}" value="${e['sn_' + k] != null ? esc(String(Number(e['sn_' + k])).replace('.', ',')) : ''}" inputmode="decimal" maxlength="7" placeholder="Ex.: ${x}" ${dis}></label>`).join('')}</div>
      <p class="dica">A alíquota efetiva muda com o faturamento dos últimos 12 meses, então confira com o contador todo mês${e.sn_em ? `. Última conferência: ${esc(String(e.sn_em).split('-').reverse().join('/'))}` : ''}. Até fevereiro os campos entram só na nota de teste. MEI não preenche.</p>
      ${g ? '<button class="bt bt-pri">Salvar impostos novos</button>' : ''}</form>` : ''}
    <form class="bloco-p nf-form" data-f="nfse"><h2>Nota de serviço (NFS-e)</h2><p>Para empresa que presta serviço: a nota sai do pedido pronto ou entregue e da mensalidade do contrato de manutenção, pelo mesmo emissor e pelo mesmo botão.</p>
      ${e.nfse && e.nfse_padrao === 'municipal' && e.municipio_ibge && !e.im ? `<p class="nf-motivo tarde">${SEM_IM}</p>` : ''}
      <fieldset class="nf-tipo"><legend>Ligar</legend><label><input type="checkbox" name="nfse" ${e.nfse ? 'checked' : ''} ${dis}> Emitir nota de serviço (NFS-e)</label></fieldset>
      <div class="dois"><label>Código da cidade da empresa no IBGE<input name="municipio_ibge" value="${esc(e.municipio_ibge || '')}" inputmode="numeric" maxlength="7" placeholder="Ex.: 3550308 (São Paulo)" ${dis}></label><input type="hidden" name="nfse_padrao" value="nacional"><label>Enquadramento no Simples<select name="nfse_simples" ${dis}><option value="3" ${e.nfse_simples !== '2' ? 'selected' : ''}>ME ou EPP</option><option value="2" ${e.nfse_simples === '2' ? 'selected' : ''}>MEI</option></select></label></div>
      <p class="dica">A nota sai pelo Emissor Nacional, em qualquer cidade. Desde 01/11/2026 é a regra para toda empresa do Simples Nacional (Resolução CGSN 191/2026); a nota feita no sistema da prefeitura é recusada.</p>
      <div class="dois"><label>Alíquota do ISS (%)<input name="nfse_aliquota" value="${e.nfse_aliquota != null ? esc(String(e.nfse_aliquota).replace('.', ',')) : ''}" inputmode="decimal" maxlength="5" placeholder="Ex.: 2" ${dis}></label></div>
      <div data-modo="nacional" ${mun ? 'hidden' : ''}><div class="dois"><label>Código do serviço padrão (tributação nacional)<input name="nfse_codigo" value="${esc(e.nfse_codigo || '')}" inputmode="numeric" maxlength="8" placeholder="6 números, ex.: 140101" ${dis}></label><label>Código municipal do serviço (se a prefeitura pedir)<input name="nfse_codigo_municipal" value="${esc(e.nfse_codigo_municipal || '')}" maxlength="3" ${dis}></label></div>
        <p class="dica">${CONTADOR_S} No painel do Focus, ligue a NFS-e Nacional da empresa.</p></div>
      <div data-modo="municipal" ${mun ? '' : 'hidden'}><div class="dois"><label>Item da lista de serviços (LC 116)<input name="nfse_item_lista" value="${esc(e.nfse_item_lista || '')}" maxlength="10" placeholder="Ex.: 14.01" ${dis}></label><label>Código tributário do município (se a prefeitura usar)<input name="nfse_codigo_tributario" value="${esc(e.nfse_codigo_tributario || '')}" maxlength="20" ${dis}></label></div>
        <div class="dois"><label>CNAE do serviço (se a prefeitura pedir)<input name="nfse_cnae" value="${esc(e.nfse_cnae || '')}" inputmode="numeric" maxlength="9" placeholder="7 números" ${dis}></label><label>Natureza da operação<select name="nfse_natureza" ${dis}>${Object.entries(NATUREZA_NFSE).map(([k, t]) => `<option value="${k}" ${String(e.nfse_natureza || '1') === k ? 'selected' : ''}>${k} · ${t}</option>`).join('')}</select></label></div>
        <label>Regime especial de tributação<select name="nfse_regime_especial" ${dis}><option value="">Pelo enquadramento (MEI ou ME/EPP)</option>${Object.entries(REGIME_ESPECIAL).map(([k, t]) => `<option value="${k}" ${e.nfse_regime_especial === k ? 'selected' : ''}>${k} · ${t}</option>`).join('')}</select></label>
        <p class="dica">${CONTADOR_M} No painel do Focus, deixe ligada a "NFSe" (a da prefeitura) e desligada a "NFSe Nacional".</p>
        ${cidadeBloco(e, g)}</div>
      <fieldset class="nf-tipo"><legend>Retenção do ISS</legend><label><input type="checkbox" name="nfse_retem_pj" ${e.nfse_retem_pj ? 'checked' : ''} ${dis}> Cliente empresa (CNPJ) retém o ISS</label></fieldset>
      <p class="dica">Cada serviço pode ter códigos e alíquota próprios em <a href="#/fiscal-servicos">Dados fiscais dos serviços</a>; em branco, vale o padrão daqui.</p>
      ${g ? '<button class="bt bt-pri">Salvar nota de serviço</button>' : ''}</form>
    <form class="bloco-p nf-form" data-f="tk"><h2>Token do emissor</h2><p>Cole o token da conta da empresa no Focus NFe. Ele é guardado só no servidor e nunca volta para esta tela.</p>
      <div class="dois"><label>Ambiente<select name="amb" ${dis}><option value="homologacao">Homologação (teste)</option><option value="producao">Produção</option></select></label><label>Token<input name="token" type="password" autocomplete="off" spellcheck="false" maxlength="200" placeholder="Cole aqui" ${dis}></label></div>
      <label>CSC da NFC-e (opcional; o emissor também pode guardar)<input name="csc" type="password" autocomplete="off" spellcheck="false" maxlength="60" ${dis}></label>
      ${g ? `<div class="pilha"><button class="bt bt-pri">Guardar token</button>${e.token_homologacao || e.token_producao ? '<button type="button" class="link perigo" data-a="tira">Tirar um token</button>' : ''}</div>` : ''}</form>`;
  },
  envia: {
    async sn(d) { FS.est = await S.api.rpc('fiscal_simples_salvar', { p_espaco: S.espaco, p: { atividade: d.atividade, ibs: d.ibs, cbs: d.cbs } }); desenhar(true); toast('Impostos novos salvos'); },
    async cfg(d) { const p = { cnpj: soDoc(d.cnpj), razao: d.razao, ie: d.ie, uf: d.uf, im: d.im, nfce: !!d.nfce, nfe: !!d.nfe, natureza: d.natureza, pis_cofins: d.pis_cofins, csc_id: d.csc_id, ambiente: FS.est.ambiente };
      if (!p.nfce && !p.nfe && !FS.est.nfse) throw new Error('Marque pelo menos um tipo de nota.'); FS.est = await S.api.rpc('fiscal_salvar', { p_espaco: S.espaco, p }); desenhar(true); toast('Dados fiscais salvos'); },
    async nfse(d) { const p = { ...FS.est, nfse: !!d.nfse, municipio_ibge: so(d.municipio_ibge), nfse_padrao: d.nfse_padrao, nfse_simples: d.nfse_simples, nfse_codigo: so(d.nfse_codigo), nfse_codigo_municipal: d.nfse_codigo_municipal.trim(), nfse_aliquota: d.nfse_aliquota.trim(), nfse_retem_pj: !!d.nfse_retem_pj,
        nfse_item_lista: d.nfse_item_lista.trim(), nfse_codigo_tributario: d.nfse_codigo_tributario.trim(), nfse_cnae: so(d.nfse_cnae), nfse_natureza: d.nfse_natureza, nfse_regime_especial: d.nfse_regime_especial };
      delete p.nfse_cidade;
      FS.est = await S.api.rpc('fiscal_salvar', { p_espaco: S.espaco, p }); desenhar(true); toast(FS.est.nfse_ligada ? 'Nota de serviço ligada' : 'Nota de serviço salva'); },
    async tk(d, f) { if (!d.token.trim() && !d.csc.trim()) throw new Error('Cole o token ou o CSC.'); FS.est = await S.api.rpc('fiscal_token', { p_espaco: S.espaco, p_ambiente: d.amb, p_token: d.token.trim() || null, p_csc: d.csc.trim() || null }); f.reset(); desenhar(true); toast('Guardado no servidor'); },
  },
  muda(t) { if (t.matches('[data-nfse-modo]')) $$('[data-modo]', t.form).forEach((x) => { x.hidden = x.dataset.modo !== t.value; }); },
  acoes: {
    async cidade(b) { b.disabled = true; try { FS.est = await fiscal({ acao: 'cidade', espaco: S.espaco }); FS.quando = Date.now(); toast('Cidade consultada no emissor'); } finally { b.disabled = false; } desenhar(true); },
    async amb(b) { const e = FS.est, v = b.dataset.v; if (v === 'producao' && !(await confirma('Passar para produção?', 'Daqui em diante as notas valem de verdade para a SEFAZ e para o cliente. Confira com o contador se os dados fiscais dos produtos estão certos.', 'Passar para produção', false))) return;
      FS.est = await S.api.rpc('fiscal_salvar', { p_espaco: S.espaco, p: { ...e, ambiente: v } }); desenhar(true); toast(v === 'producao' ? 'Produção ligada: as notas valem de verdade' : 'Voltou para o ambiente de teste'); },
    tira() { janela({ titulo: 'Tirar um token', botao: 'Tirar o token', perigo: true, corpo: '<label>Qual<select name="a"><option value="homologacao">Homologação (teste)</option><option value="producao">Produção</option></select></label><p class="dica">Sem o token daquele ambiente, a nota não sai até colar de novo.</p>', async envia(d) { FS.est = await S.api.rpc('fiscal_token', { p_espaco: S.espaco, p_ambiente: d.a, p_token: '' }); desenhar(true); toast('Token tirado'); } }); },
  },
};

// ============================================================ tela: Dados fiscais dos produtos (edição em massa)
const abas = (k) => (podeServ() ? `<nav class="troca" aria-label="Dados fiscais"><a href="#/fiscal-produtos" ${k === 'p' ? 'aria-current="page"' : ''}>Produtos</a><a href="#/fiscal-servicos" ${k === 's' ? 'aria-current="page"' : ''}>Serviços</a></nav>` : '');
const PR = { qual: 'faltando', texto: '', r: null, pular: 0, marc: new Set(), ed: new Map(), erro: '' };
const POR_PAG = 100;
const lerProd = async () => { try { PR.r = await S.api.rpc('fiscal_produtos', { p_espaco: S.espaco, f: { qual: PR.qual, texto: PR.texto, pular: PR.pular, limite: POR_PAG } }); PR.erro = ''; } catch (e) { PR.erro = e.message; } desenhar(true); };
const valor = (x, k) => (PR.ed.get(x.id)?.[k] ?? x[k === 'unidade' ? 'unid_fiscal' : k] ?? (k === 'unidade' ? String(x.unidade || 'UN').toUpperCase() : k === 'origem' ? 0 : ''));
const podeProd = () => pode('estoque') || pode('admin');
const produtos = {
  get editando() { return PR.ed.size > 0; },
  entra({ q } = {}) { if (q?.get('f') === 'todos') PR.qual = 'todos'; PR.pular = 0; PR.r = null; PR.marc.clear(); PR.ed.clear(); if (podeProd()) lerProd(); },
  render() {
    if (!podeProd()) return semCargo('Dados fiscais dos produtos'); const r = PR.r, g = S.ctx.grava, todos = r?.linhas.length && r.linhas.every((x) => PR.marc.has(x.id));
    const sel = (n, op, v, id, rot) => `<label class="so-leitor" for="${n}-${id}">${rot}</label><select id="${n}-${id}" data-pf="${n}" data-id="${id}" ${g ? '' : 'disabled'}>${op.map(([k, t]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const opCs = [['', 'Escolha'], ...Object.entries(CSOSN)], opOr = ORIGEM.map((t, i) => [i, t]);
    return `<header class="cab"><h1>Dados fiscais dos produtos</h1>${r ? `<div class="cab-dir">${abas('p')}<span class="nf-cont">${r.faltando ? plural(r.faltando, 'produto sem dados fiscais', 'produtos sem dados fiscais') : 'Todos os produtos têm dados fiscais'}</span></div>` : ''}</header>
    <p class="dica nf-contador">${CONTADOR} Mande esta lista ao contador e preencha com o que ele passar.</p>
    ${r ? blocoSt(r, g) : ''}
    <div class="filtros"><div class="troca nf-sit" role="group" aria-label="Mostrar"><button data-a="qual" data-v="faltando" aria-pressed="${PR.qual === 'faltando'}">Sem dados fiscais${r ? ` (${r.faltando})` : ''}</button><button data-a="qual" data-v="st_sem_cest" aria-pressed="${PR.qual === 'st_sem_cest'}">Com ST sem CEST${r ? ` (${r.st_sem_cest})` : ''}</button><button data-a="qual" data-v="todos" aria-pressed="${PR.qual === 'todos'}">Todos os produtos</button></div><label class="so-leitor" for="pf-q">Buscar</label><input id="pf-q" type="search" data-pq placeholder="Nome, código, categoria ou NCM" value="${esc(PR.texto)}"></div>
    ${g && PR.marc.size ? `<div class="lote nf-lote" role="region" aria-label="Preencher os marcados"><b>${plural(PR.marc.size, 'marcado', 'marcados')}</b><label>NCM<input id="lt-ncm" inputmode="numeric" maxlength="10" placeholder="8 números"></label><label>CFOP<input id="lt-cfop" inputmode="numeric" maxlength="4" placeholder="5102"></label><label>CSOSN<select id="lt-csosn">${opCs.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label><label>CEST<input id="lt-cest" inputmode="numeric" maxlength="10" placeholder="7 números"></label><label>Origem<select id="lt-origem"><option value="">Não mudar</option>${opOr.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label><label>Unidade<input id="lt-un" maxlength="6" placeholder="UN"></label><button class="bt bt-mini" data-a="lote">Pôr nos marcados</button><button class="link" data-a="desmarca">Desmarcar</button></div>` : ''}
    ${PR.erro ? `<p class="vazio tarde">${esc(PR.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab nf-ptab"><thead><tr><th class="nf-chk"><label class="so-leitor" for="pf-todos">Marcar todos</label><input type="checkbox" id="pf-todos" data-pt ${todos ? 'checked' : ''} ${g ? '' : 'disabled'}></th><th>Produto</th><th>NCM</th><th>CFOP</th><th>CSOSN e CEST</th><th>Origem</th><th></th></tr></thead><tbody>${r.linhas.map((x) => `<tr class="${PR.ed.has(x.id) ? 'nf-mudou' : ''}"><td class="nf-chk"><label class="so-leitor" for="pm-${x.id}">Marcar ${esc(x.nome)}</label><input type="checkbox" id="pm-${x.id}" data-pm="${x.id}" ${PR.marc.has(x.id) ? 'checked' : ''} ${g ? '' : 'disabled'}></td>
      <td data-l="Produto"><b>${esc(x.nome)}</b><small>${esc([x.codigo, x.categoria].filter(Boolean).join(' · '))}${x.tem ? '' : ' · <span class="tarde">sem dados fiscais</span>'}</small>${resumoSt(x)}</td>
      <td data-l="NCM"><label class="so-leitor" for="ncm-${x.id}">NCM de ${esc(x.nome)}</label><input id="ncm-${x.id}" class="nf-in" data-pf="ncm" data-id="${x.id}" value="${esc(valor(x, 'ncm'))}" inputmode="numeric" maxlength="10" ${g ? '' : 'disabled'}></td>
      <td data-l="CFOP"><label class="so-leitor" for="cfop-${x.id}">CFOP de ${esc(x.nome)}</label><input id="cfop-${x.id}" class="nf-in nf-in4" data-pf="cfop" data-id="${x.id}" value="${esc(valor(x, 'cfop'))}" inputmode="numeric" maxlength="4" placeholder="5102" ${g ? '' : 'disabled'}></td>
      <td data-l="CSOSN e CEST">${sel('csosn', opCs, valor(x, 'csosn'), x.id, `CSOSN de ${esc(x.nome)}`)}${String(valor(x, 'csosn')) === '500' || valor(x, 'cest') ? `<label class="so-leitor" for="cest-${x.id}">CEST de ${esc(x.nome)}</label><input id="cest-${x.id}" class="nf-in nf-cest ${String(valor(x, 'csosn')) === '500' && !CEST_OK(valor(x, 'cest')) ? 'nf-falta-in' : ''}" data-pf="cest" data-id="${x.id}" value="${esc(fmtCest(valor(x, 'cest')))}" inputmode="numeric" maxlength="10" placeholder="CEST" ${g ? '' : 'disabled'}>` : ''}</td><td data-l="Origem">${sel('origem', opOr, valor(x, 'origem'), x.id, `Origem de ${esc(x.nome)}`)}</td>
      <td class="ac">${g ? `<button class="link" data-a="extra" data-id="${x.id}" aria-label="Unidade, CEST, código de barras e ST retido de ${esc(x.nome)}">Mais</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="7" class="nada">${PR.qual === 'faltando' && !PR.texto ? 'Todos os produtos têm dados fiscais.' : 'Nenhum produto com esse filtro.'}</td></tr>`}</tbody></table></div>
      <nav class="nf-pag" aria-label="Páginas"><span>${r.total ? `${PR.pular + 1} a ${Math.min(PR.pular + POR_PAG, r.total)} de ${r.total}` : ''}</span><span><button class="bt bt-mini" data-a="pag" data-v="-1" ${PR.pular ? '' : 'disabled'}>Anteriores</button><button class="bt bt-mini" data-a="pag" data-v="1" ${PR.pular + POR_PAG < r.total ? '' : 'disabled'}>Próximos</button></span></nav>`}
    ${g && PR.ed.size ? `<div class="nf-salva"><span>${plural(PR.ed.size, 'produto alterado', 'produtos alterados')}</span><button class="link" data-a="descarta">Desfazer</button><button class="bt bt-pri" data-a="salva">Salvar ${plural(PR.ed.size, 'produto', 'produtos')}</button></div>` : ''}`;
  },
  digita(t) { if (t.matches('[data-pq]')) { PR.texto = t.value; PR.pular = 0; clearTimeout(PR.tm); PR.tm = setTimeout(() => lerProd(), 350); return; } if (t.dataset.pf && t.tagName === 'INPUT') poe(t.dataset.id, t.dataset.pf, t.value, false); },
  muda(t) { if (t.matches('[data-xml]')) { const a = t.files?.[0]; t.value = ''; if (a) lerXml(a).catch((e) => toast(e.message, 'erro')); return; } if (t.dataset.pf && t.tagName === 'SELECT') poe(t.dataset.id, t.dataset.pf, t.value, true); else if (t.dataset.pm) { if (t.checked) PR.marc.add(t.dataset.pm); else PR.marc.delete(t.dataset.pm); desenhar(true); } else if (t.matches('[data-pt]')) { PR.r.linhas.forEach((x) => (t.checked ? PR.marc.add(x.id) : PR.marc.delete(x.id))); desenhar(true); } },
  acoes: {
    qual(b) { if (PR.ed.size) return toast('Salve ou desfaça as alterações antes de trocar a lista.', 'erro'); PR.qual = b.dataset.v; PR.pular = 0; PR.marc.clear(); lerProd(); },
    pag(b) { if (PR.ed.size) return toast('Salve ou desfaça as alterações antes de mudar de página.', 'erro'); PR.pular = Math.max(0, PR.pular + Number(b.dataset.v) * POR_PAG); PR.marc.clear(); lerProd(); },
    desmarca() { PR.marc.clear(); desenhar(true); }, descarta() { PR.ed.clear(); desenhar(true); },
    lote() { const v = { ncm: so(document.getElementById('lt-ncm')?.value), cfop: so(document.getElementById('lt-cfop')?.value), csosn: document.getElementById('lt-csosn')?.value, origem: document.getElementById('lt-origem')?.value, unidade: (document.getElementById('lt-un')?.value || '').trim().toUpperCase(), cest: so(document.getElementById('lt-cest')?.value) };
      if (v.cest && !CEST_OK(v.cest)) throw new Error('O CEST tem 7 números (ex.: 01.001.00). O contador informa.');
      const k = Object.entries(v).filter(([, x]) => x !== '' && x != null); if (!k.length) throw new Error('Preencha o que vai para os marcados.');
      PR.marc.forEach((id) => k.forEach(([c, x]) => poe(id, c, x, false))); desenhar(true); toast(`Preenchido em ${plural(PR.marc.size, 'produto', 'produtos')}. Confira e salve.`); },
    extra(b) { const x = PR.r.linhas.find((y) => y.id === b.dataset.id); janela({ titulo: x.nome, botao: 'Pôr no produto', corpo: `<label>Unidade na nota (UN, KG, CX, L…)<input name="un" value="${esc(valor(x, 'unidade'))}" maxlength="6"></label><label>CEST (obrigatório para produto com substituição tributária)<input name="cest" value="${esc(fmtCest(valor(x, 'cest')))}" inputmode="numeric" maxlength="10" placeholder="7 números, ex.: 01.001.00"></label><label>Código de barras (GTIN/EAN)<input name="gtin" value="${esc(valor(x, 'gtin'))}" inputmode="numeric" maxlength="14"></label><p class="dica">Sem código de barras, a nota sai com "SEM GTIN".</p>
      <fieldset class="nf-st"><legend>ICMS-ST retido anteriormente (por unidade, da nota de compra)</legend><p class="dica">${String(valor(x, 'csosn')) === '500' ? 'Vai na nota com CSOSN 500.' : '<b>Só vai na nota se o CSOSN for 500.</b>'} Copie da nota de compra dividindo pela quantidade, ou use "Ler nota de compra (XML)". Os quatro primeiros vão juntos; o FCP-ST, se houver, vai junto também. Na dúvida, o contador informa.</p>
      <div class="nf-st-g">${ST_CAMPOS.map(([k, t]) => `<label>${t}<input name="${k}" inputmode="decimal" value="${esc(numBR(valor(x, k), k.endsWith('aliq') ? 2 : 2))}"></label>`).join('')}</div></fieldset>`,
      envia(d) { const c = so(d.cest); if (c && !CEST_OK(c)) throw new Error('O CEST tem 7 números (ex.: 01.001.00). O contador informa.');
        const n = Object.fromEntries(ST_CAMPOS.map(([k]) => [k, decimal(d[k])]));
        if (Object.values(n).some((v) => v !== '' && !(Number(v) >= 0))) throw new Error('Use só números nos valores do ST.');
        const a = ['st_bc', 'st_aliq', 'st_substituto', 'st_valor'].filter((k) => n[k] !== '').length, b = ['fcp_bc', 'fcp_aliq', 'fcp_valor'].filter((k) => n[k] !== '').length;
        if (a && a < 4) throw new Error('O ST retido vai inteiro: base, alíquota, ICMS do substituto e ICMS-ST retido. Preencha os quatro ou deixe os quatro vazios.');
        if (b && b < 3) throw new Error('O FCP-ST retido vai inteiro: base, percentual e valor.');
        poe(x.id, 'unidade', d.un.trim().toUpperCase() || 'UN', false); poe(x.id, 'cest', c, false); poe(x.id, 'gtin', so(d.gtin), false);
        ST_CAMPOS.forEach(([k]) => { const agora = valor(x, k) === '' || valor(x, k) == null ? '' : String(Number(valor(x, k))), nv = n[k] === '' ? '' : String(Number(n[k])); if (nv !== agora) poe(x.id, k, nv, false); }); desenhar(true); } }); },
    async regraSt(b) { const v = await S.api.rpc('fiscal_st_regra', { p_espaco: S.espaco, p_exigir: b.dataset.v }); PR.r.st_exigir = v; desenhar(true); toast(v === 'sempre' ? 'Toda nota com CSOSN 500 vai pedir o ST retido.' : 'O ST retido vai ser pedido só na NF-e para revenda.'); },
    async salva() {
      const linhas = [...PR.ed.keys()].map((id) => { const x = PR.r.linhas.find((y) => y.id === id) || { id }; return { item_id: id, ncm: so(valor(x, 'ncm')), cfop: so(valor(x, 'cfop')), csosn: valor(x, 'csosn'), origem: Number(valor(x, 'origem') || 0), unidade: valor(x, 'unidade'), cest: so(valor(x, 'cest')) || null, gtin: so(valor(x, 'gtin')) || null, ...Object.fromEntries(ST_CAMPOS.filter(([k]) => k in PR.ed.get(id)).map(([k]) => [k, PR.ed.get(id)[k]])) }; });
      const n = await S.api.rpc('fiscal_produtos_salvar', { p_espaco: S.espaco, p_linhas: linhas }); PR.ed.clear(); PR.marc.clear(); FS.quando = 0; toast(`${plural(n, 'produto salvo', 'produtos salvos')}`); await lerProd();
    },
  },
};
// resumo do ST na linha do produto e bloco de explicação no topo
function resumoSt(x) {
  if (String(valor(x, 'csosn')) !== '500') return '';
  const semCest = !CEST_OK(valor(x, 'cest')), tem = !['st_bc', 'st_aliq', 'st_substituto', 'st_valor'].some((k) => valor(x, k) === '' || valor(x, k) == null);
  return `<small class="nf-st-r">${semCest ? '<span class="tarde">Falta o CEST: não sai nota</span> · ' : ''}${tem ? `ST retido: ${brl(Number(valor(x, 'st_valor')))} por unidade${x.st_fonte === 'nota_compra' && !PR.ed.get(x.id)?.st_valor ? ' (da nota de compra)' : ''}` : 'Sem o ST retido anteriormente'}</small>`;
}
function blocoSt(r, g) {
  const sempre = r.st_exigir === 'sempre', adm = r.admin && g;
  return `<details class="nf-st-bloco" ${r.st_sem_cest ? 'open' : ''}><summary>Substituição tributária (ICMS-ST)${r.st_sem_cest ? ` · <span class="tarde">${plural(r.st_sem_cest, 'produto com ST sem CEST', 'produtos com ST sem CEST')}</span>` : r.st ? ` · ${plural(r.st, 'produto com ST', 'produtos com ST')}` : ''}</summary>
    <p>${ST_TXT}</p>
    <p class="nf-st-quando"><b>Quando a nota leva o ST retido anteriormente</b> (base, alíquota, ICMS do substituto e ICMS-ST retido):</p>
    <div class="troca nf-st-regra" role="group" aria-label="Quando a nota leva o ST retido"><button data-a="regraSt" data-v="revenda" aria-pressed="${!sempre}" ${adm ? '' : 'disabled'}>Só na NF-e para revenda</button><button data-a="regraSt" data-v="sempre" aria-pressed="${sempre}" ${adm ? '' : 'disabled'}>Em toda nota com CSOSN 500</button></div>
    <p class="dica">${sempre ? 'A SEFAZ do seu estado pede o ST retido também na NFC-e e na NF-e para consumidor: venda de produto com CSOSN 500 sem esses valores não sai com nota.' : 'Regra nacional: a NF-e para quem vai revender (cliente com inscrição estadual) precisa do ST retido. Na NFC-e e na NF-e para consumidor a nota sai sem ele, com aviso, e leva os valores quando estiverem preenchidos.'} ${adm ? 'Pergunte ao contador qual vale no seu estado.' : 'Quem muda é o administrador, com o contador.'}</p>
    <p class="dica nf-st-201">${ico('urgente')}${ST_201}</p>
    ${g ? `<p><label class="bt">${ico('chegou')}Ler nota de compra (XML)<input type="file" accept=".xml,text/xml,application/xml" data-xml class="so-leitor"></label> <span class="dica">Pega o CEST e o ST retido de cada produto do XML que o fornecedor mandou. Nada é salvo antes de você conferir.</span></p>` : ''}</details>`;
}
// lê o XML da nota de compra no aparelho, acha os produtos no banco e mostra para conferir antes de salvar
async function lerXml(arq) {
  if (arq.size > 5e6) throw new Error('Arquivo grande demais para um XML de nota.');
  const nf = lerNotaCompra(await arq.text());
  const ach = await S.api.rpc('fiscal_produtos_casar', { p_espaco: S.espaco, p_itens: nf.itens.map((i) => ({ n: i.n, gtin: i.gtin, codigo: i.codigo, nome: i.nome })) });
  const M = new Map((ach || []).map((a) => [a.n, a]));
  const L = nf.itens.map((i) => ({ i, m: M.get(i.n), s: stDaCompra(i) }));
  const usaveis = L.filter((l) => l.m && l.s.st);
  const linha = (l, k) => { const { i, m, s } = l, ok = m && m.tem && s.st && Object.values(s.st).every((v) => v != null), dif = m && i.unidade && m.unidade && i.unidade !== String(m.unidade).toUpperCase();
    return `<li class="nf-xml-i ${ok ? '' : 'nf-xml-fora'}"><div><b>${esc(i.nome || 'Item ' + i.n)}</b><small>${esc([i.codigo, i.gtin, i.cst ? 'CST/CSOSN ' + i.cst : ''].filter(Boolean).join(' · '))}</small>
      <small>${m ? `No Anshar: <b>${esc(m.nome)}</b>${m.tem ? (m.csosn === '500' ? '' : ` · <span class="tarde">CSOSN ${esc(m.csosn)} hoje: o ST só vai na nota com 500 (o contador confirma)</span>`) : ' · <span class="tarde">sem dados fiscais: preencha NCM, CFOP e CSOSN antes</span>'}` : '<span class="tarde">Não achei este produto no Anshar (pelo código de barras, código ou nome)</span>'}</small>
      ${s.st ? `<small>Por ${esc(i.unidade || 'unidade')}: base ${numBR(s.st.st_bc)}, alíquota ${numBR(s.st.st_aliq)}%, ICMS do substituto ${numBR(s.st.st_substituto)}, ICMS-ST ${numBR(s.st.st_valor)}${s.fcp ? `, FCP-ST ${numBR(s.fcp.fcp_valor)}` : ''}${i.cest ? ` · CEST ${fmtCest(i.cest)}` : ''}</small>` : ''}
      ${s.avisos.map((a) => `<small class="tarde">${esc(a)}</small>`).join('')}</div>
      ${ok ? `<div class="nf-xml-c"><label><input type="checkbox" name="u${k}" checked> Usar</label>${dif ? `<label>Unidades de venda em 1 ${esc(i.unidade)}<input name="f${k}" inputmode="numeric" value="1" class="curto"></label>` : ''}</div>` : ''}</li>`; };
  janela({ titulo: `Nota de compra ${nf.numero || ''}`.trim(), botao: usaveis.length ? 'Pôr o ST nos produtos marcados' : '', largo: true,
    corpo: `<p>${esc(nf.fornecedor || 'Fornecedor')}${nf.data ? `, ${esc(dataBR(nf.data))}` : ''} · ${plural(nf.itens.length, 'item', 'itens')}, ${plural(usaveis.length, 'com ST para usar', 'com ST para usar')}.</p>
      <p class="dica">Os valores são da nota, divididos pela quantidade comprada. Se a unidade da compra for diferente da de venda (caixa × unidade), diga quantas unidades vêm em cada uma. O CSOSN não muda: quem decide é o contador.</p>
      <ul class="nf-xml">${L.map((l, k) => linha(l, k)).join('')}</ul>`,
    async envia(d) {
      const linhas = L.map((l, k) => ({ l, k })).filter(({ l, k }) => d['u' + k] && l.m?.tem && l.s.st).map(({ l, k }) => { const f = Math.max(Number(String(d['f' + k] || '1').replace(',', '.')) || 1, 1), div = (v) => (v == null ? null : Math.round((v / f) * 1e6) / 1e6);
        const st = l.s.st, fc = l.s.fcp; return { item_id: l.m.id, cest: l.i.cest, st_bc: div(st.st_bc), st_aliq: st.st_aliq, st_substituto: div(st.st_substituto), st_valor: div(st.st_valor), fcp_bc: fc ? div(fc.fcp_bc) : null, fcp_aliq: fc ? fc.fcp_aliq : null, fcp_valor: fc ? div(fc.fcp_valor) : null }; });
      if (!linhas.length) throw new Error('Marque pelo menos um produto.');
      const n = await S.api.rpc('fiscal_st_importar', { p_espaco: S.espaco, p_linhas: linhas, p_nota: nf.chave || nf.numero });
      toast(`ST da nota de compra posto em ${plural(n, 'produto', 'produtos')}.`); PR.ed.clear(); await lerProd();
    } });
}
function poe(id, k, v, redesenha) { const x = PR.r?.linhas.find((y) => y.id === id); if (!x) return; const e = { ...(PR.ed.get(id) || {}) }; e[k] = v; PR.ed.set(id, e); if (redesenha) desenhar(true); else { const s = document.querySelector('.nf-salva span'); if (s) s.textContent = plural(PR.ed.size, 'produto alterado', 'produtos alterados'); else if (PR.ed.size === 1) { const a = document.activeElement?.id; desenhar(true); if (a) document.getElementById(a)?.focus(); } } }

// ============================================================ tela: Arquivo do mês para o contador
const M = { mes: '', r: null, z: null, erro: '' };
const anterior = () => { const [a, m] = mesAgora().split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };
const lerMes = async () => { M.z = null; try { M.r = await S.api.rpc('fiscal_mes', { p_espaco: S.espaco, p_mes: M.mes }); M.erro = ''; } catch (e) { M.erro = e.message; } desenhar(true); };
const podeMes = () => pode('financeiro') || pode('admin');
const mes = {
  entra() { if (!M.mes) M.mes = anterior(); M.r = null; if (podeMes()) lerMes(); },
  render() {
    if (!podeMes()) return semCargo('Arquivo do mês para o contador'); const r = M.r, aut = r?.linhas.filter((x) => x.situacao === 'autorizada' || x.situacao === 'cancelada') || [];
    return `<header class="cab"><h1>Arquivo do mês para o contador</h1></header>
    <p class="dica">Todo mês o contador precisa dos XMLs das notas. Aqui sai a planilha com todas as notas do mês e o arquivo ZIP com os XMLs, que o emissor da empresa junta a partir do dia 2 do mês seguinte.</p>
    <div class="filtros"><label class="nf-mes">Mês<input type="month" data-mes value="${M.mes}" max="${mesAgora()}"></label></div>
    ${M.erro ? `<p class="vazio tarde">${esc(M.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab"><thead><tr><th>Nota</th><th>Ambiente</th><th>Situação</th><th class="d">Quantas</th><th class="d">Valor</th></tr></thead><tbody>${r.resumo.map((x) => `<tr><td data-l="Nota">${TIPO[x.tipo]}</td><td data-l="Ambiente">${x.ambiente === 'producao' ? 'Produção' : 'Teste'}</td><td data-l="Situação">${etq(x.situacao)}</td><td class="d" data-l="Quantas">${x.qtd}</td><td class="d" data-l="Valor">${brl(x.valor)}</td></tr>`).join('') || '<tr><td colspan="5" class="nada">Nenhuma nota neste mês.</td></tr>'}</tbody></table></div>
      <div class="pilha nf-mes-bts">${r.linhas.length ? `<button class="bt" data-a="csv">${ico('baixar')}Baixar a planilha das notas</button>` : ''}${aut.length ? `<button class="bt bt-pri" data-a="zip">${ico('baixar')}Buscar o ZIP dos XMLs no emissor</button>` : ''}</div>
      ${M.z ? (M.z.zip_xml ? `<section class="bloco-p nf-zip"><h2>Arquivo pronto</h2><p><a class="bt bt-pri" href="${esc(M.z.zip_xml)}" target="_blank" rel="noopener">${ico('baixar')}Baixar os XMLs (ZIP)</a>${M.z.zip_danfe ? ` <a class="bt" href="${esc(M.z.zip_danfe)}" target="_blank" rel="noopener">DANFEs (ZIP)</a>` : ''}</p><p class="dica">Mande o ZIP e a planilha ao contador. O link vem do emissor e vale por alguns meses.</p></section>` : `<p class="dica nf-aviso">${esc(M.z.aviso || M.z.erro || '')}</p>`) : ''}
      ${r.linhas.some((x) => x.ambiente === 'homologacao') ? '<p class="dica">Notas de teste (homologação) não valem para a SEFAZ e não vão para o contador.</p>' : ''}`}`;
  },
  muda(t) { if (t.matches('[data-mes]') && /^\d{4}-\d{2}$/.test(t.value)) { M.mes = t.value; lerMes(); } },
  acoes: {
    csv() { baixarCSV(`notas-${M.mes}.csv`, M.r.linhas.map((x) => ({ tipo: TIPO[x.tipo], ambiente: x.ambiente === 'producao' ? 'Produção' : 'Teste', situacao: SIT[x.situacao], numero: x.numero ?? '', serie: x.serie ?? '', chave: x.chave ? `'${x.chave}` : '', valor: x.valor, data: dataBR(x.criado), autorizada_em: dataBR(x.autorizada_em), cancelada_em: dataBR(x.cancelada_em), venda: x.pedido, cliente: x.cliente || '', cpf_cnpj: x.documento ? fmtDoc(x.documento) : '', xml: x.xml_url || '', xml_cancelamento: x.xml_cancelamento_url || '', motivo: x.situacao === 'rejeitada' ? x.motivo || '' : '' }))); },
    async zip() { M.z = await fiscal({ acao: 'arquivo', espaco: S.espaco, mes: M.mes }); desenhar(true); },
  },
};

// ============================================================ tela: Dados fiscais dos serviços (código, alíquota, retenção: o contador informa)
const SV = { texto: '', r: null, pular: 0, ed: new Map(), erro: '' };
const lerServ = async () => { try { SV.r = await S.api.rpc('fiscal_servicos', { p_espaco: S.espaco, f: { texto: SV.texto, pular: SV.pular, limite: POR_PAG } }); SV.erro = ''; } catch (e) { SV.erro = e.message; } desenhar(true); };
const vs = (x, k) => { const v = SV.ed.get(x.id)?.[k] ?? x[k]; return v == null ? '' : k === 'aliquota' ? String(v).replace('.', ',') : String(v); };
const servicosTela = {
  get editando() { return SV.ed.size > 0; },
  entra() { SV.pular = 0; SV.r = null; SV.ed.clear(); if (podeServ()) lerServ(); },
  render() {
    if (!podeServ()) return semCargo('Dados fiscais dos serviços'); const r = SV.r, g = S.ctx.grava, pd = r?.padrao || {}, dis = g ? '' : 'disabled', mun = pd.modo === 'municipal';
    const ali = (x) => `<td data-l="ISS (%)">${inp(x, 'aliquota', 'Alíquota do ISS', `inputmode="decimal" maxlength="5" placeholder="${pd.aliquota != null ? esc(String(pd.aliquota).replace('.', ',')) : ''}"`)}</td>`;
    const cols = mun ? ['Serviço', 'Item da lista (LC 116)', 'Código do município', 'ISS (%)', 'Cliente empresa retém', 'CNAE'] : ['Serviço', 'Código nacional', 'Código municipal', 'ISS (%)', 'Cliente empresa retém', 'NBS'];
    const meio = (x) => (mun ? `<td data-l="Item da lista (LC 116)">${inp(x, 'item_lista', 'Item da lista de serviços', `maxlength="10" placeholder="${esc(pd.item_lista || 'Ex.: 14.01')}"`)}</td>
      <td data-l="Código do município">${inp(x, 'codigo_tributario', 'Código tributário do município', `maxlength="20" placeholder="${esc(pd.codigo_tributario || '')}"`)}</td>${ali(x)}`
      : `<td data-l="Código nacional">${inp(x, 'codigo', 'Código nacional', `inputmode="numeric" maxlength="8" placeholder="${esc(pd.codigo || '6 números')}"`)}</td>
      <td data-l="Código municipal">${inp(x, 'codigo_municipal', 'Código municipal', `maxlength="3" placeholder="${esc(pd.codigo_municipal || '')}"`)}</td>${ali(x)}`);
    const fim = (x) => (mun ? `<td data-l="CNAE">${inp(x, 'cnae', 'CNAE', `inputmode="numeric" maxlength="9" placeholder="${esc(pd.cnae || 'opcional')}"`)}</td>` : `<td data-l="NBS">${inp(x, 'nbs', 'NBS', 'inputmode="numeric" maxlength="9" placeholder="opcional"')}</td>`);
    const temCod = (x) => (mun ? x.item_lista || pd.item_lista : x.codigo || pd.codigo);
    const inp = (x, k, rot, extra) => `<label class="so-leitor" for="sv-${k}-${x.id}">${rot} de ${esc(x.nome)}</label><input id="sv-${k}-${x.id}" class="nf-in" data-sf="${k}" data-id="${x.id}" value="${esc(vs(x, k))}" ${extra} ${dis}>`;
    return `<header class="cab"><h1>Dados fiscais dos serviços</h1><div class="cab-dir">${podeProd() ? abas('s') : ''}</div></header>
    <p class="dica nf-contador">${mun ? `${CONTADOR_M} A sua empresa emite pelo sistema da prefeitura.` : CONTADOR_S} Em branco, vale o padrão da empresa${(mun ? pd.item_lista : pd.codigo) ? ` (${mun ? `item ${esc(pd.item_lista)}` : `código ${esc(pd.codigo)}`}${pd.aliquota != null ? `, ISS ${String(pd.aliquota).replace('.', ',')}%` : ''}${pd.retem_pj ? ', cliente empresa retém' : ''})` : ''}${pode('admin') ? ', que fica em <a href="#/fiscal-config">Nota fiscal: emissor</a>' : ''}.</p>
    <div class="filtros"><label class="so-leitor" for="sv-q">Buscar</label><input id="sv-q" type="search" data-sq placeholder="Nome, código ou categoria" value="${esc(SV.texto)}"></div>
    ${SV.erro ? `<p class="vazio tarde">${esc(SV.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab nf-ptab nf-stab"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${r.linhas.map((x) => `<tr class="${SV.ed.has(x.id) ? 'nf-mudou' : ''}">
      <td data-l="Serviço"><b>${esc(x.nome)}</b><small>${esc([x.cod_item, x.categoria].filter(Boolean).join(' · '))}${temCod(x) ? '' : ' · <span class="tarde">sem código</span>'}</small></td>
      ${meio(x)}
      <td data-l="Cliente empresa retém"><label class="so-leitor" for="sv-r-${x.id}">Retenção de ${esc(x.nome)}</label><select id="sv-r-${x.id}" data-sf="retem_pj" data-id="${x.id}" ${dis}>${[['', `Padrão (${pd.retem_pj ? 'sim' : 'não'})`], ['true', 'Sim'], ['false', 'Não']].map(([k, t]) => `<option value="${k}" ${vs(x, 'retem_pj') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
      ${fim(x)}</tr>`).join('') || `<tr><td colspan="6" class="nada">${SV.texto ? 'Nenhum serviço com esse filtro.' : 'Nenhum serviço cadastrado. Cadastre em Cadastros, Itens, com o tipo serviço.'}</td></tr>`}</tbody></table></div>
      <nav class="nf-pag" aria-label="Páginas"><span>${r.total ? `${SV.pular + 1} a ${Math.min(SV.pular + POR_PAG, r.total)} de ${r.total}` : ''}</span><span><button class="bt bt-mini" data-a="pag" data-v="-1" ${SV.pular ? '' : 'disabled'}>Anteriores</button><button class="bt bt-mini" data-a="pag" data-v="1" ${SV.pular + POR_PAG < r.total ? '' : 'disabled'}>Próximos</button></span></nav>`}
    ${g && SV.ed.size ? `<div class="nf-salva"><span>${plural(SV.ed.size, 'serviço alterado', 'serviços alterados')}</span><button class="link" data-a="descarta">Desfazer</button><button class="bt bt-pri" data-a="salva">Salvar ${plural(SV.ed.size, 'serviço', 'serviços')}</button></div>` : ''}`;
  },
  digita(t) { if (t.matches('[data-sq]')) { SV.texto = t.value; SV.pular = 0; clearTimeout(SV.tm); SV.tm = setTimeout(() => lerServ(), 350); return; } if (t.dataset.sf && t.tagName === 'INPUT') poeS(t.dataset.id, t.dataset.sf, t.value); },
  muda(t) { if (t.dataset.sf && t.tagName === 'SELECT') { poeS(t.dataset.id, t.dataset.sf, t.value); desenhar(true); } },
  acoes: {
    pag(b) { if (SV.ed.size) return toast('Salve ou desfaça as alterações antes de mudar de página.', 'erro'); SV.pular = Math.max(0, SV.pular + Number(b.dataset.v) * POR_PAG); lerServ(); },
    descarta() { SV.ed.clear(); desenhar(true); },
    async salva() {
      const linhas = [...SV.ed.keys()].map((id) => { const x = SV.r.linhas.find((y) => y.id === id) || { id }; const base = { item_id: id, aliquota: vs(x, 'aliquota').trim() || null, retem_pj: vs(x, 'retem_pj') || null }; // só os campos da tela; os do outro modo ficam como estavam
        return SV.r.padrao?.modo === 'municipal' ? { ...base, item_lista: vs(x, 'item_lista').trim() || null, codigo_tributario: vs(x, 'codigo_tributario').trim() || null, cnae: so(vs(x, 'cnae')) || null }
          : { ...base, codigo: so(vs(x, 'codigo')) || null, codigo_municipal: vs(x, 'codigo_municipal').trim() || null, nbs: so(vs(x, 'nbs')) || null }; });
      const n = await S.api.rpc('fiscal_servicos_salvar', { p_espaco: S.espaco, p_linhas: linhas }); SV.ed.clear(); FS.quando = 0; toast(plural(n, 'serviço salvo', 'serviços salvos')); await lerServ();
    },
  },
};
function poeS(id, k, v) { if (!SV.r?.linhas.some((y) => y.id === id)) return; SV.ed.set(id, { ...(SV.ed.get(id) || {}), [k]: v }); const s = document.querySelector('.nf-salva span'); if (s) s.textContent = plural(SV.ed.size, 'serviço alterado', 'serviços alterados'); else if (SV.ed.size === 1) { const a = document.activeElement?.id; desenhar(true); if (a) document.getElementById(a)?.focus(); } }

// ============================================================ tela: Notas de serviço do mês (uma NFS-e por mensalidade de contrato, em lote)
const LM = { mes: '', r: null, erro: '', rodando: false, res: null };
const lerLM = async () => { try { LM.r = await S.api.rpc('nfse_mes', { p_espaco: S.espaco, p_mes: LM.mes }); LM.erro = ''; } catch (e) { LM.erro = e.message; } desenhar(true); };
const loteMes = {
  entra() { if (!LM.mes) LM.mes = mesAgora(); LM.r = null; LM.res = null; if (!podeMensal()) return; estado(true).then(() => desenhar(true)).catch(() => {});
    (LM.mes === mesAgora() && S.ctx.grava ? S.api.rpc('gerar_fixos', { p_espaco: S.espaco }).catch(() => 0) : Promise.resolve()).then(lerLM); }, // garante as mensalidades deste mês
  render() {
    if (!podeMensal()) return semCargo('Notas de serviço do mês'); const e = FS.est, r = LM.r, g = S.ctx.grava, livre = g && e?.nfse_ligada;
    return `<header class="cab"><div><h1>Notas de serviço do mês</h1><p>Uma NFS-e para cada mensalidade de contrato de manutenção, de uma vez.</p></div><div class="cab-dir"><a class="bt" href="#/fiscal">Notas fiscais</a></div></header>
    ${faixaAmb(e)}${e && !e.ligado ? desligado(e) : e && !e.nfse_ligada ? `<section class="bloco-p nf-liga">${naoLigada(e)}</section>` : ''}
    <div class="filtros"><label class="so-leitor" for="lm-mes">Mês</label><input id="lm-mes" type="month" data-lm value="${LM.mes}" max="${mesAgora()}"></div>
    ${LM.erro ? `<p class="vazio tarde">${esc(LM.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="tres-n"><div><b>${r.total}</b><span>${r.total === 1 ? 'mensalidade' : 'mensalidades'} de contrato</span></div><div><b>${brl(r.valor)}</b><span>no mês</span></div><div><b class="${r.sem_nota ? 'deve' : ''}">${r.sem_nota}</b><span>sem nota valendo</span></div></div>
      ${livre && r.linhas.some((x) => !x.nota) ? `<div class="pilha nf-mes-bts"><button class="bt bt-pri" data-a="lote" ${LM.rodando ? 'disabled' : ''}>${ico('pedidos')}${LM.rodando ? 'Emitindo…' : `Emitir as notas de serviço do mês (${r.linhas.filter((x) => !x.nota).length})`}</button></div>` : ''}
      ${LM.res ? `<section class="bloco-p nf-zip"><h2>Resultado</h2><p>${plural(LM.res.ok, 'nota autorizada', 'notas autorizadas')}${LM.res.pend ? `, ${plural(LM.res.pend, 'esperando a resposta', 'esperando a resposta')}` : ''}${LM.res.err.length ? `, <span class="tarde">${plural(LM.res.err.length, 'não saiu', 'não saíram')}</span>` : ''}.</p>${LM.res.err.map((x) => `<p class="dica tarde">${esc(x.quem)}: ${esc(x.motivo || '')}</p>`).join('')}</section>` : ''}
      <div class="rola"><table class="tab nf-tab"><thead><tr><th>Contrato</th><th>Cliente</th><th>Vence</th><th class="d">Valor</th><th>Nota de serviço</th><th></th></tr></thead><tbody>${r.linhas.map((x) => `<tr><td data-l="Contrato">Contrato ${x.contrato}<small>${esc(x.titulo)}</small></td><td data-l="Cliente">${esc(x.cliente || '—')}</td><td data-l="Vence">${dataBR(x.vencimento)}${x.pago_em ? '<small>recebida</small>' : ''}</td><td class="d" data-l="Valor">${brl(x.valor)}</td>
        <td data-l="Nota de serviço">${x.nota ? `NFS-e ${x.nota.numero || ''} ${etq(x.nota.situacao)}` : '<span class="tarde">Sem nota</span>'}</td><td class="ac">${x.nota ? `<button class="link" data-a="ver" data-id="${x.nota.id}">Ver</button>` : ''}${livre && (!x.nota || ['rejeitada', 'cancelada'].includes(x.nota.situacao)) ? `<button class="link" data-a="uma" data-id="${x.id}">${x.nota ? 'Emitir de novo' : 'Emitir'}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="nada">Nenhuma mensalidade de contrato neste mês. Os contratos ficam em Serviços, Contratos (a mensalidade entra sozinha em Contas a receber).</td></tr>'}</tbody></table></div>`}
    <p class="dica">${CONTADOR_S}</p>`;
  },
  muda(t) { if (t.matches('[data-lm]') && /^\d{4}-\d{2}$/.test(t.value)) { LM.mes = t.value; LM.res = null; lerLM(); } },
  acoes: {
    ver: (b) => verNota(b.dataset.id, () => lerLM()),
    uma: (b) => emitirNfse({ lancamentoId: b.dataset.id }, () => lerLM()),
    async lote() {
      const n = LM.r.linhas.filter((x) => !x.nota).length; if (!(await confirma(`Emitir ${plural(n, 'nota de serviço', 'notas de serviço')}?`, 'Cada mensalidade de contrato sem nota vira uma NFS-e para o cliente do contrato, com o código e a alíquota do cadastro.', 'Emitir as notas', false))) return;
      const nome = Object.fromEntries(LM.r.linhas.map((x) => [x.id, `Contrato ${x.contrato}, ${x.cliente || ''}`])), pular = [], res = { ok: 0, pend: 0, err: [] };
      LM.rodando = true; desenhar(true);
      try {
        for (let volta = 0; volta < 100; volta++) {
          const r = await fiscal({ acao: 'lote_nfse', espaco: S.espaco, mes: LM.mes, limite: 10, pular });
          r.feitas.forEach((x) => { if (x.situacao === 'autorizada') res.ok++; else if (x.situacao === 'pendente') res.pend++; else { res.err.push({ quem: nome[x.id] || '', motivo: x.motivo }); if (x.situacao === 'erro') pular.push(x.id); } });
          if (!r.restam || !r.feitas.length) break; toast(`${res.ok + res.pend + res.err.length} de ${n}…`);
        }
      } finally { LM.rodando = false; LM.res = res; }
      await lerLM(); toast(`${plural(res.ok, 'nota autorizada', 'notas autorizadas')}`);
    },
  },
};

// ============================================================ rotas e menus
export const rotas = { fiscal: ['Notas fiscais', 'pedidos', notas], 'fiscal-config': ['Nota fiscal: emissor', 'ajustes', config], 'fiscal-produtos': ['Dados fiscais dos produtos', 'itens', produtos], 'fiscal-mes': ['Arquivo do mês para o contador', 'baixar', mes],
  'fiscal-servicos': ['Dados fiscais dos serviços', 'itens', servicosTela], 'fiscal-servicos-mes': ['Notas de serviço do mês', 'repete', loteMes, 'agenda'] };
export const menu = ['fiscal'];                                                         // Vendas
export const estoque = { rotas: {}, menu: ['fiscal-produtos'] };                          // Estoque
export const admin = { rotas: {}, menu: ['fiscal-config', 'fiscal', 'fiscal-produtos', 'fiscal-servicos', 'fiscal-mes', 'fiscal-servicos-mes'] }; // Administração
export const servicos = { rotas: {}, menu: ['fiscal-servicos-mes', 'fiscal-servicos'] };   // Serviços
export const financeiro = { rotas: {}, menu: ['fiscal-servicos-mes'] };                 // Financeiro

// ============================================================ dados de exemplo da demonstração (sempre homologação, emissão simulada)
export async function demo(api, ctx) {
  const { ESPACO, id, db } = ctx; DB = db; const H = hoje();
  await db.query("select set_config('app.uid', $1, false)", [id(9, 0)]);
  try {
    await api.rpc('fiscal_salvar', { p_espaco: ESPACO, p: { cnpj: '11222333000181', ie: '123456789110', im: '12345678', uf: 'SP', razao: 'Vento Sul Climatização Ltda', nfce: true, nfe: true,
      nfse: true, municipio_ibge: '3550308', nfse_padrao: 'nacional', nfse_simples: '3', nfse_codigo: '140101', nfse_aliquota: '2', nfse_retem_pj: true } }); // NFS-e: códigos e alíquota de exemplo (na empresa real, o contador informa)
    await api.rpc('fiscal_token', { p_espaco: ESPACO, p_ambiente: 'homologacao', p_token: 'demonstracao-sem-rede-0000' });
    const I = Object.fromEntries((await api.listar('itens')).map((i) => [i.nome, i.id]));
    const F = [['Split 12.000 BTU inverter', '84151011', '5102', '102'], ['Suporte para condensadora', '73269090', '5102', '102'], ['Controle remoto universal', '85437099', '5102', '102'], ['Filtro de ar lavável', '84213990', '5405', '500', '0100100']];
    await api.rpc('fiscal_produtos_salvar', { p_espaco: ESPACO, p_linhas: F.filter(([n]) => I[n]).map(([n, ncm, cfop, csosn, cest]) => ({ item_id: I[n], ncm, cfop, csosn, origem: 0, unidade: 'UN', cest: cest || null,
      ...(csosn === '500' ? { st_bc: '61.2', st_aliq: '18', st_substituto: '2.88', st_valor: '8.14', st_fonte: 'manual' } : {}) })) }); // ST retido de exemplo (por unidade); na empresa real vem da nota de compra
    // notas das vendas de balcão já entregues, só com produto de dados fiscais completos
    const vendas = (await db.query(`select p.id, p.concluido_em from ans_pedidos p where p.espaco = $1 and p.etapa = 'concluido' and p.total > 0
      and not exists (select 1 from ans_pedido_itens x left join ans_itens_fiscal f on f.item_id = x.item_id where x.pedido_id = p.id and f.item_id is null)
      order by p.concluido_em desc limit 4`, [ESPACO])).rows;
    const deps = { usuario: (n, a) => api.rpc(n, a), servico: servicoDemo, provedor: () => PROVEDORES.falso };
    for (const [k, v] of vendas.entries()) {
      const n = await executar({ acao: 'emitir', pedido_id: v.id, tipo: 'nfce' }, deps);
      if (k === 3) await executar({ acao: 'cancelar', nota_id: n.id, motivo: 'Cliente desistiu da compra no balcão' }, deps);
      await db.query('update ans_fiscal_notas set criado = $2, autorizada_em = $2, cancelada_em = case when cancelada_em is not null then $2::timestamptz + interval \'10 minutes\' end where id = $1', [n.id, v.concluido_em]);
    }
    // uma rejeição de exemplo (NCM errado), numa venda de hoje sem nota
    const kit = (await db.query(`select p.id from ans_pedidos p where p.espaco = $1 and p.etapa = 'concluido' and not exists (select 1 from ans_fiscal_notas n where n.pedido_id = p.id) order by p.concluido_em desc limit 1`, [ESPACO])).rows[0];
    if (kit) await db.query("insert into ans_fiscal_notas (espaco, pedido_id, tipo, ambiente, provedor, ref, situacao, motivo, valor, criado) select $1, id, 'nfce', 'homologacao', 'focus', replace(gen_random_uuid()::text, '-', ''), 'rejeitada', '778: Informado NCM inexistente (simulação)', total, coalesce(concluido_em, now()) from ans_pedidos where id = $2", [ESPACO, kit.id]);
    // NFS-e: endereço de exemplo nos clientes (cliente empresa com CNPJ precisa dele na nota de serviço; o CNPJ de exemplo pode entrar depois, por outra área)
    await db.query(`insert into ans_clientes_fiscal (cliente_id, espaco, logradouro, numero, bairro, municipio, municipio_ibge, uf, cep)
      select c.id, c.espaco, 'Rua Haddock Lobo', (100 + row_number() over (order by c.nome))::text, 'Cerqueira César', 'São Paulo', '3550308', 'SP', '01414001' from ans_clientes c
      where c.espaco = $1 on conflict (cliente_id) do update set municipio_ibge = coalesce(ans_clientes_fiscal.municipio_ibge, excluded.municipio_ibge),
      logradouro = coalesce(ans_clientes_fiscal.logradouro, excluded.logradouro), bairro = coalesce(ans_clientes_fiscal.bairro, excluded.bairro), cep = coalesce(ans_clientes_fiscal.cep, excluded.cep)`, [ESPACO]);
    // NFS-e: código próprio da instalação; uma nota de serviço autorizada num serviço entregue (as mensalidades dos contratos ficam para o lote do mês)
    const S_ = Object.fromEntries((await api.listar('itens')).filter((i) => i.tipo === 'servico').map((i) => [i.nome, i.id]));
    const inst = Object.keys(S_).find((n) => /^Instala/.test(n)); if (inst) await api.rpc('fiscal_servicos_salvar', { p_espaco: ESPACO, p_linhas: [{ item_id: S_[inst], codigo: '140601', aliquota: '3' }] });
    const os = (await db.query(`select p.id, p.concluido_em from ans_pedidos p where p.espaco = $1 and p.etapa = 'concluido' and p.tipo = 'servico' and p.total > 0 and p.cliente_id is not null and p.contrato_id is null
      and exists (select 1 from ans_pedido_itens x join ans_itens i on i.id = x.item_id where x.pedido_id = p.id and i.tipo = 'servico')
      and not exists (select 1 from ans_pedido_itens x where x.pedido_id = p.id and x.item_id is null)
      and 1 = (select count(distinct coalesce(sf.codigo, '140101')) from ans_pedido_itens x join ans_itens i on i.id = x.item_id left join ans_itens_servico_fiscal sf on sf.item_id = i.id where x.pedido_id = p.id and i.tipo = 'servico')
      order by p.concluido_em desc limit 2`, [ESPACO])).rows;
    for (const v of os) { try { const n = await executar({ acao: 'emitir', tipo: 'nfse', pedido_id: v.id, destinatario: { iss_retido: false } }, deps); await db.query('update ans_fiscal_notas set criado = $2, autorizada_em = $2 where id = $1', [n.id, v.concluido_em]); } catch (e) { console.warn('NFS-e de exemplo:', e.message); } }
    // uma NFC-e de exemplo emitida em contingência (SEFAZ fora), ainda esperando o emissor transmitir, já perto do prazo
    await db.query(`update ans_fiscal_notas set contingencia = true, contingencia_efetivada = false, autorizada_em = now() - interval '21 hours', criado = now() - interval '21 hours'
      where id = (select id from ans_fiscal_notas where espaco = $1 and tipo = 'nfce' and situacao = 'autorizada' order by criado desc limit 1)`, [ESPACO]);
    void H;
  } finally { await db.query("select set_config('app.uid', '', false)"); }
}
