// Hersa · Importar voos (#importar e #importar/<aplicacaoId>): arquivo do drone → prévia → casamento com a OS/talhão → gravar.
// Planilha sem perfil: o usuário confirma as colunas uma vez (fica salvo por marca/modelo). Arquivo repetido: avisa e não
// duplica. Voo importado pode ser editado depois, com a edição registrada. Lógica em importar-voos.js (sem DOM).
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, n0, n1, dataBr, topo, abrir, fechar, cab, toast, lerForm, numIn, uid, salvar, confirmar } from '../nucleo.js';
import { registrarTela, mostra, ir } from './roteador.js';
import { db, pl } from './_comum.js';
import * as I from '../importar-voos.js';

let atual = null; // { lido, cands: [[...]], repetido, arquivo (File), mapaAberto }
const CONF = { alta: ['confere', 'verde'], media: ['confira', 'ambar'], baixa: ['incerto', 'verm'], manual: ['escolhido à mão', 'cinza'] };
const fila = () => window.hersaFila || null;
const q2 = (x) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(x);
const nL = (x) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: Number.isInteger(+x) ? 0 : 1 }).format(x);
const dm = (dia) => (dia ? dia.slice(8, 10) + '/' + dia.slice(5, 7) : '');

function rotuloAp(a) {
  const o = (db().ordens || []).find((x) => x.id === a.ordemId);
  return `${dm(a.dia)} ${a.ini || ''} · ${N.nomeTalhao(N.talhao(a.talhaoId))}${o ? ' · ' + o.num : ''}`;
}
const aplicacoesAbertas = () => db().aplicacoes.filter((a) => a.status !== 'cancelada').slice().sort((x, y) => String(y.dia + y.ini).localeCompare(String(x.dia + x.ini))).slice(0, 120);

function telaImportar(alvo) {
  const d = db(), c = I.cfgImportacao(d);
  const importados = I.todosVoos(d).filter((x) => x.v.origem === 'importado').sort((x, y) => String((y.v.importe || {}).em).localeCompare(String((x.v.importe || {}).em))).slice(0, 30);
  const ap = alvo && N.aplicacao(alvo);
  return `${topo('Importar voos', ap ? esc(rotuloAp(ap)) : 'Arquivo do drone direto para a OS, sem redigitar')}
  ${ap ? `<p><a class="bt" href="#piloto/${esc(ap.id)}" data-voltar-piloto>‹ Voltar ao modo piloto</a></p>` : ''}
  <div class="iv">
  <section class="bloco iv-envio">
    <h2>Arquivo do drone</h2>
    <p class="dica">Planilha do DJI SmartFarm (.xlsx), KML ou KMZ do Agras, CSV, GeoJSON ou .zip. Você vê tudo antes de gravar.</p>
    <label class="bt bt-verde bt-g iv-escolher">${ic('baixar')} Escolher arquivo<input type="file" id="iv-arq" accept=".xlsx,.kml,.kmz,.csv,.txt,.geojson,.json,.zip" hidden></label>
  </section>
  <div id="iv-res" aria-live="polite"></div>
  <section class="bloco"><h2>Voos importados</h2>
    ${importados.length ? `<ul class="iv-lista">${importados.map(({ a, v }) => `<li><div><b>${esc(dm(a.dia))} ${esc(v.ini || '')}</b> · ${esc(N.nomeTalhao(N.talhao(a.talhaoId)))}<small>${esc((N.drone(v.droneId) || {}).nome || (v.importe && v.importe.dados && v.importe.dados.drone) || 'drone não cadastrado')} · ${v.caldaL != null ? nL(v.caldaL) + ' L' : 'calda não informada'} · ${esc(v.arquivo)}${(v.edicoes || []).length ? ` · editado ${v.edicoes.length}×` : ''}</small></div><button type="button" class="bt iv-bt" data-editar="${esc(a.id)}|${esc(v.id)}">${ic('lapis')} Editar</button></li>`).join('')}</ul>` : '<p class="vazio-p">Nenhum voo importado ainda.</p>'}
  </section>
  <section class="bloco"><h2>Arquivos lidos</h2>
    ${c.arquivos.length ? `<ul class="iv-lista iv-arqs">${c.arquivos.slice(0, 20).map((x) => `<li><div><b>${esc(x.nome)}</b><small>${dataBr(x.em)} · ${esc(x.por)} · ${pl(+x.voos || 0, 'voo')}${x.pulados ? ` · ${pl(+x.pulados || 0, 'pulado')}` : ''}${x.perfil ? ' · ' + esc(x.perfil) : ''}</small></div></li>`).join('')}</ul>` : '<p class="vazio-p">Nenhum arquivo ainda.</p>'}
    ${c.mapas.length ? `<h3>Colunas salvas por modelo</h3><ul class="iv-lista">${c.mapas.map((m) => `<li><div><b>${esc(m.marca)} ${esc(m.modelo)}</b><small>confirmado por ${esc(m.por || '—')} em ${dataBr(m.confirmadoEm)}</small></div></li>`).join('')}</ul>` : ''}
    ${c.exemplos.length ? `<p class="dica">${pl(c.exemplos.length, 'arquivo mandado', 'arquivos mandados')} como exemplo para a Hersa aprender o formato.</p>` : ''}
  </section>
  </div>`;
}

