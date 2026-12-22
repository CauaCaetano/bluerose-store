// Anshar · geral, parte 8 (44-geral8.sql): Pix com valor, cliente em atraso, preço praticado, garantias a vencer,
// fechamento do mês para o contador e a busca por série, etiqueta, endereço e documento. Contas e textos sem tela: geral8-regras.js.
import { esc, ico, brl, num, campoNum, hoje, dataBR, horaBR, janela, toast, plural, zap, devagar, MESES } from './util.js';
import { S, por, pode, tem, amigavel, FORMAS } from './ponte.js';
import { desenhar } from './app.js';
import { qrSVG } from './qr.js';
import { pixDe, chavePix, TIPOS_PIX, limpaPix, abaixoDoCusto, custoDaLinha, resumoFechamento, csvFechamento, msgGarantia } from './geral8-regras.js';

const NAVEGA = typeof document !== 'undefined';
if (NAVEGA && !document.querySelector('link[href$="geral8.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'geral8.css'; document.head.append(l); }

const aqui = (h) => location.hash.startsWith('#/' + h);
const cab = (t, dica, dir = '') => `<header class="cab"><div><h1>${t}</h1>${dica ? `<p class="dica">${dica}</p>` : ''}</div>${dir ? `<div class="cab-dir">${dir}</div>` : ''}</header>`;
const esperando = (t, st) => `${cab(t)}<p class="vazio">${st.erro ? esc(st.erro) : 'Carregando…'}</p>`;
const ler = (st, rota, f) => async () => { st.erro = ''; try { st.d = await f(); } catch (e) { st.erro = amigavel(e); st.d = null; } if (aqui(rota)) desenhar(true); };
const tabela = (cols, linhas) => `<div class="rola"><table class="tab g8-tab"><thead><tr>${cols.map(([n, d]) => `<th${d ? ' class="d"' : ''}>${n}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((v, i) => `<td${cols[i][1] ? ' class="d"' : ''}${cols[i][0] ? ` data-l="${cols[i][0]}"` : ''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
// preenche um pedaço da tela depois que ela é desenhada
const depoisDeDesenhar = (sel, f) => setTimeout(() => document.querySelectorAll(sel).forEach(f), 0);

// ================================================================ 1 · Pix com valor
export function verPix(valor, para = '', telefone = '') {
  const c = pixDe(S.cfg, valor);
  if (!c) return janela({ titulo: 'Pix com valor', botao: '', corpo: `<p>${S.cfg.pix ? 'Não deu para reconhecer o tipo da chave cadastrada.' : 'A empresa ainda não tem chave Pix cadastrada.'}</p><p class="dica">${S.cfg.pix ? 'Escolha o tipo em Pix e cliente em atraso.' : 'Cadastre em Administração, Dados da empresa.'}</p>` });
  const j = janela({ titulo: `Pix de ${brl(valor)}`, botao: '', corpo: `${para ? `<p>${esc(para)}</p>` : ''}<div class="g8-qr">${qrSVG(c, 'QR Code do Pix')}</div><label>Pix copia e cola<textarea rows="4" readonly>${esc(c)}</textarea></label>
    <div class="pilha"><button type="button" class="bt bt-pri" data-copia>Copiar o código</button>${telefone ? `<button type="button" class="bt" data-manda>${ico('zap')}Mandar no WhatsApp</button>` : ''}</div><p class="dica">O pagamento não dá baixa sozinho. Confira no banco e depois marque como recebido.</p>` });
  j.d.querySelector('[data-copia]').onclick = async () => { try { await navigator.clipboard.writeText(c); toast('Código Pix copiado'); } catch { j.d.querySelector('textarea').select(); toast('Selecione e copie o código', 'erro'); } };
  const m = j.d.querySelector('[data-manda]'); if (m) m.onclick = () => zap(telefone, `Pix copia e cola de ${brl(valor)}, da ${S.cfg.nome}:\n${c}`);
}
export const botaoPix = (valor, clienteId) => (Number(valor) > 0 && S.cfg.pix ? `<button type="button" class="link" data-g8pix="${Number(valor)}" data-c="${esc(clienteId || '')}">Ver QR do Pix</button>` : '');

// ================================================================ 2 · cliente em atraso
const AT = new Map();
const textoAtraso = (a) => `${plural(a.n, 'conta vencida', 'contas vencidas')}${a.total != null ? `, ${brl(a.total)}` : ''}, a mais antiga há ${plural(a.dias, 'dia', 'dias')}`;
function htmlAtraso(cid, a) {
  if (!a || !a.n || a.modo === 'nao') return '';
  const bloq = a.bloqueia && !a.liberado;
  return `<div class="g8-atraso${bloq ? ' trava' : ''}" role="alert"><p><b>Cliente em atraso:</b> ${textoAtraso(a)}.</p>${a.bloqueia ? `<p>${a.liberado ? `Liberado por ${esc(a.liberado)} para o próximo pedido (vale 24 horas).` : 'Pedido novo está bloqueado. Só a gestão libera.'}</p>` : ''}
    ${bloq && a.pode_liberar && S.ctx.grava ? `<button type="button" class="bt bt-mini" data-g8libera="${esc(cid)}">Liberar com motivo</button>` : ''}</div>`;
}
const lerAtraso = (cid) => {
  const x = AT.get(cid);
  if (x && Date.now() - x.em < 30000) return x.p;
  const novo = { em: Date.now(), a: x?.a };
  novo.p = S.api.rpc('g8_atraso', { p_cliente: cid }).then((a) => (novo.a = a)).catch(() => null); AT.set(cid, novo); return novo.p;
};
export function avisoAtraso(cid) {
  if (!NAVEGA || !cid || !por('clientes', cid)) return '';
  lerAtraso(cid).then((a) => depoisDeDesenhar(`[data-g8cli="${cid}"]`, (el) => { const h = htmlAtraso(cid, a); if (el.innerHTML !== h) el.innerHTML = h; }));
  return `<div data-g8cli="${esc(cid)}">${htmlAtraso(cid, AT.get(cid)?.a)}</div>`;
}
function liberar(cid) {
  const c = por('clientes', cid);
  janela({ titulo: `Liberar ${c?.nome || 'o cliente'}`, botao: 'Liberar', corpo: '<p>Libera um pedido novo deste cliente nas próximas 24 horas. Fica registrado o seu nome e o motivo.</p><label>Motivo<input name="m" required minlength="3" maxlength="300" autofocus></label>',
    async envia(d) { await S.api.rpc('g8_liberar', { p_cliente: cid, p_motivo: d.m }); AT.delete(cid); toast('Liberado. Pode salvar o pedido.'); avisoAtraso(cid); } });
}

// ================================================================ 4 · preço praticado, embaixo de cada item
const PR = new Map();
let pedidoAtual = null;
function pintaPrecos() {
  const P = pedidoAtual, x = P && PR.get(chavePr(P)); if (!x?.d) return;
  let total = 0, custo = Number(x.d.km || 0), completo = true;
  document.querySelectorAll('input[data-i][data-c="preco"]').forEach((inp) => {
    const i = P.itens[inp.dataset.i], info = i?.item_id && x.d.itens[i.item_id], cel = inp.closest('tr')?.cells[0]; if (!cel) return;
    let s = cel.querySelector('.g8-preco'); if (!s) { s = document.createElement('small'); s.className = 'g8-preco'; cel.append(s); }
    const h = [info?.preco != null ? `Último preço para este cliente: ${brl(info.preco)} em ${dataBR(info.em)}` : '', info && abaixoDoCusto(info, i.qtd, i.preco) ? `<span class="tarde">Abaixo do custo: este item custa ${brl(custoDaLinha(info, i.qtd, i.preco))} com peça e comissão</span>` : ''].filter(Boolean).join('<br>');
    if (s.innerHTML !== h) s.innerHTML = h;
    if (i) { total += i.qtd * i.preco; if (info) custo += custoDaLinha(info, i.qtd, i.preco); else completo = false; }
  });
  const el = document.querySelector('[data-g8precos]'); if (!el) return;
  const liq = total - Number(P.desconto || 0);
  el.innerHTML = x.d.ve_custo && total > 0 && custo > liq + 0.004 ? `<p class="g8-atraso trava" role="alert"><b>Venda abaixo do custo:</b> ${brl(liq)} cobrados, ${brl(custo)} de ${x.d.km ? 'peças, comissão e km' : 'peças e comissão'}${completo ? '' : ' (há item sem custo cadastrado)'}.</p>` : '';
}
const chavePr = (P) => `${P.id || 'novo'}|${P.cliente_id || ''}|${P.responsavel || ''}|${P.itens.map((i) => i.item_id).filter(Boolean).sort().join()}`;
export function blocoPrecos(P) {
  pedidoAtual = P;
  if (!NAVEGA || !P?.itens?.some((i) => i.item_id) || !(pode('vender') || pode('gestao'))) return '';
  const k = chavePr(P);
  if (!PR.has(k)) {
    const x = {}; PR.set(k, x); if (PR.size > 40) PR.delete(PR.keys().next().value);
    S.api.rpc('g8_precos', { p_espaco: S.espaco, p_cliente: P.cliente_id || null, p_itens: P.itens.map((i) => i.item_id).filter(Boolean), p_pedido: P.id || null, p_responsavel: P.responsavel || null })
      .then((d) => { x.d = d; pintaPrecos(); }).catch(() => PR.delete(k));
  }
  setTimeout(pintaPrecos, 0);
  return '<div data-g8precos></div>';
}

// ================================================================ 5 · garantias
const GA = { d: null, erro: '', dias: 30 };
const lerGA = ler(GA, 'garantias-vencendo', () => S.api.rpc('g8_garantias', { p_espaco: S.espaco }));
const faltamTxt = (g) => (g.faltam === 0 ? 'vence hoje' : `faltam ${plural(g.faltam, 'dia', 'dias')}`);
let ultimas = [];
const linhasG = (L, comCliente) => tabela([...(comCliente ? [['Cliente']] : []), ['Aparelho ou serviço'], ['Garantia de'], ['Até quando'], ['', 1]], L.map((g) => [
  ...(comCliente ? [`<a href="#/cliente/${esc(g.cliente_id)}">${esc(g.cliente)}</a><small>${esc(g.telefone || 'sem WhatsApp')}</small>`] : []),
  `${esc(g.aparelho || g.oque)}<small>${g.aparelho ? `${esc(g.oque)}, ` : ''}<a href="#/pedido/${esc(g.pedido_id)}">pedido ${g.numero}</a></small>`, g.tipo, `${dataBR(g.ate)}<small>${faltamTxt(g)}</small>`,
  g.telefone ? `<button type="button" class="bt bt-mini" data-g8avisa="${ultimas.push(g) - 1}">${ico('zap')}Avisar no WhatsApp</button>` : '']));
const garantias = {
  entra() { GA.d = null; lerGA(); },
  render() {
    const T = 'Garantias a vencer';
    if (!GA.d) return esperando(T, GA);
    const L = GA.d.filter((g) => g.faltam <= GA.dias); ultimas = [];
    return `${cab(T, 'Serviços e peças entregues com garantia ainda valendo, da que acaba primeiro para a última.')}
    <div class="filtros"><div class="troca" role="group" aria-label="Vence em até">${[30, 60, 90].map((n) => `<button type="button" data-a="g8dias" data-v="${n}" aria-pressed="${GA.dias === n}">${n} dias ${GA.d.filter((g) => g.faltam <= n).length}</button>`).join('')}</div></div>
    ${L.length ? linhasG(L, true) : `<p class="vazio">Nenhuma garantia vence nos próximos ${GA.dias} dias. A garantia começa quando o pedido é entregue com os dias de garantia preenchidos.</p>`}`;
  },
  acoes: { g8dias(b) { GA.dias = Number(b.dataset.v); desenhar(true); } },
};
const GC = new Map();
export function blocoGarantias(cid) {
  if (!NAVEGA || !(pode('vender') || pode('mover') || pode('gestao'))) return '';
  const html = (L) => { if (!L?.length) return ''; ultimas = []; return `<section class="bloco g8-gar"><h2>Garantias ativas <span>${L.length}</span></h2><ul class="curta">${L.map((g) => `<li><span><b>${esc(g.aparelho || g.oque)}</b><small>${esc(g.tipo)} até ${dataBR(g.ate)}, ${faltamTxt(g)} · <a href="#/pedido/${esc(g.pedido_id)}">pedido ${g.numero}</a></small></span>${g.telefone ? `<button type="button" class="link" data-g8avisa="${ultimas.push(g) - 1}">Avisar</button>` : ''}</li>`).join('')}</ul></section>`; };
  let x = GC.get(cid);
  if (!x || Date.now() - x.em > 30000) { x = { em: Date.now(), d: x?.d }; x.p = S.api.rpc('g8_garantias', { p_espaco: S.espaco, p_cliente: cid }).then((d) => (x.d = d)).catch(() => null); GC.set(cid, x); }
  x.p.then((d) => depoisDeDesenhar(`[data-g8gar="${cid}"]`, (el) => { const h = html(d); if (el.innerHTML !== h) el.innerHTML = h; }));
  return `<div data-g8gar="${esc(cid)}">${html(x.d)}</div>`;
}

// ================================================================ 6 · fechamento do mês para o contador
const FM = { d: null, erro: '', mes: '' };
const lerFM = ler(FM, 'fechamento-contador', () => S.api.rpc('g8_fechamento', { p_espaco: S.espaco, p_mes: FM.mes + '-01' }));
const mesPassado = () => { const d = new Date(hoje().slice(0, 7) + '-15T12:00:00'); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); };
const nomeMes = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
const bloco = (t, n, total, conteudo, aberto) => `<details class="bloco-p g8-sec" ${aberto ? 'open' : ''}><summary><b>${t}</b> <span>${plural(n, 'linha', 'linhas')}${total == null ? '' : `, ${brl(total)}`}</span></summary>${n ? conteudo() : '<p class="nada">Nada neste mês.</p>'}</details>`;
const fechamento = {
  entra() { FM.d = null; FM.mes = FM.mes || mesPassado(); if (pode('financeiro') && tem('financeiro')) lerFM(); },
  render() {
    const T = 'Fechamento para o contador';
    if (!pode('financeiro')) return `${cab(T)}<p class="vazio">Esta tela é de quem cuida do Financeiro.</p>`;
    if (!tem('financeiro')) return `${cab(T)}<p class="vazio">Faz parte do plano Equipe.</p>`;
    const filtro = `<div class="filtros"><label>Mês<input type="month" data-g8mes value="${FM.mes}" max="${hoje().slice(0, 7)}"></label></div>`;
    if (!FM.d) return `${esperando(T, FM)}${filtro}`;
    const d = FM.d, r = resumoFechamento(d), c = (v) => esc(v || '');
    return `${cab(T, `Tudo de ${nomeMes(FM.mes)} em um arquivo que abre no Excel. Vale o dia em que o dinheiro entrou ou saiu.`, `<button type="button" class="bt bt-pri" data-a="g8baixa">${ico('baixar')}Baixar o arquivo do mês</button>`)}${filtro}
    <div class="tres-n"><div><b>${brl(r.receitas)}</b><span>recebido</span></div><div><b>${brl(r.despesas)}</b><span>pago</span></div><div><b>${brl(r.sobra)}</b><span>sobra, já sem devoluções</span></div><div><b>${brl(r.a_receber)}</b><span>a receber no fim do mês</span></div></div>
    ${bloco('Receitas recebidas', d.receitas.length, r.receitas, () => tabela([['Dia'], ['Descrição'], ['Forma'], ['Valor', 1]], d.receitas.map((x) => [dataBR(x.dia), `${c(x.descricao)}<small>${c(x.cliente)}</small>`, c(FORMAS[x.forma]), brl(x.valor)])))}
    ${bloco('Despesas por categoria', r.categorias.length, r.despesas, () => tabela([['Categoria'], ['Valor', 1]], r.categorias.map(([k, v]) => [c(k), brl(v)])), true)}
    ${bloco('A receber', d.a_receber.length, r.a_receber, () => tabela([['Vence'], ['Descrição'], ['Valor', 1]], d.a_receber.map((x) => [dataBR(x.vencimento), `${c(x.descricao)}<small>${c(x.cliente)}</small>`, brl(x.valor)])))}
    ${bloco('Serviços sem nota', d.sem_nota.length, r.sem_nota, () => tabela([['Pedido'], ['Cliente'], ['Valor', 1]], d.sem_nota.map((x) => [`${x.pedido} ${c(x.titulo)}`, c(x.cliente), brl(x.valor)])))}
    ${bloco('Notas anotadas', d.notas.length, r.notas, () => tabela([['Pedido'], ['Nota'], ['Cliente'], ['Valor', 1]], d.notas.map((x) => [x.pedido, `${c(x.nota)}<small>${c(x.origem)}</small>`, c(x.cliente), brl(x.valor)])))}
    ${d.estornos.length ? bloco('Estornos e devoluções', d.estornos.length, null, () => tabela([['Dia'], ['Descrição'], ['Valor', 1]], d.estornos.map((x) => [dataBR(x.dia), c(x.descricao), brl(x.valor)]))) : ''}`;
  },
  muda(t) { if (t.matches('[data-g8mes]') && t.value) { FM.mes = t.value; FM.d = null; desenhar(true); lerFM(); } },
  acoes: {
    g8baixa() {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csvFechamento(FM.d, FORMAS)], { type: 'text/csv;charset=utf-8' })); a.download = `fechamento-${FM.mes}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('Arquivo do mês baixado');
    },
  },
};

