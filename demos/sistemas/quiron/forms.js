// Quíron · formulários usados em mais de uma tela (tutor, pet, agendamento, vacina, prontuário, receita) e mensagens de WhatsApp.
import { reduzirImagem, esc, brl, numIn, janela, campo, area, seleciona, confirma, toast, iso, dataBR, horaBR, addDias, dataHoraBR, duracaoTxt, PORTE, PELAGEM, ESPECIE, ico, normal, linkWhats, foneBR, soDigitos, $ } from './util.js?v=13';
import { S, tem, inserir, alterar, apagar, rpc, carregar, falha, pet, tutor, prof, preco, creditosDoPet, petsDoTutor, servico, protocolosDe, sugerirDose } from './dados.js?v=13';

export const refazer = () => document.dispatchEvent(new Event('quiron:render'));
export const iniciais = (n) => String(n || '?').trim().slice(0, 2).toUpperCase();
const FOTO_OK = /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/; // só foto em base64 (webp, ou jpeg no iPhone) é desenhada; qualquer outra coisa cai no desenho da espécie
export const fotoPet = (p, cls = '') => `<span class="foto ${p?.especie === 'gato' ? 'gato' : p?.especie === 'outro' ? 'outro' : ''} ${cls}" aria-hidden="true">${FOTO_OK.test(p?.foto || '') ? `<img src="${esc(p.foto)}" alt="" loading="lazy">` : ico(p?.especie === 'gato' ? 'gato' : 'cachorro')}</span>`;
export const fotoProf = (x, cls = '') => `<span class="foto redonda ${cls}" aria-hidden="true">${FOTO_OK.test(x?.foto || '') ? `<img src="${esc(x.foto)}" alt="" loading="lazy">` : esc(iniciais(x?.nome))}</span>`;
// campo de foto (celular ou computador): reduz no navegador para webp pequeno e guarda o texto da imagem num campo escondido
export const campoFoto = (rotulo, atual, quem) => `<div class="cp campo-foto"><span>${esc(rotulo)}</span><div class="cf-lin">${quem === 'prof' ? fotoProf({ foto: atual, nome: '?' }, 'g2') : fotoPet({ foto: atual, especie: quem }, 'g2')}<div class="cf-bt"><label class="bt bt-peq">${ico('camera')} Enviar foto<input type="file" name="fotoarq" accept="image/jpeg,image/png,image/webp" hidden></label><button type="button" class="bt bt-peq" data-tirar-foto ${atual ? '' : 'hidden'}>Tirar a foto</button><small>JPG, PNG ou WebP. A foto é reduzida aqui no aparelho.</small></div></div><input type="hidden" name="foto" value="${esc(atual || '')}"></div>`;
export function ligarFoto(d) {
  const f = d.querySelector('form'); const arq = f.querySelector('[name=fotoarq]'); if (!arq) return; const prev = f.querySelector('.campo-foto .foto'); const ocul = f.querySelector('[name=foto]'); const rm = f.querySelector('[data-tirar-foto]'); const orig = prev.innerHTML;
  arq.addEventListener('change', async () => { try { const dado = await reduzirImagem(arq.files[0]); ocul.value = dado; prev.innerHTML = `<img src="${dado}" alt="">`; rm.hidden = false; } catch (e) { toast(e.message, 'erro'); arq.value = ''; } });
  rm.addEventListener('click', () => { ocul.value = ''; prev.innerHTML = prev.classList.contains('redonda') ? '?' : ico(prev.classList.contains('gato') ? 'gato' : 'cachorro'); arq.value = ''; rm.hidden = true; });
}
export const rotuloPet = (p) => (p ? `${p.nome} — ${tutor(p.tutor_id)?.nome || ''}` : '');

// ---------------------------------------------------------------- mensagens de WhatsApp (link wa.me com texto pronto; nada é enviado sozinho)
export const MODELOS = {
  confirmacao: ['Confirmação de horário', 'Olá, {tutor}! O {servico} de {pet} está marcado para {data} às {hora}. Podemos contar com vocês? Responda SIM para confirmar. — {clinica}'],
  lembrete: ['Lembrete de véspera', 'Olá, {tutor}! Lembrando do {servico} de {pet}, {data} às {hora}. Qualquer imprevisto, é só avisar por aqui. — {clinica}'],
  vacina: ['Vacina chegando', 'Olá, {tutor}! A vacina {vacina} de {pet} vence em {data}. Vamos marcar a próxima dose? — {clinica}'],
  retorno: ['Retorno', 'Olá, {tutor}! O retorno de {pet} está previsto para {data}. Quer que eu reserve um horário? — {clinica}'],
  banho_pronto: ['Pet pronto', 'Olá, {tutor}! {pet} já está pronto(a) e cheirosinho(a). Pode vir buscar! — {clinica}'],
};
export function montarMensagem(tipo, c = {}) {
  const modelo = S.cfg.mensagens?.[tipo] || MODELOS[tipo]?.[1] || '';
  const v = { tutor: String(c.tutor || '').split(' ')[0], pet: c.pet || '', servico: normal(c.servico || 'atendimento') === 'consulta' ? 'consulta' : String(c.servico || 'atendimento').toLowerCase(), data: c.data || '', hora: c.hora || '', vacina: c.vacina || '', clinica: S.cfg.nome || S.espacoNome || '' };
  return modelo.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
}
export async function abrirWhats(tipo, tutorId, petId, agendaId, ctx) {
  const t = tutor(tutorId); if (!t?.telefone) { toast('Este tutor não tem telefone cadastrado.', 'erro'); return; }
  if (t.aceita_whatsapp === false) { toast('Este tutor pediu para não receber mensagens por WhatsApp.', 'erro'); return; }
  const texto = montarMensagem(tipo, { tutor: t.nome, pet: pet(petId)?.nome, ...ctx });
  window.open(linkWhats(t.telefone, texto), '_blank', 'noopener');
  try { await inserir('lembretes', { tutor_id: tutorId, pet_id: petId || null, agenda_id: agendaId || null, tipo, texto }); } catch (e) { /* o registro do histórico é só um apoio */ }
  if (agendaId && tipo === 'confirmacao') { /* a confirmação marca-se à mão, quando o tutor responder */ }
}

