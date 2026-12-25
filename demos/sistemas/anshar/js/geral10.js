// Anshar · geral, parte 10 (53-geral10.sql): Hoje em uma tela, fila de mensagens, passar o dia, taxa do cartão,
// retirada do dono, devolução de compra paga do bolso, lista de compra e vale com o fornecedor.
import { fechaDia, abertos, podeFechar } from './fecha-dia.js';
import { esc, ico, brl, hoje, maisDias, dataCurta, horaBR, janela, toast, plural, zap, num, qtdBR } from './util.js';
import { S, por, pode, tem, carregar, saldo, nomePessoa, falar, cobranca, mensagens, alvo } from './ponte.js';
import { pixMensagem } from './geral8-regras.js';
import { desenhar, feito } from './app.js';
import { montarFila, faltam, diaDeQuem, textoCompra } from './geral10-regras.js';

const NAVEGA = typeof document !== 'undefined';
if (NAVEGA && !document.querySelector('link[href$="geral10.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'geral10.css'; document.head.append(l); }
const escritorio = () => S.ctx && S.ctx.cargo !== 'tecnico' && (pode('vender') || pode('financeiro') || pode('receber'));
const naHash = (h) => location.hash.startsWith('#/' + h);
const rpc = (n, a = {}) => S.api.rpc(n, a);
const falha = (e) => toast(e.message, 'erro');

// ================================================================ 1 · Hoje em uma tela
const H = { d: null, quando: 0, chave: '' };
function lerHoje() {
  const chave = S.espaco + S.ctx.eu; if (H.chave !== chave) { H.chave = chave; H.d = null; H.quando = 0; }
  if (Date.now() - H.quando < 20000) return; H.quando = Date.now();
  rpc('g10_hoje', { p_espaco: S.espaco }).then((d) => { const mudou = JSON.stringify(d) !== JSON.stringify(H.d); H.d = d; if (mudou && (naHash('hoje') || location.hash === '' || location.hash === '#/')) desenhar(true); }).catch(() => {});
}
export function hoje10() {
  if (!escritorio()) return '';
  lerHoje(); const d = H.d; if (!d) return '';
  const lin = (n, texto, botao) => (Number(n) > 0 ? `<li><span>${texto}</span>${botao}</li>` : '');
  const bt = (a, rot) => `<button class="bt bt-mini" data-a="${a}">${rot}</button>`, vai = (h, rot) => `<a class="bt bt-mini" href="#/${h}">${rot}</a>`;
  const st = d.sem_tecnico || [], mat = d.material || [], c = d.cobrar || {}, v = d.devolver || {};
  const l = lin(st.length, `<b>${st.length}</b> ${st.length === 1 ? 'serviço de hoje sem quem faça' : 'serviços de hoje sem quem faça'}`, bt('g10semTec', 'Ver quais'))
    + lin(c.n, `<b>${c.n}</b> ${c.n === 1 ? 'conta para cobrar' : 'contas para cobrar'}, ${brl(c.total)}`, vai('fila?f=cobranca', 'Cobrar'))
    + lin(d.retornos, `<b>${d.retornos}</b> ${d.retornos === 1 ? 'retorno para lembrar' : 'retornos para lembrar'}`, vai('fila?f=retorno', 'Lembrar'))
    + lin(mat.length, `<b>${mat.length}</b> ${mat.length === 1 ? 'material faltando' : 'materiais faltando'} para hoje e amanhã`, bt('g10material', 'Ver o que falta'))
    + lin(v.n, `<b>${brl(v.total)}</b> para devolver à equipe`, bt('g10devolver', 'Devolver'))
    + lin(d.entrou, `<b>${brl(d.entrou)}</b> entrou hoje`, vai('contas', 'Ver contas'));
  const extra = (pode('vender') || pode('gestao')) && S.ctx.grava && S.ctx.equipe.length > 1 ? '<button class="link" data-a="g10passar">Alguém faltou? Passar o dia para outra pessoa</button>' : '', fecha = podeFechar() ? lin(abertos().length, `<b>${abertos().length}</b> ${abertos().length === 1 ? 'serviço em aberto' : 'serviços em aberto'} até hoje`, bt('fechaDia', 'Fechar o dia')) : '';
  return l || extra || fecha ? `<section class="bloco g10-hoje"><h2>Para resolver hoje</h2>${l || fecha ? `<ul class="g10-linhas">${fecha}${l}</ul>` : '<p class="nada">Nada pendente por aqui.</p>'}${extra}</section>` : '';
}
function semTec() {
  const l = H.d?.sem_tecnico || [];
  janela({ titulo: 'Serviços de hoje sem quem faça', botao: '', corpo: `<ul class="curta">${l.map((p) => `<li><span><a href="#/pedido/${p.id}" data-fecha10>${p.numero} ${esc(p.titulo)}</a><small>${esc([p.agendado && horaBR(p.agendado), p.cliente].filter(Boolean).join(', '))}</small></span></li>`).join('')}</ul><p class="dica">Toque no serviço para escolher quem faz.</p>`, aoAbrir(d, fecha) { d.querySelectorAll('[data-fecha10]').forEach((a) => a.addEventListener('click', fecha)); } });
}
function material() {
  const l = H.d?.material || [];
  janela({ titulo: 'Material que falta para hoje e amanhã', botao: pode('estoque') ? 'Montar a lista para o fornecedor' : '', corpo: `<ul class="curta">${l.map((m) => `<li><span>${esc(m.nome)}<small>faltam ${qtdBR(m.falta)} ${esc(m.unidade || 'un')}${m.fornecedor ? `, ${esc(m.fornecedor)}` : ''}</small></span></li>`).join('')}</ul>`,
    envia: pode('estoque') ? () => { setTimeout(() => listaFornecedor(l.map((m) => ({ id: m.item_id, qtd: Number(m.falta) }))), 0); } : undefined });
}

// ================================================================ 6 · devolver o que a pessoa pagou do bolso
async function devolver() {
  const l = await rpc('g10_devolver', { p_espaco: S.espaco });
  janela({ titulo: 'Devolver à equipe', botao: '', corpo: `${l.length ? `<label>De onde sai o dinheiro<select name="forma"><option value="pix">Pix</option><option value="dinheiro">Dinheiro do caixa</option><option value="transferencia">Transferência</option></select></label><ul class="curta">${l.map((x) => `<li><span>${esc(x.quem || 'Equipe')}: ${brl(x.valor)}<small>${esc(x.descricao)}${x.em ? `, comprado ${dataCurta(x.em)}` : ''}</small></span><button type="button" class="bt bt-mini" data-l="${x.lanc}">Devolvido</button></li>`).join('')}</ul>` : '<p class="nada">Nada para devolver. Quando alguém comprar do próprio bolso, aparece aqui.</p>'}`,
    aoAbrir(d, fecha) {
      d.querySelectorAll('[data-l]').forEach((b) => (b.onclick = async () => { b.disabled = true; try { await rpc('baixar', { p_lanc: b.dataset.l, p_forma: d.querySelector('[name=forma]').value, p_unidade: S.unidade }); b.closest('li').remove(); H.quando = 0; if (S.D.lancamentos) await carregar('lancamentos'); toast('Devolução registrada'); if (!d.querySelector('[data-l]')) { fecha(); } desenhar(true); } catch (e) { b.disabled = false; falha(e); } }));
    } });
}

// ================================================================ 3 · passar o dia de uma pessoa para outra
function passarDia() {
  const eq = S.ctx.equipe, op = (sel) => eq.map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.nome)}</option>`).join('');
  const tecs = eq.filter((p) => p.cargo === 'tecnico'), de0 = (tecs[0] || eq[0]).id, para0 = (tecs[1] || eq.find((p) => p.id !== de0)).id;
  janela({ titulo: 'Passar o dia para outra pessoa', botao: 'Passar os marcados', largo: true,
    corpo: `<div class="g10-tres"><label>Quem faltou<select name="de">${op(de0)}</select></label><label>Dia<input type="date" name="dia" required value="${hoje()}"></label><label>Quem assume<select name="para">${op(para0)}</select></label></div><div data-g10lista></div><label>Motivo<input name="motivo" required maxlength="200" placeholder="Ex.: passou mal"></label>`,
    aoAbrir(d) {
      const v = (n) => d.querySelector(`[name=${n}]`).value;
      const pinta = () => {
        const l = diaDeQuem(S.D.pedidos, v('de'), v('para'), v('dia'));
        d.querySelector('[data-g10lista]').innerHTML = v('de') === v('para') ? '<p class="dica tarde">Escolha duas pessoas diferentes.</p>' : l.length ? `<ul class="g10-marcar">${l.map(({ p, comecou, bate }) => `<li><label class="caixinha"><input type="checkbox" data-id="${p.id}" ${comecou ? '' : 'checked'}><span>${p.agendado ? horaBR(p.agendado) + ' ' : ''}${esc(p.titulo)}<small>${esc(por('clientes', p.cliente_id)?.nome || 'Sem cliente')}${comecou ? ' · já começou, marque se quiser passar' : ''}</small>${bate ? `<small class="tarde">Horário bate com ${esc(bate.titulo)} (${horaBR(bate.agendado)})</small>` : ''}</span></label></li>`).join('')}</ul>` : '<p class="nada">Essa pessoa não tem serviço nesse dia.</p>';
      };
      d.querySelectorAll('select,[name=dia]').forEach((x) => x.addEventListener('change', pinta)); pinta();
    },
    async envia(f, form) {
      const ids = [...form.querySelectorAll('[data-id]:checked')].map((x) => x.dataset.id);
      if (!ids.length) throw new Error('Marque pelo menos um serviço.');
      const n = await rpc('g10_passar', { p_espaco: S.espaco, p: { de: f.de, para: f.para, dia: f.dia, motivo: f.motivo, ids } });
      H.quando = 0; await feito(`${plural(n, 'serviço passou', 'serviços passaram')} para ${nomePessoa(f.para)}`, 'pedidos');
    } });
}

// ================================================================ 2 · fila de mensagens
const F = { m: [], tipo: '', fora: new Set() };
const TIPOS = { cobranca: 'Cobrança', retorno: 'Retorno', lembrete: 'Lembrete de amanhã' };
const lerFila = async () => { F.m = await rpc('g10_chamados', { p_espaco: S.espaco }); if (naHash('fila')) desenhar(true); };
const fila = () => montarFila({ lancamentos: S.D.lancamentos || [], clientes: S.D.clientes || [], pedidos: S.D.pedidos || [], marcados: F.m, hoje: hoje(), cobra: pode('receber'), vende: pode('vender') }).filter((x) => !F.tipo || x.tipo === F.tipo);
function abrir(x) {
  const c = por('clientes', x.cliente_id);
  if (x.tipo === 'cobranca') {
    if (x.contas.length === 1) cobranca(x.contas[0]);
    else falar(c, 'cobranca', { pix: pixMensagem(S.cfg, x.total), valor: brl(x.total), servico: `${x.contas.length} contas em aberto`, vencimento: dataCurta(x.desde) });
  } else if (x.tipo === 'retorno') falar(c, 'retorno');
  else zap(alvo(c, 'visita').telefone, mensagens(x.pedido).visita);
}
const detalhe = (x) => (x.tipo === 'cobranca' ? `${brl(x.total)}, venceu ${dataCurta(x.desde)}` : x.tipo === 'retorno' ? x.nota || 'Retorno combinado' : `${horaBR(x.pedido.agendado)} ${x.pedido.titulo}`);
const telaFila = {
  entra({ q }) { F.tipo = q?.get('f') || ''; F.fora = new Set(); lerFila().catch(falha); },
  render() {
    if (!escritorio()) return '<p class="vazio">Esta tela é para quem vende ou recebe.</p>';
    const l = fila(), r = faltam(l, F.fora), feitos = l.filter((x) => x.chamado).length;
    return `<header class="cab"><div><h1>Fila de mensagens</h1><p>${r.length ? `${plural(r.length, 'pessoa', 'pessoas')} para chamar` : 'Ninguém esperando mensagem'}${feitos ? `, ${feitos} já ${feitos === 1 ? 'chamada' : 'chamadas'}` : ''}. O WhatsApp abre com o texto pronto e quem envia é você.</p></div><div class="cab-dir">${r.length ? `<button class="bt bt-pri" data-a="proximo">${ico('zap')}Abrir o próximo (${r.length === 1 ? 'falta 1' : `faltam ${r.length}`})</button>` : ''}</div></header>
    <div class="filtros"><div class="troca" role="group" aria-label="Mostrar">${[['', 'Tudo'], ['cobranca', 'Cobranças'], ['retorno', 'Retornos'], ['lembrete', 'Amanhã']].map(([k, n]) => `<button data-a="filtra" data-f="${k}" aria-pressed="${F.tipo === k}">${n}</button>`).join('')}</div></div>
    ${l.length ? `<ul class="g10-fila">${l.map((x) => `<li class="${x.chamado ? 'feito' : ''}"><label class="caixinha"><input type="checkbox" data-g10="${x.chave}" ${!x.chamado && x.telefone && !F.fora.has(x.chave) ? 'checked' : ''} ${x.chamado || !x.telefone ? 'disabled' : ''}><span><b>${esc(x.nome)}</b><small>${TIPOS[x.tipo]}: ${esc(detalhe(x))}</small></span></label>${x.chamado ? `<span class="g10-fim">Chamado ${x.chamado === hoje() ? 'hoje' : dataCurta(x.chamado)} <button class="link" data-a="volta" data-k="${x.chave}">voltar para a fila</button></span>` : x.telefone ? '' : `<a class="link" href="#/cliente/${x.cliente_id}">cadastrar WhatsApp</a>`}</li>`).join('')}</ul>` : '<p class="vazio">Aqui entram as contas vencidas, os retornos combinados com clientes e quem tem hora marcada amanhã.</p>'}`;
  },
  depois() { document.querySelectorAll('[data-g10]').forEach((c) => (c.onchange = () => { F.fora[c.checked ? 'delete' : 'add'](c.dataset.g10); desenhar(true); })); },
  acoes: {
    async proximo() {
      const x = faltam(fila(), F.fora)[0]; if (!x) return;
      abrir(x); F.m = [...F.m, { tipo: x.tipo, ref: x.ref, dia: hoje() }]; H.quando = 0; desenhar(true);
      await rpc('g10_marcar', { p_espaco: S.espaco, p_tipo: x.tipo, p_ref: x.ref }).catch(async (e) => { await lerFila(); throw e; });
    },
    filtra(b) { F.tipo = b.dataset.f; desenhar(true); },
    async volta(b) { const x = fila().find((y) => y.chave === b.dataset.k); await rpc('g10_marcar', { p_espaco: S.espaco, p_tipo: x.tipo, p_ref: x.ref, p_feito: false }); H.quando = 0; await lerFila(); },
  },
};

// ================================================================ 4 e 5 · taxa do cartão e retirada do dono, na tela Resultado
const M = { d: null, chave: '', quando: 0 };
export function resultado10(mes, sobra) {
  if (!pode('financeiro') || !mes) return '';
  const chave = S.espaco + mes, [a, m] = mes.split('-').map(Number);
  if (M.chave !== chave || Date.now() - M.quando > 20000) {
    if (M.chave !== chave) M.d = null; M.chave = chave; M.quando = Date.now();
    rpc('g10_mes', { p_espaco: S.espaco, p_ini: `${mes}-01`, p_fim: `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}` }).then((d) => { const mudou = JSON.stringify(d) !== JSON.stringify(M.d); M.d = d; if (mudou && naHash('resultado') && !naHash('resultado-')) desenhar(true); }).catch(() => {});
  }
  const d = M.d; if (!d) return '';
  const taxa = d.taxa === undefined ? '' : `<div><dt>Taxa do cartão</dt><dd>${brl(d.taxa)}${Number(d.taxa) > 0 ? `<small>Sobrou depois da taxa: ${brl(Number(sobra) - Number(d.taxa))}. Não lance essa taxa de novo como despesa.</small>` : ''}</dd></div>`;
  return `<section class="bloco g10-mes"><h2>Cartão e retirada</h2><dl class="fatos">${taxa}<div><dt>Retirada do dono</dt><dd>${brl(d.retirada)}<small>Sai do caixa ou da conta, não entra no custo dos serviços.</small></dd></div></dl><p>${d.taxa !== undefined && S.ctx.grava ? '<button class="bt bt-mini" data-a="g10taxas">Taxas do cartão</button> ' : ''}${d.dono && S.ctx.grava ? '<button class="bt bt-mini" data-a="g10retirada">Lançar retirada</button>' : ''}</p></section>`;
}
function taxas() {
  const t = M.d?.taxas || {}, c = (n, rot) => `<label>${rot}<input name="${n}" inputmode="decimal" value="${Number(t[n]) ? String(Number(t[n])).replace('.', ',') : ''}" placeholder="%"></label>`;
  janela({ titulo: 'Taxas do cartão (%)', corpo: `<div class="dois">${c('debito', 'Débito')}${c('c1', 'Crédito à vista')}</div><div class="dois">${c('c2', 'Parcelado em 2 a 6')}${c('c7', 'Parcelado em 7 ou mais')}</div><p class="dica">Veja os números no aplicativo da sua maquininha. Elas são descontadas no resultado dos serviços e do mês.</p>`,
    async envia(d) { await rpc('g10_taxas_salvar', { p_espaco: S.espaco, p: d }); M.quando = 0; toast('Taxas salvas'); desenhar(true); } });
}
function retirada() {
  janela({ titulo: 'Retirada do dono', botao: 'Lançar retirada', corpo: '<div class="dois"><label>Valor<input name="valor" inputmode="decimal" required autofocus></label><label>De onde saiu<select name="forma"><option value="pix">Conta (Pix)</option><option value="dinheiro">Dinheiro do caixa</option><option value="transferencia">Transferência</option></select></label></div><label>Observação<input name="obs" maxlength="120" placeholder="Opcional"></label>',
    async envia(d) { await rpc('g10_retirada', { p_espaco: S.espaco, p: { ...d, valor: String(num(d.valor)), unidade_id: S.unidade } }); M.quando = 0; H.quando = 0; await feito('Retirada lançada', 'lancamentos'); } });
}

// ================================================================ 7 · lista de compra e vale com o fornecedor
const baixo = (i) => i.ativo && i.tipo === 'produto' && i.controla && Number(i.minimo) > 0 && saldo(i.id) <= Number(i.minimo);
const repor = (i) => Math.max(1, Math.ceil(Number(i.minimo) * 2 - saldo(i.id)));
const lerVales = () => rpc('g10_vales', { p_espaco: S.espaco });
async function listaFornecedor(escolhidos) {
  const l = (escolhidos ? escolhidos.map((x) => ({ i: por('itens', x.id), qtd: x.qtd })).filter((x) => x.i) : S.D.itens.filter(baixo).map((i) => ({ i, qtd: repor(i) })));
  if (!l.length) return toast('Nada abaixo do mínimo. Cadastre o mínimo nos produtos para montar a lista.', 'erro');
  const vales = await lerVales().catch(() => []), forns = [...new Set(l.map((x) => x.i.fornecedor || ''))];
  const acha = (n) => (S.D.fornecedores || []).find((f) => f.nome.toLowerCase() === n.toLowerCase());
  janela({ titulo: 'Lista para o fornecedor', botao: 'Abrir o WhatsApp', corpo: `<label>Fornecedor<select name="forn">${forns.map((f) => `<option value="${esc(f)}">${esc(f || 'Sem fornecedor no cadastro')}</option>`).join('')}</select></label><div data-g10itens></div><label>WhatsApp do fornecedor<input name="tel" inputmode="tel" required></label>`,
    aoAbrir(d) {
      const s = d.querySelector('[name=forn]'), pinta = () => {
        d.querySelector('[data-g10itens]').innerHTML = `<ul class="g10-marcar">${l.filter((x) => (x.i.fornecedor || '') === s.value).map((x) => `<li><label class="caixinha"><input type="checkbox" data-id="${x.i.id}" data-q="${x.qtd}" checked><span>${esc(x.i.nome)}<small>pedir ${qtdBR(x.qtd)} ${esc(x.i.unidade || 'un')}, tem ${qtdBR(saldo(x.i.id))}</small></span></label></li>`).join('')}</ul>`;
        d.querySelector('[name=tel]').value = acha(s.value)?.telefone || '';
      };
      s.onchange = pinta; pinta();
    },
    envia(f, form) {
      const itens = [...form.querySelectorAll('[data-id]:checked')].map((c) => { const i = por('itens', c.dataset.id); return { nome: i.nome, codigo: i.codigo, unidade: i.unidade, qtd: Number(c.dataset.q) }; });
      if (!itens.length) throw new Error('Marque pelo menos um item.');
      zap(f.tel, textoCompra({ empresa: S.cfg.nome, fornecedor: f.forn, itens, vale: Number(vales.find((v) => v.nome.toLowerCase() === f.forn.toLowerCase())?.saldo || 0) }));
    } });
}
async function valeForn() {
  const forns = S.D.fornecedores || []; if (!forns.length) return toast('Cadastre o fornecedor primeiro.', 'erro');
  const l = await lerVales();
  janela({ titulo: 'Vale com fornecedor', botao: 'Anotar vale', corpo: `${l.length ? `<ul class="curta">${l.map((v) => `<li><span>${esc(v.nome)}: ${brl(v.saldo)} de vale<small>${v.contas.length ? '' : 'Sem conta a pagar em aberto. Abata na próxima compra.'}</small></span></li>${v.contas.map((c) => `<li><span><small>${esc(c.descricao)}, ${brl(c.valor)}, vence ${dataCurta(c.vencimento)}</small></span><button type="button" class="bt bt-mini" data-f="${v.id}" data-l="${c.id}">Abater</button></li>`).join('')}`).join('')}</ul>` : '<p class="dica">Devolveu mercadoria e ficou com crédito? Anote aqui para não esquecer de abater.</p>'}<div class="dois"><label>Fornecedor<select name="forn">${forns.map((f) => `<option value="${f.id}">${esc(f.nome)}</option>`).join('')}</select></label><label>Valor do vale<input name="valor" inputmode="decimal" required></label></div><label>Observação<input name="obs" maxlength="200" placeholder="Opcional"></label>`,
    aoAbrir(d, fecha) { d.querySelectorAll('[data-l]').forEach((b) => (b.onclick = async () => { b.disabled = true; try { const v = await rpc('g10_vale_usar', { p_fornecedor: b.dataset.f, p_lanc: b.dataset.l }); fecha(); await feito(`Abatido ${brl(v)} na conta`, 'lancamentos'); } catch (e) { b.disabled = false; falha(e); } })); },
    async envia(d) { await rpc('g10_vale', { p_fornecedor: d.forn, p: { valor: String(num(d.valor)), obs: d.obs } }); toast('Vale anotado'); } });
}
export const botaoLista = () => (pode('estoque') && S.ctx.grava ? '<button class="bt" data-a="g10lista">Lista para o fornecedor</button>' : '');
export const botaoVale = () => ((pode('estoque') || pode('financeiro')) && S.ctx.grava ? '<button class="bt" data-a="g10vale">Vale com fornecedor</button>' : '');

export const acoes10 = { g10semTec: semTec, g10material: material, g10devolver: () => devolver(), g10passar: passarDia, fechaDia, g10taxas: taxas, g10retirada: retirada, g10lista: () => listaFornecedor(), g10vale: () => valeForn() };

// ================================================================ rotas, menu e exemplo
export const rotas = { fila: ['Fila de mensagens', 'zap', telaFila] };
export const menu = [['fila', 'Fila de mensagens', 'zap']];
export const financeiro = { rotas: {}, menu: [] }, estoque = { rotas: {}, menu: [] }, admin = { rotas: {}, menu: [] };

// exemplo: taxas da maquininha, um serviço de hoje sem técnico e um retorno para hoje
export async function demo(api, { ESPACO, id, db }) {
  const como = async (sql, a) => { await db.query("select set_config('app.uid', $1, false)", [id(9, 0)]); try { return (await db.query(sql, a)).rows; } finally { await db.query("select set_config('app.uid', '', false)"); } };
  await como('select ans_g10_taxas_salvar($1, $2::jsonb)', [ESPACO, JSON.stringify({ debito: '1,9', c1: '3,5', c2: '4,9', c7: '6,5' })]);
  const c = (await db.query('select id from ans_clientes where espaco = $1 and ativo and telefone is not null order by criado desc limit 1', [ESPACO])).rows[0];
  if (!c) return;
  await db.query('update ans_clientes set retorno = $2, retorno_nota = $3 where id = $1 and retorno is null', [c.id, hoje(), 'Ligar sobre o próximo serviço']);
  const s = (await db.query("select id, nome, preco from ans_itens where espaco = $1 and tipo = 'servico' and ativo order by nome limit 1", [ESPACO])).rows[0];
  if (s) await como('select ans_salvar_pedido($1, $2::jsonb)', [ESPACO, JSON.stringify({ tipo: 'servico', etapa: 'fila', titulo: s.nome, cliente_id: c.id, prazo: hoje(), itens: [{ item_id: s.id, descricao: s.nome, qtd: 1, preco: Number(s.preco) }] })]);
}
