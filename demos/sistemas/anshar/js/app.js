// Anshar · começo do app: entra (conta ou demonstração), monta o menu e leva cada tela pelo endereço (#/hoje, #/pedidos...).
import { esc, $, $$, ico, LOGO, SIMB, toast, acha, dataBR, plural, janela, hoje, devagar } from './util.js';
import { S, PLANOS, CARGOS, AREAS, minhasAreas, unidades, tem, pode, planoDe, apiConta, abrirEmpresa, carregar, novidades, comEspera, aoEsperar, encerrados, junta, por, avatar, funcaoDe, lerRecados, lerExtras, lerContexto, fila, subirFila, tentarFila, tirarFila, falha, amigavel } from './dados.js';
import portal from './t-portal.js';
import hojeT from './t-hoje.js';
import { pedidos, pedido } from './t-pedidos.js';
import agenda from './t-agenda.js';
import venda from './t-venda.js';
import { clientes, cliente, itens, movimentos } from './t-cadastros.js';
import { caixa, contas, resultado } from './t-dinheiro.js';
import ajustes from './t-ajustes.js';
import tarefas from './t-tarefas.js';
import entrada from './t-entrada.js';
import { compras, fornecedoresT } from './t-compras.js';
import ajuda from './t-ajuda.js'; import { dinheiro, menuCurto, trocaMenu, linksCurtos } from './rapido.js';
import { avisos } from './avisos.js';
import { ligarPerfil, lerPerfil, visivel, talvezQuestionario, questionarioNaHora, questionarioAberto } from './perfil.js';
import * as p8G from './geral8.js'; import * as p8A from './assistencia8.js'; import * as p8D from './dedetizacao8.js'; import * as p8O from './operacao8.js'; // parte 8 (44 a 47)
import * as p10G from './geral10.js'; import * as p10C from './campo10.js'; import * as p10D from './dedetizacao10.js'; import * as p9G from './geral9.js'; import * as p9R from './refrigeracao9.js'; import * as p9A from './assistencia9.js'; import * as p9D from './dedetizacao9.js'; // parte 9 (49 a 52)
import * as nG7 from './geral7.js'; // geral 7 (43-geral7.sql): mudanças em dinheiro, ocupação, contratos mês a mês, sem nota
import * as nG6 from './geral6.js'; // geral 6 (35-geral6.sql): cobrança dos contratos, estoque por local, resultado, funil
import * as nAssist from './assistencia.js'; // assistência técnica: receber aparelho (20-assistencia.sql)
import * as nVendas from './novo-vendas.js'; import * as nServicos from './novo-servicos.js'; import * as nEstoque from './novo-estoque.js'; import * as nFinanceiro from './novo-financeiro.js'; import * as nAdmin from './novo-admin.js'; import * as nExtrato from './novo-extrato.js'; import * as nFiscal from './novo-fiscal.js'; import * as nBoleto from './novo-boleto.js'; import * as nGrade from './novo-grade.js'; import * as nDedet from './novo-dedetizacao.js'; import * as nImportar from './novo-importar.js';
import * as nNotaMes from './nota-mes.js';
import * as nRefri from './refrigeracao.js'; import { comCampo, carregarCampo, abrirGuardado, faixaCampo, ligarCampo } from './campo.js'; // refrigeração (PMOC, aparelho em 1 toque) e técnico sem sinal

