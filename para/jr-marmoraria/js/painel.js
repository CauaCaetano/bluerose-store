import { loja, servidor, el, guarda } from './comum.js';
const raiz = document.getElementById('painel'), SITUACOES = ['Novo', 'Medição marcada', 'Orçamento enviado', 'Fechado', 'Perdido'];
const classe = s => 'st st' + SITUACOES.indexOf(s), K = 'painel:' + loja.loja;
let chave = '', exemplo = false, pedidos = [], aberto = null, filtro = 'Todos', aviso = '', relogio;

const vindo = new URLSearchParams(location.hash.slice(1)).get('acesso');
if (location.hash) history.replaceState(null, '', location.pathname);
const memoria = { ler() { try { return localStorage.getItem(K); } catch { return null; } }, por(v) { try { v ? localStorage.setItem(K, v) : localStorage.removeItem(K); } catch { /* sem memória: pede de novo na próxima */ } } };

const atras = h => new Date(Date.now() - h * 36e5).toISOString();
const EXEMPLOS = [
  ['Exemplo 1', 'Ribeirão Preto', 'Cozinha', 'Bancada em L', 'A 2,50 m, B 1,60 m, prof. 0,60 m (cerca de 2,10 m²)', 'Granito', 'O móvel chega na semana que vem.', 'Novo', 1],
  ['Exemplo 2', 'Sertãozinho', 'Banheiro', 'Lavatório', '1,20 m x 0,55 m (cerca de 0,66 m²)', 'Mármore', '', 'Medição marcada', 20],
  ['Exemplo 3', 'Ribeirão Preto', 'Área gourmet', 'Bancada reta', '3,00 m x 0,70 m (cerca de 2,10 m²)', 'Granito', 'Tem churrasqueira ao lado.', 'Orçamento enviado', 49],
  ['Exemplo 4', 'Cravinhos', 'Ilha', 'Ilha ou mesa', '1,80 m x 0,90 m (cerca de 1,62 m²)', 'Quartzo', '', 'Fechado', 98]
].map(([nome, cidade, ambiente, peca, medidas, pedra, recado, situacao, h], i) => ({ id: 'ex' + i, nome, telefone: '', cidade, ambiente, peca, medidas, pedra, recado, situacao, anotacao: '', criado_em: atras(h) }));