function depoisImportar(alvo) {
  const fi = $('#iv-arq');
  fi.addEventListener('change', async () => {
    const f = fi.files[0]; if (!f) return;
    $('#iv-res').innerHTML = '<section class="bloco"><p class="carregando">Lendo o arquivo…</p></section>';
    try { await ler(f, alvo); } catch (e) { console.error(e); $('#iv-res').innerHTML = `<section class="bloco"><p class="aviso-r">${esc(e.message || 'Não consegui ler o arquivo.')}</p></section>`; }
    fi.value = '';
  });
  $$('[data-editar]').forEach((b) => b.addEventListener('click', () => { const [a, v] = b.dataset.editar.split('|'); editar(a, v); }));
  if (atual && atual.alvo === (alvo || null)) desenhar();
}

async function ler(f, alvo) {
  const d = db(), lido = await I.lerArquivoVoos(f, f.name, d);
  I.marcarRepetidos(d, lido);
  atual = { lido, arquivo: f, alvo: alvo || null, repetido: I.arquivoRepetido(d, lido.arquivoHash), mapaAberto: lido.precisaMapa };
  casarTodos();
  desenhar();
}
function casarTodos() {
  const d = db(), { lido } = atual, ha = lido.mapa && lido.mapa.horarioArquivo;
  atual.cands = lido.voos.map((v) => I.casar(v, d, { horarioArquivo: ha }));
  atual.escolha = lido.voos.map((v, i) => {
    if (atual.alvo && N.aplicacao(atual.alvo)) { const c = atual.cands[i].find((x) => x.aplicacaoId === atual.alvo); return { aplicacaoId: atual.alvo, confianca: c ? c.confianca : 'manual', fracao: c ? c.fracao : null }; }
    // aplicação já lacrada nunca é escolhida sozinha: o voo entraria como correção sem ninguém decidir
    const abertas = atual.cands[i].filter((x) => { const a = N.aplicacao(x.aplicacaoId); return a && !a.lacre; });
    const auto = I.escolhaAutomatica(abertas) || abertas[0];
    return auto ? { aplicacaoId: auto.aplicacaoId, confianca: auto.confianca, fracao: auto.fracao } : { aplicacaoId: '', confianca: 'manual', fracao: null };
  });
  atual.marcado = lido.voos.map((v) => !v.repetido && !v.parecido);
  atual.conv = lido.voos.map(() => ({ mu: false, ml: false }));
  atual.unid = lido.voos.map((v, i) => I.conferirUnidades(d, v, atual.escolha[i].aplicacaoId));
}
// voo com a unidade que a pessoa confirmou trocar: área em mu ÷ 15, calda em mL ÷ 1000 (o original fica no registro do voo)
function comUnidade(v, cv) {
  const conv = [], x = { ...v };
  if (cv && cv.mu && v.areaHa != null) { x.areaHa = Math.round(v.areaHa / 15 * 100) / 100; conv.push({ campo: 'areaHa', de: v.areaHa, para: x.areaHa, regra: 'mu ÷ 15' }); }
  if (cv && cv.ml && v.caldaL != null) { x.caldaL = Math.round(v.caldaL / 1000 * 1000) / 1000; conv.push({ campo: 'caldaL', de: v.caldaL, para: x.caldaL, regra: 'mL ÷ 1000' }); }
  if (conv.length) x.unidadeConvertida = conv;
  return x;
}

