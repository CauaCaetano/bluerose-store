// Hersa · lacre da aplicação: retrato v3, lacre no aparelho, envio pela fila ao servidor, conferência.
// Sem DOM e sem estado próprio: recebe a aplicação e o banco (db). O nucleo.js embrulha com o db da tela.
//
// O que o lacre no aparelho prova: que os dados não mudaram desde o encerramento NESTE documento. Quem edita o documento
// pode refazer o hash; por isso o lacre sobe para o servidor (hersa_lacres, só inserção, assinado). Até subir, o
// relatório mostra "lacrado no aparelho, aguardando servidor".
//
// Contrato com o P4 (fila): window.hersaFila.enfileirar({ tipo: 'lacre', id, dados }) com dados no formato do corpo da
// função hersa-lacre: { espaco, tipo, ref, versao, retrato, hashAparelho, anexos, lacradoAparelho, motivo }.
// A resposta do servidor volta por registrarServidor(a, resposta).
import { canon, sha256, temCripto, SemCripto } from './canon.js';
import { fusoDaAplicacao } from './modelo.js';
import { localParaUTC } from './tempo.js';
import { doseLiquidaHa } from './calda.js';

export const VERSAO_LACRE = 3;
const nul = (x) => (x === undefined || x === '' ? null : x);
const acha = (db, lista, id) => ((db && db[lista]) || []).find((x) => x && x.id === id);

// ---------------------------------------------------------------- v2 (lacres já gravados: a regra não muda)
// Os campos que a migração do modelo 2 acrescentou ao clima (origem, emUTC) não existiam no lacre v2 e ficam fora.
const SO_V2 = ['origem', 'emUTC'];
const climaV2 = (lista) => (lista || []).map((c) => { if (!c || typeof c !== 'object') return c; const o = {}; Object.keys(c).forEach((k) => { if (!SO_V2.includes(k)) o[k] = c[k]; }); return o; });
async function propriosV2(a) {
  const voos = [];
  for (const v of a.voos || []) {
    const l = v.linha || [];
    voos.push({ id: nul(v.id), droneId: nul(v.droneId), pilotoId: nul(v.pilotoId), ini: nul(v.ini), fim: nul(v.fim), minutos: nul(v.minutos), caldaL: nul(v.caldaL), largura: nul(v.largura), areaHa: nul(v.areaHa),
      pontos: l.length, trajeto: l.length ? await sha256(canon(l)) : null });
  }
  return { id: a.id, contratoId: nul(a.contratoId), talhaoId: nul(a.talhaoId), receitaId: nul(a.receitaId), dia: nul(a.dia), ini: nul(a.ini), fim: nul(a.fim),
    areaHa: nul(a.areaHa), produtoL: nul(a.produtoL), produtoEstimado: !!a.produtoEstimado, voos, clima: climaV2(a.clima), pausas: a.pausas || [] };
}

// lacre v1 (guardava o trajeto inteiro) -> retrato compacto v2, com os valores do lacre antigo (não os atuais)
export async function migrarLacre(a) {
  const L = a.lacre; if (!L || !L.retrato || (typeof L.v === 'number' && L.v >= 2)) return false;
  const o = L.retrato, intacto = (await sha256(canon(o))) === L.hash;
  const voosVivos = a.voos || [], voos = [];
  for (let i = 0; i < (o.voos || []).length; i++) {
    const v = o.voos[i], vivo = voosVivos[i] || {}, l = v.trajeto || [];
    voos.push({ id: nul(vivo.id), droneId: nul(vivo.droneId), pilotoId: nul(vivo.pilotoId), ini: nul(v.ini), fim: nul(v.fim), minutos: nul(vivo.minutos), caldaL: nul(v.caldaL), largura: nul(v.largura), areaHa: nul(v.areaHa),
      pontos: l.length, trajeto: l.length ? await sha256(canon(l)) : null });
  }
  if (a.areaHa == null && o.areaAplicada != null) a.areaHa = o.areaAplicada;
  const r = { v: 2, migrado: true, proprios: { id: a.id, contratoId: nul(a.contratoId), talhaoId: nul(a.talhaoId), receitaId: nul(a.receitaId), dia: nul(o.dia), ini: nul(o.ini), fim: nul(o.fim),
    areaHa: nul(o.areaAplicada), produtoL: nul(o.produtoL), produtoEstimado: !!a.produtoEstimado, voos, clima: o.clima || [], pausas: o.pausas || [] },
    nomes: { contrato: o.contrato || '', talhao: o.talhao || '', poligono: (o.poligono || []).length ? await sha256(canon(o.poligono)) : null, receita: o.receita || {}, voos: (o.voos || []).map((v) => ({ drone: v.drone || '', piloto: v.piloto || '' })) } };
  a.lacre = { v: 2, hash: await sha256(canon(r)), hashAntigo: L.hash, antigoIntacto: intacto, em: L.em, por: L.por, retrato: r, servidor: L.servidor };
  if (!a.lacre.servidor) delete a.lacre.servidor;
  return true;
}

