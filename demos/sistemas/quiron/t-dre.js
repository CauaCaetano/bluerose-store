// Quíron · DRE por área: cartões, tabela, participação na receita, gráfico de 6 meses e indicadores. Regime de caixa.
// Tudo sai do mesmo cálculo (quiron_dre): cartões, tabela e gráfico somam igual, e o último mês do gráfico é o mesmo número do cartão.
import { esc, brl, brlCurto, ico, iso, MESES, paraCsv, baixar, escalaEixo } from './util.js?v=14';
import { S, tem, rpc, falha, buscar } from './dados.js?v=14';
import { refazer } from './forms.js?v=14';

const AREAS = [['clinica', 'Clínica', 'esteto', '#0a7a64'], ['banho', 'Banho e Tosa', 'tesoura', '#e9a24b'], ['loja', 'Loja', 'loja', '#8f86e0']];
const ZERO = { receita: 0, custos: 0, despesas: 0, vendas: 0 };
const D = { mes: iso(new Date()).slice(0, 7), area: '', comp: false, ms: [], mapa: {}, nVendas: 0, chave: '' };

const permitidas = () => AREAS.filter(([k]) => tem(k));
const alvo = () => permitidas().filter(([k]) => !D.area || k === D.area);
const linhasDo = (m, areas) => areas.map(([k]) => (D.mapa[m] || []).find((x) => x.area === k) || { area: k, ...ZERO });
const soma = (ls) => ls.reduce((t, x) => ({ receita: t.receita + Number(x.receita), custos: t.custos + Number(x.custos), despesas: t.despesas + Number(x.despesas), vendas: t.vendas + Number(x.vendas) }), { ...ZERO });
const resultado = (t) => t.receita - t.custos - t.despesas;
const margem = (t) => (t.receita > 0 ? (resultado(t) / t.receita) * 100 : null);
const pctTxt = (v) => (v == null || !isFinite(v) ? '—' : v.toFixed(1).replace('.', ',') + '%');
const fim = (m) => { const [a, n] = m.split('-').map(Number); return iso(new Date(a, n, 0)); };
const meses6 = (mes) => { const [a, n] = mes.split('-').map(Number); return [...Array(6)].map((_, i) => iso(new Date(a, n - 1 - (5 - i), 1)).slice(0, 7)); };
const nomeMes = (m) => MESES[+m.slice(5) - 1];
const abrevMes = (m) => nomeMes(m).slice(0, 3);
const varTxt = (v, a) => { const d = ((v - a) / Math.abs(a)) * 100; return `${d >= 0 ? '▲ +' : '▼ '}${d.toFixed(1).replace('.', ',')}%`; };
const cor = (k) => AREAS.find(([x]) => x === k)[3];

