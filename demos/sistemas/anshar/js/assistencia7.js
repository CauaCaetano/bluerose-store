// Anshar · assistência técnica, parte 7 (40-assistencia7.sql): tempo e prazos da bancada, peça encomendada na OS, teste antes e depois,
// e no aparelho usado: trava, lista para apagar dados, defeito depois da compra e margem.
import { seloLugar } from './campo10.js';
import { esc, $, ico, brl, num, hoje, maisDias, dataBR, janela, toast } from './util.js';
import { S, por, pode, carregar, nomePessoa } from './ponte.js';
import { desenhar, ir } from './app.js';
import { situacaoDe } from './assistencia-regras.js';
import { imprimirEtiqueta } from './assistencia6.js';

const erro = (e) => toast(e.message, 'erro');
export const COMPONENTES = [['tela', 'Tela'], ['toque', 'Toque'], ['camera_frontal', 'Câmera da frente'], ['camera_traseira', 'Câmera de trás'], ['som', 'Som'], ['microfone', 'Microfone'], ['carga', 'Carga'], ['botoes', 'Botões'], ['rede', 'Rede e Wi-Fi'], ['biometria', 'Biometria']];
const RES = { ok: 'OK', defeito: 'Defeito', nt: 'Não testado' };
export const LIMPEZA = [['contas', 'Conta Google, Samsung ou Microsoft removida'], ['buscar', 'iCloud e “Buscar aparelho” desligados'], ['fabrica', 'Restaurado de fábrica (dados apagados)'], ['chip', 'Chip e cartão de memória retirados'], ['senha', 'Liga sem pedir senha nem conta de ninguém']];
const DECISOES = { devolver: 'Devolvido a quem vendeu', abater: 'Vendedor abateu o valor', assumir: 'A loja assumiu' };
const SIT_ENC = { encomendada: 'A caminho', chegou: 'Chegou', estoque: 'Ficou no estoque', devolvida: 'Voltou ao fornecedor', cancelada: 'Cancelada' };
const dias = (t) => Math.max(0, Math.floor((Date.now() - new Date(t).getTime()) / 36e5));
export const haQuanto = (t) => { const h = dias(t); return h < 1 ? 'há menos de 1 hora' : h < 24 ? `há ${h} h` : `há ${Math.floor(h / 24)} ${h < 48 ? 'dia' : 'dias'}`; };

// ================================================================ 1 e 6 tempo e prazos (#/os-bancada)
let FL = null;
const lerFila = async () => { FL = await S.api.rpc('os_fila', { p_espaco: S.espaco }); if (location.hash.startsWith('#/os-bancada')) desenhar(true); };
const ETAPAS = [['orcamento', 'Orçamento'], ['fila', 'Na fila'], ['fazendo', 'Na bancada'], ['pronto', 'Pronto, esperando retirar']];
const linha = (x) => { const c = por('clientes', x.cliente_id), s = situacaoDe(x, x), e = x.encomenda; return `<li class="a7-os"><div><a href="#/pedido/${x.pedido_id}"><b>OS ${x.numero}</b> ${esc(x.objeto || x.titulo)}</a>
  <small>${esc(c?.nome || 'Sem cliente')}${x.responsavel ? ` · ${esc(nomePessoa(x.responsavel).split(' ')[0])}` : ''}</small>
  ${e ? `<small class="${e.previsao && e.previsao < hoje() ? 'deve' : ''}">Peça: ${esc(e.peca)}${e.previsao ? `, previsão ${dataBR(e.previsao)}` : ''}${e.quantas > 1 ? ` (mais ${e.quantas - 1})` : ''}</small>` : ''}</div>
  <div class="a7-t"><span class="etq sit-${s.k}">${esc(s.n)}</span><small>${haQuanto(x.desde)}</small><small class="${x.atraso > 0 ? 'deve' : ''}">${x.prazo ? `Prometido ${dataBR(x.prazo)}${x.atraso > 0 ? `, ${x.atraso} ${x.atraso === 1 ? 'dia' : 'dias'} de atraso` : ''}` : 'Sem prazo'}</small>
  <button class="link" data-a="a7Etq" data-id="${x.pedido_id}">Etiqueta</button>${seloLugar(x.pedido_id)}</div></li>`; };