// ---------------------------------------------------------------- v3
// trajeto: hash da linha se ela ainda está no documento; se já foi para o armazém (P4), o hash guardado no voo.
// Voo com mais de 2.000 pontos fica no documento simplificado (linhaSimplificada): vale o hash do trajeto inteiro,
// guardado no armazém (v.trajeto.hash), e não o do desenho reduzido.
async function hashTrajeto(v) {
  const t = v.trajeto && typeof v.trajeto === 'object' ? v.trajeto : null;
  if (v.linhaSimplificada && t && t.hash) return { pontos: t.pontos != null ? t.pontos : (v.pontosArquivo || 0), trajeto: t.hash };
  const l = Array.isArray(v.linha) ? v.linha : [];
  if (l.length) return { pontos: l.length, trajeto: await sha256(canon(l)) };
  return { pontos: t && t.pontos != null ? t.pontos : 0, trajeto: (t && t.hash) || null };
}
// os campos da própria aplicação que entram na conferência
export async function propriosV3(a, db) {
  const fuso = fusoDaAplicacao(db, a), voos = [];
  for (const v of a.voos || []) {
    const h = await hashTrajeto(v);
    voos.push({ id: nul(v.id), droneId: nul(v.droneId), pilotoId: nul(v.pilotoId), ini: nul(v.ini), fim: nul(v.fim), minutos: nul(v.minutos), caldaL: nul(v.caldaL),
      largura: nul(v.largura), altura: nul(v.altura), areaHa: nul(v.areaHa), origem: nul(v.origem), arquivoHash: nul(v.arquivoHash || (v.trajeto && v.trajeto.arquivoHash)),
      bateriaIds: v.bateriaIds || [], pontos: h.pontos, trajeto: h.trajeto });
    // voo simplificado: a marca e o hash do desenho reduzido também entram no lacre (trocar a marca depois aparece)
    if (v.linhaSimplificada) {
      const l = Array.isArray(v.linha) ? v.linha : [];
      voos[voos.length - 1].simplificado = true;
      voos[voos.length - 1].linhaHash = l.length ? await sha256(canon(l)) : null;
    }
  }
  const clima = (a.clima || []).map((c) => ({ emUTC: nul(c.emUTC), h: nul(c.h), origem: nul(c.origem), aparelho: nul(c.aparelho), vento: nul(c.vento), rajada: nul(c.rajada),
    dir: nul(c.dir), temp: nul(c.temp), ur: nul(c.ur), dt: nul(c.dt), chuva: nul(c.chuva) }));
  return { id: a.id, ordemId: nul(a.ordemId), contratoId: nul(a.contratoId), talhaoId: nul(a.talhaoId), receitaId: nul(a.receitaId), fuso,
    dia: nul(a.dia), ini: nul(a.ini), fim: nul(a.fim), iniUTC: nul(a.iniUTC), fimUTC: nul(a.fimUTC),
    areaHa: nul(a.areaHa), produtoL: nul(a.produtoL), produtoEstimado: !!a.produtoEstimado, voos, clima,
    pausas: (a.pausas || []).map((p) => ({ ini: nul(p.ini), fim: nul(p.fim), motivo: nul(p.motivo) })),
    liberacoes: (a.liberacoes || []).map((l) => ({ regra: nul(l.regra), motivo: nul(l.motivo), por: nul(l.por), em: nul(l.em) })),
    // conferência da calda (telas/receitas.js): o que o auxiliar leu em cada carga contra a receita
    conferencias: (a.conferencias || []).map((c) => ({ em: nul(c.em), por: nul(c.por), receitaId: nul(c.receitaId), carga: nul(c.carga), ok: !!c.ok,
      linhas: (c.linhas || []).map((l) => ({ produtoId: nul(l.produtoId), esperado: nul(l.esperado), lido: nul(l.lido), ok: !!l.ok })) })),
    // conferência no talhão antes de voar (telas/piloto.js): cada item marcado e a hora da marca, em ordem fixa
    checklist: Object.keys(a.checklist || {}).sort().filter((k) => a.checklist[k]).map((k) => ({ item: k, em: nul(a.checklist[k]) })) };
}
export async function retrato(a, db) {
  const t = acha(db, 'talhoes', a.talhaoId) || {}, f = acha(db, 'fazendas', t.fazendaId) || {}, r = acha(db, 'receitas', a.receitaId) || {}, c = acha(db, 'contratos', a.contratoId) || {};
  const cl = acha(db, 'clientes', c.clienteId) || {}, geo = t.geom || (t.pol && t.pol.length ? t.pol : null);
  const itens = Array.isArray(r.itens) && r.itens.length ? r.itens : r.produtoId ? [{ produtoId: r.produtoId, dose: r.dose, unidade: 'L/ha' }] : [];
  return {
    v: VERSAO_LACRE, tipo: 'aplicacao', ref: a.id, proprios: await propriosV3(a, db),
    // nomes como estavam no encerramento (consulta; entram no hash, mas não na conferência "dados iguais")
    nomes: { empresa: (db.empresa && db.empresa.nome) || '', cliente: cl.nome || '', contrato: c.numero || '', fazenda: f.nome || '', municipio: f.municipio || '', uf: f.uf || '',
      talhao: t.nome || '', poligono: geo ? await sha256(canon(geo)) : null,
      receita: { numero: r.numero || '', alvo: r.alvo || '', taxaLha: nul(r.taxaLha != null ? r.taxaLha : r.calda),
        itens: itens.map((i) => ({ produto: (acha(db, 'produtos', i.produtoId) || {}).nome || '', dose: nul(i.dose), unidade: i.unidade || 'L/ha' })) },
      voos: (a.voos || []).map((v) => ({ drone: (acha(db, 'drones', v.droneId) || {}).nome || '', piloto: (acha(db, 'pessoas', v.pilotoId) || {}).nome || '' })) },
  };
}