// ---------------------------------------------------------------- tutor
export function formTutor(t, depois) {
  janela({ titulo: t ? 'Editar tutor' : 'Novo tutor', salvar: 'Salvar tutor',
    corpo: `${campo('Nome completo', 'nome', t?.nome, { req: 1, max: 120 })}<div class="grade2">${campo('Telefone (WhatsApp)', 'telefone', t?.telefone, { tipo: 'tel', max: 30, ph: '(16) 99999-0000' })}${campo('E-mail', 'email', t?.email, { tipo: 'email', max: 160 })}</div>${campo('Endereço', 'endereco', t?.endereco, { max: 300 })}${area('Observações', 'obs', t?.obs, { max: 4000 })}
    <label class="cp chk"><input type="checkbox" name="aceita_whatsapp" ${t?.aceita_whatsapp === false ? '' : 'checked'}> Pode receber lembretes por WhatsApp</label>
    <details><summary>CPF (opcional)</summary><p class="sub">O Quíron nunca exige CPF. Preencha só se você precisar dele no seu controle (por exemplo, para a nota fiscal).</p>${campo('CPF', 'cpf', t?.cpf, { max: 14 })}</details>`,
    extra: t ? '<button type="button" class="bt bt-per" data-arquivar>Arquivar tutor</button>' : '',
    onSalvar: async (f) => {
      const d = { nome: f.nome.value.trim(), telefone: f.telefone.value.trim() || null, email: f.email.value.trim() || null, endereco: f.endereco.value.trim() || null, obs: f.obs.value.trim() || null, aceita_whatsapp: f.aceita_whatsapp.checked, cpf: f.cpf.value.trim() || null };
      const r = t ? await alterar('tutores', t.id, d) : await inserir('tutores', d); refazer(); toast('Tutor salvo.'); depois?.(r);
    } }).addEventListener('click', async (e) => {
    if (!e.target.closest('[data-arquivar]')) return;
    if (await confirma('Arquivar este tutor? Ele some das listas, mas o histórico dos pets continua guardado.', 'Arquivar', true)) { try { await alterar('tutores', t.id, { ativo: false }); document.querySelector('.jan-fundo')?.fechar?.(); refazer(); toast('Tutor arquivado.'); } catch (x) { falha(x); } }
  });
}

