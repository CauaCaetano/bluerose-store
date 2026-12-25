// Começar sem digitar tudo: contas puras de "produtos da nota do fornecedor" e "lista de quem deve". Sem tela e sem banco (testes/trazer.test.mjs).
import { mesmoFone } from './conversa-regras.js';
import { lerNotaCompra } from './fiscal-nucleo.js';
const liso = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const so = (s) => String(s || '').replace(/\D/g, '');
const c2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100, c4 = (v) => Math.round((Number(v) + Number.EPSILON) * 1e4) / 1e4;

// custo de cada unidade da nota: produto menos desconto, mais frete, seguro, outras despesas, IPI e ST
export const custoNota = (i) => (i.qtd > 0 ? c4(((i.vProd || 0) - (i.vDesc || 0) + (i.vFrete || 0) + (i.vSeg || 0) + (i.vOutro || 0) + (i.vIPI || 0) + (i.vICMSST || 0) + (i.vFCPST || 0)) / i.qtd) : 0);
// caixa, fardo e parecidos quase nunca são a unidade de venda: a tela pede quantos vêm dentro
export const ehCaixa = (u) => /^(CX|FD|PCT|PC?T|DZ|FARDO|CAIXA|DISPLAY|DP|SC|SACO|RL|ROLO|BD|KIT)/.test(String(u || '').toUpperCase());
// nota + produtos que a empresa já tem -> linhas para conferir. Mesmo produto repetido na nota entra uma vez, com as quantidades somadas.
export function produtosDaNota(xml, atuais = []) {
  const nf = lerNotaCompra(xml), cod = new Set(atuais.map((x) => liso(x.codigo)).filter(Boolean)), nom = new Set(atuais.map((x) => liso(x.nome))), v = new Map();
  for (const i of nf.itens) {
    const nome = String(i.nome || '').replace(/\s+/g, ' ').trim().slice(0, 160); if (!nome || !(i.qtd > 0)) continue;
    const codigo = i.gtin || String(i.codigo || '').slice(0, 60) || null, k = liso(codigo || nome) + '|' + (i.unidade || ''), custo = custoNota(i), a = v.get(k);
    if (a) { a.custo = c4((a.custo * a.qtd + custo * i.qtd) / (a.qtd + i.qtd)); a.qtd = c4(a.qtd + i.qtd); continue; }
    v.set(k, { nome, codigo, unidade: (i.unidade || 'UN').toLowerCase().slice(0, 10), qtd: i.qtd, custo, caixa: ehCaixa(i.unidade), ja: (!!codigo && cod.has(liso(codigo))) || nom.has(liso(nome)) });
  }
  return { numero: nf.numero, fornecedor: (nf.fornecedor || '').slice(0, 80) || null, data: nf.data, linhas: [...v.values()] };
}
// quantos vêm na caixa e quanto pôr em cima do custo (em %) -> custo, preço e quantidade da unidade que a loja vende
export function porUnidade(l, dentro = 1, sobre = 0) {
  const f = Math.max(Number(dentro) || 1, 1), custo = c4(l.custo / f); return { custo, qtd: c4(l.qtd * f), preco: sobre > 0 ? c2(custo * (1 + sobre / 100)) : 0, unidade: f > 1 ? 'un' : l.unidade };
}

// "Maria 120", "João Silva 16 99999-0000 85,50", "Ana; 1.250,00": o valor é o último número da linha, o telefone é o número com 10 ou 11 algarismos.
export function lerDevedores(texto) {
  return String(texto || '').split(/\r?\n/).map((t) => t.trim()).filter(Boolean).slice(0, 1000).map((linha) => {
    let r = linha.replace(/[\t;|]+/g, ' ').replace(/R\$\s*/gi, ' ').replace(/\s+/g, ' ').trim(), valor = null, telefone = null;
    const v = /(?:^|[\s:=–-])(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:reais)?$/i.exec(r);
    if (v && !/^\d{8,}$/.test(v[1]) && !/\d{4,5}[-\s]\d{4}$/.test(r)) { const s = v[1]; valor = c2(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s); r = r.slice(0, v.index).trim(); }
    const f = /(?:\+?55\s*)?\(?\d{2}\)?\s*\d{4,5}[-\s]?\d{4}(?!\d)/.exec(r); if (f) { telefone = f[0].trim(); r = (r.slice(0, f.index) + ' ' + r.slice(f.index + f[0].length)).replace(/\s+/g, ' ').trim(); }
    const nome = r.replace(/^[\s,:=–-]+|[\s,:=–-]+$/g, '').slice(0, 120);
    return { linha, nome, telefone, valor, erro: !nome || /^\d+$/.test(nome) ? 'falta o nome' : !(valor > 0) ? 'falta o valor' : valor > 1e6 ? 'confira o valor' : null };
  });
}
// o mesmo cliente já existe? Pelo telefone (8 últimos algarismos) ou pelo nome igual
// telefone com o mesmo DDD manda; pelo nome, só se o telefone não for de outra pessoa
export const achaCliente = (l, clientes) => { const n = liso(l.nome), vivos = clientes.filter((c) => c.ativo !== false); return clientes.find((c) => mesmoFone(c.telefone, l.telefone) === 'sim') || vivos.find((c) => liso(c.nome) === n && (!l.telefone || !c.telefone || mesmoFone(c.telefone, l.telefone))) || null; };
