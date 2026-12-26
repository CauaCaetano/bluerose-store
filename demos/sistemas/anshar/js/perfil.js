// Anshar · questionário da primeira entrada e o sistema montado para a empresa.
// O administrador responde uma vez; o menu, o portal, as palavras e os campos passam a ser os do ramo dele.
// Esconder não é bloquear: toda tela continua abrindo pelo endereço. As regras ficam em perfil-regras.js.
import { esc, ico, toast, hoje, maisDias, diaDe, brl, plural } from './util.js';
import { S, AREAS, pode, minhasAreas, aoReceber } from './dados.js';
import { moldura, desenhar } from './app.js';
import { acabando } from './avisos.js';
import { avisosDedet } from './novo-dedetizacao.js'; // dedetização: licença, documento do RT e produto vencendo
import { avisosRefri } from './refrigeracao.js'; // refrigeração: ART ou TRT vencendo ou bloqueando o PMOC
import { trocaMenu } from './rapido.js';
import { PERGUNTAS, RAMOS, PRESETS, comPreset, montar, escondida, areasFora, campos, motivo, dicionario, trocar, guardaDados, inicioDe, passosDe, extrasDe, fixa, TERMOS, doRamo } from './perfil-regras.js';

const q = new URLSearchParams(location.search);
let MENU = {}, R = {}, dic = null, obs = null, guarda = null;
// o app passa o menu e as rotas uma vez, para a lista de telas
export function ligarPerfil(menu, rotas) { MENU = menu; R = rotas; if (!document.querySelector('link[href="perfil.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="perfil.css">'); }

const P = () => S.perfil || null, R0 = () => (P() && !P().respostas?.pulou ? P().respostas : null);
export const ramo = () => R0()?.ramo || null;
const href = (x) => (Array.isArray(x) ? x[0] : x);
// usado pelo menu (app.js) e pelo portal (t-portal.js)
export const visivel = (x) => doRamo(href(x), ramo()) && (!P() || !escondida(href(x), P().escondidas || []));
export const areaVisivel = (k) => k === 'admin' || !P() || (!areasFora(R0()).includes(k) && (MENU[k] || []).some(visivel));

// ---------------------------------------------------------------- ler e aplicar
export async function lerPerfil() {
  S.perfil = null; S.perfilD = { contratos: [] };
  try { S.perfil = await S.api.rpc('perfil_ler', { p_espaco: S.espaco }); } catch (e) { console.warn('perfil não leu:', e.message); }
  // demonstração: ?ramo=refrigeracao abre já montado para o ramo; ?primeira=1 abre como se nunca tivesse respondido
  if (S.demo && q.get('primeira')) S.perfil = null;
  else if (S.demo && RAMOS[q.get('ramo')] && P()?.ramo !== q.get('ramo')) { const r = comPreset(q.get('ramo')); S.perfil = { ramo: r.ramo, respostas: r, escondidas: montar(r) }; try { S.perfil = await gravarNoBanco(S.perfil); } catch { /* quem entrou não é administrador: vale só nesta tela */ } }
  await lerDedet();
  if (ramo() && inicioDe(ramo()).numeros.includes('pmocVencendo')) try { S.perfilD.contratos = await S.api.listar('contratos', { eq: { situacao: 'ativo' }, cols: 'id,proxima,fim,titulo', limite: 1000 }); } catch { /* sem plano de contratos */ }
  aplicar();
}
// dedetização: aplicações e retornos do início (novo-dedetizacao.js lê de novo depois de cada mudança)
export async function lerDedet() { if (ramo() !== 'dedetizacao') return; try { S.perfilD.dedet = await S.api.rpc('dedet_painel', { p_espaco: S.espaco }); } catch { S.perfilD.dedet = { aplicacoes: [], retornos: [] }; } }
const gravarNoBanco = (p) => S.api.rpc('perfil_gravar', { p_espaco: S.espaco, p_ramo: p.ramo || null, p_respostas: p.respostas, p_escondidas: p.escondidas });

// palavras do ramo só no texto da interface: títulos, menu, botões, colunas, rótulos, placeholders, abas e avisos.
// O que veio do banco (título que o cliente digitou, nome, descrição, observação) fica como está, onde quer que apareça:
// todo retorno do banco passa por guarda.add (dados.js, aoReceber) e a troca pula esses trechos. Campos de digitar e [data-sem-termos] nem entram.
const PULA = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE']);
aoReceber((r) => guarda?.add(r));
// a cópia em memória também conta (o que entrou sem passar pelo banco agora, como a fila sem internet)
const colher = () => { if (!guarda) return; for (const k of Object.keys(S.D || {})) guarda.add(S.D[k]); guarda.add([S.ctx, S.cfg, S.recados, S.resumo, S.perfilD, S.plano]); };
export const trocaTela = (t) => (guarda ? guarda.troca(t) : t);
function trocaEm(raiz) {
  if (!dic || !raiz) return;
  const faz = (n) => { if (n.nodeType === 3) { const p = n.parentElement; if (!p || PULA.has(p.tagName) || p.closest('[data-sem-termos],[contenteditable],.quebra')) return; const t = trocaTela(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t; return; }
    if (n.nodeType !== 1 || n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || n.closest('[data-sem-termos]')) return;
    for (const a of ['placeholder', 'aria-label', 'title']) { const v = n.getAttribute?.(a); if (v) { const t = trocaTela(v); if (t !== v) n.setAttribute(a, t); } } };
  if (raiz.nodeType === 3) return faz(raiz); faz(raiz); const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); while (w.nextNode()) faz(w.currentNode);
}
function vigiar() {
  obs?.disconnect(); obs = null; if (!dic) return;
  obs = new MutationObserver((ms) => { obs.disconnect(); try { colher(); for (const m of ms) { if (m.type === 'characterData') trocaEm(m.target); else m.addedNodes.forEach(trocaEm); } const t = trocaTela(document.title); if (t !== document.title) document.title = t; } finally { obs.observe(document.body, { childList: true, subtree: true, characterData: true }); } });
  colher(); trocaEm(document.body); obs.observe(document.body, { childList: true, subtree: true, characterData: true });
}
export function aplicar() {
  const b = document.body, r = R0(); b.className.split(' ').filter((c) => c.startsWith('pf-')).forEach((c) => b.classList.remove(c)); campos(r).forEach((c) => b.classList.add(c));
  if (r?.ramo) b.dataset.ramo = r.ramo; else delete b.dataset.ramo; dic = r ? dicionario(r.ramo) : null; guarda = dic ? guardaDados(dic) : null; vigiar();
}

// ---------------------------------------------------------------- questionário em tela cheia
let st = null; // { passo, r, esc }
export function talvezQuestionario() { if (pode('admin') && !P() && (!S.demo || q.get('primeira'))) abrirQuestionario(); }
// demonstração com ?primeira=1: o questionário aparece na hora e a empresa abre por trás, já com os exemplos do ramo escolhido
let espera = null; // { ramo(valor), pronto: Promise }
export function questionarioNaHora(pronto) { let ramo; const r = new Promise((ok) => { ramo = ok; }); espera = { ramo, pronto: pronto(r) }; espera.pronto.catch(() => {}); abrirQuestionario({}, document.documentElement); const k = q.get('ramo'); if (RAMOS[k]) { st.r = comPreset(k); st.passo = 1; pinta(); espera.ramo(k); } return espera.pronto; }
export const questionarioAberto = () => !!document.getElementById('questionario');
export function abrirQuestionario(antes = R0(), onde = document.body) {
  document.getElementById('questionario')?.remove();
  st = { passo: 0, r: antes ? { ...antes } : {}, esc: null };
  const d = document.createElement('dialog'); d.id = 'questionario'; d.className = 'qz'; d.setAttribute('aria-labelledby', 'qz-t'); onde.append(d);
  d.addEventListener('cancel', (e) => e.preventDefault()); d.addEventListener('click', clique); d.addEventListener('input', (e) => { if (e.target.id === 'qz-falta') st.falta = e.target.value; }); d.showModal(); pinta();
}
const total = PERGUNTAS.length + 1;
function pinta() {
  const d = document.getElementById('questionario'); if (!d) return; const n = st.passo, fim = n >= PERGUNTAS.length, pg = PERGUNTAS[n];
  const topo = `<header class="qz-topo"><div class="qz-marca"><b>Montar o seu Anshar</b><span>Passo ${Math.min(n + 1, total)} de ${total}</span></div><button type="button" class="link" data-qz="pular">Pular e ver o sistema completo</button><div class="qz-barra" role="progressbar" aria-label="Andamento" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${n + 1}"><i style="width:${Math.round(((n + 1) / total) * 100)}%"></i></div></header>`;
  const pe = (pode) => `<footer class="qz-pe">${n ? `<button type="button" class="bt" data-qz="volta">${ico('voltar')}Voltar</button>` : '<span></span>'}${pode}</footer>`;
  if (!fim) {
    const v = st.r[pg.id], sel = (k) => (pg.varias ? (v || []).includes(k) : v === k);
    d.innerHTML = `${topo}<div class="qz-corpo"><h1 id="qz-t">${esc(pg.titulo)}</h1>${pg.dica ? `<p class="qz-dica">${esc(pg.dica)}</p>` : ''}${n === 1 && st.r.ramo ? `<p class="qz-dica">Já deixamos marcado o mais comum em ${esc(RAMOS[st.r.ramo].toLowerCase())}. Mude o que for diferente.</p>` : ''}
      <div class="qz-cartoes ${pg.opcoes.length > 6 ? 'muitos' : ''}" role="group" aria-label="${esc(pg.titulo)}">${pg.opcoes.map(([k, t, s]) => `<button type="button" class="qz-cartao" data-qz-v="${k}" aria-pressed="${sel(k)}">${sel(k) ? ico('ok') : ''}<b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ''}</button>`).join('')}</div></div>
      ${pe(pg.varias || v ? `<button type="button" class="bt bt-pri" data-qz="segue" ${pg.varias && !(v || []).length ? 'disabled' : ''}>Continuar${ico('seta')}</button>` : '<span></span>')}`;
  } else d.innerHTML = `${topo}<div class="qz-corpo qz-fim">${resumo()}</div>${pe(`<button type="button" class="bt bt-pri" data-qz="usa">${ico('ok')}Usar este Anshar</button>`)}`;
  if (dic) trocaEm(d); d.querySelector('.qz-corpo')?.scrollTo?.(0, 0); (d.querySelector('[aria-pressed=true]') || d.querySelector('.qz-cartao, [data-qz=usa]'))?.focus();
}
// a tela final: o que ficou ligado e o que ficou escondido, com botão em cada tela
function telas(rm = ramo()) { const vistos = new Set(), out = []; for (const k of Object.keys(AREAS)) for (const x of MENU[k] || []) { const h = href(x); if (vistos.has(h) || !doRamo(h, rm)) continue; vistos.add(h); out.push({ k, h, nome: Array.isArray(x) ? x[1] : R[h]?.[0] || h }); } return out; }
// pedido do jeito da empresa: abre o WhatsApp da Blue Rose com o texto pronto (quem envia é a pessoa)
const ZAP_BR = '5516991500746';
const faltaHTML = (v = '') => `<section class="qz-falta"><h2>Sentiu falta de alguma coisa?</h2><p>Conte como você faz hoje. A gente lê e responde se dá para deixar o Anshar desse jeito para você.</p>
  <label for="qz-falta">Escreva do seu jeito</label><textarea id="qz-falta" rows="3" maxlength="800" placeholder="Exemplo: eu cobro a visita e desconto do serviço quando o cliente fecha. Dá para fazer assim?">${esc(v)}</textarea>
  <p class="deve" id="qz-falta-erro" role="alert" hidden>Escreva o que você precisa antes de mandar.</p><button type="button" class="bt" data-qz="falta" data-a="pfFalta">${ico('zap')}Mandar pelo WhatsApp</button></section>`;
