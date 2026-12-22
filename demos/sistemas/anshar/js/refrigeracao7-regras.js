// Anshar · refrigeração parte 7: contas sem tela (PMOC do mês por aparelho, mensagem do novo horário, nomes).
import { rotinasDoMes } from './refrigeracao-regras.js';

export const TIPOS_DOC = [['art', 'ART'], ['trt', 'TRT'], ['contrato', 'Contrato'], ['laudo_ar', 'Laudo de qualidade do ar'], ['pmoc', 'Plano PMOC assinado'], ['outro', 'Outro documento']];
export const nomeDoc = (t) => TIPOS_DOC.find((x) => x[0] === t)?.[1] || 'Documento';
export const SIT_DOC = { vencido: 'Vencido', vencendo: 'Vence em breve', em_dia: 'Em dia', sem_prazo: 'Sem vencimento' };
export const ACOES_FERR = { entrega: 'Entregue a', devolucao: 'Devolvida por', transferencia: 'Passada para', quebrada: 'Marcada como quebrada', extraviada: 'Marcada como extraviada', recuperada: 'Consertada ou achada', emprestimo: 'Emprestada ao cliente', retorno_cliente: 'Voltou do cliente' };

// número em kg ou psi: "0,5" → 0,5; sem zeros sobrando
export const num = (n) => (n == null ? '' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(Number(n)));
export const kg = (n) => `${num(n)} kg`;

// um aparelho no mês: feito (todas as rotinas do mês marcadas como feito ou não se aplica), parcial ou falta
export function situacaoAparelho(x, aparelho) {
  const rot = rotinasDoMes(x.contrato, x.data), ult = {};
  for (const m of x.marcas || []) if ((m.aparelho || null) === (aparelho || null)) ult[m.rotina] = m;
  const ok = rot.filter((r) => ult[r.t] && ult[r.t].situacao !== 'pendente').length, l = Object.values(ult);
  return { sit: rot.length && ok === rot.length ? 'feito' : l.length ? 'parcial' : 'falta', ok, total: rot.length, ultima: l.map((m) => m.em).sort().at(-1) || null, por: l.at(-1)?.por || null };
}
export function parcialContrato(x) {
  const alvos = x.aparelhos?.length ? x.aparelhos : [{ id: null, nome: 'Sistema todo' }];
  const itens = alvos.map((a) => ({ ...a, ...situacaoAparelho(x, a.id) }));
  const feitos = itens.filter((a) => a.sit === 'feito');
  return { itens, feitos, faltam: itens.filter((a) => a.sit !== 'feito'), total: itens.length };
}

export function msgHorario({ cliente, empresa, titulo, quando }) {
  const d = new Date(quando), f = (o) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o }).format(d);
  return `Olá${cliente ? `, ${String(cliente).trim().split(/\s+/)[0]}` : ''}! Aqui é da ${empresa || 'nossa empresa'}. A visita (${titulo}) ficou para ${f({ weekday: 'long' })}, ${f({ day: '2-digit', month: '2-digit' })}, às ${f({ hour: '2-digit', minute: '2-digit' })}. Pode confirmar?`;
}
