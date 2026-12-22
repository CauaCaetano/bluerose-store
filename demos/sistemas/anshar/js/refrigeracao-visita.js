// Anshar · refrigeração no celular do técnico: as rotinas do PMOC de cada aparelho na visita (feito / não se aplica / pendente),
// "não consegui concluir" com motivo (vira recado e avisa o escritório) e o histórico do aparelho a um toque.
// Tudo passa pela fila do campo.js: sem internet fica guardado, mostra "esperando internet" e sobe sozinho. Quem confere é o banco (24-refrigeracao2.sql).
// Parte 3 (25-refrigeracao3.sql): "não se aplica" pede o porquê; "não consegui concluir" já remarca a volta e leva fotos.
import { blocoRf9, acoesRf9 } from './refrigeracao9.js'; // parte 9: problema no aparelho e tempo do atendimento
import { esc, ico, dataBR, horaBR, plural, janela, toast, hoje, maisDias, encolhe } from './util.js';
import { S, por, pode } from './ponte.js';
import { desenhar } from './app.js';
import { ramo } from './perfil.js';
import { seloMarca, seloAgenda, pendentes } from './campo.js';
import { blocoAvulso, acoesAvulso, botoesToque, acoesToque, histAntigo, linhaAntiga } from './refrigeracao-avulso.js'; // parte 5: serviço avulso, 1 toque na agenda, histórico importado
import { blocoRf7, acoesRf7 } from './refrigeracao7.js'; // parte 7
import { blocoRf6, acoesRf6 } from './refrigeracao6.js'; import { pecasHist } from './refrigeracao6-regras.js'; // parte 6: peça trocada, ficha do aparelho, retorno em garantia
import { rotinasDoMes, SITUACOES, motivoFalha, fichaAparelho, PERIODOS, identAparelho, SUGESTOES_NA, motivoNaOk, motivosDe, motivoParaBanco, FOTOS_FALHA, faltaFazer } from './refrigeracao-regras.js';

// parte 4 (29-refrigeracao4.sql): aviso da ART e motivos próprios da empresa. Fica guardado no aparelho para abrir sem internet
const CF = { c: null, vez: null }, kCf = () => 'anshar-rfcfg:' + S.espaco;
export function cfgRf() {
  if (!CF.c) { try { CF.c = JSON.parse(localStorage.getItem(kCf()) || 'null'); } catch { CF.c = null; } }
  if (!CF.vez && S.api && S.espaco) CF.vez = lerCfgRf().catch(() => { CF.vez = null; });
  return CF.c || { aviso_dias: 30, motivos: [] };
}
export async function lerCfgRf() { const r = await (S.api.quieto || S.api).rpc('rf_config', { p_espaco: S.espaco }); CF.c = r || { aviso_dias: 30, motivos: [] }; try { localStorage.setItem(kCf(), JSON.stringify(CF.c)); } catch { /* sem armazenamento */ } return CF.c; }
export const poeCfgRf = (c) => { CF.c = c; try { localStorage.setItem(kCf(), JSON.stringify(c)); } catch { /* sem armazenamento */ } };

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
  cfgRf(); // já deixa os motivos da empresa guardados para o "não consegui concluir"
  const partes = [];
  if (P.contrato_id) {
    const v = lerVisita(P.id), c = v ? conta(v) : null;
    partes.push(`<section class="bloco rf-vis"><h2>Rotinas do PMOC${c ? ` <span>${c.ok} de ${c.total}</span>` : ''}</h2>${!v ? '<p class="nada">Buscando as rotinas…</p>' : `<p>${c.ok === c.total ? 'Tudo marcado nesta visita.' : `${plural(c.total - c.ok - c.pend, 'rotina sem marcar', 'rotinas sem marcar')}${c.pend ? `, ${plural(c.pend, 'pendente', 'pendentes')}` : ''}.`}</p>`}<button class="bt bt-cheio" data-a="rfRotinas">${ico('ok')}${podeMarcar(P) ? 'Marcar as rotinas' : 'Ver as rotinas'}</button>${S.ctx.grava && P.etapa !== 'cancelado' ? `<button class="bt bt-cheio" data-a="assina">${ico('ok')}Colher a assinatura do cliente</button><p class="dica">Funciona sem internet e sai no relatório do contrato.</p>` : ''}</section>`);
  }
  const bts = [(doPedido(P).length || P.contrato_id) && `<button class="bt" data-a="rfHist">${ico('olho')}Histórico do aparelho</button>`,
    ABERTA.includes(P.etapa) && S.ctx.grava && pode('mover') && '<button class="bt" data-a="rfFalhou">Não consegui concluir</button>'].filter(Boolean);
  if (bts.length) partes.push(`<section class="bloco"><h2>Na visita</h2><div class="pilha">${bts.join('')}</div></section>`);
  partes.push(blocoRf9(P), blocoAvulso(P), blocoRf6(P), blocoRf7(P));
  return partes.join('');
}
export const acoesRefri = (P, recados) => ({ rfRotinas: () => rotinas(P()), rfFalhou: () => naoConcluiu(P(), recados), rfHist: () => historico(P()), ...acoesAvulso(P), ...acoesRf6(P), ...acoesRf7(P), ...acoesRf9(P) });

