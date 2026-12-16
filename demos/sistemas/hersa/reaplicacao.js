// Hersa · portal do produtor (lado do app), contestação e reaplicação (F8, F23, F29).
//
// O que mora aqui (sem DOM: roda no navegador e no Node dos testes):
//   1. O que a empresa publica no link do relatório (`dadosRelatorio`) e no aviso ao vizinho (`dadosAvisoVizinho`).
//      O portal (c/hersa.js) mostra os números A PARTIR DO RETRATO LACRADO, e confere o retrato contra o servidor.
//   2. O que chega de volta do portal em nexo_link_respostas (aceite, contestação, "recebi o aviso", "abriu"):
//      vira registro na OS com a HORA DO SERVIDOR (`resposta.criado`), nunca a do aparelho.
//   3. Contestação dentro do prazo abre uma OS filha (origem 'reaplicacao', paiId = OS original) e põe a original em
//      "contestada". A mesma resposta nunca abre duas filhas: o id da filha sai do id da resposta.
//   4. Regra de chuva: só SUGERE se a reaplicação é cobrável; quem decide é a empresa, pelo contrato.
//
// Tudo que vem do produtor entra como texto simples e cortado (limparResposta). A tela ainda passa por esc().
// O prazo é conferido aqui com a hora do servidor: o portal só esconde o botão, quem decide se valeu é esta conta.
import { ETAPAS } from './modelo.js';
import * as T from './tempo.js';
import * as OS from './os.js';
import { simplificar } from './geo.js';

export const POR_PORTAL = 'produtor (portal)';
export const MOTIVOS = {
  chuva: 'Chuva logo depois da aplicação',
  cobertura: 'Falha de cobertura',
  praga: 'Praga viva depois da aplicação',
  vizinho: 'Reclamação de vizinho',
  outro: 'Outro motivo',
};
export const LIMITE_TEXTO = 1000;      // texto livre do aceite e da contestação
export const VALIDADE_LINK_DIAS = 180; // relatório (arquitetura 2.4)
export const TETO_LINK = 180 * 1024;   // o banco aceita 200 KB; fica uma folga
const ESPERA_ORFA_MS = 3 * 864e5;      // resposta sem OS neste aparelho espera a OS chegar por 3 dias

const lista = (x) => (Array.isArray(x) ? x : []);
const ehObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const txt = (v, n) => (v == null || typeof v === 'object' ? '' : String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 160));
const textoLongo = (v, n) => (v == null || typeof v === 'object' ? '' : String(v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n));
const acha = (db, col, id) => (id == null ? undefined : lista(db[col]).find((x) => x && x.id === id));
const idLimpo = (v) => String(v == null ? '' : v).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
const instante = (v) => (v && isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : null);
const horasValidas = (v, padrao) => { const n = Math.round(+v); return isFinite(n) && n >= 1 && n <= 720 ? n : padrao; };
const posConclusao = (o) => ETAPAS.indexOf(o.etapa) >= ETAPAS.indexOf('concluida');

// ---------------------------------------------------------------- o que vem do produtor
/** Só texto e número simples. Motivo fora da lista vira "outro". */
export function limparResposta(d) {
  const x = ehObj(d) ? d : {};
  const h = Number(String(x.horas == null ? '' : x.horas).replace(',', '.'));
  const v = Math.round(+x.versao);
  return {
    nome: txt(x.nome, 120),
    doc: String(x.doc == null || typeof x.doc === 'object' ? '' : x.doc).replace(/\D/g, '').slice(0, 14),
    motivo: Object.prototype.hasOwnProperty.call(MOTIVOS, x.motivo) ? x.motivo : 'outro',
    horas: isFinite(h) && h >= 0 && h <= 240 && x.horas !== '' && x.horas != null ? Math.round(h * 10) / 10 : null,
    texto: textoLongo(x.texto, LIMITE_TEXTO),
    ref: idLimpo(x.ref),
    hash: /^[0-9a-f]{64}$/.test(String(x.hash || '')) ? String(x.hash) : '',
    versao: isFinite(v) && v >= 1 && v < 1000 ? v : null,
  };
}

/** A OS de uma resposta do portal: pelo token do link publicado; sem isso, pela aplicação citada. */
export function ordemDaResposta(db, r) {
  const token = txt(r && r.token, 80);
  const porToken = token && lista(db.ordens).find((o) => ehObj(o) && ehObj(o.portal) && o.portal.token === token);
  if (porToken) return porToken;
  // sem token conhecido não vale a referência que o próprio produtor mandou (ele poderia apontar para a OS de outro)
  return null;
}

