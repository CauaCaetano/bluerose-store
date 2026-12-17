// Hersa · ordem de serviço (OS) em etapas: regras de transição com histórico (quem e quando, no fuso da fazenda),
// conta do orçamento (preço mínimo, aviso de preço abaixo do custo), pedido do produtor que vira OS uma única vez,
// cadastro mínimo da primeira OS e ligação da OS com as aplicações. Sem DOM: roda no navegador e no Node (testes).
//
// Quem muda os dados é sempre uma função daqui; as telas só chamam e depois gravam (nucleo.salvar).
import { ETAPAS, DESVIOS, fusoEmpresa, fusoDaFazenda } from './modelo.js';
import * as T from './tempo.js';
import { areaHa } from './geo.js';
import { agrotoxicoSemReceita } from './regras.js';

export { ETAPAS, DESVIOS };

export const ROTULO = { pedido: 'Pedido', orcamento: 'Orçamento', contrato: 'Contrato', agendada: 'Agendada', campo: 'Em campo', concluida: 'Concluída',
  faturada: 'Faturada', recebida: 'Recebida', recusada: 'Recusada', cancelada: 'Cancelada', contestada: 'Contestada', reaplicacao: 'Reaplicação' };
// o próximo passo de cada etapa, como o dono fala
export const PROXIMO = {
  pedido: { para: 'orcamento', rotulo: 'Fazer o orçamento' }, orcamento: { para: 'contrato', rotulo: 'Cliente aprovou' },
  contrato: { para: 'agendada', rotulo: 'Agendar' }, agendada: { para: 'campo', rotulo: 'Ir para o campo' },
  campo: { para: 'concluida', rotulo: 'Concluir' }, concluida: { para: 'faturada', rotulo: 'Faturar' }, faturada: { para: 'recebida', rotulo: 'Marcar recebido' },
};
export const POR_PRODUTOR = 'produtor (link de pedido)';
export const POR_SISTEMA = 'sistema (pela aplicação)';

const lista = (x) => (Array.isArray(x) ? x : []);
const ehObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const r2 = (v) => Math.round((+v || 0) * 100) / 100;
const numero = (v) => (v == null || v === '' || !isFinite(+v) ? null : +v);
const acha = (db, col, id) => (id == null ? undefined : lista(db[col]).find((x) => x && x.id === id));
const idNovo = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const ehDesvio = (e) => DESVIOS.includes(e);

// ---------------------------------------------------------------- leitura
export const ordem = (db, id) => acha(db, 'ordens', id);
export function fusoDaOrdem(db, o) { return fusoDaFazenda(db, acha(db, 'fazendas', o && o.fazendaId)) || fusoEmpresa(db); }
export function contatoDe(db, o) {
  const c = acha(db, 'clientes', o.clienteId), p = (o.pedido && o.pedido.dados) || {}, k = o.contato || {};
  return { nome: (c && c.nome) || k.nome || p.nome || '', tel: (c && (c.tel || c.whatsapp)) || k.tel || p.tel || '' };
}
export const aplicacoesDaOrdem = (db, o) => lista(db.aplicacoes).filter((a) => a && (a.ordemId === o.id || lista(o.aplicacaoIds).includes(a.id)));
export function areaDaOrdem(db, o) {
  const orc = o.orcamento || {};
  if (numero(orc.areaHa) > 0) return +orc.areaHa;
  const ts = lista(o.talhaoIds).map((id) => acha(db, 'talhoes', id)).filter(Boolean);
  const soma = ts.reduce((s, t) => s + (+t.areaMedida || areaHa(t.pol) || +t.areaInformada || 0), 0);
  return soma || numero(o.pedido && o.pedido.dados && o.pedido.dados.areaHa) || 0;
}
// valor combinado: área × preço + deslocamento (km de ida e volta × R$/km). null enquanto não houver preço
export function valorDaOrdem(db, o) {
  const orc = o.orcamento || {};
  if (!(numero(orc.precoHa) > 0)) return null;
  return calcularOrcamento({ areaHa: areaDaOrdem(db, o), precoHa: orc.precoHa, km: orc.km, kmPreco: orc.kmPreco }).total;
}
// última etapa do fluxo normal por onde a OS passou (para reabrir depois de um desvio)
export function etapaNormalAnterior(o) {
  const h = lista(o.etapas);
  for (let i = h.length - 1; i >= 0; i--) if (h[i] && ETAPAS.includes(h[i].etapa) && h[i].etapa !== o.etapa) return h[i].etapa;
  return ETAPAS.includes(o.etapa) ? o.etapa : 'pedido';
}

