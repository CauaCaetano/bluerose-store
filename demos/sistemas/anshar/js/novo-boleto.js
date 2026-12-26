// Anshar · boleto com Pix pela conta de cobrança da PRÓPRIA empresa (21/12/2026). Item nº 2 do plano (simulacao-rodada-3.md): boleto registrado, carnê, juros e multa, baixa automática.
// A empresa abre a conta dela no Asaas, gera a chave da API e cola aqui. A chave fica só no servidor (função anshar-boleto). Banco: banco/14-boleto.sql.
// Telas: Boletos (lista com filtros), Boleto e Pix: conta da empresa (Administração). Fora delas: "Boleto" na conta a receber (t-dinheiro.js) e o bloco "Boleto" no pedido (t-pedidos.js).
// Na demonstração tudo é simulado no aparelho, sem rede, e dá para simular o cliente pagando para ver a baixa automática.
import { esc, $$, ico, brl, dataBR, hoje, plural, janela, confirma, toast, zap } from './util.js';
import { S, por, pode, tem } from './dados.js';
import { desenhar } from './app.js'; import { quemPaga } from './ponte.js';
import { executar, receberAviso, PROVEDORES } from './boleto-nucleo.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="novo-boleto.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'novo-boleto.css'; document.head.append(l); }

const SIT = { pendente: 'Esperando o banco', emitido: 'Em aberto', vencido: 'Vencido', pago: 'Pago', cancelado: 'Cancelado', falhou: 'Não saiu' };
const SITC = { pendente: 'e-fazendo', emitido: 'e-orcamento', vencido: 'e-cancelado', pago: 'e-pronto', cancelado: '', falhou: 'e-cancelado' };
const so = (t) => String(t ?? '').replace(/\D/g, '');
const soDoc = (t) => { const l = String(t ?? '').toUpperCase().replace(/[^0-9A-Z]/g, ''); return /[A-Z]/.test(l) && /^[0-9A-Z]{12}\d{2}$/.test(l) ? l : so(t); }; // CNPJ com letra (desde 31/07/2026) fica inteiro; o resto, só números
const fmtDoc = (d) => { d = soDoc(d); return d.length === 14 ? d.replace(/^(\w{2})(\w{3})(\w{3})(\w{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d; };
const fmtLinha = (l) => (l && l.length === 47 ? l.replace(/^(\d{5})(\d{5})(\d{5})(\d{6})(\d{5})(\d{6})(\d)(\d{14})$/, '$1.$2 $3.$4 $5.$6 $7 $8') : l || '');
const sit = (b) => b.efetiva || b.situacao, vivo = (b) => ['pendente', 'emitido', 'vencido'].includes(sit(b));
const etq = (b) => `<span class="etq ${SITC[sit(b)] || ''}">${SIT[sit(b)] || esc(sit(b))}</span>`;
const semCargo = (t) => `<header class="cab"><h1>${t}</h1></header><p class="vazio">A sua conta não abre esta tela. Quem libera é o administrador.</p>`;
const veBoleto = () => pode('receber') || pode('financeiro');
const parc = (b) => (b.parcelas > 1 ? `Parcela ${b.parcela} de ${b.parcelas}` : '');
const CUSTO = 'O Asaas cobra da empresa R$ 1,99 por boleto pago (sem mensalidade; boleto não pago não custa nada). O dinheiro cai na conta da empresa, não passa pela Blue Rose.';

// ============================================================ falar com o provedor: na conta real, pela função anshar-boleto; na demonstração, aqui mesmo e sem rede
let DB = null; // banco local da demonstração (vem do demo() ou da cópia pronta)
// a cópia pronta já traz os boletos de exemplo: o simulador precisa conhecer esses boletos para pagar, atualizar e cancelar
export async function daCopia(db) {
  DB = db; const P = PROVEDORES.falso;
  for (const b of (await db.query("select externo, situacao, linha_digitavel, nosso_numero, pix_copia, valor, valor_pago, pago_em, forma_paga from ans_boletos where externo is not null")).rows) {
    const pago = b.situacao === 'pago', dia = pago && b.pago_em ? new Date(new Date(b.pago_em).getTime() - 3 * 3600e3).toISOString().slice(0, 10) : null;
    P.bol.set(b.externo, { ...b, valor: Number(b.valor), situacao: b.situacao === 'vencido' ? 'emitido' : b.situacao, ...(pago ? { pago_em: new Date(b.pago_em).toISOString(), valor_pago: Number(b.valor_pago), valor_liquido: Math.round((Number(b.valor_pago) - P.tarifa) * 100) / 100, credito_previsto: dia, credito_em: dia } : {}) });
    P.seq = Math.max(P.seq, Number(String(b.externo).replace(/\D/g, '')) || 0);
  }
}
const servicoDemo = async (n, a) => { const k = Object.keys(a); const r = await DB.query(`select to_jsonb(ans_${n}(${k.map((x, i) => `${x} => $${i + 1}`)})) r`, k.map((x) => (a[x] && typeof a[x] === 'object' ? JSON.stringify(a[x]) : a[x]))); return r.rows[0]?.r ?? null; };
const depsDemo = () => ({ usuario: (n, a) => S.api.rpc(n, a), servico: servicoDemo, provedor: () => PROVEDORES.falso, urlAviso: (e) => `https://demonstracao.invalid/anshar-boleto?aviso=${e}` });
export async function boleto(p) {
  if (S.demo) { if (!DB) throw new Error('A demonstração ainda está abrindo. Tente de novo.'); return executar(p, depsDemo()); }
  const { data, error } = await S.sb.functions.invoke('anshar-boleto', { body: p });
  if (error) { let m = ''; try { m = (await error.context?.json())?.erro; } catch { m = ''; } throw new Error(m || 'Não deu para falar com o banco agora. Confira a internet e tente de novo.'); }
  return data;
}
// só na demonstração: o cliente paga e o provedor manda o aviso, que passa pela mesma conferência da função real
async function simulaPagamento(b, forma) {
  const corpo = PROVEDORES.falso.pagar(b.externo, forma), s = await servicoDemo('boleto_segredo', { p_espaco: S.espaco });
  const r = await receberAviso({ espaco: S.espaco, cabecalhos: { 'asaas-access-token': s?.aviso_token || '' }, corpo }, depsDemo());
  if (r.status !== 200) throw new Error('A baixa automática não está ligada. Ligue em Administração, Boleto e Pix.');
}

// estado da conta de cobrança (sem segredo nenhum)
const FS = { est: null, quando: 0 };
export async function estado(forca) { if (forca || !FS.est || Date.now() - FS.quando > 60000) { FS.est = await S.api.rpc('boleto_estado', { p_espaco: S.espaco }); FS.quando = Date.now(); } return FS.est; }
const faixaAmb = (e) => (S.demo ? '<p class="bo-amb">Demonstração: o boleto é simulado aqui no aparelho, sem internet e sem valor (como o ambiente de teste do banco).</p>'
  : e?.ambiente === 'producao' ? '' : '<p class="bo-amb">Ambiente de teste (sandbox): o boleto é registrado no Asaas de teste e não pode ser pago de verdade.</p>');
const desligado = (e) => `<section class="bloco-p bo-liga"><h2>Ligue a conta de cobrança da empresa</h2><ol class="bo-passos"><li>Abra a conta da empresa no Asaas (asaas.com). Não tem mensalidade.</li><li>No Asaas, em Integrações, gere a chave da API.</li><li>Cole a chave em Administração, Boleto e Pix, e ligue a baixa automática.</li><li>Gere um boleto de teste, confira e passe para produção.</li></ol><p class="dica">${CUSTO}</p>${e?.pode?.config ? '<a class="bt bt-pri" href="#/boleto-config">Ligar a conta de cobrança</a>' : '<p class="dica">Quem liga é o administrador da conta.</p>'}</section>`;

// ============================================================ WhatsApp, copiar e imprimir
function textoZap(l) {
  const a = l.filter(vivo), b = a[0]; if (!b) throw new Error('Nenhum boleto em aberto para enviar.');
  const nome = (b.cliente || '').split(' ')[0], cab = `Olá${nome ? `, ${nome}` : ''}! Aqui é da ${S.cfg.nome || 'empresa'}.`;
  if (a.length === 1) return `${cab} Segue o boleto de ${b.descricao}: ${brl(b.valor)}, vence em ${dataBR(b.vencimento)}.${b.linha_digitavel ? `\n\nLinha digitável:\n${b.linha_digitavel}` : ''}${b.pix_copia ? `\n\nOu pague por Pix (copia e cola):\n${b.pix_copia}` : ''}${b.pdf_url ? `\n\nBoleto em PDF: ${b.pdf_url}` : ''}`;
  return `${cab} Segue o carnê (${plural(a.length, 'parcela em aberto', 'parcelas em aberto')}):${a.map((x) => `\n\n${x.parcela}/${x.parcelas} · vence ${dataBR(x.vencimento)} · ${brl(x.valor)}${x.linha_digitavel ? `\n${x.linha_digitavel}` : ''}${x.pdf_url ? `\n${x.pdf_url}` : ''}`).join('')}`;
}
function enviaZap(l) { l = l.map((x) => quemPaga(x, x.cliente_id)); const b = l[0]; if (!b?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.'); zap(b.telefone, textoZap(l)); }
async function copiar(t, o) { try { await navigator.clipboard.writeText(t); toast(`${o} copiado`); } catch { toast('Não deu para copiar. Selecione o texto e copie.', 'erro'); } }
function imprimir(l) {
  const imp = document.getElementById('impresso'); if (!imp) return; const e = FS.est;
  imp.innerHTML = `<div class="bo-carne">${l.filter((x) => sit(x) !== 'cancelado' && sit(x) !== 'falhou').map((b) => `<section class="bo-via"><header><b>${esc(S.cfg.nome || '')}</b><span>${b.parcelas > 1 ? `Parcela ${b.parcela}/${b.parcelas}` : 'Boleto'}${b.ambiente === 'sandbox' ? ' · TESTE, SEM VALOR' : ''}${S.demo ? ' · SIMULAÇÃO' : ''}</span></header>
    <dl><div><dt>Pagador</dt><dd>${esc(b.cliente || '')}</dd></div><div><dt>Vencimento</dt><dd><b>${dataBR(b.vencimento)}</b></dd></div><div><dt>Valor</dt><dd><b>${brl(b.valor)}</b></dd></div>${b.nosso_numero ? `<div><dt>Nosso número</dt><dd>${esc(b.nosso_numero)}</dd></div>` : ''}</dl>
    <p class="bo-linha">${esc(fmtLinha(b.linha_digitavel))}</p>${sit(b) === 'pago' ? `<p><b>PAGO em ${dataBR(b.pago_em)}</b></p>` : ''}${b.pix_copia ? `<p class="bo-pix"><small>Pix copia e cola</small>${esc(b.pix_copia)}</p>` : ''}
    <p class="bo-inst">${esc(b.descricao)}. Depois do vencimento: multa de ${String(b.multa).replace('.', ',')}% e juros de ${String(b.juros).replace('.', ',')}% ao mês.${e?.instrucoes ? ` ${esc(e.instrucoes)}` : ''}</p></section>`).join('')}</div>`;
  window.print();
}

// ============================================================ ver um boleto (e o carnê dele)
async function lerBoletos(f) { return (await S.api.rpc('boletos_lista', { p_espaco: S.espaco, f: { limite: 60, ...f } })).linhas; }
export async function verBoleto(id, aoMudar) {
  const [b] = await lerBoletos({ id }); if (!b) throw new Error('Boleto não encontrado.'); const carne = b.parcelas > 1 ? await lerBoletos({ carne: b.carne_id }) : [b];
  const g = S.ctx.grava && (b.pedido_id ? pode('receber') : pode('financeiro')), aberto = vivo(b);
  const j = janela({ titulo: `Boleto de ${b.cliente}`, largo: true, botao: '', corpo: `<p>${etq(b)} ${b.ambiente === 'sandbox' ? '<span class="etq bo-teste">Teste</span>' : ''}</p>
    ${b.motivo ? `<p class="bo-motivo ${['falhou', 'vencido'].includes(sit(b)) ? 'tarde' : ''}">${esc(b.motivo)}</p>` : ''}${aberto && b.conta_paga ? '<p class="bo-motivo tarde">A conta já foi recebida de outro jeito, mas o boleto continua valendo no banco. Cancele o boleto para o cliente não pagar duas vezes.</p>' : ''}
    <dl class="fatos">${[['Conta', esc(b.descricao)], b.pedido_numero && ['Pedido', `<a href="#/pedido/${b.pedido_id}">${b.pedido_numero}</a>`], ['Valor', `<b>${brl(b.valor)}</b>`], ['Vencimento', dataBR(b.vencimento)], ['Multa e juros', `${String(b.multa).replace('.', ',')}% e ${String(b.juros).replace('.', ',')}% ao mês`],
      b.nosso_numero && ['Nosso número', esc(b.nosso_numero)], sit(b) === 'pago' && ['Pago', `${dataBR(b.pago_em)}, ${brl(b.valor_pago)} por ${b.forma_paga === 'pix' ? 'Pix' : 'boleto'}`], b.cancelado_em && ['Cancelado em', dataBR(b.cancelado_em)]].filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${b.linha_digitavel && aberto ? `<div class="bo-cod"><span>Linha digitável</span><code>${esc(fmtLinha(b.linha_digitavel))}</code><button type="button" class="bt bt-mini" data-bo="cl">Copiar</button></div>` : ''}
    ${b.pix_copia && aberto ? `<div class="bo-cod"><span>Pix copia e cola</span><code class="bo-pixc">${esc(b.pix_copia)}</code><button type="button" class="bt bt-mini" data-bo="cp">Copiar</button></div>` : ''}
    ${carne.length > 1 ? `<h3 class="bo-h3">Carnê: ${plural(carne.length, 'parcela', 'parcelas')}</h3><ul class="bo-parc">${carne.map((x) => `<li class="${x.id === b.id ? 'esta' : ''}"><span>${x.parcela}/${x.parcelas}</span><span>${dataBR(x.vencimento)}</span><b>${brl(x.valor)}</b>${etq(x)}</li>`).join('')}</ul>` : ''}
    <div class="pilha bo-bts">${b.pdf_url && aberto ? `<button type="button" class="bt" data-bo="pdf">${ico('baixar')}Abrir o boleto (PDF)</button>` : ''}${carne.some(vivo) ? `<button type="button" class="bt" data-bo="imp">${ico('imprimir')}${carne.length > 1 ? 'Imprimir o carnê' : 'Imprimir'}</button><button type="button" class="bt bt-pri" data-bo="zap">${ico('zap')}Enviar no WhatsApp</button>` : ''}
      ${aberto || sit(b) === 'falhou' ? `<button type="button" class="bt" data-bo="atu">${ico('repete')}Atualizar situação</button>` : ''}${S.demo && b.externo && ['emitido', 'vencido'].includes(sit(b)) && g ? '<button type="button" class="bt" data-bo="pagar">Simular o cliente pagando (Pix)</button>' : ''}
      ${g && aberto ? `<button type="button" class="bt bt-perigo" data-bo="canc">Cancelar este boleto</button>${carne.filter(vivo).length > 1 ? '<button type="button" class="link perigo" data-bo="canc-tudo">Cancelar o carnê inteiro</button>' : ''}` : ''}
      ${g && sit(b) === 'falhou' && b.lancamento_id && !b.conta_paga ? '<button type="button" class="bt bt-pri" data-bo="de-novo">Gerar de novo</button>' : ''}</div>
    ${sit(b) === 'falhou' ? '<p class="dica">A conta a receber continua igual. Corrija o que o banco apontou (geralmente o CPF/CNPJ ou o valor mínimo de R$ 5,00) e gere de novo.</p>' : ''}` });
  const vai = (k, f) => { const x = j.d.querySelector(`[data-bo="${k}"]`); if (x) x.onclick = async () => { x.disabled = true; try { await f(); } catch (e) { toast(e.message, 'erro'); } finally { x.disabled = false; } }; };
  j.d.querySelectorAll('a').forEach((a) => { a.onclick = () => j.fecha(); });
  vai('cl', () => copiar(b.linha_digitavel, 'Linha digitável')); vai('cp', () => copiar(b.pix_copia, 'Pix copia e cola'));
  vai('pdf', () => window.open(b.pdf_url, '_blank', 'noopener')); vai('imp', () => imprimir(carne)); vai('zap', () => enviaZap(carne));
  vai('atu', async () => { const r = await boleto({ acao: 'consultar', boleto_id: b.id }); toast(`Situação: ${SIT[sit(r)]}`); j.fecha(); aoMudar?.(); });
  vai('pagar', async () => { await simulaPagamento(b, 'pix'); toast('Pago: a conta a receber teve baixa sozinha'); j.fecha(); aoMudar?.(true); });
  vai('canc', async () => { if (!(await confirma('Cancelar este boleto?', `O boleto de ${brl(b.valor)} deixa de valer no banco. A conta a receber continua aberta.`, 'Cancelar o boleto'))) return; await boleto({ acao: 'cancelar', boleto_id: b.id }); toast('Boleto cancelado'); j.fecha(); aoMudar?.(true); });
  vai('canc-tudo', async () => { const l = carne.filter(vivo); if (!(await confirma('Cancelar o carnê inteiro?', `${plural(l.length, 'boleto em aberto deixa', 'boletos em aberto deixam')} de valer no banco. As contas a receber continuam abertas.`, 'Cancelar o carnê'))) return;
    for (const x of l) await boleto({ acao: 'cancelar', boleto_id: x.id }); toast('Carnê cancelado'); j.fecha(); aoMudar?.(true); });
  vai('de-novo', async () => { j.fecha(); await boletoDaConta(b.lancamento_id, aoMudar); });
}

// ============================================================ gerar (da conta a receber e do pedido a prazo)
function gerar(l, cli, e, aoFim) {
  const v0 = l.vencimento > hoje() ? l.vencimento : hoje(), doc = soDoc(cli?.documento), num2 = (x) => String(x ?? '').replace('.', ',');
  const prev = (d) => { const n = Number(d.querySelector('[name=parc]').value) || 1, base = Math.floor((Number(l.valor) * 100) / n) / 100, ult = Math.round((Number(l.valor) - base * (n - 1)) * 100) / 100;
    d.querySelector('.bo-prev').textContent = n === 1 ? `Um boleto de ${brl(l.valor)}.` : `${n} boletos de ${brl(base)}${ult !== base ? ` (o último de ${brl(ult)})` : ''}, um por mês, no mesmo dia do primeiro.${base < 5 ? ' Cada boleto precisa ser de pelo menos R$ 5,00.' : ''}`; };
  janela({ titulo: `Boleto de ${cli?.nome || 'cliente'}`, botao: 'Gerar boleto', largo: true, corpo: `${faixaAmb(e)}<p>${esc(l.descricao)} · <b>${brl(l.valor)}</b></p>
    <div class="dois"><label>Parcelas<select name="parc">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24].map((n) => `<option value="${n}">${n === 1 ? 'Um boleto só' : `Carnê em ${n} vezes`}</option>`).join('')}</select></label><label>Vencimento${'' /* do 1º */}<input type="date" name="venc" min="${hoje()}" value="${v0}" required></label></div>
    <p class="dica bo-prev"></p>
    <div class="dois"><label>CPF ou CNPJ de quem paga<input name="doc" value="${esc(fmtDoc(doc))}" autocapitalize="characters" maxlength="18" required autocomplete="off"></label><label>WhatsApp do cliente<input value="${esc(cli?.telefone || 'sem WhatsApp no cadastro')}" disabled></label></div>
    <div class="dois"><label>Multa por atraso (%)<input name="multa" inputmode="decimal" value="${num2(e.multa)}" maxlength="4"></label><label>Juros por mês de atraso (%)<input name="juros" inputmode="decimal" value="${num2(e.juros)}" maxlength="4"></label></div>
    <p class="dica">A multa vai até 2% e os juros até 1% ao mês. ${CUSTO}</p>`,
  aoAbrir(d) { prev(d); d.querySelector('[name=parc]').onchange = () => prev(d); },
  async envia(x) {
    const n = (t) => (String(t).trim() === '' ? null : Number(String(t).replace(',', '.')));
    const r = await boleto({ acao: 'emitir', lancamento_id: l.id, parcelas: Number(x.parc) || 1, vencimento: x.venc, documento: soDoc(x.doc), multa: n(x.multa), juros: n(x.juros) });
    aoFim?.(true); setTimeout(() => resultado(r.boletos, aoFim), 0);
  } });
}
function resultado(l, aoFim) {
  const ok = l.filter((b) => ['emitido', 'vencido'].includes(sit(b))), ruim = l.filter((b) => sit(b) === 'falhou'), esp = l.filter((b) => sit(b) === 'pendente');
  const j = janela({ titulo: ok.length === l.length ? (l.length > 1 ? 'Carnê pronto' : 'Boleto pronto') : ruim.length === l.length ? 'O boleto não saiu' : 'Boleto com pendência', largo: true, botao: '', corpo: `${ok.length ? `<p class="bo-ok">${ico('ok')}${l.length > 1 ? `${ok.length} de ${l.length} boletos registrados` : 'Boleto registrado no banco'}${l[0].ambiente === 'sandbox' ? ' (teste, sem valor)' : ''}.</p>` : ''}
    ${ruim.length ? `<p class="bo-motivo tarde">${esc(ruim[0].motivo || 'O banco recusou.')}</p>` : ''}${esp.length ? `<p class="bo-motivo">${esc(esp[0].motivo || 'Esperando a resposta do banco.')}</p>` : ''}
    <ul class="bo-parc">${l.map((b) => `<li><span>${b.parcelas > 1 ? `${b.parcela}/${b.parcelas}` : 'Único'}</span><span>${dataBR(b.vencimento)}</span><b>${brl(b.valor)}</b>${etq(b)}</li>`).join('')}</ul>
    <div class="pilha">${ok.length ? `<button type="button" class="bt bt-pri" data-r="zap">${ico('zap')}Enviar no WhatsApp</button><button type="button" class="bt" data-r="imp">${ico('imprimir')}Imprimir</button><button type="button" class="bt" data-r="ver">Ver o boleto</button>` : ''}<button type="button" class="bt" data-fecha>Fechar</button></div>` });
  const f = (k, fn) => { const x = j.d.querySelector(`[data-r=${k}]`); if (x) x.onclick = () => { try { fn(); } catch (e) { toast(e.message, 'erro'); } }; };
  f('zap', () => enviaZap(l)); f('imp', () => imprimir(l)); f('ver', () => { j.fecha(); verBoleto(l[0].id, aoFim).catch((e) => toast(e.message, 'erro')); });
}
// da conta: se já tem boleto valendo, mostra; se não, gera
export async function boletoDaConta(lancId, aoFim) {
  const e = await estado(true);
  if (!e.plano) throw new Error('Boleto com Pix está nos planos Equipe e Operação.');
  if (!e.ligado) return janela({ titulo: 'Gerar boleto', botao: '', corpo: desligado(e) });
  const l0 = await S.api.rpc('boletos_de', { p_espaco: S.espaco, p_lancs: [lancId] }), viva = l0.find((x) => vivo(x) || sit(x) === 'pago');
  if (viva) return verBoleto(viva.id, aoFim);
  if (!e.pode.emitir) throw new Error('O seu cargo não permite gerar boleto.');
  const l = por('lancamentos', lancId) || (await S.api.listar('lancamentos', { eq: { id: lancId } }).catch(() => []))[0] || CT.get(lancId); if (!l) throw new Error('Conta não encontrada.');
  if (l.pago_em) throw new Error('Esta conta já foi recebida.');
  const cli = por('clientes', l.cliente_id); if (!cli) throw new Error('Escolha o cliente da conta antes de gerar o boleto (o banco pede o nome e o CPF ou CNPJ de quem paga).');
  gerar(l, cli, e, aoFim);
}

// ============================================================ bloco no pedido (pedido a prazo)
const BP = {}, CT = new Map(); // boletos e contas por pedido
const mudou = (id) => { delete BP[id]; FS.quando = 0; };
export function blocoBoleto(P) {
  if (!P?.id || P.etapa === 'orcamento' || !tem('financeiro') || !pode('receber')) return '';
  if (!BP[P.id]) {
    BP[P.id] = { b: null }; Promise.all([S.api.rpc('boletos_de', { p_espaco: S.espaco, p_pedidos: [P.id] }), S.api.rpc('contas_pedido', { p_pedido: P.id })])
      .then(([b, c]) => { const ab = c.filter((x) => x.tipo === 'entrada' && !x.pago_em && !x.estorno_de); ab.forEach((x) => CT.set(x.id, { ...x, descricao: `Pedido ${P.numero}`, cliente_id: P.cliente_id })); BP[P.id] = { b, ab }; if (location.hash.includes(P.id)) desenhar(true); })
      .catch(() => { BP[P.id] = { b: [], ab: [] }; });
  }
  const x = BP[P.id]; if (!x.b) return '<section class="bloco bo-bloco"><h2>Boleto</h2><p class="nada">Buscando…</p></section>';
  const comBol = new Set(x.b.filter((b) => vivo(b) || sit(b) === 'pago').map((b) => b.lancamento_id)), livres = x.ab.filter((c) => !comBol.has(c.id)), mostra = x.b.filter((b) => sit(b) !== 'cancelado' || x.b.length < 4);
  if (!x.b.length && !livres.length) return '';
  return `<section class="bloco bo-bloco"><h2>Boleto</h2>${mostra.length ? `<ul class="bo-parc">${mostra.map((b) => `<li><span>${b.parcelas > 1 ? `${b.parcela}/${b.parcelas}` : 'Boleto'}</span><span>${dataBR(b.vencimento)}</span><b>${brl(b.valor)}</b>${etq(b)}<button class="link" data-a="boVer" data-id="${b.id}">Ver</button></li>`).join('')}</ul>` : '<p class="nada">A parte a prazo ainda não tem boleto.</p>'}
    ${livres.length && S.ctx.grava ? `<div class="pilha"><button class="bt ${x.b.length ? '' : 'bt-pri'}" data-a="boGerar">${ico('contas')}Gerar boleto${livres.length > 1 ? ` (${livres.length} contas)` : ''}</button></div>` : ''}</section>`;
}
export const acoesBoleto = (P) => {
  const volta = (forca) => { mudou(P().id); desenhar(true); void forca; };
  return {
    boVer: (b) => verBoleto(b.dataset.id, volta),
    boGerar: () => { const l = BP[P().id]?.ab || [], com = new Set((BP[P().id]?.b || []).filter((b) => vivo(b) || sit(b) === 'pago').map((b) => b.lancamento_id)), livres = l.filter((c) => !com.has(c.id));
      if (livres.length === 1) return boletoDaConta(livres[0].id, volta);
      const j = janela({ titulo: 'De qual conta?', botao: '', corpo: `<p>Este pedido tem ${livres.length} contas a prazo sem boleto.</p><ul class="bo-escolhe">${livres.map((c) => `<li><button type="button" class="bt" data-c="${c.id}">Vence ${dataBR(c.vencimento)} · ${brl(c.valor)}</button></li>`).join('')}</ul>` });
      $$('[data-c]', j.d).forEach((x) => { x.onclick = () => { j.fecha(); boletoDaConta(x.dataset.c, volta).catch((e) => toast(e.message, 'erro')); }; }); },
  };
};

// ============================================================ tela: Boletos
const L = { f: { situacao: '', texto: '', de: '', ate: '' }, r: null, erro: '', nc: null };
// boleto pago cujo dinheiro não apareceu no extrato do banco até o prazo (15-conciliacao): só quem é do financeiro e já importa o extrato
const lerNaoCaiu = async () => { if (!pode('financeiro') || !tem('financeiro')) return; try { L.nc = await S.api.rpc('boletos_nao_caiu', { p_espaco: S.espaco }); } catch { L.nc = null; } desenhar(true); };
const faixaNaoCaiu = () => { const n = L.nc?.lista?.length; if (!n) return '';
  const soma = L.nc.lista.reduce((a, x) => a + Number(x.liquido), 0);
  return `<p class="dica tarde bo-naocaiu">${ico('urgente')}${plural(n, 'boleto pago ainda não caiu', 'boletos pagos ainda não caíram')} no banco depois do prazo (${brl(soma)} líquido). <a href="#/extrato">Ver na conferência do extrato</a></p>`; };
const lerLista = async (pular = 0) => { try { const r = await S.api.rpc('boletos_lista', { p_espaco: S.espaco, f: { ...L.f, pular, limite: 50 } }); if (pular) L.r.linhas.push(...r.linhas); else L.r = r; L.erro = ''; } catch (e) { L.erro = e.message; } desenhar(true); };
const lista = {
  entra({ q } = {}) { if (q?.get('situacao')) L.f.situacao = q.get('situacao'); L.r = null; L.nc = null; if (veBoleto()) { estado(true).then(() => desenhar(true)).catch(() => {}); lerLista(); lerNaoCaiu(); } },
  render() {
    if (!veBoleto()) return semCargo('Boletos'); const e = FS.est, r = L.r, s = r?.soma;
    return `<header class="cab"><h1>Boletos</h1><div class="cab-dir">${pode('financeiro') ? `<a class="bt" href="#/contas?aba=receber">${ico('contas')}Contas a receber</a>` : ''}${e?.pode?.config ? `<a class="bt" href="#/boleto-config">${ico('ajustes')}Conta de cobrança</a>` : ''}</div></header>
    ${faixaAmb(e)}${e && !e.ligado ? desligado(e) : ''}${faixaNaoCaiu()}
    ${s ? `<div class="tres-n"><div><b>${brl(s.aberto)}</b><span>em aberto</span></div><div><b class="${Number(s.vencido) ? 'deve' : ''}">${brl(s.vencido)}</b><span>vencido</span></div><div><b>${brl(s.pago)}</b><span>recebido por boleto e Pix</span></div><div><b class="${s.problema ? 'deve' : ''}">${s.problema}</b><span>com pendência</span></div></div>` : ''}
    <div class="filtros"><label class="so-leitor" for="bo-q">Buscar</label><input id="bo-q" type="search" data-bo-f="texto" placeholder="Cliente, conta, pedido ou nosso número" value="${esc(L.f.texto)}"><label class="bo-data">Vence de<input type="date" data-bo-f="de" value="${L.f.de}"></label><label class="bo-data">até<input type="date" data-bo-f="ate" value="${L.f.ate}"></label></div>
    <div class="filtros"><div class="troca bo-sit" role="group" aria-label="Situação">${[['', 'Todos'], ['aberto', 'Em aberto'], ['vencido', 'Vencidos'], ['pago', 'Pagos'], ['cancelado', 'Cancelados'], ['problema', 'Com pendência']].map(([k, n]) => `<button data-a="sit" data-v="${k}" aria-pressed="${L.f.situacao === k}">${n}</button>`).join('')}</div></div>
    ${L.erro ? `<p class="vazio tarde">${esc(L.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab bo-tab"><thead><tr><th>Vence</th><th>Cliente</th><th>Conta</th><th class="d">Valor</th><th>Situação</th><th></th></tr></thead><tbody>${r.linhas.map((x) => `<tr><td data-l="Vence" class="${sit(x) === 'vencido' ? 'deve' : ''}">${dataBR(x.vencimento)}</td><td data-l="Cliente">${esc(x.cliente)}</td><td data-l="Conta">${esc(x.descricao)}${x.pedido_numero ? `<small>Pedido ${x.pedido_numero}</small>` : ''}</td><td class="d" data-l="Valor">${brl(x.valor)}${sit(x) === 'pago' && Number(x.valor_pago) !== Number(x.valor) ? `<small>pago ${brl(x.valor_pago)}</small>` : ''}</td><td data-l="Situação">${etq(x)}${x.ambiente === 'sandbox' ? ' <span class="etq bo-teste">Teste</span>' : ''}${vivo(x) && x.conta_paga ? '<small class="tarde">conta já recebida: cancele</small>' : ''}</td><td class="ac"><button class="link" data-a="ver" data-id="${x.id}">Ver</button>${vivo(x) && x.telefone ? `<button class="link" data-a="zap" data-id="${x.id}" aria-label="Enviar no WhatsApp o boleto de ${esc(x.cliente)}">WhatsApp</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="6" class="nada">${L.f.situacao || L.f.texto || L.f.de || L.f.ate ? 'Nenhum boleto com esse filtro.' : 'Nenhum boleto ainda. O boleto sai pelo botão "Boleto" da conta a receber ou do pedido a prazo.'}</td></tr>`}</tbody></table></div>${r.total > r.linhas.length ? `<button class="bt" data-a="mais">Mostrar mais (${r.total - r.linhas.length})</button>` : ''}`}`;
  },
  muda(t) { if (t.dataset.boF && t.dataset.boF !== 'texto') { L.f[t.dataset.boF] = t.value; lerLista(); } },
  digita(t) { if (t.dataset.boF === 'texto') { L.f.texto = t.value; clearTimeout(L.tm); L.tm = setTimeout(() => lerLista(), 350); } },
  acoes: {
    sit(b) { L.f.situacao = b.dataset.v; lerLista(); }, mais: () => lerLista(L.r.linhas.length), ver: (b) => verBoleto(b.dataset.id, () => lerLista()),
    async zap(b) { const x = L.r.linhas.find((y) => y.id === b.dataset.id); enviaZap(x.parcelas > 1 ? await lerBoletos({ carne: x.carne_id }) : [x]); },
  },
};

// ============================================================ tela: Boleto e Pix · conta de cobrança (Administração)
const CF = { erro: '' };
const config = {
  entra() { if (pode('admin')) estado(true).then(() => desenhar(true)).catch((e) => { CF.erro = e.message; desenhar(true); }); },
  render() {
    const T = 'Boleto e Pix: conta de cobrança'; if (!pode('admin')) return semCargo(T); const e = FS.est; if (CF.erro) return `<header class="cab"><h1>${T}</h1></header><p class="vazio tarde">${esc(CF.erro)}</p>`; if (!e) return `<header class="cab"><h1>${T}</h1></header><p class="nada">Buscando…</p>`;
    const g = S.ctx.grava, dis = g ? '' : 'disabled', tk = (a) => (e['token_' + a] ? `<b class="bo-sim">${ico('ok')}Colada${e.ambiente === a && e.token_fim ? `, termina em ${esc(e.token_fim)}` : ''}</b>` : '<span class="tarde">Não colada</span>'), n2 = (x) => String(x ?? '').replace('.', ',');
    return `<header class="cab"><h1>${T}</h1><div class="cab-dir"><a class="bt" href="#/boletos">Boletos</a></div></header>${faixaAmb(e)}${e.plano ? '' : '<p class="dica bo-falta">Boleto com Pix está nos planos Equipe e Operação.</p>'}
    <div class="bo-grade"><section class="bloco-p"><h2>Situação <span>${e.ligado ? 'ligada' : 'ainda não ligada'}</span></h2><dl class="fatos">${[['Banco', 'Asaas'], ['Ambiente', e.ambiente === 'producao' ? '<b>Produção (cobra de verdade)</b>' : 'Teste (sandbox)'], ['Chave de teste', tk('sandbox')], ['Chave de produção', tk('producao')],
      ['Baixa automática', e.aviso ? `<b class="bo-sim">${ico('ok')}Ligada</b>` : '<span class="tarde">Desligada</span>'], ['Boleto de teste', e.testou ? `<b class="bo-sim">${ico('ok')}Gerado</b>` : 'Ainda não']].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      ${g ? `<div class="pilha">${e.ligado ? `<button class="bt ${e.aviso ? '' : 'bt-pri'}" data-a="aviso">${ico('repete')}${e.aviso ? 'Ligar o aviso de novo' : 'Ligar a baixa automática'}</button>` : ''}${e.ambiente === 'producao' ? '<button class="bt" data-a="amb" data-v="sandbox">Voltar para teste</button>' : `<button class="bt ${e.testou && e.token_producao ? 'bt-pri' : ''}" data-a="amb" data-v="producao">Passar para produção</button>`}</div>` : ''}</section>
      <section class="bloco-p"><h2>Como ligar</h2><ol class="bo-passos"><li>Abra a conta da empresa no <b>Asaas</b> (asaas.com), com o CNPJ (ou CPF) da empresa. Para testar antes, abra também uma conta em sandbox.asaas.com.</li><li>No Asaas, entre em Integrações e gere a chave da API. Cole aqui embaixo (a de teste e, depois, a de produção).</li><li>Toque em "Ligar a baixa automática": o Asaas passa a avisar o Anshar quando o cliente paga, e a conta a receber fica paga sozinha.</li><li>Gere um boleto de teste numa conta a receber, confira e passe para produção.</li></ol><p class="dica">${CUSTO} A chave fica guardada só no servidor: depois de colada, ninguém vê de novo.</p></section></div>
    <form class="bloco-p bo-form" data-f="cfg"><h2>Multa, juros e prazo</h2><div class="tres"><label>Multa por atraso (%)<input name="multa" inputmode="decimal" value="${n2(e.multa)}" maxlength="4" ${dis}></label><label>Juros por mês (%)<input name="juros" inputmode="decimal" value="${n2(e.juros)}" maxlength="4" ${dis}></label><label>Aceitar até quantos dias depois do vencimento<input name="dias" type="number" min="1" max="120" value="${e.dias_baixa}" ${dis}></label></div>
      <label>Avisar quando o boleto pago não cair no banco em (dias úteis)<input name="dcred" type="number" min="1" max="15" value="${e.dias_credito ?? 2}" ${dis}></label>
      <label>Recado no boleto (opcional)<input name="inst" maxlength="200" value="${esc(e.instrucoes || '')}" placeholder="Ex.: Dúvidas pelo WhatsApp (11) 4000-0000" ${dis}></label><p class="dica">A lei limita a multa a 2% e os juros a 1% ao mês. Dá para mudar em cada boleto na hora de gerar.</p>
      ${g ? '<button class="bt bt-pri">Salvar</button>' : ''}</form>
    <form class="bloco-p bo-form" data-f="tk"><h2>Chave da API do Asaas</h2><p>Cole a chave da conta da empresa. Ela é guardada só no servidor e nunca volta para esta tela.</p>
      <div class="dois"><label>Ambiente<select name="amb" ${dis}><option value="sandbox">Teste (sandbox)</option><option value="producao">Produção</option></select></label><label>Chave da API<input name="token" type="password" autocomplete="off" spellcheck="false" maxlength="400" placeholder="Cole aqui ($aact_...)" ${dis}></label></div>
      ${g ? `<div class="pilha"><button class="bt bt-pri">Guardar chave</button>${e.token_sandbox || e.token_producao ? '<button type="button" class="link perigo" data-a="tira">Tirar uma chave</button>' : ''}</div>` : ''}</form>`;
  },
  envia: {
    async cfg(d) { const n = (t) => Number(String(t).replace(',', '.')); FS.est = await S.api.rpc('boleto_salvar', { p_espaco: S.espaco, p: { ambiente: FS.est.ambiente, multa: n(d.multa), juros: n(d.juros), dias_baixa: Number(d.dias), instrucoes: d.inst, dias_credito: Number(d.dcred) || 2 } }); desenhar(true); toast('Salvo'); },
    async tk(d, f) { if (!d.token.trim()) throw new Error('Cole a chave da API.'); FS.est = await S.api.rpc('boleto_token', { p_espaco: S.espaco, p_ambiente: d.amb, p_token: d.token.trim() }); f.reset(); desenhar(true); toast('Guardada no servidor'); },
  },
  acoes: {
    async aviso() { FS.est = await boleto({ acao: 'aviso', espaco: S.espaco }); desenhar(true); toast('Baixa automática ligada'); },
    async amb(b) { const e = FS.est, v = b.dataset.v; if (v === 'producao' && !(await confirma('Passar para produção?', 'Daqui em diante os boletos cobram de verdade e o dinheiro cai na conta da empresa no Asaas. Depois de passar, toque em "Ligar a baixa automática" de novo.', 'Passar para produção', false))) return;
      FS.est = await S.api.rpc('boleto_salvar', { p_espaco: S.espaco, p: { ...e, ambiente: v } }); desenhar(true); toast(v === 'producao' ? 'Produção ligada: ligue a baixa automática de novo' : 'Voltou para o teste'); },
    tira() { janela({ titulo: 'Tirar uma chave', botao: 'Tirar a chave', perigo: true, corpo: '<label>Qual<select name="a"><option value="sandbox">Teste (sandbox)</option><option value="producao">Produção</option></select></label><p class="dica">Sem a chave daquele ambiente, o boleto não sai até colar de novo.</p>', async envia(d) { FS.est = await S.api.rpc('boleto_token', { p_espaco: S.espaco, p_ambiente: d.a, p_token: '' }); desenhar(true); toast('Chave tirada'); } }); },
  },
};

// ============================================================ rotas e menus (plano Equipe e Operação: recurso "financeiro")
export const rotas = { boletos: ['Boletos', 'contas', lista, 'financeiro'], 'boleto-config': ['Boleto e Pix', 'ajustes', config, 'financeiro'] };
export const menu = ['boletos'];                                            // Financeiro
export const admin = { rotas: {}, menu: ['boleto-config'] };                // Administração

// ============================================================ dados de exemplo da demonstração (sempre sandbox, boleto simulado)
export async function demo(api, ctx) {
  const { ESPACO, id, db, plano } = ctx; DB = db; if (plano === 'essencial') return;
  await db.query("select set_config('app.uid', $1, false)", [id(9, 0)]);
  try {
    await api.rpc('boleto_salvar', { p_espaco: ESPACO, p: { multa: 2, juros: 1, dias_baixa: 30, instrucoes: 'Dúvidas pelo WhatsApp (11) 4000-0000' } });
    await api.rpc('boleto_token', { p_espaco: ESPACO, p_ambiente: 'sandbox', p_token: 'demonstracao-sem-rede-boleto-0000' });
    const deps = { usuario: (n, a) => api.rpc(n, a), servico: servicoDemo, provedor: () => PROVEDORES.falso, urlAviso: (e) => `https://demonstracao.invalid/anshar-boleto?aviso=${e}` };
    await executar({ acao: 'aviso', espaco: ESPACO }, deps);
    const C = Object.fromEntries((await api.listar('clientes')).map((c) => [c.nome, c.id])), H = hoje();
    const mais = (d) => { const x = new Date(H + 'T12:00:00'); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
    // um boleto da mensalidade da academia e um carnê de 3 vezes da instalação; uma parcela já paga por Pix (baixa automática)
    const l1 = await api.rpc('lancar', { p_espaco: ESPACO, p: { tipo: 'entrada', descricao: 'Contrato de manutenção de janeiro', categoria: 'Contratos', valor: 540, vencimento: mais(9), cliente_id: C['Academia Pulso'] } });
    await executar({ acao: 'emitir', lancamento_id: l1, documento: '11444777000161' }, deps);
    const l2 = await api.rpc('lancar', { p_espaco: ESPACO, p: { tipo: 'entrada', descricao: 'Instalação de 2 splits no salão', categoria: 'Vendas', valor: 1950, vencimento: mais(3), cliente_id: C['Condomínio Ipê'] } });
    const c = await executar({ acao: 'emitir', lancamento_id: l2, parcelas: 3, vencimento: mais(3), documento: '45723174000110' }, deps);
    const corpo = PROVEDORES.falso.pagar(c.boletos[0].externo, 'pix'), s = await servicoDemo('boleto_segredo', { p_espaco: ESPACO });
    await receberAviso({ espaco: ESPACO, cabecalhos: { 'asaas-access-token': s.aviso_token }, corpo }, deps);
    const l3 = await api.rpc('lancar', { p_espaco: ESPACO, p: { tipo: 'entrada', descricao: 'Recarga de gás no restaurante', categoria: 'Vendas', valor: 320, vencimento: mais(1), cliente_id: C['Rosana Teles'] } });
    const r3 = await executar({ acao: 'emitir', lancamento_id: l3, documento: '52998224725' }, deps);
    await api.rpc('lancar', { p_espaco: ESPACO, p: { tipo: 'entrada', descricao: 'Manutenção preventiva trimestral', categoria: 'Contratos', valor: 900, vencimento: mais(12), cliente_id: C['Clínica Sorriso'] } }); // conta para gerar boleto na hora
    // conciliação com o extrato: dois boletos pagos há 4 dias chegaram ao Itaú num TED só do Asaas (líquido da tarifa de R$ 1,99 cada); um pago há 10 dias ainda não caiu
    try {
      const pago = async (desc, valor, cli, doc, forma, d) => { const l = await api.rpc('lancar', { p_espaco: ESPACO, p: { tipo: 'entrada', descricao: desc, categoria: 'Serviços', valor, vencimento: mais(5), cliente_id: C[cli] } });
        const b = (await executar({ acao: 'emitir', lancamento_id: l, documento: doc }, deps)).boletos[0], x = new Date(`${mais(d)}T10:00:00-03:00`);
        await receberAviso({ espaco: ESPACO, cabecalhos: { 'asaas-access-token': s.aviso_token }, corpo: PROVEDORES.falso.pagar(b.externo, forma, null, x) }, deps); return valor - PROVEDORES.falso.tarifa; };
      const liq = (await pago('Revisão do ar da recepção', 480, 'Academia Pulso', '11444777000161', 'pix', -4)) + (await pago('Troca de filtros do salão', 260, 'Condomínio Ipê', '45723174000110', 'boleto', -4));
      await pago('Visita técnica de orçamento', 150, 'Rosana Teles', '52998224725', 'boleto', -10);
      // na demonstração o boleto é de teste (sandbox), que a conciliação não usa (dinheiro de mentira); marca como do provedor de simulação, só aqui
      await db.query("update ans_boletos set provedor = 'falso' where espaco = $1", [ESPACO]);
      const ct = (await db.query("select c.id, (select saldo_final from ans_extrato_importacoes i where i.conta_id = c.id and saldo_final is not null order by saldo_em desc, criado desc limit 1) saldo from ans_extrato_contas c where c.espaco = $1 order by c.criado limit 1", [ESPACO])).rows[0];
      if (ct) await api.rpc('importar_extrato', { p_espaco: ESPACO, p: { conta_id: ct.id, arquivo: 'extrato-itau-repasse.ofx', formato: 'ofx', saldo_final: Math.round((Number(ct.saldo) + liq) * 100) / 100, saldo_em: H,
        linhas: [{ data: mais(-2), valor: Math.round(liq * 100) / 100, descricao: 'TED RECEBIDA ASAAS GESTAO FINANCEIRA S A', documento: '5501', fitid: `ASAAS${mais(-2).replace(/-/g, '')}01`, forma: 'transferencia' }] } });
    } catch (e) { console.warn('Demonstração do repasse do boleto:', e.message); }
    // um vencido de exemplo (só a demonstração mexe na data direto no banco)
    await db.exec('alter table ans_lancamentos disable trigger boleto_vivo');
    try { await db.query('update ans_boletos set vencimento = $2 where id = $1', [r3.boletos[0].id, mais(-4)]); await db.query('update ans_lancamentos set vencimento = $2 where id = $1', [l3, mais(-4)]); }
    finally { await db.exec('alter table ans_lancamentos enable trigger boleto_vivo'); }
  } finally { await db.query("select set_config('app.uid', '', false)"); }
}
