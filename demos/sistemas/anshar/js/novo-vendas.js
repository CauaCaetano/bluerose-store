// Anshar · funções novas de Vendas (21/12/2026), cada uma nascida de uma reclamação (pesquisa-2/vendas-servicos.md).
// R51 troca e devolução · R53 limite de crédito e fiado · R54 tabela de preço · R56 comanda (pré-venda) · R58 vendas item por item.
// rotas: id -> [nome, ícone, tela, recurso do plano]. menu: itens que entram no fim do menu de Vendas.
import { esc, $, $$, ico, brl, num, campoNum, r2, hoje, maisDias, dataBR, dataCurta, horaBR, acha, qtdBR, janela, confirma, plural, toast, baixarCSV } from './util.js';
import { S, por, pode, tem, carregar, FORMAS, nomePessoa, falta } from './dados.js';
import { feito, desenhar, ir, filtrando } from './app.js';
import { folhaP, tabelaP, mais } from './extra.js';

const verTudo = () => S.ctx.cargo !== 'tecnico' && !S.ctx.so_meus && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const semCargo = (t) => `<header class="cab"><h1>${t}</h1></header><p class="vazio">A sua conta não abre esta tela. Quem libera é o administrador.</p>`;
const nomeC = (id) => por('clientes', id)?.nome || '';
const n4 = (n) => String(n).padStart(4, '0');
const FORMAS_V = ['pix', 'dinheiro', 'debito', 'credito', 'transferencia'];
const opForma = (sel = 'pix') => FORMAS_V.map((f) => `<option value="${f}" ${f === sel ? 'selected' : ''}>${FORMAS[f]}</option>`).join('');

// ================================================================ R54 preço da tabela (usado na venda rápida, na troca e na comanda)
const P = { tabs: null, linhas: {}, cv: {}, info: {} };
export const esquecePrecos = () => { P.tabs = null; P.linhas = {}; P.cv = {}; };
export const esqueceCliente = (id) => { if (id) { delete P.info[id]; delete P.cv[id]; } else { P.info = {}; P.cv = {}; } };
async function tabelas() { if (!tem('estoque')) return []; if (!P.tabs) P.tabs = await S.api.listar('tabelas_preco', { ordem: [['nome']] }); return P.tabs; }
async function linhasDe(t) {
  if (!t) return null; if (P.linhas[t]) return P.linhas[t];
  const m = new Map(); (await S.api.listar('precos_tabela', { eq: { tabela_id: t } })).forEach((x) => { if (!m.has(x.item_id)) m.set(x.item_id, []); m.get(x.item_id).push({ a: Number(x.a_partir), p: Number(x.preco) }); });
  m.forEach((v) => v.sort((a, b) => a.a - b.a)); P.linhas[t] = m; return m;
}
async function condicao(cli) { if (!cli || !(pode('vender') || pode('financeiro'))) return null; if (!(cli in P.cv)) P.cv[cli] = (await S.api.listar('cliente_venda', { eq: { cliente_id: cli } }))[0] || null; return P.cv[cli]; }
const padrao = () => (P.tabs || []).find((t) => t.padrao);
export const tabelaDoCliente = (cli) => { if (!cli || !P.tabs) return null; const cv = P.cv[cli]; if (cv?.tabela_id) return P.tabs.find((t) => t.id === cv.tabela_id) || null; const g = (por('clientes', cli)?.grupo || '').trim().toLowerCase(); return g ? P.tabs.find((t) => !t.padrao && (t.grupo || '').trim().toLowerCase() === g) || null : null; };
export async function preparaPrecos(cli) { if (!tem('estoque')) return; await tabelas(); if (cli) await condicao(cli); const t = tabelaDoCliente(cli), pd = padrao(); await Promise.all([t && linhasDe(t.id), pd && linhasDe(pd.id)]); }
const faixa = (m, item, q) => { let r = null; for (const x of m?.get(item) || []) if (x.a <= q) r = x; return r; };
// menor preço entre a tabela do cliente (ou o cadastro) e a faixa por quantidade de todos. Devolve também de onde veio
export function precoAuto(itemId, cli, q) {
  const i = por('itens', itemId); if (!i) return null; const cad = Number(i.preco); if (!tem('estoque') || !P.tabs) return { preco: cad, de: '' };
  const t = tabelaDoCliente(cli), pd = padrao(), ft = t && faixa(P.linhas[t.id], itemId, q), fp = pd && faixa(P.linhas[pd.id], itemId, q), base = ft ? ft.p : cad;
  if (fp && fp.p < base) return { preco: fp.p, de: `a partir de ${qtdBR(fp.a)}` };
  return ft ? { preco: ft.p, de: `tabela ${t.nome}${ft.a > 1 ? `, a partir de ${qtdBR(ft.a)}` : ''}` } : { preco: cad, de: '' };
}
// itens com preço automático acompanham cliente e quantidade; preço digitado à mão fica
export function reprecifica(V) { V.itens.forEach((i) => { if (!i.item_id || i.auto === false) return; const r = precoAuto(i.item_id, V.cliente, i.qtd); if (r) { i.preco = r.preco; i.tab = r.de; } }); }
// próxima faixa: "leve 10 e pague R$ X cada"
export function proximaFaixa(itemId, cli, q) {
  if (!tem('estoque') || !P.tabs) return ''; const l = [tabelaDoCliente(cli), padrao()].filter(Boolean).flatMap((t) => P.linhas[t.id]?.get(itemId) || []).filter((x) => x.a > q).sort((a, b) => a.a - b.a)[0];
  const agora = precoAuto(itemId, cli, q)?.preco; return l && l.p < agora ? `${qtdBR(l.a)} ou mais: ${brl(l.p)} cada` : '';
}

