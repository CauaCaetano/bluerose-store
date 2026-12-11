// Quíron · nota fiscal da venda: conversa com o emissor pelo servidor (função quiron-nota), guarda as notas da clínica
// e mostra o selo e a janela de cada venda. O token nunca passa por aqui: quem recebe é o servidor.
import { esc, brl, ico, iso, addDias, dataHoraBR, soDigitos, janela, campo, confirma, toast } from './util.js?v=14';
import { S, rpc } from './dados.js?v=14';
import { refazer } from './forms.js?v=14';

export const TIPO_LONGO = { nfce: 'Cupom fiscal (produto)', nfse: 'Nota de serviço' };
const TIPO_CURTO = { nfce: 'Cupom', nfse: 'Serviço' };
const ST_TXT = { autorizada: 'Autorizada', processando: 'Processando', conferir: 'Conferir', erro: 'Erro', cancelando: 'Cancelando', cancelada: 'Cancelada' };
const ST_COR = { autorizada: 'r-verde', processando: 'r-amb', conferir: 'r-amb', erro: 'r-verm', cancelando: 'r-amb', cancelada: 'r-cinza' };
export const NOME_EMISSOR = { focus: 'Focus NFe', brasilnfe: 'Brasil NFe' };
export const DEMO_AVISO = 'Nota de exemplo, sem valor fiscal';
// modo: 'api' (emite pelo emissor), 'outro' (emite por fora, só anota), 'nao' (não emite). null = ainda não escolheu.
export const MODO = () => S.cfg?.fiscal?.modo || null;
// quem emite: dono, balcão e banho. Veterinário só vê. Cancelar nota e configurar: só o dono.
export const podeEmitir = () => ['dono', 'balcao', 'banho'].includes(S.funcao);
export const soDono = () => S.funcao === 'dono';
export const letras = (s) => (String(s || '').match(/\p{L}/gu) || []).length;

let EST = null; // status do emissor (cache desta sessão)
let NOTAS = []; // notas da clínica, últimos 120 dias
export const estadoNota = () => EST;
export const notasTodas = () => NOTAS;

// chamada à função. Erro de permissão vem como HTTP 4xx com {erro}; recusa do emissor vem como {ok:false, mensagem}.
export async function chamarNota(acao, extra = {}) {
  if (navigator.onLine === false) throw new Error('Sem internet agora. A nota não foi emitida; tente de novo quando a rede voltar.');
  const r = await S.sb.functions.invoke('quiron-nota', { body: { acao, espaco: S.espaco, ...extra } });
  if (!r.error) return r.data || {};
  let msg = '';
  try { msg = (await r.error.context.json()).erro || ''; } catch (e) { /* resposta sem texto */ }
  if (!msg) msg = /failed to fetch|failed to send|networkerror|load failed/i.test(String(r.error.message || '')) ? 'Sem internet agora. Tente de novo quando a rede voltar.' : 'Não foi possível falar com o emissor de notas. Tente de novo.';
  throw new Error(msg);
}
export async function statusNota() {
  try { EST = await chamarNota('status'); } catch (e) { EST = { conectado: false, erro: e.message }; }
  return EST;
}
export async function carregarNotas() {
  NOTAS = (await rpc('quiron_notas', { p_espaco: S.espaco, p_desde: iso(addDias(new Date(), -120)) })) || [];
  return NOTAS;
}
export const notasDaVenda = (vid) => NOTAS.filter((n) => n.venda === vid).sort((a, b) => String(b.criado).localeCompare(String(a.criado)));

// selo da coluna Nota (Financeiro › Vendas)
export function seloVenda(v) {
  if (v.status === 'cancelada') return '<span class="rotulo r-cinza">Venda cancelada</span>';
  if (v.status !== 'paga') return '<span class="sub">—</span>';
  const partes = [];
  if (MODO() === 'api') {
    const ns = notasDaVenda(v.id); const ativas = ns.filter((n) => n.status === 'autorizada');
    ativas.forEach((n) => partes.push(`<span class="rotulo r-verde">${esc(TIPO_CURTO[n.tipo] || 'Nota')} ${esc(n.numero || '')}</span>${n.ambiente === 'homologacao' ? ' <span class="rotulo r-azul">Teste</span>' : ''}`));
    if (!ativas.length && ns.length) partes.push(`<span class="rotulo ${ST_COR[ns[0].status] || 'r-cinza'}">${esc(ST_TXT[ns[0].status] || ns[0].status)}</span>`);
  }
  if (v.nf_externa) partes.push(`<span class="rotulo r-cinza">Fora: ${esc(v.nf_externa)}</span>`);
  return partes.join(' ') || '<span class="rotulo r-cinza">Sem nota</span>';
}