const fila = {
  entra() { FL = null; lerFila().catch(erro); },
  render() {
    const cab = `<header class="cab"><div><h1>Tempo e prazos</h1><p class="dica">Os aparelhos em andamento, há quanto tempo estão em cada situação e o que passou do prazo prometido.</p></div></header>
      <form data-f="a7Etq" class="a7-busca"><label>Reimprimir etiqueta de qualquer OS<input name="n" inputmode="numeric" required placeholder="Nº da OS"></label><button class="bt">${ico('imprimir')}Imprimir</button></form>`;
    if (!FL) return `${cab}<p class="nada">Buscando…</p>`;
    const L = FL.filter((x) => !S.unidade || x.unidade_id === S.unidade), tarde = L.filter((x) => x.atraso > 0), resto = L.filter((x) => !(x.atraso > 0));
    const bloco = (t, l, cls = '') => (l.length ? `<section class="bloco a7-g ${cls}"><h2>${t} <b>${l.length}</b></h2><ul>${l.map(linha).join('')}</ul></section>` : '');
    return `${cab}${bloco('Atrasadas', tarde, 'a7-tarde')}${ETAPAS.map(([k, n]) => bloco(n, resto.filter((x) => x.etapa === k))).join('')}${L.length ? '' : '<p class="nada">Nenhum aparelho em andamento.</p>'}`;
  },
  acoes: { a7Etq: (b) => { const x = FL.find((y) => y.pedido_id === b.dataset.id); imprimirEtiqueta(por('pedidos', x.pedido_id) || { ...x, criado: x.desde }); } },
  envia: { async a7Etq(d) { const n = Number(String(d.n).replace(/\D/g, '')); const p = n && (S.D.pedidos.find((y) => y.numero === n) || (await S.api.listar('pedidos', { eq: { numero: n } }))[0]); if (!p) return toast('OS não encontrada.', 'erro'); imprimirEtiqueta(p); } },
};
export const rotas = { 'os-bancada': ['Tempo e prazos', 'tarefas', fila] };
export const menu = [['os-bancada', 'Tempo e prazos', 'tarefas']];

