// Anshar · refrigeração no celular do técnico: as rotinas do PMOC de cada aparelho na visita (feito / não se aplica / pendente),
// "não consegui concluir" com motivo (vira recado e avisa o escritório) e o histórico do aparelho a um toque.
// Tudo passa pela fila do campo.js: sem internet fica guardado, mostra "esperando internet" e sobe sozinho. Quem confere é o banco (24-refrigeracao2.sql).
import { esc, ico, dataBR, horaBR, plural, janela, toast } from './util.js';
import { S, por, pode } from './ponte.js';
import { desenhar } from './app.js';
import { ramo } from './perfil.js';
import { seloMarca, seloAgenda, pendentes } from './campo.js';
import { rotinasDoMes, SITUACOES, MOTIVOS_FALHA, motivoFalha, fichaAparelho, PERIODOS } from './refrigeracao-regras.js';

const eRefri = () => ramo() === 'refrigeracao';
const ABERTA = ['fila', 'fazendo', 'pronto'];
const VZ = new Map(); // pedido -> { v } com as rotinas da visita
const podeMarcar = (p) => S.ctx.grava && pode('mover') && (ABERTA.includes(p.etapa) || (p.etapa === 'concluido' && p.concluido_em && Date.now() - new Date(p.concluido_em) < 2 * 864e5));
const marcaDe = (v, ap, t) => (v.marcas || []).filter((m) => (m.aparelho || null) === (ap || null) && m.rotina === t).at(-1);
const alvos = (v) => (v.aparelhos?.length ? v.aparelhos : [{ id: null, nome: 'Sistema todo' }]);

async function visita(id) { const v = await S.api.rpc('pmoc_visita', { p_pedido: id }); VZ.set(id, { v }); return v; }
function lerVisita(id) { const x = VZ.get(id); if (x) return x.v; VZ.set(id, {}); visita(id).then(() => { if (location.hash.includes(id)) desenhar(true); }).catch(() => {}); return null; }
export function conta(v) {
  const rot = rotinasDoMes(v.contrato, v.data); let ok = 0, pend = 0;
  for (const a of alvos(v)) for (const r of rot) { const m = marcaDe(v, a.id, r.t); if (m?.situacao === 'pendente') pend++; else if (m) ok++; }
  return { total: rot.length * alvos(v).length, ok, pend };
}
// aparelhos cadastrados que batem com o "aparelho" escrito no pedido
const doPedido = (p) => (p?.objeto && p.cliente_id ? (S.D.equipamentos || []).filter((e) => e.cliente_id === p.cliente_id && e.nome.toLowerCase() === p.objeto.toLowerCase()) : []);

// ---------------------------------------------------------------- folha do pedido: bloco ao lado
export function blocoRefri(P) {
  if (!eRefri() || !P?.id) return '';
  const partes = [];
  if (P.contrato_id) {
    const v = lerVisita(P.id), c = v ? conta(v) : null;
    partes.push(`<section class="bloco rf-vis"><h2>Rotinas do PMOC${c ? ` <span>${c.ok} de ${c.total}</span>` : ''}</h2>${!v ? '<p class="nada">Buscando as rotinas…</p>' : `<p>${c.ok === c.total ? 'Tudo marcado nesta visita.' : `${plural(c.total - c.ok - c.pend, 'rotina sem marcar', 'rotinas sem marcar')}${c.pend ? `, ${plural(c.pend, 'pendente', 'pendentes')}` : ''}.`}</p>`}<button class="bt bt-cheio" data-a="rfRotinas">${ico('ok')}${podeMarcar(P) ? 'Marcar as rotinas' : 'Ver as rotinas'}</button></section>`);
  }
  const bts = [(doPedido(P).length || P.contrato_id) && `<button class="bt" data-a="rfHist">${ico('olho')}Histórico do aparelho</button>`,
    ABERTA.includes(P.etapa) && S.ctx.grava && pode('mover') && '<button class="bt" data-a="rfFalhou">Não consegui concluir</button>'].filter(Boolean);
  if (bts.length) partes.push(`<section class="bloco"><h2>Na visita</h2><div class="pilha">${bts.join('')}</div></section>`);
  return partes.join('');
}
export const acoesRefri = (P, recados) => ({ rfRotinas: () => rotinas(P()), rfFalhou: () => naoConcluiu(P(), recados), rfHist: () => historico(P()) });

