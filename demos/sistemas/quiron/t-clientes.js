// Quíron · Relacionamento (clientes): mensagens de confirmação e vacina para abrir no WhatsApp, fila, modelos, tutores e link do tutor
import { esc, ico, iso, dataBR, dataHoraBR, horaBR, foneBR, normal, copiar, toast, confirma, janela, area, ESPECIE } from './util.js?v=13';
import { S, tem, pet, tutor, servico, rpc, alterar, salvarConfig, falha, petsDoTutor } from './dados.js?v=13';
import { formTutor, formPet, MODELOS, montarMensagem, fotoPet, refazer, abrirWhats } from './forms.js?v=13';
import { linkWhats } from './util.js?v=13';

const L = { busca: '', periodo: '7', servico: '', situacao: '', sel: new Set(), foco: null }; let aba = 'mensagens';
const linkTutor = (t) => new URL('tutor.html', location.href).href.split('?')[0] + '#' + t.token;
const ROT = { confirmacao: 'Confirmação', lembrete: 'Lembrete', vacina: 'Vacina', retorno: 'Retorno', banho_pronto: 'Pet pronto', outro: 'Outro' };
// fila de envio: o navegador só abre uma janela por toque, então cada abertura é um clique. ENVIO guarda o que a pessoa confirmou nesta tela.
const FILA = { keys: [], pos: 0, aguardando: false };
const ENVIO = {};
const itemDaChave = (k) => itens().find((i) => i.key === k);
function abrirDaFila() {
  while (FILA.pos < FILA.keys.length) {
    const i = itemDaChave(FILA.keys[FILA.pos]); const t = i && tutor(i.tutor_id);
    if (i && t?.telefone && t.aceita_whatsapp !== false) break;
    if (i) { ENVIO[i.key] = 'pulada'; toast(`${t?.nome || 'Este tutor'} não recebe mensagem por WhatsApp: pulado.`, 'erro'); }
    FILA.pos++;
  }
  const i = FILA.keys[FILA.pos] && itemDaChave(FILA.keys[FILA.pos]);
  if (!i) { FILA.keys = []; FILA.pos = 0; FILA.aguardando = false; refazer(); toast('Fila concluída.'); return; }
  FILA.aguardando = true;
  abrirWhats(i.tipo === 'vacina' ? 'vacina' : 'confirmacao', i.tutor_id, i.pet_id, i.agenda_id, i.ctx);
  refazer();
}
function comecarFila() {
  FILA.keys = itens().filter((i) => L.sel.has(i.key)).sort((a, b) => a.dia.localeCompare(b.dia) || a.hora.localeCompare(b.hora)).map((i) => i.key);
  FILA.pos = 0; abrirDaFila();
}
// ao voltar para a aba depois de abrir o WhatsApp, pergunta se a mensagem foi enviada
function perguntaEnvio(i) {
  const t = tutor(i.tutor_id), p = pet(i.pet_id); const restam = FILA.keys.length - FILA.pos - 1;
  const d = janela({ titulo: `Você enviou para ${t?.nome || 'o tutor'}?`, semRodape: true, largura: 480,
    corpo: `<p>Mensagem sobre ${esc(p?.nome || 'o pet')} (${esc(i.servico)}). ${restam ? `Faltam ${restam} depois desta.` : 'É a última da fila.'}</p><div class="btn-par"><button type="button" class="bt bt-pri" data-r="enviada">Enviei</button><button type="button" class="bt" data-r="pulada">Pular</button><button type="button" class="bt bt-peri" data-r="parar">Parar</button></div><p class="sub" style="margin:8px 0 0">Quem envia é você, pelo WhatsApp. Aqui só fica registrado o que você confirmar.</p>` });
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-r]'); if (!b) return; const r = b.dataset.r;
    if (r === 'parar') { FILA.keys = []; FILA.pos = 0; FILA.aguardando = false; toast('Fila parada. O que já foi marcado continua marcado.'); }
    else { ENVIO[i.key] = r; FILA.pos++; if (FILA.pos >= FILA.keys.length) { FILA.keys = []; FILA.pos = 0; FILA.aguardando = false; toast('Fila concluída.'); } else { FILA.aguardando = false; toast(`Próxima: ${tutor(itemDaChave(FILA.keys[FILA.pos])?.tutor_id)?.nome || ''}. Toque em Abrir WhatsApp.`); } }
    d.fechar(); refazer();
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !FILA.aguardando) return;
  FILA.aguardando = false; const i = itemDaChave(FILA.keys[FILA.pos]); if (i) perguntaEnvio(i);
});
const situacaoTxt = (i) => { if (ENVIO[i.key] === 'enviada') return '<span class="rotulo r-verde">Enviada por você</span>'; if (ENVIO[i.key] === 'pulada') return '<span class="rotulo r-cinza">Pulada</span>'; return `<span class="rotulo ${SIT[i.sit][1]}">${SIT[i.sit][0]}</span>${i.sit === 'aberto' && i.abertoEm ? `<small class="sub" style="display:block">Aberto às ${esc(horaBR(i.abertoEm))}</small>` : ''}`; };

