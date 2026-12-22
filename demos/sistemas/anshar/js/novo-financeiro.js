// Anshar · funções novas de Financeiro (21/12/2026), cada uma nascida de uma reclamação (pesquisa-2/).
// F1 Comissões (R50) · F5 Quem me deve e régua de cobrança · F4 Orçamento do mês por categoria · F10 Fechamento por pessoa · F9 Lucro por pedido.
// rotas: id -> [nome, ícone, tela]. O plano é conferido dentro de cada tela (e de novo no banco); o menu mostra o cadeado.
import { esc, ico, brl, num, r2, hoje, maisDias, dataBR, dataCurta, horaBR, MESES, janela, confirma, plural, qtdBR, toast, baixarCSV, campoNum, zap, acha } from './util.js';
import { S, por, pode, tem, avatar, opcoesForma, FORMAS, PLANOS, planoDe, amigavel, nomePessoa, quemPaga } from './ponte.js'; import { opcaoGarantia } from './geral9.js';
import { feito, desenhar, filtrando } from './app.js';
import { mais, folhaP, tabelaP, assinar } from './extra.js';
import { pixMensagem } from './geral8-regras.js'; import { botaoPix } from './geral8.js';

// ---------------------------------------------------------------- peças comuns
const MES = () => hoje().slice(0, 7);
const nomeMes = (m) => { const [a, n] = m.split('-').map(Number); return `${MESES[n - 1]} de ${a}`; };
const aqui = (id) => location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] === id;
const pct = (v) => `${qtdBR(Math.round(Number(v) * 10) / 10)}%`;
const assinado = (v) => (Number(v) > 0 ? '+' : Number(v) < 0 ? '−' : '') + brl(Math.abs(Number(v)));
const umaUn = () => S.D.unidades.filter((u) => u.ativa).length < 2;
const carregando = (titulo, erro) => `<header class="cab"><h1>${titulo}</h1></header><p class="vazio">${erro ? esc(erro) : 'Carregando…'}</p>${erro ? '<button class="bt" data-recarrega>Tentar de novo</button>' : ''}`;
// tela de plano: igual à das outras telas que o plano não tem
const trancado = (titulo, texto, rec) => { const p = PLANOS[planoDe(rec)]; return `<h1>${titulo}</h1><div class="vazio"><p>${texto}</p><p>Faz parte do plano ${p.nome}, R$ ${p.mensal} por mês. Tudo o que você já cadastrou continua igual.</p>${pode('dono') ? '<a class="bt bt-pri" href="#/ajustes?aba=plano">Ver os planos</a>' : ''}</div>`; };
const campoMes = (v) => `<label class="nf-mes"><span class="so-leitor">Mês</span><input type="month" data-mes value="${v}" max="${MES()}" min="2020-01"></label>`;
const lerDe = (st, id, f) => async () => { try { Object.assign(st, await f(), { erro: '' }); } catch (e) { st.erro = amigavel(e); } if (aqui(id)) desenhar(true); };