// ---------------------------------------------------------------- pet (com cadastro rápido do tutor)
export function formPet(p, { tutorId, depois } = {}) {
  const tutores = S.D.tutores.filter((t) => t.ativo || t.id === p?.tutor_id);
  const d = janela({ titulo: p ? `Editar ${p.nome}` : 'Novo pet', salvar: 'Salvar pet', largura: 640,
    corpo: `${p || tutorId ? seleciona('Tutor', 'tutor_id', tutores.map((t) => [t.id, t.nome]), p?.tutor_id || tutorId, { req: 1 }) : `<label class="cp"><span>Tutor</span><select name="tutor_id" required><option value="">Escolha…</option><option value="__novo">+ Cadastrar tutor novo</option>${tutores.map((t) => `<option value="${esc(t.id)}">${esc(t.nome)}</option>`).join('')}</select></label>
      <div data-novo hidden class="grade2">${campo('Nome do tutor', 'novo_nome', '', { max: 120 })}${campo('Telefone (WhatsApp)', 'novo_fone', '', { tipo: 'tel', max: 30 })}</div>`}
    ${campoFoto('Foto do pet', p?.foto, p?.especie || 'cao')}
    <div class="grade2">${campo('Nome do pet', 'nome', p?.nome, { req: 1, max: 80 })}${seleciona('Espécie', 'especie', Object.entries(ESPECIE), p?.especie || 'cao')}</div>
    <div class="grade2">${campo('Raça', 'raca', p?.raca, { max: 80 })}${seleciona('Sexo', 'sexo', [['macho', 'Macho'], ['femea', 'Fêmea']], p?.sexo, { vazio: 'Não informado' })}</div>
    <div class="grade3">${seleciona('Porte', 'porte', Object.entries(PORTE), p?.porte, { vazio: 'Escolha' })}${seleciona('Pelagem', 'pelagem', Object.entries(PELAGEM), p?.pelagem, { vazio: 'Escolha' })}${campo('Nascimento', 'nascimento', p?.nascimento, { tipo: 'date' })}</div>
    <div class="grade2">${campo('Peso atual (kg)', 'peso', p?.peso_atual ?? '', { extra: 'inputmode="decimal"' })}<label class="cp chk"><input type="checkbox" name="castrado" ${p?.castrado ? 'checked' : ''}> Castrado(a)</label></div>
    ${campo('Alergias', 'alergias', p?.alergias, { max: 2000, dica: 'Aparece em destaque na ficha.' })}${campo('Condição atual', 'condicao', p?.condicao, { max: 300 })}${area('Observações', 'obs', p?.obs, { max: 4000 })}`,
    extra: p ? `<button type="button" class="bt bt-per" data-arquivar>${p.ativo ? 'Arquivar pet' : 'Reativar pet'}</button>` : '',
    onSalvar: async (f) => {
      let tid = f.tutor_id.value;
      if (tid === '__novo') { const nm = f.novo_nome.value.trim(); if (!nm) { toast('Escreva o nome do tutor.', 'erro'); return false; } tid = (await inserir('tutores', { nome: nm, telefone: f.novo_fone.value.trim() || null })).id; }
      const dados = { tutor_id: tid, nome: f.nome.value.trim(), especie: f.especie.value, raca: f.raca.value.trim() || null, sexo: f.sexo.value || null, porte: f.porte.value || null, pelagem: f.pelagem.value || null, nascimento: f.nascimento.value || null, peso_atual: f.peso.value ? numIn(f.peso.value) : null, castrado: f.castrado.checked, alergias: f.alergias.value.trim() || null, condicao: f.condicao.value.trim() || null, obs: f.obs.value.trim() || null, foto: f.foto.value || null };
      const r = p ? await alterar('pets', p.id, dados) : await inserir('pets', dados); refazer(); toast('Pet salvo.'); depois?.(r);
    } });
  ligarFoto(d);
  d.querySelector('[name=tutor_id]')?.addEventListener('change', (e) => { d.querySelector('[data-novo]').hidden = e.target.value !== '__novo'; });
  d.addEventListener('click', async (e) => { if (!e.target.closest('[data-arquivar]')) return; try { await alterar('pets', p.id, { ativo: !p.ativo }); d.fechar(); refazer(); toast(p.ativo ? 'Pet arquivado.' : 'Pet reativado.'); } catch (x) { falha(x); } });
}

