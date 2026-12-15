/* Hersa · roteador: guarda as telas registradas e mostra a que está no endereço (#rota ou #rota/id).
 *
 * COMO PÔR UMA TELA NOVA (sem mexer em app.js, app.html nem neste arquivo)
 *   1. Crie telas/<nome>.js. Arquivo que começa com "_" é de apoio e não entra no índice.
 *   2. No fim do arquivo, registre a tela:
 *        import { registrarTela, ir, mostra } from './roteador.js';
 *        registrarTela('os', telaOs, { depois: depoisOs });
 *   3. Rode `node ferramentas/lista-sw.mjs` na raiz do repositório. Ele refaz telas/indice.js (a lista de
 *      telas que o app carrega) e a lista de arquivos do sw.js (o que abre sem sinal).
 *
 * registrarTela(nome, render, opcoes)
 *   nome      texto com letras minúsculas, números e hífen: é a rota (#nome e #nome/<id>).
 *             Registrar um nome que já existe troca a tela antiga pela nova (sai um aviso no console).
 *   render    function (id) -> texto HTML da tela. Recebe o que vem depois da barra (ou undefined).
 *             Tudo que vier de pessoa, arquivo ou produtor passa por esc() antes de entrar no HTML.
 *   opcoes    todas opcionais:
 *     depois  function (id): roda logo depois de o HTML entrar na página (ligar botões, criar mapa).
 *     nav     qual item do menu fica aceso. Padrão: o próprio nome. Ex.: 'aplicacao' acende 'aplicacoes'.
 *     modo    'piloto' liga a base do modo piloto em <body data-modo="piloto"> (no celular some o menu de baixo).
 *     css     caminho ou lista de caminhos de folhas de estilo da tela, a partir da pasta do app
 *             (ex.: 'css/os.css'). A folha entra na página na primeira vez que a tela abre.
 *     menu    { rotulo, icone, depoisDe, onde } põe o item no menu lateral.
 *             icone: nome de um ícone do nucleo (ic) ou um <svg> inteiro; depoisDe: rota do item que vem
 *             antes (sem isso vai para o fim); onde: 'lateral' (padrão) ou 'pe' (junto de Configurações).
 *
 * ir(rota)                 vai para a rota ('agenda', 'aplicacao/a123'). Se já está nela, redesenha.
 * mostra()                 redesenha a tela do endereço atual (use depois de salvar).
 * rotaAtual()              { nome, id, conhecida } do endereço atual.
 * telasRegistradas()       lista dos nomes registrados.
 * aplicarMedidas(raiz)     aplica data-larg="0..100" como largura em %, porque a CSP do app não aceita
 *                          o atributo style escrito no HTML. O roteador já chama na tela; chame em janelas (abrir).
 *
 * Em cada troca de tela o roteador fecha a janela aberta, desmonta os mapas (nucleo.mapas) e roda o que foi
 * deixado em nucleo.aoSair(). Rota desconhecida abre a tela Hoje. Erro no render vira um aviso na própria tela.
 *
 * Este arquivo não importa nenhuma tela: as telas importam o roteador, nunca o contrário (sem import circular).
 */
import { $, $$, esc, ic, limparMapas, fechar } from '../nucleo.js';

const PADRAO = 'hoje';
const TELAS = Object.create(null);
const folhas = new Set();

export function registrarTela(nome, render, opcoes) {
  if (!/^[a-z][a-z0-9-]*$/.test(String(nome))) throw new Error(`Nome de tela inválido: "${nome}". Use letras minúsculas, números e hífen.`);
  if (typeof render !== 'function') throw new Error(`A tela "${nome}" precisa de uma função que devolve o HTML.`);
  const o = opcoes || {};
  if (TELAS[nome]) console.warn(`Hersa: a tela "${nome}" foi registrada de novo; vale a última.`);
  TELAS[nome] = { nome, render, depois: o.depois || null, nav: o.nav || nome, modo: o.modo || '', css: [].concat(o.css || []) };
  if (o.menu) porNoMenu(nome, o.menu);
}

function porNoMenu(nome, m) {
  const pai = m.onde === 'pe' ? $('.lat-pe') : $('.lateral nav');
  if (!pai || !m.rotulo) return;
  const velho = $(`a[data-nav="${nome}"]`, pai); if (velho) velho.remove();
  const a = document.createElement('a');
  a.href = '#' + nome; a.dataset.nav = nome;
  a.innerHTML = `${/^\s*<svg[\s>]/.test(m.icone || '') ? m.icone : ic(m.icone || 'receita')}${esc(m.rotulo)}`;
  const antes = m.depoisDe && $(`a[data-nav="${m.depoisDe}"]`, pai);
  if (antes) antes.after(a); else if (m.onde === 'pe') pai.prepend(a); else pai.append(a);
}

function porFolha(caminho) {
  if (folhas.has(caminho)) return;
  folhas.add(caminho);
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = new URL('../' + caminho, import.meta.url).href;
  document.head.append(l);
}

export function aplicarMedidas(raiz) {
  $$('[data-larg]', raiz).forEach((el) => { el.style.width = `${Math.max(0, Math.min(100, +el.dataset.larg || 0))}%`; });
}

export function rotaAtual() {
  const [nome, id] = (location.hash.slice(1) || PADRAO).split('/');
  return { nome, id, conhecida: nome in TELAS };
}
export const telasRegistradas = () => Object.keys(TELAS);

export function mostra() {
  limparMapas(); fechar();
  const { nome, id, conhecida } = rotaAtual();
  const t = conhecida ? TELAS[nome] : TELAS[PADRAO], tela = $('#tela');
  if (!t) { tela.innerHTML = '<div class="vazio"><h2>Nenhuma tela registrada</h2><p>Rode node ferramentas/lista-sw.mjs para refazer a lista de telas.</p></div>'; return; }
  document.body.dataset.tela = conhecida ? nome : PADRAO;
  if (t.modo) document.body.dataset.modo = t.modo; else delete document.body.dataset.modo;
  const aceso = conhecida ? t.nav : nome;
  $$('.lateral a[data-nav], .baixo a[data-nav]').forEach((a) => a.classList.toggle('ativo', a.dataset.nav === aceso));
  t.css.forEach(porFolha);
  try { tela.innerHTML = t.render(id) || ''; } catch (e) { console.error(e); tela.innerHTML = `<div class="vazio"><h2>Algo deu errado nesta tela</h2><p>${esc(e.message)}</p><a class="bt" href="#hoje">Voltar ao Hoje</a></div>`; }
  aplicarMedidas(tela);
  if (t.depois) t.depois(id);
  tela.focus({ preventScroll: true }); window.scrollTo(0, 0);
}

export function ir(h) { if (location.hash === '#' + h) mostra(); else location.hash = h; }
