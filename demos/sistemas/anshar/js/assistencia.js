// Anshar · assistência técnica: "Receber aparelho" numa tela só (abre a OS em menos de 1 minuto), comprovante A4 e bobina 80 mm,
// ficha de entrada na folha da OS, senha do aparelho guardada à parte, aviso de pronto e de orçamento no WhatsApp sem digitar.
// Textos e contas sem tela: assistencia-regras.js. Banco: banco/20-assistencia.sql.
import { esc, $, $$, ico, brl, num, campoNum, hoje, maisDias, dataBR, toast, janela, zap, encolhe, acha, plural, novoId } from './util.js';
import { S, por, pode, carregar, linkOrcamento } from './ponte.js';
import { desenhar } from './app.js';
import { enderecoUn } from './extra.js';
import { ramo, visivel } from './perfil.js';
import { TIPOS, ACESSORIOS, ESTADOS, ficha, msgPronto, msgOrcamento, msgRecebido, padraoOk, padraoTexto, segundos, comprovante, rotuloSerie } from './assistencia-regras.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="assistencia.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'assistencia.css'; document.head.append(l); }

const MARCAS = ['Samsung', 'Apple', 'Motorola', 'Xiaomi', 'LG', 'Realme', 'Asus', 'Lenovo', 'Dell', 'Acer', 'HP', 'Positivo', 'Multilaser'];
const DEFEITOS = ['Tela quebrada', 'Não carrega', 'Não liga', 'Bateria dura pouco', 'Caiu na água', 'Sem som', 'Câmera não funciona', 'Lento, travando'];
const so = (x) => String(x || '').replace(/\D/g, '');
const zero = () => ({ cli: null, nome: '', tel: '', aparelho: 'celular', marca: '', modelo: '', serie: '', senha: '', padrao: [], ac: [], es: [], defeito: '', previsao: '', valor: '', aprovado: true, fotos: [], assinatura: null, sujo: false, t0: Date.now(), ok: null, ref: novoId() });
let R = zero(), urls = [];

// ---------------------------------------------------------------- tela "Receber aparelho"
const chip = (a, v, on, txt = v) => `<button type="button" data-a="${a}" data-v="${esc(v)}" aria-pressed="${on}">${on ? ico('ok') : ''}${esc(txt)}</button>`;
function cliHTML() {
  const c = R.cli && por('clientes', R.cli);
  if (c) return `<div class="escolhido rc-cli-ok"><span><b>${esc(c.nome)}</b>${c.telefone ? `<small>${esc(c.telefone)}</small>` : ''}</span><button type="button" class="link" data-a="rcSemCli">Trocar</button></div>`;
  return `<div class="rc-dois"><label>Telefone (WhatsApp)<input id="rtel" type="tel" inputmode="tel" autocomplete="off" maxlength="30" value="${esc(R.tel)}" placeholder="(21) 99999-0000"></label>
    <div class="campo" data-busca="rcli"><label for="rnome">Nome do cliente</label><input id="rnome" autocomplete="off" maxlength="120" value="${esc(R.nome)}" placeholder="Nome ou busca de quem já é cliente"><ul hidden></ul></div></div>`;
}
const padraoHTML = () => `<div class="rc-padrao" data-padrao role="group" aria-label="Padrão de desbloqueio: toque nos pontos na ordem">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => { const i = R.padrao.indexOf(n); return `<button type="button" data-pt="${n}" aria-pressed="${i >= 0}" aria-label="Ponto ${n}">${i >= 0 ? `<b>${i + 1}</b>` : ''}</button>`; }).join('')}</div>
  <p class="dica" data-padrao-t>${R.padrao.length ? `Padrão: ${padraoTexto(R.padrao.join('-'))}${R.padrao.length < 4 ? ' (faltam pontos: mínimo 4)' : ''}` : 'Toque ou arraste nos pontos na ordem do desenho.'}</p>${R.padrao.length ? '<button type="button" class="link" data-a="rcPadraoLimpa">Apagar o padrão</button>' : ''}`;

function fotosHTML() { urls.forEach((u) => URL.revokeObjectURL(u)); urls = R.fotos.map((f) => URL.createObjectURL(f));
  return `<div class="fotos rc-fotos">${urls.map((u, i) => `<button type="button" data-a="rcTiraFoto" data-n="${i}" aria-label="Tirar a foto ${i + 1}"><img src="${u}" alt=""><small>Tirar</small></button>`).join('')}${R.fotos.length < 8 ? `<label class="poe-foto">${ico('foto')}Tirar foto<input type="file" accept="image/*" capture="environment" multiple data-rcfoto class="so-leitor"></label>` : ''}</div>`; }