// ---------------------------------------------------------------- prazo
/** Prazo de contestação da OS: { ate (ISO UTC) | null, horas, base, local, fuso }. Conta do momento em que o link foi publicado. */
export function prazoContestacao(db, o) {
  const p = ehObj(o && o.portal) ? o.portal : {}, fuso = OS.fusoDaOrdem(db, o);
  const horas = horasValidas(p.contestacaoH, horasValidas(db.cfg && db.cfg.contestacaoH, 48));
  let base = instante(p.publicadoEm);
  if (!base) { const h = lista(o && o.etapas).filter((e) => e && e.etapa === 'concluida').pop(); base = instante(h && h.em); }
  const ate = instante(p.prazo) || (base ? new Date(Date.parse(base) + horas * 3600e3).toISOString() : null);
  const l = ate ? T.utcParaLocal(ate, fuso) : null;
  return { ate, horas, base, local: l ? l.local : null, fuso };
}
/** `quando` (hora do servidor) ainda está dentro do prazo? Sem prazo conhecido, vale. */
export function dentroDoPrazo(db, o, quando) {
  const p = prazoContestacao(db, o), t = Date.parse(quando);
  return !p.ate || !isFinite(t) ? true : t <= Date.parse(p.ate);
}

function carimboServidor(db, o, r) {
  const em = instante(r.criado);
  if (!em) throw new Error('Resposta sem a hora do servidor: não dá para registrar.');
  const l = T.utcParaLocal(em, OS.fusoDaOrdem(db, o));
  return { em, local: l.local, fuso: OS.fusoDaOrdem(db, o) };
}
function conferirResposta(r, acao) {
  if (!ehObj(r) || r.id == null || r.id === '') throw new Error('Resposta sem identificação.');
  if (r.acao && r.acao !== acao) throw new Error(`Resposta do tipo "${txt(r.acao, 30)}" não é ${acao}.`);
}
/** Resposta cuja OS ainda não está neste aparelho: espera (erro = a fila tenta de novo) por 3 dias; depois desiste. */
function orfa(r, opcoes) {
  const agora = opcoes && opcoes.agora != null ? Date.parse(opcoes.agora) || +opcoes.agora : Date.now();
  const t = Date.parse(r.criado);
  if (isFinite(t) && agora - t < ESPERA_ORFA_MS) throw new Error('A OS deste link ainda não chegou neste aparelho. Tenta de novo no próximo sincronismo.');
  return { ordem: null, aplicado: false, motivo: 'sem-os' };
}
const portalDe = (o) => { if (!ehObj(o.portal)) o.portal = {}; return o.portal; };
const jaViu = (o, id) => lista(o.portal && o.portal.respostas).some((x) => String(x) === String(id));
const marcarVista = (o, id) => { const p = portalDe(o); p.respostas = lista(p.respostas).concat([id]).slice(-60); };

// ---------------------------------------------------------------- aceite
/**
 * Resposta { id, token, acao: 'aceite', dados: { nome, doc?, texto?, hash?, versao? }, criado } → o.portal.aceite.
 * Vale o primeiro aceite. Devolve { ordem, aplicado, motivo? }.
 */
export function aplicarAceite(db, resposta, opcoes) {
  const r = resposta || {};
  conferirResposta(r, 'aceite');
  const o = ordemDaResposta(db, r);
  if (!o) return orfa(r, opcoes);
  if (jaViu(o, r.id)) return { ordem: o, aplicado: false, motivo: 'repetida' };
  const d = limparResposta(r.dados), c = carimboServidor(db, o, r), p = portalDe(o);
  marcarVista(o, r.id);
  if (p.aceite) return { ordem: o, aplicado: false, motivo: 'ja-aceita' };
  if (o.contestacao) return { ordem: o, aplicado: false, motivo: 'ja-contestada' };
  p.aceite = { respostaId: r.id, em: c.em, local: c.local, fuso: c.fuso, nome: d.nome, doc: d.doc, texto: d.texto, hash: d.hash, versao: d.versao, noPrazo: dentroDoPrazo(db, o, c.em) };
  return { ordem: o, aplicado: true };
}