// ================================================================ configuração: Pix e cliente em atraso
const CF = { d: null, erro: '' };
const podeCfg = () => pode('gestao') && (pode('admin') || pode('financeiro'));
const lerCF = ler(CF, 'pix-e-atraso', () => S.api.rpc('g8_liberacoes', { p_espaco: S.espaco }));
const MODOS = { nao: 'Não avisar', avisar: 'Só avisar na tela e anotar no pedido', bloquear: 'Bloquear pedido novo até a gestão liberar' };
const config = {
  entra() { CF.d = null; if (pode('gestao')) lerCF(); },
  render() {
    const T = 'Pix e cliente em atraso';
    if (!podeCfg()) return `${cab(T)}<p class="vazio">Esta tela é para a gestão.</p>`;
    const c = S.cfg, k = chavePix(c.pix, c.g8_pix_tipo), ex = pixDe(c, 1);
    return `${cab(T, 'Como a cobrança sai no WhatsApp e o que acontece com quem está devendo.')}
    <form class="bloco-p g8-form" data-f="g8cfg">
      <h2>Pix com o valor</h2>
      <p>${c.pix ? `Chave cadastrada: <b>${esc(c.pix)}</b>. ${k ? `Lida como ${TIPOS_PIX[k.tipo]}: ${esc(k.chave)}` : '<span class="tarde">Não deu para reconhecer. Escolha o tipo abaixo ou corrija a chave.</span>'}` : 'Ainda não há chave Pix.'} <a href="#/ajustes?aba=empresa">${c.pix ? 'Trocar a chave' : 'Cadastrar a chave'}</a></p>
      <div class="dois"><label>Tipo da chave<select name="pix_tipo"><option value="">Descobrir sozinho</option>${Object.entries(TIPOS_PIX).map(([v, n]) => `<option value="${v}" ${c.g8_pix_tipo === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Nome de quem recebe (até 25 letras)<input name="pix_nome" maxlength="25" value="${esc(c.g8_pix_nome || '')}" placeholder="${esc(limpaPix(c.nome, 25))}"></label></div>
      <label>Cidade (até 15 letras)<input name="pix_cidade" maxlength="15" value="${esc(c.g8_pix_cidade || '')}" placeholder="Ex.: Niteroi"></label>
      ${ex ? '<p class="dica"><button type="button" class="link" data-g8pix="1">Testar com R$ 1,00</button> Confira no aplicativo do banco se o nome que aparece é o seu antes de mandar para clientes.</p>' : ''}
      <h2>Cliente em atraso</h2>
      <label>Ao abrir pedido, orçamento ou venda<select name="atraso_modo">${Object.entries(MODOS).map(([v, n]) => `<option value="${v}" ${(c.g8_atraso_modo || 'avisar') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <div class="dois"><label>Bloquear a partir de quantas contas vencidas<input name="atraso_n" type="number" min="1" max="99" value="${c.g8_atraso_n ?? ''}"></label><label>ou a partir de quanto em atraso (R$)<input name="atraso_valor" inputmode="decimal" value="${campoNum(c.g8_atraso_valor)}"></label></div>
      <p class="dica">Os dois campos só valem no modo bloquear. Vazios, bloqueia com 1 conta vencida. Visita de contrato, retorno em garantia e venda guardada sem internet entram com aviso.</p>
      <button class="bt bt-pri" type="submit">Salvar</button>
    </form>
    <section class="bloco-p"><h2>Liberações</h2>${!CF.d ? `<p class="nada">${CF.erro ? esc(CF.erro) : 'Carregando…'}</p>` : CF.d.length ? tabela([['Quando'], ['Quem liberou'], ['Cliente'], ['Motivo'], ['Pedido']], CF.d.map((x) => [`${dataBR(x.em)} ${horaBR(x.em)}`, esc(x.quem), esc(x.cliente), esc(x.motivo), x.pedido_id ? `<a href="#/pedido/${esc(x.pedido_id)}">${x.numero}</a>` : 'ainda não usada'])) : '<p class="nada">Nenhuma liberação até agora.</p>'}</section>`;
  },
  envia: {
    async g8cfg(d) {
      const v = d.atraso_valor?.trim() ? num(d.atraso_valor) : '';
      await S.api.rpc('g8_config', { p_espaco: S.espaco, p: { ...d, pix_nome: limpaPix(d.pix_nome, 25), pix_cidade: limpaPix(d.pix_cidade, 15), atraso_valor: v === '' ? '' : String(v) } });
      Object.assign(S.cfg, { g8_pix_tipo: d.pix_tipo || null, g8_pix_nome: limpaPix(d.pix_nome, 25) || null, g8_pix_cidade: limpaPix(d.pix_cidade, 15) || null, g8_atraso_modo: d.atraso_modo, g8_atraso_n: d.atraso_n ? Number(d.atraso_n) : null, g8_atraso_valor: v === '' ? null : v });
      AT.clear(); toast('Salvo'); desenhar(true);
    },
  },
};

// ================================================================ 7 · busca geral: série, IMEI, etiqueta, endereço e documento
const buscaFunda = devagar(async (inp) => {
  const t = inp.value.trim(), ul = inp.closest('[data-busca]')?.querySelector('ul'); if (!ul || t.length < 3 || !S.api) return;
  const L = await S.api.quieto.rpc('g8_buscar', { p_espaco: S.espaco, p_texto: t }).catch(() => []);
  const poe = () => {
    if (inp.value.trim() !== t || ul.querySelector('[data-g8]')) return;
    const ja = new Set([...ul.querySelectorAll('button')].map((b) => b.dataset.id)), novos = L.filter((x) => !ja.has(x.id)); if (!novos.length) return;
    ul.querySelector('.nada')?.remove();
    ul.insertAdjacentHTML('beforeend', novos.map((x) => `<li data-g8><button type="button" tabindex="-1" data-id="${esc(x.id)}" ${ul.querySelector('.foco') ? '' : 'class="foco"'}><b>${esc(x.nome)}</b>${x.det ? `<small>${esc(x.det)}</small>` : ''}</button></li>`).join(''));
    ul.hidden = false;
  };
  inp.g8olho?.disconnect(); inp.g8olho = new MutationObserver(poe); inp.g8olho.observe(ul, { childList: true }); poe();
}, 450);

if (NAVEGA) {
  document.addEventListener('click', (e) => {
    const s = (x) => e.target.closest(x); let b;
    if ((b = s('[data-g8pix]'))) { e.preventDefault(); const c = por('clientes', b.dataset.c); verPix(Number(b.dataset.g8pix), c?.nome, c?.telefone); }
    else if ((b = s('[data-g8libera]'))) { e.preventDefault(); liberar(b.dataset.g8libera); }
    else if ((b = s('[data-g8avisa]'))) { e.preventDefault(); const g = ultimas[b.dataset.g8avisa]; if (g) zap(g.telefone, msgGarantia(g, S.cfg.nome)); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.matches('#bg')) buscaFunda(e.target);
    if (e.target.matches('input[data-i], input[data-p="desconto"], input[data-pct]')) setTimeout(pintaPrecos, 0);
  });
}

// ================================================================ rotas, menus e demonstração
export const rotas = { 'garantias-vencendo': ['Garantias a vencer', 'ok', garantias], 'fechamento-contador': ['Fechamento para o contador', 'baixar', fechamento, 'financeiro'], 'pix-e-atraso': ['Pix e cliente em atraso', 'ajustes', config] };
const M = { gar: ['garantias-vencendo', 'Garantias a vencer', 'ok'], fec: ['fechamento-contador', 'Fechamento para o contador', 'baixar', 'financeiro'], cfg: ['pix-e-atraso', 'Pix e cliente em atraso', 'ajustes'] };
export const menu = [M.gar];
export const financeiro = { rotas: {}, menu: [M.fec, M.cfg] };
export const estoque = { rotas: {}, menu: [] };
export const admin = { rotas: {}, menu: [M.cfg] };

export async function demo(api, { ESPACO, id, db }) {
  const parte = async (nome, f) => { try { await f(); } catch (e) { console.warn('Exemplo geral 8, %s:', nome, e.message); } };
  // chave inventada, só para a demonstração mostrar o Pix com valor
  await parte('pix', () => db.query("update ans_config set pix = coalesce(nullif(pix, ''), 'financeiro@empresa.exemplo'), g8_pix_cidade = coalesce(g8_pix_cidade, 'Sao Paulo') where espaco = $1", [ESPACO]));
  await parte('garantias', () => db.query("update ans_pedidos set garantia_dias = 90 where id in (select id from ans_pedidos where espaco = $1 and tipo = 'servico' and etapa = 'concluido' and cliente_id is not null and coalesce(garantia_dias, 0) = 0 order by concluido_em desc limit 4)", [ESPACO]));
}
