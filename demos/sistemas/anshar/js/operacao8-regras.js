// Anshar · parte 8 (47-operacao8.sql): contas puras, sem tela.

export const CUSTOS = { pedagio: 'Pedágio', estacionamento: 'Estacionamento', hora_extra: 'Hora extra', noturno: 'Adicional noturno', combustivel: 'Combustível', outro: 'Outro' };
export const SIT_COMPRA = { pendente: 'Esperando a gestão', aprovada: 'Aprovada, falta comprar', recusada: 'Recusada', comprada: 'Comprada', cancelada: 'Cancelada' };
export const SIT_OC = { aberta: 'Aberta', andamento: 'Em andamento', resolvida: 'Resolvida' };
export const SERVICOS_EQ = { manutencao: 'Manutenção', calibracao: 'Calibração', validade: 'Validade' };
export const PROBLEMAS = { menos: 'Veio a menos', errado: 'Veio errado', quebrado: 'Veio quebrado' };
const n = (v) => Number(v) || 0;
const r3 = (v) => Math.round((v + Number.EPSILON) * 1000) / 1000;

// o que está abaixo do mínimo em cada carro e quanto o depósito consegue mandar (o primeiro carro da lista leva primeiro)
export function repor(d) {
  const sobra = Object.fromEntries((d.itens || []).map((i) => [i.id, Math.max(0, n(i.deposito))]));
  return (d.locais || []).map((l) => ({ ...l, linhas: (d.itens || []).filter((i) => n(i.min?.[l.id]) > 0 && n(i.min[l.id]) > n(i.locais?.[l.id])).map((i) => {
    const falta = r3(n(i.min[l.id]) - n(i.locais?.[l.id])), manda = r3(Math.min(falta, sobra[i.id])); sobra[i.id] = r3(sobra[i.id] - manda);
    return { item_id: i.id, nome: i.nome, unidade: i.unidade, tem: n(i.locais?.[l.id]), minimo: n(i.min[l.id]), falta, manda };
  }) }));
}
export const abaixoNoDeposito = (d) => (d.itens || []).filter((i) => n(i.min_deposito) > 0 && n(i.min_deposito) > n(i.deposito)).map((i) => ({ item_id: i.id, nome: i.nome, unidade: i.unidade, tem: n(i.deposito), minimo: n(i.min_deposito), falta: r3(n(i.min_deposito) - n(i.deposito)) }));

// tanque cheio a tanque cheio: os litros e o valor do primeiro registro são o que já estava no tanque e ficam de fora
export function consumo(registros) {
  const l = [...(registros || [])].sort((a, b) => n(a.hodometro) - n(b.hodometro));
  if (l.length < 2) return null;
  const km = n(l.at(-1).hodometro) - n(l[0].hodometro), litros = l.slice(1).reduce((a, x) => a + n(x.litros), 0), valor = l.slice(1).reduce((a, x) => a + n(x.valor), 0);
  return km > 0 && litros > 0 ? { km, litros: r3(litros), valor: Math.round(valor * 100) / 100, kml: Math.round((km / litros) * 100) / 100, custoKm: Math.round((valor / km) * 100) / 100 } : null;
}
export function consumoGeral(carros) {
  const l = (carros || []).map((c) => consumo(c.registros)).filter(Boolean); if (!l.length) return null;
  const km = l.reduce((a, x) => a + x.km, 0), litros = l.reduce((a, x) => a + x.litros, 0), valor = l.reduce((a, x) => a + x.valor, 0);
  return { km, litros: r3(litros), valor: Math.round(valor * 100) / 100, kml: Math.round((km / litros) * 100) / 100, custoKm: Math.round((valor / km) * 100) / 100 };
}

// "12.000", "12000 BTU" e "12.000" viram 12000
export const btuNum = (v) => Number(String(v ?? '').replace(/\D/g, '')) || 0;
// vale a menor faixa que cobre o aparelho; acima da maior faixa não muda o preço
export function precoFaixa(tabela, itemId, btu) {
  const b = btuNum(btu); if (!b || !itemId) return null;
  const f = (tabela || []).filter((x) => x.item_id === itemId && n(x.ate_btu) >= b).sort((x, y) => n(x.ate_btu) - n(y.ate_btu))[0];
  return f ? n(f.preco) : null;
}

// material já reservado por outros serviços, em frase
export function textoReserva(reservas, itemId, pedidoId, nome, quer) {
  const l = (reservas || []).filter((r) => r.item_id === itemId && r.pedido_id !== pedidoId); if (!l.length) return '';
  const res = l.reduce((a, r) => a + n(r.qtd), 0), livre = Math.max(0, n(l[0].fisico) - res);
  const q = (v) => String(r3(v)).replace('.', ',');
  return `${nome}: ${q(res)} já reservado para o pedido ${l.map((r) => r.numero).join(', ')}. Livre para este serviço: ${q(livre)}${n(quer) > livre ? ', não dá para tudo' : ''}.`;
}
// o que ainda falta chegar de um pedido de compra (linhas repetidas do mesmo produto somam)
export function faltaChegar(c) {
  const m = new Map();
  for (const i of c?.itens || []) { const x = m.get(i.item_id); if (x) x.qtd = r3(x.qtd + n(i.qtd)); else m.set(i.item_id, { item_id: i.item_id, qtd: n(i.qtd), custo: n(i.custo) }); }
  return [...m.values()].map((x) => { const veio = n(c.p8_recebido?.[x.item_id]); return { ...x, veio, falta: r3(Math.max(0, x.qtd - veio)) }; });
}