// área aplicada calculada fica de fora deste módulo (depende do geo); quem chama passa opts.areaHa
// opts: { por, agora (ms ou ISO), motivo (obrigatório para corrigir um lacre já feito), areaHa, espaco }
export async function lacrar(a, db, opts) {
  opts = opts || {};
  if (!temCripto()) throw new SemCripto();
  const anterior = a.lacre || null;
  if (anterior && !String(opts.motivo || '').trim()) throw new Error('Esta aplicação já está lacrada. Para mudar, registre uma correção com o motivo.');
  if (a.areaHa == null && opts.areaHa != null) a.areaHa = opts.areaHa;
  const r = await retrato(a, db), hash = await sha256(canon(r));
  const em = new Date(opts.agora == null ? Date.now() : opts.agora).toISOString();
  const versao = anterior ? ((anterior.versao || 1) + 1) : 1;
  const L = { v: VERSAO_LACRE, versao, hash, em, por: opts.por || '', retrato: r, local: true, servidor: null };
  if (anterior) { L.motivo = String(opts.motivo).trim(); a.lacresAnteriores = (a.lacresAnteriores || []).concat([anterior]); }
  a.lacre = L;
  enfileirar(a, opts.espaco);
  return L;
}

// corpo que o servidor recebe (2.3 da arquitetura). anexos: o P4 completa com {caminho, sha256} do que subir antes.
export function corpoServidor(a, espaco) {
  const L = a.lacre; if (!L || L.v !== VERSAO_LACRE) return null;
  return { espaco: espaco || null, tipo: L.retrato.tipo || 'aplicacao', ref: L.retrato.ref || a.id, versao: L.versao || 1, retrato: L.retrato, hashAparelho: L.hash,
    anexos: [], trajetos: (L.retrato.proprios.voos || []).filter((v) => v.trajeto).map((v) => ({ vooId: v.id, hash: v.trajeto })),
    lacradoAparelho: L.em, motivo: L.motivo || null };
}
export function enfileirar(a, espaco) {
  const fila = globalThis.window && globalThis.window.hersaFila;
  const L = a.lacre; if (!L || L.v !== VERSAO_LACRE || L.servidor) return false;
  if (!fila || typeof fila.enfileirar !== 'function') { L.naFila = false; return false; }
  const conta = globalThis.window.veltriaConta;
  // sem conta carregada a fila devolve {demo:true}: não marca como na fila, senão o lacre nunca sobe
  if (!conta) { L.naFila = false; return false; }
  try {
    const p = fila.enfileirar({ tipo: 'lacre', id: `lacre:${a.id}:${L.versao || 1}`, dados: corpoServidor(a, espaco || (conta && conta.espaco)) });
    L.naFila = true;
    Promise.resolve(p).then((r) => { if (r && r.demo) L.naFila = false; }, () => { L.naFila = false; });
    return true;
  } catch (e) { L.naFila = false; return false; } // fica no aparelho; a próxima abertura tenta de novo (reenviarPendentes)
}
// lacres v3 que ainda não subiram e não estão na fila (aparelho ficou sem a fila na hora do encerramento)
export function reenviarPendentes(db, espaco) {
  let n = 0;
  (db.aplicacoes || []).forEach((a) => { if (a.lacre && a.lacre.v === VERSAO_LACRE && !a.lacre.servidor && !a.lacre.naFila && enfileirar(a, espaco)) n++; });
  return n;
}
// resposta da função hersa-lacre: { id, versao, recebido, cadeia, assinatura, chave_id, hash? }
export function registrarServidor(a, resp) {
  const L = a.lacre;
  if (!L || !resp) return false;
  if (resp.hash && resp.hash !== L.hash) throw new Error('O servidor devolveu um registro de outro conteúdo. O lacre continua só no aparelho.');
  if (resp.versao != null && L.versao != null && +resp.versao !== +L.versao) throw new Error('O servidor devolveu outra versão do lacre.');
  L.servidor = { id: resp.id, versao: resp.versao, recebido: resp.recebido, cadeia: resp.cadeia, assinatura: resp.assinatura, chave_id: resp.chave_id };
  L.local = false; delete L.naFila;
  return true;
}
// 'servidor' | 'aguardando' (v3 ainda no aparelho) | 'aparelho' (lacre antigo, só no aparelho) | null
export function estadoServidor(a) {
  const L = a && a.lacre; if (!L) return null;
  if (L.servidor && L.servidor.recebido) return 'servidor';
  return L.v === VERSAO_LACRE ? 'aguardando' : 'aparelho';
}

