// Anshar · funções novas de Serviços (21/12/2026), cada uma nascida de uma reclamação (pesquisa-2/vendas-servicos.md).
// R60 contrato de manutenção · R62 voltou em garantia · R64 prazo por etapa e acompanhamento · R65 vários locais por cliente · R67 cancelar com motivo e reabrir.
// rotas: id -> [nome, ícone, tela, recurso do plano]. menu: itens que entram no fim do menu de Serviços.
import { esc, $, ico, brl, dataBR, dataCurta, horaBR, hoje, maisDias, diaDe, plural, janela, confirma, toast, acha, baixarCSV, num, zap } from './util.js';
import { S, por, pode, tem, carregar, nomePessoa, ETAPAS, falta, salvarConfig } from './ponte.js';
import { mais, folhaP, tabelaP, linkMapa } from './extra.js';
import { feito, desenhar, ir } from './app.js';
import { acompanha } from './folha.js';
import { abrirPmoc, botaoPmoc, infoContrato } from './refrigeracao.js'; // refrigeração: plano PMOC do contrato

// ---------------------------------------------------------------- ajudas que a folha do pedido, o Hoje e a Agenda usam
const VIVAS = ['orcamento', 'fila', 'fazendo', 'pronto'];
const vertudo = () => S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const grava = () => S.ctx.grava;
const PRAZO0 = { orcamento: 3, fila: 3, fazendo: 5, pronto: 3 };
export const prazos = () => ({ ...PRAZO0, ...(S.cfg.prazo_etapas || {}) });
const dias = (de) => Math.max(0, Math.floor((Date.now() - new Date(de).getTime()) / 864e5));
// quantos dias o pedido está parado na etapa e quanto passou do combinado
export const parado = (p) => { if (!VIVAS.includes(p.etapa) || !p.etapa_desde) return null; const lim = Number(prazos()[p.etapa]) || 0, d = dias(p.etapa_desde); return { d, lim, passou: lim > 0 && d > lim }; };
export const parados = (l = S.D.pedidos) => l.filter((p) => parado(p)?.passou).sort((a, b) => parado(b).d - parado(b).lim - (parado(a).d - parado(a).lim));
export const linkAcomp = (p) => new URL(`orcamento.html?a=${p.token_acomp}`, location.href).href;
const MOTIVOS = { desistiu: 'Cliente desistiu', preco: 'Achou caro', prazo: 'Demorou demais', outro_lugar: 'Fechou com outra empresa', sem_peca: 'Sem peça ou material', duplicado: 'Pedido repetido', erro: 'Lançado errado', contrato: 'Contrato encerrado', outro: 'Outro motivo', sem: 'Sem motivo escolhido' };
const CADA = { 1: 'Todo mês', 2: 'A cada 2 meses', 3: 'A cada 3 meses', 4: 'A cada 4 meses', 6: 'A cada 6 meses', 12: 'Uma vez por ano' };
const ANTES = { orcamento: 'orçamento', fila: 'a fila', fazendo: 'fazendo', pronto: 'pronto', concluido: 'entregue' };
const nome1 = (id) => (id ? nomePessoa(id) : 'Sem responsável');
const opPessoas = (sel, vazio = 'Sem responsável') => `<option value="">${vazio}</option>${S.ctx.equipe.map((g) => `<option value="${g.id}" ${g.id === sel ? 'selected' : ''}>${esc(g.nome)}</option>`).join('')}`;
const opClientes = (sel) => `<option value="">Escolha o cliente</option>${S.D.clientes.filter((c) => c.ativo || c.id === sel).map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}`;
const garantiaAte = (p) => (p.concluido_em ? maisDias(diaDe(p.concluido_em), Number(p.garantia_dias) || 0) : '');

