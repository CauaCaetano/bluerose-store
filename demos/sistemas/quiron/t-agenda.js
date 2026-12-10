// Quíron · Agenda (dia, semana e mês) com painel do agendamento
import { esc, brl, ico, iso, dia0, addDias, horaBR, dataBR, DIAS, MESES, foneBR, toast, confirma } from './util.js?v=1';
import { S, tem, pet, tutor, nomeProf, servico, alterar, falha } from './dados.js?v=1';
import { formAgendamento, formAtendimento, fotoPet, refazer } from './forms.js?v=1';

const E = { modo: 'semana', ref: dia0(new Date()), prof: '', tipo: '', sel: null };
const H0 = 8, H1 = 19, PX = 56;
const classe = (a) => (['cancelado', 'faltou'].includes(a.status) ? 't-fora ' : '') + (a.tipo === 'banho' ? 't-banho' : a.subtipo === 'vacina' ? 't-vacina' : a.subtipo === 'retorno' ? 't-retorno' : 't-consulta');
const ROT_STATUS = { agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Em atendimento', concluido: 'Concluído', cancelado: 'Cancelado', faltou: 'Faltou' };
const seg = (d) => { const x = dia0(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const lista = () => S.D.agenda.filter((a) => (!E.prof || a.profissional_id === E.prof) && (!E.tipo || (E.tipo === 'banho' ? a.tipo === 'banho' : a.tipo === 'consulta' && (E.tipo === 'consulta' ? a.subtipo !== 'vacina' && a.subtipo !== 'retorno' : a.subtipo === E.tipo))) && (a.tipo === 'banho' ? tem('banho') : tem('clinica')));
const evento = (a) => {
  const ini = new Date(a.inicio), fim = new Date(a.fim); const min = ini.getHours() * 60 + ini.getMinutes() - H0 * 60; const dur = Math.max(25, (fim - ini) / 60000);
  const p = pet(a.pet_id);
  return `<button class="ev ${classe(a)}" style="top:${min / 60 * PX}px;height:${Math.max(30, dur / 60 * PX - 2)}px" data-acao="sel" data-id="${esc(a.id)}" aria-pressed="${E.sel === a.id}" aria-label="${esc(horaBR(a.inicio) + ' ' + (p?.nome || ''))}">${fotoPet(p)}<span class="corpo"><b>${esc(horaBR(a.inicio))} ${esc(p?.nome)}</b><span>${esc(servico(a.servico_id)?.nome || '')}</span><span>${esc(nomeProf(a.profissional_id))}</span></span>${a.confirmado_whatsapp ? ico('whats', 'zap') : ''}</button>`;
};
function grade(dias) {
  const cols = `54px repeat(${dias.length}, minmax(${dias.length > 1 ? 118 : 300}px, 1fr))`; const hj = iso(new Date()); const L = lista();
  const horas = [...Array(H1 - H0)].map((_, i) => `<div>${String(H0 + i).padStart(2, '0')}:00</div>`).join('');
  return `<div class="sem"><div class="sem-cab" style="grid-template-columns:${cols}"><div style="border:0"></div>${dias.map((d) => `<div class="${iso(d) === hj ? 'hj' : ''}">${DIAS[d.getDay()].slice(0, 3)}<small>${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}</small></div>`).join('')}</div>
  <div class="sem-grade" style="grid-template-columns:${cols}"><div class="sem-h">${horas}</div>${dias.map((d) => `<div class="sem-dia ${iso(d) === hj ? 'hj' : ''}">${[...Array(H1 - H0)].map(() => '<div class="linha"></div>').join('')}${L.filter((a) => iso(new Date(a.inicio)) === iso(d)).map(evento).join('')}</div>`).join('')}</div></div>`;
}
function mes() {
  const p1 = new Date(E.ref.getFullYear(), E.ref.getMonth(), 1), ini = seg(p1), L = lista(), hj = iso(new Date());
  const cel = [...Array(42)].map((_, i) => { const d = addDias(ini, i); const evs = L.filter((a) => iso(new Date(a.inicio)) === iso(d)).sort((a, b) => a.inicio.localeCompare(b.inicio));
    return `<div class="${d.getMonth() !== p1.getMonth() ? 'fora' : ''} ${iso(d) === hj ? 'hj' : ''}"><b>${d.getDate()}</b>${evs.slice(0, 3).map((a) => `<button class="${classe(a)}" data-acao="sel" data-id="${esc(a.id)}">${esc(horaBR(a.inicio))} ${esc(pet(a.pet_id)?.nome)}</button>`).join('')}${evs.length > 3 ? `<small>+${evs.length - 3}</small>` : ''}</div>`; });
  return `<div class="mes-grade">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => `<div class="cab-d">${d}</div>`).join('')}${cel.join('')}</div>`;
}
function painel() {
  const a = S.D.agenda.find((x) => x.id === E.sel); if (!a) return `<aside class="card"><div class="card-t">${ico('agenda')} Detalhes</div><p class="vazio">Toque em um horário para ver os detalhes.</p></aside>`;
  const p = pet(a.pet_id), t = tutor(a.tutor_id), sv = servico(a.servico_id), d = { 'data-tutor': a.tutor_id, 'data-pet': a.pet_id, 'data-ag': a.id, 'data-data': dataBR(a.inicio), 'data-hora': horaBR(a.inicio), 'data-servico': sv?.nome || '' };
  const at = Object.entries(d).map(([k, v]) => `${k}="${esc(v)}"`).join(' '); const aberto = !['concluido', 'cancelado', 'faltou'].includes(a.status);
  return `<aside class="card"><div class="det-topo">${fotoPet(p, 'g')}<div><h3>${esc(p?.nome)}</h3><span class="sub">${esc(p?.raca || '')}</span><span class="rotulo ${a.status === 'concluido' ? 'r-verde' : a.status === 'cancelado' || a.status === 'faltou' ? 'r-verm' : 'r-azul'}">${esc(ROT_STATUS[a.status])}</span></div></div>
  <div class="det-linhas"><div>${ico('pessoas')} <span>${esc(t?.nome)}${t?.telefone ? ' · ' + esc(foneBR(t.telefone)) : ''}</span></div><div>${ico('relogio')} <span>${esc(dataBR(a.inicio))}, ${esc(horaBR(a.inicio))} às ${esc(horaBR(a.fim))}</span></div><div>${ico(a.tipo === 'banho' ? 'tesoura' : 'esteto')} <span>${esc(sv?.nome || '')}${a.assinatura_id ? ' (crédito de pacote)' : ''}</span></div><div>${ico('pessoas')} <span>${esc(nomeProf(a.profissional_id) || 'Sem profissional')}</span></div><div>${ico('moedas')} <span>${a.assinatura_id ? 'Pago pelo pacote' : brl(a.valor)}</span></div>${a.obs ? `<div>${ico('lapis')} <span>${esc(a.obs)}</span></div>` : ''}</div>
  ${a.confirmado_whatsapp ? `<div class="conf-ok">${ico('check')} Confirmado por WhatsApp</div>` : ''}
  ${aberto ? `<div class="btn-par">${!a.confirmado_whatsapp ? `<button class="bt bt-ctn" data-whats="confirmacao" ${at}>${ico('whats')} Pedir confirmação</button><button class="bt" data-acao="confirmou" data-id="${esc(a.id)}">${ico('check')} Tutor confirmou</button>` : `<button class="bt" data-whats="lembrete" ${at}>${ico('whats')} Lembrete</button>`}
  <button class="bt" data-acao="iniciar" data-id="${esc(a.id)}">${ico('relogio')} Iniciar atendimento</button>${a.tipo === 'consulta' && tem('clinica') ? `<button class="bt bt-pri" data-acao="atender" data-id="${esc(a.id)}">${ico('esteto')} Abrir prontuário</button>` : ''}<button class="bt bt-pri" data-ir="#/pdv?ag=${esc(a.id)}">${ico('carrinho')} Concluir e cobrar</button>
  <button class="bt" data-acao="editar" data-id="${esc(a.id)}">${ico('lapis')} Editar</button><button class="bt" data-acao="faltou" data-id="${esc(a.id)}">Faltou</button></div>` : `<div class="btn-par"><button class="bt" data-ir="#/pets/${esc(a.pet_id)}">${ico('pata')} Ver ficha</button><button class="bt" data-acao="editar" data-id="${esc(a.id)}">${ico('lapis')} Editar</button></div>`}</aside>`;
}
export default {
  render() {
    const r = E.ref; let titulo;
    if (E.modo === 'mes') titulo = `${MESES[r.getMonth()]} de ${r.getFullYear()}`; else if (E.modo === 'dia') titulo = `${DIAS[r.getDay()]}, ${r.toLocaleDateString('pt-BR')}`; else { const s = seg(r); titulo = `${s.toLocaleDateString('pt-BR')} a ${addDias(s, 6).toLocaleDateString('pt-BR')}`; }
    const dias = E.modo === 'dia' ? [r] : [...Array(7)].map((_, i) => addDias(seg(r), i));
    return `<div class="cab"><div><h1>Agenda</h1><p>Consultas, vacinas, retornos, banhos e tosas.</p></div><div class="dir"><button class="bt bt-pri" data-agendar="">${ico('mais')} Novo agendamento</button></div></div>
    <div class="ag-barra"><div class="seg" role="group" aria-label="Visualização">${[['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês']].map(([v, n]) => `<button data-acao="modo" data-v="${v}" aria-pressed="${E.modo === v}">${n}</button>`).join('')}</div>
      <div class="seg"><button data-acao="ant" aria-label="Anterior">‹</button><button data-acao="hoje">Hoje</button><button data-acao="prox" aria-label="Próximo">›</button></div><b style="font-size:1.1rem;align-self:center">${esc(titulo)}</b>
      <label class="cp"><span>Profissional</span><select data-f="prof"><option value="">Todos</option>${S.D.profissionais.filter((x) => x.ativo && ['veterinario', 'banhista', 'tosador'].includes(x.funcao)).map((x) => `<option value="${esc(x.id)}" ${E.prof === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
      <label class="cp"><span>Tipo</span><select data-f="tipo"><option value="">Todos</option>${tem('clinica') ? `<option value="consulta" ${E.tipo === 'consulta' ? 'selected' : ''}>Consulta</option><option value="vacina" ${E.tipo === 'vacina' ? 'selected' : ''}>Vacina</option><option value="retorno" ${E.tipo === 'retorno' ? 'selected' : ''}>Retorno</option>` : ''}${tem('banho') ? `<option value="banho" ${E.tipo === 'banho' ? 'selected' : ''}>Banho e tosa</option>` : ''}</select></label></div>
    <div class="legenda"><span><i style="background:#bfe9df"></i>Consulta</span><span><i style="background:#d6efc8"></i>Vacina</span><span><i style="background:#fde2b0"></i>Banho e tosa</span><span><i style="background:#cfe2f7"></i>Retorno</span></div>
    <div class="ag-corpo"><div>${E.modo === 'mes' ? mes() : grade(dias)}</div>${painel()}</div>`;
  },
  depois(main, arg) {
    if (arg.q.get('ag')) { E.sel = arg.q.get('ag'); }
    const a = S.D.agenda.find((x) => x.id === E.sel); const sc = main.querySelector('.sem'); if (sc && E.modo !== 'mes') sc.scrollTop = 0;
  },
  muda(el) { if (el.dataset.f) { E[el.dataset.f] = el.value; refazer(); } },
  async clique(acao, el) {
    const id = el.dataset.id; const a = S.D.agenda.find((x) => x.id === id);
    try {
      if (acao === 'sel') { E.sel = id; const d = new Date(a.inicio); if (E.modo === 'dia') E.ref = dia0(d); refazer(); }
      else if (acao === 'modo') { E.modo = el.dataset.v; refazer(); }
      else if (['ant', 'prox'].includes(acao)) { const s = acao === 'ant' ? -1 : 1; const r = new Date(E.ref); if (E.modo === 'mes') r.setMonth(r.getMonth() + s, 1); else r.setDate(r.getDate() + s * (E.modo === 'dia' ? 1 : 7)); E.ref = dia0(r); refazer(); }
      else if (acao === 'hoje') { E.ref = dia0(new Date()); refazer(); }
      else if (acao === 'confirmou') { await alterar('agenda', id, { confirmado_whatsapp: true, status: 'confirmado' }); toast('Marcado como confirmado.'); refazer(); }
      else if (acao === 'iniciar') { await alterar('agenda', id, { status: 'em_atendimento', ...(a.tipo === 'banho' && a.etapa === 'agendado' ? { etapa: 'recebido' } : {}) }); toast('Atendimento iniciado.'); refazer(); }
      else if (acao === 'faltou') { if (await confirma('Marcar que o tutor faltou?', 'Marcar falta')) { await alterar('agenda', id, { status: 'faltou' }); refazer(); } }
      else if (acao === 'editar') formAgendamento({ ag: a });
      else if (acao === 'atender') formAtendimento(pet(a.pet_id), null, a.id);
    } catch (e) { falha(e); }
  },
};
