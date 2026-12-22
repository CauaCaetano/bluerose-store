// Só para a proposta: a loja troca tudo pelo painel.
const p = (id, nome, medida, reais, unidade, estoque) => ({ id: 'ex-' + id, nome, medida, preco_centavos: reais * 100, unidade, estoque, foto: new URL(`../fotos/ex-${id}.webp`, import.meta.url).href });
export const PECAS = [
  p('soleira', 'Soleira para porta', '80 x 14 cm, 2 cm de espessura', 75, 'unidade', 12), p('pingadeira', 'Pingadeira para janela', '17 cm de largura, com friso', 85, 'metro', null),
  p('nicho', 'Nicho para banheiro', '60 x 30 cm, fundo de 10 cm', 390, 'unidade', 3), p('prateleira', 'Prateleira de pedra', '60 x 20 cm, borda reta', 140, 'unidade', 5),
  p('tabua', 'Tábua de servir', '40 x 20 cm, polida', 120, 'unidade', 8), p('tampo', 'Tampo redondo para mesa', '60 cm de diâmetro', 420, 'unidade', 2)];
export const PRECOS = { Granito: 65000, 'Mármore': 95000, Quartzo: 140000, Quartzito: 160000, cuba: 15000, cooktop: 15000, borda: 6000, instalacao: 35000 };