// rota: [nome, ícone, tela, recurso do plano]
const R = {
  portal: ['Áreas', 'ajustes', portal], hoje: ['Hoje', 'hoje', hojeT], pedidos: ['Pedidos', 'pedidos', pedidos], pedido: ['Pedido', 'pedidos', pedido], venda: ['Venda rápida', 'venda', venda], agenda: ['Agenda', 'agenda', agenda, 'agenda'],
  clientes: ['Clientes', 'clientes', clientes], cliente: ['Cliente', 'clientes', cliente], itens: ['Produtos e serviços', 'itens', itens], movimentos: ['Entradas e saídas', 'resultado', movimentos, 'estoque'], caixa: ['Caixa', 'caixa', caixa],
  tarefas: ['Tarefas', 'tarefas', tarefas], entrada: ['Chegou mercadoria', 'chegou', entrada, 'estoque'], compras: ['Pedidos de compra', 'pedidos', compras, 'compras'], fornecedores: ['Fornecedores', 'clientes', fornecedoresT, 'estoque'], ajuda: ['Ajuda', 'ajuda', ajuda], nada: ['Página não encontrada', 'ajuda', { render: () => perdida(), }],
  dinheiro: ['Meu dinheiro', 'resultado', dinheiro], contas: ['Contas', 'contas', contas, 'financeiro'], resultado: ['Resultado', 'resultado', resultado, 'resultado'], ajustes: ['Administração', 'ajustes', ajustes],
};
// o menu de cada área: rota, ou [endereço, nome, ícone, recurso do plano]. A primeira é a tela de chegada.
const MENU = {
  vendas: ['hoje', 'venda', 'pedidos', ['pedidos?tipo=orcamento', 'Orçamentos', 'pedidos'], ['pedidos?ver=fim', 'Vendas entregues', 'ok'], ['clientes', 'Cadastros', 'clientes'], ['clientes?f=devendo', 'Quem está devendo', 'contas'], ['clientes?f=sumidos', 'Clientes para retomar', 'zap'], ['contas?aba=receber', 'A receber', 'contas', 'financeiro'], 'caixa'],
  servicos: ['hoje', 'agenda', 'pedidos', ['pedidos?tipo=atrasado', 'Atrasados', 'urgente'], ['pedidos?tipo=solto', 'Sem responsável', 'clientes'], ['pedidos?tipo=orcamento', 'Orçamentos', 'pedidos'], ['pedidos?ver=fim', 'Serviços entregues', 'ok'], 'clientes', ['clientes?f=revisao', 'Revisões chegando', 'repete'], ['clientes?f=falar', 'Retornar contato', 'zap']],
  estoque: ['itens', ['itens?f=acabando', 'Comprar', 'pedidos', 'estoque'], 'compras', 'fornecedores', 'entrada', ['entrada?modo=contagem', 'Contar o estoque', 'tarefas', 'estoque'], 'movimentos', ['itens?f=parados', 'Produtos parados', 'itens'], 'tarefas'],
  financeiro: [['contas?aba=receber', 'A receber', 'contas', 'financeiro'], ['contas?aba=pagar', 'A pagar', 'contas', 'financeiro'], ['contas?aba=pagas', 'Contas pagas', 'ok', 'financeiro'], ['contas?aba=fixos', 'Todo mês', 'repete', 'financeiro'], ['contas?aba=previsao', 'Previsão', 'resultado', 'financeiro'], 'caixa', 'resultado', 'tarefas'],
  admin: [['ajustes?aba=equipe', 'Contas e permissões', 'clientes'], ['ajustes?aba=empresa', 'Empresa', 'ajustes'], ['ajustes?aba=unidades', 'Unidades', 'local'], ['ajustes?aba=mensagens', 'Mensagens e cobrança', 'zap'], ['ajustes?aba=plano', 'Plano', 'contas'], ['ajustes?aba=historico', 'Histórico', 'repete'], ['ajustes?aba=exportar', 'Importar e exportar', 'baixar'], 'resultado'],
};
// telas irmãs: um item só no menu, e abas no alto da tela
const PARTES = { vendas: [[['hoje', 'Hoje'], ['tarefas', 'Tarefas']], [['clientes', 'Clientes'], ['itens', 'Produtos e serviços']]], servicos: [[['hoje', 'Hoje'], ['tarefas', 'Tarefas']]], estoque: [[['itens?f=acabando', 'O que comprar'], ['compras', 'Pedidos de compra'], ['fornecedores', 'Fornecedores']], [['movimentos', 'Entradas e saídas'], ['entrada', 'Chegou mercadoria'], ['entrada?modo=contagem', 'Contar o estoque']]],
  admin: [[['ajustes?aba=empresa', 'Dados da empresa'], ['ajustes?aba=unidades', 'Unidades'], ['ajustes?aba=mensagens', 'Mensagens e cobrança']], [['ajustes?aba=historico', 'Histórico'], ['ajustes?aba=exportar', 'Importar e exportar']]] };
// funções novas de cada área: telas e itens de menu vêm dos arquivos novo-*.js
for (const [k, m] of [['vendas', nVendas], ['servicos', nServicos], ['estoque', nEstoque], ['financeiro', nFinanceiro], ['admin', nAdmin], ['financeiro', nExtrato], ['vendas', nFiscal], ['estoque', nFiscal.estoque], ['admin', nFiscal.admin], ['servicos', nFiscal.servicos], ['financeiro', nFiscal.financeiro], ['financeiro', nNotaMes], ['servicos', { rotas: {}, menu: nNotaMes.menu }], ['financeiro', nBoleto], ['admin', nBoleto.admin], ['estoque', nGrade], ['servicos', nDedet], ['admin', nImportar], ['servicos', nRefri], ['servicos', nG6], ['vendas', nG6.vendas], ['estoque', nG6.estoque], ['financeiro', nG6.financeiro], ['servicos', nG7], ['financeiro', nG7.financeiro], ['admin', nG7.admin], ...[p8G, p8A, p8D, p8O, p9G, p9R, p9A, p9D, p10G, p10C, p10D].flatMap((m) => [['servicos', m], ['financeiro', m.financeiro], ['estoque', m.estoque], ['admin', m.admin]])]) { Object.assign(R, m.rotas); MENU[k].push(...m.menu); }
Object.assign(R, nAssist.rotas); MENU.servicos.splice(1, 0, ...nAssist.menu); MENU.admin.splice(2, 0, ['ajustes?aba=sistema', 'Montar o sistema', 'repete']); ligarPerfil(MENU, R); // questionário da primeira entrada (perfil.js)
const DENTRO = Object.fromEntries(Object.entries(MENU).map(([k, l]) => [k, new Set([...l.map((x) => (Array.isArray(x) ? x[0] : x).split('?')[0]), ...(PARTES[k] || []).flat().map((x) => x[0].split('?')[0]), 'ajuda', ...(k === 'estoque' || k === 'admin' ? [] : ['pedido', 'cliente'])])]));
for (const k of ['vendas', 'servicos', 'financeiro']) DENTRO[k].add('importar').add('dinheiro'); // atalho em Clientes: quem cadastra cliente importa sem ir para a Administração
for (const m of [p9G, p9R, p9A, p9D, p10G, p10C, p10D]) for (const h of Object.keys(m.rotas)) DENTRO.servicos.add(h); // tela aberta por botão, sem item no menu; cada uma confere o cargo
const FEZ = { compras: 'Faça o pedido de compra pelo que está acabando, mande ao fornecedor e, quando chegar, dê entrada sem digitar de novo.', fornecedores: 'Contato, prazo e o histórico de compras de cada fornecedor.', entrada: 'Dê entrada em vários produtos de uma vez e já lance a conta do fornecedor, parcelada se precisar.', movimentos: 'Tudo o que entrou, saiu ou foi contado, com a data e quem mexeu.', agenda: 'Veja a semana de cada pessoa e marque serviço sem bater horário.', contas: 'Contas a pagar, a receber, mensalidades e contas fixas que entram sozinhas todo mês.', resultado: 'Quanto vendeu, quanto custou e o que sobrou no mês, por produto e por pessoa.' };
let atual = null, arg = null;
const q = new URLSearchParams(location.search), EXEMPLO = ['refrigeracao', 'assistencia', 'dedetizacao']; // ramos com empresa de exemplo própria

