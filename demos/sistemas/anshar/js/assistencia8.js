// Anshar · assistência técnica, parte 8 (45-assistencia8.sql): diagnóstico técnico, conta bloqueada, serviço em terceiro, peça instalada,
// avisar o cliente por etapa, conferência da bancada, usado contestado, números da assistência e OS do caderno em lote.
import { esc, $, $$, ico, brl, num, hoje, maisDias, dataBR, horaBR, janela, toast, zap, encolhe, confirma, novoId, plural } from './util.js';
import { S, por, pode, carregar, nomePessoa, linkOrcamento } from './ponte.js';
import { desenhar } from './app.js';
import { qrSVG } from './qr.js';
import { blocoNumeros, esqueceNumeros } from './assistencia9.js';
import { msgRecebido, msgPronto, msgDevolver, msgOrcamentoTexto, garantiaResta, aparelhoDe, situacaoDe } from './assistencia-regras.js';
import { CAUSAS, QUALIDADES, CONTAS, CONTA_QUAIS, AVISOS, ETAPAS_LOTE, avisoDaVez, textoAviso, diagHTML, pecaTexto, pecasHTML, tempo, margemTexto, confereLote } from './assistencia8-regras.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="assistencia8.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'assistencia8.css'; document.head.append(l); }

const erro = (e) => toast(e.message, 'erro');
const aqui = (h) => location.hash.startsWith('#/' + h);
const quando = (t) => `${dataBR(t)} às ${horaBR(t)}`;
const quem = (u) => (u ? `, por ${esc(nomePessoa(u).split(' ')[0])}` : '');
// quem vê todas as OS (a mesma regra do banco)
const vertudo = () => pode('gestao') || (S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a)));
const podeLoja = () => pode('vender') || pode('estoque') || pode('gestao');
const mexe = () => S.ctx.grava && (pode('mover') || pode('vender'));
const opcoes = (l, atual) => l.map(([v, n]) => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(n)}</option>`).join('');

export const linkDaOS = (id) => `${location.origin}${location.pathname}#/pedido/${id}`;
export const qrDaOS = (id) => qrSVG(linkDaOS(id), 'QR que abre a OS');

// ================================================================ 2 conta e número de série na entrada (dentro de "Receber aparelho")
let REC = {};
const comImei = (ap) => ['celular', 'tablet'].includes(ap);
const AVISO_BLOQ = 'Conta bloqueada: não reserve nem use peça antes de o cliente liberar a conta ou provar que o aparelho é dele.';
export function camposReceber(R) {
  if (REC.ref !== R.ref) REC = { ref: R.ref, conta: 'nv', qual: '', ns: '' };
  return `<section class="rc-bloco"><h2>Conta e número de série</h2><div class="rc-tres"><label>iCloud, Google, Samsung ou empresa (MDM) ativo?<select data-a8r="conta">${opcoes(Object.entries(CONTAS), REC.conta)}</select></label>
    <label data-a8-qual ${REC.conta === 'bloqueado' ? '' : 'hidden'}>Qual conta<input data-a8r="qual" maxlength="80" list="a8-quais" value="${esc(REC.qual)}"><datalist id="a8-quais">${CONTA_QUAIS.map((c) => `<option value="${c}"></option>`).join('')}</datalist></label>
    <label data-a8-ns ${comImei(R.aparelho) ? '' : 'hidden'}>Número de série (além do IMEI)<input data-a8r="ns" maxlength="40" value="${esc(REC.ns)}" placeholder="Opcional"></label></div>
    <p class="a8-alerta" data-a8-alerta ${REC.conta === 'bloqueado' ? '' : 'hidden'}>${AVISO_BLOQ}</p></section>`;
}
export async function aoReceber(id, aparelho) {
  const ns = comImei(aparelho) ? REC.ns.trim() : ''; if (REC.conta === 'nv' && !ns) return;
  try { await S.api.rpc('os8_entrada', { p_pedido: id, p: { conta: REC.conta, conta_qual: REC.qual, num_serie: ns } }); } catch (e) { toast(`A conta e o número de série não foram salvos: ${e.message}`, 'erro'); }
}

if (typeof document !== 'undefined') {
  const guarda = (e) => { const k = e.target.dataset?.a8r; if (!k) return; REC[k] = e.target.value; if (k !== 'conta') return; const b = REC.conta !== 'bloqueado'; const q = $('[data-a8-qual]'), a = $('[data-a8-alerta]'); if (q) q.hidden = b; if (a) a.hidden = b; };
  document.addEventListener('input', guarda); document.addEventListener('change', guarda);
  document.addEventListener('click', (e) => { const t = e.target.closest?.('[data-a=rcTipo]'); if (t) { const n = $('[data-a8-ns]'); if (n) n.hidden = !comImei(t.dataset.v); } });
  // aparelho com conta bloqueada: pergunta antes de reservar ou usar peça, e anota na OS quem seguiu
  const PECA = ['osSoma', 'mbSoma', 'a7Enc', 'a8Peca']; let livre = null;
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('#tela [data-a]'); if (!b || !PECA.includes(b.dataset.a) || b === livre) return;
    const id = location.hash.match(/(?:pedido|bancada)\/([0-9a-f-]{36})/)?.[1]; if (!id) return;
    e.preventDefault(); e.stopImmediatePropagation();
    (async () => {
      const f = (await S.api.rpc('os_ficha', { p_pedido: id }).catch(() => null))?.ficha;
      if (f?.conta === 'bloqueado') {
        if (!(await confirma('Este aparelho está com conta bloqueada', `${AVISO_BLOQ} Quer seguir mesmo assim? Fica anotado na OS.`, 'Seguir mesmo assim'))) return;
        await S.api.rpc('os8_conta_ciente', { p_pedido: id });
      }
      livre = b; b.click(); livre = null;
    })().catch(erro);
  }, true);
}

// ================================================================ na folha da OS
const EX = new Map(); // pedido -> tudo da parte 8 (ans_os8_os)
const CHAVE = new Map();
function extras(P, x) {
  const k = `${P.etapa}|${P.total}|${x.ficha.conta}|${x.ficha.situacao}|${(x.avisos || []).length}`;
  if (CHAVE.get(P.id) !== k) { CHAVE.set(P.id, k); S.api.rpc('os8_os', { p_pedido: P.id }).then((d) => { EX.set(P.id, d); if (location.hash.includes(P.id)) desenhar(true); }).catch(() => CHAVE.delete(P.id)); }
  return EX.get(P.id);
}
const vez = (P, x, d) => avisoDaVez({ etapa: P.etapa, total: P.total, situacao: x.ficha.situacao, encomenda: d.encomenda, resta: garantiaResta(P), diag: !!d.diag });

