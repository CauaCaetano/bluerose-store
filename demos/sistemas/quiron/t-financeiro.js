// Quíron · Financeiro: resumo do mês, vendas, despesas e cobranças de pacote
import { esc, brl, ico, iso, dataBR, dataHoraBR, numIn, janela, campo, seleciona, confirma, toast, MESES } from './util.js?v=10';
import { S, tem, pet, tutor, buscar, inserir, alterar, apagar, falha } from './dados.js?v=10';
import { refazer } from './forms.js?v=10';

let aba = 'resumo'; const X = { desp: [], sig: '' }; const FORMA = { pix: 'Pix', credito: 'Crédito', debito: 'Débito', dinheiro: 'Dinheiro', outro: 'Outro' };
const AREA = { clinica: 'Clínica', banho: 'Banho e tosa', loja: 'Loja', geral: 'Geral' };
const mes = () => iso(new Date()).slice(0, 7);
function resumo() {
  const m = mes(); const vs = S.D.vendas.filter((v) => v.status === 'paga' && iso(new Date(v.data)).startsWith(m)); const rec = vs.reduce((s, v) => s + Number(v.total), 0);
  const desp = X.desp.filter((d) => d.data.startsWith(m)).reduce((s, d) => s + Number(d.valor), 0); const com = S.D.comissoes.filter((c) => iso(new Date(c.data)).startsWith(m)).reduce((s, c) => s + Number(c.valor), 0);
  const pend = S.D.cobrancas.filter((c) => c.status === 'pendente'); const porForma = Object.keys(FORMA).map((f) => [f, vs.filter((v) => v.forma === f).reduce((s, v) => s + Number(v.total), 0)]).filter((x) => x[1] > 0);
  return `<div class="kpis"><div class="kpi k-verde">${ico('moedas')}<div><small>Receita do mês</small><b>${brl(rec)}</b></div></div><div class="kpi k-verm">${ico('arquivo')}<div><small>Despesas lançadas</small><b>${brl(desp)}</b></div></div><div class="kpi k-laranja">${ico('pessoas')}<div><small>Comissões</small><b>${brl(com)}</b></div></div><div class="kpi k-azul">${ico('grafico')}<div><small>Sobra estimada</small><b>${brl(rec - desp - com)}</b></div></div></div>
  <div class="g-2"><section class="card"><div class="card-t">${ico('cartao')} Como o dinheiro entrou</div>${porForma.map(([f, v]) => `<div class="lin"><span>${FORMA[f]}</span><b>${brl(v)}</b></div>`).join('') || '<p class="vazio">Sem vendas no mês.</p>'}</section><section class="card"><div class="card-t">${ico('alerta')} Cobranças de pacote em aberto</div>${pend.map((c) => `<div class="lin"><span>${esc(pet(S.D.assinaturas_pet.find((a) => a.id === c.assinatura_id)?.pet_id)?.nome || '')} · vence ${esc(dataBR(c.vencimento))}</span><b>${brl(c.valor)}</b></div>`).join('') || '<p class="vazio">Nenhuma.</p>'}</section></div>`;
}
function vendas() {
  return `<div class="card"><div class="tab-rolagem"><table class="t"><thead><tr><th>Data</th><th>Tutor</th><th>Pet</th><th>Forma</th><th>Situação</th><th class="n">Total</th></tr></thead><tbody>${S.D.vendas.slice(0, 150).map((v) => `<tr><td>${esc(dataHoraBR(v.data))}</td><td>${esc(tutor(v.tutor_id)?.nome || 'Balcão')}</td><td>${esc(pet(v.pet_id)?.nome || '')}</td><td>${esc(FORMA[v.forma])}</td><td><span class="rotulo ${v.status === 'paga' ? 'r-verde' : v.status === 'orcamento' ? 'r-amb' : 'r-verm'}">${{ paga: 'Paga', orcamento: 'Orçamento', cancelada: 'Cancelada' }[v.status]}</span></td><td class="n"><b>${brl(v.total)}</b></td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Sem vendas.</td></tr>'}</tbody></table></div></div>`;
}
function despesas() {
  return `<div class="card"><div class="card-t">${ico('arquivo')} Despesas <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="nova-desp">${ico('mais')} Nova despesa</button></div><div class="tab-rolagem"><table class="t"><thead><tr><th>Data</th><th>Descrição</th><th>Área</th><th class="n">Valor</th><th></th></tr></thead><tbody>${X.desp.map((d) => `<tr><td>${esc(dataBR(d.data))}</td><td>${esc(d.descricao)}</td><td>${esc(AREA[d.area])}</td><td class="n">${brl(d.valor)}</td><td class="n"><button class="bt bt-peq" data-acao="edita-desp" data-id="${esc(d.id)}" aria-label="Editar">${ico('lapis')}</button></td></tr>`).join('') || '<tr><td colspan="5" class="vazio">Nenhuma despesa lançada. Lance aluguel, energia e salários para o DRE ficar completo.</td></tr>'}</tbody></table></div><p class="sub">"Geral" (aluguel, energia...) é dividida entre as áreas no DRE, na proporção da receita.</p></div>`;
}
export default {
  render({ q }) {
    if (q.get('aba')) aba = q.get('aba'); const abas = [['resumo', 'Resumo do mês'], ['vendas', 'Vendas'], ['despesas', 'Despesas']];
    return `<div class="cab"><div><h1>Financeiro</h1><p>${esc(MESES[new Date().getMonth()])} de ${new Date().getFullYear()}.</p></div></div><div class="abas" role="tablist">${abas.map(([v, n]) => `<button role="tab" aria-selected="${aba === v}" data-acao="aba" data-v="${v}">${n}</button>`).join('')}</div>${{ resumo, vendas, despesas }[aba]()}`;
  },
  async depois() { try { const d = await buscar('despesas', (q) => q.order('data', { ascending: false })); const s = JSON.stringify(d); if (s !== X.sig) { X.sig = s; X.desp = d; refazer(); } } catch (e) { /* segue sem despesas */ } },
  async clique(acao, el) {
    if (acao === 'aba') { aba = el.dataset.v; refazer(); } else if (acao === 'nova-desp' || acao === 'edita-desp') form(X.desp.find((x) => x.id === el.dataset.id));
  },
};
function form(d) {
  janela({ titulo: d ? 'Editar despesa' : 'Nova despesa', salvar: 'Salvar',
    corpo: `${campo('Descrição', 'desc', d?.descricao, { req: 1, max: 200 })}<div class="grade2">${campo('Valor (R$)', 'v', d ? String(d.valor).replace('.', ',') : '', { req: 1, extra: 'inputmode="decimal"' })}${campo('Data', 'data', d?.data || iso(new Date()), { tipo: 'date', req: 1 })}</div>${seleciona('Área', 'area', Object.entries(AREA).filter(([k]) => k === 'geral' || tem(k)), d?.area || 'geral')}`,
    extra: d ? '<button type="button" class="bt bt-per" data-apagar>Apagar</button>' : '',
    onSalvar: async (f) => { const x = { descricao: f.desc.value.trim(), valor: numIn(f.v.value), data: f.data.value, area: f.area.value }; if (d) await S.sb.from('quiron_despesas').update(x).eq('id', d.id).eq('espaco', S.espaco).then((r) => { if (r.error) throw new Error(r.error.message); }); else await S.sb.from('quiron_despesas').insert({ ...x, espaco: S.espaco }).then((r) => { if (r.error) throw new Error(r.error.message); }); X.sig = ''; refazer(); toast('Despesa salva.'); } })
    .addEventListener('click', async (e) => { if (e.target.closest('[data-apagar]') && await confirma('Apagar esta despesa?', 'Apagar', true)) { try { await S.sb.from('quiron_despesas').delete().eq('id', d.id).eq('espaco', S.espaco); X.sig = ''; document.querySelector('.jan-fundo')?.fechar?.(); refazer(); } catch (x) { falha(x); } } });
}
