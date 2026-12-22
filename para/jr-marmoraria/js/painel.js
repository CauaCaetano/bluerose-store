import { loja, servidor, el, reais, centavos, proposta, soFone } from './comum.js';
import { PECAS, PRECOS } from './exemplo.js';
const raiz = document.getElementById('painel'), K = 'painel:' + loja.loja;
const ORC = ['Novo', 'Medição marcada', 'Orçamento enviado', 'Fechado', 'Perdido'], COM = ['Aguardando Pix', 'Pago', 'Pronto', 'Entregue', 'Cancelado'];
const COR = { 'Aguardando Pix': 5, Pago: 6, Pronto: 7, Entregue: 3, Cancelado: 8 }, classe = s => 'st st' + (COR[s] ?? ORC.indexOf(s));
let chave = '', exemplo = false, pedidos = [], produtos = [], config = {}, aba = 'Pedidos', aberto = null, editando = null, filtro = 'Todos', aviso = '', relogio;
const vindo = new URLSearchParams(location.hash.slice(1)).get('acesso'); if (location.hash) history.replaceState(null, '', location.pathname);
const memoria = { ler() { try { return localStorage.getItem(K); } catch { return null; } }, por(v) { try { v ? localStorage.setItem(K, v) : localStorage.removeItem(K); } catch { /* sem memória: pede de novo na próxima */ } } };
const atras = h => new Date(Date.now() - h * 36e5).toISOString(), chama = (f, d) => servidor(f, { p_loja: loja.loja, p_chave: chave, ...d });
const quando = d => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }), legivel = t => soFone(t).replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');
function comecaExemplo() {
  exemplo = true; const o = (i, cidade, ambiente, peca, medidas, pedra, situacao, h) => ({ id: 'ex' + i, tipo: 'orcamento', nome: 'Exemplo ' + i, telefone: '', cidade, ambiente, peca, medidas, pedra, recado: '', situacao, anotacao: '', criado_em: atras(h) });
  produtos = PECAS.map(p => ({ ...p })); config = { mostrar_preco: true, precos: { ...PRECOS }, pix_chave: '', pix_nome: loja.nome, pix_cidade: '' };
  pedidos = [o(1, 'Ribeirão Preto', 'Cozinha', 'Bancada em L', 'A 2,50 m, B 1,60 m, prof. 0,60 m (cerca de 2,10 m²)', 'Granito', 'Novo', 1),
    { id: 'ex2', tipo: 'compra', numero: 12, nome: 'Exemplo 2', telefone: '', cidade: 'Sertãozinho', entrega: 'Retirar na loja', itens: [{ nome: 'Soleira para porta', qtd: 3, preco_centavos: 7500, unidade: 'unidade' }, { nome: 'Nicho para banheiro', qtd: 1, preco_centavos: 39000, unidade: 'unidade' }], total_centavos: 61500, recado: '', situacao: 'Aguardando Pix', anotacao: '', criado_em: atras(3) },
    o(3, 'Ribeirão Preto', 'Área gourmet', 'Bancada reta', '3,00 m x 0,70 m (cerca de 2,10 m²)', 'Granito', 'Medição marcada', 26), o(4, 'Cravinhos', 'Banheiro', 'Lavatório', '1,20 m x 0,55 m (cerca de 0,66 m²)', 'Quartzo', 'Orçamento enviado', 50)];
  aberto = 'ex1'; desenha();
}
function entrada(erro = '') {
  clearInterval(relogio); const campo = el('input', { type: 'password', name: 'acesso', autocomplete: 'current-password', maxlength: 100 });
  raiz.className = 'entrada larg'; raiz.replaceChildren(el('h1', {}, 'Área da loja'), el('p', { class: 'sub' }, 'Pedidos, peças à venda e preços ficam aqui.'), el('form', { onsubmit: e => { e.preventDefault(); entrar(campo.value.trim()); } }, el('label', {}, 'Código de acesso', campo), el('p', { class: 'erro', role: 'alert' }, erro), el('button', { class: 'bt cheio', type: 'submit' }, 'Entrar')), proposta && el('button', { class: 'bt linha', type: 'button', onclick: comecaExemplo }, 'Ver com dados de exemplo'));
}
function recebe(r) { ({ pedidos, produtos } = r); config = { precos: {}, ...r.config }; }
async function entrar(c) {
  chave = c; const r = await chama('sites_painel'); if (!r.ok) { if (r.erro === 'Acesso não confere.') memoria.por(null); chave = ''; return entrada(r.erro); }
  exemplo = false; memoria.por(c); recebe(r); aberto = pedidos[0]?.id ?? null; desenha();
  clearInterval(relogio); relogio = setInterval(() => { if (!document.hidden && aba === 'Pedidos' && !raiz.contains(document.activeElement?.closest('textarea,select'))) atualiza(); }, 60000);
}
async function atualiza(msg = '') { if (!exemplo) { const r = await chama('sites_painel'); if (r.ok) recebe(r); else msg = r.erro; } aviso = msg; desenha(); }
async function muda(p, situacao, anotacao) {
  if (situacao === 'Cancelado' && p.situacao !== 'Cancelado' && !confirm('Cancelar este pedido? As peças voltam para o estoque.')) return desenha();
  if (!exemplo) { const r = await chama('sites_pedido_mudar', { p_id: p.id, p_situacao: situacao, p_anotacao: anotacao }); if (!r.ok) { aviso = r.erro; return desenha(); } }
  p.situacao = situacao; p.anotacao = anotacao; aviso = 'Salvo.'; desenha();
}
const linha = ([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, b));
function detalhe(p) {
  if (!p) return null; const compra = p.tipo === 'compra', sit = el('select', { onchange: () => muda(p, sit.value, nota.value) }, (compra ? COM : ORC).map(s => el('option', { selected: s === p.situacao }, s))), nota = el('textarea', { rows: 3, maxlength: 600 }); nota.value = p.anotacao || '';
  const oi = compra ? `Olá, ${p.nome.split(' ')[0]}! Aqui é da ${loja.nome}, sobre o pedido ${p.numero} do site.` : `Olá, ${p.nome.split(' ')[0]}! Aqui é da ${loja.nome}. Recebi seu pedido de orçamento pelo site (${p.ambiente}, ${p.peca}).`;
  const dados = compra ? [...p.itens.map(i => [`${i.qtd}${i.unidade === 'metro' ? ' m' : 'x'}`, `${i.nome}, ${reais(i.preco_centavos * i.qtd)}`]), ['Total', reais(p.total_centavos)], ['Entrega', p.entrega]] : [['Ambiente', p.ambiente], ['Peça', p.peca], ['Medidas', p.medidas], ['Pedra', p.pedra]];
  return el('section', { class: 'detalhe', 'aria-label': 'Pedido aberto' }, el('h2', {}, p.nome), el('p', { class: 'chegou' }, `${compra ? `Compra ${p.numero}` : 'Orçamento'}, chegou em ${quando(p.criado_em)}`), el('dl', {}, [...dados, ['Cidade', p.cidade], ['WhatsApp', p.telefone ? legivel(p.telefone) : 'Exemplo'], ['Detalhes', p.recado]].filter(x => x[1]).map(linha)),
    compra && p.situacao === 'Aguardando Pix' && el('p', { class: 'aviso-ex' }, 'Confira o valor no extrato do banco antes de marcar como pago. Comprovante por foto não garante.'), el('label', {}, 'Situação', sit), el('label', {}, 'Anotação só sua', nota), el('button', { class: 'bt linha', type: 'button', onclick: () => muda(p, sit.value, nota.value) }, 'Salvar anotação'),
    p.telefone && el('a', { class: 'bt zap', target: '_blank', rel: 'noopener', href: `https://wa.me/55${soFone(p.telefone)}?text=${encodeURIComponent(oi)}` }, 'Chamar no WhatsApp'));
}
function abaPedidos() {
  const l = pedidos.filter(p => filtro === 'Todos' || p.situacao === filtro), sel = l.find(p => p.id === aberto) || l[0];
  if (!l.length) return el('p', { class: 'vazio' }, filtro === 'Todos' ? 'Nenhum pedido ainda. Orçamento e compra feitos no site aparecem aqui.' : `Nenhum pedido em "${filtro}".`);
  return el('div', { class: 'grade' }, el('ul', { class: 'lista' }, l.map(p => el('li', {}, el('button', { type: 'button', 'aria-current': p === sel ? 'true' : null, onclick: () => { aberto = p.id; aviso = ''; desenha(); if (innerWidth < 980) raiz.querySelector('.detalhe').scrollIntoView(); } }, el('b', {}, p.nome), el('span', {}, p.tipo === 'compra' ? `Compra, ${reais(p.total_centavos)}` : `${p.ambiente}, ${p.peca}`), el('span', {}, p.cidade), el('i', { class: classe(p.situacao) }, p.situacao))))), detalhe(sel));
}
/** Diminui a foto no aparelho do dono antes de mandar, para caber e abrir rápido. */
async function encolhe(arq) {
  const m = await createImageBitmap(arq), l = Math.min(m.width, m.height), c = document.createElement('canvas'); c.width = c.height = 560;
  c.getContext('2d').drawImage(m, (m.width - l) / 2, (m.height - l) / 2, l, l, 0, 0, 560, 560); for (const q of [.8, .6, .4]) { const u = c.toDataURL('image/jpeg', q); if (u.length < 250000) return u; } throw new Error('grande');
}
function formPeca(p) {
  let foto = p.foto || ''; const i = (n, r, v, x = {}) => { const c = el('input', { name: n, maxlength: 80, ...x }); c.value = v ?? ''; return el('label', {}, r, c); }, ver = el('img', { src: foto || null, alt: 'Foto da peça', hidden: !foto }), er = el('p', { class: 'erro', role: 'alert' });
  const uni = el('select', { name: 'unidade' }, [['unidade', 'Cada peça'], ['metro', 'Metro']].map(([v, t]) => el('option', { value: v, selected: p.unidade === v }, t)));
  return el('form', { class: 'detalhe form-p', novalidate: true, onsubmit: async e => {
    e.preventDefault(); const f = e.target.elements, preco = centavos(f.preco.value), est = f.estoque.value.trim(); if (f.nome.value.trim().length < 2) { er.textContent = 'Escreva o nome da peça.'; return f.nome.focus(); } if (!(preco >= 100)) { er.textContent = 'Confira o preço, como 75,00.'; return f.preco.focus(); } if (est && !/^\d{1,5}$/.test(est)) { er.textContent = 'O estoque é um número inteiro, ou vazio.'; return f.estoque.focus(); }
    const n = { id: p.id || '', nome: f.nome.value.trim(), medida: f.medida.value.trim(), preco_centavos: preco, unidade: uni.value, estoque: est === '' ? null : +est, foto };
    if (exemplo) { n.id ? Object.assign(produtos.find(x => x.id === n.id), n) : produtos.push({ ...n, id: 'n' + Date.now() }); editando = null; return atualiza('Peça salva (exemplo).'); }
    const r = await chama('sites_produto_salvar', { p_produto: n }); if (!r.ok) { er.textContent = r.erro; return; } editando = null; atualiza('Peça salva. Já está na loja.');
  } }, el('h2', {}, p.id ? 'Editar peça' : 'Nova peça'), i('nome', 'Nome', p.nome), i('medida', 'Medida e acabamento', p.medida, { maxlength: 120 }), el('div', { class: 'dois' }, i('preco', 'Preço em reais', p.preco_centavos ? (p.preco_centavos / 100).toFixed(2).replace('.', ',') : '', { inputmode: 'decimal' }), el('label', {}, 'Preço por', uni)), i('estoque', 'Estoque (vazio se é sob encomenda)', p.estoque, { inputmode: 'numeric', maxlength: 5 }),
    el('label', {}, 'Foto', el('input', { type: 'file', accept: 'image/*', onchange: async e => { try { foto = await encolhe(e.target.files[0]); ver.src = foto; ver.hidden = false; er.textContent = ''; } catch { er.textContent = 'Não consegui abrir essa foto. Tente outra.'; } } })), ver, er, el('button', { class: 'bt cheio', type: 'submit' }, 'Salvar peça'), el('button', { class: 'bt linha', type: 'button', onclick: () => { editando = null; desenha(); } }, 'Cancelar'),
    p.id && el('button', { class: 'bt linha', type: 'button', onclick: async () => { if (!confirm(`Tirar "${p.nome}" da loja?`)) return; if (exemplo) produtos = produtos.filter(x => x.id !== p.id); else { const r = await chama('sites_produto_tirar', { p_id: p.id }); if (!r.ok) { er.textContent = r.erro || 'Não deu para tirar.'; return; } } editando = null; atualiza('Peça tirada da loja.'); } }, 'Tirar da loja'));
}
const abaPecas = () => el('div', { class: 'grade' }, el('div', {}, !exemplo && !config.pix_chave && el('p', { class: 'aviso-ex' }, 'As peças só aparecem na loja depois que você puser a chave Pix, em Preços e Pix.'), produtos.length ? el('ul', { class: 'lista' }, produtos.map(p => el('li', {}, el('button', { type: 'button', class: 'linha-p', 'aria-current': editando === p ? 'true' : null, onclick: () => { editando = p; aviso = ''; desenha(); if (innerWidth < 980) raiz.querySelector('.form-p').scrollIntoView(); } }, p.foto ? el('img', { src: p.foto, alt: '' }) : el('span', { class: 'semimg' }, 'Sem foto'), el('b', {}, p.nome), el('span', {}, reais(p.preco_centavos)), el('span', { class: 'est' }, p.estoque == null ? 'Encomenda' : `${p.estoque} no estoque`))))) : el('p', { class: 'vazio' }, 'Nenhuma peça na loja. Comece pela que você mais vende.')),
  editando ? formPeca(editando) : el('div', { class: 'detalhe' }, el('p', {}, 'Toque em uma peça para mudar preço, estoque ou foto.'), el('button', { class: 'bt cheio', type: 'button', onclick: () => { editando = {}; aviso = ''; desenha(); } }, 'Pôr peça nova')));