// ---------------------------------------------------------------- contestação → OS filha
function criarFilha(db, o, c, opcoes) {
  const id = c.respostaId != null ? `os-rea-${idLimpo(c.respostaId)}` : undefined;
  const ja = id && acha(db, 'ordens', id);
  if (ja) return ja;
  const base = { origem: 'reaplicacao', paiId: o.id, etapa: 'pedido', clienteId: o.clienteId || null, fazendaId: o.fazendaId || null, talhaoIds: lista(o.talhaoIds).slice(),
    cultura: o.cultura || '', servico: 'reaplicação com drone', contratoId: o.contratoId || null,
    reaplicacao: { motivo: c.motivo, horas: c.horas, texto: c.texto, respostaId: c.respostaId == null ? null : c.respostaId, origem: c.origem, cobravel: null, decisao: null,
      sugestao: sugestaoCobranca(db, o, c) } };
  if (ehObj(o.contato)) base.contato = { nome: txt(o.contato.nome, 120), tel: txt(o.contato.tel, 30) };
  if (id) base.id = id;
  const f = OS.novaOrdem(db, base, opcoes);
  f.etapas[0].motivo = `Reaplicação da ${o.num}: ${MOTIVOS[c.motivo]}`.slice(0, 300);
  o.filhaIds = lista(o.filhaIds).filter((x) => x !== f.id).concat([f.id]);
  return f;
}
function contestar(db, o, c, opcoes, livre) {
  // a OS original vai para "contestada" (só depois de concluída; antes disso fica só o registro)
  if (posConclusao(o)) OS.mudarEtapa(db, o, 'contestada', Object.assign({}, opcoes, { motivo: `${MOTIVOS[c.motivo]}${c.texto ? `: ${c.texto}` : ''}`.slice(0, 300), livre }));
  const f = criarFilha(db, o, c, opcoes);
  c.filhaId = f.id;
  o.contestacao = c;
  return f;
}
/**
 * Resposta { id, token, acao: 'contestacao', dados: { nome, doc?, motivo, horas?, texto }, criado }.
 * Dentro do prazo (hora do servidor) e sem aceite anterior: OS original → "contestada" e nasce a OS filha.
 * Fora do prazo ou depois do aceite: fica registrada na OS, sem filha (a empresa decide; ver abrirReaplicacao).
 * Devolve { ordem, filha, criada, foraDoPrazo, aposAceite }.
 */
export function aplicarContestacao(db, resposta, opcoes) {
  const r = resposta || {};
  conferirResposta(r, 'contestacao');
  const o = ordemDaResposta(db, r);
  if (!o) return Object.assign(orfa(r, opcoes), { filha: null, criada: false });
  const filhaId = `os-rea-${idLimpo(r.id)}`;
  if (jaViu(o, r.id) || (o.contestacao && String(o.contestacao.respostaId) === String(r.id))) return { ordem: o, filha: acha(db, 'ordens', filhaId) || null, criada: false, motivo: 'repetida' };
  const d = limparResposta(r.dados), k = carimboServidor(db, o, r), p = portalDe(o);
  marcarVista(o, r.id);
  const linha = { respostaId: r.id, em: k.em, local: k.local, fuso: k.fuso, nome: d.nome, doc: d.doc, motivo: d.motivo, horas: d.horas, texto: d.texto, origem: 'portal' };
  if (o.contestacao) { // segunda contestação da mesma OS: entra como complemento, sem outra filha
    o.contestacao.extras = lista(o.contestacao.extras).concat([linha]).slice(-10);
    return { ordem: o, filha: acha(db, 'ordens', o.contestacao.filhaId) || null, criada: false, motivo: 'complemento' };
  }
  const foraDoPrazo = !dentroDoPrazo(db, o, k.em), aposAceite = !!(p.aceite && Date.parse(p.aceite.em) <= Date.parse(k.em));
  Object.assign(linha, { noPrazo: !foraDoPrazo, aposAceite, filhaId: null });
  if (foraDoPrazo || aposAceite) { o.contestacao = linha; return { ordem: o, filha: null, criada: false, foraDoPrazo, aposAceite }; }
  const f = contestar(db, o, linha, { por: POR_PORTAL, agora: k.em }, true);
  return { ordem: o, filha: f, criada: true, foraDoPrazo: false, aposAceite: false };
}

/**
 * Registro interno (a empresa abre a reaplicação): d = { motivo, horas?, texto }, opcoes = { por, agora? }.
 * Também serve para abrir a filha de uma contestação que chegou fora do prazo. Devolve { ordem, filha }.
 */