// ---------------------------------------------------------------- agendamento (consulta, vacina, retorno, banho, tosa)
const subtipoDe = (area, nome) => { const n = normal(nome); if (area === 'clinica') return n.includes('vacin') ? 'vacina' : n.includes('retorno') ? 'retorno' : 'consulta'; return n.includes('tosa') && n.includes('banho') ? 'banho_tosa' : n.includes('tosa') ? 'tosa' : 'banho'; };
export const localInput = (d) => { d = new Date(d); return `${iso(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export function formAgendamento({ ag, petId, area: area0, inicio, depois } = {}) {
  const areas = [...(tem('clinica') ? [['clinica', 'Clínica']] : []), ...(tem('banho') ? [['banho', 'Banho e tosa']] : [])];
  if (!areas.length) return;
  const a0 = ag ? (ag.tipo === 'banho' ? 'banho' : 'clinica') : area0 && areas.some(([v]) => v === area0) ? area0 : areas[0][0];
  const pets = S.D.pets.filter((p) => p.ativo && !p.obito);
  const ini = inicio || (ag ? new Date(ag.inicio) : (() => { const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1); return d; })());
  const dlg = janela({ titulo: ag ? 'Editar agendamento' : 'Novo agendamento', salvar: 'Salvar agendamento', largura: 640,
    corpo: `<label class="cp"><span>Pet</span><input name="pet" list="dl-pets" required autocomplete="off" placeholder="Digite o nome do pet ou do tutor" value="${esc(rotuloPet(pet(ag?.pet_id || petId)))}"><datalist id="dl-pets">${pets.map((p) => `<option value="${esc(rotuloPet(p))}"></option>`).join('')}</datalist></label>
      <div data-info class="aviso" hidden></div>
      <div class="grade2">${areas.length > 1 ? seleciona('Área', 'area', areas, a0) : `<input type="hidden" name="area" value="${a0}">`}<label class="cp"><span>Serviço</span><select name="servico" required></select></label></div>
      <div class="grade2"><label class="cp"><span>Profissional</span><select name="prof"></select></label>${campo('Data e hora', 'inicio', localInput(ini), { tipo: 'datetime-local', req: 1 })}</div>
      <div class="grade2">${campo('Duração (minutos)', 'dur', ag ? Math.round((new Date(ag.fim) - new Date(ag.inicio)) / 60000) : 30, { tipo: 'number', extra: 'min="5" max="600"' })}${campo('Valor (R$)', 'valor', ag ? String(ag.valor).replace('.', ',') : '', { extra: 'inputmode="decimal"' })}</div>
      <label class="cp" data-cred hidden><span>Usar crédito de pacote</span><select name="cred"></select></label>
      ${area('Observações', 'obs', ag?.obs, { max: 2000, linhas: 2 })}`,
    extra: ag && !['cancelado', 'concluido'].includes(ag.status) ? '<button type="button" class="bt bt-per" data-cancelar>Cancelar agendamento</button>' : '',
    onSalvar: async (f) => {
      const p = pets.find((x) => rotuloPet(x) === f.pet.value.trim()) || S.D.pets.find((x) => rotuloPet(x) === f.pet.value.trim()); if (!p) { toast('Escolha um pet da lista.', 'erro'); return false; }
      const sv = servico(f.servico.value); const ar = f.area.value; const inicio = new Date(f.inicio.value); const dur = Math.max(5, Number(f.dur.value) || 30);
      const dados = { tipo: ar === 'banho' ? 'banho' : 'consulta', subtipo: subtipoDe(ar, sv?.nome), pet_id: p.id, tutor_id: p.tutor_id, profissional_id: f.prof.value || null, servico_id: sv?.id || null, inicio: inicio.toISOString(), fim: new Date(inicio.getTime() + dur * 60000).toISOString(), valor: numIn(f.valor.value), obs: f.obs.value.trim() || null };
      const r = ag ? await alterar('agenda', ag.id, dados) : await inserir('agenda', dados);
      if (f.cred.value) { try { await rpc('quiron_usar_credito', { p_assinatura: f.cred.value, p_agenda: r.id }); await carregar(); toast('Agendado com crédito do pacote.'); } catch (x) { falha(x); } } else toast('Agendamento salvo.');
      refazer(); depois?.(r);
    } });
  const f = dlg.querySelector('form'); let manual = !!ag;
  const atualizar = (trocouServico) => {
    const ar = f.area.value; const svs = S.D.servicos.filter((s) => s.area === ar && (s.ativo || s.id === ag?.servico_id));
    if (trocouServico !== 'so-preco') { const atual = f.servico.value || ag?.servico_id || ''; f.servico.innerHTML = svs.map((s) => `<option value="${esc(s.id)}" ${s.id === atual ? 'selected' : ''}>${esc(s.nome)}</option>`).join(''); }
    const funcoes = ar === 'clinica' ? ['veterinario'] : ['banhista', 'tosador']; const pv = S.D.profissionais.filter((x) => x.ativo && funcoes.includes(x.funcao)); const pa = f.prof.value || ag?.profissional_id || '';
    if (trocouServico !== 'so-preco') f.prof.innerHTML = `<option value="">Sem definir</option>${pv.map((x) => `<option value="${esc(x.id)}" ${x.id === pa ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}`;
    const p = S.D.pets.find((x) => rotuloPet(x) === f.pet.value.trim()); const info = dlg.querySelector('[data-info]');
    const x = preco(f.servico.value, p);
    if (!manual) { f.valor.value = String(x.preco).replace('.', ','); f.dur.value = x.duracao; }
    if (p && ar === 'banho') { info.hidden = false; info.innerHTML = `${ico('pata')}<span>Porte: <b>${esc(PORTE[p.porte] || 'não informado')}</b> · Pelagem: <b>${esc(PELAGEM[p.pelagem] || 'não informada')}</b>${p.porte && p.pelagem ? '' : '. Preencha na ficha do pet para o preço sair certo.'}</span>`; } else info.hidden = true;
    const cs = p && ar === 'banho' && tem('banho') ? creditosDoPet(p.id) : []; const bx = dlg.querySelector('[data-cred]'); bx.hidden = !cs.length || !!ag;
    f.cred.innerHTML = `<option value="">Cobrar normalmente</option>${cs.map((c) => `<option value="${esc(c.id)}">${esc(c.nome)} — restam ${c.creditos_total - c.creditos_usados}</option>`).join('')}`;
  };
  f.addEventListener('change', (e) => { if (e.target.name === 'valor' || e.target.name === 'dur') manual = true; else if (['pet', 'servico', 'area'].includes(e.target.name)) { manual = false; atualizar(e.target.name === 'servico' || e.target.name === 'pet' ? 'so-preco' : undefined); } });
  f.addEventListener('input', (e) => { if (e.target.name === 'pet') { manual = false; atualizar('so-preco'); } });
  atualizar();
  dlg.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-cancelar]')) return;
    if (await confirma('Cancelar este agendamento?', 'Cancelar agendamento', true)) { try { await alterar('agenda', ag.id, { status: 'cancelado' }); dlg.fechar(); refazer(); toast('Agendamento cancelado.'); } catch (x) { falha(x); } }
  });
}

