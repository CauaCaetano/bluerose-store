// Anshar · refrigeração parte 7 (41-refrigeracao7.sql):
// - Na OS: material reservado, gás e pressões por aparelho, avisar o novo horário pelo WhatsApp e cobrar o retorno causado pelo cliente.
// - Telas: material reservado (#/rf-material), documentos com vencimento (#/rf-docs), PMOC do mês (#/rf-parcial),
//   cilindros pesados (#/rf-cilindros) e ferramentas (#/rf-ferramentas, no lugar da tela da parte 6).
// Contas sem tela em refrigeracao7-regras.js. Quem confere tudo é o banco.
import { cilFora, limiteCil, tolTxt } from './refrigeracao9-regras.js';
import { esc, ico, hoje, maisDias, dataBR, horaBR, plural, janela, toast, zap, encolhe, confirma } from './util.js';
import { S, por, pode, carregar } from './ponte.js';
import { folhaP, tabelaP } from './extra.js';
import { desenhar, ir } from './app.js';
import { ramo } from './perfil.js';
import { DO_RAMO, MANTER } from './perfil-regras.js';
import { rotas6 } from './refrigeracao6.js';
import { TIPOS_FERR, diasCom } from './refrigeracao6-regras.js';
import { blocoCil } from './campo10.js';
import { GASES } from './refrigeracao-regras.js';
import { TIPOS_DOC, nomeDoc, SIT_DOC, ACOES_FERR, num, kg, parcialContrato, msgHorario } from './refrigeracao7-regras.js';

Object.assign(DO_RAMO, { 'rf-material': 'refrigeracao', 'rf-docs': 'refrigeracao', 'rf-parcial': 'refrigeracao', 'rf-cilindros': 'refrigeracao' });
if (MANTER.refrigeracao) for (const r of ['rf-material', 'rf-docs', 'rf-parcial', 'rf-cilindros']) if (!MANTER.refrigeracao.includes(r)) MANTER.refrigeracao.push(r);

const eRefri = () => ramo() === 'refrigeracao';
const rpc = (n, a) => S.api.rpc(n, a);
const quieto = (n, a) => (S.api.quieto || S.api).rpc(n, a);
const opcoes = (l, v, vazio) => `${vazio ? `<option value="">${esc(vazio)}</option>` : ''}${l.map(([k, n]) => `<option value="${esc(k)}" ${String(k) === String(v ?? '') ? 'selected' : ''}>${esc(n)}</option>`).join('')}`;
const clientes = () => (S.D.clientes || []).slice().sort((a, b) => a.nome.localeCompare(b.nome)).map((c) => [c.id, c.nome]);
const equipe = () => (S.ctx.equipe || []).slice().sort((a, b) => (b.cargo === 'tecnico') - (a.cargo === 'tecnico') || a.nome.localeCompare(b.nome)).map((p) => [p.id, p.nome]);
const produtos = () => (S.D.itens || []).filter((i) => i.tipo === 'produto' && i.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome)).map((i) => [i.id, `${i.nome}${i.unidade ? ` (${i.unidade})` : ''}`]);
const cab = (t, sub, botoes = '') => `<header class="cab"><div><h1>${t}</h1><p>${sub}</p></div><div class="cab-dir">${botoes}</div></header>`;

// dados que chegam depois do desenho: guarda por chave e redesenha quando chegam
const G = new Map(); let deQuem = null;
function ler(k, f) {
  if (deQuem !== S.espaco) { G.clear(); deQuem = S.espaco; }
  const x = G.get(k);
  if (x) { // já na tela: confere de novo em silêncio e só redesenha se mudou
    if (x.d !== undefined && Date.now() - x.t > 8000) { x.t = Date.now(); f().then((d) => { if (JSON.stringify(d) !== JSON.stringify(x.d)) { x.d = d; desenhar(true); } }).catch(() => {}); }
    return x;
  }
  const n = { d: undefined, erro: '', t: Date.now() }; G.set(k, n);
  f().then((d) => { n.d = d; }).catch((e) => { n.erro = e.message; }).finally(() => { if (G.get(k) === n) desenhar(true); });
  return n;
}
const relê = (p) => { for (const k of [...G.keys()]) if (k.startsWith(p)) G.delete(k); desenhar(true); };
const espera = (x, txt) => (x.erro ? `<p class="erro">${esc(x.erro)}</p>` : `<p class="nada">${txt}</p>`);

// ================================================================ novo horário pelo WhatsApp
export function avisarHorario(id) {
  if (!eRefri()) return;
  const p = por('pedidos', id), c = p && por('clientes', p.cliente_id);
  if (!p?.agendado || !c?.telefone) return;
  const texto = msgHorario({ cliente: c.nome, empresa: S.cfg.nome, titulo: p.titulo, quando: p.agendado });
  janela({ titulo: 'Avisar o cliente do novo horário', botao: 'Abrir o WhatsApp', corpo: `<p>Confira a mensagem para <b>${esc(c.nome)}</b> antes de enviar.</p><label>Mensagem<textarea name="m" rows="5" maxlength="600">${esc(texto)}</textarea></label>`,
    async envia(d) { zap(c.telefone, d.m); } });
}