function pronto() {
  const o = R.ok, p = por('pedidos', o.id) || { numero: o.numero };
  return `<header class="cab"><h1>OS ${esc(o.numero)} aberta</h1><div class="cab-dir"><a class="bt" href="#/venda">${ico('venda')}Vender acessório</a></div></header>
  <section class="bloco-p rc-feito"><p class="maior">Pronto em <b>${o.seg} segundos</b>. ${esc(p.objeto || '')}${o.fotos ? `, ${plural(o.fotos, 'foto', 'fotos')}` : ''}${o.assinou ? ', assinado pelo cliente' : ''}.</p>
    <div class="rc-acoes"><button class="bt bt-pri" data-a="rcComp" data-papel="80" data-id="${o.id}">${ico('imprimir')}Comprovante na bobina (80 mm)</button><button class="bt" data-a="rcComp" data-papel="a4" data-id="${o.id}">${ico('imprimir')}Comprovante em A4</button>
    <button class="bt" data-a="rcZap" data-id="${o.id}">${ico('zap')}Avisar no WhatsApp que recebeu</button><a class="bt" href="#/pedido/${o.id}">${ico('olho')}Abrir a OS</a><button class="bt" data-a="rcOutro">${ico('mais')}Receber outro aparelho</button></div></section>`;
}