// texto-resumo do que a clínica usa (Configurações › Dados e Nota fiscal)
export function resumoFiscal() {
  const m = MODO();
  if (m === 'api') {
    if (!EST) return 'Emite pelo seu emissor.';
    if (!EST.conectado) return 'Emite pelo seu emissor, mas ainda falta conectar a conta.';
    return `Emite pelo ${NOME_EMISSOR[EST.provedor] || 'seu emissor'}, ${EST.ambiente === 'producao' ? 'com notas valendo.' : 'em ambiente de teste, sem valor fiscal.'}`;
  }
  if (m === 'outro') return 'Você emite por fora ou pelo contador. O Quíron guarda o número da nota em cada venda.';
  if (m === 'nao') return 'O Quíron não emite nota. Exporte as vendas para o seu contador.';
  return 'Ainda não escolhido. Diga como você emite nota.';
}
export function rotuloFiscal() {
  const m = MODO();
  const [t, c] = m === 'api' ? ['Emite', 'r-verde'] : m === 'outro' ? ['Por fora', 'r-azul'] : m === 'nao' ? ['Não emite', 'r-cinza'] : ['A configurar', 'r-amb'];
  return `<span class="rotulo ${c}" style="margin-left:auto">${t}</span>`;
}

// ---------------------------------------------------------------- janela da venda
const linhaNota = (n) => {
  const acoes = [];
  if (/^https:\/\//.test(n.url || '')) acoes.push(`<a class="bt bt-peq" href="${esc(n.url)}" target="_blank" rel="noopener">Abrir nota</a>`);
  if (podeEmitir() && ['processando', 'conferir', 'cancelando'].includes(n.status)) acoes.push('<button type="button" class="bt bt-peq" data-n="conferir">Conferir</button>');
  if (soDono() && n.status === 'autorizada') acoes.push(`<button type="button" class="bt bt-peq bt-per" data-n="cancelar" data-id="${esc(n.id)}">Cancelar nota</button>`);
  const aviso = n.status === 'autorizada' || !n.mensagem ? '' : `<small class="nf-erro">${esc(n.mensagem)}</small>`;
  return `<div class="nf-nota"><div><b>${esc(TIPO_LONGO[n.tipo] || 'Nota')}</b>${n.numero ? ` nº ${esc(n.numero)}` : ''} <span class="rotulo ${ST_COR[n.status] || 'r-cinza'}">${esc(ST_TXT[n.status] || n.status)}</span>${n.ambiente === 'homologacao' ? ' <span class="rotulo r-azul">Teste</span>' : ''}<small class="sub" style="display:block">${esc(dataHoraBR(n.criado))}</small>${aviso}</div><div class="nf-acoes">${acoes.join('')}</div></div>`;
};
// texto do que aconteceu numa emissão (um por nota)
function resumoNotas(ns) {
  return ns.map((n) => {
    const nome = TIPO_LONGO[n.tipo] || 'Nota';
    if (n.status === 'autorizada') return `${nome} ${n.numero ? 'nº ' + n.numero + ' ' : ''}emitida${n.repetida ? ' (já existia; não emiti de novo)' : ''}.`;
    if (n.status === 'conferir') return `${nome}: não deu para confirmar agora. Confira no painel do emissor antes de emitir de novo.`;
    if (n.status === 'processando') return `${nome}: em processamento. Clique em Conferir daqui a pouco.`;
    return `${nome}: ${n.mensagem || 'não foi emitida.'}`;
  }).join(' ');
}

export function notaVenda(vid, aoMudar) {
  const v0 = S.D.vendas.find((x) => x.id === vid); if (!v0) return;
  const st = { cpf: (S.D.tutores.find((t) => t.id === v0.tutor_id)?.cpf) || '', numero: v0.nf_externa || '', msg: null, ocupado: false };
  const d = janela({ titulo: 'Nota fiscal da venda', semRodape: true, largura: 660, corpo: '<p class="sub">Carregando…</p>' });
  const venda = () => S.D.vendas.find((x) => x.id === vid) || v0;
  const pintar = () => { d.querySelector('.jan-corpo').innerHTML = corpoVenda(venda(), st); };
  const depois = () => { pintar(); aoMudar?.(); };
  async function emitir(forcar) {
    const cpf = soDigitos(st.cpf);
    if (st.cpf.trim() && cpf.length !== 11) { st.msg = { tipo: 'erro', txt: 'O CPF tem 11 números. Deixe em branco se a nota não precisar dele.' }; pintar(); return; }
    st.ocupado = true; st.msg = null; pintar();
    try {
      const r = await chamarNota('emitir', { venda: vid, ...(cpf ? { cpf } : {}), ...(forcar ? { forcar: true } : {}) });
      if (r.ok === false) st.msg = { tipo: 'erro', txt: r.mensagem || 'A nota não foi emitida.' };
      else { const ns = r.notas || []; st.msg = { tipo: ns.every((n) => n.status === 'autorizada') ? 'ok' : 'aviso', txt: resumoNotas(ns) || 'Nada para emitir.' }; }
      await carregarNotas();
    } catch (e) { st.msg = { tipo: 'erro', txt: e.message }; }
    st.ocupado = false; depois();
  }
  async function cancelar(n) {
    janela({ titulo: 'Cancelar nota', salvar: 'Cancelar nota', largura: 540,
      corpo: `<p>${esc(TIPO_LONGO[n.tipo] || 'Nota')}${n.numero ? ' nº ' + esc(n.numero) : ''}, de ${esc(brl(venda().total))}. Depois de cancelada, a nota não volta.</p>${n.tipo === 'nfce' ? '<p class="sub">Cupom só cancela até 30 minutos depois da emissão.</p>' : ''}${campo('Motivo do cancelamento (mínimo de 15 letras)', 'motivo', '', { req: 1, max: 255 })}`,
      onSalvar: async (f) => {
        const m = f.motivo.value.trim(); if (letras(m) < 15) { toast('O motivo precisa ter pelo menos 15 letras.', 'erro'); return false; }
        try {
          const r = await chamarNota('cancelar', { venda: vid, id: n.id, motivo: m });
          if (r.ok === false) { toast(r.mensagem || 'A nota não foi cancelada.', 'erro'); return false; }
          toast('Nota cancelada.'); await carregarNotas(); st.msg = null; depois();
        } catch (e) { toast(e.message, 'erro'); return false; }
      } });
  }
  async function anotar() {
    const n = st.numero.trim().slice(0, 20);
    try { await rpc('quiron_anotar_nota', { p_venda: vid, p_numero: n || null }); venda().nf_externa = n || null; st.msg = { tipo: 'ok', txt: n ? `Número ${n} anotado.` : 'Número apagado.' }; }
    catch (e) { st.msg = { tipo: 'erro', txt: e.message }; }
    depois();
  }
  d.addEventListener('input', (e) => { if (e.target.name === 'cpf') st.cpf = e.target.value; if (e.target.name === 'numero') st.numero = e.target.value; });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-n]'); if (!b || b.disabled || st.ocupado) return;
    const a = b.dataset.n;
    if (a === 'emitir' || a === 'conferir') await emitir(false);
    else if (a === 'forcar') { if (await confirma('Você já olhou o painel do emissor e a nota não está lá? Só então emita de novo.', 'Emitir de novo', true)) await emitir(true); }
    else if (a === 'cancelar') { const n = NOTAS.find((x) => x.id === b.dataset.id); if (n) cancelar(n); }
    else if (a === 'anotar') await anotar();
  });
  // busca o estado atual antes de desenhar (conexão e notas)
  (async () => {
    try { if (MODO() === 'api') await statusNota(); await carregarNotas(); } catch (x) { st.msg = { tipo: 'erro', txt: x.message }; }
    pintar();
  })();
  return d;
}

