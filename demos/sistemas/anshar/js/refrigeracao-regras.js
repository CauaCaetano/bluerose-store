// Anshar · refrigeração: regras sem tela (nome do aparelho, rotinas do PMOC, o que vence primeiro e a folha do plano para imprimir).
// Arquivo sem DOM, para ler e testar fácil. Tudo o que vem do banco passa por esc().
import { esc, dataBR, maisDias, diaDe, plural } from './util.js';

// ---------------------------------------------------------------- cadastro rápido do aparelho: tudo em botões
export const TIPOS = ['Split hi-wall', 'Piso-teto', 'Cassete', 'Janela', 'Multi-split', 'VRF', 'Câmara fria', 'Geladeira ou freezer'];
export const BTUS = ['7.500', '9.000', '12.000', '18.000', '22.000', '24.000', '30.000', '36.000', '48.000', '60.000'];
export const GASES = ['R-410A', 'R-32', 'R-22', 'R-134a', 'R-404A'];
export const MARCAS = ['Midea', 'LG', 'Samsung', 'Gree', 'Elgin', 'Daikin', 'Fujitsu', 'Consul', 'Springer', 'Philco'];
export const LOCAIS = ['Sala', 'Quarto', 'Escritório', 'Recepção', 'Cozinha', 'Loja', 'Consultório', 'Sala de reunião'];
const curto = (t) => (t === 'Split hi-wall' ? 'Split' : t === 'Geladeira ou freezer' ? 'Geladeira' : t || 'Aparelho');
// "Split 12.000 BTU (Sala)"
export const nomeAparelho = ({ tipo, btu, local } = {}) => `${curto(tipo)}${btu ? ` ${btu} BTU` : ''}${local ? ` (${String(local).trim()})` : ''}`.slice(0, 160);
// "12.000 BTU, R-410A, Sala" (o que aparece embaixo do nome)
export const fichaAparelho = (x = {}) => [x.btu && `${x.btu} BTU`, x.tipo && x.tipo !== 'Split hi-wall' && x.tipo, x.gas, x.local].filter(Boolean).join(', ');

// ---------------------------------------------------------------- PMOC: rotinas e periodicidade (Portaria 3.523/1998 e NBR 13971)
export const PERIODOS = { m: ['Mensal', 1], t: ['Trimestral', 3], s: ['Semestral', 6], a: ['Anual', 12] };
export const ROTINAS = [
  ['m', 'Limpar ou lavar os filtros de ar (trocar se estiverem rasgados)'],
  ['m', 'Limpar a bandeja de condensado'],
  ['m', 'Conferir o dreno: a água escorre sem entupir nem pingar'],
  ['m', 'Medir a temperatura do ar que sai e do ar que volta'],
  ['m', 'Ver se há ruído ou vibração fora do normal'],
  ['m', 'Testar o controle e os modos de funcionamento'],
  ['t', 'Limpar a serpentina da evaporadora (unidade interna)'],
  ['t', 'Conferir o isolamento térmico das tubulações'],
  ['t', 'Reapertar bornes e conexões elétricas'],
  ['t', 'Medir tensão e corrente do compressor'],
  ['s', 'Lavar a serpentina da condensadora (unidade externa)'],
  ['s', 'Higienizar a unidade interna com produto bactericida'],
  ['s', 'Medir as pressões e conferir a carga de gás'],
  ['s', 'Limpar hélice, turbina e gabinete'],
  ['a', 'Testar capacitores, contatores e proteções elétricas'],
  ['a', 'Conferir suportes, fixação e estrutura dos aparelhos'],
  ['a', 'Análise da qualidade do ar interior (RE 9/2003 da Anvisa), quando exigida'],
];
// lista de conferência de cada visita: as rotinas que cabem no intervalo das visitas
export const rotinasDaVisita = (cadaMeses = 1) => ROTINAS.filter(([p]) => PERIODOS[p][1] <= Math.max(1, Number(cadaMeses) || 1)).map(([, t]) => t);

