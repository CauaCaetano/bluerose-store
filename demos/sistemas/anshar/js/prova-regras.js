// Contas puras da lista colada na página de venda e na tela "Trazer do caderno": tira a data de cada linha, separa quem deve de serviço com prazo e soma. Sem tela (testes/prova.test.mjs).
import { lerDevedores } from './trazer-regras.js';
import { dataISO, semAc } from './importar-ler.js';
const dois = (n) => String(n).padStart(2, '0');
// "10/12", "10/12/26" ou "2026-12-10" em qualquer ponto da linha; sem ano, vale o mais perto de hoje
export function tirarData(linha, hoje) {
  const m = /(?:^|[\s,;|(])(?:(\d{4})-(\d\d)-(\d\d)|(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?)(?=$|[\s,;|)])/.exec(linha); if (!m) return { resto: linha, data: null };
  let a = m[1] || m[6], me = Number(m[2] || m[5]), d = Number(m[3] || m[4]); if (a && a.length === 2) a = '20' + a;
  if (!a) { const y = Number(hoje.slice(0, 4)), perto = [y - 1, y, y + 1].map((x) => [x, Math.abs(Date.UTC(x, me - 1, d) - Date.parse(hoje))]).sort((p, q) => p[1] - q[1])[0]; a = perto[0]; }
  const u = new Date(Date.UTC(Number(a), me - 1, d)); if (u.getUTCMonth() !== me - 1 || u.getUTCDate() !== d) return { resto: linha, data: null };
  return { resto: (linha.slice(0, m.index) + ' ' + linha.slice(m.index + m[0].length)).replace(/\b(vence|venceu|vencimento|para|até|dia|em)\s*$/i, ' ').replace(/\s+/g, ' ').trim(), data: `${a}-${dois(me)}-${dois(d)}` };
}
export function separar(texto, hoje) {
  return String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 1000).map((linha) => {
    const { resto, data } = tirarData(linha, hoje), [x] = lerDevedores(resto); if (x && !x.erro) return { tipo: 'deve', linha, nome: x.nome, telefone: x.telefone, valor: x.valor, data };
    return data && x?.nome && !/^\d+$/.test(x.nome) && !(x.valor > 0) ? { tipo: 'prazo', linha, nome: x.nome, data } : { tipo: 'ruim', linha, erro: x?.erro || 'falta o nome' };
  });
}
export function contar(l, hoje) {
  const devem = l.filter((x) => x.tipo === 'deve').sort((a, b) => b.valor - a.valor), dias = (d) => Math.round((Date.parse(hoje) - Date.parse(d)) / 864e5), prazos = l.filter((x) => x.tipo === 'prazo').map((x) => ({ ...x, dias: dias(x.data) })).sort((a, b) => (a.data < b.data ? -1 : 1)), r2 = (v) => Math.round(v * 100) / 100;
  return { devem, prazos, ruins: l.filter((x) => x.tipo === 'ruim').map((x) => x.linha), total: r2(devem.reduce((s, x) => s + x.valor, 0)), vencido: r2(devem.filter((x) => x.data && x.data < hoje).reduce((s, x) => s + x.valor, 0)), atrasados: prazos.filter((x) => x.dias > 0).length, semana: prazos.filter((x) => x.dias <= 0 && x.dias >= -7).length };
}
// planilha com cabeçalho: acha nome, telefone, valor e data; sem cabeçalho, junta as células de cada linha
const COL = { valor: /\b(valor|deve|devendo|saldo|debito|total|aberto|preco)\b/, data: /\b(venc|vencimento|data|prazo|entrega|dia)\b/, telefone: /\b(tel|telefone|celular|whats|whatsapp|fone|contato)\b/, nome: /\b(nome|cliente|devedor|servico|descricao|pessoa|fregues|titulo)\b/ };
export function planilhaEmLinhas(linhas) {
  const lim = (linhas || []).filter((l) => l.some((c) => String(c ?? '').trim())), cab = lim.slice(0, 5).findIndex((l) => { const s = l.map(semAc); return s.some((c) => COL.nome.test(c)) && s.some((c) => COL.valor.test(c) || COL.data.test(c)); });
  const dataBR = (v) => { const d = dataISO(v); return /^\d{4}-\d\d-\d\d$/.test(d) ? d.split('-').reverse().join('/') : ''; }, num = (v) => { const s = String(v ?? '').replace(/R\$\s*/i, '').trim(); if (!s) return ''; const n = Number(/,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s); return n > 0 ? n.toFixed(2).replace('.', ',') : ''; };
  if (cab < 0) return lim.slice(0, 1000).map((l) => l.map((c) => String(c ?? '').trim()).filter(Boolean).join(' '));
  const s = lim[cab].map(semAc), i = {}; for (const k of ['data', 'telefone', 'valor', 'nome']) i[k] = s.findIndex((c, n) => COL[k].test(c) && !Object.values(i).includes(n));
  return lim.slice(cab + 1).map((l) => { const g = (k) => (i[k] >= 0 ? l[i[k]] : ''), n = String(g('nome') ?? '').trim(), v = num(g('valor')), d = dataBR(g('data')); return n && !/^total/i.test(n) && (v || d) ? [n, String(g('telefone') ?? '').trim(), d, v].filter(Boolean).join(' ') : ''; }).filter(Boolean).slice(0, 1000);
}
// "Portão do Carlos" -> Carlos; sem nome de gente na linha, o serviço entra em "Cliente a confirmar"
export const clienteDo = (s) => /\s(?:d[oae]s?|para(?: [oa])?)\s+(\p{Lu}[^\d]{1,60})$/u.exec(s)?.[1].trim() || 'Cliente a confirmar';
// quanto sobra no mês com quatro números aproximados
// De um produto conhecido: por quanto vende e quanto gasta. Volta quanto fica de cada R$ 100, null se o gasto está em branco
export function ficaDe(vende, custa) { if (!(vende > 0)) return { falta: true }; if (custa === null) return { fica: null }; if (custa >= vende) return { erro: 'Nesse produto o gasto é igual ou maior que o preço. Confira os dois números.' }; return { fica: (vende - custa) / vende * 100 }; }
export function contaMes({ dia, dias, fica, fixo }) { if (!(dia > 0) || !(fica > 0) || !(dias > 0)) return { falta: true }; if (fica > 100) return { erro: 'De cada R$ 100, o que fica não passa de R$ 100. Confira esse número.' }; if (dias > 31) return { erro: 'O mês tem no máximo 31 dias. Confira esse número.' };
  const vende = dia * dias, bruto = vende * fica / 100; return { vende, bruto, fixo, sobra: bruto - fixo, empate: Math.ceil(fixo / (fica / 100) / dias), subiu: vende * (100 - fica) / 1000 }; }