export function abrirReaplicacao(db, o, d, opcoes) {
  if (!ehObj(o)) throw new Error('OS não encontrada.');
  const x = ehObj(d) ? d : {};
  if (!Object.prototype.hasOwnProperty.call(MOTIVOS, x.motivo)) throw new Error('Escolha o motivo da reaplicação.');
  if (!posConclusao(o) && o.etapa !== 'contestada') throw new Error('Só uma OS concluída pode ter reaplicação.');
  const ant = ehObj(o.contestacao) ? o.contestacao : null;
  if (ant && ant.filhaId && acha(db, 'ordens', ant.filhaId)) throw new Error('Esta OS já tem uma reaplicação aberta.');
  const l = limparResposta({ motivo: x.motivo, horas: x.horas, texto: x.texto });
  if (l.motivo === 'outro' && l.texto.length < 5) throw new Error('Descreva o motivo: ele fica no histórico da OS.');
  const car = OS.carimbo(db, o, opcoes);
  // contestação do portal que ficou sem filha (fora do prazo ou depois do aceite): a empresa resolveu reaplicar mesmo assim
  const c = ant ? Object.assign(ant, { abertaPor: car.por, abertaEm: car.em })
    : { respostaId: null, em: car.em, local: car.local, fuso: car.fuso, nome: car.por, doc: '', motivo: l.motivo, horas: l.horas, texto: l.texto, origem: 'interno', noPrazo: true, aposAceite: false, filhaId: null };
  const f = contestar(db, o, c, opcoes, true);
  return { ordem: o, filha: f };
}

// ---------------------------------------------------------------- chuva e cobrança
/**
 * O que está registrado de clima nas aplicações da OS, separado pela origem (nunca misturar previsão com medição).
 * opcoes.reanalise: horas da reanálise ([{ emUTC, chuva (mm) }], de clima.reanalise) para somar a chuva depois do fim.
 * Devolve { fimUTC, medicao: [...], reanalise: [...], chuvaMedida, mmReanalise, horasAteChuva, textos: [...] }.
 */
export function chuvaRegistrada(db, o, opcoes) {
  const aps = OS.aplicacoesDaOrdem(db, o), op = opcoes || {};
  const fimUTC = aps.map((a) => instante(a.fimUTC)).filter(Boolean).sort().pop() || null;
  const leituras = aps.flatMap((a) => lista(a.clima)).filter(ehObj);
  const medicao = leituras.filter((c) => c.origem === 'medicao').map((c) => ({ emUTC: instante(c.emUTC), h: txt(c.h, 5), chuva: !!c.chuva, aparelho: txt(c.aparelho, 60) }));
  const fim = fimUTC ? Date.parse(fimUTC) : null, janela = horasValidas(op.janelaH, 24);
  const rea = lista(op.reanalise).filter((x) => ehObj(x) && instante(x.emUTC) && isFinite(+x.chuva))
    .filter((x) => fim == null || (Date.parse(x.emUTC) >= fim - 3600e3 && Date.parse(x.emUTC) <= fim + janela * 3600e3))
    .map((x) => ({ emUTC: instante(x.emUTC), mm: +x.chuva }));
  const mm = rea.reduce((s, x) => s + x.mm, 0), primeira = rea.find((x) => x.mm > 0);
  const horasAteChuva = primeira && fim != null ? Math.max(0, Math.round((Date.parse(primeira.emUTC) - fim) / 360e3) / 10) : null;
  const nf = (v) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(v);
  const textos = [];
  const comChuva = medicao.filter((c) => c.chuva);
  textos.push(medicao.length ? (comChuva.length ? `Chuva anotada pelo piloto às ${comChuva.map((c) => c.h).filter(Boolean).join(', ') || 'hora não informada'} (medição em campo).` : 'Nenhuma chuva anotada pelo piloto durante a aplicação (medição em campo).') : 'Sem medição em campo registrada.');
  if (lista(op.reanalise).length) textos.push(mm > 0 ? `${nf(mm)} mm nas ${janela} h depois do fim${horasAteChuva != null ? `, a primeira ${nf(horasAteChuva)} h depois` : ''} (reanálise do modelo, não é medição).` : `Sem chuva nas ${janela} h depois do fim (reanálise do modelo, não é medição).`);
  return { fimUTC, medicao, reanalise: rea, chuvaMedida: comChuva.length > 0, mmReanalise: rea.length ? Math.round(mm * 10) / 10 : null, horasAteChuva, textos };
}
/**
 * Sugestão pela regra da empresa. cfg.chuvaReaplicacaoH = X significa, AQUI: "chuva em até X horas depois do fim da
 * aplicação é coberta pela empresa (reaplica sem cobrar o serviço)". Vazio = a empresa não tem regra.
 * É só sugestão: a cláusula do contrato e a pessoa da empresa decidem (decidirCobranca).
 * c = { motivo, horas }; chuva (opcional) = resultado de chuvaRegistrada.
 */