export function topo(P, x) {
  if (!P?.id || !x?.ficha) return ''; const d = extras(P, x); if (!d) return ''; const f = x.ficha, c = d.conferencia, v = vez(P, x, d), tel = por('clientes', P.cliente_id)?.telefone;
  const bt = [v && pode('vender') && S.ctx.grava ? `<button class="bt bt-pri" data-a="a8Avisar">${ico('zap')}Avisar cliente</button>` : '', c && !c.marcado && mexe() ? `<button class="bt" data-a="a8Aqui" data-id="${c.id}">${ico('ok')}Está aqui na loja (conferência)</button>` : '', c?.marcado ? '<span class="pago">Conferido na loja</span>' : ''].filter(Boolean).join('');
  return `${f.conta === 'bloqueado' ? `<p class="a8-alerta">${AVISO_BLOQ}${f.conta_qual ? ` (${esc(f.conta_qual)})` : ''}</p>` : ''}${bt ? `<div class="a8-topo">${bt}${v && !tel ? '<span class="dica">Cliente sem WhatsApp cadastrado.</span>' : ''}</div>` : ''}`;
}

export function bloco(P, x) {
  if (!P?.id || !x?.ficha) return ''; const d = extras(P, x); if (!d) return '';
  const f = x.ficha, g = mexe(), aberto = !['concluido', 'cancelado'].includes(P.etapa), di = d.diag, fora = d.fora || [], m = d.margem, custo = !!m;
  const diag = `<section class="bloco"><h2>Diagnóstico técnico</h2>${di ? `${diagHTML(di).replace(/^<p><b>Diagnóstico técnico<\/b><\/p>/, '')}<p class="dica">${quando(di.em)}${quem(di.por)}. ${d.diag_recibo ? 'Sai no comprovante do cliente.' : 'Não sai no comprovante do cliente.'}</p>` : '<p class="dica">Opcional: o que o técnico encontrou, a causa, o que foi feito e as peças.</p>'}${g ? `<button class="bt" data-a="a8Diag">${di ? 'Mudar o diagnóstico' : 'Anotar diagnóstico'}</button>` : ''}</section>`;
  const conta = `<section class="bloco"><h2>Conta e número de série</h2><p>iCloud, Google, Samsung ou empresa (MDM): <b class="${f.conta === 'bloqueado' ? 'deve' : ''}">${CONTAS[f.conta || 'nv']}</b>${f.conta_qual ? ` (${esc(f.conta_qual)})` : ''}</p>${f.num_serie ? `<p>Número de série: ${esc(f.num_serie)}</p>` : ''}${g ? '<button class="bt" data-a="a8Conta">Anotar conta e série</button>' : ''}</section>`;
  const li = fora.map((y) => `<li><div><b>${esc(y.quem)}</b>: ${esc(y.o_que)}<small>Enviado ${dataBR(y.enviado)}${y.voltou ? `, voltou ${dataBR(y.voltou)}` : y.cancelado ? ', cancelado' : y.previsao ? `, previsão ${dataBR(y.previsao)}` : ''}${custo && !y.cancelado ? (y.confirmado ? ` · custo confirmado ${brl(y.custo_final)}` : y.custo != null ? ` · custo previsto ${brl(y.custo)}` : '') : ''}${y.volta_obs ? ` · ${esc(y.volta_obs)}` : ''}</small></div>
    <span>${g && !y.voltou && !y.cancelado ? `<button class="link" data-a="a8Voltou" data-id="${y.id}">Voltou</button><button class="link" data-a="a8Cancela" data-id="${y.id}">Cancelar envio</button>` : ''}${g && custo && y.voltou && !y.confirmado ? `<button class="link" data-a="a8Custo" data-id="${y.id}">Confirmar custo</button>` : ''}</span></li>`).join('');
  const terc = `<section class="bloco"><h2>Serviço em terceiro</h2>${li ? `<ul class="a8-lista">${li}</ul>` : '<p class="dica">Para quando o aparelho vai para outro laboratório ou técnico.</p>'}${g && aberto && !fora.some((y) => !y.voltou && !y.cancelado) ? '<button class="bt" data-a="a8Enviar">Enviar para fora</button>' : ''}</section>`;
  const pecas = `<section class="bloco"><h2>Peça instalada</h2>${d.pecas.length ? `<ul class="a8-lista">${d.pecas.map((y) => `<li><div>${esc(pecaTexto(y))}<small>${y.desta ? dataBR(y.em) : `Do atendimento original, OS ${y.numero}`}</small></div>${g && y.desta && (aberto || pode('gestao')) ? `<button class="link" data-a="a8TiraPeca" data-id="${y.id}">Apagar</button>` : ''}</li>`).join('')}</ul>` : '<p class="dica">Anote a qualidade, o lote e o fornecedor. Fica no histórico do aparelho e no comprovante de entrega. Não mexe no estoque nem no valor.</p>'}${g && P.etapa !== 'cancelado' ? '<button class="bt" data-a="a8Peca">Anotar peça instalada</button>' : ''}</section>`;
  const av = d.avisos.length ? `<section class="bloco"><h2>Avisos ao cliente</h2><ul class="a8-lista">${[...d.avisos].reverse().map((a) => `<li><div>${AVISOS[a.etapa]}<small>WhatsApp aberto em ${quando(a.em)}${quem(a.por)}</small></div></li>`).join('')}</ul></section>` : '';
  const marg = m && (fora.length || Number(m.pecas)) ? `<section class="bloco"><h2>Margem desta OS</h2><p>${margemTexto(m)}</p>${m.pendente ? '<p class="dica">Há custo de terceiro ainda não confirmado, fora desta conta.</p>' : ''}</section>` : '';
  return `${diag}${conta}${terc}${pecas}${av}${marg}`;
}

