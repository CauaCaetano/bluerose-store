import { afiliado, vendedor, numero } from './conta.js?v=1';
const $ = (s) => document.querySelector(s), R = (x) => x.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), P = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
const el = (t, x, a = {}) => { const e = document.createElement(t); if (x != null) e.textContent = x; for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
const tabela = (ls) => { const t = el('table', null, { class: 'af-t' }), b = el('tbody'); for (const [a, v] of ls) { const l = el('tr'); l.append(el('th', a, { scope: 'row' }), el('td', v)); b.append(l); } t.append(b); return t; };
// lê os campos; o vazio só passa nos opcionais
function ler(f, nomes, opc) {
  const o = {}; let ruim = null;
  for (const n of nomes) { const c = f.elements[n], v = numero(c.value), vazio = !c.value.trim(), ok = vazio ? opc.includes(n) : Number.isFinite(v) && v >= 0 && v < 1e8; c.toggleAttribute('aria-invalid', false); if (!ok) { c.setAttribute('aria-invalid', 'true'); ruim ||= c; } o[n] = vazio ? 0 : v; }
  if (ruim) ruim.focus(); return ruim ? null : o;
}
const mostra = (d, ...x) => { d.replaceChildren(...x); d.hidden = false; d.focus({ preventScroll: true }); d.scrollIntoView({ block: 'nearest' }); };
const erro = (d, t) => { d.replaceChildren(el('p', t)); d.hidden = false; };
$('#af-f').addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target, d = $('#af-r'), o = ler(f, ['dir', 'ind', 'mais'], ['ind', 'mais']);
  if (!o) return erro(d, 'Escreva quanto você vende por mês, só com números.');
  if (!o.dir && !o.ind) return erro(d, 'Escreva quanto você vende por mês.');
  const r = afiliado({ ...o, cat: f.elements.cat.value }), melhor = Math.max(r.h24, r.d7), cai = r.antes - melhor;
  const t = r.melhor === 'igual' ? 'As duas janelas pagam igual para você' : r.melhor === 'h24' ? 'A janela de 24 horas paga mais para você' : 'A janela de 7 dias paga mais para você';
  mostra(d, el('h3', t), tabela([['Hoje, até 10 de janeiro', R(r.antes)], ['Com 24 horas', R(r.h24)], [`Com 7 dias, vendendo ${P(o.mais)} a mais`, R(r.d7)]]),
    el('p', cai > 0.005 ? `Escolhendo a melhor, você recebe até ${R(cai)} a menos por mês pelas mesmas vendas.` : 'Escolhendo a melhor, a sua comissão não cai.'),
    el('p', `A de 7 dias só ganha se trouxer mais de ${P(r.empate)} em vendas. Para compensar o resto, procure produtos com ganho extra pago pelo vendedor.`));
});
$('#av-f').addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target, d = $('#av-r'), o = ler(f, ['preco', 'custo', 'taxa', 'frete', 'imp', 'min'], ['imp', 'frete', 'min']);
  if (!o || !o.preco) return erro(d, 'Falta preencher o que está marcado, só com números.');
  if (o.taxa + o.imp >= 100) return erro(d, 'Confira a tarifa e o imposto. Eles são em porcentagem.');
  const r = vendedor(o), x = [];
  if (r.sobra < 0) x.push(el('h3', `Esta venda já dá prejuízo de ${R(-r.sobra)}`), el('p', 'Sem pagar nada ao afiliado. Reveja o preço ou o custo antes de criar a campanha.'));
  else if (!r.limite) x.push(el('h3', 'Não dá para pagar ganho extra'), el('p', `Hoje sobram ${R(r.sobra)} por venda, e você quer ficar com ${R(o.min)}.`));
  else x.push(el('h3', `Ofereça no máximo ${P(r.limite)}`), tabela([['Sobra hoje, sem afiliado', R(r.sobra)], ['Ganho extra no limite', R(o.preco * r.limite / 100)], ['Sobra para você', R(r.sobra - o.preco * r.limite / 100)]]), el('p', 'Acima disso, cada venda do afiliado deixa menos do que você precisa.'));
  x.push(el('p', 'Essa conta vale para um produto. O Auditor de Margem lê o relatório do Mercado Livre e mostra a sobra de todos.'), el('a', 'Conferir todos os meus anúncios', { class: 'btn btn-primary', href: '/auditor-margem/' }));
  mostra(d, ...x);
});
