// Anshar · funções novas de Estoque: estoque para revisar (E2), histórico de custo (E1), perdas com motivo (E7), lote e validade (E4) e transferência a caminho (E5).
// As contas e as regras de quem pode ficam no banco (09-estoque.sql); aqui só mostra e chama.
import { esc, $, $$, ico, brl, num, campoNum, r2, qtdBR, hoje, maisDias, dataBR, janela, confirma, toast, plural, acha, baixarCSV, MESES } from './util.js';
import { S, por, saldo, tem, pode, PLANOS, planoDe } from './ponte.js';
import { feito, desenhar, ir, filtrando } from './app.js';
import { folhaP, tabelaP } from './extra.js';

// ---------------------------------------------------------------- peças comuns
export const RAZOES = { perda: 'Perda', quebra: 'Quebra', vencido: 'Vencido', furto: 'Furto', uso_interno: 'Uso interno', erro_contagem: 'Erro de contagem' };
const RAZAO = { ...RAZOES, nao_informado: 'Sem motivo' };
export const opRazoes = (sel = '', vazio = 'Sem motivo') => `<option value="">${vazio}</option>${Object.entries(RAZOES).map(([k, n]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${n}</option>`).join('')}`;
const item = (id) => por('itens', id), nome = (id) => item(id)?.nome || 'Produto apagado', un = (id) => item(id)?.unidade || 'un';
const unome = (id) => por('unidades', id)?.nome || '';
const pessoa = (id) => (S.ctx.equipe || []).find((x) => x.id === id)?.nome || '';
const grava = () => pode('estoque') && S.ctx.grava;
const prods = () => S.D.itens.filter((i) => i.ativo && i.tipo === 'produto' && i.controla);
const dias = (d) => Math.round((new Date(String(d).slice(0, 10) + 'T12:00:00') - new Date(hoje() + 'T12:00:00')) / 864e5);
const pct = (v) => (v == null ? '' : `${v > 0 ? '+' : ''}${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
const aqui = (rota) => location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] === rota;
const cab = (t, sub = '', dir = '') => `<header class="cab"><div><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${dir ? `<div class="cab-dir">${dir}</div>` : ''}</header>`;
// tela fora do plano: explica o que faz e qual plano libera
const trava = (t, rec, txt) => { const p = PLANOS[planoDe(rec)]; return `${cab(t)}<div class="vazio"><p>${txt}</p><p>Faz parte do plano ${p.nome}, R$ ${p.mensal} por mês. Tudo o que você já cadastrou continua igual.</p>${pode('dono') ? '<a class="bt bt-pri" href="#/ajustes?aba=plano">Ver os planos</a>' : ''}</div>`; };
// cada tela pergunta ao banco; troca de unidade ou de filtro pergunta de novo
function fonte(rota, busca) {
  const st = { k: null, d: null, erro: null };
  st.pega = (k) => { if (st.k === k) return st; st.k = k; st.d = null; st.erro = null; busca().then((d) => { if (st.k === k) { st.d = d; if (aqui(rota)) desenhar(true); } }).catch((e) => { if (st.k === k) { st.erro = e.message; if (aqui(rota)) desenhar(true); } }); return st; };
  st.zera = () => { st.k = null; }; return st;
}
const espera = (st) => (st.erro ? `<p class="vazio">Não deu para abrir: ${esc(st.erro)} <button class="link" data-a="denovo">Tentar de novo</button></p>` : !st.d ? '<p class="nada carregando">Carregando…</p>' : '');

// ---------------------------------------------------------------- consertos usados em várias telas
function contarUm(id, depois) {
  const p = item(id), s = saldo(id);
  janela({ titulo: `Contar: ${p.nome}`, botao: 'Salvar a contagem', corpo: `<p>O sistema diz <b>${qtdBR(s)} ${esc(p.unidade)}</b> em ${esc(unome(S.unidade))}${p.local ? `, em ${esc(p.local)}` : ''}.</p><div class="dois"><label>Quantos tem na prateleira<input name="q" inputmode="decimal" required autofocus></label><label>Se faltou, por quê<select name="razao">${opRazoes()}</select></label></div><p class="dica">A diferença fica registrada com o seu nome. Se faltou, vai para Perdas do mês pelo custo.</p>`,
    async envia(d) { if (!String(d.q).trim()) throw new Error('Escreva quantos você contou.'); const q = num(d.q); if (q < 0) throw new Error('A contagem não pode ser negativa.');
      await S.api.rpc('entrada', { p_espaco: S.espaco, p: { tipo: 'ajuste', unidade_id: S.unidade, itens: [{ item_id: id, qtd: q, razao: d.razao || undefined }] } }); await depois(`${p.nome}: contagem salva`, 'saldos'); } });
}
function entradaFaltou(id, qtd, custo, depois) {
  const p = item(id);
  janela({ titulo: `Lançar entrada: ${p.nome}`, botao: 'Dar entrada', corpo: `<p>Use quando a mercadoria chegou e ninguém lançou. Entra em ${esc(unome(S.unidade))}.</p><div class="dois"><label>Quantos entraram<input name="q" inputmode="decimal" required autofocus value="${qtd > 0 ? campoNum(qtd) : ''}"></label><label>Custo de cada<input name="c" inputmode="decimal" value="${custo > 0 ? campoNum(custo) : ''}"></label></div><label>Fornecedor<input name="f" maxlength="80" value="${esc(p.fornecedor || '')}"></label>`,
    async envia(d) { const q = num(d.q), c = num(d.c); if (!(q > 0)) throw new Error('Escreva quantos entraram.');
      await S.api.rpc('entrada', { p_espaco: S.espaco, p: { tipo: 'compra', unidade_id: S.unidade, fornecedor: d.f.trim() || null, motivo: 'Entrada que faltou lançar', itens: [{ item_id: id, qtd: q, custo: c > 0 ? c : '' }] } }); await depois(`${p.nome}: ${qtdBR(q)} ${p.unidade} entraram`, 'saldos', 'itens'); } });
}
function corrigeCusto(id, atual, depois) {
  const p = item(id);
  janela({ titulo: `Custo de ${p.nome}`, botao: 'Salvar o custo', corpo: `<label>Custo certo de cada ${esc(p.unidade)}<input name="c" inputmode="decimal" required autofocus value="${atual > 0 ? campoNum(atual) : ''}"></label><p class="dica">Vale daqui em diante para a sobra e para o valor do estoque. O histórico guarda a correção com o seu nome.</p>`,
    async envia(d) { const c = num(d.c); if (!(c > 0)) throw new Error('Escreva o custo.'); await S.api.rpc('corrigir_custo', { p_item: id, p_custo: c }); await depois(`${p.nome}: custo ${brl(c)}`); } });
}
function poeMinimo(id, s30, depois) {
  const p = item(id), sug = s30 > 0 ? Math.max(1, Math.ceil((s30 / 30) * 15)) : 1;
  janela({ titulo: `Estoque mínimo: ${p.nome}`, botao: 'Salvar o mínimo', corpo: `<p>${s30 > 0 ? `Vendeu ${qtdBR(s30)} ${esc(p.unidade)} nos últimos 30 dias. Sugestão: ${qtdBR(sug)}, o bastante para uns 15 dias.` : 'Não vendeu nos últimos 30 dias.'}</p><label>Avisar para comprar quando chegar a<input name="m" inputmode="decimal" required autofocus value="${campoNum(sug)}"></label><p class="dica">Abaixo disso o produto aparece em Comprar.</p>`,
    async envia(d) { const m = num(d.m); if (!(m >= 0)) throw new Error('Confira o mínimo.'); await S.api.alterar('itens', id, { minimo: m }); await depois(`${p.nome}: mínimo ${qtdBR(m)}`, 'itens'); } });
}
const recarrega = (st) => async (msg, ...t) => { st.zera(); await feito(msg, ...t); };

