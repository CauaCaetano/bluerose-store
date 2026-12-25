// Planilha de serviços da própria pessoa: acha as colunas, lê datas e valores e responde quem está na hora, quem deve e quanto sobrou. Sem tela (testes/planilha.test.mjs).
import { semAc, dataISO } from '../demos/sistemas/anshar/js/importar-ler.js';
import { tirarData } from '../demos/sistemas/anshar/js/prova-regras.js';
// [chave, rótulo, cabeçalhos em ordem de preferência]
export const COLUNAS = [
  ['data', 'Data do serviço', [/\bdata d[oe] (servico|atendimento|visita|entrega|venda)\b/, /\b(execucao|realizado|atendimento)\b/, /^data$/, /\bdata\b(?!.*(venc|nasc|pag))/, /^dia$/]],
  ['vence', 'Vencimento', [/\b(venc|vencimento|vence)\b/]],
  ['telefone', 'Telefone', [/\b(whats|whatsapp|celular)\b/, /\b(tel|telefone|fone|contato)\b/]],
  ['custo', 'Quanto gastou', [/\b(custo|custos)\b/, /\b(gasto|gastos|despesa|despesas|material|materiais|pecas?)\b/]],
  ['situacao', 'Pagou ou não', [/\b(situacao|status)\b.*\bpag/, /^(pago|pagou|recebido|quitado)\b/, /\b(situacao|status|pagamento)\b/]],
  ['valor', 'Quanto cobrou', [/\bvalor (total|cobrado|do servico|final)\b/, /^(valor|preco|total)$/, /\b(valor|preco|total|cobrado|orcamento)\b/]],
  ['nome', 'Cliente', [/^(nome do )?cliente$/, /\bcliente\b/, /\b(razao social|nome fantasia|empresa)\b/, /\bnome\b/, /\b(pessoa|fregues|servico|descricao)\b/]],
];
export function acharColunas(cab) { const s = cab.map(semAc), m = {}, usadas = new Set(); for (const [k, , rs] of COLUNAS) for (const r of rs) { const i = s.findIndex((c, n) => c && !usadas.has(n) && r.test(c)); if (i >= 0) { m[k] = i; usadas.add(i); break; } } return m; }
// a linha de títulos está entre as 10 primeiras (muita planilha começa com o nome da empresa)
export function acharCabecalho(linhas) { let melhor = -1, n = 1; linhas.slice(0, 10).forEach((l, i) => { const m = acharColunas(l), q = Object.keys(m).length; if (m.nome != null && (m.data != null || m.valor != null) && q > n) { n = q; melhor = i; } }); return melhor; }
export function dinheiro(v, csv) { let s = String(v ?? '').replace(/R\$|\s/gi, ''); if (!s) return null; if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else if (csv && /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); else s = s.replace(/,(?=\d{3}\b)/g, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * 100) / 100 : null; }
export function dia(v, hoje) { const s = String(v ?? '').trim(); if (!s) return null; const d = dataISO(s); const x = /^\d{4}-\d\d-\d\d$/.test(d) ? d : tirarData(s, hoje).data; if (!x) return null; const u = new Date(`${x}T12:00:00Z`), a = Number(x.slice(0, 4)); return Number.isNaN(+u) || u.toISOString().slice(0, 10) !== x || a < 2000 || a > 2100 ? null : x; }
// true = deve, false = pagou, null = não dá para saber. "Não" só quer dizer que deve quando a coluna pergunta se pagou.
export function deve(v, titulo) { const s = semAc(v), t = semAc(titulo); if (!s) return null; if (/\b(nao pag\w*|nao receb\w*|deve|devendo|devedor|pendente|em aberto|aberto|fiado|atrasad[oa]|vencid[oa]|a receber|falta pagar|inadimplente)\b/.test(s)) return true; const pergunta = /\b(pag\w*|receb\w*|quitad\w*)\b/.test(t); if (pergunta && /^(nao|n)$/.test(s)) return true; if (/\b(pago|paga|pagou|recebid[oa]|quitad[oa]|ok)\b/.test(s) || (pergunta && /^(sim|s|x)$/.test(s))) return false; return null; }
export function registros(linhas, cab, m, hoje, csv) {
  const g = (l, k) => (m[k] >= 0 ? l[m[k]] : ''), tit = m.situacao >= 0 ? linhas[cab][m.situacao] : ''; let fora = 0;
  const r = linhas.slice(cab + 1, cab + 5001).map((l) => { const nome = String(g(l, 'nome') ?? '').trim().slice(0, 120); if (!nome || /^(sub ?)?(total|totais|soma)\b/i.test(nome)) return null; const x = { nome, telefone: String(g(l, 'telefone') ?? '').replace(/\D/g, ''), dia: dia(g(l, 'data'), hoje), vence: dia(g(l, 'vence'), hoje), valor: dinheiro(g(l, 'valor'), csv), custo: dinheiro(g(l, 'custo'), csv), deve: deve(g(l, 'situacao'), tit) }; if (!x.dia && x.valor == null) { fora++; return null; } return x; }).filter(Boolean);
  return { r, fora };
}
export const menosMeses = (hoje, n) => { const [a, m, d] = hoje.split('-').map(Number), u = new Date(Date.UTC(a, m - 1 - n, 1)), fim = new Date(Date.UTC(u.getUTCFullYear(), u.getUTCMonth() + 1, 0)).getUTCDate(); return new Date(Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), Math.min(d, fim))).toISOString().slice(0, 10); };
const r2 = (v) => Math.round(v * 100) / 100, soma = (l, f) => r2(l.reduce((a, x) => a + (f(x) || 0), 0));
// quem não volta há n meses ou mais: vale o serviço mais novo de cada cliente; quem já tem serviço marcado para a frente não entra
export function naHora(r, hoje, n) { const c = new Map(); for (const x of r) { if (!x.dia) continue; const k = semAc(x.nome), a = c.get(k); if (!a) c.set(k, { nome: x.nome, telefone: x.telefone, dia: x.dia, vezes: 1 }); else { a.vezes++; if (x.telefone) a.telefone ||= x.telefone; if (x.dia > a.dia) { a.dia = x.dia; if (x.telefone) a.telefone = x.telefone; } } } const lim = menosMeses(hoje, n); return [...c.values()].filter((x) => x.dia <= lim).sort((a, b) => (a.dia < b.dia ? 1 : -1)); }
export const devedores = (r) => r.filter((x) => x.deve === true && x.valor > 0).sort((a, b) => b.valor - a.valor);
// por mês, só o que já aconteceu. "sobrou" só existe para os serviços com custo anotado
export function meses(r, hoje) { const m = new Map(); for (const x of r) { if (!x.dia || x.dia > hoje || x.valor == null) continue; const k = x.dia.slice(0, 7); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([mes, l]) => { const c = l.filter((x) => x.custo != null); return { mes, n: l.length, valor: soma(l, (x) => x.valor), comCusto: c.length, sobrou: c.length ? r2(soma(c, (x) => x.valor) - soma(c, (x) => x.custo)) : null }; }); }
