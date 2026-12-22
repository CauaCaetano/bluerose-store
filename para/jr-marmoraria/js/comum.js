const b = document.querySelector('.abre-menu'), topo = document.querySelector('.topo');
const abre = v => { b.setAttribute('aria-expanded', v); topo.classList.toggle('aberto', v); b.textContent = v ? 'Fechar' : 'Menu'; };
b.addEventListener('click', () => abre(b.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && topo.classList.contains('aberto')) { abre(false); b.focus(); } });

export const loja = { ...document.body.dataset };
/** Chama uma função do servidor. Devolve sempre { ok, ... }, mesmo sem internet. */
export async function servidor(funcao, dados) {
  try {
    const r = await fetch(`${loja.api}/rest/v1/rpc/${funcao}`, { method: 'POST', keepalive: true, headers: { apikey: loja.chave, 'content-type': 'application/json' }, body: JSON.stringify(dados) });
    if (!r.ok) return { ok: false, erro: 'O servidor não respondeu. Tente de novo.' };
    return await r.json();
  } catch { return { ok: false, erro: 'Sem conexão. Confira a internet e tente de novo.' }; }
}
/** Cria um elemento só com texto, nunca com HTML vindo de fora. */
export function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k === 'class' ? e.className = v : e.setAttribute(k, v === true ? '' : v); }
  e.append(...filhos.flat().filter(f => f != null && f !== false)); return e;
}
export const guarda = { ler(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, por(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* navegador sem memória: segue sem guardar */ } } };
export const reais = c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
/** "1.250,50" ou "1250.5" vira 125050. Vazio ou inválido vira null. */
export const centavos = t => { let s = String(t ?? '').replace(/[R$\s]/g, ''); if (!s) return null; s = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s; const n = Number(s); return n >= 0 && n < 1e6 ? Math.round(n * 100) : null; };
export const proposta = document.body.hasAttribute('data-proposta');
export const soFone = t => { t = String(t).replace(/\D/g, ''); return t.length > 11 && t.startsWith('55') ? t.slice(2) : t; };
export const foneOk = t => /^[1-9]{2}\d{8,9}$/.test(soFone(t));