// ---------------------------------------------------------------- E1: aviso antes de salvar a entrada (usado em Chegou mercadoria)
// itens: [{ id, custo }] com o custo final de cada um. Devolve true para seguir.
export function conferirCustos(itens, custos) {
  const lim = Number(S.cfg.est_alerta_custo || 15), l = itens.map((i) => { const a = Number(custos[i.id] || 0), c = Number(i.custo || 0), m = a > 0 && c > 0 ? r2(((c - a) / a) * 100) : null; return { ...i, a, c, m }; })
    .filter((x) => !(x.c > 0) || (x.m != null && Math.abs(x.m) > lim));
  if (!l.length) return Promise.resolve(true);
  return new Promise((ok) => { let foi = false; const j = janela({ titulo: 'Confira o custo antes de dar entrada', botao: 'Está certo, dar entrada', largo: true,
    corpo: `<p>${plural(l.length, 'produto está', 'produtos estão')} com custo zerado ou mudou mais de ${qtdBR(lim)}% em relação à última entrada. Custo errado aqui estraga a sobra e o valor do estoque.</p><div class="rola"><table class="tab"><thead><tr><th>Produto</th><th class="d">Última entrada</th><th class="d">Agora</th><th class="d">Mudou</th></tr></thead><tbody>${l.slice(0, 80).map((x) => `<tr><td>${esc(nome(x.id))}</td><td class="d" data-l="Última entrada">${x.a > 0 ? brl(x.a) : 'sem custo'}</td><td class="d ${x.c > 0 ? '' : 'deve'}" data-l="Agora">${x.c > 0 ? brl(x.c) : 'zerado'}</td><td class="d ${x.m > 0 ? 'deve' : ''}" data-l="Mudou">${x.m == null ? '' : pct(x.m)}</td></tr>`).join('')}</tbody></table></div><p class="dica">Volte para acertar o custo, ou siga se a nota veio assim mesmo.${pode('admin') ? ' O limite do aviso muda em Histórico de custo.' : ''}</p>`,
    envia: () => { foi = true; ok(true); } }); j.d.addEventListener('close', () => { if (!foi) ok(false); }); });
}
// E4: lote e validade de um item da entrada
export function pedeLote(i, depois) {
  const p = item(i.id);
  janela({ titulo: `Lote e validade: ${p.nome}`, botao: 'Usar', corpo: `<div class="dois"><label>Lote<input name="l" maxlength="40" value="${esc(i.lote || '')}" autofocus></label><label>Validade<input name="v" type="date" value="${esc(i.validade || '')}"></label></div><p class="dica">A venda tira primeiro do lote que vence antes, e a tela Vencendo avisa com 30, 60 e 90 dias. Se chegaram dois lotes do mesmo produto, dê entrada em duas vezes.</p>`,
    envia(d) { const l = d.l.trim(), v = d.v; if (v && v < maisDias(hoje(), -3650)) throw new Error('Confira a validade.'); i.lote = l || undefined; i.validade = v || undefined; depois(); } });
}
export const textoLote = (i) => (i.lote || i.validade ? `${i.lote ? `Lote ${esc(i.lote)}` : 'Sem lote'}${i.validade ? `, vence ${dataBR(i.validade)}` : ''}` : '');

// ---------------------------------------------------------------- E2: estoque para revisar
const TIPOS = { negativo: ['Saldo negativo', 'deve'], sem_entrada: ['Vendido sem entrada', 'deve'], custo_zero: ['Sem custo', 'deve'], custo_saltou: ['Custo mudou muito', ''], contagem: ['Contagem antiga', ''], sem_minimo: ['Sem mínimo', ''] };
const rv = { f: '', texto: '' }, RV = fonte('est-revisar', async () => { const [r, g, c] = await Promise.all([S.api.rpc('revisar_estoque', { p_espaco: S.espaco, p_unidade: S.unidade }), S.api.rpc('giro', { p_espaco: S.espaco, p_unidade: S.unidade }).catch(() => []), S.api.rpc('custos', { p_espaco: S.espaco }).catch(() => [])]);
  return { ...r, giro: Object.fromEntries(g.map((x) => [x.id, Number(x.s30 || 0)])), custos: Object.fromEntries(c.map((x) => [x.id, Number(x.custo)])) }; });
const detalhe = (l, d) => { const u = esc(un(l.item_id)); return {
  negativo: `O sistema diz ${qtdBR(l.qtd)} ${u}. Falta lançar entrada ou contar.`,
  sem_entrada: `Saiu em venda${l.quando ? ` (última em ${dataBR(l.quando)})` : ''} e nunca teve entrada aqui.`,
  custo_zero: `Tem ${qtdBR(l.qtd)} ${u} valendo R$ 0,00: a sobra das vendas sai errada.`,
  custo_saltou: `De ${brl(l.antes)} para ${brl(l.custo)} (${pct(l.muda)}) na entrada de ${dataBR(l.quando)}.`,
  contagem: `${l.quando ? `Contado pela última vez em ${dataBR(l.quando)}` : 'Nunca foi contado aqui'}. Tem ${qtdBR(l.qtd)} ${u}.`,
  sem_minimo: `${d.giro[l.item_id] ? `Vendeu ${qtdBR(d.giro[l.item_id])} ${u} em 30 dias` : 'Tem movimento'} e nunca aparece em Comprar.` }[l.tipo]; };
const botoes = (l) => { const b = (a, t, pri) => `<button class="bt bt-mini ${pri ? 'bt-pri' : ''}" data-a="${a}" data-id="${l.item_id}" data-t="${l.tipo}">${t}</button>`, h = `<a class="link" href="#/est-custos?item=${l.item_id}">Ver histórico</a>`;
  if (!grava()) return l.tipo.startsWith('custo') ? h : '';
  return { negativo: b('rContar', 'Contar agora', 1) + b('rEntrada', 'Lançar entrada'), sem_entrada: b('rEntrada', 'Lançar entrada', 1) + b('rContar', 'Contar agora'), custo_zero: b('rCusto', 'Pôr o custo', 1), custo_saltou: b('rCerto', 'Está certo', 1) + b('rCusto', 'Corrigir') + h,
    contagem: b('rContar', 'Contar agora', 1), sem_minimo: b('rMinimo', 'Definir mínimo', 1) + b('rDispensa', 'Não precisa') }[l.tipo]; };
const revisar = {
  entra({ q }) { rv.f = TIPOS[q.get('f')] ? q.get('f') : ''; RV.zera(); },
  render() {
    const t = 'Estoque para revisar'; if (!tem('estoque')) return trava(t, 'estoque', 'Junta numa tela o que está errado ou suspeito no estoque, com o conserto ao lado.');
    const st = RV.pega(S.unidade + (S.D.saldos?.length || 0)), sub = `${esc(unome(S.unidade))}. O que está errado ou suspeito, com o conserto ao lado de cada linha.`; if (!st.d) return cab(t, sub) + espera(st);
    const d = st.d, todas = d.linhas.filter((l) => item(l.item_id)), l = todas.filter((x) => (!rv.f || x.tipo === rv.f) && (!rv.texto || acha(rv.texto, nome(x.item_id), item(x.item_id)?.codigo, item(x.item_id)?.categoria))), n = (k) => todas.filter((x) => x.tipo === k).length;
    return `${cab(t, sub, todas.length ? '<button class="bt" data-a="rCsv">Baixar planilha</button>' : '')}
      <div class="rev-n" role="group" aria-label="Filtrar por problema"><button data-a="rFiltro" data-t="" aria-pressed="${!rv.f}"><b>${todas.length}</b><span>Tudo</span></button>${Object.entries(TIPOS).map(([k, [nm, c]]) => `<button data-a="rFiltro" data-t="${k}" aria-pressed="${rv.f === k}" ${n(k) ? '' : 'class="zero"'}><b class="${n(k) ? c : ''}">${n(k)}</b><span>${nm}</span></button>`).join('')}</div>
      ${todas.length ? `<div class="filtros"><label class="so-leitor" for="rvb">Procurar produto</label><input id="rvb" data-filtro type="search" placeholder="Nome, código ou categoria" value="${esc(rv.texto)}"></div>
      <div class="rola"><table class="tab rev-t"><thead><tr><th>Produto</th><th>Problema</th><th>O que o sistema vê</th><th>Consertar</th></tr></thead><tbody>${l.slice(0, 300).map((x) => `<tr><td>${esc(nome(x.item_id))}<small>${esc([item(x.item_id)?.codigo, item(x.item_id)?.categoria].filter(Boolean).join(' · '))}</small></td><td data-l="Problema"><span class="etq ${TIPOS[x.tipo][1] ? 'e-ruim' : 'e-olho'}">${TIPOS[x.tipo][0]}</span></td><td class="rev-d">${detalhe(x, d)}</td><td class="ac">${botoes(x)}</td></tr>`).join('') || '<tr><td colspan="4" class="nada">Nada com esse filtro.</td></tr>'}</tbody></table></div>${l.length > 300 ? `<p class="dica">Mostrando 300 de ${l.length}. Filtre pelo problema ou procure o produto.</p>` : ''}
      <p class="dica">Custo que mudou mais de ${qtdBR(d.alerta)}% entra aqui até alguém conferir. Contagem antiga: mais de ${d.dias_contagem} dias sem contar.</p>`
      : '<div class="vazio"><p><b>Nada para revisar aqui.</b> Saldo, custo, mínimo e contagem estão em ordem nesta unidade.</p></div>'}`;
  },
  digita(t) { if (t.matches('[data-filtro]')) { rv.texto = t.value; filtrando(); } },
  acoes: {
    denovo() { RV.zera(); desenhar(true); }, rFiltro(b) { rv.f = b.dataset.t; history.replaceState(null, '', '#/est-revisar' + (rv.f ? '?f=' + rv.f : '')); desenhar(true); },
    rContar(b) { contarUm(b.dataset.id, recarrega(RV)); },
    rEntrada(b) { const s = saldo(b.dataset.id); entradaFaltou(b.dataset.id, s < 0 ? -s : 0, RV.d?.custos[b.dataset.id], recarrega(RV)); },
    rCusto(b) { corrigeCusto(b.dataset.id, RV.d?.custos[b.dataset.id], recarrega(RV)); },
    async rCerto(b) { await S.api.rpc('custo_conferido', { p_item: b.dataset.id }); RV.zera(); await feito(`${nome(b.dataset.id)}: custo conferido`); },
    rMinimo(b) { poeMinimo(b.dataset.id, RV.d?.giro[b.dataset.id] || 0, recarrega(RV)); },
    async rDispensa(b) { await S.api.rpc('dispensar', { p_item: b.dataset.id, p_tipo: 'sem_minimo' }); RV.zera(); await feito(`${nome(b.dataset.id)} não vai mais pedir mínimo`); },
    rCsv() { const d = RV.d; baixarCSV(`estoque-para-revisar-${hoje()}.csv`, [['Produto', 'Código', 'Problema', 'Detalhe'], ...d.linhas.filter((l) => item(l.item_id)).map((l) => [nome(l.item_id), item(l.item_id)?.codigo || '', TIPOS[l.tipo][0], detalhe(l, d).replace(/<[^>]+>/g, '')])]); },
  },
};