function cartoes(t, ant) {
  const r = resultado(t), rAnt = ant ? resultado(ant) : null;
  const cmp = (v, a) => (D.comp && a ? `<small class="cmp">Mês anterior: ${brl(a)} · ${varTxt(v, a)}</small>` : '');
  return `<div class="kpis dre-k">
    <div class="kpi k-azul">${ico('moedas')}<div><small>Receita total</small><b>${brl(t.receita)}</b>${cmp(t.receita, ant?.receita)}</div></div>
    <div class="kpi k-verm">${ico('caixa')}<div><small>Custos</small><b>${brl(t.custos)}</b>${cmp(t.custos, ant?.custos)}</div></div>
    <div class="kpi k-laranja">${ico('cartao')}<div><small>Despesas</small><b>${brl(t.despesas)}</b>${cmp(t.despesas, ant?.despesas)}</div></div>
    <div class="kpi k-verde">${ico('grafico')}<div><small>Resultado</small><b>${brl(r)}</b><em class="${r < 0 ? 'neg' : ''}">Margem: ${pctTxt(margem(t))}</em>${cmp(r, rAnt)}</div></div></div>`;
}
function tabela(t) {
  const ls = linhasDo(D.mes, alvo());
  const linha = (x) => { const a = AREAS.find(([k]) => k === x.area); const res = resultado(x); return `<tr><td><span class="ar"><i style="background:${a[3]}"></i>${ico(a[2])}${esc(a[1])}</span></td><td class="n">${brl(x.receita)}</td><td class="n">${brl(x.custos)}</td><td class="n">${brl(x.despesas)}</td><td class="n ${res < 0 ? 'verm-t' : 'verde-t'}"><b>${brl(res)}</b></td><td class="n"><span class="rotulo">${pctTxt(margem(x))}</span></td></tr>`; };
  return `<section class="card"><div class="card-t">${ico('grafico')} DRE (${esc(nomeMes(D.mes))}/${esc(D.mes.slice(0, 4))})<small class="sub" title="As despesas gerais (aluguel, energia...) são divididas entre as áreas na proporção da receita de cada uma.">Regime de caixa · despesas gerais rateadas pela receita</small></div>
    <div class="tab-rolagem"><table class="t dre-t"><thead><tr><th>Área</th><th class="n">Receita</th><th class="n">Custos</th><th class="n">Despesas</th><th class="n">Resultado</th><th class="n">Margem</th></tr></thead><tbody>
    ${ls.map(linha).join('')}
    <tr class="tot"><td>${D.area ? 'Total da área' : 'Total'}</td><td class="n">${brl(t.receita)}</td><td class="n">${brl(t.custos)}</td><td class="n">${brl(t.despesas)}</td><td class="n"><b>${brl(resultado(t))}</b></td><td class="n"><span class="rotulo">${pctTxt(margem(t))}</span></td></tr></tbody></table></div>${contaCompleta()}</section>`;
}
// conta completa: cada linha por área, com o total na última coluna (abre e fecha, sem mudar a tabela de cima)
function contaCompleta() {
  const al = alvo(), ls = linhasDo(D.mes, al);
  const v = (x, k) => (k === 'resultado' ? resultado(x) : Number(x[k] || 0));
  const L = [['Receita bruta', 'bruta', 'Vendas a preço cheio, antes do desconto'], ['Descontos dados', 'descontos', 'Descontos das vendas do mês'], ['Receita líquida', 'receita', 'Bruta menos descontos'], ['Custo dos produtos', 'produtos', 'Custo de cada item vendido'], ['Comissões', 'comissoes', 'Comissão dos profissionais'], ['Taxas de cartão', 'taxas', 'Crédito, débito e Pix, pela taxa de Configurações'], ['Perdas e uso interno', 'perdas', 'Produto perdido ou usado na clínica, ao custo'], ['Custos', 'custos', 'Produtos, comissões, taxas e perdas'], ['Despesas', 'despesas', 'Só as pagas no mês; a geral é dividida pela receita'], ['Resultado', 'resultado', 'Receita líquida menos custos e despesas']];
  const destaque = ['receita', 'custos', 'resultado'];
  return `<details class="dre-conta"><summary>Ver a conta completa (cada linha por área)</summary><div class="tab-rolagem"><table class="t dre-t conta"><thead><tr><th>Linha</th>${al.map(([, n]) => `<th class="n">${esc(n)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>${L.map(([nome, k, dica]) => { const tot = ls.reduce((s, x) => s + v(x, k), 0); return `<tr class="${destaque.includes(k) ? 'tot' : ''}"><td>${esc(nome)}<small class="sub" style="display:block">${esc(dica)}</small></td>${ls.map((x) => `<td class="n">${brl(v(x, k))}</td>`).join('')}<td class="n"><b>${brl(tot)}</b></td></tr>`; }).join('')}</tbody></table></div></details>`;
}
function donut() {
  const todas = permitidas(); const ls = linhasDo(D.mes, todas); const tot = soma(ls).receita;
  const R = 70, Cc = 2 * Math.PI * R; let off = 0, arcos = '';
  ls.forEach((x, i) => { const len = tot > 0 ? (Number(x.receita) / tot) * Cc : 0; arcos += `<circle cx="90" cy="90" r="${R}" fill="none" stroke="${todas[i][3]}" stroke-width="30" stroke-dasharray="${len.toFixed(2)} ${(Cc - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 90 90)"/>`; off += len; });
  const svg = `<svg class="donut" viewBox="0 0 180 180" role="img" aria-label="Participação de cada área na receita">${tot > 0 ? arcos : `<circle cx="90" cy="90" r="${R}" fill="none" stroke="#e5ebee" stroke-width="30"/>`}<text x="90" y="86" text-anchor="middle" font-size="12.5" font-weight="800" fill="#102846">${esc(brlCurto(tot))}</text><text x="90" y="103" text-anchor="middle" font-size="13" fill="#4a5a68">Receita total</text></svg>`;
  const leg = todas.map(([k, n, , c], i) => { const x = ls[i]; return `<div class="leg-l"><i style="background:${c}"></i><span><b>${esc(n)}</b><small>${brl(x.receita)} · ${tot > 0 ? pctTxt(Number(x.receita) / tot * 100) : '—'}</small></span></div>`; }).join('');
  return `<section class="card"><div class="card-t">${ico('grafico')} Participação na receita</div><div class="donut-w">${svg}<div class="leg-d">${leg}</div></div></section>`;
}
function grafico() {
  const al = alvo(); const pts = D.ms.map((m) => { const t = soma(linhasDo(m, al)); return { m, rec: t.receita, sai: t.custos + t.despesas, res: resultado(t) }; });
  const W = 660, H = 250, ml = 66, mr = 8, mt = 14, mb = 36, iw = W - ml - mr, ih = H - mt - mb;
  const maxV = Math.max(1, ...pts.map((p) => Math.max(p.rec, p.sai, p.res)));
  const hi = escalaEixo(maxV).topo, lo = Math.min(0, ...pts.map((p) => p.res));
  const Y = (v) => mt + ih - (ih * (v - lo)) / (hi - lo);
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = lo + ((hi - lo) * i) / 4; g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="#e5ebee"/><text x="${ml - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" font-size="16" fill="#4a5a68">${esc(brlCurto(v))}</text>`; }
  const cw = iw / pts.length, bw = Math.min(26, cw * 0.3), zero = Y(0);
  pts.forEach((p, i) => {
    const cx = ml + cw * (i + 0.5), yR = Y(p.rec), yS = Y(p.sai), sel = p.m === D.mes;
    g += `<rect x="${(cx - bw - 2).toFixed(1)}" y="${yR.toFixed(1)}" width="${bw}" height="${Math.max(0, zero - yR).toFixed(1)}" rx="4" fill="#0a7a64"><title>Receita de ${esc(nomeMes(p.m))}: ${esc(brl(p.rec))}</title></rect>`;
    g += `<rect x="${(cx + 2).toFixed(1)}" y="${yS.toFixed(1)}" width="${bw}" height="${Math.max(0, zero - yS).toFixed(1)}" rx="4" fill="#e9a24b"><title>Custos e despesas de ${esc(nomeMes(p.m))}: ${esc(brl(p.sai))}</title></rect>`;
    g += `<text x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="16" font-weight="${sel ? 800 : 600}" fill="${sel ? '#102846' : '#4a5a68'}">${esc(abrevMes(p.m))}/${esc(p.m.slice(0, 4))}</text>`;
  });
  g += `<polyline points="${pts.map((p, i) => `${(ml + cw * (i + 0.5)).toFixed(1)},${Y(p.res).toFixed(1)}`).join(' ')}" fill="none" stroke="#102846" stroke-width="2.2"/>`;
  pts.forEach((p, i) => { g += `<circle cx="${(ml + cw * (i + 0.5)).toFixed(1)}" cy="${Y(p.res).toFixed(1)}" r="4" fill="#fff" stroke="#102846" stroke-width="2"><title>Resultado de ${esc(nomeMes(p.m))}: ${esc(brl(p.res))}</title></circle>`; });
  return `<section class="card"><div class="card-t">${ico('grafico')} Receita x Despesas (últimos 6 meses)</div>
    <div class="graf-leg"><span><i style="background:#0a7a64"></i>Receita</span><span><i style="background:#e9a24b"></i>Custos e despesas</span><span><i class="ln"></i>Resultado</span></div>
    <svg class="dre-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Receita, custos e despesas e resultado dos últimos 6 meses">${g}</svg></section>`;
}
function indicadores() {
  const todas = permitidas(); const tudo = soma(linhasDo(D.mes, todas));
  const tg = D.nVendas > 0 ? tudo.receita / D.nVendas : null;
  const porArea = todas.map(([k, n]) => { const x = linhasDo(D.mes, [[k, n]])[0]; return [n, Number(x.vendas) > 0 ? Number(x.receita) / Number(x.vendas) : null]; });
  return `<section class="card"><div class="card-t">${ico('tag')} Indicadores do período</div>
    <div class="lin"><span><b>Ticket médio (geral)</b></span><b>${tg == null ? '—' : brl(tg)}</b></div>
    ${porArea.map(([n, v]) => `<div class="lin"><span>Ticket médio · ${esc(n)}</span><b>${v == null ? '—' : brl(v)}</b></div>`).join('')}
    <p class="sub">Ticket = receita ÷ vendas pagas no mês.</p></section>`;
}
function acoes() {
  return `<section class="card"><div class="card-t">${ico('zap')} Ações rápidas</div><div class="acoes-dre">
    <a class="bt" href="#/financeiro?aba=despesas" data-ir="#/financeiro?aba=despesas">${ico('arquivo')} Ver despesas</a>
    <a class="bt" href="#/financeiro?aba=resumo" data-ir="#/financeiro?aba=resumo">${ico('troca')} Fluxo de caixa</a>
    <button type="button" class="bt" data-acao="csv">${ico('baixar')} Exportar planilha</button></div></section>`;
}
function exportar() {
  if (!D.mapa[D.mes]) return;
  const as = alvo(); const ls = linhasDo(D.mes, as); const tot = soma(ls); const dec = (v) => String(Math.round(Number(v) * 100) / 100).replace('.', ',');
  const pc = (t) => (margem(t) == null ? '' : margem(t).toFixed(1).replace('.', ','));
  const l = (nome, f) => [nome, ...ls.map(f), f(tot)];
  baixar(`quiron-dre-${D.mes}.csv`, paraCsv(['Linha', ...as.map(([, n]) => n), 'Total'], [
    l('Receita', (x) => dec(x.receita)), l('Custos', (x) => dec(x.custos)), l('Despesas', (x) => dec(x.despesas)), l('Resultado', (x) => dec(resultado(x))), l('Margem (%)', (x) => pc(x)), l('Vendas', (x) => String(x.vendas)),
  ]));
}

