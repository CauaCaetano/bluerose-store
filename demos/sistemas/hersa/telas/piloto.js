// Hersa · Modo piloto (#piloto e #piloto/<id>): a jornada do campo no celular, com luva e sol forte, tudo sem sinal.
//
//   #piloto        OS do dia (hoje e amanhã, mais o que ficou aberto)
//   #piloto/<id>   uma aplicação, um passo por tela:
//                  conferência → travas (regras.js) → calda por tanque (calda.js) → vento no anemômetro
//                  → voos (anotar o voo ou "Trajeto do drone" em #importar/<id>, pausa por vento, desfazer)
//                  → encerrar → lacre no aparelho ("lacrado no aparelho, aguardando servidor" até o servidor responder)
//
// O passo em que o piloto parou fica guardado nesta aba (sessionStorage); sem isso, sai do estado da aplicação.
// Nada aqui depende de rede: os dados ficam no aparelho (nucleo.salvar) e o lacre vai para a fila (window.hersaFila).
// Previsão nunca aparece como medição: o selo cheio "Medido em campo" só vale para o que o piloto digitou do anemômetro.
import * as N from '../nucleo.js';
import { $, $$, esc, ic, chip, n0, n1, n2, ha, confirmar, toast, lerForm, num, numIn, uid, salvar, registrar, mapas, aoSair, quando } from '../nucleo.js';
import { centro, deltaT, rumo } from '../geo.js';
import { criarMapa, talhaoNoMapa, trajetosNoMapa, enquadrar, distanciasSensiveis } from '../mapa.js';
import { climaAgora, leituraClima, SEM_PREVISAO } from '../clima.js';
import { calcularCalda, itensDaReceita, fmtN, fmtQtd } from '../calda.js';
import { avaliar, carregarExtras, agrotoxicoSemReceita } from '../regras.js';
import { localParaUTC } from '../tempo.js';
import { sincronizar } from '../os.js';
import { registrarTela, ir, mostra, aplicarMedidas } from './roteador.js';
import { db, conta } from './_comum.js';
import { painelRegras } from './_regras.js';
import { avisarVizinhos, avisadosAp } from './agenda.js';

// ---------------------------------------------------------------- memória da jornada (só desta aba)
const MEM = 'hersa-piloto-v1';
const mem = (() => { try { return JSON.parse(sessionStorage.getItem(MEM) || '{}') || {}; } catch (e) { return {}; } })();
mem.passo = mem.passo || {}; mem.desfazer = mem.desfazer || {};
const guardaMem = () => { try { sessionStorage.setItem(MEM, JSON.stringify(mem)); } catch (e) { /* aba sem armazenamento: vale a memória */ } };
// o que o piloto digitou e ainda não salvou (a tela redesenha quando o sinal cai ou volta)
const rascunho = {};
let todaEquipe = false, vez = 0, pediuPersistencia = false;

const PASSOS = [['check', 'Conferência'], ['regras', 'Travas'], ['calda', 'Calda'], ['vento', 'Vento'], ['voos', 'Voos'], ['encerrar', 'Encerrar']];
const SUB = { voo: 'voos', pausa: 'voos' };
const CHECK = [['area', 'Talhão sem gente e sem animal'], ['epi', 'EPI vestido'], ['drone', 'Drone, bicos e baterias conferidos']];
const MOTIVOS_PAUSA = ['vento acima do limite', 'rajada', 'Delta T fora da faixa', 'chuva', 'outro'];
// regras que dependem da leitura do clima (as outras são do passo "Travas")
const DO_CLIMA = ['sem-clima', 'vento-alto', 'rajada-alta', 'vento-baixo', 'delta-t-alto', 'delta-t-baixo', 'temperatura-alta', 'umidade-baixa', 'chuva', 'sensivel-na-faixa', 'apiario-produto-toxico'];

const emCampo = (a) => a.status === 'andamento' || a.status === 'pausada';
const ehPiloto = (p) => p && (p.funcao === 'piloto' || p.papel === 'piloto');
const dronesDe = (a) => [...new Set((a.drones || []).concat((a.voos || []).map((v) => v.droneId)))].map(N.drone).filter(Boolean);
const agora = (a) => N.agoraHM(N.fusoAp(a));
// litros e hectares: inteiro sem casa, quebrado com 1 casa (39,5 L não vira 40 L)
const nL = (x) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: Number.isInteger(+x) ? 0 : 1 }).format(x || 0);
// pausa por vento ou rajada: para retomar precisa de medição feita depois do início da pausa
const pausaPorVento = (p) => !!p && /vento|rajada/i.test(p.motivo || '');
const pausaIniUTC = (a, p) => p && (p.iniUTC || (a.dia && p.ini ? localParaUTC(a.dia, p.ini, N.fusoAp(a)) : null));
function faltaMedirParaRetomar(a) {
  const p = a.status === 'pausada' ? (a.pausas || []).slice(-1)[0] : null;
  if (!p || p.fim || !pausaPorVento(p)) return false;
  const ini = pausaIniUTC(a, p), t = ini ? Date.parse(ini) : NaN;
  if (!isFinite(t)) return false;
  return !(a.clima || []).some((c) => c && c.origem === 'medicao' && c.emUTC && Date.parse(c.emUTC) > t);
}

function passoDe(a) {
  if (a.status === 'concluida') return 'fim';
  const m = mem.passo[a.id];
  if (m && (SUB[m] || PASSOS.some((p) => p[0] === m))) {
    if (m === 'encerrar' && !(a.voos || []).length) return 'voos';
    if (m === 'pausa' && a.status !== 'andamento') return 'voos';
    return m;
  }
  return emCampo(a) ? 'voos' : 'check';
}
function vai(a, passo) { mem.passo[a.id] = passo; guardaMem(); if (location.hash === '#piloto/' + a.id) mostra(); else ir('piloto/' + a.id); }
function anterior(passo) {
  if (SUB[passo]) return SUB[passo];
  const i = PASSOS.findIndex((p) => p[0] === passo);
  return i > 0 ? PASSOS[i - 1][0] : null;
}

// ---------------------------------------------------------------- pedaços de tela
const semSinal = () => (navigator.onLine ? '' : `<p class="aviso-a">${ic('sinal')} Sem internet: o que você registrar fica guardado no aparelho e sobe quando o sinal voltar.</p>`);
function cabeca(tit, sub) {
  return `<header class="pl-topo"><button type="button" class="pl-voltar" data-voltar aria-label="Voltar">‹</button><div><b>${tit}</b><small>${sub}</small></div><button type="button" class="bt-aa" data-letra aria-label="Tamanho da letra">Aa</button></header>`;
}
function progresso(passo) {
  if (passo === 'fim') return `<div class="pm-prog" role="group" aria-label="Progresso da jornada"><ol aria-hidden="true">${PASSOS.map(() => '<li class="feito"></li>').join('')}</ol><p><b>Jornada concluída</b></p></div>`;
  const atual = SUB[passo] || passo, i = PASSOS.findIndex((x) => x[0] === atual);
  return `<div class="pm-prog" role="group" aria-label="Progresso da jornada"><ol aria-hidden="true">${PASSOS.map((x, k) => `<li class="${k < i ? 'feito' : k === i ? 'atual' : ''}"></li>`).join('')}</ol><p><b>Passo ${i + 1} de ${PASSOS.length}</b> · ${esc(PASSOS[i][1])}</p></div>`;
}
const diaDe = (a) => (a.dia ? quando(a.dia) : 'sem data');
const ordemDe = (a) => (a.ordemId && (db().ordens || []).find((o) => o && o.id === a.ordemId)) || null;

