// Quíron · Banho e Tosa: indicadores, quadro do dia, pacotes, assinaturas, comissões e cobranças Pix (pagamento marcado à mão), e preços por porte e pelagem.
import { esc, brl, ico, iso, dataBR, horaBR, numIn, PORTE, PELAGEM, foneBR, janela, campo, area, seleciona, confirma, toast, duracaoTxt } from './util.js?v=13';
import { S, tem, pet, tutor, servico, nomeProf, inserir, alterar, apagar, rpc, falha, carregar } from './dados.js?v=13';
import { fotoPet, refazer, formAgendamento } from './forms.js?v=13';
import { pixBloco, acaoPix, saldoPacote } from './cobranca.js?v=13';

let aba = 'quadro', svSel = null;
const ETAPAS = [['agendado', 'Agendados'], ['recebido', 'Recebidos'], ['em_banho', 'Em banho'], ['em_tosa', 'Em tosa'], ['finalizado', 'Prontos'], ['entregue', 'Entregues']];
const PROX = { agendado: 'recebido', recebido: 'em_banho', em_banho: 'em_tosa', em_tosa: 'finalizado', finalizado: 'entregue' };
const ROT_PROX = { agendado: 'Pet chegou', recebido: 'Ir para o banho', em_banho: 'Ir para a tosa', em_tosa: 'Ficou pronto', finalizado: 'Entregar' };
const ST = { aguardando: ['Aguardando pagamento', 'r-amb'], ativa: ['Ativa', 'r-verde'], pausada: ['Pausada', 'r-cinza'], cancelada: ['Cancelada', 'r-verm'] };