function desenhar() {
  const el = $('#iv-res'); if (!el || !atual) return;
  const { lido, repetido } = atual;
  let h = '';
  if (repetido) h += `<p class="iv-aviso iv-rep">${ic('alerta')} Este arquivo já foi importado${repetido.em ? ` em ${dataBr(repetido.em)}` : ''}${repetido.por ? ` por ${esc(repetido.por)}` : ''}. Os voos que já estão no sistema não entram de novo.</p>`;
  if (lido.listaTalhoes) {
    h += `<section class="bloco iv-nao"><h2>Isto não é um arquivo de voo</h2><p>Esse arquivo parece uma lista de talhões. Para cadastrar talhões, use <a href="#fazendas">Fazendas e talhões</a>.</p></section>`;
  } else if (!lido.reconhecido) {
    h += `<section class="bloco iv-nao"><h2>Não reconheci este arquivo</h2><p>${esc(lido.avisos[0] || '')}</p>
      <p>Mande o arquivo como exemplo: a Hersa usa para ensinar o sistema a ler esse formato. ${lido.tabela ? 'Ou diga abaixo qual coluna é o quê.' : ''}</p>
      <button type="button" class="bt bt-laranja bt-g" data-exemplo>${ic('baixar')} Mandar como exemplo</button></section>`;
  }
  if (lido.tabela && (atual.mapaAberto || !lido.reconhecido)) h += mapeador();
  else if (lido.reconhecido) {
    h += `<section class="bloco iv-prev"><div class="iv-cab"><div><h2>Prévia: ${lido.voos.length === 1 ? '1 voo' : `${n0(lido.voos.length)} voos`}</h2><small>${esc(lido.nome)}${lido.perfil ? ` · ${esc([lido.perfil.marca, lido.perfil.modelo].filter(Boolean).join(' '))}` : ''}</small></div>${lido.tabela ? '<button type="button" class="link" data-colunas>Mudar colunas</button>' : ''}</div>
      ${lido.perfil && lido.perfil.fonte ? `<p class="dica">${esc(lido.perfil.fonte)}</p>` : ''}
      ${lido.avisos.map((x) => `<p class="iv-aviso">${ic('alerta')} ${esc(x)}</p>`).join('')}
      <ol class="iv-voos">${lido.voos.map(cartaoVoo).join('')}</ol>
      ${lido.voos.length ? `<button type="button" class="bt bt-verde bt-g" data-gravar>${ic('ok')} Gravar voos marcados</button>` : ''}</section>`;
  }
  el.innerHTML = h;
  ligar();
}