// ---------------------------------------------------------------- desfazer o último registro
// Cada registro feito aqui (voo, medição, pausa, retomada) entra numa pilha. Só desfaz se ele ainda é o último daquele tipo.
function anota(a, reg) { (mem.desfazer[a.id] = mem.desfazer[a.id] || []).push(reg); mem.desfazer[a.id] = mem.desfazer[a.id].slice(-20); guardaMem(); }
function ultimoRegistro(a) {
  const pilha = mem.desfazer[a.id] || [];
  while (pilha.length) {
    const r = pilha[pilha.length - 1], voos = a.voos || [], pausas = a.pausas || [], up = pausas[pausas.length - 1];
    if (a.lacre || a.status === 'concluida') { pilha.length = 0; break; }
    if (r.t === 'voo' && voos.length && voos[voos.length - 1].id === r.id) return { ...r, rotulo: `voo das ${voos[voos.length - 1].ini || '—'}` };
    if (r.t === 'med' && (a.clima || []).some((c) => c && c.origem === 'medicao' && c.emUTC === r.emUTC)) return { ...r, rotulo: `medição das ${r.h || '—'}` };
    if (r.t === 'pausa' && a.status === 'pausada' && up && !up.fim) return { ...r, rotulo: `pausa das ${up.ini || '—'}` };
    if (r.t === 'retomada' && a.status === 'andamento' && up && up.fim === r.fim && !voos.some((v) => v && N.horaMin(v.ini) >= N.horaMin(r.fim))) return { ...r, rotulo: `retomada das ${r.fim || '—'}` };
    // o registro mudou por outro caminho (importação, outra tela): não é mais o último, e o que está embaixo dele
    // é ainda mais antigo (desfazer uma retomada depois de voos importados deixaria voo dentro da pausa)
    pilha.length = 0;
  }
  guardaMem();
  return null;
}
function desfazer(a) {
  const r = ultimoRegistro(a); if (!r) return;
  const t = N.talhao(a.talhaoId);
  if (r.t === 'voo') { a.voos.pop(); if (r.eraAgendada && !a.voos.length) { a.status = 'agendada'; a.ini = r.iniAntes || ''; } }
  if (r.t === 'med') a.clima = (a.clima || []).filter((c) => !(c && c.origem === 'medicao' && c.emUTC === r.emUTC));
  if (r.t === 'pausa') { a.pausas.pop(); a.status = 'andamento'; }
  if (r.t === 'retomada') { a.pausas[a.pausas.length - 1].fim = ''; a.status = 'pausada'; }
  mem.desfazer[a.id].pop(); guardaMem();
  try { sincronizar(N.db); } catch (err) { console.warn('Hersa: a OS não acompanhou o desfazer.', err); }
  registrar(`desfez ${r.rotulo} em ${N.nomeTalhao(t)}`); salvar(); toast(`Desfeito: ${r.rotulo}.`); mostra();
}
const btDesfazer = (a) => { const r = ultimoRegistro(a); return r ? `<button type="button" class="mp-bt mp-bt-contorno" data-desfazer>${ic('lixo')} Desfazer: ${esc(r.rotulo)}</button>` : ''; };

// ---------------------------------------------------------------- clima: medição do piloto, previsão ou nada
// última medição do anemômetro desta aplicação, se tiver até 30 minutos
function medicaoRecente(a) {
  const m = (a.clima || []).filter((x) => x && x.origem === 'medicao' && x.emUTC).slice(-1)[0];
  if (m && faltaMedirParaRetomar(a)) return null; // leitura de antes da pausa não vale para retomar
  return m && Date.now() - Date.parse(m.emUTC) <= 30 * 60e3 ? m : null;
}
const comDt = (c) => Object.assign({}, c, { dt: c.dt != null ? c.dt : deltaT(c.temp, c.ur) });
// { cl, tipo: 'medicao' | 'medicao-antiga' | 'previsao' | 'guardado' | 'exemplo', fonte } ou { cl: null } sem leitura nenhuma
async function climaAtual(a) {
  const t = N.talhao(a.talhaoId), c = t && centro(t.pol);
  // medição do anemômetro de até 30 minutos vale mais que a previsão
  const med = medicaoRecente(a);
  if (med) return { cl: comDt(med), tipo: 'medicao', fonte: `medição em campo às ${med.h || '—'}${med.aparelho ? ` (${med.aparelho})` : ''}` };
  if (conta() && c && c.length) {
    try {
      const cl = await climaAgora(c[0], c[1], N.fusoAp(a));
      // guarda a leitura na série da aplicação (no máximo uma a cada 5 minutos); só previsão recém-baixada, com origem 'previsao'
      if (!cl.antiga && a.status === 'andamento') { const ult = (a.clima || []).slice(-1)[0]; if (!ult || N.horaMin(agora(a)) - N.horaMin(ult.h) >= 5) { (a.clima = a.clima || []).push(leituraClima(cl, { h: agora(a), origem: 'previsao' })); salvar(); } }
      return { cl, tipo: 'previsao', fonte: `previsão do modelo para o ponto do talhão · ${cl.h}${cl.antiga ? ' (última previsão guardada)' : ''}` };
    } catch (e) { /* sem sinal e sem previsão guardada: cai no último registro */ }
  }
  // sem sinal: nunca número inventado (P10). Na demonstração o exemplo vem marcado como exemplo.
  const ult = (a.clima || []).slice(-1)[0];
  if (ult && ult.origem === 'medicao' && ult.emUTC) return { cl: comDt(ult), tipo: 'medicao-antiga', fonte: `última medição em campo, às ${ult.h || '—'} (${faltaMedirParaRetomar(a) ? 'antes da pausa' : 'mais de 30 min'})` };
  if (ult && conta()) return { cl: comDt(ult), tipo: 'guardado', fonte: `sem conexão: último registro das ${ult.h || '—'} (previsão)` };
  if (!conta()) return { cl: comDt(ult || { vento: 9, rajada: 11, dir: 45, temp: 27, ur: 61 }), tipo: 'exemplo', fonte: 'exemplo da demonstração' };
  return { cl: null, tipo: null, fonte: SEM_PREVISAO };
}
// a leitura no formato do motor de regras: a origem vai no texto da trava (anemômetro ou previsão)
const climaRegra = (info) => (info && info.cl ? Object.assign({}, info.cl, { origem: /^medicao/.test(info.tipo) ? 'aparelho' : info.tipo === 'exemplo' ? undefined : 'previsao' }) : null);
const selo = (info) => (/^medicao/.test(info.tipo) ? '<span class="mp-selo mp-selo-medido">Medido em campo</span>' : info.tipo === 'exemplo' ? '<span class="mp-selo mp-selo-previsao">Exemplo</span>' : '<span class="mp-selo mp-selo-previsao">Previsão Open-Meteo</span>');
// diz, ao lado do botão, qual trava ainda falta resolver
function textoFalta(r) {
  const it = ((r && r.itens) || []).filter((i) => i.nivel === 'bloqueia' && !i.liberado);
  if (!it.length) return 'Resolva ou libere com justificativa o que trava antes de começar.';
  return `Falta resolver: ${it.slice(0, 2).map((i) => i.texto).join('; ')}${it.length > 2 ? ` (e mais ${it.length - 2})` : ''}. Libere com justificativa ou corrija.`;
}
function mostraFalta(r, pode) {
  const tr = $('[data-pe-trava]'); if (!tr) return;
  const s = $('span', tr); if (s && !pode) s.textContent = textoFalta(r);
  tr.hidden = pode;
}
function pintaClima(info, pausada, faltaMedir) {
  const grade = $('#pl-cl-grade'), sinal = $('#pl-sinal'), fonte = $('#pl-fonte');
  if (!sinal || !fonte) return;
  if (!info.cl) {
    fonte.innerHTML = `<span>${esc(SEM_PREVISAO)}</span>`;
    if (grade) grade.innerHTML = '';
    sinal.className = 'pl-sinal pm-sem'; sinal.innerHTML = `<small>${esc(SEM_PREVISAO)}: meça com o anemômetro antes de voar.</small>`;
    return;
  }
  const cl = info.cl, f = db().cfg || {}, cx = (rot, val, sub, ok) => `<div class="pl-cx ${ok ? '' : 'ruim'}"><small>${rot}</small><b>${val}</b><span>${sub}</span></div>`;
  fonte.innerHTML = `${selo(info)} <span>${esc(info.fonte)}</span>`;
  if (grade) grade.innerHTML = cx('Vento', `${n0(cl.vento)} km/h`, `${cl.dir == null ? '' : `de ${rumo(cl.dir)} · `}faixa ${esc(f.ventoMin)}–${esc(f.ventoMax)}`, cl.vento <= f.ventoMax && cl.vento >= f.ventoMin) + cx('Umidade', `${n0(cl.ur)}%`, `mín. ${esc(f.umidMin)}%`, cl.ur >= f.umidMin)
    + cx('Temp.', `${n0(cl.temp)} °C`, `máx. ${esc(f.tempMax)} °C`, cl.temp <= f.tempMax) + cx('Delta T', `${n1(cl.dt)} °C`, `ideal ${esc(f.deltaMin)}–${esc(f.deltaMax)} °C`, cl.dt >= f.deltaMin && cl.dt <= f.deltaMax);
  const rg = N.regraClima(cl);
  if (pausada && faltaMedir) { sinal.className = 'pl-sinal pm-sem'; sinal.innerHTML = '<small>Essa leitura é de antes da pausa: não vale para retomar.</small>'; return; }
  if (pausada && !/^medicao/.test(info.tipo)) { sinal.className = 'pl-sinal pm-sem'; sinal.innerHTML = '<small>Pausada: retomar quando o vento baixar.</small>'; return; }
  sinal.className = 'pl-sinal ' + (rg.pode ? 'pode' : 'nao');
  sinal.innerHTML = rg.pode ? `${ic('ok')} PODE VOAR` : `${ic('pausa')} NÃO VOE AGORA <small>${esc(rg.motivos.join(' · '))}</small>`;
}
// travas e avisos do motor de regras para a aplicação, com a leitura de clima que houver
async function travasDe(a, info) {
  await carregarExtras();
  const cd = (a.voos || []).length ? N.conferenciaDose(a) : null;
  return avaliar({ db: N.db, aplicacao: a, clima: climaRegra(info), dose: cd ? { difProd: cd.difProd, difCalda: cd.difCalda } : undefined });
}

