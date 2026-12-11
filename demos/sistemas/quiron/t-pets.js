// Quíron · Pets (lista) e ficha do pet: resumo, prontuário, vacinas, exames, receitas, arquivos, internação, termos, banho e tosa e histórico.
import { esc, brl, ico, iso, idade, dataBR, dataHoraBR, horaBR, PORTE, PELAGEM, ESPECIE, normal, foneBR, confirma, toast, graficoLinha } from './util.js?v=14';
import { S, tem, pode, pet, tutor, servico, nomeProf, buscar, falha, creditosDoPet, protocolosDe, protocoloPersonalizado, sugerirDose } from './dados.js?v=14';
import { formPet, formAgendamento, formVacina, formAtendimento, formReceita, imprimirReceita, fotoPet, refazer, faixaCritica } from './forms.js?v=14';
import { saldoAssinatura } from './cobranca.js?v=14';
import { abaExames, abaArquivos, abaInternacao, abaTermos, abaHistorico, cliqueClinica, internadoAgora } from './t-clinica.js?v=14';

const L = { busca: '', esp: '' };
const F = { id: null, sig: '', atend: [], pesos: [], receitas: [], hist: [] };
let aba = 'resumo';
const clin = () => tem('clinica') && pode('prontuario');
const ABAS = [['resumo', 'Resumo', 'fichaT'], ['prontuario', 'Prontuário', 'estetoscopio', 'c'], ['vacinas', 'Vacinas', 'seringa', 'c'], ['exames', 'Exames', 'frasco', 'c'], ['receitas', 'Receitas', 'receita', 'c'], ['arquivos', 'Arquivos', 'clipe', 'c'], ['internacao', 'Internação', 'cama', 'c'], ['termos', 'Termos', 'termo', 't'], ['banho', 'Banho e tosa', 'tesoura', 'banho'], ['historico', 'Histórico de alterações', 'relogio', 'c']];
const abaOk = (a) => (a[3] === 'c' ? clin() : a[3] === 't' ? (clin() || tem('banho')) : !a[3] || tem(a[3]));