// ---------------------------------------------------------------- agenda do dia: o que espera internet e os 2 botões do técnico
export function botoesAgenda(p) {
  const meu = S.ctx.cargo === 'tecnico' || p.responsavel === S.ctx.eu, l = [seloAgenda(p.id), botoesToque(p)];
  if (eRefri()) {
    if (ABERTA.includes(p.etapa) && meu && S.ctx.grava && pode('mover')) l.push(`<button class="bt bt-mini" data-a="rfFalhou" data-id="${esc(p.id)}">Não consegui concluir</button>`);
    if (doPedido(p).length || p.contrato_id) l.push(`<button class="bt bt-mini" data-a="rfHist" data-id="${esc(p.id)}">${ico('olho')}Histórico do aparelho</button>`);
  }
  const h = l.filter(Boolean).join(''); return h ? `<span class="rf-ag">${h}</span>` : '';
}
export const acoesAgendaRefri = { ...acoesToque, rfFalhou: (b) => naoConcluiu(por('pedidos', b.dataset.id)), rfHist: (b) => historico(por('pedidos', b.dataset.id)) };

// ---------------------------------------------------------------- rotinas da visita: cada rotina de cada aparelho
export async function rotinas(P) {
  let v = await visita(P.id); if (!v) throw new Error('Este pedido não é visita de contrato.');
  const ed = podeMarcar(P), rot = rotinasDoMes(v.contrato, v.data), aps = alvos(v), abertos = new Set([aps[0].id || '']); let na = null; // { ap, i }: rotina esperando o porquê do "não se aplica"
  const formNa = (k, i, m) => `<div class="rf-na"><label>Por que não se aplica?<input data-na-txt maxlength="200" value="${esc(m?.situacao === 'nao_aplica' ? m.motivo || '' : '')}" placeholder="Ex.: o aparelho não tem essa peça"></label><div class="rf-chips">${SUGESTOES_NA.map((t) => `<button type="button" class="rf-chip" data-na-sug="${esc(t)}">${esc(t)}</button>`).join('')}</div><div class="rf-na-bts"><button type="button" class="bt bt-pri" data-na-ok="${esc(k)}" data-r="${i}">Salvar</button><button type="button" class="bt" data-na-x>Cancelar</button></div></div>`;
  const corpo = () => { const falta = ed ? faltaFazer(v, rot) : []; return `<p class="dica">Contrato ${esc(v.contrato.numero)}, ${esc(v.contrato.titulo)}. Nesta visita ${plural(rot.length, 'rotina vence', 'rotinas vencem')} em cada aparelho.${ed ? ' Fez tudo? Um toque marca como feito, com o seu nome e a hora. Depois mexa só no que for exceção.' : ''}</p>${falta.length ? `<button type="button" class="bt bt-pri rf-tudo-vis" data-rtudo-vis>${ico('ok')}Tudo feito na visita <small>${plural(falta.length, 'rotina', 'rotinas')}${aps.length > 1 ? ` em ${plural(aps.length, 'aparelho', 'aparelhos')}` : ''}</small></button>` : ''}`
    + aps.map((a) => { const k = a.id || '', ms = rot.map((r) => marcaDe(v, a.id, r.t)), ok = ms.filter((m) => m && m.situacao !== 'pendente').length, id = identAparelho(a);
      return `<details class="rf-ap" data-ap="${esc(k)}" ${abertos.has(k) ? 'open' : ''}><summary><span class="rf-ap-n"><b>${esc(a.nome)}</b>${id ? `<small>${esc(id)}</small>` : ''}</span><span class="${ok === rot.length ? 'rf-tudo' : ''}">${ok} de ${rot.length}</span></summary>${ed && faltaFazer(v, rot, a.id).length ? `<button type="button" class="bt rf-tudo-ap" data-rtudo="${esc(k)}">${ico('ok')}Tudo feito neste aparelho</button>` : ''}
      <ul class="rf-rots">${rot.map((r, i) => { const m = ms[i], abre = na && na.ap === k && na.i === i; return `<li><p><small class="rf-per">${PERIODOS[r.p][0]}</small>${esc(r.t)}</p><div class="rf-seg" role="group" aria-label="${esc(r.t)}">${Object.entries(SITUACOES).map(([s2, n]) => `<button type="button" class="rf-s-${s2}" data-rs="${s2}" data-ap="${esc(k)}" data-r="${i}" aria-pressed="${abre ? s2 === 'nao_aplica' : m?.situacao === s2}" ${ed ? '' : 'disabled'}>${n}</button>`).join('')}</div>${abre ? formNa(k, i, m) : ''}${m?.situacao === 'nao_aplica' && !abre ? `<small class="rf-na-m">Por quê: ${esc(m.motivo || 'sem motivo anotado')}</small>` : ''}${m ? `<small class="rf-quem">${esc(m.por || '')}, ${dataBR(m.em)} às ${horaBR(m.em)} ${seloMarca(m)}</small>` : ''}</li>`; }).join('')}</ul></details>`; }).join(''); };
  const j = janela({ titulo: `Rotinas do PMOC, visita de ${dataBR(v.data)}`, largo: true, botao: '', corpo: `<div data-rf-rot>${corpo()}</div>` });
  const box = j.d.querySelector('[data-rf-rot]'), marca = (ap, t, s2, motivo) => S.api.rpc('pmoc_marcar', { p_pedido: P.id, p: { aparelho: ap || null, rotina: t, situacao: s2, ...(motivo ? { motivo } : {}) } });
  const mostra = () => { box.innerHTML = corpo(); const t = box.querySelector('[data-na-txt]'); if (t) t.focus(); };
  j.d.addEventListener('toggle', (e) => { const d = e.target; if (d.dataset?.ap === undefined) return; if (d.open) abertos.add(d.dataset.ap); else abertos.delete(d.dataset.ap); }, true);
  j.d.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('[data-na-txt]')) { e.preventDefault(); box.querySelector('[data-na-ok]')?.click(); } });
  j.d.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rs],[data-rtudo],[data-rtudo-vis],[data-na-sug],[data-na-x],[data-na-ok]'); if (!b || b.disabled) return; e.preventDefault();
    if (b.dataset.naSug !== undefined) { const t = box.querySelector('[data-na-txt]'); t.value = b.dataset.naSug; t.focus(); return; }
    if (b.dataset.naX !== undefined) { na = null; return mostra(); }
    if (b.dataset.rs === 'nao_aplica') { na = { ap: b.dataset.ap, i: Number(b.dataset.r) }; return mostra(); }
    let motivo = '';
    if (b.dataset.naOk !== undefined) { motivo = box.querySelector('[data-na-txt]').value.trim(); if (!motivoNaOk(motivo)) { toast('Escreva por que não se aplica (pelo menos 3 letras) ou toque numa sugestão.', 'erro'); box.querySelector('[data-na-txt]').focus(); return; } }
    b.disabled = true;
    try {
      if (b.dataset.rtudo !== undefined || b.dataset.rtudoVis !== undefined) { const l = b.dataset.rtudoVis !== undefined ? faltaFazer(v, rot) : faltaFazer(v, rot, b.dataset.rtudo || null), n0 = pendentes().length;
        if (l.length) await S.api.rpc('pmoc_marcar_varios', { p_pedido: P.id, p: { marcas: l } });
        toast(`${plural(l.length, 'rotina marcada', 'rotinas marcadas')} como feita${l.length === 1 ? '' : 's'}${pendentes().length > n0 ? ' (sobe quando a internet voltar)' : ''}. Mude só a exceção.`); }
      else if (b.dataset.naOk !== undefined) { await marca(b.dataset.naOk || null, rot[Number(b.dataset.r)].t, 'nao_aplica', motivo); na = null; }
      else { await marca(b.dataset.ap || null, rot[Number(b.dataset.r)].t, b.dataset.rs); na = null; }
      v = await visita(P.id); mostra();
    } catch (x) { toast(x.message, 'erro'); } finally { b.disabled = false; }
  });
  j.d.addEventListener('close', () => desenhar(true));
}