export const receber = {
  get editando() { return R.sujo && !R.ok; },
  entra() { if (R.ok || !R.sujo) { R = zero(); } },
  podeSair() { return true; },
  render() {
    if (!pode('vender')) return '<h1>Receber aparelho</h1><p class="vazio">A sua conta não abre OS. Quem libera é o administrador.</p>';
    if (!S.ctx.grava) return '<h1>Receber aparelho</h1><p class="vazio">Gravação parada: confira a mensalidade em Administração, Plano.</p>';
    if (R.ok) return pronto();
    const nb = R.aparelho === 'notebook', vVal = num(R.valor) > 0;
    return `<header class="cab"><div><h1>Receber aparelho</h1><p class="dica">Só nome e telefone são obrigatórios. O resto ajuda a evitar discussão na entrega.</p></div><div class="cab-dir"><a class="bt" href="#/venda">${ico('venda')}Vender acessório</a></div></header>
    <form class="talao rc" data-f="rcSalva" novalidate autocomplete="off">
      <section class="rc-bloco"><h2>Cliente</h2>${cliHTML()}</section>
      <section class="rc-bloco"><h2>Aparelho</h2><div class="rc-chips" role="group" aria-label="Tipo de aparelho">${TIPOS.map(([k, t]) => chip('rcTipo', k, R.aparelho === k, t)).join('')}</div>
        <div class="rc-tres"><label>Marca<input id="rmarca" data-r="marca" list="rc-marcas" maxlength="60" value="${esc(R.marca)}" placeholder="Samsung"><datalist id="rc-marcas">${MARCAS.map((m) => `<option>${m}</option>`).join('')}</datalist></label>
        <label>Modelo<input id="rmodelo" data-r="modelo" maxlength="80" value="${esc(R.modelo)}" placeholder="${nb ? 'Inspiron 15' : 'Galaxy A54'}"></label>
        <label><span data-serie-rot>${rotuloSerie(R)}</span><input id="rserie" data-r="serie" maxlength="40" ${['celular', 'tablet'].includes(R.aparelho) ? 'inputmode="numeric"' : ''} value="${esc(R.serie)}" placeholder="${['celular', 'tablet'].includes(R.aparelho) ? 'Disque *#06#' : 'Na etiqueta de baixo'}"></label></div></section>
      <section class="rc-bloco"><h2>Senha do aparelho <small>só quem abre a OS vê; some na entrega</small></h2><div class="rc-senha"><label>Senha ou PIN<span class="rc-olho"><input id="rsenha" data-r="senha" type="password" maxlength="60" autocomplete="new-password" value="${esc(R.senha)}" placeholder="Opcional"><button type="button" class="bt-ico" data-a="rcVerSenha" aria-label="Mostrar a senha">${ico('olho')}</button></span></label>
        <details class="rc-pad" ${R.padrao.length ? 'open' : ''}><summary>Desenhar o padrão</summary>${padraoHTML()}</details></div></section>
      <section class="rc-bloco"><h2>Veio junto</h2><div class="rc-chips" role="group" aria-label="Acessórios entregues">${ACESSORIOS.map((a) => chip('rcAc', a, R.ac.includes(a))).join('')}</div>
        <h2>Estado ao receber</h2><div class="rc-chips" role="group" aria-label="Estado do aparelho">${ESTADOS.map((a) => chip('rcEs', a, R.es.includes(a))).join('')}</div></section>
      <section class="rc-bloco"><h2>Defeito que o cliente contou</h2><input id="rdef" data-r="defeito" maxlength="1000" value="${esc(R.defeito)}" placeholder="Ex.: caiu e a tela ficou preta" aria-label="Defeito relatado">
        <div class="rc-chips rc-mini" role="group" aria-label="Defeitos comuns">${DEFEITOS.map((d) => `<button type="button" data-a="rcDef" data-v="${esc(d)}">${esc(d)}</button>`).join('')}</div></section>
      <section class="rc-bloco"><h2>Fotos do aparelho</h2>${fotosHTML()}</section>
      <section class="rc-bloco rc-cheio"><div class="rc-tres"><label>Previsão de entrega<input id="rprev" data-r="previsao" type="date" min="${hoje()}" value="${esc(R.previsao)}"></label><label>Valor do orçamento<input id="rvalor" data-r="valor" inputmode="decimal" value="${esc(R.valor)}" placeholder="Opcional"></label>
        <label class="caixinha rc-aprov" ${vVal ? '' : 'hidden'}><input type="checkbox" data-r="aprovado" ${R.aprovado ? 'checked' : ''}><span>Cliente já aprovou<small>Vai direto para a bancada.</small></span></label></div>
        <div class="rc-chips rc-mini" role="group" aria-label="Previsão rápida">${[[0, 'Hoje'], [1, 'Amanhã'], [3, 'Em 3 dias'], [7, 'Em 1 semana']].map(([d, t]) => `<button type="button" data-a="rcPrev" data-d="${d}" aria-pressed="${R.previsao === maisDias(hoje(), d)}">${t}</button>`).join('')}</div></section>
      <section class="rc-bloco rc-cheio"><h2>Assinatura do cliente</h2><canvas class="assina-c rc-assina" width="900" height="260" aria-label="Área da assinatura: assine com o dedo ou com o mouse"></canvas><button type="button" class="link" data-a="rcLimpaAss">Limpar a assinatura</button></section>
      <footer class="rc-pe"><button class="bt bt-pri" type="submit">${ico('ok')}Abrir OS</button><span class="dica">Enter também abre. Depois você imprime o comprovante.</span></footer>
    </form>`;
  },
  depois(t) {
    if (R.ok || !pode('vender')) return;
    if (!R.sujo && !R.cli) $('#rtel', t)?.focus({ preventScroll: true });
    // assinatura: risca no canvas e guarda a imagem a cada traço (a tela pode ser redesenhada sem perder nada)
    const c = $('.rc-assina', t); if (c) { const x = c.getContext('2d'); let on = false; const base = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#0c1a38'; }; base();
      if (R.assinatura) { const i = new Image(); i.onload = () => x.drawImage(i, 0, 0); i.src = R.assinatura; }
      const p = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height]; };
      c.onpointerdown = (e) => { on = true; try { c.setPointerCapture(e.pointerId); } catch { /* sem captura */ } x.beginPath(); x.moveTo(...p(e)); }; c.onpointermove = (e) => { if (!on) return; x.lineTo(...p(e)); x.stroke(); };
      c.onpointerup = c.onpointercancel = () => { if (!on) return; on = false; R.assinatura = c.toDataURL('image/png'); R.sujo = true; }; }
    ligaPadrao(t);
  },
  digita(t) {
    if (t.id === 'rtel') { R.tel = t.value; R.sujo = true; const d = so(t.value); if (d.length >= 10) { const c = S.D.clientes.find((x) => x.ativo && so(x.telefone) === d || (x.ativo && d.length > 10 && so(x.telefone).endsWith(d.slice(-9)))); if (c) { R.cli = c.id; R.nome = c.nome; desenhar(true); toast(`Já é cliente: ${c.nome}`); $('#rmarca')?.focus(); } } return; }
    if (t.id === 'rnome') { R.nome = t.value; R.sujo = true; return; }
    const k = t.dataset.r; if (!k) return; R.sujo = true;
    if (k === 'aprovado') R.aprovado = t.checked; else R[k] = t.value;
    if (k === 'valor') { const a = $('.rc-aprov'); if (a) a.hidden = !(num(t.value) > 0); }
  },
  async muda(t) {
    if (t.dataset.r === 'previsao' || t.dataset.r === 'aprovado') return this.digita(t);
    if (!t.matches('[data-rcfoto]') || !t.files.length) return;
    R.fotos = [...R.fotos, ...[...t.files]].slice(0, 8); R.sujo = true; const b = $('.rc-fotos'); if (b) b.outerHTML = fotosHTML();
  },
  buscas: { rcli: (t) => { const d = so(t); return S.D.clientes.filter((c) => c.ativo && (acha(t, c.nome, c.telefone) || (d.length > 3 && so(c.telefone).includes(d)))).slice(0, 6).map((c) => ({ id: c.id, nome: c.nome, det: c.telefone || 'sem telefone' })); } },
  escolhe: { rcli(id) { const c = por('clientes', id); R.cli = c.id; R.nome = c.nome; R.tel = c.telefone || ''; R.sujo = true; desenhar(true); $('#rmarca')?.focus(); } },
  envia: { rcSalva: () => salvar() },
  acoes: {
    rcSemCli() { R.cli = null; R.nome = ''; R.tel = ''; desenhar(true); $('#rtel')?.focus(); },
    rcTipo(b) { R.aparelho = b.dataset.v; R.sujo = true; marca(b.parentElement, b); const s = $('[data-serie-rot]'); if (s) s.textContent = rotuloSerie(R); const i = $('#rserie'); if (i) { const num1 = ['celular', 'tablet'].includes(R.aparelho); i.placeholder = num1 ? 'Disque *#06#' : 'Na etiqueta de baixo'; if (num1) i.setAttribute('inputmode', 'numeric'); else i.removeAttribute('inputmode'); } $('#rmarca')?.focus(); },
    rcAc(b) { troca(R.ac, b.dataset.v); R.sujo = true; liga(b, R.ac.includes(b.dataset.v)); },
    rcEs(b) { troca(R.es, b.dataset.v); R.sujo = true; liga(b, R.es.includes(b.dataset.v)); },
    rcDef(b) { const i = $('#rdef'), v = b.dataset.v; R.defeito = R.defeito && !R.defeito.includes(v) ? `${R.defeito}, ${v.toLowerCase()}` : R.defeito || v; i.value = R.defeito; R.sujo = true; i.focus(); },
    rcPrev(b) { R.previsao = maisDias(hoje(), Number(b.dataset.d)); $('#rprev').value = R.previsao; R.sujo = true; $$('[data-a=rcPrev]').forEach((x) => x.setAttribute('aria-pressed', x === b)); },
    rcVerSenha(b) { const i = $('#rsenha'), ver = i.type === 'password'; i.type = ver ? 'text' : 'password'; b.setAttribute('aria-label', ver ? 'Esconder a senha' : 'Mostrar a senha'); },
    rcPadraoLimpa() { R.padrao = []; redesenhaPadrao(); },
    rcTiraFoto(b) { R.fotos.splice(Number(b.dataset.n), 1); const x = $('.rc-fotos'); if (x) x.outerHTML = fotosHTML(); },
    rcLimpaAss() { R.assinatura = null; const c = $('.rc-assina'), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); },
    rcOutro() { R = zero(); desenhar(true); $('#rtel')?.focus(); },
    rcComp: (b) => imprimir(b.dataset.id, b.dataset.papel),
    async rcZap(b) { const p = por('pedidos', b.dataset.id), c = por('clientes', p?.cliente_id); if (!c?.telefone) throw new Error('O cliente está sem telefone.'); zap(c.telefone, msgRecebido(p, c, S.cfg.nome)); },
  },
};
const troca = (l, v) => { const i = l.indexOf(v); if (i >= 0) l.splice(i, 1); else l.push(v); };
const liga = (b, on) => { b.setAttribute('aria-pressed', on); b.innerHTML = `${on ? ico('ok') : ''}${esc(b.dataset.v)}`; };
const marca = (grupo, b) => grupo.querySelectorAll('button').forEach((x) => { const on = x === b; x.setAttribute('aria-pressed', on); x.innerHTML = `${on ? ico('ok') : ''}${esc(TIPOS.find(([k]) => k === x.dataset.v)?.[1] || x.dataset.v)}`; });