const ETAPA_ATIVA = ['recebido', 'em_banho', 'em_tosa'];
const hojeMes = () => iso(new Date()).slice(0, 7);
function banhosHoje() {
  const hj = iso(new Date());
  return S.D.agenda.filter((a) => a.tipo === 'banho' && iso(new Date(a.inicio)) === hj && !['cancelado', 'faltou'].includes(a.status)).sort((a, b) => a.inicio.localeCompare(b.inicio));
}
function indicadores(ags) {
  const emAt = ags.filter((a) => ETAPA_ATIVA.includes(a.etapa)).length, prontos = ags.filter((a) => a.etapa === 'finalizado').length;
  const card = (ic, nome, n) => `<div class="bn-ind">${ico(ic)}<span><small>${esc(nome)}</small><b>${n}</b></span></div>`;
  return `<div class="bn-inds bn-inds-cab">${card('agenda', 'Agendados hoje', ags.length)}${card('tesoura', 'Em atendimento', emAt)}${card('check', 'Prontos', prontos)}</div>`;
}
// Porte ou pelagem: na tosa mostra a pelagem; no banho, o porte.
const porteOuPelagem = (p, etapa) => (['recebido', 'em_tosa'].includes(etapa) ? (PELAGEM[p?.pelagem] ? 'Pelagem ' + PELAGEM[p.pelagem].toLowerCase() : '') : (PORTE[p?.porte] ? 'Porte ' + PORTE[p.porte].toLowerCase() : ''));
function cartaoB(a, e) {
  const p = pet(a.pet_id);
  return `<article class="cartao-b"><div class="pet-mini">${fotoPet(p)}<span class="cb-nome"><b>${esc(p?.nome)}</b><small>${esc(p?.raca || '')}</small></span></div><div class="ps">${ico('tesoura')} <span class="cb-porte">${esc(porteOuPelagem(p, e))}</span><span class="hora">${esc(horaBR(a.inicio))}</span></div>${saldoPacote(a.pet_id) ? `<div class="ps cb-saldo">${ico('caixa')} <span>${esc(saldoPacote(a.pet_id))}</span></div>` : ''}${p?.alergias ? `<div class="ps" style="color:var(--verm)">${ico('alerta')} Alergia: ${esc(p.alergias)}</div>` : ''}
    <div class="acoes">${PROX[e] ? `<button class="bt bt-pri" data-acao="avancar" data-id="${esc(a.id)}">${esc(ROT_PROX[e])}</button>` : a.venda_id ? '<span class="rotulo r-verde">Pago</span>' : `<button class="bt bt-pri" data-ir="#/pdv?ag=${esc(a.id)}">Cobrar</button>`}${e === 'finalizado' ? `<button class="bt" data-whats="banho_pronto" data-tutor="${esc(a.tutor_id)}" data-pet="${esc(a.pet_id)}" data-ag="${esc(a.id)}" aria-label="Avisar tutor">${ico('whats')}</button>` : ''}</div></article>`;
}
function quadro() {
  const ags = banhosHoje();
  return `<div class="quadro">${ETAPAS.map(([e, nome]) => { const c = ags.filter((a) => a.etapa === e); return `<section class="col-b cb-${e}" aria-label="${esc(nome)}"><h3>${esc(nome)} <em>${c.length}</em></h3>${c.map((a) => cartaoB(a, e)).join('') || '<p class="sub">Vazio</p>'}</section>`; }).join('')}</div>
  <p class="sub">Toque no botão do cartão para andar com o pet de uma etapa para a próxima. Ao entregar, cobre pelo PDV (ou o crédito do pacote já cobre).</p>${baixo()}`;
}
function baixo() {
  return `<div class="bn-baixo"><div class="bn-col">${pacotes()}</div><div class="bn-col bn-meio">${assinaturas()}</div><div class="bn-col">${comissoes()}${cobrancas()}</div></div>`;
}
function precos() {
  const svs = S.D.servicos.filter((s) => s.area === 'banho' && s.usa_tabela && s.ativo); if (!svSel || !svs.some((s) => s.id === svSel)) svSel = svs[0]?.id;
  const cel = (po, pe) => S.D.tabela_banho.find((x) => x.servico_id === svSel && x.porte === po && x.pelagem === pe);
  const outros = S.D.servicos.filter((s) => s.area === 'banho' && !s.usa_tabela);
  return `<div class="g-31"><section class="card"><div class="card-t">${ico('tag')} Preço por porte e pelagem</div><label class="cp" style="max-width:320px"><span>Serviço</span><select data-f="sv">${svs.map((s) => `<option value="${esc(s.id)}" ${s.id === svSel ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select></label>
  <form data-form="tabela"><div class="tab-rolagem"><table class="t"><thead><tr><th>Porte</th>${Object.values(PELAGEM).map((n) => `<th>${esc(n)}</th>`).join('')}</tr></thead><tbody>${Object.entries(PORTE).map(([po, pn]) => `<tr><td><b>${esc(pn)}</b></td>${Object.keys(PELAGEM).map((pe) => { const c = cel(po, pe); return `<td><input class="inp" style="min-width:84px" inputmode="decimal" name="p|${po}|${pe}" value="${c ? String(c.preco).replace('.', ',') : ''}" aria-label="Preço ${esc(pn)} ${esc(PELAGEM[pe])}"><input class="inp" style="min-width:84px;margin-top:4px" inputmode="numeric" name="d|${po}|${pe}" value="${c ? c.duracao_min : ''}" aria-label="Duração em minutos ${esc(pn)} ${esc(PELAGEM[pe])}" placeholder="min"></td>`; }).join('')}</tr>`).join('')}</tbody></table></div><p class="sub">Em cada quadro: em cima o preço em reais, embaixo a duração em minutos.</p><button class="bt bt-pri" type="submit">Salvar preços</button></form></section>
  <section class="card"><div class="card-t">${ico('tesoura')} Serviços <button class="lk" data-acao="novo-sv">Novo</button></div>${S.D.servicos.filter((s) => s.area === 'banho').map((s) => `<div class="lin"><span>${esc(s.nome)}${s.ativo ? '' : ' (arquivado)'}</span><span>${s.usa_tabela ? '<span class="rotulo">por porte</span>' : `<b>${brl(s.preco)}</b>`} <button class="bt bt-peq" data-acao="edita-sv" data-id="${esc(s.id)}" aria-label="Editar ${esc(s.nome)}">${ico('lapis')}</button></span></div>`).join('')}${outros.length ? '' : ''}</section></div>`;
}
function pacotes() {
  return `<section class="card"><div class="card-t">${ico('caixa')} Pacotes de banho</div>${S.D.pacotes.map((k) => `<div class="pk-lin"><span class="pk-ic">${ico('tesoura')}</span><span><b>${esc(k.nome)}</b><small>${k.creditos} banhos${k.recorrente ? ' · todo mês' : ''}${k.ativo ? '' : ' · arquivado'}</small></span><b class="pk-preco">${brl(k.preco)}${k.recorrente ? '/mês' : ''}</b><button class="bt bt-peq" data-acao="edita-pk" data-id="${esc(k.id)}" aria-label="Editar pacote ${esc(k.nome)}">${ico('lapis')}</button></div>`).join('') || '<p class="vazio">Nenhum pacote. Crie o primeiro.</p>'}<button class="bt bn-cheio" data-acao="novo-pk">${ico('mais')} Novo pacote</button></section>`;
}
function assinaturas() {
  const as = S.D.assinaturas_pet.filter((a) => a.status !== 'cancelada');
  return `<section class="card"><div class="card-t">${ico('pata')} Assinaturas recorrentes (${as.length}) <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="nova-as">${ico('mais')} Criar assinatura</button></div><div class="tab-rolagem"><table class="t"><thead><tr><th>Pet / tutor</th><th>Pacote</th><th class="n">Créditos</th><th>Próxima cobrança</th><th>Situação</th><th></th></tr></thead><tbody>${as.map((a) => { const p = pet(a.pet_id); return `<tr><td><b>${esc(p?.nome)}</b><small class="sub" style="display:block">${esc(tutor(a.tutor_id)?.nome)}</small></td><td>${esc(a.nome)}</td><td class="n"><b>${a.creditos_total - a.creditos_usados}</b> de ${a.creditos_total}</td><td>${a.proxima_cobranca ? esc(dataBR(a.proxima_cobranca)) : '—'}</td><td><span class="rotulo ${ST[a.status][1]}">${ST[a.status][0]}</span></td><td class="n"><button class="bt bt-peq" data-acao="cancela-as" data-id="${esc(a.id)}" aria-label="Cancelar assinatura de ${esc(p?.nome)}" title="Cancelar assinatura">${ico('x')}</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="vazio">Nenhuma assinatura. Crie a primeira.</td></tr>'}</tbody></table></div></section>`;
}
function comissoes() {
  const mes = hojeMes(), por = {};
  S.D.comissoes.filter((c) => c.area === 'banho' && String(c.data).startsWith(mes)).forEach((c) => { const n = nomeProf(c.profissional_id) || 'Sem profissional'; por[n] = (por[n] || 0) + Number(c.valor || 0); });
  const linhas = Object.entries(por).sort((a, b) => b[1] - a[1]), total = linhas.reduce((s, [, v]) => s + v, 0);
  return `<section class="card"><div class="card-t">${ico('pessoas')} Comissões de banho (mês) <b style="margin-left:auto">${brl(total)}</b></div>${linhas.map(([n, v]) => `<div class="lin"><span>${esc(n)}</span><b>${brl(v)}</b></div>`).join('') || '<p class="vazio">Sem comissão de banho e tosa neste mês.</p>'}</section>`;
}
function cobrancas() {
  const pend = S.D.cobrancas.filter((c) => c.status === 'pendente').sort((a, b) => a.vencimento.localeCompare(b.vencimento)), hj = iso(new Date());
  const total = pend.reduce((s, c) => s + Number(c.valor || 0), 0);
  return `<section class="card bn-pix"><div class="card-t">${ico('moedas')} Próximas cobranças (Pix)</div>${pend.length ? `<p class="sub" style="margin:0 0 8px"><b>${brl(total)}</b> em ${pend.length} ${pend.length === 1 ? 'cobrança' : 'cobranças'}.</p>` : ''}<p class="aviso" style="margin:0 0 10px">${ico('alerta')}<span>O Pix não é automático. Toque em <b>Cobrar com Pix</b>, mostre o QR ao tutor e, quando o dinheiro cair na sua conta, toque em <b>Recebi, marcar como pago</b>: o pacote é liberado e a venda entra no caixa.</span></p>${pend.map((c) => { const a = S.D.assinaturas_pet.find((x) => x.id === c.assinatura_id); const p = pet(a?.pet_id); const atras = c.vencimento < hj;
    return `<div class="lin cob-lin"><span><b>${esc(p?.nome)}</b><small class="sub">${esc(a?.nome)}<br>Vence ${esc(dataBR(c.vencimento))}${atras ? ' (atrasada)' : ''}</small></span><span class="cob-acoes"><b>${brl(c.valor)}</b><button class="bt bt-peq bt-pri" data-acao="pago" data-id="${esc(c.id)}">${ico('moedas')} Cobrar com Pix</button>${tutor(a?.tutor_id)?.telefone ? `<button class="bt bt-peq" data-acao="cobrar" data-id="${esc(c.id)}" aria-label="Abrir WhatsApp com a cobrança de ${esc(p?.nome)}">${ico('whats')}</button>` : ''}</span></div>`; }).join('') || '<p class="vazio">Nenhuma cobrança em aberto.</p>'}</section>`;
}
export default {
  render({ q }) {
    if (q.get('aba') && ['quadro', 'precos'].includes(q.get('aba'))) aba = q.get('aba');
    const abas = [['quadro', 'Atendimento'], ['precos', 'Serviços e preços']];
    return `<div class="cab"><div><h1>Banho e Tosa</h1><p>Serviços, pacotes e assinaturas.</p></div>${aba === 'quadro' ? indicadores(banhosHoje()) : ''}<div class="dir"><button class="bt bt-pri" data-agendar="banho">${ico('mais')} Registrar banho</button></div></div>
    <div class="abas" role="tablist">${abas.map(([v, n]) => `<button role="tab" aria-selected="${aba === v}" data-acao="aba" data-v="${v}">${esc(n)}</button>`).join('')}</div>${aba === 'precos' ? precos() : quadro()}`;
  },
  muda(el) { if (el.dataset.f === 'sv') { svSel = el.value; refazer(); } },
  async envia(form) {
    if (form.dataset.form !== 'tabela') return;
    try {
      for (const po of Object.keys(PORTE)) for (const pe of Object.keys(PELAGEM)) {
        const preco = numIn(form[`p|${po}|${pe}`].value), dur = Math.max(5, parseInt(form[`d|${po}|${pe}`].value, 10) || 30); if (form[`p|${po}|${pe}`].value === '') continue;
        const c = S.D.tabela_banho.find((x) => x.servico_id === svSel && x.porte === po && x.pelagem === pe);
        if (c) { if (Number(c.preco) !== preco || c.duracao_min !== dur) await alterar('tabela_banho', c.id, { preco, duracao_min: dur }); } else await inserir('tabela_banho', { servico_id: svSel, porte: po, pelagem: pe, preco, duracao_min: dur });
      }
      toast('Preços salvos.'); refazer();
    } catch (e) { falha(e); }
  },
  async clique(acao, el) {
    const id = el.dataset.id;
    if (acaoPix(acao, el)) return;
    try {
      if (acao === 'aba') { aba = el.dataset.v; refazer(); }
      else if (acao === 'avancar') { const a = S.D.agenda.find((x) => x.id === id); const e = PROX[a.etapa]; await alterar('agenda', id, { etapa: e, status: e === 'entregue' ? a.status : 'em_atendimento' }); refazer(); }
      else if (acao === 'novo-sv' || acao === 'edita-sv') formServico(S.D.servicos.find((x) => x.id === id));
      else if (acao === 'novo-pk' || acao === 'edita-pk') formPacote(S.D.pacotes.find((x) => x.id === id));
      else if (acao === 'nova-as') formAssinatura();
      else if (acao === 'cancela-as') { if (await confirma('Cancelar esta assinatura? As cobranças em aberto também são canceladas.', 'Cancelar assinatura', true)) { await rpc('quiron_cancelar_assinatura', { p_assinatura: id }); await carregar(); refazer(); } }
      else if (acao === 'pago') cobrancaPix(id);
      else if (acao === 'cobrar') { const c = S.D.cobrancas.find((x) => x.id === id); const a = S.D.assinaturas_pet.find((x) => x.id === c.assinatura_id); const t = tutor(a.tutor_id); const chave = S.cfg.chave_pix ? ` Pix: ${S.cfg.chave_pix}.` : ''; window.open(`https://wa.me/${(t.telefone || '').replace(/\D/g, '').replace(/^(\d{10,11})$/, '55$1')}?text=${encodeURIComponent(`Olá, ${t.nome.split(' ')[0]}! O pacote ${a.nome} de ${pet(a.pet_id)?.nome} (${brl(c.valor)}) vence em ${dataBR(c.vencimento)}.${chave} — ${S.cfg.nome || S.espacoNome}`)}`, '_blank', 'noopener'); }
    } catch (e) { falha(e); }
  },
};
// cobrança do pacote: mostra o QR com o valor exato; quem recebeu confirma. Sem chave, a confirmação segue liberada.
export function cobrancaPix(id) {
  const c = S.D.cobrancas.find((x) => x.id === id); if (!c) return;
  const a = S.D.assinaturas_pet.find((x) => x.id === c.assinatura_id); const p = pet(a?.pet_id);
  const d = janela({ titulo: 'Cobrança do pacote por Pix', semRodape: true, largura: 520,
    corpo: `<p><b>${esc(p?.nome || '')}</b> · ${esc(a?.nome || '')}<br><small class="sub">Vence ${esc(dataBR(c.vencimento))}</small></p>${pixBloco({ valor: c.valor, txid: c.id, acaoRecebi: 'pix-recebi', extra: `data-id="${esc(c.id)}"` })}<div class="btn-par" style="margin-top:8px"><button type="button" class="bt" data-fechar>Fechar</button></div>` });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-acao]'); if (!b) return;
    if (acaoPix(b.dataset.acao, b)) return;
    if (b.dataset.acao !== 'pix-recebi') return;
    b.disabled = true;
    try { await rpc('quiron_marcar_pago', { p_cobranca: id }); await carregar(); toast('Pagamento registrado. Pacote liberado.'); d.fechar(); refazer(); } catch (x) { falha(x); b.disabled = false; }
  });
}
function formServico(s) {
  janela({ titulo: s ? 'Editar serviço' : 'Novo serviço de banho e tosa', salvar: 'Salvar',
    corpo: `${campo('Nome', 'nome', s?.nome, { req: 1, max: 80 })}<label class="cp chk"><input type="checkbox" name="tab" ${s?.usa_tabela ?? true ? 'checked' : ''}> Preço varia com porte e pelagem</label><div class="grade2">${campo('Preço fixo (R$)', 'preco', s ? String(s.preco).replace('.', ',') : '', { extra: 'inputmode="decimal"' })}${campo('Duração (min)', 'dur', s?.duracao_min ?? 60, { tipo: 'number' })}</div>${s ? `<label class="cp chk"><input type="checkbox" name="ativo" ${s.ativo ? 'checked' : ''}> Serviço ativo</label>` : ''}`,
    onSalvar: async (f) => { const d = { area: 'banho', nome: f.nome.value.trim(), usa_tabela: f.tab.checked, preco: numIn(f.preco.value), duracao_min: Math.max(5, +f.dur.value || 60) }; if (s) { d.ativo = f.ativo.checked; await alterar('servicos', s.id, d); } else await inserir('servicos', d); refazer(); toast('Serviço salvo.'); } });
}
function formPacote(k) {
  janela({ titulo: k ? 'Editar pacote' : 'Novo pacote', salvar: 'Salvar pacote',
    corpo: `${campo('Nome do pacote', 'nome', k?.nome, { req: 1, max: 100 })}<div class="grade2">${campo('Quantidade de banhos', 'cred', k?.creditos ?? 4, { tipo: 'number', req: 1, extra: 'min="1" max="60"' })}${campo('Preço (R$)', 'preco', k ? String(k.preco).replace('.', ',') : '', { req: 1, extra: 'inputmode="decimal"' })}</div><label class="cp chk"><input type="checkbox" name="rec" ${k?.recorrente ? 'checked' : ''}> Cobrar todo mês (assinatura). Cada mês os banhos voltam ao total.</label>${k ? `<label class="cp chk"><input type="checkbox" name="ativo" ${k.ativo ? 'checked' : ''}> Pacote ativo</label>` : ''}`,
    onSalvar: async (f) => { const d = { nome: f.nome.value.trim(), creditos: Math.max(1, +f.cred.value || 1), preco: numIn(f.preco.value), recorrente: f.rec.checked }; if (k) { d.ativo = f.ativo.checked; await alterar('pacotes', k.id, d); } else await inserir('pacotes', d); refazer(); toast('Pacote salvo.'); } });
}
function formAssinatura() {
  const ps = S.D.pets.filter((p) => p.ativo), ks = S.D.pacotes.filter((k) => k.ativo);
  if (!ks.length) { toast('Crie um pacote primeiro.', 'erro'); return; }
  janela({ titulo: 'Nova assinatura de banho', salvar: 'Criar assinatura',
    corpo: `${seleciona('Pet', 'pet', ps.map((p) => [p.id, `${p.nome} — ${tutor(p.tutor_id)?.nome || ''}`]), '', { req: 1, vazio: 'Escolha…' })}${seleciona('Pacote', 'pk', ks.map((k) => [k.id, `${k.nome} — ${brl(k.preco)}`]), '', { req: 1 })}${campo('Primeira cobrança em', 'ini', iso(new Date()), { tipo: 'date', req: 1 })}<p class="sub">Vai aparecer uma cobrança em aberto. Quando o tutor pagar o Pix, toque em "Marcar como pago" e o pacote começa a valer.</p>`,
    onSalvar: async (f) => { await rpc('quiron_criar_assinatura', { p_espaco: S.espaco, p_pet: f.pet.value, p_pacote: f.pk.value, p_inicio: f.ini.value }); await carregar(); refazer(); toast('Assinatura criada. Aguardando o primeiro pagamento.'); } });
}