function corpoVenda(v, st) {
  const m = MODO(); const e = EST || {}; const ns = notasDaVenda(v.id);
  const ativa = ns.some((n) => ['autorizada', 'processando'].includes(n.status));
  const conferir = ns.some((n) => n.status === 'conferir');
  const temErro = ns.some((n) => n.status === 'erro');
  let h = `<p class="nf-venda"><b>${esc(brl(v.total))}</b> · ${esc(dataHoraBR(v.data))}</p>`;
  if (S.demo) h += `<p class="rotulo r-amb">${esc(DEMO_AVISO)}</p>`;
  else if (m === 'api' && e.conectado && e.ambiente !== 'producao') h += '<p class="aviso amb">Ambiente de teste: as notas não valem fiscalmente.</p>';
  if (st.msg) h += `<p class="aviso ${st.msg.tipo === 'erro' ? 'verm' : st.msg.tipo === 'aviso' ? 'amb' : ''}" role="status">${esc(st.msg.txt)}</p>`;
  if (m === 'api') {
    h += `<div class="nf-lista">${ns.map(linhaNota).join('') || '<p class="sub">Esta venda ainda não tem nota.</p>'}</div>`;
    if (!e.conectado) h += '<p class="aviso amb">O emissor ainda não está conectado. <a href="#/config?aba=fiscal">Conectar em Configurações</a></p>';
    else if (podeEmitir() && v.status === 'paga') {
      if (!ativa) h += `<div class="nf-emitir"><label class="cp"><span>CPF na nota (opcional)</span><input name="cpf" inputmode="numeric" maxlength="14" autocomplete="off" value="${esc(st.cpf)}"><small>Já vem com o CPF do tutor, se ele tiver. Deixe em branco para nota sem CPF.</small></label><button type="button" class="bt bt-pri" data-n="emitir" ${st.ocupado ? 'disabled' : ''}>${ico('arquivo')} ${temErro ? 'Tentar de novo' : 'Emitir nota'}</button></div>`;
      if (conferir) h += `<div class="nf-emitir"><button type="button" class="bt bt-sec" data-n="forcar" ${st.ocupado ? 'disabled' : ''}>Já conferi no painel: emitir de novo</button></div>`;
    } else if (v.status !== 'paga') h += '<p class="sub">Só venda paga recebe nota.</p>';
  }
  if (m === 'api' || m === 'outro') {
    if (podeEmitir()) h += `<div class="nf-anota"><b>Nota emitida fora do Quíron</b><label class="cp"><span>Número da nota</span><input name="numero" maxlength="20" autocomplete="off" value="${esc(st.numero)}"><small>Deixe vazio para apagar.</small></label><button type="button" class="bt" data-n="anotar">Salvar número</button></div>`;
    else h += `<p class="sub">Nota de fora: ${v.nf_externa ? esc(v.nf_externa) : 'nenhuma anotada'}.</p>`;
  }
  return h;
}

