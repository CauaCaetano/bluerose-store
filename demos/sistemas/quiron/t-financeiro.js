// Quíron · Financeiro: resumo do mês, vendas, despesas e cobranças de pacote
import { esc, brl, ico, iso, dataBR, dataHoraBR, numIn, janela, campo, seleciona, confirma, toast, MESES } from './util.js?v=14';
import { S, tem, pet, tutor, buscar, inserir, alterar, apagar, falha, pode } from './dados.js?v=14';
import { cobrancaPix } from './t-banho.js?v=14';
import { refazer } from './forms.js?v=14';
import { seloVenda, notaVenda, carregarNotas, MODO } from './nota.js?v=14';

let aba = 'resumo'; const X = { desp: [], sig: '' }; const XN = { sig: '' };
// notas da clínica: só carrega quando a clínica emite (api) ou anota (outro)
async function notasDepois() { if (MODO() !== 'api' && MODO() !== 'outro') return; try { const l = await carregarNotas(); const s = JSON.stringify(l); if (s !== XN.sig) { XN.sig = s; refazer(); } } catch (e) { /* sem notas agora: a tela segue */ } } const FORMA = { pix: 'Pix', credito: 'Crédito', debito: 'Débito', dinheiro: 'Dinheiro', outro: 'Outro' };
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
  const comNota = MODO() === 'api' || MODO() === 'outro';
  return `<div class="card"><div class="tab-rolagem"><table class="t"><thead><tr><th>Data</th><th>Tutor</th><th>Pet</th><th>Forma</th><th>Situação</th>${comNota ? '<th>Nota</th>' : ''}<th class="n">Total</th></tr></thead><tbody>${S.D.vendas.slice(0, 150).map((v) => `<tr><td>${esc(dataHoraBR(v.data))}</td><td>${esc(tutor(v.tutor_id)?.nome || 'Balcão')}</td><td>${esc(pet(v.pet_id)?.nome || '')}</td><td>${esc(FORMA[v.forma])}</td><td><span class="rotulo ${v.status === 'paga' ? 'r-verde' : v.status === 'orcamento' ? 'r-amb' : 'r-verm'}">${{ paga: 'Paga', orcamento: 'Orçamento', cancelada: 'Cancelada' }[v.status]}</span></td>${comNota ? `<td>${seloVenda(v)} <button type="button" class="bt bt-peq" data-acao="nota-venda" data-id="${esc(v.id)}">Ver</button></td>` : ''}<td class="n"><b>${brl(v.total)}</b></td></tr>`).join('') || `<tr><td colspan="${comNota ? 7 : 6}" class="vazio">Sem vendas.</td></tr>`}</tbody></table></div></div>`;
}
function despesas() {
  return `<div class="card"><div class="card-t">${ico('arquivo')} Despesas <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="nova-desp">${ico('mais')} Nova despesa</button></div><div class="tab-rolagem"><table class="t"><thead><tr><th>Data</th><th>Descrição</th><th>Área</th><th class="n">Valor</th><th></th></tr></thead><tbody>${X.desp.map((d) => `<tr><td>${esc(dataBR(d.data))}</td><td>${esc(d.descricao)}</td><td>${esc(AREA[d.area])}</td><td class="n">${brl(d.valor)}</td><td class="n"><button class="bt bt-peq" data-acao="edita-desp" data-id="${esc(d.id)}" aria-label="Editar">${ico('lapis')}</button></td></tr>`).join('') || '<tr><td colspan="5" class="vazio">Nenhuma despesa lançada. Lance aluguel, energia e salários para o DRE ficar completo.</td></tr>'}</tbody></table></div><p class="sub">"Geral" (aluguel, energia...) é dividida entre as áreas no DRE, na proporção da receita.</p></div>`;
}
// ---------------------------------------------------------------- contas a pagar e a receber
const hoje = () => iso(new Date());
const addMes = (d) => { const x = new Date((d || hoje()) + 'T12:00:00'); x.setMonth(x.getMonth() + 1); return iso(x); };
const vencDe = (d) => d.vencimento || d.data;
async function recarregarDesp() { const d = await buscar('despesas', (q) => q.order('data', { ascending: false })); X.sig = JSON.stringify(d); X.desp = d; refazer(); }
// marca como paga na data de hoje (regime de caixa: o DRE conta no mês do pagamento). Se a conta se repete, cria a do mês seguinte.
async function pagar(d) {
  if (!d) return;
  try {
    await alterar('despesas', d.id, { paga: true, data: hoje() });
    let prox = '';
    if (d.repetir) {
      const nova = await inserir('despesas', { descricao: d.descricao, valor: d.valor, area: d.area, data: addMes(vencDe(d)), vencimento: addMes(vencDe(d)), paga: false, repetir: true }, { cache: false });
      await alterar('despesas', d.id, { repetir: false }); prox = ` A próxima, de ${dataBR(nova.vencimento)}, já está em A pagar.`;
    }
    await recarregarDesp(); toast('Conta paga.' + prox);
  } catch (e) { falha(e); }
}
function pagarTab() {
  const h = hoje(), em7 = iso(new Date(Date.now() + 7 * 864e5));
  const aberto = X.desp.filter((d) => d.paga === false).sort((a, b) => String(vencDe(a)).localeCompare(String(vencDe(b))));
  const grupos = [['Vencidas', (v) => v < h, 'r-verm'], ['Vencem hoje', (v) => v === h, 'r-amb'], ['Próximos 7 dias', (v) => v > h && v <= em7, ''], ['Depois', (v) => v > em7, '']];
  const linha = (d) => `<div class="lin pagar-l"><span><b>${esc(d.descricao)}</b><small class="sub"> · ${esc(AREA[d.area] || '')} · vence ${esc(dataBR(vencDe(d)))}${d.repetir ? ' · repete todo mês' : ''}</small></span><span class="cob-acoes"><b>${brl(d.valor)}</b><button type="button" class="bt bt-peq bt-pri" data-acao="paguei" data-id="${esc(d.id)}">${ico('check')} Paguei</button></span></div>`;
  const blocos = grupos.map(([nome, cond, rot]) => { const ls = aberto.filter((d) => cond(vencDe(d))); const tot = ls.reduce((s, d) => s + Number(d.valor), 0);
    return `<section class="card"><div class="card-t">${esc(nome)} <span class="rotulo ${rot}">${ls.length} · ${brl(tot)}</span></div>${ls.map(linha).join('') || '<p class="vazio">Nada aqui.</p>'}</section>`; }).join('');
  return `<div class="btn-par" style="justify-content:flex-end;margin-bottom:12px"><button class="bt bt-pri" data-acao="nova-desp">${ico('mais')} Nova conta a pagar</button></div><div class="pagar-g">${blocos}</div>`;
}
function receberTab() {
  const nomePet = (c) => pet(S.D.assinaturas_pet.find((x) => x.id === c.assinatura_id)?.pet_id)?.nome || '';
  const nomePacote = (c) => S.D.assinaturas_pet.find((x) => x.id === c.assinatura_id)?.nome || '';
  const abertas = S.D.cobrancas.filter((c) => c.status === 'pendente').sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));
  const recebidas = S.D.cobrancas.filter((c) => c.status === 'paga').sort((a, b) => String(b.pago_em || '').localeCompare(String(a.pago_em || ''))).slice(0, 30);
  const tot = abertas.reduce((s, c) => s + Number(c.valor), 0), h = hoje();
  return `<div class="pagar-g"><section class="card"><div class="card-t">${ico('moedas')} Cobranças de pacote pendentes <span class="rotulo">${abertas.length} · ${brl(tot)}</span></div>
    ${abertas.map((c) => `<div class="lin pagar-l"><span><b>${esc(nomePet(c))}</b><small class="sub"> · ${esc(nomePacote(c))} · vence ${esc(dataBR(c.vencimento))}${c.vencimento < h ? ' · atrasada' : ''}</small></span><span class="cob-acoes"><b>${brl(c.valor)}</b><button type="button" class="bt bt-peq bt-pri" data-acao="cobrar-pix" data-id="${esc(c.id)}">${ico('moedas')} Cobrar com Pix</button></span></div>`).join('') || '<p class="vazio">Nenhuma cobrança pendente.</p>'}</section>
    <section class="card"><div class="card-t">${ico('check')} Recebidas (últimas 30)</div>
    ${recebidas.map((c) => `<div class="lin pagar-l"><span><b>${esc(nomePet(c))}</b><small class="sub"> · ${esc(nomePacote(c))}</small>${c.pago_em ? `<small class="sub" style="display:block">${c.pago_por ? `Confirmado por ${esc(c.pago_por)} em ` : 'Confirmado em '}${esc(dataHoraBR(c.pago_em))}</small>` : ''}</span><span class="cob-acoes"><b>${brl(c.valor)}</b></span></div>`).join('') || '<p class="vazio">Nenhuma cobrança recebida ainda.</p>'}</section></div>`;
}
export default {
  render({ q }) {
    if (q.get('aba')) aba = q.get('aba'); const abas = [['resumo', 'Resumo do mês'], ['pagar', 'A pagar'], ['receber', 'A receber'], ['vendas', 'Vendas'], ['despesas', 'Despesas']];
    return `<div class="cab"><div><h1>Financeiro</h1><p>${esc(MESES[new Date().getMonth()])} de ${new Date().getFullYear()}.</p></div></div><div class="abas" role="tablist">${abas.map(([v, n]) => `<button role="tab" aria-selected="${aba === v}" data-acao="aba" data-v="${v}">${n}</button>`).join('')}</div>${{ resumo, pagar: pagarTab, receber: receberTab, vendas, despesas }[aba]()}`;
  },
  async depois() { await notasDepois(); try { const d = await buscar('despesas', (q) => q.order('data', { ascending: false })); const s = JSON.stringify(d); if (s !== X.sig) { X.sig = s; X.desp = d; refazer(); } } catch (e) { /* segue sem despesas */ } },
  async clique(acao, el) {
    if (acao === 'aba') { aba = el.dataset.v; refazer(); } else if (acao === 'nova-desp' || acao === 'edita-desp') form(X.desp.find((x) => x.id === el.dataset.id));
    else if (acao === 'paguei') await pagar(X.desp.find((x) => x.id === el.dataset.id));
    else if (acao === 'cobrar-pix') cobrancaPix(el.dataset.id);
    else if (acao === 'nota-venda') notaVenda(el.dataset.id, refazer);
  },
};
function form(d) {
  const rep = !!d?.repetir;
  const dj = janela({ titulo: d ? 'Editar despesa' : 'Nova conta', salvar: 'Salvar',
    corpo: `${campo('Descrição', 'desc', d?.descricao, { req: 1, max: 200 })}<div class="grade3">${campo('Valor (R$)', 'v', d ? String(d.valor).replace('.', ',') : '', { req: 1, extra: 'inputmode="decimal"' })}${campo('Vencimento', 'venc', vencDe(d || {}) || hoje(), { tipo: 'date', req: 1 })}${seleciona('Área', 'area', Object.entries(AREA).filter(([k]) => k === 'geral' || tem(k)), d?.area || 'geral')}</div>
      <label class="cp chk"><input type="checkbox" name="aberta" ${!d || d.paga === false ? 'checked' : ''}> Ainda não paguei (fica em A pagar)</label>
      <label class="cp chk"><input type="checkbox" name="rep" ${rep ? 'checked' : ''}> Repetir todo mês (a próxima conta é criada quando esta for paga)</label>`,
    extra: d ? '<button type="button" class="bt bt-per" data-apagar>Apagar</button>' : '',
    onSalvar: async (f) => {
      const aberta = f.aberta.checked, venc = f.venc.value || hoje();
      const x = { descricao: f.desc.value.trim(), valor: numIn(f.v.value), vencimento: venc, area: f.area.value, paga: !aberta, repetir: f.rep.checked, data: aberta ? venc : (d && d.paga !== false ? d.data : hoje()) };
      if (d) await alterar('despesas', d.id, x); else await inserir('despesas', x, { cache: false });
      await recarregarDesp(); toast('Despesa salva.'); } });
  dj.addEventListener('click', async (e) => { if (d && e.target.closest('[data-apagar]') && await confirma('Apagar esta despesa?', 'Apagar', true)) { try { await S.sb.from('quiron_despesas').delete().eq('id', d.id).eq('espaco', S.espaco); X.sig = ''; dj.fechar(); await recarregarDesp(); } catch (x) { falha(x); } } });
}
