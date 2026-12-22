// Anshar · refrigeração parte 6 (36-refrigeracao6.sql). O que o dono de uma refrigeração com 4 técnicos pediu:
// - Garantias (#/rf-garantias): a fila dos retornos com motivo, causa e o total gasto; na OS do retorno, peça e gás sem cobrar.
// - Ficha do aparelho (#/rf-aparelhos/ID): dados técnicos, foto da etiqueta de fábrica, etiqueta com QR para colar e peças trocadas.
//   Ler a etiqueta (#/rf-aparelhos): câmera do celular (o QR leva o link) ou leitor do navegador, ou o código de 6 letras digitado.
// - Peça trocada na OS: também sem internet (fila neste aparelho, só da pessoa que fez).
// - Início: "PMOC do mês atrasado". Cliente: lembretes de limpeza já feitos. Ferramentas (#/rf-ferramentas): com quem está cada uma.
// Regras sem tela em refrigeracao6-regras.js. Quem confere tudo é o banco.
import { editarOnde, buscaAparelho, ligaBusca } from './refrigeracao9.js';
import { esc, ico, hoje, maisDias, dataBR, horaBR, plural, janela, toast, brl, zap, qtdBR, encolhe, novoId, confirma } from './util.js';
import { S, por, pode, carregar } from './ponte.js';
import { papel } from './extra.js';
import { desenhar, ir } from './app.js';
import { ramo } from './perfil.js';
import { DO_RAMO, MANTER, REGRAS, tem as temResp } from './perfil-regras.js';
import { qrSVG } from './qr.js';
import { gasDoAparelho } from './refrigeracao7.js'; // parte 7: gás e pressões por aparelho
import { voltouGarantia } from './novo-servicos.js';
import { qtdMaterial, atalhosQtd, textoLembrete } from './refrigeracao5-regras.js';
import { CAUSAS, causaNome, PERIODOS_G, COMPONENTES, componente, linhaPeca, limpaCodigo, codigoOk, codigoBonito, linkEtiqueta, codigoLido, etiquetaHTML, TENSOES, SIT_MES, faltamTexto,
  RESPOSTAS, respostaNome, lembradoHoje, TIPOS_FERR, diasCom, daPessoa, semOs } from './refrigeracao6-regras.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href="refrigeracao6.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="refrigeracao6.css">');
Object.assign(DO_RAMO, { 'rf-garantias': 'refrigeracao', 'rf-aparelhos': 'refrigeracao', 'rf-ferramentas': 'refrigeracao' });
if (MANTER.refrigeracao) for (const r of ['rf-aparelhos', 'rf-ferramentas']) if (!MANTER.refrigeracao.includes(r)) MANTER.refrigeracao.push(r);
// na refrigeração a fila de retornos é esta (com causa e custo): a lista geral sai do menu e continua abrindo pelo endereço
if (!REGRAS.some((x) => x[2] === 'fila de garantias da refrigeração')) REGRAS.push([(r) => temResp(r, 'ramo=refrigeracao'), ['retornos'], 'fila de garantias da refrigeração']);

const eRefri = () => ramo() === 'refrigeracao';
const ABERTA = ['fila', 'fazendo', 'pronto'];
const vertudo = () => S.ctx.cargo !== 'tecnico' && !S.ctx.so_meus && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const ehTela = (r) => (typeof location !== 'undefined' ? location.hash.startsWith('#/' + r) : false);
const nomeEq = (id) => (S.ctx.equipe || []).find((x) => x.id === id)?.nome || 'Alguém da equipe';
const BTUS = ['', '7.500', '9.000', '12.000', '18.000', '22.000', '24.000', '30.000', '36.000', '48.000', '60.000'];
const FLUIDOS = ['', 'R-410A', 'R-32', 'R-22', 'R-134a', 'R-404A', 'R-290'];
const sel = (nome, l, v) => `<select name="${nome}">${(v && !l.includes(v) ? [...l, v] : l).map((o) => `<option value="${esc(o)}" ${o === (v || '') ? 'selected' : ''}>${o ? esc(o) : 'Não sei'}</option>`).join('')}</select>`;

