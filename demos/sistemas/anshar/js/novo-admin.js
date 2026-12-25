// Anshar · funções novas de Administração (21/12/2026), cada uma nascida de uma reclamação (pesquisa-2/estoque-financeiro-admin.md).
// Equipe grande (busca, filtro, páginas, mudança em lote, convite por planilha) · A3 permissão por ação · A1 lixeira e zona de perigo
// A6 resumo da semana e favoritos · A7 "Deu problema" com o caminho até o erro, direto no WhatsApp do suporte.
import { esc, $, $$, ico, brl, dataBR, horaBR, hoje, maisDias, plural, janela, confirma, toast, zap, lerCSV, baixarCSV, devagar, num } from './util.js';
import { S, PLANOS, CARGOS, AREAS, pode, tem, lerContexto, planoDe, avatar, funcaoDe, carregar } from './ponte.js';
import { folhaP, tabelaP } from './extra.js';
import { feito, desenhar, filtrando } from './app.js';

const SUPORTE = '5516991500746';
const SEM_LIMITE = 1000000;
const LIVRES = ['vendas', 'servicos', 'estoque', 'financeiro'];
const aqui = (h) => location.hash.startsWith('#/' + h);
const nomePlano = (r) => PLANOS[planoDe(r)]?.nome || '';
const ehDono = () => S.ctx?.cargo === 'dono';
// texto do limite de contas: o plano Operação não tem limite (no banco é 1000000)
export const contasTxt = (n) => (Number(S.ctx.limite) >= SEM_LIMITE ? `${plural(n, 'conta', 'contas')} no plano ${PLANOS[S.ctx.plano].nome}, sem limite de pessoas` : `${n} de ${S.ctx.limite} ${Number(S.ctx.limite) === 1 ? 'conta' : 'contas'} do plano ${PLANOS[S.ctx.plano].nome}`);
export const semLimite = () => Number(S.ctx.limite) >= SEM_LIMITE;