// ================================================================ 2 e 4 na folha da OS
const EX = new Map(); // pedido -> { enc, testes }
function extras(P) {
  const k = `${P.etapa}|${P.total}`; if (EX.get(P.id + ':k') === k) return EX.get(P.id); EX.set(P.id + ':k', k);
  Promise.all([S.api.rpc('os_encomendas_de', { p_pedido: P.id }), S.api.listar('os_testes', { eq: { pedido_id: P.id } })])
    .then(([enc, testes]) => { EX.set(P.id, { enc: enc || [], testes: testes || [] }); if (location.hash.includes(P.id)) desenhar(true); }).catch(() => {});
  return EX.get(P.id);
}
const reler = async (P, msg) => { EX.delete(P.id); EX.delete(P.id + ':k'); await carregar('pedidos', 'saldos', 'itens'); if (msg) toast(msg); ir(location.hash); };
const doTeste = (e, m) => (e?.testes || []).find((t) => t.momento === m)?.itens;
export function bloco(P, x) {
  if (!P?.id || !x?.ficha) return ''; const e = extras(P) || {}, g = S.ctx.grava, aberto = !['concluido', 'cancelado'].includes(P.etapa);
  const loja = pode('vender') || pode('estoque') || pode('gestao'), a = doTeste(e, 'antes'), d = doTeste(e, 'depois');
  const tab = a || d ? `<table class="a7-teste"><thead><tr><th></th><th>Antes</th><th>Depois</th></tr></thead><tbody>${COMPONENTES.filter(([k]) => a?.[k] || d?.[k]).map(([k, n]) => `<tr><th>${n}</th>${[a, d].map((t) => `<td class="${t?.[k] === 'defeito' ? 'deve' : ''}">${RES[t?.[k]] || '—'}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="dica">Nenhum teste anotado. O que for marcado sai no comprovante.</p>';
  const enc = (e.enc || []).map((y) => `<li class="quebra"><span>${esc(y.descricao)}${y.qtd > 1 ? ` × ${y.qtd}` : ''}<small>${[SIT_ENC[y.situacao], y.fornecedor && esc(y.fornecedor), y.custo != null && `custo ${brl(y.custo)}`, y.situacao === 'encomendada' && y.previsao && `previsão ${dataBR(y.previsao)}`, y.obs && esc(y.obs)].filter(Boolean).join(' · ')}</small></span>
    <span>${g && y.situacao === 'encomendada' && (loja || pode('mover')) ? `<button class="link" data-a="a7Chegou" data-id="${y.id}">Chegou</button>` : ''}${g && loja && ['encomendada', 'chegou'].includes(y.situacao) ? `<button class="link" data-a="a7Desistiu" data-id="${y.id}">Cliente desistiu</button>` : ''}</span></li>`).join('');
  return `<section class="bloco a7-os-b"><h2>Peça encomendada</h2>${enc ? `<ul class="curta">${enc}</ul>` : '<p class="dica">Nenhuma peça encomendada para esta OS.</p>'}${g && aberto && (loja || pode('mover')) ? '<button class="bt" data-a="a7Enc">Encomendar peça</button>' : ''}</section>
    <section class="bloco a7-os-b"><h2>Teste dos componentes</h2>${tab}${g && aberto && (pode('mover') || pode('vender')) ? `<div class="pilha"><button class="bt" data-a="a7Teste" data-v="antes">${a ? 'Mudar o teste de antes' : 'Testar antes do conserto'}</button><button class="bt" data-a="a7Teste" data-v="depois">${d ? 'Mudar o teste de depois' : 'Testar depois do conserto'}</button></div>` : ''}</section>`;
}
export const acoes = (get) => ({
  a7Enc() { const P = get(), pecas = S.D.itens.filter((i) => i.tipo === 'produto' && i.ativo !== false);
    janela({ titulo: `Encomendar peça, OS ${P.numero}`, botao: 'Salvar', corpo: `<label>Peça *<input name="d" required maxlength="160" list="a7-pecas" placeholder="Ex.: tela do A54"><datalist id="a7-pecas">${pecas.map((i) => `<option value="${esc(i.nome)}"></option>`).join('')}</datalist></label>
      <div class="dois"><label>Fornecedor<input name="f" maxlength="80"></label><label>Previsão de chegada<input name="p" type="date" value="${maisDias(hoje(), 3)}"></label></div>
      <div class="dois"><label>Quantidade<input name="q" inputmode="numeric" value="1"></label><label>Custo<input name="c" inputmode="decimal" placeholder="0,00"></label></div>`,
    async envia(d) { const i = pecas.find((y) => y.nome.toLowerCase() === d.d.trim().toLowerCase());
      await S.api.rpc('os_encomendar', { p_pedido: P.id, p: { item_id: i?.id || '', descricao: d.d, fornecedor: d.f, previsao: d.p, qtd: d.q, custo: d.c ? num(d.c) : '' } }); await reler(P, 'Peça encomendada'); } }); },
  async a7Chegou(b) { const P = get(); await S.api.rpc('os_encomenda_chegou', { p_id: b.dataset.id }); await reler(P, 'Chegada anotada'); },
  a7Desistiu(b) { const P = get(), y = EX.get(P.id)?.enc.find((z) => z.id === b.dataset.id); if (!y) return; const veio = y.situacao === 'chegou';
    janela({ titulo: 'Cliente desistiu: o que fazer com a peça', botao: 'Registrar', corpo: `<p><b>${esc(y.descricao)}</b></p><fieldset class="rc-radio">${veio ? '<label class="caixinha"><input type="radio" name="d" value="estoque" checked><span>Fica no estoque da loja</span></label>' : ''}<label class="caixinha"><input type="radio" name="d" value="fornecedor" ${veio ? '' : 'checked'}><span>${veio ? 'Volta para o fornecedor' : 'Cancelar com o fornecedor'}</span></label></fieldset><label>Observação<input name="o" maxlength="300"></label>`,
    async envia(d) { await S.api.rpc('os_encomenda_desistiu', { p_id: y.id, p: { destino: d.d, obs: d.o } }); await reler(P, 'Registrado'); } }); },
  a7Teste(b) { const P = get(), m = b.dataset.v, ja = doTeste(EX.get(P.id), m) || {};
    janela({ titulo: `Teste ${m === 'antes' ? 'antes' : 'depois'} do conserto, OS ${P.numero}`, botao: 'Salvar o teste', corpo: COMPONENTES.map(([k, n]) => `<label class="a7-lin"><span>${n}</span><select name="${k}">${Object.entries(RES).map(([v, t]) => `<option value="${v}" ${(ja[k] || 'nt') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`).join(''),
    async envia(d) { await S.api.rpc('os_teste_salvar', { p_pedido: P.id, p_momento: m, p_itens: Object.fromEntries(COMPONENTES.map(([k]) => [k, d[k]])) }); await reler(P, 'Teste salvo'); } }); },
});
// põe o teste no comprovante que acabou de ser montado, antes da assinatura
export async function testesNoComprovante(id, papel) {
  const L = await S.api.listar('os_testes', { eq: { pedido_id: id } }).catch(() => []); const html = testesHTML(L, papel);
  if (html) $('#impresso .rc-ass')?.insertAdjacentHTML('beforebegin', html);
}
export function testesHTML(L, papel = 'a4') {
  const t = (m) => L.find((x) => x.momento === m)?.itens, a = t('antes'), d = t('depois'); if (!a && !d) return '';
  const linhas = COMPONENTES.filter(([k]) => a?.[k] || d?.[k]).map(([k, n]) => `<tr><td>${n}</td>${a ? `<td class="d">${RES[a[k]] || '—'}</td>` : ''}${d ? `<td class="d">${RES[d[k]] || '—'}</td>` : ''}</tr>`).join('');
  const tit = `<p><b>Teste dos componentes</b></p>`; return `${tit}<table class="${papel === '80' ? '' : 'itens'}"><tr><th></th>${a ? '<th class="d">Antes</th>' : ''}${d ? '<th class="d">Depois</th>' : ''}</tr>${linhas}</table>`;
}

