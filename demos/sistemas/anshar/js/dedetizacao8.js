// Anshar · dedetização, parte 8 (banco/46-dedetizacao8.sql): lotes do começo ao fim e vencendo, método e carro de cada produto, quem foi junto,
// serviço não realizado, cliente que não assinou, pasta para a vigilância, licença em renovação, indicadores, embalagens vazias e retornos por bairro.
import { esc, ico, brl, dataBR, horaBR, hoje, maisDias, diaDe, janela, toast, encolhe, plural, zap } from './util.js';
import { S, por, pode, carregar } from './ponte.js';
import { desenhar } from './app.js';
import { papel } from './extra.js';
import { linkCertificado } from './certificado-folha.js';
import { ramo } from './perfil.js';
import { pasta9 } from './dedetizacao9.js';
import { agrupa, br, comprovanteHTML, deposito, diasPara, faltaPasta, horas, linkConfirma, pastaHTML, txtVence } from './dedetizacao8-regras.js';

const doc = typeof document !== 'undefined';
if (doc && !document.querySelector('link[href="dedetizacao8.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="dedetizacao8.css">');
const escritorio = () => S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const cadastra = () => S.ctx.grava && escritorio();
const vende = () => S.ctx.grava && pode('vender');
const rpc = (n, a) => S.api.rpc(n, a);
const aqui = (h) => location.hash.split('?')[0] === '#/' + h;
const cab = (t, dica, dir = '') => `<header class="cab"><div><h1>${t}</h1>${dica ? `<p class="dica">${dica}</p>` : ''}</div>${dir ? `<div class="cab-dir">${dir}</div>` : ''}</header>`;
const vazio = (t) => `<p class="vazio">${t}</p>`;
const tabela = (cols, linhas) => `<div class="rola"><table class="tab d8-t"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((v, i) => `<td data-l="${cols[i]}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

// uma tela que lê do banco: entra() busca, render() mostra
function tela(rota, titulo, busca, mostra, extra = {}) {
  const st = { d: null, erro: '', q: null };
  const ler = async () => { st.erro = ''; try { st.d = await busca(st.q); } catch (e) { st.erro = e.message; st.d = null; } if (aqui(rota)) desenhar(true); };
  return { st, ler, entra({ q } = {}) { st.q = q; st.d = null; ler(); }, render({ q } = {}) { st.q = q; return st.d == null ? `${cab(titulo)}${vazio(st.erro ? esc(st.erro) : 'Carregando…')}` : mostra(st.d, q); }, ...extra };
}

// ================================================================ 1 e 2. lotes
const FILTROS = [['', 'Todos'], ['30', 'Vence em 30 dias'], ['60', 'Vence em 60 dias'], ['90', 'Vence em 90 dias']];
const ondeHTML = (l) => { const d = deposito(l); return `${d == null ? '' : `<span>Depósito: <b>${br(d)} ${esc(l.un || '')}</b></span>`}${(l.carros || []).map((c) => `<span>${esc(c.nome)}${c.pessoa ? ` (${esc(c.pessoa)})` : ''}: <b>${br(c.qtd)} ${esc(l.un || '')}</b></span>`).join('')}`; };
const lotesT = tela('dedet-lotes', 'Lotes e validade', () => rpc('dedet8_lotes', { p_espaco: S.espaco }), (d, q) => {
  const f = q?.get('f') || '', h = hoje();
  const l = f ? d.filter((x) => x.ativo && x.validade && diasPara(x.validade, h) <= Number(f) && (x.saldo == null || x.saldo > 0)) : d;
  return `${cab('Lotes e validade', 'De quem veio, quando chegou, onde está agora, em quais clientes foi usado e quanto sobrou. Lote vencido não pode ser aplicado.', '<a class="bt" href="#/dedet-produtos">Cadastrar lote</a>')}
  <nav class="d8-abas" aria-label="Filtrar lotes">${FILTROS.map(([k, n]) => `<a href="#/dedet-lotes${k ? `?f=${k}` : ''}" ${k === f ? 'aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
  ${l.length ? `<div class="d8-lista">${l.map((x) => { const dias = diasPara(x.validade, h), usado = x.usos.filter((u) => u.etapa === 'concluido').reduce((s, u) => s + Number(u.uso || 0), 0);
    return `<section class="d8-card ${dias != null && dias < 0 ? 'venc' : dias != null && dias <= 30 ? 'perto' : ''}"><header><h2>${esc(x.produto)} <small>lote ${esc(x.lote)}</small></h2><p class="d8-val">${x.validade ? `${dataBR(x.validade)}, ${txtVence(dias)}` : 'Sem validade anotada'}</p></header>
    <p class="d8-nums"><span>Entrou <b>${x.qtd == null ? '?' : br(x.qtd)} ${esc(x.un || '')}</b> em ${dataBR(x.entrada)}${x.fornecedor ? `, de ${esc(x.fornecedor)}` : ''}${x.nota ? `, nota ${esc(x.nota)}` : ''}</span><span>Aplicado <b>${br(usado)} ${esc(x.un || '')}</b></span><span>Sobrou <b>${x.saldo == null ? '?' : br(x.saldo)} ${esc(x.un || '')}</b></span>${x.qtd != null && x.saldo != null && Math.abs(x.qtd - x.saldo - usado) >= 0.001 ? `<span>${x.qtd - x.saldo - usado > 0 ? 'Saiu por acerto ou descarte' : 'Entrou por acerto'} <b>${br(Math.abs(x.qtd - x.saldo - usado))} ${esc(x.un || '')}</b></span>` : ''}</p>
    <p class="d8-onde">${ondeHTML(x) || '<span>Sem quantidade controlada</span>'}</p>
    ${x.usos.length ? `<details><summary>${plural(x.usos.length, 'aplicação com este lote', 'aplicações com este lote')}</summary>${tabela(['Data', 'Cliente', 'Aplicação', 'Quanto', 'Aplicador'], x.usos.map((u) => [dataBR(u.quando), esc(u.cliente || ''), `<a href="#/pedido/${esc(u.pedido_id)}">${esc(u.numero)}</a>${u.etapa === 'concluido' ? '' : ' <small>ainda não concluída</small>'}`, u.uso == null ? '' : `${br(u.uso)} ${esc(x.un || '')}`, esc(u.aplicador || '')]))}</details>` : '<p class="dica">Ainda não foi usado.</p>'}
    ${cadastra() ? `<button class="link" data-a="d8lote" data-id="${esc(x.id)}">${x.fornecedor ? 'Mudar fornecedor e entrada' : 'Anotar fornecedor e entrada'}</button>` : ''}</section>`; }).join('')}</div>`
    : vazio(f ? 'Nenhum lote vence nesse prazo.' : 'Nenhum lote cadastrado. Cadastre em Produtos e lotes para acompanhar do recebimento até o cliente.')}`;
}, { acoes: { d8lote(b) {
  const l = lotesT.st.d.find((x) => x.id === b.dataset.id);
  janela({ titulo: `Entrada do lote ${l.lote}`, corpo: `<label>Fornecedor<input name="fornecedor" maxlength="80" value="${esc(l.fornecedor || '')}"></label><div class="dois"><label>Chegou em<input type="date" name="entrada" value="${esc(l.entrada || '')}"></label><label>Número da nota<input name="nota" maxlength="40" value="${esc(l.nota || '')}"></label></div>`,
    async envia(d) { await rpc('dedet8_lote_info', { p_espaco: S.espaco, p: { ...d, lote_id: l.id } }); toast('Entrada do lote salva'); await lotesT.ler(); } });
} } });

// ---------------------------------------------------------------- aviso no início
const HOJE = { chave: '', venc: null, minhas: null };
function lerHoje(forca) {
  const k = `${S.espaco}:${S.ctx.eu}:${hoje()}`; if (!forca && HOJE.chave === k) return; HOJE.chave = k;
  Promise.all([rpc('dedet8_vencendo', { p_espaco: S.espaco, p_dias: 30 }).catch(() => []), rpc('dedet8_minhas', { p_espaco: S.espaco }).catch(() => [])])
    .then(([v, m]) => { HOJE.venc = v || []; HOJE.minhas = m || []; if (aqui('hoje') && (HOJE.venc.length || HOJE.minhas.length)) desenhar(true); });
}
const EPI = { luva: 'Luvas', mascara: 'Máscara', oculos: 'Óculos', macacao: 'Macacão', bota: 'Botas', kit: 'Kit de emergência' };
const caixasEpi = (pede) => `<fieldset class="d8-caixas"><legend>Estou com</legend>${Object.entries(EPI).map(([k, n]) => `<label class="caixinha"><input type="checkbox" name="${k}"><span>${n}${pede.includes(k) ? ' <small>pedido pelo produto</small>' : ''}</span></label>`).join('')}</fieldset>`;
function confirmaEpi(pedido, pede, depois) {
  janela({ titulo: 'Confirmar o meu EPI', botao: 'Confirmar', corpo: caixasEpi(pede), async envia(d) { await rpc('dedet8_meu_epi', { p_pedido: pedido, p_itens: Object.keys(EPI).filter((k) => d[k]) }); toast('EPI confirmado'); await depois(); } });
}
export function hoje8() {
  if (ramo() !== 'dedetizacao') return ''; lerHoje();
  const v = HOJE.venc || [], m = HOJE.minhas || [], h = hoje(), venc = v.filter((x) => x.validade < h).length;
  return `${m.map((x) => `<section class="d8-aviso-h" role="status"><p><b>Você está na aplicação ${esc(x.numero)}</b>, ${esc(x.cliente || '')}, com ${esc(x.com || 'a equipe')}. Confirme o seu EPI.</p><button class="bt bt-pri" data-d8="epiHoje" data-id="${esc(x.pedido)}">Confirmar o meu EPI</button></section>`).join('')}
  ${v.length ? `<section class="d8-aviso-h" role="status"><p><b>${venc ? plural(venc, 'lote vencido', 'lotes vencidos') : ''}${venc && v.length > venc ? ' e ' : ''}${v.length > venc ? `${plural(v.length - venc, 'lote vence', 'lotes vencem')} em até 30 dias` : ''}</b></p><ul>${v.slice(0, 4).map((x) => `<li>${esc(x.produto)}, lote ${esc(x.lote)}: ${txtVence(x.dias)}${(x.carros || []).length ? `, no ${esc(x.carros.map((c) => c.nome).join(' e '))}` : ''}</li>`).join('')}</ul>${escritorio() ? '<a class="bt" href="#/dedet-lotes?f=30">Ver os lotes</a>' : ''}</section>` : ''}`;
}

// ================================================================ na visita: método e carro de cada produto, quem foi junto, não realizado, sem assinatura
const VIS = new Map();
function visita(id, marca) {
  const k = `${id}|${marca}`; if (VIS.has(k)) return VIS.get(k);
  const velho = [...VIS.keys()].find((x) => x.startsWith(id + '|')), antes = velho ? VIS.get(velho) : undefined; if (velho) VIS.delete(velho);
  VIS.set(k, antes); rpc('dedet8_visita', { p_pedido: id }).then((r) => { VIS.set(k, r); pinta(id); }).catch((e) => { VIS.set(k, { erro: e.message }); });
  return antes;
}
const relê = async (id) => { const r = await rpc('dedet8_visita', { p_pedido: id }); for (const k of VIS.keys()) if (k.startsWith(id + '|')) VIS.set(k, r); pinta(id); };
const METODOS = ['Gel inseticida', 'Pulverização', 'Polvilhamento', 'Iscas e porta-iscas', 'Armadilhas e placas adesivas', 'Termonebulização', 'Atomização', 'Injeção em madeira', 'Barreira química no solo'];
function miolo(id) {
  const P = por('pedidos', id), k = [...VIS.keys()].find((x) => x.startsWith(id + '|')), d = k ? VIS.get(k) : null;
  if (!P || !d || d.erro) return '';
  const aberta = ['fila', 'fazendo', 'pronto'].includes(P.etapa), mexe = S.ctx.grava && pode('mover') && P.etapa !== 'cancelado', out = [];
  const prods = [...new Map((d.produtos || []).map((p) => [p.produto_id, p])).values()];
  if (prods.length) out.push(`<h3 class="dd-sub">Método e de onde saiu cada produto</h3><ul class="d8-prods">${prods.map((p) => { const u = d.usos.find((x) => x.produto_id === p.produto_id) || {}, padrao = d.carros.find((c) => c.do_aplicador);
    return `<li data-d8p="${esc(p.produto_id)}" data-ped="${esc(id)}"><span><b>${esc(p.nome)}</b><small>${esc([p.lote && `lote ${p.lote}`, p.qtd].filter(Boolean).join(', '))}</small></span>${mexe ? `<label>Método<select data-d8m><option value="">Escolher</option>${[...new Set([...METODOS, ...(u.metodo ? [u.metodo] : [])])].map((m) => `<option ${m === u.metodo ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label><label>Saiu de<select data-d8l ${P.etapa === 'concluido' ? 'disabled' : ''}><option value="">${padrao ? `${esc(padrao.nome)} (carro do aplicador)` : 'Carro do aplicador, se houver'}</option><option value="deposito" ${u.local === 'deposito' ? 'selected' : ''}>Depósito</option>${d.carros.filter((c) => !c.do_aplicador).map((c) => `<option value="${esc(c.id)}" ${u.local === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>` : `<span>${esc([u.metodo, u.local_nome].filter(Boolean).join(' · '))}</span>`}</li>`; }).join('')}</ul>${mexe && P.etapa !== 'concluido' ? '<p class="dica">Salva sozinho. O material sai do carro escolhido quando a aplicação é concluída.</p>' : ''}`);
  const livres = d.pessoas.filter((p) => !d.equipe.some((e) => e.pessoa === p.id));
  if (d.equipe.length || (mexe && livres.length)) out.push(`<h3 class="dd-sub">Quem foi junto</h3>${d.equipe.length ? `<ul class="curta">${d.equipe.map((e) => `<li><span>${esc(e.nome)}<small>${e.confirmado_em ? `EPI confirmado às ${horaBR(e.confirmado_em)}: ${esc(e.epi.map((x) => EPI[x]).join(', ').toLowerCase())}` : 'ainda não confirmou o EPI'}</small></span>${e.pessoa === S.ctx.eu && !e.confirmado_em ? `<button type="button" class="bt bt-mini" data-d8="epi" data-id="${esc(id)}">Confirmar o meu EPI</button>` : mexe ? `<button type="button" class="link" data-d8="sai" data-id="${esc(id)}" data-p="${esc(e.pessoa)}">Tirar</button>` : ''}</li>`).join('')}</ul>` : ''}${mexe && livres.length ? `<label class="d8-add">Pôr mais uma pessoa<select data-d8e="${esc(id)}"><option value="">Escolher</option>${livres.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></label><p class="dica">Cada pessoa confirma o próprio EPI no início do próprio celular.</p>` : ''}`);
  const a = d.ausencia;
  if (a) out.push(`<h3 class="dd-sub">Sem assinatura do cliente</h3><div class="d8-aus"><img src="${esc(a.foto)}" alt="Foto do local"><p>${esc(a.motivo)}<small>Anotado por ${esc(a.por || 'Equipe')} em ${dataBR(a.em)} às ${horaBR(a.em)}</small></p></div><p class="${a.respondido_em ? (a.confirmou ? 'ok' : 'tarde') : ''}">${a.respondido_em ? `${a.confirmou ? 'Cliente confirmou o serviço' : 'Cliente disse que há um problema'}: ${esc(a.respondeu)}, ${dataBR(a.respondido_em)}.${a.obs ? ` ${esc(a.obs)}` : ''}` : 'Esperando o cliente responder pelo link.'}</p>${a.respondido_em ? '' : `<div class="pilha"><button type="button" class="bt bt-pri" data-d8="zapConf" data-id="${esc(id)}">${ico('zap')}Mandar o link ao cliente</button><button type="button" class="link" data-d8="copiaConf" data-id="${esc(id)}">Copiar o link</button></div>`}`);
  const bts = [];
  if (mexe && aberta && !a) bts.push(`<button type="button" class="bt" data-d8="naoFeito" data-id="${esc(id)}">Serviço não realizado</button>`);
  if (mexe && !a && !d.assinado && P.etapa !== 'orcamento') bts.push(`<button type="button" class="bt" data-d8="semAss" data-id="${esc(id)}">Cliente não assinou</button>`);
  if (d.comprovante) bts.push(`<button type="button" class="bt" data-d8="comprovante" data-id="${esc(id)}">${ico('imprimir')}Comprovante de serviço realizado</button>`);
  if (bts.length) out.push(`<div class="pilha">${bts.join('')}</div>${d.comprovante ? '<p class="dica">A licença está vencida e em renovação: o certificado continua travado. O comprovante não substitui o certificado.</p>' : ''}`);
  return out.join('');
}
function pinta(id) { if (doc) document.querySelectorAll(`[data-d8vis="${CSS.escape(id)}"]`).forEach((el) => { el.innerHTML = miolo(id); }); }
export function bloco8(P, a) {
  if (!P?.id) return ''; visita(P.id, `${JSON.stringify((a?.produtos || []).map((x) => [x.produto_id, x.lote_id, x.qtd]))}|${P.etapa}`);
  return `<div class="d8-vis" data-d8vis="${esc(P.id)}">${miolo(P.id)}</div>`;
}
const dadosVis = (id) => VIS.get([...VIS.keys()].find((x) => x.startsWith(id + '|')));

const MOTIVOS = [['cliente_ausente', 'Cliente não estava'], ['sem_acesso', 'Sem acesso ao local'], ['sem_seguranca', 'Chuva ou falta de segurança'], ['falta_peca', 'Faltou produto ou material'], ['sem_tempo', 'Não deu tempo'], ['outro', 'Outro motivo']];
const foto = async (f, lado = 1000) => { const a = f.querySelector('input[type=file]')?.files?.[0]; if (!a) throw new Error('Tire ou escolha uma foto.'); return encolhe(a, lado, 290000); };
const campoFoto = '<label>Foto do local<input type="file" accept="image/*" capture="environment" name="arq" required></label>';
const recarrega = async (id) => { await carregar('pedidos').catch(() => {}); await relê(id).catch(() => {}); desenhar(true); };
function naoFeito(id) {
  const P = por('pedidos', id), am = `${maisDias(hoje(), 1)}`;
  janela({ titulo: 'Serviço não realizado', botao: 'Registrar e remarcar', corpo: `<label>O que aconteceu<select name="motivo" required><option value="">Escolher</option>${MOTIVOS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label>Detalhe <small>obrigatório em "outro motivo"</small><input name="texto" maxlength="300"></label>${campoFoto}
    <div class="dois"><label>Novo dia<input type="date" name="dia" min="${hoje()}" value="${am}"></label><label>Hora<input type="time" name="hora" value="${P?.agendado ? horaBR(P.agendado) : '08:00'}"></label></div><p class="dica">Não conta como aplicação: não gera comissão nem tira produto do estoque. O escritório recebe o aviso. Sem dia marcado, deixe o campo vazio.</p>`,
    async envia(d, f) {
      const img = await foto(f), mini = await encolhe(f.querySelector('input[type=file]').files[0], 200, 40000, true);
      const q = d.dia ? new Date(`${d.dia}T${d.hora || '08:00'}:00`) : null;
      await rpc('nao_concluiu', { p_pedido: id, p: { motivo: d.motivo, texto: d.texto, ...(q ? { nova_data: q.toISOString() } : {}) } });
      await rpc('anexar', { p_pedido: id, p_foto: img, p_mini: mini, p_legenda: `Não realizado: ${MOTIVOS.find(([k]) => k === d.motivo)[1]}` }).catch((e) => toast(`Registrado, mas a foto não entrou: ${e.message}`, 'erro'));
      toast(q ? `Registrado. Volta marcada para ${dataBR(d.dia)}` : 'Registrado. O escritório recebeu o aviso'); await recarrega(id);
    } });
}
function semAss(id) {
  janela({ titulo: 'Cliente não assinou', botao: 'Salvar sem assinatura', corpo: `<label>Por que não assinou<input name="motivo" required minlength="3" maxlength="300" placeholder="Ex.: deixou a chave na portaria e saiu"></label>${campoFoto}<p class="dica">Depois dá para mandar um link para o cliente confirmar o serviço.</p>`,
    async envia(d, f) { await rpc('dedet8_ausente', { p_pedido: id, p: { motivo: d.motivo, foto: await foto(f) } }); toast('Salvo. Agora mande o link para o cliente'); await relê(id); } });
}
const linkDaVisita = (id) => (S.demo ? '(o link aparece aqui)' : linkConfirma(dadosVis(id).ausencia.token, location.href));
const AC = {
  epiHoje: (b) => confirmaEpi(b.dataset.id, HOJE.minhas.find((x) => x.pedido === b.dataset.id)?.pede || [], async () => { HOJE.minhas = HOJE.minhas.filter((x) => x.pedido !== b.dataset.id); desenhar(true); }),
  epi: (b) => confirmaEpi(b.dataset.id, dadosVis(b.dataset.id)?.pede || [], () => relê(b.dataset.id)),
  async sai(b) { const id = b.dataset.id; await rpc('dedet8_aplic', { p_pedido: id, p: { equipe: dadosVis(id).equipe.map((e) => e.pessoa).filter((p) => p !== b.dataset.p) } }); await relê(id); },
  naoFeito: (b) => naoFeito(b.dataset.id), semAss: (b) => semAss(b.dataset.id),
  zapConf(b) { const id = b.dataset.id, c = por('clientes', por('pedidos', id)?.cliente_id); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.'); zap(c.telefone, `Olá, ${c.nome.split(' ')[0]}. Aqui é da ${S.cfg.nome}. Fizemos o serviço e não deu para pegar a sua assinatura. Confirme por este link: ${linkDaVisita(id)}`); },
  async copiaConf(b) { await navigator.clipboard.writeText(linkDaVisita(b.dataset.id)); toast('Link copiado'); },
  async comprovante(b) { papel(comprovanteHTML(await rpc('dedet8_comprovante', { p_pedido: b.dataset.id }))); },
};
if (doc) {
  document.addEventListener('click', async (e) => { const b = e.target.closest?.('[data-d8]'); if (!b || !AC[b.dataset.d8]) return; e.preventDefault(); try { await AC[b.dataset.d8](b); } catch (x) { toast(x.message, 'erro'); } });
  document.addEventListener('change', async (e) => {
    const t = e.target, li = t.closest?.('[data-d8p]'), eq = t.closest?.('[data-d8e]');
    try {
      if (li) { await rpc('dedet8_aplic', { p_pedido: li.dataset.ped, p: { produtos: [{ produto_id: li.dataset.d8p, metodo: li.querySelector('[data-d8m]').value, local: li.querySelector('[data-d8l]').value }] } }); toast('Salvo'); await relê(li.dataset.ped); }
      else if (eq && eq.value) { const id = eq.dataset.d8e; await rpc('dedet8_aplic', { p_pedido: id, p: { equipe: [...dadosVis(id).equipe.map((x) => x.pessoa), eq.value] } }); await relê(id); }
    } catch (x) { toast(x.message, 'erro'); }
  });
}

// ================================================================ 4. pasta para a vigilância
const PA = { cli: '', local: '', ini: maisDias(hoje(), -365), fim: hoje(), locais: [], d: null };
const linkCert = (t) => (S.demo ? new URL(`certificado.html?c=${t}`, location.href).href : linkCertificado(t, location.href));
const pasta = {
  entra({ q } = {}) { PA.d = null; if (q?.get('c')) PA.cli = q.get('c'); },
  render() {
    const T = 'Pasta para a vigilância';
    if (!escritorio()) return `${cab(T)}${vazio('A pasta é montada pelo escritório.')}`;
    const cl = (S.D.clientes || []).filter((c) => c.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome));
    if (!cl.length) return `${cab(T)}${vazio('Cadastre um cliente e conclua uma aplicação para montar a pasta.')}`;
    const falta = PA.d ? faltaPasta(PA.d, hoje()) : [];
    return `${cab(T, 'Um documento só, para imprimir ou salvar em PDF: licença, responsável técnico, certificados, produtos e lotes, pragas, mapa de iscas, FISPQ e bula.')}
    <form class="d8-filtro" data-d8pasta><label>Cliente<select name="cli" required><option value="">Escolher</option>${cl.map((c) => `<option value="${esc(c.id)}" ${c.id === PA.cli ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
    ${PA.locais.length ? `<label>Unidade<select name="local"><option value="">Todas</option>${PA.locais.map((l) => `<option value="${esc(l.id)}" ${l.id === PA.local ? 'selected' : ''}>${esc(l.nome)}</option>`).join('')}</select></label>` : ''}
    <label>De<input type="date" name="ini" value="${PA.ini}" required></label><label>Até<input type="date" name="fim" value="${PA.fim}" required></label><button type="button" class="bt bt-pri" data-a="d8pasta">Montar a pasta</button></form>
    ${PA.d ? `${falta.length ? `<div class="d8-aviso-h" role="alert"><p><b>Antes de entregar, falta:</b></p><ul>${falta.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}<div class="pilha"><button type="button" class="bt bt-pri" data-a="d8imprime">${ico('imprimir')}Imprimir ou salvar em PDF</button></div>${pastaHTML(PA.d, linkCert)}` : ''}`;
  },
  depois(t) {
    t.querySelector('[data-d8pasta] [name=cli]')?.addEventListener('change', async (e) => { PA.cli = e.target.value; PA.local = ''; PA.d = null; PA.locais = PA.cli ? (await S.api.listar('locais', { eq: { cliente_id: PA.cli } }).catch(() => [])).filter((l) => l.ativo !== false) : []; desenhar(true); });
  },
  acoes: {
    async d8pasta() { const f = document.querySelector('[data-d8pasta]'); if (!f.reportValidity()) return; const d = Object.fromEntries(new FormData(f)); Object.assign(PA, { cli: d.cli, local: d.local || '', ini: d.ini, fim: d.fim }); PA.d = await rpc('dedet8_pasta', { p_espaco: S.espaco, p: { cliente_id: d.cli, local_id: d.local || null, ini: d.ini, fim: d.fim } }); if (PA.d?.empresa) Object.assign(PA.d.empresa, { licenca_ambiental: S.cfg.licenca_ambiental, licenca_ambiental_validade: S.cfg.licenca_ambiental_validade }); PA.d.extra9 = await pasta9({ cliente_id: d.cli, local_id: d.local || null, ini: d.ini, fim: d.fim }).catch(() => ''); desenhar(true); },
    d8imprime() { papel(pastaHTML(PA.d, linkCert)); },
  },
};

// ================================================================ 9. indicadores
const IN = { ini: maisDias(hoje(), -90), fim: hoje() };
const indT = tela('dedet-indicadores', 'Indicadores da equipe', () => rpc('dedet8_indicadores', { p_espaco: S.espaco, p_ini: IN.ini, p_fim: IN.fim }), (d) => `${cab('Indicadores da equipe', 'Aplicações concluídas no período, por aplicador. Retorno sem cobrar conta para quem fez o serviço original.')}
  <form class="d8-filtro" data-d8ind><label>De<input type="date" name="ini" value="${IN.ini}" required></label><label>Até<input type="date" name="fim" value="${IN.fim}" required></label><button type="button" class="bt" data-a="d8ind">Ver o período</button></form>
  ${d.pessoas.length ? `<div class="d8-lista">${d.pessoas.map((p) => `<section class="d8-card"><h2>${esc(p.nome)}</h2><dl class="d8-kpi"><div><dt>Aplicações</dt><dd>${p.aplicacoes}</dd></div><div><dt>Tempo em serviço</dt><dd>${p.minutos ? horas(p.minutos) : 'sem hora anotada'}${p.com_tempo ? `<small>média ${horas(p.minutos / p.com_tempo)} em ${p.com_tempo}</small>` : ''}</dd></div>
    ${d.ve_custo ? `<div><dt>Produto por aplicação</dt><dd>${p.aplicacoes ? brl(p.custo / p.aplicacoes) : brl(0)}<small>total ${brl(p.custo)}</small></dd></div>` : ''}<div><dt>Retornos sem cobrar</dt><dd>${p.retornos}${d.ve_custo && p.retornos ? `<small>custaram ${brl(p.custo_retornos)}</small>` : ''}</dd></div><div><dt>Reclamações</dt><dd>${p.reclamacoes}</dd></div></dl>
    <p class="dica">Produto usado: ${p.produtos ? p.produtos.map((x) => `${esc(x.nome)} ${br(x.qtd)} ${esc(x.un || '')}`).join(' · ') : 'nada anotado'}</p></section>`).join('')}</div>${d.ve_custo ? '<p class="dica">Custo pelo valor de compra do produto no estoque, mais o km nos retornos. Produto sem item de estoque entra como zero.</p>' : ''}` : vazio('Nenhuma aplicação concluída no período.')}
  <h2>Reclamações por lote</h2>${d.lotes.length ? tabela(['Produto', 'Lote', 'Reclamações'], d.lotes.map((l) => [esc(l.produto), esc(l.lote), l.reclamacoes])) : vazio('Nenhuma reclamação ligada a lote no período.')}`,
  { acoes: { d8ind() { const f = document.querySelector('[data-d8ind]'); if (!f.reportValidity()) return; Object.assign(IN, Object.fromEntries(new FormData(f))); indT.st.d = null; desenhar(true); indT.ler(); } } });

// ================================================================ 10. embalagens vazias
const vazT = tela('dedet-vazias', 'Embalagens vazias', () => rpc('dedet8_vazias', { p_espaco: S.espaco }), (d) => {
  const pend = d.filter((x) => !x.devolvida_em);
  return `${cab('Embalagens vazias', 'Registre cada embalagem que esvaziou, se passou pela tríplice lavagem, onde está guardada e, na devolução, o comprovante.', S.ctx.grava && pode('mover') ? `<button class="bt bt-pri" data-a="d8vazia">${ico('mais')}Registrar vazias</button>` : '')}
  ${d.length ? `<p><b>${plural(pend.reduce((s, x) => s + x.qtd, 0), 'embalagem esperando', 'embalagens esperando')} devolução.</b></p>${tabela(['Produto', 'Qtd', 'Tríplice lavagem', 'Onde está', 'Registro', 'Devolução'], d.map((x) => [`${esc(x.produto)}${x.lote ? `<small>lote ${esc(x.lote)}</small>` : ''}`, x.qtd, x.lavada ? 'Sim' : `<span class="tarde">Não</span>${!x.devolvida_em && S.ctx.grava ? ` <button class="link" data-a="d8lavou" data-id="${x.id}">Lavei</button>` : ''}`, x.devolvida_em ? '' : esc(x.onde || 'não anotado'), `${dataBR(x.quando)}<small>${esc(x.por || '')}</small>`,
    x.devolvida_em ? `${dataBR(x.devolvida_em)}<small>${esc(x.devolvida_onde || '')}</small>${x.tem_comprovante && escritorio() ? `<button class="link" data-a="d8comp" data-id="${x.id}">Ver comprovante</button>` : ''}` : cadastra() ? `<button class="bt bt-mini" data-a="d8devolve" data-id="${x.id}">Registrar devolução</button>` : 'Pendente']))}` : vazio('Nenhuma embalagem registrada. Quando um frasco esvaziar, toque em "Registrar vazias".')}`;
}, { acoes: {
  async d8vazia() {
    const pn = (await rpc('dedet_painel', { p_espaco: S.espaco })) || {}, prods = pn.produtos || [], lotes = pn.lotes || [];
    if (!prods.length) throw new Error('Cadastre os produtos primeiro, em Produtos e lotes.');
    janela({ titulo: 'Registrar embalagens vazias', corpo: `<label>Produto<select name="produto_id" required><option value="">Escolher</option>${prods.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></label><label>Lote<select name="lote_id"><option value="">Não sei</option>${lotes.map((l) => `<option value="${esc(l.id)}" data-pr="${esc(l.produto_id)}">${esc(l.lote)}</option>`).join('')}</select></label><label>Quantas<input name="qtd" inputmode="numeric" required value="1"></label><label class="caixinha"><input type="checkbox" name="lavada"><span>Fiz a tríplice lavagem</span></label><label>Onde estão guardadas<input name="onde" maxlength="80" placeholder="Ex.: caixa de vazias do depósito"></label>`,
      aoAbrir: (j) => { const s = j.querySelector('[name=lote_id]'), todas = [...s.options].slice(1); todas.forEach((o) => o.remove()); j.querySelector('[name=produto_id]').onchange = (e) => { [...s.options].slice(1).forEach((o) => o.remove()); s.append(...todas.filter((o) => o.dataset.pr === e.target.value)); }; },
      async envia(d) { await rpc('dedet8_vazia', { p_espaco: S.espaco, p: { ...d, lavada: !!d.lavada } }); toast('Embalagens registradas'); await vazT.ler(); } });
  },
  async d8lavou(b) { await rpc('dedet8_vazia', { p_espaco: S.espaco, p: { id: b.dataset.id, lavada: true } }); toast('Lavagem anotada'); await vazT.ler(); },
  d8devolve(b) {
    janela({ titulo: 'Devolução das embalagens', botao: 'Registrar devolução', corpo: `<label>Dia<input type="date" name="devolvida_em" required max="${hoje()}" value="${hoje()}"></label><label>Onde entregou<input name="devolvida_onde" maxlength="120" required placeholder="Ex.: central de recebimento, fornecedor"></label><label>Comprovante (PDF ou foto)<input type="file" accept="application/pdf,image/*" required></label>`,
      async envia(d, f) { await rpc('dedet8_vazia', { p_espaco: S.espaco, p: { id: b.dataset.id, devolvida_em: d.devolvida_em, devolvida_onde: d.devolvida_onde, comprovante: await arquivo(f.querySelector('input[type=file]').files[0]) } }); toast('Devolução registrada'); await vazT.ler(); } });
  },
  async d8comp(b) { abre(await rpc('dedet8_vazia_arquivo', { p_id: b.dataset.id }), 'comprovante'); },
} });
async function arquivo(a) {
  if (!a) throw new Error('Escolha o arquivo.');
  if (a.type.startsWith('image/')) return encolhe(a, 1600, 900000);
  if (a.type !== 'application/pdf' || a.size > 3e6) throw new Error('Mande um PDF de até 3 MB ou uma foto.');
  return new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => erro(new Error('Não deu para ler o arquivo.')); r.readAsDataURL(a); });
}
function abre(url, nome) {
  if (!url) throw new Error('Arquivo não encontrado.');
  const [c, b64] = url.split(','), tipo = c.slice(5, c.indexOf(';')), bin = atob(b64), u8 = Uint8Array.from(bin, (x) => x.charCodeAt(0)), u = URL.createObjectURL(new Blob([u8], { type: tipo }));
  if (!window.open(u, '_blank')) { const a = document.createElement('a'); a.href = u; a.download = `${nome}.${tipo === 'application/pdf' ? 'pdf' : tipo.split('/')[1]}`; document.body.append(a); a.click(); a.remove(); }
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}

// ================================================================ 7. licença em renovação
const licT = tela('dedet-licenca', 'Licença e protocolo', () => rpc('dedet8_protocolo_ver', { p_espaco: S.espaco }), (d) => {
  const venceu = !d.licenca_validade || d.licenca_validade < hoje(), ges = S.ctx.grava && pode('gestao');
  return `${cab('Licença e protocolo', 'Com a licença vencida, o certificado continua travado. Com o protocolo de renovação anotado aqui, cada serviço feito pode ter um comprovante, que diz claramente que não substitui o certificado.')}
  <section class="d8-card ${venceu ? 'venc' : ''}"><h2>Licença sanitária</h2><p>${d.licenca_validade ? `Válida até ${dataBR(d.licenca_validade)}${venceu ? ', vencida' : ''}` : 'Sem validade cadastrada'}. <a href="#/ajustes?aba=empresa">Mudar nos dados da empresa</a></p>
  <h2>Protocolo de renovação</h2>${d.numero ? `<p><b>${esc(d.numero)}</b>, de ${dataBR(d.data)}</p>` : '<p class="dica">Nenhum protocolo anotado.</p>'}<div class="pilha">${ges ? `<button class="bt bt-pri" data-a="d8prot">${d.numero ? 'Mudar o protocolo' : 'Anotar o protocolo'}</button>` : ''}${d.arquivo ? '<button class="bt" data-a="d8protVer">Ver o documento</button>' : ''}${ges && d.numero ? '<button class="link" data-a="d8protTira">Tirar (a licença nova saiu)</button>' : ''}</div></section>
  ${d.numero && venceu ? '<p>O botão "Comprovante de serviço realizado" aparece em cada aplicação feita.</p>' : ''}`;
}, { acoes: {
  d8prot() { const d = licT.st.d; janela({ titulo: 'Protocolo de renovação', corpo: `<label>Número do protocolo<input name="numero" required maxlength="60" value="${esc(d.numero || '')}"></label><label>Data do protocolo<input type="date" name="data" required max="${hoje()}" value="${esc(d.data || '')}"></label><label>Documento do protocolo (PDF ou foto)<input type="file" accept="application/pdf,image/*"></label>`,
    async envia(v, f) { const a = f.querySelector('input[type=file]').files[0]; await rpc('dedet8_protocolo', { p_espaco: S.espaco, p: { numero: v.numero, data: v.data, arquivo: a ? await arquivo(a) : null } }); toast('Protocolo salvo'); await licT.ler(); } }); },
  d8protVer() { abre(licT.st.d.arquivo, 'protocolo'); },
  async d8protTira() { await rpc('dedet8_protocolo', { p_espaco: S.espaco, p: { tirar: true } }); toast('Protocolo tirado'); await licT.ler(); },
} });

// ================================================================ 11. retornos por bairro
const baiT = tela('dedet-bairros', 'Retornos por bairro', () => rpc('dedet8_retornos', { p_espaco: S.espaco }), (d) => {
  const g = agrupa(d.lista, d.janela ?? 7);
  return `${cab('Retornos por bairro', 'Retornos em aberto dos próximos 90 dias, juntos por bairro e data. Marque vários no mesmo dia, um depois do outro.')}
  <label class="d8-janela">Juntar datas com até <select data-d8jan ${vende() ? '' : 'disabled'}>${[...new Set([0, 3, 7, 10, 15, 30, d.janela ?? 7])].sort((a, b) => a - b).map((n) => `<option value="${n}" ${n === d.janela ? 'selected' : ''}>${plural(n, 'dia', 'dias')}</option>`).join('')}</select> de diferença</label>
  ${g.length ? `<div class="d8-lista">${g.map((x, i) => `<section class="d8-card" data-g="${i}"><h2>${esc(x.bairro)} <small>${plural(x.itens.length, 'retorno', 'retornos')}, ${x.ini === x.fim ? dataBR(x.ini) : `de ${dataBR(x.ini)} a ${dataBR(x.fim)}`}</small></h2><ul class="d8-ret">${x.itens.map((r) => `<li><label class="caixinha"><input type="checkbox" value="${esc(r.id)}" checked><span><b>${esc(r.cliente || '')}</b><small>${dataBR(r.data)} · ${esc(r.endereco || 'sem endereço')}</small></span></label></li>`).join('')}</ul>${vende() ? `<button class="bt bt-pri" data-a="d8marca" data-g="${i}">Marcar os escolhidos</button>` : ''}</section>`).join('')}</div>` : vazio('Nenhum retorno em aberto nos próximos 90 dias. Eles aparecem sozinhos depois que uma aplicação com retorno é concluída.')}`;
}, {
  depois(t) { t.querySelector('[data-d8jan]')?.addEventListener('change', async (e) => { try { await rpc('dedet8_janela', { p_espaco: S.espaco, p_dias: Number(e.target.value) }); await baiT.ler(); } catch (x) { toast(x.message, 'erro'); } }); },
  acoes: { async d8marca(b) {
    const ids = [...b.closest('section').querySelectorAll('input:checked')].map((i) => i.value); if (!ids.length) throw new Error('Escolha pelo menos um retorno.');
    const g = agrupa(baiT.st.d.lista, baiT.st.d.janela ?? 7)[Number(b.dataset.g)], pessoas = S.ctx.equipe || [];
    janela({ titulo: `Marcar ${plural(ids.length, 'retorno', 'retornos')} em ${g.bairro}`, botao: 'Marcar', corpo: `<div class="dois"><label>Dia<input type="date" name="dia" required min="${hoje()}" value="${g.ini < hoje() ? maisDias(hoje(), 1) : g.ini}"></label><label>Primeira hora<input type="time" name="hora" required value="08:00"></label></div><label>Tempo entre um e outro<select name="minutos">${[30, 60, 90, 120].map((n) => `<option value="${n}" ${n === 60 ? 'selected' : ''}>${horas(n)}</option>`).join('')}</select></label>
      <label>Aplicador<select name="responsavel"><option value="">O mesmo de cada serviço</option>${pessoas.filter((p) => p.id && p.nome).map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></label><p class="dica">Cada retorno entra na agenda com os mesmos ambientes, pragas e produtos. Garantia e preventivo entram sem valor.</p>`,
      async envia(d) { const n = await rpc('dedet8_marcar', { p_espaco: S.espaco, p: { ...d, retornos: ids } }); toast(`${plural(n, 'retorno marcado', 'retornos marcados')} na agenda`); await carregar('pedidos').catch(() => {}); await baiT.ler(); } });
  } },
});

export const rotas = {
  'dedet-lotes': ['Lotes e validade', 'itens', lotesT], 'dedet-bairros': ['Retornos por bairro', 'local', baiT], 'dedet-pasta': ['Pasta para a vigilância', 'pedidos', pasta],
  'dedet-indicadores': ['Indicadores da equipe', 'resultado', indT], 'dedet-vazias': ['Embalagens vazias', 'itens', vazT], 'dedet-licenca': ['Licença e protocolo', 'cadeado', licT],
};
export const menu = [['dedet-lotes', 'Lotes e validade', 'itens'], ['dedet-bairros', 'Retornos por bairro', 'local'], ['dedet-pasta', 'Pasta para a vigilância', 'pedidos'], ['dedet-indicadores', 'Indicadores da equipe', 'resultado'], ['dedet-vazias', 'Embalagens vazias', 'itens'], ['dedet-licenca', 'Licença e protocolo', 'cadeado']];
export const financeiro = { rotas: {}, menu: [] }, estoque = { rotas: {}, menu: [] }, admin = { rotas: {}, menu: [] };

// ================================================================ demonstração (só no ramo dedetização)
function fotoDemo() {
  if (!doc) return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const c = document.createElement('canvas'); c.width = 320; c.height = 240; const x = c.getContext('2d');
  x.fillStyle = '#c9ced8'; x.fillRect(0, 0, 320, 240); x.fillStyle = '#6b4a2f'; x.fillRect(110, 40, 100, 200); x.fillStyle = '#e8c96a'; x.fillRect(190, 140, 8, 8); x.fillStyle = '#12213d'; x.font = '16px sans-serif'; x.fillText('Portaria (exemplo)', 16, 24);
  return c.toDataURL('image/png');
}
export async function demo(api, { ESPACO, db }) {
  const sql = async (q, a = []) => (await db.query(q, a)).rows;
  if ((await sql('select ramo from ans_perfil where espaco = $1', [ESPACO]))[0]?.ramo !== 'dedetizacao') return;
  const lotes = await sql('select id, lote from ans_dedet_lotes where espaco = $1 order by criado', [ESPACO]);
  for (const [i, l] of lotes.entries()) await api.rpc('dedet8_lote_info', { p_espaco: ESPACO, p: { lote_id: l.id, fornecedor: ['Distribuidora Sanear', 'Agrolab Química'][i % 2], entrada: maisDias(hoje(), -40 - i * 9), nota: String(4210 + i) } });
  const hj = await sql("select p.id, p.responsavel from ans_pedidos p join ans_aplicacoes a on a.pedido_id = p.id where p.espaco = $1 and p.etapa in ('fila','fazendo') and jsonb_array_length(a.produtos) > 0 order by p.agendado limit 2", [ESPACO]);
  const tec = await sql("select usuario from nexo_membros where espaco = $1 and permissoes ->> 'ans_cargo' = 'tecnico' order by criado", [ESPACO]);
  for (const v of hj) {
    const outro = tec.find((t) => t.usuario !== v.responsavel), prods = await sql("select y ->> 'produto_id' id from ans_aplicacoes a, jsonb_array_elements(a.produtos) y where a.pedido_id = $1 and y ? 'produto_id'", [v.id]);
    await api.rpc('dedet8_aplic', { p_pedido: v.id, p: { produtos: prods.map((p, i) => ({ produto_id: p.id, metodo: i ? 'Pulverização' : 'Gel inseticida', local: '' })), equipe: outro ? [outro.usuario] : [] } });
  }
  const prods = await sql('select id from ans_dedet_produtos where espaco = $1 order by nome limit 2', [ESPACO]);
  if (prods[0]) await api.rpc('dedet8_vazia', { p_espaco: ESPACO, p: { produto_id: prods[0].id, qtd: '3', lavada: true, onde: 'Caixa de vazias do depósito' } });
  if (prods[1]) await api.rpc('dedet8_vazia', { p_espaco: ESPACO, p: { produto_id: prods[1].id, qtd: '1', lavada: false, onde: 'Carro do aplicador' } });
  const [s] = await sql("select p.id from ans_pedidos p join ans_aplicacoes a on a.pedido_id = p.id where p.espaco = $1 and p.etapa = 'concluido' and not exists (select 1 from ans_dedet_execucao e where e.pedido_id = p.id and e.assinatura is not null) order by p.concluido_em desc limit 1", [ESPACO]);
  if (s) await api.rpc('dedet8_ausente', { p_pedido: s.id, p: { motivo: 'O responsável saiu antes do fim e deixou a chave na portaria.', foto: fotoDemo() } });
}
