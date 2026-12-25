// Anshar · geral, parte 6 (35-geral6.sql): regras sem tela, para ler e testar fácil. Vale para todos os ramos.
// Mensagens prontas do WhatsApp, motivos da perda, tempo da OS, texto da nota da prefeitura, a frase de onde vem cada número e a fila sem internet.
import { brl, dataBR, plural } from './util.js';

const nome1 = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const ola = (n) => (nome1(n) ? `Olá, ${nome1(n)}!` : 'Olá!');

// ---------------------------------------------------------------- 1 · cobrança dos contratos
// mensagem de quem está em atraso: valor, há quantos dias e o Pix, sem juros inventados
export function msgAtraso(c, { empresa, pix } = {}) {
  const contas = c.contas || [], uma = contas.length === 1, dias = Number(c.dias) || 0;
  const oque = uma ? `“${contas[0].descricao}”, que venceu em ${dataBR(contas[0].vencimento)}` : `${contas.length} contas em aberto, a mais antiga de ${dataBR(contas[0]?.vencimento)}`;
  return `${ola(c.nome)} Aqui é da ${empresa}. Consta ${oque}, no total de ${brl(c.total)}${dias > 0 ? ` (${plural(dias, 'dia', 'dias')} de atraso)` : ''}.${pix ? ` Chave Pix: ${pix}.` : ''} Se já pagou, é só mandar o comprovante que a gente dá baixa.`;
}
// aviso de renovação para o cliente
export const msgRenovar = (k, { empresa } = {}) => `${ola(k.cliente)} Aqui é da ${empresa}. O contrato ${k.numero} (${k.titulo}) vence em ${dataBR(k.fim)}. Vamos renovar para não ficar sem as visitas? Se quiser mudar alguma coisa, me fale.`;
// aviso do reajuste anual: valor de hoje, percentual, valor novo e desde quando
export const msgReajuste = (k, { empresa } = {}) => `${ola(k.cliente)} Aqui é da ${empresa}. O contrato ${k.numero}${k.titulo ? ` (${k.titulo})` : ''} faz o reajuste anual em ${dataBR(k.em)}: a mensalidade passa de ${brl(k.valor)} para ${brl(k.novo)} (${pctTxt(k.pct)}). Qualquer dúvida, me chame por aqui.`;
export const COMO = { automatico: 'Automático', manual: 'Manual', renovacao: 'Na renovação' };
export const novoValor = (v, pct) => Math.round(Number(v || 0) * (1 + Number(pct || 0) / 100) * 100) / 100;
export const quando = (d) => (d < 0 ? `há ${plural(-d, 'dia', 'dias')}` : d === 0 ? 'hoje' : `em ${plural(d, 'dia', 'dias')}`);

// ---------------------------------------------------------------- 2 · estoque por local
export const TIPO_MOV = { leva: 'Levou do depósito', devolve: 'Devolveu ao depósito', baixa_os: 'Usou na OS', volta_os: 'Voltou da OS', contagem: 'Contagem', acerto: 'Acerto' };
// o que o carro leva: linhas com quantidade maior que zero, sem repetir o mesmo produto ou lote
export function linhasLevar(l) {
  const m = new Map();
  for (const x of l || []) { const q = Number(String(x.qtd ?? '').replace(',', '.')); if (!(q > 0) || !(x.item_id || x.dd_lote_id)) continue; const k = x.dd_lote_id ? 'd' + x.dd_lote_id : `${x.item_id}|${x.lote_id || ''}`; const a = m.get(k); m.set(k, { ...x, qtd: Math.round(((a?.qtd || 0) + q) * 1000) / 1000 }); }
  return [...m.values()];
}

// ---------------------------------------------------------------- 3 · resultado e tempo da OS
export function tempoTxt(min) {
  const m = Math.round(Number(min) || 0); if (!m) return '—';
  const h = Math.floor(m / 60), r = m % 60; return h ? `${h} h${r ? ` ${String(r).padStart(2, '0')}` : ''}` : `${r} min`;
}
export const margemPct = (x) => (Number(x.recebido) > 0 ? `${(Math.round((Number(x.margem) / Number(x.recebido)) * 1000) / 10).toLocaleString('pt-BR')}%` : '—');
// de onde vem cada número, numa frase cada
export const FONTES = {
  recebido: 'Soma do que já entrou no caixa pelos serviços entregues no período, mais as mensalidades de contrato pagas no período.',
  material: 'Produtos que saíram do estoque nesses serviços, pelo custo de entrada gravado no pedido (o que você pagou ao fornecedor).',
  comissao: 'Comissão calculada pelas regras de Comissões sobre cada serviço entregue, a mesma que aparece no extrato de cada pessoa.',
  margem: 'Recebido menos material menos comissão. Aluguel, combustível e outras contas da empresa não entram aqui.',
  tempo: 'Da chegada ao local (ou de quando tocou em Começar) até a saída (ou até marcar como pronto), na média das OS que têm os dois horários.',
};

// ---------------------------------------------------------------- 4 · funil de orçamentos
export const MOTIVOS_PERDA = [['preco', 'Achou caro'], ['outro_lugar', 'Fechou com outra empresa'], ['desistiu', 'Desistiu'], ['prazo', 'Demorou demais'], ['sem_peca', 'Sem peça ou material'], ['outro', 'Outro motivo']];
export const nomeMotivo = (k) => (k === 'link' ? 'Recusou pelo link' : k === 'sem' ? 'Sem motivo' : MOTIVOS_PERDA.find((x) => x[0] === k)?.[1] || 'Outro motivo');
export const msgLembrete = (o, { empresa } = {}) => `${ola(o.cliente)} Aqui é da ${empresa}. Passando para saber se ficou alguma dúvida no orçamento ${o.numero} (${o.titulo}), de ${brl(o.total)}. Se quiser, já deixo a data reservada.`;
export const pctTxt = (v) => (v == null ? '—' : `${Number(v).toLocaleString('pt-BR')}%`);

// ---------------------------------------------------------------- 5 · concluídos sem receber
export const msgSemReceber = (x, { empresa, pix } = {}) => `${ola(x.cliente)} Aqui é da ${empresa}. O serviço ${x.numero} (${x.titulo}) foi entregue em ${dataBR(x.concluido_em)} e ainda falta acertar ${brl(x.falta)}.${pix ? ` Chave Pix: ${pix}.` : ''} Se já pagou, me mande o comprovante, por favor.`;

// ---------------------------------------------------------------- 6 · nota da prefeitura
export const SEM_NOTA = 'Este documento não é nota fiscal.';
export const notaTexto = (n) => (String(n || '').trim() ? `Nota fiscal de serviço emitida na prefeitura: nº ${String(n).trim()}.` : SEM_NOTA);
export const notaValida = (n) => { const t = String(n || '').trim(); return !t || (t.length <= 30 && /^[0-9A-Za-z./ -]+$/.test(t)); };

// ---------------------------------------------------------------- fila sem internet (chegada e saída da OS): cada item guarda quem fez; só sobe o da pessoa logada
export const daFila = (l, eu) => (Array.isArray(l) ? l.filter((x) => x && x.eu && x.eu === eu) : []);
export const naFila = (l, item) => [...(Array.isArray(l) ? l : []).filter((x) => !(x.eu === item.eu && x.pedido === item.pedido && x.qual === item.qual)), item].slice(-200);
