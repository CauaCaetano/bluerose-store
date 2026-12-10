// Quíron · começo do app: entra na conta (ou abre a demonstração), monta a barra lateral e leva cada tela pelo endereço (#/inicio, #/agenda...).
import { esc, $, ico, toast, dataBR, brl, iso } from './util.js?v=1';
import { S, tem, NOME_PLANO, carregar, rpc, falha, erroAmigavel } from './dados.js?v=1';
import { formAgendamento, formPet, formTutor, abrirWhats, refazer } from './forms.js?v=1';
import { alertas } from './alertas.js?v=1';
import inicio from './t-inicio.js?v=1';
import agenda from './t-agenda.js?v=1';
import pets from './t-pets.js?v=1';
import clientes from './t-clientes.js?v=1';
import banho from './t-banho.js?v=1';
import pdv from './t-pdv.js?v=1';
import financeiro from './t-financeiro.js?v=1';
import dre from './t-dre.js?v=1';
import config from './t-config.js?v=1';

const ROTAS = {
  inicio: ['Início', 'casa', inicio], agenda: ['Agenda', 'agenda', agenda], pets: ['Pets', 'pata', pets], clientes: ['Clientes', 'pessoas', clientes],
  banho: ['Banho e Tosa', 'tesoura', banho, 'banho'], pdv: ['PDV', 'carrinho', pdv], financeiro: ['Financeiro', 'moedas', financeiro], dre: ['DRE', 'grafico', dre], config: ['Configurações', 'engrenagem', config],
};
let atual = null, argAtual = null;
const raiz = () => $('#raiz');

// ---------------------------------------------------------------- entrada
async function entrar() {
  const p = new URLSearchParams(location.search);
  if (p.get('conta')) return entrarConta();
  const { criarDemo } = await import('./demo.js?v=1');
  const plano = ['banho', 'clinica', 'completo'].includes(p.get('plano')) ? p.get('plano') : 'completo';
  S.sb = criarDemo(plano); S.demo = true; S.espaco = 'demo-espaco'; S.espacoNome = 'Clínica Vet Amora'; S.plano = plano; S.usuario = { nome: 'Mariana Costa', email: 'demo@exemplo.invalid' };
  await carregar();
}
async function entrarConta() {
  let info = null; try { info = JSON.parse(sessionStorage.getItem('veltria-conta') || 'null'); } catch (e) { info = null; }
  const volta = () => { location.replace('../../../app/quiron/'); };
  if (!info || info.app !== 'quiron' || !window.supabase || !window.NEXO_NUVEM) return volta();
  const c = window.NEXO_NUVEM;
  S.sb = window.supabase.createClient(c.url, c.chave, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'nexo-sessao' } });
  const { data } = await S.sb.auth.getSession(); if (!data?.session) return volta();
  S.espaco = info.espaco; S.espacoNome = info.empresa || 'Minha clínica'; S.info = info;
  const nome = data.session.user.user_metadata?.full_name || data.session.user.user_metadata?.name || (data.session.user.email || '').split('@')[0];
  S.usuario = { nome, email: data.session.user.email };
  S.plano = (await rpc('quiron_plano', { p_espaco: S.espaco })) || 'completo';
  await rpc('quiron_iniciar', { p_espaco: S.espaco }); await carregar();
  if (S.plano === 'clinica' || S.plano === 'banho' || S.plano === 'completo') document.title = `Quíron · ${S.espacoNome}`;
}