export function sugestaoCobranca(db, o, c, chuva) {
  const x = +(db.cfg && db.cfg.chuvaReaplicacaoH), regra = isFinite(x) && x > 0 ? x : null;
  if (!c || c.motivo !== 'chuva') return { cobravel: null, texto: 'Sem regra automática para este motivo. Decida pelo contrato.' };
  if (regra == null) return { cobravel: null, texto: 'A empresa não definiu a regra de chuva. Decida pelo contrato.' };
  const h = chuva && chuva.horasAteChuva != null ? chuva.horasAteChuva : c.horas, fonte = chuva && chuva.horasAteChuva != null ? 'reanálise do modelo' : 'informado pelo produtor';
  if (h == null) return { cobravel: null, texto: `Regra da empresa: chuva em até ${regra} h. Falta saber quantas horas depois choveu.` };
  return h <= regra
    ? { cobravel: false, texto: `Chuva ${String(h).replace('.', ',')} h depois (${fonte}), dentro das ${regra} h da regra da empresa: sugestão de não cobrar o serviço.` }
    : { cobravel: true, texto: `Chuva ${String(h).replace('.', ',')} h depois (${fonte}), fora das ${regra} h da regra da empresa: sugestão de cobrar a reaplicação.` };
}
/** A empresa decide se a reaplicação é cobrada. Fica gravado quem decidiu e quando. */
export function decidirCobranca(db, filha, cobravel, opcoes) {
  if (!ehObj(filha) || !ehObj(filha.reaplicacao)) throw new Error('Esta OS não é uma reaplicação.');
  const c = OS.carimbo(db, filha, opcoes);
  filha.reaplicacao.cobravel = !!cobravel;
  filha.reaplicacao.decisao = { por: c.por, em: c.em, local: c.local, fuso: c.fuso, motivo: txt(opcoes && opcoes.motivo, 300) };
  return filha;
}

// ---------------------------------------------------------------- link do relatório (o que o produtor vê)
const corValida = (c) => (/^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? String(c) : '');
const logoValido = (l) => (typeof l === 'string' && l.length <= 60000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(l) ? l : '');
export function empresaDoLink(db) {
  const e = (db && db.empresa) || {};
  return { nome: txt(e.nome, 120), telefone: txt(e.tel, 30), cidade: txt(e.cidade, 80), uf: txt(e.uf, 2).toUpperCase(), regMapa: txt(e.regMapa, 40), cor: corValida(e.marcaCor), logo: logoValido(e.logoMini), sistema: 'Hersa', produto: 'hersa' };
}
const tamanho = (x) => new TextEncoder().encode(JSON.stringify(x)).byteLength;
function mapaDe(db, a, tolM) {
  const t = acha(db, 'talhoes', a.talhaoId) || {};
  // o desenho do talhão vai igual ao que entrou no lacre (retrato.nomes.poligono é o hash dele): o portal confere
  const talhao = t.geom || (lista(t.pol).length ? t.pol : null);
  let simplificado = false;
  const voos = lista(a.voos).map((v) => {
    const l = lista(v.linha);
    if (!l.length) return [];
    if (tolM == null && !v.linhaSimplificada) return l; // trajeto inteiro: o portal confere o hash de cada voo
    simplificado = true;
    return simplificar(l, tolM == null ? 2 : tolM).map((p) => [+(+p[0]).toFixed(6), +(+p[1]).toFixed(6)]);
  });
  return { talhao, voos, simplificado };
}
/**
 * Monta o link 'hersarelatorio' de uma OS. Só entram aplicações concluídas e lacradas (retrato v3).
 * opcoes: { agora?, arquivos?: [{caminho, nome}], token? }.
 * Devolve { tipo, ref, dados, token, expira } pronto para window.hersaFila.publicarLink(...).
 */
