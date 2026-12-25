// Anshar · ramo dedetização e controle de pragas (21/12/2026). Pedido dos juízes: certificado em PDF apresentável,
// retorno automático a cada 3 ou 6 meses com a lista do que está vencendo, e aplicador sem ver o financeiro.
// Parte 2 (banco/23-dedetizacao2.sql): catálogo de produtos e modelos de aplicação, aplicação rápida no celular (funciona sem internet),
// certificado completo emitido com código, QR e versões, alertas de validade no início, tentativas de contato nos retornos,
// intervalo por cliente, baixa no estoque em unidade de uso e rota do dia dos aplicadores.
// Cada aplicação é um pedido de serviço; os dados técnicos ficam em ans_aplicacoes. Nada daqui mostra valor em dinheiro.
// rotas: id -> [nome, ícone, tela]. menu: itens que entram no fim do menu de Serviços (só aparecem no ramo dedetização: DO_RAMO em perfil-regras.js).
import { qtdBR } from './util.js';
import { esc, $, ico, brl, dataBR, dataCurta, horaBR, hoje, maisDias, diaDe, plural, janela, toast, zap, acha, num, novoId, encolhe, confirma, paraCampo } from './util.js';
import { S, por, pode, carregar, nomePessoa, ETAPAS } from './ponte.js';
import { papel, enderecoUn } from './extra.js';
import { desenhar, ir } from './app.js';
import { ramo } from './perfil.js';
import { extrasDe, comPreset, montar } from './perfil-regras.js';
import { ler as lerLocal, gravar as gravarLocal, fora, pendentes } from './campo.js';
import { bloco5, acoes5, enviarFila5, antesDoCertificado, tiraPendentes, extraCert, rotas5, menu5, demo5, minimoTd, editarMinimo, avisoComprar } from './dedetizacao5.js';
import { venc7, restr7, bloco7, calda7, campos7, ler7, salva7, rotas7, menu7, embrulha7, demo7 } from './dedetizacao7.js';
import { blocoLevar, acoesLevar } from './trazer-certificado.js';
import { area9, bloco9 } from './dedetizacao9.js'; import { bloco10D } from './dedetizacao10.js'; import { bloco8 } from './dedetizacao8.js'; // parte 8: método e carro por produto, equipe, não realizado, sem assinatura
import { campos6, ler6, salva6, loteFefo, avisoFefo, docsTd6, modelo6, envio6, avisoDia6, avisos6, enviarFila6, bloco6, horasParado, parado, registraEnvio, textoNova, carroLote, epi6, topoRota6, grupoRota6, visitaRota6, rotas6, menu6, embrulha6, demo6, abrirDocCert } from './dedetizacao6.js';
import { cartazHTML, faltaCartaz } from './cartaz-folha.js'; import { blocoCaixa, acoesCaixa, soCaixa, demoCaixa } from './caixa-agua.js'; import { certificadoHTML, PRAGAS, METODOS, AMBIENTES, GARANTIA_PADRAO, linkCertificado, textoRetorno, textoCertificado, vencidosNoDia, casaSugerido } from './certificado-folha.js';