// ================================================================ F1 · Comissões
const CM = { mes: MES(), quem: '', d: null, ext: null, regras: [], erro: '' };
const lerCm = lerDe(CM, 'comissao', async () => {
  const a = { p_espaco: S.espaco, p_mes: CM.mes + '-01' };
  const [d, ext, regras] = await Promise.all([S.api.rpc('comissoes_mes', a), CM.quem ? S.api.rpc('comissoes_mes', { ...a, p_usuario: CM.quem }) : null, S.api.listar('comissao_regras')]);
  return { d, ext, regras };
});
const BASES = { venda: 'sobre o vendido', lucro: 'sobre o lucro', fixo: 'por unidade' };
const regraTxt = (g) => (g.base === 'fixo' ? `${brl(g.valor)} por unidade` : `${qtdBR(g.pct)}% ${BASES[g.base]}`);
const quemRegra = (g) => `${g.usuario ? esc(nomePessoa(g.usuario)) : 'Todas as pessoas'}, ${g.item_id ? esc(por('itens', g.item_id)?.nome || 'item apagado') : 'tudo o que vender'}`;
function editarRegra() {
  janela({ titulo: 'Nova regra de comissão', botao: 'Salvar regra', corpo: `<div class="dois"><label>Pessoa<select name="usuario"><option value="">Todas as pessoas</option>${S.ctx.equipe.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select></label>
    <label>Produto ou serviço<select name="item_id"><option value="">Tudo o que vender</option>${S.D.itens.filter((i) => i.ativo).map((i) => `<option value="${i.id}">${esc(i.nome)}</option>`).join('')}</select></label></div>
    <label>Calcular<select name="base"><option value="venda">Sobre o vendido (já sem desconto e devolução)</option><option value="lucro">Sobre o lucro (vendido menos custo e custos extras)</option><option value="fixo">Valor fixo por unidade vendida</option></select></label>
    <label data-pct>Porcentagem<input name="pct" inputmode="decimal" placeholder="Ex.: 3"></label><label data-val hidden>Reais por unidade<input name="valor" inputmode="decimal" placeholder="Ex.: 40,00"></label>
    <p class="dica">Vence a regra mais específica: a do item para a pessoa, depois a do item, depois a da pessoa e, por último, a porcentagem do cadastro dela. O extrato mostra qual regra valeu em cada linha.</p>`,
  aoAbrir(d) { const b = d.querySelector('[name=base]'); b.onchange = () => { const f = b.value === 'fixo'; d.querySelector('[data-pct]').hidden = f; d.querySelector('[data-val]').hidden = !f; }; },
  async envia(d) { if (d.base === 'fixo' && !d.item_id) throw new Error('Valor fixo é por produto ou serviço: escolha qual.'); if (!d.usuario && !d.item_id) throw new Error('Escolha a pessoa, o produto ou os dois.');
    await S.api.rpc('salvar_regra_comissao', { p_espaco: S.espaco, p: { usuario: d.usuario || null, item_id: d.item_id || null, base: d.base, pct: d.base === 'fixo' ? null : num(d.pct), valor: d.base === 'fixo' ? num(d.valor) : null } }); toast('Regra salva'); await lerCm(); } });
}
function pagarComissao(p) {
  janela({ titulo: `Pagar comissão de ${p.nome}`, botao: 'Pagar comissão', corpo: `<p>Liberado para pagar em ${nomeMes(CM.mes)}: <b>${brl(p.a_pagar)}</b>. Vira uma conta paga na categoria Comissões e sai do “a pagar” do extrato.</p>${Number(p.a_descontar) > 0 ? `<p class="aviso-p"><b>${brl(p.a_descontar)} a descontar:</b> foi pago a mais em outro mês, por estorno ou devolução. O desconto entra sozinho: sai do caixa só ${brl(Math.max(0, r2(p.a_pagar - p.a_descontar)))} se você quitar os ${brl(p.a_pagar)}.</p>` : ''}
    <div class="dois"><label>Valor<input name="valor" inputmode="decimal" required value="${campoNum(p.a_pagar)}"></label><label>Como<select name="forma">${opcoesForma('pix')}<option value="depois">Lançar para pagar depois</option></select></label></div><label data-venc hidden>Pagar em<input type="date" name="venc" value="${maisDias(hoje(), 5)}"></label>`,
  aoAbrir(d) { const f = d.querySelector('[name=forma]'); f.onchange = () => { d.querySelector('[data-venc]').hidden = f.value !== 'depois'; }; },
  async envia(d) { const depois = d.forma === 'depois'; await S.api.rpc('pagar_comissao', { p_espaco: S.espaco, p_usuario: p.usuario, p_mes: CM.mes + '-01', p_valor: r2(num(d.valor)), p_forma: depois ? null : d.forma, p_vencimento: depois ? d.venc : null });
    await feito(depois ? 'Conta a pagar criada' : 'Comissão paga', 'lancamentos'); await lerCm(); } });
}
function dividir(l) {
  const op = (sel) => `<option value="">Ninguém</option>${S.ctx.equipe.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}`;
  janela({ titulo: `Dividir a comissão do pedido ${l.numero}`, botao: 'Salvar divisão', corpo: `<p>${esc(l.titulo)}${l.cliente ? `, ${esc(l.cliente)}` : ''}. As partes somam 100%.</p>${[[CM.quem, 70], ['', 30], ['', '']].map(([u, v], i) => `<div class="dois"><label>Pessoa ${i + 1}<select name="u${i}">${op(u)}</select></label><label>Parte (%)<input name="p${i}" inputmode="decimal" value="${v}"></label></div>`).join('')}
    <label class="caixinha"><input type="checkbox" name="tira"><span>Tirar a divisão<small>A comissão volta toda para o responsável do pedido.</small></span></label>`,
  async envia(d) { const partes = d.tira ? [] : [0, 1, 2].filter((i) => d['u' + i]).map((i) => ({ usuario: d['u' + i], parte: num(d['p' + i]) })); await S.api.rpc('dividir_comissao', { p_pedido: l.pedido_id, p_partes: partes }); toast(partes.length ? 'Comissão dividida' : 'Divisão tirada'); await lerCm(); } });
}
const comissao = {
  entra() { CM.d = null; lerCm(); },
  render() {
    if (!tem('financeiro')) return trancado('Comissões', 'Comissão de cada pessoa calculada sozinha, liberada quando o cliente paga, sem devolução e desconto, com extrato e botão de pagar.', 'financeiro');
    if (!CM.d) return carregando('Comissões', CM.erro);
    const L = CM.d.pessoas, s = (k) => r2(L.reduce((t, p) => t + Number(p[k]), 0)), x = CM.ext?.pessoas?.[0], gestao = pode('gestao') && S.ctx.grava;
    const linhas = CM.ext?.linhas || [], pgs = CM.ext?.pagamentos || [];
    return `<header class="cab"><h1>Comissões</h1><div class="cab-dir">${campoMes(CM.mes)}${mais([['csvCm', 'Baixar planilha', 'baixar'], ['imprCm', 'Imprimir o mês', 'imprimir']])}${gestao ? `<button class="bt" data-a="regra">${ico('mais')}Nova regra</button>` : ''}</div></header>
    <div class="tres-n"><div><b>${brl(s('comissao'))}</b><span>comissão de ${nomeMes(CM.mes)}</span></div><div><b>${brl(s('liberado'))}</b><span>liberada: o cliente já pagou</span></div><div><b>${brl(s('pago') + s('agendado'))}</b><span>paga ou lançada para pagar</span></div><div><b class="${s('a_pagar') > 0 ? 'deve' : ''}">${brl(s('a_pagar'))}</b><span>falta pagar à equipe</span></div></div>
    <div class="dia"><div>
    <section class="bloco"><h2>Por pessoa <span>${plural(L.length, 'pessoa', 'pessoas')}</span></h2>${L.length ? `<div class="rola"><table class="tab nf-t nf-cm"><thead><tr><th>Pessoa</th><th class="d">Pedidos</th><th class="d">Vendido</th><th class="d">Comissão</th><th class="d">Liberada</th><th class="d">Paga</th><th class="d">A pagar</th><th></th></tr></thead><tbody>
      ${L.map((p) => `<tr class="${CM.quem === p.usuario ? 'nf-sel' : ''}"><td><span class="com-av">${avatar(p.usuario, 'mini')}<b>${esc(p.nome)}</b></span>${Number(p.devolvido) > 0 ? `<small>${brl(p.devolvido)} devolvido, fora da conta</small>` : ''}</td><td class="d" data-l="Pedidos">${p.pedidos}</td><td class="d" data-l="Vendido">${brl(p.vendido)}</td><td class="d" data-l="Comissão">${brl(p.comissao)}</td>
        <td class="d" data-l="Liberada">${brl(p.liberado)}${Number(p.falta_cliente) > 0 ? `<small>${brl(p.falta_cliente)} espera o cliente</small>` : ''}${Number(p.em_garantia) > 0 ? `<small>${brl(p.em_garantia)} a liberar, em garantia</small>` : ''}</td><td class="d" data-l="Paga">${brl(Number(p.pago) + Number(p.agendado))}${Number(p.agendado) > 0 ? `<small>${brl(p.agendado)} para pagar</small>` : ''}</td><td class="d ${Number(p.a_pagar) < 0 ? 'deve' : ''}" data-l="A pagar"><b>${brl(p.a_pagar)}</b>${Number(p.a_pagar) < 0 ? '<small>pago a mais: desconte no próximo</small>' : ''}${Number(p.a_descontar) > 0 ? `<small class="deve">${brl(p.a_descontar)} a descontar de outro mês</small>` : ''}</td>
        <td class="nf-acoes"><button class="link" data-a="extrato" data-id="${p.usuario}">${CM.quem === p.usuario ? 'Fechar extrato' : 'Ver extrato'}</button>${Number(p.a_pagar) > 0.004 && S.ctx.grava ? `<button class="bt bt-mini bt-pri" data-a="pagar" data-id="${p.usuario}">Pagar comissão</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : `<p class="vazio">Nenhum pedido entregue com comissão em ${nomeMes(CM.mes)}.</p>`}</section>
    </div><aside><section class="bloco"><h2>Regras <span>${CM.regras.length}</span></h2>${CM.regras.length ? `<ul class="curta">${CM.regras.map((g) => `<li><span><b>${quemRegra(g)}</b><small>${regraTxt(g)}</small></span>${gestao ? `<button class="link perigo" data-a="tiraRegra" data-id="${g.id}">Apagar</button>` : ''}</li>`).join('')}</ul>` : '<p class="nada">Sem regra: vale a porcentagem do cadastro de cada pessoa, sobre o vendido.</p>'}${gestao ? '<button class="bt bt-cheio" data-a="regra">Nova regra</button>' : ''}</section>${opcaoGarantia()}
    <p class="dica">A comissão só fica liberada na proporção do que o cliente já pagou. Desconto e devolução saem da conta sozinhos. Quem é dono do pedido é o responsável; sem responsável, quem criou.</p></aside></div>
    ${x ? `<section class="bloco" id="nf-extrato"><h2>Extrato de ${esc(x.nome)}, ${nomeMes(CM.mes)} <span>${brl(x.comissao)}</span></h2><div class="cab-dir">${Number(x.a_pagar) > 0.004 && S.ctx.grava ? `<button class="bt bt-pri" data-a="pagar" data-id="${x.usuario}">Pagar ${brl(x.a_pagar)}</button>` : ''}<button class="bt" data-a="imprExt">${ico('imprimir')}Imprimir extrato</button></div>
      <div class="rola"><table class="tab nf-t"><thead><tr><th>Pedido</th><th>Item</th><th class="d">Vendido</th><th class="d">Base</th><th>Regra que valeu</th><th class="d">Comissão</th><th class="d">Liberada</th>${gestao ? '<th></th>' : ''}</tr></thead><tbody>
      ${linhas.map((l) => `<tr><td><a href="#/pedido/${l.pedido_id}">Nº ${l.numero}</a> ${esc(l.titulo)}<small>${dataBR(l.dia)}${l.cliente ? `, ${esc(l.cliente)}` : ''}</small></td><td data-l="Item">${esc(l.item)}${Number(l.devolvido) > 0 ? `<small class="deve">${brl(l.devolvido)} devolvido</small>` : ''}</td><td class="d" data-l="Vendido">${brl(l.venda)}</td>
        <td class="d" data-l="Base">${l.tipo === 'fixo' ? `${qtdBR(l.base)} un.` : l.base == null ? '—' : brl(l.base)}</td><td data-l="Regra">${esc(l.regra)}<small>${l.tipo === 'fixo' ? `${brl(l.pct)} por unidade` : `${qtdBR(l.pct)}% ${BASES[l.tipo]}`}${Number(l.parte) < 100 ? `, parte de ${qtdBR(l.parte)}%` : ''}</small></td>
        <td class="d" data-l="Comissão">${brl(l.comissao)}</td><td class="d" data-l="Liberada">${brl(l.liberado)}${Number(l.pago_cliente) < 100 ? `<small>cliente pagou ${l.pago_cliente}%</small>` : ''}${l.garantia_ate ? `<small>a liberar depois de ${dataBR(l.garantia_ate)}</small>` : ''}</td>${gestao ? `<td><button class="link" data-a="divide" data-i="${linhas.indexOf(l)}">Dividir</button></td>` : ''}</tr>`).join('') || `<tr><td colspan="8" class="nada">Nada neste mês.</td></tr>`}</tbody></table></div>
      ${pgs.length ? `<h3 class="nf-h3">Pagamentos</h3><ul class="curta">${pgs.map((g) => `<li><span>${brl(g.valor)}<small>${g.devolvido ? 'devolvido, voltou para o a pagar' : g.pago_em ? `pago em ${dataBR(g.pago_em)}, ${FORMAS[g.forma] || ''}` : `para pagar em ${dataBR(g.vencimento)}`}, por ${esc(g.por)}</small></span>${g.devolvido ? '<span class="etq">Devolvido</span>' : g.pago_em ? '<span class="etq nf-ok">Pago</span>' : '<span class="etq nf-perto">A pagar</span>'}</li>`).join('')}</ul>` : ''}</section>` : ''}`;
  },
  muda(t) { if (t.matches('[data-mes]') && t.value) { CM.mes = t.value; CM.d = null; desenhar(true); lerCm(); } },
  acoes: {
    regra() { editarRegra(); },
    async tiraRegra(b) { const g = CM.regras.find((x) => x.id === b.dataset.id); if (!(await confirma('Apagar esta regra?', `${quemRegra(g).replace(/&[^;]+;/g, '')}: ${regraTxt(g)}. A conta volta a usar a regra seguinte.`, 'Apagar regra'))) return; await S.api.rpc('apagar_regra_comissao', { p_regra: g.id }); toast('Regra apagada'); await lerCm(); },
    async extrato(b) { CM.quem = CM.quem === b.dataset.id ? '' : b.dataset.id; CM.ext = null; await lerCm(); document.getElementById('nf-extrato')?.scrollIntoView({ block: 'start' }); },
    pagar(b) { const p = CM.d.pessoas.find((x) => x.usuario === b.dataset.id); pagarComissao(p); },
    divide(b) { dividir(CM.ext.linhas[Number(b.dataset.i)]); },
    csvCm() { if (!baixarCSV(`comissoes-${CM.mes}.csv`, CM.d.pessoas.map((p) => ({ pessoa: p.nome, pedidos: p.pedidos, vendido: Number(p.vendido), devolvido: Number(p.devolvido), comissao: Number(p.comissao), liberada: Number(p.liberado), paga: Number(p.pago), para_pagar: Number(p.agendado), a_pagar: Number(p.a_pagar) })))) toast('Nada neste mês.', 'erro'); },
    imprCm() { folhaP('Comissões', nomeMes(CM.mes), tabelaP([['Pessoa'], ['Vendido', 1], ['Comissão', 1], ['Liberada', 1], ['Paga', 1], ['A pagar', 1]], CM.d.pessoas.map((p) => [esc(p.nome), brl(p.vendido), brl(p.comissao), brl(p.liberado), brl(Number(p.pago) + Number(p.agendado)), brl(p.a_pagar)]))); },
    imprExt() { const x = CM.ext.pessoas[0]; folhaP('Extrato de comissão', `${x.nome}, ${nomeMes(CM.mes)}`, `${tabelaP([['Pedido'], ['Item'], ['Vendido', 1], ['Regra'], ['Comissão', 1], ['Liberada', 1]], CM.ext.linhas.map((l) => [`Nº ${l.numero}, ${dataBR(l.dia)}`, esc(l.item), brl(l.venda), `${esc(l.regra)}: ${l.pct == null ? 'sobre o lucro' : l.tipo === 'fixo' ? brl(l.pct) + '/un.' : qtdBR(l.pct) + '%'}`, brl(l.comissao), brl(l.liberado)]))}<dl><div><dt>Comissão</dt><dd>${brl(x.comissao)}</dd></div><div><dt>Liberada</dt><dd>${brl(x.liberado)}</dd></div><div><dt>Paga</dt><dd>${brl(Number(x.pago) + Number(x.agendado))}</dd></div><div class="tot"><dt>A pagar</dt><dd>${brl(x.a_pagar)}</dd></div></dl><div class="assina"><span>${esc(x.nome)}</span></div>`); },
  },
};

// ================================================================ F5 · Quem me deve e régua de cobrança
const QD = { d: null, erro: '', faixa: '', ver: '', texto: '', abertos: new Set() };
const lerQd = lerDe(QD, 'quem-deve', async () => ({ d: await S.api.rpc('quem_deve', { p_espaco: S.espaco, p_unidade: umaUn() ? null : S.unidade }) }));
const FAIXAS = [['avencer', 'A vencer'], ['d1', '1 a 15 dias'], ['d16', '16 a 30 dias'], ['d31', '31 a 60 dias'], ['d60', 'Mais de 60 dias']];
export const TXT_REGUA = {
  antes: 'Olá, {cliente}! Aqui é da {empresa}. Passando para lembrar: {contas} vence em {vencimento}, no valor de {valor}. {pix}',
  dia: 'Olá, {cliente}! Aqui é da {empresa}. Hoje vence {contas}, no valor de {valor}. {pix} Se já pagou, pode desconsiderar.',
  depois: 'Olá, {cliente}! Aqui é da {empresa}. Consta em aberto {contas}, vencida há {dias} dias. Valor original {valor}; com multa de {multa} e juros de {juros}, fica {total}. {pix} Se já pagou, pode desconsiderar.' };
const SEM_JUROS = 'Olá, {cliente}! Aqui é da {empresa}. Consta em aberto {contas}, vencida há {dias} dias, no valor de {total}. {pix} Se já pagou, pode desconsiderar.';
const passoTxt = (x) => (x.passo == null ? '' : x.passo < 0 ? `lembrete de ${-x.passo} ${-x.passo === 1 ? 'dia' : 'dias'} antes` : x.passo === 0 ? 'lembrete do dia do vencimento' : `lembrete de ${x.passo} ${x.passo === 1 ? 'dia' : 'dias'} depois`);
// mensagem pronta com valor, multa e juros já calculados
function mensagem(c, lista, etapa) {
  const d = QD.d, v = r2(lista.reduce((s, x) => s + Number(x.valor), 0)), t = r2(lista.reduce((s, x) => s + Number(x.atual), 0)), multa = r2(lista.reduce((s, x) => s + (x.atraso > 0 ? (Number(x.valor) * Number(d.multa)) / 100 : 0), 0)), juros = r2(t - v - multa);
  const e = etapa === 'avulsa' ? (lista.some((x) => x.atraso > 0) ? 'depois' : lista.some((x) => x.atraso === 0) ? 'dia' : 'antes') : etapa;
  let m = (d.regua.textos?.[e] || '').trim() || (e === 'depois' && !(multa + juros) ? SEM_JUROS : TXT_REGUA[e]);
  const nome = (c.nome || '').split(' ')[0], contas = lista.length === 1 ? `“${lista[0].descricao}”` : `${lista.length} contas (${lista.map((x) => x.descricao).slice(0, 4).join(', ')})`;
  const val = { cliente: nome, empresa: S.cfg.nome, contas, vencimento: lista.length === 1 ? dataBR(lista[0].vencimento) : lista.map((x) => dataCurta(x.vencimento)).join(', '), valor: brl(v), dias: Math.max(...lista.map((x) => x.atraso)), multa: brl(multa), juros: brl(juros), total: brl(t), pix: pixMensagem({ ...S.cfg, pix: d.pix }, t) };
  if (!nome) m = m.replace(/,? \{cliente\}/g, '');
  return m.replace(/\{(\w+)\}/g, (_, k) => val[k] ?? '').replace(/\n +/g, '\n').replace(/ {2,}/g, ' ').replace(/ +([.,!?])/g, '$1').trim();
}
function editarRegua() {
  const g = QD.d.regua, tx = g.textos || {};
  janela({ titulo: 'Régua de cobrança', botao: 'Salvar régua', largo: true, corpo: `<p>Diz quando lembrar cada cliente. Quem abre “Quem me deve” vê quem precisa ser cobrado hoje, com a mensagem pronta.</p>
    <label class="caixinha"><input type="checkbox" name="ativa" ${g.ativa ? 'checked' : ''}><span>Régua ligada<small>Desligada, ninguém aparece em “cobrar hoje”. A lista de quem deve continua.</small></span></label>
    <div class="dois"><label>Lembrar antes do vencimento (dias)<input name="antes" type="number" min="0" max="30" value="${g.antes}"><small>0 = não lembrar antes.</small></label><label>Depois do vencimento (dias, separados por vírgula)<input name="depois" value="${(g.depois || []).join(', ')}" placeholder="3, 10, 30"></label></div>
    <label class="caixinha"><input type="checkbox" name="no_dia" ${g.no_dia ? 'checked' : ''}><span>Lembrar no dia do vencimento</span></label>
    <details class="nf-textos"><summary>Mudar as mensagens</summary>${[['antes', 'Antes do vencimento'], ['dia', 'No dia'], ['depois', 'Depois do vencimento']].map(([k, n]) => `<label>${n}<textarea name="t_${k}" rows="3" maxlength="600" placeholder="${esc(TXT_REGUA[k])}">${esc(tx[k] || '')}</textarea></label>`).join('')}
    <p class="dica">Vazio usa o texto de exemplo. {cliente}, {contas}, {valor}, {vencimento}, {dias}, {multa}, {juros}, {total} e {pix} são preenchidos na hora.</p></details>
    <p class="dica">Multa (${qtdBR(QD.d.multa)}%) e juros (${qtdBR(QD.d.juros)}% ao mês) ficam em ${pode('admin') ? '<a href="#/entrar/admin?ir=ajustes%3Faba%3Dmensagens">Mensagens e cobrança</a>' : 'Administração, Mensagens e cobrança'}.</p>`,
  async envia(d) { const depois = String(d.depois || '').split(/[^\d]+/).filter(Boolean).map(Number); const textos = Object.fromEntries(['antes', 'dia', 'depois'].map((k) => [k, (d['t_' + k] || '').trim()]).filter(([, v]) => v));
    await S.api.rpc('salvar_regua', { p_espaco: S.espaco, p: { ativa: !!d.ativa, antes: Number(d.antes) || 0, no_dia: !!d.no_dia, depois, textos } }); toast('Régua salva'); await lerQd(); } });
}
const fichaCli = (c) => {
  const hoje1 = c.contas.find((x) => x.hoje_por), prox = c.contas.find((x) => x.cobrar), aberto = QD.abertos.has(c.cliente_id || 'sem');
  const acao = !c.cliente_id ? '<a class="link" href="#/contas?aba=receber">Ver em A receber</a>' : !c.telefone ? `<a class="link" href="#/cliente/${c.cliente_id}">Cadastrar o WhatsApp</a>`
    : hoje1 ? `<span class="etq nf-ok">${ico('ok')}Cobrado hoje por ${esc(hoje1.hoje_por)}, ${horaBR(hoje1.hoje_em)}</span><button class="link" data-a="cobrar" data-id="${c.cliente_id}">Cobrar de novo</button>`
    : `<button class="bt bt-mini ${prox ? 'bt-pri' : ''}" data-a="cobrar" data-id="${c.cliente_id}">${ico('zap')}${prox ? 'Cobrar no WhatsApp' : 'Mandar lembrete'}</button>${prox ? `<small>${passoTxt(prox)}</small>` : ''}`;
  return `<li class="${c.cobrar && !c.cobrado_hoje ? 'nf-cobrar' : ''}"><div class="nf-dev-c"><b>${esc(c.nome)}</b><small>${c.telefone ? esc(c.telefone) : 'sem WhatsApp'}, ${plural(c.n, 'conta', 'contas')}${c.maior > 0 ? `, <span class="deve">${plural(c.maior, 'dia', 'dias')} de atraso</span>` : ', em dia'}</small></div>
    <div class="nf-dev-v"><b>${brl(c.total)}</b>${Number(c.atual) > Number(c.total) ? `<small>${brl(c.atual)} com multa e juros</small>` : ''}${botaoPix(Number(c.atual) > 0 ? c.atual : c.total, c.cliente_id)}</div><div class="nf-dev-a">${acao}</div>
    <details data-cli="${c.cliente_id || 'sem'}" ${aberto ? 'open' : ''}><summary>Ver ${c.n === 1 ? 'a conta' : `as ${c.n} contas`}</summary><div class="rola"><table class="tab nf-t"><thead><tr><th>Conta</th><th>Vence</th><th class="d">Valor</th><th class="d">Com multa e juros</th><th>Régua</th></tr></thead><tbody>
    ${c.contas.map((x) => `<tr><td>${esc(x.descricao)}</td><td data-l="Vence" class="${x.atraso > 0 ? 'deve' : ''}">${dataBR(x.vencimento)}<small>${x.atraso > 0 ? `${plural(x.atraso, 'dia', 'dias')} de atraso` : x.atraso === 0 ? 'vence hoje' : `faltam ${plural(-x.atraso, 'dia', 'dias')}`}</small></td><td class="d" data-l="Valor">${brl(x.valor)}</td><td class="d" data-l="Com multa e juros">${brl(x.atual)}</td>
      <td data-l="Régua">${x.hoje_por ? `cobrada hoje por ${esc(x.hoje_por)}` : x.cobrar ? `<b>cobrar hoje</b>: ${passoTxt(x)}` : x.ultima ? `cobrada em ${dataCurta(x.ultima)}` : 'nada pendente'}${x.vezes ? `<small>${plural(x.vezes, 'cobrança', 'cobranças')} até agora</small>` : ''}</td></tr>`).join('')}</tbody></table></div></details></li>`;
};
const quemDeve = {
  entra() { QD.d = null; lerQd(); },
  render() {
    if (!tem('financeiro')) return trancado('Quem me deve', 'Quem deve, por idade da dívida, com régua de cobrança e mensagem de WhatsApp pronta com multa e juros.', 'financeiro');
    if (!QD.d) return carregando('Quem me deve', QD.erro);
    const d = QD.d, g = d.regua, F = d.clientes.filter((c) => (!QD.faixa || Number(c.faixas[QD.faixa]) > 0) && (!QD.texto || acha(QD.texto, c.nome, c.telefone, ...c.contas.map((x) => x.descricao))) && (QD.ver === 'cobrar' ? c.cobrar && !c.cobrado_hoje : QD.ver === 'cobrados' ? c.cobrado_hoje : true));
    const cobrar = d.clientes.filter((c) => c.cobrar && !c.cobrado_hoje).length, cobrados = d.clientes.filter((c) => c.cobrado_hoje).length;
    const reguaTxt = g.ativa ? `Régua: ${[g.antes > 0 && `${g.antes} ${g.antes === 1 ? 'dia' : 'dias'} antes`, g.no_dia && 'no dia', (g.depois || []).length && `${g.depois.join(', ')} dias depois`].filter(Boolean).join(', ') || 'sem lembretes'}.` : 'Régua desligada.';
    return `<header class="cab"><h1>Quem me deve</h1><div class="cab-dir">${mais([['csvQd', 'Baixar planilha', 'baixar'], ['imprQd', 'Imprimir a lista', 'imprimir']])}${pode('gestao') && S.ctx.grava ? `<button class="bt" data-a="regua">${ico('repete')}Régua de cobrança</button>` : ''}</div></header>
    <div class="nf-faixas" role="group" aria-label="Idade da dívida">${FAIXAS.map(([k, n]) => `<button data-a="faixa" data-v="${k}" aria-pressed="${QD.faixa === k}" class="nf-f-${k}"><span>${n}</span><b>${brl(d.faixas[k].valor)}</b><small>${plural(d.faixas[k].n, 'conta', 'contas')}</small></button>`).join('')}</div>
    <p class="nf-linha">Em aberto: <b>${brl(d.total)}</b>${Number(d.atual) > Number(d.total) ? `, ou <b>${brl(d.atual)}</b> com multa e juros` : ''}, de ${plural(d.clientes_total, 'cliente', 'clientes')}. ${reguaTxt}</p>
    <div class="filtros"><label class="so-leitor" for="nf-qb">Buscar</label><input id="nf-qb" type="search" data-filtro-qd placeholder="Buscar cliente ou conta" value="${esc(QD.texto)}"><div class="troca" role="group" aria-label="Mostrar">${[['', 'Todos', d.clientes.length], ['cobrar', 'Cobrar hoje', cobrar], ['cobrados', 'Já cobrados hoje', cobrados]].map(([k, n, q]) => `<button data-a="ver" data-v="${k}" aria-pressed="${QD.ver === k}">${n} ${q}</button>`).join('')}</div>${QD.faixa ? `<button class="link" data-a="faixa" data-v="${QD.faixa}">Tirar o filtro de ${FAIXAS.find((x) => x[0] === QD.faixa)[1].toLowerCase()}</button>` : ''}</div>
    ${F.length ? `<ul class="nf-dev">${F.map(fichaCli).join('')}</ul>` : `<p class="vazio">${d.clientes.length ? 'Ninguém neste filtro.' : 'Ninguém deve nada. Contas a receber em aberto aparecem aqui.'}</p>`}
    ${d.clientes_total > d.clientes.length ? `<p class="dica">Mostrando os ${d.clientes.length} clientes mais urgentes de ${d.clientes_total}. A planilha traz estes; use a busca de A receber para os demais.</p>` : ''}
    <p class="dica">Cobrou, fica anotado: aparece “cobrado hoje” para toda a equipe e ninguém cobra o mesmo cliente duas vezes no dia. Pagou a conta, ela sai da lista e a régua para sozinha.</p>`;
  },
  digita(t) { if (t.matches('[data-filtro-qd]')) { QD.texto = t.value; filtrando(); } },
  depois(el) { el.querySelectorAll('details[data-cli]').forEach((d) => { d.ontoggle = () => (d.open ? QD.abertos.add(d.dataset.cli) : QD.abertos.delete(d.dataset.cli)); }); },
  acoes: {
    faixa(b) { QD.faixa = QD.faixa === b.dataset.v ? '' : b.dataset.v; desenhar(true); }, ver(b) { QD.ver = b.dataset.v; desenhar(true); }, regua() { editarRegua(); },
    cobrar(b) {
      const c = quemPaga(QD.d.clientes.find((x) => x.cliente_id === b.dataset.id), b.dataset.id, 'nome'); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
      const alvo = c.contas.filter((x) => x.cobrar), venc = c.contas.filter((x) => x.atraso >= 0), lista = alvo.length ? alvo : venc.length ? venc : c.contas;
      const etapa = alvo.length ? (alvo.some((x) => x.etapa === 'depois') ? 'depois' : alvo.some((x) => x.etapa === 'dia') ? 'dia' : 'antes') : 'avulsa', msg = mensagem(c, lista, etapa);
      const vai = async () => { zap(c.telefone, msg); const r = await S.api.rpc('marcar_cobrado', { p_ids: lista.map((x) => x.id), p_etapa: etapa }); toast(!r.novos && r.ja.length ? `${r.ja[0].por} já tinha cobrado hoje.` : 'Cobrança anotada: a equipe vê que este cliente já foi cobrado hoje.'); await lerQd(); };
      const ja = c.contas.find((x) => x.hoje_por);
      if (ja) return janela({ titulo: 'Este cliente já foi cobrado hoje', botao: 'Cobrar mesmo assim', corpo: `<p>${esc(ja.hoje_por)} cobrou às ${horaBR(ja.hoje_em)}. Cobrar de novo no mesmo dia costuma irritar o cliente.</p><p class="dica nf-msg">${esc(msg)}</p>`, envia: vai });
      return vai();
    },
    csvQd() { if (!baixarCSV('quem-me-deve.csv', QD.d.clientes.flatMap((c) => c.contas.map((x) => ({ cliente: c.nome, whatsapp: c.telefone, conta: x.descricao, vencimento: dataBR(x.vencimento), dias_atraso: Math.max(0, x.atraso), valor: Number(x.valor), com_multa_e_juros: Number(x.atual), cobrada_hoje_por: x.hoje_por || '', ultima_cobranca: x.ultima ? dataBR(x.ultima) : '' }))))) toast('Ninguém deve nada.', 'erro'); },
    imprQd() { folhaP('Quem me deve', dataBR(hoje()), `${tabelaP([['Idade da dívida'], ['Valor', 1]], FAIXAS.map(([k, n]) => [n, brl(QD.d.faixas[k].valor)]))}${tabelaP([['Cliente'], ['WhatsApp'], ['Atraso'], ['Deve', 1], ['Com multa e juros', 1]], QD.d.clientes.map((c) => [esc(c.nome), esc(c.telefone || ''), c.maior > 0 ? plural(c.maior, 'dia', 'dias') : 'em dia', brl(c.total), brl(c.atual)]))}`); },
  },
};

// ================================================================ F4 · Orçamento do mês por categoria
const OG = { mes: MES(), d: null, erro: '' };
const lerOg = lerDe(OG, 'metas-gasto', async () => ({ d: await S.api.rpc('orcamento_gastos', { p_espaco: S.espaco, p_mes: OG.mes + '-01' }) }));
const NIVEL = { ok: ['Dentro da meta', 'nf-ok'], vai_passar: ['Vai passar com o que vence', 'nf-perto'], perto: ['Passou de 90%', 'nf-perto'], passou: ['Passou da meta', 'nf-passou'] };
const CATS = ['Fornecedores', 'Salários', 'Aluguel', 'Contas da loja', 'Impostos', 'Transporte', 'Combustível', 'Marketing', 'Equipamentos', 'Comissões', 'Outros'];
function editarMeta(cat) {
  const c = OG.d.categorias.find((x) => x.categoria === cat), cats = [...new Set([...CATS, ...OG.d.categorias.map((x) => x.categoria)])];
  janela({ titulo: c?.meta ? `Meta de ${cat}` : 'Nova meta de gasto', botao: 'Salvar meta', corpo: `<label>Categoria<input name="categoria" list="nf-cats" required maxlength="60" value="${esc(cat || '')}" ${cat ? 'readonly' : 'autofocus'}><datalist id="nf-cats">${cats.map((x) => `<option>${esc(x)}</option>`).join('')}</datalist></label>
    <label>Quanto pode gastar por mês<input name="valor" inputmode="decimal" required value="${c?.meta ? campoNum(c.meta) : c?.media > 0 ? campoNum(Math.ceil(c.media / 10) * 10) : ''}" ${cat ? 'autofocus' : ''}></label>${c ? `<p class="dica">Média dos 3 meses anteriores: ${brl(c.media)}.</p>` : ''}
    ${c?.meta ? '<label class="caixinha"><input type="checkbox" name="tira"><span>Tirar a meta desta categoria</span></label>' : ''}<p class="dica">A meta vale para todo mês, até você mudar. O aviso aparece ao passar de 90% e de 100%.</p>`,
  async envia(d) { await S.api.rpc('salvar_meta_gasto', { p_espaco: S.espaco, p_categoria: d.categoria.trim(), p_valor: d.tira ? 0 : num(d.valor) }); toast(d.tira ? 'Meta tirada' : 'Meta salva'); await lerOg(); } });
}
const barra = (c) => { const m = Number(c.meta), p = Math.min(100, (Number(c.pago) * 100) / m), a = Math.max(0, Math.min(100 - p, (Number(c.aberto) * 100) / m)); return `<div class="nf-barra" role="img" aria-label="${esc(c.categoria)}: ${pct(c.pct)} da meta"><i style="width:${p}%"></i>${a ? `<i class="nf-ab" style="width:${a}%"></i>` : ''}<em></em></div>`; };
const orcamento = {
  entra() { OG.d = null; lerOg(); },
  render() {
    if (!tem('financeiro')) return trancado('Orçamento do mês', 'Meta de gasto por categoria, barra de quanto já foi, aviso ao passar de 90% e 100% e comparação com os meses anteriores.', 'financeiro');
    if (!OG.d) return carregando('Orçamento do mês', OG.erro);
    const d = OG.d, com = d.categorias.filter((c) => c.meta != null), sem = d.categorias.filter((c) => c.meta == null && (Number(c.pago) || Number(c.aberto))), alerta = com.filter((c) => ['passou', 'perto'].includes(c.nivel)), gestao = pode('gestao') && S.ctx.grava, mesHoje = OG.mes === MES();
    const passou = mesHoje ? Math.round((Number(hoje().slice(8)) * 100) / new Date(Number(OG.mes.slice(0, 4)), Number(OG.mes.slice(5)), 0).getDate()) : 100, t = d.total;
    return `<header class="cab"><h1>Orçamento do mês</h1><div class="cab-dir">${campoMes(OG.mes)}${mais([['csvOg', 'Baixar planilha', 'baixar'], ['imprOg', 'Imprimir', 'imprimir']])}${gestao ? `<button class="bt bt-pri" data-a="meta">${ico('mais')}Nova meta</button>` : ''}</div></header>
    ${alerta.length ? `<div class="nf-alerta" role="status">${alerta.map((c) => `<p class="${c.nivel === 'passou' ? 'deve' : ''}"><b>${esc(c.categoria)}</b> ${c.nivel === 'passou' ? `passou da meta: ${brl(c.pago)} de ${brl(c.meta)} (${pct(c.pct)}).` : `já usou ${pct(c.pct)} da meta: faltam ${brl(Number(c.meta) - Number(c.pago))}.`}</p>`).join('')}</div>` : ''}
    <div class="tres-n"><div><b>${brl(t.meta)}</b><span>de metas em ${nomeMes(OG.mes)}</span></div><div><b class="${Number(t.pago) > Number(t.meta) && Number(t.meta) > 0 ? 'deve' : ''}">${brl(t.pago)}</b><span>já gasto nessas categorias${Number(t.meta) ? ` (${pct((Number(t.pago) * 100) / Number(t.meta))})` : ''}</span></div><div><b>${brl(t.aberto)}</b><span>ainda vence neste mês</span></div><div><b>${brl(t.fora)}</b><span>gasto em categoria sem meta</span></div></div>
    ${mesHoje ? `<p class="dica">Hoje é dia ${Number(hoje().slice(8))}: ${passou}% do mês já passou. Barra cheia é o que já foi pago; a parte listrada é o que ainda vence no mês.</p>` : ''}
    ${com.length ? `<ul class="nf-metas">${com.map((c) => { const [nt, cl] = NIVEL[c.nivel] || NIVEL.ok, dif = Number(c.media) > 0 ? Math.round(((Number(c.pago) - Number(c.media)) * 100) / Number(c.media)) : null; return `<li><div class="nf-m-top"><b>${esc(c.categoria)}</b><span class="etq ${cl}">${nt}</span><span class="nf-m-v">${brl(c.pago)} de ${brl(c.meta)} <small>${pct(c.pct)}</small></span></div>${barra(c)}
      <p class="nf-m-pe"><small>${Number(c.aberto) > 0 ? `Mais ${brl(c.aberto)} vence neste mês (${pct(c.pct_previsto)} com isso). ` : ''}Meses anteriores: ${brl(c.m3)}, ${brl(c.m2)} e ${brl(c.m1)}; média ${brl(c.media)}${dif != null ? `, este mês está ${dif === 0 ? 'igual à' : dif > 0 ? `<span class="deve">${dif}% acima da</span>` : `${-dif}% abaixo da`} média` : ''}.</small>${gestao ? `<button class="link" data-a="meta" data-cat="${esc(c.categoria)}">Mudar a meta</button>` : ''}</p></li>`; }).join('')}</ul>`
      : `<div class="vazio"><p>Nenhuma meta ainda. Escolha as categorias em que o dinheiro costuma escapar (combustível, compras, marketing) e diga quanto pode gastar por mês.</p>${gestao ? '<button class="bt bt-pri" data-a="meta">Criar a primeira meta</button>' : ''}</div>`}
    ${sem.length ? `<section class="bloco"><h2>Gastos sem meta <span>${brl(sem.reduce((s, c) => s + Number(c.pago), 0))}</span></h2><div class="rola"><table class="tab nf-t"><thead><tr><th>Categoria</th><th class="d">Neste mês</th><th class="d">Ainda vence</th><th class="d">Média de 3 meses</th>${gestao ? '<th></th>' : ''}</tr></thead><tbody>${sem.map((c) => `<tr><td>${esc(c.categoria)}</td><td class="d" data-l="Neste mês">${brl(c.pago)}</td><td class="d" data-l="Ainda vence">${brl(c.aberto)}</td><td class="d" data-l="Média de 3 meses">${brl(c.media)}</td>${gestao ? `<td><button class="link" data-a="meta" data-cat="${esc(c.categoria)}">Pôr meta</button></td>` : ''}</tr>`).join('')}</tbody></table></div></section>` : ''}`;
  },
  muda(t) { if (t.matches('[data-mes]') && t.value) { OG.mes = t.value; OG.d = null; desenhar(true); lerOg(); } },
  acoes: {
    meta(b) { editarMeta(b.dataset.cat); },
    csvOg() { if (!baixarCSV(`orcamento-${OG.mes}.csv`, OG.d.categorias.map((c) => ({ categoria: c.categoria, meta: c.meta == null ? '' : Number(c.meta), gasto: Number(c.pago), ainda_vence: Number(c.aberto), porcentagem: c.pct == null ? '' : Number(c.pct), mes_1: Number(c.m1), mes_2: Number(c.m2), mes_3: Number(c.m3), media: Number(c.media) })))) toast('Nada neste mês.', 'erro'); },
    imprOg() { folhaP('Orçamento do mês', nomeMes(OG.mes), tabelaP([['Categoria'], ['Meta', 1], ['Gasto', 1], ['%', 1], ['Ainda vence', 1], ['Média 3 meses', 1]], OG.d.categorias.map((c) => [esc(c.categoria), c.meta == null ? '—' : brl(c.meta), brl(c.pago), c.pct == null ? '—' : pct(c.pct), brl(c.aberto), brl(c.media)]))); },
  },
};

// ================================================================ F9 · Lucro por pedido
const LP = { ini: hoje().slice(0, 8) + '01', fim: hoje(), so: false, d: null, erro: '' };
const argsLp = (pular = 0) => ({ p_espaco: S.espaco, p_ini: LP.ini, p_fim: LP.fim, p_unidade: umaUn() ? null : S.unidade, p_so_prejuizo: LP.so, p_pular: pular });
const lerLp = lerDe(LP, 'lucro-pedido', async () => ({ d: await S.api.rpc('lucro_pedidos', argsLp()) }));
const TIPOS = { frete: 'Frete', deslocamento: 'Deslocamento', comissao: 'Comissão de fora (quem indicou, plataforma)', embalagem: 'Embalagem', taxa: 'Taxa', outro: 'Outro custo' };
function lancarCusto(p) {
  janela({ titulo: `Custo extra do pedido ${p.numero}`, botao: 'Lançar custo', corpo: `<p>${esc(p.titulo)}${p.cliente ? `, ${esc(p.cliente)}` : ''}. Pode lançar mesmo com o pedido entregue: o lucro dele muda na hora.</p>
    <div class="dois"><label>Tipo<select name="tipo">${Object.entries(TIPOS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label>Valor<input name="valor" inputmode="decimal" required autofocus></label></div>
    <label>Descrição<input name="descricao" maxlength="120" placeholder="Ex.: motoboy, pedágio, taxa do cartão"></label>
    <label class="caixinha"><input type="checkbox" name="conta"><span>Criar também a conta a pagar<small>Para não digitar duas vezes.</small></span></label><div class="dois" data-conta hidden><label>Vence em<input type="date" name="vencimento" value="${hoje()}"></label><label>Quem recebe<input name="favorecido" maxlength="80"></label></div>
    <p class="dica">A comissão da equipe já entra sozinha no lucro, pela regra de Comissões. Use “comissão de fora” só para quem não é da equipe.</p>`,
  aoAbrir(d) { const c = d.querySelector('[name=conta]'); c.onchange = () => { d.querySelector('[data-conta]').hidden = !c.checked; }; },
  async envia(d) { if (!(num(d.valor) > 0)) throw new Error('Digite o valor.'); await S.api.rpc('custo_pedido', { p_pedido: p.id, p: { tipo: d.tipo, valor: r2(num(d.valor)), descricao: d.descricao.trim() || null, conta: !!d.conta, vencimento: d.vencimento || null, favorecido: d.favorecido || null } });
    if (d.conta) await feito('', 'lancamentos'); toast(d.conta ? 'Custo lançado e conta a pagar criada' : 'Custo lançado'); await lerLp(); } });
}
const lucro = {
  entra() { LP.d = null; lerLp(); },
  render() {
    if (!tem('resultado')) return trancado('Lucro por pedido', 'Quanto sobrou de cada pedido: receita, custo dos produtos, frete e outros custos lançados depois, comissão, e os que deram prejuízo em destaque.', 'resultado');
    if (!LP.d) return carregando('Lucro por pedido', LP.erro);
    const d = LP.d, r = d.resumo, L = d.pedidos, lucroP = Number(r.receita) ? (Number(r.lucro) * 100) / Number(r.receita) : 0, grava = S.ctx.grava;
    return `<header class="cab"><h1>Lucro por pedido</h1><div class="cab-dir">${mais([['csvLp', 'Baixar planilha', 'baixar'], ['imprLp', 'Imprimir', 'imprimir']])}</div></header>
    <div class="filtros nf-per"><label>De<input type="date" data-per="ini" value="${LP.ini}" max="${hoje()}"></label><label>Até<input type="date" data-per="fim" value="${LP.fim}" max="${hoje()}"></label><div class="troca" role="group" aria-label="Mostrar"><button data-a="so" data-v="" aria-pressed="${!LP.so}">Todos ${r.pedidos}</button><button data-a="so" data-v="1" aria-pressed="${LP.so}">Deram prejuízo ${r.prejuizo}</button></div></div>
    <div class="tres-n"><div><b>${brl(r.receita)}</b><span>vendido, sem desconto e devolução</span></div><div><b>${brl(r.custo)}</b><span>custo dos produtos e serviços</span></div><div><b>${brl(Number(r.extras) + Number(r.comissao))}</b><span>frete, extras e comissão</span></div><div><b class="${Number(r.lucro) < 0 ? 'deve' : 'pago'}">${brl(r.lucro)}</b><span>lucro, ${pct(lucroP)} do vendido</span></div>${r.prejuizo ? `<div><b class="deve">${plural(r.prejuizo, 'pedido', 'pedidos')}</b><span>no prejuízo: ${brl(Math.abs(r.perdido))}</span></div>` : ''}</div>
    ${r.sem_custo ? `<p class="dica tarde">${plural(r.sem_custo, 'pedido tem', 'pedidos têm')} item sem custo cadastrado: o lucro deles aparece maior do que é. Preencha o custo em Produtos e serviços.</p>` : ''}
    ${L.length ? `<div class="rola"><table class="tab nf-t nf-lp"><thead><tr><th>Pedido</th><th class="d">Vendido</th><th class="d">Custo</th><th class="d">Extras</th><th class="d">Comissão</th><th class="d">Lucro</th><th class="d">Margem</th>${grava ? '<th></th>' : ''}</tr></thead><tbody>
      ${L.map((p) => `<tr class="${Number(p.lucro) < 0 ? 'nf-prej' : ''}"><td><a href="#/pedido/${p.id}">Nº ${p.numero}</a> ${esc(p.titulo)}${Number(p.lucro) < 0 ? ' <span class="etq nf-passou">Prejuízo</span>' : ''}<small>${dataBR(p.dia)}${p.cliente ? `, ${esc(p.cliente)}` : ''}${p.sem_custo ? ', <span class="deve">item sem custo</span>' : ''}</small>${p.lista.map((c) => `<small class="nf-extra">${esc(TIPOS[c.tipo].split(' (')[0])}${c.descricao ? ` (${esc(c.descricao)})` : ''}: ${brl(c.valor)}${grava && c.id ? ` <button class="link perigo" data-a="tiraCusto" data-id="${c.id}" aria-label="Tirar este custo">tirar</button>` : ''}</small>`).join('')}</td>
        <td class="d" data-l="Vendido">${brl(p.receita)}${Number(p.devolvido) > 0 ? `<small>${brl(p.devolvido)} devolvido</small>` : ''}</td><td class="d" data-l="Custo">${brl(p.custo)}</td><td class="d" data-l="Extras">${brl(p.extras)}</td><td class="d" data-l="Comissão">${brl(p.comissao)}</td>
        <td class="d ${Number(p.lucro) < 0 ? 'deve' : ''}" data-l="Lucro"><b>${brl(p.lucro)}</b></td><td class="d ${Number(p.lucro) < 0 ? 'deve' : ''}" data-l="Margem">${p.pct == null ? '—' : pct(p.pct)}</td>${grava ? `<td><button class="bt bt-mini" data-a="custo" data-id="${p.id}">Lançar custo</button></td>` : ''}</tr>`).join('')}</tbody></table></div>
      ${d.mais ? '<button class="bt" data-a="maisLp">Mostrar mais 100 pedidos</button>' : ''}` : `<p class="vazio">${LP.so ? 'Nenhum pedido deu prejuízo neste período.' : 'Nenhum pedido entregue neste período.'}</p>`}
    <p class="dica">Lucro = vendido − custo dos itens − custos extras − comissão da equipe. O desconto já sai do vendido; o que foi devolvido também. Os pedidos no prejuízo ficam no topo.</p>`;
  },
  muda(t) { if (t.dataset.per && t.value) { LP[t.dataset.per] = t.value; if (LP.fim < LP.ini) LP[t.dataset.per === 'ini' ? 'fim' : 'ini'] = t.value; LP.d = null; desenhar(true); lerLp(); } },
  acoes: {
    so(b) { LP.so = !!b.dataset.v; LP.d = null; desenhar(true); lerLp(); },
    custo(b) { lancarCusto(LP.d.pedidos.find((x) => x.id === b.dataset.id)); },
    async tiraCusto(b) { if (!(await confirma('Tirar este custo do pedido?', 'O lucro do pedido volta a ser calculado sem ele. A conta a pagar, se foi criada, continua em Contas.', 'Tirar custo'))) return; await S.api.rpc('tirar_custo', { p_custo: b.dataset.id }); toast('Custo tirado'); await lerLp(); },
    async maisLp() { const n = await S.api.rpc('lucro_pedidos', argsLp(LP.d.pedidos.length)); LP.d = { ...LP.d, pedidos: [...LP.d.pedidos, ...n.pedidos], mais: n.mais }; desenhar(true); },
    csvLp() { if (!baixarCSV(`lucro-por-pedido-${LP.ini}-a-${LP.fim}.csv`, LP.d.pedidos.map((p) => ({ pedido: p.numero, titulo: p.titulo, cliente: p.cliente, entregue: dataBR(p.dia), vendido: Number(p.receita), devolvido: Number(p.devolvido), custo: Number(p.custo), extras: Number(p.extras), comissao: Number(p.comissao), lucro: Number(p.lucro), margem: p.pct == null ? '' : Number(p.pct) })))) toast('Nada neste período.', 'erro'); },
    imprLp() { const r = LP.d.resumo; folhaP('Lucro por pedido', `${dataBR(LP.ini)} a ${dataBR(LP.fim)}`, `${tabelaP([['Pedido'], ['Vendido', 1], ['Custo', 1], ['Extras e comissão', 1], ['Lucro', 1]], LP.d.pedidos.map((p) => [`Nº ${p.numero} ${esc(p.titulo)}`, brl(p.receita), brl(p.custo), brl(Number(p.extras) + Number(p.comissao)), brl(p.lucro)]))}<dl><div><dt>Vendido</dt><dd>${brl(r.receita)}</dd></div><div><dt>Custos</dt><dd>${brl(Number(r.custo) + Number(r.extras) + Number(r.comissao))}</dd></div><div class="tot"><dt>Lucro</dt><dd>${brl(r.lucro)}</dd></div></dl>`); },
  },
};

// ================================================================ F10 · Fechamento de caixa por pessoa
const FC = { dia: hoje(), d: null, erro: '' };
const lerFc = lerDe(FC, 'fechamento', async () => ({ d: await S.api.rpc('fechamento_dia', { p_espaco: S.espaco, p_unidade: S.unidade, p_dia: FC.dia }) }));
const ORIGENS = { fundo: 'Fundo de troco', venda: 'Venda rápida', pedido: 'Pedido pago na hora', conta: 'Conta recebida', suprimento: 'Dinheiro colocado', sangria: 'Dinheiro retirado', pagamento: 'Conta paga', devolucao: 'Devolução' };
const ORDEM_F = ['dinheiro', 'pix', 'debito', 'credito', 'transferencia', 'boleto', 'outro'];
const formasDe = (o) => ORDEM_F.filter((k) => o && k in o);
function resultado(r, nome) {
  const ks = ORDEM_F.filter((k) => k in r.esperado || k in r.contado), dif = Number(r.diferenca);
  janela({ titulo: dif ? (dif > 0 ? 'Sobrou dinheiro' : 'Faltou dinheiro') : 'Bateu', botao: '', corpo: `<p>Fechamento de ${esc(nome)} assinado e guardado.</p><div class="rola"><table class="tab nf-t"><thead><tr><th>Forma</th><th class="d">Esperado</th><th class="d">Contado</th><th class="d">Diferença</th></tr></thead><tbody>${ks.map((k) => { const x = r2(Number(r.contado[k] || 0) - Number(r.esperado[k] || 0)); return `<tr><td>${FORMAS[k]}</td><td class="d" data-l="Esperado">${brl(r.esperado[k] || 0)}</td><td class="d" data-l="Contado">${brl(r.contado[k] || 0)}</td><td class="d ${x ? 'deve' : ''}" data-l="Diferença">${x ? assinado(x) : 'bateu'}</td></tr>`; }).join('')}</tbody></table></div>${dif ? `<p class="deve"><b>Diferença total: ${assinado(dif)}</b></p>` : ''}` });
}
// conta às cegas, por forma, e assina. Serve para a própria pessoa (tela de Caixa) e para a gerência fechar por alguém.
export function fecharParte(p, dia = hoje(), unidade = S.unidade, depois) {
  const eu = p.usuario === S.ctx.eu, ks = ORDEM_F.filter((k) => k === 'dinheiro' || (p.formas_usadas || []).includes(k));
  janela({ titulo: eu ? 'Fechar a minha parte do caixa' : `Fechar a parte de ${p.nome}`, botao: 'Conferir e assinar', corpo: `<p>${eu ? 'Conte e digite quanto você tem de cada forma. Só depois o sistema mostra quanto deveria ter.' : `Digite o que ${esc(p.nome.split(' ')[0])} contou em cada forma.`}</p>
    <p class="dica">Dinheiro: o que está com você na gaveta, com o fundo de troco se foi você que abriu. Pix e cartão: some os comprovantes da maquininha e do banco do dia ${dataBR(dia)}.</p>
    <div class="nf-formas">${ks.map((k) => `<label>${FORMAS[k]}<input name="f_${k}" inputmode="decimal" placeholder="0,00" ${k === 'dinheiro' ? 'autofocus' : ''}></label>`).join('')}</div><label>Observação<input name="obs" maxlength="300" placeholder="Opcional. Ex.: troco a mais para o cliente"></label>`,
  envia(d) { const contado = Object.fromEntries(ks.map((k) => [k, r2(num(d['f_' + k]))])); if (contado.dinheiro < 0) throw new Error('Confira o dinheiro contado.');
    setTimeout(() => assinar(eu ? 'Assine o seu fechamento' : `Assine o fechamento de ${p.nome}`, async (nomeA, _g, mini) => {
      const r = await S.api.rpc('fechar_pessoa', { p_espaco: S.espaco, p_unidade: unidade, p_dia: dia, p_usuario: p.usuario, p_contado: contado, p_assinado: nomeA, p_assinatura: mini, p_obs: d.obs || null });
      await depois?.(); setTimeout(() => resultado(r, p.nome), 60); }), 60); } });
}
// botão "Fechar a minha parte" do Caixa
export async function fecharMinha() {
  const r = await S.api.rpc('fechamento_dia', { p_espaco: S.espaco, p_unidade: S.unidade, p_dia: hoje() }), eu = r.pessoas.find((x) => x.usuario === S.ctx.eu);
  if (!eu) throw new Error('Você não recebeu nem pagou nada neste caixa hoje.');
  if (eu.fechamento) throw new Error(`A sua parte de hoje já foi fechada às ${horaBR(eu.fechamento.em)}, por ${eu.fechamento.por}.`);
  fecharParte(eu, hoje(), S.unidade, async () => { if (aqui('fechamento')) await lerFc(); });
}
const pessoaFc = (p, todos) => {
  const f = p.fechamento, ks = formasDe(f ? { ...f.esperado, ...f.contado } : p.formas), gest = pode('financeiro') && pode('gestao') && S.ctx.grava, pode1 = !f && S.ctx.grava && (p.usuario === S.ctx.eu || gest) && FC.dia >= maisDias(hoje(), -60);
  const porO = {}; (p.origens || []).forEach((o) => { (porO[o.origem] ||= []).push(o); });
  return `<section class="bloco nf-pessoa"><h2><span class="com-av">${avatar(p.usuario, 'mini')}${esc(p.nome)}</span>${f ? `<span class="etq ${Number(f.diferenca) ? 'nf-passou' : 'nf-ok'}">${Number(f.diferenca) ? `${Number(f.diferenca) > 0 ? 'Sobrou' : 'Faltou'} ${brl(Math.abs(f.diferenca))}` : 'Fechado, bateu'}</span>` : '<span class="etq nf-perto">Falta fechar</span>'}</h2>
    ${ks.length && (todos || f) ? `<div class="rola"><table class="tab nf-t"><thead><tr><th>Forma</th><th class="d">Esperado</th>${f ? '<th class="d">Contado</th><th class="d">Diferença</th>' : ''}</tr></thead><tbody>${ks.map((k) => { const e = Number((f ? f.esperado : p.formas)[k] || 0), c = f ? Number(f.contado[k] || 0) : 0, x = r2(c - e); return `<tr><td>${FORMAS[k] || k}</td><td class="d" data-l="Esperado">${brl(e)}</td>${f ? `<td class="d" data-l="Contado">${brl(c)}</td><td class="d ${x ? 'deve' : ''}" data-l="Diferença">${x ? assinado(x) : 'bateu'}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>`
      : `<p>${plural(p.movimentos, 'movimento', 'movimentos')} em ${(p.formas_usadas || []).map((k) => FORMAS[k]).join(', ')}. O valor esperado aparece depois que você contar e fechar.</p>`}
    ${Object.keys(porO).length ? `<details class="nf-orig"><summary>De onde veio cada real</summary><ul class="curta">${Object.entries(porO).map(([o, l]) => `<li><span>${ORIGENS[o] || o}<small>${l.map((x) => `${FORMAS[x.forma] || x.forma} ${brl(x.valor)}${x.n > 1 ? ` (${x.n})` : ''}`).join(', ')}</small></span><b>${brl(l.reduce((s, x) => s + Number(x.valor), 0))}</b></li>`).join('')}</ul></details>` : ''}
    ${p.retiradas?.length ? `<h3 class="nf-h3">Retiradas e reforços</h3><ul class="curta">${p.retiradas.map((x) => `<li><span>${x.origem === 'sangria' ? 'Retirou' : 'Colocou'} às ${horaBR(x.hora)}<small>${esc(x.motivo)}</small></span><b class="${x.origem === 'sangria' ? 'deve' : ''}">${assinado(x.valor)}</b></li>`).join('')}</ul>` : ''}
    ${f ? `<div class="nf-assina">${f.assinatura ? `<img src="${esc(f.assinatura)}" alt="Assinatura de ${esc(f.assinado)}">` : ''}<p>Assinado por <b>${esc(f.assinado)}</b><small>fechado por ${esc(f.por)} em ${dataBR(f.em)} às ${horaBR(f.em)}${f.obs ? `. ${esc(f.obs)}` : ''}</small></p></div>` : ''}
    <div class="cab-dir">${pode1 ? `<button class="bt bt-pri" data-a="fechaP" data-id="${p.usuario}">${p.usuario === S.ctx.eu ? 'Fechar a minha parte' : `Fechar a parte de ${esc(p.nome.split(' ')[0])}`}</button>` : ''}${f && gest ? `<button class="link" data-a="reabre" data-id="${f.id}">Reabrir para contar de novo</button>` : ''}</div></section>`;
};
const fechamento = {
  entra() { FC.d = null; lerFc(); },
  render() {
    if (!FC.d) return carregando('Fechamento por pessoa', FC.erro);
    const d = FC.d, P = d.pessoas, un = S.D.unidades.length > 1 ? por('unidades', S.unidade)?.nome : '', fech = P.filter((p) => p.fechamento), esp = r2(P.reduce((s, p) => s + Object.values(p.formas || {}).reduce((t, v) => t + Number(v), 0), 0)), dif = r2(fech.reduce((s, p) => s + Number(p.fechamento.diferenca), 0));
    return `<header class="cab"><h1>Fechamento por pessoa${un ? ` em ${esc(un)}` : ''}</h1><div class="cab-dir"><label class="nf-mes"><span class="so-leitor">Dia</span><input type="date" data-dia value="${FC.dia}" max="${hoje()}" min="${maisDias(hoje(), -60)}"></label>${d.todos ? `<button class="bt" data-a="imprFc">${ico('imprimir')}Imprimir</button>` : ''}</div></header>
    ${d.todos ? `<div class="tres-n"><div><b>${brl(esp)}</b><span>esperado em todas as formas</span></div><div><b>${fech.length} de ${P.length}</b><span>pessoas já fecharam</span></div><div><b class="${dif ? 'deve' : 'pago'}">${fech.length ? (dif ? assinado(dif) : 'Bateu') : '—'}</b><span>diferença de quem fechou</span></div></div>` : ''}
    <p class="dica">Soma tudo o que cada pessoa recebeu no dia, de venda rápida, pedido e conta recebida, separado por forma, com as retiradas e reforços e o motivo. Quem fecha conta antes de ver o esperado e assina.</p>
    ${P.length ? `<div class="nf-pessoas">${P.map((p) => pessoaFc(p, d.todos)).join('')}</div>` : `<p class="vazio">Ninguém recebeu nem pagou nada ${FC.dia === hoje() ? 'hoje' : `em ${dataBR(FC.dia)}`} nesta unidade.</p>`}`;
  },
  muda(t) { if (t.matches('[data-dia]') && t.value) { FC.dia = t.value; FC.d = null; desenhar(true); lerFc(); } },
  acoes: {
    fechaP(b) { fecharParte(FC.d.pessoas.find((x) => x.usuario === b.dataset.id), FC.dia, S.unidade, lerFc); },
    async reabre(b) { if (!(await confirma('Reabrir este fechamento?', 'A contagem e a assinatura saem; a pessoa conta e assina de novo. Fica registrado no histórico.', 'Reabrir', false))) return; await S.api.rpc('reabrir_fechamento', { p_fechamento: b.dataset.id }); toast('Fechamento reaberto'); await lerFc(); },
    imprFc() { folhaP('Fechamento por pessoa', dataBR(FC.dia), FC.d.pessoas.map((p) => { const f = p.fechamento, ks = formasDe(f ? { ...f.esperado, ...f.contado } : p.formas); return `<h2>${esc(p.nome)}</h2>${tabelaP([['Forma'], ['Esperado', 1], ['Contado', 1], ['Diferença', 1]], ks.map((k) => { const e = Number((f ? f.esperado : p.formas)[k] || 0), c = f ? Number(f.contado[k] || 0) : null; return [FORMAS[k], brl(e), c == null ? '—' : brl(c), c == null ? '—' : assinado(r2(c - e))]; }))}${(p.retiradas || []).map((x) => `<p>${x.origem === 'sangria' ? 'Retirou' : 'Colocou'} ${brl(Math.abs(x.valor))} às ${horaBR(x.hora)}: ${esc(x.motivo)}</p>`).join('')}${f ? `<p>Assinado por ${esc(f.assinado)}, ${dataBR(f.em)} ${horaBR(f.em)}.</p>` : '<p>Ainda não fechado.</p>'}`; }).join('')); },
  },
};

// ---------------------------------------------------------------- rotas e menu
export const rotas = {
  comissao: ['Comissões', 'clientes', comissao], 'quem-deve': ['Quem me deve', 'zap', quemDeve], 'metas-gasto': ['Orçamento do mês', 'resultado', orcamento],
  fechamento: ['Fechamento por pessoa', 'caixa', fechamento], 'lucro-pedido': ['Lucro por pedido', 'resultado', lucro],
};
export const menu = [['quem-deve', 'Quem me deve', 'zap', 'financeiro'], ['comissao', 'Comissões', 'clientes', 'financeiro'], ['metas-gasto', 'Orçamento do mês', 'resultado', 'financeiro'], ['lucro-pedido', 'Lucro por pedido', 'resultado', 'resultado'], 'fechamento'];

// ---------------------------------------------------------------- dados de exemplo da demonstração
// roda como o banco de verdade: as mesmas funções, com cada pessoa da equipe fazendo a sua parte
export async function demo(api, ctx) {
  const { ESPACO, id, plano, qtos, db } = ctx, H = hoje(), Q = async (n, sql, a = []) => { await db.query("select set_config('app.uid', $1, false)", [id(9, n)]); try { return (await db.query(sql, a)).rows; } finally { await db.query("select set_config('app.uid', '', false)"); } };
  const parte = async (nome, f) => { try { await f(); } catch (e) { console.warn('Demonstração do Financeiro, ' + nome + ':', e.message); } };
  const [u] = (await db.query('select id from ans_unidades where espaco = $1 order by criado limit 1', [ESPACO])).rows.map((x) => x.id);
  const ped = async (titulo, cliente) => (await db.query('select p.id, p.numero from ans_pedidos p left join ans_clientes c on c.id = p.cliente_id where p.espaco = $1 and p.titulo = $2 and ($3::text is null or c.nome = $3) and p.etapa = $4 order by p.criado desc limit 1', [ESPACO, titulo, cliente, 'concluido'])).rows[0];
  const cli = async (nome) => (await db.query('select id from ans_clientes where espaco = $1 and nome = $2', [ESPACO, nome])).rows[0]?.id;
  const itemId = async (nome) => (await db.query('select id from ans_itens where espaco = $1 and nome = $2', [ESPACO, nome])).rows[0]?.id;
  const fin = plano !== 'essencial';

  // F10: o caixa de hoje com três pessoas mexendo (todos os planos)
  await parte('fechamento', async () => {
    const bia = Math.min(2, qtos - 1), marcos = 1;
    if (!(await db.query('select 1 from ans_caixas where unidade_id = $1 and fechado_em is null', [u])).rows.length) await Q(bia, 'select ans_abrir_caixa($1, 150)', [u]);
    const it = async (n) => ({ item_id: await itemId(n), descricao: n, qtd: 1, preco: Number((await db.query('select preco from ans_itens where espaco = $1 and nome = $2', [ESPACO, n])).rows[0].preco) });
    const vende = (n, l, pg) => Q(n, 'select ans_vender($1, $2::jsonb, $3::jsonb)', [ESPACO, JSON.stringify({ titulo: 'Venda no balcão', unidade_id: u, itens: l }), JSON.stringify(pg)]);
    await vende(bia, [await it('Filtro de ar lavável'), await it('Controle remoto universal')], [{ valor: 64, forma: 'dinheiro' }, { valor: 40, forma: 'pix' }]);
    await vende(bia, [await it('Suporte para condensadora')], [{ valor: 89, forma: 'dinheiro' }]);
    await vende(marcos, [await it('Kit tubulação 3 m')], [{ valor: 210, forma: 'credito' }]);
    await vende(marcos, [await it('Filtro de ar lavável'), await it('Filtro de ar lavável')], [{ valor: 90, forma: 'debito' }]);
    await Q(bia, 'select ans_lancar($1, $2::jsonb)', [ESPACO, JSON.stringify({ tipo: 'saida', descricao: 'Depósito no banco do meio-dia', categoria: 'Retirada do caixa', valor: 150, pago: true, forma: 'dinheiro', unidade_id: u })]);
    await Q(bia, 'select ans_lancar($1, $2::jsonb)', [ESPACO, JSON.stringify({ tipo: 'entrada', descricao: 'Troco trocado na padaria', categoria: 'Reforço do caixa', valor: 50, pago: true, forma: 'dinheiro', unidade_id: u })]);
    // o gerente já fechou a parte dele: bateu
    const m = (await Q(marcos, 'select ans_fechamento_dia($1, $2, $3) r', [ESPACO, u, H]))[0].r.pessoas.find((x) => x.usuario === id(9, marcos));
    if (m) await Q(marcos, 'select ans_fechar_pessoa($1, $2, $3, $4, $5::jsonb, $6)', [ESPACO, u, H, id(9, marcos), JSON.stringify(m.formas), 'Marcos Lima']);
  });
  if (!fin) return;

  // F1: regras de comissão, uma venda dividida, uma devolução, metade paga pelo cliente e uma comissão já paga
  await parte('comissões', async () => {
    const inst = await itemId('Instalação de split até 12.000 BTU');
    await api.rpc('salvar_regra_comissao', { p_espaco: ESPACO, p: { item_id: inst, base: 'fixo', valor: 40 } });
    if (qtos > 3) await api.rpc('salvar_regra_comissao', { p_espaco: ESPACO, p: { usuario: id(9, 3), base: 'lucro', pct: 8 } });
    await api.rpc('salvar_regra_comissao', { p_espaco: ESPACO, p: { usuario: id(9, 2), base: 'venda', pct: 4 } });
    // venda da Bia: metade paga agora, metade no fim do mês
    const c = await cli('Escola Girassol'), lim = await itemId('Limpeza de split');
    const p = await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { titulo: 'Limpeza dos 6 aparelhos da secretaria', tipo: 'servico', etapa: 'fila', unidade_id: u, cliente_id: c, responsavel: id(9, 2), itens: [{ item_id: lim, descricao: 'Limpeza de split', qtd: 6, preco: 180 }], desconto: 80 } });
    const tot = Number((await api.listar('pedidos', { eq: { id: p } }))[0].total), meio = Math.round(tot / 2);
    await api.rpc('receber', { p_pedido: p, p_valor: meio, p_forma: 'pix' }); await api.rpc('receber', { p_pedido: p, p_valor: tot - meio, p_forma: null, p_vencimento: maisDias(H, 9) }); await api.rpc('mover_pedido', { p_pedido: p, p_etapa: 'concluido' });
    await db.query("update ans_pedidos set concluido_em = now() - interval '2 days' where id = $1", [p]);
    if (qtos > 3) { const r = await ped('Instalação de split até 12.000 BTU', 'Rosana Teles'); if (r) await api.rpc('dividir_comissao', { p_pedido: r.id, p_partes: [{ usuario: id(9, 3), parte: 70 }, { usuario: id(9, 2), parte: 30 }] }); }
    // troca: a academia devolveu 1 dos 4 filtros
    const f = await ped('Filtro de ar lavável', 'Academia Pulso'); if (f) await db.query("insert into ans_movimentos (espaco, item_id, unidade_id, tipo, qtd, motivo, pedido_id) values ($1,$2,$3,'devolucao',1,'Troca: filtro com defeito',$4)", [ESPACO, await itemId('Filtro de ar lavável'), u, f.id]);
    if (qtos > 4) { const r = await api.rpc('comissoes_mes', { p_espaco: ESPACO, p_mes: H.slice(0, 8) + '01' }), davi = r.pessoas.find((x) => x.usuario === id(9, 4)); if (davi && Number(davi.a_pagar) > 20) await api.rpc('pagar_comissao', { p_espaco: ESPACO, p_usuario: id(9, 4), p_mes: H.slice(0, 8) + '01', p_valor: Math.floor(Number(davi.a_pagar) / 2), p_forma: 'pix' }); }
  });

  // F5: quem deve, de todas as idades, e uma cobrança já feita hoje
  await parte('quem me deve', async () => {
    await api.rpc('salvar_regua', { p_espaco: ESPACO, p: { ativa: true, antes: 3, no_dia: true, depois: [3, 10, 30] } });
    const deve = async (nome, descricao, valor, d) => api.rpc('lancar', { p_espaco: ESPACO, p: { tipo: 'entrada', descricao, categoria: 'Vendas', valor, vencimento: maisDias(H, d), cliente_id: await cli(nome), unidade_id: u } });
    await deve('Condomínio Ipê', 'Manutenção do salão de festas', 1200, -22); await deve('Escola Girassol', 'Parcela 1 de 2 da instalação', 850, -45); await deve('Escola Girassol', 'Parcela 2 de 2 da instalação', 850, 3);
    await deve('Otávio Brandão', 'Conserto do aparelho da sala', 320, -75); await deve('Rosana Teles', 'Revisão do split do quarto', 480, 0); const pad = await deve('Padaria Dois Irmãos', 'Recarga de gás da câmara fria', 260, -10);
    if (qtos > 5) await Q(5, 'select ans_marcar_cobrado($1::jsonb, $2)', [JSON.stringify([pad]), 'depois']);
  });

  // F4: metas por categoria, uma perto do limite e uma estourada, com os 3 meses anteriores
  await parte('orçamento', async () => {
    for (const [cat, v] of [['Combustível', 1500], ['Marketing', 400], ['Fornecedores', 2500], ['Contas da loja', 350], ['Aluguel', 2400]]) await api.rpc('salvar_meta_gasto', { p_espaco: ESPACO, p_categoria: cat, p_valor: v });
    const gasta = async (descricao, categoria, valor, meses = 0, dia = 5) => { const l = await api.rpc('lancar', { p_espaco: ESPACO, p: { tipo: 'saida', descricao, categoria, valor, pago: true, forma: 'pix', unidade_id: u } }); if (meses) await db.query("update ans_lancamentos set pago_em = date_trunc('month', now()) - $2 * interval '1 month' + $3 * interval '1 day', vencimento = (date_trunc('month', now()) - $2 * interval '1 month' + $3 * interval '1 day')::date where id = $1", [l, meses, dia]); };
    for (const [v, d] of [[420, 0], [385, 0], [310, 0], [270, 0]]) await gasta('Abastecimento da van', 'Combustível', v, d);
    await gasta('Anúncio no Instagram', 'Marketing', 300); await gasta('Panfletos do bairro', 'Marketing', 160); await gasta('Peças para o estoque', 'Fornecedores', 1100); await gasta('Energia da loja', 'Contas da loja', 228);
    for (const m of [1, 2, 3]) { await gasta('Abastecimento da van', 'Combustível', [1280, 1420, 1190][m - 1], m, 8); await gasta('Anúncio no Instagram', 'Marketing', [250, 300, 200][m - 1], m, 12); await gasta('Peças para o estoque', 'Fornecedores', [2300, 1900, 2600][m - 1], m, 15); await gasta('Energia da loja', 'Contas da loja', [241, 236, 260][m - 1], m, 20); await gasta('Aluguel da loja', 'Aluguel', 2400, m, 5); }
    await api.rpc('lancar', { p_espaco: ESPACO, p: { tipo: 'saida', descricao: 'Troca de óleo da van', favorecido: 'Auto Center Sul', categoria: 'Combustível', valor: 180, vencimento: maisDias(H, 4), unidade_id: u } });
  });

  // F9: custos que apareceram depois da entrega, um pedido no prejuízo
  await parte('lucro por pedido', async () => {
    const custo = async (t, c, l) => { const r = await ped(t, c); if (r) for (const x of l) await api.rpc('custo_pedido', { p_pedido: r.id, p: x }); };
    await custo('Split 12.000 BTU inverter', 'Rosana Teles', [{ tipo: 'frete', valor: 85, descricao: 'Entrega com o caminhão da distribuidora' }, { tipo: 'deslocamento', valor: 60, descricao: 'Segunda visita para ajustar' }]);
    await custo('Recarga de gás', 'Mercado Bom Dia', [{ tipo: 'deslocamento', valor: 140, descricao: 'Técnico voltou duas vezes' }, { tipo: 'comissao', valor: 96, descricao: 'Indicação do síndico' }, { tipo: 'outro', valor: 45, descricao: 'Cilindro extra de gás' }]);
    await custo('Kit tubulação 3 m', 'Otávio Brandão', [{ tipo: 'frete', valor: 38, descricao: 'Motoboy' }]);
  });
}