// ---------------------------------------------------------------- E1: histórico de custo
const hc = { dias: 90, texto: '', item: null }, HL = fonte('est-custos', () => S.api.rpc('custos_mudaram', { p_espaco: S.espaco, p_dias: hc.dias })), HP = fonte('est-custos', () => S.api.rpc('custo_produto', { p_espaco: S.espaco, p_item: hc.item }));
const custos = {
  entra({ q }) { hc.item = item(q.get('item')) ? q.get('item') : null; HL.zera(); HP.zera(); },
  render() {
    const t = 'Histórico de custo'; if (!tem('estoque')) return trava(t, 'estoque', 'Mostra cada entrada de cada produto com data, fornecedor, custo, custo médio e último custo, e avisa antes de salvar uma entrada com custo estranho.');
    if (hc.item) return this.produto();
    const st = HL.pega('l' + hc.dias), lim = Number(S.cfg.est_alerta_custo || 15), busca = `<div data-busca="prod" data-vazio="1" class="add"><label class="so-leitor" for="hcb">Ver o histórico de um produto</label>${ico('busca')}<input id="hcb" autocomplete="off" placeholder="Ver o histórico de um produto: nome ou código"><ul hidden></ul></div>`;
    const topo = `${cab(t, 'Cada entrada fica guardada com data, fornecedor, custo e custo médio.')}${busca}<div class="filtros"><div class="troca" role="group" aria-label="Período">${[[30, '30 dias'], [90, '90 dias'], [365, '1 ano']].map(([d, n]) => `<button class="bt" data-a="hDias" data-d="${d}" aria-pressed="${hc.dias === d}">${n}</button>`).join('')}</div>${pode('admin') ? `<form class="em-linha alerta-c" data-f="alerta"><label>Avisar na entrada quando o custo mudar mais de (%)<input name="p" class="curto" inputmode="decimal" value="${campoNum(lim)}"></label><button class="bt">Salvar</button></form>` : ''}</div>`;
    if (!st.d) return topo + espera(st);
    const l = st.d.filter((x) => item(x.item_id) && (!hc.texto || acha(hc.texto, nome(x.item_id)))), sobe = l.filter((x) => x.muda > lim).length, desce = l.filter((x) => x.muda < -lim).length;
    return `${topo}<div class="tres-n"><div><b>${l.length}</b><span>produtos com entrada no período</span></div><div><b class="${sobe ? 'deve' : ''}">${sobe}</b><span>subiram mais de ${qtdBR(lim)}%</span></div><div><b>${desce}</b><span>caíram mais de ${qtdBR(lim)}%</span></div></div>
      ${l.length ? `<div class="rola"><table class="tab"><thead><tr><th>Produto</th><th>Última entrada</th><th>Fornecedor</th><th class="d">Antes</th><th class="d">Agora</th><th class="d">Mudou</th><th></th></tr></thead><tbody>${l.slice(0, 300).map((x) => `<tr><td>${esc(nome(x.item_id))}</td><td data-l="Última entrada">${dataBR(x.criado)}</td><td data-l="Fornecedor">${esc(x.fornecedor || '')}</td><td class="d" data-l="Antes">${Number(x.custo_antes) > 0 ? brl(x.custo_antes) : 'primeira'}</td><td class="d" data-l="Agora">${brl(x.custo)}</td><td class="d ${x.muda > lim ? 'deve' : x.muda < -lim ? 'pago' : ''}" data-l="Mudou">${pct(x.muda)}${Math.abs(x.muda) > lim && !x.conferido ? ' <span class="etq e-olho">conferir</span>' : ''}</td><td><a class="link" href="#/est-custos?item=${x.item_id}">Ver histórico</a></td></tr>`).join('')}</tbody></table></div>${l.length > 300 ? '<p class="dica">Mostrando os 300 que mais mudaram.</p>' : ''}` : '<p class="vazio">Nenhuma entrada com custo nesse período.</p>'}`;
  },
  produto() {
    const p = item(hc.item), st = HP.pega('p' + hc.item + (S.D.saldos?.length || 0)), vol = '<a class="bt" href="#/est-custos">Voltar à lista</a>'; if (!st.d) return cab(esc(p.nome), 'Histórico de custo', vol) + espera(st);
    const d = st.d, ul = Number(d.ultimo), md = Number(d.medio), pr = Number(d.preco), comp = d.linhas.filter((x) => x.origem === 'compra').slice(0, 12).reverse(), mx = Math.max(...comp.map((x) => Number(x.custo)), 1);
    return `${cab(esc(p.nome), `Histórico de custo${p.fornecedor ? `. Fornecedor de costume: ${esc(p.fornecedor)}` : ''}`, `${grava() ? '<button class="bt" data-a="hCorrige">Corrigir custo</button>' : ''}${vol}`)}
      <div class="tres-n"><div><b>${brl(ul)}</b><span>último custo</span></div><div><b>${brl(md)}</b><span>custo médio</span></div><div><b>${brl(pr)}</b><span>preço de venda</span></div><div><b class="${pr > 0 && ul >= pr ? 'deve' : ''}">${pr > 0 ? `${Math.round(((pr - ul) / pr) * 100)}%` : 'sem preço'}</b><span>sobra pelo último custo</span></div></div>
      ${comp.length > 1 ? `<section class="bloco"><h2>Custo de cada entrada</h2><div class="barc" role="img" aria-label="Custo nas últimas ${comp.length} entradas">${comp.map((x) => `<div><b>${brl(x.custo)}</b><i style="height:${Math.max(4, Math.round((Number(x.custo) / mx) * 100))}%"></i><span>${dataBR(x.criado).slice(0, 5)}</span></div>`).join('')}</div></section>` : ''}
      ${d.linhas.length ? `<div class="rola"><table class="tab"><thead><tr><th>Data</th><th>De onde veio</th><th class="d">Qtd.</th><th class="d">Custo</th><th class="d">Mudou</th><th class="d">Custo médio depois</th><th>Quem</th></tr></thead><tbody>${d.linhas.map((x) => { const a = Number(x.custo_antes), m = a > 0 ? r2(((x.custo - a) / a) * 100) : null; return `<tr><td>${dataBR(x.criado)}</td><td data-l="De onde">${x.origem === 'correcao' ? '<span class="etq e-olho">Custo corrigido</span>' : esc(x.fornecedor || 'Entrada')}${x.unidade_id && S.D.unidades.length > 1 ? `<small>${esc(unome(x.unidade_id))}</small>` : ''}</td><td class="d" data-l="Qtd.">${x.origem === 'compra' ? qtdBR(x.qtd) : ''}</td><td class="d" data-l="Custo">${brl(x.custo)}</td><td class="d ${m > 0 ? 'deve' : ''}" data-l="Mudou">${pct(m)}</td><td class="d" data-l="Custo médio">${brl(x.medio)}</td><td data-l="Quem">${esc(pessoa(x.criado_por))}</td></tr>`; }).join('')}</tbody></table></div><p class="dica">Custo médio: o que já tinha em estoque pelo custo médio de antes, somado ao que chegou, dividido pelo total. O último custo é o que vale para a sobra das vendas.</p>`
      : '<p class="vazio">Este produto ainda não teve entrada com custo. O histórico começa na próxima vez que chegar mercadoria.</p>'}`;
  },
  buscas: { prod: (t) => prods().filter((i) => !t || acha(t, i.nome, i.codigo, i.fornecedor)).slice(0, 8).map((i) => ({ id: i.id, nome: i.nome, det: i.codigo || i.categoria || '' })) },
  escolhe: { prod(id) { ir('#/est-custos?item=' + id); } },
  digita(t) { if (t.matches('[data-filtro]')) { hc.texto = t.value; filtrando(); } },
  acoes: { denovo() { HL.zera(); HP.zera(); desenhar(true); }, hDias(b) { hc.dias = Number(b.dataset.d); desenhar(true); }, hCorrige() { corrigeCusto(hc.item, Number(HP.d?.ultimo), recarrega(HP)); } },
  envia: { async alerta(d) { const v = num(d.p); if (!(v >= 1 && v <= 500)) throw new Error('Escolha de 1 a 500%.'); S.cfg = await S.api.alterar('config', S.espaco, { est_alerta_custo: v }); HL.zera(); await feito(`O aviso agora é para mudança de mais de ${qtdBR(v)}%`); } },
};