// ---------------------------------------------------------------- OS do dia
function minhas(aps) {
  const nome = String((window.veltriaConta && window.veltriaConta.nome) || '').trim().toLowerCase();
  const eu = nome && db().pessoas.find((p) => ehPiloto(p) && String(p.nome || '').trim().toLowerCase() === nome);
  if (!eu) return { lista: aps, eu: null };
  const so = aps.filter((a) => (a.equipe || []).includes(eu.id) || (a.voos || []).some((v) => v.pilotoId === eu.id));
  return todaEquipe || !so.length ? { lista: aps, eu, todas: true } : { lista: so, eu };
}
function telaLista(aviso) {
  const d = db(), h = N.hoje(), am = N.diaMais(h, 1);
  const todas = d.aplicacoes.filter((a) => a.status !== 'cancelada' && (a.dia === h || a.dia === am || emCampo(a)));
  const { lista, eu, todas: vendoTodas } = minhas(todas);
  const peso = (a) => (emCampo(a) ? 0 : a.status === 'agendada' ? 1 : 2);
  lista.sort((x, y) => peso(x) - peso(y) || String(x.dia + x.ini).localeCompare(String(y.dia + y.ini)));
  const cartao = (a) => {
    const t = N.talhao(a.talhaoId), r = N.receita(a.receitaId), p = r && N.produto(r.produtoId), o = ordemDe(a), st = N.STATUS_AP[a.status] || ['—', 'cinza'];
    const quemVai = (a.equipe || []).map(N.pessoa).filter(Boolean).map((x) => x.nome.split(' ')[0]).concat(dronesDe(a).map((x) => x.nome)).join(' · ');
    return `<button type="button" class="pm-os ${emCampo(a) ? 'agora' : ''}" data-abrir="${esc(a.id)}">
      <span class="pm-os-quando">${diaDe(a)}${a.ini ? ` · ${esc(a.ini)}` : ''}${o && o.num ? ` · ${esc(o.num)}` : ''}</span>
      <b>${esc(N.nomeTalhao(t))}</b>
      <span>${[esc((t && t.cultura) || ''), p ? esc(p.nome) : r ? '' : 'sem receita', ha(N.areaTalhao(t))].filter(Boolean).join(' · ')}</span>
      ${quemVai ? `<span>${esc(quemVai)}</span>` : ''}
      <span class="pm-os-pe">${chip(st[0], st[1])}<span class="pm-os-ir">${a.status === 'concluida' ? 'Ver o lacre' : emCampo(a) ? 'Continuar' : 'Começar'} ›</span></span></button>`;
  };
  return `<div class="piloto mp pm" data-passo="lista">
  ${cabeca('OS do dia', `hoje e amanhã · ${esc(N.rotuloFuso())}`)}
  ${semSinal()}
  ${aviso ? `<p class="mp-aviso mp-aviso-atencao">${ic('alerta')}<span>${esc(aviso)}</span></p>` : ''}
  ${eu ? `<p class="pm-apoio">${vendoTodas ? 'OS de toda a equipe.' : `OS de ${esc(eu.nome)}.`}</p>` : ''}
  ${lista.length ? `<div class="pm-lista">${lista.map(cartao).join('')}</div>` : `<section class="mp-cartao"><p class="pm-vazio">Nenhuma OS para hoje nem para amanhã.</p></section><div class="pm-pe"><a class="bt mp-bt mp-bt-verde pm-principal" href="#agenda">${ic('agenda')} Abrir a agenda</a></div>`}
  ${eu && todas.length > lista.length ? '<div class="pm-pe"><button type="button" class="mp-bt mp-bt-contorno" data-toda-equipe>Ver as OS de toda a equipe</button></div>' : ''}
  </div>`;
}

// ---------------------------------------------------------------- passos da aplicação
function passoCheck(a, t, r, p) {
  const f = t && N.fazenda(t.fazendaId), reg = N.regularidade(), viz = (f && f.vizinhos) || [], nAvisados = avisadosAp(a, viz), avisosOk = !viz.length || nAvisados >= viz.length;
  const o = ordemDe(a), pil = (a.equipe || []).map(N.pessoa).filter(Boolean), drs = dronesDe(a), marcas = a.checklist || {};
  const semRecOk = !r && !agrotoxicoSemReceita(db(), a).agro, faltam = CHECK.filter(([k]) => !marcas[k]).length, livre = emCampo(a) || !faltam;
  return `<section class="mp-cartao"><h2 class="mp-titulo">${o && o.num ? `${esc(o.num)} · ` : ''}${diaDe(a)}${a.ini ? ` às ${esc(a.ini)}` : ''}</h2>
    <ul class="mp-lista pm-auto">
      <li class="${r || semRecOk ? 'ok' : 'nao'}">${ic(r || semRecOk ? 'ok' : 'alerta')}<span>${r ? `Receita agronômica nº ${esc(r.numero)}` : semRecOk ? `Sem receita: ${esc(p ? p.nome : 'este produto')} não exige` : 'Receita agronômica faltando'}</span></li>
      <li class="${reg.ok ? 'ok' : 'nao'}">${ic(reg.ok ? 'ok' : 'alerta')}<span>Registros e CAAR ${reg.ok ? 'em dia' : 'com pendência'}</span></li>
      <li class="${pil.length && drs.length ? 'ok' : 'nao'}">${ic(pil.length && drs.length ? 'ok' : 'alerta')}<span>${pil.length ? esc(pil.map((x) => x.nome).join(' e ')) : 'Sem piloto escalado'} · ${drs.length ? esc(drs.map((x) => `${x.nome}${x.tanque ? ` (${x.tanque} L)` : ''}`).join(' e ')) : 'sem drone escalado'}</span></li>
      ${viz.length ? `<li class="${avisosOk ? 'ok' : 'nao'}">${ic(avisosOk ? 'ok' : 'alerta')}<span>Vizinhos avisados (${nAvisados} de ${viz.length})</span>${avisosOk ? '' : '<button type="button" class="bt pm-bt-lado" data-avisar-pl>Avisar agora</button>'}</li>` : ''}
      ${p && p.abelhas ? `<li class="nao">${ic('abelha')}<span>Produto tóxico para abelhas: confira os apiários vizinhos e prefira o fim da tarde.</span></li>` : ''}
    </ul></section>
  <section class="mp-cartao"><h2 class="mp-titulo">Confira no talhão</h2><div class="pm-marcas">
    ${CHECK.map(([k, rot]) => `<button type="button" class="pm-marca" data-marca="${k}" aria-pressed="${marcas[k] ? 'true' : 'false'}"><span class="pm-cx">${ic('ok')}</span><span>${rot}</span></button>`).join('')}</div></section>
  <div class="pm-pe"><p class="pm-apoio" data-falta ${livre ? 'hidden' : ''}>${esc(faltaCheck(marcas))}</p>
    <button type="button" class="mp-bt mp-bt-verde pm-principal" data-seguir="regras" ${livre ? '' : 'disabled'}>Ver as travas ›</button></div>`;
}
function faltaCheck(c) {
  const f = CHECK.filter(([k]) => !c[k]).map(([, r]) => r);
  return f.length ? `Falta marcar: ${f.join('; ')}.` : '';
}
function depoisCheck(a) {
  const b = $('[data-avisar-pl]'); if (b) b.addEventListener('click', () => avisarVizinhos(a));
  $$('[data-marca]').forEach((m) => m.addEventListener('click', () => {
    const k = m.dataset.marca, c = (a.checklist = a.checklist || {});
    if (c[k]) delete c[k]; else c[k] = N.agoraUTC();
    m.setAttribute('aria-pressed', c[k] ? 'true' : 'false'); salvar();
    const livre = emCampo(a) || CHECK.every(([x]) => c[x]);
    $('[data-seguir]').disabled = !livre; const fl = $('[data-falta]'); fl.hidden = livre; fl.textContent = faltaCheck(c);
  }));
}

