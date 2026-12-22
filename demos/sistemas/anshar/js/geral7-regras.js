// Anshar · geral, parte 7 (43-geral7.sql): contas e textos sem tela.
const min = (h) => { const [a, b] = String(h).split(':').map(Number); return a * 60 + b; };
export const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const horas = (m) => (m % 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m / 60}h`);
export const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const diaMais = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// semana de uma pessoa: horas marcadas dentro da jornada (horários sobrepostos contam uma vez) e buracos de 30 minutos ou mais
export function ocupacao(pessoa, segunda, padrao, buracoMin = 30) {
  const j = pessoa.jornada || padrao;
  if (!j) return null;
  const blocos = j.pausa_ini ? [[min(j.ini), min(j.pausa_ini)], [min(j.pausa_fim), min(j.fim)]] : [[min(j.ini), min(j.fim)]];
  const dias = []; let total = 0, ocupado = 0, fora = 0;
  for (let n = 0; n < 7; n++) {
    const dia = diaMais(segunda, n), semana = new Date(dia + 'T12:00:00Z').getUTCDay(), trabalha = j.dias.includes(semana);
    const m = (pessoa.marcados || []).filter((x) => x.dia === dia).map((x) => [min(x.ini), min(x.ini) + Number(x.min)]).sort((a, b) => a[0] - b[0]);
    const juntos = []; for (const [a, b] of m) { const u = juntos[juntos.length - 1]; if (u && a <= u[1]) u[1] = Math.max(u[1], b); else juntos.push([a, b]); }
    let dentro = 0, cabe = 0; const buracos = [];
    if (trabalha) for (const [bi, bf] of blocos) {
      cabe += bf - bi; let de = bi;
      for (const [a, b] of juntos) { const x = Math.max(a, bi), y = Math.min(b, bf); if (y <= x) continue; dentro += y - x; if (x - de >= buracoMin) buracos.push([hm(de), hm(x)]); de = Math.max(de, y); }
      if (bf - de >= buracoMin) buracos.push([hm(de), hm(bf)]);
    }
    const todo = juntos.reduce((s, [a, b]) => s + b - a, 0);
    total += cabe; ocupado += dentro; fora += todo - dentro;
    if (trabalha || todo) dias.push({ dia, semana, trabalha, cabe, ocupado: dentro, fora: todo - dentro, buracos });
  }
  return { total, ocupado, fora, pct: total ? Math.round((ocupado * 100) / total) : 0, dias };
}

export const textoNota = (x, brl) => [`Cliente: ${x.cliente || 'não informado'}`, `CPF/CNPJ: ${x.documento || 'não informado'}`, `Endereço: ${x.endereco || 'não informado'}`,
  `Descrição: ${x.descricao}`, `Valor: ${brl(x.total)}`, `Pedido ${x.numero}, entregue em ${String(x.dia).split('-').reverse().join('/')}`].join('\n');

const FORMAS = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', boleto: 'Boleto', transferencia: 'Transferência', outro: 'Outro' };
const O_QUE = { 'lancamento.valor': 'Valor do lançamento', 'lancamento.vencimento': 'Vencimento', 'lancamento.forma': 'Forma de pagamento', 'lancamento.pagamento': 'Data do pagamento', 'lancamento.estorno': 'Estornou o lançamento',
  'lancamento.apagou': 'Apagou o lançamento', 'pedido.total': 'Total do pedido', 'pedido.desconto': 'Desconto do pedido', 'pedido.apagou': 'Apagou o pedido', 'item_pedido.preco': 'Preço do item no pedido', 'item_pedido.tirou': 'Tirou item do pedido', 'item.preco': 'Preço no cadastro' };
export const oQue = (h) => O_QUE[`${h.alvo}.${h.campo}`] || h.campo;
export function valorTxt(h, v, brl) {
  if (v == null) return '';
  if (h.campo === 'vencimento') return String(v).split('-').reverse().join('/');
  if (h.campo === 'forma') return FORMAS[v] || v;
  if (h.campo === 'pagamento') { const d = new Date(String(v).replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')); return Number.isNaN(+d) ? v : d.toLocaleDateString('pt-BR'); }
  return brl(v);
}