const nome1 = (c) => String(c?.nome || '').trim().split(/\s+/)[0] || '';
async function textoDe(tipo, P, x, d) {
  const c = por('clientes', P.cliente_id), emp = S.cfg.nome, f = x.ficha;
  if (tipo === 'recebido') return msgRecebido(P, c, emp);
  if (tipo === 'pronto') return f.fim ? msgDevolver(P, c, emp, f, { pix: S.cfg.pix }) : msgPronto(P, c, emp, { modelo: S.cfg.mensagens?.aparelho_pronto, pix: S.cfg.pix });
  if (tipo === 'aprovacao') { const itens = await S.api.listar('pedido_itens', { eq: { pedido_id: P.id }, ordem: [['ordem']] }); return msgOrcamentoTexto(P, c, emp, { itens, link: S.demo ? '' : linkOrcamento(P) }); }
  const enc = tipo === 'peca_encomendada' ? (await S.api.rpc('os_encomendas_de', { p_pedido: P.id }).catch(() => [])).find((e) => e.situacao === 'encomendada') : null;
  return textoAviso(tipo, { cliente: nome1(c), aparelho: aparelhoDe(P), numero: P.numero, empresa: emp, defeito: d.diag?.defeito, previsao: enc?.previsao, ate: P.concluido_em && maisDias(P.concluido_em, Number(P.garantia_dias)) });
}
const anexo = async (file) => {
  if (!file?.size) return '';
  if (file.type.startsWith('image/')) return encolhe(file, 1280, 700000);
  if (file.type !== 'application/pdf' || file.size > 1000000) throw new Error('O anexo precisa ser uma foto ou um PDF de até 1 MB.');
  return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('Não deu para ler o arquivo.')); r.readAsDataURL(file); });
};
function janelaVoltou(id, depois) {
  janela({ titulo: 'Aparelho voltou do terceiro', botao: 'Registrar a volta', corpo: `<label>Voltou em<input name="d" type="date" value="${hoje()}" max="${hoje()}" required></label><label>Como voltou<input name="o" maxlength="300" placeholder="Ex.: placa consertada e testada"></label>`,
    async envia(d) { await S.api.rpc('os8_fora_voltou', { p_id: id, p: { voltou: d.d, obs: d.o } }); await depois('Volta registrada'); } });
}
function janelaCusto(id, previsto, depois) {
  janela({ titulo: 'Confirmar o custo do terceiro', botao: 'Confirmar custo', corpo: `<label>Quanto foi cobrado<input name="c" inputmode="decimal" required value="${previsto != null ? String(previsto).replace('.', ',') : ''}"></label><p class="dica">Só depois de confirmado o valor entra na margem da OS e no Resultado. Não lança conta a pagar.</p>`,
    async envia(d) { await S.api.rpc('os8_fora_confirmar', { p_id: id, p_custo: num(d.c) }); await depois('Custo confirmado'); } });
}

// reler: a mesma função da folha da OS (esquece a ficha guardada, recarrega e redesenha)
export const acoes = (get, reler) => {
  const depois = (msg) => { const P = get(); EX.delete(P.id); CHAVE.delete(P.id); return reler(P, msg); };
  return {
    async a8Avisar() {
      const P = get(), c = por('clientes', P.cliente_id); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
      const x = await S.api.rpc('os_ficha', { p_pedido: P.id }), d = EX.get(P.id), v = vez(P, x, d) || 'recebido', txt = await textoDe(v, P, x, d);
      janela({ titulo: `Avisar cliente, OS ${P.numero}`, botao: 'Abrir o WhatsApp', largo: true, corpo: `<label>Qual aviso<select name="tipo">${opcoes(Object.entries(AVISOS).filter(([k]) => (k === 'garantia') === (P.etapa === 'concluido')), v)}</select></label><label>Mensagem (pode mudar)<textarea name="txt" rows="9" maxlength="1500" required>${esc(txt)}</textarea></label><p class="dica">O WhatsApp abre com a mensagem escrita. Quem envia é você. Fica anotado na OS quem avisou e quando.</p>`,
        aoAbrir(j) { const s = j.querySelector('[name=tipo]'); s.onchange = async () => { try { j.querySelector('[name=txt]').value = await textoDe(s.value, P, x, d); } catch (e) { erro(e); } }; },
        async envia(f) { zap(c.telefone, f.txt); await S.api.rpc('os8_avisar', { p_pedido: P.id, p_etapa: f.tipo, p_texto: f.txt }); await depois('Aviso anotado na OS'); } });
    },
    async a8Aqui(b) { await S.api.rpc('os8_conf_marcar', { p_conf: b.dataset.id, p: { pedido_id: get().id } }); await depois('Marcado na conferência'); },
    a8Diag() { const P = get(), e = EX.get(P.id), d = e.diag || {};
      janela({ titulo: `Diagnóstico técnico, OS ${P.numero}`, botao: 'Salvar', largo: true, corpo: `<label>Defeito encontrado<textarea name="defeito" rows="2" maxlength="600">${esc(d.defeito || '')}</textarea></label><div class="dois"><label>Causa provável<select name="causa"><option value="">Não informar</option>${opcoes(CAUSAS.map((c) => [c, c]), d.causa)}</select></label><label>Outra causa ou detalhe<input name="causa_outra" maxlength="200" value="${esc(d.causa_outra || '')}"></label></div>
        <label>O que foi feito<textarea name="feito" rows="2" maxlength="600">${esc(d.feito || '')}</textarea></label><label>Peças necessárias<input name="pecas" maxlength="400" value="${esc(d.pecas || '')}"></label>${pode('gestao') ? `<label class="caixinha"><input type="checkbox" name="rec" ${e.diag_recibo ? 'checked' : ''}><span>Mostrar o diagnóstico no comprovante do cliente<small>Vale para todas as OS da empresa.</small></span></label>` : ''}`,
      async envia(f) { await S.api.rpc('os8_diag', { p_pedido: P.id, p: { defeito: f.defeito, causa: f.causa, causa_outra: f.causa_outra, feito: f.feito, pecas: f.pecas, ...(pode('gestao') ? { no_recibo: !!f.rec } : {}) } }); await depois('Diagnóstico salvo'); } }); },
    async a8Conta() { const P = get(), a = (await S.api.rpc('os_ficha', { p_pedido: P.id })).ficha;
        janela({ titulo: `Conta e número de série, OS ${P.numero}`, botao: 'Salvar', corpo: `<label>iCloud, Google, Samsung ou empresa (MDM) ativo?<select name="conta">${opcoes(Object.entries(CONTAS), a.conta || 'nv')}</select></label><label>Qual conta (se estiver bloqueado)<input name="q" maxlength="80" list="a8-quais2" value="${esc(a.conta_qual || '')}"><datalist id="a8-quais2">${CONTA_QUAIS.map((c) => `<option value="${c}"></option>`).join('')}</datalist></label><label>Número de série<input name="ns" maxlength="40" value="${esc(a.num_serie || '')}"></label>`,
          async envia(d) { await S.api.rpc('os8_entrada', { p_pedido: P.id, p: { conta: d.conta, conta_qual: d.q, num_serie: d.ns } }); await depois('Salvo'); } }); },
    a8Enviar() { const P = get(), custo = !!EX.get(P.id).margem;
      janela({ titulo: `Enviar para fora, OS ${P.numero}`, botao: 'Registrar envio', corpo: `<label>Para quem *<input name="quem" required maxlength="80" placeholder="Laboratório ou técnico"></label><label>O que vai fazer *<input name="o" required maxlength="200" placeholder="Ex.: reparo de placa"></label><div class="dois"><label>Data do envio<input name="e" type="date" value="${hoje()}" max="${hoje()}"></label><label>Previsão de volta<input name="p" type="date" value="${maisDias(hoje(), 5)}"></label></div>${custo ? '<label>Custo combinado<input name="c" inputmode="decimal" placeholder="Opcional"></label>' : ''}`,
      async envia(d) { await S.api.rpc('os8_fora_enviar', { p_pedido: P.id, p: { quem: d.quem, o_que: d.o, enviado: d.e, previsao: d.p, custo: d.c ? num(d.c) : '' } }); await depois('Envio registrado'); } }); },
    a8Voltou: (b) => janelaVoltou(b.dataset.id, depois),
    a8Custo(b) { const y = EX.get(get().id).fora.find((z) => z.id === b.dataset.id); janelaCusto(b.dataset.id, y?.custo, depois); },
    async a8Cancela(b) { if (!(await confirma('Cancelar o envio', 'O aparelho não saiu da loja ou o serviço foi desfeito?', 'Cancelar o envio'))) return; await S.api.rpc('os8_fora_cancelar', { p_id: b.dataset.id }); await depois('Envio cancelado'); },
    a8Peca() { const P = get(), itens = S.D.itens.filter((i) => i.tipo === 'produto' && i.ativo !== false), daOS = (P.itens || []).map((i) => por('itens', i.item_id)).find((i) => i?.tipo === 'produto');
      janela({ titulo: `Peça instalada, OS ${P.numero}`, botao: 'Anotar', corpo: `<label>Peça *<input name="d" required maxlength="160" list="a8-pecas" value="${esc(daOS?.nome || '')}" placeholder="Ex.: tela do A54"><datalist id="a8-pecas">${itens.map((i) => `<option value="${esc(i.nome)}"></option>`).join('')}</datalist></label><label>Qualidade *<select name="q" required><option value="">Escolha</option>${opcoes(Object.entries(QUALIDADES))}</select></label><div class="dois"><label>Lote ou série da peça<input name="l" maxlength="60"></label><label>Fornecedor ou aparelho de origem<input name="f" maxlength="80"></label></div><p class="dica">Peça usada ou retirada de sucata só com autorização do cliente. Guarde a mensagem dele (Código de Defesa do Consumidor, artigos 21 e 70).</p>`,
      async envia(d) { const i = itens.find((y) => y.nome.toLowerCase() === d.d.trim().toLowerCase()); await S.api.rpc('os8_peca', { p_pedido: P.id, p: { item_id: i?.id || '', descricao: d.d, qualidade: d.q, lote: d.l, fornecedor: d.f } }); await depois('Peça anotada'); } }); },
    async a8TiraPeca(b) { if (!(await confirma('Apagar a anotação', 'Apaga só o registro da peça instalada. Estoque e valor não mudam.', 'Apagar'))) return; await S.api.rpc('os8_peca_apagar', { p_id: b.dataset.id }); await depois('Apagado'); },
  };
};
// diagnóstico (se a empresa marcou) no comprovante, e as peças instaladas no de entrega; antes da assinatura
export async function noComprovante(id, entrega) {
  const d = await S.api.rpc('os8_os', { p_pedido: id }).catch(() => null); if (!d) return;
  const html = (d.diag_recibo ? diagHTML(d.diag) : '') + (entrega ? pecasHTML(d.pecas) : '');
  if (!html) return; const a = $('#impresso .rc-ass'); if (a) a.insertAdjacentHTML('beforebegin', html); else $('#impresso > *')?.insertAdjacentHTML('beforeend', html);
}