// ---------------------------------------------------------------- PMOC vencendo (alimentado pela próxima data de cada contrato)
// k vem de contratos_painel: proxima (a que o contrato vai criar), marcada (a primeira visita aberta), fim e atrasadas
export function proximaDoContrato(k) {
  if (k.situacao && k.situacao !== 'ativo') return '';
  const a = k.marcada ? diaDe(k.marcada) : '', b = !k.fim || k.proxima <= k.fim ? k.proxima || '' : '';
  return [a, b].filter(Boolean).sort()[0] || '';
}
export function pmocVencendo(contratos = [], hoje, dias = 30) {
  return contratos.filter((k) => !k.situacao || k.situacao === 'ativo').map((k) => {
    const prox = proximaDoContrato(k), falta = prox ? Math.round((new Date(prox + 'T12:00:00') - new Date(hoje + 'T12:00:00')) / 864e5) : null, vence = k.fim && k.fim <= maisDias(hoje, 45) ? k.fim : '';
    const atrasada = Number(k.atrasadas) > 0 || (falta != null && falta < 0);
    return { ...k, prox, falta, vence, atrasada, motivo: atrasada ? (Number(k.atrasadas) > 1 ? `${k.atrasadas} visitas atrasadas` : 'visita atrasada') : falta != null && falta <= dias ? (falta === 0 ? 'visita hoje' : `visita em ${plural(falta, 'dia', 'dias')}`) : vence ? `contrato termina em ${dataBR(vence)}` : '' };
  }).filter((k) => k.motivo).sort((a, b) => (b.atrasada - a.atrasada) || (a.prox || a.vence || '9').localeCompare(b.prox || b.vence || '9'));
}