export function textoFalta(t, r) { const l = String(t || '').trim().slice(0, 800); return l ? `Oi! Estou vendo o Anshar${r && RAMOS[r] ? ` para ${RAMOS[r].toLowerCase()}` : ''} e queria saber se dá para personalizar:\n\n${l}` : ''; }
function mandaFalta(r) {
  const c = document.getElementById('qz-falta'), m = textoFalta(c?.value, r), e = document.getElementById('qz-falta-erro'); if (e) e.hidden = !!m; if (!m) { c?.focus(); return; }
  window.open(`https://wa.me/${ZAP_BR}?text=${encodeURIComponent(m)}`, '_blank', 'noopener');
}
function resumo() {
  const r = st.r, esc0 = (st.esc ??= montar(r)), fora = new Set(esc0), d = dicionario(r.ramo), l = telas(r.ramo), af = areasFora(r);
  const nome = (t) => esc(trocar(t, d));
  return `<h1 id="qz-t">Seu Anshar ficou assim</h1><p class="qz-dica">Para ${esc(RAMOS[r.ramo] || 'a sua empresa').toLowerCase()}. Toque numa tela para ligar ou esconder. Nada se perde: escondida, ela só sai do menu, e dá para mudar depois em Administração, Montar o sistema.</p>
    ${faltaHTML(st.falta)}
    <div class="qz-areas">${Object.keys(AREAS).map((k) => { const ls = l.filter((t) => t.k === k); if (!ls.length) return ''; const n = ls.filter((t) => !fora.has(t.h)).length;
      return `<section class="qz-area"><h2>${ico(AREAS[k][1])}${esc(AREAS[k][0])}<small>${af.includes(k) ? 'fora do início' : `${n} de ${ls.length} ligadas`}</small></h2><ul>${ls.map((t) => { const f = fixa(t.h), off = !f && fora.has(t.h);
        return `<li><button type="button" class="qz-tela ${off ? 'off' : ''}" data-qz-t="${esc(t.h)}" aria-pressed="${!off}" ${f ? 'disabled' : ''}><span>${nome(t.nome)}<small>${f ? 'sempre aparece' : off ? `escondida: ${esc(motivo(r, t.h))}` : 'ligada'}</small></span><i aria-hidden="true">${off ? 'Escondida' : 'Ligada'}</i></button></li>`; }).join('')}</ul></section>`; }).join('')}</div>
    ${d ? `<section class="qz-palavras"><h2>Palavras do seu ramo</h2><p>${[...new Set((TERMOS_VISTOS[r.ramo] || []))].map((x) => `<span>${esc(x[0])} vira <b>${esc(x[1])}</b></span>`).join('')}</p></section>` : ''}`;
}
const TERMOS_VISTOS = Object.fromEntries(Object.entries(TERMOS).map(([k, l]) => [k, l.filter(([a]) => /^[A-ZÁ-Ú]/.test(a)).slice(0, 8)]));