// padrão 3x3: toque ponto a ponto ou arraste o dedo por cima
function redesenhaPadrao() { const d = $('.rc-pad'); if (!d) return; d.innerHTML = `<summary>Desenhar o padrão</summary>${padraoHTML()}`; d.open = true; ligaPadrao(d); }
function ligaPadrao(raiz) {
  const g = $('[data-padrao]', raiz); if (!g) return; let arrasta = false;
  const poe = (n) => { if (!n || R.padrao.includes(n) || R.padrao.length >= 9) return; R.padrao.push(n); R.sujo = true; const b = $(`[data-pt="${n}"]`, g); b.setAttribute('aria-pressed', 'true'); b.innerHTML = `<b>${R.padrao.length}</b>`; const t = $('[data-padrao-t]'); if (t) t.textContent = `Padrão: ${padraoTexto(R.padrao.join('-'))}${R.padrao.length < 4 ? ' (faltam pontos: mínimo 4)' : ''}`; };
  const ponto = (e) => Number(document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-pt]')?.dataset.pt) || 0;
  g.onpointerdown = (e) => { e.preventDefault(); arrasta = true; try { g.setPointerCapture(e.pointerId); } catch { /* sem captura */ } poe(ponto(e)); };
  g.onpointermove = (e) => { if (arrasta) poe(ponto(e)); };
  g.onpointerup = g.onpointercancel = () => { if (arrasta) { arrasta = false; if (!$('[data-a=rcPadraoLimpa]')) redesenhaPadrao(); } };
  g.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); poe(Number(e.target.dataset?.pt)); } };
}

