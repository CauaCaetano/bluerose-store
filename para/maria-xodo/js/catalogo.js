import { loja, servidor, el, reais, proposta } from './comum.js';
import { EXEMPLO } from './exemplo.js';
const K = 'sacola:' + loja.loja, mem = { ler() { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch { return {}; } }, por(v) { try { localStorage.setItem(K, JSON.stringify(v)); } catch { /* sem memória no navegador */ } } };
export const sacola = { itens: [], bilhete: '', presente: false, ...mem.ler() };
export function salva() { mem.por(sacola); const n = sacola.itens.reduce((s, i) => s + i.qtd, 0), c = document.getElementById('conta'); c.hidden = !n; c.textContent = n; document.querySelector('.sacola').setAttribute('aria-label', n ? `Sacola, ${n} ${n === 1 ? 'peça' : 'peças'}` : 'Sacola vazia'); }
export const foto = (n, p = false) => /^data:/.test(n || '') ? n : n ? `${loja.base}fotos/${n}${p ? '-p' : ''}.webp` : '';
const arruma = p => ({ ...p, fotos: p.fotos || (p.foto ? [p.foto] : []), cores: (p.cores || []).map(c => typeof c === 'string' ? { nome: c } : c) });
export async function catalogo() {
  const r = await servidor('sites_catalogo', { p_loja: loja.loja }); if (r.ok && r.vende && r.produtos.length) return { ...r, exemplo: false, produtos: r.produtos.map(arruma) };
  if (proposta && EXEMPLO) return { ok: true, exemplo: true, ...EXEMPLO, produtos: EXEMPLO.produtos.map(arruma) };
  return r.ok ? { ...r, produtos: [] } : { ...r, produtos: [] };
}
export const vazio = c => el('p', { class: 'vazio' }, c.erro || 'Nenhuma peça na loja agora. Chame no WhatsApp para saber o que chegou.');
export const restam = (p, cor) => Math.min(p.estoque ?? 50, 50) - sacola.itens.filter(i => i.id === p.id).reduce((s, i) => s + i.qtd, 0);
export function poe(p, cor = '', qtd = 1) { if (restam(p) < qtd) return false; const i = sacola.itens.find(x => x.id === p.id && x.cor === cor); i ? i.qtd += qtd : sacola.itens.push({ id: p.id, cor, qtd }); salva(); return true; }
export function cartao(p) {
  const liga = `${loja.base}peca/?p=${encodeURIComponent(p.id)}`, b = p.cores.length ? el('a', { class: 'mini', href: liga }, 'Escolher cor') : el('button', { class: 'mini', type: 'button', 'aria-label': `Pôr na sacola: ${p.nome}`, disabled: restam(p) < 1, onclick: () => { poe(p); b.textContent = 'Na sacola'; if (restam(p) < 1) b.disabled = true; } }, restam(p) < 1 ? 'Na sacola' : 'Pôr na sacola');
  return el('article', { class: 'peca' }, el('a', { href: liga, class: 'foto' }, p.fotos[0] ? el('img', { src: foto(p.fotos[0], true), alt: p.nome, loading: 'lazy' }) : el('span', {}, 'Sem foto')), el('h3', {}, el('a', { href: liga }, p.nome)), el('p', { class: 'preco' }, reais(p.preco_centavos)), p.estoque === 1 && el('p', { class: 'ultima' }, 'Última peça'), b);
}
salva();