// ================================================================ 3 e 5 aparelho usado (a lista de usados é da parte 6)
export function margemHTML(r) { const m = r?.margem; return m ? `<small>custo ${brl(m.custo)}${Number(m.reparos) ? ` (reparos ${brl(m.reparos)})` : ''} · ${r.vendido ? 'ganhou' : 'sobra'} <b class="${Number(m.margem) < 0 ? 'deve' : ''}">${brl(m.margem)}</b></small>` : ''; }
export function janelaUsado(x, r, depois) {
  if (!r) return; const g = S.ctx.grava, saiu = r.vendido || r.devolvido;
  const hist = r.defeitos.length ? `<ul class="curta">${r.defeitos.map((d) => `<li class="quebra"><span>${esc(d.descricao)}<small>${dataBR(d.em)} · ${DECISOES[d.decisao]}${Number(d.valor) ? ` ${brl(d.valor)}` : ''}</small></span></li>`).join('')}</ul>` : '';
  const fim = async (msg) => { await carregar('itens', 'saldos', 'lancamentos'); await depois(); toast(msg); };
  janela({ titulo: `${x.marca || ''} ${x.modelo}`.trim(), botao: g && !r.devolvido ? 'Salvar' : '', largo: true, corpo: `${r.impede ? `<p class="aviso-p">Não vai para venda: o aparelho ${esc(r.impede)}.</p>` : ''}
    ${r.margem ? `<dl class="a7-margem">${[['Pago a quem vendeu', r.margem.pago], ['Reparos', r.margem.reparos], [r.vendido ? 'Vendido por' : 'Preço de venda', r.margem.preco], ['Margem', r.margem.margem]].map(([k, v]) => `<div><dt>${k}</dt><dd>${brl(v)}</dd></div>`).join('')}</dl>` : ''}
    <fieldset class="rc-radio" ${saiu ? 'disabled' : ''}><legend>Antes de vender</legend>${LIMPEZA.map(([k, n]) => `<label class="caixinha"><input type="checkbox" name="l_${k}" ${r.lista.includes(k) ? 'checked' : ''}><span>${n}</span></label>`).join('')}
    <label class="caixinha"><input type="checkbox" name="bloq" ${r.bloqueado ? 'checked' : ''}><span>Aparelho travado ou bloqueado<small>Conta de outra pessoa, operadora, IMEI ou senha.</small></span></label><label>O que está travado<input name="bm" maxlength="200" value="${esc(r.motivo || '')}"></label></fieldset>
    <h3>Defeito descoberto depois</h3>${hist}${r.devolvido ? '' : `<label>Defeito<input name="def" maxlength="300" placeholder="Deixe vazio se não tem"></label><div class="dois"><label>O que fazer<select name="dec">${r.vendido ? '<option value="assumir">A loja assume</option>' : '<option value="assumir">A loja assume</option><option value="abater">Vendedor devolve uma parte</option><option value="devolver">Devolver o aparelho ao vendedor</option>'}</select></label><label>Como o vendedor paga<select name="forma"><option value="dinheiro">Dinheiro</option><option value="pix">Pix</option><option value="credito">Tirar do crédito dele</option></select></label></div><label>Valor que o vendedor devolve (só no abatimento)<input name="val" inputmode="decimal"></label>`}`,
  async envia(d) {
    if (!saiu) {
      await S.api.rpc('os_usado_limpeza', { p_id: x.id, p_itens: LIMPEZA.filter(([k]) => d['l_' + k]).map(([k]) => k) });
      if (!!d.bloq !== r.bloqueado || (d.bloq && d.bm !== (r.motivo || ''))) await S.api.rpc('os_usado_bloqueio', { p_id: x.id, p: { bloqueado: !!d.bloq, motivo: d.bm } });
    }
    if (d.def?.trim()) await S.api.rpc('os_usado_defeito', { p_id: x.id, p: { descricao: d.def, decisao: d.dec, forma: d.forma, valor: d.val ? num(d.val) : '' } });
    await fim('Salvo');
  } });
}

