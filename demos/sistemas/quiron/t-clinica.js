// Quíron · partes clínicas da ficha do pet: exames, arquivos (bucket privado), internação, termos de consentimento e histórico de alterações.
import { esc, ico, iso, dataBR, dataHoraBR, horaBR, janela, campo, area, seleciona, confirma, toast, duracaoTxt, ESPECIE } from './util.js?v=11';
import { S, tem, tutor, prof, inserir, alterar, apagar, falha } from './dados.js?v=11';
import { refazer, fotoPet } from './forms.js?v=11';

export const TIPOS_ARQ = { 'application/pdf': 'PDF', 'image/jpeg': 'Imagem', 'image/png': 'Imagem', 'image/webp': 'Imagem' };
export const LIMITE_ARQ = 8 * 1024 * 1024;
const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const vazio = (t) => `<p class="vazio">${esc(t)}</p>`;
const nomeSeguro = (n) => String(n || 'arquivo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(-80) || 'arquivo';
const vets = () => S.D.profissionais.filter((x) => x.funcao === 'veterinario' && x.ativo);

// ---------------------------------------------------------------- exames
export function abaExames(p) {
  const L = S.D.exames.filter((x) => x.pet_id === p.id);
  return `<section class="card"><div class="card-t">${ico('frasco')} Exames <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="exame-novo">${ico('mais')} Pedir exame</button></div>${L.length ? `<div class="tab-rolagem"><table class="t"><thead><tr><th>Exame</th><th>Pedido em</th><th>Solicitante</th><th>Situação</th><th>Resultado</th><th>Anexos</th><th></th></tr></thead><tbody>${L.map((x) => { const arq = S.D.arquivos.filter((a) => a.exame_id === x.id); return `<tr><td><b>${esc(x.nome)}</b></td><td>${esc(dataBR(x.pedido_em))}</td><td>${esc(x.solicitante || '')}</td><td><span class="rotulo ${x.status === 'resultado' ? 'r-verde' : x.status === 'cancelado' ? 'r-cinza' : 'r-amb'}">${x.status === 'resultado' ? 'Resultado lançado' : x.status === 'cancelado' ? 'Cancelado' : 'Aguardando resultado'}</span></td><td style="max-width:260px">${x.resultado ? esc(x.resultado) + (x.resultado_em ? `<br><small class="sub">em ${esc(dataBR(x.resultado_em))}</small>` : '') : '<span class="sub">—</span>'}</td><td>${arq.map((a) => `<button class="lk" data-acao="arq-abrir" data-id="${esc(a.id)}">${ico('clipe')} ${esc(a.nome)}</button>`).join('<br>') || '<span class="sub">—</span>'}</td><td class="n"><button class="bt bt-peq" data-acao="exame-resultado" data-id="${esc(x.id)}">${x.status === 'resultado' ? 'Editar' : 'Lançar resultado'}</button> <button class="bt bt-peq" data-acao="arq-novo" data-exame="${esc(x.id)}" aria-label="Anexar arquivo ao exame">${ico('clipe')}</button></td></tr>`; }).join('')}</tbody></table></div>` : vazio('Nenhum exame pedido para este pet.')}</section>`;
}
function formExame(p, x) {
  janela({ titulo: x ? 'Resultado do exame' : `Pedir exame · ${p.nome}`, salvar: 'Salvar',
    corpo: x ? `<p><b>${esc(x.nome)}</b> · pedido em ${esc(dataBR(x.pedido_em))}</p>${area('Resultado', 'resultado', x.resultado, { max: 4000, linhas: 5 })}${campo('Data do resultado', 'resultado_em', x.resultado_em || iso(new Date()), { tipo: 'date' })}<p class="sub">Para guardar o laudo em PDF ou imagem, use “Anexar arquivo” na linha do exame.</p>`
      : `${campo('Exame', 'nome', '', { req: 1, max: 160, ph: 'Ex.: Hemograma completo' })}<div class="grade2">${campo('Data do pedido', 'pedido_em', iso(new Date()), { tipo: 'date', req: 1 })}${seleciona('Solicitante', 'sol', vets().map((v) => [v.nome, v.nome]), '', { vazio: S.cfg.responsavel || 'Sem definir' })}</div>${area('Observações', 'obs', '', { max: 1000, linhas: 2 })}`,
    onSalvar: async (f) => {
      if (x) { await alterar('exames', x.id, { resultado: f.resultado.value.trim() || null, resultado_em: f.resultado.value.trim() ? f.resultado_em.value || iso(new Date()) : null, status: f.resultado.value.trim() ? 'resultado' : 'pedido' }); toast('Resultado salvo.'); }
      else { await inserir('exames', { pet_id: p.id, nome: f.nome.value.trim(), pedido_em: f.pedido_em.value, solicitante: f.sol.value || S.cfg.responsavel || null, obs: f.obs.value.trim() || null }); toast('Exame pedido.'); }
      refazer();
    } });
}

// ---------------------------------------------------------------- arquivos (PDF e imagem, bucket privado, link assinado de curta duração)
export function abaArquivos(p) {
  const L = S.D.arquivos.filter((x) => x.pet_id === p.id);
  return `<section class="card"><div class="card-t">${ico('clipe')} Arquivos <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="arq-novo">${ico('subir')} Enviar arquivo</button></div><p class="sub" style="margin:0 0 8px">PDF, JPG, PNG ou WebP, até 8 MB. Ficam guardados em área privada da sua clínica; o link para abrir vale por poucos minutos.</p>${L.length ? `<div class="tab-rolagem"><table class="t"><thead><tr><th>Arquivo</th><th>Tipo</th><th>Assunto</th><th>Tamanho</th><th>Enviado em</th><th></th></tr></thead><tbody>${L.map((a) => `<tr><td><b>${esc(a.nome)}</b></td><td>${esc(TIPOS_ARQ[a.tipo] || '')}</td><td>${esc(a.categoria)}</td><td>${esc(kb(a.tamanho))}</td><td>${esc(dataBR(a.criado))}</td><td class="n"><button class="bt bt-peq" data-acao="arq-abrir" data-id="${esc(a.id)}">Abrir</button> <button class="bt bt-peq bt-ic" data-acao="arq-apagar" data-id="${esc(a.id)}" aria-label="Apagar arquivo">${ico('lixo')}</button></td></tr>`).join('')}</tbody></table></div>` : vazio('Nenhum arquivo ainda. Envie laudos, resultados de exame ou fotos.')}</section>`;
}
function formArquivo(p, exameId) {
  janela({ titulo: `Enviar arquivo · ${p.nome}`, salvar: 'Enviar',
    corpo: `<label class="cp"><span>Arquivo (PDF, JPG, PNG ou WebP, até 8 MB)</span><input type="file" name="arq" accept="application/pdf,image/jpeg,image/png,image/webp" required></label>${seleciona('Assunto', 'cat', [['exame', 'Resultado de exame'], ['laudo', 'Laudo'], ['imagem', 'Imagem'], ['receita', 'Receita'], ['outro', 'Outro']], exameId ? 'exame' : 'laudo')}${exameId ? `<input type="hidden" name="exame" value="${esc(exameId)}">` : ''}`,
    onSalvar: async (f) => {
      const file = f.arq.files[0]; if (!file) { toast('Escolha um arquivo.', 'erro'); return false; }
      if (!TIPOS_ARQ[file.type]) { toast('Tipo não aceito. Envie PDF, JPG, PNG ou WebP.', 'erro'); return false; }
      if (file.size > LIMITE_ARQ) { toast('O arquivo passa de 8 MB.', 'erro'); return false; }
      const caminho = `${S.espaco}/${p.id}/${crypto.randomUUID()}-${nomeSeguro(file.name)}`;
      const up = await S.sb.storage.from('quiron-arquivos').upload(caminho, file, { contentType: file.type, upsert: false }); if (up.error) throw new Error(up.error.message);
      try { await inserir('arquivos', { pet_id: p.id, exame_id: f.exame?.value || null, nome: file.name.slice(0, 160), categoria: f.cat.value, caminho, tipo: file.type, tamanho: file.size }); }
      catch (e) { await S.sb.storage.from('quiron-arquivos').remove([caminho]); throw e; }
      toast('Arquivo guardado.'); refazer();
    } });
}
async function abrirArquivo(id) {
  const a = S.D.arquivos.find((x) => x.id === id); if (!a) return;
  const r = await S.sb.storage.from('quiron-arquivos').createSignedUrl(a.caminho, 120); if (r.error) throw new Error(r.error.message);
  window.open(r.data.signedUrl, '_blank', 'noopener');
}

// ---------------------------------------------------------------- internação (box, motivo, prescrição do dia com checagem, alta)
export const internadoAgora = (petId) => S.D.internacoes.find((x) => x.pet_id === petId && x.status === 'internado');
export function abaInternacao(p) {
  const L = S.D.internacoes.filter((x) => x.pet_id === p.id); const atual = L.find((x) => x.status === 'internado');
  const bloco = (i) => { const itens = S.D.internacao_itens.filter((y) => y.internacao_id === i.id); const hj = iso(new Date()); const dia = itens.filter((y) => iso(new Date(y.horario)) === hj).sort((a, b) => a.horario.localeCompare(b.horario));
    return `<div class="evo"><header><b>${i.status === 'internado' ? 'Internado' : 'Alta'}${i.box ? ' · ' + esc(i.box) : ''}</b><span>desde ${esc(dataHoraBR(i.entrada_em))}${i.alta_em ? ' · alta em ' + esc(dataHoraBR(i.alta_em)) : ''}${i.veterinario ? ' · ' + esc(i.veterinario) : ''}</span></header><p><b>Motivo:</b> ${esc(i.motivo)}</p>
    ${i.status === 'internado' ? `<h4 style="margin:10px 0 6px">Prescrição de hoje</h4>${dia.length ? `<div class="checagem">${dia.map((y) => `<label class="chk-lin ${y.feito_em ? 'feito' : ''}"><input type="checkbox" data-acao="checar" data-id="${esc(y.id)}" ${y.feito_em ? 'checked' : ''}><span class="hora-i">${esc(horaBR(y.horario))}</span><span style="flex:1"><b>${esc(y.medicamento)}</b>${y.dose ? ' · ' + esc(y.dose) : ''}</span>${y.feito_em ? `<small class="sub">feito às ${esc(horaBR(y.feito_em))} por ${esc(y.feito_por || '')}</small>` : '<small class="sub">a fazer</small>'}</label>`).join('')}</div>` : vazio('Nada prescrito para hoje.')}
    <p style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="bt bt-peq" data-acao="int-item" data-id="${esc(i.id)}">${ico('mais')} Adicionar à prescrição</button><button class="bt bt-peq bt-pri" data-acao="int-alta" data-id="${esc(i.id)}">Dar alta</button></p>` : (i.alta_obs ? `<p><b>Orientações da alta:</b> ${esc(i.alta_obs)}</p>` : '')}</div>`; };
  return `<section class="card"><div class="card-t">${ico('cama')} Internação ${atual ? '' : `<button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="int-nova">${ico('mais')} Internar ${esc(p.nome)}</button>`}</div>${L.length ? `<div class="lista-simples">${L.map(bloco).join('')}</div>` : vazio('Este pet nunca ficou internado aqui.')}</section>`;
}
function formInternar(p) {
  janela({ titulo: `Internar ${p.nome}`, salvar: 'Internar',
    corpo: `<div class="grade2">${campo('Box ou baia', 'box', '', { max: 40, ph: 'Ex.: Box 3' })}${seleciona('Veterinário responsável', 'vet', vets().map((v) => [v.nome, v.nome]), '', { vazio: S.cfg.responsavel || 'Sem definir' })}</div>${area('Motivo da internação', 'motivo', '', { req: 1, max: 500, linhas: 3 })}`,
    onSalvar: async (f) => { await inserir('internacoes', { pet_id: p.id, box: f.box.value.trim() || null, motivo: f.motivo.value.trim(), veterinario: f.vet.value || S.cfg.responsavel || null }); toast(`${p.nome} internado.`); refazer(); } });
}
function formPrescricao(i) {
  janela({ titulo: 'Adicionar à prescrição de hoje', salvar: 'Adicionar',
    corpo: `${campo('Medicamento ou cuidado', 'med', '', { req: 1, max: 160 })}${campo('Dose', 'dose', '', { max: 120, ph: 'Ex.: 1 comprimido' })}${campo('Horários (separe por vírgula)', 'horas', '08:00, 16:00, 00:00', { req: 1, max: 80 })}<p class="sub">Cada horário vira uma linha para marcar “feito”. Horários da madrugada contam para amanhã.</p>`,
    onSalvar: async (f) => {
      const hs = f.horas.value.split(/[,;\s]+/).filter(Boolean); if (!hs.length || hs.some((h) => !/^([01]?\d|2[0-3]):[0-5]\d$/.test(h))) { toast('Escreva os horários assim: 08:00, 16:00.', 'erro'); return false; }
      for (const h of hs) { const [hh, mm] = h.split(':').map(Number); const d = new Date(); d.setHours(hh, mm, 0, 0); await inserir('internacao_itens', { internacao_id: i.id, medicamento: f.med.value.trim(), dose: f.dose.value.trim() || null, horario: d.toISOString() }); }
      toast('Prescrição atualizada.'); refazer();
    } });
}
function formAlta(i, p) {
  janela({ titulo: `Alta de ${p.nome}`, salvar: 'Dar alta', corpo: `${area('Orientações da alta', 'obs', '', { max: 1500, linhas: 4 })}`,
    onSalvar: async (f) => { await alterar('internacoes', i.id, { status: 'alta', alta_em: new Date().toISOString(), alta_obs: f.obs.value.trim() || null }); toast(`${p.nome} teve alta.`); refazer(); } });
}

// ---------------------------------------------------------------- termos de consentimento (imprimir e marcar como assinado)
const TERMOS = {
  anestesia: ['Anestesia ou sedação', 'Autorizo a anestesia ou sedação de {pet} ({especie}{raca}) para {procedimento}, a critério do médico-veterinário responsável. Fui informado(a) de que todo procedimento anestésico tem risco, mesmo em animais saudáveis, e de que exames prévios e jejum reduzem esse risco. Informei ao veterinário doenças, alergias e remédios de que {pet} faz uso. Posso tirar dúvidas antes do procedimento.'],
  cirurgia: ['Cirurgia', 'Autorizo a realização de {procedimento} em {pet} ({especie}{raca}). O veterinário explicou o procedimento, os cuidados antes e depois, os riscos possíveis (anestésicos, hemorragia, infecção, outros) e que o resultado não pode ser garantido. Estou ciente de que, se houver imprevisto durante a cirurgia, a equipe poderá adotar a conduta necessária para a segurança de {pet}.'],
  banho: ['Banho', 'Autorizo o banho de {pet} ({especie}{raca}). Informei à equipe sobre alergias, problemas de pele, ouvido e outras condições de {pet}. Estou ciente de que pelos embolados ou pele sensível podem causar desconforto ou irritação, e de que animais agitados podem precisar de pausas ou de mais de uma pessoa para o manejo.'],
  tosa: ['Banho e tosa', 'Autorizo o banho e a tosa de {pet} ({especie}{raca}). Estou ciente de que pelos muito embolados podem exigir tosa mais curta e de que pele sensível ou animais agitados podem sofrer pequenas irritações ou cortes durante o procedimento. Informei à equipe sobre alergias e condições de saúde de {pet}.'],
  outro: ['Outro procedimento', 'Autorizo {procedimento} em {pet} ({especie}{raca}), conforme explicado pela equipe da clínica. Estou ciente dos riscos e dos cuidados necessários.'],
};
const tiposTermo = () => Object.entries(TERMOS).filter(([k]) => (['banho', 'tosa'].includes(k) ? tem('banho') : tem('clinica') && ['dono', 'veterinario'].includes(S.funcao)));
export function abaTermos(p) {
  const L = S.D.termos.filter((x) => x.pet_id === p.id);
  return `<section class="card"><div class="card-t">${ico('termo')} Termos de consentimento <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="termo-novo">${ico('mais')} Novo termo</button></div><p class="sub" style="margin:0 0 8px">Modelos prontos. O tutor assina na tela, com o dedo ou o mouse, ou no papel. A assinatura na tela não usa certificado digital. Depois de assinado, o termo fica travado. O texto é um modelo: confira com o veterinário responsável antes de usar.</p>${L.length ? `<div class="tab-rolagem"><table class="t"><thead><tr><th>Termo</th><th>Criado em</th><th>Situação</th><th></th></tr></thead><tbody>${L.map((x) => `<tr><td><b>${esc(TERMOS[x.tipo]?.[0] || x.tipo)}</b></td><td>${esc(dataBR(x.criado))}</td><td>${x.assinado_em ? `<span class="rotulo r-verde">Assinado em ${esc(dataBR(x.assinado_em))}</span>` : '<span class="rotulo r-amb">Falta assinar</span>'}</td><td class="n"><button class="bt bt-peq" data-acao="termo-imprimir" data-id="${esc(x.id)}">${ico('imprimir')} Imprimir</button> ${x.assinado_em ? '' : `<button class="bt bt-peq bt-pri" data-acao="termo-assinar" data-id="${esc(x.id)}">${ico('lapis')} Colher assinatura</button> <button class="bt bt-peq bt-ic" data-acao="termo-apagar" data-id="${esc(x.id)}" aria-label="Apagar termo">${ico('lixo')}</button>`}</td></tr>`).join('')}</tbody></table></div>` : vazio('Nenhum termo criado para este pet.')}</section>`;
}
const preencher = (txt, p, proc) => txt.replace(/\{(\w+)\}/g, (m, k) => ({ pet: p.nome, especie: ESPECIE[p.especie] || 'animal', raca: p.raca ? ', ' + p.raca : '', procedimento: proc || 'o procedimento combinado' })[k] ?? m);
function formTermo(p) {
  const tipos = tiposTermo(); if (!tipos.length) { toast('Seu plano ou sua função não cria termos.', 'erro'); return; }
  const d = janela({ titulo: `Novo termo · ${p.nome}`, salvar: 'Criar termo', largura: 640,
    corpo: `${seleciona('Tipo', 'tipo', tipos.map(([k, v]) => [k, v[0]]), tipos[0][0])}${campo('Procedimento', 'proc', '', { max: 160, ph: 'Ex.: castração, limpeza de tártaro' })}${area('Texto do termo (você pode editar)', 'texto', preencher(tipos[0][1][1], p, ''), { linhas: 8, max: 6000 })}`,
    onSalvar: async (f) => { await inserir('termos', { pet_id: p.id, tutor_id: p.tutor_id, tipo: f.tipo.value, texto: f.texto.value.trim() }); toast('Termo criado. Imprima para assinar.'); refazer(); } });
  const f = d.querySelector('form'); const recompor = () => { f.texto.value = preencher(TERMOS[f.tipo.value][1], p, f.proc.value.trim()); };
  f.tipo.addEventListener('change', recompor); f.proc.addEventListener('input', recompor);
}
function imprimirTermo(x, p) {
  const t = tutor(x.tutor_id || p.tutor_id); const box = document.getElementById('impressao');
  box.innerHTML = `<div class="imp"><div class="cb"><h1>${esc(S.cfg.nome || S.espacoNome)}</h1></div><h2>Termo de consentimento · ${esc(TERMOS[x.tipo]?.[0] || '')}</h2><p><b>Tutor(a):</b> ${esc(t?.nome)}<br><b>Paciente:</b> ${esc(p.nome)} (${esc(ESPECIE[p.especie] || '')}${p.raca ? ', ' + esc(p.raca) : ''})<br><b>Data:</b> ${esc(dataBR(new Date().toISOString()))}</p><p style="white-space:pre-wrap">${esc(x.texto)}</p><div class="ass" style="margin-top:50px">${x.assinatura && ASSINATURA_OK.test(x.assinatura) ? `<img src="${esc(x.assinatura)}" alt="Assinatura do tutor" style="height:60px;display:block;margin:0 0 -6px">` : ''}${esc(t?.nome || '')}<br>Assinatura do tutor${x.assinado_em ? '<br><small>Assinatura na tela, sem certificado digital. Assinado em ' + esc(dataBR(x.assinado_em)) + '</small>' : ''}</div><div class="ass" style="margin-top:34px">${esc(S.cfg.responsavel || '')}${S.cfg.crmv ? '<br>' + esc(S.cfg.crmv) : '<br>Responsável pela clínica'}</div></div>`;
  setTimeout(() => window.print(), 80);
}

// assinatura do tutor: quadro na tela (dedo ou mouse), gravada como imagem webp em quiron_termos.assinatura
const ASSINATURA_OK = /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/;
function formAssinatura(x, p) {
  const t = tutor(x.tutor_id || p.tutor_id);
  const d = janela({ titulo: `Assinatura · ${TERMOS[x.tipo]?.[0] || 'termo'}`, salvar: 'Salvar assinatura', largura: 640,
    corpo: `<p class="sub" style="margin:0 0 8px">Peça para o tutor assinar no quadro, com o dedo ou o mouse. Ao salvar, o termo fica travado e a assinatura sai na impressão. Assinatura na tela, sem certificado digital.</p>${campo('Nome de quem assina', 'quem', t?.nome || '', { req: 1, max: 120 })}<div class="assina-quadro"><canvas class="assina-tela" width="600" height="200" aria-label="Quadro para o tutor assinar"></canvas></div><div class="btn-par" style="margin-top:8px"><button type="button" class="bt bt-peq" data-limpar>Limpar quadro</button></div>`,
    onSalvar: async (f) => {
      const cv = d.querySelector('canvas'); if (!cv.dataset.riscado) { toast('O tutor ainda não assinou.', 'erro'); return false; }
      const url = cv.toDataURL('image/webp', 0.85);
      if (!url.startsWith('data:image/webp;base64,')) { toast('Este navegador não gera a assinatura. Use outro navegador ou assine no papel.', 'erro'); return false; }
      if (url.length > 40000 || !ASSINATURA_OK.test(url)) { toast('Assinatura muito grande. Tente assinar com traço mais simples.', 'erro'); return false; }
      await alterar('termos', x.id, { assinatura: url, assinado_por: f.quem.value.trim() || null, assinado_em: new Date().toISOString() });
      toast('Termo assinado. Ele fica travado.'); refazer();
    } });
  const cv = d.querySelector('canvas'), ctx = cv.getContext('2d'); let riscando = false, ult = null;
  const limpa = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.fillStyle = '#111'; ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; delete cv.dataset.riscado; };
  limpa(); cv.style.touchAction = 'none';
  const ponto = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  cv.addEventListener('pointerdown', (e) => { riscando = true; cv.setPointerCapture(e.pointerId); ult = ponto(e); ctx.beginPath(); ctx.arc(ult[0], ult[1], 1.5, 0, Math.PI * 2); ctx.fill(); cv.dataset.riscado = '1'; e.preventDefault(); });
  cv.addEventListener('pointermove', (e) => { if (!riscando) return; const q = ponto(e); ctx.beginPath(); ctx.moveTo(ult[0], ult[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ult = q; });
  const solta = () => { riscando = false; };
  cv.addEventListener('pointerup', solta); cv.addEventListener('pointercancel', solta);
  d.querySelector('[data-limpar]').addEventListener('click', limpa);
}

// ---------------------------------------------------------------- histórico de alterações do prontuário
export function abaHistorico(p, lista) {
  const NOME = { atendimentos: 'Atendimento', receitas: 'Receita', exames: 'Exame', internacoes: 'Internação', vacinas: 'Vacina' };
  return `<section class="card"><div class="card-t">${ico('relogio')} Histórico de alterações</div><p class="sub" style="margin:0 0 8px">Quem mudou o quê e quando. A evolução não é apagada: quando há erro, ela é corrigida e a versão anterior fica registrada aqui.</p>${lista.length ? `<div class="tab-rolagem"><table class="t"><thead><tr><th>Quando</th><th>Quem</th><th>O que</th><th>Motivo da correção</th></tr></thead><tbody>${lista.map((h) => `<tr><td>${esc(dataHoraBR(h.criado))}</td><td>${esc(h.usuario_nome || '')}</td><td>${esc(NOME[h.tabela] || h.tabela)} ${h.acao === 'criou' ? 'registrado' : h.acao === 'corrigiu' ? 'corrigido' : 'removido'}</td><td>${esc(h.motivo || '')}</td></tr>`).join('')}</tbody></table></div>` : vazio('Nada registrado ainda.')}</section>`;
}

export async function cliqueClinica(acao, el, p) {
  const id = el.dataset.id;
  if (acao === 'exame-novo') formExame(p); else if (acao === 'exame-resultado') formExame(p, S.D.exames.find((x) => x.id === id));
  else if (acao === 'arq-novo') formArquivo(p, el.dataset.exame || null); else if (acao === 'arq-abrir') await abrirArquivo(id);
  else if (acao === 'arq-apagar') { const a = S.D.arquivos.find((x) => x.id === id); if (await confirma(`Apagar o arquivo “${a.nome}”? Não dá para desfazer.`, 'Apagar', true)) { await S.sb.storage.from('quiron-arquivos').remove([a.caminho]); await apagar('arquivos', id); refazer(); } }
  else if (acao === 'int-nova') formInternar(p); else if (acao === 'int-item') formPrescricao(S.D.internacoes.find((x) => x.id === id)); else if (acao === 'int-alta') formAlta(S.D.internacoes.find((x) => x.id === id), p);
  else if (acao === 'checar') { await alterar('internacao_itens', id, el.checked ? { feito_em: new Date().toISOString(), feito_por: S.usuario?.nome || '' } : { feito_em: null, feito_por: null }); refazer(); }
  else if (acao === 'termo-novo') formTermo(p); else if (acao === 'termo-imprimir') imprimirTermo(S.D.termos.find((x) => x.id === id), p);
  else if (acao === 'termo-assinar') formAssinatura(S.D.termos.find((y) => y.id === id), p);
  else if (acao === 'termo-apagar') { if (await confirma('Apagar este termo que ainda não foi assinado?', 'Apagar', true)) { await apagar('termos', id); refazer(); } }
  else return false;
  return true;
}