export function dadosRelatorio(db, o, opcoes) {
  const op = opcoes || {};
  const aps = OS.aplicacoesDaOrdem(db, o).filter((a) => a.status === 'concluida' && a.lacre && a.lacre.v === 3 && ehObj(a.lacre.retrato));
  if (!aps.length) throw new Error('Esta OS ainda não tem talhão encerrado e lacrado para mostrar ao produtor.');
  const p = ehObj(o.portal) ? o.portal : {};
  const agora = op.agora == null ? Date.now() : (Date.parse(op.agora) || +op.agora);
  const publicadoEm = instante(p.publicadoEm) || new Date(agora).toISOString();
  const contestacaoH = horasValidas(p.contestacaoH, horasValidas(db.cfg && db.cfg.contestacaoH, 48));
  const prazo = instante(p.prazo) || new Date(Date.parse(publicadoEm) + contestacaoH * 3600e3).toISOString();
  const expira = new Date(Date.parse(publicadoEm) + VALIDADE_LINK_DIAS * 864e5).toISOString();
  const c = ehObj(o.contestacao) ? o.contestacao : null, filha = c && acha(db, 'ordens', c.filhaId);
  const resposta = c ? { tipo: 'contestacao', em: c.em, nome: c.nome, motivo: c.motivo, noPrazo: c.noPrazo !== false, reaplicacao: filha ? filha.num : '' }
    : p.aceite ? { tipo: 'aceite', em: p.aceite.em, nome: p.aceite.nome } : null;
  const monta = (tol) => ({ v: 1, _empresa: empresaDoLink(db), os: { num: txt(o.num, 20) }, fuso: OS.fusoDaOrdem(db, o), publicadoEm, contestacaoH, prazo,
    aplicacoes: aps.map((a) => a.id), itens: aps.map((a) => ({ ref: a.id, retrato: a.lacre.retrato, mapa: tol === false ? { talhao: null, voos: [], simplificado: true } : mapaDe(db, a, tol) })),
    arquivos: lista(op.arquivos).filter((x) => ehObj(x) && typeof x.caminho === 'string').slice(0, 20).map((x) => ({ caminho: x.caminho, nome: txt(x.nome, 80) })), resposta, expira });
  // cabe no link? Se não couber com o trajeto inteiro, vai o desenho simplificado (o portal avisa); no fim, sem desenho
  let dados = monta(null);
  for (const tol of [2, 5, 12, 30, false]) { if (tamanho(dados) <= TETO_LINK) break; dados = monta(tol); }
  if (tamanho(dados) > TETO_LINK) throw new Error('O relatório desta OS ficou grande demais para o link. Publique um link por talhão.');
  return { tipo: 'hersarelatorio', ref: aps[0].id, dados, token: op.token || p.token || undefined, expira };
}
/** Publica (ou atualiza) o link do relatório e guarda em o.portal { token, url, publicadoEm, contestacaoH, prazo, expira }. */
export async function publicarRelatorio(db, o, fila, opcoes) {
  if (!fila || typeof fila.publicarLink !== 'function') throw new Error('A fila de envio não está ligada.');
  // link revogado fica revogado: só a ação explícita da empresa ({ republicar: true }) reativa
  if (ehObj(o.portal) && o.portal.revogado === true && !(opcoes && opcoes.republicar === true)) throw new Error('O link deste relatório foi revogado. Para reativar, republique o link de propósito.');
  const reativar = ehObj(o.portal) && o.portal.revogado === true && !!(opcoes && opcoes.republicar === true);
  const l = dadosRelatorio(db, o, opcoes);
  const r = await fila.publicarLink({ tipo: l.tipo, ref: l.ref, dados: l.dados, token: l.token, expira: l.expira, ...(reativar ? { reativar: true } : {}) });
  Object.assign(portalDe(o), { token: r.token, url: r.url, publicadoEm: l.dados.publicadoEm, contestacaoH: l.dados.contestacaoH, prazo: l.dados.prazo, expira: l.expira, revogado: false });
  return o.portal;
}
/** Revoga o link na hora (nexo_links.ativo = false). O portal passa a mostrar "este link não está mais disponível". */
export async function revogarRelatorio(db, o, fila) {
  const p = ehObj(o.portal) ? o.portal : null;
  if (!p || !p.token) return false;
  if (!fila || typeof fila.revogarLink !== 'function') throw new Error('A fila de envio não está ligada.');
  await fila.revogarLink(p.token);
  p.revogado = true;
  return true;
}

// ---------------------------------------------------------------- aviso a vizinhos (F29)
/**
 * Link 'hersavizinho' para UM vizinho. A referência do link NÃO é o id da aplicação: assim o vizinho nunca alcança
 * o lacre nem os arquivos do produtor pela função hersa-portal. Vai só o que o vizinho precisa saber.
 * opcoes: { agora?, orientacoes?: [texto], token? }
 */
