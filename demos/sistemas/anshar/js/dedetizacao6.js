// Anshar · dedetização, parte 6 (banco/38-dedetizacao6.sql). Pedido dos juízes (dono de dedetizadora, aplicadores, vigilância sanitária e clientes):
// FISPQ e bula de cada produto (no link do certificado, congeladas na emissão), EPI confirmado na saída, lote que vence primeiro, pragas encontradas,
// grau de infestação, recomendações e reentrada em horas no certificado, croqui e foto dos pontos com alertas, reclamações com retorno sem cobrar,
// habilitação dos aplicadores, certificado pendente com as horas paradas e lista para mandar ao cliente (e a versão nova de uma correção),
// diferença do recebido na porta, documentos vencidos no dia da agenda, tentativas de retorno por endereço e rota pela menor distância.
// O que o celular faz sem internet fica guardado aqui com o id de quem fez e só sobe quando a mesma pessoa estiver logada.
import { esc, ico, brl, dataBR, dataCurta, horaBR, hoje, maisDias, diaDe, plural, janela, toast, zap, num, novoId, encolhe } from './util.js';
import { S, por, pode, carregar, nomePessoa } from './ponte.js';
import { desenhar, ir } from './app.js';
import { ler as lerLocal, gravar as gravarLocal, fora } from './campo.js';
import { PRAGAS, GRAUS, linkCertificado, vencidosNoDia, pertoPrimeiro, loteQueVencePrimeiro } from './certificado-folha.js';
import { lerVisita, recebidosLidos, lerRecebidos, enderecosLidos, pontosCliente } from './dedetizacao5.js';
import { avisos } from './avisos.js';
import { ramo } from './perfil.js';

