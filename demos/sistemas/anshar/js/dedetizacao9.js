// Anshar · dedetização, parte 9 (banco/52-dedetizacao9.sql): sobra de calda e descarte, litros pela área, responsável técnico (fila e devolução),
// produtos que não vão juntos, acidente ou derramamento, entrega de EPI, valor e motivo do retorno e documentos do cliente por local.
// Três telas novas; o resto entra em telas que já existem (Produtos e modelos, Lotes, Reclamações, Retornos e a folha da aplicação).
import { esc, ico, brl, dataBR, horaBR, hoje, plural, janela, confirma, toast, encolhe, zap } from './util.js';
import { S, por, pode } from './ponte.js';
import { desenhar } from './app.js';
import { papel } from './extra.js';
import { ramo } from './perfil.js';
import { DO_RAMO, MANTER } from './perfil-regras.js';
import { textoRetorno } from './certificado-folha.js';
import { rotas as rotasBase, lerPainel } from './novo-dedetizacao.js';
import { rotas as rotas8 } from './dedetizacao8.js';
import { ACIDENTES, DESTINOS, GRAVIDADES, INTOXICACAO, MOTIVOS_DESC, MOTIVOS_RET, UN_AREA, fichaEpiHTML, juntos, litrosPelaArea, pastaExtraHTML, textoValor } from './dedetizacao9-regras.js';

