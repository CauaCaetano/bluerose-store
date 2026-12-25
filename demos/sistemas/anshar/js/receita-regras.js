// Lê a receita escrita do jeito da cozinha, um ingrediente por linha: "180 g de carne a 32 o kg", "1 pão 1,20", "200 ml leite 5,50 litro". Sem tela (testes/receita.test.mjs).
const UN = { g: 'g', gr: 'g', grama: 'g', gramas: 'g', kg: 'kg', kilo: 'kg', quilo: 'kg', quilos: 'kg', ml: 'ml', l: 'l', lt: 'l', litro: 'l', litros: 'l', un: 'un', und: 'un', unidade: 'un', unidades: 'un', fatia: 'un', fatias: 'un', cada: 'un' };
const POR = { g: 'kg', kg: 'kg', ml: 'l', l: 'l', un: 'un' }, n = (s) => Number(/,/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s), sem = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const mesmo = (a, b) => sem(a.nome) === sem(b.nome) && a.por === b.por;
export const valorDe = (l) => l.qtd * l.preco * (l.un === 'g' || l.un === 'ml' ? 0.001 : 1);
export const somaReceita = (l) => Math.round(l.filter((x) => !x.erro).reduce((a, x) => a + valorDe(x), 0) * 100 + 1e-6) / 100;
const lista = Object.keys(UN).sort((a, b) => b.length - a.length).join('|');
export function lerReceita(texto, sabe = []) {
  return String(texto || '').split(/\r?\n/).map((t) => t.trim()).filter(Boolean).slice(0, 60).map((linha) => {
    let r = linha.replace(/R\$\s*/gi, '').replace(/\s+/g, ' '), un = '', por = '', preco = 0; const q = /^(\d+(?:[.,]\d+)?)\s*/.exec(r); if (!q) return { linha, erro: 'comece pela quantidade, como 180 g' };
    const qtd = n(q[1]); r = r.slice(q[0].length); const u = new RegExp(`^(${lista})(?![\\p{L}])\\.?\\s*`, 'iu').exec(r); if (u) { un = UN[u[1].toLowerCase()]; r = r.slice(u[0].length); } un ||= 'un'; r = r.replace(/^d[eoa]s?\s+/i, '');
    const p = new RegExp(`(?:^|\\s)(?:(?:a|por|=)\\s*)?(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)\\s*(?:reais)?\\s*(?:(?:o|a|por|/)?\\s*(${lista}))?$`, 'i').exec(r);
    if (p) { preco = n(p[1]); por = p[2] ? POR[UN[p[2].toLowerCase()]] : ''; if (p[2] && /^(g|gr|gramas?|ml)$/i.test(p[2])) return { linha, erro: 'ponha o preço do quilo ou do litro' }; r = r.slice(0, p.index); }
    const nome = r.replace(/^[\s,:;-]+|[\s,:;-]+$/g, '').slice(0, 80); if (!nome) return { linha, erro: 'falta o nome' }; if (!(qtd > 0)) return { linha, erro: 'confira a quantidade' };
    if (por && por !== POR[un]) return { linha, erro: `a quantidade está em ${un} e o preço é por ${por}` }; por = POR[un];
    let lembrado = false; if (!p) { const s = sabe.find((x) => mesmo(x, { nome, por })); if (s) { preco = Number(s.preco); lembrado = true; } } if (!(preco > 0)) return { linha, erro: por === 'un' ? 'falta quanto custa cada' : `falta o preço do ${por === 'kg' ? 'quilo' : 'litro'}` };
    return { linha, nome: nome[0].toUpperCase() + nome.slice(1), qtd, un, por, preco, lembrado };
  });
}
const br = (v, c) => Number(v).toLocaleString('pt-BR', c ? { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false } : { maximumFractionDigits: 3, useGrouping: false });
export const escreve = (l) => l.map((x) => `${br(x.qtd)}${x.un === 'un' ? '' : ' ' + x.un} ${x.nome} ${br(x.preco, 1)}${x.por === 'un' ? '' : ' o ' + x.por}`).join('\n');
// ingredientes com preço diferente do que está nos outros pratos
export const mudaram = (l, outros) => { const r = new Map(); for (const x of l) for (const o of outros) if (!x.erro && mesmo(x, o) && Number(o.preco) !== x.preco) r.set(x.nome, (r.get(x.nome) || new Set()).add(o.prato)); return [...r].map(([nome, s]) => ({ nome, pratos: s.size })); };