// ================================================================ blocos da folha do pedido
const ABERTA = ['orcamento', 'fila', 'fazendo', 'pronto'];
export function blocoRf7(P) {
  if (!eRefri() || !P?.id) return '';
  const l = [];
  if (P.agendado && ['fila', 'fazendo', 'pronto', 'orcamento'].includes(P.etapa) && por('clientes', P.cliente_id)?.telefone) l.push(`<section class="bloco"><h2>Horário</h2>${P.prioridade ? '<p><span class="rf7-urg">Urgente</span></p>' : ''}<button class="bt" data-a="rf7Avisar">${ico('zap')}Avisar o horário no WhatsApp</button></section>`);
  if (P.tipo !== 'balcao' && P.etapa !== 'cancelado' && (P.etapa !== 'concluido')) {
    const r = ler(`res:${P.id}`, () => quieto('rf_reservas', { p_pedido: P.id })), d = r.d;
    if (d && (d.pode || d.itens.length)) l.push(`<section class="bloco rf7-res"><h2>Material reservado</h2>${d.itens.length ? `<ul class="curta">${d.itens.map((i) => `<li><span><b>${esc(i.nome)}</b><small>${num(i.qtd)} ${esc(i.unidade || 'un')}${i.controla ? `. Em estoque ${num(i.fisico)}, prometido a outros serviços ${num(i.outros)}` : ''}</small>${Number(i.falta) > 0 ? `<small class="rf7-falta">Faltam ${num(i.falta)} ${esc(i.unidade || 'un')}</small>` : ''}</span></li>`).join('')}</ul>` : '<p class="nada">Nada reservado.</p>'}${d.pode ? '<button class="bt" data-a="rf7Reservar">Reservar material</button>' : ''}</section>`);
  }
  if (['fila', 'fazendo', 'pronto', 'concluido'].includes(P.etapa) && P.cliente_id) {
    const r = ler(`gas:${P.id}`, () => quieto('rf_gas_pedido', { p_pedido: P.id })), d = r.d;
    if (d && (d.lista.length || (d.pode && d.aparelhos.length))) l.push(`<section class="bloco"><h2>Gás e pressões</h2>${d.lista.length ? listaGas(d.lista, true) : '<p class="nada">Nada anotado nesta visita.</p>'}${d.pode && d.aparelhos.length ? '<button class="bt" data-a="rf7Gas">Anotar gás e pressões</button>' : ''}</section>`);
  }
  if (P.garantia_de) {
    const r = ler(`cob:${P.id}`, () => quieto('rf_cobranca', { p_pedido: P.id })), d = r.d;
    if (d?.pode) l.push(`<section class="bloco"><h2>Causa: cliente</h2><p class="dica">O retorno foi por uso ou cuidado do cliente. Ele pode ser cobrado.</p><button class="bt" data-a="rf7Cobrar">Cobrar do cliente</button></section>`);
    else if (d?.cobranca) l.push(`<section class="bloco"><h2>Causa: cliente</h2><p><a href="#/pedido/${esc(d.cobranca)}">Cobrança no pedido ${esc(d.cobranca_numero)}</a></p></section>`);
  }
  return l.join('');
}
const listaGas = (l, comAparelho) => `<ul class="curta rf7-gas">${l.map((g) => `<li><span><b>${dataBR(g.data)} · ${esc(g.gas)}${Number(g.colocado) ? ` · entrou ${kg(g.colocado)}` : ''}${Number(g.recolhido) ? ` · saiu ${kg(g.recolhido)}` : ''}</b><small>${esc([comAparelho && g.aparelho, g.baixa != null && `baixa ${num(g.baixa)} psi`, g.alta != null && `alta ${num(g.alta)} psi`, g.cilindro && `cilindro ${g.cilindro}`, g.tecnico, !comAparelho && g.pedido && `pedido ${g.pedido}`].filter(Boolean).join(' · '))}</small>${g.obs ? `<small>${esc(g.obs)}</small>` : ''}</span></li>`).join('')}</ul>`;

export async function gasDoAparelho(id) {
  const l = await rpc('rf_gas_aparelho', { p_equipamento: id });
  janela({ titulo: 'Gás e pressões do aparelho', largo: true, botao: '', corpo: l.length ? listaGas(l, false) : '<p class="nada">Nada anotado ainda. A anotação é feita dentro da OS da visita.</p>' });
}

function reservar(P) {
  const d = G.get(`res:${P.id}`)?.d; if (!d) return;
  const lista = d.itens.map((i) => [i.item_id, i.qtd]), linhas = Math.min(30, Math.max(3, lista.length + 1)), prods = produtos();
  const linha = (n) => `<div class="dois rf7-linha"><label>Material<select name="i${n}">${opcoes(prods, lista[n]?.[0], 'Escolha')}</select></label><label>Quantidade<input name="q${n}" inputmode="decimal" maxlength="9" value="${lista[n] ? esc(num(lista[n][1]).replace(/\./g, '')) : ''}"></label></div>`;
  janela({ titulo: 'Reservar material', largo: true, botao: 'Salvar a reserva', corpo: `<p class="dica">O reservado sai do disponível até o serviço ser entregue ou cancelado. Para soltar um item, deixe a quantidade vazia.</p>${Array.from({ length: linhas }, (_, n) => linha(n)).join('')}`,
    async envia(f) {
      const itens = [];
      for (let n = 0; n < linhas; n++) if (f[`i${n}`] && String(f[`q${n}`] || '').trim()) itens.push({ item_id: f[`i${n}`], qtd: String(f[`q${n}`]).trim().replace(',', '.') });
      const r = await rpc('rf_reservar', { p_pedido: P.id, p_itens: itens });
      const falta = r.itens.filter((i) => Number(i.falta) > 0);
      toast(falta.length ? `Reservado. Vai faltar: ${falta.map((i) => `${num(i.falta)} ${i.unidade || 'un'} de ${i.nome}`).join(', ')}` : 'Reserva salva', falta.length ? 'erro' : undefined);
      relê('res:');
    } });
}