function cartaoVoo(v, i) {
  const d = db(), cs = atual.cands[i], e = atual.escolha[i], c = cs.find((x) => x.aplicacaoId === e.aplicacaoId);
  const dr = I.acharDrone(d, v), pi = I.acharPiloto(d, v.piloto), q = I.instanteEm(v.ini, c ? c.fuso : N.fuso(), atual.lido.mapa && atual.lido.mapa.horarioArquivo);
  const vc = comUnidade(v, atual.conv[i]);
  const conf = CONF[c ? c.confianca : e.aplicacaoId ? 'manual' : 'baixa'];
  const outras = aplicacoesAbertas().filter((a) => !cs.some((x) => x.aplicacaoId === a.id));
  const hora = q ? `${dm(q.dia)} ${q.hm}` : v.ini ? (v.ini.utc || v.ini.local || '').replace('T', ' ').slice(0, 16) : 'sem hora';
  return `<li class="iv-voo ${v.repetido ? 'iv-ja' : ''}">
    <label class="ck iv-marca"><input type="checkbox" data-marca="${i}" ${atual.marcado[i] ? 'checked' : ''} ${v.repetido ? 'disabled' : ''}> <b>Voo ${i + 1}</b> · ${esc(hora)}${v.repetido ? ' ' + chip('já importado', 'cinza') : ''}</label>
    <p class="iv-dados">${esc(dr ? dr.nome : v.drone || 'drone ?')}${!dr && (v.drone || v.serie) ? ' <small>(não cadastrado)</small>' : ''} · ${esc(pi ? pi.nome : v.piloto || 'piloto ?')} · ${v.duracaoMin != null ? n1(v.duracaoMin) + ' min' : 'duração ?'}
      ${v.linha.length ? ` · ${n0(v.linha.length)} pontos` : ''}${vc.caldaL != null ? ` · calda ${q2(vc.caldaL)} L` : ''}${vc.areaHa != null ? ` · área ${q2(vc.areaHa)} ha` : ''}${v.baterias.length ? ` · bateria ${esc(v.baterias.join(', '))}` : ''}</p>
    <label class="iv-os">OS / talhão <span class="iv-conf iv-${esc(c ? c.confianca : 'manual')}">${esc(conf[0])}</span>
      <select data-os="${i}" ${v.repetido ? 'disabled' : ''}><option value="">— escolher —</option>
      ${cs.length ? `<optgroup label="Mais prováveis">${cs.slice(0, 6).map((x) => `<option value="${esc(x.aplicacaoId)}" ${x.aplicacaoId === e.aplicacaoId ? 'selected' : ''}>${esc(rotuloAp(N.aplicacao(x.aplicacaoId)))}</option>`).join('')}</optgroup>` : ''}
      <optgroup label="Outras">${outras.map((a) => `<option value="${esc(a.id)}" ${a.id === e.aplicacaoId ? 'selected' : ''}>${esc(rotuloAp(a))}</option>`).join('')}</optgroup></select></label>
    ${v.parecido ? `<p class="iv-aviso">${ic('alerta')} ${esc(v.parecido)}</p>` : ''}
    ${(v.milhar || []).length ? `<p class="iv-aviso">${ic('alerta')} Lido com ponto de milhar: ${v.milhar.includes('caldaL') ? `calda ${q2(v.caldaL)} L` : ''}${v.milhar.length > 1 ? ' e ' : ''}${v.milhar.includes('areaHa') ? `área ${q2(v.areaHa)} ha` : ''}. Se o arquivo quis dizer decimal (1,25), corrija em Editar depois de gravar.</p>` : ''}
    ${unidadeAvisos(v, i)}
    <p class="iv-motivo">${c ? esc(c.motivo) : e.aplicacaoId ? 'Escolhido à mão.' : 'Não achei OS que bata com o lugar e o horário. Escolha à mão ou crie a OS antes.'}${c && N.aplicacao(c.aplicacaoId) && N.aplicacao(c.aplicacaoId).lacre ? ' · aplicação já lacrada: o voo entra como correção' : ''}</p>
  </li>`;
}

