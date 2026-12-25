// A pasta das notas: a pessoa aponta uma vez a pasta onde o outro sistema guarda os XML, e as vendas novas entram sozinhas quando o Anshar abre neste computador (Chrome e Edge).
import { ler, gravar } from './campo.js'; import { S, carregar, lerResumo } from './ponte.js'; import { hoje, plural, esc, toast } from './util.js';
import { lerNotaVenda, juntaNotas, chaveCerta } from './notas-venda-regras.js'; import { textosDe, podeNotas, lancarNotas, janelaVendas } from './notas-venda.js'; import { desenhar } from './app.js';
// a escolha vale para esta empresa, esta pessoa e a loja em que foi feita
const quem = () => `${S.espaco}:${S.ctx?.eu}`, K = () => `pasta-notas:${quem()}`, TETO = 5000, DIA = 864e5; let P = null, dono = null, rodando = false;
export const daPasta = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window && podeNotas();
export async function lerPasta() { if (dono !== quem()) { dono = quem(); P = daPasta() ? (await ler(K())) || null : null; } return P; }
// arquivos .xml e .zip mexidos depois de `desde`, dos mais velhos para os mais novos
export async function arquivos(dir, desde, nivel = 0, l = []) {
  for await (const h of dir.values()) { if (h.kind === 'directory') { if (nivel < 5) await arquivos(h, desde, nivel + 1, l); } else if (/\.(xml|zip)$/i.test(h.name)) { const f = await h.getFile().catch(() => null); if (!f) l.push({ name: h.name, lastModified: Date.now(), ruim: true }); else if (f.lastModified >= desde) l.push(f); } }
  return nivel ? l : l.sort((a, b) => a.lastModified - b.lastModified);
}
const marca = (f) => `${f.name}|${f.lastModified}`;
// lê um arquivo por vez: um quebrado não derruba os outros. `ate` só passa do que foi lido de verdade.
async function lidasDe(dir, desde, agora, ignora = []) {
  const todos = await arquivos(dir, desde), a = todos.slice(0, TETO), lidas = [], ruins = [];
  for (const f of a) { if (ignora.includes(marca(f))) continue; if (f.ruim) { ruins.push(f); continue; } let t; try { t = await textosDe([f]); } catch (e) { if (!/Não achei nenhuma nota/.test(e.message)) ruins.push(f); continue; } for (const x of t) try { lidas.push(lerNotaVenda(x)); } catch { lidas.push({ fora: 'arquivo que não é nota' }); } }
  const ate = Math.min(todos.length > a.length ? a.at(-1).lastModified : agora, ...ruins.map((f) => f.lastModified - 1));
  return { lidas, ate, ruins: ruins.map((f) => ({ nome: f.name, marca: marca(f) })), falta: todos.length - a.length };
}
// lê os últimos 90 dias e devolve a janela pronta para conferir
export async function prepararPasta(dir) {
  const t0 = Date.now(), { lidas, ate, ruins } = await lidasDe(dir, t0 - 90 * DIA, t0), r = juntaNotas(lidas); r.boas = r.boas.filter(chaveCerta); if (!r.boas.length) throw new Error('Não achei nota de venda dos últimos 90 dias nessa pasta. No outro sistema ela costuma se chamar XML, NFe, NFCe ou Autorizadas.');
  return () => janelaVendas({ pronto: r, pasta: dir.name, depois: async (o) => { P = { dir, nome: dir.name, emissor: o.emissor, novos: o.novos, pagas: o.pagas, baixa: o.baixa, unidade: S.unidade, loja: S.D.unidades.length > 1 ? S.D.unidades.find((u) => u.id === S.unidade)?.nome : '', ate, ruins, ignora: [], avisei: [] }; dono = quem(); await gravar(K(), P); } });
}
export async function soltarPasta() { P = null; await gravar(K(), null); desenhar(true); toast('O Anshar não olha mais essa pasta.'); }
// busca as vendas novas. Sem gesto da pessoa (clique = false) só entra se o navegador já deixou.
export async function buscarPasta(clique = false) {
  if (rodando || !(await lerPasta())) return 0; rodando = true;
  try {
    let p = await P.dir.queryPermission({ mode: 'read' }); if (p !== 'granted' && clique) p = await P.dir.requestPermission({ mode: 'read' }); P.livre = p === 'granted'; if (!P.livre) { if (clique) throw new Error('O navegador precisa da sua permissão para ler a pasta.'); return 0; }
    // volta 1 dia: o arquivo pode ter sido gravado com atraso. O que já entrou o servidor recusa.
    const { lidas, ate, ruins, falta } = await lidasDe(P.dir, P.ate - DIA, Date.now(), P.ignora), r = juntaNotas(lidas), l0 = r.boas.filter((x) => x.emissor === P.emissor && chaveCerta(x)), canc = [...new Set(lidas.map((x) => x.cancela).filter(Boolean))].filter((k) => !P.avisei.includes(k));
    const chaves = [...l0.map((x) => x.chave), ...canc], ja = new Set(); for (let i = 0; i < chaves.length; i += 1000) for (const k of await S.api.rpc('notas_ja', { p_espaco: S.espaco, p_chaves: chaves.slice(i, i + 1000) })) ja.add(k);
    const l = l0.filter((x) => !ja.has(x.chave)), errou = canc.filter((k) => ja.has(k));
    let ok = 0; const torta = r.boas.filter((x) => x.emissor === P.emissor && !chaveCerta(x)).length; P.fora = []; if (l.length) { const x = await lancarNotas(l, { novos: P.novos, pagas: P.pagas, baixa: P.baixa, unidade: P.unidade }); ok = x.ok; const m = new Map(); for (const f of x.fora) m.set(f.motivo, (m.get(f.motivo) || 0) + 1); P.fora = [...m].map(([k, n]) => `${n} (${k})`); await Promise.all([carregar('clientes', 'pedidos', 'itens', 'saldos', 'lancamentos'), lerResumo()]); }
    if (torta) P.fora.push(`${torta} (a chave da nota não confere com quem emitiu: confira e traga pelo botão)`);
    P.ate = Math.max(P.ate, ate); P.ruins = ruins; P.falta = falta; P.quando = hoje(); P.avisei = [...P.avisei, ...errou].slice(-500); if (errou.length) P.cancelou = [...(P.cancelou || []), ...errou.map((k) => String(Number(k.slice(25, 34))))].slice(-20); await gravar(K(), { ...P, livre: undefined });
    if (ok) toast(`${plural(ok, 'venda nova entrou', 'vendas novas entraram')} pelas notas.`); else if (clique) toast(P.fora.length ? 'Nenhuma venda entrou. Veja o motivo na tela.' : 'Nenhuma venda nova na pasta.'); if (ok || P.fora.length || ruins.length || errou.length || clique) desenhar(true); return ok;
  } finally { rodando = false; }
}
export async function vistoCanc() { if (!P) return; P.cancelou = []; P.ignora = [...(P.ignora || []), ...(P.ruins || []).map((x) => x.marca)].slice(-500); P.ruins = []; await gravar(K(), { ...P, livre: undefined }); desenhar(true); }
// linha em Meu dinheiro
export function blocoPasta() {
  if (!daPasta()) return ''; if (dono !== quem()) { lerPasta().then((p) => p && buscarPasta()).catch(() => {}).finally(() => P && desenhar(true)); return ''; }
  if (!P) return ''; const c = P.cancelou || [];
  return `<p class="rp-lembra" style="margin-top:12px">As vendas entram sozinhas da pasta <b>${esc(P.nome)}</b> quando você abre o Anshar neste computador${P.loja ? `, na loja ${esc(P.loja)}` : ''}.${P.livre === false ? ' O navegador quer a sua permissão de novo:' : ''} <button class="link" data-a="pastaJa">Buscar agora</button> <button class="link" data-a="pastaFora">Parar</button></p>${P.fora?.length ? `<p class="deve">Ficaram de fora: ${esc(P.fora.join('; '))}.</p>` : ''}${P.falta ? `<p>Ainda faltam ${P.falta} arquivos. Toque em Buscar agora para continuar.</p>` : ''}${P.ruins?.length ? `<p class="deve">Não consegui ler ${esc(P.ruins.slice(0, 3).map((x) => x.nome).join(', '))}${P.ruins.length > 3 ? ` e mais ${P.ruins.length - 3}` : ''}. Tento de novo na próxima vez. <button class="link" data-a="pastaVi">Pode ignorar</button></p>` : ''}${c.length ? `<p class="deve">${c.length === 1 ? 'A nota' : 'As notas'} ${esc(c.join(', '))} ${c.length === 1 ? 'foi cancelada' : 'foram canceladas'} no outro sistema depois de entrar aqui. Cancele ${c.length === 1 ? 'a venda' : 'as vendas'} em Pedidos. <button class="link" data-a="pastaVi">Já conferi</button></p>` : ''}`;
}
export const acoesPasta = { pastaJa: () => buscarPasta(true), pastaFora: () => soltarPasta(), pastaVi: () => vistoCanc() };