const doc = typeof document !== 'undefined';
const NOVAS = ['dedet-rt', 'dedet-epi', 'dedet-docs'];
for (const r of NOVAS) DO_RAMO[r] = 'dedetizacao';
if (MANTER.dedetizacao) for (const r of NOVAS) if (!MANTER.dedetizacao.includes(r)) MANTER.dedetizacao.push(r);
const css = () => { if (doc && !document.querySelector('link[href="dedetizacao9.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="dedetizacao9.css">'); };
const escritorio = () => S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const cadastra = () => S.ctx.grava && escritorio();
const rpc = (n, a) => S.api.rpc(n, a);
const br = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const cab = (t, dica, dir = '') => `<header class="cab"><div><h1>${t}</h1>${dica ? `<p class="dica">${dica}</p>` : ''}</div>${dir ? `<div class="cab-dir">${dir}</div>` : ''}</header>`;
const vazio = (t) => `<p class="vazio">${t}</p>`;
const op = (o, sel, v) => `${v == null ? '' : `<option value="">${v}</option>`}${Object.entries(o).map(([k, n]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(n)}</option>`).join('')}`;
const equipe = () => (S.ctx.equipe || []).filter((p) => p.id && p.nome);
const produtos = () => S.perfilD?.dedet?.produtos || [];

// ---------------------------------------------------------------- leituras guardadas: busca uma vez e redesenha
const M = new Map();
function pega(k, busca, depois = () => desenhar(true)) {
  const c = `${S.espaco}:${k}`; if (M.has(c)) return M.get(c);
  M.set(c, undefined); busca().then((r) => { M.set(c, r); depois(); }).catch((e) => { M.set(c, { erro: e.message }); depois(); });
  return undefined;
}
const esquece = (...ks) => { for (const c of [...M.keys()]) if (ks.some((k) => c.startsWith(`${S.espaco}:${k}`))) M.delete(c); };
const ok = (v) => v && !v.erro;
const de = (k) => M.get(`${S.espaco}:${k}`);
const pronto = (v, titulo) => (ok(v) ? null : `${titulo}${vazio(v?.erro ? esc(v.erro) : 'Carregando…')}`);

async function arquivo(a) {
  if (!a) return null;
  if (a.type.startsWith('image/')) return encolhe(a, 1600, 900000);
  if (a.type !== 'application/pdf' || a.size > 3e6) throw new Error('Mande um PDF de até 3 MB ou uma foto.');
  return new Promise((sim, nao) => { const r = new FileReader(); r.onload = () => sim(r.result); r.onerror = () => nao(new Error('Não deu para ler o arquivo.')); r.readAsDataURL(a); });
}
function abre(url, nome) {
  if (!url) throw new Error('Arquivo não encontrado.');
  const [c, b64] = url.split(','), tipo = c.slice(5, c.indexOf(';')), u = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (x) => x.charCodeAt(0))], { type: tipo }));
  if (!window.open(u, '_blank')) { const a = document.createElement('a'); a.href = u; a.download = `${nome}.${tipo === 'application/pdf' ? 'pdf' : tipo.split('/')[1]}`; document.body.append(a); a.click(); a.remove(); }
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
const campoArq = (r) => `<label>${r} <small>PDF ou foto, pode anexar depois</small><input type="file" accept="application/pdf,image/*"></label>`;
const arqDe = (f) => arquivo(f.querySelector('input[type=file]')?.files?.[0]);

// ================================================================ 2 e 4. litros pela área e produtos que não vão juntos
const regras = () => pega('regras', () => rpc('dedet9_regras', { p_espaco: S.espaco }), () => { desenhar(true); pintaArea(); });
export function area9(c) {
  if (ramo() !== 'dedetizacao') return ''; css(); regras(); if (doc) setTimeout(pintaArea);
  return `<div class="d9-area" data-a9="${esc(c.id)}"></div>`;
}
function pintaArea() {
  if (!doc) return; const r = de('regras'); if (!ok(r)) return;
  document.querySelectorAll('[data-a9]').forEach((el) => {
    const x = r.rendimentos[el.dataset.a9]; if (!x || el.firstChild) return;
    const form = el.closest('form, [data-ddf]') || document, area = x.un === 'm2' ? form.querySelector('[name=area]')?.value || '' : '';
    el.innerHTML = `<label>${x.un === 'm2' ? 'Área do local (m²)' : 'Volume do local (m³)'}<input data-a9i inputmode="decimal" maxlength="9" value="${esc(area)}"></label><p class="dica">Rótulo: 1 L de calda cobre ${br(x.por_litro)} ${UN_AREA[x.un]}.</p><p data-a9r aria-live="polite"></p>`;
    sugere(el);
  });
  checaPares();
}
function sugere(el) {
  const x = de('regras')?.rendimentos[el.dataset.a9], l = litrosPelaArea(el.querySelector('[data-a9i]').value, x?.por_litro), s = el.querySelector('[data-a9r]');
  const campo = el.closest('.dd-prod')?.querySelector('[data-c7l]');
  s.innerHTML = l == null ? '' : `Preparar <b>${br(l)} L</b> de calda. ${campo ? `<button type="button" class="link" data-d9="usaL" data-l="${String(l).replace('.', ',')}">Usar este valor</button>` : ''}`;
}
function checaPares() {
  const r = de('regras'); if (!ok(r)) return;
  document.querySelectorAll('[data-prods]').forEach((box) => {
    const l = juntos([...box.querySelectorAll('[data-pid]')].map((e) => e.dataset.pid), r.pares);
    box.parentElement.querySelectorAll(':scope > .d9-par').forEach((e) => e.remove());
    for (const p of l) box.insertAdjacentHTML('afterend', `<p class="d9-par" role="alert">${p.modo === 'impede' ? 'Não podem ir juntos' : 'Atenção'}: ${esc(p.na)} e ${esc(p.nb)}${p.motivo ? `. ${esc(p.motivo)}` : ''}.${p.modo === 'impede' ? ' Tire um dos dois para salvar.' : ''}</p>`);
  });
}
function secaoRegras() {
  if (ramo() !== 'dedetizacao' || !escritorio()) return ''; css(); const r = regras(); if (!ok(r)) return '';
  const ps = produtos().filter((p) => p.ativo !== false), ed = cadastra(); if (!ps.length) return '';
  return `<section class="bloco d9-sec"><h2>Litros pela área</h2><p class="dica">Copie do rótulo quantos m² ou m³ um litro de calda cobre. Na aplicação, o sistema sugere quantos litros preparar.</p><ul class="curta">${ps.map((p) => { const x = r.rendimentos[p.id]; return `<li><span><b>${esc(p.nome)}</b><small>${x ? `1 L cobre ${br(x.por_litro)} ${UN_AREA[x.un]}` : 'sem rendimento'}</small></span>${ed ? `<button type="button" class="link" data-d9="rend" data-id="${esc(p.id)}">${x ? 'Mudar' : 'Anotar'}</button>` : ''}</li>`; }).join('')}</ul></section>
  <section class="bloco d9-sec"><h2>Produtos que não vão juntos</h2><p class="dica">Cadastre o que o rótulo proíbe misturar ou usar na mesma aplicação. O sistema não traz lista pronta.</p>${r.pares.length ? `<ul class="curta">${r.pares.map((p) => `<li><span><b>${esc(p.na)} e ${esc(p.nb)}</b><small>${p.modo === 'impede' ? 'O sistema impede' : 'O sistema avisa'}${p.motivo ? `. ${esc(p.motivo)}` : ''}</small></span>${ed ? `<button type="button" class="link perigo" data-d9="parTira" data-id="${esc(p.id)}">Tirar</button>` : ''}</li>`).join('')}</ul>` : ''}${ed && ps.length > 1 ? `<button type="button" class="bt" data-d9="parNovo">${ico('mais')}Cadastrar um par</button>` : ''}</section>`;
}
const releRegras = async () => { M.set(`${S.espaco}:regras`, await rpc('dedet9_regras', { p_espaco: S.espaco })); desenhar(true); };

// ================================================================ 1. sobra de calda e descarte
const descartes = () => pega('desc', () => rpc('dedet9_descartes', { p_espaco: S.espaco }));
const linhaDesc = (x) => `<li><span><b>${br(x.qtd)} ${esc(x.un || '')} · ${DESTINOS[x.destino]}</b><small>${esc([MOTIVOS_DESC[x.motivo], x.lotes, x.numero && `aplicação ${x.numero}`, x.onde, dataBR(x.quando), x.por].filter(Boolean).join(' · '))}</small></span><span class="d9-bts">${x.tem_comprovante ? `<button type="button" class="link" data-d9="descVer" data-id="${esc(x.id)}">Ver comprovante</button>` : S.ctx.grava && (x.tipo === 'calda' || cadastra()) ? `<button type="button" class="link" data-d9="descFim" data-id="${esc(x.id)}">${x.destino === 'separado' ? 'Registrar a saída' : 'Mudar destino'}</button><button type="button" class="link perigo" data-d9="descTira" data-id="${esc(x.id)}">Desfazer</button>` : ''}</span></li>`;
function secaoDesc() {
  if (ramo() !== 'dedetizacao') return ''; css(); const d = descartes(); if (!Array.isArray(d)) return '';
  return `<section class="d9-card d9-sec"><h2>Sobra de calda e descarte</h2>${d.length ? `<ul class="d9-itens">${d.slice(0, 30).map(linhaDesc).join('')}</ul>` : '<p class="dica">Nada descartado. Produto vencido ou estragado sai do estoque por aqui, com destino e comprovante.</p>'}${cadastra() ? '<div class="d9-bts"><button type="button" class="bt" data-d9="descProd">Descartar produto vencido ou estragado</button></div>' : ''}</section>`;
}
const releDesc = async () => { esquece('desc', 'vis'); const id = location.hash.match(/pedido\/([0-9a-f-]+)/)?.[1]; if (id) esquece(`vis:${id}`); desenhar(true); };
async function descartaProduto() {
  const l = (await rpc('dedet8_lotes', { p_espaco: S.espaco })).filter((x) => x.saldo == null || x.saldo > 0);
  if (!l.length) throw new Error('Nenhum lote com saldo para descartar.');
  janela({ titulo: 'Descartar produto', botao: 'Registrar descarte', corpo: `<label>Lote<select name="lote_id" required><option value="">Escolher</option>${l.map((x) => `<option value="${esc(x.id)}">${esc(x.produto)}, lote ${esc(x.lote)}${x.saldo == null ? '' : ` (tem ${br(x.saldo)} ${esc(x.un || '')})`}${x.validade && x.validade < hoje() ? ', vencido' : ''}</option>`).join('')}</select></label>
    <div class="dois"><label>Quanto <small>na unidade de uso</small><input name="qtd" inputmode="decimal" required maxlength="12"></label><label>Por quê<select name="motivo"><option value="vencido">Vencido</option><option value="estragado">Estragado</option></select></label></div>
    <label>Destino<select name="destino"><option value="separado">${DESTINOS.separado}</option><option value="recolhida">${DESTINOS.recolhida}</option><option value="fornecedor">${DESTINOS.fornecedor}</option></select></label><label>Onde ficou ou quem levou<input name="onde" maxlength="160"></label>${campoArq('Comprovante')}<p class="dica">A quantidade sai do lote e do estoque agora. Recolhido ou devolvido pede o comprovante.</p>`,
  async envia(d, f) { await rpc('dedet9_descarte', { p_espaco: S.espaco, p: { ...d, tipo: 'produto', comprovante: await arqDe(f) } }); toast('Descarte registrado'); await releDesc(); } });
}
const sobra = (pedido) => janela({ titulo: 'Sobra de calda', botao: 'Registrar sobra', corpo: `<div class="dois"><label>Quantos litros sobraram<input name="qtd" inputmode="decimal" required maxlength="8"></label><label>O que foi feito<select name="destino" required><option value="">Escolher</option><option value="reaplicada">${DESTINOS.reaplicada}</option><option value="guardada">${DESTINOS.guardada}</option><option value="recolhida">${DESTINOS.recolhida}</option></select></label></div><label>Onde <small>obrigatório se guardou: identificação e lugar</small><input name="onde" maxlength="160" placeholder="Ex.: bombona 2 com etiqueta, no depósito"></label>${campoArq('Comprovante')}`,
  async envia(d, f) { await rpc('dedet9_descarte', { p_espaco: S.espaco, p: { ...d, tipo: 'calda', pedido_id: pedido, comprovante: await arqDe(f) } }); toast('Sobra registrada'); await releDesc(); } });
const todosDesc = () => [...(Array.isArray(de('desc')) ? de('desc') : []), ...[...M.entries()].filter(([k]) => k.startsWith(`${S.espaco}:vis:`)).flatMap(([, v]) => v?.sobras || [])];
function fechaDesc(id) {
  const x = todosDesc().find((y) => y.id === id), dest = x.tipo === 'calda' ? ['reaplicada', 'guardada', 'recolhida'] : ['separado', 'recolhida', 'fornecedor'];
  janela({ titulo: 'Destino do que sobrou ou foi separado', corpo: `<label>Destino<select name="destino">${dest.map((k) => `<option value="${k}" ${k === x.destino ? 'selected' : ''}>${DESTINOS[k]}</option>`).join('')}</select></label><label>Onde ficou ou quem levou<input name="onde" maxlength="160" value="${esc(x.onde || '')}"></label>${campoArq('Comprovante')}`,
    async envia(d, f) { await rpc('dedet9_descarte', { p_espaco: S.espaco, p: { ...d, id, comprovante: await arqDe(f) } }); toast('Destino salvo'); await releDesc(); } });
}

// ================================================================ a folha da aplicação (escritório e celular)
export function bloco9(P) {
  if (ramo() !== 'dedetizacao' || !P?.id || ['orcamento', 'cancelado'].includes(P.etapa)) return ''; css();
  const v = pega(`vis:${P.id}`, () => rpc('dedet9_visita', { p_pedido: P.id })); if (!ok(v)) return '';
  const mexe = S.ctx.grava && pode('mover');
  return `<div class="d9-vis">${v.rt ? `<p class="d9-par" role="alert">O responsável técnico devolveu em ${dataBR(v.rt.em)} (${esc(v.rt.por || '')}): ${esc(v.rt.motivo)}. Corrija para ser conferido de novo.</p>` : ''}
    ${v.sobras.length ? `<h3 class="dd-sub">Sobra de calda</h3><ul class="d9-itens">${v.sobras.map(linhaDesc).join('')}</ul>` : ''}
    ${mexe ? `<div class="d9-bts"><button type="button" class="link" data-d9="sobra" data-id="${esc(P.id)}">${ico('mais')}Sobrou calda</button><button type="button" class="link" data-d9="acNovo" data-id="${esc(P.id)}">Houve acidente ou derramamento</button></div>` : ''}
    ${v.acidentes ? `<p><a href="#/dedet-reclamacoes">${plural(v.acidentes, 'acidente registrado', 'acidentes registrados')} nesta aplicação</a></p>` : ''}</div>`;
}

// ================================================================ 5. acidente ou derramamento (na tela Reclamações)
const acidentes = () => pega('ac', () => rpc('dedet9_acidentes', { p_espaco: S.espaco }));
function secaoAc() {
  if (ramo() !== 'dedetizacao') return ''; css(); const d = acidentes(); if (!ok(d)) return '';
  return `<section class="d9-sec"><h2>Acidentes e derramamentos</h2><p>Intoxicação: <b>${INTOXICACAO}</b>${d.ceatox ? ` · Ceatox: <b>${esc(d.ceatox)}</b>` : ''}</p>
  ${d.lista.length ? `<div class="d9-lista">${d.lista.map((x) => `<article class="d9-card ${x.gravidade === 'grave' && !x.encerrado_em ? 'grave' : ''}"><h3>${ACIDENTES[x.tipo]} · ${GRAVIDADES[x.gravidade].toLowerCase()} <small>${dataBR(x.quando)} ${horaBR(x.quando)}${x.cliente ? `, ${esc(x.cliente)}` : ''}</small></h3><p>${esc(x.descricao)}</p>
    <p><small>${esc([x.pessoa && `Pessoa: ${x.pessoa}`, x.produto && `Produto: ${x.produto}`, x.antidoto && `Antídoto: ${x.antidoto}`, x.providencia && `Feito na hora: ${x.providencia}`, x.por && `Anotado por ${x.por}`].filter(Boolean).join(' · '))}</small></p>
    ${x.acompanhamento.length ? `<ul class="d9-itens">${x.acompanhamento.map((a) => `<li><span>${esc(a.texto)}<small>${dataBR(a.em)} ${horaBR(a.em)}, ${esc(a.por || '')}</small></span></li>`).join('')}</ul>` : ''}
    <div class="d9-bts">${x.encerrado_em ? `<small>Encerrado em ${dataBR(x.encerrado_em)}</small>` : S.ctx.grava ? `<button type="button" class="bt bt-mini" data-d9="acSegue" data-id="${esc(x.id)}">Anotar acompanhamento</button>` : ''}${x.tem_foto ? `<button type="button" class="link" data-d9="acFoto" data-id="${esc(x.id)}">Ver foto</button>` : ''}</div></article>`).join('')}</div>` : '<p class="dica">Nenhum acidente registrado.</p>'}
  ${S.ctx.grava && pode('mover') ? '<button type="button" class="bt" data-d9="acNovo">Registrar acidente ou derramamento</button>' : ''}</section>`;
}
async function novoAcidente(pedido) {
  if (!produtos().length) await lerPainel().catch(() => {});
  const inf = await rpc('dedet9_acidentes', { p_espaco: S.espaco }).catch(() => ({}));
  const ps = produtos();
  janela({ titulo: 'Acidente ou derramamento', largo: true, botao: 'Registrar', corpo: `<p>Alguém passou mal? Ligue agora: <b>${INTOXICACAO}</b>${inf.ceatox ? ` ou <b>${esc(inf.ceatox)}</b>` : ''}.</p>
    <div class="dois"><label>O que houve<select name="tipo" required>${op(ACIDENTES, '', 'Escolher')}</select></label><label>Gravidade<select name="gravidade" required>${op(GRAVIDADES, '', 'Escolher')}</select></label></div>
    <label>O que aconteceu<textarea name="descricao" rows="3" required minlength="3" maxlength="600"></textarea></label>
    <div class="dois"><label>Quem foi atingido<input name="pessoa" maxlength="80"></label><label>Produto<select name="produto_id"><option value="">Nenhum ou não sei</option>${ps.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></label></div><p class="dica" data-antidoto></p>
    <label>O que foi feito na hora<textarea name="providencia" rows="2" maxlength="600"></textarea></label><label>Foto <small>se tiver</small><input type="file" accept="image/*" capture="environment"></label>`,
  aoAbrir: (j) => { j.querySelector('[name=produto_id]').onchange = (e) => { const p = ps.find((x) => x.id === e.target.value); j.querySelector('[data-antidoto]').textContent = p?.antidoto ? `Antídoto cadastrado: ${p.antidoto}` : ''; }; },
  async envia(d, f) { const a = f.querySelector('input[type=file]').files[0]; await rpc('dedet9_acidente', { p_espaco: S.espaco, p: { ...d, pedido_id: pedido || null, foto: a ? await encolhe(a, 1000, 290000) : null } }); toast('Acidente registrado'); esquece('ac', 'vis'); desenhar(true); } });
}
const segueAcidente = (id) => janela({ titulo: 'Acompanhamento', botao: 'Anotar', corpo: '<label>O que foi feito ou como a pessoa está<textarea name="nota" rows="3" required maxlength="400"></textarea></label><label class="caixinha"><input type="checkbox" name="encerrar"><span>Encerrar: não precisa mais acompanhar</span></label>',
  async envia(d) { await rpc('dedet9_acidente', { p_espaco: S.espaco, p: { id, nota: d.nota, encerrar: !!d.encerrar } }); toast('Anotado'); esquece('ac'); desenhar(true); } });

// ================================================================ 3. conferência do responsável técnico
const fila = () => pega('rt', () => rpc('dedet9_rt_fila', { p_espaco: S.espaco }));
const rtT = {
  entra() { css(); esquece('rt'); },
  render() {
    const T = cab('Conferência do responsável técnico', 'Com a opção ligada, o certificado só sai depois que o responsável técnico aprovar.'), d = fila();
    const p = pronto(d, T); if (p) return p;
    if (!d.exige) return `${T}${vazio('A conferência está desligada. Para ligar, marque em <a href="#/ajustes?aba=empresa">Administração, Empresa</a>: "Exigir que o responsável técnico confira".')}`;
    const quem = d.gestao ? `<label class="d9-sec">Quem é o responsável técnico na equipe<select data-d9rt><option value="">Só a gestão e quem tem o nome do RT da empresa</option>${equipe().map((x) => `<option value="${esc(x.id)}" ${x.id === d.pessoa ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>` : '';
    if (!d.pode) return `${T}${vazio('Quem confere é o responsável técnico ou a gestão.')}`;
    return `${T}${d.lista.length ? `<div class="d9-lista">${d.lista.map((x) => `<article class="d9-card"><h2>Nº ${esc(x.numero)}, ${esc(x.cliente || '')} <small>${x.quando ? dataBR(x.quando) : ''}, ${esc(x.aplicador || 'sem aplicador')}</small></h2>
      <p>${esc([(x.pragas || []).join(', '), (x.ambientes || []).map((a) => a.nome).join(', ')].filter(Boolean).join(' · '))}</p>
      <ul class="d9-itens">${(x.produtos || []).map((y) => `<li><span>${esc(y.nome || '')}<small>${esc([y.lote && `lote ${y.lote}`, y.validade && `validade ${dataBR(y.validade)}`, y.diluicao, y.qtd].filter(Boolean).join(', '))}</small></span></li>`).join('') || '<li>Nenhum produto anotado</li>'}</ul>
      ${x.falta.length ? `<div class="d9-par"><p>Falta acertar:</p><ul>${x.falta.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}${x.devolvido ? `<p><small>Devolvido em ${dataBR(x.devolvido.em)}: ${esc(x.devolvido.motivo)}</small></p>` : ''}
      <div class="d9-bts">${S.ctx.grava ? `<button type="button" class="bt bt-pri" data-d9="rtOk" data-id="${esc(x.pedido_id)}">Aprovar</button><button type="button" class="bt" data-d9="rtVolta" data-id="${esc(x.pedido_id)}">Devolver</button>` : ''}<a href="#/pedido/${esc(x.pedido_id)}">Abrir a aplicação</a></div></article>`).join('')}</div>` : vazio('Nada esperando a sua conferência.')}${quem}`;
  },
};
const releRT = async () => { esquece('rt', 'vis', 'hoje'); desenhar(true); };

// ================================================================ 6. entrega de EPI
const epis = () => pega('epi', () => rpc('dedet9_epi_lista', { p_espaco: S.espaco }));
const ITENS_EPI = ['Luvas nitrílicas', 'Máscara com filtro', 'Filtro da máscara', 'Óculos de proteção', 'Macacão impermeável', 'Botas de PVC', 'Avental', 'Capacete'];
const epiT = {
  entra() { css(); esquece('epi'); },
  render() {
    const d = epis(), T = cab('EPI entregue', 'O que cada pessoa recebeu, com assinatura e ficha para imprimir. A validade também aparece em Ferramentas e EPI.', ok(d) && d.cuida ? `<button type="button" class="bt bt-pri" data-d9="epiNovo">${ico('mais')}Entregar EPI</button>` : '');
    const p = pronto(d, T); if (p) return p;
    const g = new Map(); for (const x of d.lista) (g.get(x.pessoa) || g.set(x.pessoa, []).get(x.pessoa)).push(x);
    return `${T}${g.size ? `<div class="d9-lista">${[...g].map(([u, l]) => `<section class="d9-card"><h2>${esc(l[0].nome || '')}</h2><ul class="d9-itens">${l.map((x) => `<li><span>${x.qtd} × ${esc(x.item)}<small>${esc([x.tamanho && `tamanho ${x.tamanho}`, x.ca && `CA ${x.ca}`, `entregue ${dataBR(x.entregue_em)}`, x.validade && `vale até ${dataBR(x.validade)}`, x.devolvido_em && `devolvido ${dataBR(x.devolvido_em)}${x.devolvido_obs ? ` (${x.devolvido_obs})` : ''}`, x.assinado_em ? 'assinado' : 'falta assinar'].filter(Boolean).join(', '))}</small></span>${d.cuida && !x.devolvido_em ? `<span class="d9-bts"><button type="button" class="link" data-d9="epiTroca" data-id="${esc(x.id)}">Trocar</button><button type="button" class="link" data-d9="epiVolta" data-id="${esc(x.id)}">Devolveu</button></span>` : ''}</li>`).join('')}</ul>
      <div class="d9-bts">${S.ctx.grava && l.some((x) => !x.assinado_em) && (d.cuida || u === d.eu) ? `<button type="button" class="bt bt-pri" data-d9="epiAssina" data-id="${esc(u)}">Assinar</button>` : ''}<button type="button" class="bt" data-d9="epiFicha" data-id="${esc(u)}">${ico('imprimir')}Imprimir a ficha</button></div></section>`).join('')}</div>` : vazio(d.cuida ? 'Nenhuma entrega ainda. Toque em "Entregar EPI" quando der um equipamento a alguém.' : 'Nada foi entregue no seu nome ainda.')}`;
  },
};
const releEpi = async () => { esquece('epi', 'hoje'); desenhar(true); };
function entregaEpi(antes) {
  janela({ titulo: antes ? `Trocar ${antes.item} de ${antes.nome}` : 'Entregar EPI', botao: 'Registrar entrega', corpo: `${antes ? `<input type="hidden" name="pessoa" value="${esc(antes.pessoa)}"><input type="hidden" name="troca_de" value="${esc(antes.id)}">` : `<label>Para quem<select name="pessoa" required><option value="">Escolher</option>${equipe().map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></label>`}
    <label>O que foi entregue<input name="item" required maxlength="80" list="d9-epi" value="${esc(antes?.item || '')}"><datalist id="d9-epi">${ITENS_EPI.map((x) => `<option value="${x}">`).join('')}</datalist></label>
    <div class="dois"><label>Tamanho<input name="tamanho" maxlength="20" value="${esc(antes?.tamanho || '')}"></label><label>CA<input name="ca" maxlength="20" inputmode="numeric" value="${esc(antes?.ca || '')}"></label><label>Quantidade<input name="qtd" inputmode="numeric" maxlength="3" value="${esc(antes?.qtd || 1)}" required></label><label>Entregue em<input type="date" name="entregue_em" max="${hoje()}" value="${hoje()}" required></label></div><label>Vale até <small>se tiver validade</small><input type="date" name="validade"></label>`,
  async envia(d) { await rpc('dedet9_epi', { p_espaco: S.espaco, p: d }); toast('Entrega registrada'); await releEpi(); } });
}
function assinaEpi(pessoa) {
  const l = de('epi').lista.filter((x) => x.pessoa === pessoa && !x.assinado_em); let tracos = 0;
  janela({ titulo: `Assinatura de ${l[0].nome}`, botao: 'Salvar assinatura', corpo: `<p>Recebi: ${esc(l.map((x) => `${x.qtd} × ${x.item}`).join(', '))}.</p><canvas class="d9-pad" width="450" height="170" aria-label="Quadro de assinatura"></canvas><button type="button" class="link" data-limpa>Limpar</button>`,
    aoAbrir: (j) => {
      const c = j.querySelector('canvas'), x = c.getContext('2d'); let desce = false;
      const limpa = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, 450, 170); tracos = 0; }; limpa();
      const ponto = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * 450 / r.width, (e.clientY - r.top) * 170 / r.height]; };
      c.onpointerdown = (e) => { desce = true; c.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(...ponto(e)); };
      c.onpointermove = (e) => { if (!desce) return; x.lineWidth = 2; x.lineCap = 'round'; x.strokeStyle = '#111'; x.lineTo(...ponto(e)); x.stroke(); tracos++; };
      c.onpointerup = c.onpointercancel = () => { desce = false; };
      j.querySelector('[data-limpa]').onclick = limpa;
    },
    async envia(d, f) { if (tracos < 8) throw new Error('Assine no quadro antes de salvar.'); const c = f.querySelector('canvas'); let u = c.toDataURL('image/png'); if (u.length > 85000) u = c.toDataURL('image/jpeg', 0.7); await rpc('dedet9_epi_assinar', { p_espaco: S.espaco, p_pessoa: pessoa, p_assinatura: u }); toast('Assinatura guardada'); await releEpi(); } });
}

// ================================================================ 8. documentos do cliente por local
const docs = () => pega('docs', async () => { const [d, l] = await Promise.all([rpc('rf_docs', { p_espaco: S.espaco }), rpc('dedet9_docs_locais', { p_espaco: S.espaco })]); return { ...d, locais: l || {} }; });
const SIT = { vencido: 'Vencido', vencendo: 'Vencendo', em_dia: 'Em dia', sem_prazo: 'Sem vencimento' };
const docsT = {
  entra() { css(); esquece('docs'); },
  render() {
    const d = docs(), T = cab('Documentos do cliente', 'O que o restaurante, o mercado ou outro local precisa ter em dia, com aviso antes de vencer.', ok(d) && d.edita ? `<button type="button" class="bt bt-pri" data-d9="docNovo">${ico('mais')}Novo documento</button>` : '');
    const p = pronto(d, T); if (p) return p;
    const g = new Map(); for (const x of d.lista) { const k = `${x.cliente}${d.locais[x.id] ? `, ${d.locais[x.id].local}` : ''}`; (g.get(k) || g.set(k, []).get(k)).push(x); }
    return `${T}${g.size ? `<div class="d9-lista">${[...g].map(([nome, l]) => `<section class="d9-card ${l.some((x) => x.situacao === 'vencido') ? 'grave' : ''}"><h2>${esc(nome)}</h2><ul class="d9-itens">${l.map((x) => `<li><span>${esc(x.titulo)}<small class="${x.situacao === 'vencido' ? 'tarde' : ''}">${SIT[x.situacao]}${x.vence ? `, vence ${dataBR(x.vence)}` : ''}${x.numero ? `, nº ${esc(x.numero)}` : ''}</small></span><span class="d9-bts">${x.tem_foto ? `<button type="button" class="link" data-d9="docVer" data-id="${esc(x.id)}">Ver</button>` : ''}${d.edita ? `<button type="button" class="link" data-d9="docMuda" data-id="${esc(x.id)}">Mudar ou renovar</button><button type="button" class="link perigo" data-d9="docTira" data-id="${esc(x.id)}">Apagar</button>` : ''}</span></li>`).join('')}</ul></section>`).join('')}</div>` : vazio('Nenhum documento. Toque em "Novo documento" para anotar o que um local precisa ter e quando vence.')}`;
  },
};
const releDocs = async () => { esquece('docs', 'hoje'); desenhar(true); };
function editaDoc(x = {}) {
  const d = de('docs'), cl = (S.D.clientes || []).filter((c) => c.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome)), loc = d.locais[x.id]?.local_id || '';
  const enche = async (j, cliente) => { const l = cliente ? (await S.api.listar('locais', { eq: { cliente_id: cliente } }).catch(() => [])).filter((y) => y.ativo !== false) : []; j.querySelector('[name=local]').innerHTML = `<option value="">O cliente todo</option>${l.map((y) => `<option value="${esc(y.id)}" ${y.id === loc ? 'selected' : ''}>${esc(y.nome)}</option>`).join('')}`; };
  janela({ titulo: x.id ? 'Mudar o documento' : 'Novo documento do cliente', botao: 'Salvar documento', corpo: `<label>Cliente<select name="cliente_id" required><option value="">Escolher</option>${cl.map((c) => `<option value="${esc(c.id)}" ${c.id === x.cliente_id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label><label>Local<select name="local"><option value="">O cliente todo</option></select></label>
    <label>Nome do documento<input name="titulo" required minlength="2" maxlength="120" list="d9-doc" value="${esc(x.titulo || '')}"><datalist id="d9-doc">${['Alvará sanitário', 'Licença de funcionamento', 'Certificado de limpeza da caixa d’água', 'Manual de boas práticas', 'Certificado de controle de pragas'].map((n) => `<option value="${n}">`).join('')}</datalist></label>
    <div class="dois"><label>Vence em<input type="date" name="vence" value="${esc(x.vence || '')}"></label><label>Número<input name="numero" maxlength="60" value="${esc(x.numero || '')}"></label></div><label>Foto do documento <small>se tiver</small><input type="file" accept="image/*"></label>`,
  aoAbrir: (j) => { j.querySelector('[name=cliente_id]').onchange = (e) => enche(j, e.target.value); enche(j, x.cliente_id); },
  async envia(v, f) {
    const a = f.querySelector('input[type=file]').files[0];
    const id = await rpc('rf_doc_salvar', { p_espaco: S.espaco, p: { id: x.id || null, cliente_id: v.cliente_id, contrato_id: x.contrato_id || null, tipo: x.tipo || 'outro', titulo: v.titulo, numero: v.numero, vence: v.vence, emitido: x.emitido || null, link: x.link || null, obs: x.obs || null, ...(a ? { foto: await encolhe(a, 1400, 440000) } : {}) } });
    await rpc('dedet9_doc_local', { p_id: id, p_local: v.local || null }); toast('Documento salvo'); await releDocs();
  } });
}

// ================================================================ 7. retornos: valor do último serviço e motivo
const rets = () => pega('ret', () => rpc('dedet9_retornos', { p_espaco: S.espaco }));
function pintaRet(t) {
  if (ramo() !== 'dedetizacao' || !escritorio()) return; css(); const d = rets(); if (!ok(d)) return;
  t.querySelectorAll('.dd-tab tbody tr').forEach((tr) => {
    const id = tr.querySelector('[data-rtipo]')?.dataset.rtipo || tr.querySelector('[data-a^=r][data-id]')?.dataset.id, x = d[id]; if (!x || tr.querySelector('.d9-ret')) return;
    if (x.valor && !x.contrato) tr.cells[2].insertAdjacentHTML('beforeend', `<small>Último serviço: <b>${brl(x.valor)}</b></small>`);
    tr.cells[4].insertAdjacentHTML('beforeend', `<label class="d9-ret"><span class="so-leitor">Motivo do retorno</span><select data-d9mot="${esc(id)}" ${S.ctx.grava ? '' : 'disabled'}>${op(MOTIVOS_RET, x.motivo, 'Sem motivo')}</select></label>`);
  });
}
function lembra(id) {
  const r = (S.perfilD?.dedet?.retornos || []).find((y) => y.id === id), x = de('ret')?.[id];
  if (!r?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
  zap(r.telefone, textoValor(textoRetorno({ cliente: r.cliente, empresa: S.cfg.nome, pragas: (r.pragas || []).join(', '), data: r.data, ultima: r.concluido_em }), x && !x.contrato ? x.valor : null));
  if (S.ctx.grava) rpc('dedet_contato', { p_retorno: r.id, p: { canal: 'whatsapp', resultado: 'falou', obs: 'Lembrete mandado pelo WhatsApp' } }).then(() => lerPainel()).then(() => desenhar(true)).catch(() => {});
}

// ================================================================ início e pasta da vigilância
export function hoje9() {
  if (ramo() !== 'dedetizacao') return ''; css();
  const d = pega('hoje', () => rpc('dedet9_hoje', { p_espaco: S.espaco })); if (!ok(d)) return '';
  return [d.rt && ['dedet-rt', plural(d.rt, 'aplicação esperando a conferência do responsável técnico', 'aplicações esperando a conferência do responsável técnico')], d.epi && ['dedet-epi', 'Você tem EPI recebido para assinar'], d.docs && ['dedet-docs', plural(d.docs, 'documento de cliente vencido ou vencendo', 'documentos de clientes vencidos ou vencendo')]]
    .filter(Boolean).map(([h, t]) => `<p class="d9-par"><a href="#/${h}">${t}</a></p>`).join('');
}
export async function pasta9(p) { return pastaExtraHTML(await rpc('dedet9_pasta', { p_espaco: S.espaco, p })); }

// ================================================================ cliques
const AC = {
  usaL(b) { const i = b.closest('.dd-prod').querySelector('[data-c7l]'); i.value = b.dataset.l; i.dispatchEvent(new Event('input', { bubbles: true })); },
  rend(b) {
    const p = produtos().find((x) => x.id === b.dataset.id), x = de('regras').rendimentos[p.id];
    janela({ titulo: `Rendimento de ${p.nome}`, corpo: `<div class="dois"><label>1 litro de calda cobre<input name="v" inputmode="decimal" maxlength="9" value="${x ? String(x.por_litro).replace('.', ',') : ''}"></label><label>Medida<select name="un">${op(UN_AREA, x?.un || 'm2')}</select></label></div><p class="dica">Copie do rótulo. Em branco tira o rendimento.</p>`,
      async envia(d) { await rpc('dedet9_rendimento', { p_produto: p.id, p_valor: d.v, p_un: d.un }); toast('Salvo'); await releRegras(); } });
  },
  parNovo() {
    const ps = produtos().filter((p) => p.ativo !== false), o = `<option value="">Escolher</option>${ps.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}`;
    janela({ titulo: 'Produtos que não vão juntos', corpo: `<div class="dois"><label>Produto<select name="a" required>${o}</select></label><label>Não vai com<select name="b" required>${o}</select></label></div><label>Na aplicação, o sistema<select name="modo"><option value="impede">Impede salvar os dois</option><option value="avisa">Só avisa</option></select></label><label>O que o rótulo diz <small>se quiser</small><input name="motivo" maxlength="200"></label>`,
      async envia(d) { await rpc('dedet9_par', { p_espaco: S.espaco, p: d }); toast('Par cadastrado'); await releRegras(); } });
  },
  async parTira(b) { await rpc('dedet9_par', { p_espaco: S.espaco, p: { id: b.dataset.id, tirar: true } }); toast('Par tirado'); await releRegras(); },
  descProd: () => descartaProduto(),
  sobra: (b) => sobra(b.dataset.id),
  descFim: (b) => fechaDesc(b.dataset.id),
  async descTira(b) { if (!(await confirma('Desfazer este registro', 'O registro sai da lista. Se era descarte de produto, a quantidade volta para o lote e o estoque.', 'Desfazer'))) return; await rpc('dedet9_descarte', { p_espaco: S.espaco, p: { id: b.dataset.id, cancelar: true } }); toast('Desfeito'); await releDesc(); },
  async descVer(b) { abre(await rpc('dedet9_comprovante', { p_id: b.dataset.id }), 'comprovante'); },
  acNovo: (b) => novoAcidente(b.dataset.id),
  acSegue: (b) => segueAcidente(b.dataset.id),
  async acFoto(b) { const src = await rpc('dedet9_acidente_foto', { p_id: b.dataset.id }); janela({ titulo: 'Foto do acidente', largo: true, botao: '', corpo: `<img style="max-width:100%" src="${esc(src)}" alt="Foto do acidente">` }); },
  async rtOk(b) { const r = await rpc('dedet9_rt_decidir', { p_pedido: b.dataset.id, p_ok: true }); toast(r?.certificado ? `Aprovado. Certificado emitido: ${r.certificado}` : 'Aprovado'); await releRT(); },
  rtVolta: (b) => janela({ titulo: 'Devolver para corrigir', botao: 'Devolver', corpo: '<label>O que precisa ser corrigido<textarea name="motivo" rows="3" required minlength="3" maxlength="300"></textarea></label>', async envia(d) { await rpc('dedet9_rt_decidir', { p_pedido: b.dataset.id, p_ok: false, p_motivo: d.motivo }); toast('Devolvido'); await releRT(); } }),
  epiNovo: () => entregaEpi(),
  epiTroca: (b) => entregaEpi(de('epi').lista.find((x) => x.id === b.dataset.id)),
  epiVolta: (b) => janela({ titulo: 'Devolução de EPI', botao: 'Registrar devolução', corpo: `<label>Dia<input type="date" name="devolvido_em" max="${hoje()}" value="${hoje()}" required></label><label>Observação<input name="obs" maxlength="200" placeholder="Ex.: estragado"></label>`, async envia(d) { await rpc('dedet9_epi', { p_espaco: S.espaco, p: { ...d, id: b.dataset.id } }); toast('Devolução registrada'); await releEpi(); } }),
  epiAssina: (b) => assinaEpi(b.dataset.id),
  epiFicha(b) { const l = de('epi').lista.filter((x) => x.pessoa === b.dataset.id); papel(fichaEpiHTML(S.cfg, l[0].nome, [...l].reverse())); },
  docNovo: () => editaDoc(),
  docMuda: (b) => editaDoc(de('docs').lista.find((x) => x.id === b.dataset.id)),
  async docVer(b) { const src = await rpc('rf_doc_foto', { p_id: b.dataset.id }); janela({ titulo: 'Documento', largo: true, botao: '', corpo: `<img style="max-width:100%" src="${esc(src)}" alt="Foto do documento">` }); },
  async docTira(b) { if (!(await confirma('Apagar documento', 'O documento sai da lista e não dá para recuperar.', 'Apagar'))) return; await rpc('rf_doc_apagar', { p_id: b.dataset.id }); toast('Apagado'); await releDocs(); },
};
if (doc) {
  document.addEventListener('click', async (e) => {
    if (e.target.closest?.('[data-dd="tira"], [data-dd="addp"]')) setTimeout(pintaArea);
    const b = e.target.closest?.('[data-d9]'); if (!b || !AC[b.dataset.d9]) return; e.preventDefault(); try { await AC[b.dataset.d9](b); } catch (x) { toast(x.message, 'erro'); }
  });
  document.addEventListener('input', (e) => { const el = e.target.matches?.('[data-a9i]') && e.target.closest('[data-a9]'); if (el) sugere(el); });
  document.addEventListener('change', async (e) => {
    const t = e.target;
    try {
      if (t.dataset?.d9mot) { await rpc('dedet9_retorno_motivo', { p_retorno: t.dataset.d9mot, p_motivo: t.value }); esquece('ret'); toast('Motivo salvo'); }
      else if (t.matches?.('[data-d9rt]')) { await rpc('dedet9_rt_pessoa', { p_espaco: S.espaco, p_pessoa: t.value || null }); toast('Responsável técnico salvo'); await releRT(); }
    } catch (x) { toast(x.message, 'erro'); }
  });
}

// ---------------------------------------------------------------- entra nas telas que já existem (uma vez, quando o app monta o menu)
let feito = false;
function junta(rota, extra, { entra, depois, acoes } = {}) {
  const o = rotas8[rota]?.[2] || rotasBase[rota]?.[2]; if (!o) return;
  const { render, entra: antes, depois: dp } = o;
  o.render = function (a) { return render.call(this, a) + extra(); };
  o.entra = function (a) { entra?.(); return antes?.call(this, a); };
  if (depois) o.depois = function (t, a) { dp?.call(this, t, a); depois(t); };
  if (acoes) o.acoes = { ...o.acoes, ...acoes };
}
function embrulha() {
  if (feito) return; feito = true;
  junta('dedet-produtos', secaoRegras, { entra: () => esquece('regras'), depois: () => pintaArea() });
  junta('dedet-lotes', secaoDesc, { entra: () => esquece('desc') });
  junta('dedet-reclamacoes', secaoAc, { entra: () => esquece('ac') });
  junta('dedet-retornos', () => '', { entra: () => esquece('ret'), depois: pintaRet, acoes: { rZap: (b) => (ramo() === 'dedetizacao' ? lembra(b.dataset.id) : null) } });
}
export const rotas = {
  get 'dedet-rt'() { embrulha(); return ['Conferência do responsável técnico', 'ok', rtT]; },
  get 'dedet-epi'() { return ['EPI entregue', 'itens', epiT]; },
  get 'dedet-docs'() { return ['Documentos do cliente', 'pedidos', docsT]; },
};
export const menu = [['dedet-rt', 'Conferência do responsável técnico', 'ok'], ['dedet-epi', 'EPI entregue', 'itens'], ['dedet-docs', 'Documentos do cliente', 'pedidos']];
export const financeiro = { rotas: {}, menu: [] }, estoque = { rotas: {}, menu: [] }, admin = { rotas: {}, menu: [] };

// ================================================================ demonstração (só no ramo dedetização)
export async function demo(api, { ESPACO, db }) {
  const sql = async (q, a = []) => (await db.query(q, a)).rows;
  if ((await sql('select ramo from ans_perfil where espaco = $1', [ESPACO]))[0]?.ramo !== 'dedetizacao') return;
  const tenta = async (f) => { try { await f(); } catch (e) { console.warn('exemplo da dedetização (parte 9):', e.message); } };
  const chamar = (n, a) => api.rpc(n, a);
  const ps = await sql('select id, nome from ans_dedet_produtos where espaco = $1', [ESPACO]), pid = (n) => ps.find((p) => p.nome === n)?.id;
  await tenta(async () => { if (pid('Piretroide CE')) await chamar('dedet9_rendimento', { p_produto: pid('Piretroide CE'), p_valor: '20', p_un: 'm2' }); if (pid('Piretroide CE') && pid('Cupinicida SC')) await chamar('dedet9_par', { p_espaco: ESPACO, p: { a: pid('Piretroide CE'), b: pid('Cupinicida SC'), modo: 'avisa', motivo: 'Exemplo: o rótulo pede para não misturar no mesmo pulverizador' } }); });
  const feitas = await sql("select p.id from ans_pedidos p join ans_aplicacoes a on a.pedido_id = p.id where p.espaco = $1 and p.etapa = 'concluido' order by p.concluido_em desc limit 3", [ESPACO]);
  await tenta(async () => { if (feitas[0]) await chamar('dedet9_descarte', { p_espaco: ESPACO, p: { tipo: 'calda', pedido_id: feitas[0].id, qtd: '1,5', destino: 'guardada', onde: 'Bombona 2 com etiqueta, no depósito' } }); });
  await tenta(async () => { const [l] = await sql("select id, validade < current_date as venceu from ans_dedet_lotes where espaco = $1 and coalesce(saldo, qtd) >= 500 order by validade limit 1", [ESPACO]); if (l) await chamar('dedet9_descarte', { p_espaco: ESPACO, p: { tipo: 'produto', lote_id: l.id, qtd: '100', motivo: l.venceu ? 'vencido' : 'estragado', destino: 'separado', onde: 'Caixa de descarte do depósito' } }); });
  await tenta(async () => { await chamar('dedet9_acidente', { p_espaco: ESPACO, p: { pedido_id: feitas[1]?.id || null, produto_id: pid('Piretroide CE') || null, tipo: 'derramamento', gravidade: 'leve', descricao: 'Cerca de meio litro de calda caiu no chão do depósito ao encher o pulverizador.', providencia: 'Contido com serragem e recolhido em saco identificado.' } }); });
  const tec = await sql("select usuario from nexo_membros where espaco = $1 and permissoes ->> 'ans_cargo' = 'tecnico' order by criado", [ESPACO]);
  await tenta(async () => {
    for (const [i, t] of tec.slice(0, 2).entries()) for (const [item, tamanho, ca, qtd] of [['Máscara com filtro', 'M', '00000', 1], ['Luvas nitrílicas', i ? 'M' : 'G', '00000', 2]]) await chamar('dedet9_epi', { p_espaco: ESPACO, p: { pessoa: t.usuario, item, tamanho, ca, qtd: String(qtd), validade: maisDias(hoje(), 90 + i * 30) } });
  });
  await tenta(async () => {
    const cl = await sql('select c.id from ans_clientes c where c.espaco = $1 order by c.nome limit 2', [ESPACO]);
    for (const [i, c] of cl.entries()) await chamar('rf_doc_salvar', { p_espaco: ESPACO, p: { cliente_id: c.id, tipo: 'outro', titulo: i ? 'Certificado de limpeza da caixa d’água' : 'Alvará sanitário', vence: maisDias(hoje(), i ? 200 : 18) } });
  });
}
const maisDias = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
