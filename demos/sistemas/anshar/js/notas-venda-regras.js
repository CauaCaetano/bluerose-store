// Vendas pelas notas que a empresa já emite em outro sistema: lê o XML da NF-e, da NFC-e e da NFS-e nacional. Sem tela e sem banco (testes/notas-venda.test.mjs).
import { ehCaixa } from './trazer-regras.js';
const c2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100, so = (s) => String(s || '').replace(/\D/g, '');
const soDoc = (t) => { const l = String(t || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); return /[A-Z]/.test(l) && /^[0-9A-Z]{12}\d{2}$/.test(l) ? l : so(t); }; // CNPJ com letra (desde 31/07/2026)
const liso = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const ent = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(lt|gt|quot|apos|amp|#x[0-9a-f]+|#\d+);/gi, (_, e) => { const n = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e.toLowerCase()]; if (n) return n; const c = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; });
const bloco = (x, t) => { const m = new RegExp(`<(?:\\w+:)?${t}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${t}>`).exec(x || ''); return m ? m[1] : ''; };
const blocos = (x, t) => [...String(x || '').matchAll(new RegExp(`<(?:\\w+:)?${t}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${t}>`, 'g'))].map((m) => m[1]);
const txt = (x, t) => ent(bloco(x, t)).replace(/\s+/g, ' ').trim(), n = (x, t) => Number(txt(x, t)) || 0;
const FORMA = { '01': 'dinheiro', '03': 'credito', '04': 'debito', 15: 'boleto', 16: 'transferencia', 17: 'pix', 18: 'transferencia', 20: 'pix' };
// CFOP de venda e de serviço; remessa, transferência, devolução e conserto não são venda
const ehVenda = (c) => /^[567](10[1-9]|11\d|12[0-3]|25\d|30\d|35\d|40[1-5]|65[1-6]|667|933)$/.test(c);
const quando = (s) => { const m = /^(\d{4}-\d\d-\d\d)(?:T(\d\d:\d\d))?/.exec(s || ''); return m ? { dia: m[1], hora: m[2] || '' } : null; };

export function lerNotaVenda(xml) {
  const t = String(xml || '');
  if (/<(?:\w+:)?tpEvento>110111</.test(t) || /<(?:\w+:)?tpEvento>110112</.test(t)) return { cancela: so(txt(t, 'chNFe')) };
  if (/<(?:\w+:)?e10110[15]\b/.test(t)) return { cancela: so(txt(t, 'chNFSe')) };
  if (/<(?:\w+:)?infNFe[\s>]/.test(t)) return nfe(t);
  if (/<(?:\w+:)?infNFSe[\s>]/.test(t)) return nfse(t);
  return { fora: 'não é nota de venda que eu saiba ler' };
}
function nfe(t) {
  const chave = (/<(?:\w+:)?infNFe[^>]*\bId="NFe(\d{6}[0-9A-Z]{12}\d{26})"/.exec(t) || [])[1], ide = bloco(t, 'ide'), emit = bloco(t, 'emit'), dest = bloco(t, 'dest'), tot = bloco(bloco(t, 'total'), 'ICMSTot'), prot = bloco(t, 'protNFe'), q = quando(txt(ide, 'dhEmi'));
  const eu = { chave, numero: txt(ide, 'nNF'), emissor: soDoc(txt(emit, 'CNPJ') || txt(emit, 'CPF')), emissorNome: txt(emit, 'xNome') };
  if (!chave || !q) return { ...eu, fora: 'arquivo incompleto' };
  if (!prot || !/^1[05]0$/.test(txt(prot, 'cStat'))) return { ...eu, fora: 'sem a autorização da Sefaz' };
  if (txt(ide, 'tpAmb') === '2') return { ...eu, fora: 'nota de teste' };
  if (txt(ide, 'tpNF') !== '1' || txt(ide, 'finNFe') !== '1') return { ...eu, fora: 'devolução, entrada ou ajuste' };
  const dets = blocos(t, 'det'), itens = [];
  for (const d of dets) { const p = bloco(d, 'prod'); if (!ehVenda(txt(p, 'CFOP'))) return { ...eu, fora: 'não é venda (remessa, transferência ou parecido)' };
    const g = so(txt(p, 'cEAN')), qtd = Math.round(n(p, 'qCom') * 1000) / 1000, v = n(p, 'vProd'); if (!(qtd > 0)) return { ...eu, fora: 'quantidade que não entendi' };
    itens.push({ nome: txt(p, 'xProd').slice(0, 160), gtin: /^(\d{8}|\d{12,14})$/.test(g) ? g : null, un: (txt(p, 'uCom') || 'UN').toLowerCase().slice(0, 10), qtd, valor: c2(v) }); }
  const total = c2(n(tot, 'vNF')); if (!(total > 0) || !itens.length) return { ...eu, fora: 'sem valor' };
  const pg = bloco(t, 'pag'), dets2 = blocos(pg, 'detPag'), dup = blocos(bloco(t, 'cobr'), 'dup').map((d) => ({ valor: c2(n(d, 'vDup')), venc: (quando(txt(d, 'dVenc')) || {}).dia })).filter((d) => d.valor > 0 && d.venc);
  return { ...eu, ...q, total, itens, ...cliente(dest, txt(bloco(dest, 'enderDest'), 'fone')), pg: pagamentos(total, dets2.map((d) => ({ t: txt(d, 'tPag'), valor: c2(n(d, 'vPag')) })), dup, q.dia) };
}
const cliente = (x, fone) => ({ nome: txt(x, 'xNome').slice(0, 120), doc: soDoc(txt(x, 'CNPJ') || txt(x, 'CPF')), fone: so(fone) });
// o que foi pago na hora e o que ficou para depois; a soma é sempre o total da nota
export function pagamentos(total, det, dup, dia) {
  const r = [], falta = () => c2(total - r.reduce((a, x) => a + x.valor, 0)), poe = (x) => { const v = c2(Math.min(x.valor, falta())); if (v > 0) r.push({ ...x, valor: v }); };
  const prazo = dup.length && Math.abs(c2(dup.reduce((a, d) => a + d.valor, 0)) - total) < 0.03; // parcelas que somam a nota inteira mandam
  if (!prazo) for (const d of det) if (!['05', '14', '90'].includes(d.t) && !(d.t === '15' && dup.length)) poe({ valor: d.valor, forma: FORMA[d.t] || 'outro' });
  for (const d of dup) poe({ valor: d.valor, venc: d.venc < dia ? dia : d.venc });
  const s = falta(); if (s > 0) { const aPrazo = det.some((d) => ['05', '14'].includes(d.t)); if (r.length && s < 0.03) r[r.length - 1].valor = c2(r[r.length - 1].valor + s); else r.push(aPrazo ? { valor: s, venc: dia } : { valor: s, forma: 'outro' }); }
  return r;
}
function nfse(t) {
  const chave = (/<(?:\w+:)?infNFSe[^>]*\bId="NFS(\d{50})"/.exec(t) || [])[1], dps = bloco(t, 'infDPS'), emit = bloco(t, 'emit') || bloco(dps, 'prest'), q = quando(txt(dps, 'dhEmi') || txt(t, 'dhProc')), toma = bloco(dps, 'toma');
  const eu = { chave, numero: txt(t, 'nNFSe'), emissor: soDoc(txt(emit, 'CNPJ') || txt(emit, 'CPF')), emissorNome: txt(emit, 'xNome'), servico: true };
  if (!chave || !q) return { ...eu, fora: 'arquivo incompleto' }; if (txt(dps, 'tpAmb') === '2') return { ...eu, fora: 'nota de teste' };
  const total = c2(n(bloco(dps, 'vServPrest'), 'vServ')); if (!(total > 0)) return { ...eu, fora: 'sem valor' };
  return { ...eu, ...q, total, itens: [{ nome: txt(dps, 'xDescServ').slice(0, 160) || 'Serviço', gtin: null, un: 'sv', qtd: 1, valor: total }], ...cliente(toma, txt(toma, 'fone')), pg: [{ valor: total, forma: 'outro' }] };
}

// a chave confere com quem emitiu e com o número? Produto: 44 dígitos, com o verificador. Serviço nacional: 50 dígitos (município 7, ambiente 1, tipo 1, CNPJ/CPF 14, número 13, mês 4, código 9, verificador 1).
export function chaveCerta(x) {
  const k = String(x.chave || ''); if (x.servico) return /^\d{9}[0-9A-Z]{12}\d{29}$/.test(k) && k.slice(9, 23) === soDoc(x.emissor).padStart(14, '0') && Number(k.slice(23, 36)) === Number(x.numero);
  if (!/^\d{6}[0-9A-Z]{12}\d{26}$/.test(k) || k.slice(6, 20) !== soDoc(x.emissor).padStart(14, '0') || !['55', '65'].includes(k.slice(20, 22)) || Number(k.slice(25, 34)) !== Number(x.numero)) return false;
  let s = 0; for (let i = 0; i < 43; i++) s += (k.charCodeAt(42 - i) - 48) * (2 + (i % 8)); const r = s % 11; return Number(k[43]) === (r < 2 ? 0 : 11 - r);
}
// várias notas -> as que entram, de quem são e as que ficam de fora. A mesma nota em dois arquivos conta uma vez.
export function juntaNotas(lidas) {
  const canc = new Set(lidas.map((x) => x.cancela).filter(Boolean)), v = new Map(), fora = new Map(), poe = (m) => fora.set(m, (fora.get(m) || 0) + 1);
  for (const x of lidas) { if ('cancela' in x) continue; if (x.chave && canc.has(x.chave)) { if (!v.has(`c${x.chave}`)) { v.set(`c${x.chave}`, null); poe('cancelada'); } continue; } if (x.fora) { poe(x.fora); continue; } if (!v.has(x.chave)) v.set(x.chave, x); }
  const boas = [...v.values()].filter(Boolean).sort((a, b) => (a.dia + a.hora).localeCompare(b.dia + b.hora)), em = new Map();
  for (const x of boas) { const e = em.get(x.emissor) || { doc: x.emissor, nome: x.emissorNome, n: 0 }; e.n++; em.set(x.emissor, e); }
  return { boas, emissores: [...em.values()].sort((a, b) => b.n - a.n), fora: [...fora].map(([motivo, n]) => ({ motivo, n })) };
}
// produto da nota -> produto do cadastro: só pelo código de barras ou pelo nome igual, sem dúvida, e na mesma medida
export function achaItem(i, itens) {
  const vivos = itens.filter((x) => x.ativo !== false && x.tipo === 'produto'), g = i.gtin ? vivos.filter((x) => so(x.codigo) === i.gtin) : [], a = g.length ? g : vivos.filter((x) => liso(x.nome) === liso(i.nome));
  if (a.length !== 1) return null; return ehCaixa(i.un) && liso(a[0].unidade) !== liso(i.un) ? null : a[0];
}
export function produtosNovos(notas, itens) {
  const v = new Map(); for (const x of notas) if (!x.servico) for (const i of x.itens) { const k = i.gtin || liso(i.nome); if (!i.nome || achaItem(i, itens) || itens.some((y) => liso(y.nome) === liso(i.nome) || (i.gtin && so(y.codigo) === i.gtin))) continue; v.set(k, { nome: i.nome, codigo: i.gtin, unidade: i.un, preco: c2(i.valor / i.qtd) }); }
  return [...v.values()];
}
// nota -> venda: o preço de cada linha sai da nota, e frete ou desconto fecham no total dela
export function vendaDaNota(x, itens, hoje, vencidasPagas) {
  const l = x.itens.map((i) => ({ item_id: x.servico ? null : achaItem(i, itens)?.id || null, nome: i.nome, qtd: i.qtd, preco: Math.round((i.valor / i.qtd) * 1e8) / 1e8 })), soma = c2(l.reduce((a, i) => a + c2(i.qtd * i.preco), 0)), dif = c2(x.total - soma);
  if (dif > 0) l.push({ item_id: null, nome: 'Frete, impostos e acréscimos da nota', qtd: 1, preco: dif });
  return { chave: x.chave, numero: x.numero, dia: x.dia, hora: x.hora, total: x.total, desconto: dif < 0 ? -dif : 0, nome: x.nome, doc: x.doc, fone: x.fone, itens: l,
    pg: x.pg.map((g) => (g.venc && vencidasPagas && g.venc < hoje ? { valor: g.valor, forma: 'outro' } : g)) };
}