// ---------------------------------------------------------------- estrutura
const MENU = [['inicio', 'Início'], ['agenda', 'Agenda'], ['pets', 'Pets'], ['clientes', 'Clientes'], ['banho', 'Banho e Tosa'], ['pdv', 'PDV'], ['financeiro', 'Financeiro'], ['dre', 'DRE'], ['config', 'Configurações']];
function montar() {
  const ini = (S.usuario?.nome || '?').trim().slice(0, 1).toUpperCase();
  const dias = S.info?.ate && S.info.plano === 'teste' ? Math.max(0, Math.ceil((new Date(S.info.ate + 'T23:59:59') - new Date()) / 864e5)) : null;
  raiz().innerHTML = `${S.demo ? `<div class="faixa-demo"><span>Demonstração: os dados são de exemplo e ficam só neste navegador.</span><a href="../../../quiron.html">Ver planos e testar grátis</a>${['banho', 'clinica', 'completo'].map((p) => `<a href="?plano=${p}">${S.plano === p ? '• ' : ''}Plano ${esc(NOME_PLANO[p])}</a>`).join('')}</div>` : ''}
  <div class="app"><aside class="lado" id="lado" aria-label="Menu principal"><div class="lado-logo"><img src="logo-branco.png" alt="Quíron" width="128" height="128"></div>
    <nav>${MENU.map(([id, nome]) => { const r = ROTAS[id]; const trava = r[3] && !tem(r[3]); return `<a href="#/${id}" data-rota="${id}">${ico(r[1])}<span>${esc(nome)}</span>${trava ? ico('cadeado', 'cad') : ''}</a>`; }).join('')}</nav>
    <div class="lado-rodape">Plano ${esc(NOME_PLANO[S.plano] || '')}${dias != null ? ` · teste: ${dias} ${dias === 1 ? 'dia' : 'dias'}` : ''}<br><a href="#/config?aba=plano">Plano e cobrança</a></div></aside>
  <div class="princ"><header class="topo"><button class="menu-bt" data-menu aria-label="Abrir menu">${ico('menu')}</button>
    <div class="empresa" title="${esc(S.cfg.nome || S.espacoNome)}">${ico('loja')}<span>${esc(S.cfg.nome || S.espacoNome)}</span></div>
    <div class="busca"><label class="so-leitor" for="busca-g">Buscar pet ou tutor</label>${ico('busca')}<input id="busca-g" type="search" placeholder="Buscar pet ou tutor…" autocomplete="off"><div class="busca-res" id="busca-res" hidden></div></div>
    <div class="topo-dir"><button class="sino" data-sino aria-label="Avisos">${ico('sino')}<i id="sino-n" hidden></i></button><div class="usuario"><span class="avatar">${esc(ini)}</span><span>${esc(S.usuario?.nome || '')}<small>${esc(S.usuario?.email || '')}</small></span><button class="bt bt-peq" data-sair>${ico('sair')} Sair</button></div></div></header>
  <main id="tela" tabindex="-1"></main></div></div><div id="toasts" aria-live="polite"></div>`;
}

