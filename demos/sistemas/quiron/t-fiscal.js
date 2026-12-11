// Quíron · Configurações › Nota fiscal: como emite, conexão com o emissor, códigos de serviço, dados fiscais dos produtos e planilha para o contador.
// O servidor confere tudo de verdade; aqui só se orienta e se impede o que não cabe.
import { esc, ico, iso, dataBR, normal, soDigitos, paraCsv, baixar, zipar, campo, toast, confirma } from './util.js?v=14';
import { S, pode, tem, buscar, rpc, salvarConfig, alterar } from './dados.js?v=14';
import { refazer } from './forms.js?v=14';
import { chamarNota, statusNota, estadoNota, MODO, NOME_EMISSOR, DEMO_AVISO, rotuloFiscal } from './nota.js?v=14';

const CFOPS = ['5102', '5405', '5101'];
const SUGESTAO_SERVICO = { clinica: { ctn: '050101', lc116: '5.01' }, banho: { ctn: '050801', lc116: '5.08' } };
const SUGESTAO_PROD = { ncm: '23091000', cest: '2200100', cfop: '5405' };
const AREAS_SERVICO = () => [['clinica', 'Clínica (consultas e procedimentos)', tem('clinica')], ['banho', 'Banho e tosa', tem('banho')], ['loja', 'Loja (serviços vendidos na loja)', true]];
const fiscalCfg = () => S.cfg?.fiscal || {};
const simples = () => fiscalCfg().simples !== false;
const mesAtual = () => iso(new Date()).slice(0, 7);
const dono = () => pode('equipe');
const dis = () => (dono() ? '' : 'disabled');
const pronto = (ok) => (ok ? '<span class="rotulo r-verde">Pronto</span>' : '<span class="rotulo r-amb">Falta</span>');
const MARCA = (ok) => `<span class="nf-marca ${ok ? 'ok' : ''}" aria-label="${ok ? 'Pronto' : 'Falta'}">${ico(ok ? 'check' : 'i')}</span>`;
// (estado do passo: conta o que já está preenchido)
const cfgOk = () => { const c = fiscalCfg(); return !!(/^\d{14}$/.test(c.cnpj || '') && c.im && /^\d{7}$/.test(c.ibge || '') && c.simples !== undefined && c.simples !== null); };
const emissorOk = () => !!estadoNota()?.conectado;
const servicosOk = () => AREAS_SERVICO().filter(([a, , on]) => on && a !== 'loja').every(([a]) => !!fiscalCfg().servicos?.[a]?.ctn && !!fiscalCfg().servicos?.[a]?.lc116);

