// O que todo comprovante precisa dizer da garantia. CDC, art. 26: 90 dias em serviço de bem durável, mesmo sem prazo escrito.
// CDC, art. 50: a garantia da empresa soma com a da lei, e o papel diz como usar.
export const DIAS_LEI = 90;
export const garantiaDaLei = (dias) => (Number(dias) >= DIAS_LEI ? '' : `${Number(dias) ? 'Além disso, o' : 'O'} consumidor tem a garantia da lei, de 90 dias para reclamar de defeito (Código de Defesa do Consumidor, art. 26).`);
export const comoUsar = (telefone) => `Para usar, mostre este comprovante${telefone ? ` e chame no ${telefone}` : ' à empresa'}. O reparo coberto não tem custo.`;