// ---------------------------------------------------------------- rotas
function lerHash() { const h = location.hash.replace(/^#\/?/, ''); const [caminho, qs] = h.split('?'); const [id, arg] = caminho.split('/'); return { id: ROTAS[id] ? id : 'inicio', arg: arg || null, q: new URLSearchParams(qs || '') }; }
function desenhar(manter = false) {
  const { id, arg, q } = lerHash(); const r = ROTAS[id]; const tela = r[2]; atual = tela; argAtual = { arg, q };
  document.body.classList.remove('menu-aberto'); const main = $('#tela');
  document.querySelectorAll('[data-rota]').forEach((a) => (a.dataset.rota === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const trava = r[3] && !tem(r[3]);
  const y = manter ? window.scrollY : 0;
  main.innerHTML = trava ? semPlano(r[0], r[3]) : tela.render(argAtual);
  if (!trava) tela.depois?.(main, argAtual);
  document.title = `${r[0]} · Quíron`; if (!manter) { window.scrollTo(0, 0); main.focus({ preventScroll: true }); } else window.scrollTo(0, y);
  const n = alertas().length; const b = $('#sino-n'); if (b) { b.hidden = !n; b.textContent = n; }
}
const semPlano = (nome, area) => `<div class="cab"><div><h1>${esc(nome)}</h1><p>Esta parte não está no seu plano atual (${esc(NOME_PLANO[S.plano])}).</p></div></div><div class="card"><p>${area === 'banho' ? 'Banho e tosa, pacotes e assinaturas fazem parte dos planos <b>Banho e Loja</b> e <b>Completo</b>.' : 'O prontuário e as receitas fazem parte dos planos <b>Clínica</b> e <b>Completo</b>.'} Tudo o que você já cadastrou continua guardado e você pode exportar a qualquer momento.</p><p><a class="bt bt-pri" href="#/config?aba=plano">Ver planos</a></p></div>`;
export const irPara = (h) => { if (location.hash === h) desenhar(true); else location.hash = h; };

// ---------------------------------------------------------------- eventos
function ligar() {
  window.addEventListener('hashchange', () => desenhar());
  document.addEventListener('quiron:render', () => desenhar(true));
  const main = $('#tela');
  main.addEventListener('click', (e) => {
    const alvo = e.target.closest('[data-ir],[data-agendar],[data-novo-pet],[data-novo-tutor],[data-whats],[data-acao]'); if (!alvo) return;
    if (alvo.dataset.ir) { e.preventDefault(); irPara(alvo.dataset.ir); return; }
    if (alvo.dataset.agendar !== undefined) { formAgendamento({ petId: alvo.dataset.pet || null, area: alvo.dataset.agendar || undefined }); return; }
    if (alvo.dataset.novoPet !== undefined) { formPet(null, { tutorId: alvo.dataset.tutor }); return; }
    if (alvo.dataset.novoTutor !== undefined) { formTutor(null); return; }
    if (alvo.dataset.whats) { const d = alvo.dataset; abrirWhats(d.whats, d.tutor, d.pet, d.ag, { data: d.data, hora: d.hora, servico: d.servico, vacina: d.vacina }); return; }
    if (alvo.dataset.acao) atual?.clique?.(alvo.dataset.acao, alvo, e, argAtual);
  });
  main.addEventListener('change', (e) => atual?.muda?.(e.target, e, argAtual));
  main.addEventListener('input', (e) => atual?.digita?.(e.target, e, argAtual));
  main.addEventListener('submit', (e) => { e.preventDefault(); atual?.envia?.(e.target, e, argAtual); });
  main.addEventListener('keydown', (e) => atual?.tecla?.(e, argAtual));
  const lado = $('#lado');
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-menu]')) document.body.classList.toggle('menu-aberto');
    else if (document.body.classList.contains('menu-aberto') && !e.target.closest('#lado')) document.body.classList.remove('menu-aberto');
    if (e.target.closest('[data-sino]')) { const a = alertas(); toast(a.length ? a.map((x) => `${x.n} ${x.txt}`).join(' · ') : 'Nenhum aviso agora.'); }
    if (e.target.closest('[data-sair]')) sair();
    if (!e.target.closest('.busca')) $('#busca-res').hidden = true;
  });
  lado.addEventListener('click', (e) => { if (e.target.closest('a')) document.body.classList.remove('menu-aberto'); });
  const bi = $('#busca-g'), br = $('#busca-res');
  bi.addEventListener('input', () => {
    const t = bi.value.trim().toLowerCase(); if (t.length < 2) { br.hidden = true; return; }
    const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); const q = norm(t);
    const ps = S.D.pets.filter((p) => norm(p.nome).includes(q) || norm(S.D.tutores.find((x) => x.id === p.tutor_id)?.nome).includes(q)).slice(0, 6);
    const ts = S.D.tutores.filter((x) => norm(x.nome).includes(q) || norm(x.telefone).includes(q)).slice(0, 4);
    br.innerHTML = [...ps.map((p) => `<a data-ir="#/pets/${esc(p.id)}" tabindex="0">${ico('pata')}<span><b>${esc(p.nome)}</b> <small>${esc(S.D.tutores.find((x) => x.id === p.tutor_id)?.nome || '')}</small></span></a>`), ...ts.map((x) => `<a data-ir="#/clientes/${esc(x.id)}" tabindex="0">${ico('pessoas')}<span><b>${esc(x.nome)}</b> <small>tutor</small></span></a>`)].join('') || '<div class="vazio">Nada encontrado.</div>';
    br.hidden = false;
  });
  br.addEventListener('click', (e) => { const a = e.target.closest('[data-ir]'); if (a) { irPara(a.dataset.ir); br.hidden = true; bi.value = ''; } });
  br.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.click?.(); });
}
async function sair() {
  try { await S.sb.auth.signOut(); } catch (e) { /* segue */ }
  sessionStorage.removeItem('veltria-conta'); location.replace(S.demo ? '../../../quiron.html' : '../../../app/quiron/');
}

(async function iniciar() {
  try {
    await entrar(); montar(); ligar();
    if (!location.hash) history.replaceState(null, '', '#/inicio'); desenhar();
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch (e) {
    raiz().innerHTML = `<div style="max-width:520px;margin:60px auto;padding:0 20px"><h1>Não foi possível abrir</h1><p>${esc(erroAmigavel(e))}</p><p><a class="bt bt-pri" href="">Tentar de novo</a></p></div>`;
  }
})();

