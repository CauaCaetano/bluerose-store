// Anshar · caderno sem conta: a pessoa anota venda, gasto, fiado e serviço com os dados dela. Tudo fica neste aparelho (localStorage); nada é enviado.
import { lerNota, somar, linhasLista, planilha } from '../demos/sistemas/anshar/js/caderno-regras.js?v=1';
import { porAlgarismo } from '../demos/sistemas/anshar/js/rapido-regras.js';
import { lembrar, daTempo } from './lembrete-ics.js?v=1';
const K = 'anshar-caderno', $ = (s) => document.querySelector(s), brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }), data = (d) => d.split('-').reverse().slice(0, 2).join('/');
const el = (n, txt, cl) => { const e = document.createElement(n); if (txt != null) e.textContent = txt; if (cl) e.className = cl; return e; };
const novo = () => crypto.randomUUID();
const ler = () => { try { const x = JSON.parse(localStorage.getItem(K) || '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };
const CABE = 20; let l = ler(), guarda = true, volta = null; // o caderno é para experimentar; o que já foi levado para o Anshar não conta
const cheio = () => l.filter((x) => !x.ok).length >= CABE;
const grava = () => { try { localStorage.setItem(K, JSON.stringify(l)); guarda = true; } catch { guarda = false; } };
const f = $('#cd-f'), i = $('#cd-t'), diz = $('#cd-diz'), av = $('#cd-av'), dica = diz.textContent;
const quando = (x) => (x.dia === hoje() ? 'hoje' : data(x.dia)) + (x.hora ? ` às ${x.hora}` : '');
const frase = (x) => (x.t === 'venda' ? `Entrou ${brl(x.valor)}` : x.t === 'gasto' ? `Saiu ${brl(x.valor)}: ${x.texto}` : x.t === 'deve' ? `${x.nome} deve ${brl(x.valor)}${x.vence ? `, vence ${data(x.vence)}` : ''}` : `Serviço: ${x.texto}, ${quando(x)}`);
const bt = (txt, faz, cl = 'btn btn-ghost') => { const b = el('button', txt, cl); b.type = 'button'; b.addEventListener('click', faz); return b; };
const avisa = (txt, desfaz) => { av.replaceChildren(el('span', txt)); volta = desfaz ? l : null; if (desfaz) av.append(bt('Desfazer', () => { l = volta; grava(); av.replaceChildren(); pinta(); i.focus(); })); };
const troca = (n, txt) => { const antes = l; l = n; grava(); pinta(); avisa(txt, true); volta = antes; };
const cobrar = (x) => { const n = String(x.telefone || '').replace(/\D/g, ''); window.open(`https://wa.me/${n.length === 10 || n.length === 11 ? '55' + n : n.length > 11 ? n : ''}?text=${encodeURIComponent(`Oi, ${x.nome.split(' ')[0]}, tudo bem? Passando para lembrar do valor de ${brl(x.valor)} que ficou em aberto. Consegue acertar esta semana?`)}`, '_blank', 'noopener'); };
const linha = (nome, sub, lado, mal, botoes) => { const li = el('li'), s = el('span'); s.append(el('b', nome), el('small', sub, mal ? 'mal' : '')); li.append(s); if (lado) li.append(el('strong', lado)); const d = el('div'); d.append(...botoes); li.append(d); return li; };
const bloco = (tit, itens) => { const s = el('section', null, 'cd-b'), u = el('ul'); s.append(el('h2', tit)); u.append(...itens); s.append(u); return s; };
function pinta() {
  const h = hoje(), c = somar(l, h), r = $('#cd-r'); r.replaceChildren(); $('#cd-fim').hidden = !l.length; $('#cd-ex').hidden = !!l.length; const us = l.filter((x) => !x.ok).length; $('#cd-cabe').textContent = us ? `${us >= CABE ? 'Caderno cheio' : us === 1 ? 'Você usou 1' : `Você usou ${us}`}${us >= CABE ? '' : ` de ${CABE} anotações`}. Leve para o Anshar e continue sem limite` : 'Continue no Anshar, sem limite'; if (!l.length) return;
  const dl = el('dl'), n = (a, v, cl) => { const d = el('div'); d.append(el('dt', a), el('dd', brl(v), cl)); dl.append(d); };
  n(c.ficou < 0 ? 'Faltou neste mês' : 'Ficou com você neste mês', Math.abs(c.ficou), c.ficou < 0 ? 'mal' : 'bom'); n('Entrou', c.entrou); n('Saiu', c.saiu); n('Falta receber', c.falta); r.append(dl);
  const tira = (x) => bt('Apagar', () => troca(l.filter((y) => y.id !== x.id), 'Apagado.')), levado = (x) => (x.ok ? ', já está no Anshar' : '');
  if (c.servs.length) r.append(bloco('Serviços para fazer', c.servs.map((x) => linha(x.texto, (x.dia < h ? `era para ${data(x.dia)}` : x.dia === h ? 'é para hoje' : `para ${data(x.dia)}`) + (x.hora ? ` às ${x.hora}` : '') + levado(x), '', x.dia < h, [bt('Já fiz', () => troca(l.filter((y) => y.id !== x.id), 'Serviço feito. Se recebeu, anote: vendi 80.')), ...(daTempo(x) ? [bt('Me lembrar no celular', () => lembrar(x))] : []), tira(x)]))));
  if (c.devem.length) r.append(bloco('Quem te deve', c.devem.map((x) => linha(x.nome, (x.vence ? (x.vence < h ? `venceu em ${data(x.vence)}` : `vence em ${data(x.vence)}`) : `desde ${data(x.dia)}`) + levado(x), brl(x.valor), x.vence && x.vence < h, [bt('Cobrar', () => cobrar(x)), bt('Pagou', () => troca([...l.filter((y) => y.id !== x.id), ...(x.ok ? [] : [{ id: novo(), em: Date.now(), t: 'venda', texto: `${x.nome} pagou`, valor: x.valor, dia: h }])], x.ok ? 'Tirado do caderno. Dê baixa no Anshar também.' : `${x.nome} pagou ${brl(x.valor)}.`)), tira(x)]))));
  if (c.movs.length) { r.append(bloco('O que entrou e saiu', c.movs.slice(0, 15).map((x) => linha(x.texto, `${x.t === 'venda' ? 'Entrou' : 'Saiu'} ${x.dia === h ? 'hoje' : 'em ' + data(x.dia)}${levado(x)}`, brl(x.valor), false, [tira(x)])))); if (c.movs.length > 15) r.append(el('p', `E mais ${c.movs.length - 15}. Tudo está na planilha.`)); }
}
i.addEventListener('input', () => { const x = lerNota(i.value, hoje()); diz.textContent = x.erro != null ? x.erro || dica : frase(x); diz.classList.toggle('mal', !!x.erro && i.value.length > 6); });
f.addEventListener('submit', (e) => { e.preventDefault(); const x = lerNota(i.value, hoje()); if (x.erro != null) { diz.textContent = x.erro || 'Escreva a venda, o gasto, quem deve ou o serviço.'; diz.classList.add('mal'); i.focus(); return; }
  if (cheio()) { diz.textContent = `O caderno está cheio: cabem ${CABE} anotações. Leve para o Anshar e continue de lá, ou apague o que não precisa mais.`; diz.classList.add('mal'); $('#cd-levar').scrollIntoView({ block: 'center' }); return; }
  l = [...l, { id: novo(), em: Date.now(), ...x }]; grava(); i.value = ''; diz.textContent = dica; diz.classList.remove('mal'); pinta(); avisa(guarda ? `Anotado. ${frase(x)}.` : 'Este navegador não deixa guardar. Ao fechar a página, a anotação some.'); i.focus(); window.dispatchEvent(new CustomEvent('caderno-anotou', { detail: l.length })); });
document.querySelectorAll('[data-ex]').forEach((b) => b.addEventListener('click', () => { i.value = b.dataset.ex; i.dispatchEvent(new Event('input')); i.focus(); }));
// quem vem da abertura já chega com o exemplo do problema dele
const EX = { servico: 'troca de óleo', fiado: 'deve', venda: 'vendi' }, ex = EX[new URLSearchParams(location.search).get('ex')]; if (ex && !l.length) { const b = [...document.querySelectorAll('[data-ex]')].find((x) => x.dataset.ex.includes(ex)); if (b) { i.placeholder = `Ex.: ${b.dataset.ex}`; b.parentElement.prepend(b); } }
const Escuta = window.SpeechRecognition || window.webkitSpeechRecognition, fala = $('#cd-fala'); let ouvindo = null;
if (Escuta) { fala.hidden = false; $('#cd-voz').hidden = false; fala.addEventListener('click', () => { if (ouvindo) { ouvindo.stop(); return; } const r = new Escuta(); r.lang = 'pt-BR'; r.interimResults = true; const solta = () => { ouvindo = null; fala.textContent = 'Falar'; };
  r.onresult = (e) => { i.value = porAlgarismo([...e.results].map((x) => x[0].transcript).join(' ').trim()); i.dispatchEvent(new Event('input')); }; r.onerror = (e) => { solta(); if (e.error !== 'aborted') { diz.textContent = e.error === 'not-allowed' ? 'Libere o microfone no navegador para falar.' : 'Não deu para ouvir. Toque e fale de novo, ou escreva.'; diz.classList.add('mal'); } }; r.onend = () => { solta(); i.focus(); }; ouvindo = r; fala.textContent = 'Ouvindo'; try { r.start(); } catch { solta(); } }); }
$('#cd-baixar').addEventListener('click', () => { const a = el('a'), u = URL.createObjectURL(new Blob([planilha(l)], { type: 'text/csv;charset=utf-8' })); a.href = u; a.download = `caderno-${hoje()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); });
$('#cd-limpar').addEventListener('click', () => troca([], 'Caderno vazio.'));
// deixa a lista esperando neste aparelho; o sistema pede para conferir antes de trazer. O que já entrou (ok) não vai de novo.
$('#cd-levar').addEventListener('click', () => { const n = l.filter((x) => !x.ok), t = linhasLista(n), mov = n.filter((x) => x.t === 'venda' || x.t === 'gasto'); try {
  if (t.length) localStorage.setItem('anshar-lista', JSON.stringify({ em: Date.now(), texto: t.join('\n'), ids: n.filter((x) => x.t === 'deve' || x.t === 'serv').map((x) => x.id) })); else localStorage.removeItem('anshar-lista');
  let ant = null; try { ant = JSON.parse(localStorage.getItem('anshar-mov') || 'null'); } catch { /* estragado: recomeça */ } const banco = (Array.isArray(ant?.mov) ? ant.mov : []).filter((m) => m?.k).map((m) => ({ ...m, dono: m.dono || ant.dono, fila: m.fila || ant.em })), fila = [...banco, ...mov.map((m) => ({ ...m, fila: Date.now() }))]; // o que veio do extrato continua esperando
  if (fila.length) localStorage.setItem('anshar-mov', JSON.stringify({ em: Date.now(), mov: fila })); else localStorage.removeItem('anshar-mov'); } catch { /* sem armazenamento */ } });
window.addEventListener('storage', (e) => { if (e.key === K) { l = ler(); pinta(); } });
pinta();