function anotarGas(P) {
  const d = G.get(`gas:${P.id}`)?.d; if (!d) return;
  const ap = d.aparelhos.find((a) => a.nome.toLowerCase() === String(P.objeto || '').toLowerCase()) || (d.aparelhos.length === 1 ? d.aparelhos[0] : null);
  const gases = [...new Set([...GASES, ap?.gas, ...d.cilindros.map((c) => c.gas)].filter(Boolean))];
  janela({ titulo: 'Anotar gás e pressões', largo: true, botao: 'Anotar', corpo: `<label>Aparelho<select name="aparelho" required>${opcoes(d.aparelhos.map((a) => [a.id, a.nome]), ap?.id, 'Escolha')}</select></label>
    <div class="dois"><label>Gás<select name="gas" required>${opcoes(gases.map((g) => [g, g]), ap?.gas, 'Escolha')}</select></label><label>Cilindro <small>se saiu pesado</small><select name="cilindro">${opcoes(d.cilindros.map((c) => [c.id, `${c.codigo} (${c.gas})${c.aberto ? '' : ', sem pesagem de saída'}`]), '', 'Nenhum')}</select></label></div>
    <div class="dois"><label>Quanto entrou (kg)<input name="colocado" inputmode="decimal" maxlength="8" placeholder="0,35"></label><label>Quanto foi recolhido (kg)<input name="recolhido" inputmode="decimal" maxlength="8"></label></div>
    <div class="dois"><label>Pressão baixa (psi)<input name="baixa" inputmode="decimal" maxlength="6"></label><label>Pressão alta (psi)<input name="alta" inputmode="decimal" maxlength="6"></label></div>
    <label>Observação<input name="obs" maxlength="300"></label>`,
    async envia(f) { await rpc('rf_gas_anotar', { p_pedido: P.id, p: f }); toast('Anotado no histórico do aparelho'); relê('gas:'); } });
}

function cobrar(P) {
  janela({ titulo: 'Cobrar do cliente', botao: 'Cobrar', corpo: `<p>${P.etapa === 'concluido' ? 'O serviço já foi entregue: abre um orçamento novo com o valor, sem baixar o estoque de novo.' : 'As peças e o gás deste retorno passam a ter o preço do cadastro, e o pedido passa a ser cobrado.'}</p><label>Mão de obra ou visita (R$) <small>além das peças</small><input name="valor" inputmode="decimal" maxlength="10" placeholder="Ex.: 180,00"></label><label>O que explicar ao cliente<input name="obs" maxlength="300"></label>`,
    async envia(d) {
      const r = await rpc('rf_garantia_cobrar', { p_pedido: P.id, p: d });
      await carregar('pedidos'); relê('cob:'); toast('Cobrança criada');
      ir(r.pedido !== P.id ? '#/pedido/' + r.pedido : '#/pedidos'); // sai da folha aberta: os preços mudaram no banco
    } });
}
export const acoesRf7 = (P) => ({ rf7Avisar: () => avisarHorario(P().id), rf7Reservar: () => reservar(P()), rf7Gas: () => anotarGas(P()), rf7Cobrar: () => cobrar(P()) });

// ================================================================ material reservado
const telaMat = {
  entra() { G.delete('mat'); },
  render() {
    const x = ler('mat', () => rpc('rf_reservas_painel', { p_espaco: S.espaco, p_unidade: S.unidade }));
    const t = cab('Material reservado', 'O que está no estoque, o que já está prometido a serviço marcado e o que sobra.');
    if (!x.d) return t + espera(x, 'Somando as reservas…');
    return `${t}<section class="bloco-p">${x.d.length ? `<ul class="curta">${x.d.map((i) => `<li class="rf7-item"><div><b>${esc(i.nome)}</b><small>Em estoque ${num(i.fisico)} · reservado ${num(i.reservado)} · disponível ${num(i.livre)} ${esc(i.unidade || 'un')}</small>${Number(i.falta) > 0 ? `<small class="rf7-falta">Faltam ${num(i.falta)} ${esc(i.unidade || 'un')} para os serviços marcados</small>` : ''}${i.servicos.map((s) => `<small><a href="#/pedido/${esc(s.id)}">Pedido ${esc(s.numero)}</a>, ${dataBR(s.agendado)} às ${horaBR(s.agendado)}: ${num(s.qtd)} para ${esc(s.cliente || s.titulo)}</small>`).join('')}</div></li>`).join('')}</ul>` : '<p class="vazio">Nada reservado. Abra um serviço marcado e toque em “Reservar material”.</p>'}</section>`;
  },
};