async function clique(e) {
  const b = e.target.closest('button'); if (!b || b.disabled) return; const pg = PERGUNTAS[st.passo];
  if (b.dataset.qzV) { const k = b.dataset.qzV;
    if (pg.varias) { let l = [...(st.r[pg.id] || [])]; l = l.includes(k) ? l.filter((x) => x !== k) : [...l, k]; if (pg.id === 'nota') l = k === 'nao' && l.includes('nao') ? ['nao'] : l.filter((x) => x !== 'nao' || k === 'nao'); st.r[pg.id] = l; st.esc = null; return pinta(); }
    if (pg.id === 'ramo' && st.r.ramo !== k) st.r = comPreset(k); st.r[pg.id] = k; st.esc = null; pinta(); if (pg.id === 'ramo') espera?.ramo(k); setTimeout(() => { if (PERGUNTAS[st.passo] === pg) { st.passo++; pinta(); } }, 180); return; }
  if (b.dataset.qzT) { const h = b.dataset.qzT, s = new Set(st.esc); if (s.has(h)) s.delete(h); else s.add(h); st.esc = [...s].sort(); return pinta(); }
  const a = b.dataset.qz; if (a === 'falta') return mandaFalta(st.r.ramo); if (a === 'volta') { st.passo = Math.max(0, st.passo - 1); return pinta(); } if (a === 'segue') { st.passo++; return pinta(); }
  if (a === 'pular' || a === 'usa') { b.disabled = true; const p = a === 'pular' ? { ramo: null, respostas: { pulou: true }, escondidas: [] } : { ramo: st.r.ramo, respostas: { ...PRESETS[st.r.ramo], ...st.r }, escondidas: st.esc ?? montar(st.r) };
    if (espera) { b.textContent = 'Abrindo a empresa de exemplo…'; espera.ramo(null); }
    try { if (espera) await espera.pronto; espera = null; S.perfil = await gravarNoBanco(p); } catch (x) { b.disabled = false; return toast(x.message, 'erro'); }
    fecharQ(); aplicar(); await lerContratos(); await lerDedet(); const novo = S.demo ? q.get('simples') === '1' : pode('admin') && !S.D.pedidos.length; if (novo) trocaMenu(true); if (S.area) moldura(); const vai = novo ? '#/dinheiro' : '#/portal'; if (location.hash === vai) desenhar(); else location.hash = vai;
    toast(a === 'pular' ? 'Pronto. Para montar depois, vá em Administração, Montar o sistema.' : 'Pronto: o Anshar foi montado para a sua empresa.'); }
}
const lerContratos = async () => { if (ramo() && inicioDe(ramo()).numeros.includes('pmocVencendo')) try { S.perfilD.contratos = await S.api.listar('contratos', { eq: { situacao: 'ativo' }, cols: 'id,proxima,fim,titulo', limite: 1000 }); } catch { S.perfilD.contratos = []; } };
function fecharQ() { const d = document.getElementById('questionario'); if (d) { d.close(); d.remove(); } st = null; }

