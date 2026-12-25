// Caderno sem conta (página /anshar-caderno): contas puras. Uma frase vira venda, gasto, fiado ou serviço. Sem tela (testes/caderno.test.mjs).
import { lerFrase, lerServico, porAlgarismo } from './rapido-regras.js';
import { separar } from './prova-regras.js';
const liso = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
export const diaMais = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const DINHEIRO = /\b(vendi|venda|vendemos|recebi|recebemos|entrou|cobrei|fiado|gastei|gasto|gastamos|paguei|pagamos|comprei|compramos|despesa)\b/;
const QUANDO = /\b(amanha|hoje|domingo|segunda|terca|quarta|quinta|sexta|sabado|meio[- ]dia|\d{1,2} ?(h|hs|horas?)|\d{1,2}(:|h)\d{2}|dia \d{1,2})\b/;
export function lerNota(frase, hoje) {
  let t = porAlgarismo(String(frase || '').replace(/\s+/g, ' ').trim()).slice(0, 240); if (!t) return { erro: '' };
  if (DINHEIRO.test(liso(t))) {
    const ontem = /\bontem\b/i.test(t); if (ontem) t = t.replace(/\bontem\b/i, ' ').replace(/\s+/g, ' ').trim(); const dia = ontem ? diaMais(hoje, -1) : hoje, r = lerFrase(t); if (r.erro != null) return r;
    if (r.tipo === 'venda' && r.forma === 'prazo') return r.descricao === 'Venda' ? { erro: 'Escreva quem ficou devendo. Ex.: fiado 40 Maria' } : { t: 'deve', nome: r.descricao, valor: r.valor, telefone: '', dia };
    return { t: r.tipo, texto: r.descricao, valor: r.valor, dia, ...(r.tipo === 'gasto' ? { categoria: r.categoria } : {}) };
  }
  if (QUANDO.test(liso(t)) && !/\b(deve|devendo|vence|venceu)\b/.test(liso(t))) { const s = lerServico(t, hoje); return s.erro != null ? s : { t: 'serv', texto: s.nome ? `${s.texto} de ${s.nome}` : s.texto, dia: s.dia, hora: s.hora }; }
  const [x] = separar(t.replace(/\b(me deve|deve|devendo)\b/i, ' ').replace(/\s+/g, ' '), hoje);
  if (x?.tipo === 'deve') return { t: 'deve', nome: x.nome, valor: x.valor, telefone: x.telefone || '', dia: hoje, ...(x.data ? { vence: x.data } : {}) };
  if (x?.tipo === 'prazo') return { t: 'serv', texto: x.nome, dia: x.data, hora: '' };
  return { erro: 'Não entendi. Escreva como nos exemplos: vendi 80, gastei 50 de gasolina, Maria deve 120.' };
}
// o mês, quem deve e o que falta fazer
export function somar(l, hoje) {
  const mes = l.filter((x) => (x.t === 'venda' || x.t === 'gasto') && x.dia.slice(0, 7) === hoje.slice(0, 7)), s = (t) => r2(mes.filter((x) => x.t === t).reduce((a, x) => a + x.valor, 0)), entrou = s('venda'), saiu = s('gasto');
  const devem = l.filter((x) => x.t === 'deve').sort((a, b) => b.valor - a.valor), servs = l.filter((x) => x.t === 'serv').sort((a, b) => (a.dia + (a.hora || '99') < b.dia + (b.hora || '99') ? -1 : 1));
  return { entrou, saiu, ficou: r2(entrou - saiu), devem, falta: r2(devem.reduce((a, x) => a + x.valor, 0)), servs, movs: l.filter((x) => x.t === 'venda' || x.t === 'gasto').sort((a, b) => (a.dia === b.dia ? b.em - a.em : a.dia < b.dia ? 1 : -1)) };
}
// o que vai para o sistema: quem deve e serviço viram linhas da lista que o sistema já sabe trazer; venda e gasto vão à parte
const br = (d) => d.split('-').reverse().join('/'), din = (v) => v.toFixed(2).replace('.', ',');
export const linhasLista = (l) => l.filter((x) => x.t === 'deve' || x.t === 'serv').map((x) => (x.t === 'deve' ? [x.nome, x.telefone, x.vence && `vence ${br(x.vence)}`, din(x.valor)].filter(Boolean).join(' ') : `${x.hora ? x.hora.replace(':', 'h') + ' ' : ''}${x.texto} ${br(x.dia)}`));
// vendas somadas por dia (o sistema aceita até 31 dias para trás) e gastos um a um
export function paraLevar(mov, hoje) {
  const lim = diaMais(hoje, -31), dias = new Map(); let velhos = 0;
  for (const x of mov) if (x.t === 'venda') { if (x.dia < lim) { velhos++; continue; } dias.set(x.dia, r2((dias.get(x.dia) || 0) + x.valor)); }
  return { dias: [...dias].sort().map(([dia, valor]) => ({ dia, valor })), gastos: mov.filter((x) => x.t === 'gasto' && x.dia >= lim), velhos: velhos + mov.filter((x) => x.t === 'gasto' && x.dia < lim).length };
}
export const planilha = (l) => '\ufeff' + [['Tipo', 'Dia', 'O que é', 'Valor', 'Telefone'], ...l.map((x) => [{ venda: 'Entrou', gasto: 'Saiu', deve: 'Falta receber', serv: 'Serviço' }[x.t], br(x.vence || x.dia) + (x.hora ? ' ' + x.hora : ''), x.nome || x.texto, x.valor ? din(x.valor) : '', x.telefone || ''])].map((r) => r.map((c) => { let s = String(c); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\r\n');