function passoRegras() {
  return `<section class="mp-cartao"><h2 class="mp-titulo">O que trava e o que avisa</h2>
    <p class="pm-apoio">A decisão de aplicar é do RT e do piloto. Cada trava diz o motivo e como resolver.</p>
    <div class="pl-regras" id="pl-regras" aria-live="polite"><p class="pl-sem">Conferindo o que trava a aplicação…</p></div></section>
  <div class="pm-pe"><p class="trava" data-pe-trava hidden>${ic('lacre')} <span>Resolva ou libere com justificativa o que trava antes de começar.</span></p>
    <button type="button" class="mp-bt mp-bt-verde pm-principal" data-seguir="calda" disabled>Continuar para a calda ›</button></div>`;
}
async function depoisRegras(a, ficha) {
  const med = medicaoRecente(a), cd = (a.voos || []).length ? N.conferenciaDose(a) : null;
  // o clima entra no passo "Vento"; aqui só se já existe medição recente do anemômetro
  const ctx = { aplicacao: a, dose: cd ? { difProd: cd.difProd, difCalda: cd.difCalda } : undefined };
  if (med) ctx.clima = climaRegra({ cl: comDt(med), tipo: 'medicao' });
  const r = await painelRegras($('#pl-regras'), ctx, { aoMudar: mostra, liberar: true });
  if (ficha !== vez || !r) return;
  const pode = r.pode === true || emCampo(a), b = $('[data-seguir]'), tr = $('[data-pe-trava]');
  if (b) b.disabled = !pode;
  mostraFalta(r, pode);
}

function passoCalda(a, t, r) {
  const at = N.areaTalhao(t), ar = N.areaAp(a), falta = Math.max(0, Math.round((at - ar) * 100) / 100), usaFalta = ar > 0 && falta > 0;
  const dr = dronesDe(a)[0], conf = (a.conferencias || []).slice(-1)[0];
  return `<form class="mp-cartao pm-form" id="f-cal" data-rascunho="cal"><h2 class="mp-titulo">Calda por tanque</h2>
    ${r ? `<p class="pm-apoio">Receita nº ${esc(r.numero)} · ${esc(fmtN(r.taxaLha != null ? r.taxaLha : r.calda))} L/ha de calda</p>` : ''}
    <div class="mp-grade2"><label class="mp-campo">${usaFalta ? 'Área que falta (ha)' : 'Área (ha)'}<input name="area" inputmode="decimal" value="${esc(numIn(Math.round((usaFalta ? falta : at) * 100) / 100))}"></label>
    <label class="mp-campo">Tanque (L)<input name="tanque" inputmode="decimal" value="${esc(numIn((dr && dr.tanque) || ''))}"></label></div></form>
  <div class="pm-saida" id="pl-calda" aria-live="polite"></div>
  ${conf ? `<p class="mp-aviso ${conf.ok ? 'mp-aviso-certo' : 'mp-aviso-atencao'}">${ic(conf.ok ? 'ok' : 'alerta')}<span>${conf.ok ? 'Mistura conferida' : 'A última conferência da mistura deu diferença'}${conf.por ? ` · ${esc(conf.por)}` : ''}</span></p>` : ''}
  <div class="pm-pe"><button type="button" class="mp-bt mp-bt-verde pm-principal" data-seguir="vento">Calda pronta: medir o vento ›</button>
    <a class="bt mp-bt mp-bt-contorno" href="#calda/${esc(a.id)}">${ic('gota')} Conferir a mistura com o auxiliar</a></div>`;
}
function desenhaCalda(a) {
  const f = $('#f-cal'), saida = $('#pl-calda'); if (!f || !saida) return;
  const r = N.receita(a.receitaId);
  if (!r) { saida.innerHTML = `<p class="mp-aviso mp-aviso-trava">${ic('alerta')}<span>Sem receita: a dose da calda vem da receita ou da bula, e o cálculo por tanque precisa dela. Confira a dose na bula.</span></p>`; return; }
  const c = calcularCalda({ areaHa: num(f.area.value), taxaLha: r.taxaLha != null ? r.taxaLha : r.calda, tanqueL: num(f.tanque.value), itens: itensDaReceita(r), produtos: db().produtos });
  if (!c.ok) { saida.innerHTML = `<section class="mp-cartao"><ul class="mp-lista">${c.erros.map((e) => `<li class="nao">${ic('alerta')}<span>${esc(e)}</span></li>`).join('')}</ul></section>`; return; }
  const ultima = c.ultimaL > 0 ? c.cargas[c.cargas.length - 1] : null;
  const carga = (cg, tit) => `<section class="mp-cartao"><h2 class="mp-titulo">${tit}</h2><p class="rc-sub">${esc(fmtN(cg.caldaL))} L de calda · ${esc(fmtN(cg.ha, 2))} ha</p>
    <ol class="rc-mistura"><li><span>Água (comece com metade)</span><b>${esc(fmtN(cg.aguaL))} L</b></li>${cg.produtos.map((x) => `<li><span>${esc(x.nome)}</span><b>${esc(fmtQtd(x.qtd, x.base))}</b></li>`).join('')}</ol></section>`;
  saida.innerHTML = `<section class="mp-cartao"><div class="mp-grade2"><div><span class="mp-rotulo">Cargas</span><span class="mp-num">${c.nCargas}</span></div><div><span class="mp-rotulo">Calda total</span><span class="mp-num">${esc(fmtN(c.caldaL))} L</span></div></div>
      <p class="rc-sub">${c.igualadas ? `${c.nCargas} cargas iguais de ${esc(fmtN(c.cargaL))} L` : c.cargasCheias ? `${c.cargasCheias} carga${c.cargasCheias === 1 ? '' : 's'} cheia${c.cargasCheias === 1 ? '' : 's'} de ${esc(fmtN(c.tanqueL))} L` : ''}${c.cargasCheias && ultima ? ' + ' : ''}${ultima ? `1 de ${esc(fmtN(c.ultimaL))} L` : ''}</p></section>
    ${c.avisos.map((x) => `<p class="mp-aviso mp-aviso-atencao">${ic('alerta')}<span>${esc(x)}</span></p>`).join('')}
    ${c.cargasCheias ? carga(c.cargas[0], c.igualadas ? `Cada carga (${c.nCargas}×, iguais)` : `Cada carga cheia (${c.cargasCheias}×)`) : ''}
    ${ultima ? carga(ultima, 'Última carga') : ''}`;
}
function depoisCalda(a) {
  const f = $('#f-cal'); if (!f) return;
  f.addEventListener('input', () => desenhaCalda(a));
  f.addEventListener('submit', (e) => e.preventDefault());
  desenhaCalda(a);
}

