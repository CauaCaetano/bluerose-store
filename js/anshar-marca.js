// Topo das páginas por ramo: a pessoa marca o serviço dela ali mesmo. Guarda no mesmo caderno sem conta (só neste aparelho; nada é enviado).
import { lerNota } from '../demos/sistemas/anshar/js/caderno-regras.js?v=1';
import { porAlgarismo } from '../demos/sistemas/anshar/js/rapido-regras.js';
import { lembrar, daTempo } from './lembrete-ics.js?v=1';
const K = 'anshar-caderno', CABE = 20, f = document.getElementById('mk-f'), i = document.getElementById('mk-t'), diz = document.getElementById('mk-diz'), r = document.getElementById('mk-r'), dica = diz.textContent;
const brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const dia = (d) => { const h = hoje(); if (d === h) return 'hoje'; const [a, b, c] = d.split('-').map(Number), t = new Date(a, b - 1, c); return `${t.toLocaleDateString('pt-BR', { weekday: 'long' }).replace('-feira', '')}, ${d.slice(8)}/${d.slice(5, 7)}`; };
const ler = () => { try { const x = JSON.parse(localStorage.getItem(K) || '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };
const frase = (x) => (x.t === 'venda' ? `Entrou ${brl(x.valor)}` : x.t === 'gasto' ? `Saiu ${brl(x.valor)}: ${x.texto}` : x.t === 'deve' ? `${x.nome} deve ${brl(x.valor)}` : `${x.texto}: ${dia(x.dia)}${x.hora ? ` às ${x.hora}` : ''}`);
const el = (n, t, c) => { const e = document.createElement(n); if (t) e.textContent = t; if (c) e.className = c; return e; };
const fala1 = (t, mal) => { diz.textContent = t; diz.classList.toggle('mal', !!mal); };
i.addEventListener('input', () => { const x = lerNota(i.value, hoje()); fala1(x.erro != null ? (x.erro && i.value.length > 6 ? x.erro : dica) : frase(x), x.erro && i.value.length > 6); });
f.addEventListener('submit', (e) => { e.preventDefault(); const x = lerNota(i.value, hoje()); if (x.erro != null) { fala1(x.erro || 'Escreva o serviço, de quem é e o dia.', true); i.focus(); return; }
  const l = ler(); if (l.filter((y) => !y.ok).length >= CABE) { fala1(`Cabem ${CABE} anotações sem conta. Abra o caderno para apagar ou levar para o Anshar.`, true); r.replaceChildren(abre('Abrir o meu caderno')); r.hidden = false; return; }
  const n = { id: crypto.randomUUID(), em: Date.now(), ...x }; let ok = true; try { localStorage.setItem(K, JSON.stringify([...l, n])); } catch { ok = false; }
  i.value = ''; fala1(dica); const d = el('div'); if (n.t === 'serv' && daTempo(n)) { const b = el('button', 'Me lembrar no celular', 'btn btn-ghost'); b.type = 'button'; b.addEventListener('click', () => lembrar(n)); d.append(b); }
  if (ok) d.append(abre(l.length ? `Ver as ${l.length + 1} anotações` : 'Ver o meu caderno'));
  r.replaceChildren(el('p', ok ? `Marcado. ${frase(n)}.` : 'Este navegador não deixa guardar anotações. Tente fora da janela anônima.'), d); r.hidden = false; window.dispatchEvent(new CustomEvent('caderno-anotou', { detail: l.length + 1 })); });
function abre(t) { const a = el('a', t, 'btn btn-ghost'); a.href = 'anshar-caderno'; return a; }
const Escuta = window.SpeechRecognition || window.webkitSpeechRecognition, fala = document.getElementById('mk-fala'); let ouvindo = null;
if (Escuta) { fala.hidden = false; fala.addEventListener('click', () => { if (ouvindo) { ouvindo.stop(); return; } const s = new Escuta(); s.lang = 'pt-BR'; s.interimResults = true; const solta = () => { ouvindo = null; fala.textContent = 'Falar'; };
  s.onresult = (e) => { i.value = porAlgarismo([...e.results].map((x) => x[0].transcript).join(' ').trim()); i.dispatchEvent(new Event('input')); }; s.onerror = (e) => { solta(); if (e.error !== 'aborted') fala1(e.error === 'not-allowed' ? 'Libere o microfone no navegador para falar.' : 'Não deu para ouvir. Fale de novo ou escreva.', true); }; s.onend = solta; ouvindo = s; fala.textContent = 'Ouvindo'; try { s.start(); } catch { solta(); } }); }