// ---------------------------------------------------------------- não consegui concluir
export async function naoConcluiu(p, recados) {
  if (!p) return; const h = hoje();
  // os motivos da empresa: o guardado serve na hora; sem nada guardado, busca (sem internet, segue com os 7 de sempre)
  let guardou = false; try { guardou = !!localStorage.getItem(kCf()); } catch { /* sem armazenamento */ }
  if (!guardou) await Promise.race([lerCfgRf(), new Promise((ok) => setTimeout(ok, 2500))]).catch(() => {});
  janela({ titulo: `Não consegui concluir o pedido ${p.numero}`, botao: 'Avisar o escritório', corpo: `<fieldset class="rf-esc"><legend>O que aconteceu</legend><div class="rf-chips rf-col">${motivosDe(cfgRf()).map(([k, n]) => `<label class="rf-chip"><input type="radio" name="motivo" value="${esc(k)}" class="so-leitor"><span>${esc(n)}</span></label>`).join('')}</div></fieldset>
    <label>Detalhe para o escritório<textarea name="texto" rows="3" maxlength="500" placeholder="Ex.: a portaria não liberou; o síndico só chega às 14h"></textarea></label>
    <fieldset class="rf-esc rf-volta"><legend>Quando você volta</legend><div class="rf-chips">${[[maisDias(h, 1), 'Amanhã'], [maisDias(h, 2), 'Depois de amanhã']].map(([d, n]) => `<button type="button" class="rf-chip" data-volta="${d}" aria-pressed="false">${n}</button>`).join('')}</div><div class="dois"><label>Dia<input type="date" name="dia" min="${h}" max="${maisDias(h, 120)}"></label><label>Hora<input type="time" name="hora" value="08:00"></label></div><p class="dica">Escolheu o dia, a visita já fica remarcada. Em branco, o escritório remarca.</p></fieldset>
    <div class="rf-fotos"><label class="poe-foto">${ico('foto')}Tirar ou escolher foto<input type="file" accept="image/*" multiple data-rf-fotos class="so-leitor"></label><span class="dica" data-rf-nf aria-live="polite">Foto do que impediu (opcional, até ${FOTOS_FALHA})</span></div>
    <p class="dica">Vira recado no pedido e avisa quem cuida dele no escritório. Sem internet, fica guardado e sobe sozinho.</p>`,
  aoAbrir(d) {
    const dia = d.querySelector('[name=dia]'), chips = [...d.querySelectorAll('[data-volta]')], marcaChip = () => chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.volta === dia.value)));
    chips.forEach((c) => { c.onclick = () => { dia.value = dia.value === c.dataset.volta ? '' : c.dataset.volta; marcaChip(); }; }); dia.addEventListener('input', marcaChip);
    d.querySelector('[data-rf-fotos]').addEventListener('change', (e) => { const n = e.target.files.length; d.querySelector('[data-rf-nf]').textContent = n ? `${plural(Math.min(n, FOTOS_FALHA), 'foto escolhida', 'fotos escolhidas')}${n > FOTOS_FALHA ? ` (só as ${FOTOS_FALHA} primeiras vão)` : ''}` : `Foto do que impediu (opcional, até ${FOTOS_FALHA})`; });
  },
  async envia(d, f) {
    if (!d.motivo) throw new Error('Escolha o que aconteceu.'); const t = String(d.texto || '').trim(); if (d.motivo === 'outro' && !t) throw new Error('Escreva o que aconteceu.');
    let nova = null;
    if (d.dia) { nova = new Date(`${d.dia}T${d.hora || '08:00'}:00`); if (Number.isNaN(nova.getTime())) throw new Error('Confira o dia da volta.'); if (nova.getTime() < Date.now() - 36e5) throw new Error('Esse dia e hora já passaram. Escolha outro para a volta.'); if (d.dia > maisDias(h, 120)) throw new Error('A volta vai até 120 dias. Para mais longe, combine com o escritório.'); }
    const fs = [...(f.querySelector('[data-rf-fotos]')?.files || [])].slice(0, FOTOS_FALHA), n0 = pendentes().length;
    await S.api.rpc('nao_concluiu', { p_pedido: p.id, p: { ...motivoParaBanco(d.motivo), texto: t, ...(nova ? { nova_data: nova.toISOString() } : {}) } });
    let ok = 0; for (const x of fs) { try { await S.api.rpc('anexar', { p_pedido: p.id, p_foto: await encolhe(x, 1280, 390000), p_mini: await encolhe(x, 180, 15500, true), p_legenda: 'Não concluído' }); ok++; } catch (e) { toast(`Uma foto não foi: ${e.message}`, 'erro'); } }
    const extra = `${nova ? `. Volta marcada para ${dataBR(nova.toISOString())} às ${horaBR(nova.toISOString())}` : ''}${ok ? `. ${plural(ok, 'foto junto', 'fotos juntas')}` : ''}`;
    toast(pendentes().length > n0 ? `Guardado sem internet: o escritório é avisado quando a internet voltar${extra}` : `Escritório avisado: ${motivoFalha(d.motivo).toLowerCase()}${extra}`); if (recados) await recados().catch(() => desenhar(true)); else desenhar(true);
  } });
}

