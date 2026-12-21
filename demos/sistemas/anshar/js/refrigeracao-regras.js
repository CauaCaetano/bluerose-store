// Anshar · refrigeração: regras sem tela (nome do aparelho, rotinas do PMOC, o que vence primeiro e a folha do plano para imprimir).
// Arquivo sem DOM, para ler e testar fácil. Tudo o que vem do banco passa por esc().
import { esc, dataBR, maisDias, diaDe, plural, horaBR } from './util.js';

// ---------------------------------------------------------------- cadastro rápido do aparelho: tudo em botões
export const TIPOS = ['Split hi-wall', 'Cassete', 'Piso-teto', 'Duto', 'Janela', 'Multi-split', 'VRF', 'Câmara fria', 'Geladeira ou freezer'];
export const BTUS = ['7.500', '9.000', '12.000', '18.000', '22.000', '24.000', '30.000', '36.000', '48.000', '57.000', '60.000'];
export const GASES = ['R-410A', 'R-32', 'R-22', 'R-454B', 'R-134a', 'R-404A'];
// "Outro" em cada grupo: o que a pessoa escreve vale no lugar do botão
export const OUTRO = 'Outro';
export const escolha = (marcado, livre) => (marcado === OUTRO ? String(livre || '').trim().slice(0, 40) : marcado || '');
export const MARCAS = ['Midea', 'LG', 'Samsung', 'Gree', 'Elgin', 'Daikin', 'Fujitsu', 'Consul', 'Springer', 'Philco'];
export const LOCAIS = ['Sala', 'Quarto', 'Escritório', 'Recepção', 'Cozinha', 'Loja', 'Consultório', 'Sala de reunião'];
const curto = (t) => (t === 'Split hi-wall' ? 'Split' : t === 'Geladeira ou freezer' ? 'Geladeira' : t || 'Aparelho');
// "Split 12.000 BTU (Sala)"; com identificação, ela vai no lugar do local: "Split 12.000 BTU (Sala 2 - evaporadora 3)"
export const nomeAparelho = ({ tipo, btu, local, etiqueta } = {}) => { const o = String(etiqueta || '').trim() || String(local || '').trim(); return `${curto(tipo)}${btu ? ` ${btu} BTU` : ''}${o ? ` (${o})` : ''}`.slice(0, 160); };
// identificação, marca e modelo, série: o que diferencia um aparelho de outro igual ("Sala 2 - evaporadora 3, Midea Xtreme 12, série SN123")
export function identAparelho(a = {}, comEtiqueta = true) {
  const z = a.extra || {}, et = String(z.etiqueta || '').trim(), mm = [a.marca, z.modelo].map((x) => String(x || '').trim()).filter(Boolean);
  return [comEtiqueta && et && !String(a.nome || '').includes(et) && et, mm.length && mm.join(' '), a.serie && `série ${a.serie}`].filter(Boolean).join(', ');
}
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
// folha A4 do PMOC. o = resposta do ans_pmoc_plano (ou do ans_pmoc_completo, ou uma versão emitida)
export function pmocHTML(o0, { emitido } = {}) {
  const o = montarPmoc(o0), e = o.empresa || {}, c = o.cliente || {}, l = o.local, k = o.contrato || {}, x = o.pmoc || {}, r = respDoPmoc(o);
  const aps = o.aparelhos, hist = (o.historico || []).slice(0, 40), rot = rotinasDoPlano(o), ex = o.execucao ? execucaoPmoc(o) : null, art = artAlerta(x.art_validade, o.hoje);
  const porPeriodo = Object.keys(PERIODOS).map((p) => [p, rot.filter(([q]) => q === p).map(([, t]) => t)]).filter(([, l2]) => l2.length);
  return `<article class="pmoc-folha">
  <header class="pm-topo"><div>${e.logo ? `<img class="logo-emp" src="${esc(e.logo)}" alt="">` : ''}<h1>${esc(e.nome || '')}</h1><p>${esc([e.documento, e.endereco, e.telefone].filter(Boolean).join(', '))}</p></div><p class="num">PMOC<b>Contrato ${esc(k.numero ?? '')}</b>${o.versao ? `<small>Versão ${esc(o.versao)}</small>` : ''}</p></header>
  <h2 class="pm-tit">Plano de Manutenção, Operação e Controle (PMOC)</h2>
  <p class="pm-lei">Sistemas de climatização, conforme a Lei 13.589/2018 e a Portaria 3.523/1998 do Ministério da Saúde.</p>
  <section class="pm-duas"><div><h3>Estabelecimento</h3><dl>${linha('Nome', esc(c.nome))}${linha('CPF ou CNPJ', esc(c.documento))}${linha('Endereço', esc(l?.endereco || c.endereco))}${l ? linha('Local', esc(l.nome)) : ''}${linha('Contato', esc([l?.contato, l?.telefone || c.telefone].filter(Boolean).join(', ')))}${linha('Área climatizada', esc(x.area))}${linha('Ocupantes', x.ocupantes != null ? esc(x.ocupantes) : '')}</dl></div>
  <div><h3>Responsável técnico</h3><dl>${linha('Nome', esc(r.nome))}${linha('Registro (CREA ou CFT)', esc(r.registro))}${linha(x.art_tipo ? `Nº da ${esc(x.art_tipo)}` : 'ART ou TRT', esc(x.art))}${x.art_validade ? linha('Validade', `${dataBR(x.art_validade)}${art ? ` <b class="pm-venc">(${esc(art)})</b>` : ''}`) : ''}${linha('Empresa', esc(e.nome))}</dl>
  <h3>Contrato</h3><dl>${linha('O que cobre', esc(k.titulo))}${linha('Vigência', `${dataBR(k.inicio)} a ${k.fim ? dataBR(k.fim) : 'sem data para acabar'}`)}${linha('Visitas', esc(CADA[k.cada_meses] || ''))}${linha('Próxima visita', k.proxima ? dataBR(k.proxima) : k.situacao === 'ativo' ? 'sem visita marcada' : 'contrato encerrado')}${k.responsavel ? linha('Técnico do contrato', esc(k.responsavel)) : ''}</dl></div></section>
  <section><h3>Aparelhos (${aps.length})</h3>${aps.length ? `<table class="pm-tab pm-aps"><thead><tr><th>Nº</th><th>Identificação</th><th>Aparelho</th><th>Tipo</th><th>BTU</th><th>Gás</th><th>Marca e modelo</th><th>Nº de série</th><th>Última</th><th>Próxima</th></tr></thead><tbody>${aps.map((a, i) => { const z = a.extra || {}; return `<tr><td>${i + 1}</td><td>${esc(z.etiqueta || z.local || a.local_nome || '') || '—'}</td><td>${esc(a.nome)}</td><td>${esc(z.tipo || '')}</td><td>${esc(z.btu || '')}</td><td>${esc(z.gas || '')}</td><td>${esc([a.marca, z.modelo].filter(Boolean).join(' ')) || '—'}</td><td>${esc(a.serie || '') || '—'}</td><td>${dataBR(a.ultima) || '—'}</td><td class="${a.vencida ? 'pm-venc' : ''}">${dataBR(a.proxima) || '—'}</td></tr>`; }).join('')}</tbody></table>` : '<p class="pm-vazio">Nenhum aparelho ligado a este contrato. Cadastre os aparelhos na ficha do cliente.</p>'}</section>
  <section><h3>Rotinas e periodicidade</h3><table class="pm-tab pm-rot"><thead><tr><th>Periodicidade</th><th>O que é feito em cada aparelho</th></tr></thead><tbody>${porPeriodo.map(([p, l2]) => `<tr><td><b>${PERIODOS[p][0]}</b></td><td><ul>${l2.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></td></tr>`).join('')}</tbody></table>${x.obs ? `<p class="pm-obs">${esc(x.obs)}</p>` : ''}</section>
  ${ex ? execucaoHTML(ex) : ''}
  <section><h3>Histórico das manutenções</h3>${hist.length ? `<table class="pm-tab"><thead><tr><th>Data</th><th>OS</th><th>Técnico</th><th>Serviço</th><th>Itens conferidos</th></tr></thead><tbody>${hist.map((y) => `<tr><td>${dataBR(y.data)}</td><td>${esc(y.numero)}</td><td>${esc(y.tecnico || '')}</td><td>${esc(y.titulo)}${y.objeto ? `<br><small>${esc(y.objeto)}</small>` : ''}</td><td>${Number(y.itens) ? `${esc(y.feitos)} de ${esc(y.itens)}` : '—'}</td></tr>`).join('')}</tbody></table>` : '<p class="pm-vazio">Nenhuma manutenção registrada nos últimos 24 meses.</p>'}</section>
  ${(o.alteracoes || []).length ? `<section><h3>Alterações do plano</h3><table class="pm-tab"><thead><tr><th>Quando</th><th>Quem</th><th>O que mudou</th></tr></thead><tbody>${o.alteracoes.slice(0, 20).map((y) => `<tr><td>${dataBR(y.em)} ${horaBR(y.em)}</td><td>${esc(y.por || '')}</td><td>${esc(y.texto)}</td></tr>`).join('')}</tbody></table></section>` : ''}
  <section class="pm-assina"><div><span>${esc(r.nome || '')}</span><small>Responsável técnico${r.registro ? `, ${esc(r.registro)}` : ''}</small></div><div><span></span><small>Responsável pelo estabelecimento</small></div></section>
  <p class="pm-pe">${o.versao ? `Versão ${esc(o.versao)} do plano, emitida em ${dataBR(o.emitido)} às ${horaBR(o.emitido)}${o.emitido_por ? ` por ${esc(o.emitido_por)}` : ''}.` : `Emitido em ${dataBR(emitido || o.hoje)}.`} Guarde este plano no estabelecimento: a vigilância sanitária pode pedir.</p>
</article>`;
}
// responsável técnico: o do contrato, se tiver; senão o da empresa
export function respDoPmoc(o = {}) { const x = o.pmoc || {}, e = o.empresa || {}; return x.resp_tecnico ? { nome: x.resp_tecnico, registro: x.resp_registro || '', doContrato: true } : { nome: e.resp_tecnico || '', registro: e.resp_registro || '', doContrato: false }; }
// rotinas que saem no papel: as congeladas na versão, senão as do sistema
export const rotinasDoPlano = (o = {}) => (Array.isArray(o.rotinas) && o.rotinas.length ? o.rotinas : ROTINAS);
// "vence em 12 dias", "vencida desde 10/12/2026" ou '' (longe ou sem data)
export function artAlerta(validade, hoje, dias = 30) {
  if (!validade || !hoje) return '';
  const d = Math.round((new Date(diaDe(validade) + 'T12:00:00') - new Date(hoje + 'T12:00:00')) / 864e5);
  return d < 0 ? `vencida desde ${dataBR(validade)}` : d === 0 ? 'vence hoje' : d <= dias ? `vence em ${plural(d, 'dia', 'dias')}` : '';
}
// o que impede emitir o plano (o banco confere igual: ans_privado.rf_art_bloqueio). '' = pode emitir
export function bloqueioPmoc(o = {}) {
  if (typeof o.bloqueio === 'string') return o.bloqueio;
  const x = o.pmoc || {}, r = respDoPmoc(o), t = x.art_tipo || 'ART ou TRT', l = [], vazio = (v) => !String(v ?? '').trim();
  if (vazio(r.nome)) l.push('falta o nome do responsável técnico'); if (vazio(r.registro)) l.push('falta o registro do responsável técnico (CREA ou CFT)');
  if (vazio(x.art)) l.push(`falta o número da ${t}`);
  if (!x.art_validade) l.push(`falta a validade da ${t}`); else if (o.hoje && diaDe(x.art_validade) < o.hoje) l.push(`a ${t} venceu em ${dataBR(x.art_validade)}`);
  return l.length ? `O plano não pode ser emitido: ${l.join('; ')}.` : '';
}
// o que ainda falta para o plano sair completo (aparece na tela, não no papel)
export function faltaNoPmoc(o) {
  const e = o.empresa || {}, x = o.pmoc || {}, l = [];
  const r = respDoPmoc(o), art = artAlerta(x.art_validade, o.hoje);
  if (!r.nome || !r.registro) l.push('responsável técnico e registro (CREA ou CFT), em Administração, Dados da empresa');
  if (!x.art) l.push('número da ART ou TRT');
  else if (art) l.push(`a ${x.art_tipo || 'ART ou TRT'} ${art}: renove e ponha a nova nos dados do PMOC`);
  if (!(o.aparelhos || []).length) l.push('aparelhos ligados ao contrato');
  if (Number(o.contrato?.cada_meses) > 1) l.push(`as rotinas mensais pedem visita todo mês, e este contrato tem visita ${CADA[o.contrato.cada_meses]}`);
  return l;
}

// ---------------------------------------------------------------- execução do PMOC: o que cada visita deve fazer e o que foi feito
const meses = (a, b) => { const x = new Date(diaDe(a) + 'T12:00:00'), y = new Date(diaDe(b) + 'T12:00:00'); return (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth(); };
// rotinas que vencem na visita de "data": as que cabem no intervalo sempre; as mais longas quando o período delas fecha nesta visita
export function rotinasDoMes(k = {}, data, rot = ROTINAS) {
  const cada = Math.max(1, Number(k.cada_meses) || 1), m = k.inicio && data ? Math.max(0, meses(k.inicio, data)) : 0;
  return rot.filter(([p]) => { const n = PERIODOS[p][1]; return n <= cada || m === 0 || Math.floor(m / n) !== Math.floor((m - cada) / n); }).map(([p, t]) => ({ p, t }));
}
export const SITUACOES = { feito: 'Feito', nao_aplica: 'Não se aplica', pendente: 'Pendente' };
// a última marcação de cada rotina, por visita e aparelho
export function marcasDe(execucao = [], pedido, aparelho) {
  const m = {}; for (const x of execucao) if (x.pedido === pedido && (x.aparelho || null) === (aparelho || null)) m[x.rotina] = x; return m;
}
const ABERTA = ['fila', 'fazendo', 'pronto'];
// o = ans_pmoc_completo (ou versão): grade por aparelho e mês, detalhe por visita e o que está atrasado
export function execucaoPmoc(o) {
  const k = o.contrato || {}, h = o.hoje || '', rot = rotinasDoPlano(o), ex = o.execucao || [];
  const alvo = (o.aparelhos || []).length ? o.aparelhos.map((a) => ({ id: a.id, nome: a.nome, vencida: a.vencida, proxima: a.proxima })) : [{ id: null, nome: 'Sistema todo' }];
  const vs = (o.visitas || []).filter((v) => v.data && (v.data <= h || ABERTA.includes(v.etapa))).sort((a, b) => a.data.localeCompare(b.data));
  const visitas = vs.map((v) => {
    const devidas = rotinasDoMes(k, v.data, rot), aberta = ABERTA.includes(v.etapa), quando = diaDe(v.agendado) || v.data;
    const ap = alvo.map((a) => { const m = marcasDe(ex, v.id, a.id), sit = (t) => m[t]?.situacao; const mm = Object.values(m);
      return { aparelho: a, devidas: devidas.length, feito: devidas.filter((r) => sit(r.t) === 'feito').length, na: devidas.filter((r) => sit(r.t) === 'nao_aplica').length,
        pend: devidas.filter((r) => !['feito', 'nao_aplica'].includes(sit(r.t))).map((r) => r.t), naMotivos: devidas.filter((r) => sit(r.t) === 'nao_aplica').map((r) => ({ t: r.t, motivo: m[r.t].motivo || '' })), quem: [...new Set(mm.map((x) => x.por).filter(Boolean))].join(', '), em: mm.map((x) => x.em).sort().at(-1) || '' }; });
    return { ...v, devidas, ap, aberta, frustrada: !!v.frustrada, atrasada: aberta && !!h && quando < h && !v.frustrada };
  });
  const fim = h ? h.slice(0, 7) : (vs.at(-1)?.data || '').slice(0, 7), ms = [];
  if (fim) { const d = new Date(fim + '-15T12:00:00'); for (let i = 11; i >= 0; i--) { const x = new Date(d); x.setMonth(d.getMonth() - i); ms.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`); } }
  const grade = alvo.map((a) => ({ aparelho: a, meses: ms.map((mm) => { const l = visitas.filter((v) => v.data.slice(0, 7) === mm); if (!l.length) return null; const xs = l.map((v) => v.ap.find((y) => y.aparelho.id === a.id));
    return { dev: xs.reduce((s, y) => s + y.devidas, 0), ok: xs.reduce((s, y) => s + y.feito + y.na, 0), aberta: l.some((v) => v.aberta), atrasada: l.some((v) => v.atrasada), ...(l.every((v) => v.frustrada) ? { frustrada: true } : {}) }; }) }));
  const atrasos = visitas.filter((v) => v.atrasada).map((v) => `Visita de ${dataBR(v.data)}${v.numero ? ` (OS ${v.numero})` : ''} ainda não foi feita`);
  visitas.filter((v) => v.frustrada).forEach((v) => atrasos.push(`Visita de ${dataBR(v.data)}${v.numero ? ` (OS ${v.numero})` : ''} não foi concluída${v.falha ? `: ${motivoFalha(v.falha.motivo).toLowerCase()}${v.falha.texto ? ` (${v.falha.texto})` : ''}` : ''}${v.falha?.nova_data && v.aberta ? `. Volta marcada para ${dataBR(v.falha.nova_data)} às ${horaBR(v.falha.nova_data)}` : ''}`));
  const ult = visitas.filter((v) => v.etapa === 'concluido' && !v.frustrada).at(-1);
  if (ult) ult.ap.filter((y) => y.pend.length).forEach((y) => atrasos.push(`${y.aparelho.nome}, visita de ${dataBR(ult.data)}: ${plural(y.pend.length, 'rotina pendente', 'rotinas pendentes')} (${y.pend.slice(0, 3).join('; ')}${y.pend.length > 3 ? '; …' : ''})`));
  alvo.filter((a) => a.vencida).forEach((a) => atrasos.push(`${a.nome}: manutenção vencida desde ${dataBR(a.proxima)}`));
  return { meses: ms, grade, visitas, atrasos };
}
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function execucaoHTML(ex) {
  const cel = (c) => (!c ? '<td class="pm-sem">—</td>' : c.frustrada ? `<td class="pm-venc">${c.ok ? `${c.ok}/${c.dev}` : ''}<small>não concluída</small></td>` : c.aberta ? `<td class="${c.atrasada ? 'pm-venc' : ''}">${c.ok ? `${c.ok}/${c.dev}<small>em andamento</small>` : c.atrasada ? 'atrasada' : 'agendada'}</td>` : `<td class="${c.ok < c.dev ? 'pm-venc' : 'pm-ok'}">${c.ok}/${c.dev}</td>`);
  const det = ex.visitas.filter((v) => !v.aberta && !v.frustrada).slice(-12).flatMap((v) => v.ap.map((y) => `<tr><td>${dataBR(v.data)}</td><td>${esc(v.numero ?? '')}</td><td>${esc(y.aparelho.nome)}</td><td>${y.feito}</td><td>${y.na}${y.naMotivos.length ? `<small class="pm-na">${y.naMotivos.map((n) => `${esc(n.t)}: ${esc(n.motivo || 'sem motivo anotado')}`).join('<br>')}</small>` : ''}</td><td class="${y.pend.length ? 'pm-venc' : ''}">${y.pend.length ? `${y.pend.length}: ${esc(y.pend.join('; '))}` : '0'}</td><td>${esc(y.quem || v.tecnico || '')}</td><td>${y.em ? dataBR(y.em) : '—'}</td></tr>`));
  return `<section><h3>Registro de execução por aparelho e mês</h3><p class="pm-leg">Rotinas feitas ou que não se aplicam / rotinas que venciam na visita do mês.</p><table class="pm-tab pm-grade"><thead><tr><th>Aparelho</th>${ex.meses.map((m) => `<th>${MES3[Number(m.slice(5)) - 1]}/${m.slice(2, 4)}</th>`).join('')}</tr></thead><tbody>${ex.grade.map((g) => `<tr><td>${esc(g.aparelho.nome)}</td>${g.meses.map(cel).join('')}</tr>`).join('')}</tbody></table></section>
  <section><h3>Execução das visitas</h3>${det.length ? `<table class="pm-tab"><thead><tr><th>Visita</th><th>OS</th><th>Aparelho</th><th>Feitas</th><th>Não se aplica</th><th>Pendentes</th><th>Técnico</th><th>Registrado em</th></tr></thead><tbody>${det.join('')}</tbody></table>` : '<p class="pm-vazio">Nenhuma visita feita nos últimos 12 meses.</p>'}</section>
  <section class="pm-atraso"><h3>Pendências e atrasos</h3>${ex.atrasos.length ? `<ul>${ex.atrasos.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p>Nada atrasado.</p>'}</section>`;
}

// ---------------------------------------------------------------- lista de conferência por tipo de serviço (padrão; a gestão muda em Ajustes)
export const SERVICOS = [
  ['instalacao', 'Instalação', ['Combinar com o cliente onde ficam a evaporadora e a condensadora', 'Conferir a tensão da tomada e o disjuntor', 'Fixar os suportes no nível', 'Passar a tubulação isolada e o dreno com caimento', 'Fazer vácuo na tubulação', 'Testar vazamento nas conexões', 'Abrir o gás e medir a pressão', 'Medir a corrente e a temperatura de saída', 'Mostrar ao cliente o controle e a limpeza do filtro', 'Foto do antes e do depois']],
  ['limpeza', 'Limpeza e higienização', ['Proteger a parede e os móveis', 'Lavar os filtros', 'Limpar a serpentina da evaporadora', 'Aplicar bactericida', 'Limpar a bandeja e o dreno', 'Limpar a turbina e o gabinete', 'Lavar a condensadora', 'Testar 15 minutos ligado e medir a temperatura', 'Foto do antes e do depois']],
  ['preventiva', 'Manutenção preventiva', ['Limpar ou lavar os filtros', 'Limpar a bandeja e conferir o dreno', 'Medir a temperatura de saída e de retorno', 'Medir a tensão e a corrente', 'Medir as pressões do gás', 'Reapertar as conexões elétricas', 'Conferir o isolamento da tubulação', 'Ver ruído e vibração', 'Testar o controle e os modos']],
  ['corretiva', 'Manutenção corretiva', ['Ouvir o defeito com o cliente', 'Fotografar antes de abrir', 'Achar a causa do defeito', 'Passar o orçamento antes de trocar peça', 'Trocar a peça e mostrar a velha ao cliente', 'Testar 15 minutos ligado', 'Foto da peça trocada']],
  ['pmoc', 'Visita de PMOC', rotinasDaVisita(1)],
];
export const listaPadrao = (tipo) => SERVICOS.find((x) => x[0] === tipo)?.[2] || [];
export const listaDoTipo = (tipo, salvas = {}) => (Array.isArray(salvas?.[tipo]) ? salvas[tipo] : listaPadrao(tipo));
// troca a lista do pedido pela do tipo; o que já estava marcado com o mesmo texto continua marcado
export const trocaLista = (atual = [], textos = []) => textos.slice(0, 60).map((t) => ({ t, ok: atual.some((x) => x.t === t && x.ok) }));
// qual tipo tem exatamente esta lista (para o botão aparecer apertado)
export const tipoDaLista = (lista = [], salvas = {}) => (lista.length ? SERVICOS.find(([k]) => { const l = listaDoTipo(k, salvas); return l.length === lista.length && l.every((t, i) => t === lista[i].t); })?.[0] || '' : '');

// ---------------------------------------------------------------- técnico: "não consegui concluir"
export const MOTIVOS_FALHA = [['cliente_ausente', 'Cliente não estava'], ['sem_acesso', 'Sem acesso ao local ou ao aparelho'], ['falta_peca', 'Faltou peça ou material'], ['precisa_gas', 'Precisa de gás ou de outra visita'], ['sem_tempo', 'Não deu tempo'], ['sem_seguranca', 'Sem segurança (chuva, altura, elétrica)'], ['outro', 'Outro motivo']];
export const motivoFalha = (k) => MOTIVOS_FALHA.find((x) => x[0] === k)?.[1] || 'Outro motivo';

// "não se aplica": o porquê, com sugestões em botões (o banco pede de 3 a 200 letras)
export const SUGESTOES_NA = ['O aparelho não tem essa peça', 'Sem acesso à condensadora', 'Feito na visita anterior', 'O cliente não autorizou'];
export const motivoNaOk = (t) => String(t || '').trim().length >= 3;