// ---------------------------------------------------------------- início do portal: números, atalhos de criar e primeiros passos
const vivo = (p) => ['fila', 'fazendo', 'pronto'].includes(p.etapa), dia = (p) => diaDe(p.agendado) || p.prazo;
const NUM = {
  visitasHoje: () => { const n = S.D.pedidos.filter((p) => vivo(p) && diaDe(p.agendado) === hoje()).length; return [n, n === 1 ? 'visita hoje' : 'visitas hoje', 0, 'hoje', 'servicos']; },
  pmocVencendo: () => { const h = hoje(), n = (S.perfilD?.contratos || []).filter((c) => c.proxima <= maisDias(h, 30) || (c.fim && c.fim <= maisDias(h, 45))).length; return [n, n === 1 ? 'contrato ou PMOC com visita ou fim no mês' : 'contratos e PMOC com visita ou fim no mês', n > 0, 'pmoc', 'servicos']; },
  higienizar: () => { const n = (S.D.equipamentos || []).filter((x) => x.proxima && x.proxima <= maisDias(hoje(), 15)).length; return [n, n === 1 ? 'aparelho para higienizar' : 'aparelhos para higienizar', 0, 'clientes?f=revisao', 'servicos']; },
  emGarantia: () => { const h = hoje(), n = S.D.pedidos.filter((p) => p.etapa === 'concluido' && Number(p.garantia_dias) > 0 && maisDias(diaDe(p.concluido_em), Number(p.garantia_dias)) >= h).length; return [n, 'em garantia', 0, 'retornos', 'servicos']; },
  abertos: () => [S.D.pedidos.filter(vivo).length, 'atendimentos abertos', 0, 'pedidos', 'servicos'],
  naBancada: () => [S.D.pedidos.filter((p) => p.etapa === 'fazendo').length, 'na bancada', 0, 'pedidos', 'servicos'],
  esperandoResposta: () => { const n = S.D.pedidos.filter((p) => p.etapa === 'orcamento').length; return [n, n === 1 ? 'orçamento esperando o cliente' : 'orçamentos esperando o cliente', 0, 'pedidos?tipo=orcamento', 'servicos']; },
  prontos: () => [S.D.pedidos.filter((p) => p.etapa === 'pronto').length, 'prontos para retirar', 0, 'pedidos', 'servicos'],
  atrasados: () => { const n = S.D.pedidos.filter((p) => vivo(p) && p.etapa !== 'pronto' && dia(p) && dia(p) < hoje()).length; return [n, n === 1 ? 'atrasado' : 'atrasados', n > 0, 'pedidos?tipo=atrasado', 'servicos']; },
  vendasHoje: () => [brl(S.D.pedidos.filter((p) => p.etapa === 'concluido' && diaDe(p.concluido_em) === hoje()).reduce((a, p) => a + Number(p.total), 0)), 'vendido hoje', 0, 'pedidos?ver=fim', 'vendas'],
  estoqueBaixo: () => { const n = acabando().length; return [n, 'produtos acabando', n > 0, 'itens?f=acabando', 'estoque']; },
  fiado: () => [brl(S.D.pedidos.filter((p) => p.etapa === 'concluido' && Number(p.total) > Number(p.pago)).reduce((a, p) => a + Number(p.total) - Number(p.pago), 0)), 'fiado para receber', 0, 'clientes?f=devendo', 'vendas'],
  aplicacoesHoje: () => { const n = S.D.pedidos.filter((p) => vivo(p) && diaDe(p.agendado) === hoje()).length; return [n, n === 1 ? 'aplicação hoje' : 'aplicações hoje', 0, 'aplicacoes?f=hoje', 'servicos']; },
  retornosVencendo: () => { const n = (S.perfilD?.dedet?.retornos || []).filter((r) => ['aberto', 'avisado', 'sem_resposta'].includes(r.situacao) && r.data <= maisDias(hoje(), 15)).length; return [n, n === 1 ? 'retorno vencido ou a vencer' : 'retornos vencidos ou a vencer', n > 0, 'dedet-retornos', 'servicos']; },
  certificadosVencendo: () => { const h = hoje(), n = (S.perfilD?.dedet?.aplicacoes || []).filter((a) => a.garantia_ate && a.garantia_ate >= h && a.garantia_ate <= maisDias(h, 30)).length; return [n, n === 1 ? 'certificado vencendo em 30 dias' : 'certificados vencendo em 30 dias', 0, 'aplicacoes?f=vencendo', 'servicos']; },
  garantiasAbertas: () => { const n = (S.perfilD?.dedet?.aplicacoes || []).filter((a) => a.garantia_ate && a.garantia_ate >= hoje()).length; return [n, n === 1 ? 'garantia aberta' : 'garantias abertas', 0, 'aplicacoes?f=garantia', 'servicos']; },
  orcamentos: () => { const n = S.D.pedidos.filter((p) => p.etapa === 'orcamento').length; return [n, n === 1 ? 'orçamento aberto' : 'orçamentos abertos', 0, 'pedidos?tipo=orcamento', 'vendas'] },
};
const leva = (h, area) => { const m = minhasAreas(), a = m.includes(area) ? area : m.find((k) => k !== 'admin'); return a ? `#/entrar/${a}?ir=${encodeURIComponent(h)}` : '#/' + h; };
const CONF = {
  empresa: () => !!S.cfg.telefone, cliente: () => S.D.clientes.length > 0, aparelho: () => (S.D.equipamentos || []).length > 0, contrato: () => (S.perfilD?.contratos || []).length > 0,
  visita: () => S.D.pedidos.some((p) => p.agendado), equipe: () => (S.ctx.equipe || []).length > 1, recebido: () => S.D.pedidos.some((p) => p.objeto || p.tipo === 'servico'),
  servicoCad: () => S.D.itens.some((i) => i.tipo === 'servico'), licenca: () => !!S.cfg.licenca_sanitaria && !!S.cfg.resp_tecnico, aplicacao: () => (S.perfilD?.dedet?.aplicacoes || []).length > 0, certificado: () => (S.perfilD?.dedet?.aplicacoes || []).some((a) => a.etapa === 'concluido'), produto: () => S.D.itens.some((i) => i.tipo === 'produto'), entrada: () => (S.D.saldos || []).some((x) => Number(x.qtd) > 0), venda: () => S.D.pedidos.some((p) => p.etapa === 'concluido'),
};
const fechouPassos = () => { try { return localStorage.getItem('anshar-passos:' + S.espaco) === '1'; } catch { return false; } };
export function inicioHTML() {
  const r = R0(); if (!r?.ramo) return ''; const ini = inicioDe(r.ramo), oks = ini.numeros.map((k) => NUM[k]()).filter(([, , , h]) => visivel(h)), at = ini.atalhos.filter(([, h]) => visivel(h.split('?')[0]) && (pode('vender') || !h.startsWith('pedido')));
  const ps = pode('admin') && !fechouPassos() ? passosDe(r.ramo).filter(([, , h]) => visivel(h.split('?')[0])) : [], feitos = ps.filter(([k]) => CONF[k]?.()).length;
  const dia = `<section class="bloco-p pf-inicio"><h2>${esc(ini.titulo)}</h2>${ini.aviso ? `<p class="pf-aviso">${esc(ini.aviso)}</p>` : ''}<ul class="pf-nums">${oks.map(([n, t, u, h, a]) => `<li class="${u ? 'urge' : ''}"><a href="${leva(h, a)}"><b>${n}</b><span>${esc(t)}</span></a></li>`).join('')}</ul>
    ${at.length ? `<nav class="pf-cria" aria-label="Criar">${at.map(([t, h, a]) => `<a class="bt ${t.startsWith('Nov') || t === 'Vender' || t.startsWith('Receber') ? 'bt-pri' : ''}" href="${leva(h.replace('{hoje}', hoje()), a)}">${ico(t.startsWith('Nov') || t.startsWith('Receber') ? 'mais' : 'seta')}${esc(t)}</a>`).join('')}</nav>` : ''}${blocoAvisos(r.ramo)}</section>`, passos = `${ps.length && !(S.demo && feitos === ps.length) ? `<section class="bloco-p pf-passos"><h2>Primeiros passos <span>${feitos} de ${ps.length}</span></h2><progress max="${ps.length}" value="${feitos}" aria-label="Primeiros passos feitos"></progress><ol>${ps.map(([k, t, h]) => { const ok = CONF[k]?.(); return `<li class="${ok ? 'feito' : ''}">${ico(ok ? 'ok' : 'mais')}${ok ? `<span>${esc(t)}</span>` : `<a href="${leva(h, h.startsWith('ajustes') ? 'admin' : h.startsWith('item') || h === 'entrada' ? 'estoque' : h === 'venda' ? 'vendas' : 'servicos')}">${esc(t)}</a>`}</li>`; }).join('')}</ol><button type="button" class="link" data-a="pfPassos">${feitos === ps.length ? 'Tudo feito, tirar daqui' : 'Já sei usar, tirar daqui'}</button></section>` : ''}`;
  return S.D.pedidos.length ? dia + passos : passos + dia; // conta nova: primeiro o que fazer, depois os números ainda zerados
}
// atalhos antigos do portal (Vender no balcão, Novo pedido...): com o sistema montado, seguem as telas ligadas do perfil
// e saem quando repetem um atalho do ramo ou o botão de novo da barra de cima (o mesmo endereço não aparece duas vezes)
export function atalhoServe(area, h) {
  const r = R0(); if (!r?.ramo) return true; const b = h.split('?')[0];
  if (!areaVisivel(area) || !visivel(h)) return false;
  return b !== 'pedido/novo' && !inicioDe(r.ramo).atalhos.some(([, x]) => x.split('?')[0] === b);
}
// avisos do ramo: até 3 ficam abertos; mais que isso, um botão com a conta, para os números e os botões do dia não saírem da tela
let avAberto = false;
function blocoAvisos(ramoAtual) {
  const h = ramoAtual === 'dedetizacao' ? avisosDedet() : ramoAtual === 'refrigeracao' ? avisosRefri() : '', n = (h.match(/<li\b/g) || []).length;
  if (n <= 3) return h ? `<div class="pf-avisos">${h}</div>` : '';
  return `<div class="pf-avisos"><button type="button" class="bt pf-avbt" data-a="pfAvisos" aria-expanded="${avAberto}">${ico('sino')}<span>${n} avisos para olhar</span>${avAberto ? 'Fechar' : 'Ver'}</button>${avAberto ? h : ''}</div>`;
}
export const acoesInicio = { pfAvisos() { avAberto = !avAberto; desenhar(true); }, pfPassos() { try { localStorage.setItem('anshar-passos:' + S.espaco, '1'); } catch { /* sem armazenamento */ } desenhar(true); } };