// ---------------------------------------------------------------- histórico (quem e quando)
// em: instante exato (ISO UTC); local: 'AAAA-MM-DDTHH:MM' no fuso da fazenda (ou da empresa); fuso: qual foi usado
export function carimbo(db, o, opcoes) {
  const op = opcoes || {}, a = T.agora(fusoDaOrdem(db, o), op.agora);
  return { em: a.utc, local: a.local, fuso: a.fuso, por: String(op.por || 'sem nome') };
}
const brData = (d) => String(d).slice(0, 10).split('-').reverse().join('/');
function quandoDe(db, o, h) {
  const local = h.local || (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(h.em || '')) ? h.em : null);
  if (local) return `${brData(local)} ${local.slice(11, 16)}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(h.em || ''))) return brData(h.em);
  if (h.em && isFinite(Date.parse(h.em))) { const l = T.utcParaLocal(h.em, h.fuso || fusoDaOrdem(db, o)); return `${brData(l.dia)} ${l.hm}`; }
  return 'data não registrada';
}
/** Linhas do histórico prontas para a tela, da mais nova para a mais antiga. */
export function historico(db, o) {
  return lista(o.etapas).filter(ehObj).map((h) => ({ etapa: h.etapa, rotulo: ROTULO[h.etapa] || h.etapa, por: h.por || 'sem nome', quando: quandoDe(db, o, h),
    fuso: T.rotuloFuso(h.fuso || fusoDaOrdem(db, o)), motivo: h.motivo || '', em: h.em || null })).reverse();
}

// ---------------------------------------------------------------- nova OS
export function novaOrdem(db, base, opcoes) {
  const b = base || {}, n = (db.seq && db.seq.os) || 1;
  if (!ehObj(db.seq)) db.seq = {};
  db.seq.os = n + 1;
  if (!Array.isArray(db.ordens)) db.ordens = [];
  const etapa = b.etapa || 'pedido';
  const o = Object.assign({ id: idNovo('os'), num: `OS-${String(n).padStart(3, '0')}`, clienteId: null, fazendaId: null, talhaoIds: [], cultura: '', servico: 'aplicação com drone',
    etapa, etapas: [], origem: 'interno', paiId: null, pedido: null, orcamento: null, contratoId: null, aplicacaoIds: [], liberacoes: [], cobranca: null, fiscal: null,
    portal: null, contestacao: null, agenda: null }, b, { etapa });
  if (!o.etapas.length) o.etapas = [Object.assign(carimbo(db, o, opcoes), { etapa })];
  db.ordens.push(o);
  return o;
}

// ---------------------------------------------------------------- pendências para ir a campo
/** O que falta antes de voar. Cada item: { regra, texto, resolver, rota, liberada }. */
export function pendenciasCampo(db, o) {
  const p = [], aps = aplicacoesDaOrdem(db, o).filter((a) => a.status !== 'cancelada');
  if (!lista(o.talhaoIds).length) p.push({ regra: 'talhao', texto: 'A OS não está ligada a uma fazenda e talhão.', resolver: 'Cadastre a fazenda do cliente e ligue o talhão.', rota: 'fazendas' });
  if (aps.some((a) => !a.receitaId && agrotoxicoSemReceita(db, a).agro)) p.push({ regra: 'receita', texto: 'Falta a receita agronômica.', resolver: 'Anexe a receita do agrônomo responsável. Se o produto não é agrotóxico (fertilizante, inoculante, corretivo, semeadura), escolha o produto em Escalar.', rota: 'receitas' });
  if (aps.some((a) => !lista(a.equipe).length)) p.push({ regra: 'piloto', texto: 'Falta escalar o piloto.', resolver: 'Toque em Escalar na aplicação, logo abaixo.', rota: '' });
  if (aps.some((a) => !lista(a.drones).length)) p.push({ regra: 'drone', texto: 'Falta escolher o drone.', resolver: 'Toque em Escalar na aplicação, logo abaixo.', rota: '' });
  if (aps.some((a) => a.separado === false)) p.push({ regra: 'produto', texto: 'O produto ainda não foi separado para a carga.', resolver: 'Separe o produto e marque em Escalar.', rota: '' });
  const lib = new Set(lista(o.liberacoes).map((l) => l && l.regra));
  p.forEach((x) => { x.liberada = lib.has(x.regra); });
  return p;
}
/** RT ou piloto libera uma pendência com justificativa; fica gravado com quem e quando. */
export function liberar(db, o, regra, motivo, opcoes) {
  const m = String(motivo || '').trim();
  if (m.length < 5) throw new Error('Escreva a justificativa da liberação.');
  if (!Array.isArray(o.liberacoes)) o.liberacoes = [];
  const c = carimbo(db, o, opcoes);
  o.liberacoes.push({ regra, motivo: m.slice(0, 300), por: c.por, em: c.em, local: c.local, fuso: c.fuso });
  return o;
}

// ---------------------------------------------------------------- transições
/** Pode ir da etapa atual para `para`? Devolve { ok, motivo, precisaMotivo }. */
export function podeMudar(db, o, para) {
  const nao = (motivo) => ({ ok: false, motivo, precisaMotivo: false });
  if (!o) return nao('OS não encontrada.');
  if (!ETAPAS.includes(para) && !ehDesvio(para)) return nao('Etapa desconhecida.');
  if (para === o.etapa) return nao(`A OS já está em "${ROTULO[para]}".`);
  const i = ETAPAS.indexOf(o.etapa), j = ETAPAS.indexOf(para);
  // saindo de um desvio: volta para onde estava (ou segue para a reaplicação, no caso de contestação)
  if (ehDesvio(o.etapa)) {
    if (o.etapa === 'contestada' && para === 'reaplicacao') return { ok: true, motivo: '', precisaMotivo: true };
    if (para === etapaNormalAnterior(o)) return { ok: true, motivo: '', precisaMotivo: true };
    return nao(`Uma OS ${ROTULO[o.etapa].toLowerCase()} só pode voltar para "${ROTULO[etapaNormalAnterior(o)]}".`);
  }
  // entrando num desvio
  if (para === 'recusada') return i <= 1 ? { ok: true, motivo: '', precisaMotivo: true } : nao('Só pedido ou orçamento pode ser recusado. Depois disso, cancele a OS.');
  if (para === 'cancelada') return i <= ETAPAS.indexOf('campo') ? { ok: true, motivo: '', precisaMotivo: true } : nao('OS concluída não se cancela. Se o produtor reclamou, registre a contestação.');
  if (para === 'contestada' || para === 'reaplicacao') return i >= ETAPAS.indexOf('concluida') ? { ok: true, motivo: '', precisaMotivo: true } : nao('Só uma OS concluída pode ser contestada.');
  // fluxo normal: uma etapa por vez
  if (j === i - 1) return { ok: true, motivo: '', precisaMotivo: true };
  if (j !== i + 1) return nao(`Uma etapa por vez: de "${ROTULO[o.etapa]}" o próximo passo é "${ROTULO[ETAPAS[i + 1]] || 'nenhum'}".`);
  const orc = o.orcamento || {};
  if (para === 'contrato' && !(numero(orc.areaHa) > 0 && numero(orc.precoHa) > 0)) return nao('Falta a área e o preço por hectare no orçamento.');
  if (para === 'agendada') {
    if (!lista(o.talhaoIds).length) return nao('Falta ligar a OS a uma fazenda e talhão.');
    if (!(o.agenda && /^\d{4}-\d{2}-\d{2}$/.test(String(o.agenda.dia || '')))) return nao('Falta a data da aplicação.');
  }
  if (para === 'campo') {
    const falta = pendenciasCampo(db, o).filter((x) => !x.liberada);
    if (falta.length) return nao(`Antes de ir a campo: ${falta.map((x) => x.texto).join(' ')}`);
  }
  if (para === 'concluida') {
    const aps = aplicacoesDaOrdem(db, o).filter((a) => a.status !== 'cancelada');
    if (aps.some((a) => a.status !== 'concluida')) return nao('Ainda tem talhão aberto. Encerre no modo piloto: o registro é lacrado e a OS conclui sozinha.');
  }
  return { ok: true, motivo: '', precisaMotivo: false };
}

/**
 * Muda a etapa e grava no histórico quem mudou e quando (instante exato + hora local no fuso da fazenda).
 * opcoes: { por, agora?, motivo?, livre? }. `livre` pula as exigências (uso do próprio sistema ao seguir a aplicação).
 */
export function mudarEtapa(db, o, para, opcoes) {
  const op = opcoes || {};
  if (!op.livre) {
    const p = podeMudar(db, o, para);
    if (!p.ok) throw new Error(p.motivo);
    if (p.precisaMotivo && String(op.motivo || '').trim().length < 3) throw new Error('Escreva o motivo: ele fica no histórico da OS.');
  } else if (!ETAPAS.includes(para) && !ehDesvio(para)) throw new Error('Etapa desconhecida.');
  else if (para === o.etapa) return o;
  if (!Array.isArray(o.etapas)) o.etapas = [];
  const linha = Object.assign(carimbo(db, o, op), { etapa: para, de: o.etapa });
  if (op.motivo) linha.motivo = String(op.motivo).trim().slice(0, 300);
  o.etapas.push(linha);
  o.etapa = para;
  return o;
}
export const proximoPasso = (o) => PROXIMO[o && o.etapa] || null;

// instante (ISO UTC) do primeiro voo das aplicações da OS; null se nenhum voo tem hora ou se ela está no futuro
function primeiroVooUTC(db, o, aps) {
  const fuso = fusoDaOrdem(db, o); let min = null;
  aps.forEach((a) => lista(a.voos).forEach((v) => {
    if (!ehObj(v)) return;
    const u = v.iniUTC && isFinite(Date.parse(v.iniUTC)) ? v.iniUTC : v.ini && a.dia ? T.localParaUTC(a.dia, String(v.ini).slice(0, 5), a.fuso || fuso) : null;
    if (u && isFinite(Date.parse(u)) && (min == null || Date.parse(u) < Date.parse(min))) min = u;
  }));
  return min && Date.parse(min) <= Date.now() ? min : null;
}
/** A OS acompanha as aplicações: talhão em andamento põe a OS "em campo"; todos encerrados, "concluída". Devolve quantas mudaram. */
export function sincronizar(db, opcoes) {
  const op = Object.assign({}, opcoes, { por: POR_SISTEMA, livre: true });
  let n = 0;
  lista(db.ordens).forEach((o) => {
    if (!ehObj(o) || ehDesvio(o.etapa)) return;
    // OS que nasceu de um contrato ainda em proposta: assinado o contrato, a OS passa para "contrato"
    if (ETAPAS.indexOf(o.etapa) < ETAPAS.indexOf('contrato') && o.contratoId) {
      const c = lista(db.contratos).find((x) => ehObj(x) && x.id === o.contratoId);
      if (c && c.assinado) { mudarEtapa(db, o, 'contrato', op); n++; }
    }
    const i = ETAPAS.indexOf(o.etapa);
    if (i < ETAPAS.indexOf('contrato') || i > ETAPAS.indexOf('campo')) return;
    const aps = aplicacoesDaOrdem(db, o).filter((a) => a.status !== 'cancelada');
    if (!aps.length) return;
    const emCampo = aps.some((a) => a.status === 'andamento' || a.status === 'pausada'), feitas = aps.every((a) => a.status === 'concluida');
    // desfez o primeiro voo: se foi o sistema que pôs a OS em campo e nenhum talhão está mais rodando, ela volta para "agendada"
    if (!emCampo && !feitas) {
      const ult = (Array.isArray(o.etapas) ? o.etapas : []).slice(-1)[0];
      if (o.etapa === 'campo' && ult && ult.etapa === 'campo' && ult.por === POR_SISTEMA && aps.every((a) => a.status === 'agendada')) { mudarEtapa(db, o, 'agendada', Object.assign({}, op, { motivo: 'primeiro voo desfeito' })); n++; }
      return;
    }
    const antes = o.etapa;
    // "em campo" leva a hora do primeiro voo (não a hora em que alguém abriu a OS ou pausou a aplicação)
    const opCampo = Object.assign({}, op, { agora: primeiroVooUTC(db, o, aps) || op.agora });
    if (i < ETAPAS.indexOf('agendada')) mudarEtapa(db, o, 'agendada', opCampo);
    if (o.etapa === 'agendada') mudarEtapa(db, o, 'campo', opCampo);
    if (feitas) mudarEtapa(db, o, 'concluida', op);
    if (o.etapa !== antes) n++;
  });
  return n;
}

// ---------------------------------------------------------------- orçamento
/**
 * Conta do orçamento. Entradas em número (null = não informado):
 *   areaHa, precoHa, km (ida), kmPreco (R$ por km rodado), custoHa (custo por hectare informado pela empresa),
 *   impostoPct e taxaPct (% sobre o preço), margemPct (margem alvo, % do preço).
 * Preço mínimo = o menor preço por hectare que paga o custo depois do imposto e da taxa. Sem custo, nada é inventado:
 * precoMinimo, sugerido e resultado ficam null e faltaCusto = true.
 */
export function calcularOrcamento(e) {
  const x = e || {}, area = Math.max(0, +x.areaHa || 0), preco = Math.max(0, +x.precoHa || 0), kmRodado = Math.max(0, +x.km || 0) * 2;
  const servico = r2(area * preco), deslocamento = r2(kmRodado * Math.max(0, +x.kmPreco || 0)), total = r2(servico + deslocamento);
  const custoHa = numero(x.custoHa), temCusto = custoHa != null && custoHa > 0;
  const pct = Math.min(0.9, Math.max(0, ((+x.impostoPct || 0) + (+x.taxaPct || 0)) / 100));
  const precoMinimo = temCusto ? Math.ceil(custoHa / (1 - pct) * 100 - 1e-6) / 100 : null;
  const margem = numero(x.margemPct);
  const dm = 1 - pct - (margem || 0) / 100; // margem sobre o preço, a mesma conta de custos.js
  const sugerido = temCusto && margem != null && margem >= 0 && dm > 0 ? Math.ceil(custoHa / dm * 100 - 1e-6) / 100 : null;
  const resultado = temCusto ? r2(area * (preco * (1 - pct) - custoHa)) : null;
  const abaixoDoCusto = temCusto && preco > 0 && preco < precoMinimo;
  return { areaHa: area, precoHa: preco, kmRodado, servico, deslocamento, total, custoHa: temCusto ? custoHa : null, faltaCusto: !temCusto,
    precoMinimo, sugerido, resultado, abaixoDoCusto, perda: abaixoDoCusto ? r2(-resultado) : 0, descontosPct: r2(pct * 100) };
}

// custos.js é do pacote de custos e pode não existir: sem ele, o custo é o que a pessoa digitar (ou "falta informar custo")
let moduloCustos;
export async function carregarCustos() {
  if (moduloCustos !== undefined) return moduloCustos;
  try { moduloCustos = await import(new URL('./custos.js', import.meta.url).href); } catch (e) { moduloCustos = null; }
  return moduloCustos;
}
/**
 * Custo por hectare vindo de custos.js. contexto: { ordem? }. Primeiro o custo real da própria OS (se já tem aplicação
 * feita); senão a média dos últimos 12 meses da empresa. Devolve { custoHa, incompleto, faltam[], origem } ou null
 * (sem módulo ou sem nada informado: a tela mostra "falta informar custo").
 */
export function custoInformado(mod, db, contexto) {
  if (!mod) return null;
  const c = contexto || {}, bom = (v) => numero(v) != null && +v > 0;
  try {
    if (c.ordem && typeof mod.resultadoOS === 'function') {
      const r = mod.resultadoOS(c.ordem, db);
      if (r && !r.semAplicacao && bom(r.custoHa)) return { custoHa: +r.custoHa, incompleto: !!r.incompleto, faltam: lista(r.faltam), origem: 'custo real desta OS' };
    }
  } catch (e) { /* segue para a média */ }
  try {
    if (typeof mod.resultadoPor === 'function') {
      const rs = lista(mod.resultadoPor('mes', '12m', db)), area = rs.reduce((s, r) => s + (+r.areaHa || 0), 0), custo = rs.reduce((s, r) => s + (+r.custo || 0), 0);
      if (area > 0 && custo > 0) return { custoHa: r2(custo / area), incompleto: rs.some((r) => r.incompleto), faltam: [...new Set(rs.flatMap((r) => lista(r.faltam)))], origem: 'média dos últimos 12 meses' };
    }
  } catch (e) { /* sem média */ }
  return null;
}

/** Grava o orçamento na OS (não muda a etapa). Guarda o custo e o preço mínimo usados na hora, para a conta não mudar depois. */
export function guardarOrcamento(db, o, e) {
  const c = calcularOrcamento(e);
  o.orcamento = Object.assign({}, o.orcamento, { areaHa: c.areaHa || null, precoHa: c.precoHa || null, km: numero(e.km), kmPreco: numero(e.kmPreco),
    custoHa: c.custoHa, precoMinimo: c.precoMinimo, margemPct: numero(e.margemPct), validade: e.validade || (o.orcamento && o.orcamento.validade) || null });
  return c;
}
/** Texto do orçamento para mandar ao cliente. Não promete anexo: tudo que o cliente precisa está escrito. */
export function textoOrcamento(db, o, fmt) {
  const f = fmt || {}, brl = f.brl || ((v) => `R$ ${r2(v).toFixed(2).replace('.', ',')}`), n1 = f.n1 || ((v) => String(Math.round(v * 10) / 10).replace('.', ','));
  const orc = o.orcamento || {}, c = calcularOrcamento({ areaHa: areaDaOrdem(db, o), precoHa: orc.precoHa, km: orc.km, kmPreco: orc.kmPreco });
  const quem = contatoDe(db, o).nome, emp = (db.empresa && db.empresa.nome) || '';
  const l = [`Olá${quem ? `, ${quem}` : ''}! Orçamento ${o.num}${emp ? ` da ${emp}` : ''} para aplicação com drone:`,
    `• Área: ${n1(c.areaHa)} ha × ${brl(c.precoHa)}/ha = ${brl(c.servico)}`];
  if (c.deslocamento) l.push(`• Deslocamento: ${n1(c.kmRodado)} km (ida e volta) = ${brl(c.deslocamento)}`);
  l.push(`Total: ${brl(c.total)}`);
  if (orc.validade) l.push(`Validade: até ${brData(orc.validade)}.`);
  l.push('A cobrança é pela área aplicada de verdade. Posso agendar?');
  return l.join('\n');
}

// ---------------------------------------------------------------- pedido do produtor (link de pedido)
const txt = (v, n) => (v == null || typeof v === 'object' ? '' : String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 160));
const numBR = (v) => { let t = txt(v, 30).replace(/\s|ha$/gi, ''); if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); const x = parseFloat(t); return isFinite(x) && x > 0 && x < 1e6 ? x : null; };
/** Só texto e número simples entram na OS; nada do produtor é tratado como HTML (a tela ainda passa por esc()). */
export function limparPedido(d) {
  const x = ehObj(d) ? d : {};
  const pt = Array.isArray(x.ponto) ? { lat: x.ponto[0], lon: x.ponto[1] } : ehObj(x.ponto) ? { lat: x.ponto.lat, lon: x.ponto.lon == null ? x.ponto.lng : x.ponto.lon } : null;
  const okPt = pt && isFinite(+pt.lat) && isFinite(+pt.lon) && Math.abs(+pt.lat) <= 90 && Math.abs(+pt.lon) <= 180;
  const dia = txt(x.data || x.dataDesejada || x.dia, 10);
  return { nome: txt(x.nome || x.produtor, 120), tel: txt(x.tel || x.telefone || x.whatsapp, 30), municipio: txt(x.municipio || x.cidade, 80), uf: txt(x.uf, 2).toUpperCase(),
    cultura: txt(x.cultura, 60), areaHa: numBR(x.areaHa == null ? x.area : x.areaHa), alvo: txt(x.alvo || x.produto || x.praga, 160),
    data: /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : '', obs: txt(x.obs || x.observacao || x.mensagem, 500), ponto: okPt ? { lat: +(+pt.lat).toFixed(6), lon: +(+pt.lon).toFixed(6) } : null };
}
/**
 * Resposta do portal ({ id, token, acao: 'pedido', dados, criado }) vira OS na etapa "pedido".
 * A mesma resposta.id nunca cria duas OS: o id da OS sai do id da resposta (dois aparelhos criam a mesma OS e a
 * fusão por id junta). Devolve { ordem, criada }.
 */
export function aplicarPedido(db, resposta, opcoes) {
  const r = resposta || {};
  if (r.id == null || r.id === '') throw new Error('Pedido sem identificação.');
  if (r.acao && r.acao !== 'pedido') throw new Error(`Resposta do tipo "${r.acao}" não é pedido.`);
  const id = `os-ped-${String(r.id).replace(/[^A-Za-z0-9_-]/g, '')}`;
  const ja = lista(db.ordens).find((o) => o && (o.id === id || (o.pedido && String(o.pedido.respostaId) === String(r.id))));
  if (ja) return { ordem: ja, criada: false };
  const dados = limparPedido(r.dados), quando = r.criado && isFinite(Date.parse(r.criado)) ? r.criado : (opcoes && opcoes.agora);
  const o = novaOrdem(db, { id, origem: 'pedido', etapa: 'pedido', cultura: dados.cultura, contato: { nome: dados.nome, tel: dados.tel },
    pedido: { respostaId: r.id, token: txt(r.token, 80), dados } }, { por: POR_PRODUTOR, agora: quando });
  return { ordem: o, criada: true };
}

// ---------------------------------------------------------------- cadastro mínimo e primeira OS
/** Cliente, fazenda e um talhão só com a área informada (o desenho entra depois). Reaproveita o que já existe pelo id. */
export function cadastroMinimo(db, d) {
  ['clientes', 'fazendas', 'talhoes'].forEach((k) => { if (!Array.isArray(db[k])) db[k] = []; });
  // confere tudo antes de criar qualquer coisa: erro não deixa cadastro pela metade
  const nome = txt(d.cliente, 120), area = numero(d.areaHa);
  if (!acha(db, 'clientes', d.clienteId) && !nome) throw new Error('Informe o nome do cliente.');
  if (!acha(db, 'fazendas', d.fazendaId) && !txt(d.municipio, 80)) throw new Error('Informe o município da fazenda.');
  if (!(area > 0)) throw new Error('Informe a área em hectares.');
  let cliente = acha(db, 'clientes', d.clienteId);
  if (!cliente) { cliente = { id: idNovo('c'), nome, tel: txt(d.tel, 30) }; db.clientes.push(cliente); }
  let fazenda = acha(db, 'fazendas', d.fazendaId);
  if (!fazenda) {
    const municipio = txt(d.municipio, 80), uf = txt(d.uf, 2).toUpperCase();
    fazenda = { id: idNovo('f'), clienteId: cliente.id, nome: txt(d.fazenda, 120) || `Fazenda de ${cliente.nome}`, municipio, uf, perimetro: [], sensiveis: [], vizinhos: [], codIbge: '',
      fuso: T.fusoDe({ uf, municipio }) || fusoEmpresa(db) };
    if (d.ponto) fazenda.ponto = d.ponto;
    db.fazendas.push(fazenda);
  }
  const pol = Array.isArray(d.pol) && d.pol.length >= 3 ? d.pol : [];
  const n = db.talhoes.filter((t) => t && t.fazendaId === fazenda.id).length + 1;
  const talhao = { id: idNovo('t'), fazendaId: fazenda.id, nome: `T${String(n).padStart(2, '0')}`, cultura: txt(d.cultura, 60), pol, geom: pol.length ? { tipo: 'MultiPolygon', coords: [[pol]] } : null,
    origem: pol.length ? 'arquivo' : 'informado', areaInformada: area };
  if (!pol.length) talhao.areaMedida = area; // sem desenho, a área que vale é a que o cliente informou
  db.talhoes.push(talhao);
  return { cliente, fazenda, talhao };
}
/** Põe a data na OS, cria a aplicação de cada talhão que ainda não tem uma (para aparecer na agenda e no modo piloto) e passa para "agendada". */
export function agendar(db, o, quando, opcoes) {
  const dia = String((quando && quando.dia) || ''), ini = /^\d{2}:\d{2}$/.test(String(quando && quando.ini)) ? quando.ini : '06:00';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new Error('Informe a data da aplicação.');
  if (!lista(o.talhaoIds).length) throw new Error('Falta ligar a OS a uma fazenda e talhão.');
  if (!Array.isArray(db.aplicacoes)) db.aplicacoes = [];
  if (!Array.isArray(o.aplicacaoIds)) o.aplicacaoIds = [];
  const fuso = fusoDaOrdem(db, o), aps = aplicacoesDaOrdem(db, o);
  o.talhaoIds.forEach((tid) => {
    const a = aps.find((x) => x.talhaoId === tid && x.status !== 'cancelada');
    if (a) { if (a.status === 'agendada') { a.dia = dia; a.ini = ini; a.iniUTC = T.localParaUTC(dia, ini, fuso); } return; }
    const nova = { id: idNovo('a'), ordemId: o.id, contratoId: o.contratoId || '', talhaoId: tid, receitaId: '', dia, ini, fim: '', status: 'agendada', voos: [], clima: [], pausas: [], avisos: [],
      correcoes: [], liberacoes: [], equipe: [], drones: [], fuso, iniUTC: T.localParaUTC(dia, ini, fuso), fimUTC: null };
    db.aplicacoes.push(nova); o.aplicacaoIds.push(nova.id);
  });
  o.agenda = { dia, ini };
  if (o.etapa !== 'agendada') mudarEtapa(db, o, 'agendada', opcoes);
  return o;
}
/**
 * Primeira OS com o mínimo: empresa, cliente (nome e telefone), fazenda (município e UF, de onde sai o fuso),
 * área, data e preço por hectare. O resto vira pendência que só trava na hora de ir a campo.
 */
export function primeiraOS(db, d, opcoes) {
  const preco = numero(d.precoHa); if (!(preco > 0)) throw new Error('Informe o preço por hectare.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.dia || ''))) throw new Error('Informe a data da aplicação.');
  const empresa = txt(d.empresa, 120);
  const { cliente, fazenda, talhao } = cadastroMinimo(db, d);
  if (empresa) { if (!ehObj(db.empresa)) db.empresa = {}; db.empresa.nome = empresa; }
  const o = novaOrdem(db, { clienteId: cliente.id, fazendaId: fazenda.id, talhaoIds: [talhao.id], cultura: talhao.cultura, etapa: 'contrato', agenda: { dia: d.dia, ini: d.ini || '06:00' },
    orcamento: { areaHa: +d.areaHa, precoHa: preco, km: null, kmPreco: null, custoHa: null, precoMinimo: null, validade: null } }, opcoes);
  agendar(db, o, { dia: d.dia, ini: d.ini }, opcoes);
  return { ordem: o, cliente, fazenda, talhao };
}

// ---------------------------------------------------------------- faturar e receber
export function faturar(db, o, d, opcoes) {
  const x = d || {}, valor = numero(x.valor) != null ? +x.valor : valorDaOrdem(db, o);
  mudarEtapa(db, o, 'faturada', opcoes);
  o.fiscal = Object.assign({ numero: '', link: '', provedor: '' }, o.fiscal, { numero: txt(x.numero, 40) });
  if (!ehObj(o.cobranca)) o.cobranca = { parcelas: [], limite: null };
  if (!lista(o.cobranca.parcelas).length) o.cobranca.parcelas = [{ valor: valor == null ? null : r2(valor), vence: x.vence || null, pagoEm: null, forma: '' }];
  return o;
}
export function receber(db, o, d, opcoes) {
  const x = d || {}, c = carimbo(db, o, opcoes);
  mudarEtapa(db, o, 'recebida', opcoes);
  if (!ehObj(o.cobranca)) o.cobranca = { parcelas: [], limite: null };
  lista(o.cobranca.parcelas).forEach((p) => { if (p && !p.pagoEm) { p.pagoEm = x.dia || c.local.slice(0, 10); p.forma = txt(x.forma, 30); } });
  return o;
}

// ---------------------------------------------------------------- lista por etapa
/** { etapa: [ordens] } na ordem do fluxo, mais 'fora' com os desvios. As mais novas primeiro. */
export function ordensPorEtapa(db) {
  const g = {}; ETAPAS.forEach((e) => { g[e] = []; }); g.fora = [];
  lista(db.ordens).filter(ehObj).forEach((o) => { (g[o.etapa] || g.fora).push(o); });
  const ultimo = (o) => { const h = lista(o.etapas); return String((h.length && h[h.length - 1] && h[h.length - 1].em) || ''); };
  Object.keys(g).forEach((k) => g[k].sort((a, b) => (ultimo(a) < ultimo(b) ? 1 : ultimo(a) > ultimo(b) ? -1 : String(b.num).localeCompare(String(a.num)))));
  return g;
}