// ---------------------------------------------------------------- aba inteira
export function fiscalAba() {
  const m = MODO(); const c = fiscalCfg();
  return `<div class="nf">${S.demo ? `<p class="rotulo r-amb">${esc(DEMO_AVISO)}</p>` : ''}
    ${escolha(m)}
    ${m === 'api' ? passos(c) : ''}
    ${m === 'outro' ? '<section class="card"><p>Você emite por fora, pelo contador ou pelo seu emissor. Nas vendas, aparece o botão <b>Anotar nota</b>: você digita o número e o Quíron guarda.</p></section>' : ''}
    ${m === 'nao' ? '<section class="card"><p>O Quíron não emite nota e não mostra nada de nota nas vendas. Use a planilha abaixo para levar as vendas ao seu contador.</p></section>' : ''}
    ${contador()}</div>`;
}
function escolha(m) {
  const op = [['api', 'Tenho conta num emissor (Focus NFe ou Brasil NFe)', 'O Quíron emite a nota direto da venda, pela sua conta.'], ['outro', 'Emito por fora ou pelo contador', 'Só guardo o número da nota em cada venda.'], ['nao', 'Não emito', 'Nada de nota aparece no sistema.']];
  return `<form class="card" data-form="fiscal-modo"><div class="card-t">${ico('arquivo')} Como você emite nota hoje? ${rotuloFiscal()}</div>
    <fieldset ${dis()} class="nf-fs"${dono() ? '' : ' aria-describedby="nf-so-dono"'}>
    ${op.map(([v, t, d]) => `<label class="nf-op"><input type="radio" name="modo" value="${v}" ${m === v ? 'checked' : ''}><span><b>${esc(t)}</b><small class="sub">${esc(d)}</small></span></label>`).join('')}
    ${dono() ? '<div><button class="bt bt-pri" type="submit">Salvar escolha</button></div>' : '<p class="sub" id="nf-so-dono">Só o dono da clínica altera isto.</p>'}</fieldset></form>`;
}
const regimeAtual = (c) => (c.mei ? 'mei' : c.simples === false ? 'normal' : c.simples === true ? 'simples' : null);
function passos(c) {
  const sim = c.simples !== false;
  return `<div class="nf-passos">
  <form class="card nf-passo" data-form="fiscal-dados"><div class="card-t"><span class="nf-n">1</span> Dados da empresa ${MARCA(cfgOk())}</div>
    <fieldset ${dis()} class="nf-fs">
    <div class="grade3">${campo('CNPJ (só números)', 'cnpj', c.cnpj || '', { max: 18, req: 1 })}${campo('Inscrição municipal', 'im', c.im || '', { max: 30, req: 1 })}${campo('Código IBGE da cidade (7 números)', 'ibge', c.ibge || '', { max: 7, req: 1, dica: 'Ex.: 3550308 para São Paulo.' })}</div>
    <fieldset class="nf-regime"><legend>Regime tributário</legend>
      ${[['simples', 'Simples Nacional'], ['mei', 'MEI'], ['normal', 'Regime normal (lucro presumido ou real)']].map(([v, t]) => `<label class="nf-op nf-op-p"><input type="radio" name="regime" value="${v}" ${v === regimeAtual(c) ? 'checked' : ''}><span>${t}</span></label>`).join('')}
    </fieldset>
    ${dono() ? '<div><button class="bt bt-pri" type="submit">Salvar dados</button></div>' : ''}</fieldset></form>

  <section class="card nf-passo"><div class="card-t"><span class="nf-n">2</span> Conta do emissor ${MARCA(emissorOk())}</div>
    ${estado()}
    <form data-form="fiscal-conexao" autocomplete="off"><fieldset ${dis()} class="nf-fs">
      <div class="grade2"><label class="cp"><span>Emissor</span><select name="provedor"><option value="focus">Focus NFe</option><option value="brasilnfe">Brasil NFe</option></select></label>
      <fieldset class="nf-regime"><legend>Ambiente</legend><label class="nf-op nf-op-p"><input type="radio" name="ambiente" value="homologacao" checked><span>Teste (sem valor fiscal)</span></label><label class="nf-op nf-op-p"><input type="radio" name="ambiente" value="producao"><span>Valendo (notas de verdade)</span></label></fieldset></div>
      <label class="cp"><span>Token do emissor</span><input type="password" name="token" autocomplete="off" maxlength="300" spellcheck="false"><small>O token fica cifrado no servidor e não volta para esta tela. Depois de salvar, o campo some.</small></label>
      <p class="sub nf-onde"><b>Onde achar:</b> Focus: Minhas empresas › a sua empresa › Tokens. Brasil NFe: Empresas › a sua empresa › Token.</p>
      ${dono() ? `<div class="btn-par"><button class="bt bt-pri" type="submit">Salvar conexão</button>${estadoNota()?.conectado ? '<button type="button" class="bt bt-per" data-acao="nf-desconectar">Desconectar</button>' : ''}</div>` : ''}
    </fieldset></form></section>

  <form class="card nf-passo" data-form="fiscal-servicos"><div class="card-t"><span class="nf-n">3</span> Serviços (nota de serviço, NFS-e) ${MARCA(servicosOk())}</div>
    <p class="sub">Um código por área. Serviço sem código não sai com nota.</p>
    <fieldset ${dis()} class="nf-fs">
    ${AREAS_SERVICO().filter(([, , on]) => on).map(([a, n]) => `<div class="nf-area"><b>${esc(n)}</b><div class="grade3">${campo('Código de tributação nacional', 'ctn_' + a, c.servicos?.[a]?.ctn || '', { max: 6, dica: '6 números.' })}${campo('Item da LC 116', 'lc_' + a, c.servicos?.[a]?.lc116 || '', { max: 6, dica: 'Ex.: 5.01' })}${campo('ISS (%)', 'al_' + a, c.servicos?.[a]?.aliquota || '', { max: 5, dica: 'Confira com o seu contador.' })}</div>${SUGESTAO_SERVICO[a] && dono() ? `<button type="button" class="bt bt-peq" data-acao="nf-sugestao" data-area="${a}">Usar sugestão</button>` : ''}</div>`).join('')}
    <p class="aviso amb">A sugestão é um ponto de partida. Confira com o seu contador antes de emitir.</p>
    ${dono() ? '<div><button class="bt bt-pri" type="submit">Salvar serviços</button></div>' : ''}</fieldset></form>

  <form class="card nf-passo" data-form="fiscal-produtos"><div class="card-t"><span class="nf-n">4</span> Produtos (cupom, NFC-e) <span class="rotulo r-cinza" data-contagem style="margin-left:auto"></span></div>
    <p class="sub">Cada produto precisa de NCM, CFOP e ${sim ? 'CSOSN (3 números)' : 'CST (2 números)'}. CEST só quando o produto tem substituição tributária.</p>
    <fieldset ${dis()} class="nf-fs">
    <div class="btn-par"><button type="button" class="bt bt-sec" data-acao="nf-falta" aria-pressed="false">Mostrar só os que faltam</button>${dono() ? '<button type="button" class="bt bt-sec" data-acao="nf-sugerir">Sugerir para rações e petiscos</button>' : ''}</div>
    <p class="aviso amb">Sugestão para rações e petiscos: confira com o seu contador antes de salvar.</p>
    <div class="tab-rolagem"><table class="t nf-tab"><thead><tr><th>Produto</th><th>NCM</th><th>CEST</th><th>CFOP</th><th>${sim ? 'CSOSN' : 'CST'}</th><th>Situação</th></tr></thead><tbody>
    ${S.D.produtos.filter((p) => p.ativo !== false).map((p) => linhaProd(p, sim)).join('') || '<tr><td colspan="6" class="vazio">Nenhum produto ativo.</td></tr>'}</tbody></table></div>
    ${dono() ? '<div><button class="bt bt-pri" type="submit">Salvar produtos</button></div>' : ''}</fieldset></form>
  <form class="card nf-passo" data-form="fiscal-auto"><fieldset ${dis()} class="nf-fs"><label class="cp chk"><input type="checkbox" name="auto" ${fiscalCfg().auto ? 'checked' : ''}> Emitir sozinho ao finalizar a venda</label><p class="sub">Sem marcar, o caixa vê um aviso com o botão Emitir nota depois de cada venda.</p>${dono() ? '<div><button class="bt bt-sec" type="submit">Salvar</button></div>' : ''}</fieldset></form>
  </div>`;
}
function estado() {
  const e = estadoNota();
  if (!e) return '<p class="sub">Verificando a conexão…</p>';
  if (e.erro) return `<p class="aviso amb">Não consegui ver a conexão agora (${esc(e.erro)}). <button type="button" class="bt bt-peq" data-acao="nf-status">Tentar de novo</button></p>`;
  if (!e.conectado) return '<p class="sub">Ainda não conectado.</p>';
  return `<p>Conectado ao <b>${esc(NOME_EMISSOR[e.provedor] || 'emissor')}</b>, em <b>${e.ambiente === 'producao' ? 'Valendo' : 'Teste'}</b>.${e.ambiente === 'producao' ? '' : ' As notas de teste não valem.'}</p>`;
}
const linhaProd = (p, sim) => {
  const f = p.fiscal || {};
  return `<tr data-prod="${esc(p.id)}" data-sim="${sim ? 1 : 0}"><td><b>${esc(p.nome)}</b><small class="sub" style="display:block">${esc(p.categoria || '')}</small></td>
  <td><input name="ncm" inputmode="numeric" maxlength="8" value="${esc(f.ncm || '')}" aria-label="NCM de ${esc(p.nome)}" ${dis()}></td>
  <td><input name="cest" inputmode="numeric" maxlength="7" value="${esc(f.cest || '')}" aria-label="CEST de ${esc(p.nome)}" ${dis()}></td>
  <td><select name="cfop" aria-label="CFOP de ${esc(p.nome)}" ${dis()}>${['', ...CFOPS].map((x) => `<option value="${x}" ${x === (f.cfop || '') ? 'selected' : ''}>${x || 'Escolha'}</option>`).join('')}</select></td>
  <td><input name="cst" inputmode="numeric" maxlength="3" value="${esc(f.cst || '')}" aria-label="${sim ? 'CSOSN' : 'CST'} de ${esc(p.nome)}" ${dis()}></td>
  <td class="nf-st"></td></tr>`;
};
function contador() {
  return `<section class="card nf-contador"><div class="card-t">${ico('baixar')} Para o contador</div>
    <p class="sub">Escolha o mês. A planilha tem uma linha por item vendido, com NCM, CFOP, CST e o número da nota.</p>
    <div class="btn-par nf-mes"><label class="cp"><span>Mês</span><input type="month" name="mes" value="${mesAtual()}"></label>
    <button type="button" class="bt bt-pri" data-acao="nf-planilha">${ico('baixar')} Planilha de vendas para o contador (.csv)</button>
    <button type="button" class="bt bt-sec" data-acao="nf-xml" ${dono() ? '' : 'disabled'}>Baixar XML dos cupons (.zip)</button></div>
    ${dono() ? '' : '<p class="sub">Só o dono baixa os XML.</p>'}</section>`;
}