function unidadeAvisos(v, i) {
  const u = (atual.unid || [])[i]; if (!u || !u.avisos.length || v.repetido) return '';
  const cv = atual.conv[i];
  return `<div class="iv-aviso iv-col">${u.avisos.map((x) => `<p>${ic('alerta')} ${esc(x)}</p>`).join('')}
    ${u.mu ? `<label class="ck"><input type="checkbox" data-conv="${i}|mu" ${cv.mu ? 'checked' : ''}> A área está em mu: dividir por 15</label>` : ''}
    ${u.ml ? `<label class="ck"><input type="checkbox" data-conv="${i}|ml" ${cv.ml ? 'checked' : ''}> A calda está em mL: dividir por 1000</label>` : ''}</div>`;
}

function mapeador() {
  const { lido } = atual, t = lido.tabela, m = lido.mapa || { colunas: {} }, col = (k) => [].concat(m.colunas[k] || [])[0] || '';
  const opts = (sel) => `<option value="">— não tem —</option>${t.cabecalho.map((h) => `<option ${h === sel ? 'selected' : ''}>${esc(h)}</option>`).join('')}`;
  const exemplo = t.linhas.filter((l) => l.some((x) => x !== '')).slice(0, 3);
  return `<section class="bloco iv-mapa"><h2>Qual coluna é o quê?</h2>
    <p class="dica">Confira uma vez. Fica salvo para este modelo e da próxima vez o arquivo entra direto.</p>
    <div class="iv-tab tabela-rola"><table><thead><tr>${t.cabecalho.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${exemplo.map((l) => `<tr>${t.cabecalho.map((_, j) => `<td>${esc(l[j])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <form class="form" id="iv-fm">
      <div class="duas"><label>Marca<input name="marca" required placeholder="ex.: XAG" value="${esc(lido.perfil ? lido.perfil.marca : '')}"></label><label>Modelo / app<input name="modelo" required placeholder="ex.: P100 Pro" value="${esc(lido.perfil ? lido.perfil.modelo : '')}"></label></div>
      <div class="iv-campos">${I.CAMPOS.map(([k, r]) => `<label>${esc(r)}<select name="c_${k}">${opts(col(k))}</select></label>`).join('')}</div>
      <div class="duas"><label>Duração vem em<select name="duracao">${[['mm:ss', 'minutos:segundos'], ['hh:mm', 'horas:minutos'], ['min', 'minutos'], ['s', 'segundos']].map(([v, r]) => `<option value="${v}" ${m.duracao === v ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
      <label>Horário do arquivo<select name="horario"><option value="local">hora da fazenda</option><option value="utc" ${m.horarioArquivo === 'utc' ? 'selected' : ''}>UTC (hora de Greenwich)</option></select></label></div>
      <div class="j-acoes">${lido.reconhecido && !lido.precisaMapa ? '<button type="button" class="bt" data-fechar-mapa>Voltar</button>' : ''}<button class="bt bt-verde bt-g">${ic('ok')} Confirmar colunas</button></div>
    </form></section>`;
}

function ligar() {
  const el = $('#iv-res');
  $$('[data-marca]', el).forEach((x) => x.addEventListener('change', () => { atual.marcado[+x.dataset.marca] = x.checked; }));
  $$('[data-os]', el).forEach((s) => s.addEventListener('change', () => {
    const i = +s.dataset.os, c = atual.cands[i].find((x) => x.aplicacaoId === s.value);
    atual.escolha[i] = { aplicacaoId: s.value, confianca: c ? c.confianca : 'manual', fracao: c ? c.fracao : null };
    atual.conv[i] = { mu: false, ml: false }; atual.unid[i] = I.conferirUnidades(db(), atual.lido.voos[i], s.value); desenhar();
  }));
  $$('[data-conv]', el).forEach((x) => x.addEventListener('change', () => { const [i, k] = x.dataset.conv.split('|'); atual.conv[+i][k] = x.checked; desenhar(); }));
  const col = $('[data-colunas]', el); if (col) col.addEventListener('click', () => { atual.mapaAberto = true; desenhar(); });
  const vol = $('[data-fechar-mapa]', el); if (vol) vol.addEventListener('click', () => { atual.mapaAberto = false; desenhar(); });
  const fm = $('#iv-fm', el); if (fm) fm.addEventListener('submit', (e) => { e.preventDefault(); confirmarColunas(lerForm(fm)); });
  const ex = $('[data-exemplo]', el); if (ex) ex.addEventListener('click', () => mandarExemplo(ex));
  const gr = $('[data-gravar]', el); if (gr) gr.addEventListener('click', () => gravarVoos(gr));
}

function confirmarColunas(o) {
  const { lido } = atual, colunas = {};
  I.CAMPOS.forEach(([k]) => { if (o['c_' + k]) colunas[k] = o['c_' + k]; });
  try {
    const m = I.salvarMapa(db(), { marca: o.marca, modelo: o.modelo, cabecalho: lido.tabela.cabecalho, colunas, duracao: o.duracao, horarioArquivo: o.horario }, { quem: N.quem() });
    const r = I.aplicarMapa(lido.tabela, m);
    lido.mapa = { colunas: m.colunas, duracao: m.duracao, horarioArquivo: m.horarioArquivo, origem: 'salvo' };
    lido.perfil = { id: m.id, marca: m.marca, modelo: m.modelo, fonte: 'Colunas confirmadas agora. Ficam salvas para este modelo.' };
    lido.voos = r.voos; lido.modo = r.modo; lido.avisos = r.avisos; lido.reconhecido = true; lido.precisaMapa = false;
    if (!r.voos.length) lido.avisos.push('Com essas colunas não achei nenhum voo. Confira a coluna da data.');
    I.marcarRepetidos(db(), lido);
    salvar(); atual.mapaAberto = false; casarTodos(); desenhar();
    toast(`Colunas salvas para ${m.marca} ${m.modelo}.`);
  } catch (e) { toast(e.message, true); }
}

async function mandarExemplo(bt) {
  const f = fila(); bt.disabled = true;
  try {
    if (!f) throw new Error('A fila de envio não abriu neste aparelho. Tente de novo depois de recarregar.');
    const ex = await I.prepararExemplo(atual.arquivo, atual.lido.nome);
    const r = await f.guardarBruto(new Blob([ex.bytes], { type: ex.tipo === 'zip' ? 'application/zip' : '' }), ex.ext);
    I.registrarExemplo(db(), { sha256: r.sha256, nome: atual.lido.nome, caminho: r.caminho, guardado: r.guardado }, { quem: N.quem() });
    salvar();
    toast(r.guardado ? (window.veltriaConta ? 'Arquivo guardado; sobe para a Hersa quando houver sinal.' : 'Arquivo guardado neste aparelho. Na conta ele sobe para a Hersa.') : r.motivo, !r.guardado);
    bt.textContent = 'Exemplo guardado';
  } catch (e) { bt.disabled = false; toast(e.message, true); }
}

async function gravarVoos(bt, ok) {
  const d = db(), { lido } = atual;
  const itens = lido.voos.map((v, i) => ({ v, i })).filter(({ v, i }) => atual.marcado[i] && !v.repetido)
    .map(({ v, i }) => ({ lido: comUnidade(v, atual.conv[i]), parecido: !!v.parecido, n: i + 1, aplicacaoId: atual.escolha[i].aplicacaoId, confianca: atual.escolha[i].confianca, fracao: atual.escolha[i].fracao }));
  if (!itens.length) { toast('Nenhum voo novo marcado.', true); return; }
  const sem = itens.filter((x) => !x.aplicacaoId).length;
  if (sem) { toast(`${pl(sem, 'voo')} sem OS escolhida. Escolha a OS ou desmarque.`, true); return; }
  if (!ok) {
    const d0 = db(), lac = itens.filter((x) => { const a = N.aplicacao(x.aplicacaoId); return a && a.lacre; }).length;
    const semDrone = itens.filter((x) => !I.acharDrone(d0, x.lido)).length, semCalda = itens.filter((x) => x.lido.caldaL == null).length;
    const p = [];
    // unidade de área e calda: o arquivo do DJI não diz; o que o trajeto e a receita contradizem precisa de confirmação
    itens.forEach((x) => {
      const un = I.conferirUnidades(d0, x.lido, x.aplicacaoId), n = x.n;
      if (x.lido.unidadeConvertida) p.push(`Voo ${n}: ${x.lido.unidadeConvertida.map((c) => `${c.campo === 'areaHa' ? 'área' : 'calda'} ${q2(c.de)} → ${q2(c.para)} (${c.regra})`).join(', ')}.`);
      un.avisos.forEach((t) => p.push(`Voo ${n}: ${t}`));
    });
    const par = itens.filter((x) => x.parecido).length;
    if (par) p.push(`${par === 1 ? '1 voo parece já importado' : `${par} voos parecem já importados`} (mesmo horário, sem o drone no arquivo).`);
    if (lac) p.push(`${pl(lac, 'voo')} ${lac === 1 ? 'vai' : 'vão'} para aplicação já lacrada: entram no relatório como correção e a área da aplicação é recalculada com eles.`);
    if (semDrone) p.push(`${pl(semDrone, 'voo')} sem drone cadastrado.`);
    if (semCalda) p.push(`${pl(semCalda, 'voo')} sem a calda usada.`);
    if (p.length) { confirmar('Conferir antes de gravar', `${p.join(' ')} Depois dá para completar em “Editar” no voo.`, 'Gravar assim mesmo', () => gravarVoos(bt, true)); return; }
  }
  bt.disabled = true;
  // prova de origem: o arquivo do controle vai junto (até 5 MB)
  let bruto = null;
  try { const f = fila(); if (f) { const ex = await I.prepararExemplo(atual.arquivo, lido.nome); bruto = await f.guardarBruto(new Blob([ex.bytes]), ex.ext); } } catch (e) { console.warn('Hersa: arquivo do drone não guardado.', e); }
  const r = I.gravar(d, itens, { quem: N.quem(), agora: new Date().toISOString(), novoId: () => uid('v'), horarioArquivo: lido.mapa && lido.mapa.horarioArquivo,
    arquivo: { hash: lido.arquivoHash, nome: lido.nome, perfil: lido.perfil, tipo: lido.tipo }, bruto });
  // trajeto completo fora do localStorage (IndexedDB + fila para o Storage)
  const f = fila();
  for (const g of r.gravados) {
    if (!f || !g.linhaCompleta || g.linhaCompleta.length < 2) continue;
    try { const info = await f.guardarTrajeto(g.vooId, g.linhaCompleta); const v = (N.aplicacao(g.aplicacaoId).voos || []).find((x) => x.id === g.vooId); if (v) v.trajeto = { hash: info.hash, pontos: info.pontos, caminho: info.caminho, sha256: info.sha256, arquivoHash: lido.arquivoHash }; } catch (e) { console.warn('Hersa: trajeto não guardado.', e); }
  }
  salvar();
  toast(`${pl(r.gravados.length, 'voo gravado', 'voos gravados')}${r.pulados.length ? `; ${pl(r.pulados.length, 'pulado')} (${r.pulados[0].motivo})` : ''}.`);
  const volta = atual && atual.alvo && N.aplicacao(atual.alvo) ? atual.alvo : null;
  atual = null;
  if (volta) ir('piloto/' + volta); else mostra(); // veio do modo piloto: volta para lá depois de gravar
}

function editar(apId, vooId) {
  const d = db(), a = N.aplicacao(apId), v = a && (a.voos || []).find((x) => x.id === vooId); if (!v) return;
  const imp = v.importe || {}, dd = imp.dados || {};
  const pils = d.pessoas.filter((p) => p.funcao === 'piloto' || p.papel === 'piloto' || p.id === v.pilotoId);
  const nInput = (n, rot, val) => `<label>${rot}<input name="${n}" inputmode="decimal" value="${esc(numIn(val))}"></label>`;
  abrir(`${cab('Editar voo', `${rotuloAp(a)} · arquivo ${v.arquivo || '—'}`)}<form class="form" id="iv-ed">
    ${a.lacre ? `<p class="iv-aviso">${ic('lacre')} Aplicação lacrada: a mudança fica listada no relatório como correção, com o motivo.</p>` : ''}
    <p class="dica">No arquivo: ${esc(dd.drone || '—')} · ${esc(dd.piloto || '—')}${dd.baterias && dd.baterias.length ? ' · bateria ' + esc(dd.baterias.join(', ')) : ''}</p>
    <label>OS / aplicação<select name="aplicacaoId">${aplicacoesAbertas().map((x) => `<option value="${esc(x.id)}" ${x.id === a.id ? 'selected' : ''}>${esc(rotuloAp(x))}</option>`).join('')}</select></label>
    <div class="duas"><label>Drone<select name="droneId"><option value="">— não cadastrado —</option>${d.drones.map((x) => `<option value="${esc(x.id)}" ${x.id === v.droneId ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
    <label>Piloto<select name="pilotoId"><option value="">—</option>${pils.map((x) => `<option value="${esc(x.id)}" ${x.id === v.pilotoId ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label></div>
    <div class="duas"><label>Início<input type="time" name="ini" value="${esc(v.ini || '')}"></label><label>Fim<input type="time" name="fim" value="${esc(v.fim || '')}"></label></div>
    <div class="duas">${nInput('caldaL', 'Calda (L)', v.caldaL)}${nInput('minutos', 'Minutos de voo', v.minutos)}</div>
    <div class="duas">${nInput('largura', 'Largura da faixa (m)', v.largura)}${nInput('altura', 'Altura (m)', v.altura)}</div>
    ${(v.linha || []).length > 1 ? '<p class="dica">Área: sai do trajeto (cobertura no talhão).</p>' : nInput('areaHa', 'Área (ha)', v.areaHa)}
    <label>Motivo da mudança${a.lacre ? ' (obrigatório)' : ''}<input name="motivo" ${a.lacre ? 'required' : ''} placeholder="ex.: calda anotada no tanque"></label>
    ${(v.edicoes || []).length ? `<details class="iv-hist"><summary>${v.edicoes.length} edição(ões) antes</summary><ul>${v.edicoes.map((x) => `<li>${dataBr(x.em)} · ${esc(x.por)}: ${Object.keys(x.campos).map((k) => `${esc(I.EDITAVEIS[k] || k)} ${esc(x.campos[k][0] ?? '—')} → ${esc(x.campos[k][1] ?? '—')}`).join('; ')}${x.motivo ? ` (${esc(x.motivo)})` : ''}</li>`).join('')}</ul></details>` : ''}
    <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-verde">Salvar</button></div></form>`, (j) => $('#iv-ed', j).addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target), m = {};
    ['aplicacaoId', 'droneId', 'pilotoId', 'ini', 'fim', 'caldaL', 'minutos', 'largura', 'altura', 'areaHa'].forEach((k) => { if (k in o) m[k] = o[k] === '' ? null : o[k]; });
    try {
      const r = I.editarVoo(d, apId, vooId, m, { quem: N.quem(), motivo: o.motivo, areaTalhao: N.areaTalhao });
      if (!r.mudou) { fechar(); toast('Nada mudou.'); return; }
      salvar(); fechar(); toast('Voo editado. A mudança ficou registrada.'); mostra();
    } catch (x) { toast(x.message, true); }
  }));
}

registrarTela('importar', telaImportar, { depois: depoisImportar, nav: 'importar', css: 'css/importar.css', menu: { rotulo: 'Importar voos', icone: 'baixar', depoisDe: 'aplicacoes' } });
