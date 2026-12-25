// Hersa · gestão de pulverização com drone: início do app. As telas ficam em telas/*.js e se registram no roteador
// (telas/roteador.js explica como pôr uma tela nova). Este arquivo só liga a casca, o menu, a instalação e o começo.
import './nuvem-hersa.js'; // primeiro: define window.hersaFila antes de qualquer lacre
import './reaplicacao.js'; // liga as respostas do portal (aceite, contestação, aviso de vizinho) à OS
import * as N from './nucleo.js';
import { $, $$, esc, abrir, fechar, cab, confirmar, toast, salvar } from './nucleo.js';
import { ir, mostra } from './telas/roteador.js';
import './telas/indice.js';
import './tabela-cel.js';
import { registrarServidor } from './lacre.js';
import { registrarServidorMes } from './relatorios.js';
import { climaRealNaDemo } from './demo-clima.js';

const db = () => N.db;

// ---------------------------------------------------------------- casca e menu
window.hersaIr = ir;
window.addEventListener('hashchange', mostra);
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-letra]')) N.trocarLetra();
  if (e.target.closest('[data-mais]')) { e.preventDefault(); document.body.classList.toggle('menu-aberto'); return; }
  if (document.body.classList.contains('menu-aberto') && (e.target.closest('.lateral a') || !e.target.closest('.lateral'))) document.body.classList.remove('menu-aberto');
});
window.veltriaAoVivo = () => { N.recarregar(); mostra(); };

// ---------------------------------------------------------------- início
// o app abre sem sinal por causa do sw.js; ele só funciona em https e, para testar, no próprio computador
const podeSw = () => 'serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname));
async function iniciar() {
  N.aplicarLetra();
  if (window.veltriaConta) document.body.classList.add('na-conta');
  const r = $('#recomecar'); if (r) r.addEventListener('click', () => confirmar('Recomeçar a demonstração?', 'Os dados de exemplo voltam ao começo neste aparelho.', 'Recomeçar', () => { localStorage.removeItem(N.CHAVE); location.replace(location.pathname + '?novo=1#hoje'); }));
  // exemplo: lacra as aplicações concluídas na primeira abertura (o lacre precisa do SHA-256 do navegador)
  let mudou = false;
  try {
    const pend = db().aplicacoes.filter((a) => a.lacrar && !a.lacre);
    for (const a of pend) { await N.lacrar(a); delete a.lacrar; mudou = true; }
    // lacres das versões antigas passam para o retrato compacto (sem guardar o trajeto duas vezes)
    for (const a of db().aplicacoes.filter((x) => x.lacre && (!x.lacre.v || x.lacre.v < 2))) if (await N.migrarLacre(a)) mudou = true;
  } catch (e) { console.error(e); }
  if (mudou) salvar();
  // fila de envio (nuvem-hersa.js): faixa "esperando sinal", resposta do servidor para cada lacre e reenvio do que ficou só no aparelho
  const fila = window.hersaFila;
  if (fila) {
    try {
      fila.montarFaixa();
      fila.ao('lacre', (r) => { if (r && r.lacreTipo === 'mapa_mes') { if (registrarServidorMes(N.db, r)) { salvar(); if (document.body.dataset.tela === 'mapa') mostra(); } return; } const a = N.aplicacao(r.ref); if (a && registrarServidor(a, { ...r.servidor, hash: r.hash })) { salvar(); if (document.body.dataset.tela === 'aplicacao') mostra(); } });
      Promise.resolve(N.reenviarLacres()).catch((e) => console.warn('Hersa: lacres pendentes não voltaram para a fila.', e));
    } catch (e) { console.warn('Hersa: a fila de envio não ligou.', e); }
  }
  { const b = $('#demo-emp'); if (b && db().empresa && db().empresa.nome) b.textContent = db().empresa.nome; } // faixa da demonstração: o nome salvo
  if (!location.hash) history.replaceState(null, '', '#hoje');
  mostra();
  // demonstração: as equipes de exemplo em campo ganham o clima real do ponto de cada talhão (sem sinal, fica o exemplo)
  // redesenha só as telas que mostram o clima das equipes, e nunca no meio de um formulário (apagaria o que a pessoa digitou)
  climaRealNaDemo().then((m) => {
    if (!m || !['campo', 'hoje', 'aplicacao', 'aplicacoes'].includes(document.body.dataset.tela)) return;
    if (document.querySelector('#tela :is(input, select, textarea):focus, #tela dialog[open], #tela form.editando')) return;
    mostra();
  }).catch((e) => console.warn('Hersa: clima real da demonstração', e));
  window.addEventListener('online', () => { if (document.body.dataset.tela === 'piloto') mostra(); });
  window.addEventListener('offline', () => { if (document.body.dataset.tela === 'piloto') mostra(); });
  if (document.readyState === 'complete') ligarSw(); else addEventListener('load', ligarSw, { once: true });
}
// "An unknown error occurred when fetching the script": o Chrome dá esse erro quando o pedido do sw.js não completa
// (sem sinal, página recarregando no meio do registro, ou o servidor fechou a conexão). Por isso: registra só depois do
// load, só com sinal, e quem já tem o sw.js ativo só confere se há versão nova (com sinal). updateViaCache 'none':
// o navegador não usa a cópia HTTP do sw.js (o GitHub Pages guarda por 10 minutos), então a versão nova do cache entra logo.
// versão nova baixada e esperando: o app não troca sozinho no meio do trabalho; mostra uma faixa e o usuário decide
function faixaNovaVersao(reg) {
  if (!reg || !reg.waiting || !navigator.serviceWorker.controller || $('#faixa-versao')) return;
  const f = document.createElement('div'); f.id = 'faixa-versao'; f.setAttribute('role', 'status');
  f.innerHTML = '<span>Nova versão do Hersa.</span><button type="button" class="bt bt-verde">Recarregar</button>';
  f.querySelector('button').addEventListener('click', () => {
    let recarregou = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!recarregou) { recarregou = true; location.reload(); } });
    reg.waiting.postMessage({ tipo: 'SKIP_WAITING' });
  });
  document.body.appendChild(f);
}
function vigiarVersao(reg) {
  if (!reg) return;
  faixaNovaVersao(reg);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing; if (!w) return;
    w.addEventListener('statechange', () => { if (w.state === 'installed') faixaNovaVersao(reg); });
  });
}
async function ligarSw() {
  if (!podeSw()) return;
  try {
    const atual = await navigator.serviceWorker.getRegistration();
    if (atual && (atual.active || atual.installing || atual.waiting)) { vigiarVersao(atual); if (navigator.onLine) atual.update().catch(() => {}); return; }
    if (!navigator.onLine) return;
    vigiarVersao(await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }));
  } catch (e) { console.warn('Hersa: o modo sem sinal não ligou agora; tenta de novo na próxima abertura.', e && e.message); }
}

