// Comissão de afiliado do Mercado Livre. Tetos da venda direta; a indireta paga metade.
export const TETO = { moda: { antes: 16, h24: 8, d7: 6 }, casa: { antes: 12, h24: 8, d7: 6 }, tec: { antes: 5, h24: 5, d7: 3 } };
const paga = (dir, ind, p) => (dir * p + ind * p / 2) / 100;
export function afiliado({ cat, dir, ind, mais }) {
  const t = TETO[cat], antes = paga(dir, ind, t.antes), h24 = paga(dir, ind, t.h24), d7 = paga(dir, ind, t.d7) * (1 + mais / 100);
  return { antes, h24, d7, empate: (t.h24 / t.d7 - 1) * 100, melhor: Math.abs(h24 - d7) < 0.005 ? 'igual' : h24 > d7 ? 'h24' : 'd7' };
}
// Quanto o vendedor pode dar de ganho extra, em % do preço, e ainda ficar com o mínimo
export function vendedor({ preco, custo, taxa, frete, imp, min }) {
  const sobra = preco - custo - frete - preco * (taxa + imp) / 100;
  return { sobra, limite: Math.max(0, Math.floor((sobra - min) / preco * 1000) / 10) };
}
// "1.234,56", "1234.56", "3.000" e "R$ 50" viram número
export function numero(t) {
  let s = String(t).replace(/[^\d.,-]/g, ''); if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return Number(s);
}