export default {
  render() {
    const meses = [...Array(12)].map((_, i) => iso(new Date(new Date().getFullYear(), new Date().getMonth() - i, 1)).slice(0, 7));
    const cab = `<div class="cab"><div><h1>DRE por área</h1><p>Quanto cada área ganha, depois de custos e despesas.</p></div><div class="dir">
      <label class="cp"><span class="so-leitor">Mês</span><select data-f="mes" aria-label="Mês">${meses.map((v) => `<option value="${v}" ${D.mes === v ? 'selected' : ''}>${nomeMes(v)} de ${v.slice(0, 4)}</option>`).join('')}</select></label>
      <button type="button" class="bt" data-acao="comparar" aria-pressed="${D.comp}">${ico('troca')} Comparar com mês anterior</button>
      <button type="button" class="bt bt-pri" data-acao="csv">${ico('baixar')} Exportar DRE</button></div></div>`;
    if (!D.mapa[D.mes]) return `${cab}<p class="vazio">Calculando…</p>`;
    const al = alvo(), t = soma(linhasDo(D.mes, al)), ant = D.ms[4] ? soma(linhasDo(D.ms[4], al)) : null;
    const atual = D.mes === iso(new Date()).slice(0, 7);
    const filtro = `<div class="chips dre-f" role="group" aria-label="Filtrar por área"><button type="button" aria-pressed="${!D.area}" data-acao="area" data-v="">Todas as áreas</button>${permitidas().map(([k, n, ic]) => `<button type="button" aria-pressed="${D.area === k}" data-acao="area" data-v="${k}">${ico(ic)} ${esc(n)}</button>`).join('')}</div>`;
    const aviso = atual ? `<span class="aviso-pq">${ico('i')} Mês em aberto: vendas até hoje, despesa do mês inteiro.</span>` : '';
    return `${cab}${cartoes(t, ant)}<div class="dre-linha">${filtro}${aviso}</div><div class="dre-g1">${tabela(t)}${donut()}</div><div class="dre-g2">${grafico()}${indicadores()}${acoes()}</div>`;
  },
  async depois() {
    const k = D.mes + '|' + S.D.vendas.length + '|' + S.D.comissoes.length;
    if (D.chave === k) return; D.chave = k;
    try {
      const ms = meses6(D.mes);
      const res = await Promise.all(ms.map((m) => rpc('quiron_dre', { p_espaco: S.espaco, p_ini: m + '-01', p_fim: fim(m) })));
      const mapa = {}; ms.forEach((m, i) => { mapa[m] = (res[i] || []).filter((x) => tem(x.area)).map((x) => ({ area: x.area, receita: Number(x.receita), custos: Number(x.custos), despesas: Number(x.despesas), vendas: Number(x.vendas), bruta: Number(x.bruta || 0), descontos: Number(x.descontos || 0), taxas: Number(x.taxas || 0), produtos: Number(x.produtos || 0), comissoes: Number(x.comissoes || 0), perdas: Number(x.perdas || 0) })); });
      const [ya, na] = D.mes.split('-').map(Number);
      const vs = await buscar('vendas', (q) => q.eq('status', 'paga').gte('data', iso(new Date(ya, na - 1, 0))).lt('data', iso(new Date(ya, na, 2))));
      D.nVendas = vs.filter((v) => iso(new Date(v.data)).slice(0, 7) === D.mes).length;
      D.ms = ms; D.mapa = mapa; refazer();
    } catch (e) { D.chave = ''; falha(e); }
  },
  muda(el) { if (el.dataset.f === 'mes') { D.mes = el.value; D.chave = ''; refazer(); } },
  clique(acao, el) {
    if (acao === 'area') { D.area = el.dataset.v || ''; refazer(); }
    else if (acao === 'comparar') { D.comp = !D.comp; refazer(); }
    else if (acao === 'csv') exportar();
  },
};