async function salvar() {
  const c = R.cli && por('clientes', R.cli);
  if (!c) { if (R.nome.trim().length < 2) { $('#rnome')?.focus(); throw new Error('Escreva o nome do cliente.'); } if (so(R.tel).length < 10) { $('#rtel')?.focus(); throw new Error('Escreva o telefone com DDD: é por ele que o cliente recebe o aviso.'); } }
  if (R.padrao.length && !padraoOk(R.padrao.join('-'))) throw new Error('O padrão precisa ligar pelo menos 4 pontos.');
  const assinou = R.assinatura ? (c?.nome || R.nome.trim()) : '';
  const r = await S.api.rpc('receber_aparelho', { p_espaco: S.espaco, p: { ref: R.ref, unidade_id: S.unidade, cliente_id: c?.id || null, cliente_nome: R.nome.trim(), cliente_telefone: R.tel.trim(), aparelho: R.aparelho, marca: R.marca, modelo: R.modelo, serie: R.serie,
    senha: R.senha || null, padrao: R.padrao.length ? R.padrao.join('-') : null, acessorios: R.ac, estado: R.es, defeito: R.defeito, previsao: R.previsao || null, valor: num(R.valor) || 0, aprovado: !!R.aprovado } });
  const seg = segundos(R.t0); let fotos = 0;
  // fotos e assinatura sobem depois: se uma falhar, a OS já está aberta
  for (const f of R.fotos) try { await S.api.rpc('anexar', { p_pedido: r.id, p_foto: await encolhe(f, 1280, 390000), p_mini: await encolhe(f, 180, 15500, true), p_legenda: 'Entrada' }); fotos++; } catch (e) { toast(`Uma foto não subiu: ${e.message}`, 'erro'); }
  if (R.assinatura) try { const m = document.createElement('canvas'), i = new Image(); i.src = R.assinatura; await i.decode(); m.width = 240; m.height = 70; const mx = m.getContext('2d'); mx.fillStyle = '#fff'; mx.fillRect(0, 0, 240, 70); mx.drawImage(i, 0, 0, 240, 70); await S.api.rpc('anexar', { p_pedido: r.id, p_foto: R.assinatura, p_mini: m.toDataURL('image/jpeg', 0.6), p_legenda: `Assinatura de ${assinou}`.slice(0, 120) }); } catch (e) { toast(`A assinatura não subiu: ${e.message}`, 'erro'); }
  await carregar('pedidos', 'clientes', 'extras'); ENT.delete(r.id);
  urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
  R = { ...zero(), ok: { id: r.id, numero: r.numero, seg, fotos, assinou } }; desenhar(true); toast(`OS ${r.numero} aberta`);
}

