// A pasta das notas: a pessoa aponta uma vez a pasta onde o outro sistema guarda os XML, e as vendas novas entram sozinhas quando o Anshar abre neste computador (Chrome e Edge).
import { ler, gravar } from './campo.js'; import { S, carregar, lerResumo } from './ponte.js'; import { hoje, plural, esc, toast } from './util.js';
import { lerNotaVenda, juntaNotas } from './notas-venda-regras.js'; import { textosDe, podeNotas, lancarNotas, janelaVendas } from './notas-venda.js'; import { desenhar } from './app.js';
const K = () => `pasta-notas:${S.espaco}`, TETO = 2000, DIA = 864e5; let P = null, dono = null, rodando = false;
export const daPasta = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window && podeNotas();
export async function lerPasta() { if (dono !== S.espaco) { dono = S.espaco; P = daPasta() ? (await ler(K())) || null : null; } return P; }
// arquivos .xml e .zip mexidos depois de `desde`, dos mais novos para os mais velhos
export async function arquivos(dir, desde, nivel = 0, l = []) {
  for await (const h of dir.values()) { if (h.kind === 'directory') { if (nivel < 5) await arquivos(h, desde, nivel + 1, l); } else if (/\.(xml|zip)$/i.test(h.name)) { try { const f = await h.getFile(); if (f.lastModified >= desde && f.size && f.size < 60e6) l.push(f); } catch { /* o outro sistema está gravando: pega na próxima */ } } }
  return nivel ? l : l.sort((a, b) => b.lastModified - a.lastModified).slice(0, TETO);
}
const lidasDe = async (dir, desde) => { const a = await arquivos(dir, desde); if (!a.length) return []; const t = await textosDe(a).catch(() => []); return t.map((x) => { try { return lerNotaVenda(x); } catch { return { fora: 'arquivo que não é nota' }; } }); };
// lê os últimos 90 dias e devolve a janela pronta para conferir
export async function prepararPasta(dir) {
  const t0 = Date.now(), lidas = await lidasDe(dir, t0 - 90 * DIA), r = juntaNotas(lidas); if (!r.boas.length) throw new Error('Não achei nota de venda dos últimos 90 dias nessa pasta. No outro sistema ela costuma se chamar XML, NFe, NFCe ou Autorizadas.');
  return () => janelaVendas({ pronto: r, pasta: dir.name, depois: async (o) => { P = { dir, nome: dir.name, emissor: o.emissor, novos: o.novos, pagas: o.pagas, baixa: o.baixa, ate: t0, avisei: [] }; dono = S.espaco; await gravar(K(), P); } });
}
export async function soltarPasta() { P = null; await gravar(K(), null); desenhar(true); toast('O Anshar não olha mais essa pasta.'); }
// busca as vendas novas. Sem gesto da pessoa (clique = false) só entra se o navegador já deixou.
export async function buscarPasta(clique = false) {
  if (rodando || !(await lerPasta())) return 0; rodando = true;
  try {
    let p = await P.dir.queryPermission({ mode: 'read' }); if (p !== 'granted' && clique) p = await P.dir.requestPermission({ mode: 'read' }); P.livre = p === 'granted'; if (!P.livre) { if (clique) throw new Error('O navegador precisa da sua permissão para ler a pasta.'); return 0; }
    // volta 3 dias: o arquivo pode ter sido gravado com atraso. O que já entrou o servidor recusa.
    const t0 = Date.now(), lidas = await lidasDe(P.dir, P.ate - 3 * DIA), r = juntaNotas(lidas), l0 = r.boas.filter((x) => x.emissor === P.emissor), canc = [...new Set(lidas.map((x) => x.cancela).filter(Boolean))].filter((k) => !P.avisei.includes(k));
    const chaves = [...l0.map((x) => x.chave), ...canc], ja = new Set(chaves.length ? await S.api.rpc('notas_ja', { p_espaco: S.espaco, p_chaves: chaves.slice(0, TETO) }) : []), l = l0.filter((x) => !ja.has(x.chave)), errou = canc.filter((k) => ja.has(k));
    let ok = 0; P.fora = []; if (l.length) { const x = await lancarNotas(l, { novos: P.novos, pagas: P.pagas, baixa: P.baixa }); ok = x.ok; const m = new Map(); for (const f of x.fora) m.set(f.motivo, (m.get(f.motivo) || 0) + 1); P.fora = [...m].map(([k, n]) => `${n} (${k})`); await Promise.all([carregar('clientes', 'pedidos', 'itens', 'saldos', 'lancamentos'), lerResumo()]); }
    P.ate = t0; P.quando = hoje(); P.avisei = [...P.avisei, ...errou].slice(-500); if (errou.length) P.cancelou = [...(P.cancelou || []), ...errou.map((k) => String(Number(k.slice(25, 34))))].slice(-20); await gravar(K(), { ...P, livre: undefined });
    if (ok) toast(`${plural(ok, 'venda nova entrou', 'vendas novas entraram')} pelas notas.`); else if (clique) toast(P.fora.length ? 'Nenhuma venda entrou. Veja o motivo na tela.' : 'Nenhuma venda nova na pasta.'); if (ok || P.fora.length || errou.length || clique) desenhar(true); return ok;
  } finally { rodando = false; }
}
export async function vistoCanc() { if (!P) return; P.cancelou = []; await gravar(K(), { ...P, livre: undefined }); desenhar(true); }
// linha em Meu dinheiro
export function blocoPasta() {
  if (!daPasta()) return ''; if (dono !== S.espaco) { lerPasta().then((p) => p && buscarPasta()).catch(() => {}).finally(() => P && desenhar(true)); return ''; }
  if (!P) return ''; const c = P.cancelou || [];
  return `<p class="rp-lembra" style="margin-top:12px">As vendas entram sozinhas da pasta <b>${esc(P.nome)}</b> quando você abre o Anshar neste computador.${P.livre === false ? ' O navegador quer a sua permissão de novo:' : ''} <button class="link" data-a="pastaJa">Buscar agora</button> <button class="link" data-a="pastaFora">Parar</button></p>${P.fora?.length ? `<p class="deve">Ficaram de fora: ${esc(P.fora.join('; '))}.</p>` : ''}${c.length ? `<p class="deve">${c.length === 1 ? 'A nota' : 'As notas'} ${esc(c.join(', '))} ${c.length === 1 ? 'foi cancelada' : 'foram canceladas'} no outro sistema depois de entrar aqui. Cancele ${c.length === 1 ? 'a venda' : 'as vendas'} em Pedidos. <button class="link" data-a="pastaVi">Já conferi</button></p>` : ''}`;
}
export const acoesPasta = { pastaJa: () => buscarPasta(true), pastaFora: () => soltarPasta(), pastaVi: () => vistoCanc() };
