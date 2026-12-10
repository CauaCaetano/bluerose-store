// Quíron · Pets (lista) e ficha do pet: resumo, prontuário, vacinas, receitas e banho e tosa
import { esc, brl, ico, iso, idade, dataBR, dataHoraBR, horaBR, PORTE, PELAGEM, ESPECIE, normal, foneBR, confirma, toast } from './util.js?v=2';
import { S, tem, pet, tutor, servico, nomeProf, buscar, apagar, falha, creditosDoPet } from './dados.js?v=2';
import { formPet, formAgendamento, formVacina, formAtendimento, formReceita, imprimirReceita, fotoPet, refazer } from './forms.js?v=2';

const L = { busca: '', esp: '' };
const F = { id: null, sig: '', atend: [], pesos: [], receitas: [] };
let aba = 'resumo';
const ABAS = [['resumo', 'Resumo', 'pata'], ['prontuario', 'Prontuário', 'esteto', 'clinica'], ['vacinas', 'Vacinas', 'seringa', 'clinica'], ['receitas', 'Receitas', 'receita', 'clinica'], ['banho', 'Banho e tosa', 'tesoura', 'banho']];

function lista() {
  const q = normal(L.busca);
  const ps = S.D.pets.filter((p) => p.ativo && (!L.esp || p.especie === L.esp) && (!q || normal(p.nome).includes(q) || normal(tutor(p.tutor_id)?.nome).includes(q) || normal(p.raca).includes(q)));
  return `<div class="cab"><div><h1>Pets</h1><p>${S.D.pets.filter((p) => p.ativo).length} pets cadastrados.</p></div><div class="dir"><button class="bt bt-pri" data-novo-pet>${ico('mais')} Novo pet</button></div></div>
  <div class="card"><div class="ag-barra"><label class="cp" style="flex:1;min-width:220px"><span>Buscar</span><input type="search" data-f="busca" value="${esc(L.busca)}" placeholder="Nome do pet, tutor ou raça"></label><label class="cp"><span>Espécie</span><select data-f="esp"><option value="">Todas</option>${Object.entries(ESPECIE).map(([k, v]) => `<option value="${k}" ${L.esp === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div>
  <div class="tab-rolagem"><table class="t"><thead><tr><th>Pet</th><th>Tutor</th><th>Raça</th><th>Porte e pelagem</th><th>Idade</th><th>Peso</th></tr></thead><tbody>${ps.map((p) => `<tr><td><a class="pet-mini" href="#/pets/${esc(p.id)}" data-ir="#/pets/${esc(p.id)}">${fotoPet(p)}<span><b>${esc(p.nome)}</b>${p.alergias ? '<small style="color:var(--verm)">Alergia: ' + esc(p.alergias) + '</small>' : ''}</span></a></td><td>${esc(tutor(p.tutor_id)?.nome)}</td><td>${esc(p.raca || ESPECIE[p.especie])}</td><td>${esc([PORTE[p.porte], PELAGEM[p.pelagem]].filter(Boolean).join(' · '))}</td><td>${esc(idade(p.nascimento))}</td><td class="n">${p.peso_atual ? esc(String(p.peso_atual).replace('.', ',')) + ' kg' : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Nenhum pet encontrado.</td></tr>'}</tbody></table></div></div>`;
}
function graficoPeso(pesos) {
  const d = [...pesos].sort((a, b) => a.data.localeCompare(b.data)); if (d.length < 2) return '<p class="vazio">Registre ao menos 2 pesos para ver a curva.</p>';
  const W = 520, H = 170, p = 28, min = Math.min(...d.map((x) => Number(x.peso))) * 0.95, max = Math.max(...d.map((x) => Number(x.peso))) * 1.05;
  const t0 = new Date(d[0].data).getTime(), t1 = new Date(d.at(-1).data).getTime() || t0 + 1;
  const X = (x) => p + ((new Date(x.data).getTime() - t0) / Math.max(1, t1 - t0)) * (W - 2 * p), Y = (x) => H - p - ((Number(x.peso) - min) / Math.max(0.1, max - min)) * (H - 2 * p);
  return `<svg class="graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução do peso"><polyline fill="none" stroke="#0a7a64" stroke-width="3" points="${d.map((x) => `${X(x).toFixed(1)},${Y(x).toFixed(1)}`).join(' ')}"/>${d.map((x) => `<circle cx="${X(x).toFixed(1)}" cy="${Y(x).toFixed(1)}" r="5" fill="#0a7a64"/><text x="${X(x).toFixed(1)}" y="${(Y(x) - 10).toFixed(1)}" font-size="12" text-anchor="middle" fill="#102846" font-weight="700">${String(x.peso).replace('.', ',')}</text><text x="${X(x).toFixed(1)}" y="${H - 6}" font-size="11" text-anchor="middle" fill="#4a5a68">${dataBR(x.data).slice(0, 5)}</text>`).join('')}</svg>`;
}
function ficha(p) {
  const t = tutor(p.tutor_id); const abas = ABAS.filter((a) => !a[3] || tem(a[3]));
  if (!abas.some((a) => a[0] === aba)) aba = 'resumo';
  const proximos = S.D.agenda.filter((a) => a.pet_id === p.id && ['agendado', 'confirmado'].includes(a.status) && new Date(a.inicio) >= new Date(Date.now() - 36e5)).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const vacs = S.D.vacinas.filter((v) => v.pet_id === p.id);
  const atrasada = vacs.find((v) => v.proxima_dose && v.proxima_dose < iso(new Date()) && !vacs.some((o) => o.nome === v.nome && o.aplicada_em > v.aplicada_em));
  let corpo = '';
  if (aba === 'resumo') {
    const cr = creditosDoPet(p.id);
    corpo = `<div class="g-2"><section class="card"><div class="card-t">${ico('grafico')} Evolução do peso ${tem('clinica') ? '' : ''}</div>${graficoPeso(F.pesos)}</section>
    <div class="col"><section class="card"><div class="card-t">${ico('agenda')} Próximos horários <button class="lk" data-agendar="" data-pet="${esc(p.id)}">Agendar</button></div>${proximos.length ? proximos.slice(0, 5).map((a) => `<div class="lin"><span>${esc(dataBR(a.inicio))} ${esc(horaBR(a.inicio))} · ${esc(servico(a.servico_id)?.nome || '')}</span><span class="sub">${esc(nomeProf(a.profissional_id))}</span></div>`).join('') : '<p class="vazio">Nada marcado.</p>'}</section>
    ${tem('banho') ? `<section class="card"><div class="card-t">${ico('tesoura')} Pacotes de banho</div>${S.D.assinaturas_pet.filter((a) => a.pet_id === p.id && a.status !== 'cancelada').map((a) => `<div class="lin"><span>${esc(a.nome)}</span><b>${a.creditos_total - a.creditos_usados}/${a.creditos_total}</b></div>`).join('') || '<p class="vazio">Sem pacote.</p>'}</section>` : ''}
    ${t ? `<section class="card"><div class="card-t">${ico('pessoas')} Tutor</div><div class="lin"><b>${esc(t.nome)}</b><span>${esc(foneBR(t.telefone))}</span></div><p><button class="bt bt-peq" data-ir="#/clientes/${esc(t.id)}">Abrir tutor</button></p></section>` : ''}</div></div>${p.obs ? `<section class="card" style="margin-top:16px"><div class="card-t">${ico('lapis')} Observações</div><p>${esc(p.obs)}</p></section>` : ''}`;
  } else if (aba === 'prontuario') {
    corpo = `<section class="card"><div class="card-t">${ico('esteto')} Prontuário <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="atendimento">${ico('mais')} Novo atendimento</button></div>${F.atend.length ? `<div class="linha-tempo">${F.atend.map((a) => `<article class="evo"><header><b>${esc(a.tipo)}</b><span>${esc(dataHoraBR(a.data))} · ${esc(a.profissional_nome || '')}${a.crmv ? ' · ' + esc(a.crmv) : ''}</span><button class="bt bt-peq ed" data-acao="editar-atend" data-id="${esc(a.id)}" aria-label="Editar atendimento">${ico('lapis')}</button></header>${[['Queixa e anamnese', a.queixa], ['Exame clínico', a.exame_clinico], ['Diagnóstico', a.diagnostico], ['Conduta', a.conduta], ['Evolução', a.evolucao]].filter((x) => x[1]).map(([n, v]) => `<p><b>${n}:</b> ${esc(v)}</p>`).join('')}<p class="sub">${a.peso ? 'Peso ' + esc(String(a.peso).replace('.', ',')) + ' kg · ' : ''}${a.temperatura ? 'Temperatura ' + esc(String(a.temperatura).replace('.', ',')) + ' °C · ' : ''}${a.retorno_em ? 'Retorno em ' + esc(dataBR(a.retorno_em)) : ''}</p></article>`).join('')}</div>` : '<p class="vazio">Nenhum atendimento registrado ainda.</p>'}</section>`;
  } else if (aba === 'vacinas') {
    corpo = `<section class="card"><div class="card-t">${ico('seringa')} Vacinas <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="vacina">${ico('mais')} Registrar vacina</button></div><div class="tab-rolagem"><table class="t"><thead><tr><th>Vacina</th><th>Aplicada em</th><th>Próxima dose</th><th>Lote</th><th></th></tr></thead><tbody>${vacs.map((v) => { const venc = v.proxima_dose && v.proxima_dose < iso(new Date()); return `<tr><td><b>${esc(v.nome)}</b></td><td>${esc(dataBR(v.aplicada_em))}</td><td>${v.proxima_dose ? `<span class="rotulo ${venc ? 'r-verm' : 'r-verde'}">${esc(dataBR(v.proxima_dose))}${venc ? ' (vencida)' : ''}</span>` : ''}</td><td>${esc(v.lote || '')}</td><td class="n">${v.proxima_dose ? `<button class="bt bt-peq" data-whats="vacina" data-tutor="${esc(p.tutor_id)}" data-pet="${esc(p.id)}" data-vacina="${esc(v.nome)}" data-data="${esc(dataBR(v.proxima_dose))}">${ico('whats')} Avisar</button> ` : ''}<button class="bt bt-peq" data-acao="editar-vacina" data-id="${esc(v.id)}" aria-label="Editar">${ico('lapis')}</button></td></tr>`; }).join('') || '<tr><td colspan="5" class="vazio">Sem vacinas registradas.</td></tr>'}</tbody></table></div></section>`;
  } else if (aba === 'receitas') {
    corpo = `<section class="card"><div class="card-t">${ico('receita')} Receitas <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="receita">${ico('mais')} Nova receita</button></div>${F.receitas.length ? `<div class="lista-simples">${F.receitas.map((r) => `<article class="${r.controlado ? 'receita-ctl' : 'evo'}">${r.controlado ? `<h4>${ico('alerta')} Medicamento controlado</h4>` : ''}<header style="display:flex;gap:10px;flex-wrap:wrap"><b>${esc(dataBR(r.data))}</b><span class="sub">${esc(r.profissional_nome || '')}</span><span style="margin-left:auto"><button class="bt bt-peq" data-acao="imprimir" data-id="${esc(r.id)}">${ico('imprimir')} Imprimir / PDF</button> <button class="bt bt-peq" data-acao="editar-receita" data-id="${esc(r.id)}" aria-label="Editar">${ico('lapis')}</button></span></header>${(r.itens || []).map((i) => `<p><b>${esc(i.medicamento)}</b> ${esc(i.concentracao || '')} · ${esc(i.quantidade || '')}<br><span class="sub">${esc(i.posologia || '')}</span></p>`).join('')}${r.controlado ? `<p class="atencao">${ico('alerta')} Notificação de Receita ${r.numero_notificacao ? 'nº ' + esc(r.numero_notificacao) : '<b>ainda sem número</b>'}${r.validade_ate ? ' · válida até ' + esc(dataBR(r.validade_ate)) : ''}</p>` : ''}</article>`).join('')}</div>` : '<p class="vazio">Nenhuma receita emitida.</p>'}</section>`;
  } else if (aba === 'banho') {
    const hist = S.D.agenda.filter((a) => a.pet_id === p.id && a.tipo === 'banho').sort((a, b) => b.inicio.localeCompare(a.inicio)).slice(0, 12);
    corpo = `<section class="card"><div class="card-t">${ico('tesoura')} Histórico de banho e tosa <button class="bt bt-pri bt-peq" style="margin-left:auto" data-agendar="banho" data-pet="${esc(p.id)}">${ico('mais')} Agendar banho</button></div><div class="tab-rolagem"><table class="t"><tbody>${hist.map((a) => `<tr><td>${esc(dataBR(a.inicio))} ${esc(horaBR(a.inicio))}</td><td>${esc(servico(a.servico_id)?.nome || '')}</td><td>${esc(nomeProf(a.profissional_id))}</td><td class="n">${a.assinatura_id ? 'Pacote' : brl(a.valor)}</td></tr>`).join('') || '<tr><td class="vazio">Sem banhos registrados.</td></tr>'}</tbody></table></div></section>`;
  }
  return `<div class="cab"><button class="voltar" data-ir="#/pets" aria-label="Voltar para a lista de pets">${ico('setaE')}</button><div><h1>Ficha do pet</h1></div><div class="dir"><button class="bt" data-acao="editar-pet">${ico('lapis')} Editar</button><button class="bt bt-pri" data-agendar="" data-pet="${esc(p.id)}">${ico('mais')} Agendar</button></div></div>
  <section class="card"><div class="ficha-topo">${fotoPet(p, 'g')}<div class="ficha-info"><h2>${esc(p.nome)}</h2>${p.condicao ? `<span class="rotulo r-amb">${esc(p.condicao)}</span>` : ''}<p>${esc([p.raca, p.sexo === 'macho' ? 'Macho' : p.sexo === 'femea' ? 'Fêmea' : '', p.castrado ? 'Castrado(a)' : ''].filter(Boolean).join(' · '))}</p><p>${ico('pessoas')} Tutor: <b>${esc(t?.nome)}</b> ${t?.telefone ? '· ' + esc(foneBR(t.telefone)) : ''}</p>
  ${p.alergias ? `<p style="color:var(--verm);font-weight:700">${ico('alerta')} Alergias: ${esc(p.alergias)}</p>` : ''}${atrasada ? `<p style="color:var(--verm);font-weight:700">${ico('seringa')} Vacina ${esc(atrasada.nome)} vencida em ${esc(dataBR(atrasada.proxima_dose))}</p>` : ''}</div></div>
  <div class="ficha-stats"><div><small>Idade</small><b>${esc(idade(p.nascimento) || '—')}</b></div><div><small>Peso</small><b>${p.peso_atual ? esc(String(p.peso_atual).replace('.', ',')) + ' kg' : '—'}</b></div><div><small>Porte</small><b>${esc(PORTE[p.porte] || '—')}</b></div><div><small>Pelagem</small><b>${esc(PELAGEM[p.pelagem] || '—')}</b></div></div></section>
  <div class="abas" role="tablist" style="margin-top:16px">${abas.map((a) => `<button role="tab" aria-selected="${aba === a[0]}" data-acao="aba" data-v="${a[0]}">${ico(a[2])} ${esc(a[1])}</button>`).join('')}</div>${corpo}`;
}
export default {
  render({ arg, q }) {
    if (!arg) return lista(); const p = pet(arg); if (!p) return '<div class="card"><p>Pet não encontrado.</p><a class="bt" href="#/pets">Voltar</a></div>';
    if (q.get('aba') && ABAS.some((a) => a[0] === q.get('aba'))) aba = q.get('aba');
    if (F.id !== arg) { F.id = arg; F.sig = ''; F.atend = []; F.pesos = []; F.receitas = []; aba = q.get('aba') || 'resumo'; }
    return ficha(p);
  },
  async depois(main, { arg }) {
    if (!arg) return; const id = arg;
    try {
      const por = tem('clinica') ? await Promise.all([buscar('atendimentos', (q) => q.eq('pet_id', id).order('data', { ascending: false })), buscar('pesos', (q) => q.eq('pet_id', id).order('data')), buscar('receitas', (q) => q.eq('pet_id', id).order('data', { ascending: false }))]) : [[], [], []];
      const sig = JSON.stringify(por);
      if (F.id === id && sig !== F.sig) { F.sig = sig; [F.atend, F.pesos, F.receitas] = por; refazer(); }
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
      else if (acao === 'editar-vacina') formVacina(p, S.D.vacinas.find((x) => x.id === el.dataset.id));
      else if (acao === 'receita') formReceita(p);
      else if (acao === 'editar-receita') formReceita(p, F.receitas.find((x) => x.id === el.dataset.id));
      else if (acao === 'imprimir') imprimirReceita(F.receitas.find((x) => x.id === el.dataset.id));
    } catch (x) { falha(x); }
  },
};
