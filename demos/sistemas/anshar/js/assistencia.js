// Anshar · assistência técnica: "Receber aparelho" numa tela só (abre a OS em menos de 1 minuto), comprovante A4 e bobina 80 mm,
// ficha de entrada na folha da OS, senha do aparelho guardada à parte, aviso de pronto e de orçamento no WhatsApp sem digitar.
// Textos e contas sem tela: assistencia-regras.js. Banco: banco/20-assistencia.sql.
import { esc, $, $$, ico, brl, num, qtdBR, hoje, maisDias, dataBR, horaBR, toast, janela, zap, encolhe, acha, plural, novoId } from './util.js';
import { S, por, pode, tem, carregar, linkOrcamento, nomePessoa, falta, saldo } from './ponte.js';
import { desenhar, ir } from './app.js';
import { enderecoUn } from './extra.js';
import { ramo, visivel } from './perfil.js';
import { TIPOS, ACESSORIOS, ficha, msgPronto, msgOrcamentoTexto, msgRecebido, padraoOk, padraoTexto, segundos, comprovante, rotuloSerie, checkTexto, estadoDoCheck, conferencia, situacaoDe, SITUACOES, garantiaResta, comprovanteEntrega, checkDe, tudoOk, proximoCk, ckDoTipo, FINS, fimDe, msgDevolver, taxaTexto, MOTIVOS_TROCA, esperaCliente, diasDesde, haDias, msgLembrete, FOTOS_ENTRADA, MAX_FOTOS, imeiOk, garantias, ACEITE } from './assistencia-regras.js';
import { comPix } from './geral8-regras.js';
import { avisoAtraso } from './geral8.js';
import * as telas from './assistencia-telas.js'; // bancada por situação, peças e reservas, produção por técnico
import * as mais from './assistencia-mais.js'; // parte 5: histórico por IMEI, troca com fornecedor, parados, termos, quem pode retirar
import * as a6 from './assistencia6.js'; // parte 6: usados, pré-orçamento, etiqueta, sinal, crédito, abandono, retrabalho, fornecedores
import * as a8 from './assistencia8.js'; // parte 8: diagnóstico, conta bloqueada, terceiro, peça instalada, avisar cliente
import * as a9 from './assistencia9.js'; // parte 9: aparelho aberto, garantia, conta na entrega, reserva, sucata
import * as a7 from './assistencia7.js'; // parte 7: tempo e prazos, peça encomendada, teste antes e depois, usado
import { CORES, MEMORIAS } from './assistencia6-regras.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="assistencia.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'assistencia.css'; document.head.append(l); }

const MARCAS = ['Samsung', 'Apple', 'Motorola', 'Xiaomi', 'LG', 'Realme', 'Asus', 'Lenovo', 'Dell', 'Acer', 'HP', 'Positivo', 'Multilaser'];
const DEFEITOS = ['Tela quebrada', 'Não carrega', 'Não liga', 'Bateria dura pouco', 'Caiu na água', 'Sem som', 'Câmera não funciona', 'Lento, travando'];
const so = (x) => String(x || '').replace(/\D/g, '');
let tSerie = 0;
// IMEI com 15 números que não fecha a conta (dígito final) e "já passou aqui": avisa, não trava
const serieAviso = () => `${['celular', 'tablet'].includes(R.aparelho) && so(R.serie).length === 15 && /^[\d\s-]+$/.test(R.serie) && !imeiOk(R.serie) ? '<p class="dica deve">Confira o IMEI: o último número não bate com os outros.</p>' : ''}${mais.jaVeioHTML(R.javeio, R.serie)}`;
const zero = () => ({ cli: null, nome: '', tel: '', aparelho: 'celular', marca: '', modelo: '', serie: '', senha: '', padrao: [], ac: [], es: [], defeito: '', previsao: '', valor: '', aprovado: true, ck: {}, ckRap: false, opcoes: null, novoCli: false, fotos: [], assinatura: null, taxaAvisada: false, sujo: false, t0: Date.now(), ok: null, ref: novoId(), aut: [], autN: 1, javeio: null, cor: '', arm: '', sinal: '', sinalForma: 'pix', pre: null });
let R = zero(), urls = [];

// ---------------------------------------------------------------- tela "Receber aparelho"
const chip = (a, v, on, txt = v) => `<button type="button" data-a="${a}" data-v="${esc(v)}" aria-pressed="${on}">${on ? ico('ok') : ''}${esc(txt)}</button>`;
function cliHTML() {
  const c = R.cli && por('clientes', R.cli);
  if (c) return `<div class="escolhido rc-cli-ok"><span><b>${esc(c.nome)}</b>${c.telefone ? `<small>${esc(c.telefone)}</small>` : ''}</span><button type="button" class="link" data-a="rcSemCli">Trocar</button></div>${a6.resumoCliente(c.id)}${avisoAtraso(c.id)}`;
  const ops = (R.opcoes || []).map((id) => por('clientes', id)).filter(Boolean);
  const esc2 = ops.length > 1 ? `<div class="rc-escolha" role="group" aria-label="Clientes com este telefone"><p><b>${ops.length} clientes têm esse telefone.</b> Qual é?</p>${ops.map((c) => `<button type="button" class="bt" data-a="rcEscolhe" data-id="${c.id}">${esc(c.nome)}${c.documento ? `<small>${esc(c.documento)}</small>` : ''}</button>`).join('')}<button type="button" class="link" data-a="rcOutraPessoa">É outra pessoa: cadastrar nova</button></div>`
    : R.novoCli ? '<p class="dica">Vai cadastrar como cliente novo, com o mesmo telefone. <button type="button" class="link" data-a="rcSemCli">Desfazer</button></p>' : '';
  return `${esc2}<div class="rc-dois"><label>Telefone (WhatsApp)<input id="rtel" type="tel" inputmode="tel" autocomplete="off" maxlength="30" value="${esc(R.tel)}" placeholder="(21) 99999-0000"></label>
    <div class="campo" data-busca="rcli"><label for="rnome">Nome do cliente</label><input id="rnome" autocomplete="off" maxlength="120" value="${esc(R.nome)}" placeholder="Nome ou busca de quem já é cliente"><ul hidden></ul></div></div>`;
}
const padraoHTML = () => `<div class="rc-padrao" data-padrao role="group" aria-label="Padrão de desbloqueio: toque nos pontos na ordem">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => { const i = R.padrao.indexOf(n); return `<button type="button" data-pt="${n}" aria-pressed="${i >= 0}" aria-label="Ponto ${n}">${i >= 0 ? `<b>${i + 1}</b>` : ''}</button>`; }).join('')}</div>
  <p class="dica" data-padrao-t>${R.padrao.length ? `Padrão: ${padraoTexto(R.padrao.join('-'))}${R.padrao.length < 4 ? ' (faltam pontos: mínimo 4)' : ''}` : 'Toque ou arraste nos pontos na ordem do desenho.'}</p>${R.padrao.length ? '<button type="button" class="link" data-a="rcPadraoLimpa">Apagar o padrão</button>' : ''}`;

// conferência de entrada: uma linha por item, três botões (ok, avaria, não testou)
const linhaCk = ([k, n]) => `<div class="rc-ck" role="group" aria-label="${esc(n.replace('?', ''))}"><span>${esc(n)}</span><span class="rc-ck-b">${[['ok', checkTexto(k, 'ok')], ['avaria', checkTexto(k, 'avaria')], ['nt', 'Não testou']].map(([v, t]) => `<button type="button" data-a="rcCk" data-k="${k}" data-v="${v}" class="ck-${v}" aria-pressed="${R.ck[k] === v}">${esc(t)}</button>`).join('')}</span></div>`;
// balcão rápido: "Tudo OK, exceto…" marca tudo como OK e mostra só botões grandes; toca no que tem problema (1 toque avaria, 2 não testou, 3 volta a OK)
const botaoRap = ([k, n]) => { const v = R.ck[k] || 'ok', t = checkTexto(k, v); return `<button type="button" data-a="rcCkRap" data-k="${k}" class="ck-${v}" aria-label="${esc(n.replace('?', ''))}: ${esc(t)}. Toque para mudar">${esc(n.replace('?', ''))}<small>${esc(t)}</small></button>`; };
const checkHTML = () => (R.ckRap
  ? `<div class="rc-check rc-rap"><p class="dica">Tudo marcado como OK. Toque só no que tem problema: um toque marca avaria, dois marcam “não testou”.</p><div class="rc-rap-g">${checkDe(R.aparelho).map(botaoRap).join('')}</div><button type="button" class="link" data-a="rcCkLista">Ver item por item</button></div>`
  : `<div class="rc-check"><button type="button" class="bt rc-tudo" data-a="rcCkRapido">${ico('ok')}Tudo OK, exceto…</button>${checkDe(R.aparelho).map(linhaCk).join('')}<button type="button" class="link" data-a="rcCkTudo">Marcar o resto como OK</button></div>`);
const redesenhaCheck = () => { const g = $('.rc-check'); if (g) g.outerHTML = checkHTML(); const h = $('[data-ck-tit]'); if (h) h.textContent = R.aparelho === 'notebook' ? 'Conferência do notebook na entrada' : 'Conferência na entrada'; };
// fotos da entrada (parte 5): um toque por lado (tela, traseira, laterais, danos), até 10; cada uma já leva a legenda
function fotosHTML() { urls.forEach((u) => URL.revokeObjectURL(u)); urls = R.fotos.map((x) => URL.createObjectURL(x.f)); const cabe = R.fotos.length < MAX_FOTOS;
  return `<div class="rc-fotos"><div class="rc-foto-b">${cabe ? [...FOTOS_ENTRADA, 'Outra'].map((l) => `<label class="poe-foto">${ico('foto')}${esc(l)}${R.fotos.some((x) => x.leg === l) ? ` <b>${R.fotos.filter((x) => x.leg === l).length}</b>` : ''}<input type="file" accept="image/*" capture="environment" ${l === 'Outra' || l === 'Danos' ? 'multiple' : ''} data-rcfoto data-leg="${esc(l)}" class="so-leitor"></label>`).join('') : `<p class="dica">Chegou a ${MAX_FOTOS} fotos. Tire uma para pôr outra.</p>`}</div>
    ${R.fotos.length ? `<div class="fotos">${urls.map((u, i) => `<button type="button" data-a="rcTiraFoto" data-n="${i}" aria-label="Tirar a foto ${i + 1} (${esc(R.fotos[i].leg)})"><img src="${u}" alt=""><small>${esc(R.fotos[i].leg)} · tirar</small></button>`).join('')}</div>` : ''}<p class="dica">${R.fotos.length}/${MAX_FOTOS} fotos. Saem no comprovante de entrada.</p></div>`; }
// quem mais pode retirar (opcional): nome e documento; na entrega o balcão confere
const autHTML = () => { const n = Math.max(1, R.autN || 1); return `<div class="rc-auts">${mais.autorizadosCampos(R.aut, n)}${n < 5 ? '<button type="button" class="link" data-a="rcAutMais">Mais uma pessoa</button>' : ''}</div>`; };