// ================================================================ documentos com vencimento
const lerDocs = () => ler('docs', () => quieto('rf_docs', { p_espaco: S.espaco }));
function editarDoc(x) {
  const ks = (S.D.contratos || []).map((k) => [k.id, `${por('clientes', k.cliente_id)?.nome || ''}: ${k.titulo}`]);
  const j = janela({ titulo: x ? 'Editar documento' : 'Novo documento', largo: true, botao: 'Salvar', corpo: `<div class="dois"><label>Cliente<select name="cliente_id" required>${opcoes(clientes(), x?.cliente_id, 'Escolha')}</select></label><label>Tipo<select name="tipo">${opcoes(TIPOS_DOC, x?.tipo || 'art')}</select></label></div>
    <label>Nome do documento<input name="titulo" required maxlength="120" value="${esc(x?.titulo || '')}" placeholder="Ex.: ART do PMOC 2027"></label>
    ${ks.length ? `<label>Contrato <small>opcional</small><select name="contrato_id">${opcoes(ks, x?.contrato_id, 'Nenhum')}</select></label>` : ''}
    <div class="dois"><label>Número<input name="numero" maxlength="60" value="${esc(x?.numero || '')}"></label><label>Emitido em<input type="date" name="emitido" value="${esc(x?.emitido || '')}"></label></div>
    <label>Vence em<input type="date" name="vence" value="${esc(x?.vence || '')}"></label>
    <label>Link do arquivo <small>Drive, e-mail ou site, com https://</small><input name="link" type="url" maxlength="500" value="${esc(x?.link || '')}"></label>
    <label>Ou foto do documento${x?.tem_foto ? ' <small>já tem uma; escolher outra troca</small>' : ''}<input type="file" accept="image/*" data-rf7foto></label>
    <label>Anotação<input name="obs" maxlength="300" value="${esc(x?.obs || '')}"></label>${x ? '<button type="button" class="link" data-rf7apaga>Apagar este documento</button>' : ''}`,
    async envia(d) {
      const f = j.d.querySelector('[data-rf7foto]').files[0];
      await rpc('rf_doc_salvar', { p_espaco: S.espaco, p: { ...d, id: x?.id, contrato_id: d.contrato_id ?? x?.contrato_id, ...(f ? { foto: await encolhe(f, 1600, 550000) } : {}) } });
      toast('Documento salvo'); relê('docs');
    } });
  j.d.querySelector('[data-rf7apaga]')?.addEventListener('click', async () => {
    if (!(await confirma('Apagar o documento', `${x.titulo}. Não dá para desfazer.`, 'Apagar'))) return;
    try { await rpc('rf_doc_apagar', { p_id: x.id }); j.fecha(); toast('Documento apagado'); relê('docs'); } catch (e) { toast(e.message, 'erro'); }
  });
}
const telaDocs = {
  entra() { G.delete('docs'); },
  render() {
    const x = lerDocs(), d = x.d;
    const t = cab('Documentos dos clientes', `ART ou TRT, contrato, laudo do ar e o que mais vence. O aviso aparece ${d ? d.aviso_dias : 30} dias antes.`, d?.edita ? `<button class="bt bt-pri" data-a="docNovo">${ico('mais')}Novo documento</button>` : '');
    if (!d) return t + espera(x, 'Buscando os documentos…');
    return `${t}<section class="bloco-p">${d.lista.length ? `<ul class="curta">${d.lista.map((y) => `<li class="rf7-item"><div><b>${esc(y.titulo)}</b><small>${esc([nomeDoc(y.tipo), y.cliente, y.numero && `nº ${y.numero}`].filter(Boolean).join(' · '))}</small><span class="rf7-sit rf7-${esc(y.situacao)}">${SIT_DOC[y.situacao]}${y.vence ? ` · ${dataBR(y.vence)}` : ''}</span>${y.obs ? `<small>${esc(y.obs)}</small>` : ''}</div>
      <div class="rf7-bts">${y.link ? `<a class="bt bt-mini" href="${esc(y.link)}" target="_blank" rel="noopener noreferrer">Abrir o link</a>` : ''}${y.tem_foto ? `<button class="bt bt-mini" data-a="docFoto" data-id="${esc(y.id)}">Ver a foto</button>` : ''}${d.edita ? `<button class="link" data-a="docEd" data-id="${esc(y.id)}">Editar</button>` : ''}</div></li>`).join('')}</ul>` : '<p class="vazio">Nenhum documento guardado.</p>'}</section>`;
  },
  acoes: {
    docNovo: () => editarDoc(null), docEd: (b) => editarDoc(G.get('docs').d.lista.find((y) => y.id === b.dataset.id)),
    async docFoto(b) { const f = await rpc('rf_doc_foto', { p_id: b.dataset.id }); janela({ titulo: 'Documento', largo: true, botao: '', corpo: `<img class="rf7-foto" alt="Foto do documento" src="${esc(f)}">` }); },
  },
};
export function avisos7() {
  if (!eRefri() || S.ctx.cargo === 'tecnico') return '';
  const d = lerDocs().d; if (!d) return '';
  const l = d.lista.filter((y) => y.situacao === 'vencido' || y.situacao === 'vencendo');
  return l.length ? `<p class="pf-aviso rf7-aviso"><a href="#/rf-docs">${plural(l.length, 'documento vencido ou vencendo', 'documentos vencidos ou vencendo')}: ${esc(l.slice(0, 3).map((y) => `${nomeDoc(y.tipo)} de ${y.cliente} (${dataBR(y.vence)})`).join(', '))}</a></p>` : '';
}