export function dadosAvisoVizinho(db, a, vizinho, opcoes) {
  const op = opcoes || {}, t = acha(db, 'talhoes', a.talhaoId) || {}, f = acha(db, 'fazendas', t.fazendaId) || {}, r = acha(db, 'receitas', a.receitaId) || {};
  const itens = Array.isArray(r.itens) && r.itens.length ? r.itens : r.produtoId ? [{ produtoId: r.produtoId }] : [];
  const prods = itens.map((i) => acha(db, 'produtos', i.produtoId)).filter(Boolean);
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(String(a.dia || '')) ? a.dia : '';
  const hm = (v) => (/^\d{2}:\d{2}$/.test(String(v || '')) ? v : '');
  const agora = op.agora == null ? Date.now() : (Date.parse(op.agora) || +op.agora);
  const expira = new Date((dia ? Date.parse(`${dia}T12:00:00Z`) : agora) + 15 * 864e5).toISOString();
  const fuso = (typeof f.fuso === 'string' && T.fusoValido(f.fuso) && f.fuso) || T.fusoDe(f) || (db.empresa && db.empresa.fuso) || T.FUSO_PADRAO;
  return { tipo: 'hersavizinho', ref: `aviso-${idLimpo(a.id)}-${idLimpo(vizinho && vizinho.id)}`, token: op.token || undefined, expira,
    dados: { v: 1, _empresa: empresaDoLink(db), expira, aviso: { vizinho: txt(vizinho && vizinho.nome, 120), fazenda: txt(f.nome, 120), municipio: txt(f.municipio, 80), uf: txt(f.uf, 2).toUpperCase(),
      dia, ini: hm(a.ini), fim: hm(a.fim), fuso, cultura: txt(t.cultura || a.cultura, 60), produtos: prods.map((p) => txt(p.nome, 80)).filter(Boolean).slice(0, 8), abelhas: prods.some((p) => p.abelhas),
      orientacoes: lista(op.orientacoes).map((x) => txt(x, 200)).filter(Boolean).slice(0, 6) } } };
}
/** Publica o link do vizinho e anota em a.avisos como "link gerado" (não "avisado"). */
export async function publicarAvisoVizinho(db, a, vizinho, fila, opcoes) {
  if (!fila || typeof fila.publicarLink !== 'function') throw new Error('A fila de envio não está ligada.');
  const l = dadosAvisoVizinho(db, a, vizinho, opcoes);
  const r = await fila.publicarLink({ tipo: l.tipo, ref: l.ref, dados: l.dados, token: l.token, expira: l.expira });
  const agora = T.agora(l.dados.aviso.fuso, opcoes && opcoes.agora);
  const av = { vizinhoId: vizinho.id, via: 'link', token: r.token, url: r.url, em: agora.local, emUTC: agora.utc, estado: 'gerado', abertoEm: null, recebidoEm: null, recebidoPor: '' };
  a.avisos = lista(a.avisos).concat([av]);
  return av;
}
/** Resposta do link do vizinho ('abriu' ou 'recebi') → a.avisos[]. Hora do servidor. Devolve { aviso, aplicacao, aplicado }. */
export function aplicarRespostaVizinho(db, resposta) {
  const r = resposta || {}, token = txt(r.token, 80), em = instante(r.criado);
  if (!token || !em) return { aviso: null, aplicacao: null, aplicado: false };
  for (const a of lista(db.aplicacoes)) {
    const av = lista(a && a.avisos).find((x) => ehObj(x) && x.token === token);
    if (!av) continue;
    if (r.acao === 'abriu') { if (av.abertoEm) return { aviso: av, aplicacao: a, aplicado: false }; av.abertoEm = em; if (av.estado === 'gerado') av.estado = 'aberto'; return { aviso: av, aplicacao: a, aplicado: true }; }
    if (r.acao === 'recebi') { if (av.recebidoEm) return { aviso: av, aplicacao: a, aplicado: false }; av.recebidoEm = em; av.recebidoPor = txt(r.dados && r.dados.nome, 120); av.abertoEm = av.abertoEm || em; av.estado = 'recebido'; return { aviso: av, aplicacao: a, aplicado: true }; }
    return { aviso: av, aplicacao: a, aplicado: false };
  }
  return { aviso: null, aplicacao: null, aplicado: false };
}
/** Texto honesto do estado do aviso: gerar o link não é avisar. */
export function rotuloAviso(av, fuso) {
  if (!ehObj(av)) return 'sem aviso';
  const q = (iso) => { const l = T.utcParaLocal(iso, fuso); return l ? `${l.dia.split('-').reverse().join('/')} às ${l.hm}` : ''; };
  if (av.recebidoEm) return `confirmou que recebeu em ${q(av.recebidoEm)}${av.recebidoPor ? ` (${av.recebidoPor})` : ''}`;
  if (av.abertoEm) return `link aberto em ${q(av.abertoEm)}, sem confirmação`;
  return av.via === 'link' ? 'link gerado, ainda não aberto' : 'link do WhatsApp gerado (sem confirmação de leitura)';
}
/** O relatório foi aberto pelo produtor (resposta 'abriu' do link do relatório): guarda a primeira vez. */
export function aplicarAbertura(db, resposta) {
  const o = ordemDaResposta(db, resposta || {}), em = instante(resposta && resposta.criado);
  if (!o || !em || (o.portal && o.portal.abertoEm)) return { ordem: o || null, aplicado: false };
  portalDe(o).abertoEm = em;
  return { ordem: o, aplicado: true };
}

// ---------------------------------------------------------------- ligação com a fila (nuvem-hersa.js)
/**
 * Liga as respostas do portal ao estado do app. ctx = { db(): banco, salvar(): bool, registrar?(texto), toast?(texto), fila, aoMudar?() }.
 * Se não der para gravar, desfaz e joga erro: a fila guarda a resposta e tenta de novo no próximo sincronismo.
 */