const css = () => { if (typeof document !== 'undefined' && !document.querySelector('link[href="dedetizacao.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="dedetizacao.css">'); };
const grava = () => S.ctx.grava;
const vertudo = () => S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const cadastra = () => grava() && vertudo();
const vende = () => grava() && pode('vender');
const recebe = () => grava() && pode('receber');
const DD = () => S.perfilD?.dedet || {};
const ehRede = (e) => e?.rede || fora() || /failed to fetch|network|internet/i.test(e?.message || '');
export const EPIS = [['luva', 'Luvas'], ['mascara', 'Máscara'], ['oculos', 'Óculos'], ['macacao', 'Macacão'], ['bota', 'Botas'], ['kit', 'Kit de emergência']];
const epiNome = (k) => (EPIS.find(([x]) => x === k) || [k, k])[1];
export const TIPOS_OC = [['praga_voltou', 'A praga voltou'], ['cheiro', 'Cheiro forte'], ['mancha', 'Mancha ou sujeira'], ['reacao', 'Alergia ou mal-estar'], ['dano', 'Dano no local'], ['outro', 'Outro']];
const tipoOc = (k) => (TIPOS_OC.find(([x]) => x === k) || [k, k])[1];
const horas = (h) => { const n = Number(h); return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${n === 1 ? 'hora' : 'horas'}`; };
const amanha = () => maisDias(hoje(), 1);

// ---------------------------------------------------------------- o que vem do banco, guardado por um tempo (e no aparelho, para abrir sem internet)
const M = new Map();
function pega(k, busca, { local = false, depois } = {}) {
  if (M.has(k)) return M.get(k); M.set(k, undefined);
  const chave = `dedet6:${S.espaco}:${S.ctx?.eu}:${k}`;
  busca().then((r) => { if (local) gravarLocal(chave, r).catch(() => {}); return r; })
    .catch(async (e) => { if (local) { const g = await lerLocal(chave).catch(() => null); if (g) return g; } return { erro: e.message }; })
    .then((r) => { M.set(k, r); (depois || atualiza)(k); });
  return undefined;
}
const esquece = (...ks) => ks.forEach((k) => { for (const x of [...M.keys()]) if (x === k || x.startsWith(k + ':')) M.delete(x); });
const ok = (x) => x && !x.erro;
// redesenha só os pedaços desta parte (as telas desta parte se redesenham inteiras)
function atualiza() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('[data-d6sec]').forEach((el) => { const f = SEC[el.dataset.d6sec.split('|')[0]]; if (f) el.innerHTML = f(el.dataset.d6sec.split('|')[1], el.dataset.d6m); });
  if (/^#\/dedet-(envios|reclamacoes|equipe|pontos|recebidos|enderecos)/.test(location.hash)) desenhar(true);
}
const SEC = {};
const secao = (nome, arg = '', modo = '') => `<div data-d6sec="${nome}|${esc(arg)}" data-d6m="${esc(modo)}">${SEC[nome](arg, modo)}</div>`;

const dia6 = (d = hoje()) => pega('dia:' + d, () => S.api.rpc('dedet6_dia', { p_espaco: S.espaco, p_dia: d }), { local: true });
const docs6 = () => pega('docs', () => S.api.rpc('dedet6_docs', { p_espaco: S.espaco }), { local: true });
const vis6 = (id) => pega('vis:' + id, () => S.api.rpc('dedet6_visita', { p_pedido: id }), { local: true, depois: () => { atualiza(); preenche6(id); } });
const env6 = (id) => pega('env:' + id, () => S.api.rpc('dedet6_envios', { p_pedido: id }));
const mandar6 = () => (vende() ? pega('mandar', () => S.api.rpc('dedet6_para_mandar', { p_espaco: S.espaco })) : []);
const alertas6 = () => (vertudo() ? pega('alertas', () => S.api.rpc('dedet6_alertas', { p_espaco: S.espaco })) : []);
const hab6 = () => pega('hab', () => S.api.rpc('dedet6_habilitacoes', { p_espaco: S.espaco }), { local: true });
const ocs6 = () => pega('ocs', () => S.api.rpc('dedet6_ocorrencias', { p_espaco: S.espaco, p_ini: null, p_fim: null }));
const coords6 = () => pega('coords', () => S.api.rpc('dedet6_coords', { p_espaco: S.espaco }), { local: true });
const setores6 = (c) => pega('set:' + c, () => S.api.rpc('dedet6_setores', { p_cliente: c }));
const tent6 = (c) => pega('tent:' + c, () => S.api.rpc('dedet6_tentativas', { p_espaco: S.espaco, p_cliente: c }));

// ---------------------------------------------------------------- fila sem internet (EPI, foto de ponto): só sobe o que é de quem está logado
const KF = () => `dedet6-fila:${S.espaco}`; let F6 = null, ligada = false;
const fila6 = async () => (F6 ??= (await lerLocal(KF()).catch(() => null)) || []);
async function manda6(fn, args) {
  const q = (await fila6()).filter((x) => x.eu === S.ctx.eu);
  if (!fora() && !q.length) { try { return { ok: true, r: await S.api.rpc(fn, args) }; } catch (e) { if (!ehRede(e)) throw e; } }
  F6 = F6.concat({ ref: novoId(), fn, args, eu: S.ctx.eu, quando: new Date().toISOString() }); await gravarLocal(KF(), F6); liga6();
  return { ok: false };
}
export async function enviarFila6() {
  const q = await fila6(); if (!q.length || fora()) return 0; let n = 0;
  for (const x of [...q]) {
    if (x.eu !== S.ctx?.eu) continue; // de outra pessoa neste aparelho: espera ela entrar de novo
    try { await S.api.rpc(x.fn, x.args); n++; } catch (e) { if (ehRede(e)) break; toast(`Uma anotação não foi aceita: ${e.message}`, 'erro'); }
    F6 = F6.filter((y) => y.ref !== x.ref); await gravarLocal(KF(), F6);
  }
  if (n) { esquece('dia', 'vis'); atualiza(); }
  return n;
}
function liga6() {
  if (ligada || typeof window === 'undefined') return; ligada = true;
  window.addEventListener('online', () => setTimeout(() => enviarFila6().catch(() => {}), 1500));
  setInterval(() => { if (F6?.some((x) => x.eu === S.ctx?.eu)) enviarFila6().catch(() => {}); }, 30000);
}
const epiNaFila = (d) => (F6 || []).find((x) => x.fn === 'dedet6_epi' && x.eu === S.ctx?.eu && x.args?.p?.dia === d);

// ---------------------------------------------------------------- 4. o que o aplicador achou (dentro do formulário da aplicação)
// a: dados da aplicação (do banco ou o rascunho). O padrão da reentrada vem do modelo ou do produto
const reentradaPadrao = (a) => { const m = (DD().modelos || []).find((x) => x.id === a?.modelo_id), ps = (a?.produtos || []).map((x) => (DD().produtos || []).find((p) => p.id === x.produto_id)).filter((p) => p?.reentrada_horas != null);
  return m?.reentrada_horas != null ? Number(m.reentrada_horas) : ps.length ? Math.max(...ps.map((p) => Number(p.reentrada_horas))) : null; };
export function campos6(a = {}) {
  carro6();
  const id = a.pedido_id || '', v = id ? M.get('vis:' + id) : null, x = a.x6 || (ok(v) && v.achados) || {}, enc = new Set(x.encontradas || []), pd = reentradaPadrao(a), m = (DD().modelos || []).find((y) => y.id === a.modelo_id);
  return `<fieldset class="dd-pragas d6-achados" data-d6f="${esc(id)}"><legend>O que você encontrou no local</legend>
    <div>${PRAGAS.map((p) => `<label class="caixinha"><input type="checkbox" name="enc" value="${esc(p)}" ${enc.has(p) ? 'checked' : ''}><span>${esc(p)}</span></label>`).join('')}</div>
    <div class="d6-grau" role="radiogroup" aria-label="Grau de infestação"><span>Grau de infestação</span>${Object.entries(GRAUS).map(([k, t]) => `<label class="d6-r"><input type="radio" name="grau" value="${k}" ${x.grau === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
    <label>Reentrada em horas (vai em destaque no certificado)<input name="reentrada_horas" inputmode="decimal" maxlength="5" value="${x.reentrada_horas != null ? esc(String(x.reentrada_horas).replace('.', ',')) : ''}" placeholder="${pd != null ? `Padrão: ${esc(horas(pd))}` : 'Ex.: 4'}"></label>
    <label>Recomendações ao cliente<textarea name="recomendacoes" rows="2" maxlength="1000" placeholder="${m?.recomendacoes ? 'Em branco: as do modelo' : 'Ex.: vedar o ralo, guardar alimentos fechados'}">${esc(x.recomendacoes || '')}</textarea></label></fieldset>`;
}
export function ler6(box) {
  const f = box.querySelector('[data-d6f]'); if (!f) return undefined; const v = (s) => f.querySelector(s)?.value?.trim() ?? '';
  return { encontradas: [...f.querySelectorAll('[name=enc]:checked')].map((i) => i.value), grau: f.querySelector('[name=grau]:checked')?.value || null, reentrada_horas: v('[name=reentrada_horas]') ? num(v('[name=reentrada_horas]')) : null, recomendacoes: v('[name=recomendacoes]') };
}
// chegou o que estava gravado: preenche o formulário se a pessoa ainda não mexeu
function preenche6(id) {
  const f = typeof document !== 'undefined' && document.querySelector(`[data-d6f="${CSS.escape(id)}"]`); if (!f || f.dataset.mexeu) return;
  f.outerHTML = campos6({ pedido_id: id, modelo_id: f.closest('form')?.querySelector('[data-modelo]')?.value || null });
}
export const salva6 = (id, x6) => (x6 ? S.api.rpc('dedet6_aplic', { p_pedido: id, p: x6 }).then((r) => { esquece('vis:' + id); return r; }) : null);

// ---------------------------------------------------------------- 3. lote que vence primeiro
// quanto do lote está no carro de quem está logado (estoque por local do 35-geral6.sql); sem carro ou sem o plano de estoque, não mostra nada
const carro6 = () => pega('carro', () => S.api.rpc('est_por_local', { p_espaco: S.espaco, p_unidade: null }), { depois: () => { atualiza(); pintaCarro(); } });
const noMeuCarro = (id) => { const c = carro6(); if (!ok(c)) return null; const meus = (c.locais || []).filter((l) => l.usuario === S.ctx.eu).map((l) => l.id); if (!meus.length) return null; const l = (c.ddlotes || []).find((x) => x.id === id); return meus.reduce((t, k) => t + Number(l?.locais?.[k] || 0), 0); };
const txtCarro = (id, un = '') => { const q = noMeuCarro(id); return q == null ? '' : q > 0 ? `no seu carro: ${String(Math.round(q * 1000) / 1000).replace('.', ',')} ${un}`.trim() : 'não está no seu carro'; };
export const carroLote = (id, un = '') => `<small class="d6-carro" data-d6carro="${esc(id)}" data-un="${esc(un)}">${esc(txtCarro(id, un))}</small>`;
function pintaCarro() { if (typeof document !== 'undefined') document.querySelectorAll('[data-d6carro]').forEach((e) => { e.textContent = txtCarro(e.dataset.d6carro, e.dataset.un); }); }
export const loteFefo = (lotes) => loteQueVencePrimeiro(lotes, hoje());
export function avisoFefo(sel, lotes) {
  const f = loteFefo(lotes); if (!sel || !f || sel.id === f.id || (sel.validade && f.validade && sel.validade <= f.validade)) return '';
  return `<p class="d6-fefo" role="status">O lote <b>${esc(f.lote)}</b> vence antes${f.validade ? ` (${dataBR(f.validade)})` : ''}. Use ele primeiro, se estiver com você.</p>`;
}
// lotes já abertos (usados em parte) que vencem dentro do prazo de aviso
export const lotesAbertos = () => { const h = hoje(), ate = maisDias(h, Number(DD().aviso_dias) || 30);
  return (DD().lotes || []).filter((l) => l.ativo && l.validade && l.validade >= h && l.validade <= ate && l.saldo != null && l.qtd != null && Number(l.saldo) > 0 && Number(l.saldo) < Number(l.qtd)).sort((a, b) => (a.validade < b.validade ? -1 : 1)); };
function blocoLotesAbertos() {
  const l = lotesAbertos(); if (!l.length) return '';
  return `<section class="bloco-p dd-alertas" aria-label="Lotes abertos perto de vencer"><h2>Lotes abertos perto de vencer (${l.length})</h2><ul>${l.slice(0, 6).map((x) => { const p = (DD().produtos || []).find((y) => y.id === x.produto_id); return `<li><a href="#/dedet-produtos"><b>${esc(p?.nome || '')} · lote ${esc(x.lote)}</b><span>vence ${dataBR(x.validade)} · resta ${esc(String(Number(x.saldo)).replace('.', ','))} ${esc(p?.un_uso || '')}</span></a></li>`; }).join('')}</ul><p class="dica">Use estes primeiro: o aplicador já recebe a sugestão do lote que vence antes.</p></section>`;
}
export const lotesAbertosHTML = () => blocoLotesAbertos();

// ---------------------------------------------------------------- 1. documentos, EPI e reentrada do produto (tela de produtos)
const docsDe = (pid) => { const d = docs6(); return ok(d) ? d.filter((x) => x.produto_id === pid) : []; };
export function docsTd6(p, ed) {
  const ds = docsDe(p.id), f = ds.find((x) => x.tipo === 'fispq'), b = ds.find((x) => x.tipo === 'bula'), e = (p.epi || []).map(epiNome);
  return `<div class="d6-docs">${f ? `<button class="link" data-d6="verDoc" data-id="${esc(f.id)}">FISPQ</button>` : '<small class="tarde">sem FISPQ</small>'} · ${b ? `<button class="link" data-d6="verDoc" data-id="${esc(b.id)}">Bula</button>` : '<small class="tarde">sem bula</small>'}<small>${e.length ? `EPI: ${esc(e.join(', ').toLowerCase())}` : 'EPI não informado'}${p.reentrada_horas != null ? ` · reentrada ${esc(horas(p.reentrada_horas))}` : ''}</small>${ed ? `<button class="link" data-d6="prodDocs" data-id="${esc(p.id)}">${ico('mais')}Documentos e EPI</button>` : ''}</div>`;
}
function editarDocs(p) {
  css(); const ds = docsDe(p.id), e = new Set(p.epi || []);
  janela({ titulo: `Documentos e EPI · ${p.nome}`, largo: true, botao: 'Salvar', corpo: `<p class="dica">A FISPQ (ficha de segurança) e a bula aparecem no link do certificado de cada aplicação com este produto. Trocar o arquivo depois não muda os certificados já emitidos: eles guardam o que valia no dia.</p>
    <fieldset class="dd-pragas"><legend>EPI que este produto pede</legend><div>${EPIS.map(([k, t]) => `<label class="caixinha"><input type="checkbox" name="epi" value="${k}" ${e.has(k) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>
    <label>Reentrada em horas<input name="reentrada_horas" inputmode="decimal" maxlength="5" value="${p.reentrada_horas != null ? esc(String(p.reentrada_horas).replace('.', ',')) : ''}" placeholder="Ex.: 4"></label>
    ${['fispq', 'bula'].map((t) => { const d = ds.find((x) => x.tipo === t); return `<fieldset class="d6-arq"><legend>${t === 'fispq' ? 'FISPQ (ficha de segurança)' : 'Bula'}</legend>${d ? `<p>${ico('ok')}<span>${esc(d.nome)}<small>anexado em ${dataBR(d.criado)}</small></span><button type="button" class="link" data-d6="verDoc" data-id="${esc(d.id)}">Abrir</button></p>` : '<p class="tarde">Ainda não anexada.</p>'}<label class="bt">${ico('foto')}${d ? 'Trocar' : 'Anexar'} (PDF ou foto)<input type="file" accept="application/pdf,image/*" data-arq="${t}" class="so-leitor"></label><span class="dica" data-arqnome="${t}"></span></fieldset>`; }).join('')}`,
  async envia(d, f) {
    await S.api.rpc('dedet6_produto', { p_produto: p.id, p: { epi: [...f.querySelectorAll('[name=epi]:checked')].map((i) => i.value), reentrada_horas: d.reentrada_horas ? num(d.reentrada_horas) : null } });
    for (const i of f.querySelectorAll('[data-arq]')) { const a = i.files?.[0]; if (!a) continue; const arquivo = await lerArquivo(a); await S.api.rpc('dedet6_doc_anexar', { p_produto: p.id, p: { tipo: i.dataset.arq, nome: `${i.dataset.arq === 'fispq' ? 'FISPQ' : 'Bula'} ${p.nome}`, arquivo } }); }
    esquece('docs'); S.perfilD.dedet = await S.api.rpc('dedet_painel', { p_espaco: S.espaco }); desenhar(true); toast('Documentos e EPI salvos');
  }, aoAbrir(dlg) { dlg.addEventListener('change', (e) => { const i = e.target.closest('[data-arq]'); if (i) dlg.querySelector(`[data-arqnome="${i.dataset.arq}"]`).textContent = i.files?.[0]?.name || ''; }); } });
}
// PDF até 3 MB vai como está; foto é reduzida
async function lerArquivo(a) {
  if (a.type === 'application/pdf') { if (a.size > 3 * 1024 * 1024) throw new Error('O PDF passa de 3 MB. Mande um menor ou uma foto da ficha.'); return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Não deu para ler o arquivo.')); r.readAsDataURL(a); }); }
  if (!a.type.startsWith('image/')) throw new Error('Mande um PDF ou uma foto.');
  return encolhe(a, 1800, 2800000);
}
// abre o documento (no app pela conta; na página do certificado pelo link)
async function abrirDoc(r) {
  if (!r?.arquivo) throw new Error('Documento não encontrado.');
  const [cab, b64] = r.arquivo.split(','), tipo = cab.slice(5, cab.indexOf(';')), bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([u8], { type: tipo })), w = window.open(url, '_blank');
  if (!w) { const a = document.createElement('a'); a.href = url; a.download = `${r.nome || 'documento'}.${tipo === 'application/pdf' ? 'pdf' : tipo.split('/')[1]}`; document.body.append(a); a.click(); a.remove(); }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export const abrirDocCert = (rpc, token, id) => rpc('dedet6_cert_doc', { p_token: token, p_doc: id }).then(abrirDoc);
export { abrirDoc };
function editarModelo6(m) {
  janela({ titulo: `Reentrada e recomendações · ${m.nome}`, botao: 'Salvar', corpo: `<p class="dica">Entram sozinhos nas aplicações com este modelo. O aplicador ajusta na hora, se precisar.</p><label>Reentrada em horas<input name="reentrada_horas" inputmode="decimal" maxlength="5" value="${m.reentrada_horas != null ? esc(String(m.reentrada_horas).replace('.', ',')) : ''}" placeholder="Em branco: a do produto"></label><label>Recomendações ao cliente<textarea name="recomendacoes" rows="3" maxlength="1000">${esc(m.recomendacoes || '')}</textarea></label>`,
    async envia(d) { await S.api.rpc('dedet6_modelo', { p_modelo: m.id, p: { reentrada_horas: d.reentrada_horas ? num(d.reentrada_horas) : null, recomendacoes: d.recomendacoes } }); S.perfilD.dedet = await S.api.rpc('dedet_painel', { p_espaco: S.espaco }); desenhar(true); toast('Modelo salvo'); } });
}
export const modelo6 = (m, ed) => `<p class="dica">${m.reentrada_horas != null ? `Reentrada ${esc(horas(m.reentrada_horas))}` : 'Reentrada do produto'}${m.recomendacoes ? ` · ${esc(m.recomendacoes.slice(0, 80))}${m.recomendacoes.length > 80 ? '…' : ''}` : ''}${ed ? ` <button class="link" data-d6="modelo" data-id="${esc(m.id)}">Reentrada e recomendações</button>` : ''}</p>`;

// ---------------------------------------------------------------- 2. EPI do dia (aplicador confirma; o escritório vê)
function cartaoEpi() {
  const d = dia6(); if (!ok(d) || !Number(d.eu?.visitas) || S.ctx.cargo !== 'tecnico' && !d.eu?.pede?.length) return '';
  const fila = epiNaFila(hoje()), feito = d.eu.epi || (fila && { em: fila.quando, itens: fila.args.p.itens, espera: true }), pede = d.eu.pede || [];
  if (feito) return `<section class="bloco-p d6-epi ok" aria-label="EPI do dia"><p>${ico('ok')}<span><b>EPI confirmado às ${horaBR(feito.em)}</b>${esc(feito.itens.map(epiNome).join(', '))}${feito.espera ? '. Sobe quando a internet voltar.' : ''}</span></p></section>`;
  return `<section class="bloco-p d6-epi" aria-label="EPI do dia"><h2>EPI de hoje</h2><p>${pede.length ? `Os produtos das suas ${plural(d.eu.visitas, 'aplicação', 'aplicações')} de hoje pedem:` : 'Antes de sair, confira o seu EPI:'}</p>
    <div class="d6-epil">${EPIS.map(([k, t]) => `<button type="button" class="dd-tg" data-d6="epiTg" data-k="${k}" aria-pressed="${pede.includes(k) || (!pede.length && ['luva', 'mascara'].includes(k))}">${t}${pede.includes(k) ? '<small>o produto pede</small>' : ''}</button>`).join('')}</div>
    <button type="button" class="bt bt-pri bt-cheio" data-d6="epiOk">${ico('ok')}Estou com este EPI</button></section>`;
}
SEC.epi = () => cartaoEpi();
// escritório: quem tem aplicação hoje e não confirmou (saiu sem confirmar, se a primeira visita já passou)
function epiEquipe(d) {
  if (!ok(d) || !Array.isArray(d.equipe)) return []; const agora = new Date().toISOString();
  return d.equipe.filter((x) => Number(x.visitas) && !x.epi).map((x) => ({ ...x, saiu: x.saida && x.saida < agora }));
}

// ---------------------------------------------------------------- 9. certificado pendente: horas parado
export const horasParado = (x) => { const t = x.pedido_em || x.concluido_em; return t ? Math.max(0, Math.floor((Date.now() - new Date(t)) / 36e5)) : null; };
export const parado = (x) => { const h = horasParado(x); return h == null ? '' : h < 1 ? 'parado há menos de 1 hora' : h < 48 ? `parado há ${plural(h, 'hora', 'horas')}` : `parado há ${Math.floor(h / 24)} dias`; };

// ---------------------------------------------------------------- 9 e 10. mandar o link ao cliente e registrar
export const textoNova = ({ cliente, empresa, link, versao }) => `Olá${cliente ? `, ${String(cliente).split(' ')[0]}` : ''}! Aqui é da ${empresa}. Corrigimos o certificado da aplicação. A versão anterior foi substituída e não vale mais. A versão ${versao}, que vale, está neste link: ${link}`;
const textoPrimeira = ({ cliente, empresa, link }) => `Olá${cliente ? `, ${String(cliente).split(' ')[0]}` : ''}! Aqui é da ${empresa}. Segue o certificado da aplicação, com a garantia e os produtos usados: ${link}`;
async function mandarLink({ token, telefone, cliente, versao, nova, pedido }) {
  if (!telefone) throw new Error('O cliente não tem telefone cadastrado.');
  const link = S.demo ? '(o link aparece aqui)' : linkCertificado(token, location.href);
  zap(telefone, nova ? textoNova({ cliente, empresa: S.cfg.nome, link, versao }) : textoPrimeira({ cliente, empresa: S.cfg.nome, link }));
  await registraEnvio(token, pedido);
}
export async function registraEnvio(token, pedido) {
  try { await S.api.rpc('dedet6_enviado', { p_token: token, p_canal: 'whatsapp' }); } catch (e) { if (!ehRede(e)) throw e; }
  esquece('mandar'); if (pedido) esquece('env:' + pedido); atualiza(); toast('Envio anotado');
}
// no bloco do certificado (folha do pedido): quando foi mandado e o aviso da versão nova
export function envio6(P, vg) {
  if (!vg || !P?.id) return ''; const e = env6(P.id); if (!ok(e)) return '';
  const desta = e.filter((x) => Number(x.versao) === Number(vg.versao)), antes = e.filter((x) => Number(x.versao) < Number(vg.versao)), c = por('clientes', P.cliente_id);
  if (desta.length) return `<p class="d6-env ok">${ico('ok')}<span>Mandado ao cliente em ${dataCurta(desta[0].em)} às ${horaBR(desta[0].em)}${desta[0].por ? ` por ${esc(desta[0].por)}` : ''}.</span></p>`;
  if (Number(vg.versao) > 1) return `<div class="d6-nova" role="alert"><p><b>Avise o cliente da versão nova.</b> ${antes.length ? `Ele recebeu a versão ${Number(antes[0].versao)} em ${dataCurta(antes[0].em)}.` : 'A versão anterior foi emitida antes.'} A mensagem diz que a anterior foi substituída e o link antigo já mostra “Substituído”.</p>${vende() && c?.telefone ? `<button class="bt bt-pri" data-d6="nova" data-t="${esc(vg.token)}" data-p="${esc(P.id)}" data-v="${Number(vg.versao)}">${ico('zap')}Mandar a versão nova ao cliente</button>` : '<p class="dica">Cadastre o telefone do cliente para mandar pelo WhatsApp.</p>'}</div>`;
  return '<p class="dica d6-env">Ainda não foi mandado ao cliente.</p>';
}

// ---------------------------------------------------------------- 12. documento vencido no dia da aplicação
export function avisoDia6(dia, { quem = '' } = {}) {
  const v = vencidosNoDia(S.cfg, dia); if (!v.length) return '';
  return `<p class="dd-venc d6-dia" role="alert"><b>${dia === hoje() ? 'Hoje' : dia === amanha() ? 'Amanhã' : dataBR(dia)}${quem}:</b> ${esc(v.join(' '))} O certificado dessas aplicações não sai até renovar.</p>`;
}

// ---------------------------------------------------------------- início: o que pede atenção (aplicador e escritório)
function inicio6() {
  const h = hoje(), d = dia6(), l = [], vt = vertudo();
  const minhas = (dd) => (S.D.pedidos || []).filter((p) => p.tipo === 'servico' && p.etapa !== 'cancelado' && p.agendado && diaDe(p.agendado) === dd && (vt || p.responsavel === S.ctx.eu)).length;
  for (const dd of [h, amanha()]) if (minhas(dd)) l.push(avisoDia6(dd, { quem: `, ${plural(minhas(dd), 'aplicação', 'aplicações')}` }));
  if (ok(d) && S.ctx.cargo === 'tecnico' && Number(d.eu?.visitas) && !d.eu.habilitado) l.push('<p class="dd-venc" role="alert"><b>Sua habilitação não está válida.</b> Fale com o escritório para atualizar o treinamento ou o certificado antes de aplicar.</p>');
  l.push(cartaoEpi());
  if (vt && ok(d)) {
    const sem = epiEquipe(d), semH = (d.equipe || []).filter((x) => Number(x.visitas) && !x.habilitado);
    if (sem.length) l.push(`<section class="bloco-p dd-alertas" aria-label="EPI sem confirmar"><h2>EPI sem confirmar hoje (${sem.length})</h2><ul>${sem.map((x) => `<li class="${x.saiu ? 'venceu' : ''}"><a href="#/dedet-rota"><b>${esc(x.nome || nomePessoa(x.pessoa))}</b><span>${x.saiu ? `saiu às ${horaBR(x.saida)} sem confirmar` : `primeira visita às ${horaBR(x.saida)}`}${x.pede?.length ? ` · pede ${esc(x.pede.map(epiNome).join(', ').toLowerCase())}` : ''}</span></a></li>`).join('')}</ul></section>`);
    if (semH.length) l.push(`<section class="bloco-p dd-alertas" aria-label="Aplicador sem habilitação"><h2>Aplicando hoje sem habilitação válida (${semH.length})</h2><ul>${semH.map((x) => `<li class="venceu"><a href="#/dedet-equipe"><b>${esc(x.nome || '')}</b><span>${plural(x.visitas, 'aplicação', 'aplicações')} hoje</span></a></li>`).join('')}</ul></section>`);
  }
  if (vt) { const hb = hab6(); if (ok(hb)) { const av = Number(hb.aviso_dias) || 30, ven = hb.pessoas.flatMap((p) => p.lista.filter((x) => x.validade && x.validade <= maisDias(h, av)).map((x) => ({ ...x, nome_p: p.nome }))); if (ven.length) l.push(`<section class="bloco-p dd-alertas" aria-label="Habilitações vencendo"><h2>Habilitações vencendo (${ven.length})</h2><ul>${ven.slice(0, 5).map((x) => `<li class="${x.validade < h ? 'venceu' : ''}"><a href="#/dedet-equipe"><b>${esc(x.nome_p)} · ${esc(x.nome)}</b><span>${x.validade < h ? 'venceu' : 'vence'} em ${dataBR(x.validade)}</span></a></li>`).join('')}</ul></section>`); } }
  const pm = mandar6(); if (ok(pm) && pm.length) l.push(`<section class="bloco-p dd-alertas d6-mandar" aria-label="Certificados para mandar"><h2>Certificados para mandar ao cliente (${pm.length})</h2><ul>${pm.slice(0, 4).map((x) => `<li><div><b>Nº ${esc(x.numero)} · ${esc(x.cliente || x.titulo)}</b><span>${Number(x.versao) > 1 ? `versão nova (${Number(x.versao)}): avisar que a anterior foi substituída` : `emitido ${dataCurta(x.emitido)} às ${horaBR(x.emitido)}`}</span></div>${x.telefone ? `<button class="bt bt-mini bt-pri" data-d6="mandar" data-t="${esc(x.token)}">${ico('zap')}Mandar o link para o cliente</button>` : '<small>sem telefone</small>'}</li>`).join('')}</ul>${pm.length > 4 ? `<a class="link" href="#/dedet-envios">Ver os ${pm.length}</a>` : ''}</section>`);
  const al = alertas6(); if (ok(al) && al.length) l.push(`<section class="bloco-p dd-alertas" aria-label="Alertas dos pontos"><h2>Pontos de isca pedindo atenção (${al.reduce((s, x) => s + x.alertas.length, 0)})</h2><ul>${al.slice(0, 4).map((x) => `<li><a href="#/dedet-pontos?cliente=${esc(x.cliente_id)}"><b>${esc(x.cliente)}</b><span>${esc(x.alertas.slice(0, 2).map((a) => `${a.codigo ? `${a.codigo} (${a.setor})` : a.setor}: ${a.texto.toLowerCase()}`).join('; '))}${x.alertas.length > 2 ? ` e mais ${x.alertas.length - 2}` : ''}</span></a></li>`).join('')}</ul></section>`);
  if (vt || S.ctx.cargo === 'tecnico') { const oc = ocs6(); if (ok(oc)) { const ab = oc.lista.filter((x) => x.situacao === 'aberta'); if (ab.length) l.push(`<section class="bloco-p dd-alertas" aria-label="Reclamações abertas"><h2>Reclamações em aberto (${ab.length})</h2><ul>${ab.slice(0, 4).map((x) => `<li class="${x.prazo && x.prazo < h ? 'venceu' : ''}"><a href="#/dedet-reclamacoes"><b>${esc(x.cliente || '')} · ${esc(tipoOc(x.tipo))}</b><span>${x.prazo ? `prazo ${dataBR(x.prazo)}` : 'sem prazo'}${x.responsavel_nome ? ` · ${esc(x.responsavel_nome)}` : ''}</span></a></li>`).join('')}</ul></section>`); } }
  if (vt) l.push(blocoLotesAbertos());
  return l.join('');
}
SEC.inicio = () => inicio6();
export const epi6 = () => { css(); liga6(); fila6().catch(() => {}); return secao('epi'); };
// tela Hoje do aplicador (é o início dele): EPI em um toque, habilitação, documento vencido no dia e as reclamações dele
// também para quem só tem uma área: essa pessoa cai direto no Hoje e não vê o portal
export const hoje6 = () => (ramo() === 'dedetizacao' && (S.ctx.cargo === 'tecnico' || (S.ctx.areas || []).length <= 1) ? avisos6() : '');
export const avisos6 = () => { css(); liga6(); fila6().catch(() => {}); return secao('inicio'); };

// ---------------------------------------------------------------- sininho
if (typeof avisos === 'function') (avisos.extra ||= []).push((poe) => {
  if (S.perfilD?.dedet === undefined) return; const h = hoje(), vt = vertudo();
  if (vt) for (const x of (DD().pendentes || []).slice(0, 3)) { const hr = horasParado(x); poe(`d6pend${x.pedido_id}${Math.floor((hr || 0) / 24)}`, `Certificado pendente${hr != null ? `, ${parado(x)}` : ''}`, `Nº ${x.numero} · ${x.cliente || x.titulo}`, '#/pedido/' + x.pedido_id, (hr || 0) >= 24); }
  dia6(); if (vertudo()) mandar6(); // busca uma vez: o sino mostra na próxima vez que abrir
  const pm = M.get('mandar'); if (ok(pm) && pm.length) poe('d6mandar' + h + pm.length, plural(pm.length, 'certificado para mandar ao cliente', 'certificados para mandar ao cliente'), pm.slice(0, 2).map((x) => x.cliente || `nº ${x.numero}`).join(', '), '#/dedet-envios');
  const d = M.get('dia:' + h);
  if (ok(d) && S.ctx.cargo === 'tecnico' && Number(d.eu?.visitas) && !d.eu.epi && !epiNaFila(h)) poe('d6epi' + h, 'Confirme o EPI de hoje', 'Antes de sair para as aplicações', '#/inicio', 1);
  if (vt && ok(d)) { const s = epiEquipe(d).filter((x) => x.saiu); if (s.length) poe('d6epis' + h + s.length, plural(s.length, 'aplicador saiu sem confirmar o EPI', 'aplicadores saíram sem confirmar o EPI'), s.map((x) => x.nome).join(', '), '#/dedet-rota', 1); }
  for (const dd of [h, amanha()]) { const v = vencidosNoDia(S.cfg, dd), n = (S.D.pedidos || []).filter((p) => p.tipo === 'servico' && p.etapa !== 'cancelado' && p.agendado && diaDe(p.agendado) === dd && (vt || p.responsavel === S.ctx.eu)).length; if (v.length && n) poe('d6venc' + dd, `${dd === h ? 'Hoje' : 'Amanhã'}: documento vencido para ${plural(n, 'aplicação', 'aplicações')}`, v[0], `#/dedet-rota?d=${dd}`, 1); }
});

// ---------------------------------------------------------------- bloco da aplicação: croqui, fotos dos pontos, alertas, achados e reclamações
export function bloco6(P, { campo = false } = {}) { if (!P?.id) return ''; css(); return secao('vis', P.id, campo ? 'campo' : 'folha'); }
SEC.vis = (id, modo) => {
  const P = por('pedidos', id), v = vis6(id), campo = modo === 'campo'; if (v === undefined) return '<p class="nada">Abrindo croqui e alertas…</p>'; if (!ok(v)) return '';
  const v5 = lerVisita(id, atualiza), pts = (v5?.pontos || []), fotos = new Set(v.fotos || []), ed = grava() && pode('mover') && P?.etapa !== 'cancelado', out = [];
  if (v.alertas?.length) out.push(`<div class="d6-alerta" role="alert"><p><b>Atenção nos pontos deste cliente</b></p><ul>${v.alertas.map((a) => `<li><b>${esc(a.codigo || a.setor)}</b>${a.codigo ? ` (${esc(a.setor)})` : ''}: ${esc(a.texto)}</li>`).join('')}</ul></div>`);
  const cs = (v.setores || []).filter((s) => s.croqui), mins = (v.setores || []).filter((s) => s.minimo);
  if (cs.length || pts.length) out.push(`<div class="d6-croqui"><h3 class="dd-sub">Croqui e fotos dos pontos</h3>${cs.length ? `<div class="pilha">${cs.map((s) => `<button type="button" class="bt" data-d6="img" data-id="${esc(s.id)}" data-t="Croqui: ${esc(s.setor)}">${ico('olho')}Croqui: ${esc(s.setor)}</button>`).join('')}</div>` : '<p class="dica">Nenhum croqui deste cliente. O escritório põe em Pontos de isca.</p>'}
    ${mins.length ? `<p class="dica">Mínimo do contrato: ${esc(mins.map((s) => `${s.setor} ${s.minimo}`).join(', '))} pontos.</p>` : ''}
    ${pts.some((p) => fotos.has(p.id)) ? `<p class="d6-fotos">Fotos: ${pts.filter((p) => fotos.has(p.id)).map((p) => `<button type="button" class="link" data-d6="img" data-id="${esc(p.id)}" data-t="Ponto ${esc(p.codigo)}">${esc(p.codigo)}</button>`).join(' ')}</p>` : ''}
    ${campo && ed && pts.length ? `<div class="dois d6-pfoto"><label>Foto de um ponto<select data-d6pt><option value="">Escolha o ponto</option>${pts.map((p) => `<option value="${esc(p.id)}">${esc(p.codigo)} · ${esc(p.setor)}${fotos.has(p.id) ? ' (tem foto)' : ''}</option>`).join('')}</select></label><label class="bt">${ico('foto')}Tirar a foto<input type="file" accept="image/*" capture="environment" data-d6ptf class="so-leitor"></label></div>` : ''}</div>`);
  if (!campo) {
    const a = v.achados; if (a && (a.encontradas?.length || a.grau || a.recomendacoes || a.reentrada_horas != null)) out.push(`<p class="dd-chips d6-ach">${(a.encontradas || []).map((x) => `<span>${esc(x)}<small>encontrada</small></span>`).join('')}${a.grau ? `<span>Infestação ${esc(GRAUS[a.grau].toLowerCase())}</span>` : ''}${a.reentrada_horas != null ? `<span>Reentrada ${esc(horas(a.reentrada_horas))}</span>` : ''}</p>${a.recomendacoes ? `<p class="dica">Recomendações: ${esc(a.recomendacoes)}</p>` : ''}`);
    const oc = v.ocorrencias || [];
    if (oc.length || (vende() && P?.etapa === 'concluido')) out.push(`<div class="d6-oc"><h3 class="dd-sub">Reclamações do cliente</h3>${oc.length ? `<ul class="curta">${oc.map((o) => `<li><span><b>${esc(tipoOc(o.tipo))}</b>${o.praga ? ` · ${esc(o.praga)}` : ''}<small>${esc(o.descricao)}${o.prazo ? ` · prazo ${dataBR(o.prazo)}` : ''}</small></span><a class="etq ${o.situacao === 'resolvida' ? 'e-concluido' : 'e-fila'}" href="#/dedet-reclamacoes">${o.situacao === 'resolvida' ? 'resolvida' : 'em aberto'}</a></li>`).join('')}</ul>` : ''}${vende() && P?.etapa === 'concluido' ? `<button type="button" class="link" data-d6="ocNova" data-p="${esc(id)}">${ico('mais')}Registrar reclamação</button>` : ''}</div>`);
  }
  return out.join('');
};
async function verImagem(id, titulo) {
  const src = await S.api.rpc('dedet6_imagem', { p_id: id }); if (!src) throw new Error('Imagem não encontrada.');
  janela({ titulo, largo: true, botao: '', corpo: `<img class="d6-img" src="${esc(src)}" alt="${esc(titulo)}">` });
}

// ---------------------------------------------------------------- 7. reclamação
function novaOcorrencia(pedido) {
  const aps = (DD().aplicacoes || []).filter((a) => a.etapa === 'concluido').slice(0, 200);
  janela({ titulo: 'Registrar reclamação do cliente', largo: true, botao: 'Registrar', corpo: `${pedido ? `<input type="hidden" name="pedido_id" value="${esc(pedido)}">` : `<label>Aplicação que gerou a reclamação<select name="pedido_id" required><option value="">Escolha</option>${aps.map((a) => `<option value="${esc(a.pedido_id)}">nº ${esc(a.numero)} · ${esc(a.cliente || a.titulo)} · ${dataBR(a.concluido_em)}</option>`).join('')}</select></label>`}
    <div class="dois"><label>O que aconteceu<select name="tipo" required>${TIPOS_OC.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label><label>Praga<select name="praga"><option value="">A da aplicação</option>${PRAGAS.map((p) => `<option>${esc(p)}</option>`).join('')}</select></label></div>
    <label>O que o cliente disse<textarea name="descricao" rows="3" required minlength="3" maxlength="600" placeholder="Ex.: baratas de novo perto do fogão"></textarea></label>
    <div class="dois"><label>Responsável<select name="responsavel"><option value="">Ninguém ainda</option>${S.ctx.equipe.map((g) => `<option value="${g.id}">${esc(g.nome)}</option>`).join('')}</select></label><label>Prazo para resolver<input type="date" name="prazo" value="${maisDias(hoje(), 2)}"></label></div>`,
  async envia(d) { await S.api.rpc('dedet6_ocorrencia', { p_espaco: S.espaco, p: d }); esquece('ocs', 'vis'); atualiza(); toast('Reclamação registrada'); } });
}
function retornoOcorrencia(o) {
  janela({ titulo: 'Marcar retorno sem cobrar', botao: 'Marcar o retorno', corpo: `<p class="dica">Abre um serviço de garantia ligado à aplicação nº ${esc(o.numero)}, sem cobrar. Fora do prazo da garantia, só a gestão marca.</p><div class="dois"><label>Quando<input type="datetime-local" name="quando" required value="${maisDias(hoje(), 1)}T09:00"></label><label>Aplicador<select name="resp"><option value="">O da reclamação</option>${S.ctx.equipe.map((g) => `<option value="${g.id}" ${g.id === o.responsavel ? 'selected' : ''}>${esc(g.nome)}</option>`).join('')}</select></label></div>`,
    async envia(d) { const r = await S.api.rpc('dedet6_ocorrencia_retorno', { p_id: o.id, p_quando: new Date(d.quando).toISOString(), p_responsavel: d.resp || null }); esquece('ocs', 'vis'); await carregar('pedidos').catch(() => {}); atualiza(); toast(`Retorno marcado: pedido ${r.numero}`); } });
}
function resolverOcorrencia(o) {
  janela({ titulo: 'Reclamação resolvida', botao: 'Marcar como resolvida', corpo: `<label>Como foi resolvida<textarea name="r" rows="3" required minlength="3" maxlength="600" placeholder="Ex.: retorno feito, gel reforçado nas frestas"></textarea></label>`,
    async envia(d) { await S.api.rpc('dedet6_ocorrencia_resolver', { p_id: o.id, p_resolucao: d.r }); esquece('ocs', 'vis'); atualiza(); toast('Reclamação resolvida'); } });
}
let OF = 'aberta';
const reclamacoesT = {
  entra({ q }) { css(); OF = ['aberta', 'resolvida', 'todas'].includes(q.get('f')) ? q.get('f') : 'aberta'; esquece('ocs'); },
  render() {
    const cab = `<header class="cab"><div><h1>Reclamações</h1><p>O que o cliente reclamou depois da aplicação: tipo, responsável e prazo. O retorno sem cobrar fica ligado à aplicação de origem.</p></div><div class="cab-dir">${vende() ? `<button class="bt bt-pri" data-d6="ocNova">${ico('mais')}Registrar reclamação</button>` : ''}</div></header>`;
    const d = ocs6(); if (d === undefined) return `${cab}<p class="nada">Buscando…</p>`; if (!ok(d)) return `${cab}<p class="vazio">${esc(d.erro)}</p>`;
    const l = d.lista.filter((x) => OF === 'todas' || x.situacao === OF), h = hoje();
    return `${cab}<nav class="abas dd-abas" aria-label="Filtrar">${[['aberta', 'Em aberto'], ['resolvida', 'Resolvidas'], ['todas', 'Todas']].map(([k, t]) => `<a href="#/dedet-reclamacoes?f=${k}" ${OF === k ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
      ${!l.length ? `<p class="vazio">${OF === 'aberta' ? 'Nenhuma reclamação em aberto.' : 'Nada por aqui.'}</p>` : `<div class="rola"><table class="tab dd-tab"><thead><tr><th>Cliente e aplicação</th><th>Reclamação</th><th>Responsável e prazo</th><th>Retorno</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${l.map((o) => `<tr><td><b>${esc(o.cliente || '')}</b><small><a href="#/pedido/${esc(o.pedido_id)}">nº ${esc(o.numero)}</a>${o.concluido_em ? ` · ${dataBR(o.concluido_em)}` : ''}</small></td><td>${esc(tipoOc(o.tipo))}${o.praga ? ` · ${esc(o.praga)}` : ''}<small>${esc(o.descricao)}</small>${o.resolucao ? `<small class="ok">Resolvida: ${esc(o.resolucao)}</small>` : ''}</td><td>${esc(o.responsavel_nome || '—')}<small class="${o.situacao === 'aberta' && o.prazo && o.prazo < h ? 'tarde' : ''}">${o.prazo ? `prazo ${dataBR(o.prazo)}` : 'sem prazo'}</small></td><td>${o.retorno_pedido ? `<a href="#/pedido/${esc(o.retorno_pedido)}">nº ${esc(o.retorno_numero)}</a><small>${o.retorno_agendado ? `${dataCurta(o.retorno_agendado)} ${horaBR(o.retorno_agendado)}` : ''} · sem cobrar</small>` : '—'}</td><td class="dd-ac">${o.situacao === 'aberta' ? `${vende() && !o.retorno_pedido ? `<button class="bt bt-mini" data-d6="ocRet" data-id="${esc(o.id)}">Marcar retorno sem cobrar</button>` : ''}${grava() && (vende() || o.responsavel === S.ctx.eu) ? `<button class="link" data-d6="ocOk" data-id="${esc(o.id)}">Resolvida</button>` : ''}` : `<small>${dataBR(o.resolvida_em)}</small>`}</td></tr>`).join('')}</tbody></table></div>`}
      ${d.todos ? `<div class="duas d6-cont"><section class="bloco"><h2>Por cliente</h2>${d.por_cliente.length ? `<ul class="curta">${d.por_cliente.slice(0, 15).map((x) => `<li><span>${esc(x.cliente || 'Sem cliente')}</span><b>${x.n}${x.abertas ? `<small>${x.abertas} em aberto</small>` : ''}</b></li>`).join('')}</ul>` : '<p class="vazio">Nenhuma no período.</p>'}</section><section class="bloco"><h2>Por praga</h2>${d.por_praga.length ? `<ul class="curta">${d.por_praga.map((x) => `<li><span>${esc(x.praga)}</span><b>${x.n}</b></li>`).join('')}</ul>` : '<p class="vazio">Nenhuma no período.</p>'}</section></div><p class="dica">Contagem dos últimos 12 meses, mais as que estão em aberto.</p>` : ''}`;
  },
};

// ---------------------------------------------------------------- 8. habilitação da equipe
function editarHab(pessoa, h = {}) {
  janela({ titulo: h.id ? `Habilitação · ${h.nome}` : `Nova habilitação · ${nomePessoa(pessoa)}`, botao: 'Salvar', corpo: `<label>Treinamento ou certificado<input name="nome" required minlength="2" maxlength="80" list="d6-hab" value="${esc(h.nome || '')}" placeholder="Ex.: Curso de aplicador de saneantes"><datalist id="d6-hab">${['Curso de aplicador de saneantes', 'NR-06 (EPI)', 'Manuseio de produtos químicos', 'Primeiros socorros', 'Exame de saúde (ASO)'].map((x) => `<option value="${x}">`).join('')}</datalist></label>
    <div class="dois"><label>Número<input name="numero" maxlength="60" value="${esc(h.numero || '')}"></label><label>Quem emitiu<input name="emissor" maxlength="80" value="${esc(h.emissor || '')}"></label><label>Emitido em<input type="date" name="emitido" value="${esc(h.emitido || '')}"></label><label>Vale até<input type="date" name="validade" value="${esc(h.validade || '')}"></label></div>
    ${h.id ? '<label class="caixinha"><input type="checkbox" name="tirar"><span>Tirar da lista</span></label>' : ''}`,
  async envia(d) { await S.api.rpc('dedet6_habilitacao', { p_espaco: S.espaco, p: { ...d, id: h.id || null, pessoa, tirar: !!d.tirar } }); esquece('hab', 'dia'); atualiza(); toast('Habilitação salva'); } });
}
const equipeT = {
  entra() { css(); esquece('hab'); },
  render() {
    const cab = `<header class="cab"><div><h1>Habilitação da equipe</h1><p>Treinamentos e certificados de cada aplicador, com a validade. Quem não tem nenhum válido aparece no aviso do início e na rota do dia.</p></div></header>`;
    const d = hab6(); if (d === undefined) return `${cab}<p class="nada">Buscando…</p>`; if (!ok(d)) return `${cab}<p class="vazio">${esc(d.erro)}</p>`;
    const h = hoje(), av = Number(d.aviso_dias) || 30, ed = cadastra();
    return `${cab}${!d.pessoas.length ? '<p class="vazio">Nenhum aplicador na equipe.</p>' : d.pessoas.map((p) => `<section class="bloco"><h2>${esc(p.nome || '')} <span class="${p.valida ? 'ok' : 'tarde'}">${p.valida ? 'habilitado' : 'sem habilitação válida'}</span></h2>
      ${p.lista.length ? `<div class="rola"><table class="tab dd-tab"><thead><tr><th>Treinamento ou certificado</th><th>Número</th><th>Validade</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${p.lista.map((x) => `<tr><td><b>${esc(x.nome)}</b><small>${esc(x.emissor || '')}${x.emitido ? ` · emitido ${dataBR(x.emitido)}` : ''}</small></td><td>${esc(x.numero || '—')}</td><td class="${x.validade && x.validade < h ? 'tarde' : x.validade && x.validade <= maisDias(h, av) ? 'd6-vence' : ''}">${x.validade ? `${x.validade < h ? 'venceu' : 'vale até'} ${dataBR(x.validade)}` : 'sem validade'}</td><td class="dd-ac">${ed ? `<button class="link" data-d6="habEd" data-p="${esc(p.pessoa)}" data-id="${esc(x.id)}">Mudar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="dica">Nenhum treinamento cadastrado.</p>'}
      ${ed ? `<button class="bt" data-d6="habNova" data-p="${esc(p.pessoa)}">${ico('mais')}Habilitação</button>` : ''}</section>`).join('')}`;
  },
};

// ---------------------------------------------------------------- 9. certificados para mandar
const enviosT = {
  entra() { css(); esquece('mandar'); },
  render() {
    const cab = '<header class="cab"><div><h1>Certificados para mandar</h1><p>Assim que o certificado sai (ou sai a versão nova de uma correção), ele entra aqui até alguém mandar o link para o cliente.</p></div></header>';
    if (!vende()) return `${cab}<p class="vazio">Quem manda o certificado ao cliente é o escritório.</p>`;
    const l = mandar6(); if (l === undefined) return `${cab}<p class="nada">Buscando…</p>`; if (!ok(l)) return `${cab}<p class="vazio">${esc(l.erro)}</p>`;
    return `${cab}${!l.length ? '<p class="vazio">Tudo mandado. Os certificados novos aparecem aqui sozinhos.</p>' : `<div class="rola"><table class="tab dd-tab"><thead><tr><th>Aplicação</th><th>Certificado</th><th>Emitido</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${l.map((x) => `<tr><td><a href="#/pedido/${esc(x.pedido_id)}">nº ${esc(x.numero)}</a><small>${esc(x.cliente || x.titulo)}</small></td><td>${esc(x.codigo)} · versão ${Number(x.versao)}${Number(x.versao) > 1 ? `<small class="tarde">versão nova${x.motivo ? `: ${esc(x.motivo)}` : ''}</small>` : ''}</td><td>${dataCurta(x.emitido)} ${horaBR(x.emitido)}</td><td class="dd-ac">${x.telefone ? `<button class="bt bt-mini bt-pri" data-d6="mandar" data-t="${esc(x.token)}">${ico('zap')}${Number(x.versao) > 1 ? 'Mandar a versão nova' : 'Mandar o link para o cliente'}</button>` : '<small>sem telefone</small>'}<button class="link" data-d6="jaMandei" data-t="${esc(x.token)}" data-p="${esc(x.pedido_id)}">Já mandei</button></td></tr>`).join('')}</tbody></table></div>`}`;
  },
};

// ---------------------------------------------------------------- 5 e 6. pontos: croqui e mínimo por setor, alertas (tela Pontos de isca)
export function pontos6(cliente) {
  if (!cliente) return ''; const d = setores6(cliente); if (d === undefined) return '<p class="nada">Buscando croqui e alertas…</p>'; if (!ok(d)) return '';
  const ed = cadastra();
  return `${d.alertas.length ? `<div class="d6-alerta" role="alert"><p><b>Alertas dos pontos</b></p><ul>${d.alertas.map((a) => `<li><b>${esc(a.codigo || a.setor)}</b>${a.codigo ? ` (${esc(a.setor)})` : ''}: ${esc(a.texto)}</li>`).join('')}</ul></div>` : ''}
    <section class="bloco d6-set"><h2>Croqui e mínimo por setor</h2><p class="dica">Foto ou desenho do setor com os números dos pontos. O aplicador vê na visita. O mínimo é o que o contrato pede: setor com menos pontos vira alerta.</p>
    ${d.setores.length ? `<ul class="curta">${d.setores.map((s) => `<li><span><b>${esc(s.setor)}</b><small>${plural(s.pontos, 'ponto', 'pontos')}${s.minimo ? ` · mínimo ${s.minimo}` : ''}${s.croqui ? ' · tem croqui' : ''}</small></span><span class="dd-ac">${s.croqui ? `<button class="link" data-d6="img" data-id="${esc(s.id)}" data-t="Croqui: ${esc(s.setor)}">Ver croqui</button>` : ''}${ed ? `<button class="link" data-d6="setor" data-c="${esc(cliente)}" data-s="${esc(s.setor)}" data-m="${s.minimo || ''}">Mudar</button>` : ''}</span></li>`).join('')}</ul>` : '<p class="vazio">Nenhum croqui nem mínimo ainda.</p>'}
    ${ed ? `<button class="bt" data-d6="setor" data-c="${esc(cliente)}">${ico('mais')}Croqui ou mínimo de um setor</button>` : ''}</section>`;
}
function editarSetor(cliente, setor = '', minimo = '') {
  janela({ titulo: setor ? `Setor ${setor}` : 'Croqui ou mínimo de um setor', botao: 'Salvar', corpo: `<label>Setor<input name="setor" required maxlength="40" value="${esc(setor)}" ${setor ? 'readonly' : ''} placeholder="Ex.: Cozinha"></label><label>Mínimo de pontos do contrato<input name="minimo" type="number" min="0" max="500" value="${esc(String(minimo))}"></label><label class="bt">${ico('foto')}Foto ou desenho do croqui<input type="file" accept="image/*" name="arq" class="so-leitor"></label><span class="dica" data-arqn></span>${setor ? '<label class="caixinha"><input type="checkbox" name="semcroqui"><span>Tirar o croqui</span></label>' : ''}`,
    aoAbrir(dlg) { dlg.addEventListener('change', (e) => { if (e.target.name === 'arq') dlg.querySelector('[data-arqn]').textContent = e.target.files?.[0]?.name || ''; }); },
    async envia(d, f) { const a = f.querySelector('[name=arq]').files?.[0], p = { cliente_id: cliente, setor: d.setor, minimo: d.minimo || '0' }; if (a) p.croqui = await encolhe(a, 1600, 480000); else if (d.semcroqui) p.croqui = ''; await S.api.rpc('dedet6_setor', { p_espaco: S.espaco, p }); esquece('set:' + cliente, 'alertas', 'vis'); atualiza(); toast('Setor salvo'); } });
}

// ---------------------------------------------------------------- 11. recebido que não bateu (tela Recebido na porta)
export function receb6() {
  const d = recebidosLidos(); if (!ok(d)) return ''; const l = d.lista || [];
  const decidir = l.filter((r) => r.situacao === 'nao_bateu' && !r.decisao), pend = l.filter((r) => r.decisao === 'descontar' && !r.acertado_em), cob = l.filter((r) => r.decisao === 'cobrar');
  if (!d.todos) return pend.length ? `<section class="bloco d6-pend"><h2>Pendente com você</h2><ul class="curta">${pend.map((r) => `<li><span>nº ${esc(r.numero)} · ${esc(r.cliente || r.titulo)}<small>${esc(r.decisao_motivo || '')}</small></span><b class="tarde">${brl(r.decisao_valor)}</b></li>`).join('')}</ul><p class="dica">O escritório desconta no seu acerto ou você devolve em dinheiro.</p></section>` : '';
  const porPessoa = [...new Set(pend.map((r) => r.recebido_por))];
  return `${decidir.length ? `<section class="bloco d6-pend"><h2>Não bateu: decidir a diferença (${decidir.length})</h2><div class="rola"><table class="tab dd-tab"><thead><tr><th>Aplicação</th><th>Aplicador</th><th class="d">Anotado</th><th>O que não bateu</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${decidir.map((r) => `<tr><td><a href="#/pedido/${esc(r.pedido_id)}">nº ${esc(r.numero)}</a><small>${esc(r.cliente || r.titulo)}</small></td><td>${esc(r.por || '')}</td><td class="d">${brl(r.valor)}</td><td><small>${esc(r.conferido_obs || '')}</small></td><td class="dd-ac">${recebe() ? `<button class="bt bt-mini" data-d6="dif" data-id="${esc(r.id)}" data-a="cobrar" data-v="${esc(r.valor)}">Cobrar do cliente</button><button class="bt bt-mini" data-d6="dif" data-id="${esc(r.id)}" data-a="descontar" data-v="${esc(r.valor)}">Descontar do aplicador</button><button class="link" data-d6="desfaz" data-id="${esc(r.id)}">Desfazer</button>` : ''}</td></tr>`).join('')}</tbody></table></div><p class="dica">Desfazer não apaga: o registro fica guardado com quem desfez e quando.</p></section>` : ''}
    ${pend.length ? `<section class="bloco d6-pend"><h2>Pendente no fechamento de cada aplicador</h2>${porPessoa.map((u) => { const lp = pend.filter((r) => r.recebido_por === u); return `<h3 class="dd-sub">${esc(lp[0].por || nomePessoa(u))} · a descontar ${brl(lp.reduce((s, r) => s + Number(r.decisao_valor), 0))}</h3><ul class="curta">${lp.map((r) => `<li><span>nº ${esc(r.numero)} · ${esc(r.cliente || r.titulo)}<small>${esc(r.decisao_motivo || '')} · decidido em ${dataBR(r.decisao_em)}</small></span><span class="dd-ac"><b>${brl(r.decisao_valor)}</b>${recebe() ? `<button class="link" data-d6="acertado" data-id="${esc(r.id)}">Acertado</button>` : ''}</span></li>`).join('')}</ul>`; }).join('')}</section>` : ''}
    ${cob.length ? `<p class="dica">${plural(cob.length, 'diferença foi', 'diferenças foram')} para o cliente pagar: estão em <a href="#/contas?aba=receber">contas a receber</a>.</p>` : ''}`;
}
function diferenca(b) {
  const cobra = b.dataset.a === 'cobrar';
  janela({ titulo: cobra ? 'Cobrar a diferença do cliente' : 'Descontar do aplicador', botao: cobra ? 'Lançar a conta a receber' : 'Anotar o desconto', corpo: `<p class="dica">${cobra ? 'Vira uma conta a receber do cliente no pedido, com vencimento em 7 dias.' : 'Fica pendente no fechamento do aplicador até alguém marcar que foi acertado.'}</p><label>Valor da diferença<input name="valor" inputmode="decimal" required value="${esc(String(b.dataset.v).replace('.', ','))}"></label><label>Motivo<input name="motivo" required minlength="3" maxlength="200" placeholder="${cobra ? 'Ex.: cliente pagou só uma parte' : 'Ex.: faltaram R$ 50 na entrega'}"></label>`,
    async envia(d) { await S.api.rpc('dedet6_diferenca', { p_id: b.dataset.id, p: { acao: b.dataset.a, valor: d.valor, motivo: d.motivo } }); lerRecebidos(); toast(cobra ? 'Conta a receber lançada' : 'Desconto anotado'); } });
}

// ---------------------------------------------------------------- 13. tentativas de retorno por endereço (tela Por endereço)
const RES = { sem_resposta: 'não respondeu', recusou: 'recusou', pediu_depois: 'pediu outra data', agendado: 'agendou', falou: 'falou, vai pensar' };
const CANAIS = { whatsapp: 'WhatsApp', telefone: 'telefone', email: 'e-mail', visita: 'visita', outro: 'outro' };
export function enderecos6() {
  const EN = enderecosLidos(); if (!EN?.cliente || !ok(EN.dados) || !EN.dados.enderecos) return '';
  const t = tent6(EN.cliente); if (t === undefined) return '<p class="nada">Buscando as tentativas de retorno…</p>'; if (!ok(t)) return '';
  const es = EN.dados.enderecos.filter((e) => !EN.end || e.chave === EN.end), g = es.map((e) => [e, t.find((x) => x.chave === e.chave)?.tentativas || []]).filter(([, l]) => l.length);
  return `<h2 class="pf-tit">Tentativas de retorno por endereço</h2>${!g.length ? '<p class="vazio">Nenhuma tentativa de contato anotada para estes endereços.</p>' : g.map(([e, l]) => `<section class="bloco"><h2>${esc(e.local ? `${e.local}: ` : '')}${esc(e.endereco)} <span>${plural(l.length, 'tentativa', 'tentativas')}</span></h2><div class="rola"><table class="tab dd-tab"><thead><tr><th>Quando</th><th>Retorno</th><th>Quem</th><th>Resultado</th></tr></thead><tbody>${l.map((x) => `<tr><td>${dataCurta(x.quando)} ${horaBR(x.quando)}</td><td>de nº ${esc(x.numero)}<small>era ${dataBR(x.data)}</small></td><td>${esc(x.por || '—')}<small>${esc(CANAIS[x.canal] || x.canal)}</small></td><td>${esc(RES[x.resultado] || x.resultado)}${x.obs ? `<small>${esc(x.obs)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div></section>`).join('')}`;
}

// ---------------------------------------------------------------- 2, 8, 12 e 14. rota do dia
const ondeDe = (k, p) => { const c = ok(k) ? k : {}; return c[p.local_id] || c[p.cliente_id] || null; };
export function topoRota6(dia) {
  css(); liga6(); fila6().catch(() => {}); const k = coords6(), out = [avisoDia6(dia), dia === hoje() && S.ctx.cargo === 'tecnico' ? secao('epi') : ''];
  if (vertudo() && ok(k) && !k[S.espaco]) out.push(`<p class="dica d6-base">Para ordenar a rota pela distância, marque onde fica a empresa. ${grava() && pode('admin') ? '<button type="button" class="link" data-d6="aqui" data-alvo="empresa">Estou na empresa: marcar aqui</button>' : 'Peça ao dono para marcar.'}</p>`);
  return out.join('');
}
export function grupoRota6(pessoa, l, dia, mexe) {
  const d = dia === hoje() ? dia6() : null, x = ok(d) && pessoa ? (pessoa === S.ctx.eu ? { ...d.eu, epi: d.eu.epi } : (d.equipe || []).find((y) => y.pessoa === pessoa)) : null, out = [];
  if (x && Number(l.length)) { const fila = pessoa === S.ctx.eu && epiNaFila(dia); out.push(x.epi || fila ? `<span class="d6-chip ok">EPI ${horaBR((x.epi || { em: fila.quando }).em)}</span>` : `<span class="d6-chip tarde">EPI sem confirmar</span>`); if (x.habilitado === false) out.push('<span class="d6-chip tarde">sem habilitação válida</span>'); }
  if (mexe && l.filter((p) => ['fila', 'fazendo'].includes(p.etapa)).length > 1) out.push(`<button type="button" class="link" data-d6="ordena" data-pessoa="${esc(pessoa || '')}" data-dia="${esc(dia)}">Ordenar pela menor distância</button>`);
  return out.length ? `<div class="d6-rota">${out.join('')}</div>` : '';
}
export function visitaRota6(p) {
  const k = coords6(); if (!ok(k) || ondeDe(k, p) || !grava()) return '';
  return (p.responsavel === S.ctx.eu || vertudo()) && ['fila', 'fazendo'].includes(p.etapa) ? `<button type="button" class="link d6-aqui" data-d6="aqui" data-alvo="${esc(p.local_id || p.cliente_id || '')}">Estou aqui: marcar o local</button>` : '';
}
async function ordenar(b) {
  const pessoa = b.dataset.pessoa || null, dia = b.dataset.dia, k = await S.api.rpc('dedet6_coords', { p_espaco: S.espaco }); M.set('coords', k);
  const l = (S.D.pedidos || []).filter((p) => p.tipo === 'servico' && ['fila', 'fazendo'].includes(p.etapa) && p.agendado && diaDe(p.agendado) === dia && (p.responsavel || null) === pessoa).sort((x, y) => (x.agendado < y.agendado ? -1 : 1));
  const r = pertoPrimeiro(k[S.espaco], l, (p) => { const c = ondeDe(k, p); return c ? [Number(c[0]), Number(c[1])] : null; });
  if (!r) { janela({ titulo: 'Falta o endereço da empresa', botao: '', corpo: '<p>Para ordenar pela menor distância, o sistema precisa saber de onde o aplicador sai. Marque onde fica a empresa (no topo da Rota do dia, estando na empresa). A ordem continua a mesma.</p>' }); return; }
  if (r.sem.length === l.length) { janela({ titulo: 'Nenhuma visita com local marcado', botao: '', corpo: '<p>Nenhum cliente destas visitas tem o local marcado. Na visita, o aplicador toca em “Estou aqui: marcar o local” e da próxima vez a rota já sai na ordem. A ordem continua a mesma.</p>' }); return; }
  const horarios = l.map((p) => p.agendado); let n = 0;
  for (const [i, p] of r.ordem.entries()) if (p.agendado !== horarios[i]) { await S.api.rpc('remarcar', { p_pedido: p.id, p_quando: horarios[i], p_responsavel: p.responsavel }); n++; }
  await carregar('pedidos'); desenhar(true);
  toast(n ? `Rota ordenada pela distância${r.sem.length ? `. ${plural(r.sem.length, 'visita sem local marcado ficou', 'visitas sem local marcado ficaram')} no fim` : ''}` : 'A rota já estava na menor distância');
}
function marcarAqui(b) {
  if (!navigator.geolocation) throw new Error('Este aparelho não informa a localização.');
  const alvo = b.dataset.alvo === 'empresa' ? S.espaco : b.dataset.alvo; if (!alvo) throw new Error('Esta visita não tem cliente.');
  navigator.geolocation.getCurrentPosition(async (g) => { try { await S.api.rpc('dedet6_onde', { p_espaco: S.espaco, p_alvo: alvo, p_lat: g.coords.latitude, p_lng: g.coords.longitude }); esquece('coords'); desenhar(true); toast('Local marcado'); } catch (e) { toast(e.message, 'erro'); } },
    () => toast('Não deu para pegar a localização. Libere a localização para o navegador.', 'erro'), { enableHighAccuracy: true, timeout: 15000 });
}

// ---------------------------------------------------------------- ações desta parte (um ouvinte só, em qualquer tela)
let ep = null;
const ACOES = {
  async epiOk(b) {
    const box = b.closest('.d6-epi'), itens = [...box.querySelectorAll('[data-d6=epiTg][aria-pressed=true]')].map((x) => x.dataset.k);
    const r = await manda6('dedet6_epi', { p_espaco: S.espaco, p: { ref: novoId(), dia: hoje(), itens } });
    esquece('dia'); atualiza(); toast(r.ok ? 'EPI confirmado' : 'Sem internet: a confirmação ficou guardada com a hora e sobe sozinha.');
  },
  epiTg(b) { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); },
  verDoc: (b) => S.api.rpc('dedet6_doc', { p_doc: b.dataset.id }).then(abrirDoc),
  prodDocs: (b) => editarDocs((DD().produtos || []).find((p) => p.id === b.dataset.id)),
  modelo: (b) => editarModelo6((DD().modelos || []).find((m) => m.id === b.dataset.id)),
  img: (b) => verImagem(b.dataset.id, b.dataset.t),
  async mandar(b) { const pm = M.get('mandar'), x = ok(pm) && pm.find((y) => y.token === b.dataset.t); if (!x) throw new Error('Certificado não encontrado.'); await mandarLink({ token: x.token, telefone: x.telefone, cliente: x.cliente, versao: x.versao, nova: Number(x.versao) > 1, pedido: x.pedido_id }); },
  async jaMandei(b) { await registraEnvio(b.dataset.t, b.dataset.p); },
  async nova(b) { const P = por('pedidos', b.dataset.p), c = por('clientes', P?.cliente_id); await mandarLink({ token: b.dataset.t, telefone: c?.telefone, cliente: c?.nome, versao: b.dataset.v, nova: true, pedido: b.dataset.p }); },
  ocNova: (b) => novaOcorrencia(b.dataset.p || null),
  ocRet: (b) => retornoOcorrencia(M.get('ocs').lista.find((o) => o.id === b.dataset.id)),
  ocOk: (b) => resolverOcorrencia(M.get('ocs')?.lista?.find((o) => o.id === b.dataset.id) || { id: b.dataset.id }),
  habNova: (b) => editarHab(b.dataset.p),
  habEd: (b) => editarHab(b.dataset.p, M.get('hab').pessoas.flatMap((p) => p.lista).find((x) => x.id === b.dataset.id)),
  setor: (b) => editarSetor(b.dataset.c, b.dataset.s || '', b.dataset.m || ''),
  dif: (b) => diferenca(b),
  async desfaz(b) { await S.api.rpc('dedet_receber_desfaz', { p_id: b.dataset.id }); lerRecebidos(); toast('Recebimento desfeito. O registro fica guardado.'); },
  async acertado(b) { await S.api.rpc('dedet6_acertado', { p_id: b.dataset.id }); lerRecebidos(); toast('Desconto acertado'); },
  ordena: (b) => ordenar(b),
  aqui: (b) => marcarAqui(b),
};
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-d6]'); if (!b || !ACOES[b.dataset.d6]) return; e.preventDefault();
    Promise.resolve().then(() => ACOES[b.dataset.d6](b)).catch((x) => toast(x.message, 'erro'));
  });
  document.addEventListener('input', (e) => { const f = e.target.closest('[data-d6f]'); if (f) f.dataset.mexeu = '1'; });
  document.addEventListener('change', async (e) => {
    const t = e.target; if (t.closest('[data-d6f]')) t.closest('[data-d6f]').dataset.mexeu = '1';
    if (t.matches('[data-d6pt]')) ep = t.value;
    if (t.matches('[data-d6ptf]')) {
      const a = t.files?.[0], box = t.closest('[data-d6sec]'), pt = box?.querySelector('[data-d6pt]')?.value || ep; t.value = ''; if (!a) return;
      try { if (!pt) throw new Error('Escolha o ponto antes de tirar a foto.'); const foto = await encolhe(a, 1200, 280000); const r = await manda6('dedet6_ponto_foto', { p_ponto: pt, p_foto: foto }); esquece('vis'); atualiza(); toast(r.ok ? 'Foto do ponto guardada' : 'Sem internet: a foto ficou guardada e sobe sozinha.'); } catch (x) { toast(x.message, 'erro'); }
    }
  });
}

export const rotas6 = { 'dedet-envios': ['Certificados para mandar', 'zap', enviosT], 'dedet-reclamacoes': ['Reclamações', 'urgente', reclamacoesT], 'dedet-equipe': ['Habilitação da equipe', 'ok', equipeT] };
export const menu6 = [['dedet-envios', 'Certificados para mandar', 'zap'], ['dedet-reclamacoes', 'Reclamações', 'urgente'], ['dedet-equipe', 'Habilitação da equipe', 'ok']];
export const limpa6 = () => M.clear();
// acrescenta nas telas da parte 5: alertas e croqui (Pontos de isca), diferença do recebido (Recebido na porta) e tentativas (Por endereço)
export function embrulha6(rotas) {
  const poe = (id, f, antes = false) => { const t = rotas[id]?.[2]; if (!t || t.d6) return; const r = t.render.bind(t); t.d6 = 1; t.render = (...a) => { const x = r(...a); let y = ''; try { y = f(); } catch (e) { console.error(e); } return antes ? x.replace('</header>', '</header>' + y) : x + y; }; };
  poe('dedet-pontos', () => { css(); return pontos6(pontosCliente()); }, true);
  poe('dedet-recebidos', () => { css(); return receb6(); }, true);
  poe('dedet-enderecos', () => { css(); return enderecos6(); });
}

// ---------------------------------------------------------------- demonstração: documentos, EPI, achados, croqui, alertas, reclamações, habilitação, envios, diferenças e coordenadas
const PDF_EX = 'data:application/pdf;base64,' + (typeof btoa === 'function' ? btoa('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj 4 0 obj<</Length 120>>stream\nBT /F1 18 Tf 60 780 Td (Ficha de seguranca - exemplo da demonstracao) Tj 0 -30 Td /F1 12 Tf (Documento de exemplo. Anexe a FISPQ do fabricante.) Tj ET\nendstream endobj 5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF') : '');
function croquiDemo(setor, n) {
  if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = 640; c.height = 400; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 640, 400); x.strokeStyle = '#1f2d3d'; x.lineWidth = 4; x.strokeRect(20, 20, 600, 360); x.lineWidth = 2; x.strokeRect(20, 20, 220, 140); x.strokeRect(420, 260, 200, 120);
  x.fillStyle = '#1f2d3d'; x.font = 'bold 22px sans-serif'; x.fillText(setor, 260, 60); x.font = '15px sans-serif'; x.fillText('Bancada', 70, 95); x.fillText('Câmara fria', 460, 325); x.fillText('Porta', 300, 392);
  for (let i = 0; i < n; i++) { const px = 60 + (i * 530) / Math.max(1, n - 1), py = i % 2 ? 340 : 200; x.fillStyle = '#b3261e'; x.beginPath(); x.arc(px, py, 16, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = 'bold 15px sans-serif'; x.fillText(String(i + 1).padStart(2, '0'), px - 9, py + 5); }
  return c.toDataURL('image/png');
}
export async function demo6(api, { ESPACO, db, vivos, sv }) {
  const sql = (q, a = []) => db.query(q, a), H = hoje();
  const prods = (await sql('select id, nome from ans_dedet_produtos where espaco = $1', [ESPACO])).rows, P = (n) => prods.find((p) => p.nome === n);
  const EPI = { 'Piretroide CE': [['luva', 'mascara', 'oculos', 'macacao', 'kit'], 4], 'Gel Barreira': [['luva'], 0], 'Bloco Raticida': [['luva', 'kit'], 0], 'Cupinicida SC': [['luva', 'mascara', 'oculos', 'macacao'], 12], 'Pó Seco Formigas': [['luva', 'mascara'], 2] };
  for (const p of prods) { const e = EPI[p.nome] || [['luva'], null]; await api.rpc('dedet6_produto', { p_produto: p.id, p: { epi: e[0], reentrada_horas: e[1] } }); }
  for (const n of ['Piretroide CE', 'Gel Barreira']) if (P(n)) { await api.rpc('dedet6_doc_anexar', { p_produto: P(n).id, p: { tipo: 'fispq', nome: `FISPQ ${n}`, arquivo: PDF_EX } }); }
  if (P('Gel Barreira')) await api.rpc('dedet6_doc_anexar', { p_produto: P('Gel Barreira').id, p: { tipo: 'bula', nome: 'Bula Gel Barreira', arquivo: PDF_EX } });
  const [m] = (await sql("select id from ans_dedet_modelos where espaco = $1 order by pronto, nome limit 1", [ESPACO])).rows;
  if (m) await api.rpc('dedet6_modelo', { p_modelo: m.id, p: { reentrada_horas: 4, recomendacoes: 'Guardar alimentos e utensílios fechados. Não lavar os rodapés por 15 dias. Vedar frestas e ralos sem tampa.' } });
  // achados nas concluídas; os certificados já emitidos ganham o extra desta parte (na vida real ele nasce na emissão)
  const ach = [[['Baratas'], 'medio', 'Vedar o ralo da cozinha e trocar a borracha da porta do depósito.', 6], [['Ratos e camundongos'], 'alto', 'Fechar o vão embaixo do portão. Não deixar ração de animais à noite.', null], [['Baratas', 'Formigas'], 'baixo', null, 4]];
  for (const [i, s] of (sv || []).slice(0, 8).entries()) { const a = ach[i % ach.length]; await api.rpc('dedet6_aplic', { p_pedido: s.id, p: { encontradas: a[0], grau: a[1], recomendacoes: a[2], reentrada_horas: a[3] } }).catch(() => {}); }
  await sql('delete from ans_dedet_cert_extra6 where espaco = $1', [ESPACO]);
  await sql('insert into ans_dedet_cert_extra6 (certificado_id, espaco, dados) select c.id, c.espaco, coalesce(ans_privado.dd6_extra(c.pedido_id), \'{}\') from ans_certificados c where c.espaco = $1 on conflict (certificado_id) do nothing', [ESPACO]);
  // envios: quase todos já mandados; ficam dois para mandar (um deles é a versão nova de uma correção)
  const cs = (await sql('select c.id, c.versao, c.pedido_id, c.substituido_em from ans_certificados c where c.espaco = $1 order by c.emitido', [ESPACO])).rows;
  const corr = new Set(cs.filter((c) => c.versao > 1).map((c) => c.pedido_id)); let deixa = 1;
  for (const c of cs) { if (!c.substituido_em && !corr.has(c.pedido_id) && deixa-- > 0) continue; if (!c.substituido_em && corr.has(c.pedido_id)) continue; await sql("insert into ans_dedet_cert_envios (espaco, certificado_id, canal, por, em) values ($1,$2,'whatsapp',(select usuario from nexo_membros where espaco = $1 and papel = 'dono' limit 1), now() - interval '20 days')", [ESPACO, c.id]); }
  // habilitações: um aplicador em dia (vence logo), outro vencido
  const tec = (await sql("select usuario from nexo_membros where espaco = $1 and permissoes ->> 'ans_cargo' = 'tecnico' order by criado", [ESPACO])).rows.map((x) => x.usuario);
  if (tec[0]) { await api.rpc('dedet6_habilitacao', { p_espaco: ESPACO, p: { pessoa: tec[0], nome: 'Curso de aplicador de saneantes', numero: 'CAS-2291', emissor: 'Senac', emitido: maisDias(H, -340), validade: maisDias(H, 25) } }); await api.rpc('dedet6_habilitacao', { p_espaco: ESPACO, p: { pessoa: tec[0], nome: 'NR-06 (EPI)', emitido: maisDias(H, -100), validade: maisDias(H, 265) } }); }
  if (tec[1]) await api.rpc('dedet6_habilitacao', { p_espaco: ESPACO, p: { pessoa: tec[1], nome: 'Curso de aplicador de saneantes', numero: 'CAS-1874', emissor: 'Senac', emitido: maisDias(H, -800), validade: maisDias(H, -12) } });
  // EPI: o segundo aplicador já confirmou hoje; o primeiro ainda não (aparece para ele no início)
  if (tec[1]) await sql("insert into ans_dedet_epi (espaco, pessoa, dia, itens, exigidos, em) values ($1,$2,$3,'[\"luva\",\"mascara\",\"oculos\"]','[\"luva\"]', now() - interval '2 hours') on conflict do nothing", [ESPACO, tec[1], H]);
  // croqui, mínimo e alertas no cliente da primeira aplicação de hoje
  const [ap] = vivos?.[0] ? (await sql('select cliente_id from ans_pedidos where id = $1', [vivos[0].id])).rows : [];
  if (ap?.cliente_id) {
    for (const [s, n] of [['Cozinha', 4], ['Área externa', 4]]) { const cr = croquiDemo(s, n); await api.rpc('dedet6_setor', { p_espaco: ESPACO, p: { cliente_id: ap.cliente_id, setor: s, minimo: s === 'Área externa' ? 6 : 4, croqui: cr || undefined } }); }
    const ps = (await sql("select id, setor, codigo from ans_dedet_pontos where cliente_id = $1 order by setor, codigo", [ap.cliente_id])).rows, ex = ps.filter((p) => p.setor === 'Área externa');
    const [ant] = (await sql("select v.pedido_id, min(v.em) em from ans_dedet_pontos_visita v join ans_dedet_pontos p on p.id = v.ponto_id where p.cliente_id = $1 group by v.pedido_id order by min(v.em) desc limit 1", [ap.cliente_id])).rows;
    const [outra] = (await sql("select id from ans_pedidos where espaco = $1 and cliente_id = $2 and etapa = 'concluido' and id <> $3 order by concluido_em desc limit 1", [ESPACO, ap.cliente_id, ant?.pedido_id || ESPACO])).rows;
    if (ant && outra && ex.length) for (const [i, p] of ex.entries()) await sql("insert into ans_dedet_pontos_visita (espaco, pedido_id, ponto_id, situacao, em) values ($1,$2,$3,$4, $5::timestamptz - interval '30 days') on conflict do nothing", [ESPACO, outra.id, p.id, i % 2 ? 'consumida' : 'danificada', ant.em]);
    if (ex[1]) await sql("update ans_dedet_pontos_visita set situacao = 'danificada' where ponto_id = $1 and pedido_id = $2", [ps.find((p) => p.setor === 'Área externa' && p !== ex[1])?.id || ex[0].id, ant?.pedido_id || ESPACO]).catch(() => {});
    const foto = croquiDemo('Ponto', 1); if (foto && ex[0]) await api.rpc('dedet6_ponto_foto', { p_ponto: ex[0].id, p_foto: foto });
  }
  // reclamações: uma aberta com prazo, uma com retorno sem cobrar marcado, uma resolvida
  const con = (await sql("select a.pedido_id, p.responsavel from ans_aplicacoes a join ans_pedidos p on p.id = a.pedido_id where a.espaco = $1 and p.etapa = 'concluido' and p.garantia_de is null order by p.concluido_em desc limit 3", [ESPACO])).rows;
  if (con[0]) await api.rpc('dedet6_ocorrencia', { p_espaco: ESPACO, p: { pedido_id: con[0].pedido_id, tipo: 'praga_voltou', praga: 'Baratas', descricao: 'Viu baratas de novo perto do fogão, à noite.', responsavel: con[0].responsavel, prazo: maisDias(H, 1) } });
  if (con[1]) { const o = await api.rpc('dedet6_ocorrencia', { p_espaco: ESPACO, p: { pedido_id: con[1].pedido_id, tipo: 'praga_voltou', descricao: 'Ratos no estacionamento outra vez.', responsavel: con[1].responsavel, prazo: maisDias(H, 3) } }); await api.rpc('dedet6_ocorrencia_retorno', { p_id: o.id, p_quando: `${maisDias(H, 2)}T13:00:00-03:00` }).catch(() => {}); }
  if (con[2]) { const o = await api.rpc('dedet6_ocorrencia', { p_espaco: ESPACO, p: { pedido_id: con[2].pedido_id, tipo: 'cheiro', descricao: 'Cheiro forte no escritório no dia seguinte.', prazo: maisDias(H, -3) } }); await api.rpc('dedet6_ocorrencia_resolver', { p_id: o.id, p_resolucao: 'Orientado a ventilar por mais 2 horas. Cheiro passou.' }); }
  // recebido na porta que não bateu: um esperando decisão, um com desconto pendente do aplicador
  const vv = (await sql("select id, responsavel, (total - pago)::float f from ans_pedidos where espaco = $1 and id = any($2::uuid[]) and total > pago and responsavel is not null order by agendado", [ESPACO, (vivos || []).map((v) => v.id)])).rows;
  for (const [i, v] of vv.slice(2, 4).entries()) {
    const r = await api.rpc('dedet_receber_porta', { p_pedido: v.id, p: { valor: String(Math.min(i ? 150 : 200, v.f)), forma: 'dinheiro', obs: i ? 'Dinheiro na mão' : 'Cliente pagou em dinheiro' } });
    await sql('update ans_dedet_recebidos set recebido_por = $2 where id = $1', [r.id, v.responsavel]);
    await api.rpc('dedet_conferir', { p_id: r.id, p_ok: false, p_obs: i ? 'Entregou R$ 100' : 'Entregou R$ 150' });
    if (i) await api.rpc('dedet6_diferenca', { p_id: r.id, p: { acao: 'descontar', valor: '50', motivo: 'Faltaram R$ 50 na entrega do dinheiro' } });
  }
  // lote aberto perto de vencer
  await sql("update ans_dedet_lotes set validade = $2, saldo = least(coalesce(saldo, qtd), qtd * 0.4) where id = (select l.id from ans_dedet_lotes l where l.espaco = $1 and l.ativo and l.qtd > 0 order by l.validade nulls last limit 1)", [ESPACO, maisDias(H, 12)]);
  // coordenadas: a empresa e quase todos os clientes das visitas (um fica sem, para mostrar)
  await api.rpc('dedet6_onde', { p_espaco: ESPACO, p_alvo: ESPACO, p_lat: -23.5505, p_lng: -46.6333 });
  const cl = (await sql("select distinct cliente_id from ans_pedidos where espaco = $1 and cliente_id is not null and etapa in ('fila','fazendo') and agendado is not null", [ESPACO])).rows;
  const PT = [[-23.5614, -46.6559], [-23.5329, -46.6395], [-23.5874, -46.6576], [-23.5432, -46.6292], [-23.5701, -46.6420], [-23.5205, -46.6187], [-23.5953, -46.6861]];
  for (const [i, c] of cl.entries()) if (i < cl.length - 1 || cl.length === 1) await api.rpc('dedet6_onde', { p_espaco: ESPACO, p_alvo: c.cliente_id, p_lat: PT[i % PT.length][0] + i * 0.001, p_lng: PT[i % PT.length][1] });
  // documento do RT vence em 5 dias: aparece em Vencimentos sem abrir a nova aplicação já com aviso vermelho
  await api.alterar('config', ESPACO, { rt_validade: maisDias(H, 5) }).catch(() => {});
}