const quando = d => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const comDdd = t => t.length <= 11 ? '55' + t : t;
const legivel = t => { const x = t.length > 11 ? t.slice(2) : t; return x.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3'); };

function entrada(erro = '') {
  clearInterval(relogio);
  const campo = el('input', { type: 'password', name: 'acesso', autocomplete: 'current-password', maxlength: 100, required: true });
  raiz.className = 'entrada larg';
  raiz.replaceChildren(el('h1', {}, 'Área da loja'), el('p', { class: 'sub' }, 'Aqui ficam os pedidos de orçamento que chegam pelo site.'),
    el('form', { onsubmit: e => { e.preventDefault(); entrar(campo.value.trim()); } }, el('label', {}, 'Código de acesso', campo), el('p', { class: 'erro', role: 'alert' }, erro), el('button', { class: 'bt cheio', type: 'submit' }, 'Entrar')),
    el('button', { class: 'bt linha', type: 'button', onclick: () => { exemplo = true; pedidos = EXEMPLOS; aberto = pedidos[0].id; desenha(); } }, 'Ver com pedidos de exemplo'));
}
async function entrar(c) {
  const r = await servidor('sites_pedidos_listar', { p_loja: loja.loja, p_chave: c });
  if (!r.ok) { if (r.erro === 'Acesso não confere.') memoria.por(null); return entrada(r.erro); }
  chave = c; exemplo = false; memoria.por(c); pedidos = r.pedidos; aberto = pedidos[0]?.id ?? null; desenha();
  clearInterval(relogio); relogio = setInterval(() => { if (!document.hidden && !raiz.contains(document.activeElement?.closest('textarea,select'))) atualiza(); }, 60000);
}
async function atualiza() { if (exemplo) return; const r = await servidor('sites_pedidos_listar', { p_loja: loja.loja, p_chave: chave }); aviso = r.ok ? '' : r.erro; if (r.ok) pedidos = r.pedidos; desenha(); }
async function muda(p, situacao, anotacao) {
  if (!exemplo) { const r = await servidor('sites_pedido_mudar', { p_loja: loja.loja, p_chave: chave, p_id: p.id, p_situacao: situacao, p_anotacao: anotacao }); if (!r.ok) { aviso = r.erro; return desenha(); } }
  p.situacao = situacao; p.anotacao = anotacao; aviso = 'Salvo.'; desenha();
}
function sair() { memoria.por(null); chave = ''; exemplo = false; pedidos = []; filtro = 'Todos'; aviso = ''; entrada(); }

function detalhe(p) {
  if (!p) return el('section', { class: 'detalhe' }, el('p', {}, 'Escolha um pedido para ver aqui.'));
  const sit = el('select', { onchange: () => muda(p, sit.value, nota.value) }, SITUACOES.map(s => el('option', { selected: s === p.situacao }, s)));
  const nota = el('textarea', { rows: 3, maxlength: 600 }); nota.value = p.anotacao || '';
  const oi = `Olá, ${p.nome.split(' ')[0]}! Aqui é da ${loja.nome}. Recebi seu pedido de orçamento pelo site (${p.ambiente}, ${p.peca}).`;
  return el('section', { class: 'detalhe', 'aria-label': 'Pedido aberto' }, el('h2', {}, p.nome), el('p', { class: 'chegou' }, 'Chegou em ' + quando(p.criado_em)),
    el('dl', {}, [['Ambiente', p.ambiente], ['Peça', p.peca], ['Medidas', p.medidas], ['Pedra', p.pedra], ['Cidade', p.cidade], ['WhatsApp', p.telefone ? legivel(p.telefone) : 'Exemplo'], ['Recado', p.recado]].filter(x => x[1]).map(([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, b)))),
    el('label', {}, 'Situação', sit), el('label', {}, 'Anotação só sua', nota), el('button', { class: 'bt linha', type: 'button', onclick: () => muda(p, sit.value, nota.value) }, 'Salvar anotação'),
    p.telefone ? el('a', { class: 'bt zap', target: '_blank', rel: 'noopener', href: `https://wa.me/${comDdd(p.telefone)}?text=${encodeURIComponent(oi)}` }, 'Chamar no WhatsApp') : el('p', { class: 'chegou' }, 'No pedido de verdade, aqui aparece o botão que chama o cliente no WhatsApp.'));
}
function desenha() {
  raiz.className = 'painel'; const lista = pedidos.filter(p => filtro === 'Todos' || p.situacao === filtro), sel = lista.find(p => p.id === aberto) || lista[0];
  raiz.replaceChildren(
    el('aside', { class: 'lado' }, el('div', { role: 'group', 'aria-label': 'Filtrar por situação' }, ['Todos', ...SITUACOES].map(s => el('button', { type: 'button', 'aria-pressed': String(filtro === s), onclick: () => { filtro = s; aviso = ''; desenha(); } }, s, el('b', {}, String(s === 'Todos' ? pedidos.length : pedidos.filter(p => p.situacao === s).length))))), el('button', { type: 'button', class: 'sair', onclick: sair }, 'Sair')),
    el('div', { class: 'dentro' }, el('div', { class: 'tit' }, el('div', {}, el('h1', {}, 'Pedidos de orçamento'), el('p', { class: 'sub' }, exemplo ? 'Pedidos de exemplo, para mostrar como funciona. Nenhum é de cliente real.' : 'Tudo o que chegou pelo site.')), !exemplo && el('button', { type: 'button', class: 'bt linha', onclick: atualiza }, 'Atualizar')),
      el('p', { class: 'aviso-p', role: 'status' }, aviso),
      lista.length ? el('div', { class: 'grade' }, el('ul', { class: 'lista' }, lista.map(p => el('li', {}, el('button', { type: 'button', 'aria-current': p === sel ? 'true' : null, onclick: () => { aberto = p.id; aviso = ''; desenha(); if (innerWidth < 900) raiz.querySelector('.detalhe').scrollIntoView(); } }, el('b', {}, p.nome), el('span', {}, `${p.ambiente}, ${p.peca}`), el('span', {}, p.cidade), el('i', { class: classe(p.situacao) }, p.situacao))))), detalhe(sel))
        : el('p', { class: 'vazio' }, filtro === 'Todos' ? 'Nenhum pedido ainda. Quando alguém pedir orçamento pelo site, ele aparece aqui.' : `Nenhum pedido em "${filtro}".`)));
}
const c = vindo || memoria.ler(); c ? entrar(c) : entrada();