// ---------------------------------------------------------------- vacina
export const VACINAS = ['V8', 'V10 (múltipla)', 'Antirrábica', 'Gripe canina', 'Giárdia', 'Leishmaniose', 'V3 felina', 'V4 felina', 'V5 felina', 'Leucemia felina (FeLV)'];
export function formVacina(p, v, nomeInicial) {
  const vets = S.D.profissionais.filter((x) => x.funcao === 'veterinario' && x.ativo);
  const nomes = [...new Set([...protocolosDe(p.especie).map((x) => x.vacina), ...VACINAS])];
  const d = janela({ titulo: v ? 'Editar vacina' : `Vacina de ${p.nome}`, salvar: 'Salvar vacina',
    corpo: `<label class="cp"><span>Vacina</span><input name="nome" list="dl-vac" required maxlength="120" value="${esc(v?.nome || nomeInicial || '')}"><datalist id="dl-vac">${nomes.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist></label>
      <div class="grade2">${campo('Data da aplicação', 'aplicada_em', v?.aplicada_em || iso(new Date()), { tipo: 'date', req: 1 })}${campo('Próxima dose', 'proxima_dose', v?.proxima_dose, { tipo: 'date' })}</div>
      <p class="aviso amb" data-sug hidden></p>
      <div class="grade2">${campo('Lote', 'lote', v?.lote, { max: 60 })}${seleciona('Veterinário', 'prof', vets.map((x) => [x.id, x.nome]), v?.profissional_id, { vazio: 'Sem definir' })}</div>${campo('Observações', 'obs', v?.obs, { max: 1000 })}`,
    extra: v ? '<button type="button" class="bt bt-per" data-apagar>Apagar</button>' : '',
    onSalvar: async (f) => {
      const pr = prof(f.prof.value); const dd = { pet_id: p.id, nome: f.nome.value.trim(), aplicada_em: f.aplicada_em.value, proxima_dose: f.proxima_dose.value || null, lote: f.lote.value.trim() || null, profissional_id: pr?.id || null, profissional_nome: pr?.nome || null, obs: f.obs.value.trim() || null };
      if (v) await alterar('vacinas', v.id, dd); else await inserir('vacinas', dd); refazer(); toast('Vacina salva.');
    } });
  const f = d.querySelector('form'); let manual = !!v?.proxima_dose;
  const sug = () => { const x = sugerirDose(p, f.nome.value.trim(), f.aplicada_em.value, v?.id); const el = d.querySelector('[data-sug]'); if (!x) { el.hidden = true; return; } el.hidden = false; el.innerHTML = `${ico('alerta')}<span><b>Sugestão do protocolo: ${esc(dataBR(x.data))}.</b> ${esc(x.texto)} É só uma sugestão: confira com o veterinário. ${manual ? `<button type="button" class="lk" data-usar="${esc(x.data)}">Usar esta data</button>` : ''}</span>`; if (!manual) f.proxima_dose.value = x.data; };
  f.addEventListener('input', (e) => { if (e.target.name === 'proxima_dose') manual = true; sug(); }); f.addEventListener('change', sug);
  d.addEventListener('click', async (e) => {
    const u = e.target.closest('[data-usar]'); if (u) { f.proxima_dose.value = u.dataset.usar; manual = false; sug(); return; }
    if (e.target.closest('[data-apagar]') && await confirma('Apagar esta vacina do histórico? O registro de quem apagou fica guardado.', 'Apagar', true)) { try { await apagar('vacinas', v.id); d.fechar(); refazer(); } catch (x) { falha(x); } } });
  sug();
}