// ---------------------------------------------------------------- recontagem na tela (sem refazer a aba, para não perder o que foi digitado)
const prontoLinha = (tr) => {
  const sim = tr.dataset.sim === '1'; const ncm = tr.querySelector('[name=ncm]').value.trim(); const cfop = tr.querySelector('[name=cfop]').value; const cst = tr.querySelector('[name=cst]').value.trim();
  return /^\d{8}$/.test(ncm) && CFOPS.includes(cfop) && (sim ? /^\d{3}$/ : /^\d{2}$/).test(cst);
};
function recontar(form) {
  const rows = [...form.querySelectorAll('tr[data-prod]')]; const falta = form.querySelector('[data-acao="nf-falta"]')?.getAttribute('aria-pressed') === 'true';
  let n = 0;
  rows.forEach((tr) => { const ok = prontoLinha(tr); if (ok) n++; tr.querySelector('.nf-st').innerHTML = pronto(ok); tr.hidden = falta && ok; });
  const c = form.querySelector('[data-contagem]'); if (c) c.textContent = `${n} de ${rows.length} prontos`;
}

// ---------------------------------------------------------------- gravação
export async function fiscalEnvia(f) {
  const d = f.dataset.form;
  try {
    if (d === 'fiscal-modo') {
      const modo = f.modo.value; await salvarConfig({ fiscal: { ...fiscalCfg(), modo } }); toast('Escolha salva.'); refazer(); return;
    }
    if (d === 'fiscal-dados') {
      const cnpj = soDigitos(f.cnpj.value); const ibge = soDigitos(f.ibge.value); const im = f.im.value.trim(); const reg = f.regime.value;
      if (cnpj.length !== 14) throw new Error('O CNPJ tem 14 números.');
      if (!im) throw new Error('Preencha a inscrição municipal.');
      if (ibge.length !== 7) throw new Error('O código IBGE tem 7 números.');
      if (!reg) throw new Error('Escolha o regime tributário.');
      await salvarConfig({ fiscal: { ...fiscalCfg(), cnpj, im: im.slice(0, 30), ibge, simples: reg !== 'normal', mei: reg === 'mei' } }); toast('Dados da empresa salvos.'); refazer(); return;
    }
    if (d === 'fiscal-conexao') {
      const provedor = f.provedor.value; const ambiente = f.ambiente.value; const token = f.token.value.trim();
      if (ambiente === 'producao' && estadoNota()?.ambiente !== 'producao') {
        if (!(await confirma('A partir daqui as notas valem de verdade. Cada nota emitida tem valor fiscal e precisa ser cancelada pelo sistema se errada. Continuar?', 'Sim, notas valendo', true))) return;
      }
      const r = await chamarNota('conectar', { provedor, ambiente, token });
      if (r.ok === false) { toast(r.mensagem || 'Não consegui conectar o emissor.', 'erro'); return; }
      f.token.value = '';
      await statusNota(); toast('Emissor conectado.'); refazer(); return;
    }
    if (d === 'fiscal-servicos') {
      const atual = fiscalCfg(); const servicos = { ...(atual.servicos || {}) };
      for (const [a] of AREAS_SERVICO()) {
        const ctn = f[`ctn_${a}`].value.trim(); const lc = f[`lc_${a}`].value.trim().replace(',', '.'); const al = f[`al_${a}`].value.trim().replace(',', '.');
        if (ctn && !/^\d{6}$/.test(ctn)) throw new Error(`Código de tributação nacional (${a}): são 6 números.`);
        if (lc && !/^\d{1,2}(\.\d{1,2})?$/.test(lc)) throw new Error(`Item da LC 116 (${a}): use o formato 5.01.`);
        if (al && !(Number(al) >= 0 && Number(al) <= 5)) throw new Error(`ISS (${a}): use um número de 0 a 5.`);
        servicos[a] = { ctn, lc116: lc, aliquota: al };
      }
      await salvarConfig({ fiscal: { ...atual, servicos } }); toast('Serviços salvos.'); refazer(); return;
    }
    if (d === 'fiscal-produtos') {
      const sim = simples(); const mudou = []; const erros = [];
      f.querySelectorAll('tr[data-prod]').forEach((tr) => {
        const p = S.D.produtos.find((x) => x.id === tr.dataset.prod); if (!p) return;
        const v = { ncm: tr.querySelector('[name=ncm]').value.trim(), cest: tr.querySelector('[name=cest]').value.trim(), cfop: tr.querySelector('[name=cfop]').value, cst: tr.querySelector('[name=cst]').value.trim() };
        const o = p.fiscal || {};
        if (v.ncm && !/^\d{8}$/.test(v.ncm)) erros.push(`${p.nome}: NCM tem 8 números`);
        if (v.cest && !/^\d{7}$/.test(v.cest)) erros.push(`${p.nome}: CEST tem 7 números`);
        if (v.cst && !(sim ? /^\d{3}$/ : /^\d{2}$/).test(v.cst)) erros.push(`${p.nome}: ${sim ? 'CSOSN tem 3 números' : 'CST tem 2 números'}`);
        if (v.ncm !== (o.ncm || '') || v.cest !== (o.cest || '') || v.cfop !== (o.cfop || '') || v.cst !== (o.cst || '')) mudou.push({ p, fiscal: { ...o, ncm: v.ncm || null, cest: v.cest || null, cfop: v.cfop || null, cst: v.cst || null } });
      });
      if (erros.length) { toast(erros.slice(0, 2).join('. ') + '.', 'erro'); return; }
      if (!mudou.length) { toast('Nada mudou nos produtos.'); return; }
      for (const { p, fiscal } of mudou) await alterar('produtos', p.id, { fiscal });
      toast(`${mudou.length} ${mudou.length === 1 ? 'produto salvo' : 'produtos salvos'}.`); refazer(); return;
    }
    if (d === 'fiscal-auto') { await salvarConfig({ fiscal: { ...fiscalCfg(), auto: !!f.auto.checked } }); toast('Opção salva.'); refazer(); }
  } catch (e) { toast(e.message || 'Não foi possível salvar.', 'erro'); }
}