// ================================================================ fila sem internet da peça trocada
// fica neste aparelho com o id de quem fez; só sobe (e só aparece) o que é da pessoa logada
const kF = () => 'anshar-rf6-fila:' + S.espaco;
const filaLer = () => { try { return JSON.parse(localStorage.getItem(kF()) || '[]'); } catch { return []; } };
const filaGrava = (l) => { try { localStorage.setItem(kF(), JSON.stringify(l)); } catch { /* sem armazenamento */ } };
export const pecasEsperando = (pedido) => daPessoa(filaLer(), S.ctx?.eu).filter((x) => !pedido || x.pedido === pedido);
async function mandarPeca(pedido, p) {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { const e = new Error('Sem internet'); e.rede = true; throw e; }
    await S.api.rpc('rf_peca_trocada', { p_pedido: pedido, p }); return false;
  } catch (e) { if (!e.rede) throw e; filaGrava([...filaLer(), { ref: p.ref, eu: S.ctx.eu, pedido, p, quando: new Date().toISOString() }]); return true; }
}
export async function subirPecas() {
  if (!S.api || !S.espaco || !S.ctx?.eu || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0;
  let n = 0;
  for (const op of daPessoa(filaLer(), S.ctx.eu).filter((x) => !x.motivo)) {
    try { await S.api.rpc('rf_peca_trocada', { p_pedido: op.pedido, p: { ...op.p, quando: op.quando } }); filaGrava(semOs(filaLer(), op.ref)); n++; }
    catch (e) { if (e.rede) break; filaGrava(filaLer().map((x) => (x.ref === op.ref ? { ...x, motivo: e.message } : x))); }
  }
  return n;
}
if (typeof window !== 'undefined') window.addEventListener('online', () => { subirPecas().then((n) => { if (n) { toast(`${plural(n, 'peça trocada enviada', 'peças trocadas enviadas')}`); FIC.clear(); desenhar(true); } }).catch(() => {}); });

// ================================================================ na OS: peça trocada, ficha do aparelho e o bloco do retorno em garantia
const doCliente = (p) => (S.D.equipamentos || []).filter((e) => e.cliente_id === p?.cliente_id && !e.desativado);
const aparelhosDaOS = (p) => { const l = doCliente(p), o = (p?.objeto || '').toLowerCase(), um = l.filter((e) => e.nome.toLowerCase() === o); return (um.length ? um : p?.contrato_id ? l : []).slice(0, 6); };
const podeLancar = (p) => S.ctx.grava && pode('mover') && (pode('vender') || p.responsavel === S.ctx.eu)
  && (ABERTA.includes(p.etapa) || (p.etapa === 'concluido' && p.concluido_em && Date.now() - new Date(p.concluido_em) < 2 * 864e5));
export function blocoRf6(P) {
  if (!eRefri() || !P?.id || P.tipo === 'venda') return '';
  const partes = [];
  if (P.garantia_de) partes.push(blocoGarantia(P));
  const aps = aparelhosDaOS(P), esp = pecasEsperando(P.id), lanca = podeLancar(P) && doCliente(P).length;
  if (lanca || aps.length || esp.length) partes.push(`<section class="bloco rf6-os"><h2>Peças e ficha do aparelho</h2>${esp.length ? `<ul class="rf6-esp">${esp.map((x) => `<li class="${x.motivo ? 'tarde' : ''}">${esc(x.p.componente)}: ${x.motivo ? `não entrou (${esc(x.motivo)}) <button class="link" data-a="rf6Tira" data-ref="${esc(x.ref)}">Descartar</button>` : 'esperando internet'}</li>`).join('')}</ul>` : ''}
    <div class="pilha">${lanca ? `<button class="bt" data-a="rf6Peca">${ico('mais')}Peça trocada</button>` : ''}${aps.map((a) => `<a class="bt" href="#/rf-aparelhos/${esc(a.id)}">${ico('olho')}Ficha: ${esc(a.nome)}</a>`).join('')}</div></section>`);
  return partes.join('');
}
export const acoesRf6 = (P) => ({ rf6Peca: () => pecaTrocada(P()), rf6Causa: () => marcarCausa(P()), rf6Mat: () => materialGarantia(P()), rf6Tira: (b) => { filaGrava(semOs(filaLer(), b.dataset.ref)); desenhar(true); } });

function pecaTrocada(P, apId) {
  const aps = doCliente(P); if (!aps.length) throw new Error('Este cliente não tem aparelho cadastrado. Cadastre o aparelho primeiro.');
  const pre = apId || aparelhosDaOS(P)[0]?.id;
  janela({ titulo: `Peça trocada, pedido ${P.numero}`, botao: 'Registrar a peça', corpo: `<label>Aparelho<select name="aparelho" required>${aps.map((a) => `<option value="${esc(a.id)}" ${a.id === pre ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select></label>
    <fieldset class="rf-esc"><legend>Qual peça</legend><div class="rf-chips">${[...COMPONENTES.map((c) => [c, c]), ['outra', 'Outra peça']].map(([v, n]) => `<label class="rf-chip"><input type="radio" name="comp" value="${esc(v)}" class="so-leitor"><span>${esc(n)}</span></label>`).join('')}</div></fieldset>
    <label>Se for outra, qual<input name="outro" maxlength="60" autocomplete="off" placeholder="Ex.: pressostato"></label>
    <label>Detalhe <small>opcional</small><input name="descricao" maxlength="160" autocomplete="off" placeholder="Ex.: capacitor 35 µF 440 V, o antigo estufou"></label>
    <p class="dica">Fica no histórico do aparelho com a data e esta OS. Sem internet, fica guardado e sobe sozinho.</p>`,
  async envia(d) {
    const c = componente(d.comp, d.outro), guardou = await mandarPeca(P.id, { ref: novoId(), aparelho: d.aparelho, componente: c, descricao: String(d.descricao || '').trim() || null });
    toast(guardou ? `${c}: guardado sem internet, sobe quando a internet voltar` : `${c} registrado no histórico do aparelho`); FIC.delete(d.aparelho); desenhar(true);
  } });
}

// ---------------------------------------------------------------- retorno em garantia na OS
const GC = { l: null, vez: null }; // a fila do último ano, para mostrar a causa dentro da OS
function causaDe(id) {
  if (!vertudo()) return undefined;
  if (!GC.vez && S.api && S.espaco) GC.vez = (S.api.quieto || S.api).rpc('rf_garantias', { p_espaco: S.espaco, p_de: maisDias(hoje(), -365), p_ate: hoje() }).then((r) => { GC.l = r?.lista || []; if (location.hash.includes(id)) desenhar(true); }).catch(() => { GC.vez = null; });
  return GC.l ? GC.l.find((x) => x.id === id) || null : undefined;
}
function blocoGarantia(P) {
  const g = causaDe(P.id), mat = !P.garantia_cobra && ABERTA.includes(P.etapa) && S.ctx.grava && pode('mover') && (pode('vender') || P.responsavel === S.ctx.eu);
  return `<section class="bloco rf6-gar"><h2>${P.garantia_cobra ? 'Retorno cobrado' : 'Garantia, sem cobrar'}</h2>
    ${g === undefined ? '' : g === null ? '' : `<p>Causa: <b>${esc(causaNome(g.causa))}</b>${g.causa_obs ? `. ${esc(g.causa_obs)}` : ''}</p>${g.custo_pecas != null && (Number(g.custo_pecas) || Number(g.custo_servico)) ? `<p class="dica">Custo até agora: ${brl(Number(g.custo_pecas) + Number(g.custo_servico))} (peças e gás ${brl(g.custo_pecas)})</p>` : ''}`}
    <div class="pilha">${mat ? `<button class="bt" data-a="rf6Mat">${ico('mais')}Peça e gás da garantia</button>` : ''}${vertudo() && S.ctx.grava ? `<button class="bt" data-a="rf6Causa">${g?.causa ? 'Trocar a causa' : 'Marcar a causa do retorno'}</button>` : ''}</div>
    ${mat ? '<p class="dica">Entra na OS sem cobrar do cliente. O custo fica como gasto da garantia.</p>' : ''}</section>`;
}
function marcarCausa(P, depois) {
  const g = (GC.l || []).find((x) => x.id === P.id) || (G6.r?.lista || []).find((x) => x.id === P.id);
  janela({ titulo: `Por que o pedido ${P.numero} voltou`, botao: 'Salvar a causa', corpo: `<fieldset class="rf-esc"><legend>Causa</legend><div class="rf-chips rf-col">${CAUSAS.map(([k, n, q]) => `<label class="rf-chip"><input type="radio" name="causa" value="${k}" class="so-leitor" ${g?.causa === k ? 'checked' : ''}><span>${esc(n)} <small>(${esc(q)})</small></span></label>`).join('')}</div></fieldset>
    <label>O que aconteceu <small>opcional</small><input name="obs" maxlength="300" value="${esc(g?.causa_obs || '')}" placeholder="Ex.: capacitor novo veio com defeito de fábrica"></label>`,
  async envia(d) { if (!d.causa) throw new Error('Escolha a causa.'); await S.api.rpc('rf_garantia_causa', { p_pedido: P.id, p: { causa: d.causa, obs: d.obs } }); toast(`Causa salva: ${causaNome(d.causa).toLowerCase()}`); GC.vez = null; GC.l = null; if (depois) await depois(); else desenhar(true); } });
}
function materialGarantia(p) {
  const mats = (S.D.itens || []).filter((i) => i.ativo && i.tipo === 'produto').sort((a, b) => a.nome.localeCompare(b.nome));
  if (!mats.length) throw new Error('Cadastre a peça ou o gás primeiro (Estoque, Produtos), com a unidade: m, kg, un.');
  janela({ titulo: 'Peça e gás da garantia', botao: 'Lançar sem cobrar', corpo: `<p class="dica">Entra na OS com preço zero: o cliente não paga. O custo do cadastro fica como gasto da garantia, e sai do estoque quando o serviço for entregue.</p>
    <label>Peça ou gás<select name="item" required>${mats.map((i) => `<option value="${i.id}" data-un="${esc(i.unidade || 'un')}">${esc(i.nome)} (${esc(i.unidade || 'un')})</option>`).join('')}</select></label>
    <label>Quantidade em <b data-un>${esc(mats[0].unidade || 'un')}</b><input name="qtd" inputmode="decimal" required maxlength="9" autocomplete="off" placeholder="Ex.: 0,5"></label><div class="rf-chips" data-at></div>`,
  aoAbrir(d) { const f = d.querySelector('form'), un = d.querySelector('[data-un]'), at = d.querySelector('[data-at]');
    const poe = () => { const u = f.item.selectedOptions[0]?.dataset.un || 'un'; un.textContent = u; at.innerHTML = atalhosQtd(u).map((q) => `<button type="button" class="rf-chip" data-q="${q}">${q} ${esc(u)}</button>`).join(''); at.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { f.qtd.value = b.dataset.q; }; }); };
    f.item.addEventListener('change', poe); poe(); },
  async envia(d) { const q = qtdMaterial(d.qtd); if (!q) throw new Error('Confira a quantidade: até 3 casas depois da vírgula, maior que zero.'); const it = por('itens', d.item);
    await S.api.rpc('rf_garantia_material', { p_pedido: p.id, p_itens: [{ item_id: d.item, qtd: q }] }); toast(`${qtdBR(q)} ${it?.unidade || ''} de ${it?.nome || 'material'} lançado, sem cobrar`); GC.vez = null; GC.l = null; await carregar('pedidos'); desenhar(); } });
}

// ================================================================ tela "Retornos em garantia" (#/rf-garantias)
const G6 = { per: 90, r: null, vez: 0, erro: '' };
async function lerG() { const v = ++G6.vez; try { const r = await S.api.rpc('rf_garantias', { p_espaco: S.espaco, p_de: maisDias(hoje(), -G6.per), p_ate: hoje() }); if (v !== G6.vez) return; G6.r = r; G6.erro = ''; } catch (e) { if (v === G6.vez) { G6.erro = e.message; G6.r = null; } } if (ehTela('rf-garantias')) desenhar(true); }
function registrarRetorno() {
  const j = janela({ titulo: 'Abrir retorno em garantia', largo: true, botao: '', corpo: `<p>Ache o serviço entregue que voltou: número, nome, telefone, aparelho ou endereço.</p><label>Buscar serviço entregue<input type="search" data-g6 autocomplete="off" placeholder="Ex.: 98000-0007 ou Otávio" autofocus></label><ul class="curta" data-g6r></ul>` });
  const inp = j.d.querySelector('[data-g6]'), res = j.d.querySelector('[data-g6r]'); let t0;
  inp.oninput = () => { clearTimeout(t0); t0 = setTimeout(async () => { const q = inp.value.trim(); if (q.length < 2) { res.innerHTML = ''; return; } try { const l = await S.api.rpc('achar_entregue', { p_espaco: S.espaco, p_texto: q });
    res.innerHTML = l.map((p) => `<li><span><b>Pedido ${esc(p.numero)}: ${esc(p.titulo)}</b><small>${esc(p.cliente || 'Sem cliente')}, entregue em ${dataBR(p.concluido_em)}${p.objeto ? `, ${esc(p.objeto)}` : ''}</small><small class="${Number(p.garantia_dias) && p.garantia_ate >= hoje() ? 'pago' : 'tarde'}">${Number(p.garantia_dias) ? `${p.garantia_ate >= hoje() ? 'Garantia até' : 'Garantia venceu em'} ${dataBR(p.garantia_ate)}` : 'Sem garantia'}</small></span><button type="button" class="bt bt-mini" data-p="${esc(p.id)}">Voltou</button></li>`).join('') || '<li class="nada">Nenhum serviço entregue com isso.</li>';
    res.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { const p = l.find((x) => x.id === b.dataset.p); j.fecha(); voltouGarantia(p, async (id) => { G6.r = null; await lerG(); ir('#/pedido/' + id); }); }; }); } catch (e) { res.innerHTML = `<li class="tarde">${esc(e.message)}</li>`; } }, 250); };
}
const SIT = { orcamento: 'Orçamento', fila: 'Na fila', fazendo: 'Fazendo', pronto: 'Pronto', concluido: 'Resolvido' };
const linhaG = (x, ve) => `<li class="rf6-ret ${x.etapa === 'concluido' ? '' : 'rf6-aberto'}"><div class="rf6-ret-t"><a href="#/pedido/${esc(x.id)}"><b>Pedido ${esc(x.numero)}</b></a><span class="etq e-${esc(x.etapa)}">${SIT[x.etapa] || esc(x.etapa)}</span>${x.cobra ? '<span class="etq">Cobrado</span>' : ''}</div>
  <p class="rf6-mot">${esc(x.motivo || x.titulo)}</p>
  <small>${esc(x.cliente || '')}${x.objeto ? `, ${esc(x.objeto)}` : ''}. Volta do <a href="#/pedido/${esc(x.original.id)}">pedido ${esc(x.original.numero)}</a>, entregue em ${dataBR(x.original.concluido_em)}${x.original.tecnico ? ` por ${esc(x.original.tecnico)}` : ''}.</small>
  <small>${x.etapa === 'concluido' ? `Resolvido em ${dataBR(x.concluido_em)}` : x.agendado ? `Marcado para ${dataBR(x.agendado)} às ${horaBR(x.agendado)}` : 'Sem data marcada'}${x.atende ? `, com ${esc(x.atende)}` : ''}${Number(x.pecas) ? `. ${plural(Number(x.pecas), 'peça trocada', 'peças trocadas')}` : ''}.</small>
  <div class="rf6-ret-b"><span class="rf6-causa ${x.causa ? '' : 'rf6-sem'}">Causa: ${esc(causaNome(x.causa))}${x.causa_obs ? ` <small>${esc(x.causa_obs)}</small>` : ''}</span>${ve && !x.cobra ? `<span>Gasto: <b>${brl(Number(x.custo_pecas) + Number(x.custo_servico))}</b> <small>(peças e gás ${brl(x.custo_pecas)})</small></span>` : ''}${S.ctx.grava ? `<button class="link" data-a="g6Causa" data-id="${esc(x.id)}">${x.causa ? 'Trocar a causa' : 'Marcar a causa'}</button>` : ''}</div></li>`;
const telaG = {
  entra() { G6.r = null; G6.erro = ''; if (vertudo()) lerG(); },
  render() {
    const r = G6.r, nv = S.ctx.grava && pode('vender');
    const cab = `<header class="cab"><div><h1>Retornos em garantia</h1><p>O que voltou, por quê, de quem era o serviço e quanto a garantia custou. Cada retorno fica ligado à OS original.</p></div><div class="cab-dir">${vertudo() ? `<label class="so-leitor" for="g6p">Período</label><select id="g6p" data-g6per>${PERIODOS_G.map(([v, n]) => `<option value="${v}" ${v === G6.per ? 'selected' : ''}>${n}</option>`).join('')}</select>` : ''}${nv ? `<button class="bt bt-pri" data-a="g6Novo">${ico('voltar')}Abrir retorno</button>` : ''}</div></header>`;
    if (!vertudo()) return `${cab}<p class="vazio">A fila dos retornos é do escritório. Os retornos marcados para você estão na agenda.</p>`;
    if (G6.erro) return `${cab}<p class="erro">${esc(G6.erro)}</p>`;
    if (!r) return `${cab}<p class="nada">Buscando os retornos…</p>`;
    const ve = !!r.ve_custo, l = r.lista || [], causas = (r.causas || []).filter((c) => Number(c.n));
    return `${cab}<div class="tres-n"><div><b class="${Number(r.abertos) ? 'deve' : ''}">${r.abertos}</b><span>${Number(r.abertos) === 1 ? 'retorno aberto' : 'retornos abertos'}</span></div><div><b>${r.periodo}</b><span>no período</span></div>${ve ? `<div><b>${brl(r.custo)}</b><span>gastos em garantia (peças e gás ${brl(r.custo_pecas)})</span></div>` : ''}<div><b class="${Number(r.sem_causa) ? 'deve' : ''}">${r.sem_causa}</b><span>sem causa marcada</span></div></div>
      ${causas.length ? `<div class="dois-p"><section class="bloco"><h2>Por causa</h2><ul class="rf6-barras">${causas.map((c) => `<li><span>${esc(causaNome(c.causa === 'sem' ? null : c.causa))}</span><b>${c.n}</b>${ve && Number(c.custo) ? `<small>${brl(c.custo)}</small>` : ''}</li>`).join('')}</ul></section>
      <section class="bloco"><h2>Por quem fez o serviço original</h2><ul class="rf6-barras">${(r.tecnicos || []).map((t) => `<li><span>${esc(t.nome || 'Sem técnico')}</span><b>${t.n}</b>${Number(t.do_tecnico) ? `<small>${plural(Number(t.do_tecnico), 'por serviço mal feito', 'por serviço mal feito')}</small>` : ''}</li>`).join('')}</ul></section></div>` : ''}
      <section class="bloco-p"><h2>Fila <span>${l.length}</span></h2>${l.length ? `<ul class="rf6-rets">${l.map((x) => linhaG(x, ve)).join('')}</ul>` : `<p class="vazio">Nenhum retorno em garantia neste período.${nv ? ' Quando um serviço voltar, abra o retorno aqui ou no próprio pedido entregue.' : ''}</p>`}</section>`;
  },
  acoes: { g6Novo: () => registrarRetorno(), g6Causa(b) { const x = (G6.r?.lista || []).find((y) => y.id === b.dataset.id); if (x) marcarCausa({ id: x.id, numero: x.numero }, lerG); } },
  muda(t) { if (t.matches('[data-g6per]')) { G6.per = Number(t.value); G6.r = null; desenhar(true); lerG(); } },
};

// ================================================================ ficha do aparelho e leitura da etiqueta (#/rf-aparelhos)
const FIC = new Map(); // aparelho -> { f (ficha), h (histórico), erro }
const temLeitor = () => typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;
const CAM = { s: null, t: null };
function paraCamera() { clearInterval(CAM.t); CAM.t = null; CAM.s?.getTracks().forEach((x) => x.stop()); CAM.s = null; const v = document.querySelector('.rf6-cam'); if (v) v.hidden = true; }
async function abrirCodigo(t) {
  const k = codigoLido(t); if (!k) throw new Error('O código tem 6 letras e números. Confira na etiqueta.');
  const id = await S.api.rpc('rf_achar', { p_espaco: S.espaco, p_codigo: k }); paraCamera(); ir('#/rf-aparelhos/' + id);
}
async function lerFicha(id) {
  try { const [f, h] = await Promise.all([S.api.rpc('rf_ficha', { p_equipamento: id }), S.api.rpc('aparelho_historico', { p_equipamento: id }).catch(() => null)]); FIC.set(id, { f, h }); }
  catch (e) { FIC.set(id, { erro: e.message }); }
  if (location.hash.includes(id)) desenhar(true);
}
const dado = (n, v) => (v ? `<div><dt>${n}</dt><dd>${esc(v)}</dd></div>` : '');
function fichaHTML(id) {
  const x = FIC.get(id);
  if (!x) return '<p class="nada">Abrindo a ficha…</p>';
  if (x.erro) return `<header class="cab"><h1>Ficha do aparelho</h1></header><p class="erro">${esc(x.erro)}</p><p><a href="#/rf-aparelhos">Ler outra etiqueta</a></p>`;
  const { f, h } = x, a = f.aparelho, e = a.extra || {}, ed = f.edita && S.ctx.grava;
  const servs = (h?.servicos || []).slice(0, 12);
  return `<header class="cab"><div>${vertudo() ? `<a class="volta" href="#/cliente/${esc(a.cliente_id)}">${ico('voltar')}${esc(a.cliente || 'Cliente')}</a>` : '<a class="volta" href="#/agenda">' + ico('voltar') + 'Agenda</a>'}<h1>${esc(a.nome)}</h1><p>${esc([a.cliente, a.local, e.etiqueta].filter(Boolean).join(' · '))}${a.desativado ? `. <b class="tarde">Saiu em ${dataBR(a.desativado)}</b>` : ''}</p></div><div class="cab-dir"><a class="bt" href="#/rf-aparelhos">${ico('busca')}Ler outra etiqueta</a></div></header>
  <div class="rf6-ficha">
    <section class="bloco"><h2>Ficha técnica</h2><dl class="fatos">${dado('Fabricante', a.marca)}${dado('Modelo', e.modelo)}${dado('Capacidade', e.btu && `${e.btu} BTU`)}${dado('Número de série', a.serie)}${dado('Fluido', e.gas)}${dado('Tensão', e.tensao)}${dado('Tipo', e.tipo)}${dado('Andar', e.andar)}${dado('Onde está', e.local)}${dado('Instalado em', a.instalado && dataBR(a.instalado))}${dado('Próxima manutenção', a.proxima && dataBR(a.proxima))}</dl>
      ${![a.marca, e.modelo, e.btu, a.serie, e.gas, e.tensao].some(Boolean) ? '<p class="nada">Nada preenchido ainda.</p>' : ''}${ed ? `<button class="bt" data-a="f6Edita">${ico('ajustes')}Preencher a ficha</button> <button class="bt" data-a="f9Onde">${ico('local')}Andar e ambiente</button>` : ''}</section>
    <section class="bloco"><h2>Foto da etiqueta de fábrica</h2>${f.foto ? `<img class="rf6-foto" src="${esc(f.foto)}" alt="Etiqueta de fábrica de ${esc(a.nome)}"><p class="dica">Tirada em ${dataBR(f.foto_em)}${f.foto_por ? ` por ${esc(f.foto_por)}` : ''}.</p>` : '<p class="nada">Sem foto ainda. A etiqueta de fábrica tem modelo, série, fluido e tensão.</p>'}
      ${ed ? `<label class="bt poe-foto">${ico('foto')}${f.foto ? 'Tirar outra foto' : 'Tirar foto da etiqueta'}<input type="file" accept="image/*" capture="environment" data-f6foto class="so-leitor"></label>` : ''}</section>
    <section class="bloco"><h2>Etiqueta para colar no aparelho</h2>${f.codigo ? `<div class="rf6-etq-tela">${etiquetaHTML({ ...a, ...e, codigo: f.codigo }, { qr: qrSVG(linkEtiqueta(location.href, f.codigo), 'QR que abre a ficha deste aparelho'), empresa: S.cfg.nome, telefone: S.cfg.telefone })}</div><p class="dica">Código ${esc(codigoBonito(f.codigo))}. A câmera do celular lê o QR e abre esta ficha.</p><button class="bt" data-a="f6Imprime">${ico('imprimir')}Imprimir etiqueta</button>` : `<p class="nada">Este aparelho ainda não tem etiqueta.</p>${S.ctx.grava ? `<button class="bt bt-pri" data-a="f6Cria">${ico('mais')}Criar o código e a etiqueta</button>` : ''}`}</section>
    <section class="bloco"><h2>Gás e pressões</h2><button class="bt" data-a="rf7GasAp" data-id="${esc(a.id)}">Ver o histórico de gás</button></section>
    <section class="bloco"><h2>Peças trocadas <span>${f.pecas.length}</span></h2>${f.pecas.length ? `<ol class="rf-linha rf6-pecas">${f.pecas.map((p) => `<li><b>${dataBR(p.data)}</b><span>${esc(p.componente)}${p.descricao ? ` <small>${esc(p.descricao)}</small>` : ''}</span><small>${p.pedido_id ? `<a href="#/pedido/${esc(p.pedido_id)}">OS ${esc(p.numero)}</a>` : 'Sem OS'}${p.tecnico ? `, ${esc(p.tecnico)}` : ''}${p.garantia ? ', na garantia' : ''}${p.apaga && S.ctx.grava ? ` <button class="link perigo" data-a="f6TiraP" data-id="${esc(p.id)}">tirar</button>` : ''}</small></li>`).join('')}</ol>` : '<p class="nada">Nenhuma peça trocada registrada. O técnico registra na OS, em “Peça trocada”.</p>'}</section>
    <section class="bloco rf6-larga"><h2>Serviços neste aparelho</h2>${servs.length ? `<ol class="rf-linha">${servs.map((s) => `<li class="${s.etapa === 'concluido' ? '' : 'rf-aberto'}"><b>${dataBR(s.quando)}</b><span><a href="#/pedido/${esc(s.id)}">Pedido ${esc(s.numero)}</a>: ${esc(s.titulo)}</span><small>${esc(s.tecnico || '')}${s.etapa !== 'concluido' ? ', ainda aberto' : ''}</small></li>`).join('')}</ol>` : '<p class="nada">Nenhum serviço registrado neste aparelho.</p>'}</section>
  </div>`;
}
function editarFicha(id) {
  const { f } = FIC.get(id) || {}; if (!f) return; const a = f.aparelho, e = a.extra || {};
  janela({ titulo: `Ficha: ${a.nome}`, botao: 'Salvar a ficha', corpo: `<p class="dica">Tudo opcional. Copie da etiqueta de fábrica.</p><div class="dois"><label>Fabricante<input name="marca" maxlength="80" value="${esc(a.marca || '')}" placeholder="Ex.: Midea"></label><label>Modelo<input name="modelo" maxlength="60" value="${esc(e.modelo || '')}" placeholder="Ex.: 42MACA12S5"></label></div>
    <div class="dois"><label>Capacidade (BTU)${sel('btu', BTUS, e.btu)}</label><label>Número de série<input name="serie" maxlength="80" value="${esc(a.serie || '')}"></label></div>
    <div class="dois"><label>Fluido (gás)${sel('gas', FLUIDOS, e.gas)}</label><label>Tensão${sel('tensao', TENSOES, e.tensao)}</label></div>`,
  async envia(d) { const r = await S.api.rpc('rf_ficha_salvar', { p_equipamento: id, p: { marca: d.marca, modelo: d.modelo, btu: d.btu, serie: d.serie, gas: d.gas, tensao: d.tensao } }); toast(r?.mudou?.length ? `Ficha salva: ${r.mudou.join(', ')}` : 'Nada mudou'); await carregar('equipamentos').catch(() => {}); await lerFicha(id); } });
}
const telaAp = {
  entra({ a, q }) {
    paraCamera();
    const c = q?.get('c');
    if (c) { abrirCodigo(c).catch((e) => { toast(e.message, 'erro'); history.replaceState(null, '', '#/rf-aparelhos'); desenhar(true); }); return; }
    if (a) lerFicha(a);
  },
  render({ a, q }) {
    if (q?.get('c')) return '<p class="nada">Abrindo a ficha do aparelho…</p>';
    if (a) return fichaHTML(a);
    return `<header class="cab"><div><h1>Ler a etiqueta do aparelho</h1><p>Aponte a câmera para o QR colado na máquina, ou digite o código de 6 letras e números.</p></div></header>
    <section class="bloco-p rf6-ler">${temLeitor() ? `<button class="bt bt-pri bt-cheio" data-a="f6Cam">${ico('foto')}Ler com a câmera</button><div class="rf6-cam" hidden><video playsinline muted aria-label="Imagem da câmera"></video><button class="bt" data-a="f6Para">Parar a câmera</button></div>` : '<p class="dica">Pela câmera do celular: abra a câmera, aponte para o QR da etiqueta e toque no link que aparecer.</p>'}
      <form data-f="f6Cod" class="rf6-cod"><label for="f6c">Código da etiqueta</label><div class="linha-f"><input id="f6c" name="c" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Ex.: K7P-2QX" required><button class="bt bt-pri">Abrir</button></div></form>
      <p class="dica">${vertudo() ? 'Para imprimir a etiqueta de um aparelho, abra o cliente e toque em “Ficha e etiqueta”.' : 'Abre os aparelhos dos clientes que estão na sua agenda.'}</p></section>${buscaAparelho()}`;
  },
  depois(t, { a }) { if (!a) { ligaBusca(t); setTimeout(() => t.querySelector('#f6c')?.focus({ preventScroll: true }), 0); } },
  envia: { f6Cod: (d) => abrirCodigo(d.c) },
  acoes: {
    rf7GasAp: (b) => gasDoAparelho(b.dataset.id),
    async f6Cam() {
      const box = document.querySelector('.rf6-cam'), v = box?.querySelector('video'); if (!v) return;
      try { CAM.s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch { throw new Error('Não deu para abrir a câmera. Libere a câmera no navegador ou digite o código.'); }
      box.hidden = false; v.srcObject = CAM.s; await v.play().catch(() => {});
      const det = new window.BarcodeDetector({ formats: ['qr_code'] }); let ocupado = false;
      CAM.t = setInterval(async () => { if (ocupado || !CAM.s) return; ocupado = true; try { const r = await det.detect(v); const k = r.map((x) => codigoLido(x.rawValue)).find(Boolean); if (k) { paraCamera(); await abrirCodigo(k).catch((e) => toast(e.message, 'erro')); } } catch { /* tenta de novo */ } finally { ocupado = false; } }, 350);
    },
    f6Para: () => paraCamera(),
    f6Edita: (b, { a }) => editarFicha(a),
    f9Onde(b, { a }) { editarOnde(FIC.get(a).f.aparelho, () => lerFicha(a)); },
    async f6Cria(b, { a }) { await S.api.rpc('rf_etiqueta', { p_equipamento: a }); toast('Código criado: imprima a etiqueta e cole no aparelho'); await lerFicha(a); },
    f6Imprime(b, { a }) { const { f } = FIC.get(a) || {}; if (!f?.codigo) return; papel(`<div class="rf6-folha-etq">${etiquetaHTML({ ...f.aparelho, ...(f.aparelho.extra || {}), codigo: f.codigo }, { qr: qrSVG(linkEtiqueta(location.href, f.codigo), 'QR do aparelho'), empresa: S.cfg.nome, telefone: S.cfg.telefone })}</div>`); },
    async f6TiraP(b, { a }) { if (!(await confirma('Tirar este registro de peça?', 'Use só se foi lançado por engano.', 'Tirar registro'))) return; await S.api.rpc('rf_peca_apagar', { p_id: b.dataset.id }); toast('Registro tirado'); await lerFicha(a); },
  },
  async muda(t, { a }) {
    if (!t.matches('[data-f6foto]') || !t.files?.[0]) return;
    try { const x = t.files[0]; toast('Enviando a foto…'); await S.api.rpc('rf_ficha_salvar', { p_equipamento: a, p: { foto: await encolhe(x, 1280, 390000), mini: await encolhe(x, 180, 15500, true) } }); toast('Foto da etiqueta salva'); await lerFicha(a); }
    catch (e) { toast(e.message, 'erro'); }
  },
  podeSair() { paraCamera(); return true; },
};

// ================================================================ início: PMOC do mês atrasado
const PM = { r: null, vez: null };
export function avisoPmocMes() {
  if (!eRefri() || !vertudo() || !S.api || !S.espaco) return '';
  if (!PM.vez) PM.vez = (S.api.quieto || S.api).rpc('rf_pmoc_mes', { p_espaco: S.espaco }).then((r) => { PM.r = r; desenhar(true); }).catch(() => { PM.vez = null; });
  const r = PM.r, l = r?.lista || []; if (!l.length) return '';
  return `<section class="bloco-p rf-alertas rf6-mes" aria-label="PMOC do mês atrasado"><h2>PMOC do mês atrasado <small>${esc(faltamTexto(Number(r.faltam)))}</small></h2><ul>${l.slice(0, 8).map((k) => `<li class="venceu"><a href="${k.pedido_id ? `#/pedido/${esc(k.pedido_id)}` : '#/pmoc'}"><b>Contrato ${esc(k.numero)}, ${esc(k.cliente)}</b><span>${esc(SIT_MES[k.situacao] || '')}${k.agendado && k.situacao === 'passou' ? ` (era ${dataBR(k.agendado)})` : ''}${k.tecnico ? `. Técnico: ${esc(k.tecnico)}` : ''}</span></a></li>`).join('')}</ul>${l.length > 8 ? `<p class="dica">E mais ${l.length - 8} na tela PMOC.</p>` : ''}</section>`;
}
export const esquecePmocMes = () => { PM.vez = null; };

// ================================================================ lembrete de limpeza: histórico, resposta do cliente e uma vez por dia
const LB = { l: null };
export const lerLembretes = () => (vertudo() && S.api && S.espaco ? S.api.rpc('rf_lembretes', { p_espaco: S.espaco }).then((r) => { LB.l = r || []; return LB.l; }).catch(() => LB.l || []) : Promise.resolve([]));
export const ultimoLembrete = (limpeza) => (LB.l || []).find((x) => x.limpeza_id === limpeza) || null;
export const hojeDoCliente = (cliente) => lembradoHoje(LB.l, cliente, hoje());
const linhaLb = (y) => `<li><b>${dataBR(y.em)} às ${horaBR(y.em)}</b><span>${esc(y.por || 'Alguém da equipe')}${y.aparelho ? `, ${esc(y.aparelho)}` : ''}</span><small class="rf6-resp rf6-r-${esc(y.resposta || 'sem')}">${esc(respostaNome(y.resposta))}${y.obs ? `: ${esc(y.obs)}` : ''}</small></li>`;
export async function lembrarLimpeza(x, { depois, aoQuerer } = {}) {
  await lerLembretes();
  const hj = hojeDoCliente(x.cliente_id), antes = (LB.l || []).filter((y) => y.cliente_id === x.cliente_id).slice(0, 6);
  if (hj?.resposta) return janela({ titulo: `Lembrete de ${x.cliente}`, botao: '', corpo: `<p class="serv-alerta">${esc(hj.por || 'Alguém da equipe')} já lembrou este cliente hoje, às ${horaBR(hj.em)}. Resposta: ${esc(respostaNome(hj.resposta).toLowerCase())}.</p><p class="dica">Amanhã dá para lembrar de novo.</p>${antes.length ? `<ol class="rf-linha rf6-lbs">${antes.map(linhaLb).join('')}</ol>` : ''}` });
  const msg = textoLembrete({ cliente: x.cliente, aparelho: x.aparelho, feito: x.feito, servico: x.servico, empresa: S.cfg.nome });
  janela({ titulo: `Lembrar ${x.cliente}`, botao: hj ? 'Anotar a resposta' : 'Salvar o lembrete', corpo: `${hj ? `<p class="serv-alerta">${esc(hj.por || 'Alguém da equipe')} já lembrou este cliente hoje, às ${horaBR(hj.em)}. Falta anotar o que ele respondeu.</p>` : `<p>${x.telefone ? `<button type="button" class="bt bt-pri" data-zap>${ico('zap')}Abrir o WhatsApp com a mensagem</button>` : 'Sem WhatsApp cadastrado: ligue ou fale pessoalmente.'}</p><p class="dica">Mandou? Salve aqui para ninguém lembrar de novo hoje. A resposta pode ficar para depois.</p>`}
    <fieldset class="rf-esc"><legend>O que o cliente respondeu</legend><div class="rf-chips rf-col">${RESPOSTAS.filter(([k]) => !hj || k).map(([k, n]) => `<label class="rf-chip"><input type="radio" name="resposta" value="${k}" class="so-leitor" ${!hj && !k ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div></fieldset>
    <label>Se for “Agora não”, lembrar de novo em<input type="date" name="data" min="${maisDias(hoje(), 1)}" max="${maisDias(hoje(), 400)}" value="${maisDias(hoje(), 30)}"></label>
    <label>Anotação <small>opcional</small><input name="obs" maxlength="300" autocomplete="off" placeholder="Ex.: pediu para ligar depois das 18h"></label>
    ${antes.length ? `<h3 class="rf6-sub">Já lembrado ${plural(antes.length, 'vez', 'vezes')}</h3><ol class="rf-linha rf6-lbs">${antes.map(linhaLb).join('')}</ol>` : '<p class="dica">Primeira vez que este cliente é lembrado.</p>'}`,
  aoAbrir(d) { d.querySelector('[data-zap]')?.addEventListener('click', () => zap(x.telefone, msg)); },
  async envia(d) {
    if (hj && !d.resposta) throw new Error('Escolha o que o cliente respondeu.');
    const r = await S.api.rpc('rf_lembrar', { p_limpeza: x.id, p: { resposta: d.resposta || null, obs: d.obs, ...(d.resposta === 'nao_agora' ? { data: d.data } : {}) } });
    toast(r.fechado ? 'O cliente não quer mais: saiu da lista' : d.resposta === 'nao_agora' ? `Fica para ${dataBR(r.vence)}` : d.resposta ? `Anotado: ${respostaNome(d.resposta).toLowerCase()}` : 'Lembrete salvo. Anote a resposta quando o cliente responder');
    await lerLembretes(); LC.delete(x.cliente_id); if (depois) await depois(); if (d.resposta === 'quer') aoQuerer?.();
  } });
}

// ---------------------------------------------------------------- no cliente: aparelhos (ficha e etiqueta) e os lembretes já feitos
const LC = new Map();
export function blocoClienteRf(c) {
  if (!eRefri() || !c?.id) return '';
  const aps = (S.D.equipamentos || []).filter((e) => e.cliente_id === c.id && !e.desativado), partes = [];
  if (aps.length) partes.push(`<section class="bloco rf6-cli"><h2>Ficha e etiqueta dos aparelhos</h2><ul class="curta">${aps.map((e) => `<li><a href="#/rf-aparelhos/${esc(e.id)}"><b>${esc(e.nome)}</b></a></li>`).join('')}</ul></section>`);
  if (vertudo()) {
    if (!LC.has(c.id) && S.api && S.espaco) { LC.set(c.id, null); S.api.rpc('rf_lembretes', { p_espaco: S.espaco, p_cliente: c.id }).then((r) => { LC.set(c.id, r || []); if (location.hash.includes(c.id)) desenhar(true); }).catch(() => LC.set(c.id, [])); }
    const l = LC.get(c.id);
    if (l?.length) { const hj = lembradoHoje(l, c.id, hoje()); partes.push(`<section class="bloco rf6-cli"><h2>Lembretes de limpeza <span>${l.length}</span></h2>${hj ? `<p class="serv-alerta">Já lembrado hoje por ${esc(hj.por || 'alguém da equipe')}, às ${horaBR(hj.em)}. Não lembre de novo hoje.</p>` : ''}<ol class="rf-linha rf6-lbs">${l.slice(0, 6).map(linhaLb).join('')}</ol>${l.length > 6 ? `<p class="dica">E mais ${l.length - 6} antes.</p>` : ''}</section>`); }
  }
  return partes.join('');
}

// ================================================================ ferramentas com o técnico (#/rf-ferramentas)
const FE = { r: null, vez: 0, f: 'todas', erro: '' };
async function lerFe() { const v = ++FE.vez; try { const r = await S.api.rpc('rf_ferramentas', { p_espaco: S.espaco }); if (v !== FE.vez) return; FE.r = r; FE.erro = ''; } catch (e) { if (v === FE.vez) FE.erro = e.message; } if (ehTela('rf-ferramentas')) desenhar(true); }
const FILTROS_F = [['todas', 'Todas'], ['fora', 'Com técnicos'], ['dentro', 'Na empresa'], ['minhas', 'Comigo']];
function editarFerr(x) {
  janela({ titulo: x ? `Editar: ${x.nome}` : 'Nova ferramenta', botao: x ? 'Salvar' : 'Cadastrar', corpo: `<label>Nome<input name="nome" required minlength="2" maxlength="80" value="${esc(x?.nome || '')}" placeholder="Ex.: Manifold digital Testo 550" autofocus></label>
    <div class="dois"><label>Tipo<select name="tipo">${['', ...TIPOS_FERR].map((t) => `<option value="${esc(t)}" ${t === (x?.tipo || '') ? 'selected' : ''}>${t ? esc(t) : 'Escolha'}</option>`).join('')}</select></label><label>Número ou patrimônio<input name="codigo" maxlength="60" value="${esc(x?.codigo || '')}" placeholder="Ex.: F-03"></label></div>
    <label>Anotação<input name="obs" maxlength="300" value="${esc(x?.obs || '')}" placeholder="Ex.: calibrado em março"></label>${x ? `<label class="caixinha"><input type="checkbox" name="fora" ${x.ativo ? '' : 'checked'}><span>Tirar da lista<small>Quebrou, perdeu ou vendeu. O histórico fica.</small></span></label>` : ''}`,
  async envia(d) { await S.api.rpc('rf_ferramenta_salvar', { p_espaco: S.espaco, p: { id: x?.id || null, nome: d.nome, tipo: d.tipo, codigo: d.codigo, obs: d.obs, ativo: x ? !d.fora : true } }); toast(x ? 'Ferramenta salva' : 'Ferramenta cadastrada'); await lerFe(); } });
}
function entregar(x) {
  const pessoas = (S.ctx.equipe || []).slice().sort((a, b) => (b.cargo === 'tecnico') - (a.cargo === 'tecnico') || a.nome.localeCompare(b.nome));
  janela({ titulo: `Entregar: ${x.nome}`, botao: 'Registrar a entrega', corpo: `<label>Quem vai levar<select name="pessoa" required><option value="">Escolha</option>${pessoas.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}${p.cargo === 'tecnico' ? ' (técnico)' : ''}</option>`).join('')}</select></label><label>Como saiu <small>opcional</small><input name="obs" maxlength="300" placeholder="Ex.: com maleta e 3 mangueiras"></label>`,
  async envia(d) { await S.api.rpc('rf_ferramenta_mover', { p_id: x.id, p: { acao: 'entrega', pessoa: d.pessoa, obs: d.obs } }); toast(`Entregue a ${nomeEq(d.pessoa)}`); await lerFe(); } });
}
function devolver(x) {
  janela({ titulo: `Devolução: ${x.nome}`, botao: 'Registrar a devolução', corpo: `<p>Está com <b>${esc(x.com_nome || 'alguém')}</b> desde ${dataBR(x.desde)}.</p><label>Como voltou <small>opcional</small><input name="obs" maxlength="300" placeholder="Ex.: voltou sem uma mangueira"></label>`,
  async envia(d) { await S.api.rpc('rf_ferramenta_mover', { p_id: x.id, p: { acao: 'devolucao', obs: d.obs } }); toast('Devolução registrada'); await lerFe(); } });
}
const linhaF = (x, cuida) => { const d = diasCom(x.desde, hoje()), ult = (x.mov || [])[0];
  return `<li class="rf6-fe ${x.ativo ? '' : 'rf6-fora'} ${x.com === S.ctx.eu ? 'rf6-minha' : ''}"><div><b>${esc(x.nome)}</b><small>${esc([x.tipo, x.codigo && `nº ${x.codigo}`].filter(Boolean).join(' · '))}</small>
    <span class="rf6-com ${x.com ? 'rf6-fora-emp' : ''}">${!x.ativo ? 'Fora da lista' : x.com ? `Com ${esc(x.com === S.ctx.eu ? 'você' : x.com_nome || 'alguém')} desde ${dataBR(x.desde)} (${plural(d, 'dia', 'dias')})` : 'Na empresa'}</span>
    ${ult ? `<small>Último registro: ${ult.acao === 'entrega' ? `entregue a ${esc(ult.pessoa || '')}` : `devolvido por ${esc(ult.pessoa || '')}`} em ${dataBR(ult.em)}, por ${esc(ult.por || '')}${ult.obs ? `. ${esc(ult.obs)}` : ''}</small>` : ''}${x.obs ? `<small>${esc(x.obs)}</small>` : ''}</div>
    ${cuida ? `<div class="rf6-fe-b">${x.ativo ? (x.com ? `<button class="bt bt-mini" data-a="feDev" data-id="${esc(x.id)}">Devolveu</button>` : `<button class="bt bt-mini bt-pri" data-a="feEnt" data-id="${esc(x.id)}">Entregar</button>`) : ''}<button class="link" data-a="feEd" data-id="${esc(x.id)}">Editar</button>${(x.mov || []).length > 1 ? `<button class="link" data-a="feHist" data-id="${esc(x.id)}">Histórico</button>` : ''}</div>` : ''}</li>`; };
const telaFe = {
  entra() { FE.r = null; FE.erro = ''; if (S.ctx.cargo === 'tecnico') FE.f = 'minhas'; lerFe(); },
  render() {
    const r = FE.r, cuida = !!r?.cuida;
    const cab = `<header class="cab"><div><h1>Ferramentas e instrumentos</h1><p>Com quem está cada manifold, bomba de vácuo e alicate, desde quando, com a entrega e a devolução registradas.</p></div><div class="cab-dir">${cuida ? `<button class="bt bt-pri" data-a="feNova">${ico('mais')}Nova ferramenta</button>` : ''}</div></header>`;
    if (FE.erro) return `${cab}<p class="erro">${esc(FE.erro)}</p>`;
    if (!r) return `${cab}<p class="nada">Buscando as ferramentas…</p>`;
    const at = r.lista.filter((x) => x.ativo), fora = at.filter((x) => x.com), minhas = at.filter((x) => x.com === S.ctx.eu);
    const l = { todas: r.lista, fora, dentro: at.filter((x) => !x.com), minhas }[FE.f] || r.lista;
    return `${cab}<div class="tres-n"><div><b>${at.length}</b><span>ferramentas</span></div><div><b>${fora.length}</b><span>com técnicos</span></div><div><b>${at.length - fora.length}</b><span>na empresa</span></div>${minhas.length || S.ctx.cargo === 'tecnico' ? `<div><b>${minhas.length}</b><span>com você</span></div>` : ''}</div>
      <section class="bloco-p"><div class="troca" role="group" aria-label="Quais mostrar">${FILTROS_F.map(([k, n]) => `<button data-a="feF" data-f="${k}" aria-pressed="${FE.f === k}">${n}</button>`).join('')}</div>
      ${l.length ? `<ul class="curta rf6-fes">${l.map((x) => linhaF(x, cuida)).join('')}</ul>` : `<p class="vazio">${FE.f === 'minhas' ? 'Nenhuma ferramenta registrada com você.' : r.lista.length ? 'Nenhuma nesta lista.' : `Nenhuma ferramenta cadastrada.${cuida ? ' Cadastre o manifold, a bomba de vácuo, o alicate amperímetro e o que mais sai com a equipe.' : ''}`}</p>`}</section>`;
  },
  acoes: {
    feNova: () => editarFerr(null), feF(b) { FE.f = b.dataset.f; desenhar(true); },
    feEd(b) { editarFerr(FE.r.lista.find((x) => x.id === b.dataset.id)); }, feEnt(b) { entregar(FE.r.lista.find((x) => x.id === b.dataset.id)); }, feDev(b) { devolver(FE.r.lista.find((x) => x.id === b.dataset.id)); },
    feHist(b) { const x = FE.r.lista.find((y) => y.id === b.dataset.id); janela({ titulo: `Histórico: ${x.nome}`, botao: '', corpo: `<ol class="rf-linha">${x.mov.map((m) => `<li><b>${dataBR(m.em)} às ${horaBR(m.em)}</b><span>${m.acao === 'entrega' ? `Entregue a ${esc(m.pessoa || '')}` : `Devolvido por ${esc(m.pessoa || '')}`}</span><small>Registrado por ${esc(m.por || '')}${m.obs ? `. ${esc(m.obs)}` : ''}</small></li>`).join('')}</ol>` }); },
  },
};

export const rotas6 = { 'rf-garantias': ['Retornos em garantia', 'voltar', telaG], 'rf-aparelhos': ['Ficha do aparelho', 'busca', telaAp], 'rf-ferramentas': ['Ferramentas', 'itens', telaFe] };

// ================================================================ dados de exemplo (?ramo=refrigeracao)
// garantias com causa e gás sem cobrar, ficha com etiqueta e foto, peças trocadas, 2 contratos de PMOC a mais (um atrasado no mês),
// lembretes com resposta e as ferramentas com a equipe
export async function demo6(api, { ESPACO, H, em, T1, T2, sql }) {
  const um = async (q, a) => (await sql(q, a)).rows[0];
  const C = Object.fromEntries((await api.listar('clientes')).map((c) => [c.nome, c.id])), I = Object.fromEntries((await api.listar('itens')).map((i) => [i.nome, i]));
  // logo da empresa (sai no plano PMOC, no relatório e no comprovante): desenhado na hora, em PNG
  if (typeof document !== 'undefined') try { const cv = document.createElement('canvas'); cv.width = 240; cv.height = 80; const g = cv.getContext('2d'); g.fillStyle = '#0f3d75'; g.fillRect(0, 0, 240, 80); g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); g.moveTo(22, 22); g.lineTo(40, 58); g.lineTo(58, 22); g.stroke(); g.fillStyle = '#fff'; g.font = 'bold 30px Arial'; g.fillText('VENTO SUL', 74, 51, 150);
    await api.alterar('config', ESPACO, { logo: cv.toDataURL('image/png') }); } catch (e) { console.warn('logo do exemplo não entrou:', e.message); }
  // ficha: tensão nos aparelhos da clínica, etiqueta com código em todos e foto da etiqueta de fábrica no primeiro
  const cli = C['Clínica Sorriso'], aps = (await api.listar('equipamentos')).filter((e) => e.cliente_id === cli && !e.desativado).sort((a, b) => a.nome.localeCompare(b.nome));
  for (const a of aps) { await sql("update ans_equipamentos set extra = extra || '{\"tensao\":\"220 V\"}'::jsonb where id = $1", [a.id]); await api.rpc('rf_etiqueta', { p_equipamento: a.id }).catch(() => {}); }
  const a1 = aps.find((a) => /Consultório 1/.test(a.nome)) || aps[0], a3 = aps.find((a) => /Recepção/.test(a.nome)) || aps[1];
  if (a1 && typeof document !== 'undefined') {
    try { const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360; const g = cv.getContext('2d'); g.fillStyle = '#f3f3ef'; g.fillRect(0, 0, 640, 360); g.strokeStyle = '#222'; g.lineWidth = 4; g.strokeRect(14, 14, 612, 332); g.fillStyle = '#111';
      const ls = [['bold 34px Arial', 'Midea  SPLIT INVERTER', 66], ['22px Arial', 'Modelo: 42MACA12S5', 120], ['22px Arial', 'Capacidade: 12.000 BTU/h', 160], ['22px Arial', 'Fluido: R-410A   Carga: 0,74 kg', 200], ['22px Arial', 'Tensão: 220 V ~ 60 Hz', 240], ['22px Arial', 'Nº de série: SN48210', 280], ['16px Arial', 'Fabricado em 01/2024', 322]];
      for (const [f, t, y] of ls) { g.font = f; g.fillText(t, 36, y); }
      const foto = cv.toDataURL('image/jpeg', 0.8), mini = (() => { const m = document.createElement('canvas'); m.width = 180; m.height = 101; m.getContext('2d').drawImage(cv, 0, 0, 180, 101); return m.toDataURL('image/jpeg', 0.7); })();
      await sql('update ans_rf_ficha set foto = $2, mini = $3, foto_em = now() - interval \'28 days\', foto_por = $4 where equipamento_id = $1', [a1.id, foto, mini, T1]); } catch (e) { console.warn('foto da etiqueta do exemplo não entrou:', e.message); }
  }
  // peças trocadas: capacitor na recepção (visita de PMOC de 28 dias atrás), compressor no consultório 2 antigo e placa num avulso
  const vis = await um("select id, responsavel from ans_pedidos where espaco = $1 and cliente_id = $2 and contrato_id is not null and etapa = 'concluido' order by concluido_em desc limit 1", [ESPACO, cli]);
  const velho = (await api.listar('equipamentos')).find((e) => e.cliente_id === cli && e.desativado);
  const peca = (eq, ped, comp, desc, d, por) => sql('insert into ans_rf_pecas (espaco, equipamento_id, pedido_id, componente, descricao, data, por, em) values ($1,$2,$3,$4,$5,$6::date,$7, $6::date + time \'11:00\')', [ESPACO, eq, ped, comp, desc, maisDias(H, d), por]);
  if (vis && a3) { await peca(a3.id, vis.id, 'Capacitor', 'Capacitor 45 µF 440 V, o antigo estufou', -28, vis.responsavel); await peca(a3.id, vis.id, 'Sensor de temperatura', 'Sensor do ambiente, 10 kΩ', -28, vis.responsavel); }
  if (velho && vis) await peca(velho.id, vis.id, 'Compressor', 'Compressor rotativo travado; aparelho trocado depois', -40, T2);
  // garantias: causa nos retornos do exemplo e 0,5 kg de gás sem cobrar no retorno da instalação do Otávio
  const rets = (await sql('select g.id, o.titulo, g.garantia_cobra, g.etapa from ans_pedidos g join ans_pedidos o on o.id = g.garantia_de where g.espaco = $1 order by g.criado', [ESPACO])).rows;
  const gas = I['Gás R-410A (kg)'];
  for (const r of rets) {
    if (/Instalação/.test(r.titulo) && !r.garantia_cobra && ['fila', 'fazendo', 'pronto'].includes(r.etapa)) { if (gas) await api.rpc('rf_garantia_material', { p_pedido: r.id, p_itens: [{ item_id: gas.id, qtd: 0.5 }] }).catch((e) => console.warn('gás da garantia:', e.message)); await api.rpc('rf_garantia_causa', { p_pedido: r.id, p: { causa: 'tecnico', obs: 'Porca do flange mal apertada: vazou gás e pingou na parede' } }).catch(() => {}); }
    else if (/Limpeza de 2 splits/.test(r.titulo)) await api.rpc('rf_garantia_causa', { p_pedido: r.id, p: { causa: 'aparelho', obs: 'Rolamento do ventilador da condensadora gasto' } }).catch(() => {});
  }
  // mais um retorno aberto hoje, de uma limpeza da semana passada, ainda sem causa
  const lp = await um("select id from ans_pedidos where espaco = $1 and titulo = 'Limpeza do split da recepção' and etapa = 'concluido' limit 1", [ESPACO]);
  if (lp) await api.rpc('voltou_garantia', { p_pedido: lp.id, p: { motivo: 'Cheiro ruim quando liga, mesmo depois da limpeza', responsavel: T1 } }).catch(() => {});
  // PMOC: a escola (visita do mês sem agendar) e o mercado (a visita era anteontem e não foi feita). Com a clínica, são 3 contratos de PMOC
  const mi = H.slice(0, 8) + '01', inicio = (() => { const d = new Date(mi + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 3); return d.toISOString().slice(0, 10); })(), prox = (() => { const d = new Date(mi + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); })();
  for (const [c, t, eqs] of [['Escola Girassol', 'PMOC mensal: 12 salas', 12], ['Mercado Bom Dia', 'PMOC mensal: loja e câmara fria', 6]]) {
    if (!C[c]) continue;
    const k = await api.rpc('salvar_contrato', { p_espaco: ESPACO, p: { titulo: t, cliente_id: C[c], cada_meses: 1, inicio, proxima: prox, hora: '08:00', duracao: 180, valor: eqs * 45, dia_cobranca: 10, responsavel: c === 'Escola Girassol' ? T2 : T1, itens: [{ item_id: I['Visita técnica']?.id, descricao: 'Visita técnica', qtd: 1 }] } }).catch((e) => { console.warn('contrato de PMOC do exemplo:', e.message); return null; });
    if (!k) continue;
    await api.rpc('pmoc_salvar', { p_contrato: k, p: { art: c === 'Escola Girassol' ? '28027230259876543' : '28027230255551234', area: c === 'Escola Girassol' ? '720 m²' : '310 m²', ocupantes: c === 'Escola Girassol' ? '380' : '60' } }).catch(() => {});
    if (c === 'Mercado Bom Dia') { const p = await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { titulo: t, tipo: 'servico', etapa: 'fila', cliente_id: C[c], responsavel: T1, agendado: em(-2, '08:00'), duracao: 180, itens: [{ item_id: I['Visita técnica']?.id, descricao: 'Visita técnica', qtd: 1, preco: 0 }] } }); await sql('update ans_pedidos set contrato_id = $2, contrato_data = $3::date, trava = null where id = $1', [p, k, H < maisDias(mi, 2) ? H : maisDias(mi, 1)]); }
  }
  // lembretes de limpeza: um "agora não" de 40 dias atrás e um de hoje ainda sem resposta (a lista mostra "já lembrado hoje")
  const lps = (await sql('select id, cliente_id from ans_rf_limpezas where espaco = $1 and fechado is null order by vence limit 3', [ESPACO])).rows;
  const quem = (S.ctx?.equipe || []).find((x) => x.cargo === 'equipe')?.id || T2;
  if (lps[0]) await sql("insert into ans_rf_lembretes (espaco, limpeza_id, cliente_id, em, dia, por, resposta, obs, respondido_em) values ($1,$2,$3, now() - interval '40 days', ($4::date - 40), $5, 'nao_agora', 'Pediu para lembrar depois das férias', now() - interval '40 days')", [ESPACO, lps[0].id, lps[0].cliente_id, H, quem]);
  if (lps[1]) { await sql("insert into ans_rf_lembretes (espaco, limpeza_id, cliente_id, em, dia, por) values ($1,$2,$3, now() - interval '2 hours', $4::date, $5)", [ESPACO, lps[1].id, lps[1].cliente_id, H, quem]); await sql("update ans_rf_limpezas set lembrado_em = now() - interval '2 hours', lembrado_por = $2, vezes = vezes + 1 where id = $1", [lps[1].id, quem]); }
  // ferramentas: duas com o Jonas, uma com o Davi, o resto na empresa
  const dono = (await um('select dono from nexo_espacos where id = $1', [ESPACO]))?.dono;
  for (const [nome, tipo, codigo, com, dias, obs] of [['Manifold digital Testo 550', 'Manifold', 'F-01', T1, 12, null], ['Bomba de vácuo 5 CFM', 'Bomba de vácuo', 'F-02', T2, 3, null], ['Alicate amperímetro Minipa', 'Alicate amperímetro', 'F-03', T1, 12, null], ['Balança de gás 100 kg', 'Balança de gás', 'F-04', null, 0, null], ['Vacuômetro digital', 'Vacuômetro', 'F-05', null, 0, 'Pilha trocada em novembro'], ['Detector de vazamento eletrônico', 'Detector de vazamento', 'F-06', null, 0, null], ['Flangeador excêntrico', 'Flangeador', 'F-07', null, 0, null]]) {
    const id = await api.rpc('rf_ferramenta_salvar', { p_espaco: ESPACO, p: { nome, tipo, codigo, obs } }).catch(() => null); if (!id) continue;
    if (com) { await sql("update ans_rf_ferramentas set com = $2, desde = now() - $3 * interval '1 day' where id = $1", [id, com, dias]); await sql("insert into ans_rf_ferr_mov (espaco, ferramenta_id, acao, pessoa, por, em, obs) values ($1,$2,'entrega',$3,$4, now() - $5 * interval '1 day', $6)", [ESPACO, id, com, dono, dias, codigo === 'F-01' ? 'Com maleta e 3 mangueiras' : null]); }
    else if (codigo === 'F-06') { await sql("insert into ans_rf_ferr_mov (espaco, ferramenta_id, acao, pessoa, por, em) values ($1,$2,'entrega',$3,$4, now() - interval '9 days'), ($1,$2,'devolucao',$3,$4, now() - interval '1 day')", [ESPACO, id, T2, dono]); }
  }
  PM.vez = null; GC.vez = null;
}

// ---------------------------------------------------------------- na lista "Limpezas vencendo": o que o cliente respondeu e se já foi lembrado hoje
export function resumoLembrete(x) {
  const u = ultimoLembrete(x.id), hj = hojeDoCliente(x.cliente_id);
  if (hj) return `<small class="rf6-hoje">Lembrado hoje às ${horaBR(hj.em)} por ${esc(hj.por || 'alguém da equipe')}. ${hj.resposta ? esc(respostaNome(hj.resposta)) : 'Falta anotar a resposta'}</small>`;
  return u?.resposta ? `<small>Resposta em ${dataBR(u.em)}: ${esc(respostaNome(u.resposta).toLowerCase())}${u.obs ? `. ${esc(u.obs)}` : ''}</small>` : '';
}
export const textoBotaoLembra = (x) => { const hj = hojeDoCliente(x.cliente_id); return !hj ? 'Lembrar o cliente' : hj.resposta ? 'Ver os lembretes' : 'Anotar a resposta'; };
