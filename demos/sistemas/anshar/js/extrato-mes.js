// O mês pelo extrato do banco: contas puras, sem tela (testes/extrato-mes.test.mjs).
const liso = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase(), c2 = (v) => Math.round(v * 100) / 100;
// dinheiro que só muda de lugar: aplicação, resgate e conta da mesma pessoa não é venda nem gasto
const GIRO = /\b(APLICACAO|APLIC|RESGATE|RESG|CDB|RDB|POUPANCA|INVEST\w*|COFRINHO|CAIXINHA|MESMA TITULARIDADE|ENTRE CONTAS|BB RENDE FACIL|REND FACIL)\b/;
const G = [
  ['Impostos', 'Impostos', /\b(DAS|SIMPLES NACIONAL|DARF|DAE|GPS|INSS|FGTS|ISS|ICMS|IPTU|IPVA|RECEITA FED\w*|TRIBUTO\w*|IMPOSTO\w*|PREFEITURA|SEFAZ)\b/],
  ['Banco e maquininha', 'Taxas', /\b(TARIFA\w*|TAR|TAXA\w*|IOF|JUROS|JRS|ANUIDADE|CESTA|ENCARGO\w*|MORA|MANUTENCAO DE CONTA|ANTECIPACAO)\b/],
  ['Salários', 'Salários', /\b(SALARIO\w*|FOLHA|PGTO SALARIO|PRO ?LABORE|FERIAS|RESCISAO|ADIANTAMENTO)\b/],
  ['Aluguel', 'Aluguel', /\b(ALUGUEL|IMOBILIARIA|LOCACAO|CONDOMINIO)\b/],
  ['Luz, água, telefone e internet', 'Contas da casa', /\b(ENERGIA|LUZ|CPFL|ENEL|CEMIG|LIGHT|COPEL|ELETRO\w*|EQUATORIAL|ENERGISA|NEOENERGIA|CELESC|SABESP|SANEPAR|COPASA|SANEAMENTO|AGUA|VIVO|CLARO|TIM|OI|TELEFONICA|INTERNET|TELECOM)\b/],
  ['Combustível', 'Combustível', /\b(POSTO|COMBUST\w*|GASOLINA|IPIRANGA|SHELL|PETROBRAS|DIESEL)\b/],
  ['Fatura do cartão', 'Outros', /\b(FATURA|PGTO CARTAO|PAGAMENTO CARTAO|CARTAO DE CREDITO|CARTAO CREDITO)\b/],
  ['Boletos', 'Mercadoria', /\b(BOLETO\w*|TITULO\w*|COBRANCA|BLOQUETO|PAGAMENTO DE CONTA|PGTO CONTA)\b/],
  ['Saque', 'Outros', /\b(SAQUE\w*)\b/],
  ['Compras no débito', 'Outros', /\b(COMPRA\w*|DEBITO|POS|ELO|MAESTRO)\b/],
  ['Pix e transferências', 'Outros', /\b(PIX|TED|DOC|TRANSF\w*|TRANSFERENCIA)\b/]];
export const grupoDe = (desc) => { const d = liso(desc); return G.find((g) => g[2].test(d)) || ['Outros gastos', 'Outros']; };
export const ehGiro = (desc) => GIRO.test(liso(desc));
// linhas do banco -> cada uma com chave própria (repetir o arquivo dá a mesma chave), grupo e se conta ou não
export function prepara(linhas) {
  const n = new Map(); return linhas.map((x) => { const b = `${x.conta || ''}|${x.data}|${x.valor}|${liso(x.descricao).slice(0, 80)}`, k = (n.get(b) || 0) + 1; n.set(b, k); const g = grupoDe(x.descricao); return { k: `${b}|${k}`, dia: x.data, valor: c2(x.valor), texto: String(x.descricao || '').slice(0, 120), grupo: g[0], categoria: g[1], fora: ehGiro(x.descricao) }; });
}
export const mesesDe = (l) => [...new Set(l.map((x) => x.dia.slice(0, 7)))].sort().reverse();
export function doMes(l, mes) {
  const m = l.filter((x) => x.dia.startsWith(mes)), v = m.filter((x) => !x.fora), entrou = c2(v.reduce((a, x) => a + (x.valor > 0 ? x.valor : 0), 0)), saiu = c2(v.reduce((a, x) => a + (x.valor < 0 ? -x.valor : 0), 0)), g = new Map();
  for (const x of v) if (x.valor < 0) { const y = g.get(x.grupo) || { nome: x.grupo, total: 0, l: [] }; y.total = c2(y.total - x.valor); y.l.push(x); g.set(x.grupo, y); }
  const dias = m.map((x) => x.dia).sort(); return { entrou, saiu, sobrou: c2(entrou - saiu), de: dias[0], ate: dias.at(-1), grupos: [...g.values()].map((y) => ({ ...y, l: y.l.sort((a, b) => a.valor - b.valor) })).sort((a, b) => b.total - a.total), entradas: v.filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor), fora: m.filter((x) => x.fora) };
}