function lista() {
  const q = normal(L.busca); const inter = S.D.internacoes.filter((x) => x.status === 'internado');
  const ps = S.D.pets.filter((p) => p.ativo && (!L.esp || p.especie === L.esp) && (!q || normal(p.nome).includes(q) || normal(tutor(p.tutor_id)?.nome).includes(q) || normal(p.raca).includes(q)));
  return `<div class="cab"><div><h1>Pets</h1><p>${S.D.pets.filter((p) => p.ativo).length} pets cadastrados.</p></div><div class="dir"><button class="bt bt-pri" data-novo-pet>${ico('mais')} Novo pet</button></div></div>
  ${inter.length && clin() ? `<section class="card" style="margin-bottom:14px"><div class="card-t">${ico('cama')} Internados agora (${inter.length})</div><div class="internados">${inter.map((i) => { const p = pet(i.pet_id); const pend = S.D.internacao_itens.filter((y) => y.internacao_id === i.id && !y.feito_em && iso(new Date(y.horario)) === iso(new Date())).length; return `<a class="int-card" href="#/pets/${esc(p?.id)}?aba=internacao" data-ir="#/pets/${esc(p?.id)}?aba=internacao">${fotoPet(p, 'm')}<span><b>${esc(p?.nome)}</b><small>${esc(i.box || 'Sem box')} · ${esc(i.motivo)}</small></span><span class="rotulo ${pend ? 'r-amb' : 'r-verde'}">${pend ? pend + ' a fazer hoje' : 'Em dia'}</span></a>`; }).join('')}</div></section>` : ''}
  <div class="card"><div class="ag-barra"><label class="cp" style="flex:1;min-width:220px"><span>Buscar</span><input type="search" data-f="busca" value="${esc(L.busca)}" placeholder="Nome do pet, tutor ou raça"></label><label class="cp"><span>Espécie</span><select data-f="esp"><option value="">Todas</option>${Object.entries(ESPECIE).map(([k, v]) => `<option value="${k}" ${L.esp === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div>
  <div class="tab-rolagem"><table class="t"><thead><tr><th>Pet</th><th>Tutor</th><th>Raça</th><th>Porte e pelagem</th><th>Idade</th><th>Peso</th></tr></thead><tbody>${ps.map((p) => `<tr><td><a class="pet-mini" href="#/pets/${esc(p.id)}" data-ir="#/pets/${esc(p.id)}">${fotoPet(p)}<span><b>${esc(p.nome)}</b>${p.alergias ? '<small style="color:var(--verm)">Alergia: ' + esc(p.alergias) + '</small>' : ''}</span></a></td><td>${esc(tutor(p.tutor_id)?.nome)}</td><td>${esc(p.raca || ESPECIE[p.especie])}</td><td>${esc([PORTE[p.porte], PELAGEM[p.pelagem]].filter(Boolean).join(' · '))}</td><td>${esc(idade(p.nascimento))}</td><td class="n">${p.peso_atual ? esc(String(p.peso_atual).replace('.', ',')) + ' kg' : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Nenhum pet encontrado.</td></tr>'}</tbody></table></div></div>`;
}
const peso = (v) => (v ? String(v).replace('.', ',') + ' kg' : '—');
const proxVacina = (p) => { const vs = S.D.vacinas.filter((v) => v.pet_id === p.id); const ult = vs.filter((v) => v.proxima_dose && !vs.some((o) => o.nome === v.nome && o.aplicada_em > v.aplicada_em)); return ult.sort((a, b) => a.proxima_dose.localeCompare(b.proxima_dose))[0] || null; };
const evoCard = (a, editar = true) => `<article class="evo"><div class="evo-h"><span class="evo-dt"><b>${esc(dataBR(a.data))}</b><small>${esc(horaBR(a.data))}</small></span><div class="evo-c"><header><b>${esc(a.tipo)}</b>${editar ? `<button class="bt bt-peq ed" data-acao="editar-atend" data-id="${esc(a.id)}" aria-label="Corrigir atendimento">${ico('lapis')}</button>` : ''}</header><span class="sub">${esc(a.profissional_nome || '')}${a.crmv ? ' — ' + esc(a.crmv) : ''}</span>${[['Queixa', a.queixa], ['Exame clínico', a.exame_clinico], ['Diagnóstico', a.diagnostico], ['Conduta', a.conduta], ['Evolução', a.evolucao]].filter((x) => x[1]).map(([n, v]) => `<p><b>${n}:</b> ${esc(v)}</p>`).join('')}${a.corrigido_em ? `<p class="sub corr">${ico('lapis')} Corrigido por ${esc(a.corrigido_por || '')} em ${esc(dataHoraBR(a.corrigido_em))}: ${esc(a.motivo_correcao || '')}</p>` : ''}</div></div></article>`;
function receitaCtl(p) {
  const r = F.receitas.find((x) => x.controlado); if (!r) return '';
  const i = (r.itens || []).find((x) => x.controlado) || r.itens?.[0] || {};
  return `<section class="receita-ctl"><h4>${ico('receita')} Receita controlada${r.numero_notificacao ? ` (nº ${esc(r.numero_notificacao)})` : ''}</h4><div class="rc-lin"><dl><div><dt>Medicamento:</dt><dd>${esc(i.medicamento)}${i.concentracao ? ' ' + esc(i.concentracao) : ''}</dd></div><div><dt>Quantidade:</dt><dd>${esc(i.quantidade)}</dd></div><div><dt>Posologia:</dt><dd>${esc(i.posologia)}</dd></div></dl><button class="bt bt-ctn" data-acao="imprimir" data-id="${esc(r.id)}">${ico('arquivo')} Gerar receita PDF</button></div><p class="atencao">${ico('alerta')} <span><b>Atenção:</b> medicamento de controle especial. O Quíron não emite a Notificação de Receita; ela sai no sistema do MAPA. Confira os requisitos (Portaria MAPA 837/2025).</span></p></section>`;
}
// saldo do pacote ativo na ficha (aba banho e tosa): "2 de 4 banhos · vence 15/12"
function pacoteResumo(p) {
  const as = S.D.assinaturas_pet.filter((a) => a.pet_id === p.id && a.status === 'ativa');
  return as.length ? `<section class="card"><div class="card-t">${ico('caixa')} Pacote de banho</div>${as.map((a) => `<div class="lin"><span>${esc(a.nome)}</span><b>${esc(saldoAssinatura(a))}</b></div>`).join('')}</section>` : '';
}
function resumo(p) {
  const t = tutor(p.tutor_id); const proximos = S.D.agenda.filter((a) => a.pet_id === p.id && ['agendado', 'confirmado'].includes(a.status) && new Date(a.inicio) >= new Date(Date.now() - 36e5)).sort((a, b) => a.inicio.localeCompare(b.inicio));
  if (clin()) {
    const pv = proxVacina(p); const pts = [...F.pesos].sort((a, b) => a.data.localeCompare(b.data)).slice(-4).map((x) => ({ y: Number(x.peso), rot: dataBR(x.data).slice(3) }));
    return `<div class="res-grade"><section class="card a-hist"><div class="card-t">${ico('agenda')} Histórico clínico (evoluções)</div>${F.atend.length ? `<div class="linha-tempo">${F.atend.slice(0, 3).map((a) => evoCard(a)).join('')}</div>${F.atend.length > 3 ? `<p style="margin:10px 0 0"><button class="lk" data-acao="aba" data-v="prontuario">Ver todos os ${F.atend.length} atendimentos →</button></p>` : ''}` : '<p class="vazio">Nenhum atendimento registrado ainda.</p>'}</section>
    <section class="card a-resumo"><div class="card-t">${ico('ajuda')} Resumo do paciente</div><div class="res-lin"><div>${ico('pata')} <span><b>Alergias:</b> ${esc(p.alergias || 'Nenhuma registrada')}</span></div><div>${ico('caixa')} <span><b>Último peso:</b> ${p.peso_atual ? esc(peso(p.peso_atual)) : '—'}${F.pesos.length ? ' (' + esc(dataBR([...F.pesos].sort((a, b) => b.data.localeCompare(a.data))[0].data)) + ')' : ''}</span></div><div>${ico('seringa')} <span><b>Próxima vacina:</b> ${pv ? esc(pv.nome) + ' em ' + esc(dataBR(pv.proxima_dose)) : 'não definida'}</span></div><div>${ico('coracao')} <span><b>Condição atual:</b> ${esc(p.condicao || 'sem observação')}</span></div></div></section>
    <section class="card a-peso"><div class="card-t">${ico('grafico')} Evolução de peso</div>${graficoLinha(pts, { nome: 'Evolução de peso de ' + p.nome })}</section><div class="a-ctl">${receitaCtl(p)}</div></div>`;
  }
  return `<div class="g-2"><div class="col"><section class="card"><div class="card-t">${ico('agenda')} Próximos horários <button class="lk" data-agendar="" data-pet="${esc(p.id)}">Agendar</button></div>${proximos.length ? proximos.slice(0, 5).map((a) => `<div class="lin"><span>${esc(dataBR(a.inicio))} ${esc(horaBR(a.inicio))} · ${esc(servico(a.servico_id)?.nome || '')}</span><span class="sub">${esc(nomeProf(a.profissional_id))}</span></div>`).join('') : '<p class="vazio">Nada marcado.</p>'}</section>${p.obs ? `<section class="card"><div class="card-t">${ico('lapis')} Observações</div><p>${esc(p.obs)}</p></section>` : ''}</div>
  <div class="col">${tem('banho') ? `<section class="card"><div class="card-t">${ico('tesoura')} Pacotes de banho</div>${S.D.assinaturas_pet.filter((a) => a.pet_id === p.id && a.status !== 'cancelada').map((a) => `<div class="lin"><span>${esc(a.nome)}</span><b>${a.status === 'ativa' ? esc(saldoAssinatura(a)) : 'aguardando pagamento'}</b></div>`).join('') || '<p class="vazio">Sem pacote.</p>'}</section>` : ''}
  ${t ? `<section class="card"><div class="card-t">${ico('pessoas')} Tutor</div><div class="lin"><b>${esc(t.nome)}</b><span>${esc(foneBR(t.telefone))}</span></div></section>` : ''}</div></div>`;
}
function vacinas(p) {
  const vs = S.D.vacinas.filter((v) => v.pet_id === p.id); const hj = iso(new Date()); const proto = protocolosDe(p.especie);
  const cobertura = proto.map((x) => { const feitas = vs.filter((v) => normal(v.nome).includes(normal(x.vacina).split(' ')[0])).sort((a, b) => b.aplicada_em.localeCompare(a.aplicada_em)); const ult = feitas[0]; return { x, n: feitas.length, ult }; });
  return `<section class="card"><div class="card-t">${ico('seringa')} Vacinas <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="vacina">${ico('mais')} Registrar vacina</button></div><div class="tab-rolagem"><table class="t"><thead><tr><th>Vacina</th><th>Aplicada em</th><th>Próxima dose</th><th>Lote</th><th></th></tr></thead><tbody>${vs.map((v) => { const venc = v.proxima_dose && v.proxima_dose < hj; return `<tr><td><b>${esc(v.nome)}</b></td><td>${esc(dataBR(v.aplicada_em))}</td><td>${v.proxima_dose ? `<span class="rotulo ${venc ? 'r-verm' : 'r-verde'}">${esc(dataBR(v.proxima_dose))}${venc ? ' (vencida)' : ''}</span>` : ''}</td><td>${esc(v.lote || '')}</td><td class="n">${v.proxima_dose ? `<button class="bt bt-peq" data-whats="vacina" data-tutor="${esc(p.tutor_id)}" data-pet="${esc(p.id)}" data-vacina="${esc(v.nome)}" data-data="${esc(dataBR(v.proxima_dose))}">${ico('whats')} Abrir WhatsApp</button> ` : ''}<button class="bt bt-peq bt-ic" data-acao="editar-vacina" data-id="${esc(v.id)}" aria-label="Editar vacina">${ico('lapis')}</button></td></tr>`; }).join('') || '<tr><td colspan="5" class="vazio">Nenhuma vacina registrada.</td></tr>'}</tbody></table></div></section>
  <section class="card" style="margin-top:14px"><div class="card-t">${ico('fila')} Protocolo sugerido ${protocoloPersonalizado() ? '<span class="rotulo r-azul">da sua clínica</span>' : '<span class="rotulo r-cinza">padrão</span>'}</div><p class="aviso amb" style="margin:0 0 10px">${ico('alerta')}<span>É uma <b>sugestão a conferir pelo veterinário</b>. Cada clínica pode editar o protocolo em Configurações.</span></p>${cobertura.length ? `<div class="tab-rolagem"><table class="t"><thead><tr><th>Vacina</th><th>Doses registradas</th><th>Última</th><th>Próxima sugerida</th><th></th></tr></thead><tbody>${cobertura.map(({ x, n, ult }) => { const s = ult ? sugerirDose(p, ult.nome, ult.aplicada_em, ult.id) : null; const prox = ult?.proxima_dose || s?.data; return `<tr><td><b>${esc(x.vacina)}</b><small class="sub">${esc(x.obs || '')}</small></td><td>${n}</td><td>${ult ? esc(dataBR(ult.aplicada_em)) : '—'}</td><td>${prox ? esc(dataBR(prox)) : 'Ainda não iniciada'}</td><td class="n"><button class="bt bt-peq" data-acao="vacina-proto" data-nome="${esc(x.vacina)}">Registrar dose</button></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum protocolo ativo para esta espécie.</p>'}</section>`;
}
function ficha(p) {
  const t = tutor(p.tutor_id); const abas = ABAS.filter(abaOk);
  if (!abas.some((a) => a[0] === aba)) aba = 'resumo';
  const vs = S.D.vacinas.filter((v) => v.pet_id === p.id); const hj = iso(new Date());
  const atrasada = vs.find((v) => v.proxima_dose && v.proxima_dose < hj && !vs.some((o) => o.nome === v.nome && o.aplicada_em > v.aplicada_em));
  const pv = proxVacina(p); const inter = internadoAgora(p.id);
  const banhos = S.D.agenda.filter((a) => a.pet_id === p.id && a.tipo === 'banho');
  const ultB = banhos.filter((a) => a.status === 'concluido').sort((a, b) => b.inicio.localeCompare(a.inicio))[0];
  let corpo = '';
  if (aba === 'resumo') corpo = resumo(p);
  else if (aba === 'prontuario') corpo = `<section class="card"><div class="card-t">${ico('estetoscopio')} Prontuário <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="atendimento">${ico('mais')} Novo atendimento</button></div><p class="sub" style="margin:0 0 8px">Os atendimentos não são apagados. Se houver erro, use o lápis para corrigir: a versão anterior fica no histórico de alterações.</p>${F.atend.length ? `<div class="linha-tempo">${F.atend.map((a) => evoCard(a)).join('')}</div>` : '<p class="vazio">Nenhum atendimento registrado ainda.</p>'}</section>`;
  else if (aba === 'vacinas') corpo = vacinas(p);
  else if (aba === 'exames') corpo = abaExames(p);
  else if (aba === 'arquivos') corpo = abaArquivos(p);
  else if (aba === 'internacao') corpo = abaInternacao(p);
  else if (aba === 'termos') corpo = abaTermos(p);
  else if (aba === 'historico') corpo = abaHistorico(p, F.hist);
  else if (aba === 'receitas') corpo = `<section class="card"><div class="card-t">${ico('receita')} Receitas <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="receita">${ico('mais')} Nova receita</button></div>${F.receitas.length ? `<div class="lista-simples">${F.receitas.map((r) => `<article class="${r.controlado ? 'receita-ctl' : 'evo'}">${r.controlado ? `<h4>${ico('alerta')} Medicamento controlado</h4>` : ''}<header style="display:flex;gap:10px;flex-wrap:wrap"><b>${esc(dataBR(r.data))}</b><span class="sub">${esc(r.profissional_nome || '')}</span><span style="margin-left:auto"><button class="bt bt-peq" data-acao="imprimir" data-id="${esc(r.id)}">${ico('imprimir')} Imprimir / PDF</button> <button class="bt bt-peq" data-acao="editar-receita" data-id="${esc(r.id)}" aria-label="Editar">${ico('lapis')}</button></span></header>${(r.itens || []).map((i) => `<p><b>${esc(i.medicamento)}</b> ${esc(i.concentracao || '')} · ${esc(i.quantidade || '')}<br><span class="sub">${esc(i.posologia || '')}</span></p>`).join('')}${r.orientacoes ? `<p class="sub">${esc(r.orientacoes)}</p>` : ''}${r.controlado && r.numero_notificacao ? `<p class="sub">Notificação de Receita nº ${esc(r.numero_notificacao)}${r.validade_ate ? ' · válida até ' + esc(dataBR(r.validade_ate)) : ''}</p>` : ''}</article>`).join('')}</div>` : '<p class="vazio">Nenhuma receita emitida.</p>'}</section>`;
  else if (aba === 'banho') {
    const hist = banhos.sort((a, b) => b.inicio.localeCompare(a.inicio)).slice(0, 12);
    corpo = pacoteResumo(p) + `<section class="card"><div class="card-t">${ico('tesoura')} Histórico de banho e tosa <button class="bt bt-pri bt-peq" style="margin-left:auto" data-agendar="banho" data-pet="${esc(p.id)}">${ico('mais')} Agendar banho</button></div><div class="tab-rolagem"><table class="t"><tbody>${hist.map((a) => `<tr><td>${esc(dataBR(a.inicio))} ${esc(horaBR(a.inicio))}</td><td>${esc(servico(a.servico_id)?.nome || '')}</td><td>${esc(nomeProf(a.profissional_id))}</td><td class="n">${a.assinatura_id ? 'Pacote' : brl(a.valor)}</td></tr>`).join('') || '<tr><td class="vazio">Sem banhos registrados.</td></tr>'}</tbody></table></div></section>`;
  }
  const stat = clin() ? [['balanca', 'Peso atual', peso(p.peso_atual)], ['agenda', 'Último atendimento', F.atend[0] ? dataBR(F.atend[0].data) : '—'], ['seringa', 'Próxima vacina', pv ? dataBR(pv.proxima_dose) : '—'], ['estetoscopio', 'Atendimentos', String(F.atend.length)]]
    : [['balanca', 'Peso atual', peso(p.peso_atual)], ['tesoura', 'Último banho', ultB ? dataBR(ultB.inicio) : '—'], ['caixa', 'Pacotes ativos', String(creditosDoPet(p.id).length)], ['agenda', 'Banhos e tosas', String(banhos.filter((a) => a.status === 'concluido').length)]];
  return `${faixaCritica(p)}<div class="cab"><button class="voltar" data-ir="#/pets" aria-label="Voltar para a lista de pets">${ico('setaE')}</button><div><h1>Ficha do paciente</h1><p>Informações, histórico clínico e documentos.</p></div><div class="dir"><button class="bt" data-acao="editar-pet">${ico('lapis')} Editar pet</button>${clin() ? `<button class="bt bt-pri" data-acao="atendimento">${ico('mais')} Novo atendimento</button><button class="bt" data-acao="vacina">${ico('seringa')} Adicionar vacina</button>` : `<button class="bt bt-pri" data-agendar="" data-pet="${esc(p.id)}">${ico('mais')} Agendar</button>`}</div></div>
  <section class="card ficha"><div class="ficha-topo">${fotoPet(p, 'g')}<div class="ficha-info"><h2>${esc(p.nome)}</h2><span class="rotulo ${p.ativo ? 'r-verde' : 'r-cinza'}">${p.ativo ? 'Paciente ativo' : 'Arquivado'}</span>${inter ? ' <span class="rotulo r-amb">Internado</span>' : ''}${p.condicao ? ` <span class="rotulo r-amb">${esc(p.condicao)}</span>` : ''}<p>${esc([p.raca, p.sexo === 'macho' ? 'Macho' : p.sexo === 'femea' ? 'Fêmea' : '', idade(p.nascimento)].filter(Boolean).join(' • '))}</p><p>${ico('pessoas')} Tutor: <b>${esc(t?.nome)}</b></p>${t?.telefone ? `<p>${ico('fone')} ${esc(foneBR(t.telefone))}</p>` : ''}
  ${p.alergias ? `<p style="color:var(--verm);font-weight:700">${ico('alerta')} Alergias: ${esc(p.alergias)}</p>` : ''}${atrasada && clin() ? `<p style="color:var(--verm);font-weight:700">${ico('seringa')} ${esc(atrasada.nome)} vencida em ${esc(dataBR(atrasada.proxima_dose))}</p>` : ''}</div>
  <div class="ficha-stats">${stat.map(([ic, n, v]) => `<div>${ico(ic)}<small>${esc(n)}</small><b>${esc(v)}</b></div>`).join('')}</div></div></section>
  <div class="abas" role="tablist" style="margin-top:12px">${abas.map((a) => `<button role="tab" aria-selected="${aba === a[0]}" data-acao="aba" data-v="${a[0]}">${ico(a[2])} ${esc(a[1])}</button>`).join('')}</div>${corpo}`;
}
export default {
  render({ arg, q }) {
    if (!arg) return lista(); const p = pet(arg); if (!p) return '<div class="card"><p>Pet não encontrado.</p><a class="bt" href="#/pets">Voltar</a></div>';
    if (F.id !== arg) { F.id = arg; F.sig = ''; F.atend = []; F.pesos = []; F.receitas = []; F.hist = []; aba = 'resumo'; }
    if (q.get('aba') && ABAS.some((a) => a[0] === q.get('aba'))) aba = q.get('aba');
    return ficha(p);
  },
  async depois(main, { arg }) {
    if (!arg) return; const id = arg;
    try {
      const por = clin() ? await Promise.all([buscar('atendimentos', (q) => q.eq('pet_id', id).order('data', { ascending: false })), buscar('pesos', (q) => q.eq('pet_id', id).order('data')), buscar('receitas', (q) => q.eq('pet_id', id).order('data', { ascending: false })), buscar('historico', (q) => q.eq('pet_id', id).order('criado', { ascending: false }).limit(150))]) : [[], [], [], []];
      const sig = JSON.stringify(por);
      if (F.id === id && sig !== F.sig) { F.sig = sig; [F.atend, F.pesos, F.receitas, F.hist] = por; refazer(); }
    } catch (e) { /* a ficha abre mesmo sem o histórico */ }
  },
  digita(el) { if (el.dataset.f === 'busca') { L.busca = el.value; const pos = el.selectionStart; refazer(); const n = document.querySelector('[data-f=busca]'); n?.focus(); n?.setSelectionRange(pos, pos); } },
  muda(el) { if (el.dataset.f === 'esp') { L.esp = el.value; refazer(); } },
  async clique(acao, el, e, { arg }) {
    const p = pet(arg);
    try {
      if (acao === 'aba') { aba = el.dataset.v; refazer(); }
      else if (acao === 'editar-pet') formPet(p);
      else if (acao === 'atendimento') formAtendimento(p, null);
      else if (acao === 'editar-atend') formAtendimento(p, F.atend.find((x) => x.id === el.dataset.id));
      else if (acao === 'vacina') formVacina(p);
      else if (acao === 'vacina-proto') formVacina(p, null, el.dataset.nome);
      else if (acao === 'editar-vacina') formVacina(p, S.D.vacinas.find((x) => x.id === el.dataset.id));
      else if (acao === 'receita') formReceita(p);
      else if (acao === 'editar-receita') formReceita(p, F.receitas.find((x) => x.id === el.dataset.id));
      else if (acao === 'imprimir') imprimirReceita(F.receitas.find((x) => x.id === el.dataset.id));
      else await cliqueClinica(acao, el, p);
    } catch (x) { falha(x); }
  },
};
