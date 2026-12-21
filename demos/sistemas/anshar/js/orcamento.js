// Página que o cliente da empresa abre pelo link: vê o orçamento, aprova ou recusa. Sem login.
import { $, esc } from './util.js';
import { amigavel } from './dados.js';
import { folha, respostas, acompanha } from './folha.js';
import { linkOS } from './assistencia-regras.js'; // OS de aparelho: qualidade das peças e taxa de diagnóstico
import { recusaDoLink } from './assistencia6-regras.js'; // OS de aparelho: aprovar item por item

const q = new URLSearchParams(location.search), a = q.get('a') || '', t = q.get('o') || '', c = window.NEXO_NUVEM, m = $('main');
const rpc = async (nome, args) => { const r = await fetch(`${c.url}/rest/v1/rpc/ans_${nome}`, { method: 'POST', headers: { apikey: c.chave, 'Content-Type': 'application/json' }, body: JSON.stringify(args) }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(amigavel(j || {})); return j; };
// link de acompanhamento (?a=): só leitura, sem valores
async function acomp() {
  if (!/^[0-9a-f-]{36}$/i.test(a)) throw new Error('Este link está incompleto. Peça o link de novo para a empresa.');
  const o = await rpc('acompanhar', { p_token: a }); if (!o) throw new Error('Este pedido não existe mais. Fale com a empresa.');
  document.title = `Pedido ${o.numero} · ${o.empresa}`; m.innerHTML = acompanha(o);
}
async function mostra() {
  if (!/^[0-9a-f-]{36}$/i.test(t)) throw new Error('Este link está incompleto. Peça o link de novo para a empresa.');
  const o = await rpc('orcamento', { p_token: t }); if (!o) throw new Error('Este orçamento não existe mais. Fale com a empresa.');
  document.title = `${o.etapa === 'orcamento' ? 'Orçamento' : 'Pedido'} ${o.numero} · ${o.empresa}`; m.innerHTML = folha(o) + respostas(o);
  const os = linkOS(await rpc('os_link', { p_token: t }).catch(() => null)); if (os) { const r = $('.responde'); if (r) r.insertAdjacentHTML('beforebegin', os); else m.insertAdjacentHTML('beforeend', os); }
  const f = $('.responde'); if (!f) return;
  // OS de aparelho com mais de um item: o cliente pode desmarcar o que não quer e aprovar o resto
  const porItem = !!os && (o.itens || []).length > 1;
  if (porItem) f.querySelector('div').insertAdjacentHTML('beforebegin', `<fieldset class="por-item"><legend>O que você aprova</legend>${o.itens.map((i, n) => `<label><input type="checkbox" name="it${n}" checked> ${esc(i.descricao)} <b>${(Number(i.qtd) * Number(i.preco)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</b></label>`).join('')}<small>Desmarque o que não quer. O resto segue aprovado.</small></fieldset>`);
  f.onsubmit = async (e) => { e.preventDefault(); if (!f.reportValidity()) return; const er = $('.erro', f), b = f.querySelectorAll('button'); b.forEach((x) => { x.disabled = true; }); er.hidden = true; try { const sim = e.submitter?.value !== 'nao', rec = porItem && sim ? recusaDoLink(o.itens.map((_, n) => f[`it${n}`].checked)) : []; await rpc('responder_orcamento', { p_token: t, p_aceita: sim, p_nome: f.nome.value, ...(rec.length ? { p_recusa: rec } : {}) }); await mostra(); window.scrollTo(0, document.body.scrollHeight); } catch (x) { er.textContent = x.message; er.hidden = false; b.forEach((y) => { y.disabled = false; }); } };
}
(a ? acomp() : mostra()).catch((e) => { m.innerHTML = `<h1>Não deu para abrir</h1><p>${esc(e.message)}</p>`; });