// lacres v3 gravados antes de dois acréscimos continuam conferindo: sem a lista de conferências da calda, e com o hash do
// trajeto simplificado (antes de valer o hash do trajeto inteiro para voo com mais de 2.000 pontos)
async function compativelV3(atuais, gravados, a) {
  if (!gravados || typeof gravados !== 'object') return;
  if (!Object.prototype.hasOwnProperty.call(gravados, 'conferencias')) delete atuais.conferencias;
  if (!Object.prototype.hasOwnProperty.call(gravados, 'checklist')) delete atuais.checklist;
  const gv = gravados.voos || [];
  for (let i = 0; i < (atuais.voos || []).length; i++) {
    const v = (a.voos || [])[i], g = gv[i], x = atuais.voos[i];
    // lacre gravado antes de a marca de simplificação entrar no retrato
    if (g && x && !Object.prototype.hasOwnProperty.call(g, 'simplificado')) { delete x.simplificado; delete x.linhaHash; }
    if (!v || !g || !v.linhaSimplificada || g.trajeto === x.trajeto || !Array.isArray(v.linha) || !v.linha.length) continue;
    const h = await sha256(canon(v.linha));
    if (h === g.trajeto) { x.trajeto = h; x.pontos = v.linha.length; }
  }
}
// confere se os dados da aplicação ainda são os que foram lacrados (v2 e v3)
// { igual, retratoIntacto, correcoes, versao, servidor }
export async function conferir(a, db) {
  if (!a || !a.lacre) return null;
  const L = a.lacre, r = L.retrato || {};
  const retratoIntacto = (await sha256(canon(r))) === L.hash && L.antigoIntacto !== false;
  let atuais = null;
  if (r.proprios) atuais = L.v === VERSAO_LACRE ? await propriosV3(a, db) : await propriosV2(a);
  if (atuais && L.v === VERSAO_LACRE) await compativelV3(atuais, r.proprios, a);
  let igual = retratoIntacto && !!atuais && canon(atuais) === canon(r.proprios);
  // receita (dose, unidade, produto) e desenho do talhão: o relatório lê ao vivo, então mudar depois do lacre também conta
  const mudou = [];
  if (L.v === VERSAO_LACRE && r.nomes) {
    const agora = (await retrato(a, db)).nomes;
    if (r.nomes.poligono != null && agora.poligono !== r.nomes.poligono) mudou.push('talhão');
    if (r.nomes.receita && canon(agora.receita) !== canon(r.nomes.receita)) mudou.push('receita');
    if (mudou.length) igual = false;
  }
  return { igual, retratoIntacto, mudou, correcoes: (a.correcoes || []).length, versao: L.v, servidor: estadoServidor(a) };
}

