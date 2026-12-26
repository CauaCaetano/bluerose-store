// Nota única do mês do MEI: contas puras, sem tela (testes/nota-mes.test.mjs).
// Regra: Resolução CGSN 140/2018, art. 106-C, parágrafo único (Res. 196/2026), a partir de 01/01/2027: uma nota por mês, até o último dia, só com consumidor final pessoa física sem CNPJ, sem o nome de cada um.
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const c2 = (v) => Math.round((Number(v) + 1e-9) * 100) / 100, so = (t) => String(t ?? '').replace(/\D/g, '');
const soDoc = (t) => { const l = String(t ?? '').toUpperCase().replace(/[^0-9A-Z]/g, ''); return /[A-Z]/.test(l) && /^[0-9A-Z]{12}\d{2}$/.test(l) ? l : so(t); }; // CNPJ com letra (desde 31/07/2026) fica inteiro; o resto, só números
export const nomeMes = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
export const ultimoDia = (m) => `${m}-${String(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate()).padStart(2, '0')}`;
export const recado = (tipo, m, n) => `Nota única de ${tipo === 'servicos' ? 'serviços' : 'produtos'} de ${m.slice(5, 7)}/${m.slice(0, 4)}, nº ${n}.`;
const TEM = { servicos: /^Nota de serviço nº|^Nota única de serviços/, produtos: /^Nota única de produtos/ };
// pedidos entregues no mês -> quanto entra na nota de serviço e na de produto; quem tem CNPJ, quem já tem nota e quem está sem CPF ficam separados
export function somaMes({ pedidos, itens, notas = [], fiscais = [], cliente, tipoItem }) {
  const de = (l, k) => l.reduce((m, x) => m.set(x[k], [...(m.get(x[k]) || []), x]), new Map()), I = de(itens, 'pedido_id'), N = de(notas, 'pedido_id'), F = de(fiscais.filter((x) => x.situacao === 'autorizada' || x.situacao === 'pendente'), 'pedido_id');
  const r = { servicos: { total: 0, l: [] }, produtos: { total: 0, l: [] }, empresas: 0, comNota: 0, semDoc: 0 };
  for (const p of pedidos) {
    const t = Number(p.total) || 0; if (p.etapa !== 'concluido' || t <= 0) continue;
    const c = cliente(p.cliente_id); if (soDoc(c?.documento).length === 14) { r.empresas++; continue; }
    const its = I.get(p.id) || [], v = (l) => l.reduce((a, i) => a + Number(i.qtd) * Number(i.preco), 0), serv = its.filter((i) => !i.item_id || tipoItem(i.item_id) === 'servico'), tudo = v(its), ps = tudo > 0 ? c2(t * v(serv) / tudo) : t; // desconto repartido
    const txt = (N.get(p.id) || []).map((x) => x.texto), f = F.get(p.id) || [], ja = { servicos: f.some((x) => x.tipo === 'nfse') || txt.some((x) => TEM.servicos.test(x)), produtos: f.some((x) => x.tipo !== 'nfse') || txt.some((x) => TEM.produtos.test(x)) };
    let entrou = false, pulou = false;
    for (const [k, x] of [['servicos', ps], ['produtos', c2(t - ps)]]) if (x > 0) { if (ja[k]) pulou = true; else { r[k].l.push({ id: p.id, numero: p.numero, dia: p.concluido_em, nome: c?.nome || 'Sem cadastro', valor: x }); r[k].total = c2(r[k].total + x); entrou = true; } }
    if (pulou) r.comNota++; if (entrou && c && !soDoc(c.documento)) r.semDoc++;
  }
  return r;
}
export const textoNota = (tipo, m) => `${tipo === 'servicos' ? 'Serviços prestados' : 'Vendas'} a consumidores finais pessoa física, sem CNPJ, em ${nomeMes(m)}. Documento consolidado do mês, conforme o art. 106-C, parágrafo único, da Resolução CGSN 140/2018.`;