function pronto() {
  const o = R.ok, p = por('pedidos', o.id) || { numero: o.numero };
  return `<header class="cab"><h1>OS ${esc(o.numero)} aberta</h1><div class="cab-dir"><a class="bt" href="#/venda">${ico('venda')}Vender acessório</a></div></header>
  <section class="bloco-p rc-feito"><p class="maior">Pronto em <b>${o.seg} segundos</b>. ${esc(p.objeto || '')}${o.fotos ? `, ${plural(o.fotos, 'foto', 'fotos')}` : ''}${o.assinou ? ', assinado pelo cliente' : ''}.</p>
    <div class="rc-acoes"><button class="bt bt-pri" data-a="rcComp" data-papel="80" data-id="${o.id}">${ico('imprimir')}Comprovante na bobina (80 mm)</button><button class="bt" data-a="rcComp" data-papel="a4" data-id="${o.id}">${ico('imprimir')}Comprovante em A4</button><button class="bt" data-a="rcEtq" data-id="${o.id}">${ico('imprimir')}Etiqueta 50 x 30 mm</button>
    <button class="bt" data-a="rcZap" data-id="${o.id}">${ico('zap')}Avisar no WhatsApp que recebeu</button><a class="bt" href="#/pedido/${o.id}">${ico('olho')}Abrir a OS</a><button class="bt" data-a="rcOutro">${ico('mais')}Receber outro aparelho</button></div></section>`;
}