function passoVento(a, t) {
  const f = t && N.fazenda(t.fazendaId), med = medicaoRecente(a), rg = med && N.regraClima(comDt(med));
  const aparelho = ((db().aplicacoes.flatMap((x) => x.clima || []).filter((c) => c && c.origem === 'medicao' && c.aparelho).slice(-1)[0]) || {}).aparelho || '';
  const fora = med && !rg.pode && a.status === 'andamento';
  return `<section class="mp-cartao pl-clima pm-clima" id="pl-clima"><h2 class="mp-titulo">Clima no talhão</h2>
    <p class="pm-fonte" id="pl-fonte"><span>carregando…</span></p><div class="pl-cl-grade" id="pl-cl-grade"></div><div class="pl-sinal" id="pl-sinal"></div>
    <p class="pl-faixa">${ic('arvore')} <span>${f && f.sensiveis && f.sensiveis.length && t.pol && t.pol.length > 2 ? esc(distanciasSensiveis(t, f.sensiveis).slice(0, 2).map((x) => `${x.s.nome} a ${x.d < 1000 ? n0(x.d) + ' m' : n1(x.d / 1000) + ' km'}`).join(' · ')) : 'Sem áreas sensíveis cadastradas'}</span></p></section>
  <div class="pl-regras" id="pl-regras" aria-live="polite"></div>
  <form class="mp-cartao pm-form" id="f-med" data-rascunho="med" ${med ? 'hidden' : ''}><h2 class="mp-titulo">Medição do anemômetro</h2>
    <p class="pm-apoio">O que o aparelho mostra agora, no talhão.</p>
    <div class="mp-grade2"><label class="mp-campo">Vento (km/h)<input name="vento" inputmode="decimal" required></label><label class="mp-campo">Rajada (km/h)<input name="rajada" inputmode="decimal"></label></div>
    <div class="mp-grade2"><label class="mp-campo">Temperatura (°C)<input name="temp" inputmode="decimal" required></label><label class="mp-campo">Umidade (%)<input name="ur" inputmode="decimal" required></label></div>
    <label class="mp-campo">Direção do vento<select name="dir"><option value="">não sei</option>${['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'].map((x, i) => `<option value="${i * 45}">${x}</option>`).join('')}</select></label>
    <label class="mp-campo">Aparelho<input name="aparelho" value="${esc(aparelho)}" placeholder="ex.: anemômetro Kestrel 3000"></label>
    <button class="mp-bt mp-bt-verde ${med ? '' : 'pm-principal'}">${ic('vento')} Salvar medição</button></form>
  <div class="pm-pe"><p class="trava" data-pe-trava hidden>${ic('lacre')} <span>Resolva ou libere com justificativa o que trava antes de começar.</span></p>
    ${fora ? `<button type="button" class="mp-bt mp-bt-laranja pm-principal" data-pausar-ja="${esc(rg.motivos[0])}">${ic('pausa')} Pausar agora</button><button type="button" class="mp-bt mp-bt-contorno" data-seguir="voos">Voltar para os voos</button>`
    : med ? `<button type="button" class="mp-bt mp-bt-verde pm-principal" data-seguir="voos" data-campo>${emCampo(a) ? 'Voltar para os voos' : 'Ir para os voos'} ›</button>`
    : `<button type="button" class="mp-bt mp-bt-contorno" data-seguir="voos" data-campo>Seguir sem medição</button>`}
    ${med ? `<button type="button" class="mp-bt mp-bt-contorno" data-medir>${ic('vento')} Medir de novo</button>` : ''}
    ${btDesfazer(a)}</div>`;
}
async function depoisVento(a, ficha) {
  const f = $('#f-med');
  if (f) f.addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target);
    if ([o.vento, o.temp, o.ur].some((x) => x === '' || x == null)) { toast('Preencha vento, temperatura e umidade.', true); return; }
    const c = { vento: num(o.vento), rajada: o.rajada === '' ? null : num(o.rajada), temp: num(o.temp), ur: num(o.ur), dir: o.dir === '' ? null : +o.dir };
    // medição do anemômetro (ou estação) no talhão: entra na série como medição, nunca como previsão
    const l = leituraClima(c, { origem: 'medicao', aparelho: (o.aparelho || '').trim() || 'anemômetro do piloto', h: agora(a) });
    if (!(a.voos || []).length) l.antesDoVoo = true;
    (a.clima = a.clima || []).push(l); anota(a, { t: 'med', emUTC: l.emUTC, h: l.h });
    delete rascunho[a.id + ':med'];
    registrar(`anotou medição de clima em ${N.nomeTalhao(N.talhao(a.talhaoId))}`); salvar(); toast('Medição guardada.'); mostra();
  });
  const bm = $('[data-medir]'); if (bm) bm.addEventListener('click', () => { f.hidden = false; bm.hidden = true; const i = $('input', f); if (i) i.focus(); f.scrollIntoView({ block: 'start' }); });
  const bp = $('[data-pausar-ja]'); if (bp) bp.addEventListener('click', () => pausar(a, bp.dataset.pausarJa));
  const info = await climaAtual(a);
  if (ficha !== vez) return;
  pintaClima(info, a.status === 'pausada', faltaMedirParaRetomar(a));
  const cd = (a.voos || []).length ? N.conferenciaDose(a) : null;
  const r = await painelRegras($('#pl-regras'), { aplicacao: a, clima: climaRegra(info), dose: cd ? { difProd: cd.difProd, difCalda: cd.difCalda } : undefined }, { aoMudar: mostra, liberar: true });
  if (ficha !== vez || !r) return;
  // aqui ficam as regras do clima e qualquer trava que ainda impeça de começar; o resto está no passo "Travas"
  const el = $('#pl-regras'), some = new Set(r.itens.filter((i) => !DO_CLIMA.includes(i.regra) && !(i.nivel === 'bloqueia' && !i.liberado)).map((i) => i.id));
  $$('[data-regra]', el).forEach((li) => { if (some.has(li.dataset.regra)) li.remove(); });
  if (!$('[data-regra]', el)) el.innerHTML = info.cl ? '<p class="mp-aviso mp-aviso-certo">Clima sem trava e sem aviso.</p>' : '';
  const pode = r.pode === true || emCampo(a);
  $$('[data-campo]').forEach((b) => { b.disabled = !pode; });
  mostraFalta(r, pode);
}