// Encerrar o talhão: a aplicação só vira 'concluida' depois que o lacre local deu certo (MC-4).
// Se o lacre falhar, tudo volta como estava e o erro sobe com a explicação.
// opts: { fim 'HH:MM', por, agora, areaHa: (a) => número, estimarProduto: true }
export async function encerrar(a, db, opts) {
  opts = opts || {};
  const antes = JSON.stringify({ status: a.status, fim: a.fim, fimUTC: a.fimUTC, pausas: a.pausas, produtoL: a.produtoL, produtoEstimado: a.produtoEstimado, areaHa: a.areaHa, lacre: a.lacre });
  const tinha = (k) => Object.prototype.hasOwnProperty.call(a, k);
  const chaves = ['fim', 'fimUTC', 'pausas', 'produtoL', 'produtoEstimado', 'areaHa', 'lacre'].filter(tinha);
  try {
    if (!temCripto()) throw new SemCripto();
    const fuso = fusoDaAplicacao(db, a);
    if (opts.fim) { a.fim = opts.fim; a.fimUTC = a.dia ? localParaUTC(a.dia, opts.fim, fuso) : null; }
    (a.pausas || []).forEach((p) => { if (!p.fim) p.fim = a.fim; });
    if (a.areaHa == null && typeof opts.areaHa === 'function') a.areaHa = opts.areaHa(a);
    // sem o total de produto anotado, fica a estimativa pela receita, marcada como estimada (não confere a dose)
    const r = acha(db, 'receitas', a.receitaId);
    // (soma dos produtos líquidos da receita, em L/ha; item em kg/ha fica de fora)
    const dl = r ? doseLiquidaHa(r) : null;
    if (opts.estimarProduto !== false && dl && !a.produtoL && dl.temItens && !dl.semDose && dl.total > 0) { a.produtoL = Math.round((+a.areaHa || 0) * dl.total * 10) / 10; a.produtoEstimado = true; }
    await lacrar(a, db, { por: opts.por, agora: opts.agora, espaco: opts.espaco });
    a.status = 'concluida';
    return a.lacre;
  } catch (e) {
    const o = JSON.parse(antes);
    ['fim', 'fimUTC', 'pausas', 'produtoL', 'produtoEstimado', 'areaHa', 'lacre'].forEach((k) => { if (chaves.includes(k)) a[k] = o[k]; else delete a[k]; });
    a.status = o.status;
    throw e;
  }
}

export const codigoCurto = (h) => (h ? h.slice(0, 4).toUpperCase() + '-' + h.slice(4, 8).toUpperCase() + '-' + h.slice(-4).toUpperCase() : '');
