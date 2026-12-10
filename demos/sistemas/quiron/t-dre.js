// Quíron · DRE por área (Clínica, Banho e Tosa, Loja) e por mês, regime de caixa
import { esc, brl, ico, iso, MESES, paraCsv, baixar } from './util.js?v=1';
import { S, tem, rpc, falha } from './dados.js?v=1';
import { refazer } from './forms.js?v=1';

const AREAS = [['clinica', 'Clínica'], ['banho', 'Banho e Tosa'], ['loja', 'Loja']];
const D = { mes: iso(new Date()).slice(0, 7), dados: null, serie: null, chave: '' };
const fim = (m) => { const [a, n] = m.split('-').map(Number); return iso(new Date(a, n, 0)); };
const pct = (a, b) => (b > 0 ? (a / b * 100).toFixed(1).replace('.', ',') + '%' : '—');
function tabela() {
  const as = AREAS.filter(([k]) => tem(k)); const L = (k) => D.dados.find((x) => x.area === k) || { receita: 0, custos: 0, despesas: 0, vendas: 0 };
  const lin = (nome, f, cls = '') => `<tr class="${cls}"><td>${nome}</td>${as.map(([k]) => `<td class="n">${f(L(k))}</td>`).join('')}<td class="n"><b>${f(as.reduce((s, [k]) => { const x = L(k); return { receita: s.receita + Number(x.receita), custos: s.custos + Number(x.custos), despesas: s.despesas + Number(x.despesas), vendas: s.vendas + Number(x.vendas) }; }, { receita: 0, custos: 0, despesas: 0, vendas: 0 }))}</b></td></tr>`;
  const bruto = (x) => x.receita - x.custos, res = (x) => x.receita - x.custos - x.despesas;
  return `<div class="card"><div class="tab-rolagem"><table class="t"><thead><tr><th>${esc(MESES[+D.mes.slice(5) - 1])} de ${esc(D.mes.slice(0, 4))}</th>${as.map(([, n]) => `<th class="n">${n}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
  ${lin('Receita (vendas pagas)', (x) => brl(x.receita))}${lin('(-) Custos: produtos e comissões', (x) => brl(x.custos))}${lin('= Lucro bruto', (x) => brl(bruto(x)))}${lin('(-) Despesas (diretas e rateio das gerais)', (x) => brl(x.despesas))}${lin('= Resultado', (x) => brl(res(x)))}${lin('Margem', (x) => pct(res(x), Number(x.receita)))}${lin('Vendas no mês', (x) => x.vendas)}</tbody></table></div>
  <p class="sub">Regime de caixa: conta o que foi vendido e pago no mês. As despesas gerais (aluguel, energia...) são divididas entre as áreas na proporção da receita de cada uma.</p></div>`;
}
function serie() {
  const s = D.serie; const max = Math.max(...s.map((x) => Math.abs(x.v)), 1);
  return `<section class="card"><div class="card-t">${ico('grafico')} Resultado dos últimos 6 meses</div><div class="barras" role="img" aria-label="Resultado por mês">${s.map((x) => `<div class="b ${x.m === D.mes ? 'hoje' : ''}">${esc(brl(x.v).replace(',00', ''))}<i style="height:${Math.max(3, Math.round(Math.abs(x.v) / max * 140))}px;${x.v < 0 ? 'background:#e07a73' : ''}"></i></div>`).join('')}</div><div class="barras-eixo">${s.map((x) => `<span>${esc(MESES[+x.m.slice(5) - 1].slice(0, 3))}</span>`).join('')}</div></section>`;
}
export default {
  render() {
    const meses = [...Array(12)].map((_, i) => { const d = new Date(new Date().getFullYear(), new Date().getMonth() - i, 1); return iso(d).slice(0, 7); });
    return `<div class="cab"><div><h1>DRE</h1><p>Quanto cada área ganha, depois de custos e despesas.</p></div><div class="dir"><label class="cp"><span class="so-leitor">Mês</span><select data-f="mes" aria-label="Mês">${meses.map((v) => `<option value="${v}" ${D.mes === v ? 'selected' : ''}>${MESES[+v.slice(5) - 1]} de ${v.slice(0, 4)}</option>`).join('')}</select></label><button class="bt" data-acao="csv">${ico('baixar')} Baixar planilha</button></div></div>${D.dados ? `<div class="g-31">${tabela()}${D.serie ? serie() : ''}</div>` : '<p class="vazio">Calculando…</p>'}`;
  },
  async depois() {
    const k = D.mes + '|' + S.D.vendas.length + '|' + S.D.comissoes.length; if (D.chave === k) return;
    try {
      D.dados = await rpc('quiron_dre', { p_espaco: S.espaco, p_ini: D.mes + '-01', p_fim: fim(D.mes) });
      const [a, n] = D.mes.split('-').map(Number); const ms = [...Array(6)].map((_, i) => iso(new Date(a, n - 1 - (5 - i), 1)).slice(0, 7));
      D.serie = await Promise.all(ms.map(async (m) => { const r = await rpc('quiron_dre', { p_espaco: S.espaco, p_ini: m + '-01', p_fim: fim(m) }); return { m, v: r.filter((x) => tem(x.area)).reduce((s, x) => s + Number(x.receita) - Number(x.custos) - Number(x.despesas), 0) }; }));
      D.chave = k; refazer();
    } catch (e) { falha(e); }
  },
  muda(el) { if (el.dataset.f === 'mes') { D.mes = el.value; D.chave = ''; D.dados = null; refazer(); } },
  clique(acao) {
    if (acao !== 'csv' || !D.dados) return;
    const as = AREAS.filter(([k]) => tem(k)); const L = (k) => D.dados.find((x) => x.area === k) || { receita: 0, custos: 0, despesas: 0, vendas: 0 };
    const linhas = [['Receita', 'receita'], ['Custos', 'custos'], ['Despesas', 'despesas'], ['Vendas', 'vendas']].map(([n, c]) => [n, ...as.map(([k]) => String(L(k)[c]).replace('.', ','))]);
    linhas.push(['Resultado', ...as.map(([k]) => String(Number(L(k).receita) - Number(L(k).custos) - Number(L(k).despesas)).replace('.', ','))]);
    baixar(`quiron-dre-${D.mes}.csv`, paraCsv(['Linha', ...as.map(([, n]) => n)], linhas));
  },
};