// locais de cada cliente: lidos do banco por cliente e guardados nesta sessão
const LOC = new Map(), lendo = new Set();
export const locaisDe = (c) => LOC.get(c);
export function lerLocais(c, depois = () => desenhar(true)) {
  if (!c || LOC.has(c) || lendo.has(c)) return; lendo.add(c);
  S.api.listar('locais', { eq: { cliente_id: c }, ordem: [['nome']] }).then((l) => { LOC.set(c, l); lendo.delete(c); depois(); }).catch(() => lendo.delete(c));
}
const esquece = (c) => { if (c) LOC.delete(c); else LOC.clear(); };
// campo "Local do cliente" da folha do pedido: aparece quando o cliente tem mais de um endereço cadastrado
export function campoLocal(P, ed) {
  if (!P.cliente_id) return ''; const l = locaisDe(P.cliente_id); if (!l) { lerLocais(P.cliente_id); return ''; }
  const vivos = l.filter((x) => x.ativo || x.id === P.local_id); if (!vivos.length) return ed ? `<p class="dica serv-loc0">Este cliente tem um endereço só. <a href="#/locais?cliente=${P.cliente_id}">Cadastrar outro local</a></p>` : '';
  return `<label>Local do cliente<select data-local ${ed ? '' : 'disabled'}><option value="">Endereço principal</option>${vivos.map((x) => `<option value="${x.id}" ${x.id === P.local_id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>`;
}
// troca o local: o endereço do pedido passa a ser o do local (é o que vai para a rota e para a ordem de serviço)
export function escolheLocal(P, id) {
  const l = (locaisDe(P.cliente_id) || []).find((x) => x.id === id); P.local_id = id || null;
  P.endereco = l?.endereco || (id ? P.endereco : por('clientes', P.cliente_id)?.endereco || P.endereco);
  return l;
}
// grava o local depois de salvar o pedido (só quando mudou)
export async function gravaLocal(id, local) { const p = por('pedidos', id); if ((p?.local_id || null) === (local || null)) return false; await S.api.rpc('servico_dados', { p_pedido: id, p: { local_id: local || null } }); return true; }

// blocos da lateral do pedido: retorno de garantia, visita de contrato e o acompanhamento do cliente
export function blocosPedido(P) {
  if (!P?.id) return ''; const o = P.garantia_de && por('pedidos', P.garantia_de), k = P.contrato_id, pz = parado(P), volt = S.D.pedidos.filter((x) => x.garantia_de === P.id && x.etapa !== 'cancelado');
  return `${P.garantia_de ? `<section class="bloco ${P.garantia_cobra ? 'urge' : 'bom'}"><h2>${P.garantia_cobra ? 'Retorno cobrado' : 'Retorno em garantia'}</h2><p>Voltou ${o ? `do <a href="#/pedido/${o.id}">pedido ${o.numero}</a>` : `de um <a href="#/pedido/${P.garantia_de}">pedido entregue</a>`}${o?.responsavel ? `, feito por ${esc(nome1(o.responsavel))}` : ''}.</p><p class="dica">${P.garantia_cobra ? 'Estava fora da garantia: este pedido é cobrado.' : 'Dentro da garantia: os serviços entram sem cobrar.'}</p></section>` : ''}
  ${k ? `<section class="bloco"><h2>Visita de contrato</h2><p>Visita de ${dataBR(P.contrato_data)}, coberta pela mensalidade.</p><a class="link" href="#/contratos?ver=${k}">Ver o contrato</a></section>` : ''}
  ${volt.length ? `<section class="bloco urge"><h2>Voltou ${plural(volt.length, 'vez', 'vezes')}</h2><ul class="curta">${volt.map((x) => `<li><span><a href="#/pedido/${x.id}">Pedido ${x.numero}</a><small>${dataBR(x.criado)}, ${x.garantia_cobra ? 'cobrado' : 'sem cobrar'}</small></span><span class="etq e-${x.etapa}">${ETAPAS[x.etapa]}</span></li>`).join('')}</ul></section>` : ''}
  ${P.etapa !== 'cancelado' ? `<section class="bloco serv-acomp"><h2>Acompanhamento do cliente</h2>${pz ? `<p class="${pz.passou ? 'tarde' : ''}">${pz.d ? `Há ${plural(pz.d, 'dia', 'dias')}` : 'Desde hoje'} em “${ETAPAS[P.etapa]}”${pz.lim ? `, o combinado é até ${plural(pz.lim, 'dia', 'dias')}` : ''}.</p>` : ''}${P.recado_cliente ? `<p class="quebra">Recado para o cliente: <i>${esc(P.recado_cliente)}</i></p>` : ''}<p class="dica">O cliente abre o link e vê a etapa, a data e o seu recado. Valores não aparecem.</p><div class="pilha">${pode('vender') && por('clientes', P.cliente_id)?.telefone ? `<button class="bt" data-a="acompZap">${ico('zap')}Mandar o link de acompanhamento</button>` : ''}<button class="bt" data-a="acompVer">${ico('olho')}Ver o acompanhamento</button>${grava() && pode('mover') ? `<button class="link" data-a="acompRecado">${P.recado_cliente ? 'Mudar o recado para o cliente' : 'Deixar recado para o cliente'}</button>` : ''}<button class="link" data-a="acompCopia">Copiar o link</button></div></section>` : ''}`;
}
// ações da folha do pedido (chamadas a partir do t-pedidos.js)
export const acoesPedido = (P, relê) => ({
  acompCopia: async () => { const l = linkAcomp(P); try { await navigator.clipboard.writeText(l); toast('Link de acompanhamento copiado'); } catch { janela({ titulo: 'Link de acompanhamento', botao: '', corpo: `<label>Copie daqui<input value="${esc(l)}" readonly></label>` }); } },
  acompZap: () => { const c = por('clientes', P.cliente_id); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.'); zap(c.telefone, `Olá${c.nome ? `, ${c.nome.split(' ')[0]}` : ''}! Aqui você acompanha o pedido ${P.numero} (${P.titulo}) da ${S.cfg.nome}: ${S.demo ? '(o link aparece aqui)' : linkAcomp(P)}`); },
  acompVer: async () => { const o = await S.api.rpc('acompanhar', { p_token: P.token_acomp }); if (!o) throw new Error('Não achei o acompanhamento deste pedido.'); janela({ titulo: 'O que o cliente vê no link', largo: true, botao: '', corpo: `${acompanha(o)}${S.demo ? '' : `<p class="dica"><a href="${esc(linkAcomp(P))}" target="_blank" rel="noopener">Abrir em outra aba</a></p>`}` }); },
  acompRecado: () => janela({ titulo: 'Recado para o cliente', botao: 'Salvar recado', corpo: `<p>Aparece no link de acompanhamento. Ex.: “A peça chega na quinta, já reservamos o horário.”</p><label>Recado<textarea name="r" rows="3" maxlength="300">${esc(P.recado_cliente || '')}</textarea></label><p class="dica">Deixe em branco para tirar o recado.</p>`, async envia(d) { await S.api.rpc('servico_dados', { p_pedido: P.id, p: { recado_cliente: d.r } }); await relê(); toast(d.r.trim() ? 'Recado salvo: o cliente já vê no link' : 'Recado tirado'); } }),
  // R62: voltou em garantia. Mostra se ainda vale, cria o retorno ligado ao pedido e avisa quando vai ser cobrado
  volta: () => voltouGarantia(P),
  // R67: cancelar pede o motivo e confirma; pedido pago só o administrador cancela, devolvendo o valor
  cancela: () => cancelar(P, relê),
  reabre: () => reabrir(P, relê), voltaEtapa: () => reabrir(P, relê),
});
export function voltouGarantia(P, depois) {
  const ate = garantiaAte(P), dentro = Number(P.garantia_dias) > 0 && ate >= hoje(), gest = pode('gestao');
  janela({ titulo: `Voltou: pedido ${P.numero}`, botao: 'Abrir o retorno', corpo: `<p class="${dentro ? 'serv-ok' : 'serv-alerta'}">${dentro ? `Dentro da garantia: vale até ${dataBR(ate)}. O retorno entra sem cobrar.` : Number(P.garantia_dias) ? `A garantia venceu em ${dataBR(ate)}. O retorno vai ser cobrado pelo preço de hoje.` : 'Este pedido não tinha garantia. O retorno vai ser cobrado pelo preço de hoje.'}</p>
    <label>O que voltou a acontecer<input name="motivo" required minlength="3" maxlength="300" autofocus placeholder="Ex.: voltou a pingar na parede"></label><label>Quem vai atender<select name="responsavel">${opPessoas(P.responsavel)}</select></label>
    ${!dentro && gest ? '<label class="caixinha"><input type="checkbox" name="excecao"><span>Atender como garantia mesmo assim<small>Não cobra. Fica anotado que foi exceção da gestão.</small></span></label>' : ''}<p class="dica">O retorno fica ligado a este pedido, com os mesmos serviços, e conta no resumo de retrabalho.</p>`,
  async envia(d) { const id = await S.api.rpc('voltou_garantia', { p_pedido: P.id, p: { motivo: d.motivo, responsavel: d.responsavel || null, excecao: !!d.excecao } }); await carregar('pedidos'); toast(dentro || d.excecao ? 'Retorno aberto, sem cobrar' : 'Retorno aberto: este é cobrado'); if (depois) depois(id); else ir('#/pedido/' + id); } });
}
export function cancelar(P, relê) {
  const pago = Number(P.pago) > 0, adm = pode('admin'), entregue = P.etapa === 'concluido';
  if (entregue && !pode('gestao')) throw new Error('Pedido entregue só a gestão cancela.');
  if (pago && !adm) return janela({ titulo: `Cancelar o pedido ${P.numero}?`, botao: '', corpo: `<p class="serv-alerta">Este pedido tem ${brl(P.pago)} pagos. Só o administrador cancela um pedido pago, porque o valor precisa ser devolvido ao cliente.</p><p>Peça para ${esc(S.ctx.equipe.find((g) => g.cargo === 'dono')?.nome || 'o administrador')} cancelar.</p>` });
  const c = por('clientes', P.cliente_id);
  janela({ titulo: `Cancelar o pedido ${P.numero}?`, botao: 'Cancelar pedido', perigo: true, corpo: `<p><b>${esc(P.titulo)}</b>${c ? `, de ${esc(c.nome)}` : ''}. ${brl(P.total)}.${entregue ? ' Ele já foi entregue: o estoque usado volta.' : ''}</p>
    <label>Por que está cancelando<select name="tipo" required><option value="">Escolha o motivo</option>${Object.entries(MOTIVOS).filter(([k]) => !['contrato', 'sem'].includes(k)).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label>Mais detalhes<input name="m" maxlength="280" placeholder="Opcional, a não ser em “Outro motivo”"></label>
    ${pago ? `<label class="caixinha serv-alerta"><input type="checkbox" name="dev" required><span>Devolver ${brl(P.pago)} ao cliente<small>A devolução sai do caixa (dinheiro precisa de caixa aberto) e fica no histórico.</small></span></label>` : ''}<p class="dica">Dá para reabrir depois: o pedido volta para a etapa em que estava.</p>`,
  async envia(d) { if (d.tipo === 'outro' && d.m.trim().length < 3) throw new Error('Escreva o motivo do cancelamento.'); await S.api.rpc('cancelar', { p_pedido: P.id, p_tipo: d.tipo, p_motivo: d.m.trim() || null, p_devolver: !!d.dev }); await relê(); toast(pago ? 'Pedido cancelado e valor devolvido' : 'Pedido cancelado'); } });
}
export async function reabrir(P, relê) {
  const alvo = P.etapa === 'cancelado' ? (P.etapa_antes === 'concluido' ? 'pronto' : P.etapa_antes && P.etapa_antes !== 'cancelado' ? P.etapa_antes : 'fila') : { concluido: 'pronto', pronto: 'fazendo', fazendo: 'fila', fila: 'orcamento' }[P.etapa];
  if (!(await confirma(P.etapa === 'cancelado' ? `Reabrir o pedido ${P.numero}?` : `Voltar o pedido ${P.numero} para “${ETAPAS[alvo]}”?`, P.etapa === 'cancelado' ? `Ele volta para “${ETAPAS[alvo]}”, onde estava quando foi cancelado.` : P.etapa === 'concluido' ? 'Ele volta para “Pronto” e o estoque usado volta para a prateleira até entregar de novo.' : `Ele sai de “${ETAPAS[P.etapa]}” e volta uma etapa.`, P.etapa === 'cancelado' ? 'Reabrir pedido' : 'Voltar etapa', false))) return;
  const e = await S.api.rpc('reabrir', { p_pedido: P.id }); await relê(); toast(`Pedido em “${ETAPAS[e]}”`);
}
// voltar uma etapa / reabrir: quando o botão aparece
export const podeVoltar = (P) => grava() && pode('mover') && P.id && ((['fila', 'fazendo', 'pronto'].includes(P.etapa) && !(S.ctx.cargo === 'tecnico' && P.etapa === 'fila')) || (['cancelado', 'concluido'].includes(P.etapa) && pode('gestao')));
// cria as visitas dos contratos que estão chegando (uma vez por sessão; a gestão também abre a tela Contratos)
let gerou = false;
export function gerarVisitas() {
  if (gerou || !grava() || !pode('vender') || !tem('agenda')) return; gerou = true;
  S.api.quieto.rpc('gerar_visitas', { p_espaco: S.espaco }).then(async (n) => { if (n > 0) { await carregar('pedidos'); toast(`${plural(n, 'visita de contrato entrou', 'visitas de contrato entraram')} na agenda`); desenhar(true); } }).catch(() => { gerou = false; });
}

// ---------------------------------------------------------------- R60 contratos de manutenção
let K = { l: null, r: {}, texto: '', sit: 'ativo', vez: 0, ver: null };
async function lerContratos() { const v = ++K.vez, r = await S.api.rpc('contratos_painel', { p_espaco: S.espaco, p_texto: K.texto.trim() || null, p_situacao: K.sit || null }); if (v !== K.vez) return; K.l = r.lista || []; K.r = r; if (location.hash.startsWith('#/contratos')) desenhar(true); }
const prox = (k) => (k.situacao !== 'ativo' ? '' : k.fim && k.proxima > k.fim ? 'sem mais visitas' : dataBR(k.proxima));
function editarContrato(k = {}) {
  const itens = S.D.itens.filter((i) => i.ativo && i.tipo === 'servico'), it0 = k.itens?.[0], cli = k.cliente_id || '';
  const corpoCli = (c, sel = k) => { const ls = (locaisDe(c) || []).filter((x) => x.ativo), eq = (S.D.equipamentos || []).filter((x) => x.cliente_id === c); return `${ls.length ? `<label>Local<select name="local_id"><option value="">Endereço principal</option>${ls.map((x) => `<option value="${x.id}" ${x.id === sel.local_id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>` : ''}${eq.length ? `<fieldset class="serv-eqs"><legend>Equipamentos cobertos</legend>${eq.map((x) => `<label class="caixinha"><input type="checkbox" name="eq" value="${x.id}" ${(sel.equipamentos || []).includes(x.id) ? 'checked' : ''}><span>${esc(x.nome)}${x.local_id ? `<small>${esc((locaisDe(c) || []).find((l) => l.id === x.local_id)?.nome || '')}</small>` : ''}</span></label>`).join('')}</fieldset>` : c ? '<p class="dica">Este cliente não tem equipamentos cadastrados. Dá para cadastrar na ficha do cliente.</p>' : ''}`; };
  const j = janela({ titulo: k.id ? `Contrato ${k.numero}` : 'Novo contrato de manutenção', largo: true, botao: k.id ? 'Salvar contrato' : 'Criar contrato', corpo: `
    <label>O que o contrato cobre<input name="titulo" required maxlength="160" value="${esc(k.titulo || '')}" placeholder="Ex.: limpeza trimestral de 12 aparelhos" autofocus></label>
    <label>Cliente<select name="cliente_id" required data-kcli>${opClientes(cli)}</select></label><div data-kloc>${corpoCli(cli)}</div>
    <div class="dois"><label>Serviço de cada visita<select name="item"><option value="">Escreva abaixo</option>${itens.map((i) => `<option value="${i.id}" ${i.id === it0?.item_id ? 'selected' : ''}>${esc(i.nome)}</option>`).join('')}</select></label><label>Quantidade por visita<input name="qtd" inputmode="decimal" value="${it0?.qtd ?? 1}" required></label></div>
    <div class="dois"><label>De quanto em quanto tempo<select name="cada_meses">${Object.entries(CADA).map(([m, n]) => `<option value="${m}" ${Number(m) === (k.cada_meses || 3) ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Quem faz as visitas<select name="responsavel">${opPessoas(k.responsavel)}</select></label></div>
    <div class="dois"><label>Começa em<input type="date" name="inicio" required value="${k.inicio || hoje()}"></label><label>Termina em<input type="date" name="fim" value="${k.fim || maisDias(hoje(), 365)}"><small class="dica">Em branco: sem data para acabar.</small></label></div>
    <div class="dois"><label>Próxima visita<input type="date" name="proxima" required value="${k.proxima || hoje()}"></label><label>Horário<input type="time" name="hora" value="${(k.hora || '08:00').slice(0, 5)}"></label><label>Duração (min)<input type="number" name="duracao" min="15" max="1440" value="${k.duracao || 120}"></label><label>Criar na agenda com<select name="antecedencia">${[[7, '7 dias'], [15, '15 dias'], [30, '30 dias'], [0, 'no dia']].map(([v, n]) => `<option value="${v}" ${v === (k.antecedencia ?? 15) ? 'selected' : ''}>${n} de antecedência</option>`).join('')}</select></label></div>
    <div class="dois"><label>Mensalidade<input name="valor" inputmode="decimal" value="${k.valor ? String(k.valor).replace('.', ',') : ''}" placeholder="0,00"></label><label>Dia de cobrar<input type="number" name="dia_cobranca" min="1" max="28" value="${k.dia_cobranca || 10}"></label></div>
    <label>Lista de conferência de cada visita<textarea name="lista" rows="3" placeholder="Um item por linha. Ex.: lavar filtros">${esc((k.lista || []).map((x) => x.t).join('\n'))}</textarea></label><label>Observação<input name="obs" maxlength="1000" value="${esc(k.obs || '')}"></label>
    <p class="dica">A mensalidade entra sozinha em Contas a receber todo mês. Cada visita entra na agenda ${'com antecedência'}, sem cobrar, no nome de quem faz.</p>`,
  async envia(d, f) {
    const its = d.item ? [{ item_id: d.item, descricao: por('itens', d.item)?.nome, qtd: num(d.qtd) }] : k.itens?.length && !it0?.item_id ? k.itens : [{ descricao: d.titulo.trim().slice(0, 200), qtd: num(d.qtd) }];
    const id = await S.api.rpc('salvar_contrato', { p_espaco: S.espaco, p: { id: k.id, titulo: d.titulo, cliente_id: d.cliente_id, local_id: d.local_id || null, itens: its, equipamentos: [...f.querySelectorAll('[name=eq]:checked')].map((x) => x.value), cada_meses: Number(d.cada_meses), inicio: d.inicio, fim: d.fim || null, proxima: d.proxima, hora: d.hora, duracao: Number(d.duracao) || 60, antecedencia: Number(d.antecedencia), valor: num(d.valor), dia_cobranca: Number(d.dia_cobranca) || null, responsavel: d.responsavel || null, lista: d.lista.split('\n').map((t) => ({ t: t.trim() })).filter((x) => x.t), obs: d.obs } });
    const n = await S.api.rpc('gerar_visitas', { p_espaco: S.espaco }); K.ver = id; await carregar('pedidos', 'lancamentos'); await lerContratos(); toast(`${k.id ? 'Contrato salvo' : 'Contrato criado'}${n ? `: ${plural(n, 'visita entrou', 'visitas entraram')} na agenda` : ''}`);
  } });
  const sel = $('[data-kcli]', j.d), box = $('[data-kloc]', j.d); const poe = () => { box.innerHTML = corpoCli(sel.value, sel.value === cli ? k : {}); }; sel.onchange = () => { lerLocais(sel.value, poe); poe(); }; if (cli) lerLocais(cli, poe);
}
async function verContrato(k) {
  const vs = await S.api.listar('pedidos', { eq: { contrato_id: k.id }, ordem: [['contrato_data', 'desc']], limite: 60 }), resumo = await infoContrato(k); // aparelhos, previstas x feitas, renovação, inadimplência
  const j = janela({ titulo: `Contrato ${k.numero}: ${k.titulo}`, largo: true, botao: '', corpo: `<dl class="fatos serv-fatos">${[['Cliente', `<a href="#/cliente/${k.cliente_id}">${esc(k.cliente)}</a>`], ['Local', esc(k.local_nome || 'Endereço principal')], ['Visitas', CADA[k.cada_meses]], ['Quem faz', esc(nome1(k.responsavel))], ['Vigência', `${dataBR(k.inicio)} a ${k.fim ? dataBR(k.fim) : 'sem fim'}`], ['Mensalidade', k.valor > 0 ? `${brl(k.valor)} todo dia ${k.dia_cobranca}` : 'sem mensalidade'], ['Próxima visita', prox(k) || '—'], ['Feitas em 12 meses', `${k.feitas} de ${k.por_ano}`]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>${resumo}
    <h3>Visitas</h3><div class="rola"><table class="tab"><thead><tr><th>Data</th><th>Pedido</th><th>Quem fez</th><th>Situação</th></tr></thead><tbody>${vs.map((p) => `<tr><td>${dataBR(p.contrato_data)}</td><td><a href="#/pedido/${p.id}">Pedido ${p.numero}</a></td><td>${esc(nome1(p.responsavel))}</td><td><span class="etq e-${p.etapa}">${ETAPAS[p.etapa]}</span>${['fila', 'fazendo'].includes(p.etapa) && diaDe(p.agendado) < hoje() ? ' <span class="tarde">atrasada</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="nada">Nenhuma visita criada ainda.</td></tr>'}</tbody></table></div>${botaoPmoc(k) ? `<div class="pilha serv-acoes">${botaoPmoc(k)}</div>` : ''}
    ${k.situacao === 'ativo' && grava() && pode('vender') ? `<div class="pilha serv-acoes"><button type="button" class="bt" data-k="edita">Mudar o contrato</button><button type="button" class="bt" data-k="renova">Renovar</button><button type="button" class="link perigo" data-k="encerra">Encerrar contrato</button></div>` : ''}` });
  j.d.querySelectorAll('[data-k]').forEach((b) => { b.onclick = () => { j.fecha(); ({ edita: () => editarContrato(k), renova: () => renovar(k), encerra: () => encerrar(k), pmoc: () => abrirPmoc(k.id).catch((e) => toast(e.message, 'erro')) })[b.dataset.k](); }; });
  j.d.querySelectorAll('a[href^="#/"]').forEach((a) => a.addEventListener('click', () => j.fecha()));
}
function renovar(k) {
  janela({ titulo: `Renovar o contrato ${k.numero}`, botao: 'Renovar contrato', corpo: `<p>${k.fim ? `Termina em ${dataBR(k.fim)}.` : 'Está sem data para acabar.'} Mensalidade de hoje: ${brl(k.valor)}.</p><div class="dois"><label>Por mais<select name="m">${[[6, '6 meses'], [12, '12 meses'], [24, '24 meses']].map(([v, n]) => `<option value="${v}" ${v === 12 ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Reajuste (%)<input name="r" inputmode="decimal" value="0"></label></div><p class="dica">O reajuste já vale para as próximas mensalidades.</p>`,
    async envia(d) { await S.api.rpc('renovar_contrato', { p_contrato: k.id, p_meses: Number(d.m), p_reajuste: num(d.r) }); await carregar('lancamentos'); await lerContratos(); toast('Contrato renovado'); } });
}
function encerrar(k) {
  janela({ titulo: `Encerrar o contrato ${k.numero}?`, botao: 'Encerrar contrato', perigo: true, corpo: `<p>A mensalidade para de entrar e as visitas que ainda não começaram saem da agenda. As visitas feitas continuam no histórico.</p><label>Motivo<input name="m" required minlength="3" maxlength="200" autofocus></label>`,
    async envia(d) { const n = await S.api.rpc('encerrar_contrato', { p_contrato: k.id, p_motivo: d.m }); await carregar('pedidos', 'lancamentos'); await lerContratos(); toast(`Contrato encerrado${n ? `, ${plural(n, 'visita saiu', 'visitas saíram')} da agenda` : ''}`); } });
}
const contratos = {
  entra({ q }) { K.l = null; if (q.get('ver')) K.ver = q.get('ver'); if (tem('agenda')) { gerarVisitas(); lerContratos().catch((e) => toast(e.message, 'erro')); } },
  render() {
    if (!tem('agenda')) return `<header class="cab"><h1>Contratos de manutenção</h1></header><div class="vazio"><p>Cadastre o contrato uma vez (por exemplo, limpeza de 12 aparelhos a cada 3 meses por R$ 890 por mês) e o sistema marca cada visita na agenda, no nome de quem faz, e lança a mensalidade em Contas a receber.</p><p>Faz parte do plano Equipe. Tudo o que você já cadastrou continua igual.</p>${pode('dono') ? '<a class="bt bt-pri" href="#/ajustes?aba=plano">Ver os planos</a>' : ''}</div>`;
    const r = K.r, l = K.l, nv = grava() && pode('vender');
    return `<header class="cab"><div><h1>Contratos de manutenção</h1><p>Cada visita entra sozinha na agenda e a mensalidade em Contas a receber.</p></div><div class="cab-dir">${mais([['csvK', 'Baixar planilha', 'baixar'], ['papelK', 'Imprimir a lista', 'imprimir']])}${nv ? `<button class="bt bt-pri" data-a="novoK">${ico('mais')}Novo contrato</button>` : ''}</div></header>
    ${l ? `<div class="tres-n"><div><b>${r.ativos || 0}</b><span>contratos ativos</span></div><div><b>${brl(r.mensal || 0)}</b><span>entram todo mês</span></div><div><b class="${r.atrasadas ? 'deve' : ''}">${r.atrasadas || 0}</b><span>visitas atrasadas</span></div><div><b class="${r.vencendo ? 'deve' : ''}">${r.vencendo || 0}</b><span>vencem em 60 dias</span></div><div><b>${r.mes_feitas || 0} de ${r.mes || 0}</b><span>visitas do mês feitas</span></div></div>` : ''}
    <div class="filtros"><label class="so-leitor" for="kb">Buscar</label><input id="kb" type="search" data-kbusca placeholder="Número, cliente, local ou o que cobre" value="${esc(K.texto)}"><label class="so-leitor" for="ks">Situação</label><select id="ks" data-ksit><option value="ativo" ${K.sit === 'ativo' ? 'selected' : ''}>Ativos</option><option value="encerrado" ${K.sit === 'encerrado' ? 'selected' : ''}>Encerrados</option><option value="" ${!K.sit ? 'selected' : ''}>Todos</option></select></div>
    ${!l ? '<p class="nada">Buscando os contratos…</p>' : !l.length ? `<div class="vazio"><p>${K.texto ? 'Nenhum contrato com essa busca.' : 'Nenhum contrato ainda. Cadastre o primeiro e as visitas começam a entrar na agenda.'}</p>${nv && !K.texto ? `<button class="bt bt-pri" data-a="novoK">Criar o primeiro contrato</button>` : ''}</div>`
    : `<div class="rola"><table class="tab serv-tab"><thead><tr><th>Nº</th><th>Cliente</th><th>O que cobre</th><th>Visitas</th><th>Próxima</th><th>Feitas no ano</th><th class="d">Mensalidade</th><th>Situação</th></tr></thead><tbody>${l.map((k) => `<tr data-a="abreK" data-id="${k.id}" class="${k.id === K.ver ? 'marcada' : ''}"><td>${k.numero}</td><td><b>${esc(k.cliente)}</b>${k.local_nome ? `<small>${esc(k.local_nome)}</small>` : ''}</td><td><button class="link" data-a="abreK" data-id="${k.id}">${esc(k.titulo)}</button><small>${esc(nome1(k.responsavel))}</small></td><td>${CADA[k.cada_meses]}</td><td>${prox(k)}${k.marcada ? `<small>marcada ${dataCurta(k.marcada)}</small>` : ''}</td><td>${k.feitas} de ${k.por_ano}</td><td class="d">${k.valor > 0 ? brl(k.valor) : '—'}</td><td>${k.situacao === 'encerrado' ? '<span class="etq e-cancelado">Encerrado</span>' : `${k.atrasadas ? `<span class="etq serv-atr">${plural(k.atrasadas, 'visita atrasada', 'visitas atrasadas')}</span>` : ''}${k.vence ? `<span class="etq serv-vence">vence ${dataCurta(k.vence)}</span>` : ''}${!k.atrasadas && !k.vence ? '<span class="etq e-concluido">Em dia</span>' : ''}`}</td></tr>`).join('')}</tbody></table></div>${l.length >= 300 ? '<p class="dica">Mostrando 300. Use a busca.</p>' : ''}`}`;
  },
  depois() { if (K.ver && K.l) { const k = K.l.find((x) => x.id === K.ver); K.ver = null; if (k && location.hash.includes('ver=')) verContrato(k).catch((e) => toast(e.message, 'erro')); } },
  acoes: { novoK: () => editarContrato(), abreK(b) { const k = K.l.find((x) => x.id === b.dataset.id); if (k) return verContrato(k); },
    csvK() { if (!baixarCSV('contratos.csv', (K.l || []).map((k) => ({ numero: k.numero, cliente: k.cliente, local: k.local_nome || '', cobre: k.titulo, visitas: CADA[k.cada_meses], proxima: prox(k), feitas_12_meses: k.feitas, mensalidade: Number(k.valor), dia: k.dia_cobranca || '', inicio: dataBR(k.inicio), fim: dataBR(k.fim), situacao: k.situacao, visitas_atrasadas: k.atrasadas })))) toast('Nenhum contrato na lista.', 'erro'); },
    papelK() { folhaP('Contratos de manutenção', null, tabelaP([['Nº'], ['Cliente'], ['O que cobre'], ['Visitas'], ['Próxima'], ['Mensalidade', 1]], (K.l || []).map((k) => [k.numero, esc(k.cliente), esc(k.titulo), CADA[k.cada_meses], prox(k), k.valor > 0 ? brl(k.valor) : '']))); } },
  digita(t) { if (t.matches('[data-kbusca]')) { K.texto = t.value; clearTimeout(K.t); K.t = setTimeout(() => lerContratos().catch((e) => toast(e.message, 'erro')), 250); } },
  muda(t) { if (t.matches('[data-ksit]')) { K.sit = t.value; K.l = null; desenhar(true); lerContratos().catch((e) => toast(e.message, 'erro')); } },
};

// ---------------------------------------------------------------- R62 retornos em garantia (retrabalho)
let G = { per: 90, r: null };
const perIni = (n) => maisDias(hoje(), -n);
async function lerRetornos() { G.r = await S.api.rpc('retornos', { p_espaco: S.espaco, p_ini: perIni(G.per), p_fim: hoje() }); if (location.hash.startsWith('#/retornos')) desenhar(true); }
const taxa = (v, e) => (e ? `${(Math.round((v / e) * 1000) / 10).toLocaleString('pt-BR')}%` : '—');
function registrar() {
  const j = janela({ titulo: 'Registrar um retorno', largo: true, botao: '', corpo: `<p>Ache o serviço que voltou. Não precisa do papel: busque pelo número, nome, telefone, equipamento ou endereço.</p><label>Buscar serviço entregue<input type="search" data-ret autocomplete="off" placeholder="Ex.: 98000-0004 ou Rosana" autofocus></label><ul class="curta" data-res></ul>` });
  const inp = $('[data-ret]', j.d), res = $('[data-res]', j.d); let t0;
  inp.oninput = () => { clearTimeout(t0); t0 = setTimeout(async () => { const q = inp.value.trim(); if (q.length < 2) { res.innerHTML = ''; return; } try { const l = await S.api.rpc('achar_entregue', { p_espaco: S.espaco, p_texto: q }); res.innerHTML = l.map((p) => `<li><span><b>Pedido ${p.numero}: ${esc(p.titulo)}</b><small>${esc(p.cliente || 'Sem cliente')}, entregue em ${dataBR(p.concluido_em)}${p.objeto ? `, ${esc(p.objeto)}` : ''}</small><small class="${Number(p.garantia_dias) && p.garantia_ate >= hoje() ? 'pago' : 'tarde'}">${Number(p.garantia_dias) ? `${p.garantia_ate >= hoje() ? 'Garantia até' : 'Garantia venceu em'} ${dataBR(p.garantia_ate)}` : 'Sem garantia'}${p.voltou ? `, já voltou ${plural(p.voltou, 'vez', 'vezes')}` : ''}</small></span><button type="button" class="bt bt-mini" data-p="${p.id}">Voltou</button></li>`).join('') || '<li class="nada">Nenhum serviço entregue com essa busca.</li>';
    res.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { const p = l.find((x) => x.id === b.dataset.p); j.fecha(); voltouGarantia({ ...p, id: p.id }, async (id) => { await lerRetornos(); ir('#/pedido/' + id); }); }; }); } catch (e) { res.innerHTML = `<li class="tarde">${esc(e.message)}</li>`; } }, 250); };
}
const retornos = {
  entra() { G.r = null; if (vertudo()) lerRetornos().catch((e) => toast(e.message, 'erro')); },
  render() {
    const r = G.r, nv = grava() && pode('vender');
    const cab = `<header class="cab"><div><h1>Retornos em garantia</h1><p>O que voltou, de quem e de qual serviço. Cada retorno fica ligado ao pedido original.</p></div><div class="cab-dir">${vertudo() ? `<label class="so-leitor" for="gp">Período</label><select id="gp" data-gper>${[[30, 'Últimos 30 dias'], [90, 'Últimos 90 dias'], [180, 'Últimos 6 meses'], [365, 'Último ano']].map(([v, n]) => `<option value="${v}" ${v === G.per ? 'selected' : ''}>${n}</option>`).join('')}</select>${mais([['csvG', 'Baixar planilha', 'baixar']])}` : ''}${nv ? `<button class="bt bt-pri" data-a="regG">${ico('voltar')}Registrar retorno</button>` : ''}</div></header>`;
    if (!vertudo()) return `${cab}<p class="vazio">O resumo do retrabalho é para quem cuida da equipe. Para abrir um retorno, use o botão “Voltou em garantia” no pedido entregue.</p>`;
    if (!r) return `${cab}<p class="nada">Calculando…</p>`;
    const tec = r.tecnicos.filter((x) => x.entregues || x.voltaram), sv = r.servicos.filter((x) => x.voltaram).slice(0, 12);
    return `${cab}<div class="tres-n"><div><b>${r.entregues}</b><span>serviços entregues</span></div><div><b class="${r.voltaram ? 'deve' : ''}">${r.voltaram}</b><span>voltaram</span></div><div><b>${taxa(r.voltaram, r.entregues)}</b><span>de retrabalho</span></div><div><b>${r.sem_cobrar}</b><span>refeitos sem cobrar</span></div>${r.custo != null ? `<div><b>${brl(r.custo)}</b><span>de material nos retornos sem cobrar</span></div>` : ''}</div>
    ${r.voltaram ? `<div class="dois-p"><section class="bloco"><h2>Por quem fez o serviço</h2><div class="rola"><table class="tab"><thead><tr><th>Pessoa</th><th class="d">Entregou</th><th class="d">Voltou</th><th class="d">Retrabalho</th></tr></thead><tbody>${tec.map((x) => `<tr><td>${esc(nome1(x.id))}</td><td class="d">${x.entregues}</td><td class="d ${x.voltaram ? 'deve' : ''}">${x.voltaram}</td><td class="d">${taxa(x.voltaram, x.entregues)}</td></tr>`).join('')}</tbody></table></div></section>
    <section class="bloco"><h2>Por serviço</h2><div class="rola"><table class="tab"><thead><tr><th>Serviço</th><th class="d">Entregues</th><th class="d">Voltaram</th></tr></thead><tbody>${sv.map((x) => `<tr><td>${esc(x.nome)}</td><td class="d">${x.entregues}</td><td class="d deve">${x.voltaram}</td></tr>`).join('')}</tbody></table></div></section></div>
    <section class="bloco-p"><h2>Retornos do período</h2><div class="rola"><table class="tab"><thead><tr><th>Retorno</th><th>Original</th><th>Serviço</th><th>Quem fez o original</th><th>Cobrança</th><th>Situação</th></tr></thead><tbody>${r.lista.map((x) => `<tr><td><a href="#/pedido/${x.id}">Pedido ${x.numero}</a><small>${dataBR(x.criado)}</small></td><td><a href="#/pedido/${x.original}">Pedido ${x.original_numero}</a></td><td>${esc(x.servico)}<small>${esc(por('clientes', x.cliente_id)?.nome || '')}</small></td><td>${esc(nome1(x.tecnico))}</td><td>${x.cobra ? 'Cobrado' : 'Sem cobrar'}</td><td><span class="etq e-${x.etapa}">${ETAPAS[x.etapa]}</span></td></tr>`).join('')}</tbody></table></div></section>`
    : `<p class="vazio">Nenhum serviço voltou neste período.${nv ? ' Quando um voltar, registre aqui ou no próprio pedido.' : ''}</p>`}`;
  },
  acoes: { regG: () => registrar(), csvG() { if (!baixarCSV('retornos.csv', (G.r?.lista || []).map((x) => ({ retorno: x.numero, aberto: dataBR(x.criado), original: x.original_numero, servico: x.servico, cliente: por('clientes', x.cliente_id)?.nome || '', quem_fez: nome1(x.tecnico), cobrado: x.cobra ? 'sim' : 'não', situacao: ETAPAS[x.etapa] })))) toast('Nenhum retorno no período.', 'erro'); } },
  muda(t) { if (t.matches('[data-gper]')) { G.per = Number(t.value); G.r = null; desenhar(true); lerRetornos().catch((e) => toast(e.message, 'erro')); } },
};

// ---------------------------------------------------------------- R64 prazos por etapa e acompanhamento
let Z = { etapa: '' };
const prazosT = {
  render() {
    const pz = prazos(), tec = S.ctx.cargo === 'tecnico', meus = (p) => (p.unidade_id === S.unidade || !p.unidade_id) && (!tec || p.responsavel === S.ctx.eu), vivos = S.D.pedidos.filter((p) => VIVAS.includes(p.etapa) && meus(p)), l = parados(vivos).filter((p) => !Z.etapa || p.etapa === Z.etapa), adm = grava() && pode('admin'), agora = new Date().toISOString(), furo = vivos.filter((p) => p.etapa === 'fila' && p.agendado && new Date(new Date(p.agendado).getTime() + (p.duracao || 60) * 6e4).toISOString() < agora).sort((a, b) => (a.agendado < b.agendado ? -1 : 1));
    return `<header class="cab"><div><h1>Prazos e acompanhamento</h1><p>Quanto tempo cada pedido pode ficar em cada etapa. Passou disso, aparece aqui e no Hoje.</p></div></header>
    <div class="tres-n">${['orcamento', 'fila', 'fazendo', 'pronto'].map((e) => { const n = vivos.filter((p) => p.etapa === e).length, x = vivos.filter((p) => p.etapa === e && parado(p)?.passou).length; return `<div><b class="${x ? 'deve' : ''}">${x} de ${n}</b><span>${{ orcamento: 'orçamentos', fila: 'na fila', fazendo: 'em andamento', pronto: 'prontos sem entregar' }[e]} passaram de ${plural(Number(pz[e]) || 0, 'dia', 'dias')}</span></div>`; }).join('')}</div>
    <div class="dois-p serv-prazos"><section class="bloco-p"><h2>Parados além do prazo <span>${l.length}</span></h2><div class="filtros"><label class="so-leitor" for="ze">Etapa</label><select id="ze" data-zet><option value="">Todas as etapas</option>${VIVAS.map((e) => `<option value="${e}" ${Z.etapa === e ? 'selected' : ''}>${ETAPAS[e]}</option>`).join('')}</select></div>
      ${l.length ? `<div class="rola"><table class="tab"><thead><tr><th>Nº</th><th>Pedido</th><th>Etapa</th><th>Parado</th><th>Quem faz</th><th><span class="so-leitor">Ação</span></th></tr></thead><tbody>${l.slice(0, 300).map((p) => { const z = parado(p), c = por('clientes', p.cliente_id); return `<tr><td>${p.numero}</td><td><a href="#/pedido/${p.id}">${esc(p.titulo)}</a><small>${esc(c?.nome || 'Sem cliente')}</small></td><td><span class="etq e-${p.etapa}">${ETAPAS[p.etapa]}</span></td><td class="tarde">${plural(z.d, 'dia', 'dias')}<small>combinado: ${z.lim}</small></td><td>${p.responsavel ? esc(nome1(p.responsavel)) : '<span class="nada">ninguém</span>'}</td><td>${c?.telefone && pode('vender') ? `<button class="bt bt-mini" data-a="zAvisa" data-id="${p.id}">${ico('zap')}Avisar cliente</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum pedido passou do prazo da etapa.</p>'}</section>
    ${furo.length ? `<section class="bloco-p"><h2>Visitas que passaram da hora sem começar <span>${furo.length}</span></h2><p class="dica">A hora marcada passou e ninguém começou. Diga o que aconteceu para não sumir.</p><div class="rola"><table class="tab"><thead><tr><th>Marcada</th><th>Pedido</th><th>Quem faz</th><th><span class="so-leitor">O que aconteceu</span></th></tr></thead><tbody>${furo.slice(0, 100).map((p) => `<tr><td class="tarde">${dataCurta(p.agendado)} ${horaBR(p.agendado)}</td><td><a href="#/pedido/${p.id}">${p.numero} ${esc(p.titulo)}</a><small>${esc(por('clientes', p.cliente_id)?.nome || '')}</small></td><td>${esc(nome1(p.responsavel))}</td><td class="serv-ac">${grava() && pode('mover') ? `<button class="bt bt-mini" data-a="zFeita" data-id="${p.id}">Já foi feita</button>` : ''}<a class="link" href="#/pedido/${p.id}">Remarcar</a>${grava() && pode('vender') ? `<button class="link perigo" data-a="zCancela" data-id="${p.id}">Cancelar</button>` : ''}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
    <section class="bloco"><h2>Prazo de cada etapa</h2>${adm ? `<form data-f="prazos" class="serv-pz">${VIVAS.map((e) => `<label>${ETAPAS[e]}<span class="lado-a"><input type="number" name="${e}" min="0" max="90" required value="${Number(pz[e]) || 0}" inputmode="numeric"> dias</span></label>`).join('')}<p class="dica">0 = sem prazo nesta etapa.</p><button class="bt bt-pri">Salvar prazos</button></form>` : `<ul class="curta">${VIVAS.map((e) => `<li><span>${ETAPAS[e]}</span><b>${Number(pz[e]) ? plural(Number(pz[e]), 'dia', 'dias') : 'sem prazo'}</b></li>`).join('')}</ul><p class="dica">Quem muda os prazos é o administrador.</p>`}
      <h2>Link de acompanhamento</h2><p>Cada pedido tem um link só dele. O cliente vê em que etapa está, a data marcada e o recado que você deixar. Valores e anotações internas não aparecem.</p><p class="dica">No pedido: “Mandar o link de acompanhamento”.</p></section></div>`;
  },
  acoes: { async zFeita(b) { const p = por('pedidos', b.dataset.id); if (!(await confirma(`A visita do pedido ${p.numero} foi feita?`, 'Ele passa para “Pronto”. Falta só entregar e receber.', 'Marcar como feita', false))) return; await S.api.rpc('mover_pedido', { p_pedido: p.id, p_etapa: 'fazendo' }); await S.api.rpc('mover_pedido', { p_pedido: p.id, p_etapa: 'pronto' }); await feito(`Pedido ${p.numero} pronto`, 'pedidos'); },
    zCancela(b) { cancelar(por('pedidos', b.dataset.id), () => feito('', 'pedidos', 'lancamentos', 'saldos')); },
    zAvisa(b) { const p = por('pedidos', b.dataset.id), c = por('clientes', p.cliente_id); zap(c.telefone, `Olá, ${c.nome.split(' ')[0]}! O seu pedido ${p.numero} (${p.titulo}) está em “${ETAPAS[p.etapa]}”.${p.recado_cliente ? ` ${p.recado_cliente}` : ''} Acompanhe por aqui: ${S.demo ? '(o link aparece aqui)' : linkAcomp(p)}`); } },
  muda(t) { if (t.matches('[data-zet]')) { Z.etapa = t.value; desenhar(true); } },
  envia: { async prazos(d) { const v = Object.fromEntries(VIVAS.map((e) => [e, Math.max(0, Math.min(90, Math.round(num(d[e]))))])); await salvarConfig({ prazo_etapas: v }); await feito('Prazos salvos'); } },
};

// ---------------------------------------------------------------- R65 locais dos clientes
let L = { l: null, texto: '', cli: '' };
async function lerTodos() { L.l = await S.api.listar('locais', { ordem: [['nome']], limite: 5000 }); L.l.forEach((x) => { if (!LOC.has(x.cliente_id)) LOC.set(x.cliente_id, []); }); const g = {}; L.l.forEach((x) => (g[x.cliente_id] ||= []).push(x)); Object.entries(g).forEach(([c, l]) => LOC.set(c, l)); if (location.hash.startsWith('#/locais')) desenhar(true); }
function editarLocal(x = {}, cli = '') {
  const c0 = x.cliente_id || cli;
  janela({ titulo: x.id ? `Local: ${x.nome}` : 'Novo local do cliente', botao: x.id ? 'Salvar local' : 'Cadastrar local', corpo: `${x.id ? `<p>Cliente: <b>${esc(por('clientes', c0)?.nome || '')}</b></p>` : `<label>Cliente<select name="cliente_id" required>${opClientes(c0)}</select></label>`}
    <label>Nome do local<input name="nome" required maxlength="80" value="${esc(x.nome || '')}" placeholder="Ex.: Filial Centro, Bloco B, Casa de praia" autofocus></label><label>Endereço<input name="endereco" maxlength="240" value="${esc(x.endereco || '')}"></label>
    <div class="dois"><label>Quem recebe<input name="contato" maxlength="120" value="${esc(x.contato || '')}"></label><label>Telefone do local<input name="telefone" inputmode="tel" maxlength="30" value="${esc(x.telefone || '')}"></label></div><label>Horário de acesso<input name="horario" maxlength="120" value="${esc(x.horario || '')}" placeholder="Ex.: seg a sex, 8h às 17h"></label><label>Observação<input name="obs" maxlength="1000" value="${esc(x.obs || '')}" placeholder="Ex.: pegar a chave na portaria"></label>
    ${x.id ? `<label class="caixinha"><input type="checkbox" name="ativo" ${x.ativo ? 'checked' : ''}><span>Local em uso<small>Desmarque se o cliente não usa mais este endereço. O histórico continua.</small></span></label>` : ''}`,
  async envia(d) { const v = { nome: d.nome.trim(), endereco: d.endereco.trim() || null, contato: d.contato.trim() || null, telefone: d.telefone.trim() || null, horario: d.horario.trim() || null, obs: d.obs.trim() || null }; if (x.id) await S.api.alterar('locais', x.id, { ...v, ativo: !!d.ativo }); else await S.api.inserir('locais', { ...v, cliente_id: d.cliente_id }); esquece(c0 || d.cliente_id); await lerTodos(); toast(x.id ? 'Local salvo' : 'Local cadastrado'); } });
}
function equipamentosLocal(x) {
  const eq = (S.D.equipamentos || []).filter((e) => e.cliente_id === x.cliente_id), ls = (locaisDe(x.cliente_id) || []).filter((y) => y.ativo || y.id === x.id);
  janela({ titulo: `Equipamentos: ${x.nome}`, botao: 'Salvar', corpo: eq.length ? `<p>Marque o que fica neste local. Cada equipamento fica em um local só.</p>${eq.map((e) => `<label class="caixinha"><input type="checkbox" name="e" value="${e.id}" ${e.local_id === x.id ? 'checked' : ''}><span>${esc(e.nome)}<small>${e.local_id && e.local_id !== x.id ? `hoje em ${esc(ls.find((y) => y.id === e.local_id)?.nome || 'outro local')}` : e.local_id ? 'neste local' : 'sem local'}</small></span></label>`).join('')}` : '<p>Este cliente não tem equipamentos cadastrados. Cadastre na ficha do cliente.</p>',
    async envia(d, f) { const on = new Set([...f.querySelectorAll('[name=e]:checked')].map((y) => y.value)); let n = 0; for (const e of eq) { const quer = on.has(e.id) ? x.id : e.local_id === x.id ? null : e.local_id; if ((e.local_id || null) !== (quer || null)) { await S.api.alterar('equipamentos', e.id, { local_id: quer }); n++; } } await carregar('extras'); desenhar(true); toast(n ? plural(n, 'equipamento mudou de local', 'equipamentos mudaram de local') : 'Nada mudou'); } });
}
const locais = {
  entra({ q }) { L.cli = q.get('cliente') || ''; L.l = null; lerTodos().catch((e) => toast(e.message, 'erro')); if (L.cli && grava() && vertudo()) setTimeout(() => editarLocal({}, L.cli), 0); },
  render() {
    const ed = grava() && vertudo(), l = (L.l || []).filter((x) => !L.texto || acha(L.texto, x.nome, x.endereco, x.contato, por('clientes', x.cliente_id)?.nome)), g = {}; l.forEach((x) => (g[x.cliente_id] ||= []).push(x));
    const ncli = Object.keys(g).length, eqs = (id) => (S.D.equipamentos || []).filter((e) => e.local_id === id), abertos = (id) => S.D.pedidos.filter((p) => p.local_id === id && VIVAS.includes(p.etapa)).length;
    return `<header class="cab"><div><h1>Locais dos clientes</h1><p>Matriz, filiais, blocos, casa e casa de praia: cada endereço com o seu contato, horário e equipamentos. O pedido usa o endereço do local na rota.</p></div><div class="cab-dir">${ed ? `<button class="bt bt-pri" data-a="novoL">${ico('mais')}Novo local</button>` : ''}</div></header>
    <div class="filtros"><label class="so-leitor" for="lb">Buscar</label><input id="lb" type="search" data-lbusca placeholder="Cliente, local, endereço ou contato" value="${esc(L.texto)}"><span class="dica">${plural(l.length, 'local', 'locais')} de ${plural(ncli, 'cliente', 'clientes')}</span></div>
    ${!L.l ? '<p class="nada">Buscando…</p>' : !l.length ? `<div class="vazio"><p>${L.texto ? 'Nenhum local com essa busca.' : 'Nenhum cliente com mais de um endereço ainda. Cadastre a filial, o bloco ou a casa de praia e escolha o local no pedido.'}</p></div>`
    : Object.entries(g).map(([c, ls]) => `<section class="bloco-p serv-cli"><h2><a href="#/cliente/${c}">${esc(por('clientes', c)?.nome || 'Cliente')}</a> <span>${plural(ls.length, 'local', 'locais')}</span></h2><div class="rola"><table class="tab"><thead><tr><th>Local</th><th>Endereço</th><th>Contato e horário</th><th>Equipamentos</th><th>Abertos</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${ls.map((x) => `<tr class="${x.ativo ? '' : 'serv-off'}"><td><b>${esc(x.nome)}</b>${x.ativo ? '' : '<small>fora de uso</small>'}</td><td>${esc(x.endereco || '')}${x.endereco ? ` <a class="link" target="_blank" rel="noopener" href="${linkMapa(x.endereco)}">mapa</a>` : ''}</td><td>${esc([x.contato, x.telefone].filter(Boolean).join(', '))}${x.horario ? `<small>${esc(x.horario)}</small>` : ''}</td><td>${eqs(x.id).map((e) => esc(e.nome)).join(', ') || '<span class="nada">nenhum</span>'}</td><td>${abertos(x.id) || ''}</td><td class="serv-ac">${pode('vender') && x.ativo ? `<a class="bt bt-mini" href="#/pedido/novo?cliente=${c}&local=${x.id}">Novo pedido</a>` : ''}${ed ? `<button class="link" data-a="eqL" data-id="${x.id}">Equipamentos</button><button class="link" data-a="edL" data-id="${x.id}">Editar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>${ed ? `<button class="link" data-a="novoL" data-c="${c}">${ico('mais')}Outro local de ${esc(por('clientes', c)?.nome || '')}</button>` : ''}</section>`).join('')}`;
  },
  acoes: { novoL: (b) => editarLocal({}, b.dataset.c || ''), edL(b) { editarLocal(L.l.find((x) => x.id === b.dataset.id)); }, eqL(b) { equipamentosLocal(L.l.find((x) => x.id === b.dataset.id)); } },
  digita(t) { if (t.matches('[data-lbusca]')) { L.texto = t.value; desenhar(true); const i = $('#lb'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } },
};

// ---------------------------------------------------------------- R67 cancelados por motivo
let X = { per: 30, r: null };
async function lerCancelados() { X.r = await S.api.rpc('cancelados', { p_espaco: S.espaco, p_ini: perIni(X.per), p_fim: hoje() }); if (location.hash.startsWith('#/cancelados')) desenhar(true); }
const cancelados = {
  entra() { X.r = null; if (vertudo()) lerCancelados().catch((e) => toast(e.message, 'erro')); },
  render() {
    const r = X.r, cab = `<header class="cab"><div><h1>Cancelados por motivo</h1><p>Por que os pedidos caem, quem cancelou e de qual etapa. Todo cancelamento pede o motivo e pode ser reaberto.</p></div><div class="cab-dir">${vertudo() ? `<label class="so-leitor" for="xp">Período</label><select id="xp" data-xper>${[[7, 'Últimos 7 dias'], [30, 'Últimos 30 dias'], [90, 'Últimos 90 dias'], [365, 'Último ano']].map(([v, n]) => `<option value="${v}" ${v === X.per ? 'selected' : ''}>${n}</option>`).join('')}</select>${mais([['csvX', 'Baixar planilha', 'baixar']])}` : ''}</div></header>`;
    if (!vertudo()) return `${cab}<p class="vazio">Este resumo é para quem cuida das vendas e dos serviços.</p>`;
    if (!r) return `${cab}<p class="nada">Calculando…</p>`;
    const max = Math.max(1, ...r.motivos.map((x) => x.n)), gest = grava() && pode('gestao');
    return `${cab}<div class="tres-n"><div><b>${r.total}</b><span>pedidos cancelados</span></div><div><b>${brl(r.valor)}</b><span>deixaram de entrar</span></div><div><b>${esc(MOTIVOS[r.motivos[0]?.tipo] || '—')}</b><span>motivo que mais aparece</span></div></div>
    ${r.total ? `<div class="dois-p"><section class="bloco"><h2>Por motivo</h2><ul class="barras serv-barras">${r.motivos.map((x) => `<li><span>${esc(MOTIVOS[x.tipo] || x.tipo)}</span><i><em style="width:${Math.max(2, Math.round((x.n / max) * 100))}%"></em></i><b>${plural(x.n, 'pedido', 'pedidos')}, ${brl(x.valor)}</b></li>`).join('')}</ul></section>
    <section class="bloco"><h2>Quem cancelou</h2><ul class="curta">${r.pessoas.map((x) => `<li><span>${esc(nome1(x.id))}</span><b>${x.n}</b></li>`).join('')}</ul><h2>De qual etapa</h2><ul class="curta">${r.etapas.map((x) => `<li><span>${ETAPAS[x.etapa] || x.etapa}</span><b>${x.n}</b></li>`).join('')}</ul></section></div>
    <section class="bloco-p"><h2>Pedidos cancelados</h2><div class="rola"><table class="tab"><thead><tr><th>Nº</th><th>Pedido</th><th>Motivo</th><th>Quem e quando</th><th>Estava em</th><th class="d">Valor</th><th><span class="so-leitor">Ação</span></th></tr></thead><tbody>${r.lista.map((x) => `<tr><td>${x.numero}</td><td><a href="#/pedido/${x.id}">${esc(x.titulo)}</a><small>${esc(por('clientes', x.cliente_id)?.nome || '')}</small></td><td>${esc(x.motivo || MOTIVOS[x.motivo_tipo] || '')}</td><td>${esc(nome1(x.cancelado_por))}<small>${dataBR(x.cancelado_em)} às ${horaBR(x.cancelado_em)}</small></td><td>${ANTES[x.etapa_antes] || ''}</td><td class="d">${brl(x.total)}</td><td>${gest ? `<button class="bt bt-mini" data-a="reabreX" data-id="${x.id}">Reabrir</button>` : ''}</td></tr>`).join('')}</tbody></table></div></section>` : '<p class="vazio">Nenhum pedido cancelado neste período.</p>'}`;
  },
  acoes: { async reabreX(b) { const x = X.r.lista.find((y) => y.id === b.dataset.id); await reabrir({ ...x, etapa: 'cancelado' }, async () => { await carregar('pedidos', 'lancamentos', 'saldos'); await lerCancelados(); }); },
    csvX() { if (!baixarCSV('cancelados.csv', (X.r?.lista || []).map((x) => ({ numero: x.numero, pedido: x.titulo, cliente: por('clientes', x.cliente_id)?.nome || '', motivo: MOTIVOS[x.motivo_tipo] || '', detalhe: x.motivo || '', quem: nome1(x.cancelado_por), quando: dataBR(x.cancelado_em), estava_em: ANTES[x.etapa_antes] || '', valor: Number(x.total) })))) toast('Nenhum cancelado no período.', 'erro'); } },
  muda(t) { if (t.matches('[data-xper]')) { X.per = Number(t.value); X.r = null; desenhar(true); lerCancelados().catch((e) => toast(e.message, 'erro')); } },
};

export const rotas = {
  contratos: ['Contratos de manutenção', 'repete', contratos],
  retornos: ['Retornos em garantia', 'voltar', retornos],
  prazos: ['Prazos e acompanhamento', 'olho', prazosT],
  locais: ['Locais dos clientes', 'local', locais],
  cancelados: ['Cancelados por motivo', 'x', cancelados],
};
// o recurso fica no item do menu (mostra o cadeado no Essencial); a tela explica o plano por conta própria
export const menu = [['contratos', 'Contratos', 'repete', 'agenda'], ['prazos', 'Prazos e acompanhamento', 'olho'], ['retornos', 'Retornos em garantia', 'voltar'], ['locais', 'Locais dos clientes', 'local'], ['cancelados', 'Cancelados', 'x']];

// ---------------------------------------------------------------- dados de exemplo
export async function demo(api, { ESPACO, id, plano, qtos, db }) {
  const H = hoje(), em = (d, h) => new Date(`${maisDias(H, d)}T${h}:00`).toISOString(), T1 = qtos > 3 ? id(9, 3) : id(9, 1), T2 = qtos > 3 ? id(9, 4) : id(9, 2);
  const C = Object.fromEntries((await api.listar('clientes')).map((c) => [c.nome, c.id])), I = Object.fromEntries((await api.listar('itens')).map((i) => [i.nome, i]));
  const li = (n, q = 1, preco) => ({ item_id: I[n].id, descricao: n, qtd: q, preco: preco ?? Number(I[n].preco) }), ped = (p) => api.rpc('salvar_pedido', { p_espaco: ESPACO, p });
  const sql = (q, a = []) => db.query(q, a), mover = async (p, ...es) => { for (const e of es) await api.rpc('mover_pedido', { p_pedido: p, p_etapa: e }); };
  const total = async (p) => Number((await api.listar('pedidos', { eq: { id: p } }))[0].total), paga = async (p) => { const v = await total(p); if (v > 0) await api.rpc('receber', { p_pedido: p, p_valor: v, p_forma: 'pix' }); };
  const entrega = async (p, d) => { await paga(p); await mover(p, 'fazendo', 'pronto', 'concluido'); await sql("update ans_pedidos set concluido_em = $2::timestamptz, etapa_desde = $2::timestamptz where id = $1", [p, em(d, '16:00')]); };
  // R65 locais: o condomínio tem blocos, a clínica tem duas unidades, a padaria tem loja e fábrica
  const loc = async (c, nome, endereco, extra = {}) => (await api.inserir('locais', { cliente_id: C[c], nome, endereco, ...extra }))[0].id;
  const bA = await loc('Condomínio Ipê', 'Bloco A e salão de festas', 'Rua das Palmeiras, 200, Bloco A', { contato: 'Seu Valdir (zelador)', telefone: '(11) 97000-1101', horario: 'Seg a sex, 8h às 17h', obs: 'Chave da casa de máquinas na portaria.' });
  const bB = await loc('Condomínio Ipê', 'Bloco B', 'Rua das Palmeiras, 200, Bloco B', { contato: 'Portaria', telefone: '(11) 97000-1102', horario: 'Todos os dias, 7h às 19h' });
  const cC = await loc('Clínica Sorriso', 'Unidade Centro', 'Av. Brasil, 1500, sala 12', { contato: 'Dra. Paula', horario: 'Seg a sáb, 8h às 18h' });
  await loc('Clínica Sorriso', 'Unidade Bairro Novo', 'Rua dos Ipês, 45', { contato: 'Recepção', telefone: '(11) 97000-1103', horario: 'Seg a sex, 9h às 17h' });
  const pL = await loc('Padaria Dois Irmãos', 'Loja', 'Rua do Comércio, 88', { horario: 'Todos os dias, 6h às 20h' }); await loc('Padaria Dois Irmãos', 'Fábrica', 'Rua Industrial, 410, galpão 3', { contato: 'Sr. Antônio', horario: 'Seg a sex, 5h às 14h', obs: 'Entrar pelo portão lateral.' });
  const eq = async (c, nome, local) => (await api.inserir('equipamentos', { cliente_id: C[c], nome, local_id: local }))[0].id;
  const e1 = await eq('Condomínio Ipê', 'Split 24.000 BTU do salão de festas', bA), e2 = await eq('Condomínio Ipê', 'Split 12.000 BTU da portaria', bB), e3 = await eq('Condomínio Ipê', 'Split 18.000 BTU da academia', bA);
  for (const e of (await api.listar('equipamentos')).filter((x) => !x.local_id)) { if (e.cliente_id === C['Clínica Sorriso']) await api.alterar('equipamentos', e.id, { local_id: cC }); if (e.cliente_id === C['Padaria Dois Irmãos']) await api.alterar('equipamentos', e.id, { local_id: pL }); }
  const PS = await api.listar('pedidos'), acha1 = (t) => PS.find((p) => p.titulo === t);
  const gas = acha1('Recarga de gás no salão'); if (gas) await api.rpc('servico_dados', { p_pedido: gas.id, p: { local_id: bA } });
  // R60 contratos (plano Equipe em diante): o condomínio tem visitas feitas, uma atrasada e vence em 40 dias; a clínica tem visita mensal chegando
  if (plano !== 'essencial') {
    const lista = ['Lavar os filtros', 'Limpar bandeja e dreno', 'Medir a temperatura de saída', 'Fotografar antes e depois'].map((t) => ({ t }));
    const k1 = await api.rpc('salvar_contrato', { p_espaco: ESPACO, p: { titulo: 'Limpeza trimestral de 12 aparelhos', cliente_id: C['Condomínio Ipê'], cada_meses: 3, inicio: maisDias(H, -190), fim: maisDias(H, 40), proxima: maisDias(H, -190), hora: '08:00', duracao: 240, valor: 890, dia_cobranca: 10, responsavel: T1, equipamentos: [e1, e2, e3], itens: [{ item_id: I['Limpeza de split'].id, descricao: 'Limpeza de split', qtd: 12 }], lista } });
    await api.rpc('salvar_contrato', { p_espaco: ESPACO, p: { titulo: 'Manutenção mensal (PMOC) de 4 aparelhos', cliente_id: C['Clínica Sorriso'], local_id: cC, cada_meses: 1, inicio: maisDias(H, -58), proxima: maisDias(H, 3), hora: '09:00', duracao: 120, valor: 420, dia_cobranca: 5, responsavel: T2, itens: [{ item_id: I['Visita técnica'].id, descricao: 'Visita técnica', qtd: 1 }], lista } });
    await api.rpc('salvar_contrato', { p_espaco: ESPACO, p: { titulo: 'Limpeza semestral dos splits da academia', cliente_id: C['Academia Pulso'], cada_meses: 6, inicio: maisDias(H, -30), fim: maisDias(H, 335), proxima: maisDias(H, 150), hora: '07:00', duracao: 180, valor: 0, responsavel: T2, itens: [{ item_id: I['Limpeza de split'].id, descricao: 'Limpeza de split', qtd: 6 }] } });
    await api.rpc('gerar_visitas', { p_espaco: ESPACO });
    const vs = (await api.listar('pedidos', { eq: { contrato_id: k1 } })).sort((a, b) => (a.contrato_data < b.contrato_data ? -1 : 1));
    for (const v of vs.slice(0, -1)) { await mover(v.id, 'fazendo', 'pronto', 'concluido'); await sql("update ans_pedidos set concluido_em = agendado + interval '4 hours', etapa_desde = agendado + interval '4 hours' where id = $1", [v.id]); }
    try { await api.rpc('gerar_fixos', { p_espaco: ESPACO }); } catch { /* sem financeiro no plano: a mensalidade fica cadastrada */ }
  }
  // R62 retornos: dentro da garantia (sem cobrar), fora (cobrado) e um que já foi resolvido
  const r1 = await ped({ titulo: 'Instalação de split na sala', tipo: 'servico', etapa: 'fila', cliente_id: C['Otávio Brandão'], responsavel: T1, garantia_dias: 90, objeto: 'Split 12.000 BTU inverter', endereco: 'Rua Beta, 120', itens: [li('Instalação de split até 12.000 BTU'), li('Kit tubulação 3 m')] }); await entrega(r1, -20);
  await api.rpc('voltou_garantia', { p_pedido: r1, p: { motivo: 'Voltou a pingar água na parede da sala', responsavel: T1 } });
  const r2 = await ped({ titulo: 'Limpeza do split do caixa', tipo: 'servico', etapa: 'fila', cliente_id: C['Mercado Bom Dia'], responsavel: T2, garantia_dias: 90, objeto: 'Split 9.000 BTU', itens: [li('Limpeza de split')] }); await entrega(r2, -130);
  await api.rpc('voltou_garantia', { p_pedido: r2, p: { motivo: 'Parou de gelar' } });
  const r3 = await ped({ titulo: 'Limpeza de 2 splits da loja', tipo: 'servico', etapa: 'fila', cliente_id: C['Padaria Dois Irmãos'], responsavel: T1, garantia_dias: 60, itens: [li('Limpeza de split', 2)] }); await entrega(r3, -45);
  const g3 = await api.rpc('voltou_garantia', { p_pedido: r3, p: { motivo: 'Barulho na unidade externa' } }); await entrega(g3, -40); await sql("update ans_pedidos set criado = now() - interval '42 days' where id = $1", [g3]);
  for (const [t, c, q, d] of [['Limpeza do split da recepção', 'Escola Girassol', T2, -12], ['Limpeza de split do quarto', 'Rosana Teles', T2, -30], ['Limpeza de 3 splits', 'Academia Pulso', T1, -55]]) { const p = await ped({ titulo: t, tipo: 'servico', etapa: 'fila', cliente_id: C[c], responsavel: q, garantia_dias: 90, itens: [li('Limpeza de split')] }); await entrega(p, d); }
  // R64 parados além do prazo, com recado para o cliente
  const orc = acha1('Climatizar sala de espera'); if (orc) await sql("update ans_pedidos set etapa_desde = now() - interval '6 days' where id = $1", [orc.id]);
  if (gas) { await sql("update ans_pedidos set etapa_desde = now() - interval '5 days' where id = $1", [gas.id]); await api.rpc('servico_dados', { p_pedido: gas.id, p: { recado_cliente: 'O gás chega na quinta de manhã. Já reservamos o horário das 14h para o salão.' } }); }
  const pr = PS.find((p) => p.etapa === 'pronto'); if (pr) await sql("update ans_pedidos set etapa_desde = now() - interval '4 days' where id = $1", [pr.id]);
  // R67 cancelados por motivo (um pago, cancelado pelo dono com devolução)
  const cs = [['Instalação no consultório 2', 'Clínica Sorriso', 'preco', 'Fechou por R$ 500 a menos com outro', -3], ['Recarga de gás da cozinha', 'Padaria Dois Irmãos', 'outro_lugar', null, -8], ['Limpeza de 4 splits', 'Escola Girassol', 'desistiu', 'Vai esperar as férias', -15], ['Troca do controle', 'Otávio Brandão', 'sem_peca', 'Modelo fora de linha', -21], ['Visita técnica', 'Mercado Bom Dia', 'duplicado', null, -2]];
  for (const [t, c, tipo, m, d] of cs) { const p = await ped({ titulo: t, tipo: 'servico', etapa: 'fila', cliente_id: C[c], responsavel: T2, itens: [li(t.startsWith('Instalação') ? 'Instalação de split até 12.000 BTU' : t.startsWith('Recarga') ? 'Recarga de gás' : t.startsWith('Visita') ? 'Visita técnica' : 'Limpeza de split', t.includes('4') ? 4 : 1)] }); if (tipo === 'preco') await api.rpc('receber', { p_pedido: p, p_valor: 200, p_forma: 'pix' }); await api.rpc('cancelar', { p_pedido: p, p_tipo: tipo, p_motivo: m, p_devolver: tipo === 'preco' }); await sql("update ans_pedidos set cancelado_em = $2::timestamptz, etapa_desde = $2::timestamptz where id = $1", [p, em(d, '11:00')]); }
}