// ---------------------------------------------------------------- instalar o app (ícone na tela, abre sem a barra do navegador)
let pedidoInst = null;
const instalado = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const marcaInstalar = () => $$('[data-instalar]').forEach((b) => { b.hidden = instalado(); });
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedidoInst = e; });
addEventListener('appinstalled', () => { pedidoInst = null; toast('Hersa instalado. Abra pelo ícone na tela.'); marcaInstalar(); });
function instalar() {
  if (instalado()) { toast('O Hersa já está instalado neste aparelho.'); return; }
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), android = /Android/i.test(ua);
  const passos = ios ? [['Abra no Safari', 'O iPhone só instala pelo Safari.'], ['Toque em Compartilhar', 'O quadrado com a seta para cima, na barra de baixo.'], ['Adicionar à Tela de Início', 'Role a lista, toque nessa opção e depois em Adicionar.']]
    : android ? [['Abra no Chrome', 'Use o Chrome do celular.'], ['Toque nos três pontinhos', 'No canto de cima, à direita.'], ['Instalar app', 'Ou “Adicionar à tela inicial”. Confirme em Instalar.']]
    : [['Abra no Chrome ou no Edge', 'No computador do escritório.'], ['Clique no ícone de instalar', 'No fim da barra de endereço (um monitor com uma seta).'], ['Instalar', 'O Hersa abre na própria janela, com ícone na área de trabalho.']];
  abrir(`${cab('Instalar o Hersa', 'Vira um aplicativo com ícone e abre sem a barra do navegador. No campo, o piloto abre mesmo com o sinal fraco.')}
    ${pedidoInst ? '<button type="button" class="bt bt-verde inst-ja" data-inst-ja>Instalar agora</button><p class="dica">Ou pelo passo a passo:</p>' : ''}
    <ol class="inst-passos">${passos.map(([t, d]) => `<li><b>${esc(t)}</b><br><span>${esc(d)}</span></li>`).join('')}</ol>
    <p class="dica">Instale no computador do escritório e no celular de cada piloto. Na conta, todos veem os mesmos dados.</p><div class="j-acoes"><button type="button" class="bt" data-fechar>Fechar</button></div>`, (j) => {
    const b = $('[data-inst-ja]', j); if (b) b.addEventListener('click', async () => { const p = pedidoInst; pedidoInst = null; fechar(); if (p) { p.prompt(); try { await p.userChoice; } catch (e) { /* ignora */ } } marcaInstalar(); });
  });
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-instalar]')) { e.preventDefault(); instalar(); } });
marcaInstalar();
if (/[?&]instalar\b/.test(location.search)) setTimeout(instalar, 600);

iniciar();
