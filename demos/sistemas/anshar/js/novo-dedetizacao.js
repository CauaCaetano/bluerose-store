// Anshar · ramo dedetização e controle de pragas (21/12/2026). Pedido dos juízes: certificado em PDF apresentável,
// retorno automático a cada 3 ou 6 meses com a lista do que está vencendo, e aplicador sem ver o financeiro.
// Cada aplicação é um pedido de serviço; os dados técnicos (pragas, produtos, método, garantia, retorno) ficam em ans_aplicacoes (banco/19-dedetizacao.sql).
// rotas: id -> [nome, ícone, tela]. menu: itens que entram no fim do menu de Serviços (só aparecem no ramo dedetização: DO_RAMO em perfil-regras.js).
import { esc, $, ico, dataBR, dataCurta, horaBR, hoje, maisDias, diaDe, plural, janela, toast, zap, acha, num } from './util.js';
import { S, por, pode, carregar, nomePessoa, ETAPAS } from './ponte.js';
import { papel } from './extra.js';
import { desenhar, ir } from './app.js';
import { ramo } from './perfil.js';
import { extrasDe } from './perfil-regras.js';
import { certificadoHTML, PRAGAS, METODOS, RETORNOS, linkCertificado, textoRetorno, textoCertificado } from './certificado-folha.js';

