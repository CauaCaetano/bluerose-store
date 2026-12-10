// Quíron · Clientes (tutores) e relacionamento: lembretes por WhatsApp (link com texto pronto), modelos de mensagem e link do tutor
import { esc, ico, iso, dataBR, dataHoraBR, horaBR, foneBR, normal, copiar, toast, confirma, janela, area } from './util.js?v=1';
import { S, tem, pet, tutor, servico, rpc, alterar, salvarConfig, falha, petsDoTutor } from './dados.js?v=1';
import { formTutor, formPet, MODELOS, montarMensagem, fotoPet, refazer } from './forms.js?v=1';
import { linkWhats } from './util.js?v=1';

const L = { busca: '' }; let aba = 'tutores';
const linkTutor = (t) => new URL('tutor.html', location.href).href.split('?')[0] + '#' + t.token;
const ROT = { confirmacao: 'Confirmação', lembrete: 'Lembrete', vacina: 'Vacina', retorno: 'Retorno', banho_pronto: 'Pet pronto', outro: 'Outro' };

function tutores() {
  const q = normal(L.busca); const ts = S.D.tutores.filter((t) => t.ativo && (!q || normal(t.nome).includes(q) || normal(t.telefone).includes(q) || petsDoTutor(t.id).some((p) => normal(p.nome).includes(q))));
  return `<div class="card"><div class="ag-barra"><label class="cp" style="flex:1;min-width:220px"><span>Buscar tutor</span><input type="search" data-f="busca" value="${esc(L.busca)}" placeholder="Nome, telefone ou nome do pet"></label></div><div class="tab-rolagem"><table class="t"><thead><tr><th>Tutor</th><th>Telefone</th><th>Pets</th><th></th></tr></thead><tbody>${ts.map((t) => `<tr><td><a href="#/clientes/${esc(t.id)}" data-ir="#/clientes/${esc(t.id)}"><b>${esc(t.nome)}</b></a></td><td>${esc(foneBR(t.telefone))}</td><td>${petsDoTutor(t.id).filter((p) => p.ativo).map((p) => esc(p.nome)).join(', ')}</td><td class="n">${t.telefone && t.aceita_whatsapp !== false ? `<button class="bt bt-peq" data-acao="msg-livre" data-id="${esc(t.id)}">${ico('whats')} Mensagem</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="vazio">Nenhum tutor encontrado.</td></tr>'}</tbody></table></div></div>`;
}
function lembretes() {
  const hj = iso(new Date()), em30 = iso(new Date(Date.now() + 30 * 864e5)), amanha = iso(new Date(Date.now() + 864e5));
  const vac = S.D.vacinas.filter((v) => v.proxima_dose && v.proxima_dose <= em30 && !S.D.vacinas.some((o) => o !== v && o.pet_id === v.pet_id && o.nome === v.nome && o.aplicada_em > v.aplicada_em)).sort((a, b) => a.proxima_dose.localeCompare(b.proxima_dose));
  const conf = S.D.agenda.filter((a) => a.status === 'agendado' && !a.confirmado_whatsapp && iso(new Date(a.inicio)) >= hj && iso(new Date(a.inicio)) <= amanha);
  const prontos = S.D.agenda.filter((a) => a.tipo === 'banho' && a.etapa === 'finalizado' && iso(new Date(a.inicio)) === hj);
  const bloco = (titulo, ic, itens, linha) => `<section class="card"><div class="card-t">${ico(ic)} ${esc(titulo)} <span class="rotulo">${itens.length}</span></div>${itens.length ? itens.map(linha).join('') : '<p class="vazio">Nada por aqui.</p>'}</section>`;
  return `<div class="g-2"><div class="col">
  ${tem('clinica') ? bloco('Vacinas chegando', 'seringa', vac, (v) => { const p = pet(v.pet_id); return `<div class="lin" style="align-items:center"><span class="pet-mini">${fotoPet(p)}<span><b>${esc(p?.nome)}</b><small>${esc(v.nome)} · ${esc(dataBR(v.proxima_dose))}${v.proxima_dose < hj ? ' (vencida)' : ''}</small></span></span><button class="bt bt-peq" data-whats="vacina" data-tutor="${esc(p?.tutor_id)}" data-pet="${esc(p?.id)}" data-vacina="${esc(v.nome)}" data-data="${esc(dataBR(v.proxima_dose))}">${ico('whats')} Avisar</button></div>`; }) : ''}</div>
  <div class="col">${bloco('Confirmações pendentes (hoje e amanhã)', 'agenda', conf, (a) => { const p = pet(a.pet_id); return `<div class="lin" style="align-items:center"><span class="pet-mini">${fotoPet(p)}<span><b>${esc(p?.nome)}</b><small>${esc(dataBR(a.inicio))} ${esc(horaBR(a.inicio))} · ${esc(servico(a.servico_id)?.nome || '')}</small></span></span><button class="bt bt-peq" data-whats="confirmacao" data-tutor="${esc(a.tutor_id)}" data-pet="${esc(a.pet_id)}" data-ag="${esc(a.id)}" data-data="${esc(dataBR(a.inicio))}" data-hora="${esc(horaBR(a.inicio))}" data-servico="${esc(servico(a.servico_id)?.nome || '')}">${ico('whats')} Pedir confirmação</button></div>`; })}
  ${tem('banho') ? bloco('Pets prontos para buscar', 'tesoura', prontos, (a) => { const p = pet(a.pet_id); return `<div class="lin" style="align-items:center"><span class="pet-mini">${fotoPet(p)}<b>${esc(p?.nome)}</b></span><button class="bt bt-peq" data-whats="banho_pronto" data-tutor="${esc(a.tutor_id)}" data-pet="${esc(a.pet_id)}" data-ag="${esc(a.id)}">${ico('whats')} Avisar</button></div>`; }) : ''}</div></div>
  <p class="sub">O Quíron não manda nada sozinho: o botão abre o seu WhatsApp com o texto pronto, e você só toca em enviar.</p>`;
}
function modelos() {
  return `<div class="card"><p>Edite os textos que o WhatsApp abre. Use as palavras entre chaves: <code>{tutor}</code> <code>{pet}</code> <code>{servico}</code> <code>{data}</code> <code>{hora}</code> <code>{vacina}</code> <code>{clinica}</code>.</p>
  <form data-form="modelos" class="col">${Object.entries(MODELOS).map(([k, [nome, base]]) => `${area(nome, k, S.cfg.mensagens?.[k] || base, { linhas: 3, max: 600 })}<div class="sub">Prévia: ${esc(montarMensagem(k, { tutor: 'Carlos Almeida', pet: 'Thor', servico: 'banho', data: '10/12', hora: '09:00', vacina: 'V10' }))}</div>`).join('')}<div><button class="bt bt-pri" type="submit">Salvar modelos</button> <button class="bt" type="button" data-acao="modelos-padrao">Voltar ao texto padrão</button></div></form></div>`;
}
function historico() {
  return `<div class="card"><div class="tab-rolagem"><table class="t"><thead><tr><th>Quando</th><th>Tutor</th><th>Pet</th><th>Tipo</th></tr></thead><tbody>${S.D.lembretes.slice(0, 60).map((l) => `<tr><td>${esc(dataHoraBR(l.criado))}</td><td>${esc(tutor(l.tutor_id)?.nome)}</td><td>${esc(pet(l.pet_id)?.nome || '')}</td><td>${esc(ROT[l.tipo] || l.tipo)}</td></tr>`).join('') || '<tr><td colspan="4" class="vazio">Nenhuma mensagem aberta ainda.</td></tr>'}</tbody></table></div></div>`;
}
function detalhe(t) {
  const link = linkTutor(t);
  return `<div class="cab"><button class="voltar" data-ir="#/clientes" aria-label="Voltar">${ico('setaE')}</button><div><h1>${esc(t.nome)}</h1><p>${esc(foneBR(t.telefone))}${t.email ? ' · ' + esc(t.email) : ''}</p></div><div class="dir"><button class="bt" data-acao="editar" data-id="${esc(t.id)}">${ico('lapis')} Editar</button><button class="bt bt-pri" data-novo-pet data-tutor="${esc(t.id)}">${ico('mais')} Novo pet</button></div></div>
  <div class="g-2"><section class="card"><div class="card-t">${ico('pata')} Pets</div>${petsDoTutor(t.id).filter((p) => p.ativo).map((p) => `<a class="lin" href="#/pets/${esc(p.id)}" data-ir="#/pets/${esc(p.id)}"><span class="pet-mini">${fotoPet(p)}<span><b>${esc(p.nome)}</b><small>${esc(p.raca || '')}</small></span></span>${ico('seta')}</a>`).join('') || '<p class="vazio">Sem pets.</p>'}</section>
  <div class="col"><section class="card"><div class="card-t">${ico('link')} Link do tutor</div><p class="sub">O tutor vê só as vacinas e os próximos horários dos pets, sem senha. Quem tem o link consegue abrir: mande só para ele.</p><div class="link-tutor"><code>${esc(link)}</code><button class="bt bt-peq" data-acao="copiar-link" data-id="${esc(t.id)}">${ico('copiar')} Copiar</button></div><p style="display:flex;gap:8px;flex-wrap:wrap">${t.telefone ? `<button class="bt bt-peq bt-ctn" data-acao="enviar-link" data-id="${esc(t.id)}">${ico('whats')} Enviar por WhatsApp</button>` : ''}<button class="bt bt-peq" data-acao="renovar-link" data-id="${esc(t.id)}">Gerar link novo</button></p></section>
  ${t.endereco || t.obs ? `<section class="card"><div class="card-t">${ico('lapis')} Anotações</div><p>${esc(t.endereco || '')}</p><p>${esc(t.obs || '')}</p></section>` : ''}
  <section class="card"><div class="card-t">${ico('whats')} Mensagens abertas</div>${S.D.lembretes.filter((l) => l.tutor_id === t.id).slice(0, 8).map((l) => `<div class="lin"><span>${esc(ROT[l.tipo] || l.tipo)}</span><span class="sub">${esc(dataHoraBR(l.criado))}</span></div>`).join('') || '<p class="vazio">Nenhuma ainda.</p>'}</section></div></div>`;
}
export default {
  render({ arg, q }) {
    if (arg) { const t = tutor(arg); return t ? detalhe(t) : '<div class="card"><p>Tutor não encontrado.</p></div>'; }
    if (q.get('aba') === 'vacinas') aba = 'lembretes';
    const abas = [['tutores', 'Tutores'], ['lembretes', 'Lembretes'], ['modelos', 'Modelos de mensagem'], ['historico', 'Histórico']];
    return `<div class="cab"><div><h1>Clientes</h1><p>Tutores, lembretes e mensagens por WhatsApp.</p></div><div class="dir"><button class="bt bt-pri" data-novo-tutor>${ico('mais')} Novo tutor</button></div></div>
    <div class="abas" role="tablist">${abas.map(([v, n]) => `<button role="tab" aria-selected="${aba === v}" data-acao="aba" data-v="${v}">${esc(n)}</button>`).join('')}</div>${{ tutores, lembretes, modelos, historico }[aba]()}`;
  },
  digita(el) { if (el.dataset.f === 'busca') { L.busca = el.value; const p = el.selectionStart; refazer(); const n = document.querySelector('[data-f=busca]'); n?.focus(); n?.setSelectionRange(p, p); } },
  async envia(form) {
    if (form.dataset.form !== 'modelos') return;
    const m = {}; Object.keys(MODELOS).forEach((k) => { const v = form[k].value.trim(); if (v && v !== MODELOS[k][1]) m[k] = v; });
    try { await salvarConfig({ mensagens: m }); toast('Modelos salvos.'); refazer(); } catch (e) { falha(e); }
  },
  async clique(acao, el) {
    const t = tutor(el.dataset.id);
    try {
      if (acao === 'aba') { aba = el.dataset.v; refazer(); }
      else if (acao === 'editar') formTutor(t);
      else if (acao === 'copiar-link') { await copiar(linkTutor(t)); toast('Link copiado.'); }
      else if (acao === 'enviar-link') window.open(linkWhats(t.telefone, `Olá, ${t.nome.split(' ')[0]}! Aqui você acompanha as vacinas e os próximos horários dos seus pets: ${linkTutor(t)} — ${S.cfg.nome || S.espacoNome}`), '_blank', 'noopener');
      else if (acao === 'renovar-link') { if (await confirma('O link antigo deixa de funcionar. Gerar um novo?', 'Gerar link novo')) { const tk = await rpc('quiron_renovar_link', { p_tutor: t.id }); t.token = tk; toast('Link novo gerado.'); refazer(); } }
      else if (acao === 'msg-livre') { if (t.telefone) window.open(linkWhats(t.telefone, `Olá, ${t.nome.split(' ')[0]}! `), '_blank', 'noopener'); }
      else if (acao === 'modelos-padrao') { await salvarConfig({ mensagens: {} }); toast('Textos padrão de volta.'); refazer(); }
    } catch (e) { falha(e); }
  },
};