function passoVoos(a, t) {
  const at = N.areaTalhao(t), ar = N.areaAp(a), cal = N.caldaAp(a), voos = a.voos || [], pct = at ? Math.min(100, ar / at * 100) : 0;
  const temMapa = t && t.pol && t.pol.length > 2, pausa = a.status === 'pausada' ? (a.pausas || []).slice(-1)[0] : null;
  const temMedicao = (a.clima || []).some((c) => c && c.origem === 'medicao'), medirAntes = faltaMedirParaRetomar(a);
  const drs = dronesDe(a), outras = db().aplicacoes.filter((x) => x.id !== a.id && x.status !== 'concluida' && x.status !== 'cancelada' && (x.dia === N.hoje() || emCampo(x)));
  const linhaDrone = (x) => { const vs = voos.filter((v) => v.droneId === x.id); return `<li><b>${esc(x.nome)}</b><span>${vs.length} voo${vs.length === 1 ? '' : 's'} · ${nL(vs.reduce((s, v) => s + (+v.caldaL || 0), 0))} L de calda · ${x.tanque ? `tanque ${esc(x.tanque)} L` : 'tanque não informado'}${(() => { const nb = (db().baterias || []).filter((b) => b && b.droneId === x.id && !/^baixad/.test(b.status || '')).length || +x.baterias || 0; return nb ? ` · ${nb} bateria${nb === 1 ? '' : 's'}` : ''; })()}</span></li>`; };
  const linhaVoo = (v, i) => `<li><b>${i + 1}º · ${esc(v.ini || '—')}–${esc(v.fim || '—')}</b><span>${esc((N.drone(v.droneId) || {}).nome || 'drone')} · ${nL(v.caldaL)} L${v.linha && v.linha.length > 1 ? ' · trajeto do drone' : v.areaHa != null ? ` · ${n1(v.areaHa)} ha` : ''}</span></li>`;
  return `<section class="pl-prog pm-prog-ap ${temMapa ? '' : 'pm-sem-mapa'}">${temMapa ? '<div class="mapa mapa-pl" id="mapa-pl"></div>' : ''}<div><small>Progresso da aplicação</small><b class="pl-pct">${n0(pct)}%</b><span><b>${n1(ar)}</b> de ${ha(at)}</span><small>calda ${nL(cal)} L</small><div class="barra"><i data-larg="${pct}"></i></div></div></section>
  ${pausa ? `<p class="mp-aviso mp-aviso-atencao pm-pausada">${ic('pausa')}<span><b>Pausada desde ${esc(pausa.ini)}</b><br>${esc(pausa.motivo || '')}</span></p>` : ''}
  <section class="mp-cartao pm-clima"><p class="pm-fonte" id="pl-fonte"><span>carregando…</span></p><div class="pl-sinal" id="pl-sinal"></div>
    ${temMedicao ? '' : `<p class="pm-apoio">${ic('alerta')} Sem medição em campo nesta aplicação.</p>`}</section>
  <p class="trava" data-pe-trava hidden>${ic('lacre')} <span>Resolva ou libere com justificativa o que trava antes de começar.</span></p>
  <div class="pm-pe">
    ${pausa && medirAntes ? `<p class="mp-aviso mp-aviso-atencao">${ic('vento')}<span>Meça o vento de novo antes de retomar.</span></p><button type="button" class="mp-bt mp-bt-laranja pm-principal" data-seguir="vento">${ic('vento')} Medir o vento</button>`
    : pausa ? `<button type="button" class="mp-bt mp-bt-verde pm-principal" data-retomar>${ic('ok')} Retomar</button>`
    : `<button type="button" class="mp-bt mp-bt-verde pm-principal" data-seguir="voo" data-campo ${a.status === 'agendada' ? 'disabled' : ''}>${ic('mais1')} Registrar voo</button>`}
    <button type="button" class="mp-bt mp-bt-contorno" data-arquivo data-campo ${a.status === 'agendada' ? 'disabled' : ''}>${ic('baixar')} Trajeto do drone</button>
    <button type="button" class="mp-bt mp-bt-contorno" data-ver-travas hidden>${ic('lacre')} Ver as travas</button>
    ${btDesfazer(a)}</div>
  <section class="mp-cartao"><h2 class="mp-titulo">Voos registrados (${voos.length})</h2>
    ${voos.length ? `<ol class="pm-voos">${voos.map(linhaVoo).join('')}</ol>` : '<p class="pm-vazio">Nenhum voo ainda. Tem o arquivo do voo (KML do SmartFarm ou do controle)? Use “Trajeto do drone”: a área sai sozinha e a cobertura aparece no mapa.</p>'}
    ${drs.length ? `<ul class="pm-voos pm-drones">${drs.map(linhaDrone).join('')}</ul>` : ''}</section>
  <div class="pm-pe">
    <button type="button" class="mp-bt mp-bt-contorno" data-seguir="vento">${ic('vento')} Medir o vento</button>
    ${a.status === 'andamento' ? `<button type="button" class="mp-bt mp-bt-laranja" data-seguir="pausa">${ic('pausa')} Pausar por vento</button>` : ''}
    <button type="button" class="mp-bt mp-bt-contorno" data-seguir="encerrar" ${voos.length ? '' : 'disabled'}>${ic('lacre')} Encerrar talhão</button>
    ${voos.length ? '' : '<p class="pm-apoio">Para encerrar, registre pelo menos um voo.</p>'}
    ${outras.length ? `<a class="bt mp-bt mp-bt-contorno" href="#piloto">Trocar de OS (${outras.length} aberta${outras.length === 1 ? '' : 's'} hoje)</a>` : ''}</div>`;
}
async function depoisVoos(a, ficha) {
  const t = N.talhao(a.talhaoId), el = $('#mapa-pl');
  if (el && t) { const m = criarMapa(el, { rolar: false }); mapas.push(m); talhaoNoMapa(m, t, { opacidade: 0.15, rotulo: false }); trajetosNoMapa(m, a.voos); enquadrar(m, [t.pol], 8); }
  // o arquivo do drone (SmartFarm, KML, KMZ, CSV) entra pela tela de importação, já com esta aplicação escolhida
  const ba = $('[data-arquivo]'); if (ba) ba.addEventListener('click', () => ir('importar/' + a.id));
  const br = $('[data-retomar]'); if (br) br.addEventListener('click', () => {
    if (faltaMedirParaRetomar(a)) { toast('Meça o vento de novo antes de retomar.', true); mostra(); return; }
    const p = (a.pausas || []).find((x) => !x.fim), h = agora(a);
    if (p) p.fim = h;
    a.status = 'andamento'; anota(a, { t: 'retomada', fim: h });
    registrar(`retomou ${N.nomeTalhao(t)}`); salvar(); toast('Retomada.'); mostra();
  });
  const bt = $('[data-ver-travas]'); if (bt) bt.addEventListener('click', () => vai(a, 'regras'));
  const info = await climaAtual(a);
  if (ficha !== vez) return;
  pintaClima(info, a.status === 'pausada', faltaMedirParaRetomar(a));
  // só começa a aplicação com as travas resolvidas ou liberadas; depois de começar, o sistema avisa e o piloto decide
  if (a.status !== 'agendada') return;
  const r = await travasDe(a, info).catch((e) => { console.warn('Hersa: travas do campo não carregaram.', e); return null; });
  if (ficha !== vez || !r) return;
  $$('[data-campo]').forEach((b) => { b.disabled = !r.pode; });
  mostraFalta(r, r.pode);
  if (bt) bt.hidden = r.pode;
}