export function ligarPortal(ctx) {
  const fila = ctx && ctx.fila;
  if (!fila || typeof fila.ao !== 'function') return false;
  const guardar = (fazer) => (resposta) => {
    const db = ctx.db(), antes = JSON.stringify({ ordens: db.ordens, seq: db.seq, aplicacoes: lista(db.aplicacoes).map((a) => a && a.avisos) });
    const desfaz = () => { const x = JSON.parse(antes); db.ordens = x.ordens; db.seq = x.seq; lista(db.aplicacoes).forEach((a, i) => { if (a && x.aplicacoes[i] !== undefined) a.avisos = x.aplicacoes[i] || []; }); };
    let r;
    try { r = fazer(db, resposta); } catch (e) { desfaz(); throw e; }
    if (!r || !r.mudou) return r;
    if (r.log && ctx.registrar) ctx.registrar(r.log);
    if (ctx.salvar() === false) { desfaz(); throw new Error('Não deu para guardar a resposta do produtor neste aparelho.'); }
    if (r.aviso && ctx.toast) ctx.toast(r.aviso);
    if (r.republicar && !(r.republicar.portal && r.republicar.portal.revogado === true)) publicarRelatorio(db, r.republicar, fila).then(() => ctx.salvar()).catch((e) => console.warn('Hersa: o link do relatório não foi atualizado com a resposta.', e));
    if (ctx.aoMudar) { try { ctx.aoMudar(r); } catch (e) { /* a tela redesenha na próxima */ } }
    return r;
  };
  fila.ao('aceite', guardar((db, resposta) => {
    const r = aplicarAceite(db, resposta, {});
    return { mudou: !!r.ordem && r.motivo !== 'repetida', log: r.aplicado ? `produtor aceitou o relatório da ${r.ordem.num}` : '', aviso: r.aplicado ? `Relatório aceito pelo produtor: ${r.ordem.num}` : '', republicar: r.aplicado ? r.ordem : null };
  }));
  fila.ao('contestacao', guardar((db, resposta) => {
    const r = aplicarContestacao(db, resposta, {});
    if (!r.ordem || r.motivo === 'repetida') return { mudou: false };
    const txtLog = r.criada ? `produtor contestou a ${r.ordem.num}: abriu a reaplicação ${r.filha.num}` : `produtor contestou a ${r.ordem.num}${r.foraDoPrazo ? ' fora do prazo' : r.aposAceite ? ' depois do aceite' : ''}`;
    return { mudou: true, log: txtLog, aviso: r.criada ? `Contestação do produtor: ${r.ordem.num}. Reaplicação ${r.filha.num} aberta.` : `Contestação do produtor na ${r.ordem.num}${r.foraDoPrazo ? ' (fora do prazo)' : ''}.`, republicar: r.ordem };
  }));
  // demais respostas do portal ('abriu', 'recebi'). Pedido tem dono (telas/os.js): se cair aqui, a tela ainda não ligou.
  fila.ao('resposta', guardar((db, resposta) => {
    const acao = resposta && resposta.acao;
    if (acao === 'pedido') throw new Error('A tela de pedidos ainda não ligou. Tenta de novo no próximo sincronismo.');
    if (acao === 'recebi' || acao === 'abriu') {
      const v = aplicarRespostaVizinho(db, resposta);
      if (v.aviso) return { mudou: v.aplicado, log: v.aplicado && acao === 'recebi' ? 'vizinho confirmou que recebeu o aviso' : '' };
      if (acao === 'abriu') { const a = aplicarAbertura(db, resposta); return { mudou: a.aplicado, log: a.aplicado ? `produtor abriu o relatório da ${a.ordem.num}` : '' }; }
    }
    return { mudou: false }; // ação desconhecida: marca como aplicada e segue
  }));
  return true;
}

// No app: quem importar este arquivo liga as respostas do portal sozinho (o nucleo.js tem DOM, por isso vem por import()).
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.hersaFila && !window.hersaPortalLigado) {
  window.hersaPortalLigado = true;
  import('./nucleo.js').then((N) => {
    ligarPortal({ db: () => N.db, salvar: N.salvar, registrar: N.registrar, toast: N.toast, fila: window.hersaFila,
      aoMudar: () => { if (typeof window.hersaIr === 'function' && /^#(os|hoje)\b/.test(location.hash)) window.dispatchEvent(new HashChangeEvent('hashchange')); } });
  }).catch((e) => { window.hersaPortalLigado = false; console.warn('Hersa: as respostas do portal não foram ligadas.', e); });
}
