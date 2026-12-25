// Certificado de limpeza de caixa d'água. A folha é a mesma do Anshar. Tudo fica neste aparelho.
import { caixaHTML, faltaCaixa, litrosNoFundo, doseMl, maisMeses, PASSOS } from '/demos/sistemas/anshar/js/caixa-folha.js';
import { lembrar, daTempo } from '/js/lembrete-ics.js?v=1';
const $ = (s) => document.querySelector(s), f = $('#cx-form'), dc = $('#cx-dc'), cxs = $('#cx-caixas'), K = 'caixa-dagua', v = (k) => f.elements[k].value.trim();
const EMP = ['empresa', 'documento', 'telefone', 'endereco_empresa', 'executor', 'licenca', 'licenca_validade', 'resp_tecnico', 'resp_registro', 'produto', 'registro'];
const ler = () => { try { const x = JSON.parse(localStorage.getItem(K) || '{}'); return x && typeof x === 'object' ? x : {}; } catch { return {}; } };
const num = (t) => Number(String(t).replace(',', '.')) || 0, br = (x, c = 0) => x.toLocaleString('pt-BR', { maximumFractionDigits: c });
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
let atual = null;
$('#cx-passos').append(...PASSOS.map((p) => { const l = document.createElement('label'), i = document.createElement('input'); i.type = 'checkbox'; i.name = 'passo'; i.value = p; l.append(i, p); return l; }));
const g = ler(); for (const k of EMP) if (typeof g[k] === 'string') f.elements[k].value = g[k];
f.elements.numero.value = String((Number(g.ultimo) || 0) + 1).padStart(4, '0'); f.elements.dia.value = hoje(); $('#cx-limpa').hidden = !g.empresa;
function dose() {
  const e = dc.elements, forma = e.forma.value; for (const l of dc.querySelectorAll('[data-f]')) l.hidden = l.dataset.f !== forma;
  const L = litrosNoFundo({ forma, largura: num(e.largura.value), comprimento: num(e.comprimento.value), diametro: num(e.diametro.value) }), c = num(e.cloro.value), ml = doseMl(L, c), d = $('#cx-dose');
  if (!L) { d.textContent = 'Escreva a medida do fundo.'; return; }
  if (L > 5000) { d.textContent = 'A medida parece grande demais. Escreva em metros, como 1,20.'; return; }
  if (c < 1 || c > 15) { d.textContent = 'Confira o cloro no rótulo. A água sanitária tem de 2% a 2,5%.'; return; }
  d.textContent = `Com 10 cm de água ficam ${br(L)} litros no fundo. Ponha ${ml >= 1000 ? `${br(ml / 1000, 2)} litros` : `${br(Math.max(1, Math.round(ml)))} ml`} do produto.`;
}
dc.addEventListener('input', dose); dc.addEventListener('submit', (e) => { e.preventDefault(); dose(); });
$('#cx-mais').addEventListener('click', () => { const n = cxs.children.length, d = cxs.firstElementChild.cloneNode(true); d.querySelectorAll('input,select').forEach((i, k) => { i.value = ''; i.name = 'clme'[k] + n; }); cxs.append(d); d.querySelector('input').focus(); if (n >= 5) $('#cx-mais').hidden = true; });
f.addEventListener('submit', (ev) => {
  ev.preventDefault(); const o = Object.fromEntries([...EMP, 'numero', 'cliente', 'cliente_doc', 'endereco', 'dia', 'inicio', 'fim', 'ativo', 'concentracao', 'contato', 'temperatura', 'cloro', 'obs'].map((k) => [k, v(k)]));
  o.caixas = [...cxs.children].map((_, i) => ({ nome: v('c' + i), litros: num(v('l' + i).replace(/[.\s]/g, '')), material: v('m' + i), estado: v('e' + i) })).filter((x) => x.nome || x.litros);
  o.passos = [...f.querySelectorAll('[name=passo]:checked')].map((x) => x.value); const m = Math.min(12, Math.max(1, Math.round(num(v('meses'))) || 6)); o.proxima = o.dia ? maisMeses(o.dia, m) : '';
  atual = o; try { localStorage.setItem(K, JSON.stringify({ ...Object.fromEntries(EMP.map((k) => [k, o[k]])), ultimo: ler().ultimo || 0 })); } catch { /* sem armazenamento: o certificado sai do mesmo jeito */ }
  $('#cx-folha').innerHTML = caixaHTML(o); // tudo passa por esc() dentro da folha
  const falta = faltaCaixa(o); $('#cx-diz').textContent = falta.length ? `Falta ${falta.join(', ')}. Complete antes de entregar.` : 'Está completo. Confira os dados e assine depois de imprimir.';
  $('#cx-limpa').hidden = false; $('#cx-lembra').hidden = !(o.proxima && daTempo({ dia: o.proxima, hora: '' })); const x = $('#cx-fim'); x.hidden = false; x.scrollIntoView({ block: 'start' });
});
$('#cx-imp').addEventListener('click', () => {
  try { const x = ler(); localStorage.setItem(K, JSON.stringify({ ...x, ultimo: Math.max(Number(x.ultimo) || 0, Number(String(atual.numero).replace(/\D/g, '')) || 0) })); } catch { /* segue */ }
  const t = document.title; document.title = `Certificado ${atual.numero} ${atual.cliente}`.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 90); window.print(); document.title = t;
});
$('#cx-lembra').addEventListener('click', () => lembrar({ id: crypto.randomUUID(), texto: `Limpar a caixa d'água: ${atual.cliente}`, dia: atual.proxima, hora: '' }));
$('#cx-limpa').addEventListener('click', () => { try { localStorage.removeItem(K); } catch { /* nada guardado */ } f.reset(); for (const k of EMP) f.elements[k].value = ''; f.elements.dia.value = hoje(); f.elements.numero.value = '0001'; $('#cx-folha').replaceChildren(); $('#cx-fim').hidden = true; $('#cx-limpa').hidden = true; atual = null; f.elements.cliente.focus(); });
