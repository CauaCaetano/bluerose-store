// Demonstração: baixa o banco e a empresa de exemplo ao mesmo tempo que as telas, e mostra quanto falta de verdade.
const RAMOS = { refrigeracao: 1, assistencia: 1, dedetizacao: 1 }, u = (f) => new URL(f, import.meta.url);
export const nomeCopia = (plano, ramo) => (Object.hasOwn(RAMOS, ramo || '') ? `${plano}-${ramo}` : plano === 'equipe' ? 'equipe-geral' : null);
// tamanho de cada arquivo como chega (comprimido) e aberto: o peso na barra é o que a internet da pessoa de fato baixa
const P = { wasm: { peso: 3.39, total: 9465583, foi: 0 }, dados: { peso: 0.98, total: 6298042, foi: 0 }, copia: { peso: 2.8, total: 2.8e6, foi: 0 } };
function pinta() {
  const m = document.querySelector('main.abre'); if (!m) return; let el = m.querySelector('progress');
  if (!el) { m.querySelector('p').textContent = 'Abrindo uma empresa de exemplo'; el = Object.assign(document.createElement('progress'), { max: 100, value: 0 }); el.setAttribute('aria-label', 'Quanto já abriu'); m.append(el, document.createElement('output')); m.insertAdjacentHTML('beforeend', '<figure><picture><source media="(min-width: 700px)" srcset="espera-pc.webp" width="1200" height="406"><img src="espera-cel.webp" width="780" height="808" alt="Tela Meu dinheiro, com os números da empresa de exemplo"></picture><figcaption>Uma das telas que você vai ver</figcaption></figure>'); }
  const l = Object.values(P), v = l.reduce((a, x) => a + x.peso * Math.min(1, x.foi / x.total), 0) / l.reduce((a, x) => a + x.peso, 0);
  el.value = Math.max(el.value || 0, Math.round(v * 100)); const t = document.querySelector('main.abre output'); if (t) t.textContent = el.value > 99 ? 'Montando as telas…' : `${el.value}%`;
}
async function conta(url, p, tipo, copia) {
  const r = await fetch(url); if (!r.ok) throw new Error('não baixou ' + p); if (copia && Number(r.headers.get('content-length'))) P[p].total = Number(r.headers.get('content-length')); P[p].foi = 0;
  const s = r.body.pipeThrough(new TransformStream({ transform(x, c) { P[p].foi += x.byteLength; pinta(); c.enqueue(x); }, flush() { P[p].foi = P[p].total; pinta(); } }));
  return new Response(s, { headers: { 'content-type': tipo } });
}
let peca = null; const copias = {};
export const base = () => (peca ||= Promise.all([conta(u('../vendor/pglite/pglite.wasm'), 'wasm', 'application/wasm').then((r) => WebAssembly.compileStreaming(r)), conta(u('../vendor/pglite/pglite.data'), 'dados', 'application/octet-stream').then((r) => r.blob())]).then(([pgliteWasmModule, fsBundle]) => ({ pgliteWasmModule, fsBundle })).catch((e) => { peca = null; throw e; }));
export const copia = (nome) => (copias[nome] ||= (async () => {
  const i = await (await fetch(u('../banco/copias/indice.json'), { cache: 'no-cache' })).json(); if (!i.copias?.[nome]) return null;
  return { dia: i.dia, tar: new Blob([await (await conta(u(`../banco/copias/${nome}.tgz?v=${i.copias[nome]}`), 'copia', 'application/x-gzip', true)).arrayBuffer()], { type: 'application/x-gzip' }) };
})().catch((e) => { delete copias[nome]; throw e; }));
const q = new URLSearchParams(location.search);
if (!q.get('conta') && !q.get('primeira') && q.get('copia') !== '0') { const n = nomeCopia(q.get('plano') === 'operacao' ? 'operacao' : 'equipe', q.get('ramo')); base().catch(() => {}); if (n) copia(n).catch(() => {}); }