// ================================================================ demonstração (assistencia.js chama no fim)
export async function demo(api, { ESPACO, db, jl, mv, pg, rs }) {
  const todos = (def = {}) => Object.fromEntries(COMPONENTES.map(([k]) => [k, def[k] || 'ok']));
  await api.rpc('os_teste_salvar', { p_pedido: jl.id, p_momento: 'antes', p_itens: todos({ tela: 'defeito', toque: 'nt' }) });
  await api.rpc('os_teste_salvar', { p_pedido: mv.id, p_momento: 'antes', p_itens: todos() });
  await api.rpc('os_teste_salvar', { p_pedido: mv.id, p_momento: 'depois', p_itens: todos() });
  await api.rpc('os_encomendar', { p_pedido: rs.id, p: { descricao: 'Flat do conector de carga', fornecedor: 'Distribuidora Sul', custo: 28, previsao: maisDias(hoje(), 2) } });
  await api.rpc('os_encomendar', { p_pedido: pg.id, p: { descricao: 'Aro da tela Redmi Note 12', fornecedor: 'Peças Rio', custo: 22, previsao: maisDias(hoje(), 3) } });
  // usados: o iPhone já limpo, o Galaxy travado, o Moto com um abatimento
  const u = (await db.query('select id, modelo from ans_os_usados where espaco = $1', [ESPACO])).rows, de = (m) => u.find((y) => y.modelo === m)?.id;
  if (de('iPhone 11')) await api.rpc('os_usado_limpeza', { p_id: de('iPhone 11'), p_itens: LIMPEZA.map(([k]) => k) });
  if (de('Galaxy S21 FE')) await api.rpc('os_usado_bloqueio', { p_id: de('Galaxy S21 FE'), p: { bloqueado: true, motivo: 'Conta Samsung de outra pessoa' } });
  if (de('Moto G60')) await api.rpc('os_usado_defeito', { p_id: de('Moto G60'), p: { descricao: 'Bateria estufada', decisao: 'abater', valor: 60, forma: 'pix' } });
}