async function entrar(ramoDemo) {
  if (q.get('conta')) {
    let i = null; try { i = JSON.parse(sessionStorage.getItem('veltria-conta') || localStorage.getItem('anshar-conta') || 'null'); } catch { i = null; } // instalado, abre direto na última empresa
    const volta = () => { location.replace('../../../app/anshar/'); return new Promise(() => {}); };
    if (!i || i.app !== 'anshar' || !window.supabase || !window.NEXO_NUVEM) return volta();
    const c = window.NEXO_NUVEM, sb = window.supabase.createClient(c.url, c.chave, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'nexo-sessao' } });
    if (!(await sb.auth.getSession()).data?.session && !(navigator.onLine === false && localStorage.getItem('anshar-campo:' + i.espaco))) return volta(); // sem internet, com a cópia do dia: abre mesmo assim
    S.sb = sb; S.info = i; S.espaco = i.espaco; try { localStorage.setItem('anshar-conta', JSON.stringify(i)); } catch { /* ok */ } S.api = comEspera(apiConta(sb, i.espaco));
  } else {
    const { abrirDemo, ESPACO } = await import('./demo.js'); const pl = PLANOS[q.get('plano')] ? q.get('plano') : 'equipe';
    S.demo = true; S.espaco = ESPACO; S.api = comEspera(await (EXEMPLO.includes(ramoDemo) ? abrirDemo('operacao', 0, ramoDemo) : abrirDemo(pl, Number(q.get('pessoa')) || 0)));
  }
  S.api = comCampo(S.api); await carregarCampo();
  try { await abrirEmpresa(); } catch (e) { if (!e.rede || !abrirGuardado()) throw e; } // sem internet: abre a agenda e as OS guardadas neste aparelho
  await lerPerfil(); if (!S.demo) import('./lembrete.js').then((m) => m.acertar()).catch(() => {});
}