// depois de uma venda lançada no PDV: sem emissão automática, avisa e oferece emitir; com automática, emite e mostra o resultado.
// Falha na nota nunca desfaz a venda.
export async function depoisDaVenda(vid, total) {
  if (!vid || MODO() !== 'api' || !podeEmitir()) return;
  try {
    const est = await statusNota(); if (!est.conectado) return;
    if (S.cfg?.fiscal?.auto) {
      try { await chamarNota('emitir', { venda: vid }); await carregarNotas(); }
      catch (e) { toast('A venda ficou lançada, mas a nota não saiu: ' + e.message, 'erro'); }
      notaVenda(vid, refazer);
      return;
    }
    const d = janela({ titulo: 'Venda lançada', semRodape: true, largura: 480,
      corpo: `<p>Venda de ${esc(brl(total))} lançada. A nota ainda não foi emitida.</p><div class="btn-par"><button type="button" class="bt bt-pri" data-abrir>${ico('arquivo')} Emitir nota</button><button type="button" class="bt bt-sec" data-fechar>Depois</button></div>` });
    d.addEventListener('click', (e) => { if (e.target.closest('[data-abrir]')) { d.fechar(); notaVenda(vid, refazer); } });
  } catch (e) { /* sem nota agora: a venda segue lançada */ }
}