export const receber = {
  get editando() { return R.sujo && !R.ok; },
  entra(c) { if (R.ok || !R.sujo) { R = zero(); } const pre = c?.q?.get('pre'); if (pre && R.pre !== pre) { history.replaceState(null, '', '#/receber'); daPreorc(pre).catch((e) => toast(e.message, 'erro')); } },
  podeSair() { return true; },
  render() {
    if (!pode('vender')) return '<h1>Receber aparelho</h1><p class="vazio">A sua conta não abre OS. Quem libera é o administrador.</p>';
    if (!S.ctx.grava) return '<h1>Receber aparelho</h1><p class="vazio">Gravação parada: confira a mensalidade em Administração, Plano.</p>';
    if (R.ok) return pronto();
    const nb = R.aparelho === 'notebook', vVal = num(R.valor) > 0, taxa = Number(S.cfg.os_taxa_diagnostico) || 0;
    return `<header class="cab"><div><h1>Receber aparelho</h1><p class="dica">Obrigatório só o que tem <b>*</b>: cliente, modelo e defeito. O resto é opcional e ajuda a evitar discussão na entrega.</p></div><div class="cab-dir"><a class="bt" href="#/venda">${ico('venda')}Vender acessório</a></div></header>
    <form class="talao rc" data-f="rcSalva" novalidate autocomplete="off">
      <section class="rc-bloco"><h2>Cliente</h2>${cliHTML()}</section>
      <section class="rc-bloco"><h2>Aparelho</h2><div class="rc-chips" role="group" aria-label="Tipo de aparelho">${TIPOS.map(([k, t]) => chip('rcTipo', k, R.aparelho === k, t)).join('')}</div>
        <div class="rc-tres"><label>Marca<input id="rmarca" data-r="marca" list="rc-marcas" maxlength="60" value="${esc(R.marca)}" placeholder="Samsung"><datalist id="rc-marcas">${MARCAS.map((m) => `<option>${m}</option>`).join('')}</datalist></label>
        <label>Modelo <b class="rc-obr" aria-hidden="true">*</b><input id="rmodelo" data-r="modelo" maxlength="80" required aria-required="true" value="${esc(R.modelo)}" placeholder="${nb ? 'Inspiron 15' : 'Galaxy A54'}"></label>
        <label><span data-serie-rot>${rotuloSerie(R)}</span><input id="rserie" data-r="serie" maxlength="40" ${['celular', 'tablet'].includes(R.aparelho) ? 'inputmode="numeric"' : ''} value="${esc(R.serie)}" placeholder="${['celular', 'tablet'].includes(R.aparelho) ? 'Disque *#06#' : 'Na etiqueta de baixo'}"></label></div><div data-javeio>${serieAviso()}</div>
        <div class="rc-tres"><label>Cor<input data-r="cor" maxlength="40" list="rc-cores" value="${esc(R.cor)}" placeholder="Opcional"><datalist id="rc-cores">${CORES.map((x) => `<option>${x}</option>`).join('')}</datalist></label><label>Armazenamento<input data-r="arm" maxlength="20" list="rc-mem" value="${esc(R.arm)}" placeholder="Opcional"><datalist id="rc-mem">${MEMORIAS.map((x) => `<option>${x}</option>`).join('')}</datalist></label></div>${R.pre ? '<p class="dica">Veio do pré-orçamento: confira os dados e abra a OS.</p>' : ''}</section>${a8.camposReceber(R)}
      <section class="rc-bloco"><h2>Defeito que o cliente contou <b class="rc-obr" aria-hidden="true">*</b></h2><input id="rdef" data-r="defeito" maxlength="1000" value="${esc(R.defeito)}" placeholder="Ex.: caiu e a tela ficou preta" aria-label="Defeito relatado (obrigatório)" required aria-required="true">
        <div class="rc-chips rc-mini" role="group" aria-label="Defeitos comuns">${DEFEITOS.map((d) => `<button type="button" data-a="rcDef" data-v="${esc(d)}">${esc(d)}</button>`).join('')}</div></section>
      <section class="rc-bloco"><h2>Senha do aparelho <small>guardada cifrada; só o técnico da OS, o balcão e a gestão abrem; fica anotado quem abriu; apagada na entrega</small></h2><div class="rc-senha"><label>Senha ou PIN<span class="rc-olho"><input id="rsenha" data-r="senha" type="password" maxlength="60" autocomplete="new-password" value="${esc(R.senha)}" placeholder="Opcional"><button type="button" class="bt-ico" data-a="rcVerSenha" aria-label="Mostrar a senha">${ico('olho')}</button></span></label>
        <details class="rc-pad" ${R.padrao.length ? 'open' : ''}><summary>Desenhar o padrão</summary>${padraoHTML()}</details></div></section>
      <section class="rc-bloco"><h2>Veio junto</h2><div class="rc-chips" role="group" aria-label="Acessórios entregues">${ACESSORIOS.map((a) => chip('rcAc', a, R.ac.includes(a))).join('')}</div>
        </section>
      <section class="rc-bloco rc-cheio"><h2><span data-ck-tit>${nb ? 'Conferência do notebook na entrada' : 'Conferência na entrada'}</span> <small>sem problema nenhum? “Tudo OK, exceto…” e toque só no que tem avaria</small></h2>${checkHTML()}</section>
      <section class="rc-bloco rc-cheio"><h2>Fotos do aparelho <small>um toque em cada lado; o cliente vê no comprovante</small></h2>${fotosHTML()}</section>
      <section class="rc-bloco rc-cheio"><h2>Quem mais pode retirar <small>opcional: na entrega, o balcão confere o nome e o documento</small></h2>${autHTML()}</section>
      <section class="rc-bloco rc-cheio"><div class="rc-tres"><label>Previsão de entrega<input id="rprev" data-r="previsao" type="date" min="${hoje()}" value="${esc(R.previsao)}"></label><label>Valor do orçamento<input id="rvalor" data-r="valor" inputmode="decimal" value="${esc(R.valor)}" placeholder="Opcional"></label>
        <label class="caixinha rc-aprov" ${vVal ? '' : 'hidden'}><input type="checkbox" data-r="aprovado" ${R.aprovado ? 'checked' : ''}><span>Cliente já aprovou<small>Vai direto para a bancada.</small></span></label></div>
        ${pode('receber') ? `<div class="rc-tres rc-sinal" ${vVal ? '' : 'hidden'}><label>Sinal pago agora<input data-r="sinal" inputmode="decimal" value="${esc(R.sinal)}" placeholder="Opcional"></label><label>Forma do sinal<select data-r="sinalForma">${[['pix', 'Pix'], ['dinheiro', 'Dinheiro'], ['debito', 'Débito'], ['credito', 'Crédito']].map(([k, n]) => `<option value="${k}" ${R.sinalForma === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label><p class="dica">Abate do total na entrega.</p></div>` : ''}
        ${taxa > 0 ? `<label class="caixinha rc-taxa"><input type="checkbox" data-r="taxaAvisada" ${R.taxaAvisada ? 'checked' : ''}><span>Avisei o cliente da taxa de diagnóstico<small>${esc(taxaTexto(taxa))} Sai no comprovante e no link.</small></span></label>` : ''}
        <div class="rc-chips rc-mini" role="group" aria-label="Previsão rápida">${[[0, 'Hoje'], [1, 'Amanhã'], [3, 'Em 3 dias'], [7, 'Em 1 semana']].map(([d, t]) => `<button type="button" data-a="rcPrev" data-d="${d}" aria-pressed="${R.previsao === maisDias(hoje(), d)}">${t}</button>`).join('')}</div></section>
      <section class="rc-bloco rc-cheio"><h2>Assinatura do cliente</h2><p class="dica rc-aceite">${esc(ACEITE)}</p><canvas class="assina-c rc-assina" width="900" height="260" aria-label="Área da assinatura: assine com o dedo ou com o mouse"></canvas><button type="button" class="link" data-a="rcLimpaAss">Limpar a assinatura</button></section>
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
    if (t.id === 'rtel') { R.tel = t.value; R.sujo = true; const d = so(t.value); if (d.length < 10 || R.novoCli) return; const l = S.D.clientes.filter((x) => x.ativo && (so(x.telefone) === d || (d.length > 10 && so(x.telefone).endsWith(d.slice(-9)))));
      if (l.length === 1) { const c = l[0]; R.cli = c.id; R.nome = c.nome; R.opcoes = null; desenhar(true); toast(`Já é cliente: ${c.nome}`); $('#rmarca')?.focus(); }
      else if (l.length > 1 && String(R.opcoes) !== String(l.map((c) => c.id))) { R.opcoes = l.map((c) => c.id); desenhar(true); $('.rc-escolha button')?.focus(); }
      return; }
    if (t.id === 'rnome') { R.nome = t.value; R.sujo = true; return; }
    if (t.dataset.aut) { const n = Number(t.dataset.n); R.aut[n] = { ...(R.aut[n] || { nome: '', documento: '' }), [t.dataset.aut]: t.value }; R.sujo = true;
      return; }
    const k = t.dataset.r; if (!k) return; R.sujo = true;
    if (k === 'aprovado') R.aprovado = t.checked; else if (k === 'taxaAvisada') R.taxaAvisada = t.checked; else R[k] = t.value;
    if (k === 'valor') { const a = $('.rc-aprov'), b = $('.rc-sinal'); if (a) a.hidden = !(num(t.value) > 0); if (b) b.hidden = !(num(t.value) > 0); }
    if (k === 'serie') { const v = t.value; R.javeio = null; const h = $('[data-javeio]'); if (h) h.innerHTML = serieAviso(); clearTimeout(tSerie);
      tSerie = setTimeout(() => mais.jaVeio(v).then((l) => { if (R.serie !== v) return; R.javeio = l; const x = $('[data-javeio]'); if (x) x.innerHTML = serieAviso(); }), 500); }
  },
  async muda(t) {
    if (['previsao', 'aprovado', 'taxaAvisada', 'sinalForma'].includes(t.dataset.r)) return this.digita(t);
    if (!t.matches('[data-rcfoto]') || !t.files.length) return; const leg = t.dataset.leg || 'Outra';
    if (R.fotos.length + t.files.length > MAX_FOTOS) toast(`Cabem ${MAX_FOTOS} fotos. Ficaram as primeiras.`, 'erro');
    R.fotos = [...R.fotos, ...[...t.files].map((f) => ({ f, leg }))].slice(0, MAX_FOTOS); R.sujo = true; const b = $('.rc-fotos'); if (b) b.outerHTML = fotosHTML();
  },
  buscas: { rcli: (t) => { const d = so(t); return S.D.clientes.filter((c) => c.ativo && (acha(t, c.nome, c.telefone) || (d.length > 3 && so(c.telefone).includes(d)))).slice(0, 6).map((c) => ({ id: c.id, nome: c.nome, det: c.telefone || 'sem telefone' })); } },
  escolhe: { rcli(id) { const c = por('clientes', id); R.cli = c.id; R.nome = c.nome; R.tel = c.telefone || ''; R.sujo = true; desenhar(true); $('#rmarca')?.focus(); } },
  envia: { rcSalva: () => salvar() },
  acoes: {
    rcEscolhe(b) { const c = por('clientes', b.dataset.id); R.cli = c.id; R.nome = c.nome; R.opcoes = null; R.novoCli = false; R.sujo = true; desenhar(true); $('#rmarca')?.focus(); },
    rcOutraPessoa() { R.opcoes = null; R.novoCli = true; desenhar(true); $('#rnome')?.focus(); },
    rcCk(b) { const k = b.dataset.k, v = b.dataset.v; if (R.ck[k] === v) delete R.ck[k]; else R.ck[k] = v; R.sujo = true; const g = b.closest('.rc-ck'); g.outerHTML = linhaCk(checkDe(R.aparelho).find(([x]) => x === k)); },
    rcCkTudo() { R.ck = tudoOk(R.aparelho, R.ck); R.sujo = true; redesenhaCheck(); },
    rcCkRapido() { R.ck = tudoOk(R.aparelho, R.ck); R.ckRap = true; R.sujo = true; redesenhaCheck(); $('.rc-rap-g button')?.focus(); },
    rcCkLista() { R.ckRap = false; redesenhaCheck(); },
    rcCkRap(b) { const k = b.dataset.k; R.ck[k] = proximoCk(R.ck[k]); R.sujo = true; b.outerHTML = botaoRap(checkDe(R.aparelho).find(([x]) => x === k)); $(`[data-a=rcCkRap][data-k="${k}"]`)?.focus(); },
    rcSemCli() { R.cli = null; R.nome = ''; R.tel = ''; R.opcoes = null; R.novoCli = false; desenhar(true); $('#rtel')?.focus(); },
    rcTipo(b) { R.aparelho = b.dataset.v; R.ck = R.ckRap ? tudoOk(R.aparelho, ckDoTipo(R.aparelho, R.ck)) : ckDoTipo(R.aparelho, R.ck); redesenhaCheck(); R.sujo = true; marca(b.parentElement, b); const s = $('[data-serie-rot]'); if (s) s.textContent = rotuloSerie(R); const i = $('#rserie'); if (i) { const num1 = ['celular', 'tablet'].includes(R.aparelho); i.placeholder = num1 ? 'Disque *#06#' : 'Na etiqueta de baixo'; if (num1) i.setAttribute('inputmode', 'numeric'); else i.removeAttribute('inputmode'); } $('#rmarca')?.focus(); },
    rcAc(b) { troca(R.ac, b.dataset.v); R.sujo = true; liga(b, R.ac.includes(b.dataset.v)); },
    rcDef(b) { const i = $('#rdef'), v = b.dataset.v; R.defeito = R.defeito && !R.defeito.includes(v) ? `${R.defeito}, ${v.toLowerCase()}` : R.defeito || v; i.value = R.defeito; R.sujo = true; i.focus(); },
    rcPrev(b) { R.previsao = maisDias(hoje(), Number(b.dataset.d)); $('#rprev').value = R.previsao; R.sujo = true; $$('[data-a=rcPrev]').forEach((x) => x.setAttribute('aria-pressed', x === b)); },
    rcVerSenha(b) { const i = $('#rsenha'), ver = i.type === 'password'; i.type = ver ? 'text' : 'password'; b.setAttribute('aria-label', ver ? 'Esconder a senha' : 'Mostrar a senha'); },
    rcPadraoLimpa() { R.padrao = []; redesenhaPadrao(); },
    rcTiraFoto(b) { R.fotos.splice(Number(b.dataset.n), 1); const x = $('.rc-fotos'); if (x) x.outerHTML = fotosHTML(); },
    rcLimpaAss() { R.assinatura = null; const c = $('.rc-assina'), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); },
    rcOutro() { R = zero(); desenhar(true); $('#rtel')?.focus(); },
    rcAutMais() { R.autN = Math.min(5, Math.max(1, R.autN || 1) + 1); const b = $('.rc-auts'); if (b) b.outerHTML = autHTML(); $(`[data-aut="nome"][data-n="${R.autN - 1}"]`)?.focus(); },
    rcComp: (b) => imprimir(b.dataset.id, b.dataset.papel),
    rcEtq(b) { const p = por('pedidos', b.dataset.id); if (p) a6.imprimirEtiqueta(p); },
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

// "Receber o aparelho" a partir do pré-orçamento: traz cliente, aparelho, defeito e valor
async function daPreorc(id) {
  const x = await a6.lerPreorc(id); if (!x) throw new Error('Pré-orçamento não encontrado.'); const c = x.cliente_id && por('clientes', x.cliente_id);
  R = { ...zero(), pre: x.id, cli: c ? c.id : null, nome: c?.nome || x.nome || '', tel: c?.telefone || x.telefone || '', aparelho: x.aparelho || 'celular', marca: x.marca || '', modelo: x.modelo, defeito: x.defeito, valor: x.valor != null ? String(x.valor).replace('.', ',') : '', aprovado: true, sujo: true };
  desenhar(true); toast('Dados do pré-orçamento preenchidos');
}
async function salvar() {
  const c = R.cli && por('clientes', R.cli);
  if (!c) { if (R.nome.trim().length < 2) { $('#rnome')?.focus(); throw new Error('Escreva o nome do cliente.'); } if (so(R.tel).length < 10) { $('#rtel')?.focus(); throw new Error('Escreva o telefone com DDD: é por ele que o cliente recebe o aviso.'); } }
  if (!R.modelo.trim()) { $('#rmodelo')?.focus(); throw new Error('Escreva o modelo do aparelho (ex.: Galaxy A54).'); }
  if (R.defeito.trim().length < 3) { $('#rdef')?.focus(); throw new Error('Escreva o defeito que o cliente contou.'); }
  if (R.padrao.length && !padraoOk(R.padrao.join('-'))) throw new Error('O padrão precisa ligar pelo menos 4 pontos.');
  const assinou = R.assinatura ? (c?.nome || R.nome.trim()) : '';
  const r = await S.api.rpc('receber_aparelho', { p_espaco: S.espaco, p: { ref: R.ref, unidade_id: S.unidade, cliente_id: c?.id || null, cliente_nome: R.nome.trim(), cliente_telefone: R.tel.trim(), aparelho: R.aparelho, marca: R.marca, modelo: R.modelo, serie: R.serie,
    senha: R.senha || null, padrao: R.padrao.length ? R.padrao.join('-') : null, acessorios: R.ac, estado: estadoDoCheck(R.ck, R.aparelho), checklist: ckDoTipo(R.aparelho, R.ck), novo_cliente: R.novoCli, defeito: R.defeito, previsao: R.previsao || null, valor: num(R.valor) || 0, aprovado: !!R.aprovado, taxa_avisada: !!R.taxaAvisada } });
  const seg = segundos(R.t0); let fotos = 0;
  await a8.aoReceber(r.id, R.aparelho);
  if (R.cor.trim() || R.arm.trim()) try { await S.api.rpc('os_ficha_mais', { p_pedido: r.id, p: { cor: R.cor, armazenamento: R.arm } }); } catch (e) { toast(`Cor e memória não foram salvas: ${e.message}`, 'erro'); }
  if (num(R.sinal) > 0 && pode('receber')) try { await S.api.rpc('receber', { p_pedido: r.id, p_valor: num(R.sinal), p_forma: R.sinalForma }); await S.api.inserir('notas', { pedido_id: r.id, texto: `Sinal de ${brl(num(R.sinal))} recebido na entrada. Abate na entrega.` }); } catch (e) { toast(`O sinal não foi registrado: ${e.message}`, 'erro'); }
  if (R.pre) try { await S.api.rpc('os_preorc_fim', { p_id: R.pre, p_situacao: 'recebido', p_pedido: r.id }); } catch (e) { toast(`O pré-orçamento não foi baixado: ${e.message}`, 'erro'); }
  // fotos e assinatura sobem depois: se uma falhar, a OS já está aberta
  const aut = R.aut.filter((x) => x && (x.nome?.trim() || x.documento?.trim()));
  if (aut.length) try { await S.api.rpc('os_autorizar', { p_pedido: r.id, p_lista: aut }); } catch (e) { toast(`Quem pode retirar não foi salvo: ${e.message}`, 'erro'); }
  for (const x of R.fotos) try { await S.api.rpc('anexar', { p_pedido: r.id, p_foto: await encolhe(x.f, 1280, 390000), p_mini: await encolhe(x.f, 180, 15500, true), p_legenda: `Entrada: ${x.leg}` }); fotos++; } catch (e) { toast(`Uma foto não subiu: ${e.message}`, 'erro'); }
  if (R.assinatura) try { const m = document.createElement('canvas'), i = new Image(); i.src = R.assinatura; await i.decode(); m.width = 240; m.height = 70; const mx = m.getContext('2d'); mx.fillStyle = '#fff'; mx.fillRect(0, 0, 240, 70); mx.drawImage(i, 0, 0, 240, 70); await S.api.rpc('anexar', { p_pedido: r.id, p_foto: R.assinatura, p_mini: m.toDataURL('image/jpeg', 0.6), p_legenda: `Assinatura de ${assinou}`.slice(0, 120) }); } catch (e) { toast(`A assinatura não subiu: ${e.message}`, 'erro'); }
  await carregar('pedidos', 'clientes', 'extras'); ENT.delete(r.id);
  urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
  R = { ...zero(), ok: { id: r.id, numero: r.numero, seg, fotos, assinou } }; desenhar(true); toast(`OS ${r.numero} aberta`);
}

// ---------------------------------------------------------------- comprovantes: recebimento e entrega, A4 ou bobina de 80 mm (sem a senha). Reimprime a qualquer hora pela OS.
const pagina80 = (papel) => { document.getElementById('pg-bobina')?.remove(); if (papel === '80') document.head.insertAdjacentHTML('beforeend', '<style id="pg-bobina">@page { size: 80mm auto; margin: 3mm; }</style>');
  window.addEventListener('afterprint', () => document.getElementById('pg-bobina')?.remove(), { once: true }); window.print(); };
async function imprimir(id, papel = 'a4') {
  const p = por('pedidos', id); if (!p) throw new Error('OS não encontrada.');
  const [x, fs] = await Promise.all([S.api.rpc('os_ficha', { p_pedido: id }), S.api.listar('fotos', { eq: { pedido_id: id }, cols: 'id,mini,legenda', ordem: [['criado']] })]); const f = x?.ficha;
  const as = [...fs].reverse().find((y) => y.legenda?.startsWith('Assinatura de ')), img = as && (await S.api.listar('fotos', { eq: { id: as.id }, cols: 'id,foto' }))[0]?.foto;
  const quem = (S.ctx.equipe || []).find((y) => y.id === (f?.criado_por || S.ctx.eu))?.nome, un = enderecoUn(p.unidade_id) || {};
  const { senha, padrao, ...semSenha } = f || {}; void senha; void padrao;
  $('#impresso').innerHTML = comprovante({ papel, empresa: S.cfg.nome, endereco: un.endereco || S.cfg.endereco, telefone: un.telefone || S.cfg.telefone, logo: S.cfg.logo, termo: S.cfg.termo, p, c: por('clientes', p.cliente_id), f: f ? semSenha : null, assinatura: img, assinou: as?.legenda.slice(14), quem, quando: f?.criado || p.criado, cfg: S.cfg, fotos: fs.filter((y) => /^Entrada/.test(y.legenda || '')) });
  await a7.testesNoComprovante(id, papel); await a8.noComprovante(id, false); await a9.noComprovante(id);
  pagina80(papel);
}
async function imprimirEntrega(id, papel = 'a4') {
  const p = por('pedidos', id); if (!p) throw new Error('OS não encontrada.');
  const [x, its] = await Promise.all([S.api.rpc('os_ficha', { p_pedido: id, p_assinatura: true }), S.api.listar('pedido_itens', { eq: { pedido_id: id }, ordem: [['ordem']] })]); const un = enderecoUn(p.unidade_id) || {};
  if (!x?.retirada) throw new Error('Esta OS ainda não foi entregue.');
    const temPeca = its.some((i) => por('itens', i.item_id)?.tipo === 'produto'), cg = garantias(S.cfg);
  $('#impresso').innerHTML = comprovanteEntrega({ papel, empresa: S.cfg.nome, endereco: un.endereco || S.cfg.endereco, telefone: un.telefone || S.cfg.telefone, logo: S.cfg.logo, p, c: por('clientes', p.cliente_id), f: x.ficha, itens: its, ret: x.retirada, pecaDias: temPeca && S.cfg.os_garantia_peca != null ? cg.peca : null });
  await a7.testesNoComprovante(id, papel); await a8.noComprovante(id, true); await a9.noComprovante(id);
  pagina80(papel);
}

// ---------------------------------------------------------------- na folha da OS (t-pedidos.js): situação, orçamento, ficha, senha, peças, avisos, entrega e comprovantes
const ENT = new Map(); // pedido -> { ficha, aprovacoes, avisos, retirada } (null = não é OS de aparelho)
function entradaDe(P) {
  if (!P?.id) return null; if (ENT.has(P.id)) return ENT.get(P.id);
  ENT.set(P.id, null); S.api.rpc('os_ficha', { p_pedido: P.id }).then((x) => { ENT.set(P.id, x || null); if (x && location.hash.includes(P.id)) desenhar(true); }).catch(() => {});
  return null;
}
const reler = async (P, msg) => { ENT.delete(P.id); mais.esqueceGarantia(P.id); await carregar('pedidos', 'saldos'); if (msg) toast(msg); ir(location.hash); };
const ehAssist = (P) => !!entradaDe(P) || ramo() === 'assistencia';
const COMO = { balcao: 'no balcão', link: 'pelo link', telefone: 'por telefone', whatsapp: 'pelo WhatsApp', equipe: 'marcado pela equipe' };
const quando = (t) => `${dataBR(t)} às ${horaBR(t)}`;
const quemFoi = (u) => (u ? `, por ${esc(nomePessoa(u).split(' ')[0])}` : '');
const pecasDe = (P) => (P.itens || []).filter((i) => por('itens', i.item_id)?.tipo === 'produto');
const ruim = (v) => /Avaria|Não liga|Molhado|Com riscos|defeito|não funciona/.test(v);
export const ultimoAviso = (x, tipo) => (x?.avisos || []).filter((a) => a.tipo === tipo).at(-1);
// a senha abre para o técnico da OS, a gestão e o balcão (o banco confere de novo)
const abreSenha = (P) => P?.responsavel === S.ctx.eu || pode('gestao') || pode('vender');
// esperando o cliente aprovar: só volta a recebido; voltar ao diagnóstico com valor na OS é da gestão (o banco confere)
const sitsDe = (s, sem) => SITUACOES.filter((y) => !['entregue', ...sem].includes(y.k) && (s.k !== 'aprovacao' || y.k === 'recebido' || (y.k === 'diagnostico' && pode('gestao'))));
const travaAviso = '<p class="dica rc-trava">Esperando o cliente aprovar. Enquanto isso dá para testar e anotar o diagnóstico (recado e fotos); reparo e peça só depois de registrar a aprovação.</p>';
// fim sem conserto: antes do conserto, quem move (sem conserto) ou o balcão (recusado, devolvido); depois de aprovado ou na bancada, só a gestão ou o financeiro
const depoisAprovado = (P, x) => ['fazendo', 'pronto'].includes(P.etapa) || !!(x?.aprovacoes || []).length;
const finsDe = (P, x) => FINS.filter((y) => (depoisAprovado(P, x) ? pode('gestao') || pode('financeiro') : y.k === 'sem_conserto' ? pode('mover') : pode('vender')) && (y.k !== 'recusado' || P.etapa === 'orcamento'));
const finsHTML = (P, x) => { const l = finsDe(P, x); return l.length ? `<details class="rc-fim"><summary>Não vai consertar?</summary><p class="dica">O aparelho volta para o cliente pela entrega de sempre (quem retirou e assinatura), sem cobrar o conserto.</p><div class="pilha">${l.map((y) => `<button class="bt" data-a="osFim" data-v="${y.k}">${esc(y.n)}</button>`).join('')}</div></details>` : ''; };

function blocoSituacao(P, x) {
  const s = situacaoDe(P, x.ficha), fim = P.etapa === 'pronto' && fimDe(x.ficha?.fim), aberto = ['orcamento', 'fila', 'fazendo', 'pronto'].includes(P.etapa), muda = aberto && !fim && S.ctx.grava && pode('mover');
  const r = x.retirada, gr = x.ficha?.fim ? null : garantiaResta(P);
  return `<section class="bloco rc-sit"><h2>Situação na bancada</h2><p class="maior"><span class="etq sit-${s.k}">${esc(s.n)}</span></p>
    ${x.ficha?.fim && x.ficha.fim_motivo ? `<p>Motivo: ${esc(x.ficha.fim_motivo)}${x.ficha.fim_em ? `<small class="dica"> · ${quando(x.ficha.fim_em)}${quemFoi(x.ficha.fim_por)}</small>` : ''}</p>` : ''}
    ${muda ? `<div class="rc-sits mini" role="group" aria-label="Mudar a situação">${sitsDe(s, [s.k]).map((y) => `<button data-a="osSit" data-v="${y.k}">${esc(y.n)}</button>`).join('')}</div>${s.k === 'aprovacao' ? travaAviso : ''}` : ''}
    ${P.etapa === 'pronto' && S.ctx.grava && pode('mover') ? `<button class="bt bt-pri bt-cheio" data-a="osEntrega">${ico('ok')}${fim ? 'Devolver ao cliente' : 'Entregar ao cliente'}</button>` : ''}
    ${aberto && !fim && S.ctx.grava ? finsHTML(P, x) : ''}
    ${(x.fim_log || []).map((g) => `<p class="dica">Antes de marcar: ${brl(g.total_anterior)}${g.contas ? `, ${plural(g.contas, 'conta em aberto cancelada', 'contas em aberto canceladas')} (guardadas no financeiro)` : ''}${quemFoi(g.por)}.</p>`).join('')}
    ${mais.esperaHTML(x)}${r ? `<p>Retirado por <b>${esc(r.nome)}</b>${r.quem === 'outro' ? ` (outra pessoa${r.documento ? `, documento ${esc(r.documento)}` : ''})` : ''} em ${quando(r.em)}${r.assinou ? ', com assinatura' : ''}.</p>${r.quem === 'outro' && r.autorizado === false ? '<p class="deve">Quem retirou não estava na lista de autorizados da entrada.</p>' : r.quem === 'outro' && r.autorizado ? '<p class="pago">Pessoa autorizada na entrada.</p>' : ''}` : ''}
    ${gr != null ? `<p class="${gr >= 0 ? 'pago' : 'deve'}">${gr > 0 ? `Garantia: faltam ${plural(gr, 'dia', 'dias')}` : gr === 0 ? 'Garantia: vence hoje' : `Garantia venceu há ${plural(-gr, 'dia', 'dias')}`}. Se voltar, use “Voltou em garantia”: a OS nova fica ligada a esta.</p>` : ''}
    ${muda ? `<a class="link" href="#/bancada/${P.id}">Abrir no modo bancada</a>` : ''}</section>`;
}
function blocoOrcamento(P, x) {
  const ap = x.aprovacoes || [], espera = P.etapa === 'orcamento' && Number(P.total) > 0, venc = P.validade && P.validade < hoje(), av = ultimoAviso(x, 'orcamento');
  if (!ap.length && !espera) return '';
  return `<section class="bloco ${espera ? '' : 'bom'}"><h2>Orçamento</h2>${ap.length ? `<ul class="curta">${ap.map((a) => `<li><span>Aprovado ${brl(a.valor)} ${COMO[a.como] || ''}${a.nome ? ` (${esc(a.nome)})` : ''}<small>${quando(a.em)}${quemFoi(a.por)}</small></span></li>`).join('')}</ul>` : ''}
    ${espera && P.resposta === 'recusado' ? `<p class="deve">${esc(P.resposta_nome || 'O cliente')} recusou pelo link${P.resposta_em ? ` em ${quando(P.resposta_em)}` : ''}.${pode('vender') && S.ctx.grava ? ' <button class="link" data-a="osFim" data-v="recusado">Marcar orçamento recusado</button>' : ''}</p>` : ''}
    ${espera ? `<p class="${venc ? 'deve' : ''}">${ap.length ? 'O valor subiu: precisa de nova aprovação. ' : ''}${P.validade ? `${venc ? 'Venceu em' : 'Vale até'} ${dataBR(P.validade)}.` : ''}</p>${av ? `<p class="dica">Enviado no WhatsApp em ${quando(av.em)}.</p>` : ''}
      ${esperaCliente(P, x.ficha) ? `<p class="rc-espera"><b>Esperando o cliente ${haDias(diasEspera(x))}</b>${ultimoAviso(x, 'lembrete') ? ` · lembrado em ${quando(ultimoAviso(x, 'lembrete').em)}` : ''}</p>` : ''}
      ${pode('vender') && S.ctx.grava ? `<div class="pilha"><button class="bt bt-pri" data-a="osOrcTexto">${ico('zap')}Mandar orçamento por escrito no WhatsApp</button>${esperaCliente(P, x.ficha) ? `<button class="bt" data-a="osLembra">${ico('zap')}Lembrar o cliente</button>` : ''}<button class="bt" data-a="osAprovou">${ico('ok')}Cliente aprovou (WhatsApp, telefone ou balcão)</button></div>` : ''}` : ''}</section>`;
}
// desde quando o cliente tem o orçamento na mão (o último envio) ou, sem envio, desde a entrada ou a última aprovação
const diasEspera = (x) => diasDesde(ultimoAviso(x, 'orcamento')?.em || [x.ficha?.criado, ...(x.aprovacoes || []).map((a) => a.em)].filter(Boolean).sort().at(-1));
function blocoFicha(P, x) {
  const f = x.ficha, ck = conferencia(f);
  const senha = f.tem_senha ? `<p>${ico('cadeado')} Senha guardada. <b>Apagada na entrega</b> (ou se cancelar). Cada vez que alguém abre, fica anotado quem e quando.</p>`
    : f.senha_apagada_em ? `<p>${ico('cadeado')} Senha apagada ${f.senha_apagada_por === 'cancelamento' ? 'no cancelamento' : 'na entrega'} em ${quando(f.senha_apagada_em)}.</p>` : '';
  return `<section class="bloco rc-ficha"><h2>Ficha de entrada</h2><dl>${ficha(f).filter(([k]) => k !== 'Senha').map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${ck.length ? `<h3>Conferência na entrada</h3><dl class="rc-conf">${ck.map(([k, v]) => `<div class="${ruim(v) ? 'deve' : ''}"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
    ${Number(f.taxa_diagnostico) > 0 ? `<p>Taxa de diagnóstico de ${brl(f.taxa_diagnostico)}: ${f.taxa_avisada ? 'cliente avisado na entrada' : '<span class="deve">o balcão não marcou que avisou o cliente</span>'}.</p>` : ''}
    ${senha}<div class="pilha">${f.tem_senha && abreSenha(P) ? `<button class="bt" data-a="osSenha">${ico('cadeado')}Ver a senha do aparelho</button>` : f.tem_senha ? '<p class="dica">Só o técnico da OS ou a gestão abrem a senha.</p>' : ''}${pode('gestao') && (f.tem_senha || f.senha_apagada_em) ? '<button class="link" data-a="osSenhaQuem">Quem abriu a senha</button>' : ''}</div>
    ${f.serie ? `<a class="link" href="#/os-aparelho?q=${encodeURIComponent(f.serie)}">Ver o histórico deste aparelho (${esc(rotuloSerie(f))})</a>` : ''}<p class="dica">A senha não sai no comprovante, na planilha nem em exportação.</p></section>`;
}
function blocoPecas(P, x) {
  const ps = pecasDe(P), aberto = ['orcamento', 'fila', 'fazendo', 'pronto'].includes(P.etapa) && !x?.ficha?.fim, soma = aberto && pode('vender') && S.ctx.grava, tr = x?.trocas || [];
  if (!ps.length && !soma && !tr.length) return '';
  return `<section class="bloco"><h2>Peças e acessórios desta OS</h2>${ps.length ? `<ul class="curta">${ps.map((i) => `<li><span>${esc(i.descricao)} × ${qtdBR(i.qtd)}<small>${P.etapa === 'concluido' ? 'Saiu do estoque na entrega' : P.etapa === 'cancelado' ? 'Voltou a ficar livre' : 'Reservada para esta OS'}</small></span><b>${brl(i.qtd * i.preco)}</b></li>`).join('')}</ul>` : '<p class="dica">Nenhuma peça ainda. Peça posta aqui fica reservada no estoque.</p>'}
    ${tr.map((t) => `<p class="aviso-p">Peça ${t.qualidade === 'oem' ? 'OEM' : 'paralela'} no lugar da original aprovada: <b>${esc(t.item || '')}</b>${t.motivo ? `. Motivo: ${esc(t.motivo)}` : ''}<small class="dica"> · ${quando(t.em)}${quemFoi(t.por)}</small></p>`).join('')}
    ${soma ? `<button class="bt" data-a="osSoma">${ico('mais')}Somar peça ou acessório nesta OS</button>` : ''}${visivel('os-pecas') ? '<a class="link" href="#/os-pecas">Ver peças e reservas</a>' : ''}</section>`;
}
function blocoAvisos(P, x) {
  const avP = ultimoAviso(x, 'pronto'), r = x.retirada;
  return `<section class="bloco"><h2>Avisos e comprovantes</h2>${avP ? `<p class="pago">${x.ficha?.fim ? 'Aviso para retirar' : 'Aviso de pronto'} enviado em ${quando(avP.em)}${quemFoi(avP.por)}.</p>` : P.etapa === 'pronto' ? '<p class="deve">O cliente ainda não foi avisado que está pronto.</p>' : ''}
    <div class="pilha"><button class="bt" data-a="osComp" data-papel="80">${ico('imprimir')}Recebimento 80 mm</button><button class="bt" data-a="osComp" data-papel="a4">${ico('imprimir')}Recebimento A4</button>
    ${r ? `<button class="bt" data-a="osCompE" data-papel="80">${ico('imprimir')}Entrega 80 mm</button><button class="bt" data-a="osCompE" data-papel="a4">${ico('imprimir')}Entrega A4</button>` : ''}
    ${visivel('venda') && pode('vender') && ehAssist(P) ? `<a class="bt" href="#/venda">${ico('venda')}Vender acessório à parte</a>` : ''}</div></section>`;
}
export function blocoOS(P) {
  if (!P?.id) return ''; const x = entradaDe(P);
  if (!x?.ficha) { const c = por('clientes', P.cliente_id), fala = pode('vender') && c?.telefone && ehAssist(P);
    if (!fala || !(P.etapa === 'pronto' || (P.etapa === 'orcamento' && Number(P.total) > 0))) return '';
    return `<section class="bloco rc-ficha"><h2>Avisar o cliente</h2><div class="pilha">${P.etapa === 'pronto' ? `<button class="bt bt-pri" data-a="osPronto">${ico('zap')}Avisar: pronto para retirar</button>` : `<button class="bt bt-pri" data-a="osOrcTexto">${ico('zap')}Mandar orçamento por escrito no WhatsApp</button>`}</div></section>`; }
  return `${a9.topo(P, x)}${a8.topo(P, x)}${blocoSituacao(P, x)}${blocoOrcamento(P, x)}${blocoFicha(P, x)}${blocoPecas(P, x)}${mais.blocoPecasForn(P, () => desenhar(true))}${mais.blocoAutorizados(P, x)}${blocoAvisos(P, x)}${a6.bloco(P, x)}${a7.bloco(P, x)}${a8.bloco(P, x)}${a9.bloco(P, x)}`;
}

// janelas da OS
function janelaSoma(P, depois) {
  const ps = S.D.itens.filter((i) => i.tipo === 'produto' && i.ativo).sort((a, b) => (a.categoria || '~').localeCompare(b.categoria || '~') || a.nome.localeCompare(b.nome));
  if (!ps.length) throw new Error('Cadastre os acessórios e as peças em Itens, como produto.');
  janela({ titulo: `Somar na OS ${P.numero}`, botao: 'Somar na OS', corpo: `<p>Entra na mesma conta do conserto, fica reservado e sai do estoque na entrega. Não pede nova aprovação do cliente.</p>${Number(P.total) > 0 && P.etapa === 'orcamento' ? '<p class="dica">Peça só entra depois que o cliente aprovar o orçamento.</p>' : ''}
    <label>Produto<select name="item" required>${ps.map((i) => `<option value="${i.id}">${esc(i.nome)}, ${brl(i.preco)}${tem('estoque') && i.controla ? ` (estoque ${qtdBR(saldo(i.id, P.unidade_id))})` : ''}</option>`).join('')}</select></label><label>Quantidade<input name="qtd" type="number" min="1" max="99" value="1" inputmode="numeric"></label>`,
  async envia(d) {
    const soma = async (conf, motivo) => { await S.api.rpc('os_somar_peca', { p_pedido: P.id, p_item: d.item, p_qtd: Number(d.qtd) || 1, p_confirma: conf, p_motivo: motivo || null }); await (depois ? depois() : reler(P, 'Somado na OS')); };
    try { await soma(false); } catch (e) { if (!/aprovou peça original/.test(e.message)) throw e; setTimeout(() => confirmaTroca(P, e.message, (m) => soma(true, m)), 50); } } });
}
// cliente aprovou peça original e o técnico vai pôr outra: confirma, com o motivo, e fica anotado na OS
function confirmaTroca(P, msg, segue) {
  janela({ titulo: `Peça diferente da aprovada, OS ${P.numero}`, botao: 'Usar mesmo assim', perigo: true, corpo: `<p class="aviso-p">${esc(msg)}</p>
    <p>Por que vai usar esta peça?</p><div class="rc-chips rc-mini" role="group" aria-label="Motivos comuns">${MOTIVOS_TROCA.map((m) => `<button type="button" data-motivo="${esc(m)}" aria-pressed="false">${esc(m)}</button>`).join('')}</div>
    <label>Motivo<textarea name="motivo" rows="2" maxlength="300" required minlength="3" placeholder="Toque num motivo acima ou escreva"></textarea></label>
    <p class="dica">Fica anotado na OS com o seu nome, a data e a hora. Combine com o cliente antes de trocar.</p>`,
  aoAbrir(d) { const t = d.querySelector('[name=motivo]'); d.querySelectorAll('[data-motivo]').forEach((b) => { b.onclick = () => { d.querySelectorAll('[data-motivo]').forEach((y) => y.setAttribute('aria-pressed', y === b)); t.value = b.dataset.motivo; t.focus(); }; }); },
  envia: (d) => segue(d.motivo.trim()) });
}
function janelaAprovou(P) {
  const c = por('clientes', P.cliente_id);
  janela({ titulo: `Cliente aprovou a OS ${P.numero}`, botao: 'Registrar aprovação', corpo: `<p>Valor aprovado: <b>${brl(P.total)}</b>. Fica anotado na OS com data, hora e quem marcou.</p>
    <fieldset class="rc-radio"><legend>Como aprovou</legend>${[['whatsapp', 'Pelo WhatsApp'], ['telefone', 'Por telefone'], ['balcao', 'No balcão']].map(([k, n], i) => `<label class="caixinha"><input type="radio" name="como" value="${k}" ${i ? '' : 'checked'}><span>${n}</span></label>`).join('')}</fieldset>
    <label>Quem aprovou<input name="nome" maxlength="80" value="${esc(c?.nome || '')}"></label>`,
  async envia(d) { await S.api.rpc('os_aprovar', { p_pedido: P.id, p: { como: d.como, nome: d.nome } }); await reler(P, 'Aprovação registrada: OS na fila da bancada'); } });
}
// sem conserto, orçamento recusado ou devolvido sem reparo: tira o conserto da conta e deixa pronto para devolver
function janelaFim(P, k, depois) {
  const y = fimDe(k), tx = Number(S.cfg.os_taxa_diagnostico) || 0;
  const dica = { sem_conserto: 'Ex.: placa em curto, sem peça no mercado', recusado: 'Ex.: achou caro, vai comprar outro', devolvido: 'Ex.: pediu de volta, vai levar em outra loja' }[k];
  janela({ titulo: `${y.n}: OS ${P.numero}`, botao: k === 'sem_conserto' ? 'Marcar sem conserto' : k === 'recusado' ? 'Marcar recusado' : 'Marcar para devolver', corpo: `<p>O conserto e as peças saem da conta. A reserva das peças volta para o estoque. O aparelho fica pronto para devolver: na retirada, anote quem levou e a assinatura, como numa entrega.</p>
    <label>Motivo<textarea name="motivo" rows="2" maxlength="300" required minlength="3" placeholder="${esc(dica)}"></textarea></label>
    ${tx > 0 ? `<label class="caixinha"><input type="checkbox" name="taxa" ${k === 'sem_conserto' ? '' : 'checked'}><span>Cobrar a taxa de diagnóstico (${brl(tx)})<small>Configurada pela empresa. Sem marcar, não cobra nada.</small></span></label>`
      : `<p class="dica">Não vai cobrar nada.${pode('gestao') ? ' Para cobrar taxa de diagnóstico, configure na Bancada.' : ''}</p>`}
    ${Number(P.pago) > 0 ? `<p class="deve">Esta OS já tem ${brl(P.pago)} pago. Devolva o que passar da taxa antes de marcar.</p>` : ''}`,
  async envia(d) { await S.api.rpc('os_fim', { p_pedido: P.id, p: { fim: k, motivo: d.motivo.trim(), taxa: !!d.taxa } }); await (depois ? depois() : reler(P, `${y.n}: pronto para devolver`));
    try { ENT.set(P.id, await S.api.rpc('os_ficha', { p_pedido: P.id })); } catch { /* o aviso usa o texto de pronto */ }
    const Q = por('pedidos', P.id); if (Q) setTimeout(() => avisoPronto(Q), 60); } });
}
// canvas de assinatura (dedo ou mouse); avisa a imagem a cada traço
function ligaAssina(c, muda) {
  const x = c.getContext('2d'); let on = false; const base = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#0c1a38'; }; base();
  const p = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height]; };
  c.onpointerdown = (e) => { on = true; try { c.setPointerCapture(e.pointerId); } catch { /* sem captura */ } x.beginPath(); x.moveTo(...p(e)); }; c.onpointermove = (e) => { if (!on) return; x.lineTo(...p(e)); x.stroke(); };
  c.onpointerup = c.onpointercancel = () => { if (!on) return; on = false; muda(c.toDataURL('image/png')); };
  return () => { base(); muda(null); };
}
function janelaEntrega(P, depois) {
  const c = por('clientes', P.cliente_id); let ass = null;
  const fim = !!entradaDe(P)?.ficha?.fim, aut = (entradaDe(P)?.ficha?.autorizados || []).filter((y) => y?.nome), acs = (entradaDe(P)?.ficha || (MB.id === P.id ? MB.x?.ficha : null))?.acessorios || [];
  janela({ titulo: `${fim ? 'Devolver' : 'Entregar'} a OS ${P.numero}`, botao: fim ? 'Devolver' : 'Entregar', largo: true, corpo: `<fieldset class="rc-radio"><legend>Quem está retirando</legend><label class="caixinha"><input type="radio" name="quem" value="cliente" checked><span>O próprio cliente${c ? `: ${esc(c.nome)}` : ''}</span></label>${aut.map((y, i) => `<label class="caixinha"><input type="radio" name="quem" value="aut${i}"><span>${esc(y.nome)}<small>autorizado na entrada${y.documento ? `, documento ${esc(y.documento)}` : ''}. Confira o documento.</small></span></label>`).join('')}<label class="caixinha"><input type="radio" name="quem" value="outro"><span>Outra pessoa</span></label></fieldset>
    <div class="dois" data-outro hidden><label>Nome de quem retira<input name="nome" maxlength="120"></label><label>Documento (RG ou CPF)<input name="documento" maxlength="30"></label></div><p class="deve" data-fora hidden>${aut.length ? 'Esta pessoa não está na lista de autorizados da entrada. Confira com o cliente antes de entregar: fica anotado.' : 'O cliente não deixou ninguém autorizado na entrada. Confira com ele antes de entregar: fica anotado.'}</p>${a6.docHTML}${a6.conferenciaHTML(acs)}
    <p class="dica">Assinatura de quem retira (vai no comprovante de entrega).</p><canvas class="assina-c rc-assina" width="900" height="260" aria-label="Área da assinatura: assine com o dedo ou com o mouse"></canvas><button type="button" class="link" data-limpa>Limpar a assinatura</button>
    ${a9.contaEntrega(P)}`,
  aoAbrir(d) { const o = d.querySelector('[data-outro]'), fo = d.querySelector('[data-fora]'); d.querySelectorAll('[name=quem]').forEach((r) => { r.onchange = () => { const v = d.querySelector('[name=quem]:checked').value, y = /^aut\d$/.test(v) ? aut[Number(v.slice(3))] : null; fo.hidden = v !== 'outro'; d.querySelector('[data-doc]').hidden = v !== 'outro'; o.hidden = v !== 'outro' && !(y && !y.documento);
      if (y) { d.querySelector('[name=nome]').value = y.nome; d.querySelector('[name=documento]').value = ''; } }; });
    const limpa = ligaAssina(d.querySelector('canvas'), (v) => { ass = v; }); d.querySelector('[data-limpa]').onclick = limpa; a6.ligaEntrega(d); a9.ligaConta(d, P); },
  async envia(d, f) { const y = /^aut\d$/.test(d.quem) ? aut[Number(d.quem.slice(3))] : null, outro = d.quem !== 'cliente', mais6 = await a6.dadosEntrega(acs, d, f);
    await S.api.rpc('os_entregar_mais', { p_pedido: P.id, p: { quem: outro ? 'outro' : 'cliente', nome: y ? y.nome : outro ? d.nome : null, documento: y?.documento || (outro ? d.documento : null), assinatura: ass, ...mais6 } }); await (depois ? depois() : reler(P, 'Aparelho entregue'));
    setTimeout(() => janela({ titulo: fim ? 'Aparelho devolvido' : 'Aparelho entregue', botao: '', corpo: `<p>A senha do aparelho foi apagada. Quer imprimir o comprovante de entrega?</p><div class="pilha"><button type="button" class="bt bt-pri" data-papel="80">${ico('imprimir')}Comprovante 80 mm</button><button type="button" class="bt" data-papel="a4">${ico('imprimir')}Comprovante A4</button></div>`,
      aoAbrir(j, fecha) { j.querySelectorAll('[data-papel]').forEach((b) => { b.onclick = () => { fecha(); imprimirEntrega(P.id, b.dataset.papel).catch((e) => toast(e.message, 'erro')); }; }); } }), 50); } });
}
// t-pedidos.js chama ao tocar em "Entregar": OS de aparelho pede quem retirou (devolve true quando cuidou)
export function entregaOS(P) { if (!entradaDe(P)?.ficha) return false; janelaEntrega(P); return true; }
// abriu o WhatsApp: quando a pessoa volta, pergunta se mandou. Só anota o aviso na OS com o "Sim"
function aoVoltar(fn) {
  let feito = false; const vai = () => { if (feito) return; feito = true; document.removeEventListener('visibilitychange', vis); window.removeEventListener('focus', foc); fn(); };
  const vis = () => { if (document.visibilityState === 'visible') setTimeout(vai, 250); }, foc = () => setTimeout(vai, 250);
  document.addEventListener('visibilitychange', vis); window.addEventListener('focus', foc);
  setTimeout(() => { if (document.visibilityState === 'visible' && document.hasFocus()) vai(); }, 1500); // o WhatsApp abriu em outra janela e esta nem saiu da frente
}
function perguntaEnviou(P, c, tipo) {
  if (!entradaDe(P)?.ficha) return;
  aoVoltar(() => janela({ titulo: 'Conseguiu enviar?', botao: '', corpo: `<p>Abrimos o WhatsApp com a mensagem para ${esc(c.nome)}. O aviso só fica marcado na OS se você enviou.</p>
    <div class="pilha rc-enviou"><button type="button" class="bt bt-pri" data-sim>${ico('ok')}Sim, enviei</button><button type="button" class="bt" data-nao>Não enviei</button></div><p class="erro" data-er hidden></p>`,
  aoAbrir(d, fecha) {
    d.querySelector('[data-nao]').onclick = () => { fecha(); toast('Aviso não marcado. Mande de novo quando puder.'); };
    d.querySelector('[data-sim]').onclick = async (e) => { const b = e.currentTarget; b.disabled = true;
      try { await S.api.rpc('os_avisou', { p_pedido: P.id, p_tipo: tipo }); fecha(); ENT.delete(P.id); desenhar(true); toast(tipo === 'pronto' ? 'Aviso de pronto marcado na OS' : tipo === 'lembrete' ? 'Lembrete marcado na OS' : 'Orçamento enviado marcado na OS'); }
      catch (x) { b.disabled = false; const er = d.querySelector('[data-er]'); er.textContent = x.message; er.hidden = false; } };
  } }));
}
async function mandaPronto(P) { const c = por('clientes', P.cliente_id); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
  const f = entradaDe(P)?.ficha;
  zap(c.telefone, comPix(f?.fim && P.etapa === 'pronto' ? msgDevolver(P, c, S.cfg.nome, f, { pix: S.cfg.pix }) : msgPronto(P, c, S.cfg.nome, { modelo: S.cfg.mensagens?.aparelho_pronto, pix: S.cfg.pix }), S.cfg, falta(P))); perguntaEnviou(P, c, 'pronto'); }
async function mandaOrcamento(P, comLink) { const c = por('clientes', P.cliente_id); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
  const itens = P.itens?.length ? P.itens : await S.api.listar('pedido_itens', { eq: { pedido_id: P.id }, ordem: [['ordem']] });
  zap(c.telefone, msgOrcamentoTexto(P, c, S.cfg.nome, { itens, link: comLink && !S.demo ? linkOrcamento(P) : '' })); perguntaEnviou(P, c, 'orcamento'); }
async function lembra(P) { const c = por('clientes', P.cliente_id); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
  zap(c.telefone, msgLembrete(P, c, S.cfg.nome, S.demo ? '' : linkOrcamento(P), diasEspera(entradaDe(P) || {}))); perguntaEnviou(P, c, 'lembrete'); }
async function verSenha(P) { const s = await S.api.rpc('os_senha', { p_pedido: P.id }); if (!s) throw new Error('A senha já foi apagada: ela some quando o aparelho é entregue.');
  const pad = s.padrao ? s.padrao.split('-').map(Number) : [];
  janela({ titulo: `Senha do aparelho, OS ${P.numero}`, botao: '', corpo: `${s.senha ? `<p class="rc-senha-v" data-sem-termos>${esc(s.senha)}</p>` : ''}${pad.length ? `<div class="rc-padrao so-ver" aria-label="Padrão: ${esc(padraoTexto(s.padrao))}">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<span class="${pad.includes(n) ? 'on' : ''}">${pad.includes(n) ? pad.indexOf(n) + 1 : ''}</span>`).join('')}</div><p class="dica">Ordem: ${esc(padraoTexto(s.padrao))}</p>` : ''}<p class="dica">Não anote em papel. Esta abertura ficou anotada com o seu nome. A senha é apagada quando o aparelho for entregue.</p>` }); }
export const acoesOS = (get) => ({
  osPronto: () => mandaPronto(get()),
  osOrc: () => mandaOrcamento(get(), true),
  osOrcTexto() { const P = get(); janela({ titulo: `Orçamento da OS ${P.numero} no WhatsApp`, botao: 'Abrir o WhatsApp', corpo: `<p>Vai escrito na mensagem: aparelho, serviço, valor, prazo e validade. O cliente aprova respondendo SIM.</p><label class="caixinha"><input type="checkbox" name="link"><span>Mandar também o link de aprovar<small>Bom para quem abre link. Quem não abre aprova respondendo.</small></span></label><p class="dica">Quando ele responder SIM, toque em “Cliente aprovou” e escolha “Pelo WhatsApp”.</p>`, envia: (d) => mandaOrcamento(P, !!d.link) }); },
  osAprovou: () => janelaAprovou(get()),
  osLembra: () => lembra(get()),
  osSoma: () => janelaSoma(get()),
  osEntrega: () => janelaEntrega(get()),
  osFim: (b) => janelaFim(get(), b.dataset.v),
  osAut() { const P = get(); mais.janelaAutorizados(P, entradaDe(P), () => reler(P)); },
  ...mais.acoesPecas(get, () => reler(get())),
  ...a6.acoes(get),
  ...a7.acoes(get), ...a8.acoes(get, reler), ...a9.acoes(get, reler),
  async osSit(b) { const P = get(); if (b.dataset.v === 'peca') return mais.janelaPeca(P, entradaDe(P), () => reler(P, 'Situação: Aguardando peça')); await S.api.rpc('os_situacao', { p_pedido: P.id, p_sit: b.dataset.v }); await reler(P, `Situação: ${SITUACOES.find((s) => s.k === b.dataset.v)?.n}`); if (b.dataset.v === 'pronto') avisoPronto(por('pedidos', P.id)); },
  osComp: (b) => imprimir(get().id, b.dataset.papel),
  osCompE: (b) => imprimirEntrega(get().id, b.dataset.papel),
  async osSenhaQuem() { const P = get(), l = await S.api.rpc('os_senha_quem', { p_pedido: P.id }), t = { guardou: 'Guardou', viu: 'Abriu', apagou: 'Apagada' };
    janela({ titulo: `Quem abriu a senha, OS ${P.numero}`, botao: '', corpo: l.length ? `<ul class="curta">${l.map((x) => `<li><span>${t[x.acao]}${x.acao === 'apagou' ? (x.motivo === 'cancelamento' ? ' no cancelamento' : ' na entrega') : ''}${x.usuario ? ` por ${esc(nomePessoa(x.usuario))}` : ''}<small>${quando(x.em)}</small></span></li>`).join('')}</ul>` : '<p>Ninguém abriu.</p>' }); },
  osSenha: () => verSenha(get()),
});
// mudou para "Pronto": já oferece o aviso no WhatsApp com o texto da empresa (Administração, Mensagens)
export function avisoPronto(P) {
  const c = por('clientes', P?.cliente_id); if (!P || !c?.telefone || !pode('vender') || !ehAssist(P)) return;
  const f = entradaDe(P)?.ficha, t = comPix(f?.fim ? msgDevolver(P, c, S.cfg.nome, f, { pix: S.cfg.pix }) : msgPronto(P, c, S.cfg.nome, { modelo: S.cfg.mensagens?.aparelho_pronto, pix: S.cfg.pix }), S.cfg, falta(P));
  janela({ titulo: f?.fim ? 'Avisar o cliente que pode retirar?' : 'Avisar o cliente que está pronto?', botao: 'Abrir o WhatsApp', corpo: `<p class="rc-msg">${esc(t)}</p><p class="dica">Abre a conversa com ${esc(c.nome)} e o texto já escrito. É só enviar; na volta perguntamos se foi. O texto muda em Administração, Mensagens.</p>`, envia: () => mandaPronto(P) });
}
// no quadro da bancada: receber e vender acessório a um toque
export function botoesBancada() {
  if (ramo() !== 'assistencia' || !pode('vender')) return '';
  return `${visivel('receber') ? `<a class="bt bt-pri" href="#/receber">${ico('mais')}Receber aparelho</a>` : ''}${visivel('bancada') ? `<a class="bt" href="#/bancada">${ico('tarefas')}Bancada por situação</a>` : ''}${visivel('venda') ? `<a class="bt" href="#/venda">${ico('venda')}Vender acessório</a>` : ''}`;
}

// ---------------------------------------------------------------- modo bancada: uma tela só da OS para o técnico (celular e tablet)
let MB = { id: null, x: null, itens: [], fotos: [], notas: [], ok: false };
async function lerMB(id) { const [x, itens, fotos, notas] = await Promise.all([S.api.rpc('os_ficha', { p_pedido: id }), S.api.listar('pedido_itens', { eq: { pedido_id: id }, ordem: [['ordem']] }), S.api.listar('fotos', { eq: { pedido_id: id }, cols: 'id,mini,legenda', ordem: [['criado']] }), S.api.listar('notas', { eq: { pedido_id: id }, ordem: [['criado', 'desc']], limite: 30 })]);
  if (MB.id !== id) return; MB = { id, x, itens, fotos, notas, ok: true }; desenhar(true); }
const voltaMB = async () => { ENT.delete(MB.id); await carregar('pedidos', 'saldos'); await lerMB(MB.id); };
const modoBancada = {
  entra({ a }) { MB = { id: a, x: null, itens: [], fotos: [], notas: [], ok: false }; lerMB(a).catch((e) => toast(e.message, 'erro')); },
  render() {
    const P = por('pedidos', MB.id); if (!P) return '<h1>OS não encontrada</h1><p class="vazio"><a href="#/bancada">Voltar para a bancada</a></p>';
    if (!MB.ok) return '<p class="nada">Abrindo a OS…</p>';
    const f = MB.x?.ficha, s = situacaoDe(P, f), aberto = ['orcamento', 'fila', 'fazendo', 'pronto'].includes(P.etapa) && !f?.fim, muda = aberto && S.ctx.grava && pode('mover'), c = por('clientes', P.cliente_id), ck = conferencia(f);
    const ps = MB.itens.filter((i) => por('itens', i.item_id)?.tipo === 'produto');
    return `<header class="cab"><div><a class="volta" href="#/bancada">${ico('voltar')}Bancada</a><h1>OS ${P.numero}</h1><span class="etq sit-${s.k}">${esc(s.n)}</span>${P.prioridade ? ' <span class="urgente">Urgente</span>' : ''}</div><div class="cab-dir"><a class="bt" href="#/pedido/${P.id}">${ico('pedidos')}Folha completa</a></div></header>
    <div class="mb">
      <section class="bloco-p mb-topo"><p class="maior"><b>${esc(P.objeto || P.titulo)}</b></p><p>${esc(c?.nome || 'Sem cliente')}${f?.serie ? ` · ${rotuloSerie(f)} ${esc(f.serie)}` : ''}${P.prazo ? ` · entregar até <b class="${P.prazo < hoje() ? 'deve' : ''}">${dataBR(P.prazo)}</b>` : ''}</p>
        <h2>Defeito que o cliente contou</h2><p class="mb-defeito">${esc(f?.defeito || P.descricao || 'Não anotado')}</p>${f?.fim && f.fim_motivo ? `<p>Motivo: ${esc(f.fim_motivo)}</p>` : ''}${f?.tem_senha && abreSenha(P) ? `<button class="bt" data-a="mbSenha">${ico('cadeado')}Ver a senha</button>` : ''}</section>
      ${muda ? `<section class="bloco-p"><h2>Mudar a situação</h2><div class="rc-sits grande" role="group" aria-label="Situação">${sitsDe(s, []).map((y) => `<button data-a="mbSit" data-v="${y.k}" aria-pressed="${y.k === s.k}" class="sit-${y.k}">${esc(y.n)}</button>`).join('')}</div>${s.k === 'aprovacao' ? travaAviso : ''}${mais.esperaHTML(MB.x)}${finsDe(P, MB.x).some((y) => y.k === 'sem_conserto') ? '<button class="bt rc-sem" data-a="mbFim" data-v="sem_conserto">Sem conserto</button>' : ''}</section>` : ''}
      <section class="bloco-p"><h2>Conferência na entrada</h2>${ck.length ? `<dl class="rc-conf">${ck.map(([k, v]) => `<div class="${ruim(v) ? 'deve' : ''}"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '<p class="dica">Não foi feita na entrada.</p>'}${(f?.acessorios || []).length ? `<p>Veio junto: ${esc(f.acessorios.join(', '))}</p>` : ''}</section>
      <section class="bloco-p"><h2>Fotos</h2><div class="fotos">${MB.fotos.filter((x) => !x.legenda?.startsWith('Assinatura')).map((x) => `<img src="${esc(x.mini)}" alt="${esc(x.legenda || 'Foto do aparelho')}">`).join('')}${aberto && S.ctx.grava && MB.fotos.length < 12 ? `<label class="poe-foto">${ico('foto')}Tirar foto<input type="file" accept="image/*" capture="environment" data-mbfoto class="so-leitor"></label>` : ''}</div></section>
      <section class="bloco-p"><h2>Peças</h2>${ps.length ? `<ul class="curta">${ps.map((i) => `<li><span>${esc(i.descricao)} × ${qtdBR(i.qtd)}<small>${P.etapa === 'concluido' ? 'Saiu do estoque' : 'Reservada para esta OS'}</small></span></li>`).join('')}</ul>` : '<p class="dica">Nenhuma peça na OS.</p>'}
        ${aberto && pode('vender') && S.ctx.grava ? `<button class="bt" data-a="mbSoma">${ico('mais')}Pôr peça ou acessório</button>` : '<p class="dica">Faltou peça? Escreva no recado e marque “Aguardando peça”.</p>'}</section>
      ${a9.topo(P, MB.x)}${a9.bloco(P, MB.x, true)}
      <section class="bloco-p"><h2>Recado</h2>${S.ctx.grava ? '<form data-f="mbNota" class="mb-nota"><label class="so-leitor" for="mbn">Recado</label><textarea id="mbn" name="texto" rows="2" maxlength="2000" placeholder="Ex.: troquei o conector, testei carga e áudio" required></textarea><button class="bt bt-pri">Anotar</button></form>' : ''}
        <ul class="curta">${MB.notas.slice(0, 12).map((n) => `<li><span>${esc(n.texto)}<small>${quando(n.criado)}${n.tipo === 'nota' && n.criado_por ? quemFoi(n.criado_por) : ''}</small></span></li>`).join('')}</ul></section>
      ${P.etapa === 'pronto' && S.ctx.grava && pode('mover') ? `<button class="bt bt-pri bt-cheio" data-a="mbEntrega">${ico('ok')}${f?.fim ? 'Devolver ao cliente' : 'Entregar ao cliente'}</button>` : ''}
    </div>`;
  },
  acoes: {
    mbSenha: () => verSenha(por('pedidos', MB.id)),
    async mbSit(b) { if (b.dataset.v === 'peca') return mais.janelaPeca(por('pedidos', MB.id), MB.x, voltaMB); await S.api.rpc('os_situacao', { p_pedido: MB.id, p_sit: b.dataset.v }); await voltaMB(); toast(`Situação: ${SITUACOES.find((s) => s.k === b.dataset.v)?.n}`); },
    mbSoma: () => janelaSoma(por('pedidos', MB.id), voltaMB),
    mbEntrega: () => janelaEntrega(por('pedidos', MB.id), voltaMB),
    mbFim: (b) => janelaFim(por('pedidos', MB.id), b.dataset.v, voltaMB),
    ...Object.fromEntries(['a9Achado', 'a9Manda', 'a9Cancela', 'a9Garantia'].map((k) => [k, (b) => a9.acoes(() => por('pedidos', MB.id), async (P, m) => { await voltaMB(); toast(m); })[k](b)])),
  },
  envia: { async mbNota(d, f) { const t = d.texto.trim(); if (!t) return; await S.api.inserir('notas', { pedido_id: MB.id, texto: t }); f.reset(); await lerMB(MB.id); toast('Recado anotado'); } },
  async muda(t) { if (!t.matches('[data-mbfoto]') || !t.files.length) return; const f = t.files[0];
    await S.api.rpc('anexar', { p_pedido: MB.id, p_foto: await encolhe(f, 1280, 390000), p_mini: await encolhe(f, 180, 15500, true), p_legenda: 'Bancada' }); await lerMB(MB.id); toast('Foto guardada'); },
};

// #/bancada é a lista por situação; #/bancada/<id da OS> é o modo bancada daquela OS (mesma rota: quem vê a bancada vê a OS)
let naOS = false; const T = () => (naOS ? modoBancada : telas.bancada);
const bancadaOuOS = { entra(c) { naOS = !!c?.a; return T().entra(c); }, render: (...x) => T().render(...x), get acoes() { return T().acoes; }, get envia() { return T().envia; }, digita: (...x) => T().digita?.(...x), muda: (...x) => T().muda?.(...x) };
export const rotas = { receber: ['Receber aparelho', 'chegou', receber], ...telas.rotas, ...mais.rotas, ...a6.rotas, ...a7.rotas, bancada: ['Bancada', 'tarefas', bancadaOuOS] };
export const menu = [['receber', 'Receber aparelho', 'chegou'], ...telas.menu, ...mais.menu, ...a6.menu, ...a7.menu];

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
  const jl = await os({ cliente_nome: 'Júlia Ramos', checklist: { tela: 'avaria', traseira: 'ok', camera: 'nt', botoes: 'ok', som: 'nt', conector: 'ok', biometria: 'nt', liga: 'ok', molhado: 'ok', riscos: 'ok' }, cliente_telefone: '(21) 99876-1234', aparelho: 'celular', marca: 'Samsung', modelo: 'Galaxy A54', serie: '356789104512334', senha: '2580', acessorios: ['Capinha', 'Chip'], estado: ['Tela trincada'], defeito: 'Caiu e a tela ficou preta', previsao: maisDias(H, 1), valor: 350, aprovado: true }, ['fazendo'], 1, T1);
  const mv = await os({ cliente_nome: 'Marcos Vinícius', checklist: { tela: 'ok', traseira: 'ok', camera: 'ok', botoes: 'ok', som: 'ok', conector: 'ok', biometria: 'ok', liga: 'ok', molhado: 'ok', riscos: 'avaria' }, cliente_telefone: '(21) 98123-4567', aparelho: 'celular', marca: 'Apple', modelo: 'iPhone 11', serie: '353912110987654', padrao: null, senha: '140790', acessorios: ['Carregador'], estado: ['Riscos'], defeito: 'Bateria dura pouco', previsao: H, valor: 180, aprovado: true }, ['fazendo', 'pronto'], 2, T2);
  const dc = await os({ cliente_nome: 'Dona Cida Ferreira', checklist: { tela: 'ok', traseira: 'ok', camera: 'nt', botoes: 'nt', som: 'nt', conector: 'nt', biometria: 'nt', liga: 'avaria', molhado: 'avaria', riscos: 'ok' }, cliente_telefone: '(21) 97654-3210', aparelho: 'celular', marca: 'Motorola', modelo: 'Moto G52', serie: '359876543210987', padrao: '1-4-7-8-9', acessorios: [], estado: ['Molhado', 'Não liga'], defeito: 'Caiu na água', previsao: maisDias(H, 2) }, [], 0);
  await os({ cliente_nome: 'Escritório Lima Contábil', checklist: { liga: 'ok', carregador: 'ok', bateria: 'avaria', tela: 'ok', dobradica: 'ok', teclado: 'ok', touchpad: 'ok', usb: 'nt', armazenamento: 'ok', molhado: 'ok' }, cliente_telefone: '(21) 3222-8890', aparelho: 'notebook', marca: 'Dell', modelo: 'Inspiron 15 3520', serie: 'BR0J7K3', senha: 'lima2024', acessorios: ['Carregador'], estado: ['Riscos'], defeito: 'Lento, travando. Quer formatar sem perder os arquivos', previsao: maisDias(H, 3), valor: 150 }, [], 1);
  const rs = await os({ cliente_nome: 'Rafael Souza', checklist: { tela: 'ok', traseira: 'ok', camera: 'ok', botoes: 'ok', som: 'ok', conector: 'avaria', liga: 'ok', molhado: 'ok', riscos: 'ok' }, cliente_telefone: '(21) 99001-2233', aparelho: 'tablet', marca: 'Samsung', modelo: 'Galaxy Tab A8', serie: '352211009988776', acessorios: ['Capinha', 'Caneta'], estado: [], defeito: 'Não carrega', previsao: maisDias(H, -1), valor: 150, aprovado: true }, ['fazendo'], 4, T1);
  const pg = await os({ cliente_nome: 'Patrícia Gomes', checklist: { tela: 'avaria', traseira: 'ok', camera: 'ok', botoes: 'ok', som: 'ok', conector: 'ok', biometria: 'ok', liga: 'ok', molhado: 'ok', riscos: 'avaria' }, cliente_telefone: '(21) 98555-7788', aparelho: 'celular', marca: 'Xiaomi', modelo: 'Redmi Note 12', serie: '861234567890123', senha: '0000', acessorios: ['Chip', 'Cartão de memória'], estado: ['Tela trincada', 'Riscos'], defeito: 'Tela quebrada, touch não responde', previsao: maisDias(H, 1), valor: 290, aprovado: true }, [], 0, T2);
  const ve = await os({ cliente_nome: 'Lucas Andrade', checklist: { tela: 'ok', traseira: 'ok', camera: 'ok', botoes: 'ok', som: 'ok', conector: 'avaria', biometria: 'ok', liga: 'ok', molhado: 'ok', riscos: 'ok' }, cliente_telefone: '(21) 97000-1122', aparelho: 'celular', marca: 'Samsung', modelo: 'Galaxy A14', serie: '357700112233445', acessorios: ['Capinha'], estado: [], defeito: 'Não carrega', valor: 150, aprovado: true }, ['fazendo', 'pronto'], 8, T2);
  await api.rpc('receber', { p_pedido: ve.id, p_valor: 150, p_forma: 'pix' }); await api.rpc('os_entregar', { p_pedido: ve.id, p: { quem: 'outro', nome: 'Renata Andrade', documento: '12.345.678-9', foto_doc: 'data:image/jpeg;base64,/9j/AAAA', assinatura: 'data:image/png;base64,iVBORw0KGgo=' } });
  await db.query("update ans_pedidos set concluido_em = now() - interval '6 days' where id = $1", [ve.id]); await db.query("update ans_os_retiradas set em = now() - interval '6 days' where pedido_id = $1", [ve.id]);
  // parte 2: situação na bancada, aviso de pronto, peças com reserva e dados, película na conta da OS, entregues do mês e um retorno na garantia
  for (const [r, sit] of [[dc, 'diagnostico'], [jl, 'teste']]) try { await api.rpc('os_situacao', { p_pedido: r.id, p_sit: sit }); } catch (e) { console.warn('situação da demonstração:', e.message); }
  await api.rpc('os_avisou', { p_pedido: mv.id, p_tipo: 'pronto' });
  for (const [nome, codigo, preco, custo, qtd, comp, qual, gar] of [['Tela Galaxy A54 OLED', 'P-A54-TELA', 280, 160, 2, 'Galaxy A54', 'oem', 90], ['Conector de carga USB-C Galaxy A', 'P-A-CON', 40, 9, 6, 'Galaxy A14, A24, A34, Tab A8', 'paralela', 90], ['Bateria iPhone 11', 'P-IP11-BAT', 120, 55, 3, 'iPhone 11', 'original', 180], ['Tela Redmi Note 12', 'P-RN12-TELA', 210, 120, 0, 'Redmi Note 12 4G', 'paralela', 90]]) {
    const [x] = await api.inserir('itens', { tipo: 'produto', nome, codigo, preco, custo, categoria: 'Peças', minimo: 1 }); I[nome] = x;
    if (qtd && plano !== 'essencial') await api.rpc('mover_estoque', { p_item: x.id, p_unidade: u.id, p_tipo: 'compra', p_qtd: qtd, p_motivo: 'Estoque inicial' });
    await api.rpc('salvar_peca', { p_item: x.id, p: { compativel: comp, qualidade: qual, garantia_dias: gar } });
  }
  await api.rpc('os_somar_item', { p_pedido: rs.id, p_item: I['Conector de carga USB-C Galaxy A'].id, p_qtd: 1 });
  await api.rpc('os_somar_item', { p_pedido: mv.id, p_item: I['Película de vidro 3D'].id, p_qtd: 1 });
  await api.rpc('os_somar_item', { p_pedido: pg.id, p_item: I['Tela Redmi Note 12'].id, p_qtd: 1 });
  for (const [nome, tel, ap, mar, mod, ser, def, val, quem, dias] of [['Bruno Teixeira', '(21) 98777-1010', 'celular', 'Samsung', 'Galaxy A34', '351122334455667', 'Tela quebrada', 320, T1, 12], ['Carla Menezes', '(21) 99666-2020', 'notebook', 'Lenovo', 'IdeaPad 3', 'PF3XK21', 'Formatação com backup', 150, T2, 9], ['Sérgio Lopes', '(21) 97555-3030', 'celular', 'Motorola', 'Moto G32', '358899001122334', 'Não carrega', 150, T1, 4]]) {
    const r = await os({ cliente_nome: nome, cliente_telefone: tel, aparelho: ap, marca: mar, modelo: mod, serie: ser, defeito: def, valor: val, aprovado: true, checklist: { liga: 'ok', tela: def.startsWith('Tela') ? 'avaria' : 'ok' } }, ['fazendo', 'pronto'], dias + 2, quem);
    await api.rpc('receber', { p_pedido: r.id, p_valor: val, p_forma: 'pix' }); await api.rpc('os_entregar', { p_pedido: r.id, p: { quem: 'cliente' } });
    await db.query("update ans_pedidos set concluido_em = now() - $2 * interval '1 day' where id = $1", [r.id, dias]);
    if (nome === 'Sérgio Lopes') await api.rpc('voltou_garantia', { p_pedido: r.id, p: { motivo: 'Voltou a não carregar direito' } });
  }
  await api.inserir('notas', { pedido_id: jl.id, texto: 'Tela original em falta. Pedi a paralela premium, chega amanhã.' });
  // parte 3: taxa de diagnóstico de R$ 50 e um aparelho que volta sem conserto
  try {
    await api.rpc('os_taxa', { p_espaco: ESPACO, p_valor: 50 });
    const sc = await os({ cliente_nome: 'Renan Costa', cliente_telefone: '(21) 98444-5566', aparelho: 'celular', marca: 'LG', modelo: 'K62', serie: '354433221100998', acessorios: [], checklist: { liga: 'avaria', molhado: 'avaria', tela: 'ok', traseira: 'ok', camera: 'nt', botoes: 'nt', som: 'nt', conector: 'nt', biometria: 'nt', riscos: 'ok' }, defeito: 'Caiu na água, não liga', previsao: H }, [], 2, T1);
    await api.rpc('os_fim', { p_pedido: sc.id, p: { fim: 'sem_conserto', motivo: 'Placa oxidada, sem peça no mercado', taxa: true } });
  } catch (e) { console.warn('parte 3 da demonstração:', e.message); }
  // parte 5: peça esperando com fornecedor e previsão, quem pode retirar, peça com fornecedor e troca aberta, um pronto parado há 40 dias
  try {
    await api.rpc('os_aguardar_peca', { p_pedido: rs.id, p: { peca: 'Conector de carga USB-C', fornecedor: 'Distribuidora Sul', previsao: H } });
    await db.query("update ans_os_espera_peca set previsao = previsao - 2, pedido_em = pedido_em - 6 where pedido_id = $1", [rs.id]); // chegou atrasada
    await api.rpc('os_aguardar_peca', { p_pedido: pg.id, p: { peca: 'Tela Redmi Note 12', fornecedor: 'Peças Rio', previsao: maisDias(H, 3) } });
    await api.rpc('os_autorizar', { p_pedido: mv.id, p_lista: [{ nome: 'Fernanda Vinícius', documento: '98.765.432-1' }] });
    await api.rpc('peca_fornecedor', { p_item: I['Conector de carga USB-C Galaxy A'].id, p: { fornecedor: 'Distribuidora Sul', garantia_forn_dias: 90 } });
    await api.rpc('peca_fornecedor', { p_item: I['Bateria iPhone 11'].id, p: { fornecedor: 'Peças Rio', garantia_forn_dias: 180 } });
    await api.rpc('os_rma_abrir', { p_pedido: rs.id, p: { item_id: I['Conector de carga USB-C Galaxy A'].id, motivo: 'Conector novo veio com mau contato' } });
    const pp = await os({ cliente_nome: 'Wagner Pires', cliente_telefone: '(21) 98222-4455', aparelho: 'celular', marca: 'Samsung', modelo: 'Galaxy J7', serie: '357711223344556', defeito: 'Não liga', valor: 120, aprovado: true, checklist: { liga: 'avaria' } }, ['fazendo', 'pronto'], 45, T2);
    await db.query("update ans_pedidos set etapa_desde = now() - interval '40 days' where id = $1", [pp.id]);
    await api.rpc('os_avisou', { p_pedido: pp.id, p_tipo: 'pronto' }); await db.query("update ans_os_avisos set em = now() - interval '38 days' where pedido_id = $1", [pp.id]);
  } catch (e) { console.warn('parte 5 da demonstração:', e.message); }
  // parte 6: usados, crédito, sinal, reserva, pré-orçamentos, recusa por item, causa do retorno, abandono e fornecedores
  try { await a6.demo(api, { ESPACO, db, os, I, u, H, T1, mv, jl, pg, rs }); } catch (e) { console.warn('parte 6 da demonstração:', e.message); }
  try { await a7.demo(api, { ESPACO, db, jl, mv, pg, rs }); } catch (e) { console.warn('parte 7 da demonstração:', e.message); }
}