// ---------------------------------------------------------------- prontuário (anamnese, exame, evolução)
// modelos de anamnese: roteiros de perguntas para o veterinário completar. Nunca trazem diagnóstico nem dose.
export const MODELOS_ANAMNESE = [
  { nome: 'Consulta de rotina (cão)', queixa: 'Quando foi a última consulta e a última vacina?\nComo é a alimentação (ração, petiscos, quantidade) e a água?\nVermífugo e antiparasitário: qual e quando foi o último?\nApetite, peso, disposição e sono nos últimos meses?\nFezes e urina estão normais? Tosse, vômito ou bebida em excesso?\nHouve mudança de comportamento?', exame: 'Peso e temperatura. Mucosas, hidratação, linfonodos, coração, pulmão, abdômen, pele, orelhas, dentes e olhos.' },
  { nome: 'Consulta de rotina (gato)', queixa: 'Quando foi a última consulta e a última vacina?\nCome e bebe quanto? A quantidade mudou?\nA caixa de areia: xixi e cocô mudaram de cor, cheiro ou frequência?\nVive só dentro de casa ou sai para a rua?\nVermífugo e antipulgas em dia?\nHouve mudança de comportamento, esconder-se ou miar mais?', exame: 'Peso e temperatura. Mucosas, hidratação, linfonodos, coração, pulmão, abdômen, pelagem, dentes e gengiva, olhos e orelhas.' },
  { nome: 'Coceira e pele', queixa: 'Desde quando coça? Onde coça: orelha, patas, barriga, costas, rosto?\nComo está a pele: vermelha, com caspa, feridas, manchas ou cheiro?\nHouve troca de ração, shampoo ou produto de limpeza recente?\nAlguém da casa também tem coceira? Usa antipulgas? Passeia em área com mato ou outros animais?', exame: 'Pele e pelos: áreas afetadas, lesões, descamação, odor, pulgas ou carrapatos, orelhas.' },
  { nome: 'Vômito e diarreia', queixa: 'Quantas vezes por dia? Como é o vômito (comida, espuma, sangue)? Como são as fezes (cor, sangue, muco)?\nDesde quando começou? Está bebendo água e comendo?\nHouve acesso a lixo, comida nova, plantas, remédio ou produto de limpeza?\nTem febre, fraqueza ou dor na barriga? Vermífugo em dia?', exame: 'Peso e hidratação (mucosas e retorno da pele), temperatura, abdômen (dor ou distensão), estado geral.' },
  { nome: 'Dor de ouvido', queixa: 'De qual ouvido? Sinais: balança a cabeça, coça, mau cheiro, secreção (cor)?\nDesde quando? Já teve antes? Foi colocado algo no ouvido em casa?\nTomou banho ou nadou recentemente?\nInclina a cabeça ou tem dificuldade de equilíbrio?', exame: 'Otoscopia dos dois ouvidos (canal, secreção, tímpano), dor à palpação, cabeça e equilíbrio.' },
  { nome: 'Pós-cirúrgico', queixa: 'Qual cirurgia e em que data? Como estão apetite, água, fezes e urina desde a alta?\nA incisão está seca? Há inchaço, vermelhidão, secreção ou cheiro?\nEstá lambendo ou mexendo no ponto? Usa colar elisabetano?\nTomou os remédios do jeito combinado? Houve febre, vômito ou fraqueza?', exame: 'Incisão (bordas, secreção, calor, inchaço), temperatura, dor, mucosas, hidratação e estado geral.' },
];
// modelos da clínica (Configurações) ou, se estiver vazio, os padrões
export const modelosAnamnese = () => { const c = S.cfg.modelos_anamnese; const ok = Array.isArray(c) ? c.filter((x) => x && String(x.nome || '').trim()) : []; return ok.length ? ok : MODELOS_ANAMNESE; };
function usarModelo(d) {
  const m = modelosAnamnese()[+d.querySelector('[name=modelo]').value];
  if (!m) { toast('Escolha um modelo da lista.', 'erro'); return; }
  const f = d.querySelector('form');
  const junta = (campo, txt) => { if (txt) campo.value = campo.value.trim() ? campo.value.trimEnd() + '\n\n' + txt : txt; };
  junta(f.queixa, m.queixa || ''); junta(f.exame, m.exame || '');
  toast(`Modelo “${m.nome}” nos campos. Complete com o que o tutor e o exame mostrarem.`);
}
// faixa vermelha fixa: alergia ou condição do pet (a ficha e o novo atendimento mostram sempre)
export const faixaCritica = (p) => { const bits = []; if (p?.alergias) bits.push(`Alergia: ${p.alergias}`); if (p?.condicao) bits.push(`Condição: ${p.condicao}`); return bits.length ? `<div class="faixa-critica" role="alert">${ico('alerta')}<span><b>Atenção ao paciente.</b> ${esc(bits.join(' · '))}</span></div>` : ''; };
export function formAtendimento(p, a, agendaId) {
  const vets = S.D.profissionais.filter((x) => x.funcao === 'veterinario' && x.ativo); const ag = agendaId && S.D.agenda.find((x) => x.id === agendaId);
  const data = a ? new Date(a.data) : new Date();
  const d = janela({ titulo: a ? 'Editar atendimento' : `Novo atendimento · ${p.nome}`, salvar: 'Salvar no prontuário', largura: 700,
    corpo: `${faixaCritica(p)}${a ? '' : `<div class="modelo-linha">${seleciona('Usar modelo de anamnese', 'modelo', modelosAnamnese().map((m, i) => [String(i), m.nome]), '', { vazio: 'Escolher um modelo…' })}<button type="button" class="bt bt-peq" data-usar-modelo>Usar modelo</button></div>`}<div class="grade2">${campo('Tipo', 'tipo', a?.tipo || (ag ? servico(ag.servico_id)?.nome : '') || 'Consulta', { max: 80 })}${campo('Data e hora', 'data', localInput(data), { tipo: 'datetime-local', req: 1 })}</div>
      <div class="grade2">${seleciona('Veterinário responsável', 'prof', vets.map((x) => [x.id, `${x.nome}${x.crmv ? ' — ' + x.crmv : ''}`]), a?.profissional_id || ag?.profissional_id, { vazio: S.cfg.responsavel ? `${S.cfg.responsavel} (padrão)` : 'Sem definir' })}${campo('CRMV', 'crmv', a?.crmv || '', { max: 40, dica: 'Preenchido pelo veterinário escolhido.' })}</div>
      ${area('Queixa e anamnese', 'queixa', a?.queixa, { max: 6000 })}${area('Exame clínico', 'exame', a?.exame_clinico, { max: 6000, linhas: 2 })}<div class="grade2">${area('Diagnóstico', 'diagnostico', a?.diagnostico, { max: 6000, linhas: 2 })}${area('Conduta', 'conduta', a?.conduta, { max: 6000, linhas: 2 })}</div>
      ${area('Evolução', 'evolucao', a?.evolucao, { max: 6000, linhas: 2 })}${a ? `<div class="aviso amb">${ico('alerta')}<div><b>Corrigir um atendimento não apaga o que estava escrito.</b> A versão anterior fica no histórico, com quem corrigiu e quando. Explique o motivo.</div></div>${campo('Motivo da correção', 'motivo', '', { req: 1, max: 500, ph: 'Ex.: erro de digitação no peso' })}` : ''}<div class="grade3">${campo('Peso (kg)', 'peso', a?.peso ?? '', { extra: 'inputmode="decimal"' })}${campo('Temperatura (°C)', 'temp', a?.temperatura ?? '', { extra: 'inputmode="decimal"' })}${campo('Retorno em', 'retorno', a?.retorno_em, { tipo: 'date' })}</div>`,
    onSalvar: async (f) => {
      // ao concluir: queixa, exame e conduta. Se faltar algum, mostra qual e deixa salvar mesmo assim
      const falta = [['queixa', 'Queixa e anamnese'], ['exame', 'Exame clínico'], ['conduta', 'Conduta']].filter(([k]) => !f[k].value.trim()).map(([, n]) => n);
      if (falta.length && !(await confirma(`Falta preencher: ${falta.join(', ')}. Salvar mesmo assim?`, 'Salvar mesmo assim'))) return false;
      const pr = prof(f.prof.value); const crmv = f.crmv.value.trim() || pr?.crmv || S.cfg.crmv || null;
      const d = { pet_id: p.id, agenda_id: a?.agenda_id || agendaId || null, profissional_id: pr?.id || null, profissional_nome: pr?.nome || S.cfg.responsavel || null, crmv, data: new Date(f.data.value).toISOString(), tipo: f.tipo.value.trim() || 'Consulta', queixa: f.queixa.value.trim() || null, exame_clinico: f.exame.value.trim() || null, diagnostico: f.diagnostico.value.trim() || null, conduta: f.conduta.value.trim() || null, evolucao: f.evolucao.value.trim() || null, peso: f.peso.value ? numIn(f.peso.value) : null, temperatura: f.temp.value ? numIn(f.temp.value) : null, retorno_em: f.retorno.value || null };
      if (a) { d.motivo_correcao = f.motivo.value.trim(); d.corrigido_em = new Date().toISOString(); }
      if (a) await S.sb.from('quiron_atendimentos').update(d).eq('id', a.id).eq('espaco', S.espaco).then((r) => { if (r.error) throw new Error(r.error.message); });
      else await S.sb.from('quiron_atendimentos').insert({ ...d, espaco: S.espaco }).then((r) => { if (r.error) throw new Error(r.error.message); });
      if (d.peso) { if (!a) await S.sb.from('quiron_pesos').insert({ espaco: S.espaco, pet_id: p.id, data: iso(new Date(d.data)), peso: d.peso }); await alterar('pets', p.id, { peso_atual: d.peso }); }
      if (ag && !a) await alterar('agenda', ag.id, { status: 'concluido' });
      refazer(); toast('Atendimento salvo no prontuário.');
    } });
  d.querySelector('[data-usar-modelo]')?.addEventListener('click', () => usarModelo(d));
  d.addEventListener('change', (e) => { if (e.target.name === 'prof') { const x = prof(e.target.value); const c = e.target.closest('form').crmv; if (x?.crmv) c.value = x.crmv; } });
}