// ---------------------------------------------------------------- histórico do aparelho (todos os do pedido, numa tela)
export async function historico(p) {
  if (!p) return;
  const ids = new Set(doPedido(p).map((e) => e.id));
  if (p.contrato_id) { try { (await visita(p.id))?.aparelhos?.forEach((a) => ids.add(a.id)); } catch { /* sem a visita, fica o do pedido */ } }
  const antigos = await histAntigo(p.cliente_id); // parte 5: o que veio da planilha de antes do Anshar
  if (!ids.size && !antigos.length) throw new Error('Este pedido não tem aparelho cadastrado. Escolha o aparelho no pedido.');
  const hs = await Promise.all([...ids].slice(0, 12).map((id) => S.api.rpc('aparelho_historico', { p_equipamento: id }).then(async (h) => ({ ...h, pecas: await S.api.rpc('rf_pecas_de', { p_equipamento: id }).catch(() => []) })).catch((e) => ({ erro: e.message }))));
  const velhos = (h) => antigos.filter((x) => x.equipamento_id && x.equipamento_id === h.aparelho?.id), soltos = antigos.filter((x) => !x.equipamento_id || !hs.some((h) => h.aparelho?.id === x.equipamento_id));
  const linha = (x) => `<li class="${x.etapa === 'concluido' ? '' : 'rf-aberto'}"><b>${dataBR(x.quando)}</b><span>Pedido ${esc(x.numero)}: ${esc(x.titulo)}</span><small>${esc(x.tecnico || '')}${Number(x.itens) ? `, lista ${esc(x.feitos)} de ${esc(x.itens)}` : ''}${Number(x.rot_feitas) || Number(x.rot_pendentes) ? `, rotinas: ${esc(x.rot_feitas)} feitas${Number(x.rot_pendentes) ? `, ${esc(x.rot_pendentes)} pendentes` : ''}` : ''}${x.etapa !== 'concluido' ? ', ainda aberto' : ''}${x.nao_concluiu ? `. ${x.frustrada === false ? 'Antes não deu' : 'Não concluído'}: ${esc(motivoFalha(x.nao_concluiu).toLowerCase())}` : ''}</small>${(x.nao_aplica || []).length ? `<small>Não se aplica: ${x.nao_aplica.map((n) => `${esc(n.rotina)} (${esc(n.motivo || 'sem motivo anotado')})`).join('; ')}</small>` : ''}</li>`;
  janela({ titulo: hs.length > 1 ? 'Histórico dos aparelhos' : hs.length ? `Histórico: ${hs[0].aparelho?.nome || 'aparelho'}` : 'Histórico do cliente', largo: true, botao: '', corpo: hs.map((h) => (h.erro ? `<p class="erro">${esc(h.erro)}</p>` : `<section class="rf-hist"><h3>${esc(h.aparelho.nome)}</h3><p class="dica">${esc([h.aparelho.extra?.etiqueta && `Identificação: ${h.aparelho.extra.etiqueta}`, fichaAparelho(h.aparelho.extra), identAparelho(h.aparelho, false)].filter(Boolean).join(', '))}${h.aparelho.instalado ? `. Instalado em ${dataBR(h.aparelho.instalado)}` : ''}${h.aparelho.proxima && !h.aparelho.desativado ? `. Próxima manutenção: ${dataBR(h.aparelho.proxima)}` : ''}${h.aparelho.desativado ? `. <b>Saiu em ${dataBR(h.aparelho.desativado)}</b>${h.aparelho.troca ? `: ${esc(h.aparelho.troca.motivo)}${h.aparelho.troca.novo ? `. Entrou no lugar: ${esc(h.aparelho.troca.novo)}` : ''}` : ''}` : ''}</p>${h.servicos.length || velhos(h).length ? `<ol class="rf-linha">${h.servicos.map(linha).join('')}${velhos(h).map(linhaAntiga).join('')}</ol>` : '<p class="nada">Nenhum serviço registrado neste aparelho.</p>'}${pecasHist(h.pecas)}</section>`)).join('') + (soltos.length ? `<section class="rf-hist"><h3>${hs.length ? 'Outros aparelhos do cliente, antes do Anshar' : 'Antes do Anshar (importado)'}</h3><ol class="rf-linha">${soltos.map((x) => linhaAntiga({ ...x, servico: x.aparelho ? `${x.servico} (${x.aparelho})` : x.servico })).join('')}</ol></section>` : '') });
}