// ---------------------------------------------------------------- o plano: aparelhos com a última e a próxima manutenção
export function montarPmoc(o) {
  const k = o.contrato || {}, h = o.historico || [], baixo = (s) => String(s || '').toLowerCase();
  const aparelhos = (o.aparelhos || []).map((e) => {
    const feitas = h.filter((x) => (x.do_contrato && (o.aparelhos || []).length) || (x.objeto && baixo(x.objeto) === baixo(e.nome)));
    const ultima = feitas.map((x) => x.data).sort().at(-1) || (e.extra?.higienizado || '');
    const proxima = [k.situacao === 'ativo' ? k.proxima : '', e.proxima].filter(Boolean).sort()[0] || '';
    return { ...e, ultima, proxima, vencida: !!proxima && !!o.hoje && proxima < o.hoje };
  });
  return { ...o, aparelhos };
}
const linha = (a, b) => `<div><dt>${a}</dt><dd>${b || '<span class="pm-vazio">não informado</span>'}</dd></div>`;
const CADA = { 1: 'todo mês', 2: 'a cada 2 meses', 3: 'a cada 3 meses', 4: 'a cada 4 meses', 6: 'a cada 6 meses', 12: 'uma vez por ano' };
// folha A4 do PMOC. o = resposta do ans_pmoc_plano
export function pmocHTML(o0, { emitido } = {}) {
  const o = montarPmoc(o0), e = o.empresa || {}, c = o.cliente || {}, l = o.local, k = o.contrato || {}, x = o.pmoc || {};
  const aps = o.aparelhos, hist = (o.historico || []).slice(0, 40);
  const porPeriodo = Object.keys(PERIODOS).map((p) => [p, ROTINAS.filter(([q]) => q === p).map(([, t]) => t)]);
  return `<article class="pmoc-folha">
  <header class="pm-topo"><div>${e.logo ? `<img class="logo-emp" src="${esc(e.logo)}" alt="">` : ''}<h1>${esc(e.nome || '')}</h1><p>${esc([e.documento, e.endereco, e.telefone].filter(Boolean).join(', '))}</p></div><p class="num">PMOC<b>Contrato ${esc(k.numero ?? '')}</b></p></header>
  <h2 class="pm-tit">Plano de Manutenção, Operação e Controle (PMOC)</h2>
  <p class="pm-lei">Sistemas de climatização, conforme a Lei 13.589/2018 e a Portaria 3.523/1998 do Ministério da Saúde.</p>
  <section class="pm-duas"><div><h3>Estabelecimento</h3><dl>${linha('Nome', esc(c.nome))}${linha('CPF ou CNPJ', esc(c.documento))}${linha('Endereço', esc(l?.endereco || c.endereco))}${l ? linha('Local', esc(l.nome)) : ''}${linha('Contato', esc([l?.contato, l?.telefone || c.telefone].filter(Boolean).join(', ')))}${linha('Área climatizada', esc(x.area))}${linha('Ocupantes', x.ocupantes != null ? esc(x.ocupantes) : '')}</dl></div>
  <div><h3>Responsável técnico</h3><dl>${linha('Nome', esc(e.resp_tecnico))}${linha('Registro (CREA ou CFT)', esc(e.resp_registro))}${linha('ART ou TRT', esc(x.art))}${linha('Empresa', esc(e.nome))}</dl>
  <h3>Contrato</h3><dl>${linha('O que cobre', esc(k.titulo))}${linha('Vigência', `${dataBR(k.inicio)} a ${k.fim ? dataBR(k.fim) : 'sem data para acabar'}`)}${linha('Visitas', esc(CADA[k.cada_meses] || ''))}${linha('Próxima visita', k.proxima ? dataBR(k.proxima) : k.situacao === 'ativo' ? 'sem visita marcada' : 'contrato encerrado')}${k.responsavel ? linha('Técnico do contrato', esc(k.responsavel)) : ''}</dl></div></section>
  <section><h3>Aparelhos (${aps.length})</h3>${aps.length ? `<table class="pm-tab"><thead><tr><th>Nº</th><th>Aparelho</th><th>Tipo</th><th>BTU</th><th>Gás</th><th>Onde está</th><th>Marca e série</th><th>Última</th><th>Próxima</th></tr></thead><tbody>${aps.map((a, i) => { const z = a.extra || {}; return `<tr><td>${i + 1}</td><td>${esc(a.nome)}</td><td>${esc(z.tipo || '')}</td><td>${esc(z.btu || '')}</td><td>${esc(z.gas || '')}</td><td>${esc(z.local || a.local_nome || '')}</td><td>${esc([a.marca, a.serie].filter(Boolean).join(' · '))}</td><td>${dataBR(a.ultima) || '—'}</td><td class="${a.vencida ? 'pm-venc' : ''}">${dataBR(a.proxima) || '—'}</td></tr>`; }).join('')}</tbody></table>` : '<p class="pm-vazio">Nenhum aparelho ligado a este contrato. Cadastre os aparelhos na ficha do cliente.</p>'}</section>
  <section><h3>Rotinas e periodicidade</h3><table class="pm-tab pm-rot"><thead><tr><th>Periodicidade</th><th>O que é feito em cada aparelho</th></tr></thead><tbody>${porPeriodo.map(([p, l2]) => `<tr><td><b>${PERIODOS[p][0]}</b></td><td><ul>${l2.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></td></tr>`).join('')}</tbody></table>${x.obs ? `<p class="pm-obs">${esc(x.obs)}</p>` : ''}</section>
  <section><h3>Histórico das manutenções</h3>${hist.length ? `<table class="pm-tab"><thead><tr><th>Data</th><th>OS</th><th>Técnico</th><th>Serviço</th><th>Itens conferidos</th></tr></thead><tbody>${hist.map((y) => `<tr><td>${dataBR(y.data)}</td><td>${esc(y.numero)}</td><td>${esc(y.tecnico || '')}</td><td>${esc(y.titulo)}${y.objeto ? `<br><small>${esc(y.objeto)}</small>` : ''}</td><td>${Number(y.itens) ? `${esc(y.feitos)} de ${esc(y.itens)}` : '—'}</td></tr>`).join('')}</tbody></table>` : '<p class="pm-vazio">Nenhuma manutenção registrada nos últimos 24 meses.</p>'}</section>
  <section class="pm-assina"><div><span>${esc(e.resp_tecnico || '')}</span><small>Responsável técnico${e.resp_registro ? `, ${esc(e.resp_registro)}` : ''}</small></div><div><span></span><small>Responsável pelo estabelecimento</small></div></section>
  <p class="pm-pe">Emitido em ${dataBR(emitido || o.hoje)}. Guarde este plano no estabelecimento: a vigilância sanitária pode pedir.</p>
</article>`;
}
// o que ainda falta para o plano sair completo (aparece na tela, não no papel)
export function faltaNoPmoc(o) {
  const e = o.empresa || {}, x = o.pmoc || {}, l = [];
  if (!e.resp_tecnico || !e.resp_registro) l.push('responsável técnico e registro (CREA ou CFT), em Administração, Dados da empresa');
  if (!x.art) l.push('número da ART ou TRT');
  if (!(o.aparelhos || []).length) l.push('aparelhos ligados ao contrato');
  if (Number(o.contrato?.cada_meses) > 1) l.push(`as rotinas mensais pedem visita todo mês, e este contrato tem visita ${CADA[o.contrato.cada_meses]}`);
  return l;
}