function tutores() {
  const q = normal(L.busca); const ts = S.D.tutores.filter((t) => t.ativo && (!q || normal(t.nome).includes(q) || normal(t.telefone).includes(q) || petsDoTutor(t.id).some((p) => normal(p.nome).includes(q))));
  return `<div class="card"><div class="ag-barra"><label class="cp" style="flex:1;min-width:220px"><span>Buscar tutor</span><input type="search" data-f="busca" value="${esc(L.busca)}" placeholder="Nome, telefone ou nome do pet"></label></div><div class="tab-rolagem"><table class="t"><thead><tr><th>Tutor</th><th>Telefone</th><th>Pets</th><th></th></tr></thead><tbody>${ts.map((t) => `<tr><td><a href="#/clientes/${esc(t.id)}" data-ir="#/clientes/${esc(t.id)}"><b>${esc(t.nome)}</b></a></td><td>${esc(foneBR(t.telefone))}</td><td>${petsDoTutor(t.id).filter((p) => p.ativo).map((p) => esc(p.nome)).join(', ')}</td><td class="n">${t.telefone && t.aceita_whatsapp !== false ? `<button class="bt bt-peq" data-acao="msg-livre" data-id="${esc(t.id)}">${ico('whats')} Mensagem</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="vazio">Nenhum tutor encontrado.</td></tr>'}</tbody></table></div></div>`;
}
// Mensagens: confirmações (agenda) e lembretes de vacina. "WhatsApp aberto" = o botão abriu o wa.me (registrado em lembretes).
const SIT = { pendente: ['Pendente', 'r-amb'], aberto: ['WhatsApp aberto', 'r-azul'], confirmado: ['Confirmado', 'r-verde'] };
const DIAS = (n) => iso(new Date(Date.now() + n * 864e5));
const ha30 = () => Date.now() - 30 * 864e5;
function itens() {
  const abertos = new Map(); S.D.lembretes.filter((l) => l.agenda_id).sort((a, b) => String(a.criado).localeCompare(String(b.criado))).forEach((l) => abertos.set(l.agenda_id, l.criado)); // quando o WhatsApp foi aberto
  const out = S.D.agenda.filter((a) => ['agendado', 'confirmado'].includes(a.status) && tutor(a.tutor_id)).map((a) => {
    const nome = servico(a.servico_id)?.nome || 'Atendimento', conf = !!a.confirmado_whatsapp || a.status === 'confirmado';
    return { key: 'a:' + a.id, tipo: 'confirmacao', tutor_id: a.tutor_id, pet_id: a.pet_id, agenda_id: a.id, servico: nome, dia: iso(new Date(a.inicio)), hora: horaBR(a.inicio), data: dataBR(a.inicio), sit: conf ? 'confirmado' : abertos.has(a.id) ? 'aberto' : 'pendente', abertoEm: abertos.get(a.id) || null, ts: +new Date(a.inicio), ctx: { data: dataBR(a.inicio), hora: horaBR(a.inicio), servico: nome } };
  });
  const lim = DIAS(30);
  S.D.vacinas.filter((v) => v.proxima_dose && !S.D.vacinas.some((o) => o !== v && o.pet_id === v.pet_id && o.nome === v.nome && o.aplicada_em > v.aplicada_em)).forEach((v) => {
    const p = pet(v.pet_id); if (!p || !p.ativo || !tutor(p.tutor_id) || v.proxima_dose > lim) return;
    const ult = S.D.lembretes.filter((l) => l.tipo === 'vacina' && l.pet_id === p.id && new Date(l.criado).getTime() >= ha30() && String(l.texto || '').includes(v.nome)).map((l) => l.criado).sort().pop(); const jaAberto = !!ult;
    out.push({ key: 'v:' + v.id, tipo: 'vacina', tutor_id: p.tutor_id, pet_id: p.id, agenda_id: null, servico: 'Vacina', dia: v.proxima_dose, hora: '', data: dataBR(v.proxima_dose), sit: jaAberto ? 'aberto' : 'pendente', abertoEm: ult || null, ts: +new Date(v.proxima_dose + 'T09:00:00'), ctx: { vacina: v.nome, data: dataBR(v.proxima_dose) } });
  });
  return out;
}
function filtrados() {
  const agora = Date.now(); const hj = iso(new Date()), fim = L.periodo === '30' ? DIAS(30) : DIAS(7), q = normal(L.busca);
  return itens().filter((i) => {
    const naData = L.periodo === 'atrasadas' ? i.dia < hj : L.periodo === 'hoje' ? i.dia === hj : L.periodo === 'amanha' ? i.dia === DIAS(1) : (i.tipo === 'vacina' && i.dia < hj) || (i.dia >= hj && i.dia <= fim);
    const doServico = !L.servico || (L.servico === 'Vacina' ? i.tipo === 'vacina' : i.servico === L.servico);
    const busca = !q || normal(tutor(i.tutor_id)?.nome).includes(q) || normal(pet(i.pet_id)?.nome).includes(q);
    return naData && doServico && (!L.situacao || i.sit === L.situacao) && busca;
  }).sort((a, b) => Math.abs(a.ts - agora) - Math.abs(b.ts - agora)); // o horário mais próximo de agora vem primeiro
}
function indicadoresRel() {
  const hj = iso(new Date()), tudo = itens(), ag7 = tudo.filter((i) => i.tipo === 'confirmacao' && i.dia >= hj && i.dia <= DIAS(7));
  const conf = ag7.filter((i) => i.sit === 'confirmado').length, abertos = S.D.lembretes.filter((l) => new Date(l.criado).getTime() >= ha30()).length;
  const card = (ic, nome, v, tom) => `<div class="bn-ind ${tom}">${ico(ic)}<span><small>${esc(nome)}</small><b>${esc(v)}</b></span></div>`;
  return `<div class="bn-inds rel-inds">${card('whats', 'WhatsApp abertos (30 dias)', abertos, 'tom-verde')}${card('check', 'Confirmados (7 dias)', ag7.length ? Math.round((conf * 100) / ag7.length) + '%' : '—', 'tom-verde')}${card('alerta', 'Pendentes (7 dias)', ag7.length - conf, 'tom-laranja')}${card('seringa', 'Vacinas a vencer (30 dias)', tudo.filter((i) => i.tipo === 'vacina').length, 'tom-lilas')}</div>`;
}
const focoItem = (lista) => lista.find((i) => i.key === L.foco) || lista.find((i) => L.sel.has(i.key)) || lista[0] || null;
function linhaMsg(i) {
  const t = tutor(i.tutor_id), p = pet(i.pet_id);
  return `<tr><td><input type="checkbox" data-sel="${esc(i.key)}" ${L.sel.has(i.key) ? 'checked' : ''} aria-label="Selecionar mensagem de ${esc(t?.nome)}"></td><td><button class="lk-n" data-acao="foco" data-id="${esc(i.key)}"><b>${esc(t?.nome)}</b></button><small class="sub" style="display:block">${esc(foneBR(t?.telefone))}</small></td><td><span class="pet-mini">${fotoPet(p)}<span><b>${esc(p?.nome)}</b><small>${esc(p?.raca || ESPECIE[p?.especie] || '')}</small></span></span></td><td><span class="rotulo ${i.tipo === 'vacina' ? 'r-roxo' : 'r-azul'}">${ico(i.tipo === 'vacina' ? 'seringa' : 'tesoura')} ${esc(i.servico)}</span></td><td>${esc(i.data)}${i.hora ? ' ' + esc(i.hora) : ''}</td><td><button class="bt bt-peq" data-acao="wa" data-id="${esc(i.key)}" aria-label="Abrir WhatsApp para ${esc(t?.nome)}">${ico('whats')} Abrir</button></td><td>${situacaoTxt(i)}</td></tr>`;
}
function previa(i) {
  if (!i) return '<section class="card"><div class="card-t">' + ico('whats') + ' Pré-visualização da mensagem</div><p class="vazio">Nenhuma mensagem no filtro.</p></section>';
  const t = tutor(i.tutor_id), p = pet(i.pet_id), texto = montarMensagem(i.tipo === 'vacina' ? 'vacina' : 'confirmacao', { tutor: t?.nome, pet: p?.nome, ...i.ctx });
  return `<section class="card"><div class="card-t">${ico('whats')} Pré-visualização da mensagem</div><div class="bolha">${esc(texto)}</div><p class="sub" style="margin:8px 0">Para ${esc(t?.nome)} · ${esc(p?.nome)}. Situação: <span class="rotulo ${SIT[i.sit][1]}">${SIT[i.sit][0]}</span></p><button class="bt bt-pri bn-cheio" data-acao="wa" data-id="${esc(i.key)}">${ico('whats')} Abrir WhatsApp com este texto</button><p class="sub" style="margin:8px 0 0">O WhatsApp abre com o texto pronto. Você confere e envia por lá.</p></section>`;
}
function filaCard() {
  const sel = itens().filter((i) => L.sel.has(i.key));
  if (FILA.keys.length) {
    const i = itemDaChave(FILA.keys[FILA.pos]); const t = i && tutor(i.tutor_id), p = i && pet(i.pet_id);
    return `<section class="card"><div class="card-t">${ico('fila')} Fila de envio <span class="rotulo">${Math.min(FILA.pos + 1, FILA.keys.length)} de ${FILA.keys.length}</span></div>${i ? `<p style="margin:0 0 8px"><b>Próxima: ${esc(t?.nome)}</b><small class="sub" style="display:block">${esc(p?.nome)} · ${esc(i.data)}</small></p><button class="bt bt-pri bn-cheio" data-acao="fila-abrir">${ico('whats')} Abrir WhatsApp de ${esc(t?.nome)}</button>` : '<p class="sub">Esta mensagem saiu da lista. Toque em Parar a fila.</p>'}<p class="sub" style="margin:8px 0 0">Você envia pelo WhatsApp. Ao voltar para esta aba, eu pergunto se você enviou.</p><button class="bt bt-peri bn-cheio" style="margin-top:8px" data-acao="fila-parar">Parar a fila</button></section>`;
  }
  return `<section class="card"><div class="card-t">${ico('fila')} Fila de envio <span class="rotulo">${sel.length}</span></div>${sel.map((i) => { const t = tutor(i.tutor_id), p = pet(i.pet_id); return `<div class="lin" style="align-items:center"><span><b>${esc(t?.nome)}</b><small class="sub"> ${esc(p?.nome)} · ${esc(i.data)}</small></span><button class="bt bt-peq" data-acao="wa" data-id="${esc(i.key)}">${ico('whats')} Abrir</button></div>`; }).join('') || '<p class="vazio">Marque as mensagens na tabela para montar a fila.</p>'}${sel.length >= 2 ? `<button class="bt bt-pri bn-cheio" style="margin-top:10px" data-acao="fila-comecar">${ico('whats')} Começar a fila (${sel.length})</button>` : ''}${sel.length ? '<p class="sub" style="margin:8px 0 0">Cada toque abre o WhatsApp de um tutor, com o texto pronto. Você envia por lá e volta aqui.</p>' : ''}</section>`;
}
function linkCard(t) {
  if (!t) return '';
  return `<section class="card"><div class="card-t">${ico('link')} Link do tutor (sem app)</div><p class="sub">${esc(t.nome)} vê as vacinas e os próximos horários, sem senha. Mande só para ele.</p><div class="link-tutor"><code>${esc(linkTutor(t))}</code><button class="bt bt-peq" data-acao="copiar-link" data-id="${esc(t.id)}" aria-label="Copiar link do tutor">${ico('copiar')} Copiar</button></div><button class="bt bn-cheio" data-acao="abrir-link" data-id="${esc(t.id)}" style="margin-top:10px">${ico('link')} Abrir link do tutor</button></section>`;
}
function mensagens() {
  const lista = filtrados(), foco = focoItem(lista), todos = lista.length > 0 && lista.every((i) => L.sel.has(i.key));
  const opt = (v, n, cur) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(n)}</option>`;
  const nomes = [...new Set(S.D.servicos.filter((s) => s.ativo).map((s) => s.nome))].sort();
  return `<div class="rel-grade"><section class="card"><div class="rel-filtros">
    <label class="cp"><span>Período</span><select data-f="periodo">${opt('atrasadas', 'Atrasadas', L.periodo)}${opt('hoje', 'Hoje', L.periodo)}${opt('amanha', 'Amanhã', L.periodo)}${opt('7', 'Próximos 7 dias', L.periodo)}${opt('30', 'Próximos 30 dias', L.periodo)}</select></label>
    <label class="cp"><span>Serviço</span><select data-f="servico">${opt('', 'Todos', L.servico)}${nomes.map((n) => opt(n, n, L.servico)).join('')}${opt('Vacina', 'Vacina', L.servico)}</select></label>
    <label class="cp"><span>Situação</span><select data-f="situacao">${opt('', 'Todas', L.situacao)}${opt('pendente', 'Pendente', L.situacao)}${opt('aberto', 'WhatsApp aberto', L.situacao)}${opt('confirmado', 'Confirmado', L.situacao)}</select></label>
    <label class="cp" style="flex:1;min-width:200px"><span>Buscar</span><input type="search" data-f="busca" value="${esc(L.busca)}" placeholder="Tutor ou pet"></label></div>
    <div class="tab-rolagem"><table class="t rel-t"><thead><tr><th><input type="checkbox" data-sel-todos aria-label="Selecionar todas as mensagens visíveis" ${todos ? 'checked' : ''}></th><th>Tutor</th><th>Pet</th><th>Serviço</th><th>Data e hora</th><th>WhatsApp</th><th>Situação</th></tr></thead><tbody>${lista.map(linhaMsg).join('') || '<tr><td colspan="7" class="vazio">Nenhuma mensagem para este filtro.</td></tr>'}</tbody></table></div></section>
    <div class="col">${previa(foco)}${filaCard()}${foco ? linkCard(tutor(foco.tutor_id)) : ''}</div></div>`;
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
    if (q.get('aba') === 'vacinas') aba = 'mensagens';
    const abas = [['mensagens', 'Mensagens'], ['tutores', 'Tutores'], ['modelos', 'Modelos de mensagem'], ['historico', 'Histórico']];
    return `<div class="cab"><div><h1>Relacionamento</h1><p>Confirmações e lembretes para enviar pelo WhatsApp.</p></div><div class="dir"><button class="bt bt-pri" data-novo-tutor>${ico('mais')} Novo tutor</button></div></div>
    ${aba === 'mensagens' ? indicadoresRel() : ''}
    <div class="abas-linha"><div class="abas" role="tablist">${abas.map(([v, n]) => `<button role="tab" aria-selected="${aba === v}" data-acao="aba" data-v="${v}">${esc(n)}</button>`).join('')}</div>${aba === 'mensagens' ? '<button class="bt bt-pri" data-acao="enviar-lembrete">' + ico('whats') + ' Enviar lembrete</button>' : ''}</div>${{ mensagens, tutores, modelos, historico }[aba]()}`;
  },
  digita(el) { if (el.dataset.f === 'busca') { L.busca = el.value; const p = el.selectionStart; refazer(); const n = document.querySelector('[data-f=busca]'); n?.focus(); n?.setSelectionRange(p, p); } },
  muda(el) {
    if (['periodo', 'servico', 'situacao'].includes(el.dataset.f)) { L[el.dataset.f] = el.value; refazer(); }
    else if (el.dataset.sel !== undefined) { if (el.checked) L.sel.add(el.dataset.sel); else L.sel.delete(el.dataset.sel); refazer(); }
    else if (el.dataset.selTodos !== undefined) { filtrados().forEach((i) => (el.checked ? L.sel.add(i.key) : L.sel.delete(i.key))); refazer(); }
  },
  async envia(form) {
    if (form.dataset.form !== 'modelos') return;
    const m = { despesas_repetir: S.cfg.mensagens?.despesas_repetir || [] }; Object.keys(MODELOS).forEach((k) => { const v = form[k].value.trim(); if (v && v !== MODELOS[k][1]) m[k] = v; });
    try { await salvarConfig({ mensagens: m }); toast('Modelos salvos.'); refazer(); } catch (e) { falha(e); }
  },
  async clique(acao, el) {
    const t = tutor(el.dataset.id);
    try {
      if (acao === 'aba') { aba = el.dataset.v; refazer(); }
      else if (acao === 'foco') { L.foco = el.dataset.id; refazer(); }
      else if (acao === 'enviar-lembrete') { const i = focoItem(filtrados()); if (i) { await abrirWhats(i.tipo === 'vacina' ? 'vacina' : 'confirmacao', i.tutor_id, i.pet_id, i.agenda_id, i.ctx); refazer(); } else toast('Nenhuma mensagem no filtro.'); }
      else if (acao === 'wa') { const i = itens().find((x) => x.key === el.dataset.id); if (i) { await abrirWhats(i.tipo === 'vacina' ? 'vacina' : 'confirmacao', i.tutor_id, i.pet_id, i.agenda_id, i.ctx); refazer(); } }
      else if (acao === 'editar') formTutor(t);
      else if (acao === 'copiar-link') { await copiar(linkTutor(t)); toast('Link copiado.'); }
      else if (acao === 'abrir-link') window.open(linkTutor(t), '_blank', 'noopener');
      else if (acao === 'enviar-link') window.open(linkWhats(t.telefone, `Olá, ${t.nome.split(' ')[0]}! Aqui você acompanha as vacinas e os próximos horários dos seus pets: ${linkTutor(t)} — ${S.cfg.nome || S.espacoNome}`), '_blank', 'noopener');
      else if (acao === 'renovar-link') { if (await confirma('O link antigo deixa de funcionar. Gerar um novo?', 'Gerar link novo')) { const tk = await rpc('quiron_renovar_link', { p_tutor: t.id }); t.token = tk; toast('Link novo gerado.'); refazer(); } }
      else if (acao === 'fila-comecar') comecarFila();
      else if (acao === 'fila-abrir') abrirDaFila();
      else if (acao === 'fila-parar') { FILA.keys = []; FILA.pos = 0; FILA.aguardando = false; refazer(); }
      else if (acao === 'msg-livre') { if (t.telefone) window.open(linkWhats(t.telefone, `Olá, ${t.nome.split(' ')[0]}! `), '_blank', 'noopener'); }
      else if (acao === 'modelos-padrao') { await salvarConfig({ mensagens: { despesas_repetir: S.cfg.mensagens?.despesas_repetir || [] } }); toast('Textos padrão de volta.'); refazer(); }
    } catch (e) { falha(e); }
  },
};