const rotulo = (x) => (Array.isArray(x) ? { h: x[0], nome: x[1], ic: x[2], rec: x[3] } : { h: x, nome: R[x][0], ic: R[x][1], rec: R[x][3] });
const link = (x) => { const i = rotulo(x); return `<a href="#/${i.h}" data-rota="${i.h}">${ico(i.ic)}<span>${i.nome}</span>${i.rec && !tem(i.rec) ? ico('cadeado') : ''}</a>`; };
const soUma = () => minhasAreas().length === 1 && unidades().length < 2; // com uma área e uma unidade não há o que escolher
// enquanto algo demora, a águia enche no canto de baixo, à direita. Só aparece depois de 300 ms: o que é rápido não pisca.
export const AGUIA = `<div id="carrega" role="status" hidden><span class="voa">${SIMB}<i>${SIMB}</i></span><span class="so-leitor">Carregando</span></div>`;
let esp = 0; aoEsperar((n) => { if (!n) { clearTimeout(esp); esp = 0; const c = $('#carrega'); if (c) c.hidden = true; } else if (!esp) esp = setTimeout(() => { const c = $('#carrega'); if (c) c.hidden = false; }, 300); });
// endereço que não existe e tela que quebrou: diz o que houve e para onde ir
const falhou = (n, t, p, bts) => `<section class="perdida">${SIMB}<div><p class="num-erro">${n}</p><h1>${t}</h1><p>${p}</p><div class="cab-dir">${bts}</div></div></section>`;
const perdida = () => falhou('404', 'Esta página não existe', `O endereço <b>${esc(decodeURI(location.hash.slice(0, 60)))}</b> não leva a lugar nenhum no Anshar. Pode ter sido digitado errado ou vindo de um link antigo. Seus dados estão no lugar.`, '<a class="bt bt-pri" href="#/portal">Ir para as áreas</a><button class="bt" onclick="history.back()">Voltar de onde vim</button>'.replace(' onclick="history.back()"', ' data-atras'));
const quebrou = (e) => falhou('Erro', 'Esta tela não abriu', `Nada foi perdido: o que você salvou continua guardado. Tente abrir de novo; se repetir, mande este texto para o suporte: <b>${esc(String(e?.message || e).slice(0, 160))}</b>`, '<button class="bt bt-pri" data-recarrega>Abrir de novo</button><a class="bt" href="#/portal">Ir para as áreas</a>');
// nome, logo, foto ou função mudou: refaz a barra e o menu sem perder a tela
export function moldura() { montar(); menu(); }
function montar() {
  const eu = S.ctx.equipe.find((x) => x.id === S.ctx.eu) || {}; const us = unidades(); S.area = minhasAreas().includes(S.area) ? S.area : null;
  document.body.innerHTML = `<a class="pular" href="#tela">Ir para o conteúdo</a><div class="barra"><div class="marca"><a href="#/portal" aria-label="Anshar, ir para as áreas">${LOGO}</a>${S.cfg.logo ? `<img class="logo-emp" src="${esc(S.cfg.logo)}" alt="">` : ''}<span>${esc(S.cfg.nome)}</span></div><div class="sino"><button class="bt-ico" data-sino aria-expanded="false" aria-controls="sinos">${ico('sino')}<span class="so-leitor">Avisos</span><b hidden></b></button><div id="sinos" hidden></div></div>${S.demo ? `<div class="demo"><span>Empresa de exemplo</span><label>Plano <select data-demo="plano">${Object.entries(PLANOS).map(([k, p]) => `<option value="${k}" ${k === S.ctx.plano ? 'selected' : ''}>${p.nome}</option>`).join('')}</select></label><label>Entrar como <select data-demo="pessoa">${S.ctx.equipe.map((p, i) => `<option value="${i}" ${p.id === S.ctx.eu ? 'selected' : ''}>${esc(p.nome)} (${CARGOS[p.cargo].toLowerCase()})</option>`).join('')}</select></label></div>` : `<div class="conta-eu"><span>${esc(eu.nome)}, ${CARGOS[S.ctx.cargo].toLowerCase()}</span><button data-sair>Sair</button></div>`}</div>${S.demo ? `<p class="demo-ir"><span>${esc(S.cfg.nome)}, empresa de exemplo. Pode mexer à vontade.</span>` + ' <a href="../../../anshar.html#precos">Usar na minha empresa</a> <a href="https://wa.me/?text=' + encodeURIComponent('Dá uma olhada neste sistema para a gente ver juntos. É só tocar, não pede cadastro: ' + location.origin + location.pathname + location.search + '#/' + (location.hash.replace(/^#\/?/, '').split('?')[0] || 'dinheiro')) + '" target="_blank" rel="noopener">Mostrar para o sócio</a></p>' : ''}
  <div class="app"><aside class="lado"><div class="area"></div><nav aria-label="Menu principal"></nav>
    <a class="ajuda" href="#/ajuda" data-rota="ajuda">${ico('ajuda')}<span>Ajuda e guia</span></a><div class="quem">${avatar(S.ctx.eu)}<span><b>${esc(eu.nome)}</b>${esc(funcaoDe(S.ctx.eu))}</span></div></aside>
  <div class="meio"><header class="topo"><div class="busca-geral" data-busca="geral"><label class="so-leitor" for="bg">Buscar pedido ou cliente</label>${ico('busca')}<input id="bg" type="search" placeholder="Buscar pedido ou cliente" autocomplete="off"><ul hidden></ul></div>
    ${us.length > 1 ? `<label class="unid"><span class="so-leitor">Unidade</span><select data-unidade>${us.map((u) => `<option value="${u.id}" ${u.id === S.unidade ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></label>` : ''}
    ${pode('vender') ? `<a class="bt bt-pri novo" href="#/pedido/novo">${ico('mais')}<span>Novo pedido</span></a>` : ''}</header><div id="faixa"></div><nav id="partes" aria-label="Partes desta tela" hidden></nav><main id="tela" tabindex="-1"></main></div>
  <nav class="baixo" aria-label="Atalhos"></nav></div><div id="avisos" role="status" aria-live="polite"></div><div id="impresso"></div>${AGUIA}`; $('.barra').classList.toggle('tem-demo', S.demo); sino();
  if (S.area) menu();
}
// troca o menu para o da área em que a pessoa entrou
function menu() {
  if (menuCurto()) { const l = linksCurtos().map(link).join(''), t = '<button class="bt rp-tudo" data-tudo>Ver o sistema completo</button>'; document.body.dataset.area = S.area; document.body.classList.add('menu-curto'); $('.lado .area').innerHTML = '<b>Menu curto</b>'; $('.lado nav').innerHTML = l + t; $('.baixo').innerHTML = l + `<button data-tudo>${ico('menu')}<span>Tudo</span></button>`; return; } document.body.classList.remove('menu-curto');
  const l = MENU[S.area].filter(visivel), troca = !soUma(); document.body.dataset.area = S.area;
  $('.lado .area').innerHTML = `${ico(AREAS[S.area][1])}<b>${AREAS[S.area][0]}</b>${troca ? '<a href="#/portal">Trocar de área</a>' : ''}`; $('.lado nav').innerHTML = l.map(link).join('');
  $('.baixo').innerHTML = l.slice(0, 3).map(link).join('').replace('Venda rápida', 'Vender').replace('Produtos e serviços', 'Produtos').replace('Contas e permissões', 'Contas').replace('Entradas e saídas', 'Histórico') + (troca ? `<a href="#/portal">${ico('portal')}<span>Áreas</span></a>` : '') + `<button data-menu>${ico('menu')}<span>Menu</span></button>`;
}
export function trocaUnidade(id) { S.unidade = id; try { localStorage.setItem('anshar-unidade:' + S.espaco, id); } catch { /* ok */ } const s = $('[data-unidade]'); if (s) s.value = id; desenhar(true); }

function ler() { const [c, qs] = location.hash.replace(/^#\/?/, '').split('?'); const [id, a] = c.split('/'); return { id: id === 'entrar' || Object.hasOwn(R, id) ? id : id ? 'nada' : 'portal', a: a || null, q: new URLSearchParams([...new URLSearchParams(qs || '')].map(([k, v]) => [k, v.replace(/[<>"]/g, '')])) }; } // o endereço pode vir de um link de fora: sem sinal de código nos valores
const conta = (n) => (n ? `<b class="n">${n}<span class="so-leitor"> para fazer</span></b>` : '');
// no computador só a parte da direita rola; no celular rola a página
const rolagem = () => { const m = $('.meio'); return m && getComputedStyle(m).overflowY === 'auto' ? m : document.scrollingElement; };
export function desenhar(fica = false) {
  let { id, a, q: qs } = ler(); const minhas = minhasAreas(), vai = (k) => { S.area = k; menu(); const pede = qs.get('ir'), h = pede && DENTRO[k].has(pede.split(/[/?]/)[0]) ? pede : rotulo(MENU[k].find(visivel) || MENU[k][0]).h; history.replaceState(null, '', '#/' + h); ({ id, a, q: qs } = ler()); };
  if (id === 'entrar') { if (minhas.includes(a)) vai(a); else { id = 'portal'; history.replaceState(null, '', '#/portal'); } } else if (id === 'portal' && soUma()) vai(minhas[0]);
  // cada tela mora numa área: fica na atual se ela tiver a tela, senão vai para a primeira liberada que tenha
  const livre = id === 'portal' || id === 'nada' || (id === 'ajuda' && !S.area), nova = livre || (S.area && DENTRO[S.area].has(id)) ? S.area : minhas.find((k) => DENTRO[k].has(id)), semCargo = !livre && !nova; if (nova && nova !== S.area) { S.area = nova; menu(); } else if (!S.area && semCargo && minhas[0]) { S.area = minhas[0]; menu(); }
  document.body.classList.toggle('portal', id === 'portal' || !S.area);
  const r = R[id]; arg = { a, q: qs }; document.body.classList.remove('menu'); const t = $('#tela'), rolo = rolagem(), y = rolo.scrollTop, cheio = location.hash.slice(2);
  const pai = { pedido: 'pedidos', cliente: 'clientes' }[id] || id, ls = $$('[data-rota]'), limpo = (x) => x.replace(/&.*$/, ''), grupo = (PARTES[S.area] || []).find((l) => l.some(([h]) => h === limpo(cheio) || h === id)), eu = limpo(cheio), exato = ls.some((x) => x.dataset.rota === eu) ? eu : grupo ? grupo[0][0] : id === 'ajustes' ? 'ajustes?aba=equipe' : pai;
  const pt = $('#partes'), naParte = grupo && !livre; pt.hidden = !naParte; pt.innerHTML = naParte ? grupo.map(([h, n]) => `<a href="#/${h}" ${h === eu || (h === id && !grupo.some(([x]) => x === eu)) ? 'aria-current="page"' : ''}>${n}${id !== 'tarefas' && h === 'tarefas' ? conta(S.D.tarefas.filter((t) => !t.feita_em && t.prazo <= hoje() && (!t.para || t.para === S.ctx.eu)).length) : ''}</a>`).join('') : '';
  const achou = ls.some((x) => x.dataset.rota === exato) ? exato : ls.find((x) => x.dataset.rota.split('?')[0] === id)?.dataset.rota; ls.forEach((x) => (x.dataset.rota === achou ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  const semPlano = r[3] && !tem(r[3]); atual = semCargo || semPlano ? null : r[2];
  if (atual && !fica) try { atual.entra?.(arg); } catch (e) { console.error(e); }
  const p = PLANOS[planoDe(r[3])];
  t.className = 't-' + id; t.innerHTML = semCargo ? `<h1>${r[0]}</h1><p class="vazio">A sua conta não abre esta tela. Quem libera é o administrador.</p>`
    : semPlano ? `<h1>${r[0]}</h1><div class="vazio"><p>${FEZ[id]}</p><p>Faz parte do plano ${p.nome}, R$ ${p.mensal} por mês. Tudo o que você já cadastrou continua igual.</p>${pode('dono') ? '<a class="bt bt-pri" href="#/ajustes?aba=plano">Ver os planos</a>' : ''}</div>` : ''; if (atual) try { t.innerHTML = atual.render(arg); atual.depois?.(t, arg); } catch (e) { console.error(e); atual = null; t.innerHTML = quebrou(e); }
  // no celular o cabeçalho da tabela some: número sozinho leva o nome da coluna junto
  $$(id === 'resultado' ? 'table.nenhuma' : 'table.tab', t).forEach((tb) => { const th = [...(tb.tHead?.rows[0]?.cells || [])]; if (!th.length || [...th].some((c) => c.colSpan > 1)) return;
    for (const l of tb.tBodies[0]?.rows || []) if (l.cells.length === th.length) [...l.cells].forEach((c, i) => { if (i && !c.dataset.l && !c.dataset.m && /^(R\$\s?)?-?[\d.,]+\s?%?$/.test(c.textContent.trim()) && (!/R\$/.test(c.textContent) || l.innerHTML.split('R$').length > 2) && th[i].textContent.trim()) c.dataset.l = th[i].textContent.trim(); }); });
  document.title = `${id === 'pedido' || id === 'cliente' ? $('h1', t)?.textContent || r[0] : r[0]} · Anshar`; faixa();
  $$('.abas [aria-pressed=true]', t).forEach((b) => { b.parentElement.scrollLeft = b.offsetLeft - b.parentElement.offsetLeft - 40; });
  if (fica) rolo.scrollTop = y; else { rolo.scrollTop = 0; t.focus({ preventScroll: true }); }
}
function faixa() {
  const f = fila(), ruins = f.filter((x) => x.motivo), el = $('#faixa'); if (!el) return;
  el.innerHTML = faixaCampo() + [!S.ctx.grava && `<p class="faixa">Gravação parada: a mensalidade venceu ou a equipe passou do limite do plano. Ver e exportar continuam liberados.${pode('dono') ? ' <a href="#/ajustes?aba=plano">Resolver</a>' : ''}</p>`,
    f.length && `<p class="faixa">${navigator.onLine ? '' : 'Sem internet. '}${plural(f.length, 'venda guardada', 'vendas guardadas')} neste aparelho${ruins.length ? `; ${plural(ruins.length, 'foi recusada', 'foram recusadas')}: ${esc(ruins[0].motivo)}` : ', sobe sozinha quando a internet voltar.'} <button class="link" data-fila>${ruins.length ? 'Tentar de novo' : 'Enviar agora'}</button>${ruins.length ? ' <button class="link" data-fila-tira>Descartar a recusada</button>' : ''}</p>`].filter(Boolean).join('');
}
// depois de gravar: recarrega o que mudou e redesenha sem sair do lugar
export async function feito(msg, ...tabelas) { if (tabelas.length) await carregar(...tabelas); desenhar(true); sino(); if (msg) toast(msg); }
// filtro digitado: só redesenha quando a pessoa para de digitar, e o cursor fica onde estava
export const filtrando = devagar(() => { const a = document.activeElement, sel = a?.id && a.closest('#tela') ? [a.id, a.selectionStart] : null; desenhar(true); if (sel) { const n = document.getElementById(sel[0]); n?.focus(); try { n?.setSelectionRange(sel[1], sel[1]); } catch { /* campo sem cursor */ } } });
// cliente respondeu o orçamento pelo link enquanto o sistema estava aberto: além do sino, um aviso na hora (assistência parte 6)
let respVistas = null;
function sino() { const b = $('[data-sino] b'); if (!b) return; const l = avisos(), n = l.filter((x) => x.novo).length; b.textContent = n > 9 ? '9+' : n; b.hidden = !n;
  const r = l.filter((x) => /^(aceito|recusado)/.test(x.k)); if (respVistas) r.filter((x) => !respVistas.has(x.k)).forEach((x) => toast(`${x.t}. ${x.d}`, x.urge ? 'erro' : undefined)); respVistas = new Set([...(respVistas || []), ...r.map((x) => x.k)]); }
export const ir = (h) => { if (location.hash === h) desenhar(); else location.hash = h; };

// campo com busca: a tela diz o que achar (buscas) e o que fazer (escolhe)
const geral = { buscas: { geral: (t) => [...S.D.pedidos.filter((p) => acha(t, p.numero, p.titulo, por('clientes', p.cliente_id)?.nome)).slice(0, 6).map((p) => ({ id: 'pedido/' + p.id, nome: `${p.numero} ${p.titulo}`, det: por('clientes', p.cliente_id)?.nome || dataBR(p.criado) })),
  ...S.D.clientes.filter((c) => acha(t, c.nome, c.telefone)).slice(0, 5).map((c) => ({ id: 'cliente/' + c.id, nome: c.nome, det: 'Cliente' }))] }, escolhe: { geral: (id, _, inp) => { inp.value = ''; ir('#/' + id); } } };
function buscar(inp) {
  const cx = inp.closest('[data-busca]'), k = cx.dataset.busca, o = k === 'geral' ? geral : atual, ul = $('ul', cx), t = inp.value.trim(); const l = t || cx.dataset.vazio ? o.buscas[k](t, cx) : [];
  ul.innerHTML = l.map((x, i) => `<li><button type="button" tabindex="-1" data-id="${esc(x.id)}" ${i ? '' : 'class="foco"'}><b>${esc(x.nome)}</b>${x.det ? `<small>${esc(x.det)}</small>` : ''}</button></li>`).join('') || (t ? '<li class="nada">Nada encontrado.</li>' : ''); ul.hidden = !ul.innerHTML;
}
const maisFundo = devagar(async (inp) => { const t = inp.value.trim(); if (t.length < 2 || S.ctx.cargo === 'tecnico') return; const l = await encerrados({ texto: t }).catch(() => []); if (junta('pedidos', l) && inp.value.trim() === t && document.activeElement === inp) buscar(inp); }, 350); // procura também nos pedidos antigos
function escolher(b) { const cx = b.closest('[data-busca]'), k = cx.dataset.busca, inp = $('input', cx); $('ul', cx).hidden = true; Promise.resolve((k === 'geral' ? geral : atual).escolhe[k](b.dataset.id, inp.value.trim(), inp, cx)).catch(falha); }

function ligar() {
  window.addEventListener('hashchange', () => { const g = atual?.podeSair?.(); if (g === false) return; desenhar(); });
  document.addEventListener('click', async (e) => {
    const s = (x) => e.target.closest(x); const op = s('[data-busca] li button'); if (op) return escolher(op);
    $$('.mais-m[open]').forEach((m) => { if (!m.contains(e.target) || s('.mais-m > div button')) m.open = false; }); $$('[data-busca] ul').forEach((u) => { if (!u.parentElement.contains(e.target)) u.hidden = true; });
    const sn = $('#sinos'); if (s('[data-sino]') || (sn && !sn.hidden && !s('#sinos'))) { const abre = sn.hidden && !!s('[data-sino]'); if (abre) { const l = avisos(); sn.innerHTML = `<h2>Avisos</h2>${l.length ? `<ul>${l.map((x) => `<li class="${x.novo ? 'novo-av' : ''} ${x.urge ? 'urge' : ''}"><a href="${x.href}"><b>${esc(x.t)}</b><small>${esc(x.d || '')}</small></a></li>`).join('')}</ul>` : '<p class="nada">Nada pedindo a sua atenção agora.</p>'}`; avisos.vistos(); } sn.hidden = !abre; $('[data-sino]').setAttribute('aria-expanded', abre); sino(); if (s('[data-sino]')) return; } else if (s('#sinos a')) { sn.hidden = true; $('[data-sino]').setAttribute('aria-expanded', 'false'); }
    if (s('[data-atras]')) return history.length > 1 ? history.back() : ir('#/portal'); if (s('[data-recarrega]')) return desenhar();
    if (s('[data-tudo]')) { trocaMenu(false); moldura(); desenhar(true); return toast('Agora o menu mostra tudo. Para trocar de área, use “Áreas”.'); }
    if (s('[data-menu]')) return document.body.classList.toggle('menu'); if (document.body.classList.contains('menu') && !s('.lado')) document.body.classList.remove('menu');
    if (s('[data-sair]')) { try { await caches.delete('extrato-recebido'); } catch { /* segue */ } try { localStorage.removeItem('anshar-lista'); localStorage.removeItem('anshar-mov'); localStorage.removeItem('anshar-cartaz'); (await import('./trazer-certificado.js')).limpaCert(); await (await import('./lembrete.js')).cortar(); } catch { /* segue */ } try { await S.sb?.auth.signOut(); } catch { /* sai mesmo assim */ } sessionStorage.removeItem('veltria-conta'); localStorage.removeItem('anshar-conta'); return location.replace('../../../app/anshar/'); }
    if (s('[data-fila]')) { const n = await tentarFila(); if (n) await novidades(); desenhar(true); return toast(n ? plural(n, 'venda enviada', 'vendas enviadas') : 'Ainda não deu para enviar.'); }
    if (s('[data-fila-tira]')) { const r = fila().find((x) => x.motivo); if (r) janela({ titulo: 'Descartar a venda recusada?', corpo: `<p>${esc(r.a.p.titulo)}: ${esc(r.motivo)}</p><p>Ela some deste aparelho e não entra no caixa.</p>`, botao: 'Descartar venda', perigo: true, envia: () => { tirarFila(r.a.p.ref); faixa(); } }); return; }
    const b = s('#tela [data-a]'); if (!b || !atual?.acoes?.[b.dataset.a] || b.disabled) return; e.preventDefault();
    const bt = b.tagName === 'BUTTON'; if (bt) b.disabled = true; try { await atual.acoes[b.dataset.a](b, arg); } catch (x) { falha(x); } finally { if (bt) b.disabled = false; }
  });
  document.addEventListener('submit', async (e) => { const f = e.target.closest('#tela form'); if (!f) return; e.preventDefault(); const h = atual?.envia?.[f.dataset.f]; if (!h || !f.reportValidity()) return; const b = $('[type=submit]', f); if (b) b.disabled = true; try { await h(Object.fromEntries(new FormData(f)), f, arg); } catch (x) { falha(x); } finally { if (b) b.disabled = false; } });
  document.addEventListener('input', (e) => { if (e.target.matches('[data-busca] input')) { buscar(e.target); if (e.target.id === 'bg') maisFundo(e.target); } if (e.target.closest('#tela')) atual?.digita?.(e.target, arg); });
  document.addEventListener('focusin', (e) => { if (e.target.matches('[data-busca][data-vazio] input')) buscar(e.target); });
  document.addEventListener('change', (e) => { const t = e.target; if (t.dataset.demo) trocaDemo(t); else if (t.matches('[data-unidade]')) { trocaUnidade(t.value); } else if (t.closest('#tela')) atual?.muda?.(t, arg); });
  document.addEventListener('keydown', (e) => {
    const cx = e.target.closest?.('[data-busca]');
    if (cx && e.target.tagName === 'INPUT') { const l = $$('li button', cx), i = l.findIndex((x) => x.classList.contains('foco'));
      if (['ArrowDown', 'ArrowUp'].includes(e.key) && l.length) { e.preventDefault(); l[i]?.classList.remove('foco'); const n = l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length]; n.classList.add('foco'); n.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter') { e.preventDefault(); if (l[i] && !$('ul', cx).hidden) escolher(l[i]); } else if (e.key === 'Escape') $('ul', cx).hidden = true; return; }
    if (e.ctrlKey || e.metaKey || e.altKey || $('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase(); if (k === '/') { e.preventDefault(); $('#bg')?.focus(); } else if (k === 'n' && pode('vender')) ir('#/pedido/novo'); else if (k === 'v' && pode('vender')) ir('#/venda');
  });
  window.addEventListener('offline', () => { faixa(); toast('Sem internet. A agenda, as OS do dia e a venda rápida continuam: o que você fizer fica guardado aqui e sobe depois.', 'erro'); });
  ligarCampo(); document.addEventListener('anshar-campo', (e) => { faixa(); if (e.detail?.mudou && !ocupado()) desenhar(!location.hash.startsWith('#/pedido/')); });
  window.addEventListener('online', async () => { const n = await subirFila(); await novidades().catch(() => {}); if (!ocupado()) desenhar(true); if (n) toast(plural(n, 'venda enviada', 'vendas enviadas')); });
  // o que os colegas fizeram aparece sozinho, sem atrapalhar quem está digitando
  // cada tela pergunta só o que mudou; com a aba escondida, não pergunta nada. O sorteio evita todo mundo perguntar no mesmo segundo.
  let voltas = 0, ultima = Date.now(); const olha = async () => { if (S.demo || document.hidden || navigator.onLine === false) return; ultima = Date.now(); try { const mudou = await novidades(true); if (++voltas % 5 === 0) { const a = JSON.stringify(S.ctx); await lerContexto(S.api.quieto); lerRecados().then(sino).catch(() => {}); if (await lerExtras(S.api.quieto)) { sino(); if (!ocupado()) desenhar(true); } if (JSON.stringify(S.ctx) !== a && !ocupado()) { await carregar('perfis', 'unidades'); montar(); return desenhar(true); } } if (mudou) { sino(); if (!ocupado()) desenhar(true); } } catch { /* tenta de novo na próxima volta */ } };
  setInterval(olha, 40000 + Math.random() * 10000); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - ultima > 30000) olha(); });
  window.addEventListener('error', (e) => { if (e.error) { console.error(e.error); toast('Algo falhou nesta tela. Se travar, abra de novo.', 'erro'); } });
}
// demonstração: abre a empresa de exemplo em outro plano ou como outra pessoa
async function trocaDemo(t) {
  q.set(t.dataset.demo, t.value); if (t.dataset.demo === 'plano') q.delete('pessoa'); $$('.demo select').forEach((x) => { x.disabled = true; }); const roda = $('#carrega'); if (roda) roda.hidden = false; $('.demo span').textContent = 'Abrindo de novo…'; S.area = null;
  S.unidade = null; try { await entrar(); montar(); lerRecados().then(sino).catch(() => {}); if (['pedido', 'cliente'].includes(ler().id) || t.dataset.demo === 'pessoa') history.replaceState(null, '', '#/portal'); desenhar(); toast(`Plano ${PLANOS[S.ctx.plano].nome}, como ${S.ctx.equipe.find((x) => x.id === S.ctx.eu).nome}`); } catch (e) { falha(e); }
}
const ocupado = () => !!$('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || !!atual?.editando;

(async () => {
  try { if (!q.get('conta') && q.get('primeira') && !q.get('pessoa')) await questionarioNaHora(async (ramo) => { import('./adianta.js').then((m) => { const r = q.get('ramo'), n = m.nomeCopia(q.get('plano') === 'operacao' ? 'operacao' : 'equipe', r); m.base().catch(() => {}); if (n) m.copia(n).catch(() => {}); }).catch(() => {}); import('./demo.js'); await entrar(await ramo); montar(); ligar(); desenhar(); }); else { await entrar(); montar(); ligar(); desenhar(); } if (!questionarioAberto()) talvezQuestionario(); if (fila().length) subirFila().then(async (n) => { if (n) { await novidades(); desenhar(true); } }); lerRecados().then(() => { sino(); if (document.body.classList.contains('portal') && !ocupado()) desenhar(true); }).catch(() => {}); if (!S.demo && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); }
  catch (e) { console.error(e); document.body.innerHTML = `<main class="solta">${falhou('Erro', 'Não deu para abrir a empresa', esc(amigavel(e)), '<a class="bt bt-pri" href="">Tentar de novo</a>')}</main>`; }
})();

// tabela mais larga que o espaço vira cartões: nenhuma coluna fica escondida atrás da rolagem
function encaixa() { document.querySelectorAll('#tela table.tab, #tela table.lista').forEach((tb) => { if (tb.closest('.t-resultado, .t-agenda, .folha')) return; tb.classList.remove('cartao'); const box = tb.parentElement; if (tb.scrollWidth > box.clientWidth + 2) tb.classList.add('cartao'); }); }
let encx = 0; const pedeEncaixe = () => { cancelAnimationFrame(encx); encx = requestAnimationFrame(encaixa); };
new MutationObserver(pedeEncaixe).observe(document.body, { childList: true, subtree: true }); addEventListener('resize', pedeEncaixe);