// ================================================================ 3 fora da loja (#/os-fora)
let FO = null;
const lerFO = async () => { FO = await S.api.rpc('os8_fora_lista', { p_espaco: S.espaco }); if (aqui('os-fora')) desenhar(true); };
const fora = {
  entra() { FO = null; lerFO().catch(erro); },
  render() {
    const cab = '<header class="cab"><div><h1>Fora da loja</h1><p class="dica">Aparelhos enviados para outro laboratório ou técnico. Os atrasados vêm primeiro.</p></div></header>';
    if (!FO) return `${cab}<p class="nada">Buscando…</p>`;
    const L = FO.filter((x) => !S.unidade || x.unidade_id === S.unidade), custo = !!(pode('gestao') || pode('estoque') || pode('vender'));
    const linha = (x) => `<li><div><a href="#/pedido/${x.pedido_id}"><b>OS ${x.numero}</b> ${esc(x.objeto || '')}</a><small>${esc(x.cliente || 'Sem cliente')} · com ${esc(x.quem)}: ${esc(x.o_que)}</small><small class="${x.atraso ? 'deve' : ''}">${x.voltou ? `Voltou ${dataBR(x.voltou)}, falta confirmar o custo` : `Enviado ${dataBR(x.enviado)}${x.previsao ? `, previsão ${dataBR(x.previsao)}` : ', sem previsão'}${x.atraso ? `, ${plural(x.atraso, 'dia', 'dias')} de atraso` : ''}`}</small></div>
      <span>${mexe() && !x.voltou ? `<button class="bt" data-a="a8fVoltou" data-id="${x.id}">Voltou</button>` : ''}${mexe() && custo && x.voltou ? `<button class="bt" data-a="a8fCusto" data-id="${x.id}">Confirmar custo</button>` : ''}</span></li>`;
    return `${cab}${L.length ? `<section class="bloco"><ul class="a8-lista">${L.map(linha).join('')}</ul></section>` : '<p class="vazio">Nenhum aparelho fora. Para enviar um, abra a OS e toque em “Enviar para fora”.</p>'}`;
  },
  acoes: {
    a8fVoltou: (b) => janelaVoltou(b.dataset.id, async (m) => { toast(m); await lerFO(); }),
    a8fCusto: (b) => janelaCusto(b.dataset.id, FO.find((y) => y.id === b.dataset.id)?.custo, async (m) => { toast(m); await lerFO(); }),
  },
};

