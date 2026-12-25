// Página /anshar-certificado: a pessoa faz o certificado dela sem conta. Tudo fica neste aparelho; nada é enviado. A folha é a mesma do sistema.
import { certificadoHTML, PRAGAS, METODOS } from '../demos/sistemas/anshar/js/certificado-folha.js';
import { lembrar, daTempo } from './lembrete-ics.js?v=1';
const K = 'anshar-certificado', CABE = 3, $ = (s, r = document) => r.querySelector(s), f = $('#ct-f'), prods = $('#ct-prods'), folha = $('#ct-folha'), diz = $('#ct-diz'), fim = $('#ct-fim');
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const mais = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ler = () => { try { const x = JSON.parse(localStorage.getItem(K) || '{}'); return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; } catch { return {}; } };
const guarda = (x) => { try { localStorage.setItem(K, JSON.stringify(x)); } catch { /* navegador sem armazenamento: a folha sai do mesmo jeito */ } };
const EMP = ['empresa', 'documento', 'telefone', 'endereco_empresa', 'razao_social', 'licenca', 'licenca_validade', 'licenca_ambiental', 'licenca_ambiental_validade', 'resp_tecnico', 'resp_registro', 'aplicador'], PR = ['nome', 'ativo', 'grupo', 'registro', 'diluicao', 'qtd'];
const lista = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
let atual = null; // o certificado que está na tela
function linha(x = {}) {
  const n = $('#ct-prod').content.firstElementChild.cloneNode(true); for (const k of PR) $(`[data-p=${k}]`, n).value = x[k] || '';
  // produto já usado antes: escreveu o nome, o resto vem junto
  $('[data-p=nome]', n).addEventListener('change', (e) => { const g = lista(ler().produtos).find((y) => String(y.nome).toLowerCase() === e.target.value.trim().toLowerCase()); if (g) for (const k of PR.slice(1, 5)) { const i = $(`[data-p=${k}]`, n); if (!i.value) i.value = g[k] || ''; } });
  $('[data-tira]', n).addEventListener('click', () => { n.remove(); botoes(); }); prods.append(n); botoes(); return n;
}
function botoes() { const t = prods.children.length; $('#ct-mais').hidden = t >= 5; for (const b of prods.querySelectorAll('[data-tira]')) b.hidden = t < 2; }
function abre() {
  const g = ler(), e = g.empresa || {}; for (const k of EMP) if (e[k] && !f[k].value) f[k].value = e[k];
  if (e.empresa) $('#ct-emp').open = false;
  f.numero.value = String((Number(g.ultimo) || 0) + 1).padStart(4, '0'); f.feito_em.value = hoje();
  $('#ct-lista').replaceChildren(...lista(g.produtos).map((x) => { const o = document.createElement('option'); o.value = x.nome; return o; }));
  $('#ct-limpa').hidden = !Object.keys(g).length;
}
$('#ct-pragas').append(...PRAGAS.map((p) => { const l = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span'); i.type = 'checkbox'; i.name = 'praga'; i.value = p; s.textContent = p; l.append(i, s); return l; }));
f.metodo.append(...METODOS.map((m) => new Option(m, m)));
linha(); abre();
$('#ct-mais').addEventListener('click', () => $('[data-p=nome]', linha()).focus());
const fala = (t, mal) => { diz.textContent = t; diz.classList.toggle('mal', !!mal); };
f.addEventListener('submit', (ev) => {
  ev.preventDefault(); const v = (k) => f[k].value.trim(), pragas = [...f.querySelectorAll('[name=praga]:checked')].map((x) => x.value).concat(v('outra').split(',').map((x) => x.trim()).filter(Boolean));
  const falta = (campo, t) => { fala(t, true); const d = campo.closest('details'); if (d) d.open = true; campo.focus(); };
  if (!v('empresa')) return falta(f.empresa, 'Escreva o nome da sua empresa.');
  if (!v('cliente')) return falta(f.cliente, 'Escreva o nome do cliente.');
  if (!v('feito_em')) return falta(f.feito_em, 'Escolha o dia da aplicação.');
  if (!pragas.length) return falta(f.querySelector('[name=praga]'), 'Marque pelo menos uma praga.');
  const produtos = [...prods.children].map((n) => Object.fromEntries(PR.map((k) => [k, $(`[data-p=${k}]`, n).value.trim()]))).filter((x) => x.nome);
  if (!produtos.length) return falta($('[data-p=nome]', prods), 'Escreva o produto que foi aplicado.');
  const g = ler(), gar = Number(v('garantia_dias')) || 0, ret = Number(v('retorno_dias')) || 0, dia = v('feito_em'), empresa = Object.fromEntries(EMP.map((k) => [k, v(k)]));
  const o = { ...empresa, numero: v('numero') || '0001', feito_em: dia, cliente: v('cliente'), endereco: v('endereco'), metodo: v('metodo'), ambientes: v('ambientes').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20).map((nome) => ({ nome })),
    pragas, produtos, reentrada: v('reentrada'), garantia_dias: gar, garantia_ate: gar ? mais(dia, gar) : null, retorno: ret ? mais(dia, ret) : null };
  atual = { id: atual?.id || crypto.randomUUID(), o };
  const vistos = new Set(); // o que não mudou continua do mesmo dono; o que foi escrito agora ainda não tem dono
  const dono = (n, v) => { const d = v && (v.dono || g.dono); return d && Object.keys(n).every((k) => k === 'qtd' || (n[k] || '') === (v[k] || '')) ? { ...n, dono: d } : n; }, velho = (x) => (x.dono || !g.dono ? x : { ...x, dono: g.dono });
  const clientes = [{ id: atual.id, nome: o.cliente, endereco: o.endereco, retorno: o.retorno, pragas }, ...lista(g.clientes).filter((x) => x.id !== atual.id).map(velho)].slice(0, 10);
  guarda({ ...g, dono: undefined, em: Date.now(), clientes, empresa: dono(empresa, g.empresa), produtos: [...produtos.map((x) => dono(x, lista(g.produtos).find((y) => String(y.nome).toLowerCase() === x.nome.toLowerCase()))), ...lista(g.produtos).map(velho)].filter((x) => { const k = String(x.nome).toLowerCase(); if (vistos.has(k)) return false; vistos.add(k); return true; }).slice(0, 30).map(({ qtd, ...x }) => x) });
  folha.innerHTML = certificadoHTML(o); // tudo passa por esc() dentro da folha
  for (const t of folha.querySelectorAll('table')) { const c = [...t.querySelectorAll('tbody tr')].map((r) => [...r.children]); for (let i = t.querySelectorAll('thead th').length - 1; i > 0; i--) if (c.every((r) => !r[i]?.textContent.trim())) { t.querySelectorAll('thead th')[i].remove(); c.forEach((r) => r[i]?.remove()); } } // coluna toda vazia não aparece
  const branco = [['endereço do cliente', o.endereco], ['CNPJ', o.documento], ['telefone da empresa', o.telefone], ['endereço da empresa', o.endereco_empresa], ['licença sanitária', o.licenca && o.licenca_validade], ['licença ambiental', o.licenca_ambiental && o.licenca_ambiental_validade], ['tempo sem entrar no local', o.reentrada], ['responsável técnico', o.resp_tecnico], ['registro do produto', produtos.every((x) => x.registro)], ['grupo químico', produtos.every((x) => x.grupo)], ['princípio ativo', produtos.every((x) => x.ativo)]].filter(([, x]) => !x).map(([t]) => t);
  $('#ct-branco').textContent = branco.length ? `Ficou em branco: ${branco.join(', ')}. A Anvisa pede quase todos esses dados. Confira antes de entregar.` : 'Confira os dados antes de entregar.';
  $('#ct-lembra').hidden = !(o.retorno && daTempo({ dia: o.retorno, hora: '' })); fala(''); $('#ct-limpa').hidden = false; fim.hidden = false; $('#ct-cheio').hidden = true; fim.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  window.dispatchEvent(new CustomEvent('certificado-fez'));
});
$('#ct-imprime').addEventListener('click', () => {
  const g = ler(), feitos = Array.isArray(g.feitos) ? g.feitos : [];
  if (!feitos.includes(atual.id)) { if (feitos.length >= CABE) { $('#ct-cheio').hidden = false; $('#ct-cheio').focus(); return; } guarda({ ...g, feitos: [...feitos, atual.id], ultimo: Math.max(Number(g.ultimo) || 0, Number(String(atual.o.numero).replace(/\D/g, '')) || 0) }); }
  const t = document.title; document.title = `Certificado ${atual.o.numero} ${atual.o.cliente}`.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 90); window.print(); document.title = t; window.dispatchEvent(new CustomEvent('certificado-imprimiu'));
});
$('#ct-lembra').addEventListener('click', () => lembrar({ id: atual.id, texto: `Retorno: ${atual.o.cliente} (${atual.o.pragas.join(', ').toLowerCase()})`, dia: atual.o.retorno, hora: '' }));
$('#ct-outro').addEventListener('click', () => { atual = null; for (const k of ['cliente', 'endereco', 'ambientes', 'outra']) f[k].value = ''; for (const x of f.querySelectorAll('[name=praga]')) x.checked = false; prods.replaceChildren(); linha(); fim.hidden = true; folha.replaceChildren(); abre(); f.cliente.focus(); });
// apagar os dados não devolve os certificados já usados
$('#ct-limpa').addEventListener('click', () => { const { feitos, ultimo } = ler(); guarda({ feitos, ultimo }); try { localStorage.removeItem('anshar-cartaz'); } catch { /* segue */ } f.reset(); prods.replaceChildren(); linha(); atual = null; fim.hidden = true; folha.replaceChildren(); $('#ct-emp').open = true; abre(); $('#ct-limpa').hidden = true; fala('Apagado deste aparelho.'); });