// ---------------------------------------------------------------- receita (com marcação de medicamento controlado)
const linhaMed = (m = {}) => `<div class="dr-linha" data-med>${campo('Medicamento', 'm_nome', m.medicamento, { max: 120 })}${campo('Concentração', 'm_conc', m.concentracao, { max: 60 })}${campo('Quantidade', 'm_qtd', m.quantidade, { max: 60 })}<label class="cp chk"><input type="checkbox" name="m_ctl" ${m.controlado ? 'checked' : ''}> Controlado</label><button type="button" class="bt bt-ic" data-tirar aria-label="Tirar medicamento">${ico('x')}</button>${campo('Posologia (como dar)', 'm_pos', m.posologia, { max: 300, cls: 'tudo' })}</div>`;
export function formReceita(p, r, atendimentoId) {
  const vets = S.D.profissionais.filter((x) => x.funcao === 'veterinario' && x.ativo);
  const d = janela({ titulo: r ? 'Editar receita' : `Nova receita · ${p.nome}`, salvar: 'Salvar receita', largura: 760,
    corpo: `<div class="grade2">${campo('Data', 'data', r?.data || iso(new Date()), { tipo: 'date', req: 1 })}${seleciona('Veterinário', 'prof', vets.map((x) => [x.id, `${x.nome}${x.crmv ? ' — ' + x.crmv : ''}`]), r?.profissional_id, { vazio: S.cfg.responsavel ? `${S.cfg.responsavel} (padrão)` : 'Sem definir' })}</div>
      <div data-meds>${(r?.itens?.length ? r.itens : [{}]).map(linhaMed).join('')}</div><button type="button" class="bt bt-peq" data-mais>${ico('mais')} Adicionar medicamento</button>
      <div data-ctl hidden class="aviso verm">${ico('alerta')}<div><b>Medicamento de controle especial.</b> O Quíron não emite a Notificação de Receita: ela é emitida no sistema do MAPA (Portaria MAPA 837/2025). Anote o número abaixo e confira prazo e requisitos. Validade padrão: 30 dias (180 dias em uso contínuo).</div></div>
      <div data-ctl2 hidden class="grade3">${campo('Nº da Notificação de Receita', 'numero', r?.numero_notificacao, { max: 60 })}${campo('Válida até', 'validade', r?.validade_ate, { tipo: 'date' })}<label class="cp chk"><input type="checkbox" name="continuo" ${r?.uso_continuo ? 'checked' : ''}> Uso contínuo (180 dias)</label></div>
      ${area('Orientações ao tutor', 'orient', r?.orientacoes, { max: 3000, linhas: 2 })}`,
    extra: r ? '<button type="button" class="bt bt-per" data-apagar>Apagar</button>' : '',
    onSalvar: async (f) => {
      const itens = [...f.querySelectorAll('[data-med]')].map((l) => ({ medicamento: l.querySelector('[name=m_nome]').value.trim(), concentracao: l.querySelector('[name=m_conc]').value.trim(), quantidade: l.querySelector('[name=m_qtd]').value.trim(), posologia: l.querySelector('[name=m_pos]').value.trim(), controlado: l.querySelector('[name=m_ctl]').checked })).filter((x) => x.medicamento);
      if (!itens.length) { toast('Escreva ao menos um medicamento.', 'erro'); return false; }
      const pr = prof(f.prof.value); const ctl = itens.some((x) => x.controlado);
      const dados = { pet_id: p.id, atendimento_id: r?.atendimento_id || atendimentoId || null, data: f.data.value, profissional_id: pr?.id || null, profissional_nome: pr?.nome || S.cfg.responsavel || null, crmv: pr?.crmv || S.cfg.crmv || null, itens, controlado: ctl, uso_continuo: ctl && f.continuo.checked, numero_notificacao: ctl ? f.numero.value.trim() || null : null, validade_ate: ctl ? f.validade.value || null : null, orientacoes: f.orient.value.trim() || null };
      const q = r ? S.sb.from('quiron_receitas').update(dados).eq('id', r.id).eq('espaco', S.espaco) : S.sb.from('quiron_receitas').insert({ ...dados, espaco: S.espaco }).select().single();
      const x = await q; if (x.error) throw new Error(x.error.message); refazer(); toast('Receita salva.');
      if (!r && x.data) setTimeout(() => imprimirReceita({ ...x.data }), 200);
    } });
  const f = d.querySelector('form');
  const ver = () => { const ctl = [...f.querySelectorAll('[name=m_ctl]')].some((c) => c.checked); d.querySelector('[data-ctl]').hidden = !ctl; d.querySelector('[data-ctl2]').hidden = !ctl; };
  const validade = () => { if (f.validade.value && f.validade.dataset.manual) return; const base = new Date((f.data.value || iso(new Date())) + 'T12:00:00'); f.validade.value = iso(addDias(base, f.continuo.checked ? 180 : 30)); };
  f.addEventListener('change', (e) => { if (e.target.name === 'm_ctl') { ver(); validade(); } if (e.target.name === 'continuo' || e.target.name === 'data') validade(); if (e.target.name === 'validade') f.validade.dataset.manual = '1'; });
  f.addEventListener('click', (e) => {
    if (e.target.closest('[data-mais]')) { d.querySelector('[data-meds]').insertAdjacentHTML('beforeend', linhaMed()); } const t = e.target.closest('[data-tirar]'); if (t && f.querySelectorAll('[data-med]').length > 1) { t.closest('[data-med]').remove(); ver(); }
  });
  d.addEventListener('click', async (e) => { if (e.target.closest('[data-apagar]') && await confirma('Apagar esta receita?', 'Apagar', true)) { await S.sb.from('quiron_receitas').delete().eq('id', r.id).eq('espaco', S.espaco); d.fechar(); refazer(); } });
  ver(); if (r?.controlado) f.validade.dataset.manual = '1'; else if (!r) validade();
}
export function imprimirReceita(r) {
  const p = pet(r.pet_id), t = tutor(p?.tutor_id); const box = document.getElementById('impressao');
  box.innerHTML = `<div class="imp"><div class="cb"><h1>${esc(S.cfg.nome || S.espacoNome)}</h1>${esc([S.cfg.endereco, S.cfg.telefone && foneBR(S.cfg.telefone)].filter(Boolean).join(' · '))}</div>
    <h2>Receituário</h2><p><b>Paciente:</b> ${esc(p?.nome)} — ${esc(ESPECIE[p?.especie] || '')}${p?.raca ? ', ' + esc(p.raca) : ''}${p?.sexo ? ', ' + (p.sexo === 'macho' ? 'macho' : 'fêmea') : ''}${p?.peso_atual ? ', ' + esc(String(p.peso_atual).replace('.', ',')) + ' kg' : ''}<br><b>Tutor:</b> ${esc(t?.nome)}<br><b>Data:</b> ${esc(dataBR(r.data))}</p>
    ${r.controlado ? `<div class="ctl">MEDICAMENTO DE CONTROLE ESPECIAL · Nº da Notificação de Receita (MAPA): ${esc(r.numero_notificacao || '__________')}${r.validade_ate ? ` · válida até ${esc(dataBR(r.validade_ate))}` : ''}</div>` : ''}
    <table><thead><tr><th>Medicamento</th><th>Quantidade</th><th>Como usar</th></tr></thead><tbody>${(r.itens || []).map((i) => `<tr><td>${esc(i.medicamento)}${i.concentracao ? ' ' + esc(i.concentracao) : ''}${i.controlado ? ' (controlado)' : ''}</td><td>${esc(i.quantidade)}</td><td>${esc(i.posologia)}</td></tr>`).join('')}</tbody></table>
    ${r.orientacoes ? `<p><b>Orientações:</b> ${esc(r.orientacoes)}</p>` : ''}<div class="ass">${esc(r.profissional_nome || S.cfg.responsavel || '')}<br>${esc(r.crmv || S.cfg.crmv || '')}</div></div>`;
  setTimeout(() => window.print(), 80);
}