// ---------------------------------------------------------------- cliques
export async function fiscalClique(acao, el) {
  const form = el.closest('form');
  try {
    if (acao === 'nf-desconectar') {
      if (!(await confirma('Desconectar o emissor? As notas que já saíram continuam valendo. As novas só saem depois de conectar de novo.', 'Desconectar', true))) return;
      await chamarNota('desconectar'); await statusNota(); toast('Emissor desconectado.'); refazer();
    } else if (acao === 'nf-status') { await statusNota(); refazer(); }
    else if (acao === 'nf-sugestao') {
      const a = el.dataset.area; const s = SUGESTAO_SERVICO[a]; if (!s || !form) return;
      form.querySelector(`[name="ctn_${a}"]`).value = s.ctn; form.querySelector(`[name="lc_${a}"]`).value = s.lc116;
      toast('Sugestão preenchida. Confira e clique em Salvar serviços.');
    } else if (acao === 'nf-falta') { el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true')); recontar(form); }
    else if (acao === 'nf-sugerir') {
      const sim = simples(); let n = 0;
      form.querySelectorAll('tr[data-prod]').forEach((tr) => {
        const p = S.D.produtos.find((x) => x.id === tr.dataset.prod);
        if (!p || !/racao|petisco|bifinho/.test(normal(`${p.nome} ${p.categoria || ''}`))) return;
        const vazio = (k) => !tr.querySelector(`[name=${k}]`).value.trim();
        let mudou = false;
        if (vazio('ncm')) { tr.querySelector('[name=ncm]').value = SUGESTAO_PROD.ncm; mudou = true; }
        if (vazio('cest')) { tr.querySelector('[name=cest]').value = SUGESTAO_PROD.cest; mudou = true; }
        if (!tr.querySelector('[name=cfop]').value) { tr.querySelector('[name=cfop]').value = SUGESTAO_PROD.cfop; mudou = true; }
        if (vazio('cst')) { tr.querySelector('[name=cst]').value = sim ? '500' : '60'; mudou = true; }
        if (mudou) n++;
      });
      recontar(form);
      toast(n ? `Preenchi ${n} ${n === 1 ? 'produto' : 'produtos'} que estavam vazios. Confira e clique em Salvar produtos.` : 'Nenhum produto de ração ou petisco encontrado.');
    } else if (acao === 'nf-xml') await baixarXml(el.closest('.nf-contador'));
    else if (acao === 'nf-planilha') await baixarPlanilha(el.closest('.nf-contador'));
  } catch (e) { toast(e.message || 'Não foi possível concluir.', 'erro'); }
}

// XML dos cupons: pagina enquanto o servidor disser que tem mais
async function baixarXml(form) {
  const mes = form.querySelector('[name=mes]').value; if (!/^\d{4}-\d{2}$/.test(mes)) { toast('Escolha o mês.', 'erro'); return; }
  const arquivos = []; let pag = 0, mais = true;
  while (mais && pag < 200) { const r = await chamarNota('xmls', { mes, pagina: pag }); for (const n of r.notas || []) { if (n.xml) arquivos.push([`${n.chave}.xml`, n.xml]); if (n.xml_cancelamento) arquivos.push([`${n.chave}-cancelamento.xml`, n.xml_cancelamento]); } mais = !!r.mais; pag++; }
  if (!arquivos.length) { toast('Nenhuma nota autorizada nesse mês.'); return; }
  baixar(`quiron-xml-${mes}.zip`, zipar(arquivos)); toast(`${arquivos.length} arquivos no zip.`);
}

// planilha: uma linha por item vendido no mês
async function baixarPlanilha(form) {
  const mes = form.querySelector('[name=mes]').value; if (!/^\d{4}-\d{2}$/.test(mes)) { toast('Escolha o mês.', 'erro'); return; }
  const [a, m] = mes.split('-').map(Number); const fimMes = iso(new Date(a, m, 1)); const ini = `${mes}-01`;
  const vendas = (await buscar('vendas', (q) => q.gte('data', ini).lt('data', fimMes).order('data'))).filter((v) => v.status !== 'orcamento');
  if (!vendas.length) { toast('Sem vendas nesse mês.'); return; }
  const ids = new Set(vendas.map((v) => v.id));
  const itens = (await buscar('venda_itens')).filter((i) => ids.has(i.venda_id));
  const notas = (await rpc('quiron_notas', { p_espaco: S.espaco, p_desde: ini })) || [];
  const tutorDe = (v) => S.D.tutores.find((t) => t.id === v.tutor_id);
  const cabecalho = ['Data', 'Venda', 'Tutor', 'CPF', 'Item', 'Tipo', 'Qtd', 'Valor (R$)', 'Desconto (R$)', 'NCM', 'CFOP', 'CST / CSOSN', 'Código do serviço (LC 116)', 'Código de tributação nacional', 'Nº da nota', 'Situação'];
  const dec = (x) => (Math.round(Number(x || 0) * 100) / 100).toFixed(2).replace('.', ',');
  const linhas = [];
  const porVenda = new Map(); itens.forEach((i) => { if (!porVenda.has(i.venda_id)) porVenda.set(i.venda_id, []); porVenda.get(i.venda_id).push(i); });
  for (const v of vendas) {
    const its = porVenda.get(v.id) || []; const sub = Number(v.subtotal) || 0; const t = tutorDe(v);
    const ativas = notas.filter((n) => n.venda === v.id && n.status === 'autorizada').map((n) => n.numero).filter(Boolean);
    const nums = ativas.join(' / ') || (v.nf_externa ? v.nf_externa + ' (fora)' : '');
    const sit = `${v.status === 'paga' ? 'Paga' : 'Cancelada'}${notas.some((n) => n.venda === v.id && n.status === 'cancelada') ? ', nota cancelada' : ''}`;
    for (const i of its) {
      const bruta = Number(i.qtd) * Number(i.preco_unit); const desc = sub > 0 ? Number(v.desconto || 0) * (bruta / sub) : 0;
      const p = i.tipo === 'produto' ? S.D.produtos.find((x) => x.id === i.produto_id) : null; const fi = p?.fiscal || {};
      const sv = i.tipo === 'servico' ? (fiscalCfg().servicos || {})[i.area] || {} : {};
      linhas.push([dataBR(v.data), v.id.slice(0, 8).toUpperCase(), t?.nome || 'Balcão', t?.cpf || '', i.descricao, i.tipo === 'produto' ? 'Produto' : 'Serviço', String(i.qtd).replace('.', ','), dec(bruta), dec(desc), fi.ncm || '', fi.cfop || '', fi.cst || '', sv.lc116 || '', sv.ctn || '', nums, sit]);
    }
  }
  baixar(`quiron-contador-${mes}.csv`, paraCsv(cabecalho, linhas));
  toast(`${linhas.length} linhas na planilha.`);
}

// ---------------------------------------------------------------- mudança na tela (contagem de produtos) e estado do emissor
export function fiscalMuda(el) {
  const form = el.closest('form[data-form="fiscal-produtos"]'); if (form && el.closest('tr[data-prod]')) recontar(form);
}
// depois de desenhar a aba: conta os produtos e carrega a conexão (uma vez)
export function fiscalDepois() {
  document.querySelectorAll('form[data-form="fiscal-produtos"]').forEach((f) => recontar(f));
  if (!estadoNota()) fiscalCarrega();
}
let carregando = false;
async function fiscalCarrega() {
  if (carregando) return;
  carregando = true; try { await statusNota(); } finally { carregando = false; }
  refazer();
}
