// Contas puras da parte 10: fila de mensagens, passar o dia e lista de compra.
const soDia = (t) => (t ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(t)) : '');
export const diaDoPedido = (p) => soDia(p.agendado) || p.prazo || '';
const somaDia = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// quem chamar hoje: contas vencidas (uma linha por cliente), retornos e quem tem hora amanhã. marcados: [{tipo, ref, dia}]
export function montarFila({ lancamentos = [], clientes = [], pedidos = [], marcados = [], hoje, cobra = true, vende = true }) {
  const cli = new Map(clientes.map((c) => [c.id, c])), ja = new Map(marcados.map((m) => [m.tipo + m.ref, m.dia])), fila = [];
  const poe = (tipo, ref, c, x) => fila.push({ tipo, ref, chave: tipo + ref, cliente_id: c.id, nome: c.nome, telefone: c.telefone || '', chamado: ja.get(tipo + ref) || null, ...x });
  if (cobra) {
    const g = new Map();
    for (const l of lancamentos) if (l.tipo === 'entrada' && !l.pago_em && l.vencimento <= hoje && cli.has(l.cliente_id)) g.set(l.cliente_id, [...(g.get(l.cliente_id) || []), l]);
    for (const [id, l] of g) { l.sort((a, b) => a.vencimento.localeCompare(b.vencimento)); poe('cobranca', id, cli.get(id), { contas: l, total: Math.round(l.reduce((s, x) => s + Number(x.valor), 0) * 100) / 100, desde: l[0].vencimento }); }
  }
  if (vende) {
    for (const c of clientes) if (c.ativo && c.retorno && c.retorno <= hoje) poe('retorno', c.id, c, { nota: c.retorno_nota || '', desde: c.retorno });
    const amanha = somaDia(hoje, 1);
    for (const p of pedidos) if (['fila', 'fazendo'].includes(p.etapa) && p.agendado && soDia(p.agendado) === amanha && cli.has(p.cliente_id)) poe('lembrete', p.id, cli.get(p.cliente_id), { pedido: p });
  }
  return fila;
}
export const faltam = (fila, fora = new Set()) => fila.filter((x) => !x.chamado && x.telefone && !fora.has(x.chave));

const faixa = (p) => { const a = new Date(p.agendado).getTime(); return [a, a + (p.duracao || 60) * 60000]; };
export const comecou = (p) => p.etapa !== 'fila' || !!p.chegou_em || !!p.inicio_em;
// o dia de quem faltou, com o que bate no horário de quem assume (e entre os próprios)
export function diaDeQuem(pedidos, de, para, dia) {
  const doDia = (u) => pedidos.filter((p) => p.responsavel === u && ['fila', 'fazendo', 'pronto'].includes(p.etapa) && diaDoPedido(p) === dia);
  const ocupado = para ? doDia(para).filter((p) => p.agendado) : [];
  return doDia(de).sort((a, b) => String(a.agendado || '9').localeCompare(String(b.agendado || '9'))).map((p) => {
    let bate = null;
    if (p.agendado) { const [a, b] = faixa(p); bate = ocupado.find((o) => { const [c, d] = faixa(o); return a < d && c < b; }) || null; }
    return { p, comecou: comecou(p), bate };
  });
}

const qtd = (n) => String(Math.round(Number(n) * 1000) / 1000).replace('.', ',');
export function textoCompra({ empresa, fornecedor, itens, vale = 0 }) {
  const nome = String(fornecedor || '').trim();
  return [`Olá${nome ? ', ' + nome : ''}! Aqui é da ${empresa}. Preciso de:`, ...itens.map((i) => `- ${qtd(i.qtd)} ${i.unidade || 'un'} de ${i.nome}${i.codigo ? ` (${i.codigo})` : ''}`),
    vale > 0 ? `Tenho vale de R$ ${Number(vale).toFixed(2).replace('.', ',')} com vocês, para abater.` : '', 'Pode me passar o preço e o prazo?'].filter(Boolean).join('\n');
}