function abaPrecos() {
  const NOMES = [['Granito', 'Granito, o m²'], ['Mármore', 'Mármore, o m²'], ['Quartzo', 'Quartzo, o m²'], ['Quartzito', 'Quartzito, o m²'], ['cuba', 'Recorte de cuba'], ['cooktop', 'Recorte de cooktop'], ['borda', 'Borda, o metro'], ['instalacao', 'Instalação']], campo = (n, v, x = {}) => { const c = el('input', { name: n, ...x }); c.value = v || ''; return c; }, er = el('p', { class: 'erro', role: 'alert' }), mostra = el('input', { type: 'checkbox', checked: !!config.mostrar_preco });
  return el('form', { class: 'grade', novalidate: true, onsubmit: async e => {
    e.preventDefault(); const f = e.target.elements, precos = {}; for (const [k, n] of NOMES) { const t = f['p-' + k].value.trim(), c = t ? centavos(t) : 0; if (c == null) { er.textContent = `Confira o preço: ${n}.`; return f['p-' + k].focus(); } precos[k] = c; }
    const n = { mostrar_preco: mostra.checked, precos, pix_chave: f.pix_chave.value.trim(), pix_nome: f.pix_nome.value.trim(), pix_cidade: f.pix_cidade.value.trim() }; if (n.pix_chave && (!n.pix_nome || !n.pix_cidade)) { er.textContent = 'Com a chave Pix, preencha o nome e a cidade de quem recebe.'; return f.pix_nome.focus(); }
    if (!exemplo) { const r = await chama('sites_config_salvar', { p_config: n }); if (!r.ok) { er.textContent = r.erro; return; } } config = n; aviso = 'Salvo.'; desenha();
  } }, el('div', { class: 'detalhe tabela-p' }, el('h2', {}, 'Preço da bancada'), el('p', { class: 'chegou' }, 'O site usa estes valores para mostrar uma faixa de preço no orçamento.'), NOMES.map(([k, n]) => el('label', {}, n, campo('p-' + k, config.precos?.[k] ? (config.precos[k] / 100).toFixed(2).replace('.', ',') : '', { inputmode: 'decimal', maxlength: 12 }))), el('label', { class: 'marca2' }, mostra, 'Mostrar a estimativa ao cliente')),
    el('div', { class: 'detalhe' }, el('h2', {}, 'Pix que recebe'), el('p', { class: 'chegou' }, 'O dinheiro cai direto na sua conta. Confira a chave duas vezes.'), el('label', {}, 'Chave Pix', campo('pix_chave', config.pix_chave, { maxlength: 77, autocomplete: 'off', placeholder: 'Celular: +5516900000000' })), el('label', {}, 'Nome de quem recebe', campo('pix_nome', config.pix_nome, { maxlength: 25 })), el('label', {}, 'Cidade', campo('pix_cidade', config.pix_cidade, { maxlength: 15 })), er, el('button', { class: 'bt cheio', type: 'submit' }, 'Salvar preços e Pix')));
}
function sair() { memoria.por(null); chave = ''; exemplo = false; pedidos = []; produtos = []; aba = 'Pedidos'; filtro = 'Todos'; editando = null; aviso = ''; entrada(); }
function desenha() {
  raiz.className = 'painel'; const sits = [...ORC, ...COM].filter(s => pedidos.some(p => p.situacao === s));
  raiz.replaceChildren(el('aside', { class: 'lado' }, el('div', { role: 'group', 'aria-label': 'Filtrar por situação' }, ['Todos', ...sits].map(s => el('button', { type: 'button', 'aria-pressed': String(aba === 'Pedidos' && filtro === s), onclick: () => { aba = 'Pedidos'; filtro = s; aviso = ''; desenha(); } }, s === 'Todos' ? 'Todos os pedidos' : s, el('b', {}, String(s === 'Todos' ? pedidos.length : pedidos.filter(p => p.situacao === s).length))))), el('button', { type: 'button', class: 'sair', onclick: sair }, 'Sair')),
    el('div', { class: 'dentro' }, el('div', { class: 'tit' }, el('div', {}, el('h1', {}, aba === 'Pedidos' ? 'Pedidos' : aba === 'Peças' ? 'Peças à venda' : 'Preços e Pix'), exemplo && el('p', { class: 'aviso-ex' }, 'Dados de exemplo, para mostrar como funciona. Pode mexer: nada fica salvo.')), !exemplo && el('button', { type: 'button', class: 'bt linha', onclick: () => atualiza() }, 'Atualizar')),
      el('div', { class: 'abas', role: 'group', 'aria-label': 'Partes do painel' }, ['Pedidos', 'Peças', 'Preços e Pix'].map(a => el('button', { type: 'button', 'aria-pressed': String(aba === a), onclick: () => { aba = a; aviso = ''; editando = null; desenha(); } }, a))), el('p', { class: 'aviso-p', role: 'status' }, aviso), aba === 'Pedidos' ? abaPedidos() : aba === 'Peças' ? abaPecas() : abaPrecos()));
}
const c = vindo || memoria.ler(); c ? entrar(c) : entrada();