// ================================================================ PMOC do mês, aparelho por aparelho
let mesVisto = '';
const mesAtual = () => mesVisto || hoje().slice(0, 8) + '01';
const nomeMes = (m) => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(m + 'T12:00:00Z'));
const itemPm = (a) => `<li><span><b>${esc(a.nome)}</b><small>${a.sit === 'feito' ? `Feito${a.ultima ? ` em ${dataBR(a.ultima)}` : ''}${a.por ? ` por ${esc(a.por)}` : ''}` : a.sit === 'parcial' ? `Começado: ${a.ok} de ${a.total} rotinas` : 'Falta fazer'}</small></span></li>`;
const telaPm = {
  entra() { G.delete('pm:' + mesAtual()); },
  render() {
    const m = mesAtual(), x = ler('pm:' + m, () => rpc('rf_pmoc_parcial', { p_espaco: S.espaco, p_mes: m }));
    const t = cab('PMOC do mês', 'Quantos aparelhos de cada contrato já foram feitos e quais faltam.', `<button class="bt-ico" data-a="pmAnda" data-n="-1" aria-label="Mês anterior">${ico('voltar')}</button><b>${esc(nomeMes(m))}</b><button class="bt-ico" data-a="pmAnda" data-n="1" aria-label="Próximo mês">${ico('seta')}</button>`);
    if (!x.d) return t + espera(x, 'Conferindo os aparelhos…');
    return t + (x.d.lista.length ? x.d.lista.map((k) => { const p = parcialContrato(k); return `<section class="bloco-p"><h2>${esc(k.cliente)}</h2><p><a href="#/contratos">${esc(k.contrato.titulo)}</a>: <b>${p.feitos.length} de ${p.total}</b> ${p.total === 1 ? 'aparelho feito' : 'aparelhos feitos'}</p><progress max="${p.total}" value="${p.feitos.length}" aria-label="Aparelhos feitos"></progress>
      <div class="rf7-duas">${p.faltam.length ? `<div><h3>Faltam (${p.faltam.length})</h3><ul class="curta">${p.faltam.map(itemPm).join('')}</ul></div>` : ''}${p.feitos.length ? `<div><h3>Feitos (${p.feitos.length})</h3><ul class="curta">${p.feitos.map(itemPm).join('')}</ul></div>` : ''}</div>
      <button class="bt" data-a="pmPapel" data-id="${esc(k.contrato.id)}">${ico('imprimir')}Relatório do mês</button></section>`; }).join('') : '<p class="vazio">Nenhum contrato de PMOC neste mês.</p>');
  },
  acoes: {
    pmAnda(b) { const d = new Date(mesAtual() + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + Number(b.dataset.n)); mesVisto = d.toISOString().slice(0, 10); desenhar(true); },
    pmPapel(b) {
      const k = G.get('pm:' + mesAtual()).d.lista.find((y) => y.contrato.id === b.dataset.id), p = parcialContrato(k);
      const tab = (l) => tabelaP([['Aparelho'], ['Local'], ['Situação'], ['Data'], ['Quem fez']], l.map((a) => [esc(a.nome), esc(a.local || ''), a.sit === 'feito' ? 'Feito' : a.sit === 'parcial' ? `Começado (${a.ok} de ${a.total})` : 'Falta', a.ultima ? dataBR(a.ultima) : '', esc(a.por || '')]));
      folhaP('PMOC: execução do mês', nomeMes(mesAtual()), `<p><b>${esc(k.cliente)}</b><br>${esc(k.contrato.titulo)}<br>${p.feitos.length} de ${p.total} aparelhos feitos.</p><h3>Feitos (${p.feitos.length})</h3>${p.feitos.length ? tab(p.feitos) : '<p>Nenhum ainda.</p>'}<h3>Faltam (${p.faltam.length})</h3>${p.faltam.length ? tab(p.faltam) : '<p>Nenhum.</p>'}`);
    },
  },
};

// ================================================================ cilindros: peso na saída e na volta
function editarCil(c) {
  janela({ titulo: c ? `Cilindro ${c.codigo}` : 'Novo cilindro', botao: 'Salvar', corpo: `<label>Número ou identificação<input name="codigo" required maxlength="40" value="${esc(c?.codigo || '')}" placeholder="Ex.: C-01"></label><label>Gás<select name="gas">${opcoes([...new Set([...GASES, c?.gas].filter(Boolean))].map((g) => [g, g]), c?.gas)}</select></label>${c ? `<label class="caixinha"><input type="checkbox" name="fora" ${c.ativo ? '' : 'checked'}> Saiu da lista</label>` : ''}`,
    async envia(d) { await rpc('rf_cilindro_salvar', { p_espaco: S.espaco, p: { id: c?.id, codigo: d.codigo, gas: d.gas, ativo: !d.fora } }); toast('Cilindro salvo'); relê('cil'); } });
}
function pesar(c, cuida) {
  const sai = !c.fora;
  janela({ titulo: `${sai ? 'Saída' : 'Volta'} do cilindro ${c.codigo}`, botao: 'Registrar o peso', corpo: `${sai ? (cuida ? `<label>Quem vai levar<select name="pessoa">${opcoes(equipe(), S.ctx.eu)}</select></label>` : '') : `<p>Saiu com <b>${esc(c.fora.nome || 'alguém')}</b> pesando ${kg(c.fora.saida)}.</p>`}<label>Peso na balança (kg)<input name="peso" required inputmode="decimal" maxlength="8"></label><label>Observação<input name="obs" maxlength="300"></label>`,
    async envia(d) { await rpc('rf_pesar', { p_cilindro: c.id, p: { ...d, acao: sai ? 'saida' : 'volta' } }); const w = sai ? null : (await rpc('rf_cilindros', { p_espaco: S.espaco })).lista.find((y) => y.id === c.id)?.pesagens[0], tol = w && await rpc('rf_cil_tol', { p_espaco: S.espaco });
      if (w && cilFora(w, tol)) toast(`Atenção: diferença de ${kg(Math.abs(w.diferenca))} entre a balança e as OS, acima do aceitável`, 'erro'); else toast(sai ? 'Saída registrada' : 'Volta registrada, dentro do normal'); relê('cil'); } });
}
const difTxt = (w, tol) => (w.volta == null ? 'ainda fora' : !cilFora(w, tol) ? 'normal, confere com as OS' : Number(w.diferenca) > 0 ? `${kg(w.diferenca)} sem anotação em OS` : `anotado ${kg(-w.diferenca)} a mais que a balança`);
const telaCil = {
  entra() { G.delete('cil'); },
  render() {
    const x = ler('cil', () => rpc('rf_cilindros', { p_espaco: S.espaco })), d = x.d, tol = ler('cil:tol', () => quieto('rf_cil_tol', { p_espaco: S.espaco })).d || { valor: 50, tipo: 'g' };
    const t = cab('Cilindros de gás', 'Peso na saída e na volta, comparado com o que foi anotado nas OS.', d?.cuida ? `<button class="bt" data-a="cilTol">Diferença aceitável</button><button class="bt bt-pri" data-a="cilNovo">${ico('mais')}Novo cilindro</button>` : '');
    if (!d) return t + espera(x, 'Buscando os cilindros…');
    return t + blocoCil() + `<p class="dica">Diferença de até ${tolTxt(tol)} entre a balança e as OS é normal.</p>` + (d.lista.length ? d.lista.map((c) => `<section class="bloco-p"><h2>${esc(c.codigo)} <small>${esc(c.gas)}${c.ativo ? '' : ', fora da lista'}</small></h2><p>${c.fora ? `Com ${esc(c.fora.nome || 'alguém')} desde ${dataBR(c.fora.em)}, saiu com ${kg(c.fora.saida)}` : 'Na empresa'}</p>
      <div class="rf7-bts">${d.pesa && c.ativo && (!c.fora || d.cuida || c.fora.pessoa === S.ctx.eu) ? `<button class="bt bt-mini bt-pri" data-a="cilPesar" data-id="${esc(c.id)}">${c.fora ? 'Pesar a volta' : 'Pesar a saída'}</button>` : ''}${d.cuida ? `<button class="link" data-a="cilEd" data-id="${esc(c.id)}">Editar</button>` : ''}</div>
      ${c.pesagens.length ? `<ul class="curta">${c.pesagens.map((w) => `<li><span><b>${dataBR(w.saida_em)} · ${esc(w.nome || '')}</b><small>Saiu ${kg(w.saida)}${w.volta == null ? '' : `, voltou ${kg(w.volta)}: usado ${kg(w.pesado)}`}. Anotado nas OS: ${kg(w.anotado)}${w.oss.length ? ` (${esc(w.oss.map((o) => `pedido ${o.pedido}: ${num(o.colocado)}`).join(', '))})` : ''}</small><small class="${cilFora(w, tol) ? 'rf7-falta' : ''}">${difTxt(w, tol)}</small></span></li>`).join('')}</ul>` : ''}</section>`).join('') : '<p class="vazio">Nenhum cilindro cadastrado.</p>');
  },
  acoes: {
    cilTol: async () => { const t = await rpc('rf_cil_tol', { p_espaco: S.espaco }); janela({ titulo: 'Diferença aceitável no cilindro', botao: 'Salvar', corpo: `<p class="dica">Até esse tanto de diferença entre a balança e o anotado nas OS, a pesagem aparece como normal. Acima, vira aviso.</p><div class="dois"><label>Quanto<input name="valor" required inputmode="decimal" maxlength="6" value="${esc(num(t.valor))}"></label><label>Medido em<select name="tipo">${opcoes([['g', 'gramas'], ['pct', '% do que saiu']], t.tipo)}</select></label></div>`, async envia(d) { await rpc('rf_cil_tol_salvar', { p_espaco: S.espaco, p_valor: Number(String(d.valor).replace(/\./g, '').replace(',', '.')), p_tipo: d.tipo }); toast('Salvo'); relê('cil'); } }); },
    cilNovo: () => editarCil(null), cilEd: (b) => editarCil(G.get('cil').d.lista.find((c) => c.id === b.dataset.id)),
    cilPesar: (b) => { const d = G.get('cil').d; pesar(d.lista.find((c) => c.id === b.dataset.id), d.cuida); },
  },
};