// ================================================================ 7 conferência da bancada (#/os-conferencia)
let CF = null;
const lerCF = async () => { CF = await S.api.rpc('os8_conf', { p_espaco: S.espaco, p_unidade: S.unidade }); if (aqui('os-conferencia')) desenhar(true); };
const temLeitor = () => typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;
const os = (y) => `<div><a href="#/pedido/${y.pedido_id}"><b>OS ${y.numero}</b> ${esc(y.objeto || y.descricao || '')}</a><small>${esc(y.cliente || '')}</small></div>`;
const lista = (t, l, f, cls = '') => (l.length ? `<section class="bloco ${cls}"><h2>${t} <b>${l.length}</b></h2><ul class="a8-lista">${l.map(f).join('')}</ul></section>` : '');
const marcar = async (p) => { await S.api.rpc('os8_conf_marcar', { p_conf: CF.conf.id, p }); await lerCF(); };
function lerQR() {
  let fluxo = null, t = 0; const para = () => { clearInterval(t); fluxo?.getTracks().forEach((x) => x.stop()); };
  const j = janela({ titulo: 'Ler o QR das etiquetas', botao: '', corpo: '<video class="a8-video" playsinline muted></video><p class="dica" data-a8-lido>Aponte para a etiqueta. Pode passar uma atrás da outra.</p>' });
  j.d.addEventListener('close', para);
  navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(async (s) => {
    fluxo = s; if (!j.d.isConnected) return para(); const v = j.d.querySelector('video'); v.srcObject = s; await v.play();
    const det = new window.BarcodeDetector({ formats: ['qr_code'] }); const vistos = new Set();
    t = setInterval(async () => { const r = await det.detect(v).catch(() => []); const id = r[0]?.rawValue.match(/#\/pedido\/([0-9a-f-]{36})/)?.[1]; if (!id || vistos.has(id)) return; vistos.add(id);
      try { await marcar({ pedido_id: id }); const y = CF.esperados.find((z) => z.pedido_id === id); j.d.querySelector('[data-a8-lido]').textContent = y ? `OS ${y.numero} marcada.` : 'Marcada. Esta não estava na lista: aparece em “Sobrando”.'; } catch (e) { erro(e); } }, 400);
  }).catch(() => { toast('Não deu para abrir a câmera. Marque pelo toque ou pelo número.', 'erro'); j.fecha(); });
}
const conferencia = {
  entra() { CF = null; lerCF().catch(erro); },
  render() {
    const cab = '<header class="cab"><div><h1>Conferência da bancada</h1><p class="dica">Confira se os aparelhos dos clientes estão na loja. Marque pelo toque, pelo número da OS ou lendo o QR da etiqueta.</p></div></header>';
    if (!vertudo()) return `${cab}<p class="vazio">A sua conta não faz a conferência. No celular, leia o QR da etiqueta e toque em “Está aqui” na OS.</p>`;
    if (!CF) return `${cab}<p class="nada">Buscando…</p>`;
    const c = CF.conf, aberta = c && !c.fechada_em, faltam = CF.esperados.filter((y) => !y.item_id), achados = CF.esperados.filter((y) => y.item_id);
    const acoesTopo = !S.ctx.grava ? '' : aberta ? `<form data-f="a8Num" class="a8-topo"><label>Nº da OS<input name="n" inputmode="numeric" required></label><button class="bt">Está aqui</button>${temLeitor() ? `<button type="button" class="bt" data-a="a8Qr">${ico('busca')}Ler QR com a câmera</button>` : ''}<button type="button" class="link" data-a="a8SemOS">Anotar aparelho sem OS</button><button type="button" class="bt bt-pri" data-a="a8Fechar">Fechar conferência</button></form>`
      : `<div class="a8-topo"><button class="bt bt-pri" data-a="a8Abrir">Começar a conferência</button><span class="dica">${CF.esperados.length ? `${plural(CF.esperados.length, 'aparelho deveria', 'aparelhos deveriam')} estar na loja agora.` : 'Nenhum aparelho em aberto.'}</span></div>`;
    const sobra = (y) => `<li><div>${y.pedido_id ? `<a href="#/pedido/${y.pedido_id}"><b>OS ${y.numero}</b></a> ` : ''}${esc(y.descricao || '')}<small>${esc(y.motivo)}</small></div>${aberta ? `<button class="link" data-a="a8Desmarca" data-id="${y.item_id}">Tirar</button>` : ''}</li>`;
    const corpo = aberta ? `<p class="maior">${achados.length} de ${CF.esperados.length} conferidos.</p>${lista('Falta achar', faltam, (y) => `<li>${os(y)}<button class="bt" data-a="a8Marca" data-id="${y.pedido_id}">Está aqui</button></li>`)}${lista('Sobrando', CF.sobram, sobra)}${lista('Conferidos', achados, (y) => `<li>${os(y)}<button class="link" data-a="a8Desmarca" data-id="${y.item_id}">Desmarcar</button></li>`)}`
      : c ? `<p class="maior">Última conferência: ${quando(c.fechada_em)}${quem(c.fechada_por)}. ${CF.faltam.length || CF.sobram.length ? `<b class="deve">Faltando ${CF.faltam.length}, sobrando ${CF.sobram.length}.</b>` : '<b class="pago">Tudo certo.</b>'}</p>${lista('Faltaram', CF.faltam, (y) => `<li>${os(y)}</li>`)}${lista('Sobrando', CF.sobram, sobra)}` : '';
    return `${cab}${acoesTopo}${corpo}${lista('Recebidos hoje', CF.recebidos, (y) => `<li>${os(y)}</li>`)}${lista('Entregues hoje', CF.entregues, (y) => `<li>${os(y)}</li>`)}`;
  },
  acoes: {
    async a8Abrir() { await S.api.rpc('os8_conf_abrir', { p_espaco: S.espaco, p_unidade: CF.unidade_id }); await lerCF(); },
    a8Marca: (b) => marcar({ pedido_id: b.dataset.id }),
    async a8Desmarca(b) { await S.api.rpc('os8_conf_desmarcar', { p_item: b.dataset.id }); await lerCF(); },
    a8Qr: () => lerQR(),
    a8SemOS() { janela({ titulo: 'Aparelho sem OS', botao: 'Anotar', corpo: '<label>Qual aparelho<input name="d" required maxlength="160" placeholder="Ex.: iPhone preto sem etiqueta"></label>', async envia(d) { await marcar({ descricao: d.d }); } }); },
    async a8Fechar() { const n = CF.esperados.filter((y) => !y.item_id).length; if (!(await confirma('Fechar a conferência', n ? `${plural(n, 'aparelho ainda não foi achado', 'aparelhos ainda não foram achados')}. Fechar mesmo assim?` : 'Todos foram achados. Fechar?', 'Fechar conferência', n > 0))) return; await S.api.rpc('os8_conf_fechar', { p_conf: CF.conf.id }); await lerCF(); },
  },
  envia: { a8Num: (d) => marcar({ numero: d.n }) },
};

// ================================================================ 8 usado contestado (#/os-contestados)
let CT = null, US = [];
const lerCT = async () => { [CT, US] = await Promise.all([S.api.rpc('os8_contest_ver', { p_espaco: S.espaco }), S.api.listar('os_usados', { cols: 'id,marca,modelo,serie,criado', ordem: [['criado', 'desc']], limite: 300 })]); if (aqui('os-contestados')) desenhar(true); };
const campoAnexo = '<label>Anexo (foto ou PDF do boletim)<input name="a" type="file" accept="image/*,application/pdf"></label>';
export function janelaContestar(usado, lista_, depois) {
  janela({ titulo: 'Registrar aparelho contestado ou roubado', botao: 'Registrar e travar a venda', corpo: `${usado ? '' : `<label>Aparelho usado<select name="usado" required><option value="">Escolha</option>${opcoes(lista_.map((u) => [u.id, `${[u.marca, u.modelo].filter(Boolean).join(' ')} · ${u.serie}`]))}</select></label>`}<div class="dois"><label>Situação<select name="s"><option value="contestado">Contestado (alguém diz que é dele)</option><option value="roubado">Registro de roubo ou furto</option></select></label><label>Nº do boletim de ocorrência<input name="bo" maxlength="60"></label></div><label>O que aconteceu *<textarea name="t" rows="2" maxlength="400" required></textarea></label>${campoAnexo}`,
    async envia(d, f) { await S.api.rpc('os8_contestar', { p_usado: usado || d.usado, p: { situacao: d.s, bo: d.bo, texto: d.t, anexo: await anexo(f.a.files[0]) } }); toast('Venda travada'); await depois?.(); } });
}
const contestados = {
  entra() { CT = null; lerCT().catch(erro); },
  render() {
    const cab = `<header class="cab"><div><h1>Usados contestados</h1><p class="dica">Aparelho com suspeita ou boletim de ocorrência fica travado para venda até a gestão resolver.</p></div><div class="cab-dir">${S.ctx.grava && podeLoja() ? '<button class="bt bt-pri" data-a="a8Contestar">Registrar contestação</button>' : ''}</div></header>`;
    if (!podeLoja()) return `${cab}<p class="vazio">A sua conta não mexe em aparelho usado. Quem libera é o administrador.</p>`;
    if (!CT) return `${cab}<p class="nada">Buscando…</p>`;
    const caso = (c) => `<section class="bloco"><h2>${esc([c.marca, c.modelo].filter(Boolean).join(' '))} <span class="etq ${c.resolvido_em ? 'sit-pronto' : 'sit-recusado'}">${c.resolvido_em ? (c.liberado ? 'Resolvido, liberado' : 'Resolvido, fora da venda') : c.situacao === 'roubado' ? 'Roubado' : 'Contestado'}</span></h2>
      <p>IMEI ou série ${esc(c.serie)} · comprado de ${esc(c.vendedor)}${c.bo ? ` · BO ${esc(c.bo)}` : ''}</p><ul class="a8-lista">${(c.historico || []).map((h) => `<li><div>${esc(h.texto)}<small>${quando(h.em)}${quem(h.por)}</small></div></li>`).join('')}</ul>
      <div class="a8-topo">${c.anexo ? `<a class="link" href="${esc(c.anexo)}" download="anexo-${esc(c.serie)}.${c.anexo.startsWith('data:application/pdf') ? 'pdf' : 'jpg'}">Baixar o anexo</a>` : ''}${!c.resolvido_em && S.ctx.grava ? `<button class="bt" data-a="a8Provid" data-id="${c.id}">Anotar providência</button>${pode('gestao') ? `<button class="bt" data-a="a8Resolver" data-id="${c.id}">Resolver</button>` : '<span class="dica">Só a gestão resolve.</span>'}` : ''}</div></section>`;
    return `${cab}${CT.length ? CT.map(caso).join('') : '<p class="vazio">Nenhum aparelho contestado. Se aparecer um problema de origem, registre aqui para travar a venda.</p>'}`;
  },
  acoes: {
    a8Contestar() { if (!US.length) throw new Error('Nenhum aparelho usado comprado ainda.'); janelaContestar(null, US, lerCT); },
    a8Provid(b) { janela({ titulo: 'Anotar providência', botao: 'Anotar', corpo: `<label>O que foi feito *<textarea name="t" rows="2" maxlength="400" required></textarea></label><label>Nº do boletim de ocorrência<input name="bo" maxlength="60"></label>${campoAnexo}`,
      async envia(d, f) { await S.api.rpc('os8_contest_anotar', { p_id: b.dataset.id, p: { texto: d.t, bo: d.bo, anexo: await anexo(f.a.files[0]) } }); await lerCT(); } }); },
    a8Resolver(b) { janela({ titulo: 'Resolver a contestação', botao: 'Resolver', corpo: '<label>Decisão<select name="l"><option value="">Não volta para a venda (devolvido ao dono ou à polícia)</option><option value="1">Liberar para venda</option></select></label><label>Motivo *<textarea name="m" rows="2" maxlength="300" required></textarea></label>',
      async envia(d) { await S.api.rpc('os8_contest_resolver', { p_id: b.dataset.id, p: { motivo: d.m, liberado: !!d.l } }); await carregar('itens', 'saldos'); await lerCT(); toast('Resolvido'); } }); },
  },
};

// ================================================================ 9 números da assistência (#/os-numeros)
const NU = { de: '', ate: '', d: null };
const lerNU = async () => { NU.d = await S.api.rpc('os8_numeros', { p_espaco: S.espaco, p_ini: NU.de, p_fim: NU.ate }); if (aqui('os-numeros')) desenhar(true); };
const cartao = (t, v, s) => `<section class="bloco"><h2>${t}</h2><p class="maior"><b>${v}</b></p><p class="dica">${s}</p></section>`;
const numeros = {
  entra() { NU.de ||= maisDias(hoje(), -30); NU.ate ||= hoje(); NU.d = null; esqueceNumeros(); if (pode('gestao')) lerNU().catch(erro); },
  render() {
    const cab = `<header class="cab"><div><h1>Números da assistência</h1><p class="dica">Tempos, orçamentos, retornos e atrasos no período escolhido.</p></div></header>`;
    if (!pode('gestao')) return `${cab}<p class="vazio">Esta tela é só para a gestão.</p>`;
    const filtro = `<form data-f="a8Per" class="a8-topo"><label>De<input type="date" name="de" value="${NU.de}" required></label><label>Até<input type="date" name="ate" value="${NU.ate}" required></label><button class="bt">Ver período</button></form>`;
    const d = NU.d; if (!d) return `${cab}${filtro}<p class="nada">Calculando…</p>`;
    const tot = d.aprovados + d.recusados;
    return `${cab}${filtro}<div class="a8-nums">${cartao('Tempo médio de reparo', tempo(d.reparo.horas), d.reparo.n ? `Da entrada até ficar pronto, em ${plural(d.reparo.n, 'aparelho', 'aparelhos')}.${Number(d.reparo.bancada) >= 1 ? ` Na bancada: ${tempo(d.reparo.bancada)}.` : ''}` : 'Nenhum aparelho ficou pronto no período.')}
      ${cartao('Tempo esperando peça', tempo(d.peca.horas), `${plural(d.peca.n, 'peça chegou', 'peças chegaram')} no período (da encomenda até chegar). Esperando agora: ${d.peca.esperando}.`)}
      ${cartao('Orçamentos aprovados e recusados', `${d.aprovados} a ${d.recusados}`, tot ? `${Math.round((d.aprovados * 100) / tot)}% aprovados (contam as aprovações e recusas registradas na OS).` : 'Nenhuma resposta registrada no período.')}</div>
      <section class="bloco"><h2>Retornos em garantia por técnico</h2>${d.retornos.length ? `<div class="rola"><table class="tab"><thead><tr><th>Técnico</th><th class="d">Voltaram</th><th class="d">Entregues no período</th></tr></thead><tbody>${d.retornos.map((r) => `<tr><td>${esc(r.nome || 'Sem técnico')}</td><td class="d">${r.retornos}</td><td class="d">${r.entregues}</td></tr>`).join('')}</tbody></table></div>` : '<p class="dica">Nenhum retorno em garantia no período.</p>'}</section>
      <section class="bloco"><h2>Atrasados por motivo</h2>${d.atrasados.length ? `<ul class="a8-lista">${d.atrasados.map((a) => `<li><div>${esc(a.motivo)}</div><b>${a.n}</b></li>`).join('')}</ul><p class="dica">OS com prazo dentro do período que passaram dele.</p>` : '<p class="dica">Nenhuma OS com prazo neste período passou dele.</p>'}</section>${blocoNumeros(NU.de, NU.ate)}`;
  },
  envia: { async a8Per(d) { NU.de = d.de; NU.ate = d.ate; await lerNU(); } },
};

// ================================================================ 10 OS do caderno em lote (#/os-lote)
const nova = () => ({ nome: '', telefone: '', modelo: '', defeito: '', etapa: 'recebido', data: hoje(), valor: '' });
let LT = null;
const zeraLT = () => { LT = { ref: novoId(), linhas: [nova(), nova(), nova()], conf: null, repetir: new Set(), feito: null }; };
const lerTela = () => $$('.a8-linha').forEach((d, i) => $$('[data-k]', d).forEach((c) => { LT.linhas[i][c.dataset.k] = c.value; }));
const campoL = (l, k, t, extra = '') => `<label>${t}<input data-k="${k}" value="${esc(l[k])}" ${extra}></label>`;
function jaAberta(l) { const tel = l.telefone.replace(/\D/g, ''), m = l.modelo.toLowerCase(); return S.D.pedidos.find((p) => ['orcamento', 'fila', 'fazendo', 'pronto'].includes(p.etapa) && (p.objeto || '').toLowerCase().endsWith(m) && (por('clientes', p.cliente_id)?.telefone || '').replace(/\D/g, '') === tel); }
const lote = {
  get editando() { return !!LT && !LT.feito && LT.linhas.some((l) => l.nome || l.modelo); },
  entra() { if (!LT || LT.feito) zeraLT(); },
  render() {
    const cab = '<header class="cab"><div><h1>OS do caderno</h1><p class="dica">Lance de uma vez as OS que já estão na bancada. Primeiro você confere, depois grava.</p></div></header>';
    if (!pode('vender') || !S.ctx.grava) return `${cab}<p class="vazio">A sua conta não abre OS agora. Quem libera é o administrador.</p>`;
    LT ||= (zeraLT(), LT);
    if (LT.feito) return `${cab}<p class="maior">${plural(LT.feito.filter((x) => !x.repetida).length, 'OS criada', 'OS criadas')}.</p><ul class="a8-lista">${LT.feito.map((x) => `<li><div>Linha ${x.linha}: ${x.repetida ? `já existia a OS ${x.numero}, não gravei de novo` : `<a href="#/pedido/${x.id}">OS ${x.numero}</a>`}</div></li>`).join('')}</ul><button class="bt bt-pri" data-a="a8Mais">Lançar mais</button>`;
    if (LT.conf) {
      const ruins = LT.conf.filter((l) => l.erros.length).length;
      return `${cab}<div class="rola"><table class="tab"><thead><tr><th>Cliente</th><th>Aparelho e defeito</th><th>Etapa</th><th>Entrada</th><th class="d">Valor</th><th>Conferência</th></tr></thead><tbody>${LT.conf.map((l, i) => { const ja = !l.erros.length && jaAberta(l); return `<tr><td>${esc(l.nome)}<small>${esc(l.telefone)}</small></td><td data-l="Aparelho">${esc(l.modelo)}<small>${esc(l.defeito)}</small></td><td data-l="Etapa">${ETAPAS_LOTE.find(([k]) => k === l.etapa)[1]}</td><td data-l="Entrada">${dataBR(l.data)}</td><td class="d" data-l="Valor">${brl(l.valor)}</td>
        <td data-l="Conferência">${l.erros.length ? `<span class="deve">${esc(l.erros.join(', '))}</span>` : ja || l.repetida ? `<span class="deve">${ja ? `Parece a OS ${ja.numero}, já aberta` : 'Repetida na lista'}</span><label class="caixinha"><input type="checkbox" data-rep="${i}" ${LT.repetir.has(i) ? 'checked' : ''}><span>Lançar mesmo assim</span></label>` : '<span class="pago">Certo</span>'}</td></tr>`; }).join('')}</tbody></table></div>
        <div class="a8-topo"><button class="bt" data-a="a8Voltar">Voltar e corrigir</button><button class="bt bt-pri" data-a="a8Gravar" ${ruins ? 'disabled' : ''}>Gravar ${plural(LT.conf.length, 'linha', 'linhas')}</button>${ruins ? '<span class="deve">Corrija as linhas marcadas antes de gravar.</span>' : ''}</div>`;
    }
    return `${cab}<div class="a8-linhas">${LT.linhas.map((l) => `<div class="a8-linha">${campoL(l, 'nome', 'Nome', 'maxlength="120"')}${campoL(l, 'telefone', 'Telefone', 'type="tel" maxlength="30"')}${campoL(l, 'modelo', 'Modelo', 'maxlength="80"')}${campoL(l, 'defeito', 'Defeito', 'maxlength="300"')}<label>Etapa<select data-k="etapa">${opcoes(ETAPAS_LOTE, l.etapa)}</select></label>${campoL(l, 'data', 'Entrada', `type="date" max="${hoje()}"`)}${campoL(l, 'valor', 'Valor', 'inputmode="decimal"')}</div>`).join('')}</div>
      <div class="a8-topo"><button class="bt" data-a="a8Linha">${ico('mais')}Mais uma linha</button><button class="bt bt-pri" data-a="a8Conferir">Conferir antes de gravar</button><span class="dica">Linha em branco é ignorada.</span></div>`;
  },
  digita(t) { const d = t.closest('.a8-linha'); if (d && t.dataset.k) LT.linhas[$$('.a8-linha').indexOf(d)][t.dataset.k] = t.value; },
  muda(t) { if (t.dataset.rep != null) { const i = Number(t.dataset.rep); if (t.checked) LT.repetir.add(i); else LT.repetir.delete(i); } else this.digita(t); },
  acoes: {
    a8Linha() { lerTela(); if (LT.linhas.length >= 100) throw new Error('São 100 linhas por vez. Grave estas e lance o resto depois.'); LT.linhas.push(nova()); desenhar(true); $$('.a8-linha [data-k=nome]').at(-1)?.focus(); },
    a8Conferir() { lerTela(); const c = confereLote(LT.linhas, hoje()); if (!c.length) throw new Error('Preencha pelo menos uma linha.'); LT.conf = c; LT.repetir = new Set(); desenhar(true); },
    a8Voltar() { LT.conf = null; desenhar(true); },
    async a8Gravar() {
      const linhas = LT.conf.map(({ erros, repetida, ...l }, i) => ({ ...l, repetir: LT.repetir.has(i), pula: (repetida && !LT.repetir.has(i)) })).filter((l) => !l.pula).map(({ pula, ...l }) => l);
      LT.feito = await S.api.rpc('os8_lote', { p_espaco: S.espaco, p_ref: LT.ref, p_linhas: linhas, p_unidade: S.unidade }); await carregar('pedidos', 'clientes', 'extras'); desenhar(true); },
    a8Mais() { zeraLT(); desenhar(true); },
  },
};

export const rotas = { 'os-lote': ['OS do caderno', 'chegou', lote], 'os-conferencia': ['Conferência da bancada', 'ok', conferencia], 'os-fora': ['Fora da loja', 'agenda', fora], 'os-contestados': ['Usados contestados', 'cadeado', contestados], 'os-numeros': ['Números da assistência', 'resultado', numeros] };
export const menu = [['os-conferencia', 'Conferência da bancada', 'ok'], ['os-fora', 'Fora da loja', 'agenda'], ['os-contestados', 'Usados contestados', 'cadeado'], ['os-numeros', 'Números da assistência', 'resultado'], ['os-lote', 'OS do caderno', 'chegou']];
export const financeiro = { rotas: {}, menu: [] }, estoque = { rotas: {}, menu: [] }, admin = { rotas: {}, menu: [] };

// ================================================================ exemplo da assistência (demo.js chama depois do exemplo da parte 7)
export async function demo(api, { ESPACO, db }) {
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('ramo') !== 'assistencia') return;
  const de = async (nome) => (await db.query('select p.id, p.unidade_id from ans_pedidos p join ans_clientes c on c.id = p.cliente_id join ans_os_entrada f on f.pedido_id = p.id where p.espaco = $1 and c.nome = $2 order by p.criado desc limit 1', [ESPACO, nome])).rows[0];
  const [jl, dc, rs, ve] = [await de('Júlia Ramos'), await de('Dona Cida Ferreira'), await de('Rafael Souza'), await de('Lucas Andrade')];
  if (!jl) return;
  await api.rpc('os8_diag', { p_pedido: jl.id, p: { defeito: 'Tela quebrada, sem imagem. Carcaça sem empeno', causa: 'Queda ou pancada', pecas: 'Tela do Galaxy A54', no_recibo: true } });
  await api.rpc('os8_avisar', { p_pedido: jl.id, p_etapa: 'recebido', p_texto: 'Olá, Júlia! Recebemos o seu celular na Ponto Cell Assistência.' });
  if (dc) await api.rpc('os8_entrada', { p_pedido: dc.id, p: { conta: 'bloqueado', conta_qual: 'Conta Google', num_serie: 'ZY22HQ7K9P' } });
  if (rs) await api.rpc('os8_fora_enviar', { p_pedido: rs.id, p: { quem: 'Laboratório Placa Certa', o_que: 'Reparo do circuito de carga', custo: 70, enviado: maisDias(hoje(), -3), previsao: maisDias(hoje(), -1) } });
  if (ve) await api.rpc('os8_peca', { p_pedido: ve.id, p: { descricao: 'Conector de carga do Galaxy A14', qualidade: 'premium', lote: 'CC-2211', fornecedor: 'Distribuidora Sul' } });
  const u = (await db.query("select id from ans_os_usados where espaco = $1 and modelo = 'Galaxy S21 FE' limit 1", [ESPACO])).rows[0];
  if (u) await api.rpc('os8_contestar', { p_usado: u.id, p: { situacao: 'contestado', texto: 'Uma pessoa ligou dizendo que o aparelho é dela. Pedimos o boletim de ocorrência.' } });
  const conf = await api.rpc('os8_conf_abrir', { p_espaco: ESPACO, p_unidade: jl.unidade_id });
  await api.rpc('os8_conf_marcar', { p_conf: conf, p: { pedido_id: jl.id } });
}