// ---------------------------------------------------------------- E7: perdas do mês, por motivo e por produto
const pm = { mes: hoje().slice(0, 7), un: '' }, fimMes = (m) => { const [a, b] = m.split('-').map(Number); return `${m}-${String(new Date(a, b, 0).getDate()).padStart(2, '0')}`; };
const PM = fonte('est-perdas', () => S.api.rpc('perdas_mes', { p_espaco: S.espaco, p_unidade: pm.un || null, p_ini: pm.mes + '-01', p_fim: fimMes(pm.mes) }));
const mesNome = (m) => { const [a, b] = m.split('-'); return `${MESES[Number(b) - 1]} de ${a}`; }, mesMais = (m, n) => { const d = new Date(m + '-15T12:00:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); };
const perdas = {
  entra() { PM.zera(); },
  render() {
    const t = 'Perdas do mês'; if (!tem('estoque')) return trava(t, 'estoque', 'Mostra quanto se perdeu no mês em dinheiro, por motivo e por produto: quebra, vencido, furto, uso interno e erro de contagem.');
    const vis = S.D.unidades.filter((u) => u.ativa), sel = vis.length > 1 ? `<label class="so-leitor" for="pmu">Unidade</label><select id="pmu" data-un><option value="">Todas as unidades</option>${vis.map((u) => `<option value="${u.id}" ${u.id === pm.un ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select>` : '';
    const nav = `<div class="troca mes-n"><button class="bt" data-a="pMes" data-n="-1" aria-label="Mês anterior">‹</button><b>${mesNome(pm.mes)}</b><button class="bt" data-a="pMes" data-n="1" aria-label="Próximo mês" ${pm.mes >= hoje().slice(0, 7) ? 'disabled' : ''}>›</button></div>`;
    const st = PM.pega(pm.mes + pm.un + (S.D.saldos?.length || 0)), topo = `${cab(t, 'Tudo o que saiu sem venda, pelo custo.', `${grava() ? '<button class="bt bt-pri" data-a="pNova">Registrar perda</button>' : ''}${st.d?.linhas.length ? '<button class="bt" data-a="pCsv">Baixar planilha</button>' : ''}`)}<div class="filtros">${nav}${sel}</div>`;
    if (!st.d) return topo + espera(st);
    const d = st.d, tot = Number(d.total), ant = Number(d.antes), mxr = Math.max(...d.razoes.map((x) => Number(x.valor)), 1);
    return `${topo}<div class="tres-n"><div><b class="${tot ? 'deve' : ''}">${brl(tot)}</b><span>perdido no mês, ${plural(d.n, 'registro', 'registros')}</span></div><div><b>${brl(ant)}</b><span>no mês anterior${ant > 0 ? `, ${tot >= ant ? '+' : ''}${Math.round(((tot - ant) / ant) * 100)}%` : ''}</span></div><div><b>${brl(d.sobras)}</b><span>sobrou na contagem (${plural(Number(d.sobras_n), 'vez', 'vezes')})</span></div></div>
      ${d.n ? `<div class="pm-dois"><section class="bloco"><h2>Por motivo</h2><ul class="barras">${d.razoes.map((x) => `<li><span>${RAZAO[x.razao]}</span><i><em style="width:${Math.max(2, Math.round((Number(x.valor) / mxr) * 100))}%"></em></i><b>${brl(x.valor)}</b></li>`).join('')}</ul>${d.razoes.some((x) => x.razao === 'nao_informado') ? '<p class="dica">Sem motivo: contagem ou baixa salva sem dizer por quê.</p>' : ''}</section>
      <section class="bloco"><h2>Produtos que mais perderam</h2><ul class="lista-s">${d.produtos.slice(0, 8).map((x) => `<li><span>${esc(nome(x.item_id))}<small>${Object.entries(x.razoes || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${RAZAO[k]} ${brl(v)}`).join(' · ')}</small></span><b>${brl(x.valor)}</b></li>`).join('')}</ul></section></div>
      <h2 class="sub-t">Cada perda</h2><div class="rola"><table class="tab"><thead><tr><th>Data</th><th>Produto</th><th>Motivo</th><th class="d">Qtd.</th><th class="d">Valor</th>${vis.length > 1 ? '<th>Unidade</th>' : ''}<th>Quem e onde</th></tr></thead><tbody>${d.linhas.map((x) => `<tr><td>${dataBR(x.criado)}</td><td>${esc(nome(x.item_id))}</td><td data-l="Motivo"><span class="etq ${x.razao === 'nao_informado' ? '' : 'e-ruim'}">${RAZAO[x.razao]}</span></td><td class="d" data-l="Qtd.">${qtdBR(x.qtd)} ${esc(un(x.item_id))}</td><td class="d deve" data-l="Valor">${brl(x.valor)}</td>${vis.length > 1 ? `<td data-l="Unidade">${esc(unome(x.unidade_id))}</td>` : ''}<td data-l="Quem">${esc(pessoa(x.criado_por))}<small>${{ contagem: 'Na contagem', baixa: 'Baixa', transferencia: 'Faltou na transferência' }[x.origem]}${x.obs ? `: ${esc(x.obs)}` : ''}</small></td></tr>`).join('')}</tbody></table></div>${d.linhas.length >= 500 ? '<p class="dica">Mostrando as 500 mais recentes. A planilha também.</p>' : ''}`
      : `<div class="vazio"><p>Nenhuma perda registrada em ${mesNome(pm.mes)}.</p>${grava() ? '<p>Quebrou, venceu ou sumiu algo? Use Registrar perda: sai do estoque com o motivo e o valor.</p>' : ''}</div>`}`;
  },
  muda(t) { if (t.matches('[data-un]')) { pm.un = t.value; desenhar(true); } },
  buscas: { perda: (t) => prods().filter((i) => !t || acha(t, i.nome, i.codigo)).slice(0, 8).map((i) => ({ id: i.id, nome: i.nome, det: `tem ${qtdBR(saldo(i.id))} ${i.unidade}` })) },
  escolhe: { async perda(id, _, inp, cx) { const f = cx.closest('form'), p = item(id); inp.value = p.nome; f.item.value = id; $('[data-tem]', f).textContent = `Tem ${qtdBR(saldo(id))} ${p.unidade} em ${unome(S.unidade)}.`; $('[name=q]', f).focus();
    const ls = (await S.api.listar('lotes', { eq: { item_id: id, unidade_id: S.unidade } }).catch(() => [])).filter((x) => Number(x.saldo) > 0).sort((a, b) => (a.validade || '9') < (b.validade || '9') ? -1 : 1), lb = $('[data-lote]', f);
    lb.hidden = !ls.length; $('select', lb).innerHTML = `<option value="">Do que vence primeiro</option>${ls.map((x) => `<option value="${x.id}">${esc(x.lote || 'Sem lote')}${x.validade ? `, vence ${dataBR(x.validade)}` : ''} (tem ${qtdBR(x.saldo)})</option>`).join('')}`; } },
  acoes: {
    denovo() { PM.zera(); desenhar(true); }, pMes(b) { pm.mes = mesMais(pm.mes, Number(b.dataset.n)); desenhar(true); },
    pNova() { janela({ titulo: 'Registrar perda', botao: 'Tirar do estoque', corpo: `<p>Sai do estoque de ${esc(unome(S.unidade))} e entra em Perdas do mês pelo custo.</p><div data-busca="perda" data-vazio="1"><label for="pp">Produto</label><input id="pp" autocomplete="off" placeholder="Nome ou código" autofocus><ul hidden></ul></div><input type="hidden" name="item"><p class="dica" data-tem></p><div class="dois"><label>Quantidade<input name="q" inputmode="decimal" required></label><label>Motivo<select name="razao" required>${opRazoes('', 'Escolha o motivo')}</select></label></div><label data-lote hidden>Lote<select name="lote"></select></label><label>O que aconteceu<input name="obs" maxlength="150" placeholder="Opcional"></label>`,
      async envia(d) { if (!d.item) throw new Error('Escolha o produto na lista.'); const q = num(d.q); if (!(q > 0)) throw new Error('Escreva a quantidade.'); if (!d.razao) throw new Error('Escolha o motivo.');
        await S.api.rpc('baixar_perda', { p_item: d.item, p_unidade: S.unidade, p_qtd: q, p_razao: d.razao, p_obs: d.obs.trim() || null, p_lote: d.lote || null }); pm.mes = hoje().slice(0, 7); PM.zera(); await feito(`${nome(d.item)}: ${qtdBR(q)} ${un(d.item)} baixados como ${RAZOES[d.razao].toLowerCase()}`, 'saldos'); } }); },
    pCsv() { baixarCSV(`perdas-${pm.mes}.csv`, [['Data', 'Produto', 'Motivo', 'Quantidade', 'Custo', 'Valor', 'Unidade', 'Quem', 'Origem', 'Observação'], ...PM.d.linhas.map((x) => [dataBR(x.criado), nome(x.item_id), RAZAO[x.razao], qtdBR(x.qtd), brl(x.custo), brl(x.valor), unome(x.unidade_id), pessoa(x.criado_por), x.origem, x.obs || ''])]); },
  },
};

// ---------------------------------------------------------------- E4: vencendo
const vc = { f: 'd90' }, FX = { vencido: ['Vencidos', -1], d30: ['Até 30 dias', 30], d60: ['Até 60 dias', 60], d90: ['Até 90 dias', 90], todos: ['Todos os lotes', null] };
const VC = fonte('est-validade', () => S.api.rpc('vencendo', { p_espaco: S.espaco, p_unidade: S.unidade, p_dias: FX[vc.f][1] }));
const prazo = (v) => { if (!v) return 'sem validade'; const n = dias(v); return n < 0 ? `venceu há ${plural(-n, 'dia', 'dias')}` : n === 0 ? 'vence hoje' : `vence em ${plural(n, 'dia', 'dias')}`; };
const validade = {
  entra({ q }) { if (FX[q.get('f')]) vc.f = q.get('f'); VC.zera(); },
  render() {
    const t = 'Vencendo'; if (!tem('estoque')) return trava(t, 'estoque', 'Guarda lote e validade de cada entrada, avisa o que vence em 30, 60 e 90 dias com o valor em risco, e faz a venda sair do lote que vence primeiro.');
    const st = VC.pega(S.unidade + vc.f + (S.D.saldos?.length || 0)), sub = `${esc(unome(S.unidade))}. Lote e validade são marcados em Chegou mercadoria.`; if (!st.d) return cab(t, sub) + espera(st);
    const d = st.d, l = d.lotes.filter((x) => item(x.item_id)), fx = d.faixas;
    return `${cab(t, sub, l.length ? '<button class="bt" data-a="vImp">Imprimir lista</button>' : '')}<div class="rev-n venc-n" role="group" aria-label="Filtrar por prazo">${Object.entries(FX).map(([k, [n]]) => `<button data-a="vFiltro" data-f="${k}" aria-pressed="${vc.f === k}"><b class="${k === 'vencido' && fx.vencido.n ? 'deve' : ''}">${fx[k].valor == null ? qtdBR(fx[k].qtd) : brl(fx[k].valor)}</b><span>${n}: ${plural(fx[k].n, 'lote', 'lotes')}</span></button>`).join('')}</div>
      ${l.length ? `<div class="rola"><table class="tab"><thead><tr><th>Produto</th><th>Lote</th><th>Validade</th><th class="d">Tem</th><th class="d">Valor</th><th></th></tr></thead><tbody>${l.map((x) => { const n = x.validade ? dias(x.validade) : 999; return `<tr><td>${esc(nome(x.item_id))}${x.primeiro ? ' <span class="etq e-ok">sai primeiro</span>' : ''}<small>${esc(x.fornecedor || '')}</small></td><td data-l="Lote" class="sem-q">${esc(x.lote || 'sem lote')}</td><td data-l="Validade" class="${n < 0 ? 'deve' : n <= 30 ? 'tarde' : ''}">${x.validade ? dataBR(x.validade) : ''}<small>${prazo(x.validade)}</small></td><td class="d" data-l="Tem">${qtdBR(x.saldo)} ${esc(un(x.item_id))}</td><td class="d" data-l="Valor">${x.valor == null ? '' : brl(x.valor)}</td><td class="ac"><button class="bt bt-mini" data-a="vRastro" data-id="${x.id}">Para onde foi</button>${grava() && n < 0 ? `<button class="bt bt-mini bt-pri" data-a="vBaixa" data-id="${x.id}">Dar baixa</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>${l.length >= 1000 ? '<p class="dica">Mostrando os 1.000 que vencem primeiro.</p>' : ''}`
      : `<div class="vazio"><p>${vc.f === 'todos' ? 'Nenhum lote com saldo nesta unidade.' : `Nada ${vc.f === 'vencido' ? 'vencido' : `vencendo ${FX[vc.f][0].toLowerCase()}`} nesta unidade.`}</p><p>Para controlar, toque em Lote e validade ao lado do produto em <a href="#/entrada">Chegou mercadoria</a>.</p></div>`}
      <p class="dica">A venda e a baixa tiram primeiro do lote que vence antes. Valor pelo custo de entrada de cada lote.</p>`;
  },
  acoes: {
    denovo() { VC.zera(); desenhar(true); }, vFiltro(b) { vc.f = b.dataset.f; history.replaceState(null, '', '#/est-validade?f=' + vc.f); desenhar(true); },
    async vRastro(b) { const r = await S.api.rpc('lote', { p_lote: b.dataset.id }), l = r.lote, TIPO = { venda: 'Venda', perda: 'Baixa', ajuste: 'Contagem', transferencia: 'Transferência', devolucao: 'Voltou' };
      janela({ titulo: `Lote ${l.lote || 'sem número'}: ${nome(l.item_id)}`, botao: '', largo: true, corpo: `<dl class="fatos"><div><dt>Entrou</dt><dd>${qtdBR(l.entrou)} em ${dataBR(l.criado)}${l.fornecedor ? `, de ${esc(l.fornecedor)}` : ''}</dd></div><div><dt>Validade</dt><dd>${l.validade ? `${dataBR(l.validade)}, ${prazo(l.validade)}` : 'sem validade'}</dd></div><div><dt>Ainda tem</dt><dd>${qtdBR(l.saldo)}</dd></div></dl>
        ${r.saidas.length ? `<div class="rola"><table class="tab"><thead><tr><th>Data</th><th>Saída</th><th class="d">Qtd.</th><th>Pedido</th></tr></thead><tbody>${r.saidas.map((s) => `<tr><td>${dataBR(s.criado)}</td><td data-l="Saída">${TIPO[s.tipo] || esc(s.tipo)}<small>${esc(s.motivo || '')}</small></td><td class="d" data-l="Qtd.">${s.qtd < 0 ? '+' : ''}${qtdBR(Math.abs(s.qtd))}</td><td data-l="Pedido">${s.numero ? (s.pedido_id ? `<a href="#/pedido/${s.pedido_id}">${esc(s.numero)}</a>` : esc(s.numero)) : ''}${s.cliente ? `<small>${esc(s.cliente)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div><p class="dica">Se o fornecedor fizer recall deste lote, esta é a lista de quem levou.</p>` : '<p>Nada saiu deste lote ainda.</p>'}` }); },
    vBaixa(b) { const l = VC.d.lotes.find((x) => x.id === b.dataset.id);
      janela({ titulo: `Dar baixa: ${nome(l.item_id)}`, botao: 'Tirar do estoque', perigo: true, corpo: `<p>Lote ${esc(l.lote || 'sem número')}, ${prazo(l.validade)}. Sai do estoque como vencido e entra em Perdas do mês.</p><label>Quantidade<input name="q" inputmode="decimal" required value="${campoNum(l.saldo)}"></label><label>O que aconteceu<input name="obs" maxlength="150" placeholder="Opcional: descartado, devolvido ao fornecedor..."></label>`,
        async envia(d) { const q = num(d.q); if (!(q > 0)) throw new Error('Escreva a quantidade.'); await S.api.rpc('baixar_perda', { p_item: l.item_id, p_unidade: S.unidade, p_qtd: q, p_razao: 'vencido', p_obs: d.obs.trim() || null, p_lote: l.id }); VC.zera(); await feito(`${nome(l.item_id)}: ${qtdBR(q)} baixados como vencido`, 'saldos'); } }); },
    vImp() { const l = VC.d.lotes.filter((x) => item(x.item_id)); folhaP('Vencendo', `${unome(S.unidade)}, ${FX[vc.f][0].toLowerCase()}`, tabelaP([['Produto'], ['Lote'], ['Validade'], ['Tem', 1], ['Valor', 1], ['Conferido']], l.map((x) => [esc(nome(x.item_id)), esc(x.lote || ''), `${x.validade ? dataBR(x.validade) : ''} ${prazo(x.validade)}`, qtdBR(x.saldo), x.valor == null ? '' : brl(x.valor), '____']))); },
  },
};

// ---------------------------------------------------------------- E5: transferência entre unidades, a caminho até o destino confirmar
const tf = { aba: 'chegando' }; let N = null;
const TF = fonte('est-transf', () => S.api.rpc('transferencias', { p_espaco: S.espaco, p_unidade: S.unidade }));
const valorT = (t) => r2(t.itens.reduce((a, i) => a + Number(i.qtd) * Number(i.custo || 0), 0));
const transf = {
  get editando() { return !!N?.itens.length; },
  entra({ q }) { if (q.get('novo')) N ||= { destino: '', itens: [], obs: '' }; else if (!N?.itens.length) N = null; TF.zera(); },
  render() {
    const t = 'Transferências'; if (!tem('unidades')) return trava(t, 'unidades', 'Manda produto de uma unidade para outra: sai de uma, fica a caminho e só entra na outra quando ela confirma o que chegou. Diferença fica registrada.');
    const outras = S.D.unidades.filter((u) => u.ativa && u.id !== S.unidade);
    if (N) return this.nova(outras);
    const st = TF.pega(S.unidade + (S.D.saldos?.length || 0)), dir = grava() ? `<a class="bt bt-pri" href="#/est-transf?novo=1">Nova transferência</a>` : ''; if (!st.d) return cab(t, esc(unome(S.unidade)), dir) + espera(st);
    if (st.d.unidades.length < 2) return `${cab(t)}<div class="vazio"><p>Só tem uma unidade cadastrada. Para mandar produto de uma loja ou depósito para outro, cadastre a segunda em Administração, Unidades.</p>${pode('admin') ? '<a class="bt" href="#/ajustes?aba=unidades">Cadastrar unidade</a>' : ''}</div>`;
    const l = st.d.lista, ch = l.filter((x) => x.etapa === 'caminho' && x.destino === S.unidade), en = l.filter((x) => x.etapa === 'caminho' && x.origem === S.unidade), fim = l.filter((x) => x.etapa !== 'caminho'), mostra = { chegando: ch, enviadas: en, encerradas: fim }[tf.aba];
    return `${cab(t, `${esc(unome(S.unidade))}. Produto enviado fica a caminho até quem recebe conferir.`, dir)}<div class="abas" role="group" aria-label="Transferências">${[['chegando', `Chegando (${ch.length})`], ['enviadas', `Enviadas (${en.length})`], ['encerradas', 'Encerradas']].map(([k, n]) => `<button data-a="tAba" data-k="${k}" aria-pressed="${tf.aba === k}">${n}</button>`).join('')}</div>
      ${mostra.length ? `<div class="rola"><table class="tab"><thead><tr><th>Nº</th><th>De → para</th><th>Enviada</th><th>Produtos</th><th class="d">Valor</th><th>Situação</th><th></th></tr></thead><tbody>${mostra.map((x) => `<tr><td><b>Nº ${x.numero}</b></td><td data-l="Caminho">${esc(unome(x.origem))} → ${esc(unome(x.destino))}${x.obs ? `<small>${esc(x.obs)}</small>` : ''}</td><td data-l="Enviada">${dataBR(x.enviado_em)}<small>${esc(pessoa(x.enviado_por))}</small></td><td data-l="Produtos">${x.itens.slice(0, 3).map((i) => `${qtdBR(i.qtd)} ${esc(nome(i.item_id))}`).join(', ')}${x.itens.length > 3 ? ` e mais ${x.itens.length - 3}` : ''}</td><td class="d" data-l="Valor">${brl(valorT(x))}</td><td data-l="Situação">${x.etapa === 'caminho' ? '<span class="etq e-olho">A caminho</span>' : x.etapa === 'cancelada' ? '<span class="etq">Cancelada</span>' : Number(x.falta_valor) > 0 ? `<span class="etq e-ruim">Chegou com falta</span><small>${brl(x.falta_valor)} em ${dataBR(x.recebido_em)}</small>` : `<span class="etq e-ok">Chegou certo</span><small>${dataBR(x.recebido_em)}</small>`}</td><td class="ac">${x.etapa === 'caminho' && x.destino === S.unidade && grava() ? `<button class="bt bt-mini bt-pri" data-a="tReceber" data-id="${x.id}">Conferir chegada</button>` : ''}<button class="bt bt-mini" data-a="tGuia" data-id="${x.id}">Guia</button>${x.etapa === 'caminho' && x.origem === S.unidade && grava() ? `<button class="bt bt-mini" data-a="tCancela" data-id="${x.id}">Cancelar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : `<p class="vazio">${{ chegando: 'Nada a caminho desta unidade.', enviadas: 'Nada enviado daqui esperando chegar.', encerradas: 'Nenhuma transferência encerrada nos últimos 120 dias.' }[tf.aba]}</p>`}`;
  },
  nova(outras) {
    if (!N.destino && outras.length === 1) N.destino = outras[0].id;
    return `${cab('Nova transferência', `Sai de ${esc(unome(S.unidade))} agora e entra no destino quando ele conferir.`)}<form class="talao" data-f="transf" novalidate><div class="dois"><div class="campo"><span class="rot">Sai de</span><p class="fixo">${esc(unome(S.unidade))}</p></div><label>Vai para<select data-tn="destino" required><option value="">Escolha a unidade</option>${outras.map((u) => `<option value="${u.id}" ${u.id === N.destino ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></label></div>
      <div data-busca="tprod" data-vazio="1" class="add"><label class="so-leitor" for="tpi">Adicionar produto</label>${ico('mais')}<input id="tpi" autocomplete="off" placeholder="Leia o código ou escreva o nome do produto"><ul hidden></ul></div>
      ${N.itens.length ? `<div class="rola"><table class="itens"><thead><tr><th>Produto</th><th class="d">Tem aqui</th><th class="d">Enviar</th><th></th></tr></thead><tbody>${N.itens.map((i, n) => `<tr><td>${esc(nome(i.id))}</td><td class="d nada" data-l="Tem aqui">${qtdBR(saldo(i.id))} ${esc(un(i.id))}</td><td class="d" data-l="Enviar"><label class="so-leitor" for="tq${n}">Enviar</label><input id="tq${n}" class="curto" data-tq="${n}" inputmode="decimal" value="${campoNum(i.qtd)}"></td><td><button type="button" class="bt-ico" data-a="tTira" data-n="${n}" aria-label="Tirar ${esc(nome(i.id))}">${ico('x')}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="nada">Coloque os produtos que vão sair.</p>'}
      <label>Observação<input data-tn="obs" maxlength="300" value="${esc(N.obs)}" placeholder="Opcional: quem leva, em qual carro"></label>
      <footer><button class="bt bt-pri" type="submit">Enviar ${N.itens.length ? plural(N.itens.length, 'produto', 'produtos') : ''}</button><button class="link" type="button" data-a="tSai">Desistir</button></footer></form>`;
  },
  buscas: { tprod: (t) => prods().filter((i) => saldo(i.id) > 0 && (!t || acha(t, i.nome, i.codigo))).slice(0, 8).map((i) => ({ id: i.id, nome: i.nome, det: `tem ${qtdBR(saldo(i.id))} ${i.unidade}` })) },
  escolhe: { tprod(id, _, inp) { inp.value = ''; const j = N.itens.find((x) => x.id === id); if (j) j.qtd += 1; else N.itens.push({ id, qtd: 1 }); desenhar(true); $(`#tq${N.itens.findIndex((x) => x.id === id)}`)?.select(); } },
  digita(t) { if (t.dataset.tq) N.itens[t.dataset.tq].qtd = num(t.value); else if (t.dataset.tn) N[t.dataset.tn] = t.value; },
  muda(t) { if (t.dataset.tn) N[t.dataset.tn] = t.value; },
  acoes: {
    denovo() { TF.zera(); desenhar(true); }, tAba(b) { tf.aba = b.dataset.k; desenhar(true); }, tTira(b) { N.itens.splice(Number(b.dataset.n), 1); desenhar(true); }, tSai() { N = null; ir('#/est-transf'); },
    tReceber(b) { const x = TF.d.lista.find((y) => y.id === b.dataset.id);
      janela({ titulo: `Conferir a transferência ${x.numero}`, botao: 'Confirmar o que chegou', largo: true, corpo: `<p>De ${esc(unome(x.origem))}, enviada em ${dataBR(x.enviado_em)}${x.obs ? `: ${esc(x.obs)}` : ''}. Escreva o que chegou de verdade; o que faltar fica registrado como perda de ${esc(unome(x.origem))}.</p><div class="rola"><table class="tab"><thead><tr><th>Produto</th><th class="d">Saiu</th><th class="d">Chegou</th><th>Se faltou, por quê</th></tr></thead><tbody>${x.itens.map((i) => `<tr><td>${esc(nome(i.item_id))}${i.lotes?.length ? `<small>${i.lotes.map((l) => `${esc(l.lote || 'sem lote')}${l.validade ? ` (${dataBR(l.validade)})` : ''}`).join(', ')}</small>` : ''}</td><td class="d" data-l="Saiu">${qtdBR(i.qtd)}</td><td class="d" data-l="Chegou"><label class="so-leitor" for="rq${i.item_id}">Chegou</label><input id="rq${i.item_id}" class="curto" name="q_${i.item_id}" inputmode="decimal" value="${campoNum(i.qtd)}"></td><td data-l="Motivo"><label class="so-leitor" for="rr${i.item_id}">Motivo</label><select id="rr${i.item_id}" name="r_${i.item_id}">${opRazoes('', 'Perda')}</select></td></tr>`).join('')}</tbody></table></div><label>Observação da chegada<input name="obs" maxlength="300" placeholder="Opcional: caixa amassada, veio no dia seguinte"></label>`,
        async envia(d) { const it = x.itens.map((i) => { const q = num(d['q_' + i.item_id]); if (q > Number(i.qtd)) throw new Error(`${nome(i.item_id)}: chegou mais do que saiu. Confira.`); if (q < 0) throw new Error('Confira as quantidades.'); return { item_id: i.item_id, qtd: q, razao: d['r_' + i.item_id] || undefined }; });
          const r = await S.api.rpc('receber_transferencia', { p_transf: x.id, p: { itens: it, obs: d.obs.trim() || null } }); TF.zera(); await feito(r.diferentes ? `Recebida com diferença em ${plural(r.diferentes, 'produto', 'produtos')}: ${brl(r.falta_valor)}` : 'Transferência recebida: chegou tudo', 'saldos'); } }); },
    async tCancela(b) { const x = TF.d.lista.find((y) => y.id === b.dataset.id); if (!(await confirma(`Cancelar a transferência ${x.numero}?`, `Os produtos voltam para o estoque de ${unome(x.origem)}. Use quando a mercadoria nem saiu.`, 'Cancelar transferência'))) return; await S.api.rpc('cancelar_transferencia', { p_transf: x.id }); TF.zera(); await feito(`Transferência ${x.numero} cancelada`, 'saldos'); },
    tGuia(b) { const x = TF.d.lista.find((y) => y.id === b.dataset.id), rc = Object.fromEntries((x.recebidos || []).map((r) => [r.item_id, r]));
      folhaP(`Transferência ${x.numero}`, `${unome(x.origem)} para ${unome(x.destino)}`, `<p>Enviada em ${dataBR(x.enviado_em)} por ${esc(pessoa(x.enviado_por))}.${x.obs ? ` ${esc(x.obs)}` : ''}</p>${tabelaP([['Produto'], ['Lote'], ['Saiu', 1], ['Chegou', 1]], x.itens.map((i) => [esc(nome(i.item_id)), esc((i.lotes || []).map((l) => l.lote || '').filter(Boolean).join(', ')), `${qtdBR(i.qtd)} ${esc(un(i.item_id))}`, rc[i.item_id] ? qtdBR(rc[i.item_id].chegou) : '________']))}<p>Entregue por ______________________ &nbsp; Recebido por ______________________</p>`); },
  },
  envia: { async transf() { if (document.activeElement?.id === 'tpi') return; if (!N.destino) throw new Error('Escolha para qual unidade vai.'); if (!N.itens.length) throw new Error('Coloque pelo menos um produto.');
    const ruim = N.itens.find((i) => !(i.qtd > 0) || i.qtd > saldo(i.id)); if (ruim) throw new Error(`${nome(ruim.id)}: ${ruim.qtd > 0 ? `só tem ${qtdBR(saldo(ruim.id))} aqui` : 'quantidade zerada'}.`);
    await S.api.rpc('transferir', { p_espaco: S.espaco, p: { origem: S.unidade, destino: N.destino, itens: N.itens.map((i) => ({ item_id: i.id, qtd: i.qtd })), obs: N.obs.trim() || null } }); const d = unome(N.destino); N = null; tf.aba = 'enviadas'; TF.zera(); await feito(`Enviado para ${d}: fica a caminho até lá conferirem`, 'saldos'); ir('#/est-transf'); } },
};

export const rotas = { 'est-revisar': ['Estoque para revisar', 'olho', revisar], 'est-custos': ['Histórico de custo', 'contas', custos], 'est-perdas': ['Perdas do mês', 'urgente', perdas], 'est-validade': ['Vencendo', 'agenda', validade], 'est-transf': ['Transferências', 'repete', transf] };
export const menu = [['est-revisar', 'Estoque para revisar', 'olho', 'estoque'], ['est-validade', 'Vencendo', 'agenda', 'estoque'], ['est-perdas', 'Perdas do mês', 'urgente', 'estoque'], ['est-custos', 'Histórico de custo', 'contas', 'estoque'], ['est-transf', 'Transferências', 'repete', 'unidades']];

// ---------------------------------------------------------------- demonstração: cada função aparece com conteúdo
export async function demo(api, { ESPACO, plano, db }) {
  if (plano === 'essencial') return;
  const H = hoje(), us = await api.listar('unidades', { ordem: [['criado']] }), u = us[0].id, u2 = us[1]?.id;
  const quando = async (d, f) => { const t0 = (await db.query('select clock_timestamp() t')).rows[0].t; await f(); const s = 'set %c = %c + $1 * interval \'1 day\' where %c >= $2';
    for (const [tb, c] of [['ans_custo_hist', 'criado'], ['ans_movimentos', 'criado'], ['ans_perdas', 'criado'], ['ans_lotes', 'criado'], ['ans_lote_saidas', 'criado'], ['ans_contado', 'em'], ['ans_transferencias', 'enviado_em']]) await db.query(`update ${tb} ${s.replaceAll('%c', c)}`, [d, t0]);
    await db.query("update ans_transferencias set recebido_em = recebido_em + $1 * interval '1 day' where recebido_em >= $2", [d, t0]); };
  await db.query("update ans_movimentos set criado = now() - interval '200 days' where espaco = $1 and motivo = 'Estoque inicial'", [ESPACO]);
  const novos = [['Gás refrigerante R-410A 11 kg', 690, 'Gás', 4], ['Limpador de serpentina 5 L', 119, 'Limpeza', 0], ['Bactericida para ar-condicionado 1 L', 54, 'Limpeza', 6], ['Dreno de 1/2 polegada', 9, 'Peças', 0], ['Fita isolante para tubulação', 12, 'Peças', 0]];
  for (const [nome, preco, categoria, minimo] of novos) await api.inserir('itens', { tipo: 'produto', nome, preco, categoria, minimo, unidade: 'un' });
  const I = Object.fromEntries((await api.listar('itens')).map((x) => [x.nome, x.id])), ent = (itens, fornecedor, extra = {}) => api.rpc('entrada', { p_espaco: ESPACO, p: { tipo: 'compra', unidade_id: u, fornecedor, itens, ...extra } });
  // E1: o split subiu 15% na última entrada; o filtro caiu
  await quando(-150, () => ent([{ item_id: I['Split 12.000 BTU inverter'], qtd: 4, custo: 1690 }, { item_id: I['Kit tubulação 3 m'], qtd: 6, custo: 104 }], 'Distribuidora Polar'));
  await quando(-95, () => ent([{ item_id: I['Split 12.000 BTU inverter'], qtd: 3, custo: 1720 }, { item_id: I['Filtro de ar lavável'], qtd: 20, custo: 16 }], 'Distribuidora Polar'));
  await quando(-40, () => ent([{ item_id: I['Split 12.000 BTU inverter'], qtd: 3, custo: 1780 }, { item_id: I['Kit tubulação 3 m'], qtd: 5, custo: 118 }], 'Peças do Sul'));
  await quando(-10, () => ent([{ item_id: I['Filtro de ar lavável'], qtd: 30, custo: 12.4 }], 'Peças do Sul'));
  await quando(-6, () => ent([{ item_id: I['Split 12.000 BTU inverter'], qtd: 2, custo: 2050 }], 'Distribuidora Polar'));
  // E4: lotes com validade, um já vencido
  const v = (d) => maisDias(H, d);
  await quando(-150, () => ent([{ item_id: I['Limpador de serpentina 5 L'], qtd: 3, custo: 62, lote: 'LS-0912', validade: v(-4) }], 'Química Limpa'));
  await quando(-100, () => ent([{ item_id: I['Gás refrigerante R-410A 11 kg'], qtd: 6, custo: 520, lote: 'RF2311', validade: v(18) }], 'Distribuidora Polar'));
  await quando(-80, () => ent([{ item_id: I['Bactericida para ar-condicionado 1 L'], qtd: 10, custo: 28, lote: 'BC77', validade: v(27) }], 'Química Limpa'));
  await quando(-50, () => ent([{ item_id: I['Limpador de serpentina 5 L'], qtd: 6, custo: 64, lote: 'LS-1103', validade: v(52) }], 'Química Limpa'));
  await quando(-25, () => ent([{ item_id: I['Bactericida para ar-condicionado 1 L'], qtd: 12, custo: 29, lote: 'BC81', validade: v(85) }], 'Química Limpa'));
  await quando(-20, () => ent([{ item_id: I['Gás refrigerante R-410A 11 kg'], qtd: 8, custo: 545, lote: 'RF2402', validade: v(200) }], 'Distribuidora Polar'));
  // venda de balcão: sai do lote que vence primeiro; o dreno foi vendido sem nunca ter entrado
  await api.rpc('vender', { p_espaco: ESPACO, p: { titulo: 'Balcão', unidade_id: u, itens: [{ item_id: I['Bactericida para ar-condicionado 1 L'], descricao: 'Bactericida para ar-condicionado 1 L', qtd: 3, preco: 54 }, { item_id: I['Dreno de 1/2 polegada'], descricao: 'Dreno de 1/2 polegada', qtd: 4, preco: 9 }] }, p_pagamentos: [{ valor: 198, forma: 'pix' }] });
  await ent([{ item_id: I['Fita isolante para tubulação'], qtd: 20, custo: '' }], 'Peças do Sul');
  // E7: perdas com motivo, neste mês e no anterior
  const baixa = (d, n, q, r, obs) => quando(d, () => api.rpc('baixar_perda', { p_item: I[n], p_unidade: u, p_qtd: q, p_razao: r, p_obs: obs }));
  await baixa(-40, 'Suporte para condensadora', 2, 'perda', 'Não achado no depósito');
  await baixa(-36, 'Kit tubulação 3 m', 1, 'quebra', 'Amassado na descarga');
  await baixa(-12, 'Suporte para condensadora', 1, 'quebra', 'Caiu da prateleira');
  await baixa(-8, 'Controle remoto universal', 1, 'furto', 'Sumiu do balcão');
  await baixa(-5, 'Filtro de ar lavável', 2, 'uso_interno', 'Troca no carro da equipe');
  const ls = (await db.query("select id from ans_lotes where lote = 'LS-0912'")).rows[0].id;
  await quando(-2, () => api.rpc('baixar_perda', { p_item: I['Limpador de serpentina 5 L'], p_unidade: u, p_qtd: 1, p_razao: 'vencido', p_obs: 'Galão aberto e vencido', p_lote: ls }));
  // contagem com falta e sobra: tira esses da lista de contagem antiga
  const tem0 = async (n) => Number((await db.query('select qtd from ans_saldos where item_id = $1 and unidade_id = $2', [I[n], u])).rows[0]?.qtd || 0);
  const c = { f: await tem0('Filtro de ar lavável'), s: await tem0('Suporte para condensadora'), k: await tem0('Kit tubulação 3 m') };
  await quando(-4, () => api.rpc('entrada', { p_espaco: ESPACO, p: { tipo: 'ajuste', unidade_id: u, itens: [{ item_id: I['Filtro de ar lavável'], qtd: c.f - 3, razao: 'erro_contagem' }, { item_id: I['Suporte para condensadora'], qtd: c.s }, { item_id: I['Kit tubulação 3 m'], qtd: c.k + 1 }] } }));
  if (!u2) return;
  // E5: uma recebida com falta, uma a caminho de cada lado
  await quando(-6, async () => { const t = await api.rpc('transferir', { p_espaco: ESPACO, p: { origem: u, destino: u2, itens: [{ item_id: I['Gás refrigerante R-410A 11 kg'], qtd: 2 }, { item_id: I['Filtro de ar lavável'], qtd: 5 }, { item_id: I['Suporte para condensadora'], qtd: 3 }], obs: 'Levado pelo Jonas' } });
    await api.rpc('receber_transferencia', { p_transf: t, p: { itens: [{ item_id: I['Filtro de ar lavável'], qtd: 4, razao: 'quebra' }], obs: 'Uma caixa veio amassada' } }); });
  await quando(-1, () => api.rpc('transferir', { p_espaco: ESPACO, p: { origem: u, destino: u2, itens: [{ item_id: I['Split 12.000 BTU inverter'], qtd: 1 }, { item_id: I['Kit tubulação 3 m'], qtd: 2 }, { item_id: I['Bactericida para ar-condicionado 1 L'], qtd: 4 }], obs: 'Vai na van da manhã' } }));
  await api.rpc('transferir', { p_espaco: ESPACO, p: { origem: u2, destino: u, itens: [{ item_id: I['Controle remoto universal'], qtd: 2 }] } });
}