// ---------------------------------------------------------------- comprovante: A4 ou bobina de 80 mm (sem a senha)
async function imprimir(id, papel = 'a4') {
  const p = por('pedidos', id); if (!p) throw new Error('OS não encontrada.');
  const [[f], fs] = await Promise.all([S.api.listar('os_entrada', { eq: { pedido_id: id } }), S.api.listar('fotos', { eq: { pedido_id: id }, cols: 'id,legenda', ordem: [['criado']] })]);
  const as = [...fs].reverse().find((x) => x.legenda?.startsWith('Assinatura de ')), img = as && (await S.api.listar('fotos', { eq: { id: as.id }, cols: 'id,foto' }))[0]?.foto;
  const quem = (S.ctx.equipe || []).find((x) => x.id === (f?.criado_por || S.ctx.eu))?.nome, un = enderecoUn(p.unidade_id) || {};
  const { senha, padrao, ...semSenha } = f || {}; void senha; void padrao;
  $('#impresso').innerHTML = comprovante({ papel, empresa: S.cfg.nome, endereco: un.endereco || S.cfg.endereco, telefone: un.telefone || S.cfg.telefone, logo: S.cfg.logo, termo: S.cfg.termo, p, c: por('clientes', p.cliente_id), f: f ? semSenha : null, assinatura: img, assinou: as?.legenda.slice(14), quem, quando: f?.criado || p.criado });
  document.getElementById('pg-bobina')?.remove(); if (papel === '80') document.head.insertAdjacentHTML('beforeend', '<style id="pg-bobina">@page { size: 80mm auto; margin: 3mm; }</style>');
  window.addEventListener('afterprint', () => document.getElementById('pg-bobina')?.remove(), { once: true }); window.print();
}

// ---------------------------------------------------------------- na folha da OS (t-pedidos.js): ficha, senha, comprovante e avisos
const ENT = new Map(); // pedido -> ficha (null = não tem)
function entradaDe(P) {
  if (!P?.id) return null; if (ENT.has(P.id)) return ENT.get(P.id);
  ENT.set(P.id, null); S.api.listar('os_entrada', { eq: { pedido_id: P.id } }).then(([f]) => { ENT.set(P.id, f || null); if (f && location.hash.includes(P.id)) desenhar(true); }).catch(() => {});
  return null;
}
const ehAssist = (P) => !!entradaDe(P) || ramo() === 'assistencia';
export function blocoOS(P) {
  if (!P?.id) return ''; const f = entradaDe(P), c = por('clientes', P.cliente_id), fala = pode('vender') && c?.telefone;
  const zapP = fala && P.etapa === 'pronto' && ehAssist(P), zapO = fala && P.etapa === 'orcamento' && Number(P.total) > 0 && ehAssist(P);
  if (!f && !zapP && !zapO) return '';
  return `<section class="bloco rc-ficha"><h2>${f ? 'Ficha de entrada' : 'Avisar o cliente'}</h2>${f ? `<dl>${ficha(f).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
    <div class="pilha">${zapP ? `<button class="bt bt-pri" data-a="osPronto">${ico('zap')}Avisar: pronto para retirar</button>` : ''}${zapO ? `<button class="bt bt-pri" data-a="osOrc">${ico('zap')}Mandar orçamento para aprovar</button>` : ''}
    ${f?.tem_senha ? `<button class="bt" data-a="osSenha">${ico('cadeado')}Ver a senha do aparelho</button>` : ''}${f ? `<button class="bt" data-a="osComp" data-papel="80">${ico('imprimir')}Comprovante 80 mm</button><button class="bt" data-a="osComp" data-papel="a4">${ico('imprimir')}Comprovante A4</button>` : ''}
    ${visivel('venda') && pode('vender') && ehAssist(P) ? `<a class="bt" href="#/venda">${ico('venda')}Vender acessório</a>` : ''}</div></section>`;
}
export const acoesOS = (get) => ({
  osPronto() { const P = get(), c = por('clientes', P.cliente_id); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.'); zap(c.telefone, msgPronto(P, c, S.cfg.nome)); },
  osOrc() { const P = get(), c = por('clientes', P.cliente_id); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.'); zap(c.telefone, msgOrcamento(P, c, S.cfg.nome, S.demo ? '' : linkOrcamento(P))); },
  osComp: (b) => imprimir(get().id, b.dataset.papel),
  async osSenha() { const P = get(), s = await S.api.rpc('os_senha', { p_pedido: P.id }); if (!s) throw new Error('A senha já foi apagada: ela some quando o aparelho é entregue.');
    const pad = s.padrao ? s.padrao.split('-').map(Number) : [];
    janela({ titulo: `Senha do aparelho, OS ${P.numero}`, botao: '', corpo: `${s.senha ? `<p class="rc-senha-v" data-sem-termos>${esc(s.senha)}</p>` : ''}${pad.length ? `<div class="rc-padrao so-ver" aria-label="Padrão: ${esc(padraoTexto(s.padrao))}">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<span class="${pad.includes(n) ? 'on' : ''}">${pad.includes(n) ? pad.indexOf(n) + 1 : ''}</span>`).join('')}</div><p class="dica">Ordem: ${esc(padraoTexto(s.padrao))}</p>` : ''}<p class="dica">Não anote em papel. A senha é apagada quando o aparelho for entregue.</p>` }); },
});
// mudou para "Pronto": já oferece o aviso no WhatsApp com o texto feito
export function avisoPronto(P) {
  const c = por('clientes', P?.cliente_id); if (!P || !c?.telefone || !pode('vender') || !ehAssist(P)) return;
  const t = msgPronto(P, c, S.cfg.nome);
  janela({ titulo: 'Avisar o cliente que está pronto?', botao: 'Abrir o WhatsApp', corpo: `<p class="rc-msg">${esc(t)}</p><p class="dica">Abre a conversa com ${esc(c.nome)} e o texto já escrito. É só enviar.</p>`, envia() { zap(c.telefone, t); } });
}
// no quadro da bancada: receber e vender acessório a um toque
export function botoesBancada() {
  if (ramo() !== 'assistencia' || !pode('vender')) return '';
  return `${visivel('receber') ? `<a class="bt bt-pri" href="#/receber">${ico('mais')}Receber aparelho</a>` : ''}${visivel('venda') ? `<a class="bt" href="#/venda">${ico('venda')}Vender acessório</a>` : ''}`;
}