// ================================================================ ferramentas e equipamento emprestado
let filtro = 'todas';
const FILTROS = [['todas', 'Todas'], ['fora', 'Com a equipe'], ['cliente', 'Em cliente'], ['problema', 'Quebrada ou extraviada'], ['minhas', 'Comigo']];
const atrasada = (x, h) => x.no_cliente && x.devolver && x.devolver < h;
function editarFerr(x) {
  janela({ titulo: x ? `Editar: ${x.nome}` : 'Nova ferramenta ou equipamento', botao: 'Salvar', corpo: `<label>Nome<input name="nome" required minlength="2" maxlength="80" value="${esc(x?.nome || '')}" placeholder="Ex.: Bomba de vácuo, split reserva"></label>
    <div class="dois"><label>Tipo<select name="tipo">${opcoes([...new Set([...TIPOS_FERR, 'Aparelho para emprestar', x?.tipo].filter(Boolean))].map((t) => [t, t]), x?.tipo, 'Escolha')}</select></label><label>Número<input name="codigo" maxlength="60" value="${esc(x?.codigo || '')}"></label></div>
    <label>Anotação<input name="obs" maxlength="300" value="${esc(x?.obs || '')}"></label>${x ? `<label class="caixinha"><input type="checkbox" name="fora" ${x.ativo ? '' : 'checked'}> Saiu da lista</label>` : ''}`,
    async envia(d) { await rpc('rf_ferramenta_salvar', { p_espaco: S.espaco, p: { id: x?.id, nome: d.nome, tipo: d.tipo, codigo: d.codigo, obs: d.obs, ativo: !d.fora } }); toast('Salvo'); relê('fe'); } });
}
const PERGUNTA = { entrega: ['Entregar', 'Registrar a entrega'], transferencia: ['Passar para outra pessoa', 'Passar'], devolucao: ['Devolução', 'Registrar a devolução'], quebrada: ['Marcar como quebrada', 'Marcar'], extraviada: ['Marcar como extraviada', 'Marcar'], recuperada: ['Consertada ou achada', 'Registrar'], emprestimo: ['Emprestar ao cliente', 'Emprestar'], retorno_cliente: ['Voltou do cliente', 'Registrar a volta'] };
function mover(x, acao) {
  const [t, bt] = PERGUNTA[acao], quem = ['entrega', 'transferencia'].includes(acao), confere = ['entrega', 'transferencia', 'emprestimo'].includes(acao);
  janela({ titulo: `${t}: ${x.nome}`, botao: bt, corpo: `${quem ? `<label>Quem vai levar<select name="pessoa" required>${opcoes(equipe().filter((p) => p[0] !== x.com), '', 'Escolha')}</select></label>` : ''}
    ${acao === 'emprestimo' ? `<label>Cliente<select name="cliente_id" required>${opcoes(clientes(), '', 'Escolha')}</select></label><label>Devolver até<input type="date" name="devolver" required min="${hoje()}" value="${maisDias(hoje(), 7)}"></label>` : ''}
    <label>${confere ? 'Como está saindo' : 'O que aconteceu ou como voltou'}<input name="obs" maxlength="300" placeholder="${confere ? 'Ex.: completa, com 3 mangueiras' : ''}"></label>${confere ? '<label class="caixinha"><input type="checkbox" name="conferido" required> Conferi na saída: está completa e funcionando</label>' : ''}`,
    async envia(d) {
      if (confere && !d.conferido) throw new Error('Confira a ferramenta antes de sair e marque a caixa.');
      await rpc('rf_ferramenta_mover', { p_id: x.id, p: { ...d, acao, conferido: !!d.conferido } }); toast('Registrado'); relê('fe');
    } });
}
const linhaF = (x, cuida, h) => {
  const meu = x.com === S.ctx.eu, b = (a, n, pri) => `<button class="bt bt-mini ${pri ? 'bt-pri' : ''}" data-a="f7Mover" data-acao="${a}" data-id="${esc(x.id)}">${n}</button>`, u = x.mov[0];
  const bts = !x.ativo ? [] : x.no_cliente ? [cuida && b('retorno_cliente', 'Voltou do cliente', true)] : x.com ? [cuida && b('devolucao', 'Devolveu', true), (cuida || meu) && b('transferencia', 'Passar'), (cuida || meu) && x.situacao === 'ok' && b('quebrada', 'Quebrou'), (cuida || meu) && x.situacao === 'ok' && b('extraviada', 'Sumiu')]
    : x.situacao === 'ok' ? [cuida && b('entrega', 'Entregar', true), cuida && b('emprestimo', 'Emprestar ao cliente'), cuida && b('quebrada', 'Quebrou'), cuida && b('extraviada', 'Sumiu')] : [];
  if (cuida && x.ativo && x.situacao !== 'ok') bts.push(b('recuperada', 'Consertada ou achada'));
  return `<li class="rf7-item ${x.ativo ? '' : 'rf7-fora'}"><div><b>${esc(x.nome)}</b><small>${esc([x.tipo, x.codigo && `nº ${x.codigo}`].filter(Boolean).join(' · '))}</small>
    <span class="rf7-sit ${x.situacao !== 'ok' || atrasada(x, h) ? 'rf7-vencido' : ''}">${!x.ativo ? 'Fora da lista' : x.no_cliente ? `No cliente${x.cliente ? ` ${esc(x.cliente)}` : ''} até ${dataBR(x.devolver)}${atrasada(x, h) ? ', atrasado' : ''}` : x.com ? `Com ${esc(meu ? 'você' : x.com_nome || 'alguém')} desde ${dataBR(x.desde)} (${plural(diasCom(x.desde, h), 'dia', 'dias')})` : 'Na empresa'}${x.situacao !== 'ok' ? ` · ${x.situacao}` : ''}</span>
    ${u ? `<small>Último: ${esc(ACOES_FERR[u.acao] || u.acao)}${['entrega', 'devolucao', 'transferencia'].includes(u.acao) ? ` ${esc(u.pessoa || '')}` : ''} em ${dataBR(u.em)}${u.obs ? `. ${esc(u.obs)}` : ''}</small>` : ''}</div>
    <div class="rf7-bts">${bts.filter(Boolean).join('')}${x.mov.length ? `<button class="link" data-a="f7Hist" data-id="${esc(x.id)}">Histórico</button>` : ''}${cuida ? `<button class="link" data-a="f7Ed" data-id="${esc(x.id)}">Editar</button>` : ''}</div></li>`;
};
const telaFerr = {
  entra() { G.delete('fe'); if (S.ctx.cargo === 'tecnico') filtro = 'minhas'; },
  render() {
    const x = ler('fe', () => rpc('rf_ferramentas', { p_espaco: S.espaco })), d = x.d;
    const t = cab('Ferramentas e equipamentos', 'Quem está com o quê, o que está emprestado a cliente e o que quebrou ou sumiu.', d?.cuida ? `<button class="bt bt-pri" data-a="f7Nova">${ico('mais')}Nova ferramenta</button>` : '');
    if (!d) return t + espera(x, 'Buscando as ferramentas…');
    const h = d.hoje, at = d.lista.filter((y) => y.ativo), g = { todas: d.lista, fora: at.filter((y) => y.com), cliente: at.filter((y) => y.no_cliente), problema: at.filter((y) => y.situacao !== 'ok'), minhas: at.filter((y) => y.com === S.ctx.eu) }, l = g[filtro] || d.lista, tarde = at.filter((y) => atrasada(y, h));
    return `${t}${tarde.length ? `<p class="pf-aviso">${plural(tarde.length, 'empréstimo atrasado', 'empréstimos atrasados')}: ${esc(tarde.map((y) => `${y.nome}${y.cliente ? ` (${y.cliente})` : ''}`).join(', '))}</p>` : ''}<section class="bloco-p"><div class="troca rf7-filtros" role="group" aria-label="Quais mostrar">${FILTROS.map(([k, n]) => `<button data-a="f7F" data-f="${k}" aria-pressed="${filtro === k}">${n}</button>`).join('')}</div>
      ${l.length ? `<ul class="curta">${l.map((y) => linhaF(y, d.cuida, h)).join('')}</ul>` : '<p class="vazio">Nenhuma nesta lista.</p>'}</section>`;
  },
  acoes: {
    f7Nova: () => editarFerr(null), f7F(b) { filtro = b.dataset.f; desenhar(true); },
    f7Ed: (b) => editarFerr(G.get('fe').d.lista.find((y) => y.id === b.dataset.id)),
    f7Mover: (b) => mover(G.get('fe').d.lista.find((y) => y.id === b.dataset.id), b.dataset.acao),
    f7Hist(b) { const x = G.get('fe').d.lista.find((y) => y.id === b.dataset.id); janela({ titulo: `Histórico: ${x.nome}`, botao: '', corpo: `<ol class="rf-linha">${x.mov.map((m) => `<li><b>${dataBR(m.em)} às ${horaBR(m.em)}</b><span>${esc(ACOES_FERR[m.acao] || m.acao)} ${esc([m.pessoa, m.cliente].filter(Boolean).join(', '))}${m.conferido ? ' · conferida' : ''}</span><small>Registrado por ${esc(m.por || '')}${m.obs ? `. ${esc(m.obs)}` : ''}</small></li>`).join('')}</ol>` }); },
  },
};