const css = () => { if (!document.querySelector('link[href="dedetizacao.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="dedetizacao.css">'); };
const grava = () => S.ctx.grava;
const vertudo = () => S.ctx.cargo !== 'tecnico' && ['vendas', 'servicos', 'financeiro'].some((a) => (S.ctx.areas || []).includes(a));
const VIVAS = ['fila', 'fazendo', 'pronto'];
const D = () => S.perfilD?.dedet || { aplicacoes: [], retornos: [] };
const nome1 = (id) => (id ? nomePessoa(id) : 'Sem aplicador');
const opPessoas = (sel) => `<option value="">Sem aplicador</option>${S.ctx.equipe.map((g) => `<option value="${g.id}" ${g.id === sel ? 'selected' : ''}>${esc(g.nome)}</option>`).join('')}`;
const link = (token) => linkCertificado(token, location.href);
const em = (n) => { const d = Math.round((new Date(n + 'T12:00:00') - new Date(hoje() + 'T12:00:00')) / 864e5); return d === 0 ? 'hoje' : d === 1 ? 'amanhã' : d > 0 ? `em ${d} dias` : `${plural(-d, 'dia', 'dias')} atrasado`; };
const tiposLocal = () => (extrasDe('dedetizacao').find(([k]) => k === 'tipo_local')?.[2] || []).filter(Boolean);

// painel do ramo (aplicações com dados e retornos). Vai para S.perfilD.dedet, que o início também usa.
let lendo = null;
export function lerPainel() { lendo ??= S.api.rpc('dedet_painel', { p_espaco: S.espaco }).then((r) => { S.perfilD ||= {}; S.perfilD.dedet = r; return r; }).finally(() => { lendo = null; }); return lendo; }
// dados de uma aplicação (folha do pedido): lidos uma vez e guardados nesta sessão
const APL = new Map(), RELIDO = new Set();
function lerApl(id) { if (APL.has(id)) return; APL.set(id, undefined); S.api.listar('aplicacoes', { eq: { pedido_id: id } }).then((l) => { APL.set(id, l[0] || null); desenhar(true); }).catch(() => APL.set(id, null)); }
async function depoisDeGravar(id, a) { if (id) APL.set(id, a ?? null); await Promise.all([lerPainel(), carregar('pedidos')]); desenhar(true); }

// ---------------------------------------------------------------- janela dos dados da aplicação
const linhaProduto = (x = {}) => `<fieldset class="dd-prod"><legend class="so-leitor">Produto</legend><label>Nome comercial<input data-p="nome" maxlength="80" value="${esc(x.nome || '')}" placeholder="Ex.: gel inseticida"></label><label>Princípio ativo<input data-p="ativo" maxlength="120" value="${esc(x.ativo || '')}" placeholder="Ex.: fipronil 0,05%"></label><label>Registro ANVISA/MS<input data-p="registro" maxlength="40" value="${esc(x.registro || '')}" placeholder="Ex.: 3.1234.5678"></label><label>Diluição<input data-p="diluicao" maxlength="60" value="${esc(x.diluicao || '')}" placeholder="Ex.: 20 ml por 10 L"></label><label>Quantidade<input data-p="qtd" maxlength="40" value="${esc(x.qtd || '')}" placeholder="Ex.: 15 L de calda"></label><button type="button" class="link perigo" data-tira>Tirar</button></fieldset>`;
const camposPragas = (sel = []) => { const outras = sel.filter((x) => !PRAGAS.includes(x)); return `<fieldset class="dd-pragas"><legend>Pragas-alvo</legend><div>${PRAGAS.map((p) => `<label class="caixinha"><input type="checkbox" name="praga" value="${esc(p)}" ${sel.includes(p) ? 'checked' : ''}><span>${esc(p)}</span></label>`).join('')}</div><label>Outra praga<input name="outra" maxlength="80" value="${esc(outras.join(', '))}" placeholder="Separe por vírgula"></label></fieldset>`; };
const camposPrazo = (a = {}) => `<div class="dois"><label>Garantia (dias)<input type="number" name="garantia_dias" min="0" max="730" required value="${a.garantia_dias ?? (Number(S.cfg.garantia_padrao) || 90)}"></label><label>Retorno<select name="retorno_dias">${RETORNOS.map(([v, n]) => `<option value="${v}" ${v === Number(a.retorno_dias ?? 90) ? 'selected' : ''}>${n}</option>`).join('')}${a.retorno_dias != null && !RETORNOS.some(([v]) => v === Number(a.retorno_dias)) ? `<option value="${a.retorno_dias}" selected>Em ${a.retorno_dias} dias</option>` : ''}</select></label></div>`;
const camposLocal = (a = {}) => `<div class="dois"><label>Tipo do local<select name="local_tipo"><option value="">Escolha</option>${[...new Set([...tiposLocal(), ...(a.local_tipo ? [a.local_tipo] : [])])].map((t) => `<option ${t === a.local_tipo ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label><label>Área tratada (m²)<input name="area" inputmode="decimal" maxlength="12" value="${a.area != null ? String(a.area).replace('.', ',') : ''}"></label></div>`;
const pegaPragas = (f, d) => [...f.querySelectorAll('[name=praga]:checked')].map((x) => x.value).concat(String(d.outra || '').split(',').map((x) => x.trim()).filter(Boolean));
const pegaProdutos = (f) => [...f.querySelectorAll('.dd-prod')].map((fs) => Object.fromEntries([...fs.querySelectorAll('[data-p]')].map((i) => [i.dataset.p, i.value.trim()]))).filter((x) => x.nome);
const dadosDe = (d, f) => ({ pragas: pegaPragas(f, d), produtos: pegaProdutos(f), metodo: d.metodo, area: d.area ? num(d.area) : null, local_tipo: d.local_tipo, garantia_dias: Number(d.garantia_dias), retorno_dias: Number(d.retorno_dias), obs: d.obs });

export function editarAplicacao(P, a = {}) {
  const prods = a.produtos?.length ? a.produtos : [{}];
  const j = janela({ titulo: `Dados da aplicação ${P.numero ?? ''}`.trim(), largo: true, botao: 'Salvar dados', corpo: `<p class="dica">Vão para o certificado do cliente. O retorno entra sozinho quando a aplicação for concluída.</p>
    ${camposPragas(a.pragas || [])}
    <h3 class="dd-sub">Produtos usados</h3><div data-prods>${prods.map(linhaProduto).join('')}</div><button type="button" class="bt" data-mais>${ico('mais')}Mais um produto</button>
    <label>Método<input name="metodo" list="dd-metodos" maxlength="200" value="${esc(a.metodo || '')}" placeholder="Ex.: gel nas frestas e pulverização no rodapé"><datalist id="dd-metodos">${METODOS.map((m) => `<option value="${esc(m)}">`).join('')}</datalist></label>
    ${camposLocal(a)}${camposPrazo(a)}<label>Observação para o cliente<textarea name="obs" rows="2" maxlength="1000" placeholder="Ex.: manter a cozinha fechada por 4 horas">${esc(a.obs || '')}</textarea></label>`,
  async envia(d, f) { const r = await S.api.rpc('dedet_salvar', { p_pedido: P.id, p: dadosDe(d, f) }); await depoisDeGravar(P.id, r); toast('Dados da aplicação salvos'); } });
  const box = $('[data-prods]', j.d);
  $('[data-mais]', j.d).onclick = () => { if (box.children.length >= 15) return toast('No máximo 15 produtos.', 'erro'); box.insertAdjacentHTML('beforeend', linhaProduto()); box.lastElementChild.querySelector('input').focus(); };
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-tira]'); if (b) { if (box.children.length > 1) b.closest('.dd-prod').remove(); else b.closest('.dd-prod').querySelectorAll('input').forEach((i) => { i.value = ''; }); } });
}

// nova aplicação: cria o pedido de serviço e os dados técnicos de uma vez
function novaAplicacao() {
  if (!grava() || !pode('vender')) return toast('Quem marca aplicação é a equipe de vendas ou a gestão.', 'erro');
  const its = S.D.itens.filter((i) => i.ativo && i.tipo === 'servico');
  const j = janela({ titulo: 'Nova aplicação', largo: true, botao: 'Marcar aplicação', corpo: `<label>Cliente<select name="cliente_id" required data-ncli><option value="">Escolha o cliente</option>${S.D.clientes.filter((c) => c.ativo).map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>
    <div class="dois"><label>Serviço<select name="item">${its.map((i) => `<option value="${i.id}">${esc(i.nome)}</option>`).join('')}<option value="">Outro (escreva abaixo)</option></select></label><label>Título<input name="titulo" maxlength="160" placeholder="Em branco: o nome do serviço"></label></div>
    <label>Endereço<input name="endereco" maxlength="240" data-nend></label>
    <div class="dois"><label>Dia<input type="date" name="dia" required value="${maisDias(hoje(), 1)}"></label><label>Hora<input type="time" name="hora" value="08:00"></label><label>Duração (min)<input type="number" name="duracao" min="15" max="1440" value="90"></label><label>Aplicador<select name="responsavel">${opPessoas(S.ctx.equipe.find((g) => g.cargo === 'tecnico')?.id)}</select></label></div>
    ${camposPragas()}${camposLocal()}${camposPrazo()}<p class="dica">Produtos, diluição e quantidade o aplicador preenche na hora da aplicação, pelo celular.</p>`,
  async envia(d, f) {
    const it = por('itens', d.item), titulo = (d.titulo.trim() || it?.nome || '').slice(0, 160); if (!titulo) throw new Error('Escolha o serviço ou escreva o título.');
    const id = await S.api.rpc('salvar_pedido', { p_espaco: S.espaco, p: { titulo, tipo: 'servico', etapa: 'fila', cliente_id: d.cliente_id, responsavel: d.responsavel || null, agendado: new Date(`${d.dia}T${d.hora || '08:00'}:00`).toISOString(), duracao: Number(d.duracao) || 90, garantia_dias: Number(d.garantia_dias), endereco: d.endereco.trim() || null, ...(S.unidade ? { unidade_id: S.unidade } : {}), itens: it ? [{ item_id: it.id, descricao: it.nome, qtd: 1, preco: Number(it.preco) }] : [] } });
    const a = await S.api.rpc('dedet_salvar', { p_pedido: id, p: dadosDe(d, f) }); await depoisDeGravar(id, a); toast('Aplicação marcada na agenda'); ir('#/pedido/' + id);
  } });
  const c = $('[data-ncli]', j.d), e = $('[data-nend]', j.d); c.onchange = () => { e.value = por('clientes', c.value)?.endereco || ''; const eq = (S.D.equipamentos || []).find((x) => x.cliente_id === c.value && x.extra?.tipo_local); if (eq) { const s = j.d.querySelector('[name=local_tipo]'); if (s && [...s.options].some((o) => o.value === eq.extra.tipo_local)) s.value = eq.extra.tipo_local; if (eq.extra.area) j.d.querySelector('[name=area]').value = eq.extra.area; } };
}

// ---------------------------------------------------------------- certificado: ver, imprimir (vira PDF pelo navegador), mandar o link
async function certificado(token) {
  const o = await S.api.rpc('certificado', { p_token: token }); if (!o) throw new Error('O certificado sai quando a aplicação for concluída.');
  css(); const h = certificadoHTML(o), tel = por('clientes', D().aplicacoes.find((a) => a.token === token)?.cliente_id)?.telefone;
  const j = janela({ titulo: `Certificado da aplicação ${o.numero}`, largo: true, botao: '', corpo: `<div class="dd-acoes"><button type="button" class="bt bt-pri" data-c="papel">${ico('imprimir')}Imprimir ou salvar em PDF</button>${tel && pode('vender') ? `<button type="button" class="bt" data-c="zap">${ico('zap')}Mandar pelo WhatsApp</button>` : ''}<button type="button" class="link" data-c="copia">Copiar o link</button></div><p class="dica">Para PDF: na janela de impressão, escolha “Salvar como PDF”. ${!o.licenca || !o.resp_tecnico ? '<b>Falta a licença sanitária ou o responsável técnico:</b> preencha em Administração, Empresa.' : ''}</p><div class="dd-previa">${h}</div>` });
  j.d.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => ({ papel: () => papel(h), zap: () => mandar(o, tel), copia: () => copiar(token) })[b.dataset.c](); });
}
const mandar = (o, tel) => zap(tel, textoCertificado({ cliente: o.cliente, empresa: S.cfg.nome, link: S.demo ? '(o link aparece aqui)' : link(o.token) }));
async function copiar(token) { const l = link(token); try { await navigator.clipboard.writeText(l); toast('Link do certificado copiado'); } catch { janela({ titulo: 'Link do certificado', botao: '', corpo: `<label>Copie daqui<input value="${esc(l)}" readonly></label>` }); } }

// ---------------------------------------------------------------- bloco na folha do pedido (t-pedidos.js)
export function blocoDedet(P) {
  if (ramo() !== 'dedetizacao' || !P?.id || P.tipo !== 'servico' || P.etapa === 'cancelado') return '';
  css(); const a = APL.get(P.id); if (a === undefined) { lerApl(P.id); return '<section class="bloco"><h2>Dados da aplicação</h2><p class="nada">Buscando…</p></section>'; }
  const ed = grava() && pode('mover'), r = D().retornos.find((x) => x.pedido_id === P.id), fim = P.etapa === 'concluido';
  if (a && fim && a.retorno_dias && !r && !RELIDO.has(P.id)) { RELIDO.add(P.id); lerPainel().then(() => desenhar(true)).catch(() => {}); } // acabou de concluir: o retorno nasceu no banco
  if (!a) return `<section class="bloco urge"><h2>Dados da aplicação</h2><p>Faltam as pragas, os produtos e a garantia. Sem eles o certificado não sai completo.</p>${ed ? `<button class="bt bt-pri" data-a="dedDados">${ico('mais')}Preencher os dados</button>` : ''}</section>`;
  return `<section class="bloco dd-bloco"><h2>Dados da aplicação</h2>${a.pragas?.length ? `<p class="dd-chips">${a.pragas.map((x) => `<span>${esc(x)}</span>`).join('')}</p>` : '<p class="tarde">Sem praga-alvo.</p>'}
    ${a.produtos?.length ? `<ul class="curta">${a.produtos.map((x) => `<li><span>${esc(x.nome)}<small>${esc([x.ativo, x.registro && `reg. ${x.registro}`].filter(Boolean).join(', '))}</small></span><b>${esc(x.qtd || '')}</b></li>`).join('')}</ul>` : `<p class="tarde">Nenhum produto anotado${fim ? '' : ' ainda'}.</p>`}
    <p class="dica">${[a.metodo, a.local_tipo, a.area ? `${String(a.area).replace('.', ',')} m²` : ''].filter(Boolean).map(esc).join(' · ')}</p>
    <p>Garantia de ${plural(a.garantia_dias, 'dia', 'dias')}${fim && P.concluido_em ? `, até ${dataBR(maisDias(diaDe(P.concluido_em), a.garantia_dias))}` : ''}. ${a.retorno_dias ? (r ? `Retorno em ${dataBR(r.data)} (${em(r.data)}).` : `Retorno ${plural(a.retorno_dias, 'dia', 'dias')} depois de concluir.`) : 'Sem retorno.'}</p>
    <div class="pilha">${ed ? `<button class="bt" data-a="dedDados">Mudar os dados</button>` : ''}${fim ? `<button class="bt bt-pri" data-a="dedCert">${ico('imprimir')}Certificado</button>${pode('vender') && por('clientes', P.cliente_id)?.telefone ? `<button class="bt" data-a="dedZap">${ico('zap')}Mandar o certificado</button>` : ''}<button class="link" data-a="dedCopia">Copiar o link do certificado</button>` : '<p class="dica">O certificado sai quando a aplicação for concluída. O retorno entra sozinho na mesma hora.</p>'}</div></section>`;
}
export const acoesDedet = (pega) => ({
  dedDados: () => { const P = pega(); editarAplicacao(P, APL.get(P.id) || {}); },
  dedCert: () => certificado(APL.get(pega().id)?.token),
  dedCopia: () => copiar(APL.get(pega().id)?.token),
  async dedZap() { const P = pega(), o = await S.api.rpc('certificado', { p_token: APL.get(P.id)?.token }); if (!o) throw new Error('O certificado sai quando a aplicação for concluída.'); mandar(o, por('clientes', P.cliente_id)?.telefone); },
});

// ---------------------------------------------------------------- tela Aplicações
const FILTROS = [['hoje', 'Hoje'], ['abertas', 'Abertas'], ['certificado', 'Concluídas'], ['vencendo', 'Garantia vencendo'], ['garantia', 'Em garantia']];
let A = { f: 'abertas', texto: '' };
function linhas() {
  const ap = D().aplicacoes, com = new Set(ap.map((a) => a.pedido_id)), h = hoje();
  const sem = S.D.pedidos.filter((p) => p.tipo === 'servico' && VIVAS.includes(p.etapa) && !com.has(p.id)).map((p) => ({ pedido_id: p.id, numero: p.numero, titulo: p.titulo, etapa: p.etapa, cliente_id: p.cliente_id, cliente: por('clientes', p.cliente_id)?.nome, responsavel: p.responsavel, agendado: p.agendado, pragas: [], sem: true }));
  const vivo = (a) => VIVAS.includes(a.etapa);
  const f = { hoje: (a) => vivo(a) && diaDe(a.agendado) === h, abertas: vivo, certificado: (a) => a.etapa === 'concluido', vencendo: (a) => a.garantia_ate && a.garantia_ate >= h && a.garantia_ate <= maisDias(h, 30), garantia: (a) => a.garantia_ate && a.garantia_ate >= h }[A.f] || vivo;
  return [...ap, ...sem].filter(f).filter((a) => !A.texto || acha(A.texto, a.numero, a.titulo, a.cliente, ...(a.pragas || []))).sort((x, y) => (A.f === 'vencendo' ? (x.garantia_ate < y.garantia_ate ? -1 : 1) : vivo(x) ? ((x.agendado || '9') < (y.agendado || '9') ? -1 : 1) : 0));
}
const aplicacoes = {
  entra({ q }) { css(); A.f = FILTROS.some(([k]) => k === q.get('f')) ? q.get('f') : 'abertas'; lerPainel().then(() => { if (location.hash.startsWith('#/aplicacoes')) desenhar(true); }).catch((e) => toast(e.message, 'erro')); if (q.get('nova')) setTimeout(novaAplicacao, 0); },
  render() {
    const l = linhas(), nv = grava() && pode('vender'), ed = grava() && pode('mover');
    return `<header class="cab"><div><h1>Aplicações</h1><p>Pragas, produtos e garantia de cada aplicação. Concluída, o certificado fica pronto e o retorno entra sozinho.</p></div><div class="cab-dir">${nv ? `<button class="bt bt-pri" data-a="dNova">${ico('mais')}Nova aplicação</button>` : ''}</div></header>
    <nav class="abas dd-abas" aria-label="Filtrar aplicações">${FILTROS.map(([k, n]) => `<a href="#/aplicacoes?f=${k}" ${A.f === k ? 'aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
    <div class="filtros"><label class="so-leitor" for="db">Buscar</label><input id="db" type="search" data-dbusca placeholder="Número, cliente ou praga" value="${esc(A.texto)}"><span class="dica">${plural(l.length, 'aplicação', 'aplicações')}</span></div>
    ${A.f === 'certificado' ? '<p class="dica">Escolha a aplicação e toque em “Certificado” para imprimir, salvar em PDF ou mandar o link ao cliente.</p>' : ''}
    ${!l.length ? `<div class="vazio"><p>${A.texto ? 'Nenhuma aplicação com essa busca.' : { hoje: 'Nenhuma aplicação marcada para hoje.', abertas: 'Nenhuma aplicação em aberto.', certificado: 'Nenhuma aplicação concluída ainda.', vencendo: 'Nenhuma garantia vence nos próximos 30 dias.', garantia: 'Nenhuma aplicação em garantia agora.' }[A.f]}</p>${nv && !A.texto && A.f !== 'certificado' ? '<button class="bt bt-pri" data-a="dNova">Marcar uma aplicação</button>' : ''}</div>`
    : `<div class="rola"><table class="tab dd-tab"><thead><tr><th>Nº</th><th>Data</th><th>Cliente e serviço</th><th>Pragas</th><th>Situação</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${l.slice(0, 300).map((a) => `<tr><td><a href="#/pedido/${a.pedido_id}">${a.numero}</a></td><td>${a.etapa === 'concluido' ? dataBR(a.concluido_em) : a.agendado ? `${dataCurta(a.agendado)} ${horaBR(a.agendado)}` : '—'}</td><td><b>${esc(a.cliente || 'Sem cliente')}</b><small>${esc(a.titulo)} · ${esc(nome1(a.responsavel))}</small></td><td>${a.sem ? '<span class="tarde">falta preencher</span>' : esc((a.pragas || []).join(', ')) || '—'}</td><td><span class="etq e-${a.etapa}">${a.etapa === 'concluido' ? 'Concluída' : ETAPAS[a.etapa]}</span>${a.garantia_ate ? `<small class="${a.garantia_ate < hoje() ? '' : a.garantia_ate <= maisDias(hoje(), 30) ? 'tarde' : ''}">${a.garantia_ate < hoje() ? 'garantia venceu' : 'garantia até'} ${dataBR(a.garantia_ate)}</small>` : a.garantia_dias ? `<small>garantia de ${plural(a.garantia_dias, 'dia', 'dias')}</small>` : ''}</td><td class="dd-ac">${a.etapa === 'concluido' && a.token ? `<button class="bt bt-mini bt-pri" data-a="dCert" data-t="${a.token}">Certificado</button>` : ''}${ed ? `<button class="link" data-a="dDados" data-id="${a.pedido_id}">${a.sem ? 'Preencher' : 'Dados'}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>${l.length > 300 ? '<p class="dica">Mostrando 300. Use a busca.</p>' : ''}`}`;
  },
  acoes: {
    dNova: () => novaAplicacao(), dCert: (b) => certificado(b.dataset.t),
    async dDados(b) { const id = b.dataset.id, l = await S.api.listar('aplicacoes', { eq: { pedido_id: id } }), x = linhas().find((a) => a.pedido_id === id) || { pedido_id: id }; editarAplicacao({ id, numero: x.numero }, l[0] || {}); },
  },
  digita(t) { if (t.matches('[data-dbusca]')) { A.texto = t.value; desenhar(true); const i = $('#db'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } },
};

// ---------------------------------------------------------------- tela Retornos
const RF = [['vencendo', 'Vencendo em 15 dias'], ['abertos', 'Todos em aberto'], ['feitos', 'Agendados e feitos']];
const SIT = { aberto: 'Em aberto', avisado: 'Cliente avisado', agendado: 'Agendado', feito: 'Feito', cancelado: 'Não vai fazer' };
let RT = { f: 'vencendo' };
function avisar(r) {
  if (!r.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.');
  zap(r.telefone, textoRetorno({ cliente: r.cliente, empresa: S.cfg.nome, pragas: (r.pragas || []).join(', '), data: r.data, ultima: r.concluido_em }));
  if (grava()) S.api.rpc('dedet_retorno', { p_retorno: r.id, p_situacao: 'avisado' }).then(() => lerPainel()).then(() => desenhar(true)).catch(() => {});
}
async function agendar(r) {
  const orig = (await S.api.listar('aplicacoes', { eq: { pedido_id: r.pedido_id } }))[0] || {}, ap = D().aplicacoes.find((a) => a.pedido_id === r.pedido_id);
  janela({ titulo: `Agendar o retorno de ${r.cliente || 'cliente'}`, botao: 'Agendar retorno', corpo: `<p>Última aplicação: ${esc(r.titulo)}, ${dataBR(r.concluido_em)}${r.pragas?.length ? `, contra ${esc(r.pragas.join(', ').toLowerCase())}` : ''}.</p>
    <div class="dois"><label>Dia<input type="date" name="dia" required value="${r.data < hoje() ? maisDias(hoje(), 1) : r.data}"></label><label>Hora<input type="time" name="hora" value="08:00"></label></div><label>Aplicador<select name="responsavel">${opPessoas(ap?.responsavel)}</select></label>
    <p class="dica">Entra na agenda com as mesmas pragas, local e garantia. Quando for concluído, o próximo retorno já nasce sozinho.</p>`,
  async envia(d) {
    const id = await S.api.rpc('salvar_pedido', { p_espaco: S.espaco, p: { titulo: `Retorno: ${r.titulo}`.slice(0, 160), tipo: 'servico', etapa: 'fila', cliente_id: r.cliente_id, responsavel: d.responsavel || null, agendado: new Date(`${d.dia}T${d.hora || '08:00'}:00`).toISOString(), duracao: 60, garantia_dias: orig.garantia_dias ?? 90, endereco: ap?.endereco || null, itens: [] } });
    await S.api.rpc('dedet_salvar', { p_pedido: id, p: { pragas: orig.pragas || r.pragas || [], produtos: [], metodo: orig.metodo, area: orig.area, local_tipo: orig.local_tipo, garantia_dias: orig.garantia_dias ?? 90, retorno_dias: orig.retorno_dias ?? r.retorno_dias ?? 90 } });
    await S.api.rpc('dedet_retorno', { p_retorno: r.id, p_situacao: 'agendado', p_pedido: id }); await depoisDeGravar(); toast(`Retorno agendado para ${dataBR(d.dia)}`);
  } });
}
const retornosT = {
  entra({ q }) { css(); RT.f = RF.some(([k]) => k === q.get('f')) ? q.get('f') : 'vencendo'; lerPainel().then(() => { if (location.hash.startsWith('#/dedet-retornos')) desenhar(true); }).catch((e) => toast(e.message, 'erro')); },
  render() {
    const cab = `<header class="cab"><div><h1>Retornos</h1><p>Cada aplicação concluída já deixa o retorno marcado (3 ou 6 meses depois). Aqui fica o que está vencendo, com o lembrete pronto para o WhatsApp.</p></div></header>`;
    if (!vertudo()) return `${cab}<p class="vazio">A lista de retornos é de quem atende os clientes. As aplicações marcadas para você aparecem na Agenda.</p>`;
    const h = hoje(), l = D().retornos.filter({ vencendo: (r) => ['aberto', 'avisado'].includes(r.situacao) && r.data <= maisDias(h, 15), abertos: (r) => ['aberto', 'avisado'].includes(r.situacao), feitos: (r) => ['agendado', 'feito', 'cancelado'].includes(r.situacao) }[RT.f]);
    const atras = D().retornos.filter((r) => ['aberto', 'avisado'].includes(r.situacao) && r.data < h).length, ed = grava();
    return `${cab}<div class="tres-n"><div><b class="${atras ? 'deve' : ''}">${atras}</b><span>${atras === 1 ? 'retorno atrasado' : 'retornos atrasados'}</span></div><div><b>${D().retornos.filter((r) => ['aberto', 'avisado'].includes(r.situacao) && r.data >= h && r.data <= maisDias(h, 15)).length}</b><span>vencem em 15 dias</span></div><div><b>${D().retornos.filter((r) => r.situacao === 'avisado').length}</b><span>clientes avisados esperando resposta</span></div></div>
    <nav class="abas dd-abas" aria-label="Filtrar retornos">${RF.map(([k, n]) => `<a href="#/dedet-retornos?f=${k}" ${RT.f === k ? 'aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
    ${!l.length ? `<p class="vazio">${{ vencendo: 'Nenhum retorno vence nos próximos 15 dias.', abertos: 'Nenhum retorno em aberto.', feitos: 'Nada agendado ou feito ainda.' }[RT.f]}</p>`
    : `<div class="rola"><table class="tab dd-tab"><thead><tr><th>Retorno</th><th>Cliente</th><th>Última aplicação</th><th>Pragas</th><th>Situação</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${l.map((r) => `<tr><td><b class="${r.data < h && ['aberto', 'avisado'].includes(r.situacao) ? 'tarde' : ''}">${dataBR(r.data)}</b><small>${['aberto', 'avisado'].includes(r.situacao) ? em(r.data) : ''}</small></td><td><b>${esc(r.cliente || 'Sem cliente')}</b><small>${esc(r.telefone || 'sem WhatsApp')}</small></td><td><a href="#/pedido/${r.pedido_id}">${r.numero} ${esc(r.titulo)}</a><small>concluída em ${dataBR(r.concluido_em)}</small></td><td>${esc((r.pragas || []).join(', ')) || '—'}</td><td><span class="etq dd-s-${r.situacao}">${SIT[r.situacao]}</span>${r.avisado_em ? `<small>avisado ${dataCurta(r.avisado_em)}</small>` : ''}${r.novo_pedido ? `<small><a href="#/pedido/${r.novo_pedido}">ver o retorno</a></small>` : ''}</td>
      <td class="dd-ac">${['aberto', 'avisado'].includes(r.situacao) ? `${r.telefone && pode('vender') ? `<button class="bt bt-mini" data-a="rZap" data-id="${r.id}">${ico('zap')}Lembrar no WhatsApp</button>` : ''}${ed && pode('vender') ? `<button class="bt bt-mini bt-pri" data-a="rAgenda" data-id="${r.id}">Agendar</button>` : ''}${ed ? `<button class="link" data-a="rSit" data-s="feito" data-id="${r.id}">Já foi feito</button><button class="link perigo" data-a="rSit" data-s="cancelado" data-id="${r.id}">Não vai fazer</button>` : ''}` : ed && r.situacao !== 'agendado' ? `<button class="link" data-a="rSit" data-s="aberto" data-id="${r.id}">Voltar para em aberto</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`}`;
  },
  acoes: {
    rZap(b) { avisar(D().retornos.find((r) => r.id === b.dataset.id)); },
    rAgenda(b) { return agendar(D().retornos.find((r) => r.id === b.dataset.id)); },
    async rSit(b) { await S.api.rpc('dedet_retorno', { p_retorno: b.dataset.id, p_situacao: b.dataset.s }); await lerPainel(); desenhar(true); toast({ feito: 'Retorno marcado como feito', cancelado: 'Retorno tirado da lista', aberto: 'Retorno de volta em aberto' }[b.dataset.s]); },
  },
};

// ---------------------------------------------------------------- Administração, Empresa: licença sanitária e responsável técnico (t-ajustes.js)
export function camposLicenca(c) {
  if (ramo() !== 'dedetizacao' && !c.licenca_sanitaria && !c.resp_tecnico) return '';
  return `<fieldset class="dd-lic"><legend>Para o certificado de dedetização</legend><div class="dois"><label>Licença sanitária (nº)<input name="licenca_sanitaria" maxlength="80" value="${esc(c.licenca_sanitaria || '')}"></label><label>Licença vale até<input type="date" name="licenca_validade" value="${esc(c.licenca_validade || '')}"></label></div><div class="dois"><label>Responsável técnico<input name="resp_tecnico" maxlength="120" value="${esc(c.resp_tecnico || '')}"></label><label>Registro no conselho<input name="resp_registro" maxlength="80" value="${esc(c.resp_registro || '')}" placeholder="Ex.: CRQ, CRBio ou CREA e o número"></label></div><label>CPF ou CNPJ da empresa<input name="documento" maxlength="24" value="${esc(c.documento || '')}"></label></fieldset>`;
}
export const licencaDados = (d) => (d.licenca_sanitaria === undefined ? {} : Object.fromEntries(['licenca_sanitaria', 'licenca_validade', 'resp_tecnico', 'resp_registro', 'documento'].map((k) => [k, String(d[k] ?? '').trim() || null])));

export const rotas = { aplicacoes: ['Aplicações', 'pedidos', aplicacoes], 'dedet-retornos': ['Retornos', 'repete', retornosT] };
export const menu = [['aplicacoes', 'Aplicações', 'pedidos'], ['dedet-retornos', 'Retornos', 'repete']];

// ---------------------------------------------------------------- demonstração: ?ramo=dedetizacao vira uma empresa de controle de pragas
const PRODUTOS = { gel: { nome: 'Gel Barreira', ativo: 'Fipronil 0,05%', registro: '3.0000.0001', diluicao: 'Pronto para uso', qtd: '30 g' }, po: { nome: 'Pó Seco Formigas', ativo: 'Deltametrina 0,2%', registro: '3.0000.0002', diluicao: 'Pronto para uso', qtd: '200 g' },
  rato: { nome: 'Bloco Raticida', ativo: 'Brodifacum 0,005%', registro: '3.0000.0003', diluicao: 'Pronto para uso', qtd: '12 blocos em 6 porta-iscas' }, cupim: { nome: 'Cupinicida SC', ativo: 'Fipronil 2,5%', registro: '3.0000.0004', diluicao: '10 ml por litro', qtd: '8 L de calda' },
  ce: { nome: 'Piretroide CE', ativo: 'Cipermetrina 25%', registro: '3.0000.0005', diluicao: '20 ml por 10 L', qtd: '15 L de calda' } };
export async function demo(api, { ESPACO, id, qtos, db }) {
  if (new URLSearchParams(location.search).get('ramo') !== 'dedetizacao') return;
  const sql = (q, a = []) => db.query(q, a), H = hoje(), T1 = qtos > 3 ? id(9, 3) : id(9, 1);
  // a empresa de exemplo troca de ramo: nome, catálogo, títulos e locais
  await sql("update nexo_espacos set nome = 'Escudo Verde Controle de Pragas' where id = $1", [ESPACO]);
  await api.alterar('config', ESPACO, { nome: 'Escudo Verde Controle de Pragas', ramo: 'Controle de pragas', recado: 'Garantia de 90 dias na aplicação. O retorno já sai marcado.', garantia_padrao: 90, licenca_sanitaria: 'LF 0427/2026', licenca_validade: maisDias(H, 210), resp_tecnico: 'Lívia Moreira', resp_registro: 'CRBio 01-000000/D' });
  const itens = [['Limpeza de split', 'Dedetização (baratas e formigas)', 'Dedetização'], ['Instalação de split até 12.000 BTU', 'Descupinização', 'Cupins'], ['Visita técnica', 'Vistoria técnica', 'Vistoria'], ['Recarga de gás', 'Desratização', 'Roedores'], ['Split 12.000 BTU inverter', 'Gel inseticida (caixa com 12)', 'Produtos'], ['Suporte para condensadora', 'Porta-isca para roedores', 'Produtos'], ['Controle remoto universal', 'Placa adesiva para roedores', 'Produtos'], ['Filtro de ar lavável', 'Refil de armadilha luminosa', 'Produtos'], ['Kit tubulação 3 m', 'Pulverizador costal 20 L', 'Equipamentos']];
  for (const [de, para, cat] of itens) await sql("update ans_itens set nome = $3, categoria = $4, fornecedor = case fornecedor when 'Distribuidora Polar' then 'Distribuidora Agrovale' when 'Peças do Sul' then 'Casa do Aplicador' else fornecedor end where espaco = $1 and nome = $2", [ESPACO, de, para, cat]);
  await sql("update ans_pedido_itens pi set descricao = i.nome from ans_itens i where i.id = pi.item_id and pi.espaco = $1", [ESPACO]);
  const titulos = [['Limpeza de 3 aparelhos', 'Dedetização da cozinha e do depósito'], ['Aparelho pingando na recepção', 'Baratas na recepção e no consultório'], ['Instalação no quarto', 'Descupinização do guarda-roupa e rodapés'], ['Troca de filtros', 'Desratização do estacionamento'], ['Recarga de gás no salão', 'Escorpiões no salão e no jardim'], ['Controle consertado', 'Venda de porta-iscas'], ['Manutenção das 12 salas', 'Dedetização das 12 salas'], ['Entrega de 2 splits', 'Entrega de 2 caixas de gel'], ['Climatizar sala de espera', 'Plano anual de controle de pragas'], ['Contrato de limpeza trimestral', 'Contrato trimestral do condomínio'], ['Limpeza de 2 aparelhos', 'Desratização do depósito'], ['Split com desconto', 'Gel com desconto'], ['Instalação de split na sala', 'Descupinização da sala'], ['Limpeza do split do caixa', 'Dedetização da área do caixa'], ['Limpeza de 2 splits da loja', 'Dedetização da loja'], ['Limpeza do split da recepção', 'Dedetização da recepção'], ['Limpeza de split do quarto', 'Dedetização do apartamento'], ['Limpeza de 3 splits', 'Dedetização do vestiário'], ['Instalação no consultório 2', 'Descupinização do consultório 2'], ['Recarga de gás da cozinha', 'Desratização da cozinha'], ['Limpeza de 4 splits', 'Dedetização de 4 salas'], ['Troca do controle', 'Troca de porta-iscas'], ['Limpeza trimestral de 12 aparelhos', 'Controle de pragas trimestral do condomínio'], ['Manutenção mensal (PMOC) de 4 aparelhos', 'Controle mensal de pragas da clínica'], ['Limpeza semestral dos splits da academia', 'Desratização semestral da academia']];
  for (const [de, para] of titulos) { await sql('update ans_pedidos set titulo = replace(titulo, $2, $3) where espaco = $1 and position($2 in titulo) > 0', [ESPACO, de, para]); await sql('update ans_contratos set titulo = $3 where espaco = $1 and titulo = $2', [ESPACO, de, para]); }
  for (const [de, para] of itens) await sql('update ans_pedidos set titulo = replace(titulo, $2, $3) where espaco = $1 and position($2 in titulo) > 0', [ESPACO, de, para]);
  await sql("update ans_pedidos p set titulo = left(coalesce((select i.nome from ans_pedido_itens pi join ans_itens i on i.id = pi.item_id where pi.pedido_id = p.id and i.tipo = 'servico' order by pi.ordem limit 1), 'Dedetização (baratas e formigas)'), 160) where p.espaco = $1 and p.titulo ~* '(split|aparelho|btu|ar-condicionado|climatiz|gás|condensadora|filtro|pmoc|câmara fria|serpentina|evaporadora|higieniz)'", [ESPACO]);
  await sql("update ans_pedidos set objeto = null, lista = case when lista::text ~ '(dreno|Testar|split|Lavar|Medir)' then '[{\"t\":\"Conferir a ficha do local\"},{\"t\":\"Aplicar gel nas frestas e rodapés\"},{\"t\":\"Orientar o cliente sobre o tempo fora do local\"}]'::jsonb else lista end where espaco = $1", [ESPACO]);
  await sql("update ans_contratos set lista = '[{\"t\":\"Vistoriar os porta-iscas\"},{\"t\":\"Trocar as placas adesivas\"},{\"t\":\"Aplicar gel nas frestas\"},{\"t\":\"Anotar sinais de infestação\"}]'::jsonb, itens = (select coalesce(jsonb_agg(x || jsonb_build_object('descricao', coalesce((select nome from ans_itens where id = (x ->> 'item_id')::uuid), x ->> 'descricao'))), '[]') from jsonb_array_elements(itens) x) where espaco = $1", [ESPACO]);
  await sql("update ans_notas set texto = 'Levar placas adesivas a mais.' where espaco = $1 and texto = 'Levar o dreno de reserva.'", [ESPACO]);
  await sql("update ans_tarefas set titulo = 'Separar o gel e as iscas das aplicações de hoje' where espaco = $1 and titulo like 'Separar peças%'", [ESPACO]);
  await sql("update ans_tarefas set titulo = 'Preparar o carro para a escola', obs = 'São 12 salas: levar produto para o dia inteiro.', lista = '[{\"t\":\"Abastecer o pulverizador\",\"ok\":true},{\"t\":\"Separar 12 placas adesivas\",\"ok\":false},{\"t\":\"Conferir os EPIs\",\"ok\":false}]'::jsonb where espaco = $1 and titulo like 'Preparar a van%'", [ESPACO]);
  await sql("update ans_modelos set nome = 'Dedetização padrão', dados = dados || '{\"titulo\":\"Dedetização (baratas e formigas)\",\"lista\":[{\"t\":\"Conferir a ficha do local\"},{\"t\":\"Aplicar gel nas frestas\"},{\"t\":\"Orientar o cliente\"}]}'::jsonb where espaco = $1", [ESPACO]);
  await sql("update ans_fornecedores set nome = case nome when 'Distribuidora Polar' then 'Distribuidora Agrovale' when 'Peças do Sul' then 'Casa do Aplicador' else nome end where espaco = $1", [ESPACO]).catch(() => {});
  await sql("update ans_compras set fornecedor = case fornecedor when 'Distribuidora Polar' then 'Distribuidora Agrovale' when 'Peças do Sul' then 'Casa do Aplicador' else fornecedor end where espaco = $1", [ESPACO]).catch(() => {});
  await sql("update ans_lancamentos set favorecido = 'Casa do Aplicador', descricao = 'Reposição de iscas e gel' where espaco = $1 and favorecido = 'Peças do Sul'", [ESPACO]).catch(() => {});
  await sql("update ans_perfis set funcao = case funcao when 'Técnico de instalação' then 'Aplicador' when 'Técnico de manutenção' then 'Aplicador' when 'Gerente da loja' then 'Gerente' when 'Estoquista' then 'Almoxarifado' else funcao end where espaco = $1", [ESPACO]);
  // os "equipamentos" viram locais tratados, com tipo, área e pragas
  const LT = [['Cozinha e depósito', 'Restaurante', '60', 'Baratas, formigas'], ['Recepção e consultórios', 'Clínica ou hospital', '140', 'Baratas'], ['Área externa e lixeiras', 'Padaria ou lanchonete', '80', 'Ratos, baratas'], ['Jardim e salão de festas', 'Condomínio', '420', 'Escorpiões, formigas'], ['Garagem e casa de máquinas', 'Condomínio', '900', 'Ratos'], ['Vestiários', 'Empresa ou escritório', '70', 'Baratas'], ['Salas de aula', 'Escola', '600', 'Baratas, formigas'], ['Depósito de mercadoria', 'Mercado', '250', 'Ratos'], ['Apartamento', 'Apartamento', '75', 'Cupins']];
  const eqs = (await sql('select id from ans_equipamentos where espaco = $1 order by criado, id', [ESPACO])).rows;
  for (const [i, e] of eqs.entries()) { const x = LT[i % LT.length]; await sql("update ans_equipamentos set nome = $2, marca = null, revisar_meses = 3, extra = $3 where id = $1", [e.id, x[0], JSON.stringify({ tipo_local: x[1], area: x[2], pragas: x[3] })]); }
  // aplicações concluídas: dados técnicos e datas que deixam retornos vencendo, um atrasado, certificados vencendo e garantias abertas
  const sv = (await sql("select p.id from ans_pedidos p where p.espaco = $1 and p.tipo = 'servico' and p.etapa = 'concluido' and p.garantia_de is null and p.contrato_id is null and exists (select 1 from ans_pedido_itens pi join ans_itens i on i.id = pi.item_id where pi.pedido_id = p.id and i.tipo = 'servico') order by p.concluido_em desc, p.numero", [ESPACO])).rows;
  const P = [[-82, 90, 90, ['Baratas', 'Formigas'], ['gel', 'po'], 'Gel inseticida', 'Restaurante', 60], [-88, 90, 90, ['Ratos e camundongos'], ['rato'], 'Iscas e porta-iscas', 'Mercado', 250, 'avisado'], [-96, 90, 90, ['Baratas'], ['gel', 'ce'], 'Pulverização', 'Clínica ou hospital', 140],
    [-170, 180, 180, ['Cupins'], ['cupim'], 'Injeção em madeira', 'Apartamento', 75], [-70, 90, 90, ['Escorpiões', 'Aranhas'], ['ce'], 'Pulverização', 'Condomínio', 420], [-20, 90, 90, ['Baratas', 'Formigas'], ['gel', 'po'], 'Gel inseticida', 'Escola', 600],
    [-12, 90, 90, ['Ratos e camundongos'], ['rato'], 'Iscas e porta-iscas', 'Padaria ou lanchonete', 80], [-5, 90, 180, ['Baratas'], ['gel', 'ce'], 'Gel inseticida', 'Empresa ou escritório', 70], [-200, 90, 90, ['Formigas'], ['po'], 'Polvilhamento', 'Casa', 120, 'feito']];
  for (const [i, [d, g, r, pragas, prods, metodo, local_tipo, area, sit]] of P.entries()) {
    const p = sv[i]?.id; if (!p) break;
    await sql("update ans_pedidos set concluido_em = now() + $2 * interval '1 day', etapa_desde = now() + $2 * interval '1 day', responsavel = coalesce(responsavel, $3) where id = $1", [p, d, T1]);
    await api.rpc('dedet_salvar', { p_pedido: p, p: { pragas, produtos: prods.map((k) => PRODUTOS[k]), metodo, local_tipo, area, garantia_dias: g, retorno_dias: r, obs: pragas.includes('Ratos e camundongos') ? 'Porta-iscas numerados no mapa entregue ao cliente. Não mexer nas iscas.' : 'Manter o local fechado por 4 horas depois da aplicação.' } });
    if (sit) { const [x] = (await sql('select id from ans_dedet_retornos where pedido_id = $1', [p])).rows; if (x) await api.rpc('dedet_retorno', { p_retorno: x.id, p_situacao: sit }); }
  }
  // aplicações de hoje e de amanhã: umas já com os dados, outras esperando o aplicador
  const vivos = (await sql("select id, titulo from ans_pedidos where espaco = $1 and tipo = 'servico' and etapa in ('fila','fazendo') and agendado is not null order by agendado", [ESPACO])).rows;
  for (const [i, v] of vivos.slice(0, 4).entries()) if (i !== 2) await api.rpc('dedet_salvar', { p_pedido: v.id, p: { pragas: /Desratiz/.test(v.titulo) ? ['Ratos e camundongos'] : /Escorpi/.test(v.titulo) ? ['Escorpiões'] : /Descupin/.test(v.titulo) ? ['Cupins'] : ['Baratas', 'Formigas'], produtos: i === 0 ? [PRODUTOS.gel] : [], metodo: /Desratiz/.test(v.titulo) ? 'Iscas e porta-iscas' : 'Gel inseticida', garantia_dias: 90, retorno_dias: i === 1 ? 180 : 90 } });
}