export const rotas = { receber: ['Receber aparelho', 'chegou', receber] };
export const menu = [['receber', 'Receber aparelho', 'chegou']];

// ---------------------------------------------------------------- demonstração: ?ramo=assistencia vira uma assistência de celular e notebook
export async function demo(api, { ESPACO, id, plano, qtos, db }) {
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('ramo') !== 'assistencia') return;
  const H = hoje(), T1 = qtos > 3 ? id(9, 3) : id(9, 1), T2 = qtos > 3 ? id(9, 4) : id(9, 2);
  await api.alterar('config', ESPACO, { nome: 'Ponto Cell Assistência', ramo: 'Assistência técnica', endereco: 'Rua Conde de Bonfim, 412, loja 3', telefone: '(21) 3333-4120', recado: 'Garantia de 90 dias no serviço.' });
  // tira os atendimentos abertos de ar-condicionado da empresa de exemplo
  const ab = (await db.query("select id from ans_pedidos where espaco = $1 and etapa in ('orcamento','fila','fazendo','pronto')", [ESPACO])).rows.map((x) => x.id);
  if (ab.length) { await db.query('delete from ans_lancamentos where pedido_id = any($1)', [ab]); await db.query('delete from ans_movimentos where pedido_id = any($1)', [ab]); await db.query('delete from ans_pedidos where id = any($1)', [ab]); }
  await db.query('delete from ans_equipamentos where espaco = $1', [ESPACO]);
  const [u] = await api.listar('unidades'), I = {};
  for (const [tipo, nome, codigo, preco, custo, cat] of [['servico', 'Troca de tela', 'S01', 350, 180, 'Conserto'], ['servico', 'Troca de bateria', 'S02', 180, 70, 'Conserto'], ['servico', 'Troca do conector de carga', 'S03', 150, 35, 'Conserto'], ['servico', 'Limpeza depois de molhar', 'S04', 120, 10, 'Conserto'], ['servico', 'Formatação com backup', 'S05', 150, 0, 'Conserto'],
    ['produto', 'Película de vidro 3D', '7891000100011', 30, 6, 'Acessórios'], ['produto', 'Capinha anti-impacto', '7891000100028', 45, 12, 'Acessórios'], ['produto', 'Cabo USB-C 1 m', '7891000100035', 35, 9, 'Acessórios'], ['produto', 'Carregador turbo 20 W', '7891000100042', 79, 28, 'Acessórios'], ['produto', 'Fone de ouvido com fio', '7891000100059', 39, 11, 'Acessórios']]) {
    const [x] = await api.inserir('itens', { tipo, nome, codigo, preco, custo, categoria: cat, minimo: tipo === 'produto' ? 5 : 0 }); I[nome] = x;
    if (tipo === 'produto' && plano !== 'essencial') await api.rpc('mover_estoque', { p_item: x.id, p_unidade: u.id, p_tipo: 'compra', p_qtd: nome.startsWith('Película') ? 40 : 12, p_motivo: 'Estoque inicial' });
  }
  const os = async (o, ir, dias, quem) => { const r = await api.rpc('receber_aparelho', { p_espaco: ESPACO, p: { unidade_id: u.id, responsavel: quem || null, ...o } }); for (const e of ir) await api.rpc('mover_pedido', { p_pedido: r.id, p_etapa: e }); await db.query("update ans_pedidos set criado = now() - $2 * interval '1 hour' where id = $1", [r.id, dias * 24 + 2]); await db.query("update ans_os_entrada set criado = now() - $2 * interval '1 hour' where pedido_id = $1", [r.id, dias * 24 + 2]); return r; };
  const jl = await os({ cliente_nome: 'Júlia Ramos', cliente_telefone: '(21) 99876-1234', aparelho: 'celular', marca: 'Samsung', modelo: 'Galaxy A54', serie: '356789104512334', senha: '2580', acessorios: ['Capinha', 'Chip'], estado: ['Tela trincada'], defeito: 'Caiu e a tela ficou preta', previsao: maisDias(H, 1), valor: 350, aprovado: true }, ['fazendo'], 1, T1);
  await os({ cliente_nome: 'Marcos Vinícius', cliente_telefone: '(21) 98123-4567', aparelho: 'celular', marca: 'Apple', modelo: 'iPhone 11', serie: '353912110987654', padrao: null, senha: '140790', acessorios: ['Carregador'], estado: ['Riscos'], defeito: 'Bateria dura pouco', previsao: H, valor: 180, aprovado: true }, ['fazendo', 'pronto'], 2, T2);
  await os({ cliente_nome: 'Dona Cida Ferreira', cliente_telefone: '(21) 97654-3210', aparelho: 'celular', marca: 'Motorola', modelo: 'Moto G52', serie: '359876543210987', padrao: '1-4-7-8-9', acessorios: [], estado: ['Molhado', 'Não liga'], defeito: 'Caiu na água', previsao: maisDias(H, 2) }, [], 0);
  await os({ cliente_nome: 'Escritório Lima Contábil', cliente_telefone: '(21) 3222-8890', aparelho: 'notebook', marca: 'Dell', modelo: 'Inspiron 15 3520', serie: 'BR0J7K3', senha: 'lima2024', acessorios: ['Carregador'], estado: ['Riscos'], defeito: 'Lento, travando. Quer formatar sem perder os arquivos', previsao: maisDias(H, 3), valor: 150 }, [], 1);
  await os({ cliente_nome: 'Rafael Souza', cliente_telefone: '(21) 99001-2233', aparelho: 'tablet', marca: 'Samsung', modelo: 'Galaxy Tab A8', serie: '352211009988776', acessorios: ['Capinha', 'Caneta'], estado: [], defeito: 'Não carrega', previsao: maisDias(H, -1), valor: 150, aprovado: true }, ['fazendo'], 4, T1);
  await os({ cliente_nome: 'Patrícia Gomes', cliente_telefone: '(21) 98555-7788', aparelho: 'celular', marca: 'Xiaomi', modelo: 'Redmi Note 12', serie: '861234567890123', senha: '0000', acessorios: ['Chip', 'Cartão de memória'], estado: ['Tela trincada', 'Riscos'], defeito: 'Tela quebrada, touch não responde', previsao: maisDias(H, 1), valor: 290, aprovado: true }, [], 0, T2);
  const ve = await os({ cliente_nome: 'Lucas Andrade', cliente_telefone: '(21) 97000-1122', aparelho: 'celular', marca: 'Samsung', modelo: 'Galaxy A14', serie: '357700112233445', acessorios: ['Capinha'], estado: [], defeito: 'Não carrega', valor: 150, aprovado: true }, ['fazendo', 'pronto'], 8);
  await api.rpc('receber', { p_pedido: ve.id, p_valor: 150, p_forma: 'pix' }); await api.rpc('mover_pedido', { p_pedido: ve.id, p_etapa: 'concluido' });
  await api.inserir('notas', { pedido_id: jl.id, texto: 'Tela original em falta. Pedi a paralela premium, chega amanhã.' });
}