function passoVoo(a, t, r) {
  const d = db(), pils = d.pessoas.filter(ehPiloto), esc0 = dronesDe(a), drs = esc0.concat(d.drones.filter((x) => !esc0.includes(x)));
  const voos = a.voos || [], h = agora(a), ult = voos[voos.length - 1];
  // início = fim do último voo (ou a hora de início da aplicação); nunca depois de agora
  let iniVoo = (ult && (ult.fim || ult.ini)) || a.ini || h; if (N.horaMin(iniVoo) > N.horaMin(h)) iniVoo = h;
  return `<form class="mp-cartao pm-form" id="f-voo" data-rascunho="voo"><h2 class="mp-titulo">Registrar voo</h2>
    <label class="mp-campo">Drone<select name="drone">${drs.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}${x.tanque ? ` · ${esc(x.tanque)} L` : ''}</option>`).join('') || '<option value="">sem drone cadastrado</option>'}</select></label>
    <label class="mp-campo">Piloto<select name="piloto">${pils.map((p) => `<option value="${esc(p.id)}" ${(a.equipe || [])[0] === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('') || '<option value="">sem piloto cadastrado</option>'}</select></label>
    <div class="mp-grade2"><label class="mp-campo">Início<input type="time" name="ini" value="${esc(iniVoo)}"></label><label class="mp-campo">Fim<input type="time" name="fim" value="${esc(h)}"></label></div>
    <div class="mp-grade2"><label class="mp-campo">Calda usada (L)<input name="calda" inputmode="decimal" required></label><label class="mp-campo">Área (ha)<input name="area" inputmode="decimal" required></label></div>
    <div class="mp-grade2"><label class="mp-campo">Faixa (m)<input name="largura" inputmode="decimal" value="${esc(numIn(d.cfg.largura))}"></label><label class="mp-campo">Altura (m)<input name="altura" inputmode="decimal" value="3,5"></label></div>
    ${r ? `<p class="pm-apoio">Pela receita: ${n0(r.calda)} L/ha de calda.</p>` : ''}
    <button class="mp-bt mp-bt-verde pm-principal">${ic('ok')} Salvar voo</button></form>
  <div class="pm-pe"><button type="button" class="mp-bt mp-bt-contorno" data-arquivo>${ic('baixar')} Tenho o arquivo: trajeto do drone</button></div>`;
}
function depoisVoo(a) {
  const d = db(), t = N.talhao(a.talhaoId), f = $('#f-voo');
  const ba = $('[data-arquivo]'); if (ba) ba.addEventListener('click', () => ir('importar/' + a.id));
  if (!f) return;
  f.addEventListener('submit', (e) => {
    e.preventDefault(); const o = lerForm(e.target);
    if (!(num(o.calda) > 0) || !(num(o.area) > 0)) { toast('Informe a calda usada e a área do voo.', true); return; }
    if (!o.ini || !o.fim) { toast('Informe o início e o fim do voo.', true); return; }
    if (N.horaMin(o.fim) < N.horaMin(o.ini)) { toast('O fim do voo não pode ser antes do início.', true); return; }
    const hjAp = N.hoje(N.fusoAp(a));
    if ((!a.dia || a.dia >= hjAp) && N.horaMin(o.fim) > N.horaMin(agora(a))) { toast(`O fim do voo não pode ser depois de agora (${agora(a)}).`, true); return; }
    const v = { id: uid('v'), droneId: o.drone, pilotoId: o.piloto, ini: o.ini, fim: o.fim, minutos: Math.max(1, N.horaMin(o.fim) - N.horaMin(o.ini)), caldaL: num(o.calda), largura: num(o.largura) || d.cfg.largura, altura: num(o.altura), linha: [], areaHa: num(o.area), origem: 'manual', arquivo: '' };
    const eraAgendada = a.status === 'agendada', iniAntes = a.ini || '';
    (a.voos = a.voos || []).push(v);
    if (eraAgendada) { a.status = 'andamento'; if (!a.ini) a.ini = o.ini; }
    const hj = N.hoje(N.fusoAp(a)); if (a.dia && a.dia > hj && !a.lacre) { if (!a.diaAgendado) a.diaAgendado = a.dia; a.dia = hj; }
    anota(a, { t: 'voo', id: v.id, eraAgendada, iniAntes }); delete rascunho[a.id + ':voo'];
    const r2 = N.receita(a.receitaId), cd = N.conferenciaDose(a);
    registrar(`registrou voo do ${(N.drone(v.droneId) || {}).nome || 'drone'} em ${N.nomeTalhao(t)}`);
    try { sincronizar(N.db); } catch (err) { console.warn('Hersa: a OS não acompanhou o voo.', err); }
    salvar();
    toast(cd && !cd.ok && r2 ? `Atenção: ${n1(cd.caldaHa)} L/ha de calda contra ${n0(r2.calda)} L/ha da receita.` : 'Voo registrado.', !!(cd && !cd.ok));
    vai(a, 'voos');
  });
}

function passoPausa(a) {
  const med = medicaoRecente(a), rg = med && N.regraClima(comDt(med));
  const lista = (rg && !rg.pode ? rg.motivos.slice(0, 2) : []).concat(MOTIVOS_PAUSA);
  return `<section class="mp-cartao"><h2 class="mp-titulo">Por que parou?</h2><p class="pm-apoio">Um toque registra a pausa com a hora (${esc(agora(a))}).</p>
    <div class="pm-pe">${lista.map((m, i) => `<button type="button" class="mp-bt ${i === 0 ? 'mp-bt-laranja pm-principal' : 'mp-bt-contorno'}" data-motivo="${esc(m)}">${esc(m)}</button>`).join('')}</div></section>`;
}
function pausar(a, motivo) {
  if (a.status !== 'andamento') { vai(a, 'voos'); return; }
  (a.pausas = a.pausas || []).push({ ini: agora(a), iniUTC: N.agoraUTC(), fim: '', motivo: motivo || 'outro' }); a.status = 'pausada'; anota(a, { t: 'pausa' });
  registrar(`pausou ${N.nomeTalhao(N.talhao(a.talhaoId))} por clima`); salvar(); toast('Pausa registrada com a hora.'); vai(a, 'voos');
}

function passoEncerrar(a, t) {
  const at = N.areaTalhao(t), ar = N.areaAp(a), cal = N.caldaAp(a), cd = N.conferenciaDose(a), r = N.receita(a.receitaId);
  const med = (a.clima || []).filter((c) => c && c.origem === 'medicao').length, lib = (a.liberacoes || []).length, pa = (a.pausas || []).length;
  return `<section class="mp-cartao"><h2 class="mp-titulo">Conferir antes de lacrar</h2>
    <dl class="pm-resumo">
      <div><dt>Área aplicada</dt><dd>${n1(ar)} de ${ha(at)}</dd></div>
      <div><dt>Calda</dt><dd>${nL(cal)} L</dd></div>
      <div><dt>Voos</dt><dd>${(a.voos || []).length}</dd></div>
      <div><dt>Medições em campo</dt><dd>${med}</dd></div>
      <div><dt>Pausas</dt><dd>${pa}</dd></div>
      <div><dt>Liberações com justificativa</dt><dd>${lib}</dd></div>
    </dl></section>
  ${cd && !cd.ok && r ? `<p class="mp-aviso mp-aviso-atencao">${ic('alerta')}<span>Calda de ${n1(cd.caldaHa)} L/ha contra ${n0(r.calda)} L/ha da receita. Se algum voo ficou errado, volte e corrija antes de lacrar.</span></p>` : ''}
  ${med ? '' : `<p class="mp-aviso mp-aviso-atencao">${ic('alerta')}<span>Sem medição em campo: no relatório o clima aparece como previsão, com esse nome.</span></p>`}
  <p class="pm-apoio">O registro é lacrado agora: depois disso, qualquer correção fica listada no relatório com o motivo.${navigator.onLine ? '' : ' Sem sinal, o lacre fica no aparelho e sobe sozinho quando o sinal voltar.'}</p>
  <div class="pm-pe"><button type="button" class="mp-bt mp-bt-laranja pm-principal" data-lacrar>${ic('lacre')} Encerrar e lacrar</button>
    <button type="button" class="mp-bt mp-bt-contorno" data-seguir="voos">Voltar para os voos</button></div>`;
}
function depoisEncerrar(a) {
  const b = $('[data-lacrar]'); if (!b) return;
  const lacrar = async () => {
    b.disabled = true; b.textContent = 'Lacrando…';
    // N.encerrar põe o fim, fecha as pausas, estima o produto e lacra; só depois marca como concluída.
    // Se o lacre falhar, o talhão continua aberto e o aviso (de N.encerrar) diz o que fazer.
    try { await N.encerrar(a); } catch (e) { console.warn('Hersa: o talhão não foi encerrado.', e); mostra(); return; }
    registrar(`encerrou e lacrou ${N.nomeTalhao(N.talhao(a.talhaoId))}`);
    try { sincronizar(N.db); } catch (err) { console.warn('Hersa: a OS não acompanhou o encerramento.', err); }
    delete mem.desfazer[a.id]; delete mem.passo[a.id]; guardaMem();
    salvar(); toast('Talhão encerrado e lacrado.'); mostra();
  };
  b.addEventListener('click', () => {
    const at = N.areaTalhao(N.talhao(a.talhaoId)), ar = N.areaAp(a);
    // menos de 80% do talhão coberto: pede confirmação antes de lacrar (depois do lacre só dá para corrigir com motivo)
    if (at > 0 && ar < at * 0.8) confirmar(`Foram aplicados ${n1(ar)} de ${n1(at)} ha. Encerrar assim mesmo?`, 'Depois do lacre, o que faltou só pode ser corrigido com motivo no relatório.', 'Encerrar e lacrar', lacrar);
    else lacrar();
  });
}

// estado do lacre em palavras: no aparelho até o servidor responder
function textoLacre(a) {
  const e = N.estadoLacre(a);
  if (e === 'servidor') return { cls: 'mp-aviso-certo', tit: 'Lacrado e guardado no servidor.', sub: 'O registro do servidor confere com o deste aparelho.' };
  if (e === 'aguardando') return { cls: 'mp-aviso-atencao', tit: 'Lacrado no aparelho, aguardando servidor.',
    sub: !navigator.onLine ? 'Sem sinal: o lacre sobe sozinho quando o sinal voltar. Não precisa fazer nada.' : conta() ? 'O envio está na fila e sobe em instantes.' : 'Na demonstração o lacre fica só neste aparelho. Na conta da empresa ele sobe para o servidor.' };
  return { cls: 'mp-aviso-atencao', tit: 'Lacrado neste aparelho.', sub: 'Lacre de versão antiga, sem registro no servidor.' };
}
function passoFim(a, t) {
  const L = a.lacre, x = L && textoLacre(a);
  return `${L ? `<p class="mp-aviso ${x.cls} pm-lacre" data-lacre-estado="${esc(N.estadoLacre(a) || '')}">${ic('lacre')}<span><b>${x.tit}</b><br>${x.sub}</span></p>`
    : `<p class="aviso-a pl-ok">${ic('alerta')} <span>Talhão encerrado às ${esc(a.fim)}, mas sem lacre neste aparelho.</span></p>`}
  <section class="mp-cartao"><h2 class="mp-titulo">Talhão encerrado às ${esc(a.fim || '—')}</h2>
    <dl class="pm-resumo">
      <div><dt>Área aplicada</dt><dd>${n1(N.areaAp(a))} de ${ha(N.areaTalhao(t))}</dd></div>
      <div><dt>Calda</dt><dd>${nL(N.caldaAp(a))} L</dd></div>
      <div><dt>Voos</dt><dd>${(a.voos || []).length}</dd></div>
      ${L ? `<div><dt>Código do lacre</dt><dd><code>${esc(N.codigoCurto(L.hash))}</code></dd></div>` : ''}
    </dl></section>
  <div class="pm-pe"><a class="bt mp-bt mp-bt-verde pm-principal" href="#piloto">Próxima OS ›</a>
    <a class="bt mp-bt mp-bt-contorno" href="#aplicacao/${esc(a.id)}">Ver o relatório</a></div>`;
}
function depoisFim(a) {
  // quando o servidor responde (app.js grava a resposta no lacre), a tela troca "aguardando" por "guardado no servidor"
  const antes = N.estadoLacre(a);
  if (antes !== 'aguardando') return;
  const id = setInterval(() => { if (N.estadoLacre(a) !== antes) mostra(); }, 2500);
  aoSair(() => clearInterval(id));
}

// ---------------------------------------------------------------- tela e ligações
function telaPiloto(id) {
  const a = id && N.aplicacao(id);
  if (!a) return telaLista(id ? 'Essa aplicação não está neste aparelho. Escolha uma OS do dia.' : '');
  if (a.status === 'cancelada') return telaLista('Essa aplicação foi cancelada.');
  const t = N.talhao(a.talhaoId), r = N.receita(a.receitaId), p = r ? N.produto(r.produtoId) : N.produto(a.produtoId), passo = passoDe(a);
  const prods = r ? itensDaReceita(r).map((x) => { const pr = N.produto(x.produtoId); return pr ? `${pr.nome}${x.dose != null && x.dose !== '' ? ` ${fmtN(x.dose)} ${x.unidade || 'L/ha'}` : ''}` : ''; }).filter(Boolean) : [];
  const prodTxt = prods.length ? prods.join(' + ') : p ? p.nome : 'sem produto';
  const corpo = passo === 'check' ? passoCheck(a, t, r, p) : passo === 'regras' ? passoRegras() : passo === 'calda' ? passoCalda(a, t, r) : passo === 'vento' ? passoVento(a, t)
    : passo === 'voo' ? passoVoo(a, t, r) : passo === 'pausa' ? passoPausa(a) : passo === 'encerrar' ? passoEncerrar(a, t) : passo === 'fim' ? passoFim(a, t) : passoVoos(a, t);
  return `<div class="piloto mp pm" data-passo="${passo}">
  ${cabeca(esc(N.nomeTalhao(t)), `${[esc((t && t.cultura) || ''), esc(prodTxt)].filter(Boolean).join(' · ')}${r ? ` · calda ${n0(r.calda)} L/ha · receita ${esc(r.numero)}` : ''}`)}
  ${semSinal()}
  ${progresso(passo)}
  ${corpo}
  </div>`;
}
function ligaRascunho(a) {
  $$('form[data-rascunho]').forEach((f) => {
    const k = a.id + ':' + f.dataset.rascunho, g = rascunho[k];
    if (g) Object.keys(g).forEach((n) => { const c = f.elements[n]; if (c && g[n] !== undefined) c.value = g[n]; });
    f.addEventListener('input', () => { rascunho[k] = lerForm(f); });
  });
}
const depoisPiloto = (id) => {
  const ficha = ++vez;
  // no campo o aparelho não pode apagar o que ainda não subiu: pede armazenamento persistente ao entrar (uma vez por abertura)
  if (!pediuPersistencia && window.hersaFila && typeof window.hersaFila.pedirPersistencia === 'function') { pediuPersistencia = true; try { window.hersaFila.pedirPersistencia(); } catch (e) { console.warn('Hersa: o aparelho não confirmou o armazenamento persistente.', e); } }
  const a = id && N.aplicacao(id), raiz = $('#tela .pm');
  if (!raiz) return;
  if (!a || a.status === 'cancelada' || raiz.dataset.passo === 'lista') {
    $('[data-voltar]').addEventListener('click', () => ir('hoje'));
    $$('[data-abrir]').forEach((b) => b.addEventListener('click', () => ir('piloto/' + b.dataset.abrir)));
    const te = $('[data-toda-equipe]'); if (te) te.addEventListener('click', () => { todaEquipe = true; mostra(); });
    return;
  }
  const passo = raiz.dataset.passo;
  $('[data-voltar]').addEventListener('click', () => { const p = anterior(passo); if (p && passo !== 'fim') vai(a, p); else ir('piloto'); });
  $$('[data-seguir]').forEach((b) => b.addEventListener('click', () => vai(a, b.dataset.seguir)));
  $$('[data-motivo]').forEach((b) => b.addEventListener('click', () => pausar(a, b.dataset.motivo)));
  const bd = $('[data-desfazer]');
  if (bd) bd.addEventListener('click', () => { const r = ultimoRegistro(a); if (r) confirmar(`Desfazer ${r.rotulo}?`, 'O registro sai da aplicação. Fica anotado no histórico que foi desfeito.', 'Desfazer', () => desfazer(a)); });
  ligaRascunho(a);
  aplicarMedidas(raiz);
  const erro = (e) => console.warn('Hersa: o passo do modo piloto não terminou de carregar.', e);
  if (passo === 'check') depoisCheck(a);
  else if (passo === 'regras') depoisRegras(a, ficha).catch(erro);
  else if (passo === 'calda') depoisCalda(a);
  else if (passo === 'vento') depoisVento(a, ficha).catch(erro);
  else if (passo === 'voo') depoisVoo(a);
  else if (passo === 'encerrar') depoisEncerrar(a);
  else if (passo === 'fim') depoisFim(a);
  else if (passo === 'voos') depoisVoos(a, ficha).catch(erro);
};

registrarTela('piloto', telaPiloto, { depois: depoisPiloto, modo: 'piloto', css: ['css/receitas.css', 'css/piloto.css'] }); // receitas.css: travas (rg-*) e mistura (rc-*)