// ---------------------------------------------------------------- Administração: montar de novo e telas escondidas
export function sistemaHTML() {
  if (!pode('admin')) return '<p class="vazio">Só o administrador monta o sistema da empresa.</p>';
  const p = P(), r = R0(), fora = new Set(p?.escondidas || []), l = telas();
  return `<section class="bloco-p pf-sis"><div><h2>${r ? `Montado para ${esc(RAMOS[r.ramo] || 'a sua empresa').toLowerCase()}` : p ? 'Sistema completo, sem montar' : 'Ainda não montado'}</h2><p>${r ? `${plural(fora.size, 'tela escondida', 'telas escondidas')} do menu. Elas continuam abrindo pelo endereço, e ninguém perde dado.` : 'Responda 8 perguntas de um clique e o menu, o início e as palavras ficam do jeito da sua empresa.'}</p></div>
    <button class="bt bt-pri" data-a="pfMontar">${ico('repete')}${p ? 'Montar o sistema de novo' : 'Montar o sistema'}</button></section>
    ${faltaHTML()}
    <h2 class="pf-tit">Telas escondidas</h2><p class="dica">Ligue ou esconda uma de cada vez. Vale para toda a equipe na próxima vez que abrirem.</p>
    <div class="pf-telas">${Object.keys(AREAS).map((k) => { const ls = l.filter((t) => t.k === k); return ls.length ? `<section><h3>${esc(AREAS[k][0])}</h3><ul>${ls.map((t) => { const f = fixa(t.h), off = !f && escondida(t.h, [...fora]);
      return `<li><span>${esc(trocar(t.nome, dic))}${f ? '<small>sempre aparece</small>' : off && r ? `<small>${esc(motivo(r, t.h))}</small>` : ''}</span>${f ? '' : `<button class="bt bt-mini ${off ? '' : 'pf-on'}" data-a="pfTela" data-h="${esc(t.h)}" aria-pressed="${!off}">${off ? 'Escondida' : 'Ligada'}</button>`}</li>`; }).join('')}</ul></section>` : ''; }).join('')}</div>`;
}
export const acoesSistema = {
  pfMontar() { abrirQuestionario(); },
  pfFalta() { mandaFalta(ramo()); },
  async pfTela(b) { const p = P() || { ramo: null, respostas: { pulou: true }, escondidas: [] }, s = new Set(p.escondidas || []), h = b.dataset.h; if (s.has(h)) s.delete(h); else s.add(h);
    S.perfil = await gravarNoBanco({ ...p, escondidas: [...s].sort() }); aplicar(); if (S.area) moldura(); desenhar(true); toast(s.has(h) ? 'Tela escondida do menu' : 'Tela de volta no menu'); },
};