// ---------------------------------------------------------------- agenda do dia: o que espera internet e os 2 botões do técnico
export function botoesAgenda(p) {
  const meu = S.ctx.cargo === 'tecnico' || p.responsavel === S.ctx.eu, l = [seloAgenda(p.id)];
  if (eRefri()) {
    if (ABERTA.includes(p.etapa) && meu && S.ctx.grava && pode('mover')) l.push(`<button class="bt bt-mini" data-a="rfFalhou" data-id="${esc(p.id)}">Não consegui concluir</button>`);
    if (doPedido(p).length || p.contrato_id) l.push(`<button class="bt bt-mini" data-a="rfHist" data-id="${esc(p.id)}">${ico('olho')}Histórico do aparelho</button>`);
  }
  const h = l.filter(Boolean).join(''); return h ? `<span class="rf-ag">${h}</span>` : '';
}
export const acoesAgendaRefri = { rfFalhou: (b) => naoConcluiu(por('pedidos', b.dataset.id)), rfHist: (b) => historico(por('pedidos', b.dataset.id)) };

// ---------------------------------------------------------------- rotinas da visita: cada rotina de cada aparelho
export async function rotinas(P) {
  let v = await visita(P.id); if (!v) throw new Error('Este pedido não é visita de contrato.');
  const ed = podeMarcar(P), rot = rotinasDoMes(v.contrato, v.data), aps = alvos(v), abertos = new Set([aps[0].id || '']);
  const corpo = () => `<p class="dica">Contrato ${esc(v.contrato.numero)}, ${esc(v.contrato.titulo)}. Nesta visita ${plural(rot.length, 'rotina vence', 'rotinas vencem')} em cada aparelho.${ed ? ' Toque para marcar: fica com o seu nome e a hora.' : ''}</p>`
    + aps.map((a) => { const k = a.id || '', ms = rot.map((r) => marcaDe(v, a.id, r.t)), ok = ms.filter((m) => m && m.situacao !== 'pendente').length;
      return `<details class="rf-ap" data-ap="${esc(k)}" ${abertos.has(k) ? 'open' : ''}><summary><b>${esc(a.nome)}</b><span class="${ok === rot.length ? 'rf-tudo' : ''}">${ok} de ${rot.length}</span></summary>${ed && ok < rot.length ? `<button type="button" class="link" data-rtudo="${esc(k)}">Marcar o que falta como feito</button>` : ''}
      <ul class="rf-rots">${rot.map((r, i) => { const m = ms[i]; return `<li><p><small class="rf-per">${PERIODOS[r.p][0]}</small>${esc(r.t)}</p><div class="rf-seg" role="group" aria-label="${esc(r.t)}">${Object.entries(SITUACOES).map(([s, n]) => `<button type="button" class="rf-s-${s}" data-rs="${s}" data-ap="${esc(k)}" data-r="${i}" aria-pressed="${m?.situacao === s}" ${ed ? '' : 'disabled'}>${n}</button>`).join('')}</div>${m ? `<small class="rf-quem">${esc(m.por || '')}, ${dataBR(m.em)} às ${horaBR(m.em)} ${seloMarca(m)}</small>` : ''}</li>`; }).join('')}</ul></details>`; }).join('');
  const j = janela({ titulo: `Rotinas do PMOC, visita de ${dataBR(v.data)}`, largo: true, botao: '', corpo: `<div data-rf-rot>${corpo()}</div>` });
  const box = j.d.querySelector('[data-rf-rot]'), marca = (ap, t, s) => S.api.rpc('pmoc_marcar', { p_pedido: P.id, p: { aparelho: ap || null, rotina: t, situacao: s } });
  j.d.addEventListener('toggle', (e) => { const d = e.target; if (d.dataset?.ap === undefined) return; if (d.open) abertos.add(d.dataset.ap); else abertos.delete(d.dataset.ap); }, true);
  j.d.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rs],[data-rtudo]'); if (!b || b.disabled) return; e.preventDefault(); b.disabled = true;
    try {
      if (b.dataset.rtudo !== undefined) { const ap = b.dataset.rtudo || null; for (const r of rot) if (!marcaDe(v, ap, r.t)) await marca(ap, r.t, 'feito'); }
      else await marca(b.dataset.ap || null, rot[Number(b.dataset.r)].t, b.dataset.rs);
      v = await visita(P.id); box.innerHTML = corpo();
    } catch (x) { toast(x.message, 'erro'); } finally { b.disabled = false; }
  });
  j.d.addEventListener('close', () => desenhar(true));
}