const css = () => { if (!document.querySelector('link[href="dedetizacao.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="dedetizacao.css">'); };
const grava = () => S.ctx.grava;
const areas = () => S.ctx.areas || [];
const vertudo = () => S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => areas().includes(a));
const cadastra = () => grava() && vertudo(); // igual ao 'cadastra' do banco
const escritorio = () => grava() && pode('mover') && S.ctx.cargo !== 'tecnico';
const VIVAS = ['fila', 'fazendo', 'pronto'];
const D = () => ({ aplicacoes: [], retornos: [], produtos: [], lotes: [], modelos: [], garantias: [], clientes: [], alertas: [], pendentes: [], ultimos: {}, aviso_dias: 30, ...(S.perfilD?.dedet || {}) });
const lotesDe = (pid, ate) => D().lotes.filter((l) => l.produto_id === pid && (l.ativo || l.id === ate));
// parte 4: nos botões só os lotes que valem na data da aplicação (dentro da validade e com saldo); o já escolhido fica para mostrar o aviso
const loteVale = (l, dia = hoje()) => l.ativo && (!l.validade || l.validade >= dia) && (l.saldo == null || Number(l.saldo) > 0);
const loteZerado = (l, pid, dia = hoje()) => l.ativo && (!l.validade || l.validade >= dia) && l.saldo != null && Number(l.saldo) <= 0 && l.id === D().ultimos?.[pid];
const lotesUso = (pid, ate) => D().lotes.filter((l) => l.produto_id === pid && (loteVale(l) || l.id === ate || loteZerado(l, pid)));
const temLotes = (pid) => D().lotes.some((l) => l.produto_id === pid);
// o lote que já vem escolhido: o último usado do produto (se ainda vale) ou o único que vale
// parte 6: o que vence primeiro (FEFO); sem validade em nenhum, o último usado
const loteSugerido = (pid) => { const ls = lotesUso(pid), u = D().ultimos?.[pid]; return loteFefo(ls.filter(loteVale)) || ls.find((l) => l.id === u) || (ls.length === 1 ? ls[0] : null); };
const qtdLote = (l, un) => (l.saldo == null ? '' : Number(l.saldo) > 0 ? `resta ${qtdBR(Math.round(Number(l.saldo) * 1000) / 1000)} ${un || ''}`.trim() : 'saldo 0 no sistema: confira o frasco');
// agendar num dia em que a licença ou o documento do RT já venceu: avisa e pede confirmação
async function confereDia(dia) { const v = vencidosNoDia(S.cfg, dia); return !v.length || confirma('Documento vencido nesse dia', `${v.join(' ')} O certificado dessa aplicação não vai poder ser emitido até renovar. Agendar mesmo assim?`, 'Agendar mesmo assim', false); }
const nome1 = (id) => (id ? nomePessoa(id) : 'Sem aplicador');
const aplicadores = (sel) => { const l = S.ctx.equipe.filter((g) => g.cargo === 'tecnico' || (g.areas || []).includes('servicos') || g.id === sel); return l.length ? l : S.ctx.equipe; };
const opPessoas = (sel, vazio = 'Sem aplicador') => `<option value="">${vazio}</option>${aplicadores(sel).map((g) => `<option value="${g.id}" ${g.id === sel ? 'selected' : ''}>${esc(g.nome)}</option>`).join('')}`;
const link = (token) => linkCertificado(token, location.href);
const em = (n) => { const d = Math.round((new Date(n + 'T12:00:00') - new Date(hoje() + 'T12:00:00')) / 864e5); return d === 0 ? 'hoje' : d === 1 ? 'amanhã' : d > 0 ? `em ${d} dias` : `${plural(-d, 'dia', 'dias')} atrasado`; };
const tiposLocal = () => (extrasDe('dedetizacao').find(([k]) => k === 'tipo_local')?.[2] || []).filter(Boolean);
const mapa = (end) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(end)}`;
const produto = (id) => D().produtos.find((p) => p.id === id);
const doCliente = (id) => D().clientes.find((c) => c.cliente_id === id);

// ---------------------------------------------------------------- guardado no aparelho: o aplicador abre sem internet
const K = (k) => `dedet-${k}:${S.espaco}`;
async function guardado(chave, busca) { try { const r = await busca(); gravarLocal(K(chave), r).catch(() => {}); return r; } catch (e) { const g = await lerLocal(K(chave)); if (g !== undefined && g !== null) return g; throw e; } }
let lendo = null;
export function lerPainel() { lendo ??= guardado('painel', () => S.api.rpc('dedet_painel', { p_espaco: S.espaco })).then((r) => { S.perfilD ||= {}; S.perfilD.dedet = r; return r; }).finally(() => { lendo = null; }); return lendo; }
const APL = new Map(), RELIDO = new Set(), CERTS = new Map(), HIST = new Map();
function lerApl(id) { if (APL.has(id)) return; APL.set(id, undefined); guardado('apl-' + id, () => S.api.listar('aplicacoes', { eq: { pedido_id: id } }).then((l) => l[0] || null)).then((a) => { APL.set(id, a); desenhar(true); }).catch(() => APL.set(id, null)); }
function lerCerts(id) { if (CERTS.has(id)) return; CERTS.set(id, undefined); S.api.rpc('dedet_certs', { p_pedido: id }).then((r) => { CERTS.set(id, r); desenhar(true); }).catch(() => CERTS.set(id, { versoes: [], mudou: false, falhou: true })); }
async function depoisDeGravar(id, a) { if (id) { APL.set(id, a ?? null); CERTS.delete(id); if (a) gravarLocal(K('apl-' + id), a).catch(() => {}); } await Promise.all([lerPainel().catch(() => {}), carregar('pedidos').catch(() => {})]); desenhar(true); }

// ---------------------------------------------------------------- fila dos dados da aplicação sem internet (fotos e etapa vão pela fila do campo.js)
let FQ = null, ligada = false; const ENVIO = new Map(), FIN = new Map(); // FIN: o que o banco respondeu ao finalizar (emitido ou pendente)
const filaQ = async () => (FQ ??= (await lerLocal(K('fila'))) || []);
const ehRede = (e) => e?.rede || fora() || /failed to fetch|network|internet/i.test(e?.message || '');
async function salvarApl(id, p, { fin = false } = {}) {
  p = tiraPendentes(id, p); const q = await filaQ();
  if (!fora() && !q.some((x) => x.pedido === id)) {
    try { const { x6, x7, ...pp } = p; const r = await S.api.rpc('dedet_salvar', { p_pedido: id, p: pp }); await salva6(id, x6); await salva7(id, x7); ENVIO.set(id, { quando: new Date().toISOString() }); return { ok: true, r }; } catch (e) { if (!ehRede(e)) throw e; }
  }
  // finalizar pedido antes (sem internet) continua valendo mesmo que salve de novo
  const ja = q.find((x) => x.pedido === id)?.fin;
  FQ = q.filter((x) => x.pedido !== id).concat({ ref: novoId(), pedido: id, p, fin: fin || !!ja, eu: S.ctx.eu, quando: new Date().toISOString() }); await gravarLocal(K('fila'), FQ); ENVIO.delete(id); ligaFila();
  const a = { ...(APL.get(id) || {}), ...p, pedido_id: id }; APL.set(id, a); gravarLocal(K('apl-' + id), a).catch(() => {});
  return { ok: false };
}
export async function enviarFilaDedet() {
  await enviarFila5().catch(() => {}); // assinatura, pontos, parcial e recebidos sobem antes do certificado
  await enviarFila6().catch(() => {}); // EPI e fotos dos pontos (parte 6)
  const q = await filaQ(); if (!q.length || fora()) return 0; let n = 0;
  for (const x of [...q]) {
    if (x.eu && x.eu !== S.ctx?.eu) continue; // feito por outra pessoa neste aparelho: espera ela entrar de novo
    try {
      const { x6, x7, ...pp } = x.p; const r = await S.api.rpc('dedet_salvar', { p_pedido: x.pedido, p: pp }); await salva6(x.pedido, x6); await salva7(x.pedido, x7); APL.set(x.pedido, r); ENVIO.set(x.pedido, { quando: new Date().toISOString() }); n++;
      if (x.fin) { const f = await S.api.rpc('dedet_finalizar', { p_pedido: x.pedido }); FIN.set(x.pedido, f); CERTS.delete(x.pedido); const P = por('pedidos', x.pedido); if (P && f?.etapa) P.etapa = f.etapa; toast(f?.situacao === 'emitido' ? `Certificado da aplicação ${P?.numero ?? ''} emitido: código ${f.codigo}` : `Aplicação ${P?.numero ?? ''} enviada. Certificado pendente: o escritório acerta e ele sai sozinho.`); }
    }
    catch (e) { if (ehRede(e)) break; toast(`Os dados da aplicação não foram aceitos: ${e.message}`, 'erro'); }
    FQ = FQ.filter((y) => y.ref !== x.ref); await gravarLocal(K('fila'), FQ);
  }
  if (n) { await Promise.all([lerPainel().catch(() => {}), carregar('pedidos').catch(() => {})]); avisaEnvio(); desenhar(true); }
  return n;
}
function ligaFila() {
  if (ligada || typeof window === 'undefined') return; ligada = true;
  window.addEventListener('online', () => setTimeout(() => enviarFilaDedet().catch(() => {}), 1200));
  setInterval(() => { if (FQ?.length) enviarFilaDedet().catch(() => {}); }, 30000);
  document.addEventListener('anshar-campo', avisaEnvio);
}
const avisaEnvio = () => { const el = document.querySelector('[data-envio]'); if (el) el.innerHTML = estadoEnvio(el.dataset.envio); };
// "enviado" ou "esperando enviar", com o que está guardado neste aparelho
function estadoEnvio(id) {
  const outros = pendentes().filter((x) => x.p?.pedido === id), fotos = outros.filter((x) => x.tipo === 'foto').length, mov = outros.length - fotos, dados = (FQ || []).some((x) => x.pedido === id), e = ENVIO.get(id), fin = (FQ || []).some((x) => x.pedido === id && x.fin);
  if (fin) return `<p class="dd-envio espera" role="status">${ico('repete')}<span><b>Certificado esperando internet</b>A aplicação foi finalizada e está guardada neste celular. Quando conectar, ela sobe e o certificado é emitido sozinho (uma vez só). ${fora() ? '' : '<button type="button" class="link" data-dd="envia">Enviar agora</button>'}</span></p>`;
  if (dados || outros.length) return `<p class="dd-envio espera" role="status">${ico('repete')}<span><b>Esperando enviar</b>${[dados && 'dados da aplicação', fotos && plural(fotos, 'foto', 'fotos'), mov && plural(mov, 'outra mudança', 'outras mudanças')].filter(Boolean).join(', ')} guardados neste celular. ${fora() ? 'Sobem sozinhos quando a internet voltar.' : '<button type="button" class="link" data-dd="envia">Enviar agora</button>'}</span></p>`;
  if (e) return `<p class="dd-envio ok" role="status">${ico('ok')}<span><b>Enviado às ${horaBR(e.quando)}</b>${esc(e.txt || 'Dados da aplicação')} chegaram ao escritório.</span></p>`;
  return '';
}

// ---------------------------------------------------------------- formulário da aplicação (o mesmo no escritório e no celular)
const opMet = (sel, vazio = 'Método') => `<option value="">${vazio}</option>${METODOS.map((m) => `<option ${m === sel ? 'selected' : ''}>${esc(m)}</option>`).join('')}${sel && !METODOS.includes(sel) ? `<option selected>${esc(sel)}</option>` : ''}`;
function blocoAmb(am = []) {
  const sel = new Map(am.map((x) => [x.nome, x.metodo || ''])), todos = [...new Set([...AMBIENTES, ...sel.keys()])];
  return `<fieldset class="dd-ambs"><legend>Ambientes tratados</legend><p class="dica">Toque no ambiente e escolha o método de cada um.</p><div class="dd-amb-g">${todos.map((n, i) => { const on = sel.has(n); return `<div class="dd-amb${on ? ' on' : ''}" data-amb="${esc(n)}"><button type="button" class="dd-tg" data-dd="amb" aria-pressed="${on}">${esc(n)}</button><label class="so-leitor" for="ddm${i}">Método em ${esc(n)}</label><select id="ddm${i}" data-met ${on ? '' : 'hidden'}>${opMet(sel.get(n))}</select></div>`; }).join('')}</div>
    <div class="dd-linha"><label>Outro ambiente<input data-novoamb maxlength="40" placeholder="Ex.: câmara fria"></label><button type="button" class="bt" data-dd="maisamb">${ico('mais')}Pôr</button></div></fieldset>`;
}
const camposPragas = (sel = []) => { const outras = sel.filter((x) => !PRAGAS.includes(x)); return `<fieldset class="dd-pragas"><legend>Pragas-alvo</legend><div>${PRAGAS.map((p) => `<label class="caixinha"><input type="checkbox" name="praga" value="${esc(p)}" ${sel.includes(p) ? 'checked' : ''}><span>${esc(p)}</span></label>`).join('')}</div><label>Outra praga<input name="outra" maxlength="80" value="${esc(outras.join(', '))}" placeholder="Separe por vírgula"></label></fieldset>`; };
function linhaProd(x = {}) {
  const c = x.produto_id && produto(x.produto_id), validade = x.validade || c?.validade || '', venc = validade && validade < hoje();
  const guarda = esc(JSON.stringify(x)), tira = '<button type="button" class="link perigo" data-dd="tira">Tirar</button>';
  if (c) {
    const ls = lotesUso(c.id, x.lote_id), sug = x.lote_id ? null : loteSugerido(c.id), esc1 = ls.length === 1 ? ls[0] : null, sel = ls.find((l) => l.id === x.lote_id) || sug || esc1 || (x.lote && ls.find((l) => l.lote === x.lote)), vl = sel ? sel.validade : validade, vence = vl && vl < hoje();
    const lote = !ls.length && temLotes(c.id) ? '<input type="hidden" data-p="lote_id" value=""><p class="dd-venc" role="alert">Nenhum lote deste produto vale hoje (vencido ou sem saldo). Avise o escritório: a aplicação fica salva e o certificado sai quando o lote for acertado.</p>'
      : !ls.length ? `<label>Lote<input data-p="lote" maxlength="40" value="${esc(x.lote ?? c.lote ?? '')}"></label><label>Validade<input type="date" data-p="validade" value="${esc(validade)}"></label>`
      : `<input type="hidden" data-p="lote_id" value="${esc(sel?.id || '')}">${ls.length > 1 ? `<div class="dd-lotes" role="group" aria-label="Lote usado de ${esc(c.nome)}"><span class="dd-lt-t">Qual lote você usou?</span>${ls.map((l) => `<button type="button" class="dd-tg${l.validade && l.validade < hoje() ? ' dd-lt-venc' : ''}" data-dd="lote" data-lid="${esc(l.id)}" aria-pressed="${l.id === sel?.id}"><b>${esc(l.lote)}</b><small>${l.validade ? `${l.validade < hoje() ? 'venceu' : 'val.'} ${dataBR(l.validade)}` : 'sem validade'}${qtdLote(l, c.un_uso) ? ` · ${esc(qtdLote(l, c.un_uso))}` : ''}</small>${carroLote(l.id, c.un_uso)}</button>`).join('')}</div>${sel ? avisoFefo(sel, ls.filter((l) => loteVale(l))) : '<p class="dd-venc">Toque no lote que você usou.</p>'}` : `<p class="dd-dil">Lote <b>${esc(esc1.lote)}</b>${esc1.validade ? `, validade ${dataBR(esc1.validade)}` : ''}${qtdLote(esc1, c.un_uso) ? ` · ${esc(qtdLote(esc1, c.un_uso))}` : ''} ${carroLote(esc1.id, c.un_uso)}</p>`}`;
    return `<fieldset class="dd-prod dd-prod-c" data-pid="${esc(c.id)}" data-x="${guarda}"><legend><b>${esc(c.nome)}</b><small>${esc([[c.principio, c.concentracao].filter(Boolean).join(' '), c.registro && `reg. ${c.registro}`].filter(Boolean).join(' · '))}</small></legend>
    <label>Quantidade usada<span class="dd-q"><input data-p="uso" inputmode="decimal" maxlength="12" value="${esc(x.uso ?? '')}" placeholder="0"><i>${esc(x.un || c.un_uso || 'un')}</i></span></label>
    ${area9(c)}${calda7(c)}
    ${lote}
    <p class="dd-dil">Diluição: <b>${esc(x.diluicao || c.diluicao || 'pronto para uso')}</b></p>${(ls.length ? vence : venc) ? '<p class="dd-venc" role="alert">Lote vencido: não use.</p>' : ''}${tira}</fieldset>`;
  }
  return `<fieldset class="dd-prod" data-x="${guarda}"><legend class="so-leitor">Produto fora da lista</legend><label>Nome comercial<input data-p="nome" maxlength="80" value="${esc(x.nome || '')}" placeholder="Ex.: placa adesiva"></label><label>Princípio ativo<input data-p="ativo" maxlength="120" value="${esc(x.ativo || '')}"></label><label>Concentração<input data-p="concentracao" maxlength="40" value="${esc(x.concentracao || '')}" placeholder="Ex.: 0,05%"></label><label>Antídoto<input data-p="antidoto" maxlength="160" value="${esc(x.antidoto || '')}"></label><label>Registro MS/ANVISA<input data-p="registro" maxlength="40" value="${esc(x.registro || '')}"></label><label>Diluição<input data-p="diluicao" maxlength="60" value="${esc(x.diluicao || '')}"></label><label>Quantidade<input data-p="qtd" maxlength="40" value="${esc(x.qtd || '')}" placeholder="Ex.: 6 placas"></label><label>Lote<input data-p="lote" maxlength="40" value="${esc(x.lote || '')}"></label><label>Validade<input type="date" data-p="validade" value="${esc(x.validade || '')}"></label>${tira}</fieldset>`;
}
// produtos que o modelo sugere (princípio ativo, sem marca): o dono escolhe o produto dele no catálogo
function sugeridos(mid) {
  const m = mid && D().modelos.find((x) => x.id === mid); if (!m?.sugeridos?.length) return '';
  const ps = D().produtos.filter((p) => p.ativo);
  return `<div class="dd-sug"><p><b>O modelo sugere:</b> ${esc(m.sugeridos.join('; '))}.</p>${m.sugeridos.map((g) => { const l = ps.filter((p) => casaSugerido(g, p)); return l.length ? `<div class="dd-cat"><span class="dica">${esc(g)}:</span>${l.map((p) => `<button type="button" class="bt dd-catb" data-dd="addp" data-id="${esc(p.id)}">${ico('mais')}${esc(p.nome)}</button>`).join('')}</div>` : ''; }).join('')}<p class="dica">Escolha o seu produto. Se não tiver um com esse princípio ativo, cadastre em <a href="#/dedet-produtos">Produtos e modelos</a>.</p></div>`;
}
const botoesCatalogo = () => { const l = D().produtos.filter((p) => p.ativo); return `<div class="dd-cat">${l.map((p) => `<button type="button" class="bt dd-catb" data-dd="addp" data-id="${esc(p.id)}">${ico('mais')}${esc(p.nome)}</button>`).join('')}<button type="button" class="link" data-dd="addlivre">Produto fora da lista</button></div>${l.length ? '' : `<p class="dica">Cadastre os produtos da empresa uma vez em <a href="#/dedet-produtos">Produtos e modelos</a>: depois é só tocar no nome.</p>`}`; };
const campoHora = (k, rot, v) => `<label>${rot}<input type="datetime-local" data-h="${k}" value="${v ? paraCampo(v) : ''}"></label>`;
// a = dados da aplicação (ou o rascunho). rapido: tela do celular (garantia e local ficam recolhidos)
function formApl(a = {}, { rapido = false } = {}) {
  const ms = D().modelos.filter((m) => m.ativo), prods = a.produtos || [];
  const prazo = `<div class="dois"><label>Garantia (dias)<input type="number" name="garantia_dias" min="0" max="730" inputmode="numeric" value="${esc(a.garantia_dias ?? '')}" placeholder="Padrão do cliente"></label><label>Retorno preventivo (dias)<input type="number" name="retorno_dias" min="0" max="730" inputmode="numeric" list="dd-ret" value="${esc(a.retorno_dias ?? '')}" placeholder="Padrão do cliente"><datalist id="dd-ret">${[30, 60, 90, 120, 180, 365].map((n) => `<option value="${n}">`).join('')}</datalist></label></div>
    <div class="dois"><label>Tipo do local<select name="local_tipo"><option value="">Escolha</option>${[...new Set([...tiposLocal(), ...(a.local_tipo ? [a.local_tipo] : [])])].map((t) => `<option ${t === a.local_tipo ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label><label>Área tratada (m²)<input name="area" inputmode="decimal" maxlength="12" value="${a.area != null ? esc(String(a.area).replace('.', ',')) : ''}"></label></div>`;
  const tecnico = `<div class="dois"><label>Reentrada (carência)<input name="reentrada" maxlength="80" value="${esc(a.reentrada || '')}" placeholder="Em branco: a do produto"></label><label>Método geral<input name="metodo" list="dd-metodos" maxlength="200" value="${esc(a.metodo || '')}" placeholder="Em branco: o do modelo"><datalist id="dd-metodos">${METODOS.map((m) => `<option value="${esc(m)}">`).join('')}</datalist></label></div>
    <label>Cuidados depois da aplicação<textarea name="cuidados" rows="2" maxlength="600" placeholder="Em branco: os do modelo e do produto">${esc(a.cuidados || '')}</textarea></label>
    <label>Observação para o cliente<textarea name="obs" rows="2" maxlength="1000">${esc(a.obs || '')}</textarea></label>`;
  return `${ms.length ? `<label>Modelo de aplicação<select data-modelo name="modelo_id"><option value="">Sem modelo</option>${ms.map((m) => `<option value="${esc(m.id)}" ${m.id === a.modelo_id ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select><small class="dica">Preenche ambientes, pragas e produtos. Depois é só ajustar a quantidade e o lote.</small></label>` : ''}
    ${blocoAmb(a.ambientes || [])}${camposPragas(a.pragas || [])}${campos6(a)}${campos7(a)}
    <h3 class="dd-sub">Produtos usados</h3><div data-prods>${prods.map(linhaProd).join('')}</div>${sugeridos(a.modelo_id)}${botoesCatalogo()}
    <div class="dois dd-horas">${campoHora('inicio', 'Início', a.inicio)}${campoHora('fim', 'Fim', a.fim)}</div><div class="dd-agora"><button type="button" class="bt" data-dd="agora" data-k="inicio">Comecei agora</button><button type="button" class="bt" data-dd="agora" data-k="fim">Terminei agora</button></div>
    ${rapido ? `<details class="dd-mais"><summary>Reentrada, cuidados, garantia e local</summary><p class="dica">Em branco, vêm do cadastro do produto e do modelo.</p>${tecnico}${prazo}</details>` : tecnico + prazo}`;
}
const iso = (v) => (v ? new Date(v).toISOString() : null);
function lerForm(box) {
  const v = (s) => box.querySelector(s)?.value?.trim() ?? '';
  const produtos = [...box.querySelectorAll('.dd-prod')].map((fs) => {
    const x = JSON.parse(fs.dataset.x || '{}'), o = Object.fromEntries([...fs.querySelectorAll('[data-p]')].map((i) => [i.dataset.p, i.value.trim()])), r = { ...x, ...o };
    if (fs.dataset.pid) { r.produto_id = fs.dataset.pid; if (r.uso) { delete r.qtd; delete r.un; } if (fs.querySelector('[data-p=lote_id]')) { delete r.lote; delete r.validade; } } return r;
  }).filter((x) => x.produto_id || x.nome);
  return { modelo_id: v('[data-modelo]') || null, ambientes: [...box.querySelectorAll('.dd-amb.on')].map((e) => ({ nome: e.dataset.amb, metodo: e.querySelector('[data-met]').value || null })),
    pragas: [...box.querySelectorAll('[name=praga]:checked')].map((x) => x.value).concat(v('[name=outra]').split(',').map((s) => s.trim()).filter(Boolean)), produtos,
    inicio: iso(v('[data-h=inicio]')), fim: iso(v('[data-h=fim]')), reentrada: v('[name=reentrada]'), metodo: v('[name=metodo]'), cuidados: v('[name=cuidados]'), obs: v('[name=obs]'),
    local_tipo: v('[name=local_tipo]'), area: v('[name=area]') ? num(v('[name=area]')) : null, garantia_dias: v('[name=garantia_dias]'), retorno_dias: v('[name=retorno_dias]'), x6: ler6(box), x7: ler7(box) };
}
// o modelo escolhido entra no lugar do que estava vazio
function comModelo(a, m) {
  const r = { ...a, modelo_id: m.id };
  r.ambientes = m.ambientes?.length ? m.ambientes : a.ambientes; r.pragas = [...new Set([...(a.pragas || []), ...(m.pragas || [])])];
  const ja = new Set((a.produtos || []).map((x) => x.produto_id).filter(Boolean)); r.produtos = [...(a.produtos || []), ...(m.produtos || []).filter((x) => !ja.has(x.produto_id) && produto(x.produto_id)).map((x) => ({ produto_id: x.produto_id, uso: x.uso ?? '' }))];
  for (const k of ['metodo', 'cuidados', 'local_tipo', 'garantia_dias', 'retorno_dias']) if ((r[k] == null || r[k] === '') && m[k] != null) r[k] = m[k];
  if (!r.reentrada) r.reentrada = r.produtos.map((x) => produto(x.produto_id)?.reentrada).find(Boolean) || '';
  return r;
}
// cliques e mudanças dentro do formulário (vale para a janela e para a tela do celular)
function ligaForm(box, aoMudar = () => {}) {
  if (box._dd) return; box._dd = true;
  const repinta = (a) => { const r = box.querySelector('[data-ddf]'); r.innerHTML = formApl(a, { rapido: r.dataset.ddf === 'rapido' }); aoMudar(); };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dd]'); if (!b) return; const k = b.dataset.dd, prods = box.querySelector('[data-prods]');
    if (k === 'amb') { const d = b.closest('.dd-amb'), on = !d.classList.contains('on'); d.classList.toggle('on', on); b.setAttribute('aria-pressed', on); const s = d.querySelector('[data-met]'); s.hidden = !on; if (on && !s.value) { s.value = box.querySelector('[name=metodo]')?.value && METODOS.includes(box.querySelector('[name=metodo]').value) ? box.querySelector('[name=metodo]').value : ''; } }
    else if (k === 'maisamb') { const i = box.querySelector('[data-novoamb]'), n = i.value.trim().slice(0, 40); if (!n) return i.focus(); const a = lerForm(box); if (!a.ambientes.some((x) => x.nome === n)) a.ambientes.push({ nome: n, metodo: null }); repinta(a); }
    else if (k === 'addp') { if (prods.children.length >= 15) return toast('No máximo 15 produtos.', 'erro'); if (prods.querySelector(`[data-pid="${CSS.escape(b.dataset.id)}"]`)) { prods.querySelector(`[data-pid="${CSS.escape(b.dataset.id)}"] [data-p=uso]`).focus(); return; } const c = produto(b.dataset.id); prods.insertAdjacentHTML('beforeend', linhaProd(temLotes(c.id) ? { produto_id: c.id, lote_id: loteSugerido(c.id)?.id || '' } : { produto_id: c.id, lote: c.lote, validade: c.validade })); prods.lastElementChild.querySelector('[data-p=uso]').focus(); }
    else if (k === 'addlivre') { if (prods.children.length >= 15) return toast('No máximo 15 produtos.', 'erro'); prods.insertAdjacentHTML('beforeend', linhaProd()); prods.lastElementChild.querySelector('input').focus(); }
    else if (k === 'tira') b.closest('.dd-prod').remove();
    else if (k === 'lote') { const fs = b.closest('.dd-prod'); fs.querySelectorAll('[data-dd=lote]').forEach((x) => x.setAttribute('aria-pressed', x === b)); fs.querySelector('[data-p=lote_id]').value = b.dataset.lid; const x = { ...JSON.parse(fs.dataset.x || '{}'), ...Object.fromEntries([...fs.querySelectorAll('[data-p]')].map((i) => [i.dataset.p, i.value.trim()])) }; fs.outerHTML = linhaProd(x); }
    else if (k === 'agora') { const i = box.querySelector(`[data-h=${b.dataset.k}]`); i.value = paraCampo(new Date().toISOString()); }
    else if (k === 'envia') { enviarFilaDedet().then((n) => toast(n ? 'Dados enviados' : 'Ainda sem internet: continuam guardados aqui.')).catch(() => {}); return; }
    else return;
    aoMudar();
  });
  box.addEventListener('change', (e) => { if (e.target.matches('[data-modelo]')) { const m = D().modelos.find((x) => x.id === e.target.value); if (m) repinta(comModelo(lerForm(box), m)); } aoMudar(); });
  box.addEventListener('input', () => aoMudar());
}

export function editarAplicacao(P, a = {}) {
  css();
  const j = janela({ titulo: `Dados da aplicação ${P.numero ?? ''}`.trim(), largo: true, botao: 'Salvar dados', corpo: `<p class="dica">Vão para o certificado do cliente. O retorno entra sozinho quando a aplicação for concluída.${ehCampo(P) ? ` No celular é mais rápido: <a href="#/aplicacoes?ap=${P.id}">aplicação rápida</a>.` : ''}</p><div data-ddf>${formApl(a)}</div>`,
    async envia(d, f) { const r = await salvarApl(P.id, lerForm(f)); await depoisDeGravar(P.id, r.r); toast(r.ok ? 'Dados da aplicação salvos' : 'Sem internet: dados guardados neste aparelho. Sobem sozinhos.'); } });
  ligaForm(j.d);
}
const ehCampo = (P) => !!P?.id && grava() && pode('mover');
// aviso embaixo do campo do dia, enquanto escolhe
function avisoDia(box) {
  const i = box.querySelector('[data-diadoc]'); if (!i) return; const p = document.createElement('p'); p.className = 'dd-venc'; p.setAttribute('role', 'status'); i.closest('label').after(p);
  const mostra = () => { const v = vencidosNoDia(S.cfg, i.value); p.textContent = v.join(' '); p.hidden = !v.length; }; i.addEventListener('change', mostra); mostra();
}

// nova aplicação: cria o pedido de serviço e os dados técnicos de uma vez
function novaAplicacao() {
  if (!grava() || !pode('vender')) return toast('Quem marca aplicação é a equipe de vendas ou a gestão.', 'erro');
  const its = S.D.itens.filter((i) => i.ativo && i.tipo === 'servico');
  const j = janela({ titulo: 'Nova aplicação', largo: true, botao: 'Marcar aplicação', corpo: `<label>Cliente<select name="cliente_id" required data-ncli><option value="">Escolha o cliente</option>${S.D.clientes.filter((c) => c.ativo).map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>
    <div class="dois"><label>Serviço<select name="item">${its.map((i) => `<option value="${i.id}">${esc(i.nome)}</option>`).join('')}<option value="">Outro (escreva abaixo)</option></select></label><label>Título<input name="titulo" maxlength="160" placeholder="Em branco: o nome do serviço"></label></div>
    <label>Endereço<input name="endereco" maxlength="240" data-nend></label>
    <div class="dois"><label>Dia<input type="date" name="dia" required value="${maisDias(hoje(), 1)}" data-diadoc></label><label>Hora<input type="time" name="hora" value="08:00"></label><label>Duração (min)<input type="number" name="duracao" min="15" max="1440" value="90"></label><label>Aplicador<select name="responsavel">${opPessoas(S.ctx.equipe.find((g) => g.cargo === 'tecnico')?.id)}</select></label></div>
    <div data-ddf>${formApl({})}</div><p class="dica">Quantidade e lote o aplicador confirma na hora, pelo celular.</p>`,
  async envia(d, f) {
    const it = por('itens', d.item), titulo = (d.titulo.trim() || it?.nome || '').slice(0, 160); if (!titulo) throw new Error('Escolha o serviço ou escreva o título.');
    if (!(await confereDia(d.dia))) return false;
    const dados = lerForm(f);
    const id = await S.api.rpc('salvar_pedido', { p_espaco: S.espaco, p: { titulo, tipo: 'servico', etapa: 'fila', cliente_id: d.cliente_id, responsavel: d.responsavel || null, agendado: new Date(`${d.dia}T${d.hora || '08:00'}:00`).toISOString(), duracao: Number(d.duracao) || 90, ...(dados.garantia_dias !== '' ? { garantia_dias: Number(dados.garantia_dias) } : {}), endereco: d.endereco.trim() || null, ...(S.unidade ? { unidade_id: S.unidade } : {}), itens: it ? [{ item_id: it.id, descricao: it.nome, qtd: 1, preco: Number(it.preco) }] : [] } });
    const a = await S.api.rpc('dedet_salvar', { p_pedido: id, p: dados }); await depoisDeGravar(id, a); toast('Aplicação marcada na agenda'); ir('#/pedido/' + id);
  } });
  ligaForm(j.d); avisoDia(j.d);
  const c = $('[data-ncli]', j.d), e = $('[data-nend]', j.d);
  c.onchange = () => { e.value = por('clientes', c.value)?.endereco || ''; const dc = doCliente(c.value), m = dc?.modelo_id && D().modelos.find((x) => x.id === dc.modelo_id); const box = $('[data-ddf]', j.d);
    let a = lerForm(j.d); const eq = (S.D.equipamentos || []).find((x) => x.cliente_id === c.value && x.extra?.tipo_local); if (eq) { a.local_tipo ||= eq.extra.tipo_local; if (!a.area && eq.extra.area) a.area = num(eq.extra.area); }
    if (m) a = comModelo(a, m); box.innerHTML = formApl(a); if (dc?.retorno_dias != null) toast(`Este cliente tem retorno a cada ${dc.retorno_dias} dias${m ? ` e o modelo “${m.nome}”` : ''}.`); };
}

// ---------------------------------------------------------------- certificado: emitir, ver, imprimir (vira PDF pelo navegador), mandar o link
async function verCert(token, { previaDe } = {}) {
  let o = token ? await S.api.rpc('certificado_ver', { p_token: token }) : null, previa = false;
  if (!o && previaDe) { o = await S.api.rpc('certificado', { p_token: previaDe }); previa = true; if (o) o = { razao_social: S.cfg.razao_social, licenca_ambiental: S.cfg.licenca_ambiental, licenca_ambiental_validade: S.cfg.licenca_ambiental_validade, ...o }; }
  if (!o) throw new Error('O certificado sai quando a aplicação for concluída e emitida.');
  const ap0 = D().aplicacoes.find((a) => a.numero === o.numero); o = { ...o, extra: await extraCert(previa ? null : o.token, ap0?.pedido_id || ap0?.id) };
  // parte 6: pragas encontradas, grau, reentrada em horas, recomendações e FISPQ/bula (congelados na emissão; a prévia mostra o que vai sair)
  o.extra6 = await (previa ? S.api.rpc('dedet6_visita', { p_pedido: ap0?.pedido_id || ap0?.id }).then((v) => v?.extra) : S.api.rpc('dedet6_cert', { p_token: o.token })).catch(() => null);
  css(); const h = certificadoHTML(o, { link: previa ? '' : link(o.token) }), ap = ap0, tel = por('clientes', ap?.cliente_id)?.telefone;
  const j = janela({ titulo: previa ? `Prévia do certificado ${o.numero}` : `Certificado ${o.numero} · versão ${o.versao}`, largo: true, botao: '', corpo: `${previa ? '<p class="dd-aviso">Prévia: ainda não foi emitido. Emita para ter o código e o link de conferência.</p>' : ''}${o.situacao === 'substituido' && o.vigente ? `<p class="dd-aviso">Esta versão foi substituída. <button type="button" class="link" data-c="vig">Abrir a versão ${Number(o.vigente.versao)} (que vale)</button></p>` : ''}
    <div class="dd-acoes"><button type="button" class="bt bt-pri" data-c="papel">${ico('imprimir')}Imprimir ou salvar em PDF</button>${!previa && tel && pode('vender') ? `<button type="button" class="bt" data-c="zap">${ico('zap')}Mandar pelo WhatsApp</button>` : ''}${previa ? '' : '<button type="button" class="link" data-c="copia">Copiar o link</button>'}</div><p class="dica">Para PDF: na janela de impressão, escolha “Salvar como PDF”. ${!o.licenca || !o.resp_tecnico ? '<b>Falta a licença sanitária ou o responsável técnico:</b> preencha em Administração, Empresa.' : !o.licenca_ambiental ? '<b>Falta a licença ambiental</b>, que a Anvisa também pede: preencha em Administração, Empresa.' : ''}</p><div class="dd-previa">${h}</div>` });
  j.d.querySelectorAll('[data-doc]').forEach((b) => { b.onclick = (e) => { e.preventDefault(); (previa ? S.api.rpc('dedet6_doc', { p_doc: b.dataset.doc }).then((r) => abrirDocCert(async () => r, null, null)) : abrirDocCert(S.api.rpc.bind(S.api), o.token, b.dataset.doc)).catch((x) => toast(x.message, 'erro')); }; });
  j.d.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => ({ papel: () => papel(h), zap: () => mandar(o, tel), copia: () => copiar(o.token), vig: () => { j.fecha(); verCert(o.vigente.token).catch((e) => toast(e.message, 'erro')); } })[b.dataset.c](); });
}
// versão 2 em diante: a mensagem avisa que a anterior foi substituída. O envio fica anotado (parte 6)
const mandar = (o, tel) => { const l = S.demo ? '(o link aparece aqui)' : link(o.token); zap(tel, Number(o.versao) > 1 ? textoNova({ cliente: o.cliente, empresa: S.cfg.nome, link: l, versao: o.versao }) : textoCertificado({ cliente: o.cliente, empresa: S.cfg.nome, link: l })); const ap = D().aplicacoes.find((a) => a.numero === o.numero); registraEnvio(o.token, ap?.pedido_id).catch(() => {}); };
async function copiar(token) { const l = link(token); try { await navigator.clipboard.writeText(l); toast('Link do certificado copiado'); } catch { janela({ titulo: 'Link do certificado', botao: '', corpo: `<label>Copie daqui<input value="${esc(l)}" readonly></label>` }); } }
async function emitir(id, motivo) { const r = await S.api.rpc('dedet_emitir', { p_pedido: id, p_motivo: motivo || null }); CERTS.delete(id); await lerPainel().catch(() => {}); desenhar(true); toast(r.novo ? `Certificado emitido: código ${r.codigo}, versão ${r.versao}` : 'Nada mudou: vale o certificado já emitido'); return r; }
// corrigir em poucos toques: os dados atuais já vêm preenchidos, muda o que estava errado, diz o motivo e sai a versão nova
function corrigir(id) {
  const P = por('pedidos', id) || { id }, a = APL.get(id) || {}, vg = CERTS.get(id)?.versoes?.find((v) => !v.substituido_em); css();
  const j = janela({ titulo: `Corrigir o certificado${vg ? ` (versão ${Number(vg.versao)})` : ''}`, largo: true, botao: 'Emitir a versão corrigida', corpo: `<p class="dica">Os dados já estão aqui. Mude só o que estava errado. A versão atual fica guardada e marcada como substituída; a nova diz qual substitui e por quê.</p>
    <label>O que foi corrigido<input name="motivo" required minlength="3" maxlength="300" placeholder="Ex.: lote do gel estava errado"></label><div data-ddf>${formApl(a)}</div>`,
  async envia(d, f) {
    const r0 = await salvarApl(id, lerForm(f)); if (!r0.ok) throw new Error('Sem internet: os dados ficaram guardados. Emita a correção quando conectar.');
    APL.set(id, r0.r); const r = await emitir(id, d.motivo.trim()); await depoisDeGravar(id, r0.r); if (r.novo) verCert(r.token).catch(() => {}); } });
  ligaForm(j.d); void P;
}

// cartaz que a empresa afixa em condomínio, loja, escritório... (RDC 622/2022, art. 20)
function verCartaz(P) {
  css(); const a = APL.get(P.id) || {}, c = S.cfg, q = a.inicio || P.concluido_em || P.agendado, e = enderecoUn();
  const o = { dia: q ? diaDe(q) : '', hora: a.inicio ? horaBR(a.inicio) : '', volta: a.reentrada || '', ambientes: (a.ambientes || []).map((x) => x.nome), pragas: a.pragas, produtos: a.produtos, ceatox: c.ceatox, empresa: c.nome, razao_social: c.razao_social, telefone: e.telefone,
    licenca: c.licenca_sanitaria, licenca_validade: c.licenca_validade, licenca_ambiental: c.licenca_ambiental, licenca_ambiental_validade: c.licenca_ambiental_validade, resp_tecnico: c.resp_tecnico, resp_registro: c.resp_registro };
  const h = cartazHTML(o), f = faltaCartaz(o), j = janela({ titulo: 'Cartaz para o prédio', largo: true, botao: '', corpo: `${f.length ? `<p class="dd-aviso" role="status">Falta ${esc(f.join(', '))}. A Anvisa pede tudo isso no cartaz.</p>` : ''}<div class="dd-acoes"><button type="button" class="bt bt-pri" data-cz>${ico('imprimir')}Imprimir ou salvar em PDF</button></div><p class="dica">Vale para condomínio, loja, escritório, escola e outros prédios de uso coletivo. Fixe na entrada e nas áreas tratadas.</p><div class="dd-previa">${h}</div>` });
  $('[data-cz]', j.d).onclick = () => papel(h);
}

// ---------------------------------------------------------------- bloco na folha do pedido (t-pedidos.js)
const resumoProd = (x) => `<li><span>${esc(x.nome)}<small>${esc([x.ativo, x.registro && `reg. ${x.registro}`, x.lote && `lote ${x.lote}`, x.validade && `val. ${dataBR(x.validade)}`].filter(Boolean).join(', '))}</small></span><b>${esc(x.qtd || '')}</b></li>`;
const resumoFalta = (pe) => { const t = String(pe[0] || '').replace(/\.$/, ''); return pe.length === 1 ? t : `${t} (e mais ${pe.length - 1})`; };
function blocoRt(P, a, c) {
  if (!a) return ''; const caiu = !!a.rt_conferiu_em && (c?.rt_vale === false || a.rt_vale === false), ok = !!a.rt_conferiu_em && !caiu, pode = c?.rt_pode && grava(); if (!ok && !caiu && !pode && !S.cfg.dd_exige_rt) return '';
  return `<p class="dd-rt${ok ? ' ok' : ''}">${ok ? `${ico('ok')}<span><b>Conferido por RT ${esc(a.rt_nome || '')}</b> em ${dataBR(a.rt_conferiu_em)} às ${horaBR(a.rt_conferiu_em)}. Vai no certificado.</span>` : caiu ? `<span><b>O RT precisa conferir de novo: o serviço mudou.</b> A conferência de ${esc(a.rt_nome || 'RT')} não vai no certificado.</span>` : `<span>${S.cfg.dd_exige_rt ? '<b>A empresa exige a conferência do RT antes de emitir.</b> ' : ''}O responsável técnico ainda não conferiu.</span>`}${pode ? `<button type="button" class="${ok ? 'link' : 'bt bt-mini'}" data-a="dedRt">${ok ? 'Desfazer a conferência' : 'RT conferiu'}</button>` : ''}</p>`;
}
function blocoCert(P, a) {
  if (!['pronto', 'concluido'].includes(P.etapa)) return '<p class="dica">O certificado sai quando a aplicação for concluída. O retorno entra sozinho na mesma hora.</p>';
  const c = CERTS.get(P.id); if (c === undefined) { lerCerts(P.id); return '<p class="nada">Buscando o certificado…</p>'; }
  const vg = c.versoes.find((v) => !v.substituido_em), velhas = c.versoes.filter((v) => v.substituido_em), pe = c.pendencias || [], trava = pe.length > 0, fim = P.etapa === 'concluido', of = escritorio() && vertudo();
  const falta = trava ? `<div class="dd-pend" role="alert"><p><b>Certificado pendente.</b> Falta acertar:</p><ul>${pe.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${c.pedido_em ? `<p class="d6-parado">Certificado ${esc(parado({ pedido_em: c.pedido_em }))}.</p>` : ''}<p class="dica">A aplicação está salva. ${of ? 'Acerte o que falta e emita com um toque' : 'O escritório acerta o que falta'}${c.pedido_em ? `; o aplicador finalizou em ${dataBR(c.pedido_em)} às ${horaBR(c.pedido_em)}, então ao concluir ele sai sozinho` : ''}. Depois dá para mandar pelo WhatsApp.</p></div>` : '';
  const rt = blocoRt(P, a, c);
  if (!vg) return `<div class="dd-cert">${trava ? falta : `<p><b>${fim ? 'Pronto para emitir.' : 'Aplicação pronta.'}</b> Ao emitir, o certificado ganha código, QR e link de conferência e não muda mais.</p>`}${rt}<div class="pilha">${ehCampo(P) && fim ? `<button class="bt bt-pri" data-a="dedEmite" ${trava ? 'disabled aria-disabled="true"' : ''}>${ico('ok')}Emitir certificado</button>` : ''}${ehCampo(P) && !c.pedido_em ? `<button class="bt" data-a="dedFinaliza">Finalizar e pedir o certificado</button>` : ''}<button class="link" data-a="dedPrevia">Ver a prévia</button></div></div>`;
  return `<div class="dd-cert"><p class="dd-cod">Certificado <b>${esc(vg.codigo)}</b> · versão ${Number(vg.versao)}<small>Emitido em ${dataBR(vg.emitido)} por ${esc(vg.por || 'Equipe')}${vg.motivo ? `. Substitui a versão ${Number(vg.versao) - 1}: ${esc(vg.motivo)}` : ''}</small></p>
    ${c.mudou ? `<p class="dd-aviso" role="alert">Os dados mudaram depois da emissão. O certificado emitido continua igual: ${of ? 'emita a correção para valer o novo.' : 'peça ao escritório para emitir a correção.'}</p>` : ''}${rt}
    <div class="pilha"><button class="bt bt-pri" data-a="dedVer" data-t="${esc(vg.token)}">${ico('imprimir')}Ver e imprimir</button>${pode('vender') && por('clientes', P.cliente_id)?.telefone ? `<button class="bt" data-a="dedZap" data-t="${esc(vg.token)}">${ico('zap')}Mandar pelo WhatsApp</button>` : ''}<button class="link" data-a="dedCopia" data-t="${esc(vg.token)}">Copiar o link</button>${of && grava() ? (c.mudou ? `<button class="bt" data-a="dedCorrige" ${trava ? 'disabled aria-disabled="true"' : ''}>Emitir a correção (versão ${Number(vg.versao) + 1})</button>` : '<button class="link" data-a="dedCorrige">Corrigir</button>') : ''}</div>${c.mudou ? falta : ''}
    ${envio6(P, vg)}${velhas.length ? `<ul class="curta dd-versoes">${velhas.map((v) => `<li><span>Versão ${Number(v.versao)}, código ${esc(v.codigo)}<small>Substituída em ${dataBR(v.substituido_em)}</small></span><button class="link" data-a="dedVer" data-t="${esc(v.token)}">Ver</button></li>`).join('')}</ul>` : ''}</div>`;
}
// opção da empresa: o aplicador vê o total e se está pago (o banco só manda esses dois para ele)
function valorAplicador(P) {
  if (S.ctx.cargo !== 'tecnico' || !S.cfg.dd_aplicador_valor || P.total == null) return '';
  const t = Number(P.total), pg = Number(P.pago) || 0;
  return `<p class="dd-valor">Valor do serviço: <b>${brl(t)}</b> · <span class="${pg >= t ? 'ok' : 'tarde'}">${pg >= t ? 'pago' : pg > 0 ? `pago ${brl(pg)}, falta ${brl(t - pg)}` : 'falta receber'}</span></p>`;
}
export function blocoDedet(P) {
  if (ramo() !== 'dedetizacao' || !P?.id || P.tipo !== 'servico' || P.etapa === 'cancelado') return '';
  css(); const a = APL.get(P.id); if (a === undefined) { lerApl(P.id); return '<section class="bloco"><h2>Dados da aplicação</h2><p class="nada">Buscando…</p></section>'; }
  const ed = ehCampo(P), r = D().retornos.find((x) => x.pedido_id === P.id), fim = P.etapa === 'concluido', rapida = ed && !fim ? `<a class="bt bt-pri bt-cheio" href="#/aplicacoes?ap=${P.id}">${ico('ok')}Aplicação rápida</a>` : '';
  if (a && fim && a.retorno_dias && !r && !RELIDO.has(P.id)) { RELIDO.add(P.id); lerPainel().then(() => desenhar(true)).catch(() => {}); } // acabou de concluir: o retorno nasceu no banco
  if (!a && soCaixa(P)) return `<section class="bloco"><h2>Limpeza de caixa d’água</h2>${blocoCaixa(P, ed)}</section>`;
  if (!a) return `<section class="bloco urge"><h2>Dados da aplicação</h2><p>Faltam os ambientes, as pragas e os produtos. Sem eles o certificado não sai completo.</p><div class="pilha">${rapida}${ed ? `<button class="bt" data-a="dedDados">${ico('mais')}Preencher aqui</button>` : ''}</div>${blocoCaixa(P, ed)}</section>`;
  return `<section class="bloco dd-bloco"><h2>Dados da aplicação</h2><div data-envio="${P.id}">${estadoEnvio(P.id)}</div>${valorAplicador(P)}
    ${a.ambientes?.length ? `<p class="dd-chips">${a.ambientes.map((x) => `<span>${esc(x.nome)}${x.metodo ? `<small>${esc(x.metodo)}</small>` : ''}</span>`).join('')}</p>` : ''}
    ${a.pragas?.length ? `<p class="dd-chips">${a.pragas.map((x) => `<span>${esc(x)}</span>`).join('')}</p>` : '<p class="tarde">Sem praga-alvo.</p>'}
    ${a.produtos?.length ? `<ul class="curta">${a.produtos.map(resumoProd).join('')}</ul>` : `<p class="tarde">Nenhum produto anotado${fim ? '' : ' ainda'}.</p>`}
    <p class="dica">${[a.inicio && `das ${horaBR(a.inicio)}${a.fim ? ` às ${horaBR(a.fim)}` : ''}`, a.reentrada && `reentrada: ${a.reentrada}`, a.local_tipo, a.area ? `${String(a.area).replace('.', ',')} m²` : ''].filter(Boolean).map(esc).join(' · ')}</p>
    <p>Garantia de ${plural(a.garantia_dias, 'dia', 'dias')}${fim && P.concluido_em ? `, até ${dataBR(maisDias(diaDe(P.concluido_em), a.garantia_dias))}` : ''}. ${a.retorno_dias ? (r ? `Retorno preventivo em ${dataBR(r.data)} (${em(r.data)}).` : `Retorno preventivo ${plural(a.retorno_dias, 'dia', 'dias')} depois de concluir.`) : 'Sem retorno.'}</p>
    <div class="pilha">${rapida}${ed ? '<button class="bt" data-a="dedDados">Mudar os dados</button>' : ''}${a.produtos?.length ? `<button class="bt" data-a="dedCartaz">${ico('imprimir')}Cartaz para o prédio</button>` : ''}${r && aberto(r) && r.telefone && pode('vender') ? `<button class="bt" data-a="dedLembra">${ico('zap')}Lembrar o cliente</button>` : ''}</div>${bloco5(P)}${bloco6(P)}${bloco7(P)}${bloco8(P, a)}${bloco9(P)}${bloco10D(P)}${blocoCert(P, a)}${blocoCaixa(P, ed)}</section>`;
}
export const acoesDedet = (pega) => ({
  dedDados: () => { const P = pega(); editarAplicacao(P, APL.get(P.id) || {}); },
  dedLembra: () => { const P = pega(), r = D().retornos.find((x) => x.pedido_id === P.id); if (!r) throw new Error('Esta aplicação não tem retorno.'); avisar(r); },
  ...acoes5,
  dedEmite: async () => { const r = await emitir(pega().id); verCert(r.token).catch(() => {}); },
  dedCorrige: () => corrigir(pega().id),
  async dedFinaliza() { const P = pega(); await finalizar(P.id); },
  async dedRt() { const P = pega(), a = APL.get(P.id) || {}; const vale = !!a.rt_conferiu_em && CERTS.get(P.id)?.rt_vale !== false && a.rt_vale !== false; const r = await S.api.rpc('dedet_rt', { p_pedido: P.id, p_ok: !vale }); APL.set(P.id, r); CERTS.delete(P.id); desenhar(true); toast(r.rt_conferiu_em ? 'Conferência do RT anotada' : 'Conferência desfeita'); },
  ...acoesCaixa(pega), dedCartaz: () => verCartaz(pega()),
  dedPrevia: () => verCert(null, { previaDe: APL.get(pega().id)?.token }),
  dedVer: (b) => verCert(b.dataset.t),
  dedCopia: (b) => copiar(b.dataset.t),
  async dedZap(b) { const P = pega(), o = await S.api.rpc('certificado_ver', { p_token: b.dataset.t }); if (!o) throw new Error('Certificado não encontrado.'); mandar(o, por('clientes', P.cliente_id)?.telefone); },
});
// aplicador no ramo dedetização: a folha do pedido esconde preço, total e o "como o cliente vê" (dedetizacao.css)
export const semValorDedet = () => (ramo() === 'dedetizacao' && S.ctx.cargo === 'tecnico' ? ' dd-sem-valor' : '');

// ---------------------------------------------------------------- tela Aplicação rápida (celular): #/aplicacoes?ap=<pedido>
const RASC = new Map(); let QA = null;
const aplicar = {
  get editando() { return !!QA && RASC.has(QA); },
  entra({ q }) {
    const a = q.get('ap'); css(); ligaFila(); QA = a; lerPainel().then(() => { if (location.hash.includes('ap=' + a) && !RASC.has(a)) desenhar(true); }).catch(() => {});
    if (!APL.has(a)) lerApl(a); lerFotos(a); if (!HIST.has(a)) { HIST.set(a, null); guardado('hist-' + a, () => S.api.rpc('dedet_historico', { p_pedido: a })).then((h) => { HIST.set(a, h); if (!RASC.has(a)) desenhar(true); }).catch(() => HIST.set(a, [])); }
    filaQ().catch(() => {});
  },
  render({ q }) {
    const id = q.get('ap'), P = por('pedidos', id); if (!P) return '<h1>Aplicação não encontrada</h1><p class="vazio">Ela pode ter passado para outro aplicador. <a href="#/agenda">Voltar à agenda</a></p>';
    const ap = APL.get(id); if (ap === undefined) return '<p class="nada">Abrindo a aplicação…</p>';
    const c = por('clientes', P.cliente_id), end = P.endereco || c?.endereco || '', h = HIST.get(id) || [], d = RASC.get(id) || (ap?.modelo_id || ap?.produtos?.length || !doCliente(P.cliente_id)?.modelo_id ? ap || {} : comModelo(ap || {}, D().modelos.find((m) => m.id === doCliente(P.cliente_id).modelo_id) || { produtos: [] }));
    const fim = P.etapa === 'concluido', lista = (P.lista || []).filter((x) => x?.t);
    return `<header class="cab"><div><a class="volta" href="#/pedido/${P.id}">${ico('voltar')}Aplicação ${P.numero}</a><h1>${esc(c?.nome || P.titulo)}</h1><p>${esc(P.titulo)}${P.agendado ? ` · ${dataCurta(P.agendado)} às ${horaBR(P.agendado)}` : ''}</p></div><span class="etq e-${P.etapa}">${fim ? 'Concluída' : ETAPAS[P.etapa]}</span></header>
    ${fim ? '' : venc7() + restr7(P)}${!fim && P.agendado ? avisoDia6(diaDe(P.agendado)) : ''}${!fim && P.responsavel === S.ctx.eu && P.agendado && diaDe(P.agendado) === hoje() ? epi6() : ''}<div class="dd-rapida">
      <section class="bloco dd-onde"><h2>Onde e o quê</h2>${end ? `<p class="dd-end">${esc(end)}</p><a class="bt" href="${esc(mapa(end))}" target="_blank" rel="noopener">${ico('local')}Abrir no mapa</a>` : '<p class="tarde">Sem endereço.</p>'}${c?.telefone ? ` <a class="bt" href="tel:${esc(c.telefone.replace(/[^\d+]/g, ''))}">Ligar para o cliente</a>` : ''}
        ${P.descricao ? `<h3 class="dd-sub">Instruções</h3><p class="dd-instr">${esc(P.descricao)}</p>` : ''}${lista.length ? `<ul class="dd-lista">${lista.map((x) => `<li class="${x.ok ? 'ok' : ''}">${esc(x.t)}</li>`).join('')}</ul>` : ''}
        ${h.length ? `<details class="dd-hist"><summary>Histórico do local (${h.length})</summary><ul class="curta">${h.map((x) => `<li><span><b>${dataBR(x.feito_em)}</b> · ${esc((x.pragas || []).join(', '))}<small>${esc((x.produtos || []).map((y) => [y.nome, y.qtd, y.lote && `lote ${y.lote}`].filter(Boolean).join(' ')).join('; '))}${x.obs ? ` · ${esc(x.obs)}` : ''} · ${esc(x.aplicador || '')}</small></span></li>`).join('')}</ul></details>` : ''}${bloco6(P, { campo: true })}${bloco7(P, { campo: true })}${bloco8(P, APL.get(P.id))}${bloco9(P)}</section>
      <form class="dd-form" data-f="ddq" novalidate><div data-envio="${P.id}">${estadoEnvio(P.id)}</div><div data-ddf="rapido">${formApl(d, { rapido: true })}</div>
        <fieldset class="dd-fotos" data-fotosbox>${fotosHTML(id, ap)}</fieldset>
        ${bloco5(P, { campo: true })}
        ${fim ? '' : '<p class="dica">Confira as quantidades e o lote antes de salvar.</p>'}
        <footer class="dd-rodape"><button class="bt bt-pri" type="submit">${ico('ok')}Salvar e enviar</button>${fim || !grava() ? '' : '<button class="bt" type="button" data-a="qConclui">Terminar e pedir o certificado</button>'}</footer></form>
      ${fim || P.etapa === 'pronto' ? `<section class="bloco"><h2>Certificado</h2>${blocoCert(P, ap)}</section>` : ''}
    </div>`;
  },
  depois(t, { q }) {
    const id = q.get('ap');
    const f = t.querySelector('form[data-f=ddq]'); if (!f) return;
    ligaForm(f, () => { RASC.set(id, lerForm(f)); });
    const fb = t.querySelector('[data-fotosbox]');
    fb.addEventListener('change', (e) => { if (e.target.matches('[data-foto]')) fotos(id, [...e.target.files], t); else if (e.target.matches('[data-fcert]')) fotoCert(id, e.target, t).catch((x) => toast(x.message, 'erro')); });
  },
  envia: { async ddq(d, f, { q }) { await gravaRapida(q.get('ap'), f); } },
  acoes: {
    async qConclui(b, { q }) {
      const id = q.get('ap'), f = $('form[data-f=ddq]'), x = lerForm(f);
      if ((!x.produtos.length || !x.ambientes.length) && !(await confirma('Terminar sem tudo preenchido?', `Faltam ${[!x.ambientes.length && 'os ambientes', !x.produtos.length && 'os produtos'].filter(Boolean).join(' e ')}. O certificado sai incompleto.`, 'Terminar assim', false))) return;
      if (!x.fim) { x.fim = new Date().toISOString(); f.querySelector('[data-h=fim]').value = paraCampo(x.fim); }
      await finalizar(id, f);
    },
    ...acoesDedet(() => por('pedidos', QA)),
  },
};
async function gravaRapida(id, f) {
  const r = await salvarApl(id, lerForm(f)); RASC.delete(id);
  if (r.ok) ENVIO.set(id, { quando: new Date().toISOString(), txt: 'Dados da aplicação' });
  await depoisDeGravar(id, r.r ?? APL.get(id)); toast(r.ok ? 'Dados da aplicação salvos e enviados' : 'Sem internet: dados guardados neste celular');
}
// a fila sem internet guarda o "finalizar": quando conectar, sobe os dados e pede o certificado (o banco não duplica)
async function filaFin(id) { const q = await filaQ(); const x = q.find((y) => y.pedido === id); FQ = x ? q.map((y) => (y === x ? { ...y, fin: true } : y)) : q.concat({ ref: novoId(), pedido: id, p: {}, fin: true, eu: S.ctx.eu, quando: new Date().toISOString() }); await gravarLocal(K('fila'), FQ); ligaFila(); }
// terminar a aplicação: salva, conclui se já está pago (senão fica pronta) e emite o certificado se nada faltar; senão fica "Certificado pendente"
async function finalizar(id, f) {
  await antesDoCertificado(id);
  const P = por('pedidos', id), marca = (x) => { if (!P || !x?.etapa) return; P.etapa = x.etapa; if (x.etapa === 'concluido' && !P.concluido_em) P.concluido_em = new Date().toISOString(); };
  if (f) { const r0 = await salvarApl(id, lerForm(f), { fin: true }); RASC.delete(id); if (!r0.ok) { marca({ etapa: 'pronto' }); await depoisDeGravar(id, APL.get(id)); toast('Sem internet: aplicação finalizada e guardada neste celular. O certificado é emitido sozinho quando conectar.'); return; } APL.set(id, r0.r); }
  let x; try { x = await S.api.rpc('dedet_finalizar', { p_pedido: id }); } catch (e) { if (!ehRede(e)) throw e; await filaFin(id); marca({ etapa: 'pronto' }); await depoisDeGravar(id, APL.get(id)); toast('Sem internet: o certificado é emitido sozinho quando conectar.'); return; }
  FIN.set(id, x); ENVIO.set(id, { quando: new Date().toISOString(), txt: 'Dados da aplicação' }); marca(x);
  await depoisDeGravar(id, APL.get(id));
  toast(x.situacao === 'emitido' ? `Aplicação concluída. Certificado emitido: código ${x.codigo}` : x.situacao === 'mudou' ? 'Dados salvos. O escritório emite a correção do certificado.' : `Aplicação salva${x.etapa === 'pronto' ? ' como pronta' : ''}. Certificado pendente: ${x.falta?.[0] || 'o escritório confere'}`);
}
// fotos da aplicação: até 10; até 4 vão no certificado
const MAXF = 10, FOTOS = new Map();
function lerFotos(id) { S.api.listar('fotos', { eq: { pedido_id: id }, cols: 'id,mini,legenda,criado', ordem: [['criado']] }).then((l) => { FOTOS.set(id, l); const b = document.querySelector('[data-fotosbox]'); if (b && QA === id) b.innerHTML = fotosHTML(id, APL.get(id)); }).catch(() => {}); }
function fotosHTML(id, ap) {
  const fs = FOTOS.get(id) || [], sel = new Set(ap?.cert_fotos || []), esp = pendentes().filter((x) => x.tipo === 'foto' && x.p?.pedido === id).length, n = fs.length + esp;
  return `<legend>Fotos (${n} de ${MAXF})</legend>${n < MAXF ? `<label class="bt">${ico('foto')}Tirar ou escolher foto<input type="file" accept="image/*" capture="environment" multiple data-foto hidden></label>` : '<p class="dica">Já tem 10 fotos nesta aplicação.</p>'}<p class="dica" data-fotos>${esp ? `${plural(esp, 'foto esperando', 'fotos esperando')} a internet. Sobem sozinhas.` : 'Ficam na aplicação. Sem internet, ficam guardadas e sobem depois.'}</p>
    ${fs.length ? `<p class="dica">Marque até 4 para sair no certificado.</p><ul class="dd-fotol">${fs.map((f) => `<li><img src="${esc(f.mini)}" alt="${esc(f.legenda || 'Foto da aplicação')}" loading="lazy"><label class="caixinha"><input type="checkbox" data-fcert="${esc(f.id)}" ${sel.has(f.id) ? 'checked' : ''} ${grava() && pode('mover') ? '' : 'disabled'}><span>No certificado</span></label></li>`).join('')}</ul>` : ''}`;
}
async function fotoCert(id, cx, t) {
  const l = [...t.querySelectorAll('[data-fcert]:checked')].map((x) => x.dataset.fcert);
  if (l.length > 4) { cx.checked = false; return toast('No máximo 4 fotos no certificado.', 'erro'); }
  try { const r = await S.api.rpc('dedet_fotos_cert', { p_pedido: id, p_fotos: l }); const a = APL.get(id); if (a) a.cert_fotos = r; CERTS.delete(id); toast(cx.checked ? 'A foto vai no certificado' : 'A foto saiu do certificado'); }
  catch (e) { cx.checked = !cx.checked; throw ehRede(e) ? new Error('Sem internet: escolha as fotos do certificado quando conectar.') : e; }
}
async function fotos(id, fs, t) {
  if (!fs.length) return; const el = t.querySelector('[data-fotos]'); let ok = 0;
  const ja = (FOTOS.get(id) || []).length + pendentes().filter((x) => x.tipo === 'foto' && x.p?.pedido === id).length, cabe = Math.max(0, MAXF - ja);
  if (fs.length > cabe) toast(cabe ? `Cabem só mais ${plural(cabe, 'foto', 'fotos')} nesta aplicação.` : 'Esta aplicação já tem 10 fotos.', 'erro');
  fs = fs.slice(0, cabe); if (!fs.length) return;
  el.textContent = `Enviando ${plural(fs.length, 'foto', 'fotos')}…`;
  for (const f of fs) try { await S.api.rpc('anexar', { p_pedido: id, p_foto: await encolhe(f, 1280, 390000), p_mini: await encolhe(f, 180, 15500, true), p_legenda: 'Aplicação' }); ok++; } catch (e) { toast(`Uma foto não subiu: ${e.message}`, 'erro'); }
  const esperando = pendentes().filter((x) => x.tipo === 'foto' && x.p?.pedido === id).length;
  if (!esperando && ok) ENVIO.set(id, { quando: new Date().toISOString(), txt: plural(ok, 'foto', 'fotos') });
  avisaEnvio(); const b = t.querySelector('[data-fotosbox]'); if (b) b.innerHTML = fotosHTML(id, APL.get(id)); lerFotos(id);
  const el2 = t.querySelector('[data-fotos]'); if (el2 && !esperando && ok) el2.textContent = `${plural(ok, 'foto enviada', 'fotos enviadas')} às ${horaBR(new Date().toISOString())}.`;
}

// ---------------------------------------------------------------- tela Aplicações
const FILTROS = [['hoje', 'Hoje'], ['abertas', 'Abertas'], ['pendentes', 'Certificado pendente'], ['certificado', 'Concluídas'], ['vencendo', 'Garantia vencendo'], ['garantia', 'Em garantia']];
let A = { f: 'abertas', texto: '' };
function linhas() {
  const ap = D().aplicacoes, com = new Set(ap.map((a) => a.pedido_id)), h = hoje();
  const sem = S.D.pedidos.filter((p) => p.tipo === 'servico' && VIVAS.includes(p.etapa) && !com.has(p.id)).map((p) => ({ pedido_id: p.id, numero: p.numero, titulo: p.titulo, etapa: p.etapa, cliente_id: p.cliente_id, cliente: por('clientes', p.cliente_id)?.nome, responsavel: p.responsavel, agendado: p.agendado, pragas: [], sem: true }));
  const vivo = (a) => VIVAS.includes(a.etapa);
  const pend = new Set((D().pendentes || []).map((x) => x.pedido_id));
  const f = { hoje: (a) => vivo(a) && diaDe(a.agendado) === h, abertas: vivo, pendentes: (a) => pend.has(a.pedido_id), certificado: (a) => a.etapa === 'concluido', vencendo: (a) => a.garantia_ate && a.garantia_ate >= h && a.garantia_ate <= maisDias(h, 30), garantia: (a) => a.garantia_ate && a.garantia_ate >= h }[A.f] || vivo;
  return [...ap, ...sem].filter(f).filter((a) => !A.texto || acha(A.texto, a.numero, a.titulo, a.cliente, a.cert?.codigo, ...(a.pragas || []))).sort((x, y) => (A.f === 'vencendo' ? (x.garantia_ate < y.garantia_ate ? -1 : 1) : vivo(x) ? ((x.agendado || '9') < (y.agendado || '9') ? -1 : 1) : 0));
}
const lista = {
  entra({ q }) { css(); ligaFila(); A.f = FILTROS.some(([k]) => k === q.get('f')) ? q.get('f') : 'abertas'; lerPainel().then(() => { if (location.hash.startsWith('#/aplicacoes') && !/[?&]ap=/.test(location.hash)) desenhar(true); }).catch((e) => toast(e.message, 'erro')); if (q.get('nova')) setTimeout(novaAplicacao, 0); },
  render() {
    const l = linhas(), nv = grava() && pode('vender'), ed = grava() && pode('mover'), pend = new Set((D().pendentes || []).map((x) => x.pedido_id));
    return `<header class="cab"><div><h1>Aplicações</h1><p>Ambientes, pragas, produtos e garantia de cada aplicação. Concluída, o certificado é emitido com código e o retorno entra sozinho.</p></div><div class="cab-dir">${nv ? `<button class="bt bt-pri" data-a="dNova">${ico('mais')}Nova aplicação</button>` : ''}</div></header>
    <nav class="abas dd-abas" aria-label="Filtrar aplicações">${FILTROS.map(([k, n]) => `<a href="#/aplicacoes?f=${k}" ${A.f === k ? 'aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
    <div class="filtros"><label class="so-leitor" for="db">Buscar</label><input id="db" type="search" data-dbusca placeholder="Número, cliente, praga ou código" value="${esc(A.texto)}"><span class="dica">${plural(l.length, 'aplicação', 'aplicações')}</span></div>
    ${!l.length ? `<div class="vazio"><p>${A.texto ? 'Nenhuma aplicação com essa busca.' : { hoje: 'Nenhuma aplicação marcada para hoje.', abertas: 'Nenhuma aplicação em aberto.', pendentes: 'Nenhum certificado pendente.', certificado: 'Nenhuma aplicação concluída ainda.', vencendo: 'Nenhuma garantia vence nos próximos 30 dias.', garantia: 'Nenhuma aplicação em garantia agora.' }[A.f]}</p>${nv && !A.texto && A.f !== 'certificado' ? '<button class="bt bt-pri" data-a="dNova">Marcar uma aplicação</button>' : ''}</div>`
    : `<div class="rola"><table class="tab dd-tab"><thead><tr><th>Nº</th><th>Data</th><th>Cliente e serviço</th><th>Pragas</th><th>Situação</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${l.slice(0, 300).map((a) => `<tr><td><a href="#/pedido/${a.pedido_id}">${a.numero}</a></td><td>${a.etapa === 'concluido' ? dataBR(a.concluido_em) : a.agendado ? `${dataCurta(a.agendado)} ${horaBR(a.agendado)}` : '—'}</td><td><b>${esc(a.cliente || 'Sem cliente')}</b><small>${esc(a.titulo)} · ${esc(nome1(a.responsavel))}</small></td><td>${a.sem ? '<span class="tarde">falta preencher</span>' : esc((a.pragas || []).join(', ')) || '—'}</td><td><span class="etq e-${a.etapa}">${a.etapa === 'concluido' ? 'Concluída' : ETAPAS[a.etapa]}</span>${a.cert ? `<small>certificado ${esc(a.cert.codigo)} · v${Number(a.cert.versao)}</small>` : pend.has(a.pedido_id) ? `<small class="tarde">certificado pendente${(D().pendentes.find((x) => x.pedido_id === a.pedido_id)?.falta || []).length ? '' : ': pronto para emitir'}</small>` : a.etapa === 'concluido' ? '<small class="tarde">certificado não emitido</small>' : ''}${a.garantia_ate ? `<small class="${a.garantia_ate <= maisDias(hoje(), 30) && a.garantia_ate >= hoje() ? 'tarde' : ''}">${a.garantia_ate < hoje() ? 'garantia venceu' : 'garantia até'} ${dataBR(a.garantia_ate)}</small>` : ''}</td>
      <td class="dd-ac">${a.etapa === 'concluido' ? (a.cert ? `<button class="bt bt-mini bt-pri" data-a="dVer" data-t="${esc(a.cert.token)}">Certificado</button>` : ed ? `<button class="bt bt-mini bt-pri" data-a="dEmite" data-id="${a.pedido_id}">Emitir certificado</button>` : '') : ed ? `<a class="bt bt-mini bt-pri" href="#/aplicacoes?ap=${a.pedido_id}">Aplicar</a>` : ''}${ed ? `<button class="link" data-a="dDados" data-id="${a.pedido_id}">${a.sem ? 'Preencher' : 'Dados'}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>${l.length > 300 ? '<p class="dica">Mostrando 300. Use a busca.</p>' : ''}`}`;
  },
  acoes: {
    dNova: () => novaAplicacao(), dVer: (b) => verCert(b.dataset.t),
    async dEmite(b) { const r = await emitir(b.dataset.id); verCert(r.token).catch(() => {}); },
    async dDados(b) { const id = b.dataset.id, l = await S.api.listar('aplicacoes', { eq: { pedido_id: id } }), x = linhas().find((a) => a.pedido_id === id) || { pedido_id: id }; editarAplicacao({ id, numero: x.numero }, l[0] || {}); },
  },
  digita(t) { if (t.matches('[data-dbusca]')) { A.texto = t.value; desenhar(true); const i = $('#db'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } },
};

// #/aplicacoes é a lista; #/aplicacoes?ap=<pedido> é a aplicação rápida do celular (mesma rota, para valer o mesmo acesso)
const qual = (arg) => (arg?.q?.get('ap') ? aplicar : lista);
const aplicacoes = {
  get editando() { return /[?&]ap=/.test(location.hash) && aplicar.editando; },
  entra: (arg) => qual(arg).entra(arg), render: (arg) => qual(arg).render(arg), depois: (t, arg) => qual(arg).depois?.(t, arg),
  acoes: { ...lista.acoes, ...aplicar.acoes }, envia: aplicar.envia, digita: (t) => lista.digita(t),
};

// ---------------------------------------------------------------- tela Rota do dia: os aplicadores, a ordem das visitas e o mapa
let RD = hoje();
const rota = {
  entra({ q }) { css(); RD = /^\d{4}-\d{2}-\d{2}$/.test(q.get('d') || '') ? q.get('d') : hoje(); },
  render() {
    const mexe = escritorio(), doDia = S.D.pedidos.filter((p) => p.tipo === 'servico' && p.etapa !== 'cancelado' && p.agendado && diaDe(p.agendado) === RD).sort((x, y) => (x.agendado < y.agendado ? -1 : 1));
    const tecs = S.ctx.equipe.filter((g) => g.cargo === 'tecnico' || doDia.some((p) => p.responsavel === g.id)), grupos = [...tecs.map((g) => [g.id, g.nome]), [null, 'Sem aplicador']].map(([id, nome]) => [id, nome, doDia.filter((p) => (p.responsavel || null) === id)]).filter(([id, , l]) => l.length || (id && S.ctx.cargo !== 'tecnico'));
    const end = (p) => p.endereco || por('clientes', p.cliente_id)?.endereco || '';
    return `<header class="cab"><div><h1>Rota do dia</h1><p>As visitas de cada aplicador na ordem do dia.${mexe ? ' Suba, desça ou passe uma visita para outro aplicador.' : ''}</p></div></header>
    ${topoRota6(RD)}<nav class="dd-dia" aria-label="Escolher o dia"><a class="bt" href="#/dedet-rota?d=${maisDias(RD, -1)}">${ico('voltar')}Dia anterior</a><b>${RD === hoje() ? 'Hoje' : dataBR(RD)}</b><a class="bt" href="#/dedet-rota?d=${maisDias(RD, 1)}">Próximo dia${ico('seta')}</a></nav>
    ${!doDia.length ? '<p class="vazio">Nenhuma visita marcada neste dia.</p>' : `<div class="dd-rota">${grupos.map(([id, nome, l]) => `<section class="bloco"><h2>${esc(nome)} <span>${plural(l.length, 'visita', 'visitas')}</span></h2>${grupoRota6(id, l, RD, mexe)}${l.length > 1 ? `<a class="link" href="${esc(`https://www.google.com/maps/dir/${l.map((p) => encodeURIComponent(end(p))).filter(Boolean).join('/')}`)}" target="_blank" rel="noopener">Ver a rota toda no mapa</a>` : ''}
      ${l.length ? `<ol class="dd-visitas">${l.map((p, i) => `<li class="e-${p.etapa}"><div><b>${horaBR(p.agendado)}</b> <a href="#/pedido/${p.id}">${esc(por('clientes', p.cliente_id)?.nome || p.titulo)}</a><small>${esc(p.titulo)} · ${p.etapa === 'concluido' ? 'concluída' : esc(ETAPAS[p.etapa].toLowerCase())}</small>${end(p) ? `<small>${esc(end(p))}</small>` : ''}${visitaRota6(p)}</div>
        <div class="dd-ac">${end(p) ? `<a class="bt bt-mini" href="${esc(mapa(end(p)))}" target="_blank" rel="noopener">${ico('local')}Mapa</a>` : ''}${p.responsavel === S.ctx.eu && VIVAS.includes(p.etapa) ? `<a class="bt bt-mini bt-pri" href="#/aplicacoes?ap=${p.id}">Aplicar</a>` : ''}${mexe && VIVAS.includes(p.etapa) ? `${i ? `<button class="bt-ico" data-a="rSobe" data-id="${p.id}" data-o="${l[i - 1].id}" aria-label="Subir ${esc(por('clientes', p.cliente_id)?.nome || '')}">▲</button>` : ''}${i < l.length - 1 ? `<button class="bt-ico" data-a="rSobe" data-id="${l[i + 1].id}" data-o="${p.id}" aria-label="Descer ${esc(por('clientes', p.cliente_id)?.nome || '')}">▼</button>` : ''}<label class="so-leitor" for="rp${p.id}">Passar para</label><select id="rp${p.id}" data-passa="${p.id}">${opPessoas(p.responsavel, 'Passar para…')}</select>` : ''}</div></li>`).join('')}</ol>` : '<p class="dica">Livre neste dia.</p>'}</section>`).join('')}</div>`}`;
  },
  acoes: {
    // troca o horário das duas visitas (a de cima passa para baixo)
    async rSobe(b) { const x = por('pedidos', b.dataset.id), y = por('pedidos', b.dataset.o); await S.api.rpc('remarcar', { p_pedido: x.id, p_quando: y.agendado, p_responsavel: x.responsavel }); await S.api.rpc('remarcar', { p_pedido: y.id, p_quando: x.agendado, p_responsavel: y.responsavel }); await carregar('pedidos'); desenhar(true); toast('Ordem trocada'); },
  },
  async muda(t) { if (!t.dataset.passa) return; const p = por('pedidos', t.dataset.passa), quem = t.value || null; if (quem === (p.responsavel || null)) return; await S.api.rpc('remarcar', { p_pedido: p.id, p_quando: p.agendado, p_responsavel: quem }).catch((e) => toast(e.message, 'erro')); await carregar('pedidos'); desenhar(true); toast(`Visita passada para ${nome1(quem)}`); },
};

// ---------------------------------------------------------------- tela Produtos e modelos (catálogo da empresa; aplicador só lê, sem preço)
const campo = (n, rot, v, extra = '') => `<label>${rot}<input name="${n}" value="${esc(v ?? '')}" ${extra}></label>`;
function editarProduto(p = {}) {
  const its = S.D.itens.filter((i) => i.tipo === 'produto' && (i.ativo || i.id === p.item_id));
  janela({ titulo: p.id ? `Produto ${p.nome}` : 'Novo produto', largo: true, botao: 'Salvar produto', corpo: `<p class="dica">Cadastre uma vez: na aplicação o aplicador só toca no nome e confirma a quantidade.</p>
    <div class="dois">${campo('nome', 'Nome comercial', p.nome, 'required maxlength="80"')}${campo('fabricante', 'Fabricante', p.fabricante, 'maxlength="80"')}${campo('registro', 'Registro MS/ANVISA', p.registro, 'maxlength="40" placeholder="Ex.: 3.0000.0000"')}${campo('principio', 'Princípio ativo', p.principio, 'maxlength="120"')}${campo('concentracao', 'Concentração', p.concentracao, 'maxlength="40" placeholder="Ex.: 25%"')}${campo('grupo', 'Grupo químico', p.grupo, 'maxlength="60" placeholder="Ex.: piretroide"')}</div>
    ${campo('antidoto', 'Antídoto e primeiros socorros', p.antidoto, 'maxlength="160" placeholder="Ex.: não há antídoto específico; tratamento sintomático"')}
    <div class="dois">${campo('diluicao', 'Diluição padrão', p.diluicao, 'maxlength="60" placeholder="Ex.: 20 ml por 10 L"')}${campo('reentrada', 'Reentrada (carência)', p.reentrada, 'maxlength="80" placeholder="Ex.: 4 horas"')}</div><p class="dica">Lote, validade e quantidade ficam na lista de lotes do produto, na tela de produtos.</p>
    <label>Cuidados<textarea name="cuidados" rows="2" maxlength="400">${esc(p.cuidados || '')}</textarea></label>
    <fieldset class="dd-lic"><legend>Baixa no estoque</legend><p class="dica">Compra numa unidade e usa em outra? Ex.: compra frasco de 1 L e usa em ml: 1 frasco = 1000 ml.</p><div class="dois"><label>Produto do estoque<select name="item_id"><option value="">Não baixar do estoque</option>${its.map((i) => `<option value="${i.id}" ${i.id === p.item_id ? 'selected' : ''}>${esc(i.nome)} (${esc(i.unidade)})</option>`).join('')}</select></label>${campo('un_uso', 'Unidade usada na aplicação', p.un_uso || 'ml', 'maxlength="10" list="dd-un" required')}<datalist id="dd-un">${['ml', 'g', 'L', 'kg', 'un', 'bloco', 'placa'].map((u) => `<option value="${u}">`).join('')}</datalist>${campo('fator', 'Quanto cabe em 1 do estoque', p.fator ? String(Number(p.fator)).replace('.', ',') : '1000', 'inputmode="decimal" required')}</div></fieldset>`,
    async envia(d) { await S.api.rpc('dedet_produto', { p_espaco: S.espaco, p: { ...d, id: p.id || null, ativo: p.ativo ?? true, lote: p.lote ?? null, validade: p.validade ?? null } }); await lerPainel(); desenhar(true); toast(p.id ? 'Produto salvo' : 'Produto salvo. Agora cadastre o lote dele.'); } });
}
function editarLote(pid, l = {}) {
  const c = produto(pid); if (!c) return;
  janela({ titulo: l.id ? `Lote ${l.lote}` : `Novo lote de ${c.nome}`, botao: 'Salvar lote', corpo: `<div class="dois">${campo('lote', 'Número do lote', l.lote, 'required maxlength="40"')}${campo('validade', 'Validade', l.validade, 'type="date" required')}</div>
    <label>Quantidade que entrou (${esc(c.un_uso)})<input name="qtd" inputmode="decimal" maxlength="14" value="${l.qtd != null ? esc(String(Number(l.qtd)).replace('.', ',')) : ''}" placeholder="Ex.: 1000"></label><p class="dica">O que o aplicador usa sai deste lote quando a aplicação é concluída.${l.saldo != null ? ` Hoje restam ${esc(String(Number(l.saldo)).replace('.', ','))} ${esc(c.un_uso)}.` : ''}</p>
    ${l.id ? `<label class="caixinha"><input type="checkbox" name="fora" ${l.ativo ? '' : 'checked'}><span>Lote acabou ou saiu de uso</span></label>` : ''}`,
  async envia(d) { await S.api.rpc('dedet_lote', { p_espaco: S.espaco, p: { id: l.id || null, produto_id: pid, lote: d.lote, validade: d.validade, qtd: d.qtd, ativo: !d.fora } }); await lerPainel(); desenhar(true); toast('Lote salvo'); } });
}
// garantia por praga: prazo e o que não cobre
function editarGarantia(g = {}) {
  const ja = new Set(D().garantias.map((x) => x.praga)), op = [...new Set([...PRAGAS, ...(g.praga ? [g.praga] : [])])].filter((x) => x === g.praga || !ja.has(x));
  janela({ titulo: g.praga ? `Garantia para ${g.praga}` : 'Garantia de uma praga', botao: 'Salvar garantia', corpo: `<div class="dois"><label>Praga<select name="praga" required ${g.praga ? 'disabled' : ''}>${op.map((x) => `<option ${x === g.praga ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>${campo('dias', 'Garantia (dias)', g.dias, 'type="number" min="0" max="730" required list="dd-gar"')}<datalist id="dd-gar">${[30, 60, 90, 180, 365].map((n) => `<option value="${n}">`).join('')}</datalist></div>
    <label>O que a garantia não cobre<textarea name="exclusoes" rows="3" maxlength="600" placeholder="Ex.: madeira nova que entrar depois do tratamento">${esc(g.exclusoes || '')}</textarea></label><p class="dica">Vai no certificado de toda aplicação contra essa praga. Ex.: cupim 365 dias (12 meses), barata 90 dias (3 meses).</p>
    ${g.praga ? '<label class="caixinha"><input type="checkbox" name="tirar"><span>Tirar esta praga da tabela</span></label>' : ''}`,
  async envia(d) { await S.api.rpc('dedet_garantia', { p_espaco: S.espaco, p: { praga: g.praga || d.praga, dias: d.dias, exclusoes: d.exclusoes, tirar: !!d.tirar } }); await lerPainel(); desenhar(true); toast(d.tirar ? 'Praga tirada da tabela' : 'Garantia salva'); } });
}
function editarModelo(m = {}) {
  css(); const ps = D().produtos.filter((p) => p.ativo || (m.produtos || []).some((x) => x.produto_id === p.id)), usa = new Map((m.produtos || []).map((x) => [x.produto_id, x.uso]));
  const j = janela({ titulo: m.id ? `Modelo ${m.nome}` : 'Novo modelo de aplicação', largo: true, botao: 'Salvar modelo', corpo: `<div class="dois">${campo('nome', 'Nome do modelo', m.nome, 'required maxlength="80" placeholder="Ex.: Restaurante mensal"')}<label>Tipo do local<select name="local_tipo"><option value="">Qualquer</option>${tiposLocal().map((t) => `<option ${t === m.local_tipo ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>
    <div data-ddf="modelo">${blocoAmb(m.ambientes || [])}${camposPragas(m.pragas || [])}</div>
    <fieldset class="dd-pragas"><legend>Produtos e quantidade de costume</legend>${ps.length ? `<div class="dd-mprod">${ps.map((p) => `<label class="caixinha"><input type="checkbox" name="mp" value="${esc(p.id)}" ${usa.has(p.id) ? 'checked' : ''}><span>${esc(p.nome)}</span></label><label class="dd-q"><span class="so-leitor">Quantidade de ${esc(p.nome)}</span><input data-mq="${esc(p.id)}" inputmode="decimal" value="${esc(usa.get(p.id) ?? '')}" placeholder="0"><i>${esc(p.un_uso)}</i></label>`).join('')}</div>` : '<p class="dica">Cadastre os produtos primeiro.</p>'}</fieldset>
    <div class="dois">${campo('garantia_dias', 'Garantia (dias)', m.garantia_dias, 'type="number" min="0" max="730"')}${campo('retorno_dias', 'Retorno preventivo (dias)', m.retorno_dias, 'type="number" min="0" max="730"')}</div>
    <label>Método geral<input name="metodo_m" list="dd-metodos-m" maxlength="200" value="${esc(m.metodo || '')}"><datalist id="dd-metodos-m">${METODOS.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
    <label>Cuidados depois da aplicação<textarea name="cuidados" rows="2" maxlength="600">${esc(m.cuidados || '')}</textarea></label>${m.sugeridos?.length ? `<p class="dica">Sugere (princípio ativo): ${esc(m.sugeridos.join('; '))}. Marque acima os seus produtos com esse princípio.</p>` : ''}`,
  async envia(d, f) {
    const x = lerForm(f), produtos = [...f.querySelectorAll('[name=mp]:checked')].map((i) => ({ produto_id: i.value, uso: f.querySelector(`[data-mq="${CSS.escape(i.value)}"]`).value }));
    await S.api.rpc('dedet_modelo', { p_espaco: S.espaco, p: { id: m.id || null, nome: d.nome, local_tipo: d.local_tipo, ambientes: x.ambientes, pragas: x.pragas, produtos, metodo: d.metodo_m, garantia_dias: d.garantia_dias, retorno_dias: d.retorno_dias, cuidados: d.cuidados, ativo: m.ativo ?? true } });
    await lerPainel(); desenhar(true); toast('Modelo salvo');
  } });
  ligaForm(j.d);
}
const lotesTd = (p, ed, h) => { const ls = D().lotes.filter((l) => l.produto_id === p.id), av = Number(D().aviso_dias) || 30;
  return `${ls.length ? `<ul class="dd-ltl">${ls.map((l) => `<li class="${l.ativo ? '' : 'nada'}">${ed ? `<button class="link" data-a="cEdL" data-id="${esc(l.id)}">${esc(l.lote)}</button>` : `<b>${esc(l.lote)}</b>`}<small class="${l.ativo && l.validade && l.validade <= maisDias(h, av) ? 'tarde' : ''}">${l.validade ? (l.validade <= maisDias(h, av) ? venceTxt(l.validade) : `até ${dataBR(l.validade)}`) : 'sem validade'}${l.saldo != null ? ` · resta ${esc(String(Number(l.saldo)).replace('.', ','))} ${esc(p.un_uso)}` : ''}${l.ativo ? '' : ' · fora de uso'}</small></li>`).join('')}</ul>` : '<small class="tarde">nenhum lote</small>'}${ed ? `<button class="link" data-a="cNovoL" data-id="${esc(p.id)}">${ico('mais')}Lote</button>` : ''}`; };
const venceTxt = (v) => { const d = Math.round((new Date(v + 'T12:00:00') - new Date(hoje() + 'T12:00:00')) / 864e5); return d < 0 ? `venceu há ${plural(-d, 'dia', 'dias')}` : d === 0 ? 'vence hoje' : `vence em ${plural(d, 'dia', 'dias')}`; };
const catalogo = {
  entra() { css(); lerPainel().then(() => { if (location.hash.startsWith('#/dedet-produtos')) desenhar(true); }).catch((e) => toast(e.message, 'erro')); },
  render() {
    const ed = cadastra(), ps = D().produtos, ms = D().modelos, h = hoje();
    return `<header class="cab"><div><h1>Produtos e modelos</h1><p>Os produtos da empresa com registro, lotes, grupo químico e antídoto. O aplicador escolhe em botões o produto e o lote e só confirma a quantidade.</p></div><div class="cab-dir">${ed ? `<button class="bt bt-pri" data-a="cNovoP">${ico('mais')}Novo produto</button><button class="bt" data-a="cNovoM">${ico('mais')}Novo modelo</button>` : ''}</div></header>
    ${blocoLevar()}${avisosDedet({ soVenc: true })}
    <h2 class="pf-tit">Produtos</h2>${!ps.length ? '<p class="vazio">Nenhum produto cadastrado ainda.</p>' : `<div class="rola"><table class="tab dd-tab"><thead><tr><th>Produto</th><th>Princípio ativo e grupo</th><th>Registro</th><th>Lotes</th><th>Diluição e reentrada</th><th>Estoque</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${ps.map((p) => { const it = p.item_id && por('itens', p.item_id); return `<tr class="${p.ativo ? '' : 'nada'}"><td><b>${esc(p.nome)}</b><small>${esc(p.fabricante || '')}${p.ativo ? '' : ' · fora de uso'}</small></td><td>${esc([p.principio, p.concentracao].filter(Boolean).join(' '))}<small>${esc(p.grupo || '')}${p.antidoto ? ` · antídoto: ${esc(p.antidoto)}` : ''}</small></td><td>${esc(p.registro || '—')}${docsTd6(p, ed)}</td><td>${lotesTd(p, ed, h)}${minimoTd(p, ed)}</td><td>${esc(p.diluicao || 'pronto para uso')}<small>${esc(p.reentrada ? `reentrada ${p.reentrada}` : '')}</small></td><td>${it ? `${esc(it.nome)}<small>1 ${esc(it.unidade)} = ${esc(String(Number(p.fator)).replace('.', ','))} ${esc(p.un_uso)}</small>` : '<small>não baixa</small>'}</td><td class="dd-ac">${ed ? `<button class="link" data-a="cEdP" data-id="${esc(p.id)}">Mudar</button><button class="link" data-a="cAtivo" data-id="${esc(p.id)}">${p.ativo ? 'Tirar de uso' : 'Voltar a usar'}</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`}
    <h2 class="pf-tit">Garantia por praga</h2><p class="dica">Prazo e exclusões de cada praga. Vão no certificado e viram a garantia padrão da aplicação.</p>${ed ? '<button class="bt" data-a="cNovaG">' + ico('mais') + 'Garantia de uma praga</button>' : ''}
    ${!D().garantias.length ? '<p class="vazio">Nenhuma praga com garantia própria. Vale a garantia da aplicação.</p>' : `<div class="rola"><table class="tab dd-tab"><thead><tr><th>Praga</th><th>Garantia</th><th>Não cobre</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${D().garantias.map((g) => `<tr><td><b>${esc(g.praga)}</b></td><td>${g.dias >= 360 && g.dias % 365 === 0 ? `${g.dias / 365 * 12} meses` : g.dias % 30 === 0 && g.dias ? `${g.dias / 30} ${g.dias === 30 ? 'mês' : 'meses'}` : ''}<small>${plural(g.dias, 'dia', 'dias')}</small></td><td><small>${esc(g.exclusoes || '—')}</small></td><td class="dd-ac">${ed ? `<button class="link" data-a="cEdG" data-p="${esc(g.praga)}">Mudar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`}
    <h2 class="pf-tit">Modelos de aplicação</h2><p class="dica">Por praga e por ambiente. Na aplicação, escolher o modelo já preenche ambientes, pragas e métodos. Os prontos sugerem o princípio ativo, sem marca: você escolhe o seu produto.</p>${ed ? '<button class="bt" data-a="cProntos">Pôr os modelos prontos que faltam</button>' : ''}${!ms.length ? '<p class="vazio">Nenhum modelo ainda. Ex.: “Restaurante mensal”.</p>' : `<ul class="dd-modelos">${ms.map((m) => `<li class="bloco"><h3>${esc(m.nome)}${m.pronto ? '<span class="etq">pronto</span>' : ''}${m.local_tipo ? `<small>${esc(m.local_tipo)}</small>` : ''}</h3><p>${esc((m.ambientes || []).map((a) => a.metodo ? `${a.nome} (${a.metodo})` : a.nome).join(', ')) || 'Sem ambientes'}</p><p class="dica">${esc((m.pragas || []).join(', '))}${m.produtos?.length ? ` · ${esc(m.produtos.map((x) => { const p = produto(x.produto_id); return p ? `${p.nome}${x.uso != null ? ` ${String(x.uso).replace('.', ',')} ${p.un_uso}` : ''}` : ''; }).filter(Boolean).join(', '))}` : ''}${m.retorno_dias != null ? ` · retorno a cada ${m.retorno_dias} dias` : ''}</p>${m.sugeridos?.length ? `<p class="dica">Sugere: ${esc(m.sugeridos.join('; '))}</p>` : ''}${ed ? `<button class="link" data-a="cEdM" data-id="${esc(m.id)}">Mudar</button><button class="link" data-a="cCopiaM" data-id="${esc(m.id)}">Fazer um meu a partir deste</button>` : ''}</li>`).join('')}</ul>`}`;
  },
  acoes: {
    ...acoesLevar, cNovoP: () => editarProduto(), cNovoM: () => editarModelo(), cEdP: (b) => editarProduto(produto(b.dataset.id)), cEdM: (b) => editarModelo(D().modelos.find((m) => m.id === b.dataset.id)),
    cCopiaM: (b) => { const m = D().modelos.find((x) => x.id === b.dataset.id); editarModelo({ ...m, id: null, pronto: false, nome: `${m.nome} (meu)`.slice(0, 80) }); },
    cNovoL: (b) => editarLote(b.dataset.id), cEdL: (b) => { const l = D().lotes.find((x) => x.id === b.dataset.id); editarLote(l.produto_id, l); },
    cMin: (b) => editarMinimo(produto(b.dataset.id), async () => { await lerPainel(); desenhar(true); }),
    cNovaG: () => editarGarantia(), cEdG: (b) => editarGarantia(D().garantias.find((g) => g.praga === b.dataset.p)),
    async cProntos() { const n = await S.api.rpc('dedet_prontos', { p_espaco: S.espaco }); await lerPainel(); desenhar(true); toast(n ? `${plural(n, 'modelo pronto entrou', 'modelos prontos entraram')}` : 'Os modelos prontos já estão todos aqui'); },
    async cAtivo(b) { const p = produto(b.dataset.id); await S.api.rpc('dedet_produto', { p_espaco: S.espaco, p: { ...p, ativo: !p.ativo } }); await lerPainel(); desenhar(true); toast(p.ativo ? 'Produto tirado de uso' : 'Produto de volta'); },
  },
};

// ---------------------------------------------------------------- avisos no início: licença, documento do RT e validade de produto
// no início do dono (perfil.js) também: certificados pendentes e retornos atrasados sem nenhum contato. soVenc: só os vencimentos (tela de produtos)
export function avisosDedet({ soVenc = false } = {}) {
  const l = D().alertas || [], h = hoje(), pe = soVenc || !vertudo() ? [] : D().pendentes || [], sc = soVenc || !vertudo() ? [] : D().retornos.filter((r) => aberto(r) && r.data < h && !Number(r.tentativas));
  const cp = soVenc || vertudo() ? avisoComprar() : '';
  const x6 = soVenc ? '' : venc7() + avisos6(); // parte 6: EPI, habilitação, certificados para mandar, alertas de pontos, reclamações, lotes abertos
  if (!l.length && !pe.length && !sc.length) return cp + x6; css();
  return `${cp}${l.length ? `<section class="bloco-p dd-alertas" aria-label="Vencimentos"><h2>Vencimentos nos próximos ${Number(D().aviso_dias) || 30} dias</h2><ul>${l.map((x) => `<li class="${x.validade < h ? 'venceu' : ''}"><a href="${x.tipo === 'produto' ? '#/dedet-produtos' : '#/ajustes?aba=empresa'}"><b>${esc(x.nome)}</b><span>${venceTxt(x.validade)} (${dataBR(x.validade)})</span></a></li>`).join('')}</ul></section>` : ''}
  ${pe.length ? `<section class="bloco-p dd-alertas dd-pendl" aria-label="Certificados pendentes"><h2>Certificados pendentes (${pe.length})</h2><ul>${pe.slice(0, 5).map((x) => `<li class="${x.falta?.length ? 'venceu' : ''}"><a href="#/pedido/${esc(x.pedido_id)}"><b>Nº ${esc(x.numero)} · ${esc(x.cliente || x.titulo)}</b><span>${x.falta?.length ? esc(resumoFalta(x.falta)) : 'Nada falta: emita com um toque'}${horasParado(x) != null ? ` · ${esc(parado(x))}` : ''}</span></a></li>`).join('')}</ul>${pe.length > 5 ? `<a class="link" href="#/aplicacoes?f=pendentes">Ver os ${pe.length}</a>` : ''}</section>` : ''}
  ${sc.length ? `<section class="bloco-p dd-alertas" aria-label="Retornos vencidos sem contato"><h2>Retornos vencidos sem nenhum contato (${sc.length})</h2><ul>${sc.slice(0, 5).map((r) => `<li class="venceu"><a href="#/dedet-retornos?f=semcontato"><b>${esc(r.cliente || r.titulo)}</b><span>era ${dataBR(r.data)} (${em(r.data)}) · ${esc(TIPOS[r.tipo] || '')}</span></a></li>`).join('')}</ul></section>` : ''}${x6}`;
}

// ---------------------------------------------------------------- tela Retornos
const RF = [['vencidos', 'Vencidos'], ['semcontato', 'Vencidos sem contato'], ['vencendo', 'Vencendo em 15 dias'], ['abertos', 'Todos em aberto'], ['feitos', 'Agendados, feitos e recusados']];
const TIPOS = { garantia: 'Garantia (sem custo)', preventivo: 'Preventivo do contrato', cobrado: 'Visita cobrada' };
const SIT = { aberto: 'Em aberto', avisado: 'Cliente avisado', sem_resposta: 'Não respondeu', recusou: 'Recusou', agendado: 'Agendado', feito: 'Feito', cancelado: 'Não vai fazer' };
const RES = { sem_resposta: 'Não respondeu', recusou: 'Recusou', pediu_depois: 'Pediu outra data', agendado: 'Agendou', falou: 'Falou, vai pensar' };
const CANAIS = { whatsapp: 'WhatsApp', telefone: 'Telefone', email: 'E-mail', visita: 'Visita', outro: 'Outro' };
const aberto = (r) => ['aberto', 'avisado', 'sem_resposta'].includes(r.situacao);
let RT = { f: 'vencendo' };
function avisar(r) {
  if (!r.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
  zap(r.telefone, textoRetorno({ cliente: r.cliente, empresa: S.cfg.nome, pragas: (r.pragas || []).join(', '), data: r.data, ultima: r.concluido_em }));
  if (grava()) S.api.rpc('dedet_contato', { p_retorno: r.id, p: { canal: 'whatsapp', resultado: 'falou', obs: 'Lembrete mandado pelo WhatsApp' } }).then(() => lerPainel()).then(() => desenhar(true)).catch(() => {});
}
function anotar(r) {
  janela({ titulo: `Contato com ${r.cliente || 'o cliente'}`, botao: 'Anotar contato', corpo: `<p class="dica">${r.tentativas ? `${plural(r.tentativas, 'tentativa anotada', 'tentativas anotadas')}. ` : ''}Data e hora entram sozinhas.</p>
    <label>Como foi<select name="canal">${Object.entries(CANAIS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
    <fieldset class="dd-res"><legend>Resultado</legend>${Object.entries(RES).filter(([k]) => k !== 'agendado').map(([k, n], i) => `<label class="caixinha"><input type="radio" name="resultado" value="${k}" ${i ? '' : 'checked'} required><span>${n}</span></label>`).join('')}</fieldset>
    <label>Nova data (se pediu outra)<input type="date" name="data" min="${hoje()}"></label><label>Anotação<input name="obs" maxlength="300" placeholder="Ex.: pediu para ligar depois das 15h"></label>`,
  async envia(d) { await S.api.rpc('dedet_contato', { p_retorno: r.id, p: d }); await lerPainel(); desenhar(true); toast('Contato anotado'); } });
}
function mudarData(r) { janela({ titulo: 'Reagendar o retorno', botao: 'Mudar a data', corpo: `<label>Nova data<input type="date" name="data" required value="${r.data}"></label>`, async envia(d) { await S.api.rpc('dedet_retorno', { p_retorno: r.id, p_situacao: r.situacao, p_data: d.data }); await lerPainel(); desenhar(true); toast(`Retorno para ${dataBR(d.data)}`); } }); }
function intervalo(r) {
  const dc = doCliente(r.cliente_id) || {};
  janela({ titulo: `Combinado com ${r.cliente || 'o cliente'}`, botao: 'Salvar', corpo: `<p class="dica">Vale para as próximas aplicações deste cliente. Em branco: o do contrato, ou 90 dias.</p><div class="dois">${campo('retorno_dias', 'Retorno preventivo a cada (dias)', dc.retorno_dias, 'type="number" min="0" max="730" list="dd-ret2"')}<datalist id="dd-ret2">${[15, 30, 60, 90, 180].map((n) => `<option value="${n}">`).join('')}</datalist>${campo('garantia_dias', 'Garantia (dias)', dc.garantia_dias, 'type="number" min="0" max="730"')}</div>
    <label>Modelo de aplicação<select name="modelo_id"><option value="">Nenhum</option>${D().modelos.map((m) => `<option value="${esc(m.id)}" ${m.id === dc.modelo_id ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></label>`,
  async envia(d) { await S.api.rpc('dedet_cliente', { p_cliente: r.cliente_id, p: d }); await lerPainel(); desenhar(true); toast('Combinado do cliente salvo'); } });
}
async function agendar(r) {
  const orig = (await S.api.listar('aplicacoes', { eq: { pedido_id: r.pedido_id } }))[0] || {}, ap = D().aplicacoes.find((a) => a.pedido_id === r.pedido_id);
  janela({ titulo: `Agendar o retorno de ${r.cliente || 'cliente'}`, botao: 'Agendar retorno', corpo: `<p>Última aplicação: ${esc(r.titulo)}, ${dataBR(r.concluido_em)}${r.pragas?.length ? `, contra ${esc(r.pragas.join(', ').toLowerCase())}` : ''}.</p>
    <div class="dois"><label>Dia<input type="date" name="dia" required value="${r.data < hoje() ? maisDias(hoje(), 1) : r.data}" data-diadoc></label><label>Hora<input type="time" name="hora" value="08:00"></label></div><label>Aplicador<select name="responsavel">${opPessoas(ap?.responsavel)}</select></label>
    <label>Tipo do retorno<select name="tipo">${Object.entries(TIPOS).map(([k, n]) => `<option value="${k}" ${k === r.tipo ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <p class="dica">Garantia e preventivo do contrato entram sem valor. Visita cobrada leva os mesmos serviços da última aplicação, com o preço. Entra na agenda com os mesmos ambientes, pragas e produtos.</p>`, aoAbrir: (d0) => avisoDia(d0),
  async envia(d) {
    if (!(await confereDia(d.dia))) return false;
    const tp = TIPOS[d.tipo] ? d.tipo : 'cobrado', its = tp === 'cobrado' ? (await S.api.listar('pedido_itens', { eq: { pedido_id: r.pedido_id }, ordem: [['ordem']] }).catch(() => [])).map((x) => ({ item_id: x.item_id, descricao: x.descricao, qtd: Number(x.qtd), preco: Number(x.preco) })) : [];
    if (tp !== r.tipo) await S.api.rpc('dedet_retorno_tipo', { p_retorno: r.id, p_tipo: tp });
    const id = await S.api.rpc('salvar_pedido', { p_espaco: S.espaco, p: { titulo: `${{ garantia: 'Retorno em garantia (sem custo)', preventivo: 'Retorno preventivo', cobrado: 'Retorno' }[tp]}: ${r.titulo}`.slice(0, 160), tipo: 'servico', etapa: 'fila', cliente_id: r.cliente_id, responsavel: d.responsavel || null, agendado: new Date(`${d.dia}T${d.hora || '08:00'}:00`).toISOString(), duracao: 60, garantia_dias: orig.garantia_dias ?? 90, endereco: ap?.endereco || null, itens: its } });
    await S.api.rpc('dedet_salvar', { p_pedido: id, p: { pragas: orig.pragas || r.pragas || [], ambientes: orig.ambientes || [], produtos: (orig.produtos || []).map(({ produto_id, nome, ativo, registro, diluicao }) => (produto_id ? { produto_id } : { nome, ativo, registro, diluicao })), metodo: orig.metodo, area: orig.area, local_tipo: orig.local_tipo, modelo_id: orig.modelo_id, garantia_dias: orig.garantia_dias ?? 90, retorno_dias: orig.retorno_dias ?? r.retorno_dias ?? 90 } });
    await S.api.rpc('dedet_retorno', { p_retorno: r.id, p_situacao: 'agendado', p_pedido: id }); await depoisDeGravar(); toast(`Retorno agendado para ${dataBR(d.dia)}`);
  } });
}
const retornosT = {
  async muda(t) { if (!t.dataset.rtipo) return; try { await S.api.rpc('dedet_retorno_tipo', { p_retorno: t.dataset.rtipo, p_tipo: t.value }); await lerPainel(); desenhar(true); toast(`Retorno: ${TIPOS[t.value].toLowerCase()}`); } catch (e) { toast(e.message, 'erro'); } },
  entra({ q }) { css(); RT.f = RF.some(([k]) => k === q.get('f')) ? q.get('f') : 'vencendo'; lerPainel().then(() => { if (location.hash.startsWith('#/dedet-retornos')) desenhar(true); }).catch((e) => toast(e.message, 'erro')); },
  render() {
    const cab = `<header class="cab"><div><h1>Retornos</h1><p>Cada aplicação concluída já deixa o retorno preventivo marcado, no intervalo combinado com o cliente. Aqui ficam o que venceu, o que está vencendo e cada tentativa de contato.</p></div></header>`;
    if (!vertudo()) return `${cab}<p class="vazio">A lista de retornos é de quem atende os clientes. As aplicações marcadas para você aparecem na Agenda e na Rota do dia.</p>`;
    const h = hoje(), todos = D().retornos, l = todos.filter({ vencidos: (r) => aberto(r) && r.data < h, semcontato: (r) => aberto(r) && r.data < h && !Number(r.tentativas), vencendo: (r) => aberto(r) && r.data <= maisDias(h, 15), abertos: aberto, feitos: (r) => !aberto(r) }[RT.f]);
    const atras = todos.filter((r) => aberto(r) && r.data < h).length, semc = todos.filter((r) => aberto(r) && r.data < h && !Number(r.tentativas)).length, ed = grava();
    return `${cab}<div class="tres-n"><div><b class="${atras ? 'deve' : ''}">${atras}</b><span>${atras === 1 ? 'retorno vencido' : 'retornos vencidos'}</span></div><div><b>${todos.filter((r) => aberto(r) && r.data >= h && r.data <= maisDias(h, 15)).length}</b><span>vencem em 15 dias</span></div><div><b class="${semc ? 'deve' : ''}">${semc}</b><span>vencidos sem nenhum contato</span></div><div><b>${todos.filter((r) => r.situacao === 'sem_resposta').length}</b><span>clientes sem resposta</span></div></div>
    <nav class="abas dd-abas" aria-label="Filtrar retornos">${RF.map(([k, n]) => `<a href="#/dedet-retornos?f=${k}" ${RT.f === k ? 'aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
    ${!l.length ? `<p class="vazio">${{ vencidos: 'Nenhum retorno vencido.', semcontato: 'Todo retorno vencido já teve pelo menos um contato.', vencendo: 'Nenhum retorno vence nos próximos 15 dias.', abertos: 'Nenhum retorno em aberto.', feitos: 'Nada agendado, feito ou recusado ainda.' }[RT.f]}</p>`
    : `<div class="rola"><table class="tab dd-tab"><thead><tr><th>Retorno</th><th>Cliente</th><th>Última aplicação</th><th>Contatos</th><th>Situação</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${l.map((r) => { const u = r.contatos?.[0]; return `<tr><td><b class="${r.data < h && aberto(r) ? 'tarde' : ''}">${dataBR(r.data)}</b><small>${aberto(r) ? em(r.data) : ''}</small><small>${r.intervalo != null ? `a cada ${r.intervalo} dias (do cliente)` : r.retorno_dias ? `a cada ${r.retorno_dias} dias` : ''}</small></td><td><b>${esc(r.cliente || 'Sem cliente')}</b><small>${esc(r.telefone || 'sem WhatsApp')}</small></td><td><a href="#/pedido/${r.pedido_id}">${r.numero} ${esc(r.titulo)}</a><small>concluída em ${dataBR(r.concluido_em)}</small><small>${esc((r.pragas || []).join(', '))}</small></td>
      <td>${r.tentativas ? `<b>${plural(r.tentativas, 'tentativa', 'tentativas')}</b><small>Última: ${dataCurta(u.quando)} ${horaBR(u.quando)}, ${esc(CANAIS[u.canal] || u.canal)}, ${esc((RES[u.resultado] || u.resultado).toLowerCase())}${u.obs ? `: ${esc(u.obs)}` : ''}</small>` : '<small>nenhuma ainda</small>'}</td>
      <td><span class="etq dd-s-${r.situacao}">${SIT[r.situacao]}</span>${ed ? `<label class="so-leitor" for="rt${r.id}">Tipo do retorno</label><select id="rt${r.id}" class="dd-rtipo" data-rtipo="${r.id}">${Object.entries(TIPOS).map(([k, n]) => `<option value="${k}" ${k === r.tipo ? 'selected' : ''}>${n}</option>`).join('')}</select>` : `<small>${esc(TIPOS[r.tipo] || '')}</small>`}${r.novo_pedido ? `<small><a href="#/pedido/${r.novo_pedido}">ver o retorno</a></small>` : ''}</td>
      <td class="dd-ac">${aberto(r) ? `${r.telefone && pode('vender') ? `<button class="bt bt-mini" data-a="rZap" data-id="${r.id}">${ico('zap')}Lembrar o cliente</button>` : ''}${ed && pode('vender') ? `<button class="bt bt-mini bt-pri" data-a="rAgenda" data-id="${r.id}">Agendar</button>` : ''}${ed ? `<button class="link" data-a="rContato" data-id="${r.id}">Anotar contato</button><button class="link" data-a="rData" data-id="${r.id}">Mudar a data</button><button class="link" data-a="rSit" data-s="feito" data-id="${r.id}">Já foi feito</button><button class="link perigo" data-a="rSit" data-s="recusou" data-id="${r.id}">Recusou</button>` : ''}` : ed && r.situacao !== 'agendado' ? `<button class="link" data-a="rSit" data-s="aberto" data-id="${r.id}">Voltar para em aberto</button>` : ''}${ed && r.cliente_id && cadastra() ? `<button class="link" data-a="rInt" data-id="${r.id}">Intervalo do cliente</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`}`;
  },
  acoes: {
    rZap(b) { avisar(D().retornos.find((r) => r.id === b.dataset.id)); },
    rAgenda(b) { return agendar(D().retornos.find((r) => r.id === b.dataset.id)); },
    rContato(b) { anotar(D().retornos.find((r) => r.id === b.dataset.id)); },
    rData(b) { mudarData(D().retornos.find((r) => r.id === b.dataset.id)); },
    rInt(b) { intervalo(D().retornos.find((r) => r.id === b.dataset.id)); },
    async rSit(b) { await S.api.rpc('dedet_retorno', { p_retorno: b.dataset.id, p_situacao: b.dataset.s }); await lerPainel(); desenhar(true); toast({ feito: 'Retorno marcado como feito', recusou: 'Anotado: o cliente recusou', aberto: 'Retorno de volta em aberto' }[b.dataset.s]); },
  },
};

// ---------------------------------------------------------------- Administração, Empresa: licença, RT, CEATOX e garantia (t-ajustes.js)
export function camposLicenca(c) {
  if (ramo() !== 'dedetizacao' && !c.licenca_sanitaria && !c.resp_tecnico) return '';
  return `<fieldset class="dd-lic"><legend>Para o certificado de dedetização</legend><div class="dois"><label>Licença sanitária (nº)<input name="licenca_sanitaria" maxlength="80" value="${esc(c.licenca_sanitaria || '')}"></label><label>Licença vale até<input type="date" name="licenca_validade" value="${esc(c.licenca_validade || '')}"></label></div><div class="dois"><label>Responsável técnico<input name="resp_tecnico" maxlength="120" value="${esc(c.resp_tecnico || '')}"></label><label>Registro no conselho<input name="resp_registro" maxlength="80" value="${esc(c.resp_registro || '')}" placeholder="Ex.: CRQ, CRBio ou CREA e o número"></label></div>
    <div class="dois"><label>Licença ambiental (nº)<input name="licenca_ambiental" maxlength="80" value="${esc(c.licenca_ambiental || '')}"></label><label>Licença ambiental vale até<input type="date" name="licenca_ambiental_validade" value="${esc(c.licenca_ambiental_validade || '')}"></label></div><label>Razão social, se for diferente do nome da empresa<input name="razao_social" maxlength="160" value="${esc(c.razao_social || '')}"></label><p class="dica">A Anvisa pede as duas licenças no certificado e no cartaz do prédio (RDC 622/2022, artigos 19 e 20).</p>
    <div class="dois"><label>Documento do RT (ART, TRT ou certidão)<input name="rt_documento" maxlength="80" value="${esc(c.rt_documento || '')}"></label><label>Documento do RT vale até<input type="date" name="rt_validade" value="${esc(c.rt_validade || '')}"></label></div>
    <div class="dois"><label>CPF ou CNPJ da empresa<input name="documento" maxlength="24" value="${esc(c.documento || '')}"></label><label>CEATOX da região (telefone)<input name="ceatox" maxlength="60" value="${esc(c.ceatox || '')}" placeholder="Vai no certificado junto do 0800 722 6001"></label></div>
    <label>Condições e exclusões da garantia<textarea name="garantia_texto" rows="3" maxlength="1200" placeholder="${esc(GARANTIA_PADRAO)}">${esc(c.garantia_texto || '')}</textarea></label><label>Avisar quantos dias antes de vencer<input type="number" name="dd_aviso_dias" min="1" max="180" inputmode="numeric" value="${esc(c.dd_aviso_dias ?? 30)}"></label><p class="dica">Vale para a licença, o documento do RT e os lotes dos produtos. O aviso aparece no início.</p>
    <label class="caixinha"><input type="checkbox" name="dd_exige_rt" ${c.dd_exige_rt ? 'checked' : ''}><span>Exigir que o responsável técnico confira (botão “RT conferiu”) antes de emitir o certificado</span></label>
    <label class="caixinha"><input type="checkbox" name="dd_aplicador_valor" ${c.dd_aplicador_valor ? 'checked' : ''}><span>Aplicador pode ver o valor do serviço que ele atende (só o total e se está pago)</span></label></fieldset>`;
}
export const licencaDados = (d) => (d.licenca_sanitaria === undefined ? {} : { ...Object.fromEntries(['licenca_sanitaria', 'licenca_validade', 'resp_tecnico', 'resp_registro', 'documento', ...['rt_documento', 'rt_validade', 'ceatox', 'garantia_texto', 'licenca_ambiental', 'licenca_ambiental_validade', 'razao_social'].filter((k) => d[k] !== undefined)].map((k) => [k, String(d[k] ?? '').trim() || null])),
  ...(d.dd_aviso_dias !== undefined ? { dd_aviso_dias: Math.min(180, Math.max(1, parseInt(d.dd_aviso_dias, 10) || 30)), dd_exige_rt: d.dd_exige_rt != null, dd_aplicador_valor: d.dd_aplicador_valor != null } : {}) });

export const rotas = { aplicacoes: ['Aplicações', 'pedidos', aplicacoes], 'dedet-retornos': ['Retornos', 'repete', retornosT], 'dedet-rota': ['Rota do dia', 'local', rota], 'dedet-produtos': ['Produtos e modelos', 'itens', catalogo] };
export const menu = [['aplicacoes', 'Aplicações', 'pedidos'], ['dedet-rota', 'Rota do dia', 'local'], ['dedet-retornos', 'Retornos', 'repete'], ['dedet-produtos', 'Produtos e modelos', 'itens']];
Object.assign(rotas, rotas5); menu.push(...menu5); // parte 5: pontos de isca, recebido na porta, histórico por endereço
Object.assign(rotas, rotas7); menu.push(...menu7); // parte 7: aplicações por contrato
Object.assign(rotas, rotas6); menu.push(...menu6); embrulha6(rotas); embrulha7(rotas); // parte 6: certificados para mandar, reclamações, habilitação da equipe

// ---------------------------------------------------------------- demonstração: ?ramo=dedetizacao vira uma empresa de controle de pragas
const PRODUTOS = { gel: { nome: 'Gel Barreira', ativo: 'Fipronil 0,05%', registro: '3.0000.0001', diluicao: 'Pronto para uso', qtd: '30 g' }, po: { nome: 'Pó Seco Formigas', ativo: 'Deltametrina 0,2%', registro: '3.0000.0002', diluicao: 'Pronto para uso', qtd: '200 g' },
  rato: { nome: 'Bloco Raticida', ativo: 'Brodifacum 0,005%', registro: '3.0000.0003', diluicao: 'Pronto para uso', qtd: '12 blocos em 6 porta-iscas' }, cupim: { nome: 'Cupinicida SC', ativo: 'Fipronil 2,5%', registro: '3.0000.0004', diluicao: '10 ml por litro', qtd: '8 L de calda' },
  ce: { nome: 'Piretroide CE', ativo: 'Cipermetrina 25%', registro: '3.0000.0005', diluicao: '20 ml por 10 L', qtd: '15 L de calda' } };
export async function demo(api, { ESPACO, id, qtos, db, plano }) {
  if (new URLSearchParams(location.search).get('ramo') !== 'dedetizacao') return;
  const sql = (q, a = []) => db.query(q, a), H = hoje(), T1 = qtos > 3 ? id(9, 3) : id(9, 1);
  // a empresa de exemplo troca de ramo: nome, catálogo, títulos e locais
  await sql("update nexo_espacos set nome = 'Escudo Verde Controle de Pragas' where id = $1", [ESPACO]);
  // o ramo já fica gravado: quem abrir como aplicador (?pessoa=3, plano Operação) vê a demonstração com as regras do aplicador
  { const r = comPreset('dedetizacao'); await sql("insert into ans_perfil (espaco, ramo, respostas, escondidas) values ($1, 'dedetizacao', $2, $3) on conflict (espaco) do nothing", [ESPACO, JSON.stringify(r), JSON.stringify(montar(r))]); }
  await api.alterar('config', ESPACO, { nome: 'Escudo Verde Controle de Pragas', ramo: 'Controle de pragas', recado: 'Garantia de 90 dias na aplicação. O retorno já sai marcado.', garantia_padrao: 90, licenca_sanitaria: 'LF 0427/2026', licenca_validade: maisDias(H, 210), resp_tecnico: 'Lívia Moreira', resp_registro: 'CRBio 01-000000/D', documento: '00.000.000/0001-00', razao_social: 'Escudo Verde Controle de Pragas Ltda', licenca_ambiental: 'LA 1183/2026', licenca_ambiental_validade: maisDias(H, 300) });
  const itens = [['Limpeza de split', 'Dedetização (baratas e formigas)', 'Dedetização'], ['Instalação de split até 12.000 BTU', 'Descupinização', 'Cupins'], ['Visita técnica', 'Vistoria técnica', 'Vistoria'], ['Recarga de gás', 'Desratização', 'Roedores'], ['Split 12.000 BTU inverter', 'Gel inseticida (caixa com 12)', 'Produtos'], ['Suporte para condensadora', 'Porta-isca para roedores', 'Produtos'], ['Controle remoto universal', 'Placa adesiva para roedores', 'Produtos'], ['Filtro de ar lavável', 'Refil de armadilha luminosa', 'Produtos'], ['Kit tubulação 3 m', 'Pulverizador costal 20 L', 'Equipamentos']];
  for (const [de, para, cat] of itens) await sql("update ans_itens set nome = $3, categoria = $4, fornecedor = case fornecedor when 'Distribuidora Polar' then 'Distribuidora Agrovale' when 'Peças do Sul' then 'Casa do Aplicador' else fornecedor end where espaco = $1 and nome = $2", [ESPACO, de, para, cat]);
  await sql("update ans_pedido_itens pi set descricao = i.nome from ans_itens i where i.id = pi.item_id and pi.espaco = $1", [ESPACO]);
  const titulos = [['Limpeza de 3 aparelhos', 'Dedetização da cozinha e do depósito'], ['Aparelho pingando na recepção', 'Baratas na recepção e no consultório'], ['Instalação no quarto', 'Descupinização do guarda-roupa e rodapés'], ['Troca de filtros', 'Desratização do estacionamento'], ['Recarga de gás no salão', 'Escorpiões no salão e no jardim'], ['Controle consertado', 'Venda de porta-iscas'], ['Manutenção das 12 salas', 'Dedetização das 12 salas'], ['Entrega de 2 splits', 'Entrega de 2 caixas de gel'], ['Climatizar sala de espera', 'Plano anual de controle de pragas'], ['Contrato de limpeza trimestral', 'Contrato trimestral do condomínio'], ['Limpeza de 2 aparelhos', 'Desratização do depósito'], ['Split com desconto', 'Gel com desconto'], ['Instalação de split na sala', 'Descupinização da sala'], ['Limpeza do split do caixa', 'Dedetização da área do caixa'], ['Limpeza de 2 splits da loja', 'Dedetização da loja'], ['Limpeza do split da recepção', 'Dedetização da recepção'], ['Limpeza de split do quarto', 'Dedetização do apartamento'], ['Limpeza de 3 splits', 'Dedetização do vestiário'], ['Instalação no consultório 2', 'Descupinização do consultório 2'], ['Recarga de gás da cozinha', 'Desratização da cozinha'], ['Limpeza de 4 splits', 'Dedetização de 4 salas'], ['Troca do controle', 'Troca de porta-iscas'], ['Limpeza trimestral de 12 aparelhos', 'Controle de pragas trimestral do condomínio'], ['Manutenção mensal (PMOC) de 4 aparelhos', 'Controle mensal de pragas da clínica'], ['Limpeza semestral dos splits da academia', 'Desratização semestral da academia']];
  for (const [de, para] of titulos) { await sql('update ans_pedidos set titulo = replace(titulo, $2, $3) where espaco = $1 and position($2 in titulo) > 0', [ESPACO, de, para]); await sql('update ans_contratos set titulo = $3 where espaco = $1 and titulo = $2', [ESPACO, de, para]); }
  for (const [de, para] of itens) await sql('update ans_pedidos set titulo = replace(titulo, $2, $3) where espaco = $1 and position($2 in titulo) > 0', [ESPACO, de, para]);
  await sql("update ans_pedidos p set titulo = left(coalesce((select i.nome from ans_pedido_itens pi join ans_itens i on i.id = pi.item_id where pi.pedido_id = p.id and i.tipo = 'servico' order by pi.ordem limit 1), 'Dedetização (baratas e formigas)'), 160) where p.espaco = $1 and p.titulo ~* '(split|aparelho|btu|ar-condicionado|climatiz|gás|condensadora|filtro|pmoc|câmara fria|serpentina|evaporadora|higieniz)'", [ESPACO]);
  await sql("update ans_pedidos set objeto = null, lista = case when lista::text ~ '(dreno|Testar|split|Lavar|Medir)' then '[{\"t\":\"Conferir a ficha do local\"},{\"t\":\"Aplicar gel nas frestas e rodapés\"},{\"t\":\"Orientar o cliente sobre o tempo fora do local\"}]'::jsonb else lista end where espaco = $1", [ESPACO]);
  await sql("update ans_contratos set lista = '[{\"t\":\"Vistoriar os porta-iscas\"},{\"t\":\"Trocar as placas adesivas\"},{\"t\":\"Aplicar gel nas frestas\"},{\"t\":\"Anotar sinais de infestação\"}]'::jsonb, itens = (select coalesce(jsonb_agg(x || jsonb_build_object('descricao', coalesce((select nome from ans_itens where id = (x ->> 'item_id')::uuid), x ->> 'descricao'))), '[]') from jsonb_array_elements(itens) x) where espaco = $1", [ESPACO]);
  await sql("update ans_pedidos set descricao = nullif(regexp_replace(descricao, '\\s*Equipamentos?:.*$', ''), '') where espaco = $1 and descricao ~ 'Equipamentos?:'", [ESPACO]);
  await sql("update ans_notas set texto = 'Levar placas adesivas a mais.' where espaco = $1 and texto = 'Levar o dreno de reserva.'", [ESPACO]);
  await sql("update ans_tarefas set titulo = 'Separar o gel e as iscas das aplicações de hoje' where espaco = $1 and titulo like 'Separar peças%'", [ESPACO]);
  await sql("update ans_tarefas set titulo = 'Preparar o carro para a escola', obs = 'São 12 salas: levar produto para o dia inteiro.', lista = '[{\"t\":\"Abastecer o pulverizador\",\"ok\":true},{\"t\":\"Separar 12 placas adesivas\",\"ok\":false},{\"t\":\"Conferir os EPIs\",\"ok\":false}]'::jsonb where espaco = $1 and titulo like 'Preparar a van%'", [ESPACO]);
  await sql("update ans_modelos set nome = 'Dedetização padrão', dados = dados || '{\"titulo\":\"Dedetização (baratas e formigas)\",\"lista\":[{\"t\":\"Conferir a ficha do local\"},{\"t\":\"Aplicar gel nas frestas\"},{\"t\":\"Orientar o cliente\"}]}'::jsonb where espaco = $1", [ESPACO]);
  await sql("update ans_fornecedores set nome = case nome when 'Distribuidora Polar' then 'Distribuidora Agrovale' when 'Peças do Sul' then 'Casa do Aplicador' else nome end where espaco = $1", [ESPACO]).catch(() => {});
  await sql("update ans_compras set fornecedor = case fornecedor when 'Distribuidora Polar' then 'Distribuidora Agrovale' when 'Peças do Sul' then 'Casa do Aplicador' else fornecedor end where espaco = $1", [ESPACO]).catch(() => {});
  await sql("update ans_lancamentos set favorecido = 'Casa do Aplicador', descricao = 'Reposição de iscas e gel' where espaco = $1 and favorecido = 'Peças do Sul'", [ESPACO]).catch(() => {});
  await sql("update ans_perfis set funcao = case funcao when 'Técnico de instalação' then 'Aplicador' when 'Técnico de manutenção' then 'Aplicador' when 'Gerente da loja' then 'Gerente' when 'Estoquista' then 'Almoxarifado' else funcao end where espaco = $1", [ESPACO]);
  // os "equipamentos" viram locais tratados, com tipo, área e pragas
  const LT = [['Cozinha e depósito', 'Restaurante', '60', 'Baratas, formigas'], ['Recepção e consultórios', 'Clínica ou hospital', '140', 'Baratas'], ['Área externa e lixeiras', 'Padaria ou lanchonete', '80', 'Ratos, baratas'], ['Jardim e salão de festas', 'Condomínio', '420', 'Escorpiões, formigas'], ['Garagem e casa de máquinas', 'Condomínio', '900', 'Ratos'], ['Vestiários', 'Empresa ou escritório', '70', 'Baratas'], ['Salas de aula', 'Escola', '600', 'Baratas, formigas'], ['Depósito de mercadoria', 'Mercado', '250', 'Ratos'], ['Apartamento', 'Apartamento', '75', 'Cupins']];
  const eqs = (await sql('select id from ans_equipamentos where espaco = $1 order by criado, id', [ESPACO])).rows;
  for (const [i, e] of eqs.entries()) { const x = LT[i % LT.length]; await sql("update ans_equipamentos set nome = $2, marca = null, revisar_meses = 3, extra = $3 where id = $1", [e.id, x[0], JSON.stringify({ tipo_local: x[1], area: x[2], pragas: x[3] })]); }
  // aplicações concluídas: dados técnicos e datas que deixam retornos vencendo, um atrasado, certificados vencendo e garantias abertas
  const sv = (await sql("select p.id from ans_pedidos p where p.espaco = $1 and p.tipo = 'servico' and p.etapa = 'concluido' and p.garantia_de is null and p.contrato_id is null and exists (select 1 from ans_pedido_itens pi join ans_itens i on i.id = pi.item_id where pi.pedido_id = p.id and i.tipo = 'servico') order by p.concluido_em desc, p.numero", [ESPACO])).rows;
  const P = [[-82, 90, 90, ['Baratas', 'Formigas'], ['gel', 'po'], 'Gel inseticida', 'Restaurante', 60], [-88, 90, 90, ['Ratos e camundongos'], ['rato'], 'Iscas e porta-iscas', 'Mercado', 250, 'avisado'], [-96, 90, 90, ['Baratas'], ['gel', 'ce'], 'Pulverização', 'Clínica ou hospital', 140],
    [-170, 180, 180, ['Cupins'], ['cupim'], 'Injeção em madeira', 'Apartamento', 75], [-70, 90, 90, ['Escorpiões', 'Aranhas'], ['ce'], 'Pulverização', 'Condomínio', 420], [-20, 90, 90, ['Baratas', 'Formigas'], ['gel', 'po'], 'Gel inseticida', 'Escola', 600],
    [-12, 90, 90, ['Ratos e camundongos'], ['rato'], 'Iscas e porta-iscas', 'Padaria ou lanchonete', 80], [-5, 90, 180, ['Baratas'], ['gel', 'ce'], 'Gel inseticida', 'Empresa ou escritório', 70], [-200, 90, 90, ['Formigas'], ['po'], 'Polvilhamento', 'Casa', 120, 'feito']];
  for (const [i, [d, g, r, pragas, prods, metodo, local_tipo, area, sit]] of P.entries()) {
    const p = sv[i]?.id; if (!p) break;
    await sql("update ans_pedidos set concluido_em = now() + $2 * interval '1 day', etapa_desde = now() + $2 * interval '1 day', responsavel = coalesce(responsavel, $3) where id = $1", [p, d, T1]);
    await api.rpc('dedet_salvar', { p_pedido: p, p: { pragas, produtos: prods.map((k) => PRODUTOS[k]), metodo, local_tipo, area, garantia_dias: g, retorno_dias: r, obs: pragas.includes('Ratos e camundongos') ? 'Porta-iscas numerados no mapa entregue ao cliente. Não mexer nas iscas.' : 'Manter o local fechado por 4 horas depois da aplicação.' } });
    if (sit) { const [x] = (await sql('select id from ans_dedet_retornos where pedido_id = $1', [p])).rows; if (x) await api.rpc('dedet_retorno', { p_retorno: x.id, p_situacao: sit }); }
  }
  // aplicações de hoje e de amanhã: umas já com os dados, outras esperando o aplicador
  const vivos = (await sql("select id, titulo from ans_pedidos where espaco = $1 and tipo = 'servico' and etapa in ('fila','fazendo') and agendado is not null order by agendado", [ESPACO])).rows;
  for (const [i, v] of vivos.slice(0, 4).entries()) if (i !== 2) await api.rpc('dedet_salvar', { p_pedido: v.id, p: { pragas: /Desratiz/.test(v.titulo) ? ['Ratos e camundongos'] : /Escorpi/.test(v.titulo) ? ['Escorpiões'] : /Descupin/.test(v.titulo) ? ['Cupins'] : ['Baratas', 'Formigas'], produtos: i === 0 ? [PRODUTOS.gel] : [], metodo: /Desratiz/.test(v.titulo) ? 'Iscas e porta-iscas' : 'Gel inseticida', garantia_dias: 90, retorno_dias: i === 1 ? 180 : 90 } });
  try { await demo2(api, { ESPACO, db, plano, H, sv, vivos }); } catch (e) { console.warn('exemplo da dedetização (parte 2) não montou:', e.message); }
  try { await demo5(api, { ESPACO, db, vivos, sv }); } catch (e) { console.warn('exemplo da dedetização (parte 5) não montou:', e.message); }
  try { await demo6(api, { ESPACO, db, vivos, sv }); } catch (e) { console.warn('exemplo da dedetização (parte 6) não montou:', e.message); }
  try { await demoCaixa(api, { ESPACO, db }); } catch (e) { console.warn('exemplo da caixa d’água não montou:', e.message); }
  try { await demo7(api, { ESPACO, db, vivos }); } catch (e) { console.warn('exemplo da dedetização (parte 7) não montou:', e.message); }
}
// parte 2: catálogo, modelos, combinado do cliente, aplicações completas, certificados emitidos (um corrigido), contatos e vencimentos
async function demo2(api, { ESPACO, db, plano, H, sv, vivos }) {
  const sql = (q, a = []) => db.query(q, a);
  await api.alterar('config', ESPACO, { rt_documento: 'ART 0001234-5/2026', rt_validade: maisDias(H, 20), ceatox: '0800 014 8110 (CEATOX São Paulo)', garantia_texto: GARANTIA_PADRAO });
  // produtos do estoque comprados numa unidade e usados em outra
  const est = plano !== 'essencial', un = (await sql('select id from ans_unidades where espaco = $1 order by criado limit 1', [ESPACO])).rows[0]?.id;
  const novoItem = async (nome, unidade, q) => { const [x] = (await sql("insert into ans_itens (espaco, tipo, nome, unidade, categoria, preco, custo, minimo) values ($1,'produto',$2,$3,'Produtos',0,0,1) returning id", [ESPACO, nome, unidade])).rows; if (est && un) await api.rpc('mover_estoque', { p_item: x.id, p_unidade: un, p_tipo: 'compra', p_qtd: q, p_motivo: 'Estoque inicial' }); return x.id; };
  const iCE = await novoItem('Piretroide CE (frasco 1 L)', 'L', 6), iGel = (await sql("select id from ans_itens where espaco = $1 and nome = 'Gel inseticida (caixa com 12)'", [ESPACO])).rows[0]?.id, iBloco = await novoItem('Bloco Raticida (balde 1 kg)', 'kg', 4);
  const cad = (p) => api.rpc('dedet_produto', { p_espaco: ESPACO, p });
  const ce = await cad({ nome: 'Piretroide CE', fabricante: 'Agrolab Química', registro: '3.0000.0005', principio: 'Cipermetrina', concentracao: '25%', grupo: 'Piretroide', antidoto: 'Não há antídoto específico: tratamento sintomático', diluicao: '20 ml por 10 L de água', reentrada: '4 horas', cuidados: 'Não aplicar sobre alimentos e utensílios.', lote: 'CE2611', validade: maisDias(H, 18), item_id: iCE, un_uso: 'ml', fator: 1000 });
  const gel = await cad({ nome: 'Gel Barreira', fabricante: 'Barreira Saneantes', registro: '3.0000.0001', principio: 'Fipronil', concentracao: '0,05%', grupo: 'Fenilpirazol', antidoto: 'Não há antídoto específico: tratamento sintomático', diluicao: 'Pronto para uso', reentrada: 'Imediata', lote: 'GB0925', validade: maisDias(H, 300), item_id: iGel || null, un_uso: 'g', fator: 360 });
  const bloco = await cad({ nome: 'Bloco Raticida', fabricante: 'Rodex Brasil', registro: '3.0000.0003', principio: 'Brodifacum', concentracao: '0,005%', grupo: 'Cumarínico (anticoagulante)', antidoto: 'Vitamina K1 (fitomenadiona), com orientação médica', diluicao: 'Pronto para uso', reentrada: 'Imediata, longe de crianças e animais', lote: 'BR0526', validade: maisDias(H, 400), item_id: iBloco, un_uso: 'g', fator: 1000 });
  const po = await cad({ nome: 'Pó Seco Formigas', fabricante: 'Agrolab Química', registro: '3.0000.0002', principio: 'Deltametrina', concentracao: '0,2%', grupo: 'Piretroide', antidoto: 'Não há antídoto específico: tratamento sintomático', diluicao: 'Pronto para uso', reentrada: '2 horas', lote: 'PS0126', validade: maisDias(H, 160), un_uso: 'g', fator: 1 });
  const cup = await cad({ nome: 'Cupinicida SC', fabricante: 'Termo Proteção', registro: '3.0000.0004', principio: 'Fipronil', concentracao: '2,5%', grupo: 'Fenilpirazol', antidoto: 'Não há antídoto específico: tratamento sintomático', diluicao: '10 ml por litro', reentrada: '6 horas', lote: 'CS0725', validade: maisDias(H, -3), un_uso: 'ml', fator: 1 });
  // lotes: o piretroide e o gel têm dois lotes (o aplicador escolhe qual usou); o cupinicida está vencido
  const lote = (pr, l, dias, qtd) => api.rpc('dedet_lote', { p_espaco: ESPACO, p: { produto_id: pr.id, lote: l, validade: maisDias(H, dias), qtd } });
  const L = { ce1: await lote(ce, 'CE2611', 18, 6000), ce2: await lote(ce, 'CE2702', 260, 6000), gel1: await lote(gel, 'GB0925', 300, 360), gel2: await lote(gel, 'GB0925-B', 330, 360), bloco: await lote(bloco, 'BR0526', 400, 4000), po: await lote(po, 'PS0126', 160, 2000), cup: await lote(cup, 'CS0725', -3, 5000) };
  const lt = { [ce.id]: L.ce1, [gel.id]: L.gel1, [bloco.id]: L.bloco };
  await api.rpc('dedet_prontos', { p_espaco: ESPACO }); // modelos prontos por praga e por ambiente, e a garantia de cada praga
  const mod = (p) => api.rpc('dedet_modelo', { p_espaco: ESPACO, p });
  const rest = await mod({ nome: 'Restaurante mensal', local_tipo: 'Restaurante', ambientes: [{ nome: 'Cozinha', metodo: 'Gel inseticida' }, { nome: 'Estoque', metodo: 'Iscas e porta-iscas' }, { nome: 'Salão', metodo: 'Pulverização' }, { nome: 'Banheiros', metodo: 'Gel inseticida' }, { nome: 'Área externa', metodo: 'Iscas e porta-iscas' }, { nome: 'Caixa de gordura', metodo: 'Pulverização' }], pragas: ['Baratas', 'Ratos e camundongos', 'Moscas'], produtos: [{ produto_id: gel.id, uso: 30 }, { produto_id: bloco.id, uso: 240 }, { produto_id: ce.id, uso: 200 }], garantia_dias: 30, retorno_dias: 30, cuidados: 'Cozinha fechada por 4 horas. Lavar louça e bancadas antes de usar.' });
  await mod({ nome: 'Residência (baratas e formigas)', local_tipo: 'Casa', ambientes: [{ nome: 'Cozinha', metodo: 'Gel inseticida' }, { nome: 'Banheiros', metodo: 'Gel inseticida' }, { nome: 'Área externa', metodo: 'Polvilhamento' }], pragas: ['Baratas', 'Formigas'], produtos: [{ produto_id: gel.id, uso: 20 }, { produto_id: po.id, uso: 150 }], garantia_dias: 90, retorno_dias: 90, cuidados: 'Não lavar rodapés por 7 dias.' });
  await mod({ nome: 'Condomínio trimestral', local_tipo: 'Condomínio', ambientes: [{ nome: 'Garagem', metodo: 'Iscas e porta-iscas' }, { nome: 'Jardim', metodo: 'Pulverização' }, { nome: 'Lixeira', metodo: 'Pulverização' }, { nome: 'Rede de esgoto', metodo: 'Pulverização' }], pragas: ['Escorpiões', 'Ratos e camundongos', 'Baratas'], produtos: [{ produto_id: ce.id, uso: 400 }, { produto_id: bloco.id, uso: 300 }], garantia_dias: 90, retorno_dias: 90 });
  const cli = async (nome) => (await sql('select id from ans_clientes where espaco = $1 and nome = $2', [ESPACO, nome])).rows[0]?.id;
  const pad = await cli('Padaria Dois Irmãos'); if (pad) await api.rpc('dedet_cliente', { p_cliente: pad, p: { retorno_dias: 30, garantia_dias: 30, modelo_id: rest.id } });
  const cond = await cli('Condomínio Ipê'); if (cond) await api.rpc('dedet_cliente', { p_cliente: cond, p: { retorno_dias: 90 } });
  // as três últimas concluídas ficam completas, com certificado emitido; a primeira ganha uma correção (versão 2)
  const comp = [[gel, 28, 'Cozinha', 'Gel inseticida'], [ce, 300, 'Salão', 'Pulverização'], [bloco, 180, 'Área externa', 'Iscas e porta-iscas']];
  for (const [i, x] of sv.slice(5, 8).entries()) {
    const [p] = (await sql("select concluido_em from ans_pedidos where id = $1", [x.id])).rows; const fim = new Date(p.concluido_em), ini = new Date(fim.getTime() - 95 * 60000);
    const [pr, uso, amb, met] = comp[i];
    await api.rpc('dedet_salvar', { p_pedido: x.id, p: { produtos: [{ produto_id: pr.id, uso, lote_id: lt[pr.id].id }, { produto_id: gel.id, uso: 15, lote_id: L.gel1.id }], ambientes: [{ nome: amb, metodo: met }, { nome: 'Banheiros', metodo: 'Gel inseticida' }, { nome: 'Estoque', metodo: 'Iscas e porta-iscas' }], inicio: ini.toISOString(), fim: fim.toISOString(), reentrada: pr.reentrada, cuidados: 'Lavar bancadas e louça exposta antes de usar.' } });
    await api.rpc('dedet_emitir', { p_pedido: x.id });
  }
  if (sv[5]) { await api.rpc('dedet_salvar', { p_pedido: sv[5].id, p: { produtos: [{ produto_id: gel.id, uso: 28, lote_id: L.gel2.id }, { produto_id: gel.id, uso: 15, lote_id: L.gel1.id }] } }); await api.rpc('dedet_emitir', { p_pedido: sv[5].id, p_motivo: 'Lote do gel estava errado: o certo é GB0925-B' }); }
  // tentativas de contato nos retornos
  const rs = (await sql("select id from ans_dedet_retornos where espaco = $1 and situacao in ('aberto','avisado') order by data limit 3", [ESPACO])).rows;
  for (const [i, r] of rs.entries()) {
    await api.rpc('dedet_contato', { p_retorno: r.id, p: { canal: 'whatsapp', resultado: 'sem_resposta', obs: 'Mandei o lembrete, não respondeu' } });
    if (i === 0) await api.rpc('dedet_contato', { p_retorno: r.id, p: { canal: 'telefone', resultado: 'sem_resposta', obs: 'Ligou, caiu na caixa' } });
    await sql("update ans_dedet_contatos set quando = quando - ($2 + 1) * interval '2 days' where retorno_id = $1", [r.id, i]);
  }
  // a primeira aplicação de hoje: modelo do restaurante, esperando o aplicador confirmar quantidade e lote
  if (vivos[0]) await api.rpc('dedet_salvar', { p_pedido: vivos[0].id, p: { modelo_id: rest.id, ambientes: rest.ambientes, pragas: rest.pragas, produtos: rest.produtos.map((x) => ({ produto_id: x.produto_id, uso: x.uso })), cuidados: rest.cuidados, reentrada: '4 horas' } });
  void cup;
}