// ============================================================ estilo próprio (o app.html é de todos: o link entra por aqui)
if (typeof document !== 'undefined' && !document.querySelector('link[href$="novo-admin.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'novo-admin.css'; document.head.append(l); }

// ============================================================ A7 · os últimos passos, sem dado da empresa
const PASSOS_K = 'anshar-passos';
const limpa = (t) => String(t || '').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[e-mail]').replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '[código]').replace(/R\$\s?[\d.,]+/g, 'R$ [valor]').replace(/\d[\d.,/:-]*/g, '#').replace(/\s+/g, ' ').trim().slice(0, 70);
const TELAS = { portal: 'Áreas', hoje: 'Hoje', pedidos: 'Pedidos', pedido: 'Um pedido', venda: 'Venda rápida', agenda: 'Agenda', clientes: 'Clientes', cliente: 'Um cliente', itens: 'Produtos e serviços', movimentos: 'Entradas e saídas', caixa: 'Caixa', tarefas: 'Tarefas', entrada: 'Chegou mercadoria', compras: 'Pedidos de compra', fornecedores: 'Fornecedores', ajuda: 'Ajuda', contas: 'Contas', resultado: 'Resultado', ajustes: 'Ajustes', permissoes: 'Permissões por ação', semana: 'Resumo da semana', lixeira: 'Lixeira e zona de perigo' };
// tela atual sem nome de cliente nem código: só o endereço e as chaves do filtro
const telaAgora = () => { const h = location.hash.replace(/^#\/?/, ''), [cam, qs] = h.split('?'), id = cam.split('/')[0] || 'portal', q = new URLSearchParams(qs || ''); const ab = q.get('aba') || q.get('f') || q.get('modo'); return `${TELAS[id] || id}${ab && /^[a-z_-]{1,20}$/.test(ab) ? ` (${ab})` : ''}${cam.includes('/') ? ', aberto um registro' : ''}`; };
const lerPassos = () => { try { return JSON.parse(sessionStorage.getItem(PASSOS_K) || '[]'); } catch { return []; } };
export function anota(t) { const l = lerPassos(), x = { h: new Date().toTimeString().slice(0, 8), t: limpa(t) }; if (!x.t || (l.length && l[l.length - 1].t === x.t)) return; l.push(x); try { sessionStorage.setItem(PASSOS_K, JSON.stringify(l.slice(-15))); } catch { /* sem espaço */ } }
let ultimaTela = '';
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => { anota('abriu ' + telaAgora()); const h = location.hash.replace(/^#\//, ''); if (!h.startsWith('semana')) ultimaTela = h; });
  // só botões de ação (o texto deles é genérico: Salvar, Restaurar). Link, item de lista e título de janela podem ter nome de cliente: não entram
  document.addEventListener('click', (e) => { const b = e.target.closest?.('button[data-a], button[type=submit], [data-fecha]'); if (!b || b.closest('dialog.dp')) return; const t = (b.textContent || '').trim(); if (t && t.length <= 40) anota(`tocou “${t}”`); else if (b.dataset.a) anota(`tocou no botão ${b.dataset.a}`); }, true);
  document.addEventListener('submit', (e) => { anota(e.target.closest('dialog') ? 'confirmou uma janela' : `salvou um formulário${e.target.dataset.f ? ` (${e.target.dataset.f})` : ''}`); }, true);
  window.addEventListener('error', (e) => anota('erro no aparelho: ' + (e.message || 'sem mensagem')));
  window.addEventListener('unhandledrejection', (e) => anota('erro: ' + (e.reason?.message || e.reason || '')));
}

// ============================================================ coisas que ficam em todas as telas: botão "Deu problema?", aviso da empresa marcada para apagar e o que a pessoa pode fazer
let ACOES = null, chave = '', vendo = false;
export const posso = (k) => !ACOES || ACOES[k] !== false;
const lerAcoes = async () => { const k = `${S.espaco}|${S.ctx?.eu}|${S.ctx?.plano}|${S.ctx?.cargo}`; if (!S.ctx?.eu || !S.api || k === chave) return; chave = k; try { ACOES = await S.api.quieto.rpc('minhas_acoes', { p_espaco: S.espaco }); } catch { ACOES = null; } enfeita(); };
function enfeita() {
  if (typeof document === 'undefined') return; const b = document.body;
  b.toggleAttribute('data-sem-exportar', !!ACOES && ACOES.exportar === false);
  const aj = $('.lado .ajuda') || $('a.ajuda[data-rota=ajuda]');
  if (aj && !$('[data-dp]', aj.parentElement)) { const x = document.createElement('button'); x.type = 'button'; x.className = 'dp-lado'; x.dataset.dp = ''; x.innerHTML = `${ico('urgente')}<span>Deu problema?</span>`; aj.after(x); }
  const t = $('#tela'), z = $('#zona-aviso');
  if (t && ACOES?.apagar_em && pode('admin')) { if (!z) { const d = document.createElement('div'); d.id = 'zona-aviso'; d.className = 'zona-aviso'; d.setAttribute('role', 'alert'); t.before(d); } $('#zona-aviso').innerHTML = `${ico('urgente')}<span>A empresa está marcada para ser apagada em ${dataBR(ACOES.apagar_em)}.</span>${ehDono() ? '<a href="#/lixeira?aba=zona">Cancelar</a>' : ''}`; }
  else if (z) z.remove();
}
if (typeof document !== 'undefined') {
  new MutationObserver(() => { if (vendo) return; vendo = true; requestAnimationFrame(() => { vendo = false; if (S.ctx?.eu) { if (`${S.espaco}|${S.ctx.eu}|${S.ctx.plano}|${S.ctx.cargo}` !== chave) lerAcoes(); else enfeita(); } }); }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-dp]')) { e.preventDefault(); deuProblema(); } });
}

// ============================================================ A7 · "Deu problema"
const navegador = () => {
  const u = navigator.userAgent, m = (re) => (u.match(re) || [])[1];
  const nav = m(/Edg\/(\d+)/) ? `Edge ${m(/Edg\/(\d+)/)}` : m(/OPR\/(\d+)/) ? `Opera ${m(/OPR\/(\d+)/)}` : m(/SamsungBrowser\/(\d+)/) ? `Samsung Internet ${m(/SamsungBrowser\/(\d+)/)}` : m(/Firefox\/(\d+)/) ? `Firefox ${m(/Firefox\/(\d+)/)}` : m(/Chrome\/(\d+)/) ? `Chrome ${m(/Chrome\/(\d+)/)}` : m(/Version\/(\d+).*Safari/) ? `Safari ${m(/Version\/(\d+).*Safari/)}` : 'outro navegador';
  const so = /iPhone|iPad|iPod/.test(u) ? `iPhone/iPad ${(m(/OS (\d+)_/) || '')}`.trim() : /Android/.test(u) ? `Android ${m(/Android (\d+)/) || ''}`.trim() : /Windows NT 10/.test(u) ? 'Windows 10 ou 11' : /Windows/.test(u) ? 'Windows antigo' : /Mac OS X/.test(u) ? 'Mac' : /CrOS/.test(u) ? 'Chromebook' : /Linux/.test(u) ? 'Linux' : 'outro sistema';
  return { nav, so };
};
async function conexao() {
  const c = navigator.connection || {}, l = [navigator.onLine ? 'com internet' : 'SEM internet'];
  if (c.effectiveType) l.push(`rede ${c.effectiveType}`); if (c.downlink) l.push(`${String(c.downlink).replace('.', ',')} Mbps`); if (c.rtt) l.push(`${c.rtt} ms de atraso`); if (c.saveData) l.push('modo economia de dados');
  let resp = 'não testada'; const t0 = performance.now();
  try { await Promise.race([S.api.quieto.rpc('minhas_acoes', { p_espaco: S.espaco }), new Promise((_, n) => setTimeout(() => n(new Error('demorou')), 8000))]); resp = `${Math.round(performance.now() - t0)} ms`; } catch (e) { resp = e.message === 'demorou' ? 'mais de 8 segundos' : 'falhou'; }
  return `${l.join(', ')}. Resposta do sistema: ${resp}`;
}
export async function textoProblema(oQue = '') {
  const { nav, so } = navegador(), p = lerPassos(), inst = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const erros = $$('#avisos .aviso.erro').map((x) => limpa(x.textContent)).filter(Boolean);
  return [`Deu problema no Anshar${S.demo ? ' (demonstração)' : ''}`, oQue.trim() ? `O que aconteceu: ${oQue.trim().slice(0, 400)}` : null,
    `Tela: ${telaAgora()}`, erros.length ? `Aviso na tela: ${erros.join(' / ')}` : null,
    `Últimos passos:\n${p.length ? p.slice(-10).map((x, i) => `${i + 1}. ${x.h} ${x.t}`).join('\n') : 'nenhum anotado'}`,
    `Aparelho: ${so}, ${nav}, tela ${screen.width}x${screen.height} (janela ${innerWidth}x${innerHeight}), ${navigator.maxTouchPoints > 0 ? 'com toque' : 'sem toque'}, ${inst ? 'instalado' : 'no navegador'}`,
    `Conexão: ${await conexao()}`,
    `Plano ${PLANOS[S.ctx?.plano]?.nome || '?'}, conta do tipo ${CARGOS[S.ctx?.cargo] || '?'}. Código da empresa: ${String(S.espaco || '').slice(0, 8)}`,
    `Quando: ${dataBR(hoje())} ${new Date().toTimeString().slice(0, 5)}`].filter(Boolean).join('\n');
}
export function deuProblema() {
  janela({ titulo: 'Deu problema', botao: 'Mandar no WhatsApp', largo: true, corpo: `<p>Uma pessoa do suporte recebe a tela em que você está, os últimos passos, o aparelho e a internet. Não precisa gravar vídeo nem tirar print.</p>
    <label>O que aconteceu (se quiser)<textarea name="oque" rows="2" maxlength="400" placeholder="Ex.: cliquei em Salvar e nada aconteceu"></textarea></label>
    <label>O que vai na mensagem<textarea name="texto" rows="11" maxlength="3000" data-dp-t readonly>Juntando as informações…</textarea></label>
    <p class="dica">Não vão nomes de clientes, valores, telefones nem e-mails: números e e-mails viram #. Confira antes de mandar.</p><div class="opcoes"><button type="button" class="bt" data-dp-c>${ico('ok')}Copiar o texto</button></div>`,
  aoAbrir(d) { d.classList.add('dp'); const t = $('[data-dp-t]', d), o = $('[name=oque]', d); let base = ''; textoProblema().then((x) => { base = x; t.value = x; }); o.oninput = devagar(async () => { t.value = await textoProblema(o.value); }, 300);
    $('[data-dp-c]', d).onclick = async () => { try { await navigator.clipboard.writeText(t.value); toast('Texto copiado'); } catch { t.removeAttribute('readonly'); t.select(); toast('Selecionei o texto: copie com Ctrl+C', 'erro'); } }; void base; },
  async envia(x) { const t = await textoProblema(x.oque || ''); zap(SUPORTE, t); toast('Abrindo o WhatsApp do suporte'); } });
}

// ============================================================ 1 · equipe grande: lista do banco, com busca, filtro, páginas e mudança em lote
const PAG = 50;
const E = { q: '', area: '', cargo: '', un: '', pular: 0, r: null, ctx: null, marc: new Set(), lendo: false, erro: '' };
export async function lerEq() {
  E.ctx = S.ctx; E.lendo = true;
  try { E.r = await S.api.quieto.rpc('equipe_lista', { p_espaco: S.espaco, p_texto: E.q || null, p_area: E.area || null, p_cargo: E.cargo || null, p_unidade: E.un || null, p_pular: E.pular, p_qtd: PAG }); E.erro = ''; } catch (e) { E.erro = e.message; }
  E.lendo = false; if (aqui('ajustes') && (!location.hash.includes('aba=') || location.hash.includes('aba=equipe'))) filtrando();
}
const recarrega = devagar(() => { E.pular = 0; lerEq(); }, 250);
const chaveP = (p) => p.id || p.email;
const linha = (p, todas) => {
  const conv = p.convite, dono = p.cargo === 'dono', k = chaveP(p), sim = (a) => (a === 'admin' ? ['dono', 'admin'].includes(p.cargo) : (p.areas || []).includes(a));
  return `<tr class="${conv ? 'apagado' : ''}"><td class="eq-x">${dono ? '' : `<input type="checkbox" data-eqx="${esc(k)}" aria-label="Marcar ${esc(p.nome)}" ${E.marc.has(k) ? 'checked' : ''}>`}</td><td><span class="com-av">${conv ? '' : avatar(p.id)}<span>${esc(p.nome)}<small>${esc(p.email)}</small></span></span></td>
    <td data-l="Tipo">${CARGOS[p.cargo]}${p.funcao && p.funcao !== CARGOS[p.cargo] ? `<small>${esc(p.funcao)}</small>` : ''}${p.so_meus ? '<small>só o que é dela</small>' : ''}${dono ? '<small>conta principal</small>' : conv ? '<small>esperando a pessoa entrar</small>' : ''}</td>
    <td data-l="Áreas" class="eq-ar">${['dono', 'admin'].includes(p.cargo) ? 'Todas, e administra' : p.cargo === 'tecnico' ? 'Serviços no nome dele' : LIVRES.filter(sim).map((a) => AREAS[a][0]).join(', ') || 'Nenhuma'}</td>
    ${todas ? `<td data-l="Unidades">${p.unidades ? p.unidades.map((u) => esc(S.D.unidades.find((x) => x.id === u)?.nome || '')).join(', ') : 'Todas'}</td>` : ''}
    <td class="ac eq-ac"><span class="eq-bts">${conv ? `<button class="link" data-a="reconvida" data-e="${esc(p.email)}">Enviar de novo</button><button class="link perigo" data-a="cancelaConv" data-e="${esc(p.email)}">Cancelar</button>`
      : `${dono && p.id !== S.ctx.eu ? '' : `<button class="link" data-a="perfil" data-id="${p.id}">Perfil</button><button class="link" data-a="pessoa" data-id="${p.id}">Mudar acesso</button>`}${!dono && p.id !== S.ctx.eu ? `<button class="link perigo" data-a="tira" data-id="${p.id}">Tirar</button>` : ''}${S.ctx.equipe.some((x) => x.id === p.id) ? `<button class="link" data-a="maisP" data-id="${p.id}">Mais</button>` : ''}`}</span></td></tr>`;
};
const opcoesLote = () => {
  const us = S.D.unidades.filter((u) => u.ativa), l = [['', 'Escolha o que mudar']];
  l.push(['cargo:gerente', 'Tipo de conta: Gerente'], ['cargo:equipe', 'Tipo de conta: Equipe']); if (tem('cargos')) l.push(['cargo:tecnico', 'Tipo de conta: Técnico']); if (ehDono()) l.push(['cargo:admin', 'Tipo de conta: Administrador']);
  LIVRES.forEach((a) => l.push([`poe:${a}`, `Pôr na área ${AREAS[a][0]}`])); LIVRES.forEach((a) => l.push([`tira:${a}`, `Tirar da área ${AREAS[a][0]}`]));
  if (tem('unidades') && us.length > 1) { l.push(['un:todas', 'Unidade: todas']); us.forEach((u) => l.push([`un:${u.id}`, `Unidade: só ${u.nome}`])); }
  l.push(['funcao', 'Mudar a função (ex.: Vendedor externo)']);
  return l.map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('');
};
export function equipeHTML() {
  if (E.ctx !== S.ctx && !E.lendo) lerEq(); // conta criada, mudada ou tirada: a lista busca de novo
  const r = E.r, us = S.D.unidades.filter((u) => u.ativa), todas = us.length > 1, n = r ? r.todos : S.ctx.equipe.length + (S.ctx.convites || []).length;
  const fil = `<div class="filtros eq-filtros"><label class="so-leitor" for="eq-q">Buscar pessoa</label><input id="eq-q" type="search" data-eq="q" value="${esc(E.q)}" placeholder="Buscar por nome, e-mail ou função" autocomplete="off">
    <label class="so-leitor" for="eq-a">Área</label><select id="eq-a" data-eq="area"><option value="">Todas as áreas</option>${[...LIVRES, 'admin'].map((a) => `<option value="${a}" ${E.area === a ? 'selected' : ''}>${AREAS[a][0]}</option>`).join('')}</select>
    <label class="so-leitor" for="eq-c">Tipo de conta</label><select id="eq-c" data-eq="cargo"><option value="">Todos os tipos</option>${[['admin', 'Administrador'], ['gerente', 'Gerente'], ['equipe', 'Equipe'], ...(tem('cargos') ? [['tecnico', 'Técnico']] : []), ['convite', 'Esperando entrar']].map(([v, t]) => `<option value="${v}" ${E.cargo === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
    ${todas ? `<label class="so-leitor" for="eq-u">Unidade</label><select id="eq-u" data-eq="un"><option value="">Todas as unidades</option>${us.map((u) => `<option value="${u.id}" ${E.un === u.id ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select>` : ''}</div>`;
  const lote = E.marc.size ? `<div class="lote" role="region" aria-label="Mudar várias pessoas"><b>${plural(E.marc.size, 'pessoa marcada', 'pessoas marcadas')}</b><label class="so-leitor" for="eq-m">O que mudar</label><select id="eq-m" data-eqm>${opcoesLote()}</select><button class="bt bt-pri bt-mini" data-a="eqAplica">Aplicar</button><button class="link" data-a="eqLimpa">Desmarcar</button></div>` : '';
  const corpo = E.erro ? `<p class="vazio">${esc(E.erro)}</p>` : !r ? '<p class="nada">Buscando…</p>' : !r.linhas.length ? '<p class="vazio">Ninguém com esse filtro.</p>'
    : `<div class="rola"><table class="tab eq-tab"><thead><tr><th class="eq-x"><input type="checkbox" data-eqpag aria-label="Marcar todos desta página" ${r.linhas.filter((p) => p.cargo !== 'dono').every((p) => E.marc.has(chaveP(p))) ? 'checked' : ''}></th><th>Conta</th><th>Tipo</th><th>Áreas</th>${todas ? '<th>Unidades</th>' : ''}<th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${r.linhas.map((p) => linha(p, todas)).join('')}</tbody></table></div>
      <nav class="eq-pag" aria-label="Páginas"><span>${r.total ? `${E.pular + 1} a ${Math.min(E.pular + PAG, r.total)} de ${r.total}` : ''}${r.total > r.linhas.length && r.total !== E.marc.size ? ` · <button class="link" data-a="eqTodas">Marcar as ${r.total} do filtro</button>` : ''}</span><span><button class="bt bt-mini" data-a="eqPag" data-v="-1" ${E.pular ? '' : 'disabled'}>Anteriores</button><button class="bt bt-mini" data-a="eqPag" data-v="1" ${E.pular + PAG < r.total ? '' : 'disabled'}>Próximas</button></span></nav>`;
  return `<p>${contasTxt(n)}. Cada pessoa entra com a própria conta e só vê o que estiver marcado.${!semLimite() && S.ctx.equipe.length > S.ctx.limite ? ' <span class="deve">Quem passou do limite só consegue ver.</span>' : ''}</p>${fil}${lote}${corpo}${tem('cargos') ? '' : `<p class="dica">Conta presa a uma unidade e conta de técnico, que vê só os serviços dele, fazem parte do plano ${PLANOS.operacao.nome}.</p>`}`;
}
export function digitaEq(t) { if (t.dataset.eq !== 'q') return false; E.q = t.value; recarrega(); return true; }
export function mudaEq(t) {
  if (t.dataset.eq) { if (t.dataset.eq !== 'q') { E[t.dataset.eq] = t.value; E.pular = 0; lerEq(); } return true; }
  if (t.dataset.eqx !== undefined) { if (t.checked) E.marc.add(t.dataset.eqx); else E.marc.delete(t.dataset.eqx); filtrando(); return true; }
  if (t.matches('[data-eqpag]')) { E.r.linhas.filter((p) => p.cargo !== 'dono').forEach((p) => (t.checked ? E.marc.add(chaveP(p)) : E.marc.delete(chaveP(p)))); filtrando(); return true; }
  return t.matches('[data-eqm]');
}
const mostraErros = (titulo, l) => janela({ titulo, botao: '', corpo: `<ul class="lista-s">${l.map((x) => `<li><b>${esc(x.nome || x.titulo || '')}</b><span>${esc(x.erro)}</span></li>`).join('')}</ul>` });
export const acoesEq = {
  eqPag(b) { E.pular = Math.max(0, E.pular + Number(b.dataset.v) * PAG); lerEq(); },
  eqLimpa() { E.marc.clear(); filtrando(); },
  async eqTodas() { const r = await S.api.rpc('equipe_lista', { p_espaco: S.espaco, p_texto: E.q || null, p_area: E.area || null, p_cargo: E.cargo || null, p_unidade: E.un || null, p_so_ids: true }); r.ids.forEach((x) => E.marc.add(x)); filtrando(); },
  async eqAplica() {
    const v = $('[data-eqm]')?.value; if (!v) throw new Error('Escolha o que mudar.'); const [k, x] = v.split(':'), n = E.marc.size;
    let p, frase;
    if (k === 'funcao') { const f = await new Promise((ok) => { const j = janela({ titulo: `Função de ${plural(n, 'pessoa', 'pessoas')}`, botao: 'Mudar a função', corpo: '<label>Função na empresa<input name="f" maxlength="40" required autofocus placeholder="Ex.: Vendedor externo"></label>', envia(d) { ok(d.f.trim()); } }); j.d.addEventListener('close', () => ok(null)); }); if (!f) return; p = { funcao: f }; frase = `Função: ${f}`; }
    else { p = k === 'cargo' ? { cargo: x } : k === 'poe' ? { poe_area: x } : k === 'tira' ? { tira_area: x } : { unidades: x === 'todas' ? null : [x] }; frase = $('[data-eqm]').selectedOptions[0].textContent;
      if (!(await confirma(`Mudar ${plural(n, 'pessoa', 'pessoas')}?`, `${frase}. A conta principal e quem você não pode mudar ficam como estão.`, 'Mudar agora', false))) return; }
    const r = await S.api.rpc('mudar_varias', { p_espaco: S.espaco, p_quem: [...E.marc], p }); E.marc.clear(); await lerContexto(); await lerEq();
    toast(`${plural(r.mudou, 'pessoa mudada', 'pessoas mudadas')}${r.erros.length ? `, ${r.erros.length} ficaram como estavam` : ''}`); if (r.erros.length) mostraErros('Quem não mudou', r.erros);
  },
  eqPlanilha() { convitePlanilha(); },
  eqModelo() { baixarCSV('modelo-convites.csv', [{ nome: 'Maria Souza', 'e-mail': 'maria@suaempresa.com.br', cargo: 'Equipe', areas: 'vendas', unidade: 'todas', funcao: 'Vendedora' }, { nome: 'João Lima', 'e-mail': 'joao@suaempresa.com.br', cargo: 'Gerente', areas: 'vendas, financeiro', unidade: '', funcao: '' }, { nome: 'Ana Reis', 'e-mail': 'ana@suaempresa.com.br', cargo: 'Técnico', areas: '', unidade: '', funcao: 'Técnica de instalação' }]); },
};
// convite por planilha: confere tudo no banco antes; mostra o erro de cada linha; convida só as certas
function convitePlanilha() {
  let linhas = null, res = null;
  const pega = (o, ...k) => { for (const x of k) if (o[x] != null && o[x] !== '') return o[x]; return ''; };
  janela({ titulo: 'Convidar por planilha', botao: 'Convidar as linhas certas', largo: true, corpo: `<p>Uma linha por pessoa, com as colunas <b>nome</b>, <b>e-mail</b>, <b>cargo</b>, <b>áreas</b>, <b>unidade</b> e <b>função</b>. Cargo: Administrador, Gerente, Equipe ou Técnico. Áreas: vendas, serviços, estoque, financeiro (separe com vírgula). Unidade em branco é todas.</p>
    <div class="opcoes"><label class="bt">${ico('chegou')}Escolher a planilha<input type="file" accept=".csv,text/csv,.txt" data-pl class="so-leitor"></label><button type="button" class="bt" data-mod>${ico('baixar')}Baixar o modelo</button></div><p class="dica">No Excel, salve como “CSV”. Até 1.000 pessoas de uma vez. Nada é enviado antes de você confirmar.</p><div data-res></div>`,
  aoAbrir(d) {
    $('[data-mod]', d).onclick = () => acoesEq.eqModelo();
    $('[data-pl]', d).onchange = async (e) => { const a = e.target.files[0]; if (!a) return; const box = $('[data-res]', d); box.innerHTML = '<p class="nada">Conferindo…</p>';
      try { const l = lerCSV(await a.text()); if (!l.length) throw new Error('A planilha está vazia.'); if (l.length > 1000) throw new Error(`A planilha tem ${l.length} linhas. Mande até 1.000 de cada vez.`);
        linhas = l.map((o) => ({ nome: pega(o, 'nome', 'nome completo'), email: pega(o, 'e-mail', 'email', 'e mail'), cargo: pega(o, 'cargo', 'tipo', 'tipo de conta'), areas: pega(o, 'areas', 'area'), unidade: pega(o, 'unidade', 'unidades', 'loja'), funcao: pega(o, 'funcao') }));
        res = await S.api.rpc('convidar_lote', { p_espaco: S.espaco, p_linhas: linhas }); const er = res.linhas.filter((x) => !x.ok);
        box.innerHTML = `<p class="eq-soma"><b class="ok-t">${plural(res.certas, 'linha certa', 'linhas certas')}</b>${er.length ? ` · <b class="deve">${plural(er.length, 'linha com erro', 'linhas com erro')}</b>: arrume na planilha e mande de novo só elas.` : ''}</p><div class="rola eq-conf"><table class="tab"><thead><tr><th>Linha</th><th>Pessoa</th><th>Fica como</th><th>Resultado</th></tr></thead><tbody>${res.linhas.map((x) => `<tr class="${x.ok ? '' : 'eq-err'}"><td data-l="Linha">${x.n + 1}</td><td><b>${esc(x.nome || 'sem nome')}</b><small>${esc(x.email)}</small></td><td data-l="Fica como">${CARGOS[x.cargo] || ''}${x.areas?.length && !['admin', 'tecnico'].includes(x.cargo) ? `<small>${x.areas.map((a) => AREAS[a]?.[0]).join(', ')}</small>` : ''}${x.funcao ? `<small>${esc(x.funcao)}</small>` : ''}</td><td data-l="Resultado">${x.ok ? `${ico('ok')} Certa${x.aviso ? `<small>${esc(x.aviso)}</small>` : ''}` : `<span class="deve">${esc(x.erro)}</span>`}</td></tr>`).join('')}</tbody></table></div><p class="dica">A linha 1 da planilha é o cabeçalho: a primeira pessoa está na linha 2.</p>`;
      } catch (x) { linhas = null; box.innerHTML = `<p class="erro">${esc(x.message)}</p>`; } };
  },
  async envia() {
    if (!linhas || !res) throw new Error('Escolha a planilha primeiro.'); if (!res.certas) throw new Error('Nenhuma linha certa para convidar.');
    const r = await S.api.rpc('convidar_lote', { p_espaco: S.espaco, p_linhas: linhas, p_enviar: true }); const ok = r.linhas.filter((x) => x.ok).map((x) => x.email); let falhou = 0;
    if (!S.demo && S.sb) for (let i = 0; i < ok.length; i += 5) await Promise.all(ok.slice(i, i + 5).map((email) => S.sb.functions.invoke('nexo-convite', { body: { acao: 'enviar', espaco: S.espaco, email } }).then((x) => { if (x.error || x.data?.enviado === false) falhou++; }).catch(() => { falhou++; })));
    await lerContexto(); E.pular = 0; await lerEq();
    toast(S.demo ? `${plural(r.enviadas, 'conta criada', 'contas criadas')}. Na empresa de verdade cada pessoa recebe o e-mail para criar a senha.` : `${plural(r.enviadas, 'convite enviado', 'convites enviados')}${falhou ? `. ${falhou} e-mails não saíram: use Enviar de novo` : ''}.`, falhou ? 'erro' : '');
  } });
}

// ============================================================ 2 · A3 permissão por ação
const ACAO = [
  ['cancelar', 'Cancelar pedido', 'O sistema recusa o cancelamento e pede alguém da gestão.', 'banco'],
  ['apagar', 'Apagar registro', 'Tarefa, recado, foto, aviso do mural, conta lançada à mão, fornecedor, equipamento, modelo e folga.', 'banco'],
  ['desconto', 'Desconto máximo', 'Acima disso o pedido não salva. Baixar o preço do cadastro também conta como desconto.', 'banco'],
  ['prazo', 'Vender a prazo', 'Sem isso, a pessoa só recebe na hora (Pix, dinheiro ou cartão).', 'banco'],
  ['caixa', 'Abrir e fechar o caixa', 'Receber continua liberado com o caixa aberto por outra pessoa.', 'banco'],
  ['custo', 'Ver custo e lucro', 'Custo dos produtos e a tela Resultado. Some também do pedido e do cadastro.', 'banco'],
  ['exportar', 'Baixar planilhas', 'Some o botão de baixar planilha. O que está na tela continua visível para quem pode ver.', 'tela'],
];
const CG = () => [['gerente', 'Gerente'], ['equipe', 'Equipe'], ...(tem('cargos') ? [['tecnico', 'Técnico']] : [])];
let RG = null;
const lerRegras = async () => { try { RG = await S.api.rpc('regras_ler', { p_espaco: S.espaco }); } catch (e) { RG = { erro: e.message }; } if (aqui('permissoes')) desenhar(true); };
const sel = (nome, v, herda) => `<select name="${nome}" aria-label="${esc(nome)}">${herda ? `<option value="" ${v == null ? 'selected' : ''}>Como o cargo</option>` : ''}<option value="1" ${v === true || (!herda && v == null) ? 'selected' : ''}>Pode</option><option value="0" ${v === false ? 'selected' : ''}>Não pode</option></select>`;
const campoDesc = (nome, v, herda) => `<span class="pm-pct"><input name="${nome}" inputmode="decimal" maxlength="6" value="${v == null ? '' : String(v).replace('.', ',')}" placeholder="${herda ? 'cargo' : String(S.cfg.desconto_max ?? 10).replace('.', ',')}" aria-label="${esc(nome)}"><span>%</span></span>`;
const juntaRegras = (d, pref) => { const o = {}; ACAO.forEach(([k]) => { const v = d[`${pref}${k}`]; if (v == null || v === '') return; o[k] = k === 'desconto' ? num(v) : v === '1'; }); return o; };
const resumoRegra = (r) => ACAO.filter(([k]) => r[k] != null).map(([k, n]) => (k === 'desconto' ? `desconto até ${String(r[k]).replace('.', ',')}%` : `${r[k] ? '' : 'não '}${n.toLowerCase()}`)).join(', ');
function regraPessoa(p) {
  const r = RG.pessoas.find((x) => x.id === p.id)?.regras || {};
  janela({ titulo: `Exceção para ${p.nome}`, botao: 'Salvar exceção', largo: true, corpo: `<p>Vale só para esta pessoa e passa por cima do cargo ${CARGOS[p.cargo]}. “Como o cargo” segue a regra geral.</p><div class="pm-lista">${ACAO.map(([k, n, d]) => `<div class="pm-linha"><span><b>${n}</b><small>${d}</small></span>${k === 'desconto' ? campoDesc('p_' + k, r[k], true) : sel('p_' + k, r[k], true)}</div>`).join('')}</div>`,
    async envia(d) { await S.api.rpc('regras_salvar', { p_espaco: S.espaco, p_alvo: 'pessoa:' + p.id, p_regras: juntaRegras(d, 'p_') }); await lerRegras(); chave = ''; toast(`Exceção de ${p.nome} salva`); } });
}
const permissoes = {
  entra() { RG = null; if (tem('financeiro') && pode('admin')) lerRegras(); },
  render() {
    const cab = `<header class="cab"><h1>Permissões por ação</h1>${tem('financeiro') ? '<div class="cab-dir"><button class="bt" data-a="pmPessoa">' + ico('clientes') + 'Exceção para uma pessoa</button></div>' : ''}</header>`;
    if (!tem('financeiro')) return `${cab}<div class="vazio"><p>Escolha, por cargo ou por pessoa, quem pode cancelar pedido, apagar, dar desconto até quanto, vender a prazo, mexer no caixa, ver custo e lucro e baixar planilha. O sistema confere de verdade, não só esconde o botão.</p><p>Faz parte do plano ${nomePlano('financeiro')}, R$ ${PLANOS[planoDe('financeiro')].mensal} por mês.</p>${pode('dono') ? '<a class="bt bt-pri" href="#/ajustes?aba=plano">Ver os planos</a>' : ''}</div>`;
    if (!RG) return `${cab}<p class="nada">Buscando…</p>`; if (RG.erro) return `${cab}<p class="vazio">${esc(RG.erro)}</p>`;
    const cg = CG(), v = (c, k) => RG.cargos[c]?.[k];
    return `${cab}<p>Administrador sempre pode tudo. Para os outros cargos, escolha o que cada um faz. Sem marcar nada, fica como era: pode.</p>
      <form data-f="pmCargos" class="pm-form"><div class="rola"><table class="tab pm-tab"><thead><tr><th>Ação</th>${cg.map(([, n]) => `<th>${n}</th>`).join('')}</tr></thead><tbody>${ACAO.map(([k, n, d, q]) => `<tr><td><b>${n}</b><small>${d}</small><span class="etq ${q === 'banco' ? 'e-pronto' : ''}">${q === 'banco' ? 'O sistema recusa' : 'Só some o botão'}</span></td>${cg.map(([c, cn]) => `<td data-l="${cn}">${k === 'desconto' ? campoDesc(`${c}_${k}`, v(c, k), false) : sel(`${c}_${k}`, v(c, k), false)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="pm-fim"><button class="bt bt-pri" type="submit">Salvar permissões</button><p class="dica">Desconto em branco: vale o limite da empresa (${String(S.cfg.desconto_max ?? 10).replace('.', ',')}%), em Dados da empresa.</p></div></form>
      <section class="bloco-p pm-ex"><h2>Exceções por pessoa</h2>${RG.pessoas.length ? `<ul class="lista-s">${RG.pessoas.map((p) => `<li><span><b>${esc(p.nome)}</b><small>${CARGOS[p.cargo]}: ${esc(resumoRegra(p.regras))}</small></span><span><button class="link" data-a="pmMuda" data-id="${p.id}">Mudar</button><button class="link perigo" data-a="pmTira" data-id="${p.id}">Tirar exceção</button></span></li>`).join('')}</ul>` : '<p class="dica">Ninguém com regra própria. Use quando uma pessoa precisa de mais ou de menos que o cargo dela, como o vendedor de confiança que pode dar 15%.</p>'}</section>`;
  },
  envia: {
    async pmCargos(d) {
      for (const [c] of CG()) { const o = {}; ACAO.forEach(([k]) => { const x = d[`${c}_${k}`]; if (k === 'desconto') { if (x !== '' && x != null) o.desconto = num(x); } else if (x === '0') o[k] = false; }); await S.api.rpc('regras_salvar', { p_espaco: S.espaco, p_alvo: 'cargo:' + c, p_regras: o }); }
      chave = ''; await lerRegras(); toast('Permissões salvas');
    },
  },
  acoes: {
    pmPessoa() {
      const l = S.ctx.equipe.filter((p) => !['dono', 'admin'].includes(p.cargo));
      janela({ titulo: 'Exceção para uma pessoa', botao: '', corpo: `<label>Buscar pessoa<input type="search" data-pmq placeholder="Nome ou e-mail" autofocus autocomplete="off"></label><ul class="lista-s pm-acha" data-pml></ul>`,
        aoAbrir(d, fecha) { const q = $('[data-pmq]', d), ul = $('[data-pml]', d), mostra = () => { const t = q.value.trim().toLowerCase(), a = l.filter((p) => !t || `${p.nome} ${p.email}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))).slice(0, 8); ul.innerHTML = a.length ? a.map((p) => `<li><button type="button" class="link" data-id="${p.id}">${esc(p.nome)}</button><small>${CARGOS[p.cargo]} · ${esc(p.email)}</small></li>`).join('') : '<li class="dica">Ninguém com esse nome (administrador já pode tudo).</li>'; };
          q.oninput = mostra; mostra(); ul.onclick = (e) => { const b = e.target.closest('[data-id]'); if (!b) return; fecha(); regraPessoa(l.find((p) => p.id === b.dataset.id)); }; } });
    },
    pmMuda(b) { const p = RG.pessoas.find((x) => x.id === b.dataset.id); regraPessoa({ ...p, ...(S.ctx.equipe.find((x) => x.id === p.id) || {}) }); },
    async pmTira(b) { const p = RG.pessoas.find((x) => x.id === b.dataset.id); if (!(await confirma(`Tirar a exceção de ${p.nome}?`, 'A pessoa volta a seguir a regra do cargo.', 'Tirar exceção'))) return; await S.api.rpc('regras_salvar', { p_espaco: S.espaco, p_alvo: 'pessoa:' + p.id, p_regras: {} }); chave = ''; await lerRegras(); toast('Exceção tirada'); },
  },
};

// ============================================================ 3 · A1 lixeira de 30 dias e zona de perigo
const TIPOS = { tarefas: 'Tarefa', notas: 'Recado', fotos: 'Foto', equipamentos: 'Equipamento', fornecedores: 'Fornecedor', modelos: 'Modelo de pedido', mural: 'Aviso do mural', ausencias: 'Folga ou falta', lancamentos: 'Conta lançada' };
const MASSA = { contas: ['Contas lançadas à mão, ainda em aberto', 'Não entram contas de pedido nem as de Todo mês.'], tarefas: ['Tarefas já feitas', 'As que ainda faltam ficam.'], recados: ['Recados nos pedidos e clientes', 'Pelo dia em que foram escritos.'], mural: ['Avisos do mural', 'Pelo dia em que foram publicados.'] };
const L = { aba: 'lixeira', q: '', tipo: '', pular: 0, r: null, marc: new Set(), z: null, m: { tipo: 'tarefas', de: maisDias(hoje(), -365), ate: maisDias(hoje(), -30) }, previa: null };
const lerLix = async () => { try { L.r = await S.api.quieto.rpc('lixeira', { p_espaco: S.espaco, p_texto: L.q || null, p_tabela: L.tipo || null, p_pular: L.pular }); } catch (e) { L.r = { erro: e.message }; } if (aqui('lixeira')) filtrando(); };
const lerZona = async () => { try { L.z = await S.api.rpc('zona_estado', { p_espaco: S.espaco }); } catch (e) { L.z = { erro: e.message }; } if (aqui('lixeira')) desenhar(true); };
const recarregaL = devagar(() => { L.pular = 0; lerLix(); }, 250);
const diasFalta = (q) => Math.max(0, 30 - Math.floor((Date.now() - new Date(q)) / 864e5));
const digitarNome = (titulo, aviso, botao) => new Promise((ok) => {
  const j = janela({ titulo, botao, perigo: true, corpo: `${aviso}<label>Para confirmar, digite o nome da empresa: <b>${esc(S.cfg.nome)}</b><input name="nome" required autocomplete="off" autofocus data-zn></label>`,
    aoAbrir(d) { const i = $('[data-zn]', d), b = $('[type=submit]', d), v = () => { b.disabled = i.value.trim().replace(/\s+/g, ' ').toLowerCase() !== S.cfg.nome.trim().replace(/\s+/g, ' ').toLowerCase(); }; i.oninput = v; v(); },
    envia(d) { ok(d.nome); } });
  j.d.addEventListener('close', () => ok(null));
});
const recarregaTabelas = async (ts) => { const l = [...new Set(ts)].filter((t) => Array.isArray(S.D[t])); if (l.length) await carregar(...l); };
const lixeira = {
  entra({ q }) { L.aba = q.get('aba') === 'zona' ? 'zona' : 'lixeira'; L.r = null; L.marc.clear(); L.previa = null; lerLix(); lerZona(); },
  render() {
    const cab = `<header class="cab"><h1>Lixeira e zona de perigo</h1></header><div class="abas" role="group" aria-label="Lixeira e zona de perigo">${[['lixeira', 'Lixeira'], ['zona', 'Zona de perigo']].map(([k, n]) => `<button data-a="lxAba" data-v="${k}" aria-pressed="${L.aba === k}">${n}</button>`).join('')}</div>`;
    return cab + (L.aba === 'zona' ? zonaHTML() : lixHTML());
  },
  digita(t) { if (t.matches('[data-lq]')) { L.q = t.value; recarregaL(); } },
  muda(t) {
    if (t.matches('[data-lt]')) { L.tipo = t.value; L.pular = 0; lerLix(); } else if (t.dataset.lx !== undefined) { if (t.checked) L.marc.add(t.dataset.lx); else L.marc.delete(t.dataset.lx); filtrando(); }
    else if (t.matches('[data-lpag]')) { (L.r?.linhas || []).forEach((x) => (t.checked ? L.marc.add(String(x.id)) : L.marc.delete(String(x.id)))); filtrando(); }
    else if (t.dataset.zm) { L.m[t.dataset.zm] = t.value; L.previa = null; desenhar(true); }
  },
  acoes: {
    lxAba(b) { history.replaceState(null, '', `#/lixeira${b.dataset.v === 'zona' ? '?aba=zona' : ''}`); L.aba = b.dataset.v; desenhar(true); },
    lxPag(b) { L.pular = Math.max(0, L.pular + Number(b.dataset.v) * 50); lerLix(); },
    async lxVolta(b) { await restaura(b.dataset.id ? [b.dataset.id] : [...L.marc]); },
    async zPrevia() { const { tipo, de, ate } = L.m; L.previa = await S.api.rpc('zona_previa', { p_espaco: S.espaco, p_tipo: tipo, p_de: de, p_ate: ate }); desenhar(true); },
    async zApaga() {
      const { tipo, de, ate } = L.m, n = L.previa?.n || 0; if (!n) throw new Error('Nada para apagar nesse período.');
      const nome = await digitarNome(`Apagar ${plural(n, 'registro', 'registros')}?`, `<p class="deve">${esc(MASSA[tipo][0])} de ${dataBR(de)} a ${dataBR(ate)}: ${plural(n, 'registro some', 'registros somem')} das telas.</p><p>Ficam 30 dias na lixeira: dá para pôr de volta até ${dataBR(maisDias(hoje(), 30))}. Depois disso, somem de vez.</p>`, `Apagar ${n}`);
      if (!nome) return; const r = await S.api.rpc('zona_apagar', { p_espaco: S.espaco, p_tipo: tipo, p_de: de, p_ate: ate, p_nome: nome }); L.previa = null; await recarregaTabelas([{ contas: 'lancamentos', recados: 'notas' }[tipo] || tipo]); lerLix(); await feito(`${plural(r, 'registro foi', 'registros foram')} para a lixeira`);
    },
    async zEmpresa() {
      const z = L.z, c = z.conta, lista = [['pedidos', 'pedidos e orçamentos'], ['clientes', 'clientes'], ['itens', 'produtos e serviços'], ['contas', 'contas e pagamentos'], ['movimentos', 'movimentos de estoque'], ['tarefas', 'tarefas'], ['fotos', 'fotos'], ['pessoas', 'contas de acesso (menos a sua)']].filter(([k]) => Number(c[k]) > 0);
      const nome = await digitarNome('Apagar a empresa inteira?', `<p class="deve">Tudo o que a ${esc(S.cfg.nome)} tem no Anshar vai sumir:</p><ul class="lista-s zona-some">${lista.map(([k, n]) => `<li><b>${Number(c[k]).toLocaleString('pt-BR')}</b><span>${n}</span></li>`).join('')}</ul><p>Fica marcado para daqui a 30 dias (${dataBR(maisDias(hoje(), 30))}). Até lá dá para cancelar, e todos os administradores veem o aviso. <a href="#/ajustes?aba=exportar">Baixe a cópia completa</a> antes.</p>`, 'Marcar para apagar');
      if (!nome) return; const d = await S.api.rpc('apagar_empresa', { p_espaco: S.espaco, p_nome: nome }); chave = ''; await lerZona(); toast(`A empresa será apagada em ${dataBR(d)}`, 'erro');
    },
    async zCancela() { await S.api.rpc('cancelar_apagar', { p_espaco: S.espaco }); chave = ''; await lerZona(); toast('Pedido cancelado. Nada vai ser apagado.'); },
  },
};
async function restaura(ids) {
  if (!ids.length) throw new Error('Marque o que vai voltar.'); const tabs = (L.r?.linhas || []).filter((x) => ids.includes(String(x.id))).map((x) => x.tabela);
  const r = await S.api.rpc('restaurar', { p_espaco: S.espaco, p_ids: ids.map(Number) }); L.marc.clear(); await recarregaTabelas(tabs); await lerLix();
  toast(`${plural(r.voltou, 'item voltou', 'itens voltaram')} para o lugar`); if (r.erros.length) mostraErros('O que não voltou', r.erros);
}
function lixHTML() {
  const r = L.r; if (r?.erro) return `<p class="vazio">${esc(r.erro)}</p>`;
  const tipos = Object.entries(r?.por_tipo || {});
  const fil = `<div class="filtros"><label class="so-leitor" for="lq">Buscar na lixeira</label><input id="lq" type="search" data-lq value="${esc(L.q)}" placeholder="Buscar pelo nome do que foi apagado"><label class="so-leitor" for="lt">Tipo</label><select id="lt" data-lt><option value="">Tudo</option>${tipos.map(([k, n]) => `<option value="${k}" ${L.tipo === k ? 'selected' : ''}>${TIPOS[k] || k} (${n})</option>`).join('')}</select></div>`;
  const lote = L.marc.size ? `<div class="lote"><b>${plural(L.marc.size, 'item marcado', 'itens marcados')}</b><button class="bt bt-pri bt-mini" data-a="lxVolta">Restaurar os marcados</button></div>` : '';
  const corpo = !r ? '<p class="nada">Buscando…</p>' : !r.linhas.length ? `<p class="vazio">${L.q || L.tipo ? 'Nada com esse filtro.' : 'A lixeira está vazia. O que alguém apagar fica aqui por 30 dias.'}</p>`
    : `<div class="rola"><table class="tab lx-tab"><thead><tr><th class="eq-x"><input type="checkbox" data-lpag aria-label="Marcar todos desta página"></th><th>O que era</th><th>Quem apagou</th><th>Quando</th><th>Some em</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${r.linhas.map((x) => `<tr><td class="eq-x"><input type="checkbox" data-lx="${x.id}" aria-label="Marcar ${esc(x.titulo)}" ${L.marc.has(String(x.id)) ? 'checked' : ''}></td><td><b>${esc(x.titulo || 'Sem nome')}</b><small>${TIPOS[x.tabela] || x.tabela}${x.lote ? ', apagado em massa' : ''}</small></td><td data-l="Quem apagou">${esc(x.quem_nome || 'Sistema')}</td><td data-l="Quando">${dataBR(x.quando)} ${horaBR(x.quando)}</td><td data-l="Some em">${plural(diasFalta(x.quando), 'dia', 'dias')}</td><td class="ac"><button class="link" data-a="lxVolta" data-id="${x.id}">Restaurar</button></td></tr>`).join('')}</tbody></table></div>
    <nav class="eq-pag" aria-label="Páginas"><span>${L.pular + 1} a ${Math.min(L.pular + 50, r.total)} de ${r.total}</span><span><button class="bt bt-mini" data-a="lxPag" data-v="-1" ${L.pular ? '' : 'disabled'}>Anteriores</button><button class="bt bt-mini" data-a="lxPag" data-v="1" ${L.pular + 50 < r.total ? '' : 'disabled'}>Próximas</button></span></nav>`;
  return `<p>O que alguém apaga fica 30 dias aqui, com o nome de quem apagou. Restaurar põe de volta com tudo como estava. Pedido não se apaga: cancela, e o cancelado continua no histórico.</p>${fil}${lote}${corpo}`;
}
function zonaHTML() {
  const z = L.z; if (!z) return '<p class="nada">Buscando…</p>'; if (z.erro) return `<p class="vazio">${esc(z.erro)}</p>`;
  const so = z.dono ? '' : `<p class="dica zona-so">${ico('cadeado')}Só a conta principal (${esc(z.dono_nome || 'administrador principal')}) apaga em massa ou apaga a empresa.</p>`, p = L.previa, m = L.m;
  const marcada = z.apagar_em ? `<div class="zona-marcada" role="alert">${ico('urgente')}<div><b>A empresa será apagada em ${dataBR(z.apagar_em)}.</b><p>Depois desse dia, pedidos, clientes, contas e o resto somem de vez.</p></div>${z.dono ? '<button class="bt bt-pri" data-a="zCancela">Cancelar e manter tudo</button>' : ''}</div>` : '';
  return `${marcada}${so}<section class="bloco-p zona-b"><h2>Apagar em massa</h2><p>Para limpar o que ficou velho. Vai para a lixeira, com 30 dias para voltar.</p>
    <div class="filtros"><label>O que<select data-zm="tipo" ${z.dono ? '' : 'disabled'}>${Object.entries(MASSA).map(([k, [n]]) => `<option value="${k}" ${m.tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>De<input type="date" data-zm="de" value="${m.de}" ${z.dono ? '' : 'disabled'}></label><label>Até<input type="date" data-zm="ate" value="${m.ate}" ${z.dono ? '' : 'disabled'}></label></div>
    <p class="dica">${esc(MASSA[m.tipo][1])}</p>${z.dono ? `<div class="opcoes"><button class="bt" data-a="zPrevia">${ico('olho')}Ver quantos são</button>${p ? `<button class="bt bt-perigo" data-a="zApaga" ${p.n ? '' : 'disabled'}>Apagar ${plural(p.n, 'registro', 'registros')}</button>` : ''}</div>${p ? (p.n ? `<p>Por exemplo: ${p.exemplos.map((x) => `“${esc(x)}”`).join(', ')}${p.n > p.exemplos.length ? ' e outros' : ''}.</p>` : '<p class="dica">Nada nesse período.</p>') : ''}` : ''}</section>
    <section class="bloco-p zona-b zona-emp"><h2>Apagar a empresa</h2><p>Some tudo o que a empresa tem no Anshar: ${Number(z.conta.pedidos).toLocaleString('pt-BR')} pedidos, ${Number(z.conta.clientes).toLocaleString('pt-BR')} clientes, ${Number(z.conta.contas).toLocaleString('pt-BR')} contas e ${Number(z.conta.itens).toLocaleString('pt-BR')} produtos e serviços. Para evitar engano, fica marcado 30 dias antes de acontecer.</p>${z.dono && !z.apagar_em ? `<button class="bt bt-perigo" data-a="zEmpresa">${ico('x')}Apagar a empresa</button>` : ''}</section>`;
}

// ============================================================ 4 · A6 resumo da semana do dono e relatórios favoritos
const W = { ini: null, r: null, fav: null };
const segunda = (d) => { const x = new Date(d + 'T12:00:00'), w = (x.getDay() + 6) % 7; return maisDias(d, -w); };
const lerSemana = async () => { try { W.r = await S.api.rpc('resumo_semana', { p_espaco: S.espaco, p_ini: W.ini }); } catch (e) { W.r = { erro: e.message }; } if (aqui('semana')) desenhar(true); };
const lerFav = async () => { try { W.fav = await S.api.quieto.listar('favoritos', { eq: { usuario: S.ctx.eu }, ordem: [['criado']] }); } catch { W.fav = []; } if (aqui('semana')) desenhar(true); };
const pct = (a, b) => (Number(b) > 0 ? Math.round(((Number(a) - Number(b)) * 100) / Number(b)) : null);
const FAVS = () => [['contas?aba=receber', 'A receber', 'financeiro'], ['contas?aba=pagar', 'A pagar', 'financeiro'], ['contas?aba=previsao', 'Previsão do caixa', 'financeiro'], ['clientes?f=devendo', 'Quem está devendo', 'financeiro'], ['resultado', 'Resultado do mês', 'resultado'], ['itens?f=acabando', 'O que comprar', 'estoque'], ['itens?f=parados', 'Produtos parados', 'estoque'], ['pedidos', 'Pedidos', null], ['agenda', 'Agenda', 'agenda'], ['ajustes?aba=historico', 'Histórico de mudanças', 'historico'], ['caixa', 'Caixa', null]].filter((x) => !x[2] || tem(x[2]));
const FAV_OK = /^[a-z][a-z0-9_-]{0,30}(\/[0-9a-z-]{1,40})?(\?[A-Za-z0-9_=&%.,+-]*)?$/;
export function textoSemana(r = W.r) {
  const v = r.vendas, a = r.antes, d = pct(v.total, a.total), L2 = [`*Resumo da semana · ${r.empresa}*`, `${dataBR(r.ini)} a ${dataBR(r.fim)}`, '',
    `Vendas entregues: ${brl(v.total)} em ${plural(v.n, 'pedido', 'pedidos')}${d != null ? ` (${d >= 0 ? '+' : ''}${d}% sobre a semana anterior)` : ''}`,
    `Recebido: ${brl(r.recebido)}`, `Pago: ${brl(r.pago)}`,
    `A receber vencido: ${brl(r.vencido.total)}${r.vencido.n ? ` em ${plural(r.vencido.n, 'conta', 'contas')}` : ''}`, ...r.vencido.lista.slice(0, 3).map((x) => `  · ${x.nome}: ${brl(x.valor)}`),
    `Pedidos atrasados: ${r.atrasados.n}`, ...r.atrasados.lista.slice(0, 3).map((x) => `  · Nº ${x.numero} ${x.titulo}`),
    ...(r.estoque ? [`Estoque acabando: ${plural(r.estoque.n, 'produto', 'produtos')}`, ...r.estoque.lista.slice(0, 3).map((x) => `  · ${x.nome}`)] : []),
    ...(r.gente.length ? ['Quem mais vendeu:', ...r.gente.slice(0, 3).map((x, i) => `  ${i + 1}. ${x.nome}: ${brl(x.total)}`)] : []),
    `Orçamentos sem resposta: ${r.orcamentos.n}${r.orcamentos.parados ? ` (${r.orcamentos.parados} há mais de 3 dias)` : ''}`];
  return L2.join('\n');
}
const fato = (t, v, s, h) => `<div class="sm-fato${h ? ' sm-link' : ''}">${h ? `<a href="#/${h}">` : ''}<dt>${t}</dt><dd>${v}</dd>${s ? `<dd class="nota">${s}</dd>` : ''}${h ? '</a>' : ''}</div>`;
const semana = {
  entra() { W.r = null; W.fav = null; W.ini ||= segunda(hoje()); lerSemana(); lerFav(); },
  render() {
    const r = W.r, esta = W.ini === segunda(hoje());
    const cab = `<header class="cab"><h1>Resumo da semana</h1>${r && !r.erro ? `<div class="cab-dir"><button class="bt" data-a="smImprime">${ico('imprimir')}Imprimir</button><button class="bt bt-pri" data-a="smZap">${ico('zap')}Mandar no WhatsApp</button></div>` : ''}</header>`;
    const nav = `<div class="sm-nav"><button class="bt bt-mini" data-a="smVai" data-v="-7">${ico('voltar')}Semana anterior</button><b>${r && !r.erro ? `${dataBR(r.ini)} a ${dataBR(r.fim)}` : ''}</b>${esta ? '' : `<button class="bt bt-mini" data-a="smVai" data-v="7">Próxima semana</button><button class="link" data-a="smVai" data-v="0">Voltar para esta</button>`}</div>`;
    const fav = `<section class="bloco-p sm-fav"><h2>Relatórios favoritos <button class="bt bt-mini" data-a="favNovo">${ico('mais')}Guardar favorito</button></h2>${!W.fav ? '<p class="nada">Buscando…</p>' : W.fav.length ? `<ul class="sm-favs">${W.fav.map((f) => `<li><a class="bt" href="#/${esc(f.endereco)}">${ico('olho')}${esc(f.nome)}</a><button class="bt-ico" data-a="favTira" data-id="${f.id}" aria-label="Tirar ${esc(f.nome)} dos favoritos">${ico('x')}</button></li>`).join('')}</ul>` : '<p class="dica">Guarde as telas com filtro que você abre sempre, como “A receber vencido” ou “O que comprar”. Ficam aqui, a um clique.</p>'}</section>`;
    if (!r) return `${cab}${nav}<p class="nada">Montando o resumo…</p>${fav}`; if (r.erro) return `${cab}<p class="vazio">${esc(r.erro)}</p>${fav}`;
    const d = pct(r.vendas.total, r.antes.total), fin = tem('financeiro');
    return `${cab}${nav}<dl class="contas-mes sm-fatos">${fato('Vendeu', brl(r.vendas.total), `${plural(r.vendas.n, 'pedido entregue', 'pedidos entregues')}${d != null ? `, <span class="${d >= 0 ? 'ok-t' : 'deve'}">${d >= 0 ? '+' : ''}${d}%</span> sobre a anterior` : ''}`, 'pedidos')}
      ${fato('Recebeu', brl(r.recebido), `pagou ${brl(r.pago)}`, fin ? 'contas?aba=pagas' : '')}${fato('A receber vencido', `<span class="${Number(r.vencido.total) ? 'deve' : ''}">${brl(r.vencido.total)}</span>`, plural(r.vencido.n, 'conta', 'contas'), fin ? 'contas?aba=receber' : '')}
      ${fato('Pedidos atrasados', `<span class="${r.atrasados.n ? 'deve' : ''}">${r.atrasados.n}</span>`, 'passaram do prazo ou da hora marcada', 'pedidos')}${r.estoque ? fato('Estoque acabando', String(r.estoque.n), 'no mínimo ou abaixo', 'itens?f=acabando') : ''}${fato('Orçamentos sem resposta', String(r.orcamentos.n), r.orcamentos.parados ? `${r.orcamentos.parados} há mais de 3 dias` : brl(r.orcamentos.total), 'pedidos')}</dl>
      <div class="sm-cols"><section class="bloco-p"><h2>Quem mais vendeu</h2>${r.gente.length ? `<ol class="sm-rank">${r.gente.map((x) => `<li><span>${esc(x.nome || 'Sem nome')}</span><b>${brl(x.total)}</b><small>${plural(x.n, 'pedido', 'pedidos')}</small></li>`).join('')}</ol>` : '<p class="dica">Nenhum pedido entregue na semana.</p>'}</section>
      <section class="bloco-p"><h2>Quem está devendo</h2>${r.vencido.lista.length ? `<ul class="lista-s">${r.vencido.lista.map((x) => `<li><span><b>${esc(x.nome)}</b><small>vencido desde ${dataBR(x.desde)}</small></span><b>${brl(x.valor)}</b></li>`).join('')}</ul>` : '<p class="dica">Ninguém com conta vencida.</p>'}</section>
      <section class="bloco-p"><h2>Pedidos atrasados</h2>${r.atrasados.lista.length ? `<ul class="lista-s">${r.atrasados.lista.map((x) => `<li><span><b>Nº ${x.numero} ${esc(x.titulo)}</b><small>${esc(x.cliente || 'sem cliente')}${x.desde ? `, desde ${dataBR(x.desde)}` : ''}</small></span></li>`).join('')}</ul>` : '<p class="dica">Nada atrasado.</p>'}</section>
      ${r.estoque ? `<section class="bloco-p"><h2>Estoque acabando</h2>${r.estoque.lista.length ? `<ul class="lista-s">${r.estoque.lista.map((x) => `<li><span><b>${esc(x.nome)}</b><small>mínimo ${Number(x.minimo).toLocaleString('pt-BR')}</small></span><b>${Number(x.saldo).toLocaleString('pt-BR')}</b></li>`).join('')}</ul>` : '<p class="dica">Nada no mínimo.</p>'}</section>` : ''}
      ${r.unidades ? `<section class="bloco-p"><h2>Por unidade</h2><ul class="lista-s">${r.unidades.map((x) => `<li><span>${esc(x.nome)}</span><b>${brl(x.total)}</b></li>`).join('')}</ul></section>` : ''}</div>
      <p class="dica">${plural(r.clientes_novos, 'cliente novo', 'clientes novos')} na semana. O resumo vale para todas as unidades.</p>${fav}`;
  },
  acoes: {
    smVai(b) { const v = Number(b.dataset.v); W.ini = v ? maisDias(W.ini, v) : segunda(hoje()); W.r = null; desenhar(true); lerSemana(); },
    smImprime() { const r = W.r; folhaP('Resumo da semana', `${dataBR(r.ini)} a ${dataBR(r.fim)}`, `${tabelaP([['Resumo'], ['Valor', 1]], [['Vendas entregues', `${brl(r.vendas.total)} (${r.vendas.n})`], ['Semana anterior', `${brl(r.antes.total)} (${r.antes.n})`], ['Recebido', brl(r.recebido)], ['Pago', brl(r.pago)], ['A receber vencido', brl(r.vencido.total)], ['Pedidos atrasados', String(r.atrasados.n)], ...(r.estoque ? [['Estoque acabando', String(r.estoque.n)]] : []), ['Orçamentos sem resposta', String(r.orcamentos.n)], ['Clientes novos', String(r.clientes_novos)]])}${r.gente.length ? tabelaP([['Quem mais vendeu'], ['Pedidos', 1], ['Total', 1]], r.gente.map((x) => [esc(x.nome || ''), String(x.n), brl(x.total)])) : ''}${r.vencido.lista.length ? tabelaP([['Quem está devendo'], ['Desde'], ['Valor', 1]], r.vencido.lista.map((x) => [esc(x.nome), dataBR(x.desde), brl(x.valor)])) : ''}${r.atrasados.lista.length ? tabelaP([['Pedido atrasado'], ['Cliente']], r.atrasados.lista.map((x) => [`Nº ${x.numero} ${esc(x.titulo)}`, esc(x.cliente || '')])) : ''}`); },
    smZap() {
      const dono = S.ctx.equipe.find((p) => p.cargo === 'dono'), tel = localStorage.getItem('anshar-zap-resumo') || S.D.perfis?.find((x) => x.usuario === (ehDono() ? S.ctx.eu : dono?.id))?.telefone || '';
      janela({ titulo: 'Mandar o resumo no WhatsApp', botao: 'Abrir o WhatsApp', corpo: `<label>WhatsApp de quem recebe<input name="tel" inputmode="tel" maxlength="30" value="${esc(tel)}" placeholder="(16) 99999-9999" required></label><label>Mensagem<textarea name="t" rows="12" maxlength="3500">${esc(textoSemana())}</textarea></label><p class="dica">O número fica guardado neste aparelho para a próxima semana.</p>`,
        envia(d) { const n = d.tel.replace(/\D/g, ''); if (n.length < 10) throw new Error('Confira o número com DDD.'); try { localStorage.setItem('anshar-zap-resumo', d.tel.trim()); } catch { /* ok */ } zap(d.tel, d.t); } });
    },
    favNovo() {
      const ult = ultimaTela && FAV_OK.test(ultimaTela) ? ultimaTela : ultimaTela.split('?')[0];
      janela({ titulo: 'Guardar favorito', botao: 'Guardar', corpo: `<label>Qual tela<select name="end">${ult && FAV_OK.test(ult) ? `<option value="${esc(ult)}">A última que abri (${esc(telaDe(ult))})</option>` : ''}${FAVS().map(([h, n]) => `<option value="${h}">${n}</option>`).join('')}</select></label><label>Nome no botão<input name="nome" maxlength="60" placeholder="Ex.: Vencidos do mês"></label><p class="dica">Dica: abra a tela, deixe o filtro do jeito que você usa e volte aqui. A primeira opção guarda ela exatamente assim.</p>`,
        async envia(d) { const n = d.nome.trim() || FAVS().find((x) => x[0] === d.end)?.[1] || telaDe(d.end); await S.api.inserir('favoritos', { nome: n.slice(0, 60), endereco: d.end }); await lerFav(); toast('Favorito guardado'); } });
    },
    async favTira(b) { await S.api.apagar('favoritos', b.dataset.id); await lerFav(); },
  },
};
const telaDe = (h) => { const [c, q] = h.split('?'), id = c.split('/')[0], a = new URLSearchParams(q || '').get('aba') || new URLSearchParams(q || '').get('f'); return `${TELAS[id] || id}${a ? `, ${a}` : ''}`; };

// ============================================================ o que entra no app
export const rotas = {
  permissoes: ['Permissões por ação', 'cadeado', permissoes],
  semana: ['Resumo da semana', 'resultado', semana],
  lixeira: ['Lixeira e zona de perigo', 'urgente', lixeira],
};
export const menu = [['semana', 'Resumo da semana', 'resultado'], ['permissoes', 'Permissões por ação', 'cadeado', 'financeiro'], ['lixeira', 'Lixeira e zona de perigo', 'urgente']];

// ============================================================ dados de exemplo: empresa grande no plano Operação
export async function demo(api, { ESPACO, id, plano, qtos, db }) {
  const H = hoje(), sql = (q, a = []) => db.query(q, a), dono = id(9, 0);
  if (plano === 'operacao') {
    const N = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabriela', 'Hugo', 'Íris', 'Júlio', 'Larissa', 'Mateus', 'Natália', 'Otávio', 'Paula', 'Renato', 'Sabrina', 'Tiago', 'Vânia', 'Wesley'];
    const SN = ['Almeida', 'Barbosa', 'Cardoso', 'Duarte', 'Esteves', 'Ferraz', 'Gomes', 'Henriques', 'Moreira', 'Teixeira', 'Rocha', 'Vieira'];
    const F = [['Vendedor externo', ['vendas']], ['Atendimento', ['vendas']], ['Estoquista', ['estoque']], ['Compras', ['estoque', 'financeiro']], ['Auxiliar financeiro', ['financeiro']], ['Vendedor de balcão', ['vendas']]];
    const un = (await api.listar('unidades')).filter((u) => u.ativa).map((u) => u.id);
    for (let i = 0; i < 160; i++) {
      const [fn, ar] = F[i % F.length], nome = `${N[i % N.length]} ${SN[(i * 7) % SN.length]}${i >= N.length * 2 ? ` ${SN[(i * 5 + 3) % SN.length]}` : ''}`;
      await sql("insert into nexo_membros (espaco, usuario, email, papel, criado, permissoes) values ($1,$2,$3,'membro',now() - $4 * interval '1 day',$5) on conflict do nothing",
        [ESPACO, id(8, i), `${nome.split(' ')[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}.${i}@exemplo.invalid`, 60 - (i % 50), JSON.stringify({ ans_nome: nome, ans_cargo: i % 23 === 0 ? 'gerente' : 'equipe', ans_areas: ar, ...(un.length > 1 && i % 4 === 1 ? { ans_unidades: [un[i % un.length]] } : {}) })]);
      await sql('insert into ans_perfis (espaco, usuario, funcao) values ($1,$2,$3) on conflict do nothing', [ESPACO, id(8, i), fn]).catch(() => {});
    }
    for (let i = 0; i < 12; i++) await sql("insert into nexo_convites (espaco, email, papel, permissoes) values ($1,$2,'membro',$3) on conflict do nothing", [ESPACO, `contratado${i + 1}@exemplo.invalid`, JSON.stringify({ ans_nome: `Contratado ${N[(i + 5) % N.length]} ${SN[i % SN.length]}`, ans_cargo: 'equipe', ans_areas: ['vendas'] })]);
    await api.rpc('regras_salvar', { p_espaco: ESPACO, p_alvo: 'pessoa:' + id(8, 0), p_regras: { desconto: 15 } });
    await api.rpc('regras_salvar', { p_espaco: ESPACO, p_alvo: 'pessoa:' + id(8, 6), p_regras: { prazo: false, desconto: 3 } });
  }
  if (plano !== 'essencial') await api.rpc('regras_salvar', { p_espaco: ESPACO, p_alvo: 'cargo:tecnico', p_regras: { desconto: 0, prazo: false } }).catch(() => {});
  // lixeira com o que foi apagado nos últimos dias
  const apaga = async (t, cols, vals, dias, quem) => { const k = Object.keys(cols); const r = await sql(`insert into ans_${t} (espaco, ${k}) values ($1, ${k.map((_, i) => '$' + (i + 2))}) returning id`, [ESPACO, ...k.map((x) => cols[x])]); await sql(`delete from ans_${t} where id = $1`, [r.rows[0].id]); await sql('update ans_lixeira set quando = now() - $2 * interval \'1 day\', apagado_por = $3 where registro = $1', [r.rows[0].id, dias, quem]); void vals; };
  await apaga('tarefas', { titulo: 'Ligar para o síndico do Edifício Aurora', prazo: maisDias(H, -3) }, null, 2, id(9, Math.min(1, qtos - 1)));
  await apaga('tarefas', { titulo: 'Conferir garantia do compressor', prazo: maisDias(H, -9) }, null, 6, id(9, Math.min(2, qtos - 1)));
  await apaga('mural', { texto: 'Reunião de equipe na sexta às 8h' }, null, 11, dono);
  if (plano !== 'essencial') await apaga('lancamentos', { tipo: 'saida', descricao: 'Aluguel do depósito (lançado em dobro)', categoria: 'Aluguel', valor: 1800, vencimento: maisDias(H, 4) }, null, 1, dono);
  await apaga('tarefas', { titulo: 'Trocar o filtro da van', prazo: maisDias(H, -20) }, null, 24, id(9, Math.min(1, qtos - 1)));
  // favoritos da dona
  for (const [n, e] of [['Quem está devendo', 'clientes?f=devendo'], ['A receber', 'contas?aba=receber'], ...(plano !== 'essencial' ? [['O que comprar', 'itens?f=acabando']] : [])]) await sql('insert into ans_favoritos (espaco, usuario, nome, endereco) values ($1,$2,$3,$4)', [ESPACO, dono, n, e]);
}