// ---------------------------------------------------------------- campos extras do aparelho ou equipamento (t-cadastros.js)
export function extrasHTML(x) {
  const l = extrasDe(ramo()); if (!l.length) return ''; const v = x?.extra || {};
  return `<fieldset class="pf-extra"><legend>${ramo() === 'refrigeracao' ? 'Dados do aparelho' : ramo() === 'assistencia' ? 'Recebimento' : ramo() === 'dedetizacao' ? 'Dados do local tratado' : ramo() === 'petshop' ? 'Sobre o animal' : 'Dados técnicos'}</legend><div class="pf-extra-g">${l.map(([k, n, t]) => `<label>${esc(n)}${Array.isArray(t) ? `<select name="x_${k}">${(v[k] && !t.includes(v[k]) ? [...t, v[k]] : t).map((o) => `<option value="${esc(o)}" ${o === (v[k] || '') ? 'selected' : ''}>${o ? esc(o) : 'Não sei'}</option>`).join('')}</select>` : t === 'data' ? `<input type="date" name="x_${k}" value="${esc(v[k] || '')}">` : `<input name="x_${k}" maxlength="160" value="${esc(v[k] || '')}">`}</label>`).join('')}</div></fieldset>`;
}
// devolve { extra } para gravar, ou nada se o ramo não tem campos extras
export function extrasDados(d, x) { const l = extrasDe(ramo()); if (!l.length) return {}; const o = { ...(x?.extra || {}) }; for (const [k] of l) { const v = String(d['x_' + k] ?? '').trim(); if (v) o[k] = v.slice(0, 160); else delete o[k]; } return { extra: o }; }
export function extrasTexto(x) { const v = x?.extra || {}; return extrasDe(ramo()).filter(([k]) => v[k]).map(([k, n, t]) => (k === 'btu' ? `${v[k]} BTU` : k === 'area' ? `${v[k]} m²` : ['tipo_local', 'especie'].includes(k) ? v[k] : k === 'porte' ? `porte ${v[k].toLowerCase()}` : k === 'peso' ? `${v[k]} kg` : t === 'data' ? `${n.toLowerCase()} ${v[k].split('-').reverse().join('/')}` : k === 'gas' ? `gás ${v[k]}` : `${n.toLowerCase()}: ${v[k]}`)); }