export const rotas7 = { 'rf-material': ['Material reservado', 'itens', telaMat], 'rf-docs': ['Documentos', 'pedidos', telaDocs], 'rf-parcial': ['PMOC do mês', 'repete', telaPm], 'rf-cilindros': ['Cilindros de gás', 'itens', telaCil] };
// chamado pela refrigeracao.js depois que os módulos carregaram: a tela de ferramentas passa a ser esta
export const liga7 = () => { rotas6['rf-ferramentas'] = ['Ferramentas', 'itens', telaFerr]; };

// ================================================================ exemplo (?ramo=refrigeracao): sobre o que já está marcado, sem criar visita nova
export async function demo7(api, { ESPACO, H, sql }) {
  const um = async (q, a = []) => (await sql(q, a)).rows[0];
  const tenta = (p, n) => p.catch((e) => console.warn(`exemplo da parte 7 (${n}):`, e.message));
  const C = Object.fromEntries((await api.listar('clientes')).map((c) => [c.nome, c.id])), I = Object.fromEntries((await api.listar('itens')).map((i) => [i.nome, i]));
  const gas = I['Gás R-410A (kg)'];
  const prox = (await sql("select p.id, p.titulo from ans_pedidos p where p.espaco = $1 and p.etapa = 'fila' and p.agendado > now() - interval '12 hours' and p.tipo <> 'balcao' and p.cliente_id is not null order by p.agendado limit 2", [ESPACO])).rows;
  if (gas && prox[0]) await tenta(api.rpc('rf_reservar', { p_pedido: prox[0].id, p_itens: [{ item_id: gas.id, qtd: 1.5 }] }), 'reserva');
  if (prox[1]) await tenta(sql('update ans_pedidos set prioridade = true where id = $1', [prox[1].id]), 'urgente');
  const cli = C['Clínica Sorriso'];
  if (cli) for (const [tipo, titulo, d] of [['art', 'ART do PMOC', 18], ['laudo_ar', 'Laudo de qualidade do ar (semestral)', -6], ['contrato', 'Contrato de manutenção assinado', 210]])
    await tenta(api.rpc('rf_doc_salvar', { p_espaco: ESPACO, p: { cliente_id: cli, tipo, titulo, vence: maisDias(H, d), emitido: maisDias(H, d - 365) } }), 'documento');
  // cilindro que voltou com 100 g sem anotação
  const cil = await tenta(api.rpc('rf_cilindro_salvar', { p_espaco: ESPACO, p: { codigo: 'C-01', gas: 'R-410A' } }), 'cilindro');
  const vis = await um("select p.id, p.responsavel, p.cliente_id, p.concluido_em::date::text d, e.id eq from ans_pedidos p join ans_equipamentos e on e.cliente_id = p.cliente_id and e.desativado is null where p.espaco = $1 and p.etapa = 'concluido' and p.responsavel is not null and p.contrato_id is not null order by p.concluido_em desc limit 1", [ESPACO]);
  if (cil && vis) {
    const w = (await um("insert into ans_rf_pesagens (espaco, cilindro_id, pessoa, saida, saida_em, volta, volta_em, por) values ($1,$2,$3,13.4, $4::date + time '08:00', 12.65, $4::date + time '18:00', $3) returning id", [ESPACO, cil, vis.responsavel, vis.d])).id;
    await sql("insert into ans_rf_gas (espaco, equipamento_id, pedido_id, pesagem_id, data, gas, colocado, baixa, alta, tecnico) values ($1,$2,$3,$4,$5::date,'R-410A',0.65,118,360,$6)", [ESPACO, vis.eq, vis.id, w, vis.d, vis.responsavel]);
  }
  await tenta(api.rpc('rf_cilindro_salvar', { p_espaco: ESPACO, p: { codigo: 'C-02', gas: 'R-32' } }), 'cilindro');
  // ferramentas: uma quebrada e um aparelho reserva emprestado
  const vac = await um("select id from ans_rf_ferramentas where espaco = $1 and codigo = 'F-05'", [ESPACO]);
  if (vac) await tenta(api.rpc('rf_ferramenta_mover', { p_id: vac.id, p: { acao: 'quebrada', obs: 'Visor não liga' } }), 'quebrada');
  const res = await tenta(api.rpc('rf_ferramenta_salvar', { p_espaco: ESPACO, p: { nome: 'Split portátil reserva 12.000 BTU', tipo: 'Aparelho para emprestar', codigo: 'R-01' } }), 'reserva');
  if (res && cli) await tenta(api.rpc('rf_ferramenta_mover', { p_id: res, p: { acao: 'emprestimo', cliente_id: cli, devolver: maisDias(H, 4), conferido: true, obs: 'Com controle e duto' } }), 'empréstimo');
  // o retorno ainda sem causa vira "cliente", para aparecer o botão de cobrar
  const r = await um("select g.id from ans_pedidos g left join ans_rf_garantia_causa k on k.pedido_id = g.id where g.espaco = $1 and g.garantia_de is not null and not g.garantia_cobra and g.etapa in ('fila','fazendo','pronto') and k.pedido_id is null limit 1", [ESPACO]);
  if (r) await tenta(api.rpc('rf_garantia_causa', { p_pedido: r.id, p: { causa: 'cliente', obs: 'Filtro entupido por falta de limpeza' } }), 'causa');
  G.clear();
}
