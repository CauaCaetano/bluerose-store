// Cartaz de aviso de dedetização (RDC 622/2022, art. 20). A folha é a mesma do Anshar. Tudo fica neste aparelho.
import { cartazHTML, faltaCartaz } from '/demos/sistemas/anshar/js/cartaz-folha.js';
const $ = (s) => document.querySelector(s), f = $('#cz-form'), prods = $('#cz-prods'), K = 'anshar-cartaz', EMP = ['empresa', 'telefone', 'licenca', 'licenca_validade', 'licenca_ambiental', 'licenca_ambiental_validade', 'resp_tecnico', 'resp_registro'];
const ler = (k) => { try { const x = JSON.parse(localStorage.getItem(k) || '{}'); return x && typeof x === 'object' ? x : {}; } catch { return {}; } };
const lista = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
// dados de quem está com a conta aberta no Anshar (marcados com "dono") não passam para esta página, que é aberta a todos
const g = ler(K), ct = ler('anshar-certificado'), doCert = g.limpo || ct.dono || ct.empresa?.dono ? {} : ct.empresa || {}, e = { ...doCert, ...(g.empresa || {}) };
const limpa = $('#cz-limpa'); limpa.hidden = !EMP.some((k) => e[k]);
for (const k of EMP) if (typeof e[k] === 'string') f.elements[k].value = e[k];
f.elements.dia.value = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
$('#cz-mais').addEventListener('click', () => {
  const n = prods.children.length, d = prods.firstElementChild.cloneNode(true); d.querySelectorAll('input').forEach((i, k) => { i.value = ''; i.name = 'pg'[k] + n; i.removeAttribute('aria-invalid'); });
  prods.append(d); d.querySelector('input').focus(); if (n >= 3) $('#cz-mais').hidden = true;
});
f.addEventListener('submit', (ev) => {
  ev.preventDefault(); const v = (k) => f.elements[k].value.trim(), o = Object.fromEntries(EMP.map((k) => [k, v(k)]));
  Object.assign(o, { dia: v('dia'), hora: v('hora'), volta: v('volta'), ambientes: lista(v('ambientes')), pragas: lista(v('pragas')), produtos: [...prods.children].map((_, i) => ({ nome: v('p' + i), grupo: v('g' + i) })).filter((x) => x.nome) });
  try { localStorage.setItem(K, JSON.stringify({ empresa: Object.fromEntries(EMP.map((k) => [k, o[k]])) })); } catch { /* sem armazenamento: o cartaz sai do mesmo jeito */ }
  limpa.hidden = !EMP.some((k) => o[k]);
  $('#cz-folha').innerHTML = cartazHTML(o); // tudo passa por esc() dentro da folha
  const falta = faltaCartaz(o); $('#cz-diz').textContent = falta.length ? `Falta ${falta.join(', ')}. A Anvisa pede tudo isso no cartaz.` : 'Está com tudo o que o art. 20 pede. Confira os dados e imprima.';
  const dia = o.dia ? o.dia.split('-').reverse().join('/') : '__/__/____';
  $('#cz-msg').value = `Aviso aos moradores: no dia ${dia}${o.hora ? `, a partir das ${o.hora}` : ''}, haverá controle de pragas${o.ambientes.length ? ` nestas áreas: ${o.ambientes.join(', ')}` : ' nas áreas comuns'}.${o.empresa ? ` O serviço é da ${o.empresa}.` : ''}\n\nNesse dia, não entre nas áreas tratadas e mantenha crianças e animais longe delas. ${o.volta ? `Pode voltar: ${o.volta}.` : 'A empresa avisa quando puder voltar.'} O cartaz no local traz o produto usado.\n\nTem alergia ou problema respiratório? Avise a portaria antes.${o.telefone ? ` Dúvidas: ${o.telefone}.` : ''}`;
  const fim = $('#cz-fim'); fim.hidden = false; const t = $('#cz-msg'); t.style.height = t.scrollHeight + 4 + 'px'; fim.scrollIntoView({ block: 'start' });
});
limpa.addEventListener('click', () => { try { localStorage.setItem(K, '{"limpo":1}'); } catch { /* nada guardado */ } f.reset(); for (const k of EMP) f.elements[k].value = ''; $('#cz-folha').replaceChildren(); $('#cz-msg').value = ''; $('#cz-fim').hidden = true; limpa.hidden = true; f.elements.empresa.focus(); });
$('#cz-imp').addEventListener('click', () => { const t = document.title; document.title = `Cartaz de dedetização ${f.elements.dia.value}`; window.print(); document.title = t; });
$('#cz-copia').addEventListener('click', async (ev) => { const b = ev.currentTarget, t = $('#cz-msg'); try { await navigator.clipboard.writeText(t.value); b.textContent = 'Copiado'; } catch { t.focus(); t.select(); b.textContent = 'Selecionado: agora copie'; } });