// ---------------------------------------------------------------- demonstração: ?ramo=refrigeracao com exemplos do ramo
export async function demoRamo(api, { ESPACO, id, qtos }) {
  if (new URLSearchParams(location.search).get('ramo') !== 'refrigeracao') return;
  const H = hoje(), em = (d, h) => new Date(`${maisDias(H, d)}T${h}:00`).toISOString(), T1 = qtos > 3 ? id(9, 3) : id(9, 1), T2 = qtos > 3 ? id(9, 4) : id(9, 2);
  const C = Object.fromEntries((await api.listar('clientes')).map((c) => [c.nome, c.id])), I = Object.fromEntries((await api.listar('itens')).map((i) => [i.nome, i]));
  // aparelhos com BTU, tipo, gás, onde está e a última higienização
  const ap = { 'Split 9.000 BTU da recepção': ['9.000', 'Recepção', -170], 'Split 30.000 BTU do salão': ['30.000', 'Salão de musculação', -95], 'Split 18.000 BTU da loja': ['18.000', 'Loja, em cima do caixa', -140], 'Split 24.000 BTU do salão de festas': ['24.000', 'Salão de festas', -60], 'Split 12.000 BTU da portaria': ['12.000', 'Portaria', -60], 'Split 18.000 BTU da academia': ['18.000', 'Academia do prédio', -60] };
  for (const e of await api.listar('equipamentos')) { const x = ap[e.nome]; if (x) await api.alterar('equipamentos', e.id, { extra: { btu: x[0], tipo: 'Split hi-wall', gas: x[0] === '9.000' ? 'R-22' : 'R-410A', local: x[1], higienizado: maisDias(H, x[2]) } }); }
  for (const [c, nome, btu, tipo, dias] of [['Escola Girassol', 'Cassete 36.000 BTU da biblioteca', '36.000', 'Cassete', 12], ['Mercado Bom Dia', 'Câmara fria dos laticínios', '', 'Câmara fria', 5], ['Rosana Teles', 'Split 12.000 BTU do quarto', '12.000', 'Split hi-wall', 170]])
    await api.inserir('equipamentos', { cliente_id: C[c], nome, marca: tipo === 'Câmara fria' ? 'Elgin' : 'Midea', revisar_meses: 6, instalado: maisDias(H, -200), proxima: maisDias(H, dias), extra: { ...(btu ? { btu } : {}), tipo, gas: tipo === 'Câmara fria' ? 'R-404A' : 'R-32', higienizado: maisDias(H, dias - 180) } });
  // visitas da semana
  const li = (n, q = 1) => ({ item_id: I[n].id, descricao: n, qtd: q, preco: Number(I[n].preco) });
  for (const [d, h, titulo, c, n, q, t] of [[1, '14:00', 'Higienização de 2 splits', 'Rosana Teles', 'Limpeza de split', 2, T2], [2, '08:00', 'Visita de PMOC mensal', 'Clínica Sorriso', 'Visita técnica', 1, T2], [3, '10:30', 'Câmara fria sem gelar', 'Mercado Bom Dia', 'Visita técnica', 1, T1], [4, '09:00', 'Higienização da biblioteca', 'Escola Girassol', 'Limpeza de split', 1, T1], [5, '15:00', 'Recarga de gás e teste de vazamento', 'Padaria Dois Irmãos', 'Recarga de gás', 1, T2]])
    await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { titulo, tipo: 'servico', etapa: 'fila', cliente_id: C[c], responsavel: t, agendado: em(d, h), duracao: 90, garantia_dias: 90, itens: [li(n, q)] } });
}
