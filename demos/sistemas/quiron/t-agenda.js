// Quíron · Agenda (dia, semana e mês): alternador Clínica / Banho e Tosa, horários simultâneos lado a lado, painel do próximo atendimento e lista de espera.
import { esc, brl, ico, iso, dia0, addDias, horaBR, dataBR, DIAS, MESES, foneBR, toast, confirma, duracaoTxt, PORTE, PELAGEM, FUNCAO_PROF, mesAbrev, janela, seleciona, campo, area as areaTxt, idade } from './util.js?v=14';
import { S, tem, pet, tutor, nomeProf, servico, alterar, inserir, apagar, falha } from './dados.js?v=14';
import { formAgendamento, formAtendimento, fotoPet, refazer } from './forms.js?v=14';
import { saldoPacote } from './cobranca.js?v=14';

const E = { modo: 'semana', ref: dia0(new Date()), prof: '', serv: '', sel: null, area: null, autoSel: true };
const H0 = 8, H1 = 18, PX = 66;
const areaAtual = () => { if (E.area && tem(E.area)) return E.area; return tem('clinica') ? 'clinica' : 'banho'; };
const classe = (a) => (['cancelado', 'faltou'].includes(a.status) ? 't-fora ' : '') + (a.tipo === 'banho' ? 't-banho' : a.subtipo === 'vacina' ? 't-vacina' : a.subtipo === 'retorno' ? 't-retorno' : 't-consulta');
const ROT_STATUS = { agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Em atendimento', concluido: 'Concluído', cancelado: 'Cancelado', faltou: 'Faltou' };
const seg = (d) => { const x = dia0(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const doArea = (a) => (a.tipo === 'banho' ? 'banho' : 'clinica');
const lista = () => S.D.agenda.filter((a) => doArea(a) === areaAtual() && (!E.prof || a.profissional_id === E.prof) && (!E.serv || a.servico_id === E.serv) && a.status !== 'cancelado');
const tipoArea = () => (areaAtual() === 'banho' ? 'banho' : 'consulta');
const listaEspera = (tipo) => S.D.espera.filter((x) => x.status === 'aguardando' && x.tipo === tipo);
const porteTxt = (p) => (p?.porte ? `P. ${PORTE[p.porte].toLowerCase()}${p.pelagem ? ' / ' + PELAGEM[p.pelagem].toLowerCase() : ''}` : '');

// distribui eventos que acontecem ao mesmo tempo em colunas lado a lado; o que passa do limite vira "+N"
function faixas(evs, max) {
  const o = [...evs].sort((a, b) => a.inicio.localeCompare(b.inicio)); const out = []; let grupo = [], fimGrupo = 0;
  const fecha = () => { if (!grupo.length) return; const n = Math.max(...grupo.map((g) => g.lane)) + 1; const vis = Math.min(n, max); grupo.forEach((g) => { g.n = vis; g.oculto = g.lane >= max; }); out.push(...grupo); grupo = []; };
  const lanesFim = [];
  o.forEach((a) => {
    const ini = +new Date(a.inicio), fim = Math.max(+new Date(a.fim), ini + 25 * 60000);
    if (grupo.length && ini >= fimGrupo) { fecha(); lanesFim.length = 0; }
    let l = lanesFim.findIndex((f) => f <= ini); if (l < 0) { l = lanesFim.length; lanesFim.push(0); } lanesFim[l] = fim; fimGrupo = Math.max(fimGrupo, fim);
    grupo.push({ a, lane: l, ini, fim });
  });
  fecha(); return out;
}
function evento(g, max) {
  const a = g.a; const p = pet(a.pet_id); const ini = new Date(a.inicio); const min = ini.getHours() * 60 + ini.getMinutes() - H0 * 60; const alt = Math.max(34, (g.fim - g.ini) / 60000 / 60 * PX - 2);
  const w = 100 / g.n; const sv = servico(a.servico_id)?.nome || '';
  return `<button class="ev ${classe(a)} n${g.n}" style="top:${min / 60 * PX}px;height:${alt}px;left:calc(${g.lane * w}% + 2px);width:calc(${w}% - 4px)" data-acao="sel" data-id="${esc(a.id)}" aria-pressed="${E.sel === a.id}" title="${esc(horaBR(a.inicio) + ' ' + (p?.nome || '') + ' · ' + sv + (p ? ' · ' + porteTxt(p) : ''))}" aria-label="${esc(horaBR(a.inicio) + ' ' + (p?.nome || '') + ' ' + sv)}">${fotoPet(p, 'pp')}<span class="corpo"><b>${g.n > 1 ? '' : esc(horaBR(a.inicio)) + ' '}${esc(p?.nome)}</b><span>${esc(sv)}</span>${a.tipo === 'banho' && g.n < 3 ? `<span class="pt">${esc(porteTxt(p))}</span>` : ''}${a.tipo === 'banho' && g.n < 3 && saldoPacote(a.pet_id) ? `<span class="pt">${esc(saldoPacote(a.pet_id))}</span>` : ''}</span>${a.confirmado_whatsapp ? ico('check', 'zap') : ''}</button>`;
}
function grade(dias) {
  const max = dias.length > 1 ? 2 : 4; const hj = iso(new Date()); const L = lista();
  const cols = `46px repeat(${dias.length}, minmax(${dias.length > 1 ? 118 : 320}px, 1fr))`;
  const horas = [...Array(H1 - H0)].map((_, i) => `<div>${String(H0 + i).padStart(2, '0')}:00</div>`).join('');
  return `<div class="sem"><div class="sem-cab" style="grid-template-columns:${cols}"><div style="border:0">Hora</div>${dias.map((d) => `<div class="${iso(d) === hj ? 'hj' : ''}">${DIAS[d.getDay()]}<small>${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}</small></div>`).join('')}</div>
  <div class="sem-grade" style="grid-template-columns:${cols}"><div class="sem-h">${horas}</div>${dias.map((d) => {
    const g = faixas(L.filter((a) => iso(new Date(a.inicio)) === iso(d)), max); const ocultos = g.filter((x) => x.oculto);
    // um "+N" por bloco de horário: aparece na posição do primeiro item escondido
    const chips = []; ocultos.forEach((x) => { const t = Math.floor(x.ini / 36e5); if (!chips.find((c) => c.t === t)) chips.push({ t, n: 0, x }); chips.find((c) => c.t === t).n++; });
    return `<div class="sem-dia ${iso(d) === hj ? 'hj' : ''}">${[...Array(H1 - H0)].map(() => '<div class="linha"></div>').join('')}${g.filter((x) => !x.oculto).map((x) => evento(x, max)).join('')}${chips.map((c) => { const ini = new Date(c.x.a.inicio); const min = ini.getHours() * 60 + ini.getMinutes() - H0 * 60; return `<button class="mais-ev" style="top:${min / 60 * PX}px" data-acao="dia" data-d="${iso(d)}" aria-label="Mais ${c.n} horários neste dia">+${c.n}</button>`; }).join('')}</div>`; }).join('')}</div></div>`;
}
// modo Dia: uma coluna por profissional da área, com o horário de cada um; "Sem profissional" quando houver
function gradeDia(d) {
  const ar = areaAtual(), dia = iso(d), hj = iso(new Date());
  const profs = S.D.profissionais.filter((x) => x.ativo && (ar === 'clinica' ? x.funcao === 'veterinario' : ['banhista', 'tosador'].includes(x.funcao)) && (!E.prof || x.id === E.prof));
  const L = lista().filter((a) => iso(new Date(a.inicio)) === dia);
  const semProf = L.filter((a) => !a.profissional_id || !profs.some((x) => x.id === a.profissional_id));
  const colunas = [...profs.map((x) => ({ nome: x.nome, funcao: FUNCAO_PROF[x.funcao] || '', evs: L.filter((a) => a.profissional_id === x.id) })), ...(semProf.length ? [{ nome: 'Sem profissional', funcao: '', evs: semProf }] : [])];
  if (!colunas.length) return '<section class="card"><p class="vazio">Nenhum profissional cadastrado nesta área.</p></section>';
  const cw = `46px repeat(${colunas.length}, minmax(170px, 1fr))`;
  const horas = [...Array(H1 - H0)].map((_, i) => `<div>${String(H0 + i).padStart(2, '0')}:00</div>`).join('');
  return `<div class="sem"><div class="sem-cab" style="grid-template-columns:${cw}"><div style="border:0">Hora</div>${colunas.map((c) => `<div class="${hj === dia ? 'hj' : ''}">${esc(c.nome)}${c.funcao ? `<small>${esc(c.funcao)}</small>` : ''}</div>`).join('')}</div>
  <div class="sem-grade" style="grid-template-columns:${cw}"><div class="sem-h">${horas}</div>${colunas.map((c) => `<div class="sem-dia ${hj === dia ? 'hj' : ''}">${[...Array(H1 - H0)].map(() => '<div class="linha"></div>').join('')}${faixas(c.evs, 99).map((x) => evento(x, 99)).join('')}</div>`).join('')}</div></div>`;
}
function mes() {
  const p1 = new Date(E.ref.getFullYear(), E.ref.getMonth(), 1), ini = seg(p1), L = lista(), hj = iso(new Date());
  const cel = [...Array(42)].map((_, i) => { const d = addDias(ini, i); const evs = L.filter((a) => iso(new Date(a.inicio)) === iso(d)).sort((a, b) => a.inicio.localeCompare(b.inicio));
    return `<div class="${d.getMonth() !== p1.getMonth() ? 'fora' : ''} ${iso(d) === hj ? 'hj' : ''}"><b>${d.getDate()}</b>${evs.slice(0, 3).map((a) => `<button class="${classe(a)}" data-acao="sel" data-id="${esc(a.id)}">${esc(horaBR(a.inicio))} ${esc(pet(a.pet_id)?.nome)}</button>`).join('')}${evs.length > 3 ? `<button class="mes-mais" data-acao="dia" data-d="${iso(d)}">+${evs.length - 3}</button>` : ''}</div>`; });
  return `<div class="mes-grade">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => `<div class="cab-d">${d}</div>`).join('')}${cel.join('')}</div>`;
}
// próximo atendimento de hoje (ou o próximo que existir), já aberto no painel
function proximo() {
  const agora = Date.now() - 20 * 60000; const L = S.D.agenda.filter((a) => doArea(a) === areaAtual() && !['cancelado', 'faltou', 'concluido'].includes(a.status) && +new Date(a.inicio) >= agora).sort((a, b) => a.inicio.localeCompare(b.inicio));
  return L[0]?.id || null;
}
function painel() {
  const a = S.D.agenda.find((x) => x.id === E.sel);
  if (!a) return `<section class="card"><div class="card-t">${ico('agenda')} Detalhes do agendamento</div><p class="vazio">Toque em um horário para ver os detalhes.</p></section>`;
  const p = pet(a.pet_id), t = tutor(a.tutor_id), sv = servico(a.servico_id), d = { 'data-tutor': a.tutor_id, 'data-pet': a.pet_id, 'data-ag': a.id, 'data-data': dataBR(a.inicio), 'data-hora': horaBR(a.inicio), 'data-servico': sv?.nome || '' };
  const at = Object.entries(d).map(([k, v]) => `${k}="${esc(v)}"`).join(' '); const aberto = !['concluido', 'cancelado', 'faltou'].includes(a.status);
  const dur = Math.round((new Date(a.fim) - new Date(a.inicio)) / 60000);
  return `<section class="card painel-ag"><div class="card-t">${ico('agenda')} Detalhes do agendamento</div><div class="det-topo">${fotoPet(p, 'g3')}<div><h3>${esc(p?.nome)}</h3><span class="sub">${esc([p?.raca, p?.nascimento ? idade(p.nascimento) : ''].filter(Boolean).join(' · '))}</span><span class="sub">Tutor: ${esc(t?.nome)}</span>${t?.telefone ? `<span class="sub">${ico('fone')} ${esc(foneBR(t.telefone))}</span>` : ''}</div></div>
  <p style="margin:6px 0"><span class="rotulo ${a.tipo === 'banho' ? 'r-amb' : 'r-verde'}">${esc(sv?.nome || '')}</span> <span class="rotulo ${a.status === 'concluido' ? 'r-verde' : ['cancelado', 'faltou'].includes(a.status) ? 'r-verm' : 'r-azul'}">${esc(ROT_STATUS[a.status])}</span></p>
  <div class="det-linhas"><div>${ico('pata')} <span>Porte: <b>${esc(PORTE[p?.porte] || '—')}</b> · Pelagem: <b>${esc(PELAGEM[p?.pelagem] || '—')}</b></span></div><div>${ico('relogio')} <span>${esc(dataBR(a.inicio))}, ${esc(horaBR(a.inicio))} · duração ${esc(duracaoTxt(dur))} · <b>${a.assinatura_id ? 'pago pelo pacote' : brl(a.valor)}</b></span></div><div>${ico('pessoas')} <span>${esc(nomeProf(a.profissional_id) || 'Sem profissional')}</span></div>${saldoPacote(a.pet_id) ? `<div>${ico('caixa')} <span>Pacote: <b>${esc(saldoPacote(a.pet_id))}</b></span></div>` : ''}${a.obs ? `<div>${ico('lapis')} <span>${esc(a.obs)}</span></div>` : ''}</div>
  ${a.confirmado_whatsapp ? `<div class="conf-ok">${ico('check')} Confirmado (o tutor respondeu no WhatsApp)</div>` : aberto ? `<div class="conf-nao">${ico('relogio')} Confirmação pendente</div>` : ''}
  ${aberto ? `<div class="btn-par">${!a.confirmado_whatsapp ? `<button class="bt bt-ctn" data-whats="confirmacao" ${at}>${ico('whats')} Abrir WhatsApp</button><button class="bt" data-acao="confirmou" data-id="${esc(a.id)}">${ico('check')} Tutor confirmou</button>` : `<button class="bt" data-whats="lembrete" ${at}>${ico('whats')} Lembrete</button>`}
  <button class="bt" data-acao="iniciar" data-id="${esc(a.id)}">${ico('relogio')} Iniciar</button>${a.tipo === 'consulta' && tem('clinica') && S.funcao !== 'balcao' && S.funcao !== 'banho' ? `<button class="bt bt-pri" data-acao="atender" data-id="${esc(a.id)}">${ico('estetoscopio')} Prontuário</button>` : ''}<button class="bt bt-pri" data-ir="#/pdv?ag=${esc(a.id)}">${ico('carrinho')} Concluir e cobrar</button>
  <button class="bt" data-acao="editar" data-id="${esc(a.id)}">${ico('lapis')} Editar</button><button class="bt bt-peri" data-acao="cancelar" data-id="${esc(a.id)}">${ico('x')} Cancelar</button></div><p class="sub" style="margin:8px 0 0"><button class="lk" data-acao="faltou" data-id="${esc(a.id)}">O tutor não veio (marcar falta)</button></p>` : `<div class="btn-par"><button class="bt" data-ir="#/pets/${esc(a.pet_id)}">${ico('pata')} Ver ficha</button><button class="bt" data-acao="editar" data-id="${esc(a.id)}">${ico('lapis')} Editar</button></div>`}</section>`;
}
function proximosHoje() {
  const hj = iso(new Date()); const L = S.D.agenda.filter((a) => iso(new Date(a.inicio)) === hj && !['cancelado', 'faltou'].includes(a.status) && (doArea(a) === areaAtual())).sort((a, b) => a.inicio.localeCompare(b.inicio)); const agora = Date.now() - 30 * 60000;
  const pro = L.filter((a) => a.status !== 'concluido' && +new Date(a.inicio) >= agora).slice(0, 4);
  return `<section class="card"><div class="card-t">${ico('relogio')} Próximos agendamentos (hoje)</div>${pro.length ? pro.map((a) => `<button class="lin prox" data-acao="sel" data-id="${esc(a.id)}"><span class="hora-i">${esc(horaBR(a.inicio))}</span>${ico(a.tipo === 'banho' ? 'tesoura' : 'estetoscopio')}<span style="flex:1;text-align:left"><b>${esc(pet(a.pet_id)?.nome)}</b> – ${esc(servico(a.servico_id)?.nome || '')}</span>${a.confirmado_whatsapp ? `<span class="bola ok">${ico('check')}</span>` : `<span class="bola">${ico('relogio')}</span>`}</button>`).join('') : '<p class="vazio">Nada mais para hoje.</p>'}</section>`;
}
function espera() {
  const ar = areaAtual(); const L = S.D.espera.filter((x) => x.status === 'aguardando' && x.tipo === (ar === 'banho' ? 'banho' : 'consulta'));
  return `<section class="card"><div class="card-t">${ico('fila')} Lista de espera <button class="lk" data-acao="espera-nova">+ Adicionar</button></div>${L.length ? L.map((x) => { const p = pet(x.pet_id), t = tutor(x.tutor_id); return `<div class="lin" style="align-items:center"><span class="pet-mini">${fotoPet(p, 'pp')}<span><b>${esc(p?.nome || t?.nome || '')}</b><small>${esc(servico(x.servico_id)?.nome || '')}${x.preferencia ? ' · ' + esc(x.preferencia) : ''}</small></span></span><span style="display:flex;gap:4px"><button class="bt bt-peq" data-acao="espera-agendar" data-id="${esc(x.id)}">Encaixar</button><button class="bt bt-peq bt-ic" data-acao="espera-tirar" data-id="${esc(x.id)}" aria-label="Tirar da lista">${ico('x')}</button></span></div>`; }).join('') : '<p class="vazio" style="padding:10px">Ninguém esperando vaga. Se um horário cancelar, o aviso aparece aqui.</p>'}</section>`;
}
// um item da lista de espera, com os botões Encaixar e tirar (usado na gaveta)
const itemEspera = (x) => { const p = pet(x.pet_id), t = tutor(x.tutor_id); return `<div class="lin" style="align-items:center"><span class="pet-mini">${fotoPet(p, 'pp')}<span><b>${esc(p?.nome || t?.nome || '')}</b><small>${esc(servico(x.servico_id)?.nome || '')}${x.preferencia ? ' · ' + esc(x.preferencia) : ''}</small></span></span><span style="display:flex;gap:4px"><button class="bt bt-peq" data-acao="espera-agendar" data-id="${esc(x.id)}">Encaixar</button><button class="bt bt-peq bt-ic" data-acao="espera-tirar" data-id="${esc(x.id)}" aria-label="Tirar da lista">${ico('x')}</button></span></div>`; };
// gaveta da lista de espera: abre pelo botão da barra e, ao cancelar um horário, com o aviso de quem espera pelo mesmo tipo
function gavetaEspera(tipo, aviso = '') {
  const L = listaEspera(tipo);
  const d = janela({ titulo: aviso || 'Lista de espera', semRodape: true, largura: 560,
    corpo: `${aviso ? `<p>Este horário ficou livre. ${L.length ? `${L.length === 1 ? 'Uma pessoa está esperando' : L.length + ' pessoas estão esperando'} por ${tipo === 'banho' ? 'banho e tosa' : 'consulta'}: escolha quem encaixar.` : 'Ninguém está esperando por este tipo de horário.'}</p>` : ''}${L.map(itemEspera).join('') || '<p class="vazio">Ninguém na lista de espera.</p>'}<div class="btn-par" style="margin-top:10px"><button type="button" class="bt" data-fechar>Fechar</button></div>` });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-acao]'); if (!b) return;
    if (b.dataset.acao === 'espera-agendar') { d.fechar(); encaixar(b.dataset.id); }
    else if (b.dataset.acao === 'espera-tirar') { try { await alterar('espera', b.dataset.id, { status: 'cancelado' }); S.D.espera = S.D.espera.filter((y) => y.id !== b.dataset.id); d.fechar(); refazer(); gavetaEspera(tipo); } catch (x) { falha(x); } }
  });
}
function encaixar(id) {
  const x = S.D.espera.find((y) => y.id === id); if (!x) return;
  formAgendamento({ petId: x.pet_id, area: x.tipo === 'banho' ? 'banho' : 'clinica', depois: async () => { await alterar('espera', id, { status: 'encaixado' }); S.D.espera = S.D.espera.filter((y) => y.id !== id); refazer(); } });
}
function formEspera() {
  const ar = areaAtual(); const pets = S.D.pets.filter((p) => p.ativo && !p.obito); const svs = S.D.servicos.filter((s) => s.area === ar && s.ativo);
  janela({ titulo: 'Lista de espera', salvar: 'Colocar na lista',
    corpo: `<label class="cp"><span>Pet</span><select name="pet" required><option value="">Escolha…</option>${pets.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)} — ${esc(tutor(p.tutor_id)?.nome || '')}</option>`).join('')}</select></label>${seleciona('Serviço', 'servico', svs.map((s) => [s.id, s.nome]), '')}${campo('Horário que o tutor prefere', 'pref', '', { max: 200, ph: 'Ex.: de manhã, qualquer dia desta semana' })}${areaTxt('Observações', 'obs', '', { max: 500, linhas: 2 })}<p class="sub">Quando abrir uma vaga, você escolhe quem encaixar e chama o tutor pelo WhatsApp.</p>`,
    onSalvar: async (f) => { const p = pet(f.pet.value); await inserir('espera', { tutor_id: p.tutor_id, pet_id: p.id, tipo: ar === 'banho' ? 'banho' : 'consulta', servico_id: f.servico.value || null, preferencia: f.pref.value.trim() || null, obs: f.obs.value.trim() || null }); toast('Na lista de espera.'); refazer(); } });
}
export default {
  render() {
    const r = E.ref; const ar = areaAtual(); let titulo;
    if (E.modo === 'mes') titulo = `${MESES[r.getMonth()]} de ${r.getFullYear()}`; else if (E.modo === 'dia') titulo = `${DIAS[r.getDay()]}, ${r.toLocaleDateString('pt-BR')}`; else { const s = seg(r), f = addDias(s, 6); titulo = `${String(s.getDate()).padStart(2, '0')} a ${String(f.getDate()).padStart(2, '0')} de ${mesAbrev(f)}/${f.getFullYear()}`; }
    let dias = E.modo === 'dia' ? [r] : [...Array(7)].map((_, i) => addDias(seg(r), i));
    if (E.modo === 'semana' && !lista().some((a) => new Date(a.inicio).getDay() === 0 && iso(new Date(a.inicio)) >= iso(dias[0]) && iso(new Date(a.inicio)) <= iso(dias[6]))) dias = dias.slice(0, 6);
    if (E.autoSel && (!E.sel || !S.D.agenda.some((x) => x.id === E.sel))) E.sel = proximo();
    const svs = S.D.servicos.filter((s) => s.area === ar && s.ativo); const profs = S.D.profissionais.filter((x) => x.ativo && (ar === 'clinica' ? x.funcao === 'veterinario' : ['banhista', 'tosador'].includes(x.funcao)));
    return `<div class="cab"><div><h1>Agenda</h1><p>Consultas, banho e tosa em um só lugar.</p></div><div class="dir"><div class="seg nav-per"><button data-acao="ant" aria-label="Período anterior">${ico('chevE')}</button><span class="per">${ico('agenda')} ${esc(titulo)}</span><button data-acao="prox" aria-label="Próximo período">${ico('chevR')}</button></div><button class="bt" data-acao="hoje">Hoje</button><button class="bt" data-acao="espera-gaveta">Lista de espera (${listaEspera(tipoArea()).length})</button><div class="seg" role="group" aria-label="Visualização">${[['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês']].map(([v, n]) => `<button data-acao="modo" data-v="${v}" aria-pressed="${E.modo === v}">${n}</button>`).join('')}</div></div></div>
    <div class="ag-barra">${tem('clinica') && tem('banho') ? `<div class="seg grande" role="group" aria-label="Área da agenda"><button data-acao="area" data-v="clinica" aria-pressed="${ar === 'clinica'}">${ico('estetoscopio')} Clínica</button><button data-acao="area" data-v="banho" aria-pressed="${ar === 'banho'}">${ico('tesoura')} Banho e Tosa</button></div>` : ''}
      <label class="cp"><span>Profissional</span><select data-f="prof"><option value="">Todos</option>${profs.map((x) => `<option value="${esc(x.id)}" ${E.prof === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
      <label class="cp"><span>Serviço</span><select data-f="serv"><option value="">Todos</option>${svs.map((x) => `<option value="${esc(x.id)}" ${E.serv === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
      <button class="bt bt-pri" style="margin-left:auto" data-agendar="${ar}">${ico('mais')} Novo agendamento</button></div>
    <div class="legenda">${ar === 'clinica' ? '<span><i style="background:#bfe9df"></i>Consulta</span><span><i style="background:#d6efc8"></i>Vacinação</span><span><i style="background:#cfe2f7"></i>Retorno</span>' : '<span><i style="background:#fde2b0"></i>Banho e tosa</span>'}<span class="sub" style="margin-left:auto">Horários ao mesmo tempo aparecem lado a lado. “+N” abre o dia.</span></div>
    <div class="ag-corpo"><div style="min-width:0">${E.modo === 'mes' ? mes() : E.modo === 'dia' ? gradeDia(dias[0]) : grade(dias)}</div><div class="col">${painel()}${proximosHoje()}${espera()}</div></div>`;
  },
  depois(main, arg) { if (arg.q.get('ag')) { E.sel = arg.q.get('ag'); E.autoSel = false; } },
  muda(el) { if (el.dataset.f) { E[el.dataset.f] = el.value; E.sel = null; E.autoSel = true; refazer(); } },
  async clique(acao, el) {
    const id = el.dataset.id; const a = S.D.agenda.find((x) => x.id === id);
    try {
      if (acao === 'sel') { E.sel = id; E.autoSel = false; refazer(); }
      else if (acao === 'modo') { E.modo = el.dataset.v; refazer(); }
      else if (acao === 'area') { E.area = el.dataset.v; E.prof = ''; E.serv = ''; E.sel = null; E.autoSel = true; refazer(); }
      else if (acao === 'dia') { E.ref = dia0(new Date(el.dataset.d + 'T12:00:00')); E.modo = 'dia'; refazer(); }
      else if (['ant', 'prox'].includes(acao)) { const s = acao === 'ant' ? -1 : 1; const r = new Date(E.ref); if (E.modo === 'mes') r.setMonth(r.getMonth() + s, 1); else r.setDate(r.getDate() + s * (E.modo === 'dia' ? 1 : 7)); E.ref = dia0(r); refazer(); }
      else if (acao === 'hoje') { E.ref = dia0(new Date()); E.sel = null; E.autoSel = true; refazer(); }
      else if (acao === 'confirmou') { await alterar('agenda', id, { confirmado_whatsapp: true, status: 'confirmado' }); toast('Marcado como confirmado.'); refazer(); }
      else if (acao === 'iniciar') { await alterar('agenda', id, { status: 'em_atendimento', ...(a.tipo === 'banho' && a.etapa === 'agendado' ? { etapa: 'recebido' } : {}) }); toast('Atendimento iniciado.'); refazer(); }
      else if (acao === 'faltou') { if (await confirma('Marcar que o tutor faltou?', 'Marcar falta')) { await alterar('agenda', id, { status: 'faltou' }); refazer(); } }
      else if (acao === 'cancelar') {
        if (await confirma('Cancelar este agendamento? O horário fica livre.', 'Cancelar agendamento', true)) { await alterar('agenda', id, { status: 'cancelado' }); const tp = a.tipo === 'banho' ? 'banho' : 'consulta'; E.sel = null; E.autoSel = true; refazer(); if (listaEspera(tp).length) gavetaEspera(tp, 'Horário livre'); else toast('Agendamento cancelado.'); }
      }
      else if (acao === 'editar') formAgendamento({ ag: a });
      else if (acao === 'atender') formAtendimento(pet(a.pet_id), null, a.id);
      else if (acao === 'espera-nova') formEspera();
      else if (acao === 'espera-tirar') { await alterar('espera', id, { status: 'cancelado' }); S.D.espera = S.D.espera.filter((x) => x.id !== id); refazer(); }
      else if (acao === 'espera-agendar') encaixar(id);
      else if (acao === 'espera-gaveta') gavetaEspera(tipoArea());
    } catch (e) { falha(e); }
  },
};
