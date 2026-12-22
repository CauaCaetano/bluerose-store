import { loja, servidor, el, guarda, reais, proposta, soFone, foneOk } from './comum.js';
import { pixCodigo, qr } from './pix.js';
import { PECAS } from './exemplo.js';
const grade = document.getElementById('pecas'), carro = document.getElementById('carro'), atalho = document.getElementById('atalho'), K = 'carro:' + loja.loja;
let pecas = [], exemplo = false, erro = '', ocupado = false, dados = { entrega: 'Retirar na loja' };
let itens = {}; try { itens = JSON.parse(guarda.ler(K) || '{}') || {}; } catch { itens = {}; }
const un = p => p.unidade === 'metro' ? ' o metro' : '', maximo = p => Math.min(p.estoque ?? 200, 200);
const lista = () => pecas.filter(p => itens[p.id] > 0), total = () => lista().reduce((s, p) => s + p.preco_centavos * itens[p.id], 0);
function por(p, q) { q = Math.max(0, Math.min(maximo(p), q)); q ? itens[p.id] = q : delete itens[p.id]; guarda.por(K, JSON.stringify(itens)); erro = ''; tudo(); }
function vitrine() {
  grade.replaceChildren(...pecas.map(p => el('article', { class: 'peca' }, p.foto ? el('img', { src: p.foto, alt: p.nome, loading: 'lazy', width: 512, height: 512 }) : el('div', { class: 'semimg' }, 'Sem foto'),
    el('div', {}, el('h2', {}, p.nome), el('p', {}, p.medida), el('p', { class: 'preco' }, el('b', {}, reais(p.preco_centavos)), un(p)), el('p', { class: 'est' }, p.estoque == null ? 'Feita sob encomenda' : p.estoque === 1 ? 'Última peça' : `${p.estoque} em estoque`),
      el('button', { type: 'button', class: 'bt cheio', disabled: (itens[p.id] || 0) >= maximo(p), onclick: () => por(p, (itens[p.id] || 0) + 1) }, itens[p.id] ? `No carrinho: ${itens[p.id]}. Pôr mais` : 'Pôr no carrinho')))));
}
const entrada = (nome, rotulo, extra = {}) => { const i = el('input', { name: nome, maxlength: 80, ...extra, oninput: e => { dados[nome] = e.target.value; } }); i.value = dados[nome] || ''; return el('label', {}, rotulo, i); };
function carrinho() {
  const l = lista(); atalho.hidden = !l.length; atalho.textContent = `Ver carrinho, ${reais(total())}`;
  if (!l.length) return carro.replaceChildren(el('h2', {}, 'Seu carrinho'), el('p', {}, 'Ainda vazio. Escolha uma peça para começar.'));
  carro.replaceChildren(el('h2', {}, 'Seu carrinho'), el('ul', { class: 'itens' }, l.map(p => el('li', {}, el('span', {}, el('b', {}, p.nome), el('br'), reais(p.preco_centavos * itens[p.id])),
    el('span', { class: 'qtd' }, el('button', { type: 'button', 'aria-label': 'Tirar um: ' + p.nome, onclick: () => por(p, itens[p.id] - 1) }, '-'), el('b', {}, String(itens[p.id]) + (p.unidade === 'metro' ? ' m' : '')), el('button', { type: 'button', 'aria-label': 'Pôr mais um: ' + p.nome, disabled: itens[p.id] >= maximo(p), onclick: () => por(p, itens[p.id] + 1) }, '+'))))),
    el('p', { class: 'total' }, 'Total', el('b', {}, reais(total()))),
    el('form', { novalidate: true, onsubmit: fecha }, el('div', { class: 'escolha', role: 'radiogroup', 'aria-label': 'Como receber' }, ['Retirar na loja', 'Combinar entrega'].map(t => el('label', {}, el('input', { type: 'radio', name: 'entrega', value: t, checked: dados.entrega === t, onchange: () => { dados.entrega = t; } }), t))),
      entrada('nome', 'Seu nome', { autocomplete: 'name' }), entrada('telefone', 'WhatsApp com DDD', { type: 'tel', autocomplete: 'tel-national', maxlength: 16 }), entrada('cidade', 'Cidade', { autocomplete: 'address-level2', maxlength: 60 }),
      el('p', { class: 'erro', role: 'alert' }, erro), el('button', { class: 'bt cheio', type: 'submit', disabled: ocupado }, ocupado ? 'Fechando...' : 'Fechar pedido e pagar com Pix'),
      el('p', { class: 'miudo' }, 'O valor é o das peças. A entrega, se houver, a loja combina com você. Pedra natural varia de cor e veio. Em compra pela internet, você pode desistir em até 7 dias depois de receber.')));
}
const tudo = () => { const f = document.activeElement?.getAttribute('aria-label'); vitrine(); carrinho(); if (f) [...document.querySelectorAll('[aria-label]')].find(e => e.getAttribute('aria-label') === f)?.focus(); };
async function fecha(e) {
  e.preventDefault(); if (ocupado) return;
  erro = (dados.nome || '').trim().length < 2 ? 'Escreva seu nome.' : !foneOk(dados.telefone || '') ? 'Confira o WhatsApp: DDD e número.' : '';
  if (erro) { carrinho(); return carro.querySelector(erro.startsWith('Escreva') ? '[name=nome]' : '[name=telefone]').focus(); }
  if (exemplo) return pago({ numero: 0, total_centavos: total(), pix: null });
  ocupado = true; carrinho();
  const r = await servidor('sites_compra_criar', { p_loja: loja.loja, p_cliente: { ...dados, telefone: soFone(dados.telefone) }, p_itens: lista().map(p => ({ id: p.id, qtd: itens[p.id] })) });
  ocupado = false; if (!r.ok) { erro = r.erro; return carrinho(); }
  pago(r);
}
function pago(r) {
  const cod = r.pix ? pixCodigo(r.pix, r.total_centavos, 'PEDIDO' + r.numero) : 'DEMONSTRACAO SEM VALOR', av = el('p', { role: 'status' });
  itens = {}; guarda.por(K, null); vitrine(); atalho.hidden = true;
  const texto = `Olá! Fiz o pedido ${r.numero} no site da ${loja.nome}, no valor de ${reais(r.total_centavos)}, e paguei no Pix.`;
  carro.replaceChildren(el('h2', { tabindex: '-1' }, r.pix ? `Pedido ${r.numero} feito` : 'É assim que o cliente paga'), el('p', { class: 'total' }, 'Pague com Pix', el('b', {}, reais(r.total_centavos))), qr(cod),
    r.pix ? el('div', { class: 'cod' }, el('textarea', { readonly: true, rows: 3, 'aria-label': 'Código Pix copia e cola' }, cod), el('button', { class: 'bt cheio', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(cod); av.textContent = 'Código copiado. Cole no aplicativo do banco.'; } catch { carro.querySelector('textarea').select(); av.textContent = 'Copie o código selecionado.'; } } }, 'Copiar código Pix'), av) : el('p', {}, 'Demonstração: nenhum pedido foi feito e este código não cobra nada. No site da loja, aqui entra o Pix dela, já com o valor.'),
    el('p', {}, r.pix ? 'A loja confere o pagamento e avisa você no WhatsApp.' : 'O pedido aparece no painel do dono, que confere o pagamento e avisa o cliente.'),
    r.pix ? el('a', { class: 'bt zap', target: '_blank', rel: 'noopener', href: `https://wa.me/${loja.zap}?text=${encodeURIComponent(texto)}` }, 'Já paguei, avisar a loja') : el('a', { class: 'bt linha', href: '../painel/' }, 'Ver o painel do dono'));
  carro.querySelector('h2').focus();
}
const v = await servidor('sites_vitrine', { p_loja: loja.loja });
pecas = v.ok && v.vende ? v.produtos : [];
if (!pecas.length && proposta) { exemplo = true; pecas = PECAS; document.getElementById('aviso-ex').hidden = false; }
if (!pecas.length) { grade.replaceChildren(el('p', {}, v.ok ? 'Nenhuma peça à venda agora. Para bancada sob medida, peça um orçamento.' : v.erro)); carro.hidden = true; } else tudo();