// ================================================================ R53 crédito e fiado do cliente
export async function infoCliente(cli) { if (!cli || !(pode('vender') || pode('receber'))) return null; if (!P.info[cli]) P.info[cli] = await S.api.rpc('credito_cliente', { p_espaco: S.espaco, p_cliente: cli }); return P.info[cli]; }
export const infoPronta = (cli) => P.info[cli] || null;
// problema para vender a prazo: limite estourado ou conta vencida
export function problemaPrazo(inf, valor) {
  if (!inf || inf.regra === 'livre') return '';
  if (Number(inf.vencido) > 0) return `tem ${brl(inf.vencido)} vencido desde ${dataBR(inf.vencido_desde)}`;
  if (inf.limite != null && Number(inf.aberto) + Number(valor || 0) > Number(inf.limite)) return `passa do limite de crédito: limite de ${brl(inf.limite)}, já deve ${brl(inf.aberto)}`;
  return '';
}
// antes de vender a prazo: trava (equipe) ou pergunta (aviso). Devolve false se a pessoa desistiu
export async function confereFiado(cli, valor) {
  const inf = await infoCliente(cli).catch(() => null), pr = problemaPrazo(inf, valor); if (!pr) return true;
  if (inf.regra === 'bloqueia' && !pode('gestao')) throw new Error(`Venda a prazo travada: o cliente ${pr}. Receba à vista ou peça para o gerente fazer a venda.`);
  return confirma('Vender a prazo mesmo assim?', `O cliente ${pr}. A venda fica anotada com esse aviso.`, 'Vender a prazo', false);
}
// linha curta para a venda rápida
export function resumoCliente(cli, total) {
  const inf = P.info[cli]; if (!inf) return '';
  const x = [Number(inf.credito) > 0 && `<span class="vd-ok">Tem ${brl(inf.credito)} de crédito</span>`, Number(inf.vencido) > 0 && `<span class="tarde">${brl(inf.vencido)} vencido</span>`,
    inf.limite != null && `<span class="${Number(inf.pode) < total ? 'tarde' : ''}">Pode comprar a prazo até ${brl(inf.pode)}</span>`, inf.tabela && `<span>Tabela ${esc(inf.tabela)}</span>`].filter(Boolean);
  return x.length ? `<p class="vd-cli">${x.join('')}</p>` : '';
}
// bloco da ficha do cliente
export function blocoCliente(c) {
  if (!(pode('vender') || pode('receber'))) return ''; const inf = P.info[c.id];
  if (!inf) { infoCliente(c.id).then(() => { if (location.hash.includes(c.id)) desenhar(true); }).catch(() => {}); return '<section class="bloco vd-ficha"><h2>Crédito e prazo</h2><p class="nada">Buscando…</p></section>'; }
  const g = pode('gestao') && S.ctx.grava, venc = Number(inf.vencido) > 0;
  return `<section class="bloco vd-ficha"><h2>Crédito e prazo</h2><dl class="fatos">${[
    ['Limite a prazo', inf.limite == null ? 'Sem limite definido' : brl(inf.limite)], ['Deve a prazo', brl(inf.aberto)], inf.limite != null && ['Ainda pode comprar a prazo', `<b class="${Number(inf.pode) <= 0 ? 'tarde' : 'vd-ok'}">${brl(inf.pode)}</b>`],
    venc && ['Vencido', `<b class="tarde">${brl(inf.vencido)} desde ${dataBR(inf.vencido_desde)}</b>`], ['Crédito para usar', Number(inf.credito) > 0 ? `<b class="vd-ok">${brl(inf.credito)}</b>` : 'Nenhum'], tem('estoque') && ['Tabela de preço', inf.tabela ? esc(inf.tabela) : 'Preço do balcão'],
  ].filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
  ${(venc || (inf.limite != null && Number(inf.pode) <= 0)) && inf.regra !== 'livre' ? `<p class="dica tarde">${inf.regra === 'bloqueia' ? 'Venda a prazo travada para a equipe até acertar.' : 'Vender a prazo pede confirmação e fica anotado.'}</p>` : ''}
  <div class="pilha">${pode('vender') && S.ctx.grava ? `<button class="bt" data-a="vdTroca" data-id="${c.id}">${ico('repete')}Registrar troca</button>` : ''}${Number(inf.credito) > 0 && pode('receber') && S.ctx.grava ? `<button class="bt" data-a="vdUsa" data-id="${c.id}">Usar o crédito num pedido</button>` : ''}${g ? `<button class="link" data-a="vdCond" data-id="${c.id}">Mudar limite${tem('estoque') ? ' e tabela' : ''}</button>` : ''}</div>
  ${inf.movimentos?.length ? `<details class="vd-mov"><summary>Movimentos do crédito</summary><ul class="curta">${inf.movimentos.slice(0, 10).map((m) => `<li><span>${esc(m.motivo)}<small>${dataBR(m.criado)}</small></span><b class="${Number(m.valor) > 0 ? 'vd-ok' : ''}">${Number(m.valor) > 0 ? '+' : ''}${brl(m.valor)}</b></li>`).join('')}</ul></details>` : ''}</section>`;
}
// limite e tabela de um cliente (gestão)
export async function mudarCondicoes(cli, depois) {
  const c = por('clientes', cli), inf = await infoCliente(cli), ts = (await tabelas()).filter((t) => !t.padrao), cv = await condicao(cli);
  janela({ titulo: `Limite e tabela de ${c?.nome || 'cliente'}`, botao: 'Salvar', corpo: `<label>Limite para comprar a prazo<input name="l" inputmode="decimal" placeholder="Sem limite" value="${inf.limite == null ? '' : campoNum(inf.limite)}"></label><p class="dica">Deixe vazio para não ter limite. Venda à vista não gasta limite. Hoje deve ${brl(inf.aberto)} a prazo.</p>
    ${tem('estoque') ? `<label>Tabela de preço<select name="t"><option value="">${c?.grupo && ts.some((t) => (t.grupo || '').toLowerCase() === c.grupo.toLowerCase()) ? `A do grupo ${esc(c.grupo)}` : 'Preço do balcão'}</option>${ts.map((t) => `<option value="${t.id}" ${cv?.tabela_id === t.id ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>` : ''}`,
  async envia(d) { const l = d.l.trim() === '' ? '' : num(d.l); if (l !== '' && !(l >= 0)) throw new Error('Confira o limite.'); await S.api.rpc('condicoes_cliente', { p_cliente: cli, p: { limite: l === '' ? '' : l, ...(tem('estoque') ? { tabela_id: d.t || '' } : {}) } }); esqueceCliente(cli); esquecePrecos(); toast('Condições do cliente salvas'); depois?.(); } });
}
// usar o crédito num pedido em aberto do cliente
export async function usarCredito(cli, depois) {
  const inf = await infoCliente(cli), l = S.D.pedidos.filter((p) => p.cliente_id === cli && !['cancelado', 'orcamento'].includes(p.etapa) && !p.trava && falta(p) > 0);
  if (!l.length) throw new Error('Este cliente não tem pedido com valor a pagar. Na venda rápida, o crédito aparece quando você escolhe o cliente.');
  janela({ titulo: 'Usar o crédito do cliente', botao: 'Usar crédito', corpo: `<p>Crédito disponível: <b>${brl(inf.credito)}</b>.</p><label>Pedido<select name="p">${l.map((p) => `<option value="${p.id}">${p.numero}, ${esc(p.titulo)}: falta ${brl(falta(p))}</option>`).join('')}</select></label><label>Quanto usar<input name="v" inputmode="decimal" required value="${campoNum(Math.min(Number(inf.credito), falta(l[0])))}"></label>`,
    async envia(d) { await S.api.rpc('usar_credito', { p_pedido: d.p, p_valor: num(d.v) }); esqueceCliente(cli); await carregar('pedidos'); toast('Crédito usado no pedido'); depois?.(); } });
}

// ================================================================ R51 troca e devolução
export async function trocar(pedidoId, depois) {
  const p = por('pedidos', pedidoId) || (await S.api.listar('pedidos', { eq: { id: pedidoId } }))[0]; if (!p) throw new Error('Venda não encontrada.');
  if (p.etapa !== 'concluido') throw new Error('Só dá para trocar ou devolver uma venda entregue. Este pedido ainda está aberto: mude os itens nele mesmo.');
  const [its, devs] = await Promise.all([S.api.listar('pedido_itens', { eq: { pedido_id: p.id }, ordem: [['ordem']] }), S.api.listar('devolucoes', { eq: { pedido_id: p.id } }), preparaPrecos(p.cliente_id)]);
  const ja = {}; (await Promise.all(devs.map((d) => S.api.listar('devolucao_itens', { eq: { devolucao_id: d.id } })))).flat().forEach((x) => { ja[x.pedido_item_id] = (ja[x.pedido_item_id] || 0) + Number(x.qtd); });
  const fator = Number(p.subtotal) > 0 ? Number(p.total) / Number(p.subtotal) : 0, L = its.map((i) => ({ ...i, qtd: Number(i.qtd), preco: Number(i.preco), resta: Math.round((Number(i.qtd) - (ja[i.id] || 0)) * 1000) / 1000 })).filter((i) => i.resta > 0);
  if (!L.length) throw new Error('Tudo desta venda já foi devolvido.');
  const cli = p.cliente_id, ativos = S.D.itens.filter((i) => i.ativo), achaItem = (t) => { const x = t.trim().toLowerCase(); return x ? ativos.find((i) => i.nome.toLowerCase() === x || (i.codigo || '').toLowerCase() === x) : null; };
  const conta = (f) => { const fd = new FormData(f), v = r2(L.reduce((a, i, n) => a + r2(Math.min(num(fd.get('q' + n)), i.resta) * i.preco * fator), 0)), novos = [0, 1, 2, 3].map((k) => { const it = achaItem(fd.get('n' + k) || ''), q = num(fd.get('m' + k)) || 1; if (!it) return null; const pr = precoAuto(it.id, cli, q); return { item_id: it.id, descricao: it.nome, qtd: q, preco: pr.preco }; }).filter(Boolean); return { v, novos, nt: r2(novos.reduce((a, x) => a + r2(x.qtd * x.preco), 0)), dest: fd.get('dest') }; };
  janela({ titulo: `Troca ou devolução da venda ${p.numero}`, largo: true, botao: 'Registrar troca', corpo: `<p class="dica">${esc(p.titulo)}, ${dataBR(p.concluido_em)}${cli ? `, ${esc(nomeC(cli))}` : ', sem cliente'}. O que voltar entra de novo no estoque.</p>
    <ul class="curta vd-dev">${L.map((i, n) => `<li><span><b>${esc(i.descricao)}</b><small>comprou ${qtdBR(i.qtd)} a ${brl(i.preco * fator)}${ja[i.id] ? `, já voltou ${qtdBR(ja[i.id])}` : ''}</small></span><label class="vd-q">Volta<input name="q${n}" inputmode="decimal" value="${L.length === 1 ? campoNum(i.resta) : '0'}" aria-label="Quantas de ${esc(i.descricao)} voltam"></label><label class="vd-chk"><input type="checkbox" name="d${n}">Com defeito</label></li>`).join('')}</ul>
    <fieldset class="vd-dest"><legend>O que fazer com o valor</legend><label><input type="radio" name="dest" value="credito" ${cli ? 'checked' : 'disabled'}>Vira crédito do cliente${cli ? '' : ' (precisa de cliente)'}</label><label><input type="radio" name="dest" value="dinheiro" ${cli ? '' : 'checked'}>Devolver o dinheiro</label><label><input type="radio" name="dest" value="troca">Trocar por outro produto</label></fieldset>
    <div data-vd="dinheiro" hidden><label>Devolver por<select name="forma">${opForma('pix')}</select></label></div>
    <div data-vd="troca" hidden><datalist id="vd-its">${ativos.slice(0, 3000).map((i) => `<option value="${esc(i.nome)}">${esc(i.codigo || '')}</option>`).join('')}</datalist>${[0, 1, 2, 3].map((k) => `<div class="dois vd-novo"><label>${k ? 'E mais' : 'Leva no lugar'}<input name="n${k}" list="vd-its" autocomplete="off" placeholder="Nome ou código"></label><label>Quantidade<input name="m${k}" inputmode="decimal" value="1"></label></div>`).join('')}
      <div class="dois"><label>Diferença paga em<select name="fd">${opForma('pix')}</select></label><label>Se sobrar<select name="sobra">${cli ? '<option value="credito">Vira crédito</option>' : ''}<option value="dinheiro">Devolver em dinheiro</option></select></label></div></div>
    <label>Motivo<input name="motivo" maxlength="200" placeholder="Ex.: tamanho errado, veio com defeito"></label><p class="vd-res" data-vd-res></p>`,
  aoAbrir(d) { const f = $('form', d), mostra = () => { const r = conta(f); $$('[data-vd]', d).forEach((x) => { x.hidden = x.dataset.vd !== r.dest && !(x.dataset.vd === 'dinheiro' && r.dest === 'troca' && r.nt < r.v && f.sobra?.value === 'dinheiro'); }); const dif = r2(r.nt - r.v);
    $('[data-vd-res]', d).innerHTML = `Valor devolvido: <b>${brl(r.v)}</b>${r.dest === 'troca' && r.novos.length ? `. Leva ${brl(r.nt)}: ${dif > 0 ? `cliente paga <b>${brl(dif)}</b>` : dif < 0 ? `sobra <b>${brl(-dif)}</b>` : 'fica elas por elas'}` : ''}. Se ainda falta pagar parte desta venda, o valor abate primeiro dessa parte.`; };
    f.addEventListener('input', mostra); f.addEventListener('change', mostra); mostra(); },
  async envia(d, f) {
    const r = conta(f), itens = L.map((i, n) => ({ id: i.id, qtd: Math.min(num(d['q' + n]), i.resta), defeito: !!d['d' + n] })).filter((x) => x.qtd > 0); if (!itens.length) throw new Error('Diga quanto de cada item voltou.');
    if (r.dest === 'troca' && !r.novos.length) throw new Error('Escolha o que o cliente leva no lugar (nome ou código igual ao cadastro).');
    const dif = r2(r.nt - r.v), x = await S.api.rpc('trocar', { p_pedido: p.id, p: { itens, destino: r.dest, motivo: d.motivo, forma: r.dest === 'troca' ? (d.sobra === 'dinheiro' ? d.forma || 'pix' : '') : d.forma, sobra: d.sobra || '', novos: r.novos, pagamentos: r.dest === 'troca' && dif > 0 ? [{ valor: dif, forma: d.fd }] : [] } });
    esqueceCliente(cli); await carregar('pedidos', 'saldos', 'lancamentos'); toast(`Troca registrada: ${brl(x.valor)}${Number(x.credito) ? `, ${brl(x.credito)} em crédito` : ''}${Number(x.dinheiro) ? `, devolver ${brl(x.dinheiro)}` : ''}`); depois?.(x);
  } });
}
// achar a venda pelo número para trocar
export function trocarPorNumero(depois) {
  janela({ titulo: 'Registrar troca ou devolução', botao: 'Continuar', corpo: '<label>Número da venda (está no recibo)<input name="n" inputmode="numeric" required autofocus></label>', async envia(d) {
    const n = parseInt(d.n, 10); if (!(n > 0)) throw new Error('Digite o número da venda.'); const p = S.D.pedidos.find((x) => x.numero === n) || (await S.api.listar('pedidos', { eq: { numero: n } }))[0]; if (!p) throw new Error(`Não achei a venda ${n}.`); setTimeout(() => trocar(p.id, depois).catch((e) => toast(e.message, 'erro')), 0);
  } });
}
// escolher uma das vendas do cliente
export async function trocarDoCliente(cli, depois) {
  const l = (await S.api.listar('pedidos', { eq: { cliente_id: cli, etapa: 'concluido' }, ordem: [['concluido_em', 'desc']], limite: 60 }));
  if (!l.length) throw new Error('Este cliente ainda não tem venda entregue.');
  janela({ titulo: 'Qual venda volta?', botao: 'Continuar', corpo: `<label>Venda<select name="p">${l.map((p) => `<option value="${p.id}">${p.numero}, ${esc(p.titulo)}, ${dataBR(p.concluido_em)}, ${brl(p.total)}</option>`).join('')}</select></label>`, envia(d) { setTimeout(() => trocar(d.p, depois).catch((e) => toast(e.message, 'erro')), 0); } });
}

const T = { de: maisDias(hoje(), -30), ate: hoje(), texto: '', r: null, erro: '' };
const lerTrocas = async () => { try { T.r = await S.api.rpc('trocas_lista', { p_espaco: S.espaco, p_de: T.de, p_ate: T.ate, p_texto: T.texto }); T.erro = ''; } catch (e) { T.erro = e.message; } desenhar(true); };
const DEST = { credito: 'Crédito', dinheiro: 'Dinheiro de volta', troca: 'Troca' };
const trocas = {
  entra() { T.r = null; if (pode('receber')) lerTrocas(); },
  render() {
    if (!pode('receber')) return semCargo('Trocas e devoluções'); const r = T.r, s = r?.soma;
    return `<header class="cab"><h1>Trocas e devoluções</h1><div class="cab-dir">${r?.linhas.length ? mais([['imp', 'Imprimir', 'imprimir'], ['csv', 'Baixar planilha', 'baixar']]) : ''}${pode('vender') && S.ctx.grava ? `<button class="bt bt-pri" data-a="nova">${ico('repete')}Registrar troca</button>` : ''}</div></header>
    ${s ? `<div class="tres-n"><div><b>${brl(r.vendido)}</b><span>vendido no período</span></div><div><b class="${Number(s.valor) ? 'deve' : ''}">${brl(s.valor)}</b><span>devolvido (${plural(s.trocas, 'troca', 'trocas')})</span></div><div><b>${brl(r2(Number(r.vendido) - Number(s.valor)))}</b><span>vendido menos devolvido</span></div><div><b>${brl(r.credito_total)}</b><span>crédito de clientes para usar</span></div></div>` : ''}
    <div class="filtros"><label class="so-leitor" for="vt1">Buscar</label><input id="vt1" data-filtro type="search" placeholder="Número da venda ou cliente" value="${esc(T.texto)}"><label>De<input type="date" data-t="de" value="${T.de}"></label><label>Até<input type="date" data-t="ate" value="${T.ate}"></label></div>
    ${T.erro ? `<p class="vazio tarde">${esc(T.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab"><thead><tr><th>Quando</th><th>Venda</th><th>Cliente</th><th>O que voltou</th><th>Destino</th><th class="d">Valor</th></tr></thead><tbody>${r.linhas.map((x) => `<tr><td>${dataCurta(x.criado)}<small>${horaBR(x.criado)}</small></td><td><a href="#/pedido/${x.pedido_id}">${x.numero}</a>${x.novo_numero ? `<small>levou na ${x.novo_numero}</small>` : ''}</td><td data-l="Cliente">${x.cliente_id ? `<a href="#/cliente/${x.cliente_id}">${esc(x.cliente)}</a>` : 'Sem cliente'}</td><td>${(x.itens || []).map((i) => `${qtdBR(i.qtd)} ${esc(i.descricao)}${i.defeito ? ' <span class="etq e-cancelado">defeito</span>' : ''}`).join('<br>')}${x.motivo ? `<small>${esc(x.motivo)}</small>` : ''}</td><td data-l="Destino">${DEST[x.destino]}${Number(x.abatido) ? `<small>${brl(x.abatido)} abatido do fiado</small>` : ''}${Number(x.dinheiro) ? `<small>${brl(x.dinheiro)} ${FORMAS[x.forma] || ''}</small>` : ''}${Number(x.credito) ? `<small>${brl(x.credito)} em crédito</small>` : ''}</td><td class="d" data-l="Valor">${brl(x.valor)}</td></tr>`).join('') || `<tr><td colspan="6" class="nada">Nenhuma troca nesse período. Para registrar, use o botão acima ou o botão Troca nas vendas de hoje.</td></tr>`}</tbody></table></div>`}`;
  },
  digita(t) { if (t.matches('[data-filtro]')) { T.texto = t.value; clearTimeout(T.tm); T.tm = setTimeout(lerTrocas, 350); } },
  muda(t) { if (t.dataset.t) { T[t.dataset.t] = t.value; lerTrocas(); } },
  acoes: {
    nova: () => trocarPorNumero(lerTrocas),
    imp() { const r = T.r; folhaP('Trocas e devoluções', `${dataBR(T.de)} a ${dataBR(T.ate)}`, `${tabelaP([['Data'], ['Venda'], ['Cliente'], ['Itens'], ['Destino'], ['Valor', 1]], r.linhas.map((x) => [dataBR(x.criado), x.numero, esc(x.cliente || ''), (x.itens || []).map((i) => `${qtdBR(i.qtd)} ${esc(i.descricao)}`).join(', '), DEST[x.destino], brl(x.valor)]))}<dl><div><dt>Vendido</dt><dd>${brl(r.vendido)}</dd></div><div><dt>Devolvido</dt><dd>${brl(r.soma.valor)}</dd></div><div class="tot"><dt>Líquido</dt><dd>${brl(Number(r.vendido) - Number(r.soma.valor))}</dd></div></dl>`); },
    csv() { baixarCSV('trocas-e-devolucoes.csv', T.r.linhas.flatMap((x) => (x.itens || []).map((i) => ({ data: dataBR(x.criado), venda: x.numero, cliente: x.cliente || '', item: i.descricao, quantidade: i.qtd, valor_item: i.valor, defeito: i.defeito ? 'sim' : '', destino: DEST[x.destino], valor_total: x.valor, abatido: x.abatido, dinheiro: x.dinheiro, credito: x.credito, motivo: x.motivo || '' })))); },
  },
};

// ================================================================ R53 tela de crédito e fiado
const F = { texto: '', qual: 'todos', r: null, mais: [], erro: '' };
const lerFiado = async (pular = 0) => { try { const r = await S.api.rpc('fiado_lista', { p_espaco: S.espaco, p_texto: F.texto, p_qual: F.qual, p_pular: pular }); if (pular) F.r.linhas.push(...r.linhas); else F.r = r; F.tem = r.linhas.length > 100; if (F.tem) F.r.linhas.pop(); F.erro = ''; } catch (e) { F.erro = e.message; } desenhar(true); };
const REGRA = { livre: 'Vende a prazo sem conferir', avisa: 'Avisa e deixa anotado', bloqueia: 'Trava para a equipe (gerente libera)' };
const fiado = {
  entra() { F.r = null; if (verTudo()) lerFiado(); },
  render() {
    if (!verTudo()) return semCargo('Crédito e fiado'); const r = F.r, s = r?.soma, adm = pode('admin') && S.ctx.grava;
    return `<header class="cab"><h1>Crédito e fiado</h1>${r?.linhas.length ? `<div class="cab-dir">${mais([['csv', 'Baixar planilha', 'baixar']])}</div>` : ''}</header>
    ${s ? `<div class="tres-n"><div><b>${brl(s.aberto)}</b><span>a receber a prazo</span></div><div><b class="${Number(s.vencido) ? 'deve' : ''}">${brl(s.vencido)}</b><span>vencido</span></div><div><b class="${s.passou ? 'deve' : ''}">${s.passou}</b><span>${s.passou === 1 ? 'cliente passou' : 'clientes passaram'} do limite</span></div><div><b>${brl(s.credito)}</b><span>crédito de clientes para usar</span></div></div>` : ''}
    <section class="bloco-p vd-regra"><h2>Quando o cliente passou do limite ou tem conta vencida</h2>${adm ? `<div class="troca" role="group" aria-label="Regra do fiado">${Object.entries(REGRA).map(([k, n]) => `<button data-a="regra" data-v="${k}" aria-pressed="${(r?.regra || S.cfg.fiado || 'avisa') === k}">${n}</button>`).join('')}</div>` : `<p>${REGRA[r?.regra || 'avisa']}.</p>`}<p class="dica">Vale para venda a prazo na venda rápida e nos pedidos. Venda à vista não gasta limite.</p></section>
    <div class="filtros"><label class="so-leitor" for="vf1">Buscar cliente</label><input id="vf1" data-filtro type="search" placeholder="Nome, telefone ou documento" value="${esc(F.texto)}"><div class="troca" role="group" aria-label="Mostrar">${[['todos', 'Todos'], ['vencidos', 'Com vencido'], ['passou', 'Passou do limite'], ['limite', 'Com limite'], ['credito', 'Com crédito']].map(([k, n]) => `<button data-a="qual" data-v="${k}" aria-pressed="${F.qual === k}">${n}</button>`).join('')}</div></div>
    ${F.erro ? `<p class="vazio tarde">${esc(F.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab"><thead><tr><th>Cliente</th><th class="d">Limite</th><th class="d">Deve a prazo</th><th>Vencido</th><th class="d">Pode comprar a prazo</th><th class="d">Crédito</th><th></th></tr></thead><tbody>${r.linhas.map((x) => `<tr><td><a href="#/cliente/${x.id}">${esc(x.nome)}</a>${x.telefone ? `<small>${esc(x.telefone)}</small>` : ''}</td><td class="d" data-l="Limite">${x.limite == null ? '<span class="nada">sem limite</span>' : brl(x.limite)}</td><td class="d ${x.limite != null && Number(x.aberto) > Number(x.limite) ? 'deve' : ''}" data-l="Deve a prazo">${brl(x.aberto)}</td><td class="${x.desde ? 'deve' : ''}" data-l="Vencido">${x.desde ? `${brl(x.vencido)}<small>desde ${dataBR(x.desde)}</small>` : '—'}</td><td class="d" data-l="Pode comprar a prazo">${x.pode == null ? '—' : brl(x.pode)}</td><td class="d" data-l="Crédito">${Number(x.credito) ? `<b class="vd-ok">${brl(x.credito)}</b>` : '—'}</td><td class="ac">${pode('gestao') && S.ctx.grava ? `<button class="link" data-a="cond" data-id="${x.id}">Mudar limite</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="7" class="nada">${F.texto || F.qual !== 'todos' ? 'Nada com esse filtro.' : 'Ninguém deve a prazo nem tem crédito. O limite de cada cliente fica na ficha dele.'}</td></tr>`}</tbody></table></div>${F.tem ? '<button class="bt" data-a="maisF">Mostrar mais clientes</button>' : ''}`}`;
  },
  digita(t) { if (t.matches('[data-filtro]')) { F.texto = t.value; clearTimeout(F.tm); F.tm = setTimeout(() => lerFiado(), 350); } },
  acoes: {
    qual(b) { F.qual = b.dataset.v; lerFiado(); }, maisF: () => lerFiado(F.r.linhas.length),
    cond: (b) => mudarCondicoes(b.dataset.id, () => lerFiado()),
    async regra(b) { await S.api.alterar('config', S.espaco, { fiado: b.dataset.v }); S.cfg.fiado = b.dataset.v; esqueceCliente(); toast('Regra do fiado salva'); lerFiado(); },
    csv() { baixarCSV('credito-e-fiado.csv', F.r.linhas.map((x) => ({ cliente: x.nome, telefone: x.telefone || '', limite: x.limite ?? '', deve_a_prazo: x.aberto, vencido: x.vencido, vencido_desde: dataBR(x.desde), pode_comprar_a_prazo: x.pode ?? '', credito: x.credito }))); },
  },
};

// ================================================================ R54 tela de tabelas de preço
const TP = { sel: null, texto: '', ver: 'todos', max: 150, custo: null };
const tabela = (id) => (P.tabs || []).find((t) => t.id === id);
async function abreTabelas() { await tabelas(); if (!TP.sel || !tabela(TP.sel)) TP.sel = (P.tabs.find((t) => !t.padrao) || P.tabs[0])?.id || null; if (TP.sel) await linhasDe(TP.sel); if (TP.custo === null && (pode('financeiro') || pode('estoque'))) TP.custo = Object.fromEntries((await S.api.rpc('custos', { p_espaco: S.espaco }).catch(() => [])).map((x) => [x.id, Number(x.custo)])); desenhar(true); }
const recarrega = async () => { const s = TP.sel; esquecePrecos(); TP.sel = s; await abreTabelas(); };
const margem = (p, c) => (p > 0 && c != null ? Math.round(((p - c) / p) * 100) : null);
function editarTabela(t) {
  janela({ titulo: t ? `Mudar a tabela ${t.nome}` : 'Nova tabela de preço', botao: 'Salvar tabela', corpo: `<label>Nome<input name="n" required maxlength="60" value="${esc(t?.nome || '')}" placeholder="Ex.: Revenda, Atacado, Funcionários"></label>${t?.padrao ? '' : `<label>Vale sozinha para o grupo de clientes<input name="g" maxlength="40" list="vd-gr" value="${esc(t?.grupo || '')}" placeholder="Opcional"><datalist id="vd-gr">${[...new Set(S.D.clientes.map((c) => c.grupo).filter(Boolean))].map((g) => `<option>${esc(g)}</option>`).join('')}</datalist></label><p class="dica">Cliente desse grupo já sai com o preço da tabela. Também dá para escolher a tabela na ficha de um cliente.</p>`}`,
    async envia(d) { const id = await S.api.rpc('salvar_tabela', { p_espaco: S.espaco, p: { id: t?.id || '', nome: d.n, grupo: d.g || '' } }); TP.sel = id; await recarrega(); toast('Tabela salva'); } });
}
function editarPreco(it) {
  const t = tabela(TP.sel), l = P.linhas[TP.sel]?.get(it.id) || [], fx = [...l, ...Array(Math.max(0, 4 - l.length)).fill(null)].slice(0, 6);
  janela({ titulo: `${it.nome}: ${t.padrao ? 'preço por quantidade' : `preço na tabela ${t.nome}`}`, botao: 'Salvar preço', corpo: `<p class="dica">Preço do balcão: ${brl(it.preco)}${TP.custo?.[it.id] != null ? `. Custo: ${brl(TP.custo[it.id])}` : ''}.${t.padrao ? ' Vale para todos os clientes a partir da quantidade.' : ' Deixe a quantidade 1 para o preço normal da tabela e use as outras linhas para quantidade.'}</p>
    <div class="vd-fx">${fx.map((x, k) => `<div class="dois"><label>A partir de<input name="a${k}" inputmode="decimal" value="${x ? campoNum(x.a) : !k && !t.padrao ? '1' : ''}" placeholder="${t.padrao ? 'Ex.: 10' : ''}"></label><label>Preço de cada<input name="p${k}" inputmode="decimal" value="${x ? campoNum(x.p) : ''}"></label></div>`).join('')}</div><p class="dica">Apague os campos para tirar o preço desta tabela.</p>`,
    async envia(d) { const f = fx.map((_, k) => ({ a_partir: num(d['a' + k]), preco: d['p' + k].trim() === '' ? null : num(d['p' + k]) })).filter((x) => x.a_partir > 0 && x.preco != null); await S.api.rpc('definir_precos', { p_tabela: TP.sel, p_item: it.id, p_faixas: f }); await recarrega(); toast('Preço salvo'); } });
}
const precos = {
  entra() { TP.max = 150; abreTabelas().catch((e) => toast(e.message, 'erro')); },
  render() {
    const ed = pode('estoque') && S.ctx.grava, ts = P.tabs; if (!ts) return '<header class="cab"><h1>Tabelas de preço</h1></header><p class="nada">Buscando…</p>';
    const t = tabela(TP.sel), m = (t && P.linhas[t.id]) || new Map(), base = S.D.itens.filter((i) => i.ativo), sem0 = base.filter((i) => !(Number(i.preco) > 0));
    const l = base.filter((i) => (!TP.texto || acha(TP.texto, i.nome, i.codigo, i.categoria)) && (TP.ver === 'semtab' ? !m.has(i.id) : TP.ver === 'zero' ? !(Number(i.preco) > 0) : TP.ver === 'comtab' ? m.has(i.id) : true)).sort((a, b) => a.nome.localeCompare(b.nome));
    const vc = TP.custo && Object.keys(TP.custo).length;
    return `<header class="cab"><h1>Tabelas de preço</h1>${ed ? `<div class="cab-dir">${t ? mais([!t.padrao && ['copia', 'Preencher com o preço do balcão', 'repete'], ['renomeia', 'Mudar nome e grupo', 'ajustes'], ['imp', 'Imprimir a tabela', 'imprimir'], ['csv', 'Baixar planilha', 'baixar'], ['apaga', 'Apagar esta tabela', 'x']]) : ''}${padrao() ? '' : '<button class="bt" data-a="padrao">Preço por quantidade</button>'}<button class="bt bt-pri" data-a="nova">${ico('mais')}Nova tabela</button></div>` : ''}</header>
    ${ts.length ? `<div class="troca vd-tabs" role="group" aria-label="Tabela">${ts.map((x) => `<button data-a="sel" data-v="${x.id}" aria-pressed="${x.id === TP.sel}">${x.padrao ? 'Todos os clientes: por quantidade' : esc(x.nome)}${x.grupo ? ` <small>grupo ${esc(x.grupo)}</small>` : ''}</button>`).join('')}</div>` : `<div class="vazio"><p>Crie uma tabela para cada tipo de cliente (revenda, atacado, funcionário) e o preço certo entra sozinho na venda rápida e no pedido. A tabela “por quantidade” vale para todos: “a partir de 10 unidades sai R$ X”.</p>${ed ? '<div class="pilha"><button class="bt bt-pri" data-a="nova">Criar a primeira tabela</button><button class="bt" data-a="padrao">Criar preço por quantidade</button></div>' : ''}</div>`}
    ${sem0.length ? `<p class="dica tarde">${plural(sem0.length, 'produto está', 'produtos estão')} sem preço no cadastro. <button class="link" data-a="ver" data-v="zero">Ver quais</button></p>` : ''}
    ${t ? `<div class="filtros"><label class="so-leitor" for="vp1">Buscar</label><input id="vp1" data-filtro type="search" placeholder="Produto, código ou categoria" value="${esc(TP.texto)}"><div class="troca" role="group" aria-label="Mostrar">${[['todos', 'Todos'], ['comtab', 'Com preço nesta tabela'], ['semtab', 'Sem preço nesta tabela'], ['zero', 'Sem preço no cadastro']].map(([k, n]) => `<button data-a="ver" data-v="${k}" aria-pressed="${TP.ver === k}">${n}</button>`).join('')}</div></div>
    <p class="dica">${t.padrao ? 'Preço por quantidade para todos os clientes. Na venda, vale o menor entre este e o da tabela do cliente.' : `${plural(m.size, 'produto tem', 'produtos têm')} preço nesta tabela. Os outros saem pelo preço do balcão.`}</p>
    <div class="rola"><table class="tab"><thead><tr><th>Produto</th>${vc ? '<th class="d">Custo</th>' : ''}<th class="d">Balcão</th><th class="d">${t.padrao ? 'Por quantidade' : esc(t.nome)}</th>${vc ? '<th class="d">Margem</th>' : ''}<th></th></tr></thead><tbody>${l.slice(0, TP.max).map((i) => { const f = m.get(i.id) || [], c = TP.custo?.[i.id], p1 = f[0]?.p, mg = margem(p1 ?? Number(i.preco), c);
      return `<tr><td>${esc(i.nome)}${i.codigo ? `<small>${esc(i.codigo)}</small>` : ''}</td>${vc ? `<td class="d" data-l="Custo">${c != null ? brl(c) : '—'}</td>` : ''}<td class="d ${Number(i.preco) > 0 ? '' : 'deve'}" data-l="Balcão">${Number(i.preco) > 0 ? brl(i.preco) : 'sem preço'}</td><td class="d" data-l="${esc(t.padrao ? 'Por quantidade' : t.nome)}">${f.length ? f.map((x) => `${x.a > 1 ? `<small>${qtdBR(x.a)}+</small> ` : ''}${brl(x.p)}`).join('<br>') : '<span class="nada">—</span>'}</td>${vc ? `<td class="d ${mg != null && mg < 10 ? 'deve' : ''}" data-l="Margem">${mg == null ? '—' : `${mg}%`}</td>` : ''}<td class="ac">${ed ? `<button class="link" data-a="preco" data-id="${i.id}">${f.length ? 'Mudar' : 'Pôr preço'}</button>` : ''}</td></tr>`; }).join('') || `<tr><td colspan="6" class="nada">${TP.ver === 'semtab' ? 'Todos os produtos têm preço nesta tabela.' : 'Nada com esse filtro.'}</td></tr>`}</tbody></table></div>${l.length > TP.max ? `<button class="bt" data-a="maisP">Mostrar mais ${Math.min(150, l.length - TP.max)} de ${l.length - TP.max}</button>` : ''}` : ''}`;
  },
  digita(t) { if (t.matches('[data-filtro]')) { TP.texto = t.value; TP.max = 150; return filtrando(); } },
  acoes: {
    sel(b) { TP.sel = b.dataset.v; linhasDe(TP.sel).then(() => desenhar(true)); }, ver(b) { TP.ver = b.dataset.v; TP.max = 150; desenhar(true); }, maisP() { TP.max += 150; desenhar(true); },
    nova: () => editarTabela(null), renomeia: () => editarTabela(tabela(TP.sel)), preco: (b) => editarPreco(por('itens', b.dataset.id)),
    async padrao() { TP.sel = await S.api.rpc('tabela_padrao', { p_espaco: S.espaco }); await recarrega(); toast('Agora ponha o preço por quantidade nos produtos'); },
    copia() { const t = tabela(TP.sel); janela({ titulo: `Preencher ${t.nome}`, botao: 'Preencher', corpo: '<label>Preço do balcão mais ou menos<span class="vd-pct"><input name="p" inputmode="decimal" value="-10" required>%</span></label><p class="dica">Ex.: −10 dá 10% abaixo do balcão; 15 dá 15% acima.</p><label class="vd-chk"><input type="checkbox" name="todos">Trocar também os preços que já estão na tabela</label>', async envia(d) { const n = await S.api.rpc('copiar_precos', { p_tabela: t.id, p_pct: num(d.p), p_so_faltando: !d.todos }); await recarrega(); toast(`${plural(n, 'preço preenchido', 'preços preenchidos')}`); } }); },
    async apaga() { const t = tabela(TP.sel); if (!(await confirma(`Apagar a tabela ${t.nome}?`, 'Os clientes dela voltam ao preço do balcão. As vendas já feitas não mudam.', 'Apagar tabela'))) return; await S.api.rpc('apagar_tabela', { p_tabela: t.id }); TP.sel = null; await recarrega(); toast('Tabela apagada'); },
    imp() { const t = tabela(TP.sel), m = P.linhas[t.id]; folhaP('Tabela de preço', t.padrao ? 'Por quantidade' : t.nome, tabelaP([['Produto'], ['Código'], ['Balcão', 1], [t.padrao ? 'Por quantidade' : 'Nesta tabela', 1]], S.D.itens.filter((i) => i.ativo && m.has(i.id)).sort((a, b) => a.nome.localeCompare(b.nome)).map((i) => [esc(i.nome), esc(i.codigo || ''), brl(i.preco), m.get(i.id).map((x) => `${x.a > 1 ? `${qtdBR(x.a)}+ ` : ''}${brl(x.p)}`).join(' · ')]))); },
    csv() { const t = tabela(TP.sel), m = P.linhas[t.id]; baixarCSV(`tabela-${t.nome}.csv`, S.D.itens.filter((i) => i.ativo).flatMap((i) => (m.get(i.id) || [{ a: '', p: '' }]).map((x) => ({ produto: i.nome, codigo: i.codigo || '', balcao: i.preco, a_partir_de: x.a, preco_tabela: x.p, ...(TP.custo ? { custo: TP.custo[i.id] ?? '' } : {}) })))); },
  },
};

// ================================================================ R56 comandas (pré-venda)
const K = { l: null, E: null, erro: '' };
const lerComandas = async () => { try { K.l = await S.api.rpc('comandas_abertas', { p_espaco: S.espaco, p_unidade: S.unidade }); K.erro = ''; } catch (e) { K.erro = e.message; } desenhar(true); };
const totK = () => r2(K.E.itens.reduce((a, i) => a + r2(i.qtd * i.preco), 0));
const idade = (d) => { const m = Math.round((Date.now() - new Date(d)) / 60000); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : plural(Math.floor(m / 1440), 'dia', 'dias'); };
async function novaK(c) { await preparaPrecos(c?.cliente_id); K.E = c ? { id: c.id, numero: c.numero, cliente: c.cliente_id, vendedor: c.vendedor, obs: c.obs || '', itens: c.itens.map((i) => ({ ...i, qtd: Number(i.qtd), preco: Number(i.preco), auto: false })) } : { cliente: null, vendedor: S.ctx.eu, obs: '', itens: [] }; desenhar(true); document.querySelector('#tela')?.scrollIntoView(); }
const ehMesa = () => S.perfil?.ramo === 'alimentacao', nomeK = (c) => (ehMesa() && c.obs ? c.obs : `Comanda ${n4(c.numero)}`);
function imprimeK(c) { if (ehMesa()) return folhaP('Pedido', nomeK(c), `<p class="vd-num">${esc(nomeK(c))}</p><p>${horaBR(new Date())}, ${esc(nomePessoa(c.vendedor))}</p>${tabelaP([['Item'], ['Qtd.', 1], ['Total', 1]], c.itens.map((i) => [esc(i.descricao), qtdBR(i.qtd), brl(i.qtd * i.preco)]))}<dl><div class="tot"><dt>Total até agora</dt><dd>${brl(c.total)}</dd></div></dl>`); folhaP('Comanda', n4(c.numero), `<p class="vd-num">${n4(c.numero)}</p><p>${c.cliente_id ? esc(nomeC(c.cliente_id)) : 'Sem cliente'} · ${esc(nomePessoa(c.vendedor))} · ${dataBR(c.criado)} ${horaBR(c.criado)}</p>${tabelaP([['Item'], ['Qtd.', 1], ['Preço', 1], ['Total', 1]], c.itens.map((i) => [esc(i.descricao), qtdBR(i.qtd), brl(i.preco), brl(i.qtd * i.preco)]))}<dl><div class="tot"><dt>Total</dt><dd>${brl(c.total)}</dd></div></dl><p>Leve este número ao caixa.${c.obs ? ` ${esc(c.obs)}` : ''}</p>`); }
// restaurante e lanchonete: a comanda é a mesa. Tocar no item soma um; salvar deixa a mesa aberta até cobrar
const cardapio = () => S.D.itens.filter((i) => i.ativo && i.tipo === 'produto' && Number(i.preco) > 0).sort((a, b) => Number(a.preco) - Number(b.preco)).slice(0, 24);
const telaMesa = (E) => `<header class="cab"><div><button class="volta link" data-a="fecha">${ico('voltar')}Mesas</button><h1>${E.id ? esc(E.obs || `Comanda ${n4(E.numero)}`) : 'Abrir uma mesa'}</h1></div></header><form class="talao" data-f="comanda" novalidate>
  <label>Mesa ou nome<input data-k="obs" maxlength="40" value="${esc(E.obs)}" placeholder="4, Balcão, Ana" autocomplete="off"></label>
  ${E.itens.length ? `<ul class="mk-l">${E.itens.map((i, n) => `<li><span><b>${esc(i.descricao)}</b><small>${brl(i.preco)}</small></span><span class="mk-q"><button type="button" class="bt" data-a="menosK" data-n="${n}" aria-label="Tirar um ${esc(i.descricao)}">−</button><b>${qtdBR(i.qtd)}</b><button type="button" class="bt" data-a="maisK" data-n="${n}" aria-label="Pôr mais um ${esc(i.descricao)}">+</button></span><b>${brl(i.qtd * i.preco)}</b></li>`).join('')}</ul><dl class="conta"><div class="tot"><dt>Total</dt><dd data-ktot>${brl(totK())}</dd></div></dl>` : ''}
  <h2>Toque para pôr na mesa</h2><div class="mk-g">${cardapio().map((i) => `<button type="button" data-a="poe" data-id="${i.id}"><b>${esc(i.nome)}</b><span>${brl(i.preco)}</span></button>`).join('') || '<p class="nada">Cadastre o cardápio primeiro. <a href="#/itens">Abrir o cardápio</a></p>'}</div>
  <div data-busca="item" class="add"><label class="so-leitor" for="ki">Procurar no cardápio</label>${ico('busca')}<input id="ki" autocomplete="off" placeholder="Procurar no cardápio"><ul hidden></ul></div>
  <footer><button class="bt bt-pri" type="submit">${E.id ? 'Salvar a mesa' : 'Abrir a mesa'}</button><button class="link" type="button" data-a="fecha">Voltar sem salvar</button></footer></form>`;
// cozinha: o que falta sair, do pedido mais antigo para o mais novo. A marca de pronto fica neste aparelho; a lista se renova sozinha a cada 15 segundos
const chaveC = (c, i) => `${c.id}|${i.item_id || i.descricao}`, sairam = () => { try { return JSON.parse(localStorage.getItem(`anshar-cozinha:${S.espaco}`) || '{}'); } catch { return {}; } };
const faltaSair = (c, s = sairam()) => c.itens.map((i) => ({ ...i, k: chaveC(c, i), falta: r2(Number(i.qtd) - Number(s[chaveC(c, i)] || 0)) })).filter((i) => i.falta > 0);
let ritmoC = null; const ritmo = () => { if (ritmoC) return; ritmoC = setInterval(() => { if (!K.coz || !location.hash.startsWith('#/comandas')) { clearInterval(ritmoC); ritmoC = null; return; } if (!document.hidden) lerComandas(); }, 15000); };
const telaCozinha = (l) => { ritmo(); const s = sairam(), v = [...(l || [])].sort((a, b) => (a.criado < b.criado ? -1 : 1)).map((c) => ({ c, f: faltaSair(c, s) })).filter((x) => x.f.length);
  return `<header class="cab"><div><button class="volta link" data-a="cozinha">${ico('voltar')}Mesas</button><h1>Cozinha</h1><p>Toque no prato quando ele sair. A lista se renova sozinha.</p></div></header>${K.erro ? `<p class="vazio tarde">${esc(K.erro)}</p>` : !l ? '<p class="nada">Buscando…</p>' : v.length ? `<ul class="mk-m mk-c">${v.map(({ c, f }) => `<li><h2>${esc(c.obs || `Comanda ${n4(c.numero)}`)} <span>há ${idade(c.criado)}</span></h2>${f.map((i) => `<button type="button" data-a="saiu" data-k="${esc(i.k)}" data-q="${i.qtd}"><b>${qtdBR(i.falta)}</b> ${esc(i.descricao)}</button>`).join('')}</li>`).join('')}</ul>` : '<p class="vazio">Nada para fazer agora. O próximo pedido aparece aqui.</p>'}`; };
const telaMesas = (l, ab, tt) => `<header class="cab"><div><h1>Mesas</h1><p>${l ? `${plural(ab.length, 'mesa aberta', 'mesas abertas')}, ${brl(tt)} para receber` : ''}</p></div><div class="cab-dir"><button class="bt" data-a="cozinha">Ver a cozinha</button>${pode('vender') && S.ctx.grava ? `<button class="bt bt-pri" data-a="nova">${ico('mais')}Abrir uma mesa</button>` : ''}</div></header>
  ${K.erro ? `<p class="vazio tarde">${esc(K.erro)}</p>` : !l ? '<p class="nada">Buscando…</p>' : ab.length ? `<ul class="mk-m">${ab.map((c) => `<li><h2>${esc(c.obs || `Comanda ${n4(c.numero)}`)} <span>${brl(c.total)}</span></h2><p>${c.itens.map((i) => `${qtdBR(i.qtd)} ${esc(i.descricao)}`).join(', ')}</p><small>há ${idade(c.criado)}, ${esc(nomePessoa(c.vendedor))}</small><div>${pode('vender') && S.ctx.grava ? `<button class="bt" data-a="muda" data-id="${c.id}">Pôr mais</button>` : ''}${pode('receber') && S.ctx.grava ? `<a class="bt bt-pri" href="#/venda?comanda=${c.numero}">Cobrar</a>` : ''}<button class="link" data-a="imp" data-id="${c.id}">Imprimir</button>${pode('vender') && S.ctx.grava ? `<button class="link perigo" data-a="cancela" data-id="${c.id}">Cancelar</button>` : ''}</div></li>`).join('')}</ul>` : '<p class="vazio">Nenhuma mesa aberta. Abra a primeira e vá pondo os pedidos.</p>'}`;
const comandas = {
  get editando() { return !!K.E?.itens.length; },
  entra() { K.E = null; K.l = null; if (pode('vender') || pode('receber')) lerComandas(); },
  render() {
    if (!(pode('vender') || pode('receber'))) return semCargo('Comandas');
    if (K.E && ehMesa()) return telaMesa(K.E);
    if (K.E) { const E = K.E, c = por('clientes', E.cliente);
      return `<header class="cab"><div><button class="volta link" data-a="fecha">${ico('voltar')}Comandas</button><h1>${E.id ? `Comanda ${n4(E.numero)}` : 'Nova comanda'}</h1></div></header><form class="talao" data-f="comanda" novalidate>
      <div class="dois"><div class="campo"><span class="rot">Cliente</span>${c ? `<div class="escolhido">${esc(c.nome)}<button type="button" class="link" data-a="semCli">Trocar</button></div>` : '<div data-busca="cliente"><label class="so-leitor" for="kc">Cliente</label><input id="kc" autocomplete="off" placeholder="Opcional"><ul hidden></ul></div>'}</div>${S.ctx.equipe.length > 1 ? `<label>Vendedor<select data-k="vendedor">${S.ctx.equipe.filter((p) => p.cargo !== 'tecnico').map((p) => `<option value="${p.id}" ${p.id === E.vendedor ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>` : ''}</div>
      <div data-busca="item" class="add"><label class="so-leitor" for="ki">Adicionar item</label>${ico('mais')}<input id="ki" autocomplete="off" placeholder="Adicionar pelo nome ou código"><ul hidden></ul></div>
      ${E.itens.length ? `<div class="rola"><table class="itens"><thead><tr><th>Item</th><th class="d">Qtd.</th><th class="d">Preço</th><th class="d">Total</th><th></th></tr></thead><tbody>${E.itens.map((i, n) => `<tr><td>${esc(i.descricao)}${i.tab ? `<small>${esc(i.tab)}</small>` : ''}</td><td class="d" data-l="Qtd."><input class="curto" data-kn="${n}" data-kc="qtd" inputmode="decimal" aria-label="Quantidade" value="${campoNum(i.qtd)}"></td><td class="d" data-l="Preço"><input class="medio" data-kn="${n}" data-kc="preco" inputmode="decimal" aria-label="Preço" value="${campoNum(i.preco)}"></td><td class="d" data-kt="${n}" data-l="Total">${brl(i.qtd * i.preco)}</td><td><button type="button" class="bt-ico" data-a="tira" data-n="${n}" aria-label="Tirar">${ico('x')}</button></td></tr>`).join('')}</tbody></table></div><dl class="conta"><div class="tot"><dt>Total</dt><dd data-ktot>${brl(totK())}</dd></div></dl>` : '<p class="nada">Ponha os itens que o cliente vai levar. O caixa cobra pelo número.</p>'}
      <label>Observação<input data-k="obs" maxlength="200" value="${esc(E.obs)}"></label><footer><button class="bt bt-pri" type="submit">${E.id ? 'Salvar comanda' : 'Gerar número da comanda'}</button><button class="link" type="button" data-a="fecha">Voltar sem salvar</button></footer></form>`; }
    const l = K.l, ab = l || [], tt = r2(ab.reduce((a, c) => a + Number(c.total), 0)); if (ehMesa()) return K.coz ? telaCozinha(l) : telaMesas(l, ab, tt);
    return `<header class="cab"><h1>Comandas</h1><div class="cab-dir">${pode('receber') ? '<a class="bt" href="#/venda?comanda=">Cobrar pelo número</a>' : ''}${pode('vender') && S.ctx.grava ? `<button class="bt bt-pri" data-a="nova">${ico('mais')}Nova comanda</button>` : ''}</div></header>
    <p class="dica">O vendedor monta a venda e entrega o número. No caixa, a Venda rápida abre a comanda pelo número e cobra com o preço de agora: se o preço mudou, ela avisa.</p>
    ${l ? `<div class="tres-n"><div><b>${ab.length}</b><span>${ab.length === 1 ? 'comanda esperando' : 'comandas esperando'} o caixa</span></div><div><b>${brl(tt)}</b><span>em comandas abertas</span></div><div><b class="${ab.some((c) => Date.now() - new Date(c.criado) > 864e5) ? 'deve' : ''}">${ab.filter((c) => Date.now() - new Date(c.criado) > 864e5).length}</b><span>abertas há mais de um dia</span></div></div>` : ''}
    ${K.erro ? `<p class="vazio tarde">${esc(K.erro)}</p>` : !l ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab"><thead><tr><th>Nº</th><th>Cliente</th><th>Vendedor</th><th>Itens</th><th>Aberta há</th><th class="d">Total</th><th></th></tr></thead><tbody>${ab.map((c) => `<tr><td><b class="vd-num-p">${n4(c.numero)}</b></td><td data-l="Cliente">${c.cliente_id ? esc(nomeC(c.cliente_id)) : 'Sem cliente'}</td><td data-l="Vendedor">${esc(nomePessoa(c.vendedor))}</td><td>${c.itens.slice(0, 2).map((i) => `${qtdBR(i.qtd)} ${esc(i.descricao)}`).join('<br>')}${c.itens.length > 2 ? `<small>e mais ${c.itens.length - 2}</small>` : ''}</td><td data-l="Aberta há">${idade(c.criado)}</td><td class="d" data-l="Total">${brl(c.total)}</td><td class="ac">${pode('receber') && S.ctx.grava ? `<a class="bt bt-mini" href="#/venda?comanda=${c.numero}">Cobrar</a>` : ''}${pode('vender') && S.ctx.grava ? `<button class="link" data-a="muda" data-id="${c.id}">Mudar</button>` : ''}<button class="link" data-a="imp" data-id="${c.id}">Imprimir</button>${pode('vender') && S.ctx.grava ? `<button class="link perigo" data-a="cancela" data-id="${c.id}">Cancelar</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="nada">Nenhuma comanda esperando o caixa.</td></tr>'}</tbody></table></div>`}`;
  },
  buscas: {
    item: (t) => S.D.itens.filter((i) => i.ativo && (!t || acha(t, i.nome, i.codigo))).slice(0, 8).map((i) => ({ id: i.id, nome: i.nome, det: `${i.codigo ? `${i.codigo}, ` : ''}${brl(precoAuto(i.id, K.E?.cliente, 1)?.preco ?? i.preco)}` })),
    cliente: (t) => S.D.clientes.filter((c) => c.ativo && acha(t, c.nome, c.telefone)).slice(0, 6).map((c) => ({ id: c.id, nome: c.nome, det: c.telefone })),
  },
  escolhe: {
    item(id) { const j = K.E.itens.find((x) => x.item_id === id), i = por('itens', id); if (j) j.qtd += 1; else K.E.itens.push({ item_id: id, descricao: i.nome, qtd: 1, preco: Number(i.preco), auto: true }); reprecifica(K.E); desenhar(true); $('#ki')?.focus(); },
    async cliente(id) { K.E.cliente = id; await preparaPrecos(id); reprecifica(K.E); desenhar(true); },
  },
  digita(t) { if (t.dataset.k === 'obs') K.E.obs = t.value; else if (t.dataset.kc) { const i = K.E.itens[t.dataset.kn]; i[t.dataset.kc] = Math.max(0, num(t.value)); if (t.dataset.kc === 'preco') i.auto = false; else if (i.auto !== false) { const r = precoAuto(i.item_id, K.E.cliente, i.qtd); if (r) { i.preco = r.preco; const pi = $(`[data-kn="${t.dataset.kn}"][data-kc="preco"]`); if (pi) pi.value = campoNum(r.preco); } } $(`[data-kt="${t.dataset.kn}"]`).textContent = brl(i.qtd * i.preco); $('[data-ktot]').textContent = brl(totK()); } },
  muda(t) { if (t.dataset.k === 'vendedor') K.E.vendedor = t.value; },
  envia: { async comanda() { if (['ki', 'kc'].includes(document.activeElement?.id)) return; const E = K.E; if (ehMesa()) { E.obs = E.obs.trim(); if (!E.obs) throw new Error('Escreva o número da mesa ou o nome.'); if (/^\d{1,3}$/.test(E.obs)) E.obs = `Mesa ${E.obs}`; if (K.l?.some((x) => x.id !== E.id && x.obs === E.obs)) throw new Error(`${E.obs} já está aberta. Abra por ela para pôr mais itens.`); } if (!E.itens.length) throw new Error('Ponha pelo menos um item.'); if (E.itens.some((i) => !(i.qtd > 0))) throw new Error('Tem item com quantidade zerada.');
    const r = await S.api.rpc('salvar_comanda', { p_espaco: S.espaco, p: { id: E.id || '', unidade_id: S.unidade, cliente_id: E.cliente || '', vendedor: E.vendedor, obs: E.obs, itens: E.itens.map((i) => ({ item_id: i.item_id, descricao: i.descricao, qtd: i.qtd, preco: i.preco })) } }); K.E = null; await lerComandas(); if (ehMesa()) return void toast(`${E.obs}: ${brl(r.total)} até agora`);
    janela({ titulo: E.id ? 'Comanda salva' : 'Comanda criada', botao: '', corpo: `<p class="vd-num">${n4(r.numero)}</p><p>Total ${brl(r.total)}. Passe este número ao cliente: o caixa cobra por ele.</p><div class="pilha"><button type="button" class="bt" data-vd-imp>${ico('imprimir')}Imprimir comanda</button></div>`, aoAbrir(d) { $('[data-vd-imp]', d).onclick = () => { const c = K.l.find((x) => x.id === r.id); if (c) imprimeK(c); }; } }); } },
  acoes: {
    nova: () => novaK(null), cozinha() { K.coz = !K.coz; desenhar(true); if (K.coz) lerComandas(); }, saiu(b) { const s = sairam(), vivas = new Set((K.l || []).map((c) => c.id)); s[b.dataset.k] = Number(b.dataset.q); for (const k of Object.keys(s)) if (!vivas.has(k.split('|')[0])) delete s[k]; try { localStorage.setItem(`anshar-cozinha:${S.espaco}`, JSON.stringify(s)); } catch { /* sem armazenamento */ } desenhar(true); }, poe(b) { comandas.escolhe.item(b.dataset.id); }, menosK(b) { const i = K.E.itens[Number(b.dataset.n)]; i.qtd -= 1; if (!(i.qtd > 0)) K.E.itens.splice(Number(b.dataset.n), 1); desenhar(true); }, maisK(b) { K.E.itens[Number(b.dataset.n)].qtd += 1; desenhar(true); }, muda: (b) => novaK(K.l.find((x) => x.id === b.dataset.id)), fecha() { K.E = null; desenhar(); }, semCli() { K.E.cliente = null; reprecifica(K.E); desenhar(true); }, tira(b) { K.E.itens.splice(Number(b.dataset.n), 1); desenhar(true); },
    imp: (b) => imprimeK(K.l.find((x) => x.id === b.dataset.id)),
    cancela(b) { const c = K.l.find((x) => x.id === b.dataset.id); janela({ titulo: ehMesa() ? `Cancelar ${nomeK(c)}?` : `Cancelar a comanda ${n4(c.numero)}?`, botao: ehMesa() ? 'Cancelar' : 'Cancelar comanda', perigo: true, corpo: '<label>Motivo<input name="m" required maxlength="200" placeholder="Ex.: cliente desistiu"></label>', async envia(d) { await S.api.rpc('cancelar_comanda', { p_comanda: c.id, p_motivo: d.m }); await lerComandas(); toast('Comanda cancelada'); } }); },
  },
};
// para a venda rápida: abre a comanda pelo número e devolve os itens com o preço escolhido
export async function abrirComanda(numero) {
  const c = await S.api.rpc('abrir_comanda', { p_espaco: S.espaco, p_numero: numero }); if (c.cliente_id) await preparaPrecos(c.cliente_id);
  const mudou = c.itens.filter((i) => i.ativo && i.item_id && Number(i.agora) !== Number(i.preco)), fora = c.itens.filter((i) => !i.ativo);
  const monta = (agora) => ({ comanda: { id: c.id, numero: c.numero }, cliente: c.cliente_id, quem: c.vendedor, obs: c.obs || '', itens: c.itens.filter((i) => i.ativo).map((i) => ({ item_id: i.item_id, descricao: i.descricao, qtd: Number(i.qtd), preco: agora && i.item_id ? Number(i.agora) : Number(i.preco), auto: false })) });
  if (!mudou.length && !fora.length) return monta(true);
  return new Promise((ok) => { let v = null; const j = janela({ titulo: `Comanda ${n4(c.numero)}: o preço mudou`, botao: 'Continuar', corpo: `<p>Desde que a comanda foi feita (${dataBR(c.criado)} ${horaBR(c.criado)}):</p><ul class="curta">${mudou.map((i) => `<li><span><b>${esc(i.descricao)}</b><small>preço mudou de ${brl(i.preco)} para ${brl(i.agora)}</small></span></li>`).join('')}${fora.map((i) => `<li><span><b>${esc(i.descricao)}</b><small class="tarde">saiu do cadastro e fica fora da venda</small></span></li>`).join('')}</ul>${mudou.length ? '<fieldset class="vd-dest"><legend>Cobrar</legend><label><input type="radio" name="q" value="agora" checked>O preço de agora</label><label><input type="radio" name="q" value="antes">O preço da comanda</label></fieldset>' : ''}`, envia(d) { v = monta(d.q !== 'antes'); } }); j.d.addEventListener('close', () => ok(v)); });
}

// ================================================================ R58 vendas item por item
const COLV = [['data', 'Data'], ['numero', 'Venda'], ['cliente', 'Cliente'], ['vendedor', 'Vendedor'], ['produto', 'Produto'], ['qtd', 'Qtd.'], ['preco', 'Preço'], ['valor', 'Total'], ['devolvido', 'Devolvido'], ['situacao', 'Recebimento'], ['custo', 'Custo'], ['margem', 'Margem']];
const SIT = { pago: 'Pago', parcial: 'Pago em parte', receber: 'A receber', vencido: 'Vencido' }, SITC = { pago: 'pronto', parcial: 'fazendo', receber: 'fila', vencido: 'cancelado' };
const zeroVI = () => ({ de: maisDias(hoje(), -30), ate: hoje(), vendedor: '', cliente: '', situacao: '', produto: '' });
const VI = { f: zeroVI(), r: null, erro: '', cols: null, salvos: [], lendo: false };
const colsVI = () => VI.cols || (VI.cols = (() => { try { return JSON.parse(localStorage.getItem('anshar-vi-cols') || 'null'); } catch { return null; } })() || ['data', 'numero', 'cliente', 'vendedor', 'produto', 'qtd', 'valor', 'situacao', 'margem']);
const lerVI = async (pular = 0) => { VI.lendo = true; try { const r = await S.api.rpc('vendas_itens', { p_espaco: S.espaco, f: { ...VI.f, limite: 300, pular } }); if (pular) VI.r.linhas.push(...r.linhas); else VI.r = r; VI.erro = ''; } catch (e) { VI.erro = e.message; } VI.lendo = false; desenhar(true); };
const lerSalvos = async () => { VI.salvos = await S.api.listar('filtros_salvos', { eq: { tela: 'vendas-item', usuario: S.ctx.eu }, ordem: [['nome']] }).catch(() => []); desenhar(true); };
const celVI = (x, k) => ({ data: `${dataCurta(x.quando)}`, numero: `<a href="#/pedido/${x.pedido_id}">${x.numero}</a>`, cliente: x.cliente_id ? `<a href="#/cliente/${x.cliente_id}">${esc(x.cliente)}</a>` : '—', vendedor: esc(nomePessoa(x.vendedor)), produto: esc(x.descricao), qtd: qtdBR(x.qtd), preco: brl(x.preco), valor: brl(x.valor),
  devolvido: Number(x.devolvido) ? `<span class="deve">${brl(x.devolvido)}</span>` : '—', situacao: `<span class="etq e-${SITC[x.situacao]}">${SIT[x.situacao]}</span>${x.situacao === 'vencido' && x.venc ? `<small>desde ${dataBR(x.venc)}</small>` : ''}`, custo: x.custo != null ? brl(x.custo) : '—', margem: x.custo != null && Number(x.valor) > 0 ? `${Math.round(((Number(x.valor) - Number(x.custo)) / Number(x.valor)) * 100)}%` : '—' }[k]);
const textoVI = (x, k) => ({ data: dataBR(x.quando), numero: x.numero, cliente: x.cliente || '', vendedor: nomePessoa(x.vendedor), produto: x.descricao, qtd: x.qtd, preco: x.preco, valor: x.valor, devolvido: x.devolvido, situacao: SIT[x.situacao], custo: x.custo ?? '', margem: x.custo != null && Number(x.valor) > 0 ? Math.round(((Number(x.valor) - Number(x.custo)) / Number(x.valor)) * 100) : '' }[k]);
const DIR = new Set(['qtd', 'preco', 'valor', 'devolvido', 'custo', 'margem']);
const vendaitens = {
  entra() { if (!(pode('vender') || verTudo())) return; if (!VI.r) lerVI(); lerSalvos(); },
  render() {
    if (!(pode('vender') || verTudo())) return semCargo('Vendas por item'); const r = VI.r, s = r?.soma, vc = r?.ve_custo, cols = colsVI().filter((k) => vc || !['custo', 'margem'].includes(k)), f = VI.f, cli = por('clientes', f.cliente);
    return `<header class="cab"><h1>Vendas por item</h1><div class="cab-dir">${mais([r?.linhas.length && ['imp', 'Imprimir', 'imprimir'], r?.linhas.length && ['csv', 'Baixar planilha', 'baixar'], ['salva', 'Salvar este filtro', 'ok']])}</div></header>
    ${VI.salvos.length ? `<div class="vd-salvos"><span>Filtros salvos:</span>${VI.salvos.map((x) => `<span class="vd-salvo"><button class="bt bt-mini" data-a="usa" data-id="${x.id}">${esc(x.nome)}</button><button class="bt-ico" data-a="tiraS" data-id="${x.id}" aria-label="Apagar o filtro ${esc(x.nome)}">${ico('x')}</button></span>`).join('')}</div>` : ''}
    <div class="filtros vd-filtros"><label>De<input type="date" data-vf="de" value="${f.de}"></label><label>Até<input type="date" data-vf="ate" value="${f.ate}"></label>${verTudo() ? `<label>Vendedor<select data-vf="vendedor"><option value="">Todos</option>${S.ctx.equipe.filter((p) => p.cargo !== 'tecnico').map((p) => `<option value="${p.id}" ${p.id === f.vendedor ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>` : ''}
      <label>Recebimento<select data-vf="situacao"><option value="">Todos</option>${Object.entries(SIT).map(([k, n]) => `<option value="${k}" ${k === f.situacao ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <div class="campo"><span class="rot">Cliente</span>${cli ? `<div class="escolhido">${esc(cli.nome)}<button class="link" data-a="semCli">Todos</button></div>` : '<div data-busca="cliente"><label class="so-leitor" for="vic">Cliente</label><input id="vic" autocomplete="off" placeholder="Todos"><ul hidden></ul></div>'}</div>
      <label>Produto<input id="vip" data-vf="produto" type="search" placeholder="Nome do produto" value="${esc(f.produto)}"></label></div>
    <details class="vd-cols"><summary>Colunas</summary><div>${COLV.filter(([k]) => vc || !['custo', 'margem'].includes(k)).map(([k, n]) => `<label class="vd-chk"><input type="checkbox" data-col="${k}" ${colsVI().includes(k) ? 'checked' : ''}>${n}</label>`).join('')}</div></details>
    ${s ? `<div class="tres-n"><div><b>${brl(s.valor)}</b><span>${plural(s.linhas, 'item vendido', 'itens vendidos')} em ${plural(s.pedidos, 'venda', 'vendas')}</span></div><div><b>${brl(s.liquido)}</b><span>vendido menos devolvido (${brl(s.devolvido)})</span></div><div><b>${brl(s.situacao.receber + s.situacao.parcial)}</b><span>a receber ou pago em parte</span></div><div><b class="${s.situacao.vencido ? 'deve' : ''}">${brl(s.situacao.vencido)}</b><span>vencido</span></div>${vc ? `<div><b>${s.valor > 0 ? `${Math.round(((s.valor - s.custo) / s.valor) * 100)}%` : '—'}</b><span>margem (custo ${brl(s.custo)})</span></div>` : ''}</div>` : ''}
    ${VI.erro ? `<p class="vazio tarde">${esc(VI.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : `<div class="rola"><table class="tab"><thead><tr>${cols.map((k) => `<th class="${DIR.has(k) ? 'd' : ''}">${COLV.find((c) => c[0] === k)[1]}</th>`).join('')}</tr></thead><tbody>${r.linhas.map((x) => `<tr>${cols.map((k) => `<td class="${DIR.has(k) ? 'd' : ''}" data-l="${COLV.find((c) => c[0] === k)[1]}">${celVI(x, k)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="nada">Nenhum item vendido com esse filtro.</td></tr>`}</tbody></table></div>${r.linhas.length < s.linhas ? `<button class="bt" data-a="maisV" ${VI.lendo ? 'disabled' : ''}>Mostrar mais (${r.linhas.length} de ${s.linhas})</button>` : ''}`}`;
  },
  buscas: { cliente: (t) => S.D.clientes.filter((c) => acha(t, c.nome, c.telefone)).slice(0, 6).map((c) => ({ id: c.id, nome: c.nome, det: c.telefone })) },
  escolhe: { cliente(id) { VI.f.cliente = id; lerVI(); } },
  digita(t) { if (t.dataset.vf === 'produto') { VI.f.produto = t.value; clearTimeout(VI.tm); VI.tm = setTimeout(() => { const a = document.activeElement?.id === 'vip'; lerVI().then(() => { if (a) { const n = $('#vip'); n?.focus(); n?.setSelectionRange(n.value.length, n.value.length); } }); }, 400); } },
  muda(t) { if (t.dataset.vf && t.dataset.vf !== 'produto') { VI.f[t.dataset.vf] = t.value; lerVI(); } else if (t.dataset.col) { const s = new Set(colsVI()); if (t.checked) s.add(t.dataset.col); else s.delete(t.dataset.col); VI.cols = COLV.map((c) => c[0]).filter((k) => s.has(k)); try { localStorage.setItem('anshar-vi-cols', JSON.stringify(VI.cols)); } catch { /* ok */ } desenhar(true); } },
  acoes: {
    semCli() { VI.f.cliente = ''; lerVI(); }, maisV: () => lerVI(VI.r.linhas.length),
    salva() { janela({ titulo: 'Salvar este filtro', botao: 'Salvar', corpo: '<label>Nome<input name="n" required maxlength="60" placeholder="Ex.: Vencidos do mês" autofocus></label><label class="vd-chk"><input type="checkbox" name="rel" checked>Guardar o período como “últimos dias” (anda com o tempo)</label>', async envia(d) { const dias = Math.round((new Date(VI.f.ate) - new Date(VI.f.de)) / 864e5); await S.api.inserir('filtros_salvos', { tela: 'vendas-item', nome: d.n.trim(), filtro: { ...VI.f, colunas: colsVI(), ...(d.rel ? { dias, de: '', ate: '' } : {}) } }); await lerSalvos(); toast('Filtro salvo'); } }); },
    usa(b) { const x = VI.salvos.find((y) => y.id === b.dataset.id), g = x.filtro; VI.f = { ...zeroVI(), ...g, ...(g.dias != null ? { de: maisDias(hoje(), -g.dias), ate: hoje() } : {}) }; delete VI.f.colunas; delete VI.f.dias; if (g.colunas) VI.cols = g.colunas; lerVI(); },
    async tiraS(b) { await S.api.apagar('filtros_salvos', b.dataset.id); await lerSalvos(); },
    async imp() { const r = VI.r, cols = colsVI().filter((k) => r.ve_custo || !['custo', 'margem'].includes(k)); folhaP('Vendas por item', `${dataBR(VI.f.de)} a ${dataBR(VI.f.ate)}`, `${tabelaP(cols.map((k) => [COLV.find((c) => c[0] === k)[1], DIR.has(k)]), r.linhas.map((x) => cols.map((k) => (k === 'situacao' ? SIT[x.situacao] : k === 'numero' ? x.numero : k === 'cliente' ? esc(x.cliente || '') : celVI(x, k)))))}<dl><div><dt>Itens</dt><dd>${r.soma.linhas}</dd></div><div><dt>Devolvido</dt><dd>${brl(r.soma.devolvido)}</dd></div><div class="tot"><dt>Total</dt><dd>${brl(r.soma.valor)}</dd></div></dl>${r.linhas.length < r.soma.linhas ? `<p>Mostrando ${r.linhas.length} de ${r.soma.linhas} itens. A planilha traz todos.</p>` : ''}`); },
    async csv() { const r = await S.api.rpc('vendas_itens', { p_espaco: S.espaco, f: { ...VI.f, limite: 5000 } }), cols = colsVI().filter((k) => r.ve_custo || !['custo', 'margem'].includes(k)); baixarCSV('vendas-por-item.csv', r.linhas.map((x) => Object.fromEntries(cols.map((k) => [COLV.find((c) => c[0] === k)[1], textoVI(x, k)])))); if (r.soma.linhas > 5000) toast('A planilha traz os primeiros 5.000 itens. Diminua o período para ver o resto.'); },
  },
};

export const rotas = {
  comandas: ['Comandas', 'pedidos', comandas], trocas: ['Trocas e devoluções', 'repete', trocas], fiado: ['Crédito e fiado', 'contas', fiado],
  precos: ['Tabelas de preço', 'itens', precos, 'estoque'], vendaitens: ['Vendas por item', 'resultado', vendaitens],
};
export const menu = ['comandas', 'trocas', 'fiado', 'precos', 'vendaitens'];

// ================================================================ dados de exemplo da demonstração
export async function demo(api, ctx) {
  const { ESPACO, id, plano, db } = ctx, H = hoje(), como = async (n, f) => { await db.query("select set_config('app.uid', $1, false)", [id(9, n)]); try { return await f(); } finally { await db.query("select set_config('app.uid', $1, false)", [id(9, 0)]); } };
  const C = Object.fromEntries((await api.listar('clientes')).map((c) => [c.nome, c.id])), I = Object.fromEntries((await api.listar('itens')).map((i) => [i.nome, i])), u = (await api.listar('unidades', { ordem: [['criado']] }))[0].id;
  const linha = (n, q = 1, preco) => ({ item_id: I[n].id, descricao: n, qtd: q, preco: preco ?? Number(I[n].preco) });
  await db.query("select set_config('app.uid', $1, false)", [id(9, 0)]);
  // clientes só desta parte (os preços de tabela não mexem nos pedidos de exemplo das outras áreas)
  for (const [nome, grupo, telefone] of [['Frio Norte Revenda', 'Revenda', '51991230045'], ['Condomínio Solar', null, '51998760012']]) C[nome] = (await api.inserir('clientes', { nome, grupo, telefone }))[0].id;
  // R53: limites
  await api.rpc('condicoes_cliente', { p_cliente: C['Mercado Bom Dia'], p: { limite: 1500 } }); await api.rpc('condicoes_cliente', { p_cliente: C['Frio Norte Revenda'], p: { limite: 2500 } }); await api.rpc('condicoes_cliente', { p_cliente: C['Condomínio Ipê'], p: { limite: 3000 } }); await api.rpc('condicoes_cliente', { p_cliente: C['Rosana Teles'], p: { limite: 400 } });
  await api.rpc('condicoes_cliente', { p_cliente: C['Escola Girassol'], p: { limite: 5000 } });
  await api.rpc('vender', { p_espaco: ESPACO, p: { titulo: 'Kit para instalação', cliente_id: C['Rosana Teles'], unidade_id: u, itens: [linha('Kit tubulação 3 m'), linha('Suporte para condensadora', 2)] }, p_pagamentos: [{ valor: 388, vencimento: maisDias(H, 20) }] });
  // R54: tabelas (Revenda pelo grupo e por quantidade para todos)
  if (plano !== 'essencial') {
    const rv = await api.rpc('salvar_tabela', { p_espaco: ESPACO, p: { nome: 'Revenda', grupo: 'Revenda' } }), at = await api.rpc('salvar_tabela', { p_espaco: ESPACO, p: { nome: 'Condomínios' } }), pd = await api.rpc('tabela_padrao', { p_espaco: ESPACO });
    await api.rpc('copiar_precos', { p_tabela: rv, p_pct: -12, p_so_faltando: true });
    for (const [n, f] of [['Filtro de ar lavável', [{ a_partir: 1, preco: 38 }, { a_partir: 20, preco: 33 }]], ['Split 12.000 BTU inverter', [{ a_partir: 1, preco: 2150 }, { a_partir: 5, preco: 2050 }]]]) await api.rpc('definir_precos', { p_tabela: rv, p_item: I[n].id, p_faixas: f });
    for (const [n, p] of [['Limpeza de split', 160], ['Recarga de gás', 290], ['Visita técnica', 0]]) await api.rpc('definir_precos', { p_tabela: at, p_item: I[n].id, p_faixas: [{ a_partir: 1, preco: p }] });
    for (const [n, f] of [['Filtro de ar lavável', [{ a_partir: 30, preco: 39 }]], ['Controle remoto universal', [{ a_partir: 20, preco: 52 }]]]) await api.rpc('definir_precos', { p_tabela: pd, p_item: I[n].id, p_faixas: f });
    await api.rpc('condicoes_cliente', { p_cliente: C['Condomínio Solar'], p: { tabela_id: at } });
  }
  // R51: vendas entregues ontem com troca, crédito e dinheiro de volta
  const v1 = await api.rpc('vender', { p_espaco: ESPACO, p: { titulo: 'Filtros e controle', cliente_id: C['Frio Norte Revenda'], unidade_id: u, itens: [linha('Filtro de ar lavável', 6, plano === 'essencial' ? 45 : 38), linha('Controle remoto universal', 2)] }, p_pagamentos: [{ valor: plano === 'essencial' ? 388 : 346, forma: 'pix' }] });
  const v2 = await api.rpc('vender', { p_espaco: ESPACO, p: { titulo: 'Suporte para condensadora', cliente_id: C['Otávio Brandão'], unidade_id: u, itens: [linha('Suporte para condensadora', 2)] }, p_pagamentos: [{ valor: 178, forma: 'pix' }] });
  const pi = async (p) => (await db.query('select id, descricao from ans_pedido_itens where pedido_id = $1 order by ordem', [p])).rows;
  const [f1, c1] = await pi(v1); await api.rpc('trocar', { p_pedido: v1, p: { destino: 'credito', motivo: 'Comprou a mais', itens: [{ id: f1.id, qtd: 2 }, { id: c1.id, qtd: 1, defeito: true }] } });
  const [s2] = await pi(v2); await api.rpc('trocar', { p_pedido: v2, p: { destino: 'troca', motivo: 'Modelo errado', sobra: 'credito', itens: [{ id: s2.id, qtd: 1 }], novos: [linha('Kit tubulação 3 m')], pagamentos: [{ valor: 121, forma: 'pix' }] } });
  // datas de ontem para a troca aparecer como de ontem
  await db.query("update ans_pedidos set concluido_em = now() - interval '1 day', criado = now() - interval '1 day' where id = any($1)", [[v1, v2]]); await db.query("update ans_devolucoes set criado = now() - interval '20 hours'");
  // R56: comandas esperando o caixa (uma com preço que mudou depois)
  const kom = (p) => db.query('select ans_salvar_comanda($1, $2)', [ESPACO, JSON.stringify({ unidade_id: u, ...p })]);
  await como(2, async () => { await kom({ cliente_id: C['Padaria Dois Irmãos'], itens: [linha('Filtro de ar lavável', 4), linha('Controle remoto universal')] }); await kom({ itens: [linha('Suporte para condensadora', 2), linha('Kit tubulação 3 m')], obs: 'Cliente volta às 17h' }); });
  await kom({ cliente_id: C['Clínica Sorriso'], itens: [linha('Split 12.000 BTU inverter', 1, 2290), linha('Suporte para condensadora')] });
  await db.query("update ans_comandas set itens = jsonb_set(itens, '{0,preco}', '2190'), total = total - 100 where cliente_id = $1", [C['Clínica Sorriso']]);
  await db.query("update ans_comandas set criado = now() - interval '26 hours', numero = numero + 230 where espaco = $1", [ESPACO]);
  // R58: um filtro salvo pela dona
  await db.query('insert into ans_filtros_salvos (espaco, usuario, tela, nome, filtro) values ($1,$2,$3,$4,$5), ($1,$2,$3,$6,$7)', [ESPACO, id(9, 0), 'vendas-item', 'A receber vencido', JSON.stringify({ situacao: 'vencido', dias: 90 }), 'Últimos 7 dias', JSON.stringify({ dias: 7 })]);
  await db.query("select set_config('app.uid', '', false)");
}