// ---------------------------------------------------------------- não consegui concluir
export function naoConcluiu(p, recados) {
  if (!p) return;
  janela({ titulo: `Não consegui concluir o pedido ${p.numero}`, botao: 'Avisar o escritório', corpo: `<fieldset class="rf-esc"><legend>O que aconteceu</legend><div class="rf-chips rf-col">${MOTIVOS_FALHA.map(([k, n]) => `<label class="rf-chip"><input type="radio" name="motivo" value="${k}" class="so-leitor"><span>${esc(n)}</span></label>`).join('')}</div></fieldset>
    <label>Detalhe para o escritório<textarea name="texto" rows="3" maxlength="500" placeholder="Ex.: a portaria não liberou; posso voltar amanhã às 8h"></textarea></label><p class="dica">Vira recado no pedido e avisa quem cuida dele no escritório. Sem internet, fica guardado e sobe sozinho.</p>`,
  async envia(d) {
    if (!d.motivo) throw new Error('Escolha o que aconteceu.'); const t = String(d.texto || '').trim(); if (d.motivo === 'outro' && !t) throw new Error('Escreva o que aconteceu.');
    const n0 = pendentes().length; await S.api.rpc('nao_concluiu', { p_pedido: p.id, p: { motivo: d.motivo, texto: t } });
    toast(pendentes().length > n0 ? 'Guardado sem internet: o escritório é avisado quando a internet voltar' : `Escritório avisado: ${motivoFalha(d.motivo).toLowerCase()}`); if (recados) await recados().catch(() => desenhar(true)); else desenhar(true);
  } });
}

// ---------------------------------------------------------------- histórico do aparelho (todos os do pedido, numa tela)
export async function historico(p) {
  if (!p) return;
  const ids = new Set(doPedido(p).map((e) => e.id));
  if (p.contrato_id) { try { (await visita(p.id))?.aparelhos?.forEach((a) => ids.add(a.id)); } catch { /* sem a visita, fica o do pedido */ } }
  if (!ids.size) throw new Error('Este pedido não tem aparelho cadastrado. Escolha o aparelho no pedido.');
  const hs = await Promise.all([...ids].slice(0, 12).map((id) => S.api.rpc('aparelho_historico', { p_equipamento: id }).catch((e) => ({ erro: e.message }))));
  const linha = (x) => `<li class="${x.etapa === 'concluido' ? '' : 'rf-aberto'}"><b>${dataBR(x.quando)}</b><span>Pedido ${esc(x.numero)}: ${esc(x.titulo)}</span><small>${esc(x.tecnico || '')}${Number(x.itens) ? `, lista ${esc(x.feitos)} de ${esc(x.itens)}` : ''}${Number(x.rot_feitas) || Number(x.rot_pendentes) ? `, rotinas: ${esc(x.rot_feitas)} feitas${Number(x.rot_pendentes) ? `, ${esc(x.rot_pendentes)} pendentes` : ''}` : ''}${x.etapa !== 'concluido' ? ', ainda aberto' : ''}${x.nao_concluiu ? `. Não concluído: ${esc(motivoFalha(x.nao_concluiu).toLowerCase())}` : ''}</small></li>`;
  janela({ titulo: hs.length > 1 ? 'Histórico dos aparelhos' : `Histórico: ${hs[0].aparelho?.nome || 'aparelho'}`, largo: true, botao: '', corpo: hs.map((h) => (h.erro ? `<p class="erro">${esc(h.erro)}</p>` : `<section class="rf-hist"><h3>${esc(h.aparelho.nome)}</h3><p class="dica">${esc([fichaAparelho(h.aparelho.extra), h.aparelho.marca, h.aparelho.serie && `série ${h.aparelho.serie}`].filter(Boolean).join(', '))}${h.aparelho.instalado ? `. Instalado em ${dataBR(h.aparelho.instalado)}` : ''}${h.aparelho.proxima ? `. Próxima manutenção: ${dataBR(h.aparelho.proxima)}` : ''}</p>${h.servicos.length ? `<ol class="rf-linha">${h.servicos.map(linha).join('')}</ol>` : '<p class="nada">Nenhum serviço registrado neste aparelho.</p>'}</section>`)).join('') });
}
